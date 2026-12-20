/* Checks scripts/check_live_site.mjs against a pretend host, with no network access.

   Run from the project root, no install needed:
       node tests/test_live_check.mjs

   A live check that passes whatever the site serves would be worse than none. So the pretend host
   first serves this checkout faithfully, and then each test breaks it in one way and expects that
   exact complaint and no other. */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fromScripts = (name) => import(pathToFileURL(join(ROOT, 'scripts', name)).href);

const {
  checkSite,
  countFailures,
  defaultBaseUrl,
  formatReport,
  normalizeBaseUrl,
  privatePaths,
  publishedFiles,
  urlPathForFile
} = await fromScripts('check_live_site.mjs');
const { BASELINE_CSP, DRAFTS_GISCUS_CSP, expectedHeadersForPath } = await fromScripts('build_hosting_config.mjs');

const BASE = 'https://site.example';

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

/* A host that publishes public/ exactly as a correct deployment would, for one discussion
   setting. "change" may replace the answer for any path by returning a Response. */
function pretendHost({ discussionProvider, change = () => null, serveRepositoryRoot = false }) {
  return async (url) => {
    const path = decodeURI(new URL(url).pathname);
    const changed = await change(path);
    if (changed) return changed;

    const rel = path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1);
    const headers = new Headers([...expectedHeadersForPath(path, { discussionProvider })]);
    for (const dir of serveRepositoryRoot ? ['public', '.'] : ['public']) {
      if (dir === 'public' && (rel === '_headers' || rel === 'firebase.json')) continue;
      const file = join(ROOT, dir, rel);
      if (existsSync(file) && statSync(file).isFile()) {
        return new Response(readFileSync(file), { status: 200, headers });
      }
    }
    return new Response('Not found', { status: 404, headers });
  };
}

const run = (options) =>
  checkSite({ baseUrl: BASE, discussionProvider: options.discussionProvider, fetchImpl: pretendHost(options) });

/* The answer the faithful host gives, with its headers open for editing. */
async function faithful(path, discussionProvider, edit) {
  const res = await pretendHost({ discussionProvider })(BASE + path);
  const headers = new Headers(res.headers);
  edit(headers);
  return new Response(await res.arrayBuffer(), { status: res.status, headers });
}

const onlyGroup = (result, group, count) => {
  for (const [name, list] of Object.entries(result.failures)) {
    assert.equal(list.length, name === group ? count : 0, `${name}: ${JSON.stringify(list)}`);
  }
};

await test('a file is published at its own path and index.html at its folder', () => {
  assert.equal(urlPathForFile('index.html'), '/');
  assert.equal(urlPathForFile('drafts/index.html'), '/drafts/');
  assert.equal(urlPathForFile('ny/human-review-first/index.html'), '/ny/human-review-first/');
  assert.equal(urlPathForFile('styles.css'), '/styles.css');
  assert.equal(urlPathForFile('giscus/placard.css'), '/giscus/placard.css');
});

await test('the published file list covers public/ and leaves out the host config files', () => {
  const files = publishedFiles();
  for (const rel of ['index.html', 'catalog.json', 'chapters.json', 'sitemap.xml', 'styles.css', 'drafts/index.html']) {
    assert.ok(files.includes(rel), `missing ${rel}`);
  }
  assert.ok(!files.includes('_headers'), '_headers is read by the host, not published');
  assert.ok(files.every((rel) => !rel.split('/').some((part) => part.startsWith('.'))), 'dotfiles are not published');
});

await test('the private path list holds every organizer tool and nothing that public/ ships', () => {
  const paths = privatePaths();
  for (const path of ['/tools/', '/tools/index.html', '/tools/manage-submissions.html', '/tools/manage-signals.mjs',
    '/.git/config', '/_headers', '/firebase/firestore.rules', '/firebase.json']) {
    assert.ok(paths.includes(path), `missing ${path}`);
  }
  const published = new Set(publishedFiles().map(urlPathForFile));
  assert.deepEqual(paths.filter((path) => published.has(path)), []);
});

await test('the site address is read from public/sitemap.xml', () => {
  const origin = defaultBaseUrl();
  assert.match(origin, /^https:\/\/[a-z0-9.-]+$/);
  assert.ok(readFileSync(join(ROOT, 'public', 'sitemap.xml'), 'utf8').includes(`<loc>${origin}/</loc>`));
});

await test('only an https site address, or http on localhost, is accepted', () => {
  assert.equal(normalizeBaseUrl('https://site.example'), 'https://site.example');
  assert.equal(normalizeBaseUrl('https://site.example/'), 'https://site.example');
  assert.equal(normalizeBaseUrl('http://localhost:5060'), 'http://localhost:5060');
  for (const bad of ['http://site.example', 'ftp://site.example', 'site.example', 'https://user:pw@site.example',
    'https://site.example/drafts/', 'https://site.example/?a=1']) {
    assert.throws(() => normalizeBaseUrl(bad), undefined, bad);
  }
});

for (const discussionProvider of ['none', 'giscus']) {
  await test(`a faithful host passes every check (discussions: ${discussionProvider})`, async () => {
    const result = await run({ discussionProvider });
    assert.equal(countFailures(result), 0, JSON.stringify(result.failures));
    assert.equal(result.files, publishedFiles().length);
    assert.ok(result.privates >= 12);
    assert.ok(formatReport(result, BASE).slice(1).every((line) => line.startsWith('PASS')));
  });
}

await test('a stale file is reported', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/catalog.json'
      ? faithful(path, 'none', () => {}).then((res) => new Response('{"old":true}', { status: 200, headers: res.headers }))
      : null
  });
  onlyGroup(result, 'content', 1);
  assert.match(result.failures.content[0], /^\/catalog\.json\s+is not the same as public\/catalog\.json$/);
  assert.ok(formatReport(result, BASE).some((line) => line.startsWith('FAIL')));
});

await test('a missing page and a redirected page are reported', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => {
      if (path === '/volunteer/') return new Response('Not found', { status: 404 });
      if (path === '/platform/') return new Response(null, { status: 301, headers: { location: 'https://elsewhere.example/' } });
      return null;
    }
  });
  onlyGroup(result, 'content', 2);
  assert.match(result.failures.content.join('\n'), /\/volunteer\/\s+answered 404, expected 200/);
  assert.match(result.failures.content.join('\n'), /\/platform\/\s+answered 301 -> https:\/\/elsewhere\.example\/, expected 200/);
});

await test('a request that never completes is reported, not thrown', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => {
      if (path === '/robots.txt') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
      return null;
    }
  });
  onlyGroup(result, 'content', 1);
  assert.match(result.failures.content[0], /\/robots\.txt\s+request failed \(ENOTFOUND\)/);
});

await test('a missing security header is reported', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/' ? faithful(path, 'none', (h) => h.delete('x-content-type-options')) : null
  });
  onlyGroup(result, 'headers', 1);
  assert.match(result.failures.headers[0], /^\/\s+x-content-type-options is missing$/);
});

await test('the wrong content policy on a brief page is reported in both directions', async () => {
  // Discussions on, but the host sends the baseline policy: the embedded discussion would be blocked.
  const tooStrict = await run({
    discussionProvider: 'giscus',
    change: (path) => path === '/drafts/'
      ? faithful(path, 'giscus', (h) => h.set('content-security-policy', BASELINE_CSP))
      : null
  });
  onlyGroup(tooStrict, 'headers', 1);
  assert.match(tooStrict.failures.headers[0], /^\/drafts\/\s+content-security-policy is wrong/);

  // Discussions off, but the host still allows the frame.
  const tooLoose = await run({
    discussionProvider: 'none',
    change: (path) => path === '/drafts/'
      ? faithful(path, 'none', (h) => h.set('content-security-policy', DRAFTS_GISCUS_CSP))
      : null
  });
  onlyGroup(tooLoose, 'headers', 1);
});

await test('two content policies on one page are reported', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/'
      ? faithful(path, 'none', (h) => h.append('content-security-policy', BASELINE_CSP))
      : null
  });
  onlyGroup(result, 'headers', 1);
});

await test('a host that only drops the spaces after commas still passes', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path.endsWith('.woff2')
      ? faithful(path, 'none', (h) => h.set('cache-control', h.get('cache-control').replace(/, /g, ',')))
      : null
  });
  assert.equal(countFailures(result), 0, JSON.stringify(result.failures));
});

await test('an organizer tool that is being served is reported', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/tools/manage-submissions.html' ? new Response('<html>', { status: 200 }) : null
  });
  onlyGroup(result, 'private', 1);
  assert.match(result.failures.private[0], /^\/tools\/manage-submissions\.html\s+answered 200, expected "not found"$/);
});

await test('publishing the repository root instead of public/ is reported', async () => {
  const result = await run({ discussionProvider: 'none', serveRepositoryRoot: true });
  const served = result.failures.private.join('\n');
  for (const path of ['/tools/index.html', '/firebase/firestore.rules', '/AGENTS.md']) {
    assert.ok(served.includes(`${path}  answered 200`), `${path} was not reported`);
  }
});

await test('a host that answers every unknown path with a page is reported', async () => {
  const catchAll = pretendHost({ discussionProvider: 'none' });
  const result = await checkSite({
    baseUrl: BASE,
    discussionProvider: 'none',
    fetchImpl: async (url) => {
      const res = await catchAll(url);
      return res.status === 404 ? new Response('<html>app shell</html>', { status: 200 }) : res;
    }
  });
  assert.equal(result.failures.private.length, result.privates);
});

await test('a server error on a private path is not taken for "not found"', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/.git/config' ? new Response('error', { status: 500 }) : null
  });
  onlyGroup(result, 'private', 1);
});

await test('/_headers is verified to return not found even though public/_headers exists', async () => {
  const result = await run({
    discussionProvider: 'none',
    change: (path) => path === '/_headers' ? new Response('/*\n  X-Frame-Options: DENY\n', { status: 200 }) : null
  });
  onlyGroup(result, 'private', 1);
  assert.match(result.failures.private[0], /^\/_headers\s+answered 200, expected "not found"$/);
});

await test('a mid-body timeout or reset is reported, not thrown', async () => {
  const bodyError = () => ({
    status: 200,
    headers: new Headers(),
    arrayBuffer: async () => { throw Object.assign(new TypeError('terminated'), { cause: { code: 'ECONNRESET' } }); }
  });
  const result = await run({
    discussionProvider: 'none',
    change: (path) => (path === '/robots.txt' || path === '/_headers') ? bodyError() : null
  });
  assert.equal(result.failures.content.length, 1);
  assert.equal(result.failures.headers.length, 0);
  assert.equal(result.failures.private.length, 1);
  assert.match(result.failures.content[0], /\/robots\.txt\s+request failed \(ECONNRESET\)/);
  assert.match(result.failures.private[0], /\/_headers\s+request failed \(ECONNRESET\)/);
});

await test('an unexpected or stale CORS header is reported', async () => {
  const staleGiscusCors = await run({
    discussionProvider: 'none',
    change: (path) => path === '/giscus/placard.css'
      ? faithful(path, 'none', (h) => h.set('access-control-allow-origin', 'https://giscus.app'))
      : null
  });
  onlyGroup(staleGiscusCors, 'headers', 1);
  assert.match(staleGiscusCors.failures.headers[0], /^\/giscus\/placard\.css\s+unexpected access-control-allow-origin \(https:\/\/giscus\.app\)$/);

  const homeCors = await run({
    discussionProvider: 'giscus',
    change: (path) => path === '/'
      ? faithful(path, 'giscus', (h) => h.set('access-control-allow-origin', '*'))
      : null
  });
  onlyGroup(homeCors, 'headers', 1);
  assert.match(homeCors.failures.headers[0], /^\/\s+unexpected access-control-allow-origin \(\*\)$/);
});

if (failures.length) {
  console.error(`\n${failures.length} live check test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} live check tests passed.`);
