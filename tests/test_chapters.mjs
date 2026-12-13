/* Checks the chapter registry (public/chapters.json), the routing helpers in public/chapters.js, and
   that the hub page (public/index.html) links every active chapter campaign without JavaScript.

   Run from the project root, no install needed:
       node tests/test_chapters.mjs

   See docs/CHAPTERS.md for the model these tests protect. */

import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const source = read('public', 'chapters.js');
const {
  CHAPTER_SCHEMA_VERSION,
  checkChapterRegistry,
  chapterForRegion,
  hubLookupUrl,
  isAllowedChapterUrl,
  placeForPostalCode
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

const shipped = () => JSON.parse(read('public', 'chapters.json'));

/* 1. ZIP prefix routing */
test('well-known ZIP codes map to the right place', () => {
  const cases = {
    10001: 'NY', 14202: 'NY', '06390': 'NY', '00501': 'NY',
    90210: 'CA', 94103: 'CA', 96161: 'CA',
    60601: 'IL', 73301: 'TX', 75201: 'TX', 88510: 'TX', 73102: 'OK',
    20001: 'DC', 20500: 'DC', 22201: 'VA', 21201: 'MD',
    '06101': 'CT', '07030': 'NJ', '02108': 'MA', '05501': 'MA', '05401': 'VT',
    96813: 'HI', 96799: 'AS', 99501: 'AK', 98101: 'WA', 97201: 'OR',
    '00901': 'PR', '00802': 'VI', 89101: 'NV', 87101: 'NM', 85001: 'AZ'
  };
  for (const [zip, code] of Object.entries(cases)) {
    const place = placeForPostalCode(String(zip).padStart(5, '0'));
    assert.ok(place, `${zip} returned null`);
    assert.equal(place.code, code, `${zip} mapped to ${place.code}, expected ${code}`);
  }
});

test('military and Pacific prefixes have no legislature region', () => {
  for (const zip of ['09001', '34002', '96201']) {
    const place = placeForPostalCode(zip);
    assert.equal(place.kind, 'military', zip);
    assert.equal(place.region, null, zip);
  }
  const guam = placeForPostalCode('96910');
  assert.equal(guam.kind, 'territory');
  assert.equal(guam.region, null);
});

test('states, D.C. and named territories carry a US-XX region code', () => {
  assert.equal(placeForPostalCode('90210').region, 'US-CA');
  assert.equal(placeForPostalCode('20001').region, 'US-DC');
  assert.equal(placeForPostalCode('00901').region, 'US-PR');
});

test('bad input and unassigned prefixes return null', () => {
  for (const v of ['', '1234', '123456', 'abcde', null, undefined, '00001', '71501', '88701']) {
    assert.equal(placeForPostalCode(v), null, String(v));
  }
});

test('every ZIP the NY region pack accepts routes to New York', () => {
  const pack = JSON.parse(read('public', 'regions', 'us-ny.json'));
  const pattern = new RegExp(pack.postal.pattern);
  for (let n = 0; n < 100000; n += 1) {
    const zip = String(n).padStart(5, '0');
    if (pattern.test(zip)) assert.equal(placeForPostalCode(zip)?.region, 'US-NY', zip);
  }
});

/* 2. URL safety */
test('allowed chapter URLs', () => {
  for (const ok of [
    '/ny/human-review-first/',
    '/platform/',
    'https://laborethics.org/',
    'https://ny.laborethics.org/human-review-first/',
    'https://ca.laborethics.org/'
  ]) assert.ok(isAllowedChapterUrl(ok), ok);
});

test('refused chapter URLs', () => {
  for (const bad of [
    'http://ny.laborethics.org/',
    'https://evil.com/',
    'https://laborethics.org.evil.com/',
    'https://a.b.laborethics.org/',
    'https://user:pw@laborethics.org/',
    'https://laborethics.org:8443/',
    '//evil.com/',
    'javascript:alert(1)',
    '/ny/../../etc',
    'ny/human-review-first/',
    '',
    null
  ]) assert.ok(!isAllowedChapterUrl(bad), String(bad));
});

test('hubLookupUrl pre-fills the ZIP and anchors the lookup', () => {
  assert.equal(hubLookupUrl('https://laborethics.org/', '90210'), 'https://laborethics.org/?zip=90210#find-your-state');
  assert.equal(hubLookupUrl('https://evil.com/', '90210'), 'https://laborethics.org/?zip=90210#find-your-state');
  assert.equal(hubLookupUrl('https://laborethics.org/', 'x"><'), 'https://laborethics.org/#find-your-state');
});

/* 3. Registry validator */
test('shipped registry passes and matches the schema version', () => {
  const reg = shipped();
  assert.equal(reg.schemaVersion, CHAPTER_SCHEMA_VERSION);
  assert.deepEqual(checkChapterRegistry(reg), []);
});

test('registry refusals', () => {
  const mutate = (fn) => {
    const reg = shipped();
    fn(reg);
    return checkChapterRegistry(reg);
  };
  assert.ok(checkChapterRegistry(null).length > 0);
  assert.ok(mutate((r) => { r.schemaVersion = 2; }).length > 0);
  assert.ok(mutate((r) => { r.hub = 'https://evil.com/'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].region = 'CA'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].region = 'US-ZZ'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters.push(structuredClone(r.chapters[0])); }).length > 0, 'duplicate region');
  assert.ok(mutate((r) => { r.chapters[0].name = '<b>NY</b>'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].status = 'planned'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].operator = 'anyone'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].campaigns = []; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].campaigns[0].url = 'https://evil.com/'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].campaigns[0].campaign = 'Video Gates'; }).length > 0);
  assert.ok(mutate((r) => { r.chapters[0].campaigns[0].title = 'javascript:alert(1)'; }).length > 0);
});

test('chapterForRegion finds active chapters only', () => {
  const reg = shipped();
  assert.equal(chapterForRegion(reg, 'US-NY')?.name, 'New York');
  assert.equal(chapterForRegion(reg, 'US-CA'), null);
  assert.equal(chapterForRegion(null, 'US-NY'), null);
});

/* 4. Shipped pages stay in step with the registry */
test('every root-relative campaign URL points at a real page in public/', () => {
  for (const chapter of shipped().chapters) {
    for (const c of chapter.campaigns) {
      if (!c.url.startsWith('/')) continue;
      const file = join(ROOT, 'public', c.url, 'index.html');
      assert.ok(existsSync(file), `${c.url} has no public${c.url}index.html`);
    }
  }
});

test('hub page links every active campaign without JavaScript', () => {
  const html = read('public', 'index.html');
  for (const chapter of shipped().chapters) {
    for (const c of chapter.campaigns) {
      const href = c.url.startsWith('/') ? `.${c.url}` : c.url;
      assert.ok(html.includes(`href="${href}"`), `public/index.html is missing a link to ${href}`);
    }
  }
});

test('hub page has the find-your-state lookup and no "Start a Campaign" call to action', () => {
  const html = read('public', 'index.html');
  assert.ok(html.includes('id="find-your-state"'), 'missing #find-your-state');
  assert.ok(html.includes('src="./hub.js"'), 'missing hub.js');
  assert.ok(!/Start a Campaign/i.test(html), 'homepage still says "Start a Campaign"');
  assert.ok(existsSync(join(ROOT, 'public', 'platform', 'index.html')), 'missing public/platform/index.html');
});

if (failures.length) {
  console.error(`\n${failures.length} chapter test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} chapter tests passed.`);
