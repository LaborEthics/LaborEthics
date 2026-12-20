/* laborethics.org "Find your state" lookup.

   Reads a ZIP code from the #hub-zip field or from ?zip= (which campaign pages link to when a
   visitor types an out-of-state ZIP code), guesses the state from the first three digits, and
   points the visitor to that state's Labor Ethics chapter if one is listed in ./chapters.json.

   The ZIP code never leaves the browser. Nothing is stored. All text is set with textContent.
   See docs/CHAPTERS.md. */

import { checkChapterRegistry, chapterForRegion, isAllowedChapterUrl, placeForPostalCode } from './chapters.js';
import { checkCoveragePack, formatHubCoverageLine } from './coverage.js';
import { syncNavRegionLinks } from './nav.js';

const form = document.getElementById('state-finder');
const input = document.getElementById('hub-zip');
const result = document.getElementById('state-result');
const countsEl = document.getElementById('hub-coverage-counts');

if (countsEl) {
  fetch('./coverage.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && checkCoveragePack(data).length === 0) {
        countsEl.textContent = formatHubCoverageLine(data);
      }
    })
    .catch(() => {});
}

let registryPromise = null;
const loadRegistry = () => {
  if (!registryPromise) {
    const attempt = fetch('./chapters.json', { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (data && checkChapterRegistry(data).length === 0 ? data : null))
      .catch(() => null)
      .then((value) => {
        if (!value && registryPromise === attempt) registryPromise = null;
        return value;
      });
    registryPromise = attempt;
  }
  return registryPromise;
};

let catalogPromise = null;
const loadCatalog = () => {
  if (!catalogPromise) {
    const attempt = fetch('./catalog.json', { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (data && data.schemaVersion === 1 && Array.isArray(data.items) ? data : null))
      .catch(() => null)
      .then((value) => {
        if (!value && catalogPromise === attempt) catalogPromise = null;
        return value;
      });
    catalogPromise = attempt;
  }
  return catalogPromise;
};

const isEligibleForRegion = (item, region) => {
  if (!region) return true;
  const targeting = item?.targeting;
  if (!targeting) return true;
  const states = targeting.states;
  if (states && Object.prototype.hasOwnProperty.call(states, region)) {
    return states[region]?.eligibility !== 'excluded';
  }
  return targeting.defaultEligibility !== 'listed_only';
};

/* Root-relative registry paths are made relative to this page so local previews work too. */
const hrefFor = (url) => (url.startsWith('/') ? `.${url}` : url);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const dossierHref = (slug, region) => (
  SLUG_RE.test(slug)
    ? `./drafts/${encodeURIComponent(slug)}/${region ? `?region=${encodeURIComponent(region)}` : ''}`
    : (region ? `./drafts/?region=${encodeURIComponent(region)}` : './drafts/')
);

const el = (tag, text, attrs = {}) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

const show = (state, nodes) => {
  result.dataset.state = state;
  result.replaceChildren(...nodes);
  result.hidden = false;
};

const NEAR_LINE_NOTE = 'ZIP codes are matched by their first three digits, so a few near state lines can be off.';

let lookupSeq = 0;

async function lookup(raw) {
  const seq = ++lookupSeq;
  const zip = String(raw ?? '').replace(/\D/g, '').slice(0, 5);
  if (zip.length !== 5) {
    syncNavRegionLinks('');
    show('invalid', [el('p', 'Enter a 5-digit US ZIP code.')]);
    return;
  }

  const place = placeForPostalCode(zip);
  if (!place) {
    syncNavRegionLinks('');
    const p = el('p', `We couldn't match ${zip} to a US state. Outside the US? `);
    p.append(el('a', 'Organizers anywhere can copy the platform', { href: './platform/#chapters' }), '.');
    show('none', [p]);
    return;
  }

  if (place.kind === 'military') {
    syncNavRegionLinks('');
    show('none', [el('p', `${zip} is a ${place.name} ZIP code. Use the ZIP code where you are registered to vote.`)]);
    return;
  }

  syncNavRegionLinks(place.region || '');

  const [registry, catalog] = await Promise.all([loadRegistry(), loadCatalog()]);
  if (seq !== lookupSeq) return;
  const chapter = registry ? chapterForRegion(registry, place.region) : null;
  const campaigns = (chapter?.campaigns || []).filter((c) => isAllowedChapterUrl(c.url));

  if (campaigns.length) {
    const nodes = [el('strong', `${place.name} · ZIP ${zip}`)];
    if (chapter.operator === 'chapter') nodes.push(el('p', `Run by the Labor Ethics ${chapter.name} chapter.`));
    for (const c of campaigns) {
      const p = el('p');
      p.append(el('a', `Open ${c.title}`, { href: hrefFor(c.url) }));
      nodes.push(p);
    }
    show('found', nodes);
    return;
  }

  const nodes = [
    el('strong', `No chapter yet for ${place.name} · ZIP ${zip}`),
    el('p', 'No live chapter here yet—1 to 3 local volunteers can launch one with zero web hosting required. You can also read the New York campaign to see what it asks for.'),
    el('p', NEAR_LINE_NOTE)
  ];

  const volunteerHref = place.region ? `./volunteer/?region=${encodeURIComponent(place.region)}` : './volunteer/';
  const draftsHref = place.region ? `./drafts/?region=${encodeURIComponent(place.region)}` : './drafts/';

  if (catalog && place.region) {
    const eligible = catalog.items.filter(
      (item) => (item.stage === 'ready' || item.stage === 'draft' || item.stage === 'scoping') && isEligibleForRegion(item, place.region)
    );
    for (const item of eligible) {
      const isVerifying = Boolean(item.rollout?.verifyingStates?.some((s) => s.region === place.region));
      const itemHref = dossierHref(item.slug, place.region);
      const p = el('p');
      if (isVerifying) {
        p.append(`Verifying in ${place.name}: `, el('a', item.title, { href: itemHref }));
      } else if (item.stage === 'ready') {
        p.append(`Ready for ${place.name} launch: `, el('a', item.title, { href: itemHref }));
      } else if (item.stage === 'draft') {
        p.append(`In draft for ${place.name}: `, el('a', item.title, { href: itemHref }));
      } else {
        p.append(`Early scoping for ${place.name}: `, el('a', item.title, { href: itemHref }));
      }
      nodes.push(p);
    }
  }

  if (!registry) nodes.push(el('p', 'We could not load the chapter list just now. The campaigns above are always current.'));
  const p = el('p');
  p.append(
    el('a', `Volunteer to help launch in ${place.name}`, { href: volunteerHref }),
    ' · ',
    el('a', `See draft proposals for ${place.name}`, { href: draftsHref }),
    ' · ',
    el('a', 'How chapters work', { href: './platform/#chapters' })
  );
  nodes.push(p);
  show('none', nodes);
}

if (form && input && result) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const zip = input.value.replace(/\D/g, '').slice(0, 5);
    input.value = zip;
    const url = new URL(location.href);
    if (zip.length === 5) url.searchParams.set('zip', zip);
    else url.searchParams.delete('zip');
    url.hash = 'find-your-state';
    history.replaceState(null, '', url);
    lookup(zip);
  });

  input.addEventListener('input', () => {
    const cleaned = input.value.replace(/\D/g, '').slice(0, 5);
    if (cleaned !== input.value) input.value = cleaned;
  });

  const fromQuery = new URLSearchParams(location.search).get('zip');
  if (fromQuery) {
    const zip = fromQuery.replace(/\D/g, '').slice(0, 5);
    input.value = zip;
    lookup(zip);
    document.getElementById('find-your-state')?.scrollIntoView({ block: 'center' });
  }
}
