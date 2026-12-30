/* Progressive-enhancement navigation helpers:
   1. Carries ?region=US-XX across header and context-strip links to hub destinations
      (/drafts/, /drafts/<slug>/, /volunteer/, /platform/) when a state is selected or in URL.
   2. Dismisses the #site-directory popover when a link inside it is clicked so same-page
      hash jumps close the overlay cleanly.
   3. When another site shows this page in an iframe, opens links to other pages in the whole
      window. Only the landing page may be framed (scripts/build_hosting_config.mjs), so those
      links would otherwise show a blocked frame.
   Zero storage, zero cookies, pure DOM/URL logic. */

import { TRUSTED_HUB_DOMAIN } from './chapters.js';

export const VALID_NAV_REGION = /^US-[A-Z]{2}$/;
const HUB_REGION_PATH_RE = /\/(?:drafts(?:\/[^/]+)?|volunteer|platform)\/$/;

export function applyRegionToHref(rawHref, regionCode, baseUri = `https://${TRUSTED_HUB_DOMAIN}/`) {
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
  const isHubHost = url.origin === base.origin || url.hostname === TRUSTED_HUB_DOMAIN;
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

/* True when a link goes to a different page, false for same-page jumps and mailto: links. */
export function leavesPage(rawHref, pageUrl) {
  try {
    const page = new URL(pageUrl);
    const url = new URL(rawHref, page);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return url.origin !== page.origin || url.pathname !== page.pathname;
  } catch {
    return false;
  }
}

/* One listener on the document, so links added later (the ZIP lookup result) are covered too. */
function openFramedLinksInFullWindow() {
  if (typeof window === 'undefined' || window.top === window.self) return;
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (link && !link.target && leavesPage(link.getAttribute('href'), document.baseURI)) {
      link.target = '_top';
    }
  });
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

export function measureMasthead(header) {
  if (typeof document === 'undefined' || !header) return '';
  const inner = header.querySelector('.masthead-inner');
  const brand = inner?.querySelector('.masthead-brand');
  const nav = inner?.querySelector('.masthead-nav');
  if (!inner || !brand || !nav || inner.clientWidth === 0) return '';

  header.classList.add('is-measuring');
  const fits = () => {
    const gap = parseFloat(getComputedStyle(inner).columnGap || getComputedStyle(inner).gap) || 16;
    return brand.offsetWidth + gap + nav.offsetWidth <= inner.clientWidth;
  };

  let state = '';
  header.removeAttribute('data-nav-fit');
  if (!fits()) {
    state = 'compact-links';
    header.dataset.navFit = state;
    if (!fits()) {
      state = 'compact-all';
      header.dataset.navFit = state;
    }
  }

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => header.classList.remove('is-measuring'));
  } else {
    header.classList.remove('is-measuring');
  }
  return state;
}

export function syncMastheadLayouts(root = document) {
  if (typeof document === 'undefined' || !root) return;
  for (const header of root.querySelectorAll('.masthead')) {
    if (header.querySelector('.masthead-menu-btn')) {
      measureMasthead(header);
    }
  }
}

function initMastheadAutoFit(root = document) {
  if (typeof document === 'undefined') return;
  const headers = [...root.querySelectorAll('.masthead')].filter((h) => h.querySelector('.masthead-menu-btn'));
  if (!headers.length) return;

  for (const header of headers) {
    if (header.dataset.navManaged === '1') continue;
    header.dataset.navManaged = '1';

    let lastWidth = -1;
    const run = () => {
      lastWidth = header.clientWidth;
      measureMasthead(header);
    };

    run();
    let rafId = 0;
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        const w = header.clientWidth;
        if (Math.abs(w - lastWidth) < 0.5) return;
        lastWidth = w;
        if (typeof requestAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => measureMasthead(header));
        } else {
          measureMasthead(header);
        }
      });
      ro.observe(header);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', run);
    }
    document.fonts?.ready?.then(run).catch(() => {});
  }
}

function initNav() {
  if (typeof document === 'undefined') return;
  openFramedLinksInFullWindow();
  const setup = () => {
    syncNavRegionLinks();
    initMastheadAutoFit();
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
