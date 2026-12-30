/* Checks the chapter registry (public/chapters.json), the routing helpers in public/chapters.js, and
   that the hub page (public/index.html) links every active chapter campaign without JavaScript.

   Run from the project root, no install needed:
       node tests/test_chapters.mjs

   See docs/CHAPTERS.md for the model these tests protect. */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const source = read('public', 'chapters.js');
const {
  CHAPTER_SCHEMA_VERSION,
  checkChapterRegistry,
  chapterForRegion,
  hubLookupUrl,
  isAllowedChapterUrl,
  placeForPostalCode,
  resolveFirebaseConfigSpec,
  resolveHubLinkHref,
  TRUSTED_HUB_DOMAIN,
  upgradeHubLinkHref,
  usPlaceForPage
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

/* The same module as an independent fork would ship it: only TRUSTED_HUB_DOMAIN changed. */
const HUB_LINE = "export const TRUSTED_HUB_DOMAIN = 'laborethics.org';";
const forkSource = source.replace(HUB_LINE, "export const TRUSTED_HUB_DOMAIN = 'workers-hub.example';");
const fork = await import(`data:text/javascript;base64,${Buffer.from(forkSource).toString('base64')}`);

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

test('hubLookupUrl pre-fills the ZIP on the page\'s hub, and gives no link without a trusted hub', () => {
  const phase1 = 'http://127.0.0.1:5050/ny/human-review-first/';
  const phase2 = 'https://ny.laborethics.org/human-review-first/';
  assert.equal(hubLookupUrl('../../', '90210', phase1), 'http://127.0.0.1:5050/?zip=90210#find-your-state');
  assert.equal(hubLookupUrl('https://laborethics.org/', '90210', phase2), 'https://laborethics.org/?zip=90210#find-your-state');
  assert.equal(hubLookupUrl('https://laborethics.org/', 'x"><', phase2), 'https://laborethics.org/#find-your-state');
  assert.equal(hubLookupUrl('', '90210', phase2), null, 'no hub-url meta gives no link, not the official one');
  assert.equal(hubLookupUrl('https://evil.com/', '90210', phase2), null);
  assert.equal(hubLookupUrl('javascript:alert(1)', '90210', phase2), null);
});

test('upgradeHubLinkHref keeps a nav link\'s own href when there is no trusted hub', () => {
  const phase2 = 'https://ny.laborethics.org/human-review-first/';
  const own = 'https://ny.laborethics.org/';
  assert.equal(upgradeHubLinkHref(own, 'https://laborethics.org/', 'platform/', phase2), 'https://laborethics.org/platform/');
  for (const meta of ['', '   ', 'https://evil.com/', 'http://[bad', 'javascript:alert(1)']) {
    assert.equal(upgradeHubLinkHref(own, meta, 'platform/', phase2), own, JSON.stringify(meta));
  }
});

test('usPlaceForPage only guesses a US state on US pages', () => {
  assert.equal(usPlaceForPage('US-NY', '90210')?.region, 'US-CA');
  assert.equal(usPlaceForPage('US-NY', '10001')?.region, 'US-NY');
  for (const region of ['DE-BE', 'FR-IDF', 'MX-CMX', '', undefined, 'us-ny']) {
    assert.equal(usPlaceForPage(region, '90210'), null, String(region));
  }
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

test('platform page frames only organizer options (US State Chapter and Independent Fork)', () => {
  const html = read('public', 'platform', 'index.html');
  assert.ok(html.includes('US State Chapter'), 'missing US State Chapter card');
  assert.ok(html.includes('Independent Fork'), 'missing Independent Fork card');
  assert.ok(!/Three Ways to Run It/i.test(html), 'platform page still says "Three Ways to Run It"');
  assert.ok(!/<h3>\s*Official\s*<\/h3>/i.test(html), 'platform page still lists Official as an option');
});

/* 5. Per-page Firebase config isolation & hub link upgrades */
test('resolveFirebaseConfigSpec uses default with init.json fallback only when omitted or blank', () => {
  const base = 'https://ca.laborethics.org/human-review-first/';
  const def = 'https://ca.laborethics.org/firebase-config.js';
  for (const empty of [undefined, null, '', '   ']) {
    const res = resolveFirebaseConfigSpec(empty, base, def);
    assert.deepEqual(res, {
      explicit: false,
      moduleUrl: def,
      allowHostingInitFallback: true,
      error: null
    });
  }
});

test('resolveFirebaseConfigSpec accepts same-origin .js/.mjs and disables init.json fallback', () => {
  const base = 'https://ca.laborethics.org/ca/human-review-first/';
  const def = 'https://ca.laborethics.org/firebase-config.js';

  const sibling = resolveFirebaseConfigSpec('./firebase-config.js', base, def);
  assert.deepEqual(sibling, {
    explicit: true,
    moduleUrl: 'https://ca.laborethics.org/ca/human-review-first/firebase-config.js',
    allowHostingInitFallback: false,
    error: null
  });

  const parent = resolveFirebaseConfigSpec('../../configs/ca.mjs', base, def);
  assert.deepEqual(parent, {
    explicit: true,
    moduleUrl: 'https://ca.laborethics.org/configs/ca.mjs',
    allowHostingInitFallback: false,
    error: null
  });
});

test('resolveFirebaseConfigSpec refuses cross-origin, protocol-relative, query, hash, and non-JS paths', () => {
  const base = 'https://ca.laborethics.org/human-review-first/';
  const def = 'https://ca.laborethics.org/firebase-config.js';
  for (const bad of [
    'https://evil.com/cfg.js',
    '//evil.com/cfg.js',
    './cfg.js?x=1',
    './cfg.js#frag',
    './cfg.json',
    'javascript:alert(1)'
  ]) {
    const res = resolveFirebaseConfigSpec(bad, base, def);
    assert.equal(res.explicit, true, bad);
    assert.equal(res.moduleUrl, null, bad);
    assert.equal(res.allowHostingInitFallback, false, bad);
    assert.ok(res.error, bad);
  }
});

test('resolveHubLinkHref resolves Phase 1 relative and Phase 2 cross-subdomain hub links safely', () => {
  const phase1Base = 'http://127.0.0.1:5050/ny/human-review-first/';
  assert.equal(resolveHubLinkHref('../../', '', phase1Base), 'http://127.0.0.1:5050/');
  assert.equal(resolveHubLinkHref('../../', '#campaigns', phase1Base), 'http://127.0.0.1:5050/#campaigns');
  assert.equal(resolveHubLinkHref('../../', '#find-your-state', phase1Base), 'http://127.0.0.1:5050/#find-your-state');
  assert.equal(resolveHubLinkHref('../../', 'drafts/', phase1Base), 'http://127.0.0.1:5050/drafts/');
  assert.equal(resolveHubLinkHref('../../', 'platform/', phase1Base), 'http://127.0.0.1:5050/platform/');
  assert.equal(resolveHubLinkHref('../../', 'style-guide/', phase1Base), 'http://127.0.0.1:5050/style-guide/');

  const phase2Base = 'https://ny.laborethics.org/human-review-first/';
  assert.equal(resolveHubLinkHref('https://laborethics.org/', '', phase2Base), 'https://laborethics.org/');
  assert.equal(resolveHubLinkHref('https://laborethics.org/', '#campaigns', phase2Base), 'https://laborethics.org/#campaigns');
  assert.equal(resolveHubLinkHref('https://laborethics.org/', '#find-your-state', phase2Base), 'https://laborethics.org/#find-your-state');
  assert.equal(resolveHubLinkHref('https://laborethics.org', 'drafts/', phase2Base), 'https://laborethics.org/drafts/');
  assert.equal(resolveHubLinkHref('https://laborethics.org', 'platform/', phase2Base), 'https://laborethics.org/platform/');
  assert.equal(resolveHubLinkHref('https://laborethics.org', 'style-guide/', phase2Base), 'https://laborethics.org/style-guide/');

  assert.equal(resolveHubLinkHref('https://evil.com/', '', phase2Base), null);
  assert.equal(resolveHubLinkHref('', '', phase2Base), null, 'no hub-url meta gives no link');
  assert.equal(resolveHubLinkHref('   ', 'platform/', phase1Base), null);
  assert.equal(resolveHubLinkHref('http://[bad', '', phase2Base), null);
  assert.equal(resolveHubLinkHref('https://laborethics.org/', '../evil', phase2Base), 'https://laborethics.org/');
  assert.equal(resolveHubLinkHref('https://laborethics.org/', 'https://evil.com', phase2Base), 'https://laborethics.org/');
});

test('TRUSTED_HUB_DOMAIN is the one hub setting, and the official value is unchanged', () => {
  assert.equal(TRUSTED_HUB_DOMAIN, 'laborethics.org');
  // Browsers report hostnames in lowercase ASCII, so any other spelling would silently trust nothing.
  assert.match(TRUSTED_HUB_DOMAIN, /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/,
    'TRUSTED_HUB_DOMAIN must be a lowercase ASCII domain (use punycode for a non-ASCII name)');
  assert.equal(source.split(HUB_LINE).length, 2, `public/chapters.js must contain exactly one line: ${HUB_LINE}`);
  assert.ok(!/['"`/]laborethics\.org|laborethics\\\.org/.test(source.replace(HUB_LINE, '')),
    'public/chapters.js names laborethics.org outside TRUSTED_HUB_DOMAIN');
});

test('a fork that sets TRUSTED_HUB_DOMAIN trusts its own hub and no longer trusts laborethics.org', () => {
  assert.equal(fork.TRUSTED_HUB_DOMAIN, 'workers-hub.example');
  assert.ok(fork.isAllowedChapterUrl('https://workers-hub.example/'));
  assert.ok(fork.isAllowedChapterUrl('https://ca.workers-hub.example/human-review-first/'));
  assert.ok(!fork.isAllowedChapterUrl('https://laborethics.org/'));
  assert.ok(!fork.isAllowedChapterUrl('https://workers-hubXexample/'), 'the dot is literal');
  assert.ok(!fork.isAllowedChapterUrl('https://workers-hub.example.evil.com/'));

  const reg = shipped();
  reg.hub = 'https://workers-hub.example/';
  assert.deepEqual(fork.checkChapterRegistry(reg), []);
  assert.ok(checkChapterRegistry(reg).length > 0, 'the official build still refuses a foreign hub');

  const base = 'https://ny.workers-hub.example/human-review-first/';
  assert.equal(fork.resolveHubLinkHref('https://workers-hub.example/', 'platform/', base), 'https://workers-hub.example/platform/');
  assert.equal(fork.resolveHubLinkHref('https://laborethics.org/', '', base), null);
  assert.equal(fork.resolveHubLinkHref('', '', base), null);
  assert.equal(fork.hubLookupUrl('https://workers-hub.example/', '90210', base), 'https://workers-hub.example/?zip=90210#find-your-state');
  assert.equal(fork.hubLookupUrl('https://laborethics.org/', '90210', base), null);
});

test('campaign pages route hub links only through the tested helpers', () => {
  const app = read('public', 'app.js');
  const nav = read('public', 'nav.js');
  assert.ok(/import \{ TRUSTED_HUB_DOMAIN \} from '\.\/chapters\.js';/.test(nav) && !/laborethics/i.test(nav),
    'public/nav.js must take the hub domain from TRUSTED_HUB_DOMAIN');
  assert.ok(!/\b(?:resolveHubLinkHref|placeForPostalCode)\b/.test(app), 'public/app.js must use hubLookupUrl, upgradeHubLinkHref and usPlaceForPage instead');
  assert.ok(!/laborethics/i.test(app.replace(/a\.download = `laborethics-/, '')), 'public/app.js names the brand outside the export file name');
});

/* 6. Public HTML CSP & placeholder guardrails */
function findHtmlFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findHtmlFiles(full));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found.sort();
}

test('all HTML files under public/ have no placeholders, inline styles, or inline executable scripts', () => {
  const publicDir = join(ROOT, 'public');
  const htmlFiles = findHtmlFiles(publicDir);
  assert.ok(htmlFiles.length > 0);
  for (const file of htmlFiles) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, 'utf8');
    assert.ok(!/launch-placeholder/i.test(raw), `${rel} contains launch-placeholder`);

    const stripped = raw.replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(!/\sstyle\s*=/i.test(stripped), `${rel} contains inline style="..." attribute`);

    const scriptMatches = [...stripped.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.equal(
      scriptMatches.length,
      [...stripped.matchAll(/<script\b/gi)].length,
      `${rel} has an unclosed <script> tag`
    );
    for (const match of scriptMatches) {
      const attrs = match[1] || '';
      const body = match[2] || '';
      const isJson = /\btype\s*=\s*["']application\/json["']/i.test(attrs);
      const isLdJson = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
      const hasSrcAttr = /(?:^|\s)src(?:\s*=|\s|$)/i.test(attrs);
      const isModuleSrc = /\btype\s*=\s*["']module["']/i.test(attrs) && /\bsrc\s*=\s*["'][^"']+["']/i.test(attrs);
      if (isLdJson) {
        assert.ok(!hasSrcAttr, `${rel} <script type="application/ld+json"> must not have a src attribute`);
        assert.doesNotThrow(() => JSON.parse(body), `${rel} <script type="application/ld+json"> must be valid JSON`);
      } else {
        assert.ok(isJson || isModuleSrc, `${rel} has an inline or non-module <script${attrs}> tag`);
      }
    }
  }
});

/* 7. Multi-site Firebase Hosting config generator */
const {
  BASELINE_CSP,
  DRAFTS_GISCUS_CSP,
  LANDING_CSP,
  buildHostingConfig,
  buildNetlifyHeaders,
  expectedHeadersForPath
} = await import(
  pathToFileURL(join(ROOT, 'scripts', 'build_hosting_config.mjs')).href
);

test('committed firebase.json matches buildHostingConfig(public/chapters.json)', () => {
  const current = JSON.parse(read('firebase.json'));
  const expected = buildHostingConfig(shipped(), {
    hasStateIndex: (st) => existsSync(join(ROOT, 'public', st, 'index.html'))
  });
  assert.deepEqual(current, expected);
});

test('committed public/_headers matches the firebase.json headers (same CSP on Netlify)', () => {
  assert.equal(read('public', '_headers'), buildNetlifyHeaders());
  const csp = JSON.parse(read('firebase.json')).hosting.headers[0].headers
    .find((h) => h.key === 'Content-Security-Policy').value;
  assert.ok(read('public', '_headers').includes(`  Content-Security-Policy: ${csp}\n`));
});

test('discussionProvider none keeps giscus.app out of firebase.json, Phase 2 targets, and _headers', () => {
  const single = buildHostingConfig(shipped(), { discussionProvider: 'none' });
  assert.ok(!JSON.stringify(single.hosting.headers).includes('giscus.app'));
  const baseCsp = single.hosting.headers
    .find((r) => r.source === '**').headers
    .find((h) => h.key === 'Content-Security-Policy').value;
  assert.equal(baseCsp, BASELINE_CSP);

  const netlifyNone = buildNetlifyHeaders({ discussionProvider: 'none' });
  assert.ok(!netlifyNone.includes('giscus.app'));
  assert.ok(netlifyNone.includes(`  Content-Security-Policy: ${BASELINE_CSP}\n`));
});

test('discussionProvider giscus scopes frame-src and CSS CORS strictly to hub /drafts/** and /giscus/placard.css', () => {
  const twoState = {
    schemaVersion: 1,
    hub: 'https://laborethics.org/',
    chapters: [
      {
        region: 'US-NY',
        name: 'New York',
        status: 'active',
        operator: 'official',
        campaigns: [{ campaign: 'video-gates', title: 'Human Review First · NY', url: 'https://ny.laborethics.org/human-review-first/' }]
      },
      {
        region: 'US-CA',
        name: 'California',
        status: 'active',
        operator: 'chapter',
        campaigns: [{ campaign: 'video-gates', title: 'Human Review First · CA', url: 'https://ca.laborethics.org/human-review-first/' }]
      }
    ]
  };

  const single = buildHostingConfig(shipped(), { discussionProvider: 'giscus' });
  assert.equal(
    single.hosting.headers.find((r) => r.source === '**').headers.find((h) => h.key === 'Content-Security-Policy').value,
    BASELINE_CSP
  );
  const singleDraftsCsp = single.hosting.headers
    .find((r) => r.source === '/drafts/**').headers
    .find((h) => h.key === 'Content-Security-Policy').value;
  assert.equal(singleDraftsCsp, DRAFTS_GISCUS_CSP);
  assert.ok(singleDraftsCsp.includes('frame-src https://giscus.app;'));
  assert.ok(singleDraftsCsp.includes("frame-ancestors 'none'"));
  assert.equal(
    single.hosting.headers.find((r) => r.source === '/giscus/placard.css').headers.find((h) => h.key === 'Access-Control-Allow-Origin').value,
    'https://giscus.app'
  );

  const multi = buildHostingConfig(twoState, { hasStateIndex: (st) => st === 'ny', discussionProvider: 'giscus' });
  const [hub, ny, ca] = multi.hosting;
  assert.equal(hub.target, 'hub');
  assert.equal(
    hub.headers.find((r) => r.source === '**').headers.find((h) => h.key === 'Content-Security-Policy').value,
    BASELINE_CSP
  );
  assert.equal(
    hub.headers.find((r) => r.source === '/drafts/**').headers.find((h) => h.key === 'Content-Security-Policy').value,
    DRAFTS_GISCUS_CSP
  );
  assert.equal(
    hub.headers.find((r) => r.source === '/giscus/placard.css').headers.find((h) => h.key === 'Access-Control-Allow-Origin').value,
    'https://giscus.app'
  );

  for (const chapterSite of [ny, ca]) {
    assert.ok(!JSON.stringify(chapterSite.headers).includes('giscus.app'), `${chapterSite.target} must never allow giscus.app`);
    assert.equal(
      chapterSite.headers.find((r) => r.source === '**').headers.find((h) => h.key === 'Content-Security-Policy').value,
      BASELINE_CSP
    );
  }

  const netlifyGiscus = buildNetlifyHeaders({ discussionProvider: 'giscus' });
  assert.ok(netlifyGiscus.includes(`\n/*\n  Content-Security-Policy: ${BASELINE_CSP}\n`));
  assert.ok(netlifyGiscus.includes(`\n/drafts/*\n  Content-Security-Policy: ${DRAFTS_GISCUS_CSP}\n`));
  assert.ok(netlifyGiscus.includes('\n/giscus/placard.css\n  Access-Control-Allow-Origin: https://giscus.app\n'));
});

test('only the hub landing page may be framed by other sites', () => {
  assert.equal(LANDING_CSP, BASELINE_CSP.replace("frame-ancestors 'none'", 'frame-ancestors *'));
  assert.notEqual(LANDING_CSP, BASELINE_CSP);

  const publicDir = join(ROOT, 'public');
  for (const discussionProvider of ['none', 'giscus']) {
    for (const file of findHtmlFiles(publicDir)) {
      const rel = relative(publicDir, file).replace(/\\/g, '/');
      const path = `/${rel.replace(/index\.html$/, '')}`;
      const headers = expectedHeadersForPath(path, { discussionProvider });
      const csp = headers.get('content-security-policy');
      if (path === '/') assert.equal(csp, LANDING_CSP);
      else assert.ok(csp.endsWith("; frame-ancestors 'none'"), `${path} must refuse to be framed`);
      assert.equal(headers.get('x-frame-options'), 'DENY');
    }
    assert.ok(buildNetlifyHeaders({ discussionProvider }).includes(`\n/\n  Content-Security-Policy: ${LANDING_CSP}\n`));
  }

  const [, ...chapterSites] = buildHostingConfig(shipped(), { forceMultisite: true }).hosting;
  assert.ok(chapterSites.length > 0);
  for (const site of chapterSites) {
    assert.ok(!JSON.stringify(site.headers).includes('frame-ancestors *'), `${site.target} must refuse to be framed`);
  }
});

test('the frameable landing page collects nothing a visitor could be tricked into sending', () => {
  const html = read('public', 'index.html');
  assert.doesNotMatch(html, /name="intake-mode"|name="firebase-config"/);
  assert.doesNotMatch(html, /type="(?:email|file|password)"|<textarea/i);
  assert.doesNotMatch(html, /method="post"/i);
  assert.doesNotMatch(read('public', 'hub.js'), /firebase|localStorage|sendBeacon|method:\s*['"]POST/i);
});

test('buildHostingConfig builds multi-site targets cleanly for forceMultisite and Phase 2 registries', () => {
  const hubBaselineHeaders = JSON.parse(read('firebase.json')).hosting.headers;
  // Chapter sites get the hub's rules without its "/" exception: none of their pages may be framed.
  const chapterBaselineHeaders = buildHostingConfig(shipped(), { discussionProvider: 'none' }).hosting.headers
    .filter((r) => r.source !== '/');

  const preview = buildHostingConfig(shipped(), { forceMultisite: true });
  assert.ok(Array.isArray(preview.hosting));
  assert.deepEqual(preview.hosting.map((h) => h.target), ['hub', 'ny']);
  assert.deepEqual(preview.hosting[0].redirects, [
    { source: '/ny/human-review-first', destination: 'https://ny.laborethics.org/human-review-first/', type: 301 },
    { source: '/ny/human-review-first/**', destination: 'https://ny.laborethics.org/human-review-first/', type: 301 }
  ]);

  const twoState = {
    schemaVersion: 1,
    hub: 'https://laborethics.org/',
    chapters: [
      {
        region: 'US-NY',
        name: 'New York',
        status: 'active',
        operator: 'official',
        campaigns: [{ campaign: 'video-gates', title: 'Human Review First · NY', url: 'https://ny.laborethics.org/human-review-first/' }]
      },
      {
        region: 'US-CA',
        name: 'California',
        status: 'active',
        operator: 'chapter',
        campaigns: [{ campaign: 'video-gates', title: 'Human Review First · CA', url: 'https://ca.laborethics.org/human-review-first/' }]
      }
    ]
  };

  const out = buildHostingConfig(twoState, { hasStateIndex: (st) => st === 'ny' });
  assert.deepEqual(out.hosting.map((h) => h.target), ['hub', 'ny', 'ca']);

  const [hub, ny, ca] = out.hosting;
  assert.deepEqual(hub.headers, hubBaselineHeaders, 'hub headers must match committed hub baseline');
  for (const site of [ny, ca]) {
    assert.deepEqual(site.headers, chapterBaselineHeaders, `${site.target} headers must match strict baseline`);
  }

  assert.equal(hub.redirects.length, 4);
  assert.deepEqual(hub.redirects.slice(2), [
    { source: '/ca/human-review-first', destination: 'https://ca.laborethics.org/human-review-first/', type: 301 },
    { source: '/ca/human-review-first/**', destination: 'https://ca.laborethics.org/human-review-first/', type: 301 }
  ]);

  // NY has hasStateIndex=true -> "/" rewrite to /ny/index.html and no "/" 302 redirect
  assert.ok(!ny.redirects.some((r) => r.source === '/'));
  assert.deepEqual(ny.rewrites, [
    { source: '/', destination: '/ny/index.html' },
    { source: '/human-review-first', destination: '/ny/human-review-first/index.html' },
    { source: '/human-review-first/**', destination: '/ny/human-review-first/index.html' }
  ]);

  // CA has hasStateIndex=false -> "/" 302 redirect to /human-review-first/ + drafts/platform/volunteer/style-guide 301s
  assert.deepEqual(ca.redirects, [
    { source: '/drafts', destination: 'https://laborethics.org/drafts/', type: 301 },
    { source: '/drafts/**', destination: 'https://laborethics.org/drafts/', type: 301 },
    { source: '/platform', destination: 'https://laborethics.org/platform/', type: 301 },
    { source: '/platform/**', destination: 'https://laborethics.org/platform/', type: 301 },
    { source: '/volunteer', destination: 'https://laborethics.org/volunteer/', type: 301 },
    { source: '/volunteer/**', destination: 'https://laborethics.org/volunteer/', type: 301 },
    { source: '/style-guide', destination: 'https://laborethics.org/style-guide/', type: 301 },
    { source: '/style-guide/**', destination: 'https://laborethics.org/style-guide/', type: 301 },
    { source: '/', destination: '/human-review-first/', type: 302 }
  ]);
  assert.deepEqual(ca.rewrites, [
    { source: '/human-review-first', destination: '/ca/human-review-first/index.html' },
    { source: '/human-review-first/**', destination: '/ca/human-review-first/index.html' }
  ]);

  // Mismatched subdomain host must be refused
  const mismatched = structuredClone(twoState);
  mismatched.chapters[1].campaigns[0].url = 'https://ny.laborethics.org/human-review-first/';
  assert.throws(() => buildHostingConfig(mismatched), /expected "ca\.laborethics\.org"/);
});

test('firebase.json sets trailingSlash: true and every relative ./ or ../ asset in public HTML resolves', () => {
  const current = JSON.parse(read('firebase.json'));
  assert.equal(current.hosting.trailingSlash, true);

  const preview = buildHostingConfig(shipped(), { forceMultisite: true });
  for (const target of preview.hosting) {
    assert.equal(target.trailingSlash, true, `${target.target} must preserve trailingSlash: true`);
  }

  const publicDir = join(ROOT, 'public');
  const htmlFiles = findHtmlFiles(publicDir);
  for (const file of htmlFiles) {
    const rel = relative(publicDir, file).replace(/\\/g, '/');
    const dirPath = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
    const bases = [{ url: `https://laborethics.org${dirPath}`, slugPath: '' }];
    if (/^[a-z]{2}\/[^/]+\/index\.html$/.test(rel)) {
      const st = rel.slice(0, 2);
      const slugPath = dirPath.slice(3);
      bases.push({ url: `https://${st}.laborethics.org${slugPath}`, slugPath });
    }

    const stripped = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const refs = [...stripped.matchAll(/\b(?:href|src|content)\s*=\s*"(\.[^"]*)"/gi)]
      .map((m) => m[1])
      .filter(Boolean);

    for (const { url: base, slugPath } of bases) {
      for (const ref of new Set(refs)) {
        const resolved = new URL(ref, base).pathname;
        // On Phase 2 chapter subdomains, ./ resolves to /<slug>/ which Firebase Hosting rewrites to /<st>/<slug>/index.html.
        const effective = slugPath && resolved === slugPath ? dirPath : resolved;
        const asFile = join(publicDir, effective.replace(/^\/+/, ''));
        const asDir = join(publicDir, effective.replace(/^\/+/, '').replace(/\/$/, ''), 'index.html');
        const exists = effective === '/' ? existsSync(join(publicDir, 'index.html')) : (existsSync(asFile) || existsSync(asDir));
        assert.ok(exists, `public/${rel} reference "${ref}" resolved to missing path "${resolved}" from ${base}`);
      }
    }
  }
});

test('internal #fragment links across production HTML pages resolve to existing targets and ids', () => {
  const publicDir = join(ROOT, 'public');
  const htmlFiles = findHtmlFiles(publicDir);
  const idsByFile = new Map();
  for (const file of htmlFiles) {
    const stripped = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const ids = new Set();
    for (const match of stripped.matchAll(/\bid="([^"]+)"/g)) {
      ids.add(match[1]);
    }
    idsByFile.set(file, ids);
  }

  for (const file of htmlFiles) {
    const rel = relative(publicDir, file).replace(/\\/g, '/');
    if (rel === 'style-guide/index.html') continue;
    const stripped = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const dirPath = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
    const base = `https://laborethics.org${dirPath}`;

    for (const match of stripped.matchAll(/\bhref\s*=\s*"([^"]+)"/gi)) {
      const href = match[1].replace(/&amp;/g, '&').trim();
      if (!href || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(href)) continue;
      if (!href.includes('#')) continue;

      const resolved = new URL(href, base);
      const fragment = decodeURIComponent(resolved.hash.slice(1));
      if (!fragment) continue;

      const relTarget = resolved.pathname.replace(/^\/+/, '');
      const candidates = resolved.pathname === '/'
        ? [join(publicDir, 'index.html')]
        : [join(publicDir, relTarget), join(publicDir, relTarget.replace(/\/$/, ''), 'index.html')];
      const targetFile = candidates.find((candidate) => existsSync(candidate) && idsByFile.has(candidate));
      assert.ok(targetFile, `public/${rel} link "${href}" points to missing HTML page "${resolved.pathname}"`);
      assert.ok(
        idsByFile.get(targetFile).has(fragment),
        `public/${rel} link "${href}" targets missing #${fragment} in ${relative(publicDir, targetFile)}`
      );
    }
  }
});

/* 8. Local emulator ports and organizer-desk bucket CORS (docs/FIREBASE_SETUP.md) */
test('firebase.json emulator ports match the ports the client code connects to', () => {
  const { emulators } = JSON.parse(read('firebase.json'));
  assert.ok(emulators, 'firebase.json needs an "emulators" block, or the Auth emulator never starts');
  const portIn = (rel, pattern) => {
    const match = read(rel).match(pattern);
    assert.ok(match, `${rel} no longer contains ${pattern}`);
    return Number(match[1]);
  };
  for (const rel of ['public/app.js', 'public/volunteer.js', 'tools/manage-submissions.mjs', 'tools/manage-volunteers.mjs']) {
    assert.equal(portIn(rel, /connectFirestoreEmulator\(db, '127\.0\.0\.1', (\d+)\)/), emulators.firestore.port, `${rel} Firestore port`);
  }
  for (const rel of ['public/app.js', 'tools/manage-submissions.mjs']) {
    assert.equal(portIn(rel, /connectStorageEmulator\(storage, '127\.0\.0\.1', (\d+)\)/), emulators.storage.port, `${rel} Storage port`);
  }
  for (const rel of ['tools/manage-submissions.mjs', 'tools/manage-volunteers.mjs']) {
    assert.equal(
      portIn(rel, /connectAuthEmulator\(auth, 'http:\/\/127\.0\.0\.1:(\d+)'/),
      emulators.auth.port,
      `${rel} Auth port`
    );
  }
});

test('committed public/firebase-config.js never points live visitors at the emulators', () => {
  assert.match(read('public/firebase-config.js'), /^export const USE_FIREBASE_EMULATORS = false;$/m);
  const walk = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  const pageConfigs = walk('public').filter((rel) => /(^|\/)firebase-config\.m?js$/.test(rel));
  assert.ok(pageConfigs.length >= 1);
  for (const rel of pageConfigs) {
    assert.doesNotMatch(read(rel), /USE_FIREBASE_EMULATORS\s*=\s*true/, `${rel} must not enable the emulators`);
  }
});

test('firebase/storage.cors.json only lets the local organizer desk download screenshots', () => {
  const rules = JSON.parse(read('firebase/storage.cors.json'));
  assert.ok(Array.isArray(rules) && rules.length === 1, 'gcloud --cors-file expects a bare list of rules');
  const [rule] = rules;
  assert.deepEqual(rule.method, ['GET']);
  assert.ok(rule.origin.length > 0);
  for (const origin of rule.origin) {
    assert.match(origin, /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/, `"${origin}" is not a local organizer-desk origin`);
  }
});

if (failures.length) {
  console.error(`\n${failures.length} chapter test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} chapter tests passed.`);
