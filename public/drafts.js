/* /drafts/ state filter & proposal ledger controller.

   Fetches ../catalog.json and ../coverage.json (gracefully handling 404 before sync) and
   writes one state line into each compiled ledger row for the selected ?region=US-XX state.
   The picker itself (ribbon, key, menu, reset) is the shared ./state-ribbon.js module.
   Strictly builds DOM with textContent and validated URLs — zero innerHTML. */

import { isAllowedChapterUrl } from './chapters.js';
import { checkCoveragePack } from './coverage.js';
import { createStateRibbon } from './state-ribbon.js';

const FALLBACK_TARGETING = {
  'honest-pay-ranges': {
    defaultEligibility: 'open',
    states: {
      'US-NY': {
        eligibility: 'excluded',
        reason: 'New York already requires base pay ranges under Labor Law § 194-b; candidate for a separate NY follow-on targeting wide spreads and equity disclosure.',
        sourceLabel: 'NYS Labor Law § 194-b',
        sourceUrl: 'https://www.nysenate.gov/legislation/laws/LAB/194-B'
      }
    }
  }
};

function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname ? parsed.href : '';
  } catch {
    return '';
  }
}

function resolveRelativeHref(url) {
  if (typeof url !== 'string' || !url) return '../';
  return url.startsWith('/') ? `..${url}` : url;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    node.setAttribute(k, String(v));
  }
  node.append(...children);
  return node;
}

function externalLink(label, rawUrl) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) return null;
  return el('a', { href: safe, target: '_blank', rel: 'noopener noreferrer' }, label);
}

async function fetchOptionalJson(path) {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function stateTargetingFor(item, fallbackSlug, regionCode) {
  const targeting = item?.targeting || FALLBACK_TARGETING[fallbackSlug];
  if (!targeting) return { eligibility: 'open', entry: null };
  const entry = targeting.states && Object.prototype.hasOwnProperty.call(targeting.states, regionCode)
    ? targeting.states[regionCode]
    : null;
  if (entry) return { eligibility: entry.eligibility || 'open', entry };
  if (targeting.defaultEligibility === 'listed_only') return { eligibility: 'excluded', entry: null };
  return { eligibility: 'open', entry: null };
}

/* What one proposal means for one state: a status, one sentence and at most one link.
   Wording matches the brief pages so a visitor reads the same thing in both places. */
function stateDetailFor({ regionCode, stateName, item, slug, stage, coverageRegion }) {
  const volunteerHref = `../volunteer/?region=${encodeURIComponent(regionCode)}`;

  const liveMatch = item?.rollout?.liveStates?.find((s) => s.region === regionCode)
    || (!item && slug === 'human-review-first' && coverageRegion?.status === 'active'
      ? { region: regionCode, url: coverageRegion.chapterUrl || '/ny/human-review-first/', sessionBadge: 'Active campaign' }
      : null);
  if (liveMatch && isAllowedChapterUrl(liveMatch.url)) {
    return {
      status: 'live',
      text: liveMatch.sessionBadge
        ? `An active campaign page is live (${liveMatch.sessionBadge}).`
        : 'An active campaign page is live.',
      link: el('a', { class: 'quiet-jump-link', href: resolveRelativeHref(liveMatch.url) }, `Open the ${stateName} campaign`)
    };
  }

  const verifyingMatch = item?.rollout?.verifyingStates?.find((s) => s.region === regionCode)
    || (!item && stage === 'ready' && coverageRegion?.status === 'forming'
      ? { region: regionCode }
      : null);
  if (verifyingMatch) {
    return {
      status: 'verifying',
      text: 'Local volunteers are verifying lawmaker contacts and state law before launch.',
      link: el('a', { class: 'quiet-jump-link', href: volunteerHref }, `Join the ${stateName} team`)
    };
  }

  const { eligibility, entry } = stateTargetingFor(item, slug, regionCode);
  if (eligibility === 'excluded') {
    const source = entry?.sourceUrl ? externalLink(entry.sourceLabel || 'Primary source', entry.sourceUrl) : null;
    if (source) source.className = 'quiet-jump-link';
    return {
      status: 'excluded',
      text: entry?.reason || "Not targeted under this brief's current scope.",
      link: source
    };
  }

  if (stage === 'ready') {
    return {
      status: 'open',
      text: 'Ready for a local team. The brief is verified and needs 1–3 local volunteers to check lawmakers and state law.',
      link: el('a', { class: 'quiet-jump-link', href: volunteerHref }, `Volunteer for ${stateName}`)
    };
  }
  if (stage === 'scoping') {
    return {
      status: 'open',
      text: 'Early scoping. Volunteers are gathering public examples before drafting proposals.',
      link: null
    };
  }
  return {
    status: 'open',
    text: 'Open for research. Volunteers are checking local examples and the open questions.',
    link: null
  };
}

function renderRowStateLine(row, context) {
  const line = row.querySelector('[data-state-line]');
  if (!line) return;

  if (!context.regionCode) {
    line.hidden = true;
    line.removeAttribute('data-status');
    line.replaceChildren();
    return;
  }

  const detail = stateDetailFor(context);
  line.dataset.status = detail.status;
  line.replaceChildren(
    el('strong', {}, `${context.stateName} (${context.regionCode}):`),
    ` ${detail.text}`
  );
  if (detail.link) line.append(' ', detail.link);
  line.hidden = false;
}

/* Carry the chosen state into each brief link so the brief page opens on the same state. */
function syncDossierLinks(row, regionCode) {
  for (const link of row.querySelectorAll('a[data-dossier-link]')) {
    const base = link.getAttribute('href').split('?')[0];
    link.setAttribute('href', regionCode ? `${base}?region=${encodeURIComponent(regionCode)}` : base);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const select = document.getElementById('drafts-state-filter');
  const summaryEl = document.getElementById('drafts-filter-summary');
  const receiptLink = document.querySelector('a[data-receipt-link]');
  const rows = [...document.querySelectorAll('.ledger-row[data-campaign-slug]')];
  if (!select || !rows.length) return;

  const state = {
    catalogBySlug: new Map(),
    coverageByCode: new Map()
  };

  function rowContext(row, regionCode, stateName) {
    const slug = row.dataset.campaignSlug || '';
    const item = state.catalogBySlug.get(slug) || null;
    return {
      regionCode,
      stateName,
      item,
      slug,
      stage: item?.stage || row.dataset.campaignStage || 'draft',
      coverageRegion: state.coverageByCode.get(regionCode) || null
    };
  }

  function rowStatus(row, regionCode) {
    return stateDetailFor(rowContext(row, regionCode, regionCode)).status;
  }

  function aggregateStatus(regionCode) {
    let hasLive = false;
    let hasVerifying = false;
    let excludedCount = 0;
    for (const row of rows) {
      const status = rowStatus(row, regionCode);
      if (status === 'live') hasLive = true;
      else if (status === 'verifying') hasVerifying = true;
      else if (status === 'excluded') excludedCount += 1;
    }
    if (hasLive) return 'live';
    if (hasVerifying) return 'verifying';
    if (excludedCount === rows.length) return 'excluded';
    if (excludedCount > 0) return 'partial';
    return 'open';
  }

  function summarizeRegion(regionCode) {
    const counts = { live: 0, verifying: 0, excluded: 0, open: 0 };
    for (const row of rows) counts[rowStatus(row, regionCode)] += 1;
    const parts = [];
    if (counts.live) parts.push(`${counts.live} live campaign${counts.live === 1 ? '' : 's'}`);
    if (counts.verifying) parts.push(`${counts.verifying} verifying`);
    if (counts.excluded) parts.push(`${counts.excluded} existing state law`);
    if (counts.open) parts.push(`${counts.open} open`);
    return parts.join(', ');
  }

  function applyRegion(regionCode) {
    const stateName = regionCode ? ribbon.nameOf(regionCode) : '';
    for (const row of rows) {
      renderRowStateLine(row, rowContext(row, regionCode, stateName));
      syncDossierLinks(row, regionCode);
    }
    if (receiptLink) {
      const safeHref = safeHttpsUrl(receiptLink.getAttribute('href'));
      if (safeHref) {
        const url = new URL(safeHref);
        if (stateName) url.searchParams.set('jurisdiction', stateName);
        else url.searchParams.delete('jurisdiction');
        receiptLink.setAttribute('href', url.href);
      }
    }
    if (!summaryEl) return;
    summaryEl.textContent = regionCode
      ? `Filtered for ${stateName} (${regionCode}): ${summarizeRegion(regionCode)}.`
      : `Showing all ${rows.length} proposals across 50 U.S. states and D.C. Select a state to check local status.`;
  }

  const ribbon = createStateRibbon({
    ribbonEl: document.getElementById('drafts-state-ribbon'),
    legendEl: document.getElementById('drafts-state-legend'),
    selectEl: select,
    resetBtn: document.getElementById('drafts-reset-state-btn'),
    statusFor: aggregateStatus,
    describe: (code) => summarizeRegion(code),
    nameFor: (code) => state.coverageByCode.get(code)?.name || '',
    onChange: applyRegion
  });

  ribbon.render();
  ribbon.select(ribbon.initialFromUrl(), { updateUrl: false });

  const [catalog, coverage] = await Promise.all([
    fetchOptionalJson('../catalog.json'),
    fetchOptionalJson('../coverage.json')
  ]);

  if (catalog && catalog.schemaVersion === 1 && Array.isArray(catalog.items)) {
    for (const item of catalog.items) {
      if (item && typeof item.slug === 'string') {
        state.catalogBySlug.set(item.slug, item);
      }
    }
  }

  if (coverage && checkCoveragePack(coverage).length === 0) {
    for (const region of coverage.regions) {
      state.coverageByCode.set(region.code, region);
    }
  }

  ribbon.render();
  ribbon.select(ribbon.selectedCode, { updateUrl: false });
});
