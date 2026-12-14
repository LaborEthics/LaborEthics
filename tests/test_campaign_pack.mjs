/* Checks the Campaign Pack validator and every shipped pack in campaigns/<slug>/campaign.json.

   Run from the project root, no emulator or install needed:
       node tests/test_campaign_pack.mjs

   Three parts:
     1. Validator & freshness checks.
     2. Refusals: missing sources, non-https URLs, invalid dates, and HTML/script injection must fail.
     3. Shipped packs: every campaigns/<slug>/campaign.json must pass and match its folder name. */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const source = read('public', 'campaign.js');
const {
  CAMPAIGN_SCHEMA_VERSION,
  CAMPAIGN_STATUSES,
  RECOMMENDED_MAX_AGE_DAYS,
  campaignFreshness,
  campaignStatus,
  checkCampaignPack,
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

const cloneStarter = () => JSON.parse(read('campaigns', 'human-review-first', 'campaign.json'));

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

test('campaignStatus defaults omitted status to active and recognizes draft', () => {
  assert.deepEqual(CAMPAIGN_STATUSES, ['draft', 'active']);
  assert.equal(campaignStatus({}), 'active');
  assert.equal(campaignStatus({ status: 'active' }), 'active');
  assert.equal(campaignStatus({ status: 'draft' }), 'draft');
});

test('valid draft campaign pack with collaboration metadata passes validation', () => {
  const draftPack = cloneStarter();
  draftPack.status = 'draft';
  draftPack.draft = {
    stage: 'Initial Draft — Open for Volunteer Collaboration',
    targetScope: 'US states without statewide job-posting pay-range laws.',
    openQuestions: ['Which employer headcount threshold should be the default?'],
    promotionChecklist: ['Verify target state statutes against official legislature sources.']
  };
  assert.deepEqual(checkCampaignPack(draftPack), []);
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
  ['HTML script tag in headline', (p) => { p.headline = 'Stop <script>alert(1)</script> abuse'; }, 'plain text'],
  ['HTML link tag in finePrint', (p) => { p.evidence[0].finePrint = 'Read <a href="https://evil.test">here</a>'; }, 'plain text'],
  ['javascript: text inside letter body', (p) => { p.letter.body = 'Click javascript:alert(1)'; }, 'plain text'],
  ['invalid recommendedMode', (p) => { p.recommendedMode = 'mysql'; }, 'recommendedMode'],
  ['duplicate companyOptions value', (p) => { p.companyOptions.push({ value: 'mercor', label: 'Mercor 2' }); }, 'duplicated'],
  ['missing letter object', (p) => { delete p.letter; }, 'letter is missing'],
  ['invalid status value', (p) => { p.status = 'archived'; }, 'status must be "draft" or "active"'],
  ['draft metadata on active pack', (p) => { p.status = 'active'; p.draft = { stage: 'Draft' }; }, 'draft metadata is only allowed when status is "draft"'],
  ['draft metadata when status is omitted', (p) => { delete p.status; p.draft = { stage: 'Draft' }; }, 'draft metadata is only allowed when status is "draft"'],
  ['non-object draft metadata', (p) => { p.status = 'draft'; p.draft = ['not-an-object']; }, 'draft must be an object'],
  ['HTML tag in draft.stage', (p) => { p.status = 'draft'; p.draft = { stage: '<b>Draft</b>' }; }, 'plain text'],
  ['HTML tag in draft.targetScope', (p) => { p.status = 'draft'; p.draft = { targetScope: 'States <script>alert(1)</script>' }; }, 'plain text'],
  ['non-array draft.openQuestions', (p) => { p.status = 'draft'; p.draft = { openQuestions: 'Question?' }; }, 'list of plain-text items'],
  ['empty item in draft.openQuestions', (p) => { p.status = 'draft'; p.draft = { openQuestions: ['   '] }; }, 'missing or empty'],
  ['HTML tag in draft.openQuestions', (p) => { p.status = 'draft'; p.draft = { openQuestions: ['<b>Why?</b>'] }; }, 'plain text'],
  ['non-array draft.promotionChecklist', (p) => { p.status = 'draft'; p.draft = { promotionChecklist: 'Check' }; }, 'list of plain-text items'],
  ['javascript: link in draft.promotionChecklist', (p) => { p.status = 'draft'; p.draft = { promotionChecklist: ['Run javascript:alert(1)'] }; }, 'plain text']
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

/* 3. Shipped Campaign Packs */
const campaignsDir = join(ROOT, 'campaigns');
const campaignDirs = existsSync(campaignsDir)
  ? readdirSync(campaignsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(campaignsDir, entry.name, 'campaign.json')))
    .map((entry) => entry.name)
    .sort()
  : [];

test('at least one campaign pack is shipped under campaigns/', () => {
  assert.ok(campaignDirs.length > 0, 'campaigns/ holds no <slug>/campaign.json pack');
});

const summaries = [];
for (const dirName of campaignDirs) {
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

for (const line of summaries) console.log(line);
if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} campaign pack checks passed.`);
