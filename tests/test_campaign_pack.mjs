/* Checks the Campaign Pack, Scoping Pack, State Overlay, and Catalog validators,
   plus every shipped pack (public/campaigns/*.json or fallback campaigns/<slug>/campaign.json).

   Run from the project root, no emulator or install needed:
       node tests/test_campaign_pack.mjs */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const source = read('public', 'campaign.js');
const {
  CAMPAIGN_SCHEMA_VERSION,
  CAMPAIGN_STAGES,
  CAMPAIGN_STATUSES,
  RECOMMENDED_MAX_AGE_DAYS,
  campaignFreshness,
  campaignStage,
  campaignStatus,
  checkCampaignCatalog,
  checkCampaignPack,
  checkScopingPack,
  checkStateOverlay,
  isValidIsoDate,
  safeHttpsUrl
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    failures.push(`${name}\n      ${String(err.message).split('\n').join('\n      ')}`);
  }
}

const starterPath = existsSync(join(ROOT, 'public', 'campaigns', 'human-review-first.json'))
  ? ['public', 'campaigns', 'human-review-first.json']
  : ['campaigns', 'human-review-first', 'campaign.json'];
const cloneStarter = () => JSON.parse(read(...starterPath));

const validScoping = () => ({
  schemaVersion: 1,
  slug: 'ghost-jobs',
  stage: 'scoping',
  title: 'Ghost Jobs & Auto-Reposted Listings',
  headline: 'Curb Indefinite & Auto-Reposted Job Listings With No Active Hire.',
  summary: 'Early statutory research into listings kept open without active hiring.',
  license: 'CC0-1.0',
  lastVerified: '2026-12-13',
  targetScope: 'Initial statutory research focused on New York (S8877 / A6292A).',
  openQuestions: [
    'How to distinguish abandoned listings from bona fide specialized searches?'
  ],
  sources: [
    {
      label: 'NY State Senate Bill S8877 (2025-2026)',
      url: 'https://www.nysenate.gov/legislation/bills/2025/S8877',
      readDate: '2026-12-13'
    }
  ],
  community: {
    repoUrl: 'https://github.com/laborethics/campaigns',
    folderPath: 'campaigns/ghost-jobs',
    discussionUrl: 'https://github.com/laborethics/campaigns/discussions'
  }
});

const validStaticOverlay = () => ({
  schemaVersion: 1,
  campaignSlug: 'human-review-first',
  region: 'US-OH',
  rolloutStatus: 'live',
  operator: 'chapter',
  lastVerified: '2027-02-01',
  session: {
    badge: 'Active · 2027 Session',
    shortLabel: '2027'
  },
  loophole: {
    heading: "Why current Ohio law doesn't solve this:",
    body: 'Ohio has no statewide statute restricting mandatory pre-application video interviews.',
    sources: [
      {
        label: 'Ohio Revised Code Chapter 4112',
        url: 'https://codes.ohio.gov/ohio-revised-code/chapter-4112',
        readDate: '2027-02-01'
      }
    ]
  },
  organizerCredit: 'Organized by Ohio job seekers.',
  statewideOfficesHeading: 'Key Columbus Committees & Official Lookups',
  statewideOffices: [
    {
      name: 'Ohio Senate Workforce Committee',
      links: [
        {
          label: 'Official committee page',
          url: 'https://www.ohiosenate.gov/committees/workforce-and-higher-education'
        }
      ]
    }
  ],
  intake: {
    mode: 'static',
    zipExamples: '43215 or 44114'
  }
});

const validCatalog = () => ({
  schemaVersion: 1,
  campaignsRepoUrl: 'https://github.com/laborethics/campaigns',
  items: [
    {
      slug: 'human-review-first',
      stage: 'ready',
      title: 'Human Review First',
      headline: 'Stop Companies From Demanding Video Interviews Just to Apply.',
      summary: 'A three-part pre-hire labor standard.',
      lastVerified: '2026-12-11',
      license: 'CC0-1.0',
      proposals: [{ title: 'Let people apply first.', body: 'No upfront video required.' }],
      openQuestions: [],
      targeting: { defaultEligibility: 'open', scopeSummary: 'All 50 U.S. states and D.C.', states: {} },
      rollout: {
        liveStates: [
          {
            region: 'US-NY',
            name: 'New York',
            abbr: 'NY',
            title: 'Human Review First · NY',
            url: '/ny/human-review-first/',
            sessionBadge: 'Active · Jan 2027 Session',
            operator: 'official'
          }
        ],
        verifyingStates: []
      },
      community: {
        folderUrl: 'https://github.com/laborethics/campaigns/tree/main/campaigns/human-review-first',
        discussionUrl: 'https://github.com/laborethics/campaigns/discussions',
        issuesUrl: 'https://github.com/laborethics/campaigns/issues?q=is%3Aopen+label%3Ahuman-review-first',
        shareReceiptUrl: 'https://github.com/laborethics/campaigns/issues/new?template=01-share-receipt.yml',
        launchStateUrl: 'https://github.com/laborethics/campaigns/issues/new?template=03-launch-in-my-state.yml'
      }
    }
  ]
});

/* 1. Validator & freshness */
test('safeHttpsUrl accepts only valid https:// URLs', () => {
  assert.equal(safeHttpsUrl('https://example.org/terms'), 'https://example.org/terms');
  assert.equal(safeHttpsUrl('http://example.org/terms'), '');
  assert.equal(safeHttpsUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpsUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeHttpsUrl('not a url'), '');
});

test('isValidIsoDate rejects impossible calendar dates', () => {
  assert.equal(isValidIsoDate('2026-12-11'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('12/11/2026'), false);
  assert.equal(isValidIsoDate(''), false);
});

test('campaignFreshness flags packs older than RECOMMENDED_MAX_AGE_DAYS', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  const fresh = campaignFreshness({ lastVerified: '2026-12-01' }, now);
  assert.equal(fresh.stale, false);
  assert.equal(fresh.daysOld, 10);

  const old = campaignFreshness({ lastVerified: '2026-01-01' }, now);
  assert.equal(old.stale, true);
  assert.ok(old.daysOld > RECOMMENDED_MAX_AGE_DAYS);
});

test('campaignStatus and campaignStage handle legacy and two-axis fields', () => {
  assert.deepEqual(CAMPAIGN_STATUSES, ['draft', 'active']);
  assert.deepEqual(CAMPAIGN_STAGES, ['scoping', 'draft', 'ready']);
  assert.equal(campaignStatus({}), 'active');
  assert.equal(campaignStatus({ status: 'active' }), 'active');
  assert.equal(campaignStatus({ status: 'draft' }), 'draft');
  assert.equal(campaignStatus({ stage: 'draft' }), 'draft');
  assert.equal(campaignStage({}), 'ready');
  assert.equal(campaignStage({ status: 'draft' }), 'draft');
  assert.equal(campaignStage({ stage: 'scoping' }), 'scoping');
});

test('valid draft campaign pack with two-axis targeting, community, companyField, letterLine, and evidenceSection passes', () => {
  const draftPack = cloneStarter();
  draftPack.status = 'draft';
  draftPack.stage = 'draft';
  draftPack.targeting = {
    defaultEligibility: 'open',
    scopeSummary: 'Priority: U.S. states without a statewide job-posting pay-range law.',
    states: {
      'US-NY': {
        eligibility: 'excluded',
        reason: 'New York already requires base pay ranges under Labor Law § 194-b.',
        sourceLabel: 'NYS Labor Law § 194-b',
        sourceUrl: 'https://www.nysenate.gov/legislation/laws/LAB/194-B',
        readDate: '2026-12-13'
      }
    }
  };
  draftPack.community = {
    repoUrl: 'https://github.com/laborethics/campaigns',
    folderPath: 'campaigns/honest-pay-ranges',
    discussionUrl: 'https://github.com/laborethics/campaigns/discussions',
    issuesUrl: 'https://github.com/laborethics/campaigns/issues?q=is%3Aopen+label%3Ahonest-pay-ranges'
  };
  draftPack.companyField = {
    label: 'Company involved (optional)',
    placeholder: 'Optional — select a company',
    defaultLetterLine: 'I ran into this with {{company}}.',
    allowOtherFor: ['other']
  };
  draftPack.companyOptions[0].letterLine = 'I experienced this with Mercor directly.';
  draftPack.evidenceSection = {
    heading: 'Existing Laws & Loopholes',
    lead: 'Baseline statutes highlight remaining gaps.',
    disclaimer: 'Records checked as of December 2026.'
  };
  draftPack.draft = {
    stage: 'Initial Draft — Open for Volunteer Collaboration',
    targetScope: 'US states without statewide job-posting pay-range laws.',
    openQuestions: ['Which employer headcount threshold should be the default?'],
    promotionChecklist: ['Verify target state statutes against official legislature sources.']
  };
  assert.deepEqual(checkCampaignPack(draftPack), []);
});

test('valid scoping pack, state overlays (static + firebase), and catalog pass validation', () => {
  assert.deepEqual(checkScopingPack(validScoping()), []);
  assert.deepEqual(checkStateOverlay(validStaticOverlay()), []);

  const fbOverlay = validStaticOverlay();
  fbOverlay.region = 'US-NY';
  fbOverlay.operator = 'official';
  fbOverlay.intakeCampaignId = 'video-gates';
  fbOverlay.intake = { mode: 'firebase', zipExamples: '10001 or 14202' };
  fbOverlay.privacy = {
    lastUpdated: 'December 2026',
    deletionDate: 'December 31, 2027',
    contactEmail: 'privacy@laborethics.org',
    emailPurpose: 'We use it only to send you updates on this bill.'
  };
  fbOverlay.statewideOffices = [
    {
      name: 'NYS Senate Internet & Technology Committee',
      subtitle: 'Chair: Sen. Kristen Gonzalez',
      email: 'gonzalez@nysenate.gov',
      phones: 'Albany: 518-455-3250',
      fallbackRecipient: {
        committeeName: 'NYS Senate Internet & Technology Committee',
        committeeGreeting: 'Hello Senate Internet & Technology Committee staff,',
        committeePurpose: 'Sends a copy to the Senate tech committee staff.'
      },
      links: [
        { label: 'Official committee page', url: 'https://www.nysenate.gov/committees/internet-and-technology' }
      ]
    }
  ];
  assert.deepEqual(checkStateOverlay(fbOverlay), []);
  assert.deepEqual(checkCampaignCatalog(validCatalog()), []);
});

/* 2. Refusals */
const refusals = [
  ['wrong schemaVersion', (p) => { p.schemaVersion = CAMPAIGN_SCHEMA_VERSION + 1; }, 'schemaVersion'],
  ['uppercase slug', (p) => { p.slug = 'Human_Review'; }, 'slug'],
  ['missing lastVerified', (p) => { delete p.lastVerified; }, 'lastVerified'],
  ['impossible lastVerified date', (p) => { p.lastVerified = '2026-02-31'; }, 'lastVerified'],
  ['empty proposals list', (p) => { p.proposals = []; }, 'proposals'],
  ['evidence row with no sources', (p) => { p.evidence[0].sources = []; }, 'primary-source https:// URL'],
  ['evidence source using http://', (p) => { p.evidence[0].sources[0].url = 'http://example.org/tos'; }, 'valid https:// URL'],
  ['evidence source using javascript:', (p) => { p.evidence[0].sources[0].url = 'javascript:alert(1)'; }, 'valid https:// URL'],
  ['personal linkedin.com/in/ URL in evidence sources', (p) => { p.evidence[0].sources[0].url = 'https://www.linkedin.com/in/jane-recruiter'; }, 'linkedin.com/in/'],
  ['mailto: URL in evidence sources', (p) => { p.evidence[0].sources[0].url = 'mailto:recruiter@example.org'; }, 'mailto:'],
  ['HTML script tag in headline', (p) => { p.headline = 'Stop <script>alert(1)</script> abuse'; }, 'plain text'],
  ['HTML link tag in finePrint', (p) => { p.evidence[0].finePrint = 'Read <a href="https://evil.test">here</a>'; }, 'plain text'],
  ['javascript: text inside letter body', (p) => { p.letter.body = 'Click javascript:alert(1)'; }, 'plain text'],
  ['invalid recommendedMode', (p) => { p.recommendedMode = 'mysql'; }, 'recommendedMode'],
  ['duplicate companyOptions value', (p) => { p.companyOptions.push({ value: 'mercor', label: 'Mercor 2' }); }, 'duplicated'],
  ['HTML tag in companyOptions[].letterLine', (p) => { p.companyOptions[0].letterLine = '<b>Mercor</b>'; }, 'plain text'],
  ['missing letter object', (p) => { delete p.letter; }, 'letter is missing'],
  ['invalid status value', (p) => { p.status = 'archived'; }, 'status must be "draft" or "active"'],
  ['scoping stage inside campaign.json', (p) => { p.stage = 'scoping'; }, 'stage must be "draft" or "ready"'],
  ['stage "ready" conflicting with status "draft"', (p) => { p.stage = 'ready'; p.status = 'draft'; }, 'conflicts with status'],
  ['stage "draft" conflicting with status "active"', (p) => { p.stage = 'draft'; p.status = 'active'; }, 'conflicts with status'],
  ['draft metadata on active pack', (p) => { p.status = 'active'; p.stage = 'ready'; p.draft = { stage: 'Draft' }; }, 'draft metadata is only allowed when status is "draft"'],
  ['draft metadata when status is omitted', (p) => { delete p.status; delete p.stage; p.draft = { stage: 'Draft' }; }, 'draft metadata is only allowed when status is "draft"'],
  ['non-object draft metadata', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = ['not-an-object']; }, 'draft must be an object'],
  ['HTML tag in draft.stage', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { stage: '<b>Draft</b>' }; }, 'plain text'],
  ['HTML tag in draft.targetScope', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { targetScope: 'States <script>alert(1)</script>' }; }, 'plain text'],
  ['non-array draft.openQuestions', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { openQuestions: 'Question?' }; }, 'list of plain-text items'],
  ['empty item in draft.openQuestions', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { openQuestions: ['   '] }; }, 'missing or empty'],
  ['HTML tag in draft.openQuestions', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { openQuestions: ['<b>Why?</b>'] }; }, 'plain text'],
  ['non-array draft.promotionChecklist', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { promotionChecklist: 'Check' }; }, 'list of plain-text items'],
  ['javascript: link in draft.promotionChecklist', (p) => { p.status = 'draft'; p.stage = 'draft'; p.draft = { promotionChecklist: ['Run javascript:alert(1)'] }; }, 'plain text'],
  ['targeting with invalid defaultEligibility', (p) => { p.targeting = { defaultEligibility: 'all', scopeSummary: 'All', states: {} }; }, 'defaultEligibility'],
  ['excluded state missing reason', (p) => { p.targeting = { defaultEligibility: 'open', scopeSummary: 'US', states: { 'US-NY': { eligibility: 'excluded' } } }; }, 'reason is missing'],
  ['targeting state sourceUrl without readDate', (p) => {
    p.targeting = {
      defaultEligibility: 'open',
      scopeSummary: 'US',
      states: { 'US-NY': { eligibility: 'excluded', reason: 'Already law.', sourceLabel: 'Law', sourceUrl: 'https://www.nysenate.gov/' } }
    };
  }, 'readDate'],
  ['community folderPath escaping repo', (p) => {
    p.community = { repoUrl: 'https://github.com/laborethics/campaigns', folderPath: '../secret' };
  }, 'clean relative path']
];

for (const [name, damage, expected] of refusals) {
  test(`refuses ${name}`, () => {
    const pack = cloneStarter();
    damage(pack);
    const problems = checkCampaignPack(pack);
    assert.ok(
      problems.some((problem) => problem.includes(expected)),
      `expected a problem mentioning "${expected}", got ${JSON.stringify(problems)}`
    );
  });
}

test('refuses non-object packs', () => {
  for (const junk of [null, [], 'pack', 42]) {
    assert.notDeepEqual(checkCampaignPack(junk), []);
  }
});

test('scoping pack refusals', () => {
  const mutate = (fn) => {
    const s = validScoping();
    fn(s);
    return checkScopingPack(s);
  };
  assert.notDeepEqual(checkScopingPack(null), []);
  assert.ok(mutate((s) => { s.stage = 'draft'; }).some((m) => m.includes('scoping')));
  assert.ok(mutate((s) => { s.openQuestions = []; }).some((m) => m.includes('openQuestions')));
  assert.ok(mutate((s) => { s.sources[0].url = 'https://www.linkedin.com/in/someone'; }).some((m) => m.includes('linkedin.com/in/')));
  assert.ok(mutate((s) => { delete s.sources[0].readDate; }).some((m) => m.includes('readDate')));
  assert.ok(mutate((s) => { s.targetScope = '<script>x</script>'; }).some((m) => m.includes('plain text')));
});

test('state overlay refusals (including Finding #3 forbidden hubUrl)', () => {
  const mutate = (fn) => {
    const o = validStaticOverlay();
    fn(o);
    return checkStateOverlay(o);
  };
  assert.notDeepEqual(checkStateOverlay(null), []);
  assert.ok(mutate((o) => { o.hubUrl = '../../'; }).some((m) => m.includes('hubUrl')));
  assert.ok(mutate((o) => { o.intakeCampaignId = 'Video Gates!'; }).some((m) => m.includes('intakeCampaignId')));
  assert.ok(mutate((o) => { o.rolloutStatus = 'draft'; }).some((m) => m.includes('rolloutStatus')));
  assert.ok(mutate((o) => { o.operator = 'volunteer'; }).some((m) => m.includes('operator')));
  assert.ok(mutate((o) => { o.loophole.sources = []; }).some((m) => m.includes('primary-source')));
  assert.ok(mutate((o) => { o.intake.mode = 'firebase'; }).some((m) => m.includes('privacy is required')));
  assert.ok(mutate((o) => { o.page = { title: '<b>Bad</b>' }; }).some((m) => m.includes('plain text')));
});

test('campaign catalog refusals', () => {
  const mutate = (fn) => {
    const c = validCatalog();
    fn(c);
    return checkCampaignCatalog(c);
  };
  assert.notDeepEqual(checkCampaignCatalog(null), []);
  assert.ok(mutate((c) => { c.items.push(structuredClone(c.items[0])); }).some((m) => m.includes('duplicated')));
  assert.ok(mutate((c) => { c.items[0].stage = 'archived'; }).some((m) => m.includes('stage')));
  assert.ok(mutate((c) => { c.items[0].proposals = []; }).some((m) => m.includes('proposals')));
  assert.ok(mutate((c) => { c.items[0].rollout.liveStates[0].url = 'http://evil.test/ny'; }).some((m) => m.includes('url')));
  assert.ok(mutate((c) => { c.items[0].rollout.liveStates[0].url = 'javascript:alert(1)'; }).some((m) => m.includes('url')));
});

/* 3. Shipped Campaign Packs (public/campaigns/*.json after sync, or root campaigns/ pre-sync) */
const publicCampaignsDir = join(ROOT, 'public', 'campaigns');
const publicCampaignFiles = existsSync(publicCampaignsDir)
  ? readdirSync(publicCampaignsDir).filter((name) => name.endsWith('.json')).sort()
  : [];

const legacyCampaignsDir = join(ROOT, 'campaigns');
const legacyCampaignDirs = existsSync(legacyCampaignsDir)
  ? readdirSync(legacyCampaignsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(legacyCampaignsDir, entry.name, 'campaign.json')))
    .map((entry) => entry.name)
    .sort()
  : [];

test('at least one campaign pack is shipped', () => {
  assert.ok(
    publicCampaignFiles.length > 0 || legacyCampaignDirs.length > 0,
    'neither public/campaigns/*.json nor campaigns/<slug>/campaign.json holds a pack'
  );
});

const summaries = [];
if (publicCampaignFiles.length > 0) {
  for (const fileName of publicCampaignFiles) {
    const slug = fileName.replace(/\.json$/, '');
    const pack = JSON.parse(read('public', 'campaigns', fileName));

    test(`public/campaigns/${fileName} passes validation`, () => {
      assert.deepEqual(checkCampaignPack(pack), []);
    });

    test(`public/campaigns/${fileName} slug matches filename`, () => {
      assert.equal(pack.slug, slug);
    });

    const freshness = campaignFreshness(pack);
    const sourceCount = pack.evidence.reduce((sum, row) => sum + row.sources.length, 0);
    summaries.push(`${pack.slug} [${campaignStatus(pack)}]: ${pack.proposals.length} proposals, ${pack.evidence.length} evidence rows (${sourceCount} https sources), ${freshness.label}`);
  }
} else {
  for (const dirName of legacyCampaignDirs) {
    const pack = JSON.parse(read('campaigns', dirName, 'campaign.json'));

    test(`campaigns/${dirName}/campaign.json passes validation`, () => {
      assert.deepEqual(checkCampaignPack(pack), []);
    });

    test(`campaigns/${dirName}/campaign.json slug matches folder name`, () => {
      assert.equal(pack.slug, dirName);
    });

    const freshness = campaignFreshness(pack);
    const sourceCount = pack.evidence.reduce((sum, row) => sum + row.sources.length, 0);
    summaries.push(`${pack.slug} [${campaignStatus(pack)}]: ${pack.proposals.length} proposals, ${pack.evidence.length} evidence rows (${sourceCount} https sources), ${freshness.label}`);
  }
}

const catalogPath = join(ROOT, 'public', 'catalog.json');
if (existsSync(catalogPath)) {
  test('shipped public/catalog.json passes checkCampaignCatalog()', () => {
    const catalog = JSON.parse(read('public', 'catalog.json'));
    assert.deepEqual(checkCampaignCatalog(catalog), []);
  });
}

for (const line of summaries) console.log(line);
if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} campaign pack checks passed.`);
