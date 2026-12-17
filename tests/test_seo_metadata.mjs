/* Automated SEO, Open Graph, Twitter Card, JSON-LD, favicon/manifest,
   and discovery file (robots.txt, sitemap.xml, llms.txt) verification suite.

   Run from the project root, no install needed:
       node tests/test_seo_metadata.mjs */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = join(ROOT, 'public');

const EXPECTED_CANONICAL_URLS = [
  'https://laborethics.org/',
  'https://laborethics.org/drafts/',
  'https://laborethics.org/volunteer/',
  'https://laborethics.org/platform/',
  'https://laborethics.org/style-guide/',
  'https://laborethics.org/ny/human-review-first/',
  'https://laborethics.org/drafts/human-review-first/',
  'https://laborethics.org/drafts/honest-pay-ranges/',
  'https://laborethics.org/drafts/ghost-jobs/'
];

const REQUIRED_ICONS = [
  { rel: 'icon', file: 'favicon.ico' },
  { rel: 'icon', file: 'logo.svg' },
  { rel: 'icon', file: 'favicon-48x48.png' },
  { rel: 'icon', file: 'favicon-32x32.png' },
  { rel: 'icon', file: 'favicon-16x16.png' },
  { rel: 'apple-touch-icon', file: 'apple-touch-icon.png' },
  { rel: 'manifest', file: 'site.webmanifest' }
];

const FORBIDDEN_VOICE_PATTERNS = [
  [/~?\b60\s*sec(?:onds?)?\b/i, '~60 sec marketing claim'],
  [/\bmodel\s+legislation\b/i, '"model legislation"'],
  [/\bwrite\s+bills\b/i, '"write bills"']
];

function findHtmlFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findHtmlFiles(full));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found.sort();
}

function getAttr(attrs, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = attrs.match(re);
  if (!match) return null;
  return match[1] ?? match[2] ?? '';
}

function parseHeadTags(html) {
  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  assert.ok(headMatch, 'missing <head>...</head>');
  const head = headMatch[1].replace(/<!--[\s\S]*?-->/g, '');

  const metas = new Map();
  for (const match of head.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = match[1] || '';
    const key = (getAttr(attrs, 'name') || getAttr(attrs, 'property') || '').trim().toLowerCase();
    const content = getAttr(attrs, 'content');
    if (key && content !== null) {
      metas.set(key, content.trim());
    }
  }

  const links = [];
  for (const match of head.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1] || '';
    links.push({
      rel: (getAttr(attrs, 'rel') || '').trim().toLowerCase(),
      href: (getAttr(attrs, 'href') || '').trim()
    });
  }

  const jsonLdBlocks = [];
  for (const match of head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const type = (getAttr(attrs, 'type') || '').trim().toLowerCase();
    if (type === 'application/ld+json') {
      jsonLdBlocks.push({ attrs, body });
    }
  }

  return { metas, links, jsonLdBlocks };
}

function checkPngDimensions(filePath, expectedWidth, expectedHeight) {
  const buf = readFileSync(filePath);
  assert.ok(buf.length >= 24, `${relative(ROOT, filePath)} is too short to be a valid PNG`);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.subarray(0, 8).equals(pngSig), `${relative(ROOT, filePath)} has invalid PNG signature`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `${relative(ROOT, filePath)} missing IHDR chunk`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  assert.equal(width, expectedWidth, `${relative(ROOT, filePath)} width is ${width} (expected ${expectedWidth})`);
  assert.equal(height, expectedHeight, `${relative(ROOT, filePath)} height is ${height} (expected ${expectedHeight})`);
}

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

const htmlFiles = findHtmlFiles(PUBLIC_DIR);

test('1. All public HTML files have consistent favicon/manifest links, theme-color, and existing icon assets', () => {
  assert.ok(htmlFiles.length >= EXPECTED_CANONICAL_URLS.length,
    `expected at least ${EXPECTED_CANONICAL_URLS.length} HTML files under public/, found ${htmlFiles.length}`);

  for (const file of htmlFiles) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, 'utf8');
    const { metas, links } = parseHeadTags(raw);

    assert.equal(metas.get('theme-color'), '#11161F', `${rel}: theme-color must be #11161F`);

    for (const req of REQUIRED_ICONS) {
      const matching = links.find((l) =>
        l.rel.split(/\s+/).includes(req.rel) &&
        (l.href === `./${req.file}` || l.href.endsWith(`/${req.file}`))
      );
      assert.ok(matching, `${rel}: missing <link rel="${req.rel}" href=".../${req.file}">`);

      const resolved = resolve(dirname(file), matching.href);
      assert.ok(resolved.startsWith(PUBLIC_DIR + '/'), `${rel}: icon path ${matching.href} escapes public/`);
      assert.ok(existsSync(resolved), `${rel}: linked icon file ${relative(ROOT, resolved)} does not exist`);
    }
  }
});

test('2. All public HTML files have required canonical, robots, Open Graph, and Twitter Card meta tags', () => {
  const seenCanonicals = [];
  for (const file of htmlFiles) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, 'utf8');
    const { metas, links } = parseHeadTags(raw);

    const canonicalLink = links.find((l) => l.rel.split(/\s+/).includes('canonical'));
    assert.ok(canonicalLink && canonicalLink.href, `${rel}: missing <link rel="canonical">`);
    assert.ok(canonicalLink.href.startsWith('https://laborethics.org/'),
      `${rel}: canonical href "${canonicalLink.href}" must start with https://laborethics.org/`);
    seenCanonicals.push(canonicalLink.href);

    const robots = metas.get('robots') || '';
    assert.ok(/\bindex\b/i.test(robots) && /\bfollow\b/i.test(robots),
      `${rel}: <meta name="robots"> must allow index, follow (got "${robots}")`);

    assert.ok(['website', 'article'].includes(metas.get('og:type') || ''),
      `${rel}: og:type must be website or article (got "${metas.get('og:type')}")`);
    assert.equal(metas.get('og:site_name'), 'Labor Ethics', `${rel}: og:site_name must be "Labor Ethics"`);
    assert.equal(metas.get('og:locale'), 'en_US', `${rel}: og:locale must be "en_US"`);
    assert.equal(metas.get('og:url'), canonicalLink.href, `${rel}: og:url must match canonical`);
    assert.ok((metas.get('og:title') || '').length > 0, `${rel}: missing non-empty og:title`);
    assert.ok((metas.get('og:description') || '').length > 0, `${rel}: missing non-empty og:description`);
    assert.equal(metas.get('og:image:type'), 'image/png', `${rel}: og:image:type must be image/png`);
    assert.equal(metas.get('og:image:width'), '1200', `${rel}: og:image:width must be 1200`);
    assert.equal(metas.get('og:image:height'), '630', `${rel}: og:image:height must be 630`);
    assert.ok((metas.get('og:image:alt') || '').length > 0, `${rel}: missing non-empty og:image:alt`);

    assert.equal(metas.get('twitter:card'), 'summary_large_image', `${rel}: twitter:card must be summary_large_image`);
    assert.ok((metas.get('twitter:title') || '').length > 0, `${rel}: missing non-empty twitter:title`);
    assert.ok((metas.get('twitter:description') || '').length > 0, `${rel}: missing non-empty twitter:description`);
    assert.equal(metas.get('twitter:image'), metas.get('og:image'), `${rel}: twitter:image must match og:image`);
    assert.ok((metas.get('twitter:image:alt') || '').length > 0, `${rel}: missing non-empty twitter:image:alt`);
  }

  for (const expectedUrl of EXPECTED_CANONICAL_URLS) {
    assert.ok(seenCanonicals.includes(expectedUrl), `Missing HTML page for canonical URL ${expectedUrl}`);
  }
});

test('3. Every og:image resolves to an existing 1200x630 PNG in public/og/', () => {
  for (const file of htmlFiles) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, 'utf8');
    const { metas } = parseHeadTags(raw);
    const ogImage = metas.get('og:image') || '';
    const match = ogImage.match(/^https:\/\/laborethics\.org\/og\/([a-z0-9-]+\.png)$/);
    assert.ok(match, `${rel}: og:image "${ogImage}" must match https://laborethics.org/og/<name>.png`);

    const pngPath = join(PUBLIC_DIR, 'og', match[1]);
    assert.ok(existsSync(pngPath), `${rel}: og:image file public/og/${match[1]} does not exist`);
    checkPngDimensions(pngPath, 1200, 630);
  }
});

test('4. Every public HTML page has valid Schema.org JSON-LD and no forbidden voice claims', () => {
  for (const file of htmlFiles) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, 'utf8');
    const { jsonLdBlocks } = parseHeadTags(raw);

    assert.ok(jsonLdBlocks.length >= 1, `${rel}: missing <script type="application/ld+json"> in <head>`);
    for (const block of jsonLdBlocks) {
      assert.ok(!/(?:^|\s)src(?:\s*=|\s|$)/i.test(block.attrs),
        `${rel}: <script type="application/ld+json"> must not have a src attribute`);
      const parsed = JSON.parse(block.body);
      assert.equal(parsed['@context'], 'https://schema.org', `${rel}: JSON-LD @context must be https://schema.org`);
    }

    for (const [pattern, label] of FORBIDDEN_VOICE_PATTERNS) {
      assert.ok(!pattern.test(raw), `${rel}: contains forbidden voice claim (${label})`);
    }
  }
});

test('5. public/robots.txt, public/sitemap.xml, and public/llms.txt exist and cover all 9 canonical URLs', () => {
  const robotsPath = join(PUBLIC_DIR, 'robots.txt');
  const sitemapPath = join(PUBLIC_DIR, 'sitemap.xml');
  const llmsPath = join(PUBLIC_DIR, 'llms.txt');

  assert.ok(existsSync(robotsPath), 'missing public/robots.txt');
  assert.ok(existsSync(sitemapPath), 'missing public/sitemap.xml');
  assert.ok(existsSync(llmsPath), 'missing public/llms.txt');

  const robots = readFileSync(robotsPath, 'utf8');
  assert.match(robots, /^User-agent:\s*\*/m, 'robots.txt missing User-agent: *');
  assert.match(robots, /^Allow:\s*\//m, 'robots.txt missing Allow: /');
  assert.match(robots, /^Sitemap:\s*https:\/\/laborethics\.org\/sitemap\.xml$/m, 'robots.txt missing Sitemap');
  assert.ok(robots.includes('https://laborethics.org/llms.txt'), 'robots.txt missing llms.txt reference');

  const sitemap = readFileSync(sitemapPath, 'utf8');
  assert.match(sitemap, /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/, 'sitemap.xml invalid urlset');
  const urlEntries = [...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>\s*<\/url>/g)];
  assert.equal(urlEntries.length, EXPECTED_CANONICAL_URLS.length,
    `sitemap.xml expected ${EXPECTED_CANONICAL_URLS.length} <url> entries, got ${urlEntries.length}`);

  const today = new Date().toISOString().slice(0, 10);
  const sitemapLocs = new Set();
  for (const [, loc, lastmod] of urlEntries) {
    assert.ok(!Number.isNaN(Date.parse(lastmod)), `sitemap.xml invalid lastmod "${lastmod}" for ${loc}`);
    assert.ok(lastmod <= today, `sitemap.xml lastmod "${lastmod}" for ${loc} is in the future`);
    sitemapLocs.add(loc);
  }
  for (const url of EXPECTED_CANONICAL_URLS) {
    assert.ok(sitemapLocs.has(url), `sitemap.xml missing canonical URL ${url}`);
  }

  const llms = readFileSync(llmsPath, 'utf8');
  assert.match(llms, /^# Labor Ethics\b/m, 'llms.txt must start with "# Labor Ethics"');
  assert.match(llms, /^>\s+.+/m, 'llms.txt must include a blockquote summary');
  for (const url of EXPECTED_CANONICAL_URLS) {
    assert.ok(llms.includes(url), `llms.txt missing canonical URL ${url}`);
  }
  for (const [pattern, label] of FORBIDDEN_VOICE_PATTERNS) {
    assert.ok(!pattern.test(llms), `public/llms.txt contains forbidden voice claim (${label})`);
  }
});

if (failures.length) {
  console.error(`\n${failures.length} SEO metadata check(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} SEO metadata checks passed.`);
