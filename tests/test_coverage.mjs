/* Checks public/coverage.json, public/coverage.js, parity with public/chapters.json,
   and public/volunteer/index.html static fallback and meta tags.

   Run from the project root, no install needed:
       node tests/test_coverage.mjs */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const {
  COVERAGE_SCHEMA_VERSION,
  checkCoverageAgainstChapters,
  checkCoveragePack,
  describeRegionCoverage,
  describeRegionRoles,
  formatHubCoverageLine,
  summarizeCoverage
} = await import(pathToFileURL(join(ROOT, 'public', 'coverage.js')).href);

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

const shippedCoverage = () => JSON.parse(read('public', 'coverage.json'));
const shippedChapters = () => JSON.parse(read('public', 'chapters.json'));

test('shipped public/coverage.json passes schema and includes 50 states + DC', () => {
  const pack = shippedCoverage();
  assert.equal(pack.schemaVersion, COVERAGE_SCHEMA_VERSION);
  assert.deepEqual(checkCoveragePack(pack), []);
  assert.equal(pack.regions.length, 51);
  assert.equal(pack.country, 'US');
  assert.equal(pack.roleTracks.length, 3);
  const ny = pack.regions.find((r) => r.code === 'US-NY');
  assert.equal(ny.leadsCount, 1);
  assert.deepEqual(ny.roles, { state_lead: 'filled', research: 'shared', tech: 'shared' });
});

test('shipped coverage.json agrees with public/chapters.json', () => {
  const pack = shippedCoverage();
  const chapters = shippedChapters();
  assert.deepEqual(checkCoverageAgainstChapters(pack, chapters), []);
});

test('refusal tests for checkCoveragePack()', () => {
  const mutate = (fn) => {
    const pack = shippedCoverage();
    fn(pack);
    return checkCoveragePack(pack);
  };

  assert.ok(checkCoveragePack(null).length > 0);
  assert.ok(mutate((p) => { p.schemaVersion = 99; }).length > 0, 'wrong schemaVersion');
  assert.ok(mutate((p) => { p.unitLabel = '<script>x</script>'; }).length > 0, 'HTML in unitLabel');
  assert.ok(mutate((p) => { p.regions[0].name = '<img src=x>'; }).length > 0, 'HTML in region name');
  assert.ok(mutate((p) => { p.regions.push(structuredClone(p.regions[0])); }).length > 0, 'duplicate region code');
  assert.ok(mutate((p) => {
    p.regions[0].row = p.regions[1].row;
    p.regions[0].col = p.regions[1].col;
  }).length > 0, 'duplicate grid cell');
  assert.ok(mutate((p) => { p.regions[0].row = 99; }).length > 0, 'out-of-range row');
  assert.ok(mutate((p) => {
    p.regions[0].status = 'open';
    p.regions[0].leadsCount = 1;
  }).length > 0, 'open region with leadsCount > 0');
  assert.ok(mutate((p) => {
    p.regions[0].status = 'forming';
    p.regions[0].leadsCount = 0;
  }).length > 0, 'forming region with leadsCount === 0');
  assert.ok(mutate((p) => {
    p.regions[0].status = 'active';
    p.regions[0].chapterUrl = 'https://evil.com/';
  }).length > 0, 'untrusted chapterUrl');
  assert.ok(mutate((p) => {
    p.regions[0].code = 'CA-ON';
  }).length > 0, 'country prefix mismatch');
  assert.ok(mutate((p) => {
    delete p.regions[0].roles.tech;
  }).length > 0, 'missing role key in region.roles');
  assert.ok(mutate((p) => {
    p.regions[0].roles.extra = 'open';
  }).length > 0, 'unexpected role key in region.roles');
  assert.ok(mutate((p) => {
    p.regions[0].roles.tech = 'taken';
  }).length > 0, 'invalid seat state');
  assert.ok(mutate((p) => {
    const ny = p.regions.find((r) => r.code === 'US-NY');
    ny.leadsCount = 2;
  }).length > 0, 'leadsCount mismatching filled role count');
  assert.ok(mutate((p) => {
    p.regions[0].status = 'forming';
    p.regions[0].leadsCount = 1;
    p.regions[0].roles = { state_lead: 'shared', research: 'open', tech: 'open' };
  }).length > 0, 'shared role without at least 1 filled primary role');
  assert.ok(mutate((p) => {
    p.regions[0].status = 'open';
    p.regions[0].leadsCount = 0;
    p.regions[0].roles = { state_lead: 'open', research: 'shared', tech: 'open' };
  }).length > 0, 'open region status with shared role');
});

test('non-US coverage pack without grid coordinates validates cleanly', () => {
  const nonUs = {
    schemaVersion: 1,
    country: 'CA',
    unitLabel: 'Province',
    unitLabelPlural: 'Provinces & Territories',
    targetLeads: { min: 1, max: 3 },
    grid: null,
    regions: [
      { code: 'CA-ON', abbr: 'ON', name: 'Ontario', status: 'forming', leadsCount: 1, targetMax: 3 },
      { code: 'CA-BC', abbr: 'BC', name: 'British Columbia', status: 'open', leadsCount: 0, targetMax: 3 }
    ]
  };
  assert.deepEqual(checkCoveragePack(nonUs), []);
});

test('checkCoverageAgainstChapters detects drift between chapters.json and coverage.json', () => {
  const pack = shippedCoverage();
  const chapters = shippedChapters();
  assert.deepEqual(checkCoverageAgainstChapters(pack, chapters), []);

  const nyOpen = structuredClone(pack);
  const ny = nyOpen.regions.find((r) => r.code === 'US-NY');
  ny.status = 'open';
  ny.leadsCount = 0;
  delete ny.chapterUrl;
  assert.ok(checkCoverageAgainstChapters(nyOpen, chapters).length > 0, 'active chapter marked open');

  const caActive = structuredClone(pack);
  const ca = caActive.regions.find((r) => r.code === 'US-CA');
  ca.status = 'active';
  ca.leadsCount = 2;
  assert.ok(checkCoverageAgainstChapters(caActive, chapters).length > 0, 'unlaunched state marked active');
});

test('describeRegionCoverage and summarizeCoverage handle open, forming, active, and full waitlist', () => {
  const pack = shippedCoverage();
  const summary = summarizeCoverage(pack);
  assert.equal(summary.total, 51);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.formingCount, 0);
  assert.equal(summary.openCount, 50);

  const fullForming = describeRegionCoverage({ status: 'forming', leadsCount: 3, targetMax: 3 }, 'State');
  assert.equal(fullForming.isFull, true);
  assert.equal(fullForming.waitlistOnly, true);
  assert.match(fullForming.slotText, /3\/3/);

  const open = describeRegionCoverage({ status: 'open', leadsCount: 0, targetMax: 3 }, 'Province');
  assert.equal(open.isFull, false);
  assert.match(open.summaryText, /province/i);
  assert.equal(open.recommendedRole, 'state_lead');

  const ny = pack.regions.find((r) => r.code === 'US-NY');
  const nyRoles = describeRegionRoles(ny, pack.roleTracks);
  assert.equal(nyRoles.find((r) => r.id === 'state_lead')?.state, 'filled');
  assert.equal(nyRoles.find((r) => r.id === 'research')?.isAvailable, true);
  const nyDesc = describeRegionCoverage(ny, 'State', pack.roleTracks);
  assert.equal(nyDesc.recommendedRole, 'research');

  const allFilled = describeRegionCoverage({
    status: 'active',
    leadsCount: 3,
    targetMax: 3,
    roles: { state_lead: 'filled', research: 'filled', tech: 'filled' }
  }, 'State', pack.roleTracks);
  assert.equal(allFilled.recommendedRole, 'general_volunteer');
});

test('formatHubCoverageLine formats singular, plural, forming, and non-US packs cleanly', () => {
  const pack = shippedCoverage();
  assert.equal(formatHubCoverageLine(pack), '1 state live · 50 need volunteers');

  const withForming = {
    unitLabel: 'State',
    regions: [
      { status: 'active' },
      { status: 'forming' },
      { status: 'forming' },
      { status: 'open' }
    ]
  };
  assert.equal(formatHubCoverageLine(withForming), '1 state live · 2 forming · 1 needs volunteers');

  assert.equal(
    formatHubCoverageLine({ unitLabel: 'State', regions: [{ status: 'active' }, { status: 'active' }, { status: 'open' }, { status: 'open' }] }),
    '2 states live · 2 need volunteers'
  );
  assert.equal(
    formatHubCoverageLine({ unitLabel: 'State', regions: [{ status: 'open' }] }),
    '1 state needs volunteers'
  );
  assert.equal(
    formatHubCoverageLine({ unitLabel: 'State', regions: [{ status: 'open' }, { status: 'open' }] }),
    '2 states need volunteers'
  );
  assert.equal(
    formatHubCoverageLine({ unitLabel: 'Province', regions: [{ status: 'active' }, { status: 'open' }, { status: 'open' }] }),
    '1 province live · 2 need volunteers'
  );
  assert.equal(
    formatHubCoverageLine({ unitLabel: 'Territory', regions: [{ status: 'open' }, { status: 'open' }] }),
    '2 territories need volunteers'
  );
  assert.equal(
    formatHubCoverageLine({ regions: [{ status: 'open' }] }),
    '1 region needs volunteers'
  );
});

test('public/index.html #hub-coverage-counts fallback matches formatHubCoverageLine(public/coverage.json)', () => {
  const html = read('public', 'index.html');
  const match = html.match(/<span\b[^>]*id="hub-coverage-counts"[^>]*>([\s\S]*?)<\/span>/i);
  assert.ok(match, 'public/index.html is missing #hub-coverage-counts');
  const fallbackText = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(fallbackText, formatHubCoverageLine(shippedCoverage()));
});

test('public/volunteer/index.html exists with required meta tags, hosting auto-init compatibility, retention footnote, and no-JS fallback', () => {
  const file = join(ROOT, 'public', 'volunteer', 'index.html');
  assert.ok(existsSync(file), 'missing public/volunteer/index.html');
  const html = read('public', 'volunteer', 'index.html');
  const stripped = html.replace(/<!--[\s\S]*?-->/g, '');
  assert.match(stripped, /<meta\s+name="coverage-pack"/i);
  assert.match(stripped, /<meta\s+name="intake-mode"/i);
  const cfgMeta = stripped.match(/<meta\s+name="firebase-config"\s+content="([^"]+)"/i)?.[1];
  if (cfgMeta !== undefined) {
    assert.equal(cfgMeta, './firebase-config.js', '/volunteer/ firebase-config must be its own sibling file');
    const cfg = read('public', 'volunteer', 'firebase-config.js');
    assert.match(cfg, /\bexport const FIREBASE_CONFIG\b/);
    assert.match(cfg, /^export const USE_FIREBASE_EMULATORS = false;$/m);
  }
  assert.match(html, /12 months/i);
  assert.match(html, /privacy@laborethics\.org/i);
  assert.match(html, /src="\.\.\/volunteer\.js"/i);
  assert.match(html, /id="coverage-table-body"/i);
});

test('firebase/firestore.rules aligns volunteer jurisdiction check with public/coverage.json country', () => {
  const pack = JSON.parse(read('public', 'coverage.json'));
  const rules = read('firebase', 'firestore.rules');
  assert.match(rules, /function\s+isValidVolunteerJurisdiction\s*\(/);
  assert.ok(rules.includes(`country == '${pack.country}'`), `firestore.rules must allow coverage.json country "${pack.country}"`);
});

test('local organizer tools expose 12-month retention and 30-day erasure guidance without inline styles', () => {
  for (const rel of ['index.html', 'manage-volunteers.html']) {
    const file = join(ROOT, 'tools', rel);
    assert.ok(existsSync(file), `missing tools/${rel}`);
    const html = read('tools', rel);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `tools/${rel} must not contain inline style="" attributes`);
    assert.match(html, /PAST 12M|12-month|12-Mo/i);
    assert.match(html, /privacy@laborethics\.org/i);
  }
});

if (failures.length) {
  console.error(`\n${failures.length} coverage test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} coverage tests passed.`);
