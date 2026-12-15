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
      el('p', {}, `This brief and its primary sources are verified. ${stateName} needs 1–3 local volunteers to verify lawmakers and local law before launch.`)
    );
    appendLinkRow(banner, [
      el('a', { href: volunteerHref }, `Volunteer for ${stateName}`),
      externalLink(`Launch in ${stateName} on GitHub`, community.launchStateUrl || DEFAULT_REPOS.launchIssue)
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

document.addEventListener('DOMContentLoaded', async () => {
  const select = document.getElementById('drafts-state-filter');
  const summaryEl = document.getElementById('drafts-filter-summary');
  const cards = [...document.querySelectorAll('.campaign-card[data-campaign-slug]')];
  if (!select || !cards.length) return;

  const state = {
    catalogBySlug: new Map(),
    coverageByCode: new Map()
  };

  function labelForOption(code) {
    const cov = state.coverageByCode.get(code);
    if (cov?.name) return cov.name;
    const opt = [...select.options].find((o) => o.value === code);
    return opt ? opt.textContent.replace(/\s*\([A-Z]{2}\)\s*$/, '').trim() : code;
  }

  function applyRegion(regionCode, { updateUrl = true } = {}) {
    const normalized = (regionCode || '').trim().toUpperCase();
    const valid = normalized && [...select.options].some((o) => o.value === normalized) ? normalized : '';
    if (select.value !== valid) select.value = valid;

    if (updateUrl) {
      const url = new URL(location.href);
      if (valid) url.searchParams.set('region', valid);
      else url.searchParams.delete('region');
      history.replaceState(null, '', url);
    }

    if (!valid) {
      for (const card of cards) {
        renderCardBanner(card, { regionCode: '', stateName: '', item: null, coverageRegion: null });
      }
      if (summaryEl) {
        summaryEl.textContent = 'Showing all pipeline briefs across 50 U.S. states and D.C. Select a state to check local status.';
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
      summaryEl.textContent = `Showing campaign pipeline status for ${stateName} (${valid}).`;
    }
  }

  select.addEventListener('change', () => {
    applyRegion(select.value, { updateUrl: true });
  });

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

  applyRegion(select.value, { updateUrl: false });
});
