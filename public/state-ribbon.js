/* Shared state ribbon controller for /drafts/ and /drafts/<slug>/.

   One picker, two renderings of the same choice: a toolbar of region buttons (26x2 on wide
   screens) and a native <select> (small screens and the starting point for the region list).
   The page supplies the status of each region; this module owns the buttons, the status key,
   the roving tabindex, the ?region= URL parameter and the "all states" reset button.

   Region codes and names are read from the <select> the page already contains, so nothing
   here names a region, a campaign or a brand. DOM is built with textContent only. */

import { syncNavRegionLinks } from './nav.js';

export const STATE_STATUS_ORDER = ['live', 'verifying', 'open', 'partial', 'excluded'];

/* One wording for each status, used by the key, the button labels and the select menu. */
export const STATE_STATUS_LABELS = {
  live: 'Live campaign',
  verifying: 'Verifying',
  open: 'Open',
  partial: 'Existing law covers some proposals',
  excluded: 'Existing state law'
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    node.setAttribute(k, String(v));
  }
  node.append(...children);
  return node;
}

/* Every status has its own shape, so the key never depends on colour alone. */
export function makeStateMark(status) {
  const glyph = status === 'excluded' || status === 'partial' ? '§' : '';
  return el('span', { class: 'state-mark', 'data-status': status, 'aria-hidden': 'true' }, glyph);
}

/* "US-NY" -> "NY". Codes without a subdivision are used whole. */
export function regionAbbr(code) {
  return code.includes('-') ? code.split('-')[1] : code;
}

export function normalizeRegionCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

/* The region list is whatever the page's <select> offers, sorted by abbreviation so the
   ribbon reads alphabetically across its rows. */
export function regionsFromSelect(select) {
  return [...select.options]
    .filter((option) => option.value)
    .map((option) => {
      const code = normalizeRegionCode(option.value);
      const name = option.textContent.replace(/\s*\([A-Z0-9]{1,3}\)(?:\s+—.*)?\s*$/, '').trim();
      return { code, abbr: regionAbbr(code), name };
    })
    .sort((a, b) => a.abbr.localeCompare(b.abbr));
}

/**
 * Wire a ribbon, its status key, its <select> twin and an optional reset button.
 *
 * @param {object} options
 * @param {HTMLElement|null} options.ribbonEl  role="toolbar" container; may be absent.
 * @param {HTMLElement|null} options.legendEl  <ul> for the status key; may be absent.
 * @param {HTMLSelectElement} options.selectEl Required. Its options define the regions.
 * @param {HTMLElement|null} options.resetBtn  Shown only while a region is chosen.
 * @param {(code: string) => string} options.statusFor One of STATE_STATUS_ORDER.
 * @param {(code: string, name: string) => string} [options.describe] Detail for the button's
 *        accessible name. Defaults to the status label.
 * @param {(code: string) => string} [options.nameFor] Display name override.
 * @param {(code: string) => void} [options.onChange] Called after every selection change.
 * @param {string|null} [options.urlParam='region'] Query parameter kept in step, or null.
 */
export function createStateRibbon({
  ribbonEl = null,
  legendEl = null,
  selectEl,
  resetBtn = null,
  statusFor,
  describe = null,
  nameFor = null,
  onChange = null,
  urlParam = 'region'
}) {
  if (!selectEl || typeof statusFor !== 'function') {
    throw new TypeError('createStateRibbon needs a <select> element and a statusFor function.');
  }

  const regions = regionsFromSelect(selectEl);
  const baseNames = new Map(regions.map((region) => [region.code, region.name]));
  const state = { selectedCode: '', focusCode: '' };

  function nameOf(code) {
    const override = nameFor ? nameFor(code) : '';
    return override || baseNames.get(code) || code;
  }

  function isKnown(code) {
    return baseNames.has(code);
  }

  function buttons() {
    return ribbonEl ? [...ribbonEl.querySelectorAll('.state-ribbon-btn')] : [];
  }

  function ribbonIsShown() {
    return Boolean(ribbonEl) && getComputedStyle(ribbonEl).display !== 'none';
  }

  /* The ribbon is one Tab stop: only the chosen (or last focused, or first) button is tabbable. */
  function syncControls() {
    const tabCode = state.focusCode || state.selectedCode || (regions[0]?.code || '');
    for (const btn of buttons()) {
      btn.setAttribute('aria-pressed', String(btn.dataset.region === state.selectedCode));
      btn.tabIndex = btn.dataset.region === tabCode ? 0 : -1;
    }
    if (selectEl.value !== state.selectedCode) selectEl.value = state.selectedCode;
    if (resetBtn) resetBtn.hidden = !state.selectedCode;
  }

  function moveFocus(fromBtn, key) {
    const all = buttons();
    const index = all.indexOf(fromBtn);
    if (index === -1 || !ribbonEl) return false;
    const columns = getComputedStyle(ribbonEl).gridTemplateColumns.split(' ').length || 26;
    let next = index;
    if (key === 'ArrowRight') next = index + 1;
    else if (key === 'ArrowLeft') next = index - 1;
    else if (key === 'ArrowDown') next = index + columns;
    else if (key === 'ArrowUp') next = index - columns;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = all.length - 1;
    else return false;
    if (next < 0 || next >= all.length) return true;
    state.focusCode = all[next].dataset.region || '';
    syncControls();
    all[next].focus();
    return true;
  }

  function select(code, { updateUrl = true, notify = true } = {}) {
    const normalized = normalizeRegionCode(code);
    const valid = isKnown(normalized) ? normalized : '';
    state.selectedCode = valid;
    if (valid) state.focusCode = valid;

    if (updateUrl && urlParam) {
      const url = new URL(location.href);
      if (valid) url.searchParams.set(urlParam, valid);
      else url.searchParams.delete(urlParam);
      history.replaceState(null, '', url);
    }

    syncControls();
    syncNavRegionLinks(valid);
    if (notify && onChange) onChange(valid);
    return valid;
  }

  /* Rebuild buttons, key and menu labels. Call again whenever the statuses may have changed. */
  function render() {
    const present = new Set(['open']);
    const active = document.activeElement;
    const focusWasInside = Boolean(ribbonEl && active && ribbonEl.contains(active));
    const focusedRegion = focusWasInside
      ? (active.dataset?.region || state.focusCode || '')
      : '';

    if (ribbonEl) {
      ribbonEl.replaceChildren();
      for (const { code, abbr } of regions) {
        const name = nameOf(code);
        const status = statusFor(code);
        present.add(status);
        const detail = describe ? describe(code, name) : (STATE_STATUS_LABELS[status] || status);
        const btn = el(
          'button',
          {
            type: 'button',
            class: 'state-ribbon-btn',
            'data-region': code,
            'data-status': status,
            title: name,
            'aria-label': `${name}: ${detail}`
          },
          el('span', {}, abbr),
          makeStateMark(status)
        );
        btn.addEventListener('click', () => {
          state.focusCode = code;
          select(state.selectedCode === code ? '' : code);
        });
        btn.addEventListener('focus', () => {
          if (state.focusCode === code) return;
          state.focusCode = code;
          syncControls();
        });
        btn.addEventListener('keydown', (event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          if (moveFocus(btn, event.key)) event.preventDefault();
        });
        ribbonEl.append(btn);
      }
      // An odd count leaves one empty cell; fill it so the grid keeps its outline.
      if (regions.length % 2 === 1) {
        ribbonEl.append(el('span', { class: 'state-ribbon-blank', 'aria-hidden': 'true' }));
      }
    } else {
      for (const { code } of regions) present.add(statusFor(code));
    }

    if (legendEl) {
      legendEl.replaceChildren();
      for (const key of STATE_STATUS_ORDER) {
        if (!present.has(key)) continue;
        legendEl.append(el('li', {}, makeStateMark(key), STATE_STATUS_LABELS[key]));
      }
    }

    for (const option of selectEl.options) {
      if (!option.value) continue;
      const code = normalizeRegionCode(option.value);
      const status = statusFor(code);
      const base = `${nameOf(code)} (${regionAbbr(code)})`;
      option.textContent = status === 'open' ? base : `${base} — ${STATE_STATUS_LABELS[status] || status}`;
    }

    syncControls();
    if (focusWasInside && focusedRegion) {
      const target = buttons().find((btn) => btn.dataset.region === focusedRegion);
      if (target) target.focus();
    }
  }

  /* Hand focus back to whichever picker is on screen. */
  function focusPicker() {
    const target = ribbonIsShown() ? ribbonEl.querySelector('[tabindex="0"]') : selectEl;
    if (target) target.focus();
  }

  selectEl.addEventListener('change', () => {
    select(selectEl.value);
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      select('');
      focusPicker();
    });
  }

  function initialFromUrl() {
    if (!urlParam) return '';
    const raw = normalizeRegionCode(new URLSearchParams(location.search).get(urlParam) || '');
    return isKnown(raw) ? raw : '';
  }

  return {
    regions,
    nameOf,
    render,
    select,
    focusPicker,
    initialFromUrl,
    get selectedCode() {
      return state.selectedCode;
    }
  };
}
