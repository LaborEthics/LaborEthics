/* Chapter registry + US ZIP-prefix routing. Pure ES module: no DOM, no network.

   Used by:
     - public/hub.js (the hub's "find your state" lookup)
     - public/app.js (campaign pages: tell out-of-state visitors where to go)
     - tests/test_chapters.mjs

   Two separate facts live here:
     1. Which US state a ZIP code most likely belongs to (the first three digits). Some ZIP codes
        near state lines are imperfect matches, so callers must say "looks like", never "is".
     2. How to check public/chapters.json, the list of verified state chapters.

   TRUSTED_HUB_DOMAIN is the one setting a fork changes: the domain of the hub that runs the
   "find your state" lookup. The hub and its chapter subdomains are the only absolute URLs the
   registry and hub links accept. scripts/build_hosting_config.mjs reads the same value.

   The routing table never decides who a visitor's lawmakers are. That stays with each chapter's
   own verified region pack. See docs/CHAPTERS.md. */

export const CHAPTER_SCHEMA_VERSION = 1;
export const POSTAL_CODE_REGEX = /^\d{5}$/;

const MAX_PROBLEMS = 25;
const UNSAFE_MARKUP = /<[a-z!/?]|javascript:/i;
const REGION_REGEX = /^US-[A-Z]{2}$/;
const CAMPAIGN_REGEX = /^[a-z][a-z0-9-]{0,31}$/;
const ROOT_RELATIVE_PATH = /^\/(?!\/)[A-Za-z0-9\-._~/]*$/;
const STATUSES = new Set(['active']);
const OPERATORS = new Set(['official', 'chapter']);
/* The official hub. An independent fork sets its own domain here (see docs/FORKING.md): lowercase
   ASCII, with punycode (xn--...) for a non-ASCII domain. tests/test_chapters.mjs checks the format. */
export const TRUSTED_HUB_DOMAIN = 'laborethics.org';
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALLOWED_HOST = new RegExp(`^(?:[a-z0-9-]+\\.)?${escapeRegExp(TRUSTED_HUB_DOMAIN)}$`);
const DEFAULT_HUB_ORIGIN = `https://${TRUSTED_HUB_DOMAIN}/`;

/* USPS code -> display name and kind. 'MIL' and 'PACIFIC' are not regions with legislatures. */
const PLACES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina',
  ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas',
  UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia',
  WI: 'Wisconsin', WY: 'Wyoming'
};
/* Names are written to read cleanly after "for" or before "·" (no leading articles). */
const OTHER_PLACES = {
  DC: { name: 'Washington, D.C.', kind: 'district' },
  PR: { name: 'Puerto Rico', kind: 'territory' },
  VI: { name: 'U.S. Virgin Islands', kind: 'territory' },
  AS: { name: 'American Samoa', kind: 'territory' },
  PACIFIC: { name: 'U.S. Pacific territories', kind: 'territory' },
  MIL: { name: 'military mail (APO/FPO)', kind: 'military' }
};

/* [first prefix, last prefix, code], inclusive, following the USPS three-digit ZIP prefix blocks.
   Ranges are kept contiguous inside each state on purpose: a few unused prefixes inside a block map
   to that block's state (harmless, since no real ZIP uses them) rather than risk rejecting a real
   ZIP code. Prefixes 000-004 and the gaps between state blocks (such as 715 or 886-888) return null. */
const PREFIX_RANGES = [
  [5, 5, 'NY'], [6, 7, 'PR'], [8, 8, 'VI'], [9, 9, 'PR'],
  [10, 27, 'MA'], [28, 29, 'RI'], [30, 38, 'NH'], [39, 49, 'ME'],
  [50, 54, 'VT'], [55, 55, 'MA'], [56, 59, 'VT'], [60, 69, 'CT'],
  [70, 89, 'NJ'], [90, 99, 'MIL'],
  [100, 149, 'NY'], [150, 196, 'PA'], [197, 199, 'DE'],
  [200, 200, 'DC'], [201, 201, 'VA'], [202, 205, 'DC'], [206, 219, 'MD'],
  [220, 246, 'VA'], [247, 268, 'WV'], [270, 289, 'NC'], [290, 299, 'SC'],
  [300, 319, 'GA'], [320, 339, 'FL'], [340, 340, 'MIL'], [341, 349, 'FL'],
  [350, 369, 'AL'], [370, 385, 'TN'], [386, 397, 'MS'], [398, 399, 'GA'],
  [400, 427, 'KY'], [430, 459, 'OH'], [460, 479, 'IN'], [480, 499, 'MI'],
  [500, 528, 'IA'], [530, 549, 'WI'], [550, 567, 'MN'], [569, 569, 'DC'],
  [570, 577, 'SD'], [580, 588, 'ND'], [590, 599, 'MT'],
  [600, 629, 'IL'], [630, 658, 'MO'], [660, 679, 'KS'], [680, 693, 'NE'],
  [700, 714, 'LA'], [716, 729, 'AR'], [730, 732, 'OK'], [733, 733, 'TX'], [734, 749, 'OK'],
  [750, 799, 'TX'], [800, 816, 'CO'], [820, 831, 'WY'], [832, 838, 'ID'],
  [840, 847, 'UT'], [850, 865, 'AZ'], [870, 884, 'NM'], [885, 885, 'TX'], [889, 898, 'NV'],
  [900, 961, 'CA'], [962, 966, 'MIL'], [967, 968, 'HI'], [969, 969, 'PACIFIC'],
  [970, 979, 'OR'], [980, 994, 'WA'], [995, 999, 'AK']
];

/* Single ZIP codes that sit in another state's prefix. */
const EXACT_OVERRIDES = {
  '06390': 'NY', // Fishers Island, NY (060-069 is otherwise Connecticut)
  '96799': 'AS' // Pago Pago, American Samoa (967 is otherwise Hawaii)
};

const describe = (code) => {
  if (PLACES[code]) return { code, region: `US-${code}`, name: PLACES[code], kind: 'state' };
  const other = OTHER_PLACES[code];
  if (!other) return null;
  const hasRegion = other.kind === 'district' || (other.kind === 'territory' && code !== 'PACIFIC');
  return { code, region: hasRegion ? `US-${code}` : null, name: other.name, kind: other.kind };
};

/* Returns { code, region, name, kind } for a five-digit US ZIP code, or null when the input is not
   five digits or the prefix is unassigned. kind is 'state', 'district', 'territory' or 'military'. */
export function placeForPostalCode(value) {
  const zip = String(value ?? '').trim();
  if (!POSTAL_CODE_REGEX.test(zip)) return null;
  if (EXACT_OVERRIDES[zip]) return describe(EXACT_OVERRIDES[zip]);
  const prefix = Number(zip.slice(0, 3));
  for (const [lo, hi, code] of PREFIX_RANGES) {
    if (prefix >= lo && prefix <= hi) return describe(code);
  }
  return null;
}

/* True for root-relative paths ("/ny/human-review-first/") and https:// URLs on TRUSTED_HUB_DOMAIN
   or one of its subdomains. Anything else is refused so the registry cannot send visitors off-platform. */
export function isAllowedChapterUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  if (ROOT_RELATIVE_PATH.test(value)) return !value.includes('..');
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'https:'
    && !url.username && !url.password && !url.port
    && ALLOWED_HOST.test(url.hostname);
}

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0;

/* Returns an array of problem descriptions. An empty list means the registry is safe to use. */
export function checkChapterRegistry(registry) {
  const problems = [];
  const add = (m) => {
    if (problems.length < MAX_PROBLEMS) problems.push(m);
  };
  const plain = (v, where) => {
    if (!isText(v)) add(`${where} is missing or empty`);
    else if (UNSAFE_MARKUP.test(v)) add(`${where} contains HTML markup or javascript: links`);
  };

  if (!isRecord(registry)) return ['The chapter registry is not an object.'];
  if (registry.schemaVersion !== CHAPTER_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(registry.schemaVersion)}; expected ${CHAPTER_SCHEMA_VERSION}.`];
  }
  if (!isAllowedChapterUrl(registry.hub) || !/^https:/.test(registry.hub)) {
    add(`hub must be an https:// URL on ${TRUSTED_HUB_DOMAIN}`);
  }
  if (!Array.isArray(registry.chapters)) {
    add('chapters must be an array');
    return problems;
  }

  const seen = new Set();
  registry.chapters.forEach((chapter, i) => {
    const at = `chapters[${i}]`;
    if (!isRecord(chapter)) {
      add(`${at} is not an object`);
      return;
    }
    if (typeof chapter.region !== 'string' || !REGION_REGEX.test(chapter.region)) {
      add(`${at}.region must look like US-XX`);
    } else {
      const code = chapter.region.slice(3);
      if (!PLACES[code] && !OTHER_PLACES[code]) add(`${at}.region ${chapter.region} is not a US state, D.C. or territory`);
      if (seen.has(chapter.region)) add(`${at}.region ${chapter.region} is listed twice`);
      seen.add(chapter.region);
    }
    plain(chapter.name, `${at}.name`);
    if (!STATUSES.has(chapter.status)) add(`${at}.status must be "active"`);
    if (!OPERATORS.has(chapter.operator)) add(`${at}.operator must be "official" or "chapter"`);
    if (!Array.isArray(chapter.campaigns) || chapter.campaigns.length === 0) {
      add(`${at}.campaigns must be a non-empty array`);
      return;
    }
    chapter.campaigns.forEach((c, j) => {
      const cat = `${at}.campaigns[${j}]`;
      if (!isRecord(c)) {
        add(`${cat} is not an object`);
        return;
      }
      if (typeof c.campaign !== 'string' || !CAMPAIGN_REGEX.test(c.campaign)) add(`${cat}.campaign has an invalid name`);
      plain(c.title, `${cat}.title`);
      if (!isAllowedChapterUrl(c.url)) add(`${cat}.url must be a root-relative path or an https:// ${TRUSTED_HUB_DOMAIN} URL`);
    });
  });
  return problems;
}

/* The active chapter serving a region code such as "US-CA", or null. */
export function chapterForRegion(registry, region) {
  if (!region || !isRecord(registry) || !Array.isArray(registry.chapters)) return null;
  return registry.chapters.find((c) => c?.region === region && c.status === 'active') || null;
}

/* The "find your state" lookup on the page's hub, pre-filled with a ZIP code, or null when the page
   names no trusted hub (see resolveHubLinkHref). Campaign pages call this for out-of-region visitors. */
export function hubLookupUrl(hubMetaContent, zip, baseUri) {
  const hub = resolveHubLinkHref(hubMetaContent, '', baseUri);
  if (!hub) return null;
  const url = new URL(hub);
  if (POSTAL_CODE_REGEX.test(String(zip ?? ''))) url.searchParams.set('zip', zip);
  url.hash = 'find-your-state';
  return url.href;
}

/* The href for a nav link marked data-hub-link: the resolved hub link, or the link's own static
   href when the page names no trusted hub. Never returns null. */
export function upgradeHubLinkHref(currentHref, hubMetaContent, subpath, baseUri) {
  return resolveHubLinkHref(hubMetaContent, subpath, baseUri) ?? currentHref;
}

/* The US place a postal code most likely belongs to, for a page in region pageRegion ("US-NY").
   The ZIP-prefix table only knows the US, so pages anywhere else get null. */
export function usPlaceForPage(pageRegion, value) {
  return /^US-/.test(String(pageRegion ?? '')) ? placeForPostalCode(value) : null;
}

const FIREBASE_CONFIG_ERROR =
  'Invalid <meta name="firebase-config">: must be a same-origin .js or .mjs path without query or hash.';

/* Resolves an optional <meta name="firebase-config"> module path for federated Firebase custody.
   When explicit is true, allowHostingInitFallback is ALWAYS false so a chapter page never silently
   falls back to /__/firebase/init.json on a centrally hosted multi-site project. */
export function resolveFirebaseConfigSpec(metaContent, baseUri, defaultModuleUrl) {
  const raw = typeof metaContent === 'string' ? metaContent.trim() : '';
  if (!raw) {
    return { explicit: false, moduleUrl: defaultModuleUrl, allowHostingInitFallback: true, error: null };
  }
  if (raw.startsWith('//')) {
    return { explicit: true, moduleUrl: null, allowHostingInitFallback: false, error: FIREBASE_CONFIG_ERROR };
  }
  let base;
  let url;
  try {
    base = new URL(baseUri);
    url = new URL(raw, base);
  } catch {
    return { explicit: true, moduleUrl: null, allowHostingInitFallback: false, error: FIREBASE_CONFIG_ERROR };
  }
  const sameOrigin = base.protocol === 'file:'
    ? url.protocol === 'file:'
    : (base.protocol === 'http:' || base.protocol === 'https:') && url.origin === base.origin;
  if (!sameOrigin || url.search || url.hash || !/\.(?:m?js)$/.test(url.pathname)) {
    return { explicit: true, moduleUrl: null, allowHostingInitFallback: false, error: FIREBASE_CONFIG_ERROR };
  }
  return { explicit: true, moduleUrl: url.href, allowHostingInitFallback: false, error: null };
}

/* Resolves <meta name="hub-url"> plus an optional clean relative subpath (such as "platform/")
   against baseUri. The hub must be on the page's own site or on TRUSTED_HUB_DOMAIN. Returns null
   when the meta is missing, unparseable or untrusted: the caller then shows no hub link at all,
   so a page never sends visitors to a hub it did not name. */
export function resolveHubLinkHref(hubMetaContent, subpath, baseUri) {
  const rawHub = typeof hubMetaContent === 'string' ? hubMetaContent.trim() : '';
  let base = null;
  let hubUrl = null;
  try {
    base = new URL(baseUri);
    if (rawHub) hubUrl = new URL(rawHub, base);
  } catch {
    hubUrl = null;
  }
  const sameOrigin = Boolean(
    hubUrl && base && (base.protocol === 'file:' ? hubUrl.protocol === 'file:' : hubUrl.origin === base.origin)
  );
  if (!hubUrl || (!sameOrigin && !isAllowedChapterUrl(hubUrl.href))) return null;
  hubUrl.search = '';
  hubUrl.hash = '';
  if (!hubUrl.pathname.endsWith('/')) hubUrl.pathname += '/';

  const rel = typeof subpath === 'string' ? subpath.trim() : '';
  const safeRel = rel && !rel.startsWith('/') && !rel.includes(':') && !rel.includes('..') ? rel : '';
  return safeRel ? new URL(safeRel, hubUrl).href : hubUrl.href;
}
