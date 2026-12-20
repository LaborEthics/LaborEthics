/* /drafts/<slug>/ Brief Dossier controller.

   The compiled page is complete without this script: it lists where the proposal is live,
   being verified, or already covered by state law. This script adds the state picker (the
   shared ./state-ribbon.js) and rewrites the readout and the side panel for the state a
   visitor picks.

   The side panel takes one of two forms, chosen by <meta name="intake-mode">. The generator
   sets that tag on every brief page at once from one site-wide switch.
     static    A hand-off to the public receipt form on GitHub. This site stores nothing. It is
               also what a visitor without scripts sees, because it is what the page ships.
     firebase  A form with no login that writes one note to the write-only "draftSignals"
               collection: the brief, the state, what happened, an optional public https://
               link and an optional short note. No name, no email, no upload. Nothing a
               visitor sends is read back or shown to anyone on this site.
   For a state with a live campaign both forms give way to a link to that campaign.

   All page data comes from the JSON block the generator embeds in the page, which holds
   reviewed pack data only. DOM is built with textContent and validated URLs — zero innerHTML. */

import { isAllowedChapterUrl, resolveFirebaseConfigSpec } from './chapters.js';
import { safeHttpsUrl } from './campaign.js';
import { hasUnsafeMarkup, inspect, storableHttpsUrl, STORED_HTTPS_URL_MAX_LENGTH } from './receipt-checks.js';
import { createStateRibbon, regionAbbr } from './state-ribbon.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIGNAL_COLLECTION = 'draftSignals';
const SIGNAL_NOTE_MAX = 500;
/* Typing is capped well above the stored limit, so a long pasted address is reported as too
   long instead of being cut short into a different address without a word. */
const SIGNAL_LINK_INPUT_MAX = 2000;
/* The same shape the security rules check. A brief whose slug does not fit keeps the GitHub hand-off. */
const SIGNAL_CAMPAIGN = /^[a-z0-9-]{1,64}$/;
/* Keep the values in step with allowedKinds in isValidDraftSignal() (firebase/firestore.rules). */
const SIGNAL_KINDS = [
  { value: 'affected', label: 'This affects me', detail: 'You ran into this yourself.' },
  { value: 'example', label: 'I have a public example', detail: 'A posting, terms page or notice that anyone can open.' }
];
const LOCAL_STAGING_KEY = 'le_draft_signals_v1';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    node.setAttribute(k, String(v));
  }
  node.append(...children);
  return node;
}

function icon(size, strokeWidth, shapes) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs = {
    width: size, height: size, viewBox: `0 0 ${size} ${size}`, fill: 'none', stroke: 'currentColor', 'stroke-width': strokeWidth, 'aria-hidden': 'true'
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, String(v));
  for (const [tag, shapeAttrs] of shapes) {
    const shape = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(shapeAttrs)) shape.setAttribute(k, String(v));
    svg.append(shape);
  }
  return svg;
}

const arrowIcon = () => icon(18, 2.1, [['path', { d: 'M3.5 9h11M10 4.5L14.5 9 10 13.5' }]]);
const receiptIcon = () => icon(20, 2.2, [
  ['rect', { x: 2.5, y: 2.5, width: 15, height: 15 }],
  ['path', { d: 'M6 10.2l2.6 2.6L14.2 7' }]
]);

function externalLink(label, rawUrl, className) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) return null;
  return el('a', { class: className, href: safe, target: '_blank', rel: 'noopener noreferrer' }, label);
}

/* Chapter pages are root-relative ("/ny/<slug>/") or a chapter subdomain. This page sits two folders deep. */
function chapterHref(url) {
  return url.startsWith('/') ? `../..${url}` : url;
}

function readMeta(name) {
  return (document.querySelector(`meta[name="${name}"]`)?.content || '').trim();
}

function isLocalDevHost() {
  if (location.protocol === 'file:') return true;
  const host = location.hostname;
  return host === 'localhost'
    || host === '127.0.0.1'
    || host === '[::1]'
    || host.endsWith('.localhost')
    || host.endsWith('.test')
    || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

function readData() {
  const node = document.getElementById('dossier-data');
  if (!node) return null;
  try {
    const data = JSON.parse(node.textContent);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return {
      slug: typeof data.slug === 'string' && SIGNAL_CAMPAIGN.test(data.slug) ? data.slug : '',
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

/* Where a note goes in firebase mode. Follows public/volunteer.js: the project named by the
   page's <meta name="firebase-config"> module, the local emulator when that module asks for it,
   and on a local preview host with no project configured, this browser's own storage.
   Loaded on first use, so a visitor who only reads the brief never fetches the Firebase SDK. */
async function resolveSignalBackend() {
  const allowLocalStaging = isLocalDevHost();
  const spec = resolveFirebaseConfigSpec(
    readMeta('firebase-config'),
    document.baseURI,
    new URL('./firebase-config.js', import.meta.url).href
  );
  if (spec.error) throw new Error(spec.error);

  let config = null;
  let useEmulators = false;
  try {
    const mod = await import(spec.moduleUrl);
    if (mod.FIREBASE_CONFIG?.projectId) config = mod.FIREBASE_CONFIG;
    useEmulators = Boolean(mod.USE_FIREBASE_EMULATORS);
  } catch {
    if (!allowLocalStaging) throw new Error('The Firebase configuration module could not be loaded.');
  }

  if (!config && spec.allowHostingInitFallback && location.protocol.startsWith('http')) {
    try {
      const res = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.projectId) config = json;
      }
    } catch (err) {
      if (!allowLocalStaging) throw err;
    }
  }

  if (!config?.projectId) {
    if (allowLocalStaging) return { mode: 'local' };
    throw new Error('No Firebase configuration is available on this host.');
  }

  const [
    { initializeApp },
    { getFirestore, collection, addDoc, serverTimestamp, connectFirestoreEmulator }
  ] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js')
  ]);

  const db = getFirestore(initializeApp(config));
  if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);

  return {
    mode: 'firebase',
    projectId: config.projectId,
    usesEmulator: useEmulators,
    /* Exactly the six fields the rules accept. A blank link or note is sent as ''. */
    async send(signal) {
      await addDoc(collection(db, SIGNAL_COLLECTION), {
        campaign: signal.campaign,
        region: signal.region,
        kind: signal.kind,
        sourceUrl: signal.sourceUrl,
        note: signal.note,
        createdAt: serverTimestamp()
      });
    }
  };
}

function stageSignalLocally(signal) {
  let entries = [];
  try {
    const stored = JSON.parse(localStorage.getItem(LOCAL_STAGING_KEY) || '[]');
    if (Array.isArray(stored)) entries = stored;
  } catch {
    entries = [];
  }
  entries.push({ ...signal, createdAtIso: new Date().toISOString() });
  localStorage.setItem(LOCAL_STAGING_KEY, JSON.stringify(entries));
  return entries.length;
}

document.addEventListener('DOMContentLoaded', () => {
  const data = readData();
  const picker = document.getElementById('dossier-state-picker');
  const select = document.getElementById('dossier-state-select');
  const readout = document.getElementById('dossier-state-readout');
  if (!data || !picker || !select || !readout) return;

  const sheet = {
    root: document.getElementById('dossier-signal-sheet'),
    heading: document.getElementById('dossier-signal-heading'),
    note: document.getElementById('dossier-signal-note'),
    desc: document.getElementById('dossier-signal-desc'),
    link: document.getElementById('dossier-signal-link')
  };
  const sheetReady = Object.values(sheet).every(Boolean);
  const linkLabel = sheetReady ? sheet.link.querySelector('span') : null;
  const ribbonEl = document.getElementById('dossier-state-ribbon');

  const liveByCode = new Map(data.live.map((s) => [s.region, s]));
  const verifyingCodes = new Set(data.verifying.map((s) => s.region));
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  /* 'firebase' only when the page says so and the brief's slug is one the rules would accept.
     It drops back to 'static' for good if the form cannot reach its backend. */
  let intakeMode = sheetReady && readMeta('intake-mode') === 'firebase' && data.slug ? 'firebase' : 'static';
  const selected = { code: '', name: '', status: 'open' };

  function statusFor(code) {
    if (liveByCode.has(code)) return 'live';
    if (verifyingCodes.has(code)) return 'verifying';
    if (has(data.excluded, code)) return 'excluded';
    return 'open';
  }

  /* Static form of the side panel: a hand-off to the public receipt form on GitHub.
     It never promises privacy, because that form is public. */
  const STATIC_NOTE = 'This site stores nothing you type. Sharing opens a GitHub form: it needs a GitHub account, and what you post there is public under your GitHub username.';
  const STATIC_LABEL = 'Share a Public Example on GitHub';
  /* Firebase form of the side panel. A promoted example may be cited in public, so the note
     says what happens to a link instead of promising that nothing is ever published. */
  const FORM_NOTE = 'No account, name, email or file upload. Volunteers read what you send in private, and none of it appears on this site. If they cite a public link you add as a source, they remove anything personal first.';
  const FORM_NOTE_EXCLUDED = 'Tell volunteers where the problem persists under existing law. It helps shape a follow-on proposal.';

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

  /* ---- The no-login form (firebase mode). Built once, on first need. ---- */

  let ui = null;
  let backendAttempt = null;
  let sending = false;
  let selectionGen = 0;

  function getBackend() {
    if (!backendAttempt) {
      const attempt = resolveSignalBackend().catch((err) => {
        if (backendAttempt === attempt) backendAttempt = null;
        throw err;
      });
      backendAttempt = attempt;
    }
    return backendAttempt;
  }

  function buildSignalForm() {
    // A trap for scripts that fill every field. Its name is one no browser offers to fill in.
    const trap = el('input', { type: 'text', id: 'dossier-signal-trap', name: 'leaveBlank', tabindex: '-1', autocomplete: 'off' });
    const echo = el('p', { class: 'signal-state-echo', id: 'dossier-signal-echo' });

    const kindList = el('div', { class: 'choice-list' });
    for (const kind of SIGNAL_KINDS) {
      const id = `dossier-signal-kind-${kind.value}`;
      kindList.append(el('div', { class: 'choice-row' },
        el('input', { type: 'radio', id, name: 'kind', value: kind.value }),
        el('label', { class: 'choice-label', for: id }, el('strong', {}, kind.label), el('span', {}, kind.detail))
      ));
    }
    const kindFieldset = el('fieldset', { class: 'choice-fieldset' },
      el('legend', { class: 'choice-legend' }, 'What happened? ', el('span', { class: 'req-mark', 'aria-hidden': 'true' }, '*')),
      kindList
    );

    const linkInput = el('input', {
      type: 'text', id: 'dossier-signal-url', name: 'sourceUrl', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off',
      spellcheck: 'false', maxlength: SIGNAL_LINK_INPUT_MAX, placeholder: 'https://', 'aria-describedby': 'dossier-signal-url-hint'
    });
    const noteInput = el('textarea', {
      id: 'dossier-signal-note-text', name: 'note', rows: 3, maxlength: SIGNAL_NOTE_MAX,
      'aria-describedby': 'dossier-signal-note-hint dossier-signal-note-count'
    });
    const noteCount = el('span', { class: 'hint', id: 'dossier-signal-note-count' });
    const error = el('p', { class: 'submit-error', id: 'dossier-signal-error', role: 'alert', hidden: '' });
    const submitLabel = el('span', {}, 'Send to the Volunteers');
    const submit = el('button', { type: 'submit', class: 'btn-primary' }, submitLabel, arrowIcon());
    const storageNote = el('p', { class: 'storage-mode-note', hidden: '' });
    const publicLink = el('a', { class: 'quiet-jump-link', target: '_blank', rel: 'noopener noreferrer' }, 'Post it yourself on GitHub', el('span', { 'aria-hidden': 'true' }, ' ↗'));
    const publicLinkLine = el('p', { class: 'hint' }, 'Have a GitHub account and want your example on the public record? ', publicLink);

    const form = el('form', { class: 'form-stack', id: 'dossier-signal-form', method: 'POST', action: '#dossier-signal-sheet', novalidate: '' },
      el('div', { class: 'visually-hidden', 'aria-hidden': 'true' },
        el('label', { for: 'dossier-signal-trap' }, 'Leave this field blank'),
        trap
      ),
      echo,
      kindFieldset,
      el('div', { class: 'field' },
        el('label', { for: 'dossier-signal-url' }, 'Public link (optional)'),
        el('span', { class: 'hint', id: 'dossier-signal-url-hint' }, 'A full https:// address anyone can open without logging in: a job posting, published terms or an agency page.'),
        linkInput
      ),
      el('div', { class: 'field' },
        el('label', { for: 'dossier-signal-note-text' }, 'Short note (optional)'),
        el('span', { class: 'hint', id: 'dossier-signal-note-hint' }, 'Leave out names, email addresses, phone numbers and anything confidential to an employer.'),
        noteInput,
        noteCount
      ),
      error,
      submit,
      storageNote,
      publicLinkLine
    );

    const receiptHeading = el('h4', { id: 'dossier-signal-receipt-heading', tabindex: '-1' }, 'Sent to the Volunteers');
    const receiptBody = el('p', {});
    const again = el('button', { type: 'button', class: 'btn-secondary-sm' }, 'Send Another Note');
    const receipt = el('div', { class: 'submission-receipt', id: 'dossier-signal-receipt', role: 'status', 'aria-live': 'polite', hidden: '' },
      el('div', { class: 'receipt-head' }, receiptIcon(), receiptHeading),
      receiptBody,
      el('div', { class: 'receipt-actions' }, again)
    );

    /* The state is chosen in the picker above the form, so its error sits there too. */
    const stateError = el('p', { class: 'submit-error', id: 'dossier-state-error', role: 'alert', hidden: '' });
    picker.append(stateError);

    const updateCount = () => {
      noteCount.textContent = `${noteInput.value.length} of ${SIGNAL_NOTE_MAX} characters`;
    };
    updateCount();
    noteInput.addEventListener('input', () => {
      updateCount();
      if (noteInput.getAttribute('aria-invalid') === 'true') clearFieldInvalid(noteInput);
    });
    linkInput.addEventListener('input', () => {
      if (linkInput.getAttribute('aria-invalid') === 'true') clearFieldInvalid(linkInput);
    });
    kindFieldset.addEventListener('change', () => {
      clearFieldInvalid(kindFieldset);
      kindFieldset.querySelectorAll('input[name="kind"]').forEach((r) => clearFieldInvalid(r));
    });
    // Start loading the backend when the visitor shows intent, so sending is not the slow step.
    form.addEventListener('focusin', () => { getBackend().then(showStorageNote, () => {}); }, { once: true });
    form.addEventListener('submit', onSubmit);
    again.addEventListener('click', () => {
      resetForm();
      receipt.hidden = true;
      form.hidden = false;
      form.querySelector('input[type="radio"]')?.focus();
    });

    sheet.root.append(form, receipt);
    ui = { form, trap, echo, kindFieldset, linkInput, noteInput, error, submit, submitLabel, storageNote, publicLink, publicLinkLine, receipt, receiptHeading, receiptBody, stateError, updateCount };
    return ui;
  }

  const ERROR_ID = 'dossier-signal-error';

  function setFieldInvalid(field) {
    if (!field) return;
    field.setAttribute('aria-invalid', 'true');
    const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!ids.includes(ERROR_ID)) ids.push(ERROR_ID);
    field.setAttribute('aria-describedby', ids.join(' '));
  }

  function clearFieldInvalid(field) {
    if (!field) return;
    field.removeAttribute('aria-invalid');
    const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== ERROR_ID);
    if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
    else field.removeAttribute('aria-describedby');
  }

  function clearAllInvalid() {
    clearFieldInvalid(ui.linkInput);
    clearFieldInvalid(ui.noteInput);
    clearFieldInvalid(ui.kindFieldset);
    ui.form.querySelectorAll('input[name="kind"]').forEach((r) => clearFieldInvalid(r));
  }

  function resetForm() {
    ui.form.reset();
    ui.updateCount();
    clearError();
  }

  function showError(message, focusTarget, invalidField = focusTarget) {
    ui.error.textContent = message;
    ui.error.hidden = false;
    if (invalidField) setFieldInvalid(invalidField);
    if (focusTarget && !ui.form.hidden) focusTarget.focus();
  }

  function clearError() {
    ui.error.hidden = true;
    ui.error.textContent = '';
    ui.stateError.hidden = true;
    ui.stateError.textContent = '';
    clearAllInvalid();
  }

  /* Developer status only, shown on a local preview host. Visitors do not need backend details. */
  function showStorageNote(backend) {
    if (!ui || !isLocalDevHost()) return;
    let text = '';
    if (backend.mode === 'local') {
      text = 'Local preview: no Firebase project is configured, so a note is staged in this browser only and nothing is sent.';
    } else if (backend.usesEmulator) {
      text = `Local preview: connected to the Firestore emulator (${backend.projectId}).`;
    } else {
      text = `Local preview: connected to Firebase (${backend.projectId}). A note sent from here is stored there.`;
    }
    ui.storageNote.textContent = text;
    ui.storageNote.hidden = false;
  }

  /* The form could not reach its backend, or the intake is paused in the rules: fall back to
     the GitHub hand-off for the rest of this visit and say why. */
  function fallBackToStatic(reason) {
    intakeMode = 'static';
    ui.form.hidden = true;
    ui.receipt.hidden = true;
    renderSheet(selected.code, selected.name, selected.status);
    sheet.note.textContent = `${reason} ${sheet.note.textContent}`;
    // Focus the note so the reason is read out, with the GitHub button next in the tab order.
    sheet.note.setAttribute('tabindex', '-1');
    sheet.note.focus();
  }

  function askForState() {
    ui.stateError.textContent = 'Choose your state first. A note is filed under the state you pick.';
    ui.stateError.hidden = false;
    // The ribbon shows on wide screens and the menu on small ones: focus whichever is on screen.
    const ribbonButton = ribbonEl?.querySelector('button[tabindex="0"]') || ribbonEl?.querySelector('button');
    const target = ribbonButton && ribbonButton.getClientRects().length ? ribbonButton : select;
    target.focus();
    picker.scrollIntoView({ block: 'nearest' });
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (sending) return;
    clearError();

    // A filled trap field means a script, not a person. Stop without saying so.
    if (ui.trap.value) return;

    if (!selected.code) {
      askForState();
      return;
    }
    const kind = ui.form.querySelector('input[name="kind"]:checked')?.value || '';
    if (!SIGNAL_KINDS.some((k) => k.value === kind)) {
      const firstRadio = ui.form.querySelector('input[name="kind"]');
      setFieldInvalid(firstRadio);
      showError('Choose whether this affects you or you have a public example.', firstRadio, ui.kindFieldset);
      return;
    }

    const rawLink = ui.linkInput.value.trim();
    const note = ui.noteInput.value.trim();
    const sourceUrl = rawLink ? storableHttpsUrl(rawLink) : '';
    if (rawLink && !sourceUrl) {
      const problem = /^http:\/\//i.test(rawLink)
        ? 'Replace the http:// link with the https:// address of the same page.'
        : `The public link must be one full address that starts with https://, with no login name in it and no more than ${STORED_HTTPS_URL_MAX_LENGTH} characters.`;
      showError(problem, ui.linkInput);
      return;
    }
    if (note.length > SIGNAL_NOTE_MAX) {
      showError(`Shorten the note to ${SIGNAL_NOTE_MAX} characters or fewer.`, ui.noteInput);
      return;
    }
    if (hasUnsafeMarkup(note)) {
      showError('Remove the HTML tags from the note. It is stored as plain text.', ui.noteInput);
      return;
    }
    // Check both rawLink and normalized sourceUrl separately from note so normalized LinkedIn/shortener variants cannot slip past validation.
    if (rawLink) {
      const linkReport = inspect(`${rawLink} ${sourceUrl}`, { requireLink: false });
      if (!linkReport.ok) {
        const seen = new Set();
        const messages = [];
        for (const problem of linkReport.problems) {
          if (seen.has(problem.code)) continue;
          seen.add(problem.code);
          messages.push(problem.message);
        }
        showError(messages.join(' '), ui.linkInput);
        return;
      }
    }
    if (note) {
      const noteReport = inspect(note, { requireLink: false });
      if (!noteReport.ok) {
        showError(noteReport.problems.map((p) => p.message).join(' '), ui.noteInput);
        return;
      }
    }

    if (navigator.onLine === false) {
      showError('You are offline, so your note was not sent. Reconnect and try again.', null, null);
      return;
    }

    const signal = { campaign: data.slug, region: selected.code, kind, sourceUrl, note };
    const sentFor = selected.name || selected.code;
    const submitStateToken = selectionGen;
    sending = true;
    ui.submit.disabled = true;
    ui.submitLabel.textContent = 'Sending…';

    let backend;
    try {
      backend = await getBackend();
    } catch (err) {
      console.error('Signal form backend unavailable:', err);
      finishSending();
      fallBackToStatic('The form on this page is unavailable right now, so nothing was sent.');
      return;
    }
    showStorageNote(backend);

    try {
      if (backend.mode === 'firebase') {
        await backend.send(signal);
        if (selectionGen !== submitStateToken) return;
        ui.receiptBody.textContent = `Your ${kind === 'example' ? 'example' : 'note'} for ${sentFor} went to the volunteers working on this proposal. It is not posted on this site, and there is nothing more you need to do.`;
      } else {
        const count = stageSignalLocally(signal);
        if (selectionGen !== submitStateToken) return;
        ui.receiptBody.textContent = `Local preview: staged in this browser only for ${sentFor} (entry ${count}). Nothing was sent.`;
      }
      resetForm();
      ui.form.hidden = true;
      ui.receipt.hidden = false;
      ui.receiptHeading.focus({ preventScroll: true });
    } catch (err) {
      console.error('Signal was not saved:', err);
      if (err?.code === 'permission-denied') {
        finishSending();
        fallBackToStatic('This form is not taking notes right now, so nothing was sent.');
        return;
      }
      if (selectionGen === submitStateToken) {
        showError('Your note was not sent. Check your connection and try again.', null, null);
      }
    } finally {
      finishSending();
    }
  }

  function finishSending() {
    sending = false;
    if (!ui) return;
    ui.submit.disabled = false;
    ui.submitLabel.textContent = 'Send to the Volunteers';
  }

  function renderFormSheet(code, name, status) {
    const view = ui || buildSignalForm();
    const excluded = status === 'excluded';
    sheet.heading.textContent = excluded ? 'Still Seeing This Despite the State Law?' : 'Hit This in Your State?';
    sheet.note.hidden = false;
    sheet.note.textContent = excluded ? `${FORM_NOTE_EXCLUDED} ${FORM_NOTE}` : FORM_NOTE;
    sheet.desc.hidden = true;
    sheet.link.hidden = true;

    view.echo.replaceChildren('State: ', el('strong', {}, name ? `${name} (${regionAbbr(code)})` : 'none chosen yet'));
    if (!name) view.echo.append('. Pick a state above.');

    const href = receiptHref(name);
    view.publicLinkLine.hidden = !href;
    if (href) view.publicLink.setAttribute('href', href);

    // A new state starts a fresh note: leave any receipt behind and show the form again.
    clearError();
    view.receipt.hidden = true;
    view.form.hidden = false;
  }

  function renderSheet(code, name, status) {
    if (!sheetReady) return;
    selectionGen += 1;
    selected.code = code;
    selected.name = name;
    selected.status = status;

    if (status === 'live') {
      const live = liveByCode.get(code);
      if (ui) {
        clearError();
        ui.form.hidden = true;
        ui.receipt.hidden = true;
      }
      sheet.heading.textContent = `${name} Campaign Is Live`;
      sheet.note.hidden = true;
      sheet.desc.hidden = false;
      sheet.desc.textContent = `${name} has a live campaign page for this proposal. Use it to contact your state lawmakers directly.`;
      sheet.link.hidden = false;
      setSheetLink({ href: chapterHref(live.url), label: `Open the Live ${name} Campaign`, external: /^https:\/\//.test(live.url) });
      return;
    }

    if (intakeMode === 'firebase') {
      renderFormSheet(code, name, status);
      return;
    }

    const href = receiptHref(name);
    sheet.heading.textContent = status === 'excluded' ? 'Still Seeing This Despite the State Law?' : 'Hit This in Your State?';
    sheet.note.hidden = false;
    sheet.note.textContent = status === 'excluded'
      ? `A public example of where the problem persists under existing law helps shape a follow-on proposal. ${STATIC_NOTE}`
      : STATIC_NOTE;
    sheet.desc.hidden = false;
    sheet.desc.textContent = 'The form asks for the company or platform name, a public https:// link, and the exact wording you saw. '
      + (name ? `This proposal and ${name} are already filled in.` : 'This proposal is already filled in. Pick a state above to fill that in too.');
    sheet.link.hidden = !href;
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
        : (intakeMode === 'firebase'
          ? 'No state campaign team has launched here yet. Telling volunteers what you have seen helps them decide where to focus next.'
          : 'No state campaign team has launched here yet. Sharing a public example helps volunteers decide where to focus next.');
      actions.append(el('a', { class: 'quiet-jump-link', href: volunteerHref }, `Volunteer to help launch ${name}`));
    }

    readout.dataset.status = status;
    readout.replaceChildren(el('h3', {}, heading), el('p', {}, body));
    if (actions.childNodes.length) readout.append(actions);
    renderSheet(code, name, status);
  }

  const ribbon = createStateRibbon({
    ribbonEl,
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
