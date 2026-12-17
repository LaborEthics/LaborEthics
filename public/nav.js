/* Progressive-enhancement navigation helpers:
   1. Carries ?region=US-XX across header and context-strip links to hub destinations
      (/drafts/, /drafts/<slug>/, /volunteer/, /platform/) when a state is selected or in URL.
   2. Dismisses the #site-directory popover when a link inside it is clicked so same-page
      hash jumps close the overlay cleanly.
   Zero storage, zero cookies, pure DOM/URL logic. */

export const VALID_NAV_REGION = /^US-[A-Z]{2}$/;
const HUB_REGION_PATH_RE = /\/(?:drafts(?:\/[^/]+)?|volunteer|platform)\/$/;

export function applyRegionToHref(rawHref, regionCode, baseUri = 'https://laborethics.org/') {
  if (typeof rawHref !== 'string') return rawHref;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#') || /^(?:mailto|tel|javascript):/i.test(trimmed)) {
    return rawHref;
  }

  let url;
  let base;
  try {
    base = new URL(baseUri);
    url = new URL(trimmed, base);
  } catch {
    return rawHref;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return rawHref;
  const isHubHost = url.origin === base.origin || url.hostname === 'laborethics.org';
  if (!isHubHost || !HUB_REGION_PATH_RE.test(url.pathname)) return rawHref;

  const clean = typeof regionCode === 'string' ? regionCode.trim().toUpperCase() : '';
  if (VALID_NAV_REGION.test(clean)) {
    url.searchParams.set('region', clean);
  } else {
    url.searchParams.delete('region');
  }

  if (/^(?:https?:)?\/\//i.test(trimmed)) {
    return url.href;
  }

  const hashIdx = trimmed.indexOf('#');
  const hashSuffix = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const queryIdx = beforeHash.indexOf('?');
  const relBase = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
  return `${relBase}${url.search}${hashSuffix}`;
}

export function syncNavRegionLinks(explicitRegion) {
  if (typeof document === 'undefined' || typeof location === 'undefined') return;
  let region = '';
  if (typeof explicitRegion === 'string') {
    const clean = explicitRegion.trim().toUpperCase();
    region = VALID_NAV_REGION.test(clean) ? clean : '';
  } else {
    const fromUrl = (new URLSearchParams(location.search).get('region') || '').trim().toUpperCase();
    if (VALID_NAV_REGION.test(fromUrl)) region = fromUrl;
  }

  for (const a of document.querySelectorAll('.masthead a[href], .context-strip a[href]')) {
    if (a.getAttribute('aria-current') === 'page') continue;
    const raw = a.getAttribute('href');
    const next = applyRegionToHref(raw, region, document.baseURI);
    if (next !== raw) a.setAttribute('href', next);
  }
}

function initNav() {
  if (typeof document === 'undefined') return;
  const setup = () => {
    syncNavRegionLinks();
    const dir = document.getElementById('site-directory');
    if (dir && !dir.dataset.navWired) {
      dir.dataset.navWired = '1';
      dir.addEventListener('click', (event) => {
        if (event.target.closest('a[href]')) {
          dir.hidePopover?.();
        }
      });
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => syncNavRegionLinks());
  }
}

initNav();
