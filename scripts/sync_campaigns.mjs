/* Static campaign sync compiler & offline CI lockfile verifier.

   Reads Campaign Packs (campaign.json), Scoping Packs (scoping.json), and per-state overlays
   (states/us-<st>.json) from an external laborethics/campaigns checkout (--from <dir>) or from the
   committed offline snapshot (scripts/campaigns-snapshot.json), enforces cross-layer gates, and
   compiles deterministic static assets into public/ and firebase/chapters/.

   Usage from repository root:
     node scripts/sync_campaigns.mjs --from <campaigns-repo-dir> --write [--routing-mode path|subdomain]
     node scripts/sync_campaigns.mjs --check
     node scripts/sync_campaigns.mjs --from <campaigns-repo-dir> --check [--routing-mode path|subdomain]
     node scripts/sync_campaigns.mjs --write

   --write without --from rebuilds every generated file from the committed snapshot. It pulls in
   no new brief data, so it is the way to apply a change made on this side only, such as the
   brief-page intake switch in firebase/brief-intake.json (an emergency pause uses it). */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(SCRIPT_DIR, '..');

const chaptersSource = readFileSync(join(DEFAULT_ROOT, 'public', 'chapters.js'), 'utf8');
const { TRUSTED_HUB_DOMAIN } = await import(
  `data:text/javascript;base64,${Buffer.from(chaptersSource).toString('base64')}`
);

export const CANONICAL_CAMPAIGNS_REPO_URL = 'https://github.com/laborethics/campaigns';
export const CANONICAL_HUB_URL = `https://${TRUSTED_HUB_DOMAIN}/`;
export const ROUTING_MODES = ['path', 'subdomain'];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATE_DIR_RE = /^[a-z]{2}$/;
const NON_STATE_PUBLIC_DIRS = new Set(['og', 'js']);
const isStateDir = (name) => STATE_DIR_RE.test(name) && !NON_STATE_PUBLIC_DIRS.has(name);
const isStateCampaignHtmlPath = (relFromRoot) => {
  const match = relFromRoot.match(/^public\/([^/]+)\/[^/]+\/index\.html$/);
  return Boolean(match && isStateDir(match[1]));
};
const STATE_FILE_RE = /^([a-z]{2}-[a-z0-9]{1,3})\.json$/;
const STAGE_ORDER = { ready: 0, draft: 1, scoping: 2 };
const SYNC_ACTIVE_START = '<!-- sync:active-campaigns:start -->';
const SYNC_ACTIVE_END = '<!-- sync:active-campaigns:end -->';
const SYNC_DRAFTS_START = '<!-- sync:drafts-ledger:start -->';
const SYNC_DRAFTS_END = '<!-- sync:drafts-ledger:end -->';

export const BRIEF_INTAKE_FILE = 'firebase/brief-intake.json';
export const BRIEF_INTAKE_MODES = ['static', 'firebase'];
const BRIEF_INTAKE_KEYS = ['schemaVersion', 'about', 'mode', 'firebaseConfig'];

export const BRIEF_DISCUSSIONS_FILE = 'scripts/brief-discussions.json';
export const BRIEF_DISCUSSION_PROVIDERS = ['none', 'giscus'];
const BRIEF_DISCUSSIONS_KEYS = ['schemaVersion', 'about', 'provider'];
// A brief page sits at public/drafts/<slug>/index.html, so its config path climbs two folders
// to the site root and then names a .js or .mjs file somewhere inside public/.
const BRIEF_FIREBASE_CONFIG_RE = /^\.\.\/\.\.\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.m?js$/;

function loadModuleFromRoot(rootDir, ...relParts) {
  const full = join(rootDir, ...relParts);
  return import(pathToFileURL(full).href);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function serializeJsonLd(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function safeJsonScript(obj) {
  return serializeJsonLd(obj);
}

function buildOrganizationJsonLd(canonicalOrigin) {
  return {
    '@type': 'Organization',
    '@id': `${canonicalOrigin}/#organization`,
    name: 'Labor Ethics',
    url: `${canonicalOrigin}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${canonicalOrigin}/icon-512.png`,
      width: 512,
      height: 512
    },
    sameAs: ['https://github.com/laborethics']
  };
}

function collectPrimarySourceUrls(pack, overlay = null) {
  const urls = new Set();
  const addUrl = (url) => {
    if (typeof url === 'string' && url.startsWith('https://')) {
      urls.add(url);
    }
  };
  for (const row of pack?.evidence || []) {
    for (const src of row?.sources || []) addUrl(src?.url);
  }
  for (const src of pack?.sources || []) addUrl(src?.url);
  for (const src of overlay?.loophole?.sources || []) addUrl(src?.url);
  for (const info of Object.values(pack?.targeting?.states || {})) {
    addUrl(info?.sourceUrl);
  }
  return [...urls];
}

function renderSocialAndSeoHead({
  canonicalUrl,
  ogType = 'article',
  title,
  description,
  imageUrl,
  imageAlt,
  jsonLd
}) {
  return [
    `  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    '  <meta name="robots" content="index, follow, max-image-preview:large">',
    `  <meta property="og:type" content="${escapeHtml(ogType)}">`,
    '  <meta property="og:site_name" content="Labor Ethics">',
    '  <meta property="og:locale" content="en_US">',
    `  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `  <meta property="og:title" content="${escapeHtml(title)}">`,
    `  <meta property="og:description" content="${escapeHtml(description)}">`,
    `  <meta property="og:image" content="${escapeHtml(imageUrl)}">`,
    '  <meta property="og:image:type" content="image/png">',
    '  <meta property="og:image:width" content="1200">',
    '  <meta property="og:image:height" content="630">',
    `  <meta property="og:image:alt" content="${escapeHtml(imageAlt)}">`,
    '  <meta name="twitter:card" content="summary_large_image">',
    `  <meta name="twitter:title" content="${escapeHtml(title)}">`,
    `  <meta name="twitter:description" content="${escapeHtml(description)}">`,
    `  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">`,
    `  <meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}">`,
    '  <script type="application/ld+json">',
    indentBlock(serializeJsonLd(jsonLd), 4),
    '  </script>',
    ''
  ].join('\n');
}

function formatJson(obj) {
  return `${JSON.stringify(obj, null, 2)}\n`;
}

function indentBlock(text, spaces) {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line ? `${pad}${line}` : line))
    .join('\n');
}

function formatReadDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return String(isoDate || '');
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(dt);
}

function readJson(filePath, label) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Error(`Invalid JSON in ${label}: ${err.message}`);
  }
}

function findHtmlFiles(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findHtmlFiles(full));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found.sort();
}

function extractProjectIdFromConfigJs(jsText, label) {
  const match = jsText.match(/\bprojectId\s*:\s*["']([^"']+)["']/);
  if (!match || !match[1].trim()) {
    throw new Error(`${label} must export FIREBASE_CONFIG with a non-empty projectId.`);
  }
  return match[1].trim();
}

function getOfficialProjectId(rootDir) {
  const candidates = [
    join(rootDir, 'public', 'ny', 'human-review-first', 'firebase-config.js'),
    join(rootDir, 'public', 'firebase-config.js')
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    const match = text.match(/\bprojectId\s*:\s*["']([^"']+)["']/);
    if (match && match[1].trim()) return match[1].trim();
  }
  return '';
}

/* The site-wide switch for the signal form on brief pages (docs/PARTICIPATION.md section 10).
   One tracked file sets <meta name="intake-mode"> on every /drafts/<slug>/ page at once, so
   the form can be turned on, or paused, without touching a brief.

     "static"   The page hands off to the public receipt form on GitHub and loads no database
                code. This is the answer when the file is missing, so a fork that deleted
                firebase/ needs to do nothing.
     "firebase" The page shows the no-login form and writes to the draftSignals collection of
                the project named by "firebaseConfig". That has to be the project the root
                firebase/firestore.rules are deployed to, so the path is checked here: the
                file must exist, name a project, and name the same project as the official
                campaign page when there is one. */
export function readBriefIntake(rootDir, officialProjectId = '') {
  const full = join(rootDir, ...BRIEF_INTAKE_FILE.split('/'));
  if (!existsSync(full)) return { mode: 'static', firebaseConfig: '' };

  const raw = readJson(full, BRIEF_INTAKE_FILE);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${BRIEF_INTAKE_FILE} must be a JSON object.`);
  }
  const unknown = Object.keys(raw).filter((key) => !BRIEF_INTAKE_KEYS.includes(key));
  if (unknown.length) {
    throw new Error(`${BRIEF_INTAKE_FILE} has unknown key(s): ${unknown.join(', ')}.`);
  }
  if (raw.schemaVersion !== 1) {
    throw new Error(`${BRIEF_INTAKE_FILE} schemaVersion must be 1 (got ${JSON.stringify(raw.schemaVersion)}).`);
  }
  if (!BRIEF_INTAKE_MODES.includes(raw.mode)) {
    throw new Error(`${BRIEF_INTAKE_FILE} mode must be "static" or "firebase" (got ${JSON.stringify(raw.mode)}).`);
  }
  if (raw.about !== undefined && typeof raw.about !== 'string') {
    throw new Error(`${BRIEF_INTAKE_FILE} about must be text.`);
  }
  const firebaseConfig = raw.firebaseConfig === undefined ? '' : raw.firebaseConfig;
  if (typeof firebaseConfig !== 'string' || (firebaseConfig && !BRIEF_FIREBASE_CONFIG_RE.test(firebaseConfig))) {
    throw new Error(`${BRIEF_INTAKE_FILE} firebaseConfig must be a path such as "../../volunteer/firebase-config.js": two folders up from a brief page, then a .js or .mjs file inside public/.`);
  }
  if (raw.mode === 'static') return { mode: 'static', firebaseConfig };

  if (!firebaseConfig) {
    throw new Error(`${BRIEF_INTAKE_FILE} mode "firebase" needs a firebaseConfig path.`);
  }
  const cfgRel = `public/${firebaseConfig.slice('../../'.length)}`;
  const cfgFull = join(rootDir, ...cfgRel.split('/'));
  if (!existsSync(cfgFull)) {
    throw new Error(`Refusing firebase intake on brief pages: missing ${cfgRel}.`);
  }
  const projectId = extractProjectIdFromConfigJs(readFileSync(cfgFull, 'utf8'), cfgRel);
  if (officialProjectId && projectId !== officialProjectId) {
    throw new Error(`Refusing firebase intake on brief pages: ${cfgRel} names another project than the official campaign page. Signals belong on the hub project, where the root firebase/firestore.rules are deployed.`);
  }
  return { mode: 'firebase', firebaseConfig };
}

/* Site-wide switch for the embedded discussion panel on brief pages (docs/PARTICIPATION.md §11).
   One tracked file sets <meta name="discussion-provider"> on every /drafts/<slug>/ page at once.
     "none"    Links to GitHub Discussions only; strict CSP everywhere (also the fallback if missing).
     "giscus"  Adds the click-to-load self-hosted loader and path-scoped /drafts/** CSP. */
export function readBriefDiscussions(rootDir) {
  const full = join(rootDir, ...BRIEF_DISCUSSIONS_FILE.split('/'));
  if (!existsSync(full)) return { provider: 'none' };

  const raw = readJson(full, BRIEF_DISCUSSIONS_FILE);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${BRIEF_DISCUSSIONS_FILE} must be a JSON object.`);
  }
  const unknown = Object.keys(raw).filter((key) => !BRIEF_DISCUSSIONS_KEYS.includes(key));
  if (unknown.length) {
    throw new Error(`${BRIEF_DISCUSSIONS_FILE} has unknown key(s): ${unknown.join(', ')}.`);
  }
  if (raw.schemaVersion !== 1) {
    throw new Error(`${BRIEF_DISCUSSIONS_FILE} schemaVersion must be 1 (got ${JSON.stringify(raw.schemaVersion)}).`);
  }
  if (!BRIEF_DISCUSSION_PROVIDERS.includes(raw.provider)) {
    throw new Error(`${BRIEF_DISCUSSIONS_FILE} provider must be "none" or "giscus" (got ${JSON.stringify(raw.provider)}).`);
  }
  if (raw.about !== undefined && typeof raw.about !== 'string') {
    throw new Error(`${BRIEF_DISCUSSIONS_FILE} about must be text.`);
  }
  return { provider: raw.provider };
}

function readGitCommit(dir) {
  const res = spawnSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (res.status === 0 && /^[0-9a-f]{40}$/i.test((res.stdout || '').trim())) {
    return res.stdout.trim();
  }
  return 'local-snapshot';
}

function loadFromCampaignsDir(fromDir, validators) {
  const absFrom = resolve(fromDir);
  const campaignsRoot = join(absFrom, 'campaigns');
  if (!existsSync(campaignsRoot)) {
    throw new Error(`Missing campaigns/ directory inside ${absFrom}`);
  }

  const campaigns = {};
  const scoping = {};
  const stateOverlays = {};

  const dirs = readdirSync(campaignsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();

  if (dirs.length === 0) {
    throw new Error('No campaign folders found inside campaigns/');
  }

  for (const slug of dirs) {
    if (!SLUG_RE.test(slug)) {
      throw new Error(`Invalid campaign folder name "${slug}" (must be lowercase hyphenated).`);
    }
    const dirPath = join(campaignsRoot, slug);
    const campaignPath = join(dirPath, 'campaign.json');
    const scopingPath = join(dirPath, 'scoping.json');
    const hasCampaign = existsSync(campaignPath);
    const hasScoping = existsSync(scopingPath);

    if (hasCampaign && hasScoping) {
      throw new Error(`campaigns/${slug}/ contains both campaign.json and scoping.json; keep only one.`);
    }
    if (!hasCampaign && !hasScoping) {
      continue;
    }

    if (hasCampaign) {
      const pack = readJson(campaignPath, `campaigns/${slug}/campaign.json`);
      const problems = validators.checkCampaignPack(pack);
      if (problems.length) {
        throw new Error(`Invalid campaigns/${slug}/campaign.json: ${problems.join('; ')}`);
      }
      if (pack.slug !== slug) {
        throw new Error(`campaigns/${slug}/campaign.json slug "${pack.slug}" does not match folder "${slug}".`);
      }
      campaigns[slug] = pack;
    } else {
      const pack = readJson(scopingPath, `campaigns/${slug}/scoping.json`);
      const problems = validators.checkScopingPack(pack);
      if (problems.length) {
        throw new Error(`Invalid campaigns/${slug}/scoping.json: ${problems.join('; ')}`);
      }
      if (pack.slug !== slug) {
        throw new Error(`campaigns/${slug}/scoping.json slug "${pack.slug}" does not match folder "${slug}".`);
      }
      scoping[slug] = pack;
    }

    const statesDir = join(dirPath, 'states');
    if (existsSync(statesDir)) {
      const stateFiles = readdirSync(statesDir)
        .filter((name) => name.endsWith('.json'))
        .sort();
      if (stateFiles.length > 0 && hasScoping) {
        throw new Error(`campaigns/${slug}/ is in scoping stage and cannot ship state overlays.`);
      }
      for (const fileName of stateFiles) {
        const match = fileName.match(STATE_FILE_RE);
        if (!match) {
          throw new Error(`Invalid state overlay filename campaigns/${slug}/states/${fileName} (expected us-<st>.json).`);
        }
        const overlay = readJson(join(statesDir, fileName), `campaigns/${slug}/states/${fileName}`);
        const problems = validators.checkStateOverlay(overlay);
        if (problems.length) {
          throw new Error(`Invalid campaigns/${slug}/states/${fileName}: ${problems.join('; ')}`);
        }
        if (overlay.campaignSlug !== slug) {
          throw new Error(`campaigns/${slug}/states/${fileName} campaignSlug "${overlay.campaignSlug}" does not match "${slug}".`);
        }
        if (overlay.region.toLowerCase() !== match[1]) {
          throw new Error(`campaigns/${slug}/states/${fileName} region "${overlay.region}" does not match filename "${fileName}".`);
        }
        stateOverlays[slug] ??= {};
        stateOverlays[slug][overlay.region] = overlay;
      }
    }
  }

  return {
    schemaVersion: 1,
    sourceRepo: CANONICAL_CAMPAIGNS_REPO_URL,
    sourceCommit: readGitCommit(absFrom),
    campaigns,
    scoping,
    stateOverlays
  };
}

function loadFromSnapshot(rootDir, validators) {
  const snapPath = join(rootDir, 'scripts', 'campaigns-snapshot.json');
  if (!existsSync(snapPath)) {
    throw new Error('Missing scripts/campaigns-snapshot.json. Run sync_campaigns.mjs --from <campaigns-repo> --write first.');
  }
  const snap = readJson(snapPath, 'scripts/campaigns-snapshot.json');
  if (snap?.schemaVersion !== 1) {
    throw new Error(`Invalid scripts/campaigns-snapshot.json schemaVersion: ${JSON.stringify(snap?.schemaVersion)}`);
  }
  if (!validators.safeHttpsUrl(snap.sourceRepo)) {
    throw new Error('scripts/campaigns-snapshot.json sourceRepo must be a valid https:// URL.');
  }
  for (const [slug, pack] of Object.entries(snap.campaigns || {})) {
    const problems = validators.checkCampaignPack(pack);
    if (problems.length) throw new Error(`Snapshot campaign ${slug} invalid: ${problems.join('; ')}`);
    if (pack.slug !== slug) throw new Error(`Snapshot campaign key "${slug}" !== slug "${pack.slug}"`);
  }
  for (const [slug, pack] of Object.entries(snap.scoping || {})) {
    const problems = validators.checkScopingPack(pack);
    if (problems.length) throw new Error(`Snapshot scoping ${slug} invalid: ${problems.join('; ')}`);
    if (pack.slug !== slug) throw new Error(`Snapshot scoping key "${slug}" !== slug "${pack.slug}"`);
  }
  for (const [slug, overlays] of Object.entries(snap.stateOverlays || {})) {
    if (!snap.campaigns?.[slug]) throw new Error(`Snapshot stateOverlays["${slug}"] has no matching campaign.`);
    for (const [region, overlay] of Object.entries(overlays || {})) {
      const problems = validators.checkStateOverlay(overlay);
      if (problems.length) throw new Error(`Snapshot overlay ${slug}/${region} invalid: ${problems.join('; ')}`);
      if (overlay.region !== region || overlay.campaignSlug !== slug) {
        throw new Error(`Snapshot overlay ${slug}/${region} has mismatched region or campaignSlug.`);
      }
    }
  }
  return snap;
}

function resolveCampaignUrls(slug, overlay, regionPack, routingMode, subdomainRegions) {
  const st = overlay.region.slice(3).toLowerCase();
  const isSubdomain = routingMode === 'subdomain' || subdomainRegions.includes(overlay.region);
  const url = isSubdomain ? `https://${st}.${TRUSTED_HUB_DOMAIN}/${slug}/` : `/${st}/${slug}/`;
  const hubMeta = isSubdomain ? CANONICAL_HUB_URL : '../../';
  const title = overlay.page?.shortTitle || `${overlay._campaignTitle} · ${regionPack.region.abbr}`;
  return { st, isSubdomain, url, hubMeta, title };
}

function buildCommunityLinks(pack, slug) {
  const repoUrl = pack.community?.repoUrl || CANONICAL_CAMPAIGNS_REPO_URL;
  const folderPath = pack.community?.folderPath || `campaigns/${slug}`;
  const links = {
    folderUrl: `${repoUrl}/tree/main/${folderPath}`,
    discussionUrl: pack.community?.discussionUrl || `${repoUrl}/discussions`,
    issuesUrl: pack.community?.issuesUrl || `${repoUrl}/issues?q=is%3Aopen+label%3A${encodeURIComponent(slug)}`,
    shareReceiptUrl: `${repoUrl}/issues/new?template=01-share-receipt.yml`,
    launchStateUrl: `${repoUrl}/issues/new?template=03-launch-in-my-state.yml`
  };
  // Optional GitHub Discussion thread numbers (docs/PARTICIPATION.md §8.2), passed through only when set.
  if (Number.isInteger(pack.community?.discussionNumber)) {
    links.discussionNumber = pack.community.discussionNumber;
  }
  if (Array.isArray(pack.community?.openQuestionDiscussions)) {
    const questions = Array.isArray(pack.draft?.openQuestions) ? pack.draft.openQuestions
      : (Array.isArray(pack.openQuestions) ? pack.openQuestions : []);
    if (pack.community.openQuestionDiscussions.length > questions.length) {
      throw new Error(`campaigns/${slug} lists ${pack.community.openQuestionDiscussions.length} openQuestionDiscussions for ${questions.length} open question(s).`);
    }
    links.openQuestionDiscussions = [...pack.community.openQuestionDiscussions];
  }
  // Optional decision records (docs/PARTICIPATION.md §5.6): repository-relative paths, validated
  // by public/campaign.js before this point and passed through only when the pack lists any.
  if (Array.isArray(pack.community?.decisions) && pack.community.decisions.length) {
    links.decisions = [...pack.community.decisions];
  }
  return links;
}

function discussionThreadUrl(campaignsRepoUrl, number) {
  return Number.isInteger(number) && number > 0 ? `${campaignsRepoUrl}/discussions/${number}` : '';
}

function defaultPresetsForState(campaign, overlay, regionPack) {
  const regionName = regionPack.region.name;
  const regionLong = regionPack.region.longName || regionName;
  const sessionLabel = overlay.session.shortLabel;
  const subject = campaign.letter.subject.includes(sessionLabel)
    ? campaign.letter.subject
    : `${campaign.letter.subject} (${sessionLabel})`;
  const proposalLines = campaign.proposals
    .map((p, idx) => `${idx + 1}. ${p.title} ${p.body}`)
    .join('\n');

  const shortMiddle = `${campaign.summary}\n\n${regionLong} should pass "${campaign.title}":\n${proposalLines}`;
  const detailedMiddle = `${campaign.summary}\n\n${overlay.loophole.heading} ${overlay.loophole.body}\n\n${regionLong} should pass "${campaign.title}":\n${proposalLines}\n\nCould I schedule 15 minutes with your staff to share examples from ${regionName} job seekers?`;

  return {
    short: {
      id: 'short',
      label: 'Short request',
      subject,
      openerWithLocation: `I live in {{location}} and I'm writing to ask your office to support "${campaign.title}" (${sessionLabel}).`,
      openerWithoutLocation: `I'm a ${regionLong} resident writing to ask your office to support "${campaign.title}" (${sessionLabel}).`,
      middle: shortMiddle,
      signoff: 'Thanks'
    },
    detailed: {
      id: 'detailed',
      label: 'Detailed policy + meeting request',
      subject,
      openerWithLocation: `I live in {{location}} and I'm writing to ask your office to support "${campaign.title}" (${sessionLabel}).`,
      openerWithoutLocation: `I'm a ${regionLong} resident writing to ask your office to support "${campaign.title}" (${sessionLabel}).`,
      middle: detailedMiddle,
      signoff: 'Thanks'
    }
  };
}

function renderStatewideOfficesHtml(offices) {
  return offices.map((office) => {
    const lines = [];
    lines.push('              <li>');
    if (office.subtitle) {
      lines.push('                <!-- copy:session — committee chair status for upcoming session -->');
    }
    lines.push('                <div class="rep-head">');
    lines.push(`                  <strong>${escapeHtml(office.name)}</strong>`);
    if (office.subtitle) {
      lines.push(`                  <span>${escapeHtml(office.subtitle)}</span>`);
    }
    lines.push('                </div>');
    lines.push('                <div class="rep-links">');
    if (office.email) {
      const attrs = [`href="mailto:${escapeHtml(office.email)}"`];
      const fb = typeof office.fallbackRecipient === 'object' ? office.fallbackRecipient : {};
      const committeeName = fb.committeeName || office.committeeName || '';
      const committeeGreeting = fb.committeeGreeting || office.committeeGreeting || '';
      const committeePurpose = fb.committeePurpose || office.committeePurpose || '';
      if (office.fallbackRecipient || committeeName || committeeGreeting || committeePurpose) {
        attrs.push('data-fallback-recipient');
        if (committeeName) attrs.push(`data-committee-name="${escapeHtml(committeeName)}"`);
        if (committeeGreeting) attrs.push(`data-committee-greeting="${escapeHtml(committeeGreeting)}"`);
        if (committeePurpose) attrs.push(`data-committee-purpose="${escapeHtml(committeePurpose)}"`);
      }
      lines.push('                  <a');
      for (const attr of attrs) lines.push(`                    ${attr}`);
      lines.push(`                  >${escapeHtml(office.email)}</a>`);
    }
    if (office.phones) {
      lines.push(`                  <span>${escapeHtml(office.phones)}</span>`);
    }
    for (const link of office.links || []) {
      if (link.srHint) {
        lines.push(`                  <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)} <span class="visually-hidden">${escapeHtml(link.srHint)}</span></a>`);
      } else if (link.ariaLabel) {
        lines.push(`                  <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(link.ariaLabel)}">${escapeHtml(link.label)}</a>`);
      } else {
        lines.push(`                  <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a>`);
      }
    }
    lines.push('                </div>');
    lines.push('              </li>');
    return lines.join('\n');
  }).join('\n');
}

function renderEvidenceSourcesFootnote(campaign, overlay) {
  const readDates = new Set();
  const parts = [];
  for (const row of campaign.evidence) {
    const linkList = row.sources
      .map((src) => {
        if (src.readDate) readDates.add(src.readDate);
        return `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.label)}</a>`;
      })
      .join(', ');
    parts.push(`${escapeHtml(row.entity)}: ${linkList}`);
  }
  const dateLabel = overlay.evidenceSectionOverride?.sourcesReadDate
    ? `Sources, read ${escapeHtml(overlay.evidenceSectionOverride.sourcesReadDate)}`
    : (readDates.size === 1
      ? `Sources, read ${escapeHtml(formatReadDate([...readDates][0]))}`
      : 'Sources');
  return `${dateLabel}: ${parts.join('; ')}.`;
}

function makeHubLinkHelpers({ relPrefix, currentRelPath, routingMode }) {
  const isCampaignPage = /^[a-z]{2}\/[^/]+\/index\.html$/.test(currentRelPath);
  const hubHref = (subpath) => {
    if (isCampaignPage) {
      return routingMode === 'subdomain'
        ? `${CANONICAL_HUB_URL}${subpath}`
        : `../../${subpath}`;
    }
    return subpath.startsWith('#') && currentRelPath === 'index.html' ? subpath : `${relPrefix}${subpath}`;
  };
  const hubAttr = (subpath) => (isCampaignPage ? ` data-hub-link="${escapeHtml(subpath)}"` : '');
  return { isCampaignPage, hubHref, hubAttr };
}

function renderMenuAndDirectoryHtml({
  relPrefix,
  currentRelPath,
  catalogItems = [],
  liveRollouts = [],
  routingMode = 'path',
  directoryId = 'site-directory',
  localJumps = []
}) {
  const { isCampaignPage, hubHref, hubAttr } = makeHubLinkHelpers({ relPrefix, currentRelPath, routingMode });
  const dirLink = (targetRelDir, label, tag = '') => {
    const targetFile = `${targetRelDir}index.html`;
    const tagHtml = tag ? `<span class="site-directory-tag">${escapeHtml(tag)}</span>` : '';
    if (currentRelPath === targetFile) {
      return `<a href="./" aria-current="page"><span>${escapeHtml(label)}</span>${tagHtml}</a>`;
    }
    return `<a href="${escapeHtml(hubHref(targetRelDir))}"${hubAttr(targetRelDir)}><span>${escapeHtml(label)}</span>${tagHtml}</a>`;
  };

  const liveCampaignLinks = liveRollouts.map((live) => {
    const liveFile = `${live.st}/${live.slug}/index.html`;
    if (currentRelPath === liveFile) {
      return `                <li><a href="./" aria-current="page"><span>${escapeHtml(live.title)}</span><span class="site-directory-tag">Live</span></a></li>`;
    }
    let target = live.url;
    if (live.url.startsWith('/')) {
      target = isCampaignPage && routingMode === 'subdomain'
        ? `${CANONICAL_HUB_URL}${live.url.slice(1)}`
        : `${relPrefix}${live.url.slice(1)}`;
    }
    return `                <li><a href="${escapeHtml(target)}"><span>${escapeHtml(live.title)}</span><span class="site-directory-tag">Live</span></a></li>`;
  }).join('\n');

  const proposalLinks = catalogItems.map((item) => {
    const stageTag = item.stage === 'ready' ? 'Ready' : item.stage === 'draft' ? 'Draft' : 'Scoping';
    return `                <li>${dirLink(`drafts/${item.slug}/`, item.title, stageTag)}</li>`;
  }).join('\n');

  const localJumpsHtml = localJumps.length
    ? [
        '          <div class="site-directory-local">',
        `            <p class="site-directory-local-label" id="${escapeHtml(directoryId)}-local">On This Page</p>`,
        `            <ul class="site-directory-local-links" aria-labelledby="${escapeHtml(directoryId)}-local">`,
        ...localJumps.map((j) => {
          const hideAttr = j.hideInStatic ? ' data-hide-in-static' : '';
          return `              <li${hideAttr}><a href="${escapeHtml(j.href)}">${escapeHtml(j.label)}</a></li>`;
        }),
        '            </ul>',
        '          </div>'
      ].join('\n')
    : '';

  return [
    `        <button type="button" class="masthead-menu-btn" popovertarget="${escapeHtml(directoryId)}" aria-controls="${escapeHtml(directoryId)}" aria-label="Menu">`,
    '          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13"/></svg>',
    '        </button>',
    `        <div id="${escapeHtml(directoryId)}" class="site-directory" popover="auto" role="region" aria-label="Site directory">`,
    '          <div class="site-directory-head">',
    '            <p class="site-directory-title">Site Directory</p>',
    `            <button type="button" class="btn-secondary-sm site-directory-close" popovertarget="${escapeHtml(directoryId)}" popovertargetaction="hide">Close</button>`,
    '          </div>',
    ...(localJumpsHtml ? [localJumpsHtml] : []),
    '          <div class="site-directory-grid">',
    '            <div class="site-directory-group">',
    `              <p class="site-directory-group-title" id="${escapeHtml(directoryId)}-g1">Act in Your State</p>`,
    `              <ul class="site-directory-list" aria-labelledby="${escapeHtml(directoryId)}-g1">`,
    `                <li><a href="${escapeHtml(hubHref('#find-your-state'))}"${hubAttr('#find-your-state')}><span>Find Your State</span><span class="site-directory-tag">ZIP lookup</span></a></li>`,
    `                <li><a href="${escapeHtml(hubHref('#campaigns'))}"${hubAttr('#campaigns')}><span>Active Campaigns</span></a></li>`,
    ...(liveCampaignLinks ? [liveCampaignLinks] : []),
    '              </ul>',
    '            </div>',
    '            <div class="site-directory-group">',
    `              <p class="site-directory-group-title" id="${escapeHtml(directoryId)}-g2">Proposals</p>`,
    `              <ul class="site-directory-list" aria-labelledby="${escapeHtml(directoryId)}-g2">`,
    `                <li>${dirLink('drafts/', 'All Proposals')}</li>`,
    ...(proposalLinks ? [proposalLinks] : []),
    '              </ul>',
    '            </div>',
    '            <div class="site-directory-group">',
    `              <p class="site-directory-group-title" id="${escapeHtml(directoryId)}-g3">Get Involved</p>`,
    `              <ul class="site-directory-list" aria-labelledby="${escapeHtml(directoryId)}-g3">`,
    `                <li>${dirLink('volunteer/', 'Volunteer by State')}</li>`,
    `                <li>${dirLink('platform/', 'For Organizers')}</li>`,
    `                <li>${dirLink('style-guide/', 'Style Guide')}</li>`,
    '                <li><a href="https://github.com/laborethics" target="_blank" rel="noopener noreferrer"><span>GitHub</span><span class="site-directory-tag" aria-hidden="true">↗</span></a></li>',
    '              </ul>',
    '            </div>',
    '          </div>',
    '        </div>'
  ].join('\n');
}

function renderPlatformMastheadHtml({
  relPrefix,
  currentRelPath,
  catalogItems = [],
  liveRollouts = [],
  routingMode = 'path',
  directoryId = 'site-directory'
}) {
  const isHome = currentRelPath === 'index.html';
  const isDossier = /^drafts\/[^/]+\/index\.html$/.test(currentRelPath);
  const brandHref = isHome ? './' : relPrefix;
  const brandAttrs = isHome ? ' aria-current="page"' : ' aria-label="Labor Ethics home"';

  const navLink = (targetRelDir, label, activeSection = false) => {
    const targetFile = `${targetRelDir}index.html`;
    if (currentRelPath === targetFile) {
      return `<a href="./" aria-current="page">${escapeHtml(label)}</a>`;
    }
    const sectionAttr = activeSection ? ' data-active-section="true"' : '';
    return `<a href="${escapeHtml(`${relPrefix}${targetRelDir}`)}"${sectionAttr}>${escapeHtml(label)}</a>`;
  };

  const ctaHref = isHome ? '#find-your-state' : `${relPrefix}#find-your-state`;
  const menuHtml = renderMenuAndDirectoryHtml({
    relPrefix,
    currentRelPath,
    catalogItems,
    liveRollouts,
    routingMode,
    directoryId
  });

  return [
    '<header class="masthead masthead--platform">',
    '    <div class="masthead-inner">',
    '      <div class="masthead-brand">',
    `        <a class="masthead-brand-link" href="${escapeHtml(brandHref)}"${brandAttrs}>`,
    '          <span class="seal-mark" aria-hidden="true">',
    `            <img src="${escapeHtml(relPrefix)}logo.svg" width="25" height="25" alt="" decoding="async">`,
    '          </span>',
    '          <span class="masthead-title">LABOR ETHICS</span>',
    '        </a>',
    '      </div>',
    '      <nav class="masthead-nav" aria-label="Primary">',
    `        ${navLink('drafts/', 'Proposals', isDossier)}`,
    `        ${navLink('volunteer/', 'Volunteer')}`,
    `        ${navLink('platform/', 'For Organizers')}`,
    `        <a class="masthead-cta" href="${escapeHtml(ctaHref)}">Find Your State</a>`,
    menuHtml,
    '      </nav>',
    '    </div>',
    '  </header>'
  ].join('\n');
}

function updateHtmlPlatformMasthead(html, options) {
  const pattern = /<header\b[^>]*class\s*=\s*["'][^"']*\bmasthead--platform\b[^"']*["'][^>]*>[\s\S]*?<\/header>/i;
  if (!pattern.test(html)) {
    throw new Error(`Missing <header class="masthead masthead--platform"> in public/${options.currentRelPath}`);
  }
  const rendered = renderPlatformMastheadHtml(options);
  return html.replace(pattern, rendered);
}

function renderFooterNavHtml({ relPrefix, currentRelPath, routingMode }) {
  const { hubHref, hubAttr } = makeHubLinkHelpers({ relPrefix, currentRelPath, routingMode });
  const linkTo = (targetRelDir, label, isHubAnchor = false) => {
    if (isHubAnchor) {
      return `<a href="${escapeHtml(hubHref(targetRelDir))}"${hubAttr(targetRelDir)}>${escapeHtml(label)}</a>`;
    }
    const targetFile = `${targetRelDir}index.html`;
    if (currentRelPath === targetFile) {
      return `<a href="./" aria-current="page">${escapeHtml(label)}</a>`;
    }
    return `<a href="${escapeHtml(hubHref(targetRelDir))}"${hubAttr(targetRelDir)}>${escapeHtml(label)}</a>`;
  };

  const stateCoverageLink = currentRelPath === 'volunteer/index.html'
    ? '<a href="#coverage">State Coverage</a>'
    : `<a href="${escapeHtml(hubHref('volunteer/#coverage'))}"${hubAttr('volunteer/#coverage')}>State Coverage</a>`;

  return [
    '<nav class="footer-groups" aria-label="Footer">',
    '        <div class="footer-col">',
    '          <h2 class="footer-col-title">Campaigns</h2>',
    '          <ul class="footer-links">',
    `            <li>${linkTo('#campaigns', 'Active Campaigns', true)}</li>`,
    `            <li>${linkTo('drafts/', 'Proposals')}</li>`,
    `            <li>${linkTo('#find-your-state', 'Find Your State', true)}</li>`,
    `            <li>${stateCoverageLink}</li>`,
    '          </ul>',
    '        </div>',
    '        <div class="footer-col">',
    '          <h2 class="footer-col-title">Project</h2>',
    '          <ul class="footer-links">',
    `            <li>${linkTo('volunteer/', 'Volunteer by State')}</li>`,
    `            <li>${linkTo('platform/', 'For Organizers')}</li>`,
    '            <li><a href="https://github.com/laborethics" target="_blank" rel="noopener noreferrer">GitHub</a></li>',
    '          </ul>',
    '        </div>',
    '      </nav>'
  ].join('\n');
}

function updateHtmlFooterNav(html, options) {
  const pattern = /(<footer\b[^>]*class\s*=\s*["'][^"']*\bsite-footer\b[^"']*["'][^>]*>[\s\S]*?)<nav\b[^>]*class\s*=\s*["'][^"']*\bfooter-groups\b[^"']*["'][^>]*>[\s\S]*?<\/nav>([\s\S]*?<\/footer>)/i;
  if (!pattern.test(html)) {
    throw new Error(`Missing <nav class="footer-groups"> inside <footer class="site-footer"> in public/${options.currentRelPath}`);
  }
  const rendered = renderFooterNavHtml(options);
  return html.replace(pattern, `$1${rendered}$2`);
}

function compileCampaignPage({
  campaign,
  overlay,
  regionPack,
  hasBounds,
  routingMode,
  subdomainRegions,
  catalogItems = [],
  liveRollouts = []
}) {
  const slug = campaign.slug;
  const st = overlay.region.slice(3).toLowerCase();
  const abbr = regionPack.region.abbr;
  const regionName = regionPack.region.name;
  const regionLong = regionPack.region.longName || regionName;
  const postalName = regionPack.postal.name || 'ZIP';
  const postalPattern = regionPack.postal.pattern;
  const intakeCampaignId = overlay.intakeCampaignId || slug;
  const isSubdomain = routingMode === 'subdomain' || subdomainRegions.includes(overlay.region);
  const hubUrl = isSubdomain ? CANONICAL_HUB_URL : '../../';
  const hubBaseLink = isSubdomain ? CANONICAL_HUB_URL : '../../';
  const isStatic = overlay.intake.mode === 'static';
  const page = overlay.page || {};
  const formCopy = overlay.formCopy || {};
  const contacts = overlay.contacts || {};
  const presets = overlay.letterPresets || defaultPresetsForState(campaign, overlay, regionPack);
  const shortPreset = presets.short || Object.values(presets)[0];
  const detailedPreset = presets.detailed || shortPreset;
  const defaultDraftBody = contacts.defaultBody || `${shortPreset.openerWithoutLocation}\n\n${shortPreset.middle}\n\n${shortPreset.signoff}.`;
  const defaultDraftSubject = contacts.defaultSubject || shortPreset.subject;

  const zipExamples = overlay.intake.zipExamples || '';
  const zipExampleNote = zipExamples ? ` (like ${zipExamples})` : '';
  const memberTitles = regionPack.chambers.map((c) => c.memberTitle).join(' and ');

  const title = page.documentTitle || page.title || `${campaign.title} ${abbr} — Labor Ethics`;
  const description = page.metaDescription || page.description
    || (isStatic
      ? `Contact your ${regionName} lawmakers: ${campaign.headline}`
      : `Sign the ${regionName} petition: ${campaign.headline}`);
  const skipLink = page.skipLinkText || page.skipLink || (isStatic ? `Skip to ${abbr} Lawmaker Lookup` : `Skip to the ${abbr} Petition`);
  const mastheadSub = page.mastheadSub || `${campaign.title.toUpperCase()} · ${abbr}`;
  const mastheadNavAction = page.mastheadCta || (isStatic ? 'Email Lawmakers' : 'Sign Petition');
  const heroHeading = page.headline || page.heroHeading || campaign.headline;
  const heroLead = page.heroLead || campaign.summary;
  const heroSub = page.heroSub || overlay.session.leadSentence
    || `We are asking ${regionName} lawmakers to pass a straightforward standard (${overlay.session.shortLabel}):`;
  const proposalListAriaLabel = page.proposalsAriaLabel || page.proposalListAriaLabel || `${campaign.title} ${abbr} proposal`;
  const proposalsList = Array.isArray(page.proposals) && page.proposals.length ? page.proposals : campaign.proposals;

  const petitionHeading = formCopy.heading || formCopy.petitionHeading || `Sign the ${abbr} Petition`;
  const petitionSub = formCopy.sub || formCopy.petitionSub
    || `Tell ${regionName} lawmakers to support ${campaign.title}. Your name and email are never published.`;
  const zipLabel = formCopy.zipLabel || `${regionName} ${postalName} code`;
  const zipHint = formCopy.zipHint || (zipExamples ? `5 digits (like ${zipExamples})` : '5 digits');
  const zipError = formCopy.zipError || `Enter a 5-digit ${regionName} ${postalName} code${zipExampleNote}.`;
  const nameLabel = formCopy.nameLabel || 'Your name';
  const nameHint = formCopy.nameHint || 'Not shown on this site or shared with employers';
  const nameError = formCopy.nameError || `Enter your name (at least 2 characters) to sign the ${abbr} constituent petition.`;
  const emailLabel = formCopy.emailLabel || 'Email (optional)';
  const emailHint = formCopy.emailHint || `Use a personal address, not a work one — for ${abbr} updates only, never sold or published`;
  const emailError = formCopy.emailError || 'Enter a valid email address like you@example.com, or leave it blank.';
  const companyLabel = formCopy.companyLabel || campaign.companyField?.label || 'Company or issue (optional)';
  const companyPlaceholder = formCopy.companyPlaceholder || campaign.companyField?.placeholder || 'Optional — select an option';
  const companyDefaultLetterLine = formCopy.companyLetterLine || formCopy.companyDefaultLetterLine || campaign.companyField?.defaultLetterLine || 'I ran into this issue myself with {{company}}.';
  const companyOtherLabel = formCopy.companyOtherLabel || 'Which company? (optional)';
  const screenshotLabel = formCopy.screenshotLabel || 'Add a screenshot (optional)';
  const screenshotWhy = formCopy.screenshotWhy || 'Redacted screenshots give legislative offices concrete proof alongside district totals.';
  const screenshotHint = formCopy.screenshotHint || 'PNG, JPG, or WebP up to 8 MB. Crop out your name, email, applicant IDs and open tabs.';
  const screenshotError = formCopy.screenshotError || 'Choose a PNG, JPG, or WebP image under 8 MB.';
  const noteLabel = formCopy.noteLabel || `Anything else you want ${abbr} lawmakers to know? (optional)`;
  const submitLabel = formCopy.submitLabel || `Sign the ${abbr} Petition`;
  const receiptHeading = formCopy.receiptHeading || `You're on the ${abbr} Petition`;
  const receiptStatusFlag = formCopy.receiptStatusFlag || 'Signature saved; email not sent yet.';
  const receiptEmailCta = formCopy.receiptEmailCta || `Email Your ${abbr} Lawmakers`;

  const staticHeading = formCopy.staticHeading || `Email Your ${abbr} Lawmakers`;
  const staticSub = formCopy.staticSub
    || `Nothing you type here is stored on our server. Enter your ${regionName} ${postalName} code to match your lawmakers and prepare a draft to open in your email app or webmail service.`;
  const staticZipLabel = formCopy.staticZipLabel || `${regionName} ${postalName} code`;
  const staticZipHint = formCopy.staticZipHint || (zipExamples ? `5 digits (like ${zipExamples}) — matched in your browser` : '5 digits — matched in your browser');
  const staticNameLabel = formCopy.staticNameLabel || 'Your name (optional, for the email signature)';
  const staticJumpLabel = formCopy.staticSubmitLabel || formCopy.staticJumpLabel || 'Find My Lawmakers & Email';

  const evidenceHeading = overlay.evidenceSectionOverride?.heading || campaign.evidenceSection?.heading || 'Who Does This & What Their Fine Print Says';
  const evidenceLead = overlay.evidenceSectionOverride?.lead || campaign.evidenceSection?.lead || '';
  const evidenceDisclaimer = overlay.evidenceSectionOverride?.note
    || campaign.evidenceSection?.disclaimer
    || `Note: Summaries reflect publicly available records verified as of ${formatReadDate(campaign.lastVerified)}.`;

  const contactsNavLabel = contacts.navLabel || 'Email Lawmakers';
  const contactsHeading = contacts.heading || overlay.session.contactsHeading || `Email Your ${abbr} Lawmakers (${overlay.session.shortLabel})`;
  const contactsIntro = contacts.intro || overlay.session.contactsIntro
    || `Enter your 5-digit ${abbr} ${postalName} code to match your ${memberTitles}, confirm who receives your email, and open your draft in your preferred email service.`;
  const repsLabel = contacts.lookupLabel || page.repsLabel || `Your ${abbr} Lawmakers by ${postalName}`;
  const repsEmpty = contacts.emptyPrompt || page.repsEmpty || `Your ${memberTitles} appear here once you enter a ${abbr} ${postalName} code.`;
  const recipientsEmpty = page.recipientsEmpty || `Matched from your ${abbr} ${postalName} code on the left.`;
  const statewideHeading = overlay.statewideOfficesHeading || `Key ${abbr} Committees & Official Lookups`;

  const fallbackRecipientOffice = overlay.statewideOffices.find((o) => o.email && (o.fallbackRecipient || o.committeeName));
  const initialEmail = contacts.defaultEmail || fallbackRecipientOffice?.email || '';
  const initialDraftHref = initialEmail
    ? `mailto:${initialEmail}?subject=${encodeURIComponent(defaultDraftSubject)}`
    : '#local-reps-box';

  const privacy = overlay.privacy || {};
  const privacyLastUpdated = privacy.lastUpdated || formatReadDate(overlay.lastVerified);
  const privacyWhatWeCollect = privacy.whatWeCollect
    || `When you sign: your name, your ${abbr} ${postalName} code, and the date and time. If you choose to add them: your email, the company involved, a note, and a screenshot. This site has no accounts, no advertising and no analytics trackers. The letter to your lawmakers opens in your chosen email app or webmail service (such as Gmail, Outlook, or Yahoo), which receives the draft fields needed to open it. We never see or send your email.`;
  const privacyWhoSeesIt = privacy.whoSeesIt
    || `Only the campaign's organizers can read what you submit. Your name, email and original screenshot are not shown on this site and are not given to lawmakers' offices. Those offices get counts of signers by district and company, screenshots with personal details blacked out, and notes with names and contact details removed. We do not sell your information or give it to anyone else unless a court orders us to.`;
  const privacyEmailPurpose = privacy.emailPurpose
    || 'We use it only to send you updates on this campaign. Reply “stop” to any update and we will take you off the list.';
  const privacyDeletion = privacy.deletionDate
    ? `We delete names, emails, notes and original screenshots by ${privacy.deletionDate}. Totals with no names attached are kept. Redacted copies already given to lawmakers' offices cannot be recalled.`
    : 'In static mode no personal data is collected or stored.';
  const privacyContactEmail = privacy.contactEmail || 'privacy@laborethics.org';

  const companyOptionsHtml = (campaign.companyOptions || [])
    .map((opt) => {
      const lineAttr = opt.letterLine ? ` data-letter-line="${escapeHtml(opt.letterLine)}"` : '';
      return `                  <option value="${escapeHtml(opt.value)}"${lineAttr}>${escapeHtml(opt.label)}</option>`;
    })
    .join('\n');

  const proposalItemsHtml = proposalsList
    .map((p) => [
      '              <li>',
      `                <strong>${escapeHtml(p.title)}</strong>`,
      `                <span>${escapeHtml(p.body)}</span>`,
      '              </li>'
    ].join('\n'))
    .join('\n');

  const evidenceRowsHtml = campaign.evidence
    .map((row) => [
      '              <tr>',
      '                <th scope="row">',
      `                  <strong>${escapeHtml(row.entity)}</strong>`,
      ...(row.subtitle ? [`                  <span class="table-sub">${escapeHtml(row.subtitle)}</span>`] : []),
      '                </th>',
      `                <td data-label="What They Require">${escapeHtml(row.requirement)}</td>`,
      `                <td data-label="What Their Fine Print Says">${escapeHtml(row.finePrint)}</td>`,
      '              </tr>'
    ].join('\n'))
    .join('\n');

  const footerNav = renderFooterNavHtml({
    relPrefix: '../../',
    currentRelPath: `${st}/${slug}/index.html`,
    routingMode
  });
  const campaignMenuHtml = renderMenuAndDirectoryHtml({
    relPrefix: '../../',
    currentRelPath: `${st}/${slug}/index.html`,
    catalogItems,
    liveRollouts,
    routingMode,
    directoryId: 'site-directory',
    localJumps: [
      { href: '#platforms', label: 'Who Does This' },
      { href: '#albany-contacts', label: contactsNavLabel, hideInStatic: true },
      { href: '#privacy', label: 'Your Privacy' }
    ]
  });
  const dossierRelPath = `drafts/${slug}/`;
  const dossierHref = `${hubBaseLink}${dossierRelPath}`;
  const briefLinkIntro = page.briefLinkIntro
    || `Not in ${regionName}, or looking for full statutory citations?`;
  const briefLinkLabel = page.briefLinkLabel
    || (overlay.region.startsWith('US-')
      ? 'Read the national brief & 50-state status'
      : 'Read the full research brief & status');

  const boundsLine = hasBounds
    ? `  <meta name="region-bounds" content="../../regions/us-${escapeHtml(st)}.bounds.json">\n`
    : '';
  const firebaseCfgPath = overlay.intake.firebaseConfig || `../../${st}/${slug}/firebase-config.js`;
  const firebaseMetaLine = isStatic
    ? ''
    : `  <meta name="firebase-config" content="${escapeHtml(firebaseCfgPath)}">\n`;
  const externalPetitionMetaLine = overlay.intake.externalPetitionUrl
    ? `  <meta name="external-petition-url" content="${escapeHtml(overlay.intake.externalPetitionUrl)}">\n`
    : '';
  const canonicalOrigin = CANONICAL_HUB_URL.replace(/\/$/, '');
  const hubHost = new URL(CANONICAL_HUB_URL).host;
  const canonicalUrl = isSubdomain
    ? `https://${st}.${hubHost}/${slug}/`
    : `${canonicalOrigin}/${st}/${slug}/`;
  const imageUrl = `${canonicalOrigin}/og/${st}-${slug}.png`;
  const pageTitleShort = page.title || `${campaign.title} ${abbr}`;
  const imageAlt = `Labor Ethics placard card for ${pageTitleShort}: ${heroHeading}`;
  const dateModified = overlay.lastVerified || campaign.lastVerified || '';
  const citations = collectPrimarySourceUrls(campaign, overlay);
  const campaignJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationJsonLd(canonicalOrigin),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${canonicalOrigin}/`
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: pageTitleShort,
            item: canonicalUrl
          }
        ]
      },
      {
        '@type': 'Article',
        '@id': `${canonicalUrl}#article`,
        url: canonicalUrl,
        headline: heroHeading,
        description,
        ...(dateModified ? { dateModified } : {}),
        inLanguage: 'en-US',
        image: imageUrl,
        publisher: { '@id': `${canonicalOrigin}/#organization` },
        author: { '@id': `${canonicalOrigin}/#organization` },
        spatialCoverage: {
          '@type': 'AdministrativeArea',
          name: regionName
        },
        citation: citations,
        isPartOf: {
          '@type': 'WebSite',
          url: `${canonicalOrigin}/`,
          name: 'Labor Ethics'
        }
      }
    ]
  };
  const socialAndSeoHead = renderSocialAndSeoHead({
    canonicalUrl,
    ogType: 'article',
    title,
    description,
    imageUrl,
    imageAlt,
    jsonLd: campaignJsonLd
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="region-pack" content="../../regions/us-${escapeHtml(st)}.json">
${boundsLine}  <meta name="region" content="${escapeHtml(overlay.region)}">
  <meta name="campaign" content="${escapeHtml(intakeCampaignId)}">
  <meta name="hub-url" content="${escapeHtml(hubUrl)}">
  <meta name="intake-mode" content="${escapeHtml(overlay.intake.mode)}">
${firebaseMetaLine}${externalPetitionMetaLine}  <meta name="theme-color" content="#11161F">
  <link rel="icon" href="../../favicon.ico" sizes="32x32">
  <link rel="icon" href="../../logo.svg" type="image/svg+xml">
  <link rel="icon" href="../../favicon-48x48.png" type="image/png" sizes="48x48">
  <link rel="icon" href="../../favicon-32x32.png" type="image/png" sizes="32x32">
  <link rel="icon" href="../../favicon-16x16.png" type="image/png" sizes="16x16">
  <link rel="apple-touch-icon" sizes="180x180" href="../../apple-touch-icon.png">
  <link rel="manifest" href="../../site.webmanifest">
${socialAndSeoHead}  <link rel="preload" href="../../fonts/barlow-condensed-1.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="../../fonts/public-sans-normal-0.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="../../fonts.css">
  <link rel="stylesheet" href="../../styles.css">
</head>
<body>
  <a class="skip-link" id="skip-link" href="#petition">${escapeHtml(skipLink)}</a>

  <header class="masthead masthead--campaign">
    <div class="masthead-inner">
      <div class="masthead-brand">
        <a class="masthead-brand-link" href="${escapeHtml(hubBaseLink)}" data-hub-link="" aria-label="Labor Ethics home">
          <span class="seal-mark" aria-hidden="true">
            <img src="../../logo.svg" width="25" height="25" alt="" decoding="async">
          </span>
          <span class="masthead-title">LABOR ETHICS</span>
        </a>
        <span class="masthead-sep" aria-hidden="true">/</span>
        <span class="masthead-sub">${escapeHtml(mastheadSub)}</span>
      </div>
      <nav class="masthead-nav" aria-label="Page sections">
        <a href="#platforms">Who Does This</a>
        <a href="#albany-contacts" data-hide-in-static>${escapeHtml(contactsNavLabel)}</a>
        <a class="masthead-cta" id="masthead-cta" href="#petition">${escapeHtml(mastheadNavAction)}</a>
${campaignMenuHtml}
      </nav>
    </div>
  </header>

  <main id="main-content">
    <section class="poster-hero" aria-labelledby="hero-heading">
      <div class="poster-sheet">
        <div class="hero-split">
          <div class="hero-argument">
            <h1 id="hero-heading" tabindex="-1">${escapeHtml(heroHeading)}</h1>

            <p class="hero-lead">${escapeHtml(heroLead)}</p>

            <!-- copy:session — legislative session timing; update each session -->
            <p class="hero-sub">${escapeHtml(heroSub)}</p>

            <ol class="proposal-list" aria-label="${escapeHtml(proposalListAriaLabel)}">
${proposalItemsHtml}
            </ol>

            <p class="loophole-note">
              <strong>${escapeHtml(overlay.loophole.heading)}</strong> ${escapeHtml(overlay.loophole.body)}
            </p>

            <p class="hero-sub campaign-brief-bridge">
              ${escapeHtml(briefLinkIntro)} <a href="${escapeHtml(dossierHref)}" data-hub-link="${escapeHtml(dossierRelPath)}">${escapeHtml(briefLinkLabel)}</a>.
            </p>
          </div>

          <aside class="petition-panel" id="petition" aria-labelledby="petition-heading">
            <div class="petition-header" id="petition-header-firebase">
              <div class="petition-header-top">
                <h2 id="petition-heading">${escapeHtml(petitionHeading)}</h2>
              </div>
              <p class="petition-sub">
                ${escapeHtml(petitionSub)} <a href="#privacy">Privacy details</a>
              </p>
            </div>

            <form id="petition-form" method="POST" action="#petition" novalidate>
              <div class="visually-hidden" aria-hidden="true">
                <label for="website-hp">Leave this field blank</label>
                <input type="text" id="website-hp" name="websiteHp" tabindex="-1" autocomplete="off">
              </div>

              <div class="field">
                <label for="zip-code">${escapeHtml(zipLabel)} <span class="req-mark" aria-hidden="true">*</span></label>
                <span id="zip-hint" class="hint">${escapeHtml(zipHint)}</span>
                <input
                  type="text"
                  id="zip-code"
                  name="zipCode"
                  required
                  maxlength="5"
                  pattern="${escapeHtml(postalPattern)}"
                  inputmode="numeric"
                  autocomplete="postal-code"
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  enterkeyhint="next"
                  aria-describedby="zip-hint"
                  data-error="zip-error"
                >
                <div id="zip-error" class="error-msg">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Error"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4.2M8 11.2v.6"/></svg>
                  <span>${escapeHtml(zipError)}</span>
                </div>
                <p id="zip-status" class="zip-status" data-state="idle" aria-live="polite" hidden></p>
              </div>

              <div class="field">
                <label for="signer-name">${escapeHtml(nameLabel)} <span class="req-mark" aria-hidden="true">*</span></label>
                <span id="name-hint" class="hint">${escapeHtml(nameHint)}</span>
                <input
                  type="text"
                  id="signer-name"
                  name="signerName"
                  required
                  minlength="2"
                  maxlength="120"
                  autocomplete="name"
                  enterkeyhint="next"
                  aria-describedby="name-hint"
                  data-error="name-error"
                >
                <div id="name-error" class="error-msg">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Error"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4.2M8 11.2v.6"/></svg>
                  <span>${escapeHtml(nameError)}</span>
                </div>
              </div>

              <div class="field">
                <label for="signer-email">${escapeHtml(emailLabel)}</label>
                <span id="email-hint" class="hint">${escapeHtml(emailHint)}</span>
                <input
                  type="email"
                  id="signer-email"
                  name="signerEmail"
                  maxlength="160"
                  autocomplete="email"
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  enterkeyhint="next"
                  aria-describedby="email-hint"
                  data-error="email-error"
                >
                <div id="email-error" class="error-msg">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Error"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4.2M8 11.2v.6"/></svg>
                  <span>${escapeHtml(emailError)}</span>
                </div>
              </div>

              <div class="field">
                <label for="company">${escapeHtml(companyLabel)}</label>
                <!-- data-letter-line: the sentence added to the lawmaker email after signing ({{company}} = option text, or the "Which company?" answer). An option's own data-letter-line overrides it. -->
                <select id="company" name="company" data-letter-line="${escapeHtml(companyDefaultLetterLine)}">
                  <option value="">${escapeHtml(companyPlaceholder)}</option>
${companyOptionsHtml}
                </select>
              </div>

              <div class="field" id="company-other-wrap" hidden>
                <label for="company-other">${escapeHtml(companyOtherLabel)}</label>
                <input
                  type="text"
                  id="company-other"
                  name="companyOther"
                  maxlength="120"
                  enterkeyhint="next"
                >
              </div>

              <div class="screenshot-callout">
                <div class="field">
                  <label for="screenshot">${escapeHtml(screenshotLabel)}</label>
                  <p class="callout-why">${escapeHtml(screenshotWhy)}</p>
                  <span id="screenshot-hint" class="hint">${escapeHtml(screenshotHint)}</span>
                  <input
                    type="file"
                    id="screenshot"
                    name="screenshot"
                    accept="image/png,image/jpeg,image/webp"
                    aria-describedby="screenshot-hint"
                    data-error="screenshot-error"
                  >
                  <div id="screenshot-error" class="error-msg">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Error"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4.2M8 11.2v.6"/></svg>
                    <span id="screenshot-error-text">${escapeHtml(screenshotError)}</span>
                  </div>
                  <div id="screenshot-preview" class="screenshot-preview" hidden>
                    <div id="screenshot-thumb-slot" class="screenshot-thumb-slot"></div>
                    <div class="screenshot-meta">
                      <strong id="screenshot-name"></strong>
                      <span id="screenshot-size"></span>
                    </div>
                    <button type="button" id="screenshot-clear" class="btn-secondary-sm">Remove</button>
                  </div>
                </div>
              </div>

              <div class="field">
                <label for="note">${escapeHtml(noteLabel)}</label>
                <textarea
                  id="note"
                  name="note"
                  rows="2"
                  maxlength="2000"
                ></textarea>
              </div>

              <button type="submit" id="submit-petition-btn" class="btn-primary">
                <span>${escapeHtml(submitLabel)}</span>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5"/></svg>
              </button>

              <p class="submit-error" id="submit-error" role="alert" hidden></p>

              <p class="storage-mode-note" id="storage-mode-note"></p>
            </form>

            <div id="submission-receipt" class="submission-receipt" role="status" aria-live="polite" hidden>
              <div class="receipt-head">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15"/><path d="M6 10.2l2.6 2.6L14.2 7"/></svg>
                <h3 id="receipt-heading" tabindex="-1">${escapeHtml(receiptHeading)}</h3>
              </div>
              <p class="receipt-status-flag"><strong>${escapeHtml(receiptStatusFlag)}</strong></p>
              <p id="receipt-summary"></p>
              <div class="receipt-actions">
                <a href="#albany-contacts" id="receipt-email-cta" class="btn-primary">
                  <span>${escapeHtml(receiptEmailCta)}</span>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5"/></svg>
                </a>
                <button type="button" id="file-another-btn" class="btn-secondary-sm">Add Another Screenshot</button>
              </div>
            </div>

            <!-- Shown automatically when <meta name="intake-mode" content="static"> is set (zero database / zero PII mode). -->
            <div id="static-action-panel" class="static-action-panel" hidden>
              <div class="petition-header">
                <div class="petition-header-top">
                  <h2 id="static-action-heading">${escapeHtml(staticHeading)}</h2>
                </div>
                <p class="petition-sub">${escapeHtml(staticSub)}</p>
              </div>

              <form id="static-action-form" class="static-action-form" novalidate>
                <div class="field">
                  <label for="static-zip-code">${escapeHtml(staticZipLabel)}</label>
                  <span id="static-zip-hint" class="hint">${escapeHtml(staticZipHint)}</span>
                  <input
                    type="text"
                    id="static-zip-code"
                    name="staticZipCode"
                    maxlength="5"
                    pattern="${escapeHtml(postalPattern)}"
                    inputmode="numeric"
                    autocomplete="postal-code"
                    autocorrect="off"
                    autocapitalize="none"
                    spellcheck="false"
                    enterkeyhint="next"
                    aria-describedby="static-zip-hint"
                  >
                  <p id="static-zip-status" class="zip-status" data-state="idle" aria-live="polite" hidden></p>
                </div>

                <div class="field">
                  <label for="static-signer-name">${escapeHtml(staticNameLabel)}</label>
                  <input
                    type="text"
                    id="static-signer-name"
                    name="staticSignerName"
                    maxlength="120"
                    autocomplete="name"
                    enterkeyhint="done"
                  >
                </div>

                <button type="submit" id="static-jump-btn" class="btn-primary">
                  <span>${escapeHtml(staticJumpLabel)}</span>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5"/></svg>
                </button>
              </form>

              <div id="external-petition-wrap" class="external-petition-wrap" hidden>
                <p>Prefer to add your name to a hosted petition as well?</p>
                <a id="external-petition-link" class="btn-secondary-sm" href="#" target="_blank" rel="noopener noreferrer">Sign External Petition</a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>

    <section class="ledger-section" id="platforms" aria-labelledby="platforms-heading">
      <div class="section-container">
        <div class="section-header-split">
          <h2 id="platforms-heading">${escapeHtml(evidenceHeading)}</h2>
          ${evidenceLead ? `<p>${escapeHtml(evidenceLead)}</p>` : ''}
        </div>

        <div class="table-scroll" role="region" aria-labelledby="platforms-heading" tabindex="0">
          <table class="statutory-table">
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col">What They Require</th>
                <th scope="col">What Their Fine Print Says</th>
              </tr>
            </thead>
            <tbody>
${evidenceRowsHtml}
            </tbody>
          </table>
        </div>
        <p class="table-footnote">${renderEvidenceSourcesFootnote(campaign, overlay)}</p>
        <p class="table-footnote">${escapeHtml(evidenceDisclaimer)}</p>
      </div>
    </section>

    <section class="contacts-section" id="albany-contacts" aria-labelledby="contacts-heading">
      <div class="section-container">
        <div class="contacts-intro">
          <p class="contacts-signed-note" id="contacts-signed-note" tabindex="-1" hidden></p>
          <!-- copy:session — legislative session timing; update each session -->
          <h2 id="contacts-heading" tabindex="-1">${escapeHtml(contactsHeading)}</h2>
          <p>${escapeHtml(contactsIntro)}</p>
        </div>

        <div class="contacts-layout">
          <div class="local-reps-box" id="local-reps-box">
            <div class="rep-lookup-bar">
              <label for="rep-zip-lookup">${escapeHtml(repsLabel)}</label>
              <div class="rep-lookup-field">
                <input
                  type="text"
                  id="rep-zip-lookup"
                  class="rep-lookup-input"
                  maxlength="5"
                  inputmode="numeric"
                  autocomplete="postal-code"
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  placeholder="${escapeHtml(postalName)} code"
                >
                <div class="split-locate-wrap" id="split-locate-bar" hidden>
                  <button type="button" id="locate-district-btn" class="btn-link-inline locate-btn">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v2.2M8 12.3v2.2M1.5 8h2.2M12.3 8h2.2"/></svg>
                    <span>Use my location</span>
                  </button>
                </div>
              </div>
            </div>
            <p id="locate-status" class="locate-status" role="status" aria-live="polite" hidden></p>
            <p id="reps-status-live" class="visually-hidden" aria-live="polite"></p>
            <div class="local-reps-body" id="local-reps-list">
              <p class="local-reps-empty">${escapeHtml(repsEmpty)}</p>
            </div>
            <p class="local-reps-note" id="local-reps-note" hidden></p>
          </div>

          <div class="letter-box" id="email-composer">
            <div class="composer-head">
              <h3 id="composer-heading" tabindex="-1">Review your email</h3>
              <p class="composer-sub">Ready to review and send—no edits needed for the default.</p>
            </div>

            <div class="composer-recipients" id="composer-recipients">
              <div class="composer-row-head">
                <span class="composer-field-label">Recipients</span>
              </div>
              <ul class="recipient-status-list" id="recipient-status-list">
                <li class="recipient-status-item">
                  <span class="recipient-status-empty">${escapeHtml(recipientsEmpty)}</span>
                </li>
              </ul>
              <input
                type="text"
                id="recipients-copy-fallback"
                class="copy-fallback-input"
                readonly
                aria-label="Recipient email addresses for manual copy"
                hidden
              >
              <div class="recipient-alt-bar" id="recipient-alt-bar" hidden></div>
            </div>

            <div class="contact-form-panel" id="contact-form-panel" hidden></div>

            <div class="composer-field">
              <label for="email-subject" class="composer-field-label">Subject</label>
              <!-- copy:session — legislative session timing; update each session -->
              <input
                type="text"
                id="email-subject"
                class="composer-subject-input"
                value="${escapeHtml(defaultDraftSubject)}"
              >
            </div>

            <div class="edit-kept-notice" id="edit-kept-notice" role="status" hidden>
              <p id="edit-kept-text">Recipients changed. Your edited message was kept.</p>
              <div class="edit-kept-actions">
                <button type="button" id="update-greeting-btn" class="btn-secondary-sm">Update greeting</button>
                <button type="button" id="rebuild-letter-btn" class="btn-secondary-sm">Rebuild letter</button>
              </div>
            </div>

            <div class="composer-field composer-message-block">
              <div class="composer-message-bar">
                <label for="constituent-template" class="composer-field-label">Message</label>
                <div class="composer-message-controls">
                  <button type="button" id="toggle-edit-btn" class="btn-secondary-sm" aria-expanded="false" hidden>Edit message</button>
                  <button type="button" id="reset-letter-btn" class="btn-secondary-sm" hidden>Reset to default</button>
                </div>
              </div>
              <div id="message-preview" class="message-preview" hidden></div>
              <!-- copy:session — legislative session timing; update each session -->
              <textarea id="constituent-template" class="template-box" rows="12">${escapeHtml(defaultDraftBody)}</textarea>
            </div>

            <p class="windows-length-note" id="windows-length-note" hidden></p>

            <div class="template-actions">
              <!-- copy:session — legislative session timing; update each session -->
              <a id="open-draft-btn" class="btn-primary mailto-action" href="${escapeHtml(initialDraftHref)}">
                <span id="open-draft-label">Open draft in Email app</span>
              </a>
              <button type="button" id="copy-template-btn" class="btn-secondary">
                <span>Copy message</span>
              </button>
            </div>

            <p class="handoff-caption" id="handoff-caption">Opens your selected service with this draft. You review and send it there.</p>

            <div class="composer-feedback-row">
              <span id="copy-feedback" class="copy-feedback" role="status" aria-live="polite"></span>
              <button type="button" id="back-to-draft-btn" class="btn-link-inline" hidden>Back to your draft</button>
            </div>

            <div class="composer-disclosures">
              <details class="composer-disclosure" id="service-disclosure">
                <summary>
                  <span>Change email service</span>
                  <span class="disclosure-current" id="service-current-label">Email app</span>
                </summary>
                <div class="disclosure-body">
                  <fieldset class="choice-fieldset">
                    <legend class="visually-hidden">Choose where to open your email draft</legend>
                    <div class="choice-list" id="provider-choices"></div>
                  </fieldset>
                  <p class="disclosure-hint" id="provider-hint-note" hidden></p>
                </div>
              </details>

              <details class="composer-disclosure" id="options-disclosure">
                <summary>
                  <span>Letter options &amp; copy fields</span>
                  <span class="disclosure-current" id="preset-current-label">${escapeHtml(contacts.shortLabel || shortPreset.label)}</span>
                </summary>
                <div class="disclosure-body">
                  <fieldset class="choice-fieldset">
                    <legend class="choice-legend">Letter version</legend>
                    <div class="choice-list" id="preset-choices">
                      <div class="choice-row">
                        <input type="radio" id="preset-short" name="letter-preset" value="short" checked>
                        <label class="choice-label" for="preset-short">
                          <strong>${escapeHtml(contacts.shortLabel || shortPreset.label)}</strong>
                          <span>${escapeHtml(contacts.shortDescription || formCopy.shortPresetHint || 'Concise support email with no meeting request.')}</span>
                        </label>
                      </div>
                      <div class="choice-row">
                        <input type="radio" id="preset-detailed" name="letter-preset" value="detailed">
                        <label class="choice-label" for="preset-detailed">
                          <strong>${escapeHtml(contacts.detailedLabel || detailedPreset.label)}</strong>
                          <span>${escapeHtml(contacts.detailedDescription || formCopy.detailedPresetHint || `Includes ${regionName} gap details and a 15-minute staff briefing offer.`)}</span>
                        </label>
                      </div>
                    </div>
                  </fieldset>

                  <div class="cc-option-block" id="cc-option-block" hidden>
                    <div class="cc-row">
                      <input type="checkbox" id="cc-committee-toggle">
                      <label class="cc-label" for="cc-committee-toggle" id="cc-committee-label"></label>
                    </div>
                    <p class="disclosure-hint" id="cc-committee-hint"></p>
                  </div>

                  <div class="copy-parts-block">
                    <span class="choice-legend">Copy fields separately</span>
                    <div class="copy-parts-actions">
                      <button type="button" id="copy-recipients-btn" class="btn-secondary-sm">Copy recipients</button>
                      <button type="button" id="copy-subject-btn" class="btn-secondary-sm">Copy subject</button>
                      <button type="button" id="copy-body-btn" class="btn-secondary-sm">Copy message</button>
                    </div>
                    <p class="disclosure-hint">For unsupported email clients or web forms.</p>
                  </div>

                  <p class="disclosure-hint">Some offices ask for a street address to confirm you live in their district; you can add yours before sending.</p>
                </div>
              </details>
            </div>
          </div>

          <div class="statewide-band">
            <h3 class="chairs-subheading">${escapeHtml(statewideHeading)}</h3>
            <ul class="rep-list" id="statewide-offices">
${renderStatewideOfficesHtml(overlay.statewideOffices)}
            </ul>
          </div>
        </div>
      </div>

      <!-- copy:session — legislative session timing in letter presets; update each session -->
      <script type="application/json" id="letter-presets">
${indentBlock(safeJsonScript({ short: shortPreset, detailed: detailedPreset }), 8)}
      </script>

      <dialog id="replace-draft-dialog" class="confirm-dialog" aria-labelledby="replace-draft-title">
        <h1 id="replace-draft-title">Replace your edits with this letter?</h1>
        <p>Switching letter versions will replace the changes you made to your draft.</p>
        <form method="dialog" class="confirm-dialog-actions">
          <button type="submit" value="keep" class="btn-secondary" autofocus>Keep my edits</button>
          <button type="submit" value="replace" class="btn-primary">Replace letter</button>
        </form>
      </dialog>
    </section>

    <section class="privacy-section" id="privacy" aria-labelledby="privacy-heading">
      <div class="section-container">
        <h2 id="privacy-heading">Your Privacy</h2>
        <dl class="privacy-ledger" id="privacy-ledger-firebase">
          <div class="privacy-row">
            <dt>What we collect</dt>
            <dd>${escapeHtml(privacyWhatWeCollect)}</dd>
          </div>
          <div class="privacy-row">
            <dt>Who sees it</dt>
            <dd>${escapeHtml(privacyWhoSeesIt)}</dd>
          </div>
          <div class="privacy-row">
            <dt>Your email</dt>
            <dd>${escapeHtml(privacyEmailPurpose)}</dd>
          </div>
          <!-- copy:session — legislative session timing; update each session -->
          <div class="privacy-row">
            <dt>How long we keep it</dt>
            <dd>${escapeHtml(privacyDeletion)}</dd>
          </div>
          <!-- copy:fork — replace contact email on independent forks -->
          <div class="privacy-row">
            <dt>See or remove your entry</dt>
            <dd>Email <a href="mailto:${escapeHtml(privacyContactEmail)}">${escapeHtml(privacyContactEmail)}</a> with the name and ${escapeHtml(postalName)} you signed with, and your confirmation number if you have it. We will delete your signature, note and screenshot within 30 days and reply to confirm.</dd>
          </div>
        </dl>
        <p class="static-privacy-note" id="static-privacy-note" hidden>
          This page is running in static mode. No database is connected, and nothing you type is stored on or sent to our server—the ${escapeHtml(postalName)} lookup runs in your browser. When you choose an email app or webmail service, or open an official lookup link, that service receives what you open or enter there.
        </p>
        <p class="table-footnote">Last updated ${escapeHtml(privacyLastUpdated)}.</p>
      </div>
    </section>
  </main>

  <footer class="site-footer site-footer--campaign">
    <div class="section-container footer-inner">
      <div class="footer-brand">
        <div class="footer-brand-head">
          <a class="masthead-brand-link" href="${escapeHtml(hubBaseLink)}" data-hub-link="" aria-label="Labor Ethics home">
            <span class="seal-mark" aria-hidden="true">
              <img src="../../logo.svg" width="25" height="25" alt="" decoding="async">
            </span>
            <span class="masthead-title">LABOR ETHICS</span>
          </a>
          <span class="masthead-sep" aria-hidden="true">/</span>
          <span class="masthead-sub">${escapeHtml(mastheadSub)}</span>
        </div>
        <p class="footer-headline">${escapeHtml(overlay.organizerCredit)}</p>
        <p class="footer-note">${escapeHtml(overlay.footerNote || 'Independent grassroots campaign — not affiliated with any government agency.')}</p>
        <button type="button" id="export-local-btn" class="btn-footer-link" hidden>Export Locally Staged Packet (JSON)</button>
      </div>
      ${footerNav}
    </div>
  </footer>

  <script type="module" src="../../app.js"></script>
</body>
</html>
`;
}

function buildChapterFirestoreRules({ campaign, overlay, regionPack }) {
  const intakeCampaignId = overlay.intakeCampaignId || campaign.slug;
  const escapedPattern = regionPack.postal.pattern.replace(/\\/g, '\\\\');
  const companies = ['', ...(campaign.companyOptions || []).map((opt) => opt.value)];
  const allowOtherFor = overlay.formCopy?.allowOtherFor || campaign.companyField?.allowOtherFor || ['other'];

  const companyListLines = companies.map((val) => `        '${val}'`).join(',\n');
  const otherList = allowOtherFor.map((val) => `'${val}'`).join(', ');

  return `rules_version = '2';

// Generated by scripts/sync_campaigns.mjs for chapter ${overlay.region} (${campaign.slug}).
// Deploy only to this state chapter's own Firebase project (never the official hub project).

service cloud.firestore {
  match /databases/{database}/documents {

    function isAuthenticated() {
      return request.auth != null;
    }

    function isAdmin() {
      return isAuthenticated()
        && ('admin' in request.auth.token)
        && request.auth.token.admin == true;
    }

    function hasOnlyAllowedFields(fields) {
      return request.resource.data.keys().hasOnly(fields);
    }

    function hasRequiredFields(fields) {
      return request.resource.data.keys().hasAll(fields);
    }

    function validTrimmedStringLength(data, field, minTrimmedLen, maxLen) {
      return data[field] is string
        && data[field].size() <= maxLen
        && data[field].trim().size() >= minTrimmedLen;
    }

    function isValidOptionalString(data, field, minLen, maxLen) {
      return !(field in data)
        || (data[field] is string
            && data[field].size() >= minLen
            && data[field].size() <= maxLen);
    }

    function isValidRegion(region) {
      return region is string
        && region in ['${overlay.region}'];
    }

    function isValidCampaign(campaign) {
      return campaign is string
        && campaign in ['${intakeCampaignId}'];
    }

    function isValidPostalCode(region, code) {
      return code is string
        && code.size() <= 16
        && (
          (region == '${overlay.region}' && code.matches('${escapedPattern}'))
        );
    }

    function isValidOptionalEmail(data, field, maxLen) {
      return !(field in data)
        || (data[field] is string
            && data[field].size() <= maxLen
            && (data[field].size() == 0
                || data[field].matches('^[^@\\\\s]+@[^@\\\\s]+\\\\.[^@\\\\s]+$')));
    }

    function isValidOptionalCompany(data, field, allowedCompanies) {
      return !(field in data)
        || (data[field] is string
            && data[field].size() <= 32
            && data[field] in allowedCompanies);
    }

    function isValidOptionalCompanyOther(data, maxLen) {
      return !('companyOther' in data)
        || (data.companyOther is string
            && data.companyOther.size() <= maxLen
            && (data.companyOther.size() == 0
                || ('company' in data
                    && data.company in [${otherList}])));
    }

    function isOwnScreenshotPath(path, region, campaign) {
      let parts = path.split('/');
      return parts.size() == 4
        && parts[0] == 'evidence'
        && parts[1] == region
        && parts[2] == campaign
        && parts[3].matches('^[A-Za-z0-9_-]{8,64}\\\\.(png|jpg|jpeg|webp)$');
    }

    function isValidOptionalScreenshotPath(data, field) {
      return !(field in data)
        || (data[field] is string
            && data[field].size() <= 260
            && (data[field].size() == 0
                || isOwnScreenshotPath(data[field], data.region, data.campaign)));
    }

    function isValidOptionalFollowUp(data, field) {
      return !(field in data)
        || (data[field] is string
            && data[field].matches('^[A-Za-z0-9]{20}$'));
    }

    function isValidSubmission(data) {
      let allowedFields = [
        'region',
        'campaign',
        'zipCode',
        'signerName',
        'signerEmail',
        'company',
        'companyOther',
        'note',
        'screenshotPath',
        'followUpOf',
        'createdAt'
      ];
      let requiredFields = [
        'region',
        'campaign',
        'zipCode',
        'signerName',
        'createdAt'
      ];
      let allowedCompanies = [
${companyListLines}
      ];

      return hasOnlyAllowedFields(allowedFields)
        && hasRequiredFields(requiredFields)
        && isValidRegion(data.region)
        && isValidCampaign(data.campaign)
        && isValidPostalCode(data.region, data.zipCode)
        && validTrimmedStringLength(data, 'signerName', 2, 120)
        && data.createdAt is timestamp
        && data.createdAt == request.time
        && isValidOptionalEmail(data, 'signerEmail', 160)
        && isValidOptionalCompany(data, 'company', allowedCompanies)
        && isValidOptionalCompanyOther(data, 120)
        && isValidOptionalString(data, 'note', 0, 2000)
        && isValidOptionalScreenshotPath(data, 'screenshotPath')
        && isValidOptionalFollowUp(data, 'followUpOf');
    }

    match /submissions/{submissionId} {
      allow create: if submissionId.matches('^[A-Za-z0-9]{20}$')
        && isValidSubmission(request.resource.data);
      allow read: if isAdmin();
      allow update: if false;
      allow delete: if isAdmin();
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
`;
}

function buildChapterStorageRules({ campaign, overlay }) {
  const intakeCampaignId = overlay.intakeCampaignId || campaign.slug;
  return `rules_version = '2';

// Generated by scripts/sync_campaigns.mjs for chapter ${overlay.region} (${campaign.slug}).
// Deploy only to this state chapter's own Firebase project (never the official hub project).

service firebase.storage {
  match /b/{bucket}/o {
    function isAcceptedRegion(region) {
      return region in ['${overlay.region}'];
    }

    function isAcceptedCampaign(campaign) {
      return campaign in ['${intakeCampaignId}'];
    }

    function isMatchingSafeImage(fileName, contentType) {
      return (fileName.matches('^[A-Za-z0-9_-]{8,64}\\\\.png$') && contentType == 'image/png')
          || (fileName.matches('^[A-Za-z0-9_-]{8,64}\\\\.(jpg|jpeg)$') && contentType == 'image/jpeg')
          || (fileName.matches('^[A-Za-z0-9_-]{8,64}\\\\.webp$') && contentType == 'image/webp');
    }

    match /evidence/{region}/{campaign}/{fileName} {
      allow create: if resource == null
                    && isAcceptedRegion(region)
                    && isAcceptedCampaign(campaign)
                    && request.resource != null
                    && request.resource.size > 0
                    && request.resource.size <= 8 * 1024 * 1024
                    && request.resource.contentType is string
                    && isMatchingSafeImage(fileName, request.resource.contentType);

      allow read, delete: if request.auth != null
                          && ('admin' in request.auth.token)
                          && request.auth.token.admin == true;
      allow update: if false;
    }

    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
`;
}

function renderActiveCampaignsSyncBlock(liveRollouts, campaigns) {
  const cards = liveRollouts.map((live) => {
    const campaign = campaigns[live.slug];
    const href = live.url.startsWith('/') ? `.${live.url}` : live.url;
    const summary = live.overlay.page?.hubSummary || campaign.summary;
    return [
      '              <li class="campaign-card">',
      '                <div class="campaign-card-head">',
      `                  <h3>${escapeHtml(live.title)}</h3>`,
      '                  <!-- copy:session -->',
      `                  <span class="campaign-status">${escapeHtml(live.sessionBadge)}</span>`,
      '                </div>',
      '                <p>',
      `                  ${escapeHtml(summary)}`,
      '                </p>',
      '                <div class="campaign-actions">',
      `                  <a class="btn-primary" href="${escapeHtml(href)}">`,
      `                    <span>Open ${escapeHtml(live.name)} Campaign</span>`,
      '                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5"/></svg>',
      '                  </a>',
      '                </div>',
      '              </li>'
    ].join('\n');
  });

  return `${SYNC_ACTIVE_START}\n            <ul class="campaign-list">\n${cards.join('\n')}\n            </ul>\n            ${SYNC_ACTIVE_END}`;
}

const ARROW_SVG = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5"/></svg>';
/* Marks a link that leaves the site. Hidden from screen readers, whose link text already names GitHub. */
const EXT_MARK = '<span aria-hidden="true"> ↗</span>';

function campaignsRepoFromFolderUrl(folderUrl) {
  const idx = typeof folderUrl === 'string' ? folderUrl.indexOf('/tree/') : -1;
  return idx > 0 ? folderUrl.slice(0, idx) : CANONICAL_CAMPAIGNS_REPO_URL;
}

/* "https://github.com/owner/name" -> "owner/name", for sentences that name the repository. */
function repoShortName(repoUrl) {
  try {
    return new URL(repoUrl).pathname.replace(/^\/+|\/+$/g, '');
  } catch {
    return '';
  }
}

/* A file in the campaigns repository, on the same branch the brief folder link uses. */
function campaignsFileUrl(folderUrl, relPath) {
  const match = /^(.*)\/tree\/([^/]+)\//.exec(typeof folderUrl === 'string' ? folderUrl : '');
  const repoUrl = match ? match[1] : CANONICAL_CAMPAIGNS_REPO_URL;
  const branch = match ? match[2] : 'main';
  return `${repoUrl}/blob/${branch}/${relPath}`;
}

function externalLinkHtml(url, label, className = '') {
  const cls = className ? ` class="${className}"` : '';
  return `<a${cls} href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

function stageBadgeHtml(item) {
  if (item.stage === 'ready') {
    const liveAbbrs = (item.rollout?.liveStates || []).map((s) => s.abbr).join(', ');
    return `<span class="campaign-status">${escapeHtml(liveAbbrs ? `Ready · Live in ${liveAbbrs}` : 'Ready for State Launch')}</span>`;
  }
  const label = item.stage === 'draft' ? 'Draft' : 'Scoping';
  const n = item.openQuestions.length;
  return `<span class="campaign-status campaign-status--draft">${escapeHtml(`${label} · ${n} Open Question${n === 1 ? '' : 's'}`)}</span>`;
}

/* /drafts/ proposal ledger: one flat hairline row per campaign, grouped by stage. The row's
   state line is empty here; public/drafts.js fills it for the state a visitor picks. */
function renderDraftsLedgerSyncBlock(catalogItems, { groupHeadingLevel = 2 } = {}) {
  const gTag = `h${groupHeadingLevel}`;
  const cTag = `h${Math.min(6, groupHeadingLevel + 1)}`;
  const readyItems = catalogItems.filter((item) => item.stage === 'ready');
  const draftItems = catalogItems.filter((item) => item.stage === 'draft');
  const scopingItems = catalogItems.filter((item) => item.stage === 'scoping');

  const renderRow = (item) => {
    const repoUrl = campaignsRepoFromFolderUrl(item.community.folderUrl);
    const threads = Array.isArray(item.community.openQuestionDiscussions) ? item.community.openQuestionDiscussions : [];
    const count = item.openQuestions.length;

    const questionsHtml = count
      ? [
          '                <details class="quiet-disclosure">',
          `                  <summary>${count} open question${count === 1 ? '' : 's'} to settle before launch</summary>`,
          '                  <ol class="quiet-questions-list" role="list">',
          ...item.openQuestions.map((q, idx) => {
            const threadUrl = discussionThreadUrl(repoUrl, threads[idx]);
            const link = threadUrl
              ? ` ${externalLinkHtml(threadUrl, `Discuss #${threads[idx]} on GitHub${EXT_MARK}`, 'quiet-jump-link')}`
              : '';
            return [
              '                    <li>',
              `                      <span class="mono-index" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>`,
              `                      <div>${escapeHtml(q)}${link}</div>`,
              '                    </li>'
            ].join('\n');
          }),
          '                  </ol>',
          '                </details>'
        ].join('\n')
      : '';

    const actions = [
      `<a class="btn-primary" href="./${escapeHtml(item.slug)}/" data-dossier-link><span>Read Brief &amp; Check Your State</span>${ARROW_SVG}</a>`
    ];
    for (const live of item.rollout.liveStates) {
      const href = live.url.startsWith('/') ? `..${live.url}` : live.url;
      actions.push(`<a class="quiet-jump-link" href="${escapeHtml(href)}">${escapeHtml(`Open the ${live.name} campaign`)}</a>`);
    }

    return [
      `              <li class="ledger-row" data-campaign-slug="${escapeHtml(item.slug)}" data-campaign-stage="${escapeHtml(item.stage)}">`,
      '                <div class="ledger-row-head">',
      '                  <div class="ledger-row-title-group">',
      `                    <${cTag}>${escapeHtml(item.title)}</${cTag}>`,
      `                    ${stageBadgeHtml(item)}`,
      '                  </div>',
      `                  <span class="meta-label">${escapeHtml(`Last verified ${formatReadDate(item.lastVerified)}`)}</span>`,
      '                </div>',
      '                <p class="ledger-state-line" data-state-line hidden></p>',
      `                <p class="ledger-row-summary">${escapeHtml(item.summary)}</p>`,
      ...(item.targeting?.scopeSummary
        ? [`                <p class="ledger-row-scope"><strong>Scope:</strong> ${escapeHtml(item.targeting.scopeSummary)}</p>`]
        : []),
      ...(questionsHtml ? [questionsHtml] : []),
      '                <div class="ledger-row-actions">',
      ...actions.map((a) => `                  ${a}`),
      '                </div>',
      '              </li>'
    ].join('\n');
  };

  const renderGroup = (stage, title, subtitle, items) => {
    if (items.length === 0) return '';
    return [
      `          <div class="ledger-group" data-stage="${escapeHtml(stage)}">`,
      '            <div class="ledger-group-head">',
      `              <${gTag}>${escapeHtml(title)}</${gTag}>`,
      `              <p class="ledger-group-sub">${escapeHtml(subtitle)}</p>`,
      '            </div>',
      '            <ul class="ledger-rows">',
      ...items.map(renderRow),
      '            </ul>',
      '          </div>'
    ].join('\n');
  };

  const groups = [
    renderGroup('ready', 'Ready for Additional States', 'Verified brief and primary sources complete; ready for local state teams to adopt.', readyItems),
    renderGroup('draft', 'Drafts Open for Research & Discussion', 'Working proposals with open policy questions to settle before state launch.', draftItems),
    renderGroup('scoping', 'Early Scoping — Gathering Receipts', 'Tracking real-world examples and existing bills before drafting a formal proposal.', scopingItems)
  ].filter(Boolean).join('\n');

  return `${SYNC_DRAFTS_START}\n        <div class="ledger-groups">\n${groups}\n        </div>\n        ${SYNC_DRAFTS_END}`;
}

const DOSSIER_STAGES = [
  { key: 'scoping', label: 'Scoping', desc: 'Gathering examples and checking existing law' },
  { key: 'draft', label: 'Draft', desc: 'Settling open policy questions' },
  { key: 'ready', label: 'Ready', desc: 'Verified brief for state teams' },
  { key: 'live', label: 'Live in a state', desc: 'Asking lawmakers to act' }
];

const DECISION_TYPE_LABELS = {
  correction: 'Correction',
  scoping: 'Scoping decision',
  draft: 'Move to draft',
  'state-launch': 'State launch',
  promotion: 'Promotion to ready',
  pause: 'Pause',
  governance: 'Governance'
};

function renderSourceItems(sources, pad) {
  return sources.map((src) => {
    const read = src.readDate ? ` <span class="dossier-source-date">· read ${escapeHtml(formatReadDate(src.readDate))}</span>` : '';
    return `${pad}<li>${externalLinkHtml(src.url, escapeHtml(src.label))}${read}</li>`;
  }).join('\n');
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function joinNames(names) {
  if (names.length <= 1) return names.join('');
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/* The launch checklist (docs/PARTICIPATION.md §9.3). Every line is worked out from the brief's
   own reviewed data: its sources, its state map, its open questions and its decision records.
   Nothing about progress is typed by hand, so the list cannot claim a step that has not happened. */
export function computePromotionChecklist({ item, pack, decisions = [] }) {
  const evidenceRows = Array.isArray(pack?.evidence) ? pack.evidence : [];
  const allSources = evidenceRows.length
    ? evidenceRows.flatMap((row) => (Array.isArray(row.sources) ? row.sources : []))
    : (Array.isArray(pack?.sources) ? pack.sources : []);
  const datedSources = allSources.filter((src) => src && src.url && src.readDate).length;

  const liveStates = item.rollout?.liveStates || [];
  const verifyingStates = item.rollout?.verifyingStates || [];
  const excluded = Object.values(item.targeting?.states || {}).filter((info) => info.eligibility === 'excluded');
  const excludedCited = excluded.filter((info) => info.sourceUrl && info.sourceLabel && info.readDate);
  const scopeRecorded = Boolean(item.targeting?.scopeSummary);
  const exclusionsMet = scopeRecorded && excludedCited.length === excluded.length;
  const openCount = item.openQuestions.length;
  // While fewer than three chapters exist, one live state or two teams adopting counts (§7).
  const pullMet = liveStates.length > 0 || verifyingStates.length >= 2;
  const promotion = decisions.find((record) => record.type === 'promotion');

  const checks = [
    {
      label: 'At least 3 dated public sources',
      done: datedSources >= 3,
      status: datedSources >= 3 ? `Done · ${plural(datedSources, 'source', 'sources')}` : `Open · ${datedSources} of 3`
    },
    {
      label: 'Existing state laws checked and listed with a source',
      done: exclusionsMet,
      status: !scopeRecorded
        ? 'Open · Scope not recorded yet'
        : !exclusionsMet
          ? `Open · ${excludedCited.length} of ${excluded.length} have a source`
          : excluded.length === 0
            ? 'Done · No state excluded'
            : `Done · ${plural(excluded.length, 'state', 'states')} listed`
    },
    {
      label: 'Open questions settled',
      done: openCount === 0,
      status: openCount === 0 ? 'Done · None open' : `Open · ${openCount} still open`
    },
    {
      label: 'Wanted in more than one state',
      done: pullMet,
      status: liveStates.length > 0
        ? `Done · Live in ${liveStates.map((s) => s.abbr).join(', ')}`
        : verifyingStates.length >= 2
          ? `Done · ${verifyingStates.length} state teams`
          : `Open · ${verifyingStates.length} of 2 state teams`
    },
    {
      label: '14-day public comment period',
      done: Boolean(promotion),
      status: promotion
        ? `Done · Recorded ${formatReadDate(promotion.date)}`
        : item.stage === 'ready' ? 'Open · No decision record on file' : 'Open · No decision record yet'
    }
  ];

  return { checks, doneCount: checks.filter((check) => check.done).length, total: checks.length };
}

/* Brief Dossier: one compiled page per campaign at public/drafts/<slug>/index.html
   (docs/PARTICIPATION.md §9), laid out as flat alternating bands. Built only from reviewed,
   validated pack data with every value escaped. The page is complete without scripts;
   public/dossier.js reads the embedded JSON block to add the state picker. */
function renderBriefDossierPage({ item, pack, regionNames, routingMode, catalogItems = [], liveRollouts = [], parseDecisionRecordPath = () => null, intake = { mode: 'static', firebaseConfig: '' }, discussions = { provider: 'none' } }) {
  const slug = item.slug;
  const stage = item.stage;
  const liveStates = item.rollout?.liveStates || [];
  const verifyingStates = item.rollout?.verifyingStates || [];
  const repoUrl = campaignsRepoFromFolderUrl(item.community.folderUrl);
  const repoName = repoShortName(repoUrl);
  const mainThreadNumber = item.community.discussionNumber;
  const mainThreadUrl = discussionThreadUrl(repoUrl, mainThreadNumber);
  const questionThreads = Array.isArray(item.community.openQuestionDiscussions) ? item.community.openQuestionDiscussions : [];
  const anyQuestionThread = item.openQuestions.some((_, idx) => discussionThreadUrl(repoUrl, questionThreads[idx]));
  const stateName = (code) => regionNames.get(code) || code;
  const relHref = (url) => (url.startsWith('/') ? `../..${url}` : url);
  const excluded = Object.entries(item.targeting?.states || {}).filter(([, info]) => info.eligibility === 'excluded');
  const decisions = (Array.isArray(item.community.decisions) ? item.community.decisions : [])
    .map((path) => parseDecisionRecordPath(path))
    .filter(Boolean)
    .sort((x, y) => y.date.localeCompare(x.date));

  const stageNote = {
    ready: 'Verified brief with dated primary sources, ready for local state teams to adopt.',
    draft: 'Draft proposal. Open questions are still being researched before asking lawmakers to act.',
    scoping: 'Early scoping. Volunteers are gathering real examples and checking existing law before drafting a proposal.'
  }[stage];

  // Band 1: header, where it stands, stage rail
  const currentIdx = stage === 'scoping' ? 0 : stage === 'draft' ? 1 : (liveStates.length ? 4 : 2);
  const stepItems = DOSSIER_STAGES.map((step, idx) => {
    const state = idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : 'upcoming';
    const word = state === 'done' ? 'Done' : state === 'current' ? 'Now' : 'Upcoming';
    const label = step.key === 'live' && liveStates.length
      ? `Live in ${liveStates.map((s) => s.abbr).join(', ')}`
      : step.label;
    const current = state === 'current' ? ' aria-current="step"' : '';
    return [
      `          <li class="dossier-stage" data-state="${state}"${current}>`,
      `            <span class="dossier-stage-num">${String(idx + 1).padStart(2, '0')} · ${word}</span>`,
      `            <span class="dossier-stage-label">${escapeHtml(label)}</span>`,
      `            <span class="dossier-stage-desc">${escapeHtml(step.desc)}</span>`,
      '          </li>'
    ].join('\n');
  }).join('\n');

  const heroActions = liveStates.map((live, idx) => (
    `<a class="${idx === 0 ? 'btn-primary' : 'btn-secondary'}" href="${escapeHtml(relHref(live.url))}"><span>${escapeHtml(`Open the Live ${live.name} Campaign`)}</span>${idx === 0 ? ARROW_SVG : ''}</a>`
  ));
  heroActions.push(`<a class="quiet-jump-link" href="#your-state">${liveStates.length ? 'Check another state' : 'Check your state &amp; weigh in'}<span aria-hidden="true"> ↓</span></a>`);

  const bands = [];

  bands.push((tone) => [
    `    <section class="band band--${tone} dossier-header" aria-labelledby="main-heading">`,
    '      <div class="section-container">',
    '        <div class="band-title-wrap">',
    `          <h1 id="main-heading" tabindex="-1">${escapeHtml(item.title)}</h1>`,
    `          <p class="band-subtitle">${escapeHtml(item.headline)}</p>`,
    '          <div class="dossier-badges">',
    `            ${stageBadgeHtml(item)}`,
    `            <span class="meta-label">${escapeHtml(`Last verified ${formatReadDate(item.lastVerified)}`)}</span>`,
    '          </div>',
    `          <p class="dossier-lead">${escapeHtml(item.summary)}</p>`,
    `          <p class="dossier-note">${escapeHtml(stageNote)}</p>`,
    '          <div class="band-action-row">',
    ...heroActions.map((a) => `            ${a}`),
    '          </div>',
    '        </div>',
    '        <ol class="dossier-stages" aria-label="Path to launch">',
    stepItems,
    '        </ol>',
    '      </div>',
    '    </section>'
  ].join('\n'));

  // Band 2: asks (a scoping brief has none yet)
  if (item.proposals.length) {
    const heading = stage === 'ready' ? 'What We Ask Lawmakers to Do' : 'Draft Asks (Still Being Researched)';
    bands.push((tone) => [
      `    <section id="asks" class="band band--${tone}" aria-labelledby="dossier-asks-heading">`,
      '      <div class="section-container">',
      '        <div class="band-head">',
      `          <h2 id="dossier-asks-heading">${escapeHtml(heading)}</h2>`,
      '          <p class="band-sub">Labor Ethics proposes clear standards and asks state lawmakers to act. Legislatures write the bill text.</p>',
      '        </div>',
      '        <ol class="dossier-asks" role="list">',
      ...item.proposals.map((p, idx) => [
        '          <li class="dossier-ask">',
        `            <span class="mono-index" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>`,
        '            <div class="dossier-ask-body">',
        `              <h3>${escapeHtml(p.title)}</h3>`,
        `              <p>${escapeHtml(p.body)}</p>`,
        '            </div>',
        '          </li>'
      ].join('\n')),
      '        </ol>',
      '      </div>',
      '    </section>'
    ].join('\n'));
  }

  // Band 3: status by state. The readout below is the whole picture without scripts;
  // public/dossier.js reveals the picker and swaps the readout for the chosen state.
  {
    const overview = [];
    for (const live of liveStates) {
      overview.push(`              <p><strong>${escapeHtml(`Live in ${live.name}.`)}</strong>${live.sessionBadge ? ` ${escapeHtml(live.sessionBadge)}.` : ''} <a class="quiet-jump-link" href="${escapeHtml(relHref(live.url))}">${escapeHtml(`Open the ${live.name} campaign`)}</a></p>`);
    }
    if (verifyingStates.length) {
      overview.push(`              <p>${escapeHtml(`Local volunteers are verifying lawmaker contacts and state law in ${joinNames(verifyingStates.map((v) => v.name))} before launch.`)}</p>`);
    }
    if (excluded.length) {
      overview.push(`              <p>${escapeHtml(`${plural(excluded.length, 'state already has', 'states already have')} a law covering this. ${excluded.length === 1 ? 'It is' : 'They are'} listed below with a source.`)}</p>`);
    }
    const otherWord = liveStates.length || verifyingStates.length || excluded.length ? 'Every other state' : 'Every state';
    overview.push(`              <p>${escapeHtml(stage === 'ready'
      ? `${otherWord} can adopt this brief once 1–3 local volunteers verify their lawmakers and state law.`
      : `${otherWord} is open: volunteers there can help check existing law and answer the open questions.`)} <a class="quiet-jump-link" href="../../volunteer/">Volunteer in your state</a></p>`);

    const options = [...regionNames.entries()]
      .sort((x, y) => x[1].localeCompare(y[1]))
      .map(([code, name]) => `                  <option value="${escapeHtml(code)}">${escapeHtml(`${name} (${code.includes('-') ? code.split('-')[1] : code})`)}</option>`);

    const excludedDisclosure = excluded.length
      ? [
          '            <details class="quiet-disclosure">',
          `              <summary>${escapeHtml(`See the ${plural(excluded.length, 'state', 'states')} with an existing law on file`)}</summary>`,
          '              <div class="quiet-disclosure-body">',
          '                <ul class="quiet-disclosure-list">',
          ...excluded.map(([code, info]) => {
            const src = info.sourceUrl
              ? ` ${externalLinkHtml(info.sourceUrl, escapeHtml(info.sourceLabel || 'Primary source'))}${info.readDate ? ` <span class="dossier-source-date">· read ${escapeHtml(formatReadDate(info.readDate))}</span>` : ''}`
              : '';
            return `                  <li><strong>${escapeHtml(stateName(code))}:</strong> ${escapeHtml(info.reason)}${src}</li>`;
          }),
          '                </ul>',
          '              </div>',
          '            </details>'
        ]
      : [];

    // The receipt form's "campaign" field is a menu, so it is prefilled with the brief's title.
    let receiptUrl = item.community.shareReceiptUrl;
    try {
      const parsed = new URL(receiptUrl);
      parsed.searchParams.set('campaign', item.title);
      receiptUrl = parsed.href;
    } catch {
      /* keep the plain form link */
    }

    const data = {
      slug,
      title: item.title,
      stage,
      shareReceiptUrl: item.community.shareReceiptUrl,
      live: liveStates.map((s) => ({ region: s.region, name: s.name, url: s.url, sessionBadge: s.sessionBadge || '' })),
      verifying: verifyingStates.map((s) => ({ region: s.region, name: s.name })),
      excluded: Object.fromEntries(excluded.map(([code, info]) => [code, {
        reason: info.reason,
        sourceLabel: info.sourceLabel || '',
        sourceUrl: info.sourceUrl || '',
        readDate: info.readDate ? formatReadDate(info.readDate) : ''
      }]))
    };

    bands.push((tone) => [
      `    <section id="your-state" class="band band--${tone}" aria-labelledby="dossier-state-heading">`,
      '      <div class="section-container">',
      '        <div class="band-head">',
      '          <h2 id="dossier-state-heading">Does This Apply in Your State?</h2>',
      ...(item.targeting?.scopeSummary
        ? [`          <p class="band-sub"><strong>Scope:</strong> ${escapeHtml(item.targeting.scopeSummary)}</p>`]
        : []),
      '        </div>',
      '        <div class="state-picker" id="dossier-state-picker" hidden>',
      '          <ul id="dossier-state-legend" class="state-legend-inline" aria-label="State status key"></ul>',
      '          <p id="dossier-ribbon-keys" class="visually-hidden">Use the arrow keys to move between states, then press Enter or Space to choose one.</p>',
      '          <div id="dossier-state-ribbon" class="state-ribbon" role="toolbar" aria-labelledby="dossier-state-heading" aria-describedby="dossier-ribbon-keys"></div>',
      '          <div class="state-mobile-picker">',
      '            <div class="field">',
      '              <label for="dossier-state-select">Choose your state</label>',
      '              <select id="dossier-state-select" name="region">',
      '                  <option value="">Choose a state</option>',
      ...options,
      '              </select>',
      '            </div>',
      '          </div>',
      '        </div>',
      '        <div class="state-signal-split">',
      '          <div>',
      '            <div id="dossier-state-readout" class="state-readout" data-status="open">',
      '              <h3>Status by State</h3>',
      ...overview,
      '            </div>',
      ...excludedDisclosure,
      '          </div>',
      '          <aside id="dossier-signal-sheet" class="signal-sheet" aria-labelledby="dossier-signal-heading">',
      '            <h3 id="dossier-signal-heading">Hit This in Your State?</h3>',
      '            <p id="dossier-signal-note" class="signal-privacy-note">This site stores nothing you type. Sharing opens a GitHub form: it needs a GitHub account, and what you post there is public under your GitHub username.</p>',
      '            <p id="dossier-signal-desc" class="signal-state-echo">The form asks for the company or platform name, a public https:// link, and the exact wording you saw. This proposal is already filled in.</p>',
      `            <a id="dossier-signal-link" class="btn-primary" href="${escapeHtml(receiptUrl)}" target="_blank" rel="noopener noreferrer"><span>Share a Public Example on GitHub</span>${ARROW_SVG}</a>`,
      '          </aside>',
      '        </div>',
      '        <script type="application/json" id="dossier-data">',
      safeJsonScript(data),
      '        </script>',
      '      </div>',
      '    </section>'
    ].join('\n'));
  }

  // Band 4: evidence & primary sources
  const evidenceRows = Array.isArray(pack.evidence) ? pack.evidence : [];
  const scopingSources = Array.isArray(pack.sources) ? pack.sources : [];
  if (evidenceRows.length || scopingSources.length) {
    bands.push((tone) => {
      const lines = [
        `    <section id="sources" class="band band--${tone}" aria-labelledby="dossier-evidence-heading">`,
        '      <div class="section-container">',
        '        <div class="band-head">',
        '          <h2 id="dossier-evidence-heading">Evidence &amp; Primary Sources</h2>',
        '          <p class="band-sub">Every claim links to a dated public law, agency guidance page, or published company terms.</p>',
        '        </div>'
      ];
      if (evidenceRows.length) {
        lines.push('        <ul class="evidence-rows">');
        for (const row of evidenceRows) {
          lines.push('          <li class="evidence-row">');
          lines.push('            <div class="evidence-row-meta">');
          lines.push(`              <h3>${escapeHtml(row.entity)}</h3>`);
          if (row.subtitle) lines.push(`              <p class="evidence-row-sub">${escapeHtml(row.subtitle)}</p>`);
          lines.push('            </div>');
          lines.push('            <div class="evidence-row-body">');
          lines.push(`              <p>${escapeHtml(row.requirement)}</p>`);
          lines.push(`              <p class="evidence-row-fine">${escapeHtml(row.finePrint)}</p>`);
          lines.push('              <ul class="evidence-row-sources">');
          lines.push(renderSourceItems(row.sources, '                '));
          lines.push('              </ul>');
          lines.push('            </div>');
          lines.push('          </li>');
        }
        lines.push('        </ul>');
      } else {
        lines.push('        <ul class="evidence-row-sources">');
        lines.push(renderSourceItems(scopingSources, '          '));
        lines.push('        </ul>');
      }
      lines.push('      </div>', '    </section>');
      return lines.join('\n');
    });
  }

  // Band 5: open questions, then the computed launch checklist and decision history
  {
    const { checks, doneCount, total } = computePromotionChecklist({ item, pack, decisions });
    const count = item.openQuestions.length;
    bands.push((tone) => {
      const lines = [
        `    <section id="questions" class="band band--${tone}" aria-labelledby="dossier-questions-heading">`,
        '      <div class="section-container">'
      ];
      if (count) {
        const lead = stage === 'scoping'
          ? 'Volunteers are gathering public examples and answering these before drafting proposals.'
          : 'These need answers before asking state lawmakers to act.';
        const how = anyQuestionThread
          ? ' A question with its own thread links to it on GitHub. Anyone can read a thread; replying needs a GitHub account.'
          : ` Threads for these questions have not been opened yet. ${externalLinkHtml(item.community.discussionUrl, `Browse discussions on GitHub${EXT_MARK}`, 'quiet-jump-link')}`;
        lines.push(
          '        <div class="band-head">',
          '          <h2 id="dossier-questions-heading">Open Questions</h2>',
          `          <p class="band-sub">${escapeHtml(lead)}${how}</p>`,
          '        </div>',
          '        <ol class="questions-rows" role="list">'
        );
        item.openQuestions.forEach((q, idx) => {
          const threadUrl = discussionThreadUrl(repoUrl, questionThreads[idx]);
          lines.push('          <li class="question-row">');
          lines.push(`            <span class="mono-index" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>`);
          lines.push('            <div class="question-row-body">');
          lines.push(`              <p>${escapeHtml(q)}</p>`);
          if (threadUrl) {
            lines.push(`              ${externalLinkHtml(threadUrl, `Discuss question ${idx + 1} (#${questionThreads[idx]}) on GitHub${EXT_MARK}`, 'quiet-jump-link')}`);
          }
          lines.push('            </div>');
          lines.push('          </li>');
        });
        lines.push('        </ol>');
      } else {
        lines.push(
          '        <h2 id="dossier-questions-heading" class="visually-hidden">Open Questions</h2>',
          `        <p class="questions-settled-note">${stage === 'ready' ? 'All policy questions were settled before launch.' : 'No open questions are listed for this brief right now.'}</p>`
        );
      }

      lines.push(
        '        <details class="quiet-disclosure quiet-disclosure--wide">',
        `          <summary>${escapeHtml(`${decisions.length ? 'Launch checklist & past decisions' : 'Launch checklist'} · ${doneCount} of ${total} checks complete`)}</summary>`,
        '          <div class="quiet-disclosure-body">',
        `            <div class="checklist-split" data-single="${decisions.length ? 'false' : 'true'}">`,
        '              <div>',
        '                <h3>Promotion Checklist</h3>',
        '                <ul class="plain-check-list">'
      );
      for (const check of checks) {
        lines.push(`                  <li><span><span aria-hidden="true">${check.done ? '✓' : '◻'} </span>${escapeHtml(check.label)}</span><span class="${check.done ? 'check-done' : 'check-open'}">${escapeHtml(check.status)}</span></li>`);
      }
      lines.push('                </ul>', '              </div>');
      if (decisions.length) {
        lines.push('              <div>', '                <h3>Decision History</h3>', '                <ul class="plain-decision-list">');
        for (const record of decisions) {
          lines.push(`                  <li><span>${escapeHtml(formatReadDate(record.date))}</span>${externalLinkHtml(campaignsFileUrl(item.community.folderUrl, record.path), `${escapeHtml(DECISION_TYPE_LABELS[record.type] || record.type)}<span class="visually-hidden"> decision record on GitHub</span>${EXT_MARK}`, 'quiet-jump-link')}</li>`);
        }
        lines.push('                </ul>', '              </div>');
      }
      lines.push('            </div>', '          </div>', '        </details>', '      </div>', '    </section>');
      return lines.join('\n');
    });
  }

  // Band 6: discussion. Links only when provider is "none"; click-to-load giscus panel when "giscus".
  const useGiscusPanel = discussions.provider === 'giscus' && Boolean(mainThreadUrl) && Boolean(repoName);
  bands.push((tone) => {
    const lines = [
      `    <section class="band band--${tone}" id="dossier-discussion" aria-labelledby="dossier-discussion-heading">`,
      '      <div class="section-container">',
      '        <div class="band-head">',
      '          <h2 id="dossier-discussion-heading">Discussion</h2>'
    ];
    if (mainThreadUrl) {
      lines.push(`          <p class="band-sub">${escapeHtml(`This brief has one thread, #${mainThreadNumber}, in ${repoName || 'the campaigns repository'} on GitHub.${anyQuestionThread ? ' Each open question with a thread is linked above.' : ''}`)}</p>`);
      lines.push('        </div>');
      if (useGiscusPanel) {
        lines.push(`        <div class="discussion-panel" data-discussion-panel data-giscus-repo="${escapeHtml(repoName)}" data-giscus-number="${mainThreadNumber}" data-brief-title="${escapeHtml(item.title)}">`);
        lines.push('          <div class="discussion-strip">');
        lines.push('            <p>Reading needs no account. Replying needs a GitHub account and a one-time approval of the giscus app, and replies are public. Loading the thread here connects your browser to giscus.app and GitHub; nothing connects until you choose to.</p>');
        lines.push('            <div class="discussion-actions">');
        lines.push('              <button type="button" class="btn-secondary" data-load-discussion aria-expanded="false" aria-controls="dossier-discussion-frame-wrap" hidden>Load discussion</button>');
        lines.push(`              ${externalLinkHtml(mainThreadUrl, `Open it on GitHub instead${EXT_MARK}`, 'quiet-jump-link')}`);
        lines.push('            </div>');
        lines.push('          </div>');
        lines.push('          <div id="dossier-discussion-frame-wrap" class="discussion-loaded" data-discussion-loaded hidden>');
        lines.push('            <p class="discussion-error" data-discussion-error role="alert" hidden></p>');
        lines.push('            <div class="discussion-frame-slot" data-discussion-slot></div>');
        lines.push('            <div class="discussion-loaded-bar">');
        lines.push('              <button type="button" class="btn-secondary-sm" data-hide-discussion>Hide discussion</button>');
        lines.push('            </div>');
        lines.push('          </div>');
        lines.push('        </div>');
      } else {
        lines.push('        <div class="discussion-strip">');
        lines.push('          <p>Reading needs no account. Replying needs a GitHub account, and replies are public.</p>');
        lines.push('          <div class="discussion-actions">');
        lines.push(`            ${externalLinkHtml(mainThreadUrl, `Open the Discussion on GitHub${EXT_MARK}`, 'btn-secondary')}`);
        lines.push('          </div>');
        lines.push('        </div>');
      }
    } else {
      lines.push('        </div>');
      lines.push(`        <p class="discussion-none">No discussion thread has been opened for this brief yet. ${externalLinkHtml(item.community.discussionUrl, `Browse all discussions on GitHub${EXT_MARK}`, 'quiet-jump-link')}</p>`);
    }
    lines.push('      </div>', '    </section>');
    return lines.join('\n');
  });

  // Bands alternate white and ledger in the order they are actually rendered.
  const bandsHtml = bands.map((render, idx) => render(idx % 2 === 0 ? 'white' : 'ledger')).join('\n\n');

  const jumpItems = [];
  if (item.proposals.length) jumpItems.push('<li><a href="#asks">Asks</a></li>');
  jumpItems.push('<li><a href="#your-state">Your State</a></li>');
  if (evidenceRows.length || scopingSources.length) jumpItems.push('<li><a href="#sources">Sources</a></li>');
  jumpItems.push(`<li><a href="#questions">${item.openQuestions.length ? 'Open Questions' : 'Launch Checklist'}</a></li>`);
  jumpItems.push('<li><a href="#dossier-discussion">Discussion</a></li>');

  const mastheadHtml = renderPlatformMastheadHtml({
    relPrefix: '../../',
    currentRelPath: `drafts/${slug}/index.html`,
    catalogItems,
    liveRollouts,
    routingMode,
    directoryId: 'site-directory'
  });

  const footerNav = renderFooterNavHtml({
    relPrefix: '../../',
    currentRelPath: `drafts/${slug}/index.html`,
    routingMode
  });
  const licenseLabel = item.license === 'CC0-1.0' ? 'CC0 1.0' : item.license;
  // Set for every brief page at once by firebase/brief-intake.json & scripts/brief-discussions.json.
  const firebaseMetaLine = intake.mode === 'firebase'
    ? `  <meta name="firebase-config" content="${escapeHtml(intake.firebaseConfig)}">\n`
    : '';
  const discussionScriptLine = useGiscusPanel
    ? '  <script type="module" src="../../discussion-embed.js"></script>\n'
    : '';
  const canonicalOrigin = CANONICAL_HUB_URL.replace(/\/$/, '');
  const canonicalUrl = `${canonicalOrigin}/drafts/${slug}/`;
  const imageUrl = `${canonicalOrigin}/og/draft-${slug}.png`;
  const dossierTitle = `${item.title} — Brief & Status — Labor Ethics`;
  const imageAlt = `Labor Ethics brief placard card for ${item.title}: ${item.headline}`;
  const dossierCitations = collectPrimarySourceUrls(pack);
  const dossierJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationJsonLd(canonicalOrigin),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${canonicalOrigin}/`
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Proposals',
            item: `${canonicalOrigin}/drafts/`
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: item.title,
            item: canonicalUrl
          }
        ]
      },
      {
        '@type': 'Article',
        '@id': `${canonicalUrl}#article`,
        url: canonicalUrl,
        headline: item.headline,
        description: item.headline,
        ...(item.lastVerified ? { dateModified: item.lastVerified } : {}),
        inLanguage: 'en-US',
        image: imageUrl,
        publisher: { '@id': `${canonicalOrigin}/#organization` },
        author: { '@id': `${canonicalOrigin}/#organization` },
        ...(item.license === 'CC0-1.0' ? { license: 'https://creativecommons.org/publicdomain/zero/1.0/' } : {}),
        citation: dossierCitations,
        isPartOf: {
          '@type': 'WebSite',
          url: `${canonicalOrigin}/`,
          name: 'Labor Ethics'
        }
      }
    ]
  };
  const socialAndSeoHead = renderSocialAndSeoHead({
    canonicalUrl,
    ogType: 'article',
    title: dossierTitle,
    description: item.headline,
    imageUrl,
    imageAlt,
    jsonLd: dossierJsonLd
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Generated by scripts/sync_campaigns.mjs from github.com/laborethics/campaigns. Do not edit by hand. -->
  <title>${escapeHtml(dossierTitle)}</title>
  <meta name="description" content="${escapeHtml(item.headline)}">
  <meta name="theme-color" content="#11161F">
  <meta name="campaign-slug" content="${escapeHtml(slug)}">
  <meta name="campaign-stage" content="${escapeHtml(stage)}">
  <meta name="discussion-provider" content="${escapeHtml(useGiscusPanel ? 'giscus' : 'none')}">
  <meta name="intake-mode" content="${escapeHtml(intake.mode)}">
${firebaseMetaLine}  <link rel="icon" href="../../favicon.ico" sizes="32x32">
  <link rel="icon" href="../../logo.svg" type="image/svg+xml">
  <link rel="icon" href="../../favicon-48x48.png" type="image/png" sizes="48x48">
  <link rel="icon" href="../../favicon-32x32.png" type="image/png" sizes="32x32">
  <link rel="icon" href="../../favicon-16x16.png" type="image/png" sizes="16x16">
  <link rel="apple-touch-icon" sizes="180x180" href="../../apple-touch-icon.png">
  <link rel="manifest" href="../../site.webmanifest">
${socialAndSeoHead}  <link rel="preload" href="../../fonts/barlow-condensed-1.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="../../fonts/public-sans-normal-0.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="../../fonts.css">
  <link rel="stylesheet" href="../../styles.css">
  <script type="module" src="../../dossier.js"></script>
${discussionScriptLine}</head>
<body>
  <a class="skip-link" href="#main-heading">Skip to main content</a>

  ${mastheadHtml}

  <div class="context-strip">
    <div class="context-strip-inner">
      <nav class="context-breadcrumb" aria-label="Breadcrumb">
        <ol class="context-breadcrumb-list">
          <li><a href="../">Proposals</a></li>
          <li aria-current="page">${escapeHtml(item.title)}</li>
        </ol>
      </nav>
      <nav class="context-jumps" aria-label="On this page">
        <ul class="context-jumps-list">
          ${jumpItems.join('\n          ')}
        </ul>
      </nav>
    </div>
  </div>

  <main id="main-content">
${bandsHtml}
  </main>

  <footer class="site-footer site-footer--platform">
    <div class="section-container footer-inner">
      <div class="footer-brand">
        <div class="footer-brand-head">
          <a class="masthead-brand-link" href="../../" aria-label="Labor Ethics home">
            <span class="seal-mark" aria-hidden="true">
              <img src="../../logo.svg" width="25" height="25" alt="" decoding="async">
            </span>
            <span class="masthead-title">LABOR ETHICS</span>
          </a>
          <span class="masthead-role">Campaign Brief</span>
        </div>
        <p class="footer-headline">Researched in the open before asking state lawmakers to act.</p>
        <p class="footer-note">${escapeHtml(licenseLabel)} · ${externalLinkHtml(item.community.folderUrl, 'View brief files on GitHub')}</p>
      </div>
      ${footerNav}
    </div>
  </footer>
</body>
</html>
`;
}

function replaceSyncedMarkerBlock(html, startMarker, endMarker, replacement, fileLabel) {
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`${fileLabel} is missing synced markers ${startMarker} ... ${endMarker}`);
  }
  return `${html.slice(0, startIdx)}${replacement}${html.slice(endIdx + endMarker.length)}`;
}

function detectPrecedingHeadingLevel(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return 2;
  const before = html.slice(0, idx).replace(/<dialog\b[\s\S]*?<\/dialog>/gi, '');
  const matches = [...before.matchAll(/<h([1-6])\b[^>]*>/gi)];
  return matches.length ? Number(matches[matches.length - 1][1]) : 2;
}

export async function syncCampaigns({
  rootDir = DEFAULT_ROOT,
  fromDir = null,
  write = false,
  routingMode = null
} = {}) {
  const absRoot = resolve(rootDir);
  if (routingMode !== null && !ROUTING_MODES.includes(routingMode)) {
    throw new Error(`Invalid --routing-mode "${routingMode}"; expected "path" or "subdomain".`);
  }
  const campaignMod = await loadModuleFromRoot(absRoot, 'public', 'campaign.js');
  const regionMod = await loadModuleFromRoot(absRoot, 'public', 'region.js');
  const chaptersMod = await loadModuleFromRoot(absRoot, 'public', 'chapters.js');
  const coverageMod = await loadModuleFromRoot(absRoot, 'public', 'coverage.js');

  const validators = {
    checkCampaignPack: campaignMod.checkCampaignPack,
    checkScopingPack: campaignMod.checkScopingPack,
    checkStateOverlay: campaignMod.checkStateOverlay,
    checkCampaignCatalog: campaignMod.checkCampaignCatalog,
    campaignStage: campaignMod.campaignStage,
    safeHttpsUrl: campaignMod.safeHttpsUrl,
    parseDecisionRecordPath: campaignMod.parseDecisionRecordPath
  };

  const prevSnapshotPath = join(absRoot, 'scripts', 'campaigns-snapshot.json');
  const prevSnapshot = existsSync(prevSnapshotPath)
    ? readJson(prevSnapshotPath, 'scripts/campaigns-snapshot.json')
    : null;

  const sourceData = fromDir
    ? loadFromCampaignsDir(fromDir, validators)
    : loadFromSnapshot(absRoot, validators);

  const effectiveRoutingMode = routingMode
    || (fromDir ? prevSnapshot?.routingMode : sourceData.routingMode)
    || 'path';
  const subdomainRegions = Array.isArray(sourceData.subdomainRegions)
    ? sourceData.subdomainRegions
    : (Array.isArray(prevSnapshot?.subdomainRegions) ? prevSnapshot.subdomainRegions : []);

  const coveragePath = join(absRoot, 'public', 'coverage.json');
  const coverage = readJson(coveragePath, 'public/coverage.json');
  const coverageProblems = coverageMod.checkCoveragePack(coverage);
  if (coverageProblems.length) {
    throw new Error(`Invalid public/coverage.json: ${coverageProblems.join('; ')}`);
  }
  const coverageByCode = new Map(coverage.regions.map((r) => [r.code, r]));
  const officialProjectId = getOfficialProjectId(absRoot);
  const briefIntake = readBriefIntake(absRoot, officialProjectId);
  const briefDiscussions = readBriefDiscussions(absRoot);

  const regionPacksCache = new Map();
  const loadRegionPack = (regionCode) => {
    if (regionPacksCache.has(regionCode)) return regionPacksCache.get(regionCode);
    const filePath = join(absRoot, 'public', 'regions', `${regionCode.toLowerCase()}.json`);
    if (!existsSync(filePath)) return null;
    const pack = readJson(filePath, `public/regions/${regionCode.toLowerCase()}.json`);
    const problems = regionMod.checkPack(pack);
    if (problems.length) {
      throw new Error(`Invalid public/regions/${regionCode.toLowerCase()}.json: ${problems.join('; ')}`);
    }
    if (pack.region.code !== regionCode) {
      throw new Error(`Region pack ${regionCode.toLowerCase()}.json declares region.code "${pack.region.code}".`);
    }
    regionPacksCache.set(regionCode, pack);
    return pack;
  };

  // Cross-layer gatekeeping & rollout resolution
  const liveRollouts = [];
  const rolloutsBySlug = new Map();

  for (const [slug, campaign] of Object.entries(sourceData.campaigns)) {
    const stage = validators.campaignStage(campaign);
    const overlays = sourceData.stateOverlays?.[slug] || {};
    const liveStates = [];
    const verifyingStates = [];

    for (const [regionCode, overlay] of Object.entries(overlays)) {
      if (stage !== 'ready') {
        throw new Error(`Campaign "${slug}" is at stage "${stage}" and cannot ship state overlay ${regionCode}.`);
      }

      const targetingEntry = campaign.targeting?.states?.[regionCode];
      if (targetingEntry?.eligibility === 'excluded') {
        throw new Error(`Refusing ${overlay.rolloutStatus} overlay for excluded state ${regionCode} in "${slug}": ${targetingEntry.reason}`);
      }
      if (campaign.targeting?.defaultEligibility === 'listed_only' && !['target', 'open'].includes(targetingEntry?.eligibility)) {
        throw new Error(`Refusing ${overlay.rolloutStatus} overlay for non-targeted state ${regionCode} in "${slug}" (defaultEligibility is "listed_only").`);
      }

      const covEntry = coverageByCode.get(regionCode);
      const regionPack = loadRegionPack(regionCode);

      if (overlay.rolloutStatus === 'live') {
        if (!regionPack) {
          throw new Error(`Refusing live state ${regionCode} for "${slug}": missing public/regions/${regionCode.toLowerCase()}.json.`);
        }
        if (!covEntry || covEntry.status !== 'active' || !Number.isInteger(covEntry.leadsCount) || covEntry.leadsCount < 1) {
          throw new Error(`Refusing live state ${regionCode} for "${slug}": public/coverage.json must already have human-confirmed status "active" and leadsCount >= 1.`);
        }

        if (overlay.intake.mode === 'firebase') {
          const st = regionCode.slice(3).toLowerCase();
          const cfgRel = `public/${st}/${slug}/firebase-config.js`;
          const cfgFull = join(absRoot, cfgRel);
          if (!existsSync(cfgFull)) {
            throw new Error(`Refusing firebase intake for ${slug}/${regionCode}: missing ${cfgRel}.`);
          }
          const cfgText = readFileSync(cfgFull, 'utf8');
          const projectId = extractProjectIdFromConfigJs(cfgText, cfgRel);
          if (overlay.operator === 'chapter' && officialProjectId && projectId === officialProjectId) {
            throw new Error(`Refusing chapter firebase config ${cfgRel}: projectId "${projectId}" collides with official hub/NY Firebase project.`);
          }
        }

        const resolved = resolveCampaignUrls(
          slug,
          { ...overlay, _campaignTitle: campaign.title },
          regionPack,
          effectiveRoutingMode,
          subdomainRegions
        );
        const liveEntry = {
          slug,
          region: regionCode,
          st: resolved.st,
          name: regionPack.region.name,
          abbr: regionPack.region.abbr,
          title: resolved.title,
          url: resolved.url,
          sessionBadge: overlay.session.badge,
          operator: overlay.operator,
          intakeCampaignId: overlay.intakeCampaignId || slug,
          campaign,
          overlay,
          regionPack
        };
        liveRollouts.push(liveEntry);
        liveStates.push({
          region: regionCode,
          name: regionPack.region.name,
          abbr: regionPack.region.abbr,
          title: resolved.title,
          url: resolved.url,
          sessionBadge: overlay.session.badge,
          operator: overlay.operator
        });
      } else {
        verifyingStates.push({
          region: regionCode,
          name: regionPack?.region.name || covEntry?.name || regionCode,
          abbr: regionPack?.region.abbr || covEntry?.abbr || regionCode.slice(3),
          operator: overlay.operator,
          sessionBadge: overlay.session.badge
        });
      }
    }

    rolloutsBySlug.set(slug, { liveStates, verifyingStates });
  }

  liveRollouts.sort((a, b) => a.region.localeCompare(b.region) || a.slug.localeCompare(b.slug));

  // Build public/catalog.json
  const catalogItems = [
    ...Object.entries(sourceData.campaigns).map(([slug, pack]) => ({
      slug,
      stage: validators.campaignStage(pack),
      title: pack.title,
      headline: pack.headline,
      summary: pack.summary,
      lastVerified: pack.lastVerified,
      license: pack.license,
      proposals: pack.proposals.map(({ title, body }) => ({ title, body })),
      openQuestions: Array.isArray(pack.draft?.openQuestions) ? pack.draft.openQuestions : [],
      targeting: pack.targeting || {
        defaultEligibility: 'open',
        scopeSummary: pack.draft?.targetScope || 'All 50 U.S. states and D.C.',
        states: {}
      },
      rollout: rolloutsBySlug.get(slug) || { liveStates: [], verifyingStates: [] },
      community: buildCommunityLinks(pack, slug)
    })),
    ...Object.entries(sourceData.scoping).map(([slug, pack]) => ({
      slug,
      stage: 'scoping',
      title: pack.title,
      headline: pack.headline,
      summary: pack.summary,
      lastVerified: pack.lastVerified,
      license: pack.license,
      proposals: [],
      openQuestions: pack.openQuestions,
      targeting: pack.targeting || {
        defaultEligibility: 'open',
        scopeSummary: pack.targetScope,
        states: {}
      },
      rollout: { liveStates: [], verifyingStates: [] },
      community: buildCommunityLinks(pack, slug)
    }))
  ].sort((a, b) => (STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage]) || a.slug.localeCompare(b.slug));

  const catalog = {
    schemaVersion: 1,
    campaignsRepoUrl: CANONICAL_CAMPAIGNS_REPO_URL,
    items: catalogItems
  };
  const catalogProblems = validators.checkCampaignCatalog(catalog);
  if (catalogProblems.length) {
    throw new Error(`Generated catalog.json failed validation: ${catalogProblems.join('; ')}`);
  }

  // Build public/chapters.json
  const chaptersByRegion = new Map();
  for (const live of liveRollouts) {
    let chapter = chaptersByRegion.get(live.region);
    if (!chapter) {
      chapter = {
        region: live.region,
        name: live.name,
        status: 'active',
        operator: live.operator,
        campaigns: []
      };
      chaptersByRegion.set(live.region, chapter);
    } else if (chapter.operator !== live.operator) {
      throw new Error(`Region ${live.region} mixes "official" and "chapter" operators across live campaigns.`);
    }
    chapter.campaigns.push({
      campaign: live.intakeCampaignId,
      title: live.title,
      url: live.url
    });
  }
  const chapters = {
    schemaVersion: 1,
    hub: CANONICAL_HUB_URL,
    chapters: [...chaptersByRegion.values()]
  };
  const chapterProblems = chaptersMod.checkChapterRegistry(chapters);
  if (chapterProblems.length) {
    throw new Error(`Generated chapters.json failed validation: ${chapterProblems.join('; ')}`);
  }

  // Sync chapterUrl on active regions in public/coverage.json
  const updatedCoverage = structuredClone(coverage);
  const activeChaptersByCode = new Map(chapters.chapters.map((c) => [c.region, c]));
  for (const reg of updatedCoverage.regions) {
    const ch = activeChaptersByCode.get(reg.code);
    if (ch) {
      reg.chapterUrl = ch.campaigns[0].url;
    } else if (reg.status === 'active') {
      throw new Error(`public/coverage.json marks ${reg.code} as "active", but no live state overlay exists for it.`);
    }
  }
  const covSyncProblems = coverageMod.checkCoverageAgainstChapters(updatedCoverage, chapters);
  if (covSyncProblems.length) {
    throw new Error(`Coverage/chapters parity error: ${covSyncProblems.join('; ')}`);
  }

  // Prepare expected files map (repo-relative path -> content)
  const expectedFiles = new Map();

  for (const [slug, pack] of Object.entries(sourceData.campaigns)) {
    expectedFiles.set(`public/campaigns/${slug}.json`, formatJson(pack));
  }
  expectedFiles.set('public/catalog.json', formatJson(catalog));
  expectedFiles.set('public/chapters.json', formatJson(chapters));
  expectedFiles.set('public/coverage.json', formatJson(updatedCoverage));

  const nextSnapshot = {
    schemaVersion: 1,
    sourceRepo: CANONICAL_CAMPAIGNS_REPO_URL,
    sourceCommit: sourceData.sourceCommit,
    routingMode: effectiveRoutingMode,
    subdomainRegions,
    campaigns: sourceData.campaigns,
    scoping: sourceData.scoping,
    stateOverlays: sourceData.stateOverlays
  };
  expectedFiles.set('scripts/campaigns-snapshot.json', formatJson(nextSnapshot));

  // Compile campaign HTML pages and federated chapter Firebase rules
  const compiledCampaignRelPaths = new Set();
  for (const live of liveRollouts) {
    const relPage = `public/${live.st}/${live.slug}/index.html`;
    const hasBounds = existsSync(join(absRoot, 'public', 'regions', `us-${live.st}.bounds.json`));
    const html = compileCampaignPage({
      campaign: live.campaign,
      overlay: live.overlay,
      regionPack: live.regionPack,
      hasBounds,
      routingMode: effectiveRoutingMode,
      subdomainRegions,
      catalogItems,
      liveRollouts
    });
    expectedFiles.set(relPage, html);
    compiledCampaignRelPaths.add(relPage);

    if (live.overlay.operator === 'chapter' && live.overlay.intake.mode === 'firebase') {
      expectedFiles.set(
        `firebase/chapters/${live.st}-${live.slug}.firestore.rules`,
        buildChapterFirestoreRules(live)
      );
      expectedFiles.set(
        `firebase/chapters/${live.st}-${live.slug}.storage.rules`,
        buildChapterStorageRules(live)
      );
    }
  }

  // Update public/index.html (synced active campaigns, coverage line, footer)
  const hubPath = join(absRoot, 'public', 'index.html');
  let hubHtml = readFileSync(hubPath, 'utf8');
  hubHtml = replaceSyncedMarkerBlock(
    hubHtml,
    SYNC_ACTIVE_START,
    SYNC_ACTIVE_END,
    renderActiveCampaignsSyncBlock(liveRollouts, sourceData.campaigns),
    'public/index.html'
  );
  const coverageLine = coverageMod.formatHubCoverageLine(updatedCoverage);
  const coverageRe = /(<span\b[^>]*id="hub-coverage-counts"[^>]*>)[\s\S]*?(<\/span>)/i;
  if (!coverageRe.test(hubHtml)) {
    throw new Error('public/index.html is missing #hub-coverage-counts');
  }
  hubHtml = hubHtml.replace(coverageRe, `$1${escapeHtml(coverageLine)}$2`);
  hubHtml = updateHtmlPlatformMasthead(hubHtml, {
    relPrefix: './',
    currentRelPath: 'index.html',
    catalogItems,
    liveRollouts,
    routingMode: effectiveRoutingMode
  });
  hubHtml = updateHtmlFooterNav(hubHtml, {
    relPrefix: './',
    currentRelPath: 'index.html',
    routingMode: effectiveRoutingMode
  });
  expectedFiles.set('public/index.html', hubHtml);

  // Update public/drafts/index.html (synced drafts ledger + masthead + footer)
  const draftsPath = join(absRoot, 'public', 'drafts', 'index.html');
  let draftsHtml = readFileSync(draftsPath, 'utf8');
  const prevLevel = detectPrecedingHeadingLevel(draftsHtml, SYNC_DRAFTS_START);
  draftsHtml = replaceSyncedMarkerBlock(
    draftsHtml,
    SYNC_DRAFTS_START,
    SYNC_DRAFTS_END,
    renderDraftsLedgerSyncBlock(catalogItems, { groupHeadingLevel: prevLevel + 1 }),
    'public/drafts/index.html'
  );
  draftsHtml = updateHtmlPlatformMasthead(draftsHtml, {
    relPrefix: '../',
    currentRelPath: 'drafts/index.html',
    catalogItems,
    liveRollouts,
    routingMode: effectiveRoutingMode
  });
  draftsHtml = updateHtmlFooterNav(draftsHtml, {
    relPrefix: '../',
    currentRelPath: 'drafts/index.html',
    routingMode: effectiveRoutingMode
  });
  expectedFiles.set('public/drafts/index.html', draftsHtml);

  // Compile one Brief Dossier page per campaign (docs/PARTICIPATION.md §9)
  const dossierRegionNames = new Map((coverage.regions || []).map((r) => [r.code, r.name]));
  const compiledDossierRelPaths = new Set();
  for (const item of catalogItems) {
    const pack = sourceData.campaigns[item.slug] || sourceData.scoping[item.slug];
    const relDossier = `public/drafts/${item.slug}/index.html`;
    expectedFiles.set(relDossier, renderBriefDossierPage({
      item,
      pack,
      regionNames: dossierRegionNames,
      routingMode: effectiveRoutingMode,
      catalogItems,
      liveRollouts,
      parseDecisionRecordPath: validators.parseDecisionRecordPath,
      intake: briefIntake,
      discussions: briefDiscussions
    }));
    compiledDossierRelPaths.add(relDossier);
  }

  // Update mastheads and footers on all remaining existing public/**/*.html files
  const publicDir = join(absRoot, 'public');
  for (const fullHtmlPath of findHtmlFiles(publicDir)) {
    const relFromRoot = relative(absRoot, fullHtmlPath).replace(/\\/g, '/');
    if (relFromRoot === 'public/index.html' || relFromRoot === 'public/drafts/index.html') continue;
    if (compiledCampaignRelPaths.has(relFromRoot)) continue;
    // Generated dossiers (current or stale) are never patched in place.
    if (/^public\/drafts\/[^/]+\/index\.html$/.test(relFromRoot)) continue;
    // Generated state campaign pages (current or stale) are never patched in place.
    if (isStateCampaignHtmlPath(relFromRoot)) continue;
    const currentRelPath = relFromRoot.slice('public/'.length);
    const depth = currentRelPath.split('/').length - 1;
    const relPrefix = depth === 0 ? './' : '../'.repeat(depth);
    let updatedHtml = readFileSync(fullHtmlPath, 'utf8');
    if (/\bmasthead--platform\b/.test(updatedHtml)) {
      updatedHtml = updateHtmlPlatformMasthead(updatedHtml, {
        relPrefix,
        currentRelPath,
        catalogItems,
        liveRollouts,
        routingMode: effectiveRoutingMode
      });
    }
    updatedHtml = updateHtmlFooterNav(updatedHtml, {
      relPrefix,
      currentRelPath,
      routingMode: effectiveRoutingMode
    });
    expectedFiles.set(relFromRoot, updatedHtml);
  }

  // Detect stale generated files in public/campaigns/ and firebase/chapters/
  const staleFiles = [];
  const pubCampaignsDir = join(absRoot, 'public', 'campaigns');
  if (existsSync(pubCampaignsDir)) {
    for (const fileName of readdirSync(pubCampaignsDir)) {
      if (!fileName.endsWith('.json')) continue;
      const rel = `public/campaigns/${fileName}`;
      if (!expectedFiles.has(rel)) staleFiles.push(rel);
    }
  }
  const chapterRulesDir = join(absRoot, 'firebase', 'chapters');
  if (existsSync(chapterRulesDir)) {
    for (const fileName of readdirSync(chapterRulesDir)) {
      if (!fileName.endsWith('.rules')) continue;
      const rel = `firebase/chapters/${fileName}`;
      if (!expectedFiles.has(rel)) staleFiles.push(rel);
    }
  }
  const draftsDir = join(absRoot, 'public', 'drafts');
  if (existsSync(draftsDir)) {
    for (const entry of readdirSync(draftsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = `public/drafts/${entry.name}/index.html`;
      if (existsSync(join(absRoot, rel)) && !compiledDossierRelPaths.has(rel)) staleFiles.push(rel);
    }
  }
  // Detect stale compiled state campaign pages in public/<st>/<slug>/index.html
  if (existsSync(publicDir)) {
    for (const stateEntry of readdirSync(publicDir, { withFileTypes: true })) {
      if (!stateEntry.isDirectory() || !isStateDir(stateEntry.name)) continue;
      const stateDir = join(publicDir, stateEntry.name);
      for (const slugEntry of readdirSync(stateDir, { withFileTypes: true })) {
        if (!slugEntry.isDirectory()) continue;
        const rel = `public/${stateEntry.name}/${slugEntry.name}/index.html`;
        if (existsSync(join(absRoot, rel)) && !compiledCampaignRelPaths.has(rel)) {
          staleFiles.push(rel);
        }
      }
    }
  }

  if (write) {
    for (const [rel, content] of expectedFiles.entries()) {
      const full = join(absRoot, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content, 'utf8');
    }
    for (const rel of staleFiles) {
      rmSync(join(absRoot, rel), { force: true });
    }
    return {
      ok: true,
      written: [...expectedFiles.keys()].sort(),
      removed: staleFiles.sort(),
      catalogCount: catalogItems.length,
      liveCount: liveRollouts.length,
      briefIntakeMode: briefIntake.mode
    };
  }

  const drifted = [];
  for (const [rel, expected] of expectedFiles.entries()) {
    const full = join(absRoot, rel);
    if (!existsSync(full) || readFileSync(full, 'utf8') !== expected) {
      drifted.push(rel);
    }
  }
  for (const rel of staleFiles) {
    drifted.push(`${rel} (stale)`);
  }

  return {
    ok: drifted.length === 0,
    drifted: drifted.sort(),
    catalogCount: catalogItems.length,
    liveCount: liveRollouts.length,
    briefIntakeMode: briefIntake.mode
  };
}

function parseCliArgs(argv) {
  let fromDir = null;
  let mode = 'check';
  let routingMode = null;
  let rootDir = DEFAULT_ROOT;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--write') {
      mode = 'write';
    } else if (arg === '--check') {
      mode = 'check';
    } else if (arg === '--from') {
      fromDir = argv[++i] || '';
      if (!fromDir) throw new Error('--from requires a directory path');
    } else if (arg === '--routing-mode') {
      routingMode = argv[++i] || '';
      if (!ROUTING_MODES.includes(routingMode)) {
        throw new Error('--routing-mode must be "path" or "subdomain"');
      }
    } else if (arg === '--root') {
      rootDir = argv[++i] || '';
      if (!rootDir) throw new Error('--root requires a directory path');
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { fromDir, write: mode === 'write', routingMode, rootDir };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    const result = await syncCampaigns(opts);
    if (opts.write) {
      console.log(`Synced ${result.catalogCount} campaign(s) (${result.liveCount} live state page(s)); wrote ${result.written.length} file(s). Brief-page intake: ${result.briefIntakeMode}.`);
      if (result.removed.length) console.log(`Removed stale files: ${result.removed.join(', ')}`);
      process.exit(0);
    }
    if (!result.ok) {
      console.error(`Campaign sync check failed; out-of-sync file(s):\n  - ${result.drifted.join('\n  - ')}`);
      process.exit(1);
    }
    console.log(`Campaign sync check passed (${result.catalogCount} campaign(s), ${result.liveCount} live state page(s); brief-page intake: ${result.briefIntakeMode}).`);
    process.exit(0);
  } catch (err) {
    console.error(`sync_campaigns error: ${err.message}`);
    process.exit(1);
  }
}
