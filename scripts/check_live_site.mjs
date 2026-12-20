/* Compares a published copy of the site with this checkout. Read-only: plain GET requests,
   no sign-in, no secrets, nothing written anywhere.

   It answers three questions a publish can get wrong without any offline test noticing:
     1. Is every file in public/ live, byte for byte? (A stuck, partial or stale publish.)
     2. Does every file arrive with the headers scripts/build_hosting_config.mjs generates?
        (A host that ignores firebase.json or public/_headers, or sends two policies at once.)
     3. Is anything outside public/ being served? (The organizer desks in tools/, the security
        rules, the repository itself.)

   Usage from repository root:
     node scripts/check_live_site.mjs                                 # the site named in public/sitemap.xml
     node scripts/check_live_site.mjs --base-url https://preview.example.org
     node scripts/check_live_site.mjs --base-url http://localhost:5060  # the Hosting emulator
     node scripts/check_live_site.mjs --wait 600                      # keep retrying for up to 10 minutes

   --wait is for the minutes after a push, while the host is still publishing: the whole check
   repeats until everything matches or the time runs out. Exit code 0 means every check passed,
   1 means the site differs from this checkout, 2 means the command line was wrong. */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expectedHeadersForPath } from './build_hosting_config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// In public/ but never published: the same names as the "ignore" list in firebase.json.
const NOT_PUBLISHED = new Set(['firebase.json', '_headers']);

// Paths that must never answer, whatever the host. Every file under tools/ is added to these.
const PRIVATE_SENTINELS = [
  '.env',
  '.git/HEAD',
  '.git/config',
  '.gitignore',
  'AGENTS.md',
  'README.md',
  'firebase.json',
  '_headers',
  'firebase/firestore.rules',
  'firebase/storage.rules',
  'scripts/set_admin_claim.mjs',
  'tests/run_all.mjs',
  'tools/'
];

const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_PAUSE_MS = 20_000;
const SHOWN_PER_GROUP = 15;

function walk(dir, prefix = '') {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...walk(join(dir, entry.name), rel));
    else found.push(rel);
  }
  return found;
}

/* Every file a host publishes from public/, as paths relative to public/. */
export function publishedFiles(root = ROOT) {
  return walk(join(root, 'public'))
    .filter((rel) => !NOT_PUBLISHED.has(rel.split('/').pop()))
    .sort();
}

/* "drafts/index.html" is published at "/drafts/"; every other file at its own path. */
export function urlPathForFile(rel) {
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return encodeURI(`/${rel.slice(0, -'index.html'.length)}`);
  return encodeURI(`/${rel}`);
}

/* URL paths that must not be served. A name that also exists inside public/ is left out, so a
   fork that deliberately publishes its own README.md is not reported. */
export function privatePaths(root = ROOT) {
  const toolsDir = join(root, 'tools');
  const tools = existsSync(toolsDir) ? walk(toolsDir, 'tools') : [];
  return [...new Set([...PRIVATE_SENTINELS, ...tools])]
    .filter((rel) => NOT_PUBLISHED.has(rel) || !existsSync(join(root, 'public', rel)))
    .map((rel) => encodeURI(`/${rel}`))
    .sort();
}

/* The site this checkout describes itself as: the origin of the first <loc> in public/sitemap.xml. */
export function defaultBaseUrl(root = ROOT) {
  const sitemapPath = join(root, 'public', 'sitemap.xml');
  const loc = existsSync(sitemapPath) && /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(readFileSync(sitemapPath, 'utf8'));
  if (!loc) throw new Error('public/sitemap.xml names no site. Pass --base-url https://your-site.example');
  return normalizeBaseUrl(loc[1], { allowPath: true });
}

/* Returns the origin ("https://site.example"). Plain http is accepted for localhost only. */
export function normalizeBaseUrl(value, { allowPath = false } = {}) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Not a URL: ${value}`);
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error(`Use an https:// address (http:// is accepted for localhost only): ${value}`);
  }
  if (url.username || url.password) throw new Error('The address must not carry a user name or password.');
  if (!allowPath && (url.pathname !== '/' || url.search || url.hash)) {
    throw new Error(`Give the site address only, with no path: ${url.origin}`);
  }
  return url.origin;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Hosts differ on spaces after commas ("public, max-age=0" vs "public,max-age=0"). Nothing else is forgiven.
const normalizeHeader = (value) => value.trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ');

async function inBatches(items, size, fn) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

async function get(fetchImpl, url) {
  try {
    const res = await fetchImpl(url, {
      redirect: 'manual',
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const body = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, body };
  } catch (err) {
    return { failed: err?.cause?.code || err?.name || String(err) };
  }
}

/* Runs the three comparisons once. Returns the counts checked and one list of complaints for each
   question; all three lists empty means the site matches. fetchImpl and discussionProvider exist
   so tests/test_live_check.mjs can run this against a pretend host. */
export async function checkSite({ baseUrl, root = ROOT, fetchImpl = fetch, discussionProvider, concurrency = 8 }) {
  const files = publishedFiles(root);
  const privates = privatePaths(root);
  const failures = { content: [], headers: [], private: [] };
  const headerOptions = discussionProvider ? { discussionProvider } : {};

  await inBatches(files, concurrency, async (rel) => {
    const path = urlPathForFile(rel);
    const res = await get(fetchImpl, baseUrl + path);
    if (res.failed) {
      failures.content.push(`${path}  request failed (${res.failed})`);
      return;
    }
    if (res.status !== 200) {
      const where = res.headers.get('location');
      failures.content.push(`${path}  answered ${res.status}${where ? ` -> ${where}` : ''}, expected 200`);
      return;
    }
    if (sha256(res.body) !== sha256(readFileSync(join(root, 'public', rel)))) {
      failures.content.push(`${path}  is not the same as public/${rel}`);
    }
    const expected = expectedHeadersForPath(path, headerOptions);
    for (const [name, expectedValue] of expected) {
      const got = res.headers.get(name);
      if (got === null) {
        failures.headers.push(`${path}  ${name} is missing`);
      } else if (normalizeHeader(got) !== normalizeHeader(expectedValue)) {
        failures.headers.push(`${path}  ${name} is wrong\n          sent:     ${got}\n          expected: ${expectedValue}`);
      }
    }
    if (!expected.has('access-control-allow-origin')) {
      const cors = res.headers.get('access-control-allow-origin');
      if (cors !== null) {
        failures.headers.push(`${path}  unexpected access-control-allow-origin (${cors})`);
      }
    }
  });

  await inBatches(privates, concurrency, async (path) => {
    const res = await get(fetchImpl, baseUrl + path);
    if (res.failed) {
      failures.private.push(`${path}  request failed (${res.failed})`);
      return;
    }
    if (res.status < 400 || res.status > 499) {
      failures.private.push(`${path}  answered ${res.status}, expected "not found"`);
    }
  });

  for (const list of Object.values(failures)) list.sort();
  return { files: files.length, privates: privates.length, failures };
}

export const countFailures = (result) =>
  result.failures.content.length + result.failures.headers.length + result.failures.private.length;

/* The result as the lines printed to the terminal. */
export function formatReport(result, baseUrl) {
  const lines = [`${baseUrl} compared with this checkout`];
  const group = (list, pass, fail) => {
    if (list.length === 0) {
      lines.push(`PASS  ${pass}`);
      return;
    }
    lines.push(`FAIL  ${fail}`);
    for (const item of list.slice(0, SHOWN_PER_GROUP)) lines.push(`        ${item}`);
    if (list.length > SHOWN_PER_GROUP) lines.push(`        ... and ${list.length - SHOWN_PER_GROUP} more`);
  };
  const { content, headers, private: served } = result.failures;
  group(content,
    `${result.files} files in public/ are live and identical`,
    `${content.length} of ${result.files} files in public/ are missing or different:`);
  group(headers,
    'response headers match scripts/build_hosting_config.mjs',
    `${headers.length} response header(s) differ from scripts/build_hosting_config.mjs:`);
  group(served,
    `${result.privates} private paths (tools/, rules, repository files) are not served`,
    `${served.length} of ${result.privates} private paths are being served:`);
  return lines;
}

const USAGE = 'Usage: node scripts/check_live_site.mjs [--base-url https://site.example] [--wait <seconds>]';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let baseUrl;
  let waitSeconds = 0;
  try {
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === '--base-url' && args[i + 1]) {
        baseUrl = normalizeBaseUrl(args[i += 1]);
      } else if (args[i] === '--wait' && /^\d+$/.test(args[i + 1] || '')) {
        waitSeconds = Number(args[i += 1]);
      } else {
        throw new Error(USAGE);
      }
    }
    baseUrl ??= defaultBaseUrl();
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }

  const deadline = Date.now() + waitSeconds * 1000;
  let result;
  for (;;) {
    result = await checkSite({ baseUrl });
    const differences = countFailures(result);
    if (differences === 0) break;
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    const pauseMs = Math.min(RETRY_PAUSE_MS, remainingMs);
    const { content, headers, private: served } = result.failures;
    const sample = [...content, ...headers, ...served]
      .slice(0, 3)
      .map((line) => line.split('\n')[0].trim())
      .join('; ');
    console.log(`${differences} difference(s) so far (${content.length} content, ${headers.length} headers, ${served.length} private: ${sample}). Checking again in ${Math.ceil(pauseMs / 1000)} seconds.`);
    await new Promise((done) => setTimeout(done, pauseMs));
  }

  console.log(formatReport(result, baseUrl).join('\n'));
  process.exit(countFailures(result) === 0 ? 0 : 1);
}
