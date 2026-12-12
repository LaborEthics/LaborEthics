/* Checks client-side district geolocation matching and the shipped NY boundary pack.

   Run from the project root, no emulator or install needed:
       node tests/test_district_locate.mjs */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const locateSource = read('public', 'district-locate.js');
const locateUrl = `data:text/javascript;base64,${Buffer.from(locateSource).toString('base64')}`;
const {
  BOUNDS_SCHEMA_VERSION,
  checkBoundsPack,
  locateDistricts,
  pointInDistrict
} = await import(locateUrl);

const nyRegion = JSON.parse(read('public', 'regions', 'us-ny.json'));
const nyBounds = JSON.parse(read('public', 'regions', 'us-ny.bounds.json'));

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

test('shipped public/regions/us-ny.bounds.json passes schema checks and covers every NY office', () => {
  assert.deepEqual(checkBoundsPack(nyBounds), []);
  assert.equal(nyBounds.region, 'US-NY');
  for (const chamber of nyRegion.chambers) {
    const expected = Object.keys(chamber.offices);
    const found = nyBounds.chambers[chamber.key];
    assert.ok(found, `missing chamber ${chamber.key}`);
    for (const id of expected) {
      assert.ok(found[id], `missing ${chamber.key} district ${id}`);
    }
  }
});

test('checkBoundsPack refuses malformed or wrong-version packs', () => {
  assert.notDeepEqual(checkBoundsPack(null), []);
  assert.notDeepEqual(checkBoundsPack({ schemaVersion: BOUNDS_SCHEMA_VERSION + 1 }), []);
  assert.notDeepEqual(checkBoundsPack({ schemaVersion: 1, region: 'bad', scale: 0, chambers: {} }), []);
});

test('pointInDistrict handles polygon holes cleanly via even-odd parity', () => {
  // Outer square [0..100, 0..100] with a hole [30..70, 30..70]
  const donut = {
    bbox: [0, 0, 100, 100],
    rings: [
      [0, 0, 100, 0, 0, 100, -100, 0],
      [30, 30, 40, 0, 0, 40, -40, 0]
    ]
  };
  assert.equal(pointInDistrict(15, 50, donut), true);
  assert.equal(pointInDistrict(50, 50, donut), false); // inside the hole
  assert.equal(pointInDistrict(120, 50, donut), false); // outside bbox
});

test('resolves real NY landmarks across NYC and upstate cleanly with mobile GPS accuracy', () => {
  // West Chelsea (10001 -> Senate 47, Assembly 75)
  const chelsea = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7505,
    lon: -74.0005,
    accuracyMeters: 20,
    candidateOfficesByChamber: nyRegion.postalCodes['10001']
  });
  assert.equal(chelsea.outcome, 'matched');
  assert.equal(chelsea.appliedPicks.senate, '47');
  assert.equal(chelsea.appliedPicks.assembly, '75');

  // Manhattan 10003 southwest (Washington Square -> Senate 27, Assembly 66)
  const villageWest = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7308,
    lon: -73.9973,
    accuracyMeters: 20,
    candidateOfficesByChamber: nyRegion.postalCodes['10003']
  });
  assert.equal(villageWest.outcome, 'matched');
  assert.ok(nyRegion.postalCodes['10003'].senate.includes(villageWest.appliedPicks.senate));
  assert.ok(nyRegion.postalCodes['10003'].assembly.includes(villageWest.appliedPicks.assembly));

  // Manhattan 10003 northeast (Stuyvesant Square -> Senate 59, Assembly 74)
  const villageEast = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7359,
    lon: -73.9845,
    accuracyMeters: 20,
    candidateOfficesByChamber: nyRegion.postalCodes['10003']
  });
  assert.equal(villageEast.outcome, 'matched');
  assert.notEqual(villageWest.appliedPicks.senate, villageEast.appliedPicks.senate, 'expected two sides of 10003 to resolve to different Senate districts');
  assert.notEqual(villageWest.appliedPicks.assembly, villageEast.appliedPicks.assembly, 'expected two sides of 10003 to resolve to different Assembly districts');

  // Albany Capitol & Buffalo City Hall (no ZIP filter)
  const albany = locateDistricts({ boundsPack: nyBounds, lat: 42.6526, lon: -73.7573, accuracyMeters: 25 });
  assert.equal(albany.outcome, 'matched');
  assert.ok(albany.appliedPicks.senate && albany.appliedPicks.assembly);

  const buffalo = locateDistricts({ boundsPack: nyBounds, lat: 42.8864, lon: -78.8784, accuracyMeters: 25 });
  assert.equal(buffalo.outcome, 'matched');
  assert.ok(buffalo.appliedPicks.senate && buffalo.appliedPicks.assembly);
});

test('ZIP mismatch guard catches when user is not at their entered home ZIP (e.g. commuting)', () => {
  // User entered Buffalo 14202, but GPS is in West Chelsea, Manhattan
  const commuting = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7505,
    lon: -74.0005,
    accuracyMeters: 20,
    candidateOfficesByChamber: nyRegion.postalCodes['14202']
  });
  assert.equal(commuting.outcome, 'outside-zip');
  assert.deepEqual(commuting.appliedPicks, {});
});

test('coarse desktop/VPN accuracy circle overlapping a district border reports ambiguous-accuracy honestly', () => {
  const coarse = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7335,
    lon: -73.9905,
    accuracyMeters: 2500,
    candidateOfficesByChamber: nyRegion.postalCodes['10003']
  });
  assert.equal(coarse.outcome, 'ambiguous-accuracy');
  assert.deepEqual(coarse.appliedPicks, {});
});

test('out-of-state coordinates (Jersey City, NJ) report outside-region cleanly', () => {
  const nj = locateDistricts({
    boundsPack: nyBounds,
    lat: 40.7178,
    lon: -74.0431,
    accuracyMeters: 25
  });
  assert.equal(nj.outcome, 'outside-region');
  assert.deepEqual(nj.appliedPicks, {});
});

test('full-state lookup executes fast (<50 ms)', () => {
  const start = performance.now();
  const res = locateDistricts({ boundsPack: nyBounds, lat: 40.6845, lon: -73.9630, accuracyMeters: 20 });
  const elapsedMs = performance.now() - start;
  assert.equal(res.outcome, 'matched');
  assert.ok(elapsedMs < 50, `lookup took ${elapsedMs.toFixed(1)} ms`);
});

if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} district locate checks passed.`);
