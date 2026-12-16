/* /drafts/<slug>/ Brief Dossier controller.

   The compiled page is complete without this script: it lists where the proposal is live,
   being verified, or already covered by state law. This script adds the state picker (the
   shared ./state-ribbon.js) and rewrites the readout and the side panel for the state a
   visitor picks.

   All data comes from the JSON block the generator embeds in the page, which holds reviewed
   pack data only. DOM is built with textContent and validated URLs — zero innerHTML. */

import { isAllowedChapterUrl } from './chapters.js';
import { safeHttpsUrl } from './campaign.js';
import { createStateRibbon } from './state-ribbon.js';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    node.setAttribute(k, String(v));
  }
  node.append(...children);
  return node;
}

function externalLink(label, rawUrl, className) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) return null;
  return el('a', { class: className, href: safe, target: '_blank', rel: 'noopener noreferrer' }, label);
}

/* Chapter pages are root-relative ("/ny/<slug>/") or a chapter subdomain. This page sits two folders deep. */
function chapterHref(url) {
  return url.startsWith('/') ? `../..${url}` : url;
}

function readData() {
  const node = document.getElementById('dossier-data');
  if (!node) return null;
  try {
    const data = JSON.parse(node.textContent);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return {
      title: typeof data.title === 'string' ? data.title : '',
      stage: typeof data.stage === 'string' ? data.stage : 'draft',
      shareReceiptUrl: safeHttpsUrl(data.shareReceiptUrl),
      live: Array.isArray(data.live) ? data.live.filter((s) => s && typeof s.region === 'string' && typeof s.url === 'string' && isAllowedChapterUrl(s.url)) : [],
      verifying: Array.isArray(data.verifying) ? data.verifying.filter((s) => s && typeof s.region === 'string') : [],
      excluded: data.excluded && typeof data.excluded === 'object' && !Array.isArray(data.excluded) ? data.excluded : {}
    };
  } catch {
    return null;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const data = readData();
  const picker = document.getElementById('dossier-state-picker');
  const select = document.getElementById('dossier-state-select');
  const readout = document.getElementById('dossier-state-readout');
  if (!data || !picker || !select || !readout) return;

  const sheet = {
    heading: document.getElementById('dossier-signal-heading'),
    note: document.getElementById('dossier-signal-note'),
    desc: document.getElementById('dossier-signal-desc'),
    link: document.getElementById('dossier-signal-link')
  };
  const sheetReady = Object.values(sheet).every(Boolean);
  const linkLabel = sheetReady ? sheet.link.querySelector('span') : null;

  const liveByCode = new Map(data.live.map((s) => [s.region, s]));
  const verifyingCodes = new Set(data.verifying.map((s) => s.region));
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  function statusFor(code) {
    if (liveByCode.has(code)) return 'live';
    if (verifyingCodes.has(code)) return 'verifying';
    if (has(data.excluded, code)) return 'excluded';
    return 'open';
  }

  /* The side panel in its starting form: a hand-off to the public receipt form on GitHub.
     It never promises privacy, because that form is public. */
  const STATIC_NOTE = 'This site stores nothing you type. Sharing opens a GitHub form: it needs a GitHub account, and what you post there is public under your GitHub username.';
  const STATIC_LABEL = 'Share a Public Example on GitHub';

  function receiptHref(stateName) {
    if (!data.shareReceiptUrl) return '';
    const url = new URL(data.shareReceiptUrl);
    // Field ids of the campaigns repository's receipt form. "campaign" is a menu, so it takes the brief's title.
    if (data.title) url.searchParams.set('campaign', data.title);
    if (stateName) url.searchParams.set('jurisdiction', stateName);
    return url.href;
  }

  function setSheetLink({ href, label, external }) {
    sheet.link.setAttribute('href', href);
    if (external) {
      sheet.link.setAttribute('target', '_blank');
      sheet.link.setAttribute('rel', 'noopener noreferrer');
    } else {
      sheet.link.removeAttribute('target');
      sheet.link.removeAttribute('rel');
    }
    if (linkLabel) linkLabel.textContent = label;
  }

  function renderSheet(code, name, status) {
    if (!sheetReady) return;

    if (status === 'live') {
      const live = liveByCode.get(code);
      sheet.heading.textContent = `${name} Campaign Is Live`;
      sheet.note.hidden = true;
      sheet.desc.textContent = `${name} has a live campaign page for this proposal. Use it to contact your state lawmakers directly.`;
      setSheetLink({ href: chapterHref(live.url), label: `Open the Live ${name} Campaign`, external: /^https:\/\//.test(live.url) });
      return;
    }

    const href = receiptHref(name);
    sheet.heading.textContent = status === 'excluded' ? 'Still Seeing This Despite the State Law?' : 'Hit This in Your State?';
    sheet.note.hidden = false;
    sheet.note.textContent = status === 'excluded'
      ? `A public example of where the problem persists under existing law helps shape a follow-on proposal. ${STATIC_NOTE}`
      : STATIC_NOTE;
    sheet.desc.textContent = 'The form asks for the company or platform name, a public https:// link, and the exact wording you saw. '
      + (name ? `This proposal and ${name} are already filled in.` : 'This proposal is already filled in. Pick a state above to fill that in too.');
    if (href) setSheetLink({ href, label: STATIC_LABEL, external: true });
  }

  function renderReadout(code) {
    if (!code) {
      readout.dataset.status = 'open';
      readout.replaceChildren(
        el('h3', {}, 'Select a State Above'),
        el('p', {}, 'Choose your state to see whether a campaign is live there, whether a state law already covers this, or whether volunteers are looking for local examples.')
      );
      renderSheet('', '', 'open');
      return;
    }

    const name = ribbon.nameOf(code);
    const status = statusFor(code);
    const actions = el('div', { class: 'state-readout-actions' });
    const volunteerHref = `../../volunteer/?region=${encodeURIComponent(code)}`;
    let heading;
    let body;

    if (status === 'live') {
      const live = liveByCode.get(code);
      heading = `${name} Has a Live Campaign`;
      body = live.sessionBadge
        ? `An active ${name} campaign page is live (${live.sessionBadge}).`
        : `An active ${name} campaign page is live.`;
      actions.append(el('a', { class: 'btn-primary', href: chapterHref(live.url) }, el('span', {}, `Open the ${name} Campaign`)));
    } else if (status === 'verifying') {
      heading = `${name} Is Being Verified`;
      body = `Local volunteers are verifying ${name} lawmaker contacts and state law before launch.`;
      actions.append(el('a', { class: 'quiet-jump-link', href: volunteerHref }, `Join the ${name} team`));
    } else if (status === 'excluded') {
      const entry = data.excluded[code] || {};
      heading = `${name} Already Has a State Law`;
      body = typeof entry.reason === 'string' && entry.reason
        ? entry.reason
        : `Not targeted in ${name} under this brief's current scope.`;
      const source = externalLink(entry.sourceLabel || 'Primary source', entry.sourceUrl, 'quiet-jump-link');
      if (source) {
        actions.append(source);
        if (entry.readDate) actions.append(el('span', { class: 'dossier-source-date' }, `read ${entry.readDate}`));
      }
    } else {
      heading = `${name} Is Open for This Brief`;
      body = data.stage === 'ready'
        ? `No ${name} team has launched this yet. The brief is verified and needs 1–3 local volunteers to check lawmakers and state law.`
        : 'No state campaign team has launched here yet. Sharing a public example helps volunteers decide where to focus next.';
      actions.append(el('a', { class: 'quiet-jump-link', href: volunteerHref }, `Volunteer to help launch ${name}`));
    }

    readout.dataset.status = status;
    readout.replaceChildren(el('h3', {}, heading), el('p', {}, body));
    if (actions.childNodes.length) readout.append(actions);
    renderSheet(code, name, status);
  }

  const ribbon = createStateRibbon({
    ribbonEl: document.getElementById('dossier-state-ribbon'),
    legendEl: document.getElementById('dossier-state-legend'),
    selectEl: select,
    statusFor,
    onChange: renderReadout
  });

  // Reveal the picker only once it works, so a visitor without scripts never meets a dead control.
  picker.hidden = false;
  readout.setAttribute('aria-live', 'polite');
  ribbon.render();
  ribbon.select(ribbon.initialFromUrl(), { updateUrl: false });
});
