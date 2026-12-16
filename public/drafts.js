/* /drafts/ state eligibility filter & catalog status controller.

   Fetches ../catalog.json and ../coverage.json (gracefully handling 404 before sync) and
   updates [data-state-banner] on each campaign card for the selected ?region=US-XX state.
   Strictly builds DOM with textContent and validated URLs — zero innerHTML. */

import { isAllowedChapterUrl } from './chapters.js';
import { checkCoveragePack } from './coverage.js';

const DEFAULT_REPOS = {
  discussions: 'https://github.com/laborethics/campaigns/discussions',
  launchIssue: 'https://github.com/laborethics/campaigns/issues/new?template=03-launch-in-my-state.yml',
  receiptIssue: 'https://github.com/laborethics/campaigns/issues/new?template=01-share-receipt.yml'
};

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

function appendLinkRow(container, links) {
  const valid = links.filter(Boolean);
  if (!valid.length) return;
  const row = el('div', { class: 'pipeline-state-links' });
  valid.forEach((linkNode, idx) => {
    if (idx > 0) row.append(' · ');
    row.append(linkNode);
  });
  container.append(row);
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

function renderCardBanner(card, { regionCode, stateName, item, coverageRegion }) {
  const banner = card.querySelector('[data-state-banner]');
  if (!banner) return;

  if (!regionCode) {
    banner.hidden = true;
    banner.removeAttribute('data-state');
    banner.replaceChildren();
    return;
  }

  const slug = card.dataset.campaignSlug || '';
  const stage = item?.stage || card.dataset.campaignStage || 'draft';
  const community = item?.community || {};
  const volunteerHref = `../volunteer/?region=${encodeURIComponent(regionCode)}`;

  const liveMatch = item?.rollout?.liveStates?.find((s) => s.region === regionCode)
    || (!item && slug === 'human-review-first' && coverageRegion?.status === 'active'
      ? { region: regionCode, url: coverageRegion.chapterUrl || '/ny/human-review-first/', sessionBadge: 'Active campaign' }
      : null);

  if (liveMatch && isAllowedChapterUrl(liveMatch.url)) {
    banner.dataset.state = 'live';
    banner.replaceChildren(
      el('strong', {}, `Live in ${stateName}`),
      el('p', {}, liveMatch.sessionBadge
        ? `An active ${stateName} campaign page is live (${liveMatch.sessionBadge}).`
        : `An active ${stateName} campaign page is live.`)
    );
    appendLinkRow(banner, [
      el('a', { href: resolveRelativeHref(liveMatch.url) }, `Open ${stateName} Campaign`)
    ]);
    banner.hidden = false;
    return;
  }

  const verifyingMatch = item?.rollout?.verifyingStates?.find((s) => s.region === regionCode)
    || (!item && stage === 'ready' && coverageRegion?.status === 'forming'
      ? { region: regionCode }
      : null);

  if (verifyingMatch) {
    banner.dataset.state = 'verifying';
    banner.replaceChildren(
      el('strong', {}, `Verifying in ${stateName}`),
      el('p', {}, `Local volunteers are forming a ${stateName} team and verifying lawmaker contacts and state statutes before launch.`)
    );
    appendLinkRow(banner, [
      el('a', { href: volunteerHref }, `Join the ${stateName} team`)
    ]);
    banner.hidden = false;
    return;
  }

  const { eligibility, entry } = stateTargetingFor(item, slug, regionCode);
  if (eligibility === 'excluded') {
    banner.dataset.state = 'excluded';
    const reasonText = entry?.reason || `Not targeted in ${stateName} under this brief's current scope.`;
    banner.replaceChildren(
      el('strong', {}, `Not Targeted in ${stateName}`),
      el('p', {}, reasonText)
    );
    const srcLink = entry?.sourceUrl ? externalLink(entry.sourceLabel || 'Primary source', entry.sourceUrl) : null;
    if (srcLink) appendLinkRow(banner, [srcLink]);
    banner.hidden = false;
    return;
  }

  if (stage === 'ready') {
    banner.dataset.state = 'ready';
    banner.replaceChildren(
      el('strong', {}, `Ready for a ${stateName} Team`),
      el('p', {}, `This brief and its primary sources are verified. ${stateName} needs 1–3 local volunteers to verify lawmakers and local law before launch. Start with the private signup; open the public launch form on GitHub once your team is ready to work in the open.`)
    );
    appendLinkRow(banner, [
      el('a', { href: volunteerHref }, `1. Sign up privately for ${stateName}`),
      externalLink(`2. Open the ${stateName} launch form on GitHub`, community.launchStateUrl || DEFAULT_REPOS.launchIssue)
    ]);
    banner.hidden = false;
    return;
  }

  banner.dataset.state = 'draft';
  if (stage === 'scoping') {
    banner.replaceChildren(
      el('strong', {}, `In Draft — Targets ${stateName} (Early Scoping)`),
      el('p', {}, `Gathering worker receipts and checking existing ${stateName} statutes before drafting a formal proposal.`)
    );
    appendLinkRow(banner, [
      externalLink('Share a Receipt on GitHub', community.shareReceiptUrl || DEFAULT_REPOS.receiptIssue),
      externalLink('Open Campaign Discussions', community.discussionUrl || DEFAULT_REPOS.discussions)
    ]);
  } else {
    banner.replaceChildren(
      el('strong', {}, `In Draft — Targets ${stateName}`),
      el('p', {}, `Open for policy research and discussion to help shape this brief for ${stateName}.`)
    );
    appendLinkRow(banner, [
      externalLink('Discuss & Answer on GitHub', community.discussionUrl || DEFAULT_REPOS.discussions),
      el('a', { href: volunteerHref }, `Volunteer in ${stateName}`)
    ]);
  }
  banner.hidden = false;
}

const STATUS_LABELS = {
  live: 'Live campaign',
  verifying: 'Verifying',
  open: 'Open',
  partial: 'Existing law covers some proposals',
  excluded: 'Existing state law'
};

function makeStateMark(status) {
  const glyph = status === 'excluded' || status === 'partial' ? '§' : '';
  return el('span', { class: 'state-mark', 'data-status': status, 'aria-hidden': 'true' }, glyph);
}

document.addEventListener('DOMContentLoaded', async () => {
  const select = document.getElementById('drafts-state-filter');
  const summaryEl = document.getElementById('drafts-filter-summary');
  const ribbonEl = document.getElementById('drafts-state-ribbon');
  const legendEl = document.getElementById('drafts-state-legend');
  const resetBtn = document.getElementById('drafts-reset-state-btn');
  const cards = [...document.querySelectorAll('.campaign-card[data-campaign-slug]')];
  if (!select || !cards.length) return;

  const state = {
    catalogBySlug: new Map(),
    coverageByCode: new Map(),
    selectedCode: '',
    ribbonFocusCode: ''
  };

  // Preserve the base state list from the <select> (sorted by 2-letter code for the 26x2 ribbon).
  const baseRegions = [...select.options]
    .filter((o) => o.value)
    .map((o) => {
      const code = o.value.trim().toUpperCase();
      const abbr = code.includes('-') ? code.split('-')[1] : code;
      const name = o.textContent.replace(/\s*\([A-Z]{2}\)\s*$/, '').trim();
      return { code, abbr, name };
    })
    .sort((a, b) => a.abbr.localeCompare(b.abbr));

  const regionNameMap = new Map(baseRegions.map((r) => [r.code, r.name]));

  function labelForOption(code) {
    const cov = state.coverageByCode.get(code);
    if (cov?.name) return cov.name;
    return regionNameMap.get(code) || code;
  }

  function cardStatusForRegion(card, regionCode) {
    const slug = card.dataset.campaignSlug || '';
    const stage = state.catalogBySlug.get(slug)?.stage || card.dataset.campaignStage || 'draft';
    const item = state.catalogBySlug.get(slug) || null;
    const coverageRegion = state.coverageByCode.get(regionCode) || null;

    const liveMatch = item?.rollout?.liveStates?.find((s) => s.region === regionCode)
      || (!item && slug === 'human-review-first' && coverageRegion?.status === 'active');
    if (liveMatch) return 'live';

    const verifyingMatch = item?.rollout?.verifyingStates?.find((s) => s.region === regionCode)
      || (!item && stage === 'ready' && coverageRegion?.status === 'forming');
    if (verifyingMatch) return 'verifying';

    const { eligibility } = stateTargetingFor(item, slug, regionCode);
    if (eligibility === 'excluded') return 'excluded';
    return 'open';
  }

  function aggregateStatusForRegion(regionCode) {
    let hasLive = false;
    let hasVerifying = false;
    let excludedCount = 0;
    for (const card of cards) {
      const st = cardStatusForRegion(card, regionCode);
      if (st === 'live') hasLive = true;
      else if (st === 'verifying') hasVerifying = true;
      else if (st === 'excluded') excludedCount += 1;
    }
    if (hasLive) return 'live';
    if (hasVerifying) return 'verifying';
    if (excludedCount === cards.length) return 'excluded';
    if (excludedCount > 0) return 'partial';
    return 'open';
  }

  function summarizeRegionAcrossCards(regionCode) {
    let live = 0;
    let verifying = 0;
    let excluded = 0;
    let open = 0;
    for (const card of cards) {
      const st = cardStatusForRegion(card, regionCode);
      if (st === 'live') live += 1;
      else if (st === 'verifying') verifying += 1;
      else if (st === 'excluded') excluded += 1;
      else open += 1;
    }
    const parts = [];
    if (live) parts.push(`${live} live campaign${live === 1 ? '' : 's'}`);
    if (verifying) parts.push(`${verifying} verifying`);
    if (excluded) parts.push(`${excluded} existing state law`);
    if (open) parts.push(`${open} open`);
    return parts.join(', ');
  }

  function ribbonButtons() {
    return ribbonEl ? [...ribbonEl.querySelectorAll('.state-ribbon-btn')] : [];
  }

  function syncRibbonControls() {
    const tabCode = state.ribbonFocusCode || state.selectedCode || (baseRegions[0]?.code || '');
    for (const btn of ribbonButtons()) {
      btn.setAttribute('aria-pressed', String(btn.dataset.region === state.selectedCode));
      btn.tabIndex = btn.dataset.region === tabCode ? 0 : -1;
    }
    if (resetBtn) {
      resetBtn.hidden = !state.selectedCode;
    }
  }

  function moveRibbonFocus(fromBtn, key) {
    const buttons = ribbonButtons();
    const index = buttons.indexOf(fromBtn);
    if (index === -1 || !ribbonEl) return false;
    const columns = getComputedStyle(ribbonEl).gridTemplateColumns.split(' ').length || 26;
    let next = index;
    if (key === 'ArrowRight') next = index + 1;
    else if (key === 'ArrowLeft') next = index - 1;
    else if (key === 'ArrowDown') next = index + columns;
    else if (key === 'ArrowUp') next = index - columns;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = buttons.length - 1;
    else return false;
    if (next < 0 || next >= buttons.length) return true;
    state.ribbonFocusCode = buttons[next].dataset.region || '';
    syncRibbonControls();
    buttons[next].focus();
    return true;
  }

  function renderStateControls() {
    const statusesPresent = new Set(['open']);

    if (ribbonEl) {
      ribbonEl.replaceChildren();
      for (const { code, abbr } of baseRegions) {
        const name = labelForOption(code);
        const aggStatus = aggregateStatusForRegion(code);
        statusesPresent.add(aggStatus);
        const btn = el(
          'button',
          {
            type: 'button',
            class: 'state-ribbon-btn',
            'data-region': code,
            'data-status': aggStatus,
            title: name,
            'aria-label': `${name}: ${summarizeRegionAcrossCards(code)}`
          },
          el('span', {}, abbr),
          makeStateMark(aggStatus)
        );
        btn.addEventListener('click', () => {
          state.ribbonFocusCode = code;
          const next = state.selectedCode === code ? '' : code;
          applyRegion(next, { updateUrl: true });
        });
        btn.addEventListener('focus', () => {
          if (state.ribbonFocusCode === code) return;
          state.ribbonFocusCode = code;
          syncRibbonControls();
        });
        btn.addEventListener('keydown', (e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (moveRibbonFocus(btn, e.key)) e.preventDefault();
        });
        ribbonEl.append(btn);
      }
      // 51 regions + 1 blank slot = 52 cells (26x2 on desktop, 13x4 on tablet).
      if (baseRegions.length % 2 === 1) {
        ribbonEl.append(el('span', { class: 'state-ribbon-blank', 'aria-hidden': 'true' }));
      }
    }

    if (legendEl) {
      legendEl.replaceChildren();
      for (const key of ['live', 'verifying', 'open', 'partial', 'excluded']) {
        if (!statusesPresent.has(key)) continue;
        legendEl.append(el('li', {}, makeStateMark(key), STATUS_LABELS[key]));
      }
    }

    for (const opt of select.options) {
      if (!opt.value) continue;
      const code = opt.value.trim().toUpperCase();
      const abbr = code.includes('-') ? code.split('-')[1] : code;
      const name = labelForOption(code);
      const aggStatus = aggregateStatusForRegion(code);
      opt.textContent = aggStatus === 'open'
        ? `${name} (${abbr})`
        : `${name} (${abbr}) — ${STATUS_LABELS[aggStatus]}`;
    }

    syncRibbonControls();
  }

  function applyRegion(regionCode, { updateUrl = true } = {}) {
    const normalized = (regionCode || '').trim().toUpperCase();
    const valid = normalized && [...select.options].some((o) => o.value === normalized) ? normalized : '';
    state.selectedCode = valid;
    if (valid) state.ribbonFocusCode = valid;
    if (select.value !== valid) select.value = valid;

    if (updateUrl) {
      const url = new URL(location.href);
      if (valid) url.searchParams.set('region', valid);
      else url.searchParams.delete('region');
      history.replaceState(null, '', url);
    }

    syncRibbonControls();

    if (!valid) {
      for (const card of cards) {
        renderCardBanner(card, { regionCode: '', stateName: '', item: null, coverageRegion: null });
      }
      if (summaryEl) {
        summaryEl.textContent = `Showing all ${cards.length} pipeline briefs across 50 U.S. states and D.C. Select a state to check local status.`;
      }
      return;
    }

    const stateName = labelForOption(valid);
    const coverageRegion = state.coverageByCode.get(valid) || null;
    for (const card of cards) {
      const slug = card.dataset.campaignSlug || '';
      const item = state.catalogBySlug.get(slug) || null;
      renderCardBanner(card, { regionCode: valid, stateName, item, coverageRegion });
    }
    if (summaryEl) {
      summaryEl.textContent = `Filtered for ${stateName} (${valid}): ${summarizeRegionAcrossCards(valid)}.`;
    }
  }

  select.addEventListener('change', () => {
    applyRegion(select.value, { updateUrl: true });
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      applyRegion('', { updateUrl: true });
      const target = ribbonEl && getComputedStyle(ribbonEl).display !== 'none'
        ? ribbonEl.querySelector('[tabindex="0"]')
        : select;
      if (target) target.focus();
    });
  }

  renderStateControls();
  const initialRegion = new URLSearchParams(location.search).get('region') || '';
  applyRegion(initialRegion, { updateUrl: false });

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

  renderStateControls();
  applyRegion(state.selectedCode, { updateUrl: false });
});
