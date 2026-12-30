/* Builds or verifies firebase.json from public/chapters.json.

   Phase 1 (no chapter URL uses https://<st>.laborethics.org/...):
     Emits the single-site hosting object so existing URLs (such as /ny/human-review-first/) keep
     working unchanged.

   Phase 2 (any chapter moves to https://<st>.laborethics.org/...):
     Emits a Firebase Hosting targets array:
       - target "hub" (laborethics.org): 301 redirects from /<st>/<slug> to https://<st>.laborethics.org/<slug>
       - target "<st>" (<st>.laborethics.org): 301s for /platform, /volunteer and /style-guide back to hub,
         302 "/" -> "/<firstSlug>/" unless public/<st>/index.html exists, and rewrites "/<slug>" -> "/<st>/<slug>/index.html".
     Every target receives the identical strict CSP and cache headers. Only the hub adds path rules:
     its landing page may be framed by other sites, and /drafts/ may load giscus.

   Both phases also emit the same firestore, storage and emulators blocks. The emulator ports are
   the ones public/app.js and tools/manage-submissions.mjs connect to (tests/test_chapters.mjs
   checks they agree). Without an "emulators.auth" entry the Firebase CLI does not start the
   Authentication emulator at all.

   The same HEADERS are also written to public/_headers, the file Netlify (and Cloudflare Pages)
   read from the publish directory, so a site served from another static host sends the identical
   strict CSP. Firebase Hosting is told to skip that file.

   Usage from repository root:
     node scripts/build_hosting_config.mjs --check             # default; exits 1 if firebase.json or public/_headers differs
     node scripts/build_hosting_config.mjs --write             # writes firebase.json and public/_headers
     node scripts/build_hosting_config.mjs --preview-multisite # prints Phase 2 multi-site JSON to stdout */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const chaptersSource = readFileSync(join(ROOT, 'public', 'chapters.js'), 'utf8');
const { checkChapterRegistry, TRUSTED_HUB_DOMAIN } = await import(
  `data:text/javascript;base64,${Buffer.from(chaptersSource).toString('base64')}`
);

const IGNORE = ['firebase.json', '_headers', '**/.*', '**/node_modules/**'];

// Firebase Hosting glob -> Netlify / Cloudflare Pages _headers path. Netlify paths only accept a
// trailing splat, so each glob is mapped explicitly; an unknown glob fails instead of drifting.
const NETLIFY_PATHS = {
  '**': '/*',
  '/': '/',
  '**/*.woff2': '/fonts/*',
  '/drafts/**': '/drafts/*',
  '/giscus/placard.css': '/giscus/placard.css'
};

export const BASELINE_CSP =
  "default-src 'self'; script-src 'self' https://www.gstatic.com; style-src 'self'; font-src 'self'; img-src 'self' blob:; connect-src 'self' https://www.gstatic.com https://*.googleapis.com https://*.firebaseio.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export const DRAFTS_GISCUS_CSP = BASELINE_CSP.replace(
  "; frame-ancestors 'none'",
  "; frame-src https://giscus.app; frame-ancestors 'none'"
);

/* The hub landing page is the only page other sites may show in an iframe. It has no form that
   sends anything, so there is nothing on it to trick a visitor into submitting. Every other page
   keeps frame-ancestors 'none'. X-Frame-Options stays DENY everywhere: it has no "allow" value,
   and browsers ignore it on a page whose policy names frame-ancestors. */
export const LANDING_CSP = BASELINE_CSP.replace("frame-ancestors 'none'", 'frame-ancestors *');

const BRIEF_DISCUSSIONS_PATH = join(ROOT, 'scripts', 'brief-discussions.json');

export function readConfiguredDiscussionProvider() {
  let text;
  try {
    text = readFileSync(BRIEF_DISCUSSIONS_PATH, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return 'none';
    throw new Error(`Unable to read scripts/brief-discussions.json: ${err.message}`);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON in scripts/brief-discussions.json: ${err.message}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('scripts/brief-discussions.json must be a JSON object.');
  }
  return raw.provider === 'giscus' ? 'giscus' : 'none';
}

const HEADERS = [
  {
    source: '**',
    headers: [
      {
        key: 'Content-Security-Policy',
        value: BASELINE_CSP
      },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()'
      }
    ]
  },
  {
    source: '**/*.woff2',
    headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
  }
];

// Hub only: a state chapter's "/" is a redirect or its own page, and stays unframeable.
const LANDING_HEADERS = [
  {
    source: '/',
    headers: [{ key: 'Content-Security-Policy', value: LANDING_CSP }]
  }
];

const GISCUS_HUB_HEADERS = [
  {
    source: '/drafts/**',
    headers: [{ key: 'Content-Security-Policy', value: DRAFTS_GISCUS_CSP }]
  },
  {
    source: '/giscus/placard.css',
    headers: [{ key: 'Access-Control-Allow-Origin', value: 'https://giscus.app' }]
  }
];

function headersForHub(discussionProvider) {
  const base = structuredClone([...HEADERS, ...LANDING_HEADERS]);
  if (discussionProvider === 'giscus') {
    return [...base, ...structuredClone(GISCUS_HUB_HEADERS)];
  }
  return base;
}

// The four shapes of "source" used above. An unknown shape fails instead of silently matching nothing.
function sourceMatches(source, pathname) {
  if (source === '**') return true;
  if (/^\*\*\/\*\.[a-z0-9]+$/.test(source)) return pathname.endsWith(source.slice(4));
  if (/^\/[^*]+\/\*\*$/.test(source)) return pathname.startsWith(source.slice(0, -2));
  if (!source.includes('*')) return pathname === source;
  throw new Error(`build_hosting_config: no matcher for header source "${source}"`);
}

/* The headers the hub must send for one URL path, as a Map of lower-case name -> value. Every
   matching rule applies in order and a later rule replaces an earlier header of the same name,
   so a /drafts/ page carries the drafts policy alone, never two policies at once.
   scripts/check_live_site.mjs compares a published site against this. */
export function expectedHeadersForPath(pathname, { discussionProvider = readConfiguredDiscussionProvider() } = {}) {
  const expected = new Map();
  for (const rule of headersForHub(discussionProvider)) {
    if (!sourceMatches(rule.source, pathname)) continue;
    for (const { key, value } of rule.headers) expected.set(key.toLowerCase(), value);
  }
  return expected;
}

const FIRESTORE = {
  rules: 'firebase/firestore.rules',
  indexes: 'firebase/firestore.indexes.json'
};

const STORAGE = {
  rules: 'firebase/storage.rules'
};

// Local Emulator Suite ports. Hosting avoids 5000 (taken by AirPlay Receiver on macOS) and
// 5050 / 5055 (the plain python3 previews in docs/DEVELOPERS.md).
const EMULATORS = {
  auth: { port: 9099 },
  firestore: { port: 8080 },
  storage: { port: 9199 },
  hosting: { port: 5060 },
  ui: { enabled: true, port: 4000 }
};

export function buildNetlifyHeaders({ discussionProvider = readConfiguredDiscussionProvider() } = {}) {
  const lines = [
    '# Generated by scripts/build_hosting_config.mjs from the same headers as firebase.json.',
    '# Do not edit by hand: run node scripts/build_hosting_config.mjs --write',
    '# Read by Netlify and Cloudflare Pages from the publish directory (public/).'
  ];
  for (const rule of headersForHub(discussionProvider)) {
    const path = NETLIFY_PATHS[rule.source];
    if (!path) throw new Error(`No _headers path mapping for Firebase Hosting glob "${rule.source}".`);
    lines.push('', path);
    for (const { key, value } of rule.headers) lines.push(`  ${key}: ${value}`);
  }
  return `${lines.join('\n')}\n`;
}

const SLUG_RE = /^[a-z0-9-]+$/;

function parseChapterSite(chapter, { forceMultisite }) {
  const st = chapter.region.slice(3).toLowerCase();
  const expectedHost = `${st}.${TRUSTED_HUB_DOMAIN}`;
  let usesSubdomain = false;
  const campaigns = [];

  for (const c of chapter.campaigns) {
    let slug;
    let isSubdomainUrl = false;
    if (c.url.startsWith('https://')) {
      const url = new URL(c.url);
      if (url.hostname !== expectedHost) {
        throw new Error(
          `Chapter ${chapter.region} campaign "${c.campaign}" has URL host "${url.hostname}"; expected "${expectedHost}".`
        );
      }
      slug = url.pathname.replace(/^\/+|\/+$/g, '');
      isSubdomainUrl = true;
      usesSubdomain = true;
    } else {
      const parts = c.url.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
      if (parts.length !== 2 || parts[0] !== st) {
        throw new Error(
          `Chapter ${chapter.region} campaign "${c.campaign}" root-relative URL "${c.url}" must look like "/${st}/<slug>/".`
        );
      }
      slug = parts[1];
    }

    if (!SLUG_RE.test(slug)) {
      throw new Error(
        `Chapter ${chapter.region} campaign "${c.campaign}" resolved invalid slug "${slug}" from "${c.url}".`
      );
    }
    campaigns.push({ slug, isSubdomainUrl });
  }

  return {
    st,
    expectedHost,
    enabled: usesSubdomain || forceMultisite,
    campaigns
  };
}

export function buildHostingConfig(registry, {
  forceMultisite = false,
  hasStateIndex = () => false,
  discussionProvider = readConfiguredDiscussionProvider()
} = {}) {
  const problems = checkChapterRegistry(registry);
  if (problems.length) {
    throw new Error(`Invalid chapter registry: ${problems.join('; ')}`);
  }

  const parsed = registry.chapters
    .filter((ch) => ch.status === 'active')
    .map((ch) => parseChapterSite(ch, { forceMultisite }));

  const subdomainChapters = parsed.filter((ch) => ch.enabled);
  const anySubdomainUrl = parsed.some((ch) => ch.campaigns.some((c) => c.isSubdomainUrl));

  if (!anySubdomainUrl && !forceMultisite) {
    return {
      hosting: {
        public: 'public',
        ignore: [...IGNORE],
        cleanUrls: true,
        trailingSlash: true,
        headers: headersForHub(discussionProvider)
      },
      firestore: { ...FIRESTORE },
      storage: { ...STORAGE },
      emulators: structuredClone(EMULATORS)
    };
  }

  const hubRedirects = [];
  for (const ch of subdomainChapters) {
    for (const c of ch.campaigns) {
      if (!c.isSubdomainUrl && !forceMultisite) continue;
      hubRedirects.push(
        { source: `/${ch.st}/${c.slug}`, destination: `https://${ch.expectedHost}/${c.slug}/`, type: 301 },
        { source: `/${ch.st}/${c.slug}/**`, destination: `https://${ch.expectedHost}/${c.slug}/`, type: 301 }
      );
    }
  }

  const hubTarget = {
    target: 'hub',
    public: 'public',
    ignore: [...IGNORE],
    cleanUrls: true,
    trailingSlash: true,
    ...(hubRedirects.length ? { redirects: hubRedirects } : {}),
    headers: headersForHub(discussionProvider)
  };

  const chapterTargets = subdomainChapters.map((ch) => {
    const stateIndexPresent = Boolean(hasStateIndex(ch.st));
    const hub = `https://${TRUSTED_HUB_DOMAIN}`;
    const redirects = [
      { source: '/drafts', destination: `${hub}/drafts/`, type: 301 },
      { source: '/drafts/**', destination: `${hub}/drafts/`, type: 301 },
      { source: '/platform', destination: `${hub}/platform/`, type: 301 },
      { source: '/platform/**', destination: `${hub}/platform/`, type: 301 },
      { source: '/volunteer', destination: `${hub}/volunteer/`, type: 301 },
      { source: '/volunteer/**', destination: `${hub}/volunteer/`, type: 301 },
      { source: '/style-guide', destination: `${hub}/style-guide/`, type: 301 },
      { source: '/style-guide/**', destination: `${hub}/style-guide/`, type: 301 }
    ];
    if (!stateIndexPresent) {
      redirects.push({ source: '/', destination: `/${ch.campaigns[0].slug}/`, type: 302 });
    }

    const rewrites = [];
    if (stateIndexPresent) {
      rewrites.push({ source: '/', destination: `/${ch.st}/index.html` });
    }
    for (const c of ch.campaigns) {
      rewrites.push(
        { source: `/${c.slug}`, destination: `/${ch.st}/${c.slug}/index.html` },
        { source: `/${c.slug}/**`, destination: `/${ch.st}/${c.slug}/index.html` }
      );
    }

    return {
      target: ch.st,
      public: 'public',
      ignore: [...IGNORE],
      cleanUrls: true,
      trailingSlash: true,
      redirects,
      rewrites,
      headers: structuredClone(HEADERS)
    };
  });

  return {
    hosting: [hubTarget, ...chapterTargets],
    firestore: { ...FIRESTORE },
    storage: { ...STORAGE },
    emulators: structuredClone(EMULATORS)
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = args[0] || '--check';
  if (args.length > 1 || !['--check', '--write', '--preview-multisite'].includes(flag)) {
    console.error('Usage: node scripts/build_hosting_config.mjs [--check | --write | --preview-multisite]');
    process.exit(1);
  }

  const registry = JSON.parse(readFileSync(join(ROOT, 'public', 'chapters.json'), 'utf8'));
  const hasStateIndex = (st) => existsSync(join(ROOT, 'public', st, 'index.html'));
  const firebasePath = join(ROOT, 'firebase.json');
  const headersPath = join(ROOT, 'public', '_headers');
  const expectedHeaders = buildNetlifyHeaders();

  if (flag === '--preview-multisite') {
    const preview = buildHostingConfig(registry, { forceMultisite: true, hasStateIndex });
    console.log(JSON.stringify(preview, null, 2));
    process.exit(0);
  }

  const expected = buildHostingConfig(registry, { hasStateIndex });
  const formatted = `${JSON.stringify(expected, null, 2)}\n`;

  if (flag === '--write') {
    writeFileSync(firebasePath, formatted, 'utf8');
    writeFileSync(headersPath, expectedHeaders, 'utf8');
    console.log('Wrote firebase.json and public/_headers from public/chapters.json.');
    process.exit(0);
  }

  const current = JSON.parse(readFileSync(firebasePath, 'utf8'));
  if (JSON.stringify(current) !== JSON.stringify(expected)) {
    console.error('firebase.json is out of sync with public/chapters.json. Run: node scripts/build_hosting_config.mjs --write');
    process.exit(1);
  }
  if (!existsSync(headersPath) || readFileSync(headersPath, 'utf8') !== expectedHeaders) {
    console.error('public/_headers is out of sync with firebase.json headers. Run: node scripts/build_hosting_config.mjs --write');
    process.exit(1);
  }
  console.log('firebase.json and public/_headers match public/chapters.json.');
}
