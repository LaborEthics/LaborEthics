/* End-to-end tests for scripts/sync_campaigns.mjs (two-repo compiler, gates, routing,
   campaign-agnostic footers, federated chapter Firebase rules, and offline snapshot verification).

   Run from the project root, no emulator or install needed:
       node tests/test_campaign_sync.mjs */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const {
  BRIEF_DISCUSSIONS_FILE,
  BRIEF_INTAKE_FILE,
  CANONICAL_CAMPAIGNS_REPO_URL,
  computePromotionChecklist,
  readBriefDiscussions,
  readBriefIntake,
  serializeJsonLd,
  syncCampaigns
} = await import(
  pathToFileURL(join(ROOT, 'scripts', 'sync_campaigns.mjs')).href
);
const { checkCampaignCatalog, parseDecisionRecordPath } = await import(
  pathToFileURL(join(ROOT, 'public', 'campaign.js')).href
);
const { checkChapterRegistry } = await import(
  pathToFileURL(join(ROOT, 'public', 'chapters.js')).href
);
const { checkCoverageAgainstChapters, checkCoveragePack, formatHubCoverageLine } = await import(
  pathToFileURL(join(ROOT, 'public', 'coverage.js')).href
);
const { checkFooterNavParity, checkMastheadNavParity, lintHtmlText } = await import(
  pathToFileURL(join(ROOT, 'tests', 'test_design_system.mjs')).href
);
const { validateFirebasePageRules } = await import(
  pathToFileURL(join(ROOT, 'tests', 'test_region_pack.mjs')).href
);
const { buildHostingConfig } = await import(
  pathToFileURL(join(ROOT, 'scripts', 'build_hosting_config.mjs')).href
);

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    failures.push(`${name}\n      ${String(err.message).split('\n').join('\n      ')}`);
  }
}

function makeTempWorkspace() {
  const base = mkdtempSync(join(tmpdir(), 'le-sync-test-'));
  const platformRoot = join(base, 'platform');
  const campaignsRepo = join(base, 'campaigns-repo');

  mkdirSync(join(platformRoot, 'public', 'regions'), { recursive: true });
  mkdirSync(join(platformRoot, 'public', 'drafts'), { recursive: true });
  mkdirSync(join(platformRoot, 'public', 'platform'), { recursive: true });
  mkdirSync(join(platformRoot, 'public', 'volunteer'), { recursive: true });
  mkdirSync(join(platformRoot, 'public', 'style-guide'), { recursive: true });
  mkdirSync(join(platformRoot, 'public', 'ny', 'human-review-first'), { recursive: true });
  mkdirSync(join(platformRoot, 'scripts'), { recursive: true });
  mkdirSync(join(platformRoot, 'firebase'), { recursive: true });

  for (const mod of ['campaign.js', 'region.js', 'chapters.js', 'coverage.js', 'firebase-config.js']) {
    copyFileSync(join(ROOT, 'public', mod), join(platformRoot, 'public', mod));
  }
  copyFileSync(
    join(ROOT, 'public', 'ny', 'human-review-first', 'firebase-config.js'),
    join(platformRoot, 'public', 'ny', 'human-review-first', 'firebase-config.js')
  );
  copyFileSync(join(ROOT, 'public', 'regions', 'us-ny.json'), join(platformRoot, 'public', 'regions', 'us-ny.json'));
  copyFileSync(join(ROOT, 'firebase', 'firestore.rules'), join(platformRoot, 'firebase', 'firestore.rules'));
  copyFileSync(join(ROOT, 'firebase', 'storage.rules'), join(platformRoot, 'firebase', 'storage.rules'));

  // Minimal Ohio region pack fixture (synthesized, zero real personal contacts)
  const ohRegion = {
    schemaVersion: 3,
    generatedAt: '2026-12-14',
    region: { code: 'US-OH', country: 'US', name: 'Ohio', longName: 'Ohio', abbr: 'OH' },
    postal: {
      name: 'ZIP',
      pattern: '^4[3-5][0-9]{3}$',
      unlistedReason: 'Test ZIP note.',
      localities: [{ prefixes: ['432'], name: 'Columbus, OH' }]
    },
    chambers: [
      {
        key: 'senate',
        name: 'Ohio Senate',
        shortName: 'Senate',
        memberTitle: 'Senator',
        lookupUrl: 'https://www.ohiosenate.gov/members',
        offices: {
          '15': {
            officeUrl: 'https://www.ohiosenate.gov/districts/15',
            holders: [{ name: 'Alex Taylor', party: 'D', email: 'sen15@ohio.example' }]
          }
        }
      },
      {
        key: 'house',
        name: 'Ohio House',
        shortName: 'House',
        memberTitle: 'Representative',
        lookupUrl: 'https://ohiohouse.gov/members',
        offices: {
          '1': {
            officeUrl: 'https://ohiohouse.gov/districts/1',
            holders: [{ name: 'Jordan Lee', party: 'R', email: 'rep1@ohio.example' }]
          }
        }
      }
    ],
    postalCodes: {
      '43215': { senate: ['15'], house: ['1'] }
    }
  };
  writeFileSync(join(platformRoot, 'public', 'regions', 'us-oh.json'), `${JSON.stringify(ohRegion, null, 2)}\n`);

  const coverage = JSON.parse(read('public', 'coverage.json'));
  writeFileSync(join(platformRoot, 'public', 'coverage.json'), `${JSON.stringify(coverage, null, 2)}\n`);

  const hubTemplate = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Hub</title></head>
<body>
  <a class="skip-link" href="#main">Skip</a>
  <header class="masthead masthead--platform"></header>
  <main id="main">
    <h1>Worker Rights</h1>
    <section id="campaigns">
      <!-- sync:active-campaigns:start -->
      <ul class="campaign-list"></ul>
      <!-- sync:active-campaigns:end -->
      <span id="hub-coverage-counts" class="hub-coverage-counts">placeholder</span>
    </section>
  </main>
  <footer class="site-footer site-footer--hub">
    <nav class="footer-groups" aria-label="Footer"></nav>
  </footer>
</body>
</html>
`;
  writeFileSync(join(platformRoot, 'public', 'index.html'), hubTemplate);

  const draftsTemplate = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Drafts</title></head>
<body>
  <a class="skip-link" href="#main">Skip</a>
  <header class="masthead masthead--platform"></header>
  <main id="main">
    <h1>Drafts &amp; Campaign Pipeline</h1>
    <section id="proposals">
      <!-- sync:drafts-ledger:start -->
      <!-- sync:drafts-ledger:end -->
    </section>
  </main>
  <footer class="site-footer site-footer--platform">
    <nav class="footer-groups" aria-label="Footer"></nav>
  </footer>
</body>
</html>
`;
  writeFileSync(join(platformRoot, 'public', 'drafts', 'index.html'), draftsTemplate);

  for (const sub of ['platform', 'volunteer', 'style-guide']) {
    const modClass = sub === 'style-guide' ? 'site-footer--tool' : 'site-footer--platform';
    writeFileSync(
      join(platformRoot, 'public', sub, 'index.html'),
      `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${sub}</title></head>
<body>
  <a class="skip-link" href="#main">Skip</a>
  <header class="masthead masthead--platform"></header>
  <main id="main"><h1>${sub}</h1></main>
  <footer class="site-footer ${modClass}">
    <nav class="footer-groups" aria-label="Footer"></nav>
  </footer>
</body>
</html>
`
    );
  }

  // Build synthetic campaigns-repo
  mkdirSync(join(campaignsRepo, 'campaigns', 'human-review-first', 'states'), { recursive: true });
  mkdirSync(join(campaignsRepo, 'campaigns', 'honest-pay-ranges'), { recursive: true });
  mkdirSync(join(campaignsRepo, 'campaigns', 'ghost-jobs'), { recursive: true });

  const starterPath = existsSync(join(ROOT, 'public', 'campaigns', 'human-review-first.json'))
    ? join(ROOT, 'public', 'campaigns', 'human-review-first.json')
    : join(ROOT, 'campaigns', 'human-review-first', 'campaign.json');
  const hrf = JSON.parse(readFileSync(starterPath, 'utf8'));
  hrf.stage = 'ready';
  hrf.status = 'active';
  hrf.targeting = { defaultEligibility: 'open', scopeSummary: 'All 50 U.S. states and D.C.', states: {} };
  hrf.community = {
    repoUrl: 'https://github.com/laborethics/campaigns',
    folderPath: 'campaigns/human-review-first',
    discussionUrl: 'https://github.com/laborethics/campaigns/discussions'
  };
  hrf.companyField = {
    label: 'Company that required a video (optional)',
    placeholder: 'Optional — select a company',
    defaultLetterLine: 'I ran into a required video interview myself when I applied with {{company}}.',
    allowOtherFor: ['hirevue_corporate', 'other']
  };
  const hirevueOpt = hrf.companyOptions.find((o) => o.value === 'hirevue_corporate');
  if (hirevueOpt) {
    hirevueOpt.letterLine = 'I was sent a one-way video interview link myself when I applied for a job.';
  }
  writeFileSync(join(campaignsRepo, 'campaigns', 'human-review-first', 'campaign.json'), `${JSON.stringify(hrf, null, 2)}\n`);

  const nyOverlay = {
    schemaVersion: 1,
    campaignSlug: 'human-review-first',
    intakeCampaignId: 'video-gates',
    region: 'US-NY',
    rolloutStatus: 'live',
    operator: 'official',
    lastVerified: '2026-12-11',
    session: {
      badge: 'Active · Jan 2027 Session',
      shortLabel: 'Jan 2027'
    },
    loophole: {
      heading: "Why current NY law doesn't solve this:",
      body: 'NYC Local Law 144 applies only when software scores candidates for a job tied to New York City.',
      sources: [
        { label: 'NYC Local Law 144', url: 'https://www.nyc.gov/site/dca/about/automated-employment-decision-tools.page', readDate: '2026-12-11' }
      ]
    },
    organizerCredit: 'Organized by New York job seekers.',
    statewideOfficesHeading: 'Key Albany Committees & Official Street Lookups',
    statewideOffices: [
      {
        name: 'NYS Senate Internet & Technology Committee',
        subtitle: 'Chair: Sen. Kristen Gonzalez',
        email: 'gonzalez@nysenate.gov',
        phones: 'NYC: 718-765-6674 · Albany: 518-455-3250',
        fallbackRecipient: {
          committeeName: 'NYS Senate Internet & Technology Committee',
          committeeGreeting: 'Hello Senate Internet & Technology Committee staff,',
          committeePurpose: 'Sends a copy to the Senate tech committee staff in addition to your district lawmakers.'
        },
        links: [
          { label: 'Official committee page', url: 'https://www.nysenate.gov/committees/internet-and-technology' }
        ]
      }
    ],
    intake: { mode: 'firebase', zipExamples: '10001 or 14202' },
    privacy: {
      lastUpdated: 'December 2026',
      deletionDate: 'December 31, 2027',
      contactEmail: 'privacy@laborethics.org',
      emailPurpose: 'We use it only to send you updates on this bill. Reply “stop” to any update and we will take you off the list.'
    }
  };
  writeFileSync(
    join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-ny.json'),
    `${JSON.stringify(nyOverlay, null, 2)}\n`
  );

  const payRanges = {
    schemaVersion: 1,
    slug: 'honest-pay-ranges',
    status: 'draft',
    stage: 'draft',
    title: 'Honest Pay Ranges',
    headline: 'Require Real, Clear Pay Ranges on Every Job Posting.',
    summary: 'Draft proposal for states without a statewide pay-range mandate.',
    license: 'CC0-1.0',
    lastVerified: '2026-12-13',
    recommendedMode: 'static',
    targeting: {
      defaultEligibility: 'open',
      scopeSummary: 'Priority: U.S. states without a statewide job-posting pay-range mandate.',
      states: {
        'US-NY': {
          eligibility: 'excluded',
          reason: 'New York already requires base pay ranges under Labor Law § 194-b.',
          sourceLabel: 'NYS Labor Law § 194-b',
          sourceUrl: 'https://www.nysenate.gov/legislation/laws/LAB/194-B',
          readDate: '2026-12-13'
        }
      }
    },
    community: {
      repoUrl: 'https://github.com/laborethics/campaigns',
      folderPath: 'campaigns/honest-pay-ranges',
      discussionUrl: 'https://github.com/laborethics/campaigns/discussions'
    },
    draft: {
      stage: 'Initial Draft — Open for Volunteer Collaboration',
      openQuestions: ['What spread cap works best?'],
      promotionChecklist: ['Verify statutes.']
    },
    proposals: [{ title: 'Post a real base pay range.', body: 'Include minimum and maximum base salary.' }],
    evidence: [
      {
        entity: 'New York State (Labor Law § 194-b)',
        requirement: 'Employers with 4+ staff must post pay ranges.',
        finePrint: 'No numeric width ceiling.',
        sources: [{ label: 'NYS Labor Law § 194-b', url: 'https://www.nysenate.gov/legislation/laws/LAB/194-B', readDate: '2026-12-13' }]
      }
    ],
    letter: {
      subject: 'Constituent request: Honest pay ranges',
      body: 'Hi [Lawmaker],\nPlease require clear pay ranges.'
    },
    companyOptions: [{ value: 'other', label: 'Other gap' }]
  };
  writeFileSync(join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'campaign.json'), `${JSON.stringify(payRanges, null, 2)}\n`);

  const ghostJobs = {
    schemaVersion: 1,
    slug: 'ghost-jobs',
    stage: 'scoping',
    title: 'Ghost Jobs & Auto-Reposted Listings',
    headline: 'Curb Indefinite & Auto-Reposted Job Listings With No Active Hire.',
    summary: 'Early statutory research tracking NY S8877 / A6292A.',
    license: 'CC0-1.0',
    lastVerified: '2026-12-13',
    targetScope: 'Initial research focused on NY S8877 / A6292A.',
    openQuestions: ['How to distinguish abandoned listings from genuine searches?'],
    sources: [{ label: 'NY S8877', url: 'https://www.nysenate.gov/legislation/bills/2025/S8877', readDate: '2026-12-13' }],
    community: {
      repoUrl: 'https://github.com/laborethics/campaigns',
      folderPath: 'campaigns/ghost-jobs',
      discussionUrl: 'https://github.com/laborethics/campaigns/discussions'
    }
  };
  writeFileSync(join(campaignsRepo, 'campaigns', 'ghost-jobs', 'scoping.json'), `${JSON.stringify(ghostJobs, null, 2)}\n`);

  return { base, platformRoot, campaignsRepo };
}

function collectPublicHtmlPages(platformRoot) {
  const pub = join(platformRoot, 'public');
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) {
        found.push({
          relPath: relative(platformRoot, full).replace(/\\/g, '/'),
          html: readFileSync(full, 'utf8')
        });
      }
    }
  };
  walk(pub);
  return found.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function assertSocialSeoAndJsonLd(html, {
  relPath,
  expectedCanonical,
  expectedImage,
  expectedBreadcrumbs,
  expectedLicense = null,
  expectedSpatialCoverage = null,
  minCitations = 1
}) {
  for (const iconHref of [
    '../../favicon.ico',
    '../../logo.svg',
    '../../favicon-48x48.png',
    '../../favicon-32x32.png',
    '../../favicon-16x16.png',
    '../../apple-touch-icon.png',
    '../../site.webmanifest'
  ]) {
    assert.ok(html.includes(`href="${iconHref}"`), `${relPath} missing icon/manifest link ${iconHref}`);
  }
  assert.match(html, /<meta name="theme-color" content="#11161F">/);
  assert.ok(html.includes(`<link rel="canonical" href="${expectedCanonical}">`), `${relPath} canonical mismatch`);
  assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<meta property="og:site_name" content="Labor Ethics">/);
  assert.match(html, /<meta property="og:locale" content="en_US">/);
  assert.ok(html.includes(`<meta property="og:url" content="${expectedCanonical}">`), `${relPath} og:url mismatch`);
  assert.match(html, /<meta property="og:title" content="[^"]+">/);
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  assert.ok(html.includes(`<meta property="og:image" content="${expectedImage}">`), `${relPath} og:image mismatch`);
  assert.match(html, /<meta property="og:image:type" content="image\/png">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
  assert.match(html, /<meta property="og:image:alt" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:title" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:description" content="[^"]+">/);
  assert.ok(html.includes(`<meta name="twitter:image" content="${expectedImage}">`), `${relPath} twitter:image mismatch`);
  assert.match(html, /<meta name="twitter:image:alt" content="[^"]+">/);

  const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  assert.equal(ldMatches.length, 1, `${relPath} must contain exactly 1 JSON-LD script block`);
  const jsonLd = JSON.parse(ldMatches[0][1]);
  assert.equal(jsonLd['@context'], 'https://schema.org');
  assert.ok(Array.isArray(jsonLd['@graph']));

  const org = jsonLd['@graph'].find((n) => n['@type'] === 'Organization');
  assert.ok(org, `${relPath} JSON-LD missing Organization`);
  assert.equal(org['@id'], 'https://laborethics.org/#organization');
  assert.equal(org.name, 'Labor Ethics');
  assert.equal(org.url, 'https://laborethics.org/');
  assert.equal(org.logo?.['@type'], 'ImageObject');
  assert.equal(org.logo?.url, 'https://laborethics.org/icon-512.png');
  assert.deepEqual(org.sameAs, ['https://github.com/laborethics']);

  const breadcrumbs = jsonLd['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
  assert.ok(breadcrumbs, `${relPath} JSON-LD missing BreadcrumbList`);
  assert.deepEqual(
    breadcrumbs.itemListElement.map((e) => [e.position, e.name, e.item]),
    expectedBreadcrumbs
  );

  const article = jsonLd['@graph'].find((n) => n['@type'] === 'Article');
  assert.ok(article, `${relPath} JSON-LD missing Article`);
  assert.equal(article['@id'], `${expectedCanonical}#article`);
  assert.equal(article.url, expectedCanonical);
  assert.equal(article.inLanguage, 'en-US');
  assert.equal(article.image, expectedImage);
  assert.equal(article.publisher?.['@id'], 'https://laborethics.org/#organization');
  assert.ok(typeof article.headline === 'string' && article.headline.length > 0);
  assert.ok(typeof article.description === 'string' && article.description.length > 0);
  assert.match(article.dateModified, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(article.citation) && article.citation.length >= minCitations);
  assert.equal(new Set(article.citation).size, article.citation.length, `${relPath} citation URLs must be unique`);
  assert.ok(article.citation.every((u) => u.startsWith('https://')), `${relPath} citation URLs must use https://`);
  if (expectedLicense) {
    assert.equal(article.license, expectedLicense);
  }
  if (expectedSpatialCoverage) {
    assert.deepEqual(article.spatialCoverage, { '@type': 'AdministrativeArea', name: expectedSpatialCoverage });
  }
  assert.equal(
    serializeJsonLd({ text: '</script><x>&' }).includes('</script>'),
    false,
    'serializeJsonLd must escape < as \\u003c'
  );
  assert.equal(
    JSON.parse(serializeJsonLd({ text: '</script><x>&' })).text,
    '</script><x>&'
  );

  return jsonLd;
}

/* 1. Verify live repo if snapshot is already committed */
if (existsSync(join(ROOT, 'scripts', 'campaigns-snapshot.json'))) {
  await test('committed scripts/campaigns-snapshot.json passes offline --check CLI', () => {
    const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'sync_campaigns.mjs'), '--check'], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);
  });
}

/* 2. End-to-end single-state (N=1) sync, offline --check, --from --check, and zero local path check */
await test('sync --from --write compiles pure packs, catalog, chapters, NY HTML, footer parity, and zero local paths', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const res = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path' });
    assert.equal(res.ok, true);
    assert.equal(res.catalogCount, 3);
    assert.equal(res.liveCount, 1);

    // Offline --check and --from --check both pass
    const offlineCheck = await syncCampaigns({ rootDir: platformRoot, write: false });
    assert.equal(offlineCheck.ok, true, `Offline check drifted: ${JSON.stringify(offlineCheck.drifted)}`);
    const fromCheck = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: false });
    assert.equal(fromCheck.ok, true, `From check drifted: ${JSON.stringify(fromCheck.drifted)}`);

    // Snapshot & catalog contain zero local filesystem paths
    const snapText = readFileSync(join(platformRoot, 'scripts', 'campaigns-snapshot.json'), 'utf8');
    const snap = JSON.parse(snapText);
    assert.equal(snap.sourceRepo, CANONICAL_CAMPAIGNS_REPO_URL);
    assert.ok(!snapText.includes(campaignsRepo), 'snapshot must not embed --from local directory path');
    assert.doesNotMatch(snapText, /(\/Users\/|\/home\/|\/Volumes\/|\\Users\\)/);

    // Pure packs & catalog
    assert.equal(existsSync(join(platformRoot, 'public', 'campaigns', 'human-review-first.json')), true);
    assert.equal(existsSync(join(platformRoot, 'public', 'campaigns', 'honest-pay-ranges.json')), true);
    assert.equal(existsSync(join(platformRoot, 'public', 'campaigns', 'ghost-jobs.json')), false);

    const catalog = JSON.parse(readFileSync(join(platformRoot, 'public', 'catalog.json'), 'utf8'));
    assert.deepEqual(checkCampaignCatalog(catalog), []);
    assert.deepEqual(catalog.items.map((i) => `${i.stage}:${i.slug}`), [
      'ready:human-review-first',
      'draft:honest-pay-ranges',
      'scoping:ghost-jobs'
    ]);

    const chapters = JSON.parse(readFileSync(join(platformRoot, 'public', 'chapters.json'), 'utf8'));
    assert.deepEqual(checkChapterRegistry(chapters), []);
    assert.equal(chapters.chapters[0].campaigns[0].campaign, 'video-gates');
    assert.equal(chapters.chapters[0].campaigns[0].url, '/ny/human-review-first/');

    const coverage = JSON.parse(readFileSync(join(platformRoot, 'public', 'coverage.json'), 'utf8'));
    assert.deepEqual(checkCoveragePack(coverage), []);
    assert.deepEqual(checkCoverageAgainstChapters(coverage, chapters), []);

    // Compiled NY HTML passes lintHtmlText and preserves key markers/meta/presets
    const nyHtml = readFileSync(join(platformRoot, 'public', 'ny', 'human-review-first', 'index.html'), 'utf8');
    assert.deepEqual(lintHtmlText(nyHtml, { relPath: 'public/ny/human-review-first/index.html' }), []);
    assert.match(nyHtml, /<meta name="campaign" content="video-gates">/);
    assert.match(nyHtml, /<meta name="hub-url" content="\.\.\/\.\.\/">/);
    assert.match(nyHtml, /<input[^>]*id="zip-code"[^>]*pattern="\^\(06390\|1\[0-4\]\[0-9\]\{3\}\)\$"/);
    assert.match(nyHtml, /<!-- copy:session/);
    assert.match(nyHtml, /<!-- copy:fork/);
    assert.match(nyHtml, /data-fallback-recipient/);
    assert.match(nyHtml, /December 31, 2027/);
    assert.match(nyHtml, /href="\.\.\/\.\.\/drafts\/human-review-first\/"[^>]*data-hub-link="drafts\/human-review-first\/"/);
    assertSocialSeoAndJsonLd(nyHtml, {
      relPath: 'public/ny/human-review-first/index.html',
      expectedCanonical: 'https://laborethics.org/ny/human-review-first/',
      expectedImage: 'https://laborethics.org/og/ny-human-review-first.png',
      expectedBreadcrumbs: [
        [1, 'Home', 'https://laborethics.org/'],
        [2, 'Human Review First NY', 'https://laborethics.org/ny/human-review-first/']
      ],
      expectedSpatialCoverage: 'New York',
      minCitations: 5
    });

    // Synced hub & drafts blocks + N=1 footer parity
    const hubHtml = readFileSync(join(platformRoot, 'public', 'index.html'), 'utf8');
    assert.match(hubHtml, /href="\.\/ny\/human-review-first\/"/);
    assert.ok(hubHtml.includes(formatHubCoverageLine(coverage)));

    const draftsHtml = readFileSync(join(platformRoot, 'public', 'drafts', 'index.html'), 'utf8');
    assert.match(draftsHtml, /data-campaign-slug="honest-pay-ranges" data-campaign-stage="draft"/);
    // The ledger is flat rows: each row carries an empty state line that drafts.js fills, and no boxed card
    assert.match(draftsHtml, /<li class="ledger-row" data-campaign-slug="human-review-first" data-campaign-stage="ready">/);
    assert.match(draftsHtml, /<p class="ledger-state-line" data-state-line hidden><\/p>/);
    assert.doesNotMatch(draftsHtml, /campaign-card|pipeline-state-banner/);
    assert.match(draftsHtml, /<summary>1 open question to settle before launch<\/summary>/);
    assert.match(draftsHtml, /data-campaign-slug="ghost-jobs" data-campaign-stage="scoping"/);

    const pages = collectPublicHtmlPages(platformRoot);
    assert.deepEqual(checkMastheadNavParity(pages), []);
    assert.deepEqual(checkFooterNavParity(pages), []);
    assert.ok(hubHtml.includes('Human Review First · NY'));
    for (const p of pages) {
      const footerMatch = p.html.match(/<footer\b[\s\S]*?<\/footer>/i);
      assert.ok(footerMatch, `${p.relPath} must have a <footer>`);
      const footerNavMatch = footerMatch[0].match(/<nav\b[^>]*class\s*=\s*["'][^"']*\bfooter-groups\b[^"']*["'][^>]*>[\s\S]*?<\/nav>/i);
      assert.ok(footerNavMatch, `${p.relPath} footer must have <nav class="footer-groups">`);
      assert.ok(footerNavMatch[0].includes('State Coverage'), `${p.relPath} footer must include State Coverage`);
      assert.ok(!footerNavMatch[0].includes('Human Review First · NY'), `${p.relPath} footer must not hardcode a campaign title`);
      assert.ok(!footerNavMatch[0].includes('/ny/human-review-first/'), `${p.relPath} footer must not link to a campaign page`);
    }

    // One compiled Brief Dossier per campaign (docs/PARTICIPATION.md §9), linked from the ledger
    for (const slug of ['human-review-first', 'honest-pay-ranges', 'ghost-jobs']) {
      const rel = `public/drafts/${slug}/index.html`;
      const dossier = readFileSync(join(platformRoot, rel), 'utf8');
      assert.deepEqual(lintHtmlText(dossier, { relPath: rel }), [], `${rel} must pass the HTML linter`);
      // One module script, one inert JSON data block, and one JSON-LD block; nothing executable is written inline
      const scripts = dossier.match(/<script\b[^>]*>/gi) || [];
      assert.deepEqual(scripts.sort(), [
        '<script type="application/json" id="dossier-data">',
        '<script type="application/ld+json">',
        '<script type="module" src="../../dossier.js">'
      ], `${rel} must ship only the dossier module, its data block, and JSON-LD`);
      assertSocialSeoAndJsonLd(dossier, {
        relPath: rel,
        expectedCanonical: `https://laborethics.org/drafts/${slug}/`,
        expectedImage: `https://laborethics.org/og/draft-${slug}.png`,
        expectedBreadcrumbs: [
          [1, 'Home', 'https://laborethics.org/'],
          [2, 'Proposals', 'https://laborethics.org/drafts/'],
          [3, slug === 'human-review-first' ? 'Human Review First' : slug === 'honest-pay-ranges' ? 'Honest Pay Ranges' : 'Ghost Jobs & Auto-Reposted Listings', `https://laborethics.org/drafts/${slug}/`]
        ],
        expectedLicense: 'https://creativecommons.org/publicdomain/zero/1.0/',
        minCitations: 1
      });
      const dataBlock = /<script type="application\/json" id="dossier-data">([\s\S]*?)<\/script>/.exec(dossier);
      assert.equal(JSON.parse(dataBlock[1]).slug, slug, `${rel} data block must describe its own brief`);
      assert.match(dossier, /<meta name="discussion-provider" content="none">/);
      // No switch file in this workspace: the brief page hands off to GitHub and names no database
      assert.match(dossier, /<meta name="intake-mode" content="static">/);
      assert.doesNotMatch(dossier, /<meta name="firebase-config"/);
      // Flat bands alternate white and ledger in rendered order, with no boxed cards
      const tones = [...dossier.matchAll(/<section[^>]*class="band band--(white|ledger)/g)].map((m) => m[1]);
      assert.ok(tones.length >= 4, `${rel} must be laid out as bands`);
      assert.ok(tones.every((tone, idx) => tone === (idx % 2 === 0 ? 'white' : 'ledger')), `${rel} bands must alternate`);
      assert.doesNotMatch(dossier, /campaign-card|ledger-section|pipeline-state-banner/);
      // The state picker stays hidden until dossier.js runs; the readout is complete without it
      assert.match(dossier, /<div class="state-picker" id="dossier-state-picker" hidden>/);
      assert.match(dossier, /<div id="dossier-state-readout" class="state-readout" data-status="open">\s*<h3>Status by State<\/h3>/);
      assert.match(dossier, /<p class="footer-note">CC0 1\.0 · <a href="https:\/\/github\.com\/laborethics\/campaigns\/tree\/main\/campaigns\//);
      assert.match(dossier, new RegExp(`<meta name="campaign-slug" content="${slug}">`));
      assert.match(dossier, /<ol class="dossier-stages" aria-label="Path to launch">/);
      assert.match(dossier, /aria-current="step"|data-state="done"/);
      assert.ok(draftsHtml.includes(`href="./${slug}/"`), `drafts ledger must link to ${slug} dossier`);
      assert.ok(pages.some((p) => p.relPath === rel), `${rel} must be part of footer parity`);
    }
    const readyDossier = readFileSync(join(platformRoot, 'public', 'drafts', 'human-review-first', 'index.html'), 'utf8');
    assert.match(readyDossier, /href="\.\.\/\.\.\/ny\/human-review-first\/"/);
    assert.match(readyDossier, /Live in NY/);
    // The launch checklist is worked out from the brief's data (docs/PARTICIPATION.md §9.3)
    assert.match(readyDossier, /<summary>Launch checklist · 4 of 5 checks complete<\/summary>/);
    assert.match(readyDossier, /<span class="check-done">Done · Live in NY<\/span>/);
    assert.match(readyDossier, /<span class="check-open">Open · No decision record on file<\/span>/);
    assert.match(readyDossier, /data-single="true"/);
    assert.doesNotMatch(readyDossier, /Decision History/);
    assert.match(readyDossier, /All policy questions were settled before launch\./);
    const draftDossier = readFileSync(join(platformRoot, 'public', 'drafts', 'honest-pay-ranges', 'index.html'), 'utf8');
    assert.match(draftDossier, /<span class="check-open">Open · 1 of 3<\/span>/, 'one dated source is short of three');
    assert.match(draftDossier, /<span class="check-open">Open · 1 still open<\/span>/);
    assert.match(draftDossier, /See the 1 state with an existing law on file/);
    assert.match(draftDossier, /No discussion thread has been opened for this brief yet\./);
    assert.match(draftDossier, /issues\/new\?template=01-share-receipt\.yml&amp;campaign=Honest\+Pay\+Ranges"/);
    const scopingDossier = readFileSync(join(platformRoot, 'public', 'drafts', 'ghost-jobs', 'index.html'), 'utf8');
    assert.doesNotMatch(scopingDossier, /dossier-asks/, 'a scoping brief has no asks band yet');
    assert.match(scopingDossier, /data-state="current" aria-current="step">\s*<span class="dossier-stage-num">01 · Now/);

    // A dossier left behind by a removed campaign is reported stale and deleted on --write
    mkdirSync(join(platformRoot, 'public', 'drafts', 'retired-brief'), { recursive: true });
    writeFileSync(join(platformRoot, 'public', 'drafts', 'retired-brief', 'index.html'), '<!DOCTYPE html>\n');
    const staleCheck = await syncCampaigns({ rootDir: platformRoot, write: false });
    assert.equal(staleCheck.ok, false);
    assert.ok(staleCheck.drifted.includes('public/drafts/retired-brief/index.html (stale)'));
    const staleWrite = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true });
    assert.ok(staleWrite.removed.includes('public/drafts/retired-brief/index.html'));
    assert.equal(existsSync(join(platformRoot, 'public', 'drafts', 'retired-brief', 'index.html')), false);

    // A compiled state campaign page left behind in public/<st>/<slug>/index.html is reported stale
    // and removed on --write (never patched in place), without flagging non-state 2-letter folders like public/og/.
    mkdirSync(join(platformRoot, 'public', 'ny', 'retired-campaign'), { recursive: true });
    writeFileSync(join(platformRoot, 'public', 'ny', 'retired-campaign', 'index.html'), '<!DOCTYPE html>\n');
    mkdirSync(join(platformRoot, 'public', 'ca', 'old-campaign'), { recursive: true });
    writeFileSync(join(platformRoot, 'public', 'ca', 'old-campaign', 'index.html'), '<!DOCTYPE html>\n');
    mkdirSync(join(platformRoot, 'public', 'og', 'preview'), { recursive: true });
    writeFileSync(
      join(platformRoot, 'public', 'og', 'preview', 'index.html'),
      '<!DOCTYPE html><html><body><footer class="site-footer"><nav class="footer-groups"></nav></footer></body></html>\n'
    );
    const staleCampaignCheck = await syncCampaigns({ rootDir: platformRoot, write: false });
    assert.equal(staleCampaignCheck.ok, false);
    assert.ok(staleCampaignCheck.drifted.includes('public/ny/retired-campaign/index.html (stale)'));
    assert.ok(staleCampaignCheck.drifted.includes('public/ca/old-campaign/index.html (stale)'));
    assert.ok(!staleCampaignCheck.drifted.includes('public/ny/retired-campaign/index.html'));
    assert.ok(!staleCampaignCheck.drifted.includes('public/ca/old-campaign/index.html'));
    assert.ok(!staleCampaignCheck.drifted.includes('public/og/preview/index.html (stale)'));
    const staleCampaignWrite = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true });
    assert.ok(staleCampaignWrite.removed.includes('public/ny/retired-campaign/index.html'));
    assert.ok(staleCampaignWrite.removed.includes('public/ca/old-campaign/index.html'));
    assert.equal(existsSync(join(platformRoot, 'public', 'ny', 'retired-campaign', 'index.html')), false);
    assert.equal(existsSync(join(platformRoot, 'public', 'ca', 'old-campaign', 'index.html')), false);
    assert.equal(existsSync(join(platformRoot, 'public', 'og', 'preview', 'index.html')), true);
    rmSync(join(platformRoot, 'public', 'og', 'preview'), { recursive: true, force: true });

    // Tampering is detected by offline --check
    writeFileSync(join(platformRoot, 'public', 'catalog.json'), '{"tampered":true}\n');
    const tampered = await syncCampaigns({ rootDir: platformRoot, write: false });
    assert.equal(tampered.ok, false);
    assert.ok(tampered.drifted.includes('public/catalog.json'));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/* 3. Phase 2 subdomain routing */
await test('routingMode "subdomain" flips chapters.json, hub-url, and buildHostingConfig targets', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const res = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'subdomain' });
    assert.equal(res.ok, true);

    const chapters = JSON.parse(readFileSync(join(platformRoot, 'public', 'chapters.json'), 'utf8'));
    assert.equal(chapters.chapters[0].campaigns[0].url, 'https://ny.laborethics.org/human-review-first/');

    const nyHtml = readFileSync(join(platformRoot, 'public', 'ny', 'human-review-first', 'index.html'), 'utf8');
    assert.match(nyHtml, /<meta name="hub-url" content="https:\/\/laborethics\.org\/">/);
    assert.match(nyHtml, /href="https:\/\/laborethics\.org\/drafts\/human-review-first\/"[^>]*data-hub-link="drafts\/human-review-first\/"/);
    assertSocialSeoAndJsonLd(nyHtml, {
      relPath: 'public/ny/human-review-first/index.html (subdomain)',
      expectedCanonical: 'https://ny.laborethics.org/human-review-first/',
      expectedImage: 'https://laborethics.org/og/ny-human-review-first.png',
      expectedBreadcrumbs: [
        [1, 'Home', 'https://laborethics.org/'],
        [2, 'Human Review First NY', 'https://ny.laborethics.org/human-review-first/']
      ],
      expectedSpatialCoverage: 'New York',
      minCitations: 5
    });

    const hubHtml = readFileSync(join(platformRoot, 'public', 'index.html'), 'utf8');
    assert.match(hubHtml, /href="https:\/\/ny\.laborethics\.org\/human-review-first\/"/);

    const hosting = buildHostingConfig(chapters);
    assert.ok(Array.isArray(hosting.hosting));
    assert.deepEqual(hosting.hosting.map((t) => t.target), ['hub', 'ny']);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/* 4. N >= 2 scaling: Ohio chapter firebase isolation, federated rules, and campaign-agnostic footers */
await test('second live chapter (OH firebase) generates isolated chapter rules and keeps all footers campaign-agnostic with State Coverage', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    // Human-confirm Ohio lead in coverage.json (prerequisite gate)
    const covPath = join(platformRoot, 'public', 'coverage.json');
    const cov = JSON.parse(readFileSync(covPath, 'utf8'));
    const oh = cov.regions.find((r) => r.code === 'US-OH');
    oh.status = 'active';
    oh.leadsCount = 1;
    oh.roles = { state_lead: 'filled', research: 'open', tech: 'open' };
    writeFileSync(covPath, `${JSON.stringify(cov, null, 2)}\n`);

    // Add isolated Ohio firebase-config.js
    mkdirSync(join(platformRoot, 'public', 'oh', 'human-review-first'), { recursive: true });
    writeFileSync(
      join(platformRoot, 'public', 'oh', 'human-review-first', 'firebase-config.js'),
      'export const FIREBASE_CONFIG = { projectId: "ohio-chapter-test-123", apiKey: "placeholder-key" };\nexport const USE_FIREBASE_EMULATORS = false;\n'
    );

    const ohOverlay = {
      schemaVersion: 1,
      campaignSlug: 'human-review-first',
      region: 'US-OH',
      rolloutStatus: 'live',
      operator: 'chapter',
      lastVerified: '2027-02-01',
      session: { badge: 'Active · 2027 Session', shortLabel: '2027' },
      loophole: {
        heading: "Why current Ohio law doesn't solve this:",
        body: 'Ohio has no statewide statute restricting mandatory pre-application video interviews.',
        sources: [{ label: 'ORC Ch. 4112', url: 'https://codes.ohio.gov/ohio-revised-code/chapter-4112', readDate: '2027-02-01' }]
      },
      organizerCredit: 'Organized by Ohio job seekers.',
      statewideOffices: [
        {
          name: 'Ohio Senate Workforce Committee',
          links: [{ label: 'Official committee page', url: 'https://www.ohiosenate.gov/committees/workforce-and-higher-education' }]
        }
      ],
      intake: { mode: 'firebase', zipExamples: '43215 or 44114' },
      privacy: {
        lastUpdated: 'February 2027',
        deletionDate: 'December 31, 2027',
        contactEmail: 'ohio-privacy@example.org',
        emailPurpose: 'We use it only for Ohio campaign updates.'
      }
    };
    writeFileSync(
      join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-oh.json'),
      `${JSON.stringify(ohOverlay, null, 2)}\n`
    );

    const res = await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true });
    assert.equal(res.liveCount, 2);

    // Federated rules generated for Ohio only; root rules untouched
    const ohFsPath = join(platformRoot, 'firebase', 'chapters', 'oh-human-review-first.firestore.rules');
    const ohStPath = join(platformRoot, 'firebase', 'chapters', 'oh-human-review-first.storage.rules');
    assert.equal(existsSync(ohFsPath), true);
    assert.equal(existsSync(ohStPath), true);

    const ohHtml = readFileSync(join(platformRoot, 'public', 'oh', 'human-review-first', 'index.html'), 'utf8');
    assert.deepEqual(lintHtmlText(ohHtml, { relPath: 'public/oh/human-review-first/index.html' }), []);
    assert.match(ohHtml, /<meta name="firebase-config" content="\.\.\/\.\.\/oh\/human-review-first\/firebase-config\.js">/);

    validateFirebasePageRules({
      relPath: 'public/oh/human-review-first/index.html',
      declaredRegion: 'US-OH',
      declaredCampaign: 'human-review-first',
      pattern: '^4[3-5][0-9]{3}$',
      operator: 'chapter',
      firestoreRules: readFileSync(ohFsPath, 'utf8'),
      storageRules: readFileSync(ohStPath, 'utf8'),
      firebaseConfigMeta: '../../oh/human-review-first/firebase-config.js',
      chapterProjectId: 'ohio-chapter-test-123',
      officialProjectId: 'jezebel-be8c3',
      rootFirestoreRules: readFileSync(join(platformRoot, 'firebase', 'firestore.rules'), 'utf8')
    });

    // Global masthead & campaign-agnostic footer with "State Coverage" across ALL pages
    const pages = collectPublicHtmlPages(platformRoot);
    assert.deepEqual(checkMastheadNavParity(pages), []);
    assert.deepEqual(checkFooterNavParity(pages), []);
    for (const p of pages) {
      assert.ok(p.html.includes('State Coverage'), `${p.relPath} footer should include State Coverage`);
      assert.ok(!p.html.includes('<li><a href="./" aria-current="page">Human Review First · NY</a></li>'),
        `${p.relPath} footer should never list a single state campaign`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/* 5. Compiler gatekeeper refusals */
await test('refuses missing coverage confirmation, excluded state, missing region pack, projectId collision, and unsafe HTML', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const ohOverlayBase = {
      schemaVersion: 1,
      campaignSlug: 'human-review-first',
      region: 'US-OH',
      rolloutStatus: 'live',
      operator: 'chapter',
      lastVerified: '2027-02-01',
      session: { badge: 'Active · 2027 Session', shortLabel: '2027' },
      loophole: {
        heading: 'Why Ohio law needs this:',
        body: 'No statewide ban.',
        sources: [{ label: 'ORC', url: 'https://codes.ohio.gov/', readDate: '2027-02-01' }]
      },
      organizerCredit: 'Organized by Ohio job seekers.',
      statewideOffices: [],
      intake: { mode: 'static' }
    };

    // (a) Refuses live OH when coverage.json still has leadsCount === 0
    writeFileSync(
      join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-oh.json'),
      `${JSON.stringify(ohOverlayBase, null, 2)}\n`
    );
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /coverage\.json must already have human-confirmed status "active" and leadsCount >= 1/
    );

    // (b) Refuses chapter firebase config colliding with official NY projectId
    const covPath = join(platformRoot, 'public', 'coverage.json');
    const cov = JSON.parse(readFileSync(covPath, 'utf8'));
    const oh = cov.regions.find((r) => r.code === 'US-OH');
    oh.status = 'active';
    oh.leadsCount = 1;
    oh.roles = { state_lead: 'filled', research: 'open', tech: 'open' };
    writeFileSync(covPath, `${JSON.stringify(cov, null, 2)}\n`);

    mkdirSync(join(platformRoot, 'public', 'oh', 'human-review-first'), { recursive: true });
    copyFileSync(
      join(platformRoot, 'public', 'ny', 'human-review-first', 'firebase-config.js'),
      join(platformRoot, 'public', 'oh', 'human-review-first', 'firebase-config.js')
    );
    const collidingOh = structuredClone(ohOverlayBase);
    collidingOh.intake = { mode: 'firebase' };
    collidingOh.privacy = {
      lastUpdated: 'February 2027',
      deletionDate: 'December 31, 2027',
      contactEmail: 'ohio@example.org',
      emailPurpose: 'Updates only.'
    };
    writeFileSync(
      join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-oh.json'),
      `${JSON.stringify(collidingOh, null, 2)}\n`
    );
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /collides with official hub\/NY Firebase project/
    );
    rmSync(join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-oh.json'));

    // (c) Refuses missing Region Pack for live CA
    const caOverlay = structuredClone(ohOverlayBase);
    caOverlay.region = 'US-CA';
    writeFileSync(
      join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-ca.json'),
      `${JSON.stringify(caOverlay, null, 2)}\n`
    );
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /missing public\/regions\/us-ca\.json/
    );
    rmSync(join(campaignsRepo, 'campaigns', 'human-review-first', 'states', 'us-ca.json'));

    // (d) Refuses live/verifying overlay on excluded state (US-NY on honest-pay-ranges)
    const payPath = join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'campaign.json');
    const payPack = JSON.parse(readFileSync(payPath, 'utf8'));
    payPack.stage = 'ready';
    payPack.status = 'active';
    delete payPack.draft;
    writeFileSync(payPath, `${JSON.stringify(payPack, null, 2)}\n`);
    mkdirSync(join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'states'), { recursive: true });
    const excludedOverlay = structuredClone(ohOverlayBase);
    excludedOverlay.campaignSlug = 'honest-pay-ranges';
    excludedOverlay.region = 'US-NY';
    excludedOverlay.rolloutStatus = 'verifying';
    writeFileSync(
      join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'states', 'us-ny.json'),
      `${JSON.stringify(excludedOverlay, null, 2)}\n`
    );
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /excluded state US-NY/
    );
    rmSync(join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'states', 'us-ny.json'));

    // (e) Refuses HTML/script injection in scoping pack
    const ghostPath = join(campaignsRepo, 'campaigns', 'ghost-jobs', 'scoping.json');
    const ghost = JSON.parse(readFileSync(ghostPath, 'utf8'));
    ghost.summary = 'Watch <script>alert(1)</script> listings';
    writeFileSync(ghostPath, `${JSON.stringify(ghost, null, 2)}\n`);
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /HTML markup or javascript: links/
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/* Discussion thread numbers (docs/PARTICIPATION.md §8.2) flow into catalog.json and dossier links */
await test('community.discussionNumber and openQuestionDiscussions link dossiers to exact threads and reject bad values', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const payPath = join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'campaign.json');
    const pay = JSON.parse(readFileSync(payPath, 'utf8'));
    pay.community.discussionNumber = 42;
    pay.community.openQuestionDiscussions = [43];
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);

    await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path' });
    const catalog = JSON.parse(readFileSync(join(platformRoot, 'public', 'catalog.json'), 'utf8'));
    const item = catalog.items.find((i) => i.slug === 'honest-pay-ranges');
    assert.equal(item.community.discussionNumber, 42);
    assert.deepEqual(item.community.openQuestionDiscussions, [43]);
    assert.deepEqual(checkCampaignCatalog(catalog), []);

    const dossier = readFileSync(join(platformRoot, 'public', 'drafts', 'honest-pay-ranges', 'index.html'), 'utf8');
    assert.match(dossier, /href="https:\/\/github\.com\/laborethics\/campaigns\/discussions\/42"/);
    assert.match(dossier, /href="https:\/\/github\.com\/laborethics\/campaigns\/discussions\/43"[^>]*>Discuss question 1 \(#43\) on GitHub/);
    assert.match(dossier, /This brief has one thread, #42, in laborethics\/campaigns on GitHub\./);
    assert.doesNotMatch(dossier, /No discussion thread has been opened/);
    const ledger = readFileSync(join(platformRoot, 'public', 'drafts', 'index.html'), 'utf8');
    assert.match(ledger, /href="https:\/\/github\.com\/laborethics\/campaigns\/discussions\/43"[^>]*>Discuss #43 on GitHub/);
    const ghostDossier = readFileSync(join(platformRoot, 'public', 'drafts', 'ghost-jobs', 'index.html'), 'utf8');
    assert.doesNotMatch(ghostDossier, /\/discussions\/\d+/, 'campaigns without thread numbers fall back to the Discussions index');

    // More thread numbers than open questions is refused
    pay.community.openQuestionDiscussions = [43, 44];
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /2 openQuestionDiscussions for 1 open question/
    );

    // Non-integer thread numbers fail pack validation
    pay.community.openQuestionDiscussions = [43];
    pay.community.discussionNumber = '42';
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /discussionNumber must be a positive whole number/
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/* Decision records (campaigns decisions/README.md) flow into catalog.json and the dossier checklist */
await test('community.decisions feeds the decision history and the computed launch checklist, and rejects bad paths', async () => {
  assert.deepEqual(parseDecisionRecordPath('decisions/2026-11-20-honest-pay-ranges-draft.md'), {
    path: 'decisions/2026-11-20-honest-pay-ranges-draft.md',
    date: '2026-11-20',
    type: 'draft'
  });
  assert.equal(parseDecisionRecordPath('decisions/2026-11-20-ghost-jobs-state-launch.md').type, 'state-launch');
  for (const bad of [
    'decisions/2026-13-01-ghost-jobs-draft.md',
    'decisions/2026-11-20-ghost-jobs-rumor.md',
    'decisions/README.md',
    '../decisions/2026-11-20-ghost-jobs-draft.md',
    'https://example.org/decisions/2026-11-20-ghost-jobs-draft.md',
    42
  ]) {
    assert.equal(parseDecisionRecordPath(bad), null, `${bad} must not parse as a decision record`);
  }

  // The checklist is a pure function of the brief's data
  const baseItem = {
    stage: 'draft',
    openQuestions: [],
    targeting: { scopeSummary: 'Specimen scope', states: {} },
    rollout: { liveStates: [], verifyingStates: [{ region: 'US-OH', name: 'Ohio' }] }
  };
  const src = (n) => ({ label: `Source ${n}`, url: `https://example.org/${n}`, readDate: '2026-12-01' });
  const thin = computePromotionChecklist({ item: baseItem, pack: { evidence: [{ sources: [src(1), src(2)] }] } });
  assert.deepEqual(thin.checks.map((c) => c.done), [false, true, true, false, false]);
  assert.equal(thin.checks[0].status, 'Open · 2 of 3');
  assert.equal(thin.checks[3].status, 'Open · 1 of 2 state teams');
  assert.equal(thin.doneCount, 2);
  const full = computePromotionChecklist({
    item: {
      ...baseItem,
      targeting: {
        scopeSummary: 'Specimen scope',
        states: { 'US-CA': { eligibility: 'excluded', reason: 'Specimen', sourceLabel: 'Specimen', sourceUrl: 'https://example.org/law', readDate: '2026-12-01' } }
      },
      rollout: { liveStates: [], verifyingStates: [{ region: 'US-OH', name: 'Ohio' }, { region: 'US-PA', name: 'Pennsylvania' }] }
    },
    pack: { sources: [src(1), src(2), src(3)] },
    decisions: [{ path: 'decisions/2026-12-01-specimen-promotion.md', date: '2026-12-01', type: 'promotion' }]
  });
  assert.deepEqual(full.checks.map((c) => c.done), [true, true, true, true, true]);
  assert.equal(full.checks[4].status, 'Done · Recorded December 1, 2026');
  const uncited = computePromotionChecklist({
    item: { ...baseItem, targeting: { scopeSummary: 'Specimen scope', states: { 'US-CA': { eligibility: 'excluded', reason: 'Specimen' } } } },
    pack: {}
  });
  assert.equal(uncited.checks[1].done, false);
  assert.equal(uncited.checks[1].status, 'Open · 0 of 1 have a source');

  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const payPath = join(campaignsRepo, 'campaigns', 'honest-pay-ranges', 'campaign.json');
    const pay = JSON.parse(readFileSync(payPath, 'utf8'));
    pay.community.decisions = [
      'decisions/2026-11-20-honest-pay-ranges-draft.md',
      'decisions/2026-12-02-honest-pay-ranges-correction.md'
    ];
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);

    await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path' });
    const catalog = JSON.parse(readFileSync(join(platformRoot, 'public', 'catalog.json'), 'utf8'));
    assert.deepEqual(catalog.items.find((i) => i.slug === 'honest-pay-ranges').community.decisions, pay.community.decisions);
    assert.deepEqual(checkCampaignCatalog(catalog), []);
    assert.equal(catalog.items.find((i) => i.slug === 'ghost-jobs').community.decisions, undefined);

    const dossier = readFileSync(join(platformRoot, 'public', 'drafts', 'honest-pay-ranges', 'index.html'), 'utf8');
    assert.match(dossier, /<summary>Launch checklist &amp; past decisions · 1 of 5 checks complete<\/summary>/);
    assert.match(dossier, /data-single="false"/);
    // Newest first, each linking to the record file in the campaigns repository
    const history = [...dossier.matchAll(/blob\/main\/(decisions\/[^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(history, [
      'decisions/2026-12-02-honest-pay-ranges-correction.md',
      'decisions/2026-11-20-honest-pay-ranges-draft.md'
    ]);
    assert.match(dossier, /<span class="check-open">Open · No decision record yet<\/span>/, 'a draft record is not a promotion record');

    // A promotion record completes the public-comment check
    pay.community.decisions.push('decisions/2026-12-10-honest-pay-ranges-promotion.md');
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);
    await syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path' });
    const promoted = readFileSync(join(platformRoot, 'public', 'drafts', 'honest-pay-ranges', 'index.html'), 'utf8');
    assert.match(promoted, /<span class="check-done">Done · Recorded December 10, 2026<\/span>/);

    // Repeated and malformed records are refused
    pay.community.decisions = ['decisions/2026-11-20-honest-pay-ranges-draft.md', 'decisions/2026-11-20-honest-pay-ranges-draft.md'];
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /community\.decisions/
    );
    pay.community.decisions = ['https://example.org/decisions/2026-11-20-honest-pay-ranges-draft.md'];
    writeFileSync(payPath, `${JSON.stringify(pay, null, 2)}\n`);
    await assert.rejects(
      () => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true }),
      /community\.decisions/
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

await test('site-wide switch sets the intake mode of every brief page and refuses unsafe settings', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const slugs = ['human-review-first', 'honest-pay-ranges', 'ghost-jobs'];
    const switchPath = join(platformRoot, ...BRIEF_INTAKE_FILE.split('/'));
    const writeSwitch = (value) => writeFileSync(switchPath, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
    const briefPage = (slug) => readFileSync(join(platformRoot, 'public', 'drafts', slug, 'index.html'), 'utf8');
    const officialConfig = join(platformRoot, 'public', 'ny', 'human-review-first', 'firebase-config.js');
    const hubConfigPath = '../../volunteer/firebase-config.js';
    const hubConfig = join(platformRoot, 'public', 'volunteer', 'firebase-config.js');
    const on = { schemaVersion: 1, mode: 'firebase', firebaseConfig: hubConfigPath };
    const sync = (extra = {}) => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path', ...extra });

    // The committed switch is valid, and the path it holds is the one the form would use
    const committed = JSON.parse(read(...BRIEF_INTAKE_FILE.split('/')));
    assert.equal(committed.schemaVersion, 1);
    assert.equal(committed.firebaseConfig, hubConfigPath);
    assert.equal(readBriefIntake(ROOT).mode, committed.mode);
    assert.match(BRIEF_INTAKE_FILE, /^firebase\//, 'the switch lives beside the rules, not at the repository root');

    // No switch file means static, which is what a fork without firebase/ gets
    assert.deepEqual(readBriefIntake(platformRoot), { mode: 'static', firebaseConfig: '' });
    const first = await sync();
    assert.equal(first.briefIntakeMode, 'static');

    // Static with a config path on file still emits no database tag
    writeSwitch({ schemaVersion: 1, about: 'Test switch.', mode: 'static', firebaseConfig: hubConfigPath });
    assert.equal((await syncCampaigns({ rootDir: platformRoot, write: false })).ok, true, 'a static switch changes nothing');

    // Turning the form on: the hub config must exist first
    writeSwitch(on);
    await assert.rejects(() => sync(), /Refusing firebase intake on brief pages: missing public\/volunteer\/firebase-config\.js/);
    copyFileSync(officialConfig, hubConfig);

    // The offline check sees the flipped switch as drift on every brief page, and nothing else
    const drift = await syncCampaigns({ rootDir: platformRoot, write: false });
    assert.equal(drift.ok, false);
    assert.deepEqual([...drift.drifted].sort(), slugs.map((slug) => `public/drafts/${slug}/index.html`).sort());

    // --write with no --from rebuilds from the committed snapshot, which is how a pause is applied
    const untouched = ['public/catalog.json', 'public/drafts/index.html', 'public/ny/human-review-first/index.html', 'scripts/campaigns-snapshot.json'];
    const before = untouched.map((rel) => readFileSync(join(platformRoot, rel), 'utf8'));
    const onResult = await syncCampaigns({ rootDir: platformRoot, write: true });
    assert.equal(onResult.briefIntakeMode, 'firebase');
    for (const slug of slugs) assert.ok(onResult.written.includes(`public/drafts/${slug}/index.html`));
    assert.deepEqual(untouched.map((rel) => readFileSync(join(platformRoot, rel), 'utf8')), before, 'the switch changes brief pages only');
    for (const slug of slugs) {
      const html = briefPage(slug);
      const rel = `public/drafts/${slug}/index.html`;
      assert.match(html, /<meta name="intake-mode" content="firebase">\n\s*<meta name="firebase-config" content="\.\.\/\.\.\/volunteer\/firebase-config\.js">/);
      assert.deepEqual(lintHtmlText(html, { relPath: rel }), [], `${rel} must pass the HTML linter in firebase mode`);
      // The page still ships the GitHub hand-off, so it works before the script runs and without it
      assert.match(html, /<a id="dossier-signal-link" class="btn-primary" href="https:\/\/github\.com\//);
      assert.doesNotMatch(html, /<form\b/, 'the form is built by dossier.js, never compiled into the page');
      const scripts = html.match(/<script\b[^>]*>/gi) || [];
      assert.equal(scripts.length, 3, `${rel} ships no extra script in firebase mode`);
    }
    assert.equal((await syncCampaigns({ rootDir: platformRoot, write: false })).ok, true);
    // The petition page is untouched by the brief-page switch
    assert.doesNotMatch(readFileSync(join(platformRoot, 'public', 'ny', 'human-review-first', 'index.html'), 'utf8'), /volunteer\/firebase-config\.js/);

    // Pausing: back to static, and every brief page loses both the mode and the database tag
    writeSwitch({ ...on, mode: 'static' });
    const offResult = await syncCampaigns({ rootDir: platformRoot, write: true });
    assert.equal(offResult.briefIntakeMode, 'static');
    for (const slug of slugs) {
      assert.match(briefPage(slug), /<meta name="intake-mode" content="static">/);
      assert.doesNotMatch(briefPage(slug), /<meta name="firebase-config"/);
    }

    // A config that names a different project than the official campaign page is refused
    writeFileSync(hubConfig, 'export const FIREBASE_CONFIG = { projectId: "demo-other-project" };\n');
    writeSwitch(on);
    await assert.rejects(() => sync(), /names another project than the official campaign page/);
    // So is a config with no project in it (the fork template)
    copyFileSync(join(platformRoot, 'public', 'firebase-config.js'), hubConfig);
    await assert.rejects(() => sync(), /non-empty projectId/);
    copyFileSync(officialConfig, hubConfig);

    // Malformed switches are refused in either mode, by the check as well as the write
    const refusals = [
      ['{ not json', /brief-intake\.json/],
      [[], /must be a JSON object/],
      [{ ...on, schemaVersion: 2 }, /schemaVersion must be 1/],
      [{ ...on, mode: 'on' }, /mode must be "static" or "firebase"/],
      [{ schemaVersion: 1, firebaseConfig: hubConfigPath }, /mode must be "static" or "firebase"/],
      [{ ...on, appCheck: true }, /unknown key\(s\): appCheck/],
      [{ ...on, about: 7 }, /about must be text/],
      [{ schemaVersion: 1, mode: 'firebase' }, /needs a firebaseConfig path/],
      [{ ...on, firebaseConfig: 'https://example.org/firebase-config.js' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '//example.org/firebase-config.js' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '/volunteer/firebase-config.js' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '../../../firebase-config.js' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '../../volunteer/../../firebase-config.js' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '../../volunteer/firebase-config.js?x=1' }, /firebaseConfig must be a path/],
      [{ ...on, firebaseConfig: '../../volunteer/firebase-config.json' }, /firebaseConfig must be a path/],
      [{ ...on, mode: 'static', firebaseConfig: 'javascript:alert(1)' }, /firebaseConfig must be a path/]
    ];
    for (const [value, pattern] of refusals) {
      writeSwitch(value);
      await assert.rejects(() => sync(), pattern, `write must refuse ${JSON.stringify(value)}`);
      await assert.rejects(() => syncCampaigns({ rootDir: platformRoot, write: false }), pattern, `check must refuse ${JSON.stringify(value)}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

await test('site-wide discussion switch controls click-to-load giscus panel compilation and refuses malformed configs', async () => {
  const { base, platformRoot, campaignsRepo } = makeTempWorkspace();
  try {
    const switchPath = join(platformRoot, ...BRIEF_DISCUSSIONS_FILE.split('/'));
    const writeSwitch = (value) => writeFileSync(switchPath, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
    const briefPage = (slug) => readFileSync(join(platformRoot, 'public', 'drafts', slug, 'index.html'), 'utf8');
    const sync = (extra = {}) => syncCampaigns({ rootDir: platformRoot, fromDir: campaignsRepo, write: true, routingMode: 'path', ...extra });

    // Committed switch matches schema and helper output (none or giscus)
    const committed = JSON.parse(read(...BRIEF_DISCUSSIONS_FILE.split('/')));
    assert.equal(committed.schemaVersion, 1);
    assert.ok(['none', 'giscus'].includes(committed.provider));
    assert.equal(readBriefDiscussions(ROOT).provider, committed.provider);

    // Pin a discussion thread on human-review-first only; leave honest-pay-ranges without one
    const hrfPath = join(campaignsRepo, 'campaigns', 'human-review-first', 'campaign.json');
    const hrf = JSON.parse(readFileSync(hrfPath, 'utf8'));
    hrf.community.discussionNumber = 7;
    writeFileSync(hrfPath, `${JSON.stringify(hrf, null, 2)}\n`);

    // Missing file defaults to none: link-only discussion strip, zero embed loader
    assert.deepEqual(readBriefDiscussions(platformRoot), { provider: 'none' });
    await sync();
    assert.match(briefPage('human-review-first'), /<meta name="discussion-provider" content="none">/);
    assert.match(briefPage('human-review-first'), /id="dossier-discussion"/);
    assert.doesNotMatch(briefPage('human-review-first'), /data-discussion-panel|discussion-embed\.js|<iframe/i);

    // Flipping provider to "giscus" wires the click-to-load panel on threads that exist
    writeSwitch({ schemaVersion: 1, about: 'Test giscus switch.', provider: 'giscus' });
    assert.equal((await syncCampaigns({ rootDir: platformRoot, write: false })).ok, false);
    await syncCampaigns({ rootDir: platformRoot, write: true });
    assert.equal((await syncCampaigns({ rootDir: platformRoot, write: false })).ok, true);

    const hrfHtml = briefPage('human-review-first');
    assert.match(hrfHtml, /<meta name="discussion-provider" content="giscus">/);
    assert.match(hrfHtml, /<script type="module" src="\.\.\/\.\.\/discussion-embed\.js"><\/script>/);
    assert.match(hrfHtml, /data-discussion-panel/);
    assert.match(hrfHtml, /data-giscus-repo="laborethics\/campaigns"/);
    assert.match(hrfHtml, /data-giscus-number="7"/);
    assert.match(hrfHtml, /data-load-discussion[^>]*hidden/);
    assert.match(hrfHtml, /Open it on GitHub instead/);
    assert.doesNotMatch(hrfHtml, /<iframe/i, 'never embed third-party iframes on initial static load');
    assert.deepEqual(lintHtmlText(hrfHtml, { relPath: 'public/drafts/human-review-first/index.html' }), []);

    // Brief without a thread falls back cleanly to provider=none and no loader script
    const payHtml = briefPage('honest-pay-ranges');
    assert.match(payHtml, /<meta name="discussion-provider" content="none">/);
    assert.match(payHtml, /class="discussion-none"/);
    assert.doesNotMatch(payHtml, /data-discussion-panel|discussion-embed\.js/);

    // State campaign page never gets giscus or discussion-embed.js
    const nyHtml = readFileSync(join(platformRoot, 'public', 'ny', 'human-review-first', 'index.html'), 'utf8');
    assert.doesNotMatch(nyHtml, /discussion-embed\.js|giscus/);

    // Malformed or unknown settings fail both --write and --check
    const refusals = [
      ['{ broken json', /brief-discussions\.json/],
      [[], /must be a JSON object/],
      [{ schemaVersion: 2, provider: 'giscus' }, /schemaVersion must be 1/],
      [{ schemaVersion: 1, provider: 'utterances' }, /provider must be "none" or "giscus"/],
      [{ schemaVersion: 1, provider: 'giscus', extraFlag: true }, /unknown key\(s\): extraFlag/],
      [{ schemaVersion: 1, provider: 'none', about: 99 }, /about must be text/]
    ];
    for (const [value, pattern] of refusals) {
      writeSwitch(value);
      await assert.rejects(() => sync(), pattern, `write must refuse ${JSON.stringify(value)}`);
      await assert.rejects(() => syncCampaigns({ rootDir: platformRoot, write: false }), pattern, `check must refuse ${JSON.stringify(value)}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

if (failures.length) {
  console.error(`\n${failures.length} campaign sync test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} campaign sync tests passed.`);
