/* Local-only Signal Review Desk controller.
   Runs over a local HTTP server (never deployed to public/).

   A signal is a note sent without a login from a brief page (/drafts/<slug>/) into the
   write-only "draftSignals" collection: the brief, a state, a kind, an optional public https://
   link and an optional short note. This desk shows one at a time to an organizer with the
   admin claim, who promotes it, holds it or deletes it.

   What lives where:
     Firestore        The signals. The rules deny every update, so nothing is written back onto
                      one. A signal is deleted when it is promoted or rejected, and when it
                      passes 12 months.
     This page        Holds, the internal tally by state and the stripped receipt drafts. They
                      exist only in this browser tab and in the JSON file the organizer saves
                      under .local/exports/ and loads again next time.

   A Firestore delete cannot be taken back. So Delete and Promote do not send it at once: the
   desk waits DELETE_DELAY_SECONDS, shows a countdown, and Undo (or Z) cancels in that time.

   The first half of this file is pure: no DOM, no network, no storage. tests/test_signal_desk.mjs
   imports it in Node. The desk itself starts at the bottom, only when a document exists.
   Signal text comes from strangers, so every piece of it reaches the page through textContent. */

import {
  hasUnsafeMarkup, inspect, isPersonalLinkedin, redactContacts, safeHttpsUrl
} from '../public/receipt-checks.js';

export const SIGNAL_COLLECTION = 'draftSignals';
export const RETENTION_MAX_DAYS = 365;
/* Flag a signal for the last 30 days before the limit, so it is dealt with before it is overdue. */
export const RETENTION_NEARING_DAYS = 335;
export const DELETE_DELAY_SECONDS = 8;
export const FETCH_PAGE_SIZE = 200;
export const DESK_FILE_KIND = 'draft-signals-desk';
export const DESK_FILE_VERSION = 1;
export const RECEIPT_FORM_FIELD_COUNT = 5;

const MS_PER_DAY = 86_400_000;
const SIGNAL_ID_SHAPE = /^[A-Za-z0-9]{1,64}$/;
const CAMPAIGN_SHAPE = /^[a-z0-9-]{1,64}$/;
/* The shape of any ISO 3166-2 code, so a fork outside the US can load its own file. */
const REGION_SHAPE = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const KINDS = ['affected', 'example'];
/* A personal profile address with or without a scheme, as it appears inside free text. */
const PROFILE_ADDRESS = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/in\/[^\s)>"'`]*/gi;
const TALLY_COUNTS = ['promoted', 'rejected', 'agedOut'];
const DESK_FILE_LIMIT = 5000;

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* Milliseconds for a Firestore Timestamp, a { seconds } object, an ISO string or a number. */
export function createdMs(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw.toDate === 'function') return raw.toDate().getTime();
  if (typeof raw.seconds === 'number') return raw.seconds * 1000;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/* One signal as the desk holds it. The rules already bound every field; the desk still treats
   a document as untrusted and keeps only the six fields, as capped text. */
export function normalizeSignal(id, data) {
  return {
    id: String(id).slice(0, 64),
    campaign: text(data?.campaign, 64),
    region: text(data?.region, 8),
    kind: text(data?.kind, 16),
    sourceUrl: text(data?.sourceUrl, 500),
    note: text(data?.note, 500),
    createdMs: createdMs(data?.createdAt)
  };
}

export function ageDays(signal, nowMs = Date.now()) {
  if (signal?.createdMs === null || signal?.createdMs === undefined) return null;
  return Math.max(0, Math.floor((nowMs - signal.createdMs) / MS_PER_DAY));
}

/* 'past' at 365 days, 'nearing' for the 30 days before, 'unknown' when there is no date. */
export function retentionState(signal, nowMs = Date.now()) {
  const days = ageDays(signal, nowMs);
  if (days === null) return { state: 'unknown', ageDays: null, daysLeft: null };
  if (days >= RETENTION_MAX_DAYS) return { state: 'past', ageDays: days, daysLeft: 0 };
  if (days >= RETENTION_NEARING_DAYS) return { state: 'nearing', ageDays: days, daysLeft: RETENTION_MAX_DAYS - days };
  return { state: 'ok', ageDays: days, daysLeft: RETENTION_MAX_DAYS - days };
}

/* What the shared receipt checks find in a signal's link and note.
     flags    [{ code, label, personal }] for the reviewer, in a fixed order
     matches  the exact pieces of text to highlight
     personal true when an email address, a phone number or a personal profile link was found
   The checks cannot find a name or a job title, so a clean result is not a cleared signal. */
export function findSignalMatches(signal) {
  const link = text(signal?.sourceUrl, 500);
  const note = text(signal?.note, 500);
  const combined = `${link} ${note}`;
  const report = inspect(combined, { requireLink: false });
  const profiles = [...new Set([...report.linkedinUrls, ...(combined.match(PROFILE_ADDRESS) || [])])];

  const flags = [];
  if (report.emails.length) flags.push({ code: 'email', label: plural(report.emails.length, 'email address', 'email addresses'), personal: true });
  if (report.phones.length) flags.push({ code: 'phone', label: plural(report.phones.length, 'phone number', 'phone numbers'), personal: true });
  if (profiles.length) flags.push({ code: 'profile', label: plural(profiles.length, 'personal profile link', 'personal profile links'), personal: true });
  if (report.shortenerUrls.length) flags.push({ code: 'shortener', label: plural(report.shortenerUrls.length, 'shortened link', 'shortened links'), personal: false });
  if (report.httpOnlyUrls.length) flags.push({ code: 'http-only', label: plural(report.httpOnlyUrls.length, 'http:// link', 'http:// links'), personal: false });
  if (hasUnsafeMarkup(combined)) flags.push({ code: 'markup', label: 'HTML markup', personal: false });

  const matches = [...new Set([
    ...report.emails, ...report.phones, ...profiles, ...report.shortenerUrls, ...report.httpOnlyUrls
  ])].filter(Boolean);

  return { flags, matches, personal: flags.some((flag) => flag.personal) };
}

/* Splits `value` into [{ text, match }] so a page can wrap each found piece in <mark> without
   building markup from a string. Overlapping finds are merged. */
export function highlightSegments(value, matches) {
  const source = typeof value === 'string' ? value : '';
  const ranges = [];
  for (const piece of Array.isArray(matches) ? matches : []) {
    if (typeof piece !== 'string' || !piece) continue;
    let from = 0;
    for (;;) {
      const at = source.indexOf(piece, from);
      if (at === -1) break;
      ranges.push([at, at + piece.length]);
      from = at + piece.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  const segments = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: source.slice(cursor, start), match: false });
    segments.push({ text: source.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), match: false });
  return segments;
}

/* The working copy after "Strip Contact Details": email addresses, phone numbers and personal
   profile links are taken out of the note, and a link that is itself a profile or carries a
   contact detail is dropped. Names are not found. The signal in Firestore is not changed. */
export function stripSignal(signal) {
  const linkFinds = findSignalMatches({ sourceUrl: signal.sourceUrl, note: '' });
  const dropLink = Boolean(signal.sourceUrl) && (isPersonalLinkedin(signal.sourceUrl) || linkFinds.personal);
  return {
    sourceUrl: dropLink ? '' : signal.sourceUrl,
    note: redactContacts(signal.note.replace(PROFILE_ADDRESS, '[profile link removed]')),
    linkDropped: dropLink
  };
}

/* A signal names its brief and state by shape only, so the desk checks both against the lists
   this checkout ships. An empty list means "could not be loaded": nothing is called unknown. */
export function classifySignal(signal, { campaigns = new Map(), regions = new Map() } = {}) {
  return {
    unknownCampaign: campaigns.size > 0 && !campaigns.has(signal.campaign),
    unknownRegion: regions.size > 0 && !regions.has(signal.region),
    unknownKind: !KINDS.includes(signal.kind)
  };
}

/* ---- The desk's own file: holds, tally and stripped drafts. Never signals themselves. ---- */

export function emptyDeskState() {
  return { holds: {}, tally: {}, drafts: [] };
}

export const tallyKey = (region, campaign) => `${region}|${campaign}`;

export function bumpTally(tally, region, campaign, field, by = 1) {
  if (!TALLY_COUNTS.includes(field)) throw new Error(`Unknown tally count "${field}".`);
  const key = tallyKey(region, campaign);
  const row = tally[key] || { region, campaign, promoted: 0, rejected: 0, agedOut: 0 };
  row[field] = Math.max(0, row[field] + by);
  tally[key] = row;
  return row;
}

/* One row per state and brief, with the signals now on hold added in.
   pull = on hold + promoted + aged out: the signals a reviewer judged to be real. */
export function tallyRows(deskState) {
  const rows = new Map();
  const rowFor = (region, campaign) => {
    const key = tallyKey(region, campaign);
    if (!rows.has(key)) rows.set(key, { region, campaign, held: 0, promoted: 0, rejected: 0, agedOut: 0, pull: 0 });
    return rows.get(key);
  };
  for (const row of Object.values(deskState.tally)) {
    const out = rowFor(row.region, row.campaign);
    for (const field of TALLY_COUNTS) out[field] += row[field];
  }
  for (const hold of Object.values(deskState.holds)) rowFor(hold.region, hold.campaign).held += 1;
  for (const row of rows.values()) row.pull = row.held + row.promoted + row.agedOut;
  return [...rows.values()].sort((a, b) => a.region.localeCompare(b.region) || a.campaign.localeCompare(b.campaign));
}

export function exportFileName(now = new Date()) {
  return `draft-signals-desk-${now.toISOString().slice(0, 10)}.json`;
}

export function buildDeskFile(deskState, now = new Date()) {
  return {
    kind: DESK_FILE_KIND,
    version: DESK_FILE_VERSION,
    savedAt: now.toISOString(),
    about: 'Private working file of the Signal Review Desk: holds, the internal tally by state and stripped receipt drafts. Keep it under .local/exports/. Never commit it, never publish a number from it.',
    holds: Object.entries(deskState.holds)
      .map(([id, hold]) => ({ id, campaign: hold.campaign, region: hold.region, heldAt: hold.heldAt }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    tally: Object.values(deskState.tally)
      .map((row) => ({ region: row.region, campaign: row.campaign, promoted: row.promoted, rejected: row.rejected, agedOut: row.agedOut }))
      .sort((a, b) => tallyKey(a.region, a.campaign).localeCompare(tallyKey(b.region, b.campaign))),
    drafts: deskState.drafts.map((draft) => ({
      id: draft.id, campaign: draft.campaign, region: draft.region, kind: draft.kind,
      sourceUrl: draft.sourceUrl, note: draft.note, promotedAt: draft.promotedAt
    }))
  };
}

/* Reads a file saved by buildDeskFile(). Throws a plain-language Error for anything else, so a
   wrong file (a volunteer export, say) is refused instead of half-loaded. */
export function parseDeskFile(value) {
  const fail = (why) => { throw new Error(`Not a Signal Review Desk file: ${why}.`); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('it is not a JSON object');
  if (value.kind !== DESK_FILE_KIND) fail(`its "kind" is not "${DESK_FILE_KIND}"`);
  if (value.version !== DESK_FILE_VERSION) fail(`its version is ${JSON.stringify(value.version)}, and this desk reads version ${DESK_FILE_VERSION}`);
  for (const list of ['holds', 'tally', 'drafts']) {
    if (!Array.isArray(value[list])) fail(`"${list}" is not a list`);
    if (value[list].length > DESK_FILE_LIMIT) fail(`"${list}" has more than ${DESK_FILE_LIMIT} entries`);
  }
  const isIso = (v) => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
  const routed = (entry, where) => {
    if (!entry || typeof entry !== 'object') fail(`an entry in "${where}" is not an object`);
    if (!CAMPAIGN_SHAPE.test(entry.campaign || '')) fail(`an entry in "${where}" has no valid brief`);
    if (!REGION_SHAPE.test(entry.region || '')) fail(`an entry in "${where}" has no valid state code`);
  };

  const state = emptyDeskState();
  for (const hold of value.holds) {
    routed(hold, 'holds');
    if (!SIGNAL_ID_SHAPE.test(hold.id || '')) fail('a hold has no valid signal ID');
    if (!isIso(hold.heldAt)) fail('a hold has no valid date');
    state.holds[hold.id] = { campaign: hold.campaign, region: hold.region, heldAt: hold.heldAt };
  }
  for (const row of value.tally) {
    routed(row, 'tally');
    for (const field of TALLY_COUNTS) {
      if (!Number.isInteger(row[field]) || row[field] < 0 || row[field] > 1_000_000) fail(`a tally row has no valid "${field}" count`);
    }
    const key = tallyKey(row.region, row.campaign);
    if (state.tally[key]) fail('the tally lists one state and brief twice');
    state.tally[key] = { region: row.region, campaign: row.campaign, promoted: row.promoted, rejected: row.rejected, agedOut: row.agedOut };
  }
  for (const draft of value.drafts) {
    routed(draft, 'drafts');
    if (!SIGNAL_ID_SHAPE.test(draft.id || '')) fail('a draft has no valid signal ID');
    if (!KINDS.includes(draft.kind)) fail('a draft has no valid kind');
    if (typeof draft.sourceUrl !== 'string' || (draft.sourceUrl && !safeHttpsUrl(draft.sourceUrl)) || draft.sourceUrl.length > 500) fail('a draft has an invalid link');
    if (typeof draft.note !== 'string' || draft.note.length > 500) fail('a draft has an invalid note');
    if (!isIso(draft.promotedAt)) fail('a draft has no valid date');
    state.drafts.push({
      id: draft.id, campaign: draft.campaign, region: draft.region, kind: draft.kind,
      sourceUrl: draft.sourceUrl, note: draft.note, promotedAt: draft.promotedAt
    });
  }
  return state;
}

/* The receipt draft for one promoted signal, and the prefilled address of the public receipt
   form. The form has five required fields. A signal can fill three at most (brief, state and
   source link); the reviewer adds the company name and the source's exact wording after
   opening the source. The note is never put in the address: it stays on this page as the
   reviewer's own reminder. */
export function buildReceiptDraft(draft, { campaignTitle = '', regionName = '', shareReceiptUrl = '' } = {}) {
  const sourceUrl = safeHttpsUrl(draft.sourceUrl);
  const stillNeeded = ['Company or hiring platform name', 'The exact wording from the source, with the date you read it'];
  if (!sourceUrl) stillNeeded.unshift('A public https:// link to the source (this signal has none)');
  if (!campaignTitle) stillNeeded.unshift('Related campaign (this desk could not look up the brief\'s title)');
  if (!regionName) stillNeeded.unshift('State (this desk could not look up the state\'s name)');
  const filled = [campaignTitle, regionName, sourceUrl].filter(Boolean).length;

  const lines = [
    'Filled in on the GitHub form:',
    campaignTitle ? `  Related campaign: ${campaignTitle}` : null,
    regionName ? `  State: ${regionName}` : null,
    sourceUrl ? `  Source link: ${sourceUrl}` : null,
    filled === 0 ? '  (nothing)' : null,
    '',
    'Still needed on the form:',
    ...stillNeeded.map((item) => `  ${item}`),
    '',
    'Reviewer note (stays on this computer, not sent to GitHub):',
    `  Credit: collective, by state${regionName ? ` (${regionName})` : ''}. No individual is named.`,
    `  Kind: ${draft.kind === 'example' ? 'a public example' : 'affects the sender'}`,
    `  Stripped note: ${draft.note || '(none)'}`
  ].filter((line) => line !== null);

  let issueUrl = '';
  const base = safeHttpsUrl(shareReceiptUrl);
  if (base) {
    const url = new URL(base);
    if (campaignTitle) url.searchParams.set('campaign', campaignTitle);
    if (regionName) url.searchParams.set('jurisdiction', regionName);
    if (sourceUrl) url.searchParams.set('source_url', sourceUrl);
    issueUrl = url.href;
  }
  return { text: lines.join('\n'), issueUrl, filled, total: RECEIPT_FORM_FIELD_COUNT };
}

/* Coordinates in-flight deletes and session invalidation across sign-out and project switches.
   Kept pure so tests/test_signal_desk.mjs can exercise serialization and stale cancellation. */
export function createDeleteCoordinator() {
  let inFlight = null;
  let sessionGen = 0;
  return {
    get gen() { return sessionGen; },
    get inFlight() { return inFlight; },
    invalidate() { sessionGen += 1; },
    async flush(sendIfPending) {
      if (inFlight) await inFlight;
      if (sendIfPending) await sendIfPending();
    },
    async run(task) {
      const gen = sessionGen;
      const isStale = () => sessionGen !== gen;
      const promise = Promise.resolve().then(() => task(isStale));
      inFlight = promise;
      try {
        return await promise;
      } finally {
        if (inFlight === promise) inFlight = null;
      }
    }
  };
}

/* ======================================================================================
   The desk. Everything below needs a page.
   ====================================================================================== */

if (typeof document !== 'undefined') startDesk();

function startDesk() {
  const SESSION_CONFIG_KEY = 'le_organizer_firebase_config';
  const $ = (id) => document.getElementById(id);

  const els = {
    fileWarning: $('file-protocol-warning'),
    switchStatus: $('switch-status'),
    firebaseConfigInput: $('firebase-config-input'),
    useEmulatorsCheckbox: $('use-emulators-checkbox'),
    connectFirebaseBtn: $('connect-firebase-btn'),
    clearConfigBtn: $('clear-config-btn'),
    authEmailInput: $('auth-email-input'),
    authPasswordInput: $('auth-password-input'),
    signinEmailBtn: $('signin-email-btn'),
    signinGoogleBtn: $('signin-google-btn'),
    signoutBtn: $('signout-btn'),
    authStatusBox: $('auth-status-box'),
    fetchBtn: $('fetch-signals-btn'),
    fetchMoreBtn: $('fetch-more-btn'),

    kpiReview: $('kpi-review'),
    kpiHeld: $('kpi-held'),
    kpiContact: $('kpi-contact'),
    kpiRetentionCard: $('kpi-retention-card'),
    kpiRetention: $('kpi-retention'),
    filterSelect: $('queue-filter-select'),
    queueCounter: $('queue-counter'),
    listsWarning: $('lists-warning'),
    triageWrap: $('signal-triage-wrap'),
    card: $('signal-card'),
    promoteBtn: $('btn-promote'),
    holdBtn: $('btn-hold'),
    undoBtn: $('btn-undo'),
    deleteBtn: $('btn-delete'),
    shortcutsToggle: $('shortcuts-toggle'),
    pendingBox: $('pending-delete-box'),
    pendingText: $('pending-delete-text'),
    pendingCountdown: $('pending-delete-countdown'),
    pendingUndoBtn: $('pending-undo-btn'),
    feedback: $('triage-feedback'),

    tallyBody: $('tally-body'),
    deskFileInput: $('desk-file-input'),
    exportBtn: $('export-desk-btn'),
    deskFileStatus: $('desk-file-status'),
    goneHoldsBox: $('gone-holds-box'),
    goneHoldsText: $('gone-holds-text'),
    settleHoldsBtn: $('settle-holds-btn'),

    draftSelect: $('draft-select'),
    draftPreview: $('draft-preview'),
    draftLink: $('draft-issue-link'),
    draftRemoveBtn: $('draft-remove-btn'),
    draftStatus: $('draft-status')
  };

  if (location.protocol.startsWith('http') && els.fileWarning) els.fileWarning.hidden = true;
  // The page states these two numbers in words; keep them equal to the constants above.
  $('delete-delay-seconds').textContent = String(DELETE_DELAY_SECONDS);
  els.fetchMoreBtn.textContent = `Fetch the Next ${FETCH_PAGE_SIZE}`;
  $('fetch-page-size').textContent = String(FETCH_PAGE_SIZE);

  const deleteQueue = createDeleteCoordinator();

  const state = {
    firebase: null,
    signals: [],          // fetched, not yet deleted, oldest first
    lastDoc: null,        // paging cursor
    reachedEnd: false,
    desk: emptyDeskState(),
    dirty: false,         // local changes not yet saved to a file
    campaigns: new Map(), // slug -> { title, shareReceiptUrl }
    regions: new Map(),   // code -> name
    filter: 'review',
    pending: null,        // a delete that is counting down
    lastLocal: null,      // the last hold, release or strip, for Undo
    listsTried: false,    // true once the brief and state lists have been asked for
    shortcutsOn: false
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

  function setFeedback(message, tone = '') {
    els.feedback.textContent = message;
    els.feedback.dataset.tone = tone;
    els.feedback.hidden = !message;
  }

  function setAuthStatus(tone, ...nodes) {
    els.authStatusBox.dataset.tone = tone;
    els.authStatusBox.replaceChildren(...nodes);
  }

  const isAdmin = () => Boolean(state.firebase?.isAdmin);
  const regionLabel = (code) => (state.regions.has(code) ? `${state.regions.get(code)} (${code})` : code);
  const campaignLabel = (slug) => state.campaigns.get(slug)?.title || slug;
  const isHeld = (signal) => Object.prototype.hasOwnProperty.call(state.desk.holds, signal.id);
  const markDirty = () => { state.dirty = true; };

  /* ---- Context: which briefs and states exist, and where the hub's config lives ---- */

  async function fetchSameOriginJson(path) {
    const url = new URL(path, document.baseURI);
    if (url.origin !== location.origin) throw new Error('Cross-origin paths are blocked.');
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function loadContext() {
    try {
      const catalog = await fetchSameOriginJson('../public/catalog.json');
      for (const item of Array.isArray(catalog?.items) ? catalog.items : []) {
        if (typeof item?.slug !== 'string' || !CAMPAIGN_SHAPE.test(item.slug)) continue;
        state.campaigns.set(item.slug, {
          title: typeof item.title === 'string' ? item.title : item.slug,
          shareReceiptUrl: safeHttpsUrl(item.community?.shareReceiptUrl)
        });
      }
    } catch {
      // Without the catalog no signal is called "unknown brief"; the card says so.
    }
    try {
      const coverage = await fetchSameOriginJson('../public/coverage.json');
      for (const region of Array.isArray(coverage?.regions) ? coverage.regions : []) {
        if (typeof region?.code === 'string' && typeof region?.name === 'string') state.regions.set(region.code, region.name);
      }
    } catch {
      // Same for states.
    }
  }

  /* The site-wide switch names the config module brief pages use, relative to a brief page.
     The same module is the right one for this desk. */
  async function loadSwitchAndConfig() {
    let configModule = '../public/firebase-config.js';
    try {
      const intake = await fetchSameOriginJson('../firebase/brief-intake.json');
      const mode = intake?.mode === 'firebase' ? 'firebase' : 'static';
      els.switchStatus.textContent = mode === 'firebase'
        ? 'Brief pages are set to "firebase": the form is on, and new signals can arrive.'
        : 'Brief pages are set to "static": the form is off and visitors are sent to the public GitHub form. Signals already stored can still be reviewed here.';
      if (typeof intake?.firebaseConfig === 'string' && /^\.\.\/\.\.\/[A-Za-z0-9_./-]+\.m?js$/.test(intake.firebaseConfig) && !intake.firebaseConfig.slice(6).includes('..')) {
        configModule = `../public/${intake.firebaseConfig.slice(6)}`;
      }
    } catch {
      els.switchStatus.textContent = 'No firebase/brief-intake.json found: brief pages are in "static" mode.';
    }
    try {
      const mod = await import(new URL(configModule, document.baseURI).href);
      if (mod.FIREBASE_CONFIG?.projectId) {
        els.firebaseConfigInput.value = JSON.stringify(mod.FIREBASE_CONFIG, null, 2);
        if (mod.USE_FIREBASE_EMULATORS) els.useEmulatorsCheckbox.checked = true;
        return;
      }
    } catch {
      // Fall through to the session copy.
    }
    const cached = sessionStorage.getItem(SESSION_CONFIG_KEY);
    if (cached) els.firebaseConfigInput.value = cached;
  }

  /* ---- Firebase session ---- */

  async function connectFirebase() {
    const raw = els.firebaseConfigInput.value.trim();
    if (!raw) {
      setAuthStatus('warn', el('span', {}, 'Paste a Firebase Web Config JSON object first.'));
      return;
    }
    let config;
    try {
      config = JSON.parse(raw);
      if (!config?.projectId || !config?.apiKey) throw new Error('Config must include apiKey and projectId.');
    } catch (err) {
      setAuthStatus('warn', el('span', {}, `Invalid Firebase config JSON: ${err.message}`));
      return;
    }

    sessionStorage.setItem(SESSION_CONFIG_KEY, JSON.stringify(config, null, 2));
    setAuthStatus('', el('span', {}, 'Loading Firebase SDK…'));

    const [
      { initializeApp, getApps, deleteApp },
      {
        getAuth, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup,
        signOut, onAuthStateChanged, connectAuthEmulator
      },
      {
        getFirestore, collection, query, orderBy, limit, startAfter, getDocs, doc, deleteDoc,
        connectFirestoreEmulator
      }
    ] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js')
    ]);

    for (const existing of getApps()) await deleteApp(existing);

    const app = initializeApp(config, 'signal-desk');
    const auth = getAuth(app);
    const db = getFirestore(app);
    if (els.useEmulatorsCheckbox.checked) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }

    if (state.firebase) clearSignals();
    state.firebase = {
      auth, db, projectId: config.projectId, user: null, isAdmin: false,
      fns: {
        signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut,
        collection, query, orderBy, limit, startAfter, getDocs, doc, deleteDoc
      }
    };
    render();

    onAuthStateChanged(auth, async (user) => {
      if (!state.firebase || state.firebase.auth !== auth) return;
      state.firebase.user = user;
      if (!user) {
        state.firebase.isAdmin = false;
        els.signoutBtn.hidden = true;
        clearSignals();
        setAuthStatus('', el('span', {}, `Connected to "${config.projectId}". Sign in with an organizer account.`));
        render();
        return;
      }
      els.signoutBtn.hidden = false;
      try {
        const tokenRes = await user.getIdTokenResult(true);
        state.firebase.isAdmin = tokenRes?.claims?.admin === true;
        if (state.firebase.isAdmin) {
          setAuthStatus('ok',
            el('strong', {}, `Signed in as ${user.email || user.uid} (admin: true)`),
            el('span', {}, `Project: ${config.projectId}. Signal read and delete rules unlocked.`)
          );
        } else {
          setAuthStatus('warn',
            el('strong', {}, `Signed in as ${user.email || user.uid}, but admin claim is missing.`),
            el('code', {}, `node scripts/set_admin_claim.mjs --project ${config.projectId} --email ${user.email || '<your-email>'} --admin true`)
          );
        }
      } catch (err) {
        setAuthStatus('warn', el('span', {}, `Could not inspect ID token claims: ${err.message}`));
      }
      render();
    });
  }

  /* Signals leave this page's memory when the organizer signs out. A delete that is still
     counting down is dropped, never sent: the signal stays in Firestore. */
  function clearSignals() {
    cancelPendingTimers();
    deleteQueue.invalidate();
    state.pending = null;
    state.signals = [];
    state.lastDoc = null;
    state.reachedEnd = false;
    state.lastLocal = null;
  }

  async function fetchSignals({ more = false } = {}) {
    if (!isAdmin()) return;
    const { db, fns } = state.firebase;
    const gen = deleteQueue.gen;
    setAuthStatus('', el('span', {}, 'Fetching signals from Firestore…'));
    try {
      await flushPending();
      if (deleteQueue.gen !== gen || !isAdmin()) return;
      const parts = [fns.collection(db, SIGNAL_COLLECTION), fns.orderBy('createdAt', 'asc')];
      if (more && state.lastDoc) parts.push(fns.startAfter(state.lastDoc));
      parts.push(fns.limit(FETCH_PAGE_SIZE));
      const snap = await fns.getDocs(fns.query(...parts));
      if (deleteQueue.gen !== gen || !isAdmin()) return;
      const fetched = snap.docs.map((d) => normalizeSignal(d.id, d.data()));
      if (!more) {
        state.signals = [];
        state.lastDoc = null;
      }
      const have = new Set(state.signals.map((s) => s.id));
      for (const signal of fetched) if (!have.has(signal.id)) state.signals.push(signal);
      if (snap.docs.length) state.lastDoc = snap.docs[snap.docs.length - 1];
      state.reachedEnd = snap.docs.length < FETCH_PAGE_SIZE;
      state.lastLocal = null;
      setAuthStatus('ok', el('strong', {}, state.reachedEnd
        ? `Fetched ${fetched.length} signal(s), oldest first. That is all of them.`
        : `Fetched the ${more ? 'next' : 'oldest'} ${fetched.length} signals. There may be more: use Fetch the Next ${FETCH_PAGE_SIZE}.`));
    } catch (err) {
      if (deleteQueue.gen !== gen) return;
      setAuthStatus('warn', el('span', {}, `Firestore query failed: ${err.message}`));
    }
    render();
  }

  /* Holds whose signal is no longer in Firestore: deleted from another computer, or aged out.
     They are only known once every signal has been fetched, so a hold on a later page is never
     mistaken for one. Nothing is changed until the organizer settles them, because a desk file
     loaded against the wrong project would otherwise lose every hold in it. */
  function goneHolds() {
    if (!isAdmin() || !state.reachedEnd) return [];
    const present = new Set(state.signals.map((s) => s.id));
    if (state.pending) present.add(state.pending.signal.id);
    return Object.keys(state.desk.holds).filter((id) => !present.has(id));
  }

  function settleGoneHolds() {
    const gone = goneHolds();
    if (!gone.length) return;
    for (const id of gone) {
      const hold = state.desk.holds[id];
      bumpTally(state.desk.tally, hold.region, hold.campaign, 'agedOut');
      delete state.desk.holds[id];
    }
    markDirty();
    els.deskFileStatus.textContent = `${plural(gone.length, 'hold', 'holds')} settled: the tally now counts ${gone.length === 1 ? 'it' : 'them'} as aged out. Save the desk file to keep that.`;
    render();
  }

  /* ---- The queue ---- */

  const FILTERS = {
    review: (signal) => !isHeld(signal),
    held: (signal) => isHeld(signal),
    contact: (signal) => findSignalMatches(working(signal)).personal,
    unknown: (signal) => { const c = classifySignal(signal, state); return c.unknownCampaign || c.unknownRegion || c.unknownKind; },
    retention: (signal) => ['past', 'nearing'].includes(retentionState(signal).state)
  };

  const working = (signal) => (signal.stripped ? { ...signal, ...signal.stripped } : signal);
  const visible = () => state.signals.filter(FILTERS[state.filter] || FILTERS.review);
  const current = () => visible()[0] || null;

  /* Hold and Promote put a signal's brief and state into the tally, so both need the lists of
     real briefs and states. Without them a made-up brief could not be told from a real one. */
  const listsLoaded = () => state.campaigns.size > 0 && state.regions.size > 0;

  function countable(signal) {
    if (!signal || !listsLoaded()) return false;
    const c = classifySignal(signal, state);
    return !c.unknownCampaign && !c.unknownRegion && !c.unknownKind;
  }

  function canPromote(signal) {
    if (!signal || !isAdmin()) return false;
    return Boolean(signal.stripped) && signal.confirmed === true && countable(signal);
  }

  /* ---- Actions ---- */

  function strip(signal) {
    const before = signal.stripped || null;
    const finds = findSignalMatches(signal);
    signal.stripped = stripSignal(signal);
    signal.confirmed = false;
    state.lastLocal = { type: 'strip', id: signal.id, before };
    const removed = finds.flags.filter((flag) => flag.personal).map((flag) => flag.label);
    setFeedback(removed.length
      ? `Removed from the working copy: ${removed.join(', ')}. Names and other identifying details are not detected, so read the link and the note before you confirm.`
      : 'No email address, phone number or personal profile link was found. Names and other identifying details are not detected, so read the link and the note before you confirm.', 'ok');
    render();
    $('confirm-read-checkbox')?.focus();
  }

  function hold(signal) {
    if (!signal || isHeld(signal)) return;
    if (!countable(signal)) {
      setFeedback(listsLoaded()
        ? 'This signal names a brief, a state or a kind this checkout does not know, so it cannot be counted. Delete it.'
        : 'The lists of briefs and states could not be loaded, so nothing can be counted yet. Serve this page from the repository root and reload.', 'warn');
      return;
    }
    state.desk.holds[signal.id] = { campaign: signal.campaign, region: signal.region, heldAt: new Date().toISOString() };
    state.lastLocal = { type: 'hold', id: signal.id };
    markDirty();
    setFeedback(`On hold and counted for ${regionLabel(signal.region)}. The signal stays in Firestore; the hold is recorded on this computer only. Save the desk file to keep it.`, 'ok');
    render();
  }

  function release(signal) {
    if (!signal || !isHeld(signal)) return;
    const previous = state.desk.holds[signal.id];
    delete state.desk.holds[signal.id];
    state.lastLocal = { type: 'release', id: signal.id, previous };
    markDirty();
    setFeedback('Hold released. The signal is back in the review queue and no longer counted.', 'ok');
    render();
  }

  function cancelPendingTimers() {
    if (!state.pending) return;
    clearTimeout(state.pending.timerId);
    clearInterval(state.pending.tickId);
  }

  /* Promote and Delete both end in a Firestore delete. Neither sends it at once. */
  async function scheduleDelete(signal, action) {
    if (!signal || !isAdmin() || state.pending?.sending) return;
    if (action === 'promote' && !canPromote(signal)) {
      setFeedback('Promote is off until you click Strip Contact Details and tick the box saying you have read the link and the note.', 'warn');
      return;
    }
    const gen = deleteQueue.gen;
    await flushPending();
    if (deleteQueue.gen !== gen || !isAdmin()) return;
    const index = state.signals.indexOf(signal);
    if (index === -1) return;
    state.signals.splice(index, 1);
    state.lastLocal = null;

    const pending = {
      signal, action, index, wasHeld: isHeld(signal), counted: countable(signal),
      deadline: Date.now() + DELETE_DELAY_SECONDS * 1000,
      timerId: 0, tickId: 0
    };
    pending.timerId = setTimeout(() => { sendPending(); }, DELETE_DELAY_SECONDS * 1000);
    pending.tickId = setInterval(renderPending, 500);
    state.pending = pending;
    setFeedback('');
    render();
  }

  function restorePending() {
    const { signal, index } = state.pending;
    state.signals.splice(Math.min(index, state.signals.length), 0, signal);
    state.pending = null;
  }

  /* Sends the delete that is counting down, now. Local counts change only once Firestore has
     confirmed it, so the tally never claims a deletion that did not happen. */
  async function sendPending() {
    if (deleteQueue.inFlight) {
      await deleteQueue.inFlight;
      if (!state.pending || state.pending.sending) return;
    }
    const pending = state.pending;
    if (!pending || pending.sending) return;
    pending.sending = true;
    cancelPendingTimers();
    renderButtons();
    renderPending();
    const { signal, action, wasHeld, counted } = pending;
    await deleteQueue.run(async (isStale) => {
      try {
        const { db, fns } = state.firebase;
        await fns.deleteDoc(fns.doc(db, SIGNAL_COLLECTION, signal.id));
      } catch (err) {
        if (state.pending === pending) restorePending();
        if (isStale()) return;
        setFeedback(`Delete failed, so the signal is back in the queue and nothing was counted: ${err.message}`, 'warn');
        render();
        return;
      }
      if (state.pending === pending) state.pending = null;
      if (isStale()) return;
      if (wasHeld) delete state.desk.holds[signal.id];
      if (action === 'promote') {
        const copy = working(signal);
        bumpTally(state.desk.tally, signal.region, signal.campaign, 'promoted');
        state.desk.drafts.unshift({
          id: signal.id, campaign: signal.campaign, region: signal.region, kind: signal.kind,
          sourceUrl: copy.sourceUrl, note: copy.note, promotedAt: new Date().toISOString()
        });
        setFeedback(`Promoted and deleted from Firestore. The stripped draft for ${regionLabel(signal.region)} is in panel 4. Save the desk file to keep it.`, 'ok');
      } else if (wasHeld) {
        bumpTally(state.desk.tally, signal.region, signal.campaign, 'agedOut');
        setFeedback('Deleted from Firestore for good. It was on hold, so the tally keeps counting it as aged out.', 'ok');
      } else if (counted) {
        bumpTally(state.desk.tally, signal.region, signal.campaign, 'rejected');
        setFeedback('Deleted from Firestore for good and counted as rejected.', 'ok');
      } else {
        // A made-up brief or state is discarded without a tally row, so a flood of junk names
        // cannot fill the desk file.
        setFeedback('Deleted from Firestore for good. It named a brief, a state or a kind this checkout does not know, so it was not counted.', 'ok');
      }
      if (action === 'promote' || wasHeld || counted) markDirty();
      render();
    });
  }

  async function flushPending() {
    await deleteQueue.flush(() => (state.pending ? sendPending() : null));
  }

  function undo() {
    if (state.pending && !state.pending.sending) {
      cancelPendingTimers();
      const kept = state.pending.signal;
      restorePending();
      setFeedback('Kept. Nothing was sent to Firestore and nothing was counted.', 'ok');
      render();
      els.triageWrap.querySelector('button:not([disabled])')?.focus();
      return kept;
    }
    const last = state.lastLocal;
    state.lastLocal = null;
    const signal = last ? state.signals.find((s) => s.id === last.id) : null;
    if (last?.type === 'hold' && signal) {
      delete state.desk.holds[signal.id];
      setFeedback('Hold undone.', 'ok');
    } else if (last?.type === 'release' && signal) {
      state.desk.holds[signal.id] = last.previous;
      setFeedback('The signal is on hold again.', 'ok');
    } else if (last?.type === 'strip' && signal) {
      signal.stripped = last.before;
      signal.confirmed = false;
      setFeedback('The working copy is back as it was fetched.', 'ok');
    } else {
      setFeedback('Nothing to undo. A delete that has already been sent cannot be taken back.', 'warn');
      return null;
    }
    markDirty();
    render();
    return signal;
  }

  /* ---- Rendering ---- */

  function badge(label, tone) {
    return el('span', { class: 'retention-badge', 'data-tone': tone }, label);
  }

  function highlighted(value, matches) {
    const frag = document.createDocumentFragment();
    for (const segment of highlightSegments(value, matches)) {
      frag.append(segment.match ? el('mark', { class: 'signal-match' }, segment.text) : segment.text);
    }
    return frag;
  }

  function fieldRow(label, ...content) {
    return el('div', { class: 'signal-field-row' }, el('dt', {}, label), el('dd', {}, ...content));
  }

  function renderCard() {
    const list = visible();
    const signal = list[0] || null;
    const total = list.length;
    els.card.replaceChildren();

    if (!signal) {
      els.queueCounter.textContent = isAdmin() ? '0 signals in this view' : 'Not signed in';
      const message = !isAdmin()
        ? 'Sign in with an organizer account in panel 1, then fetch signals.'
        : state.signals.length
          ? 'Nothing left in this view. Choose another view above, or fetch again.'
          : 'No signals loaded. Fetch signals in panel 1. An empty result means there is nothing to review.';
      els.card.append(el('p', { class: 'status-line' }, message));
      return;
    }

    els.queueCounter.textContent = `Signal 1 of ${total} in this view · oldest first`;
    const copy = working(signal);
    const finds = findSignalMatches(copy);
    const original = findSignalMatches(signal);
    const kind = classifySignal(signal, state);
    const retention = retentionState(signal);
    const created = signal.createdMs === null ? 'no date' : new Date(signal.createdMs).toISOString().slice(0, 10);

    const head = el('div', { class: 'signal-card-head' },
      el('span', { class: 'signal-id' }, `ID ${signal.id}`),
      el('span', {}, `Sent ${created}${retention.ageDays === null ? '' : ` · ${plural(retention.ageDays, 'day', 'days')} old`}`)
    );
    const badges = el('div', { class: 'signal-badges' });
    if (isHeld(signal)) badges.append(badge('ON HOLD', ''));
    if (retention.state === 'past') badges.append(badge('PAST 12M · DELETE', 'warn'));
    if (retention.state === 'nearing') badges.append(badge(`NEARING 12M · ${plural(retention.daysLeft, 'DAY', 'DAYS')} LEFT`, 'warn'));
    if (kind.unknownCampaign) badges.append(badge('UNKNOWN BRIEF · DELETE', 'warn'));
    if (kind.unknownRegion) badges.append(badge('UNKNOWN STATE CODE · DELETE', 'warn'));
    if (kind.unknownKind) badges.append(badge('UNKNOWN KIND · DELETE', 'warn'));
    if (original.personal && !signal.stripped) badges.append(badge('CONTACT DETAILS FOUND', 'warn'));

    const safeLink = safeHttpsUrl(copy.sourceUrl);
    const linkCell = [];
    if (copy.sourceUrl) {
      linkCell.push(el('span', { class: 'signal-link-text' }, highlighted(copy.sourceUrl, finds.matches)));
      if (safeLink && !finds.flags.length) {
        linkCell.push(' ', el('a', { class: 'quiet-jump-link', href: safeLink, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, 'Open in a new tab'));
      }
    } else {
      linkCell.push(signal.stripped?.linkDropped ? 'Removed from the working copy (it was a personal profile or carried a contact detail)' : 'None given');
    }

    const fields = el('dl', { class: 'signal-fields' },
      fieldRow('Brief', kind.unknownCampaign ? `${signal.campaign} (not a brief in this checkout)` : `${campaignLabel(signal.campaign)} · ${signal.campaign}`),
      fieldRow('State', kind.unknownRegion ? `${signal.region} (not a state code in this checkout)` : regionLabel(signal.region)),
      fieldRow('Kind', signal.kind === 'example' ? 'I have a public example' : signal.kind === 'affected' ? 'This affects me' : signal.kind || '(empty)'),
      fieldRow('Public link', ...linkCell),
      fieldRow('Note', copy.note ? highlighted(copy.note, finds.matches) : 'None given')
    );

    els.card.append(head);
    if (badges.childNodes.length) els.card.append(badges);
    els.card.append(fields);

    /* The strip step. Promote stays off until it has been clicked and the box is ticked. */
    const stripBox = el('div', { class: 'notice-box', 'data-tone': original.personal && !signal.stripped ? 'warn' : '' });
    if (!signal.stripped) {
      stripBox.append(
        el('strong', {}, original.flags.length ? `Found by the checks: ${original.flags.map((flag) => flag.label).join(', ')}.` : 'The checks found no contact detail.'),
        el('span', {}, 'Highlighted text is what they matched. They cannot find a name, a job title or anything else that identifies a person. Promote is off until you strip the working copy and confirm you have read it.')
      );
      const stripBtn = el('button', { type: 'button', class: 'btn-secondary-sm', id: 'strip-btn' }, 'Strip Contact Details');
      stripBtn.addEventListener('click', () => strip(signal));
      stripBox.append(el('div', { class: 'btn-row' }, stripBtn));
    } else {
      const confirm = el('input', { type: 'checkbox', id: 'confirm-read-checkbox' });
      confirm.checked = signal.confirmed === true;
      confirm.addEventListener('change', () => {
        signal.confirmed = confirm.checked;
        renderButtons();
      });
      stripBox.append(
        el('strong', {}, 'Working copy stripped. The signal in Firestore is unchanged.'),
        finds.flags.length ? el('span', {}, `Still flagged: ${finds.flags.map((flag) => flag.label).join(', ')}.`) : el('span', {}, 'The checks now find nothing in it.'),
        el('label', { class: 'check-row' }, confirm, el('span', {}, 'I have read the link and the note. Nothing left in them names or identifies a person.'))
      );
    }
    els.card.append(stripBox);

    if (retention.state === 'past' && !isHeld(signal)) {
      els.card.append(el('p', { class: 'hint' }, 'Past 12 months, so delete it now. Delete counts it as rejected. If it is real, put it on hold first and then delete it: the tally then keeps it as aged out.'));
    }
    if (isHeld(signal)) {
      const releaseBtn = el('button', { type: 'button', class: 'btn-secondary-sm' }, 'Release Hold');
      releaseBtn.addEventListener('click', () => release(signal));
      els.card.append(el('div', { class: 'btn-row' }, releaseBtn,
        el('span', { class: 'hint' }, 'Deleting a signal that is on hold keeps it in the tally as aged out. Release the hold first if it should not count.')));
    }
  }

  function renderButtons() {
    const signal = current();
    const busy = Boolean(state.pending);
    const sending = Boolean(state.pending?.sending);
    const admin = isAdmin();
    els.promoteBtn.disabled = sending || !canPromote(signal);
    els.holdBtn.disabled = sending || !signal || !admin || isHeld(signal) || !countable(signal);
    els.deleteBtn.disabled = sending || !signal || !admin;
    els.undoBtn.disabled = !(busy && !sending) && !state.lastLocal;
    els.fetchBtn.disabled = !admin;
    els.fetchMoreBtn.disabled = !admin || state.reachedEnd || !state.lastDoc;
    els.exportBtn.disabled = false;
  }

  function renderPending() {
    const pending = state.pending;
    els.pendingBox.hidden = !pending;
    if (!pending) return;
    const what = pending.action === 'promote' ? 'Promoting' : 'Deleting';
    const where = `${regionLabel(pending.signal.region)} · ${campaignLabel(pending.signal.campaign)}`;
    if (pending.sending) {
      els.pendingText.textContent = `${what} the signal for ${where}: sending the delete to Firestore now.`;
      els.pendingCountdown.textContent = '';
      els.pendingUndoBtn.disabled = true;
      return;
    }
    const seconds = Math.max(0, Math.ceil((pending.deadline - Date.now()) / 1000));
    els.pendingText.textContent = `${what} the signal for ${where}. It has not been sent yet.`;
    els.pendingCountdown.textContent = `The delete goes to Firestore in ${plural(seconds, 'second', 'seconds')}. Once it is sent it cannot be taken back.`;
    els.pendingUndoBtn.disabled = false;
  }

  function renderKpis() {
    const count = (name) => state.signals.filter(FILTERS[name]).length;
    els.kpiReview.textContent = String(count('review'));
    els.kpiHeld.textContent = String(count('held'));
    els.kpiContact.textContent = String(count('contact'));
    const aging = count('retention');
    els.kpiRetention.textContent = String(aging);
    els.kpiRetentionCard.dataset.tone = aging ? 'warn' : '';
  }

  function renderTally() {
    const rows = tallyRows(state.desk);
    els.tallyBody.replaceChildren();
    if (!rows.length) {
      els.tallyBody.append(el('tr', {}, el('td', { colspan: '7' }, 'Nothing counted yet. Hold, promote or delete a signal, or load a saved desk file.')));
      return;
    }
    for (const row of rows) {
      els.tallyBody.append(el('tr', {},
        el('td', {}, regionLabel(row.region)),
        el('td', {}, campaignLabel(row.campaign)),
        el('td', { class: 'num' }, String(row.held)),
        el('td', { class: 'num' }, String(row.promoted)),
        el('td', { class: 'num' }, String(row.agedOut)),
        el('td', { class: 'num' }, String(row.pull)),
        el('td', { class: 'num' }, String(row.rejected))
      ));
    }
  }

  function renderGoneHolds() {
    const gone = goneHolds();
    els.goneHoldsBox.hidden = gone.length === 0;
    if (gone.length) {
      els.goneHoldsText.textContent = `${plural(gone.length, 'signal on hold is', 'signals on hold are')} no longer in Firestore (deleted from another computer, or removed after 12 months). Check that you are connected to the project this desk file belongs to before you settle ${gone.length === 1 ? 'it' : 'them'}.`;
    }
  }

  function renderDrafts() {
    const drafts = state.desk.drafts;
    const chosen = els.draftSelect.value;
    els.draftSelect.replaceChildren();
    if (!drafts.length) {
      els.draftSelect.append(el('option', { value: '' }, 'No drafts yet'));
      els.draftSelect.disabled = true;
      els.draftPreview.textContent = 'Promote a signal to draft a receipt. A draft holds the stripped link and note only.';
      els.draftLink.hidden = true;
      els.draftRemoveBtn.disabled = true;
      return;
    }
    els.draftSelect.disabled = false;
    for (const draft of drafts) {
      els.draftSelect.append(el('option', { value: draft.id }, `${regionLabel(draft.region)} · ${campaignLabel(draft.campaign)} · promoted ${draft.promotedAt.slice(0, 10)}`));
    }
    const active = drafts.find((d) => d.id === chosen) || drafts[0];
    els.draftSelect.value = active.id;
    const built = buildReceiptDraft(active, {
      campaignTitle: state.campaigns.get(active.campaign)?.title || '',
      regionName: state.regions.get(active.region) || '',
      shareReceiptUrl: state.campaigns.get(active.campaign)?.shareReceiptUrl || ''
    });
    els.draftPreview.textContent = built.text;
    els.draftLink.hidden = !built.issueUrl;
    if (built.issueUrl) {
      els.draftLink.setAttribute('href', built.issueUrl);
      els.draftLink.textContent = `Open the GitHub Receipt Form (${built.filled} of ${built.total} Fields Filled)`;
    }
    els.draftRemoveBtn.disabled = false;
  }

  function render() {
    els.listsWarning.hidden = !state.listsTried || listsLoaded();
    renderKpis();
    renderCard();
    renderButtons();
    renderPending();
    renderTally();
    renderGoneHolds();
    renderDrafts();
    // A control that was just switched off cannot keep the focus: hand it to the view menu.
    if (document.activeElement?.disabled) els.filterSelect.focus();
  }

  /* ---- Wiring ---- */

  els.connectFirebaseBtn.addEventListener('click', () => {
    connectFirebase().catch((err) => setAuthStatus('warn', el('span', {}, `Firebase connection error: ${err.message}`)));
  });
  els.clearConfigBtn.addEventListener('click', () => {
    sessionStorage.removeItem(SESSION_CONFIG_KEY);
    els.firebaseConfigInput.value = '';
    setAuthStatus('', el('span', {}, 'Cleared sessionStorage Firebase config.'));
  });
  els.signinEmailBtn.addEventListener('click', async () => {
    if (!state.firebase) await connectFirebase().catch(() => {});
    if (!state.firebase) return;
    const email = els.authEmailInput.value.trim();
    const pw = els.authPasswordInput.value;
    if (!email || !pw) {
      setAuthStatus('warn', el('span', {}, 'Enter organizer email and password.'));
      return;
    }
    try {
      await state.firebase.fns.signInWithEmailAndPassword(state.firebase.auth, email, pw);
      els.authPasswordInput.value = '';
    } catch (err) {
      setAuthStatus('warn', el('span', {}, `Sign-in failed: ${err.message}`));
    }
  });
  els.signinGoogleBtn.addEventListener('click', async () => {
    if (!state.firebase) await connectFirebase().catch(() => {});
    if (!state.firebase) return;
    try {
      await state.firebase.fns.signInWithPopup(state.firebase.auth, new state.firebase.fns.GoogleAuthProvider());
    } catch (err) {
      setAuthStatus('warn', el('span', {}, `Google sign-in failed: ${err.message}`));
    }
  });
  els.signoutBtn.addEventListener('click', async () => {
    if (state.firebase) await state.firebase.fns.signOut(state.firebase.auth);
  });
  els.fetchBtn.addEventListener('click', () => fetchSignals());
  els.fetchMoreBtn.addEventListener('click', () => fetchSignals({ more: true }));

  els.filterSelect.addEventListener('change', () => {
    state.filter = Object.prototype.hasOwnProperty.call(FILTERS, els.filterSelect.value) ? els.filterSelect.value : 'review';
    render();
  });

  els.promoteBtn.addEventListener('click', () => scheduleDelete(current(), 'promote'));
  els.holdBtn.addEventListener('click', () => hold(current()));
  els.deleteBtn.addEventListener('click', () => scheduleDelete(current(), 'delete'));
  els.undoBtn.addEventListener('click', undo);
  els.pendingUndoBtn.addEventListener('click', undo);

  /* Single-key shortcuts (WCAG 2.1.4): off until switched on, never with a modifier or a held
     key, and only while focus is inside the review panel or on no control at all. */
  els.shortcutsToggle.addEventListener('change', () => {
    state.shortcutsOn = els.shortcutsToggle.checked;
    for (const hint of document.querySelectorAll('.key-hint')) hint.hidden = !state.shortcutsOn;
  });

  function shortcutAllowedHere() {
    const active = document.activeElement;
    if (!active || active === document.body) return true;
    if (!els.triageWrap.contains(active) || active.isContentEditable) return false;
    if (active.tagName === 'TEXTAREA' || active.tagName === 'SELECT') return false;
    return !(active.tagName === 'INPUT' && active.type !== 'checkbox');
  }

  document.addEventListener('keydown', (event) => {
    if (!state.shortcutsOn || event.repeat) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (!shortcutAllowedHere()) return;
    const key = event.key.toLowerCase();
    const run = { d: () => !els.deleteBtn.disabled && scheduleDelete(current(), 'delete'),
      h: () => !els.holdBtn.disabled && hold(current()),
      p: () => !els.promoteBtn.disabled && scheduleDelete(current(), 'promote'),
      z: () => undo() }[key];
    if (!run) return;
    event.preventDefault();
    run();
  });

  /* The desk file: load, then save. */
  els.deskFileInput.addEventListener('change', async () => {
    const file = els.deskFileInput.files?.[0];
    if (!file) return;
    try {
      const loaded = parseDeskFile(JSON.parse(await file.text()));
      const hadWork = Object.keys(state.desk.holds).length || Object.keys(state.desk.tally).length || state.desk.drafts.length;
      state.desk = loaded;
      state.dirty = false;
      state.lastLocal = null;
      els.deskFileStatus.textContent = `Loaded ${file.name}: ${plural(Object.keys(loaded.holds).length, 'hold', 'holds')}, ${plural(Object.keys(loaded.tally).length, 'tally row', 'tally rows')}, ${plural(loaded.drafts.length, 'draft', 'drafts')}.${hadWork ? ' It replaced what this page held before.' : ''}`;
    } catch (err) {
      els.deskFileStatus.textContent = err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message;
    }
    els.deskFileInput.value = '';
    render();
  });

  els.exportBtn.addEventListener('click', () => {
    const name = exportFileName();
    const blob = new Blob([`${JSON.stringify(buildDeskFile(state.desk), null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    state.dirty = false;
    els.deskFileStatus.textContent = `Saved ${name}. Move it into .local/exports/ and load it here next time. Never commit it.`;
  });

  els.settleHoldsBtn.addEventListener('click', settleGoneHolds);
  els.draftSelect.addEventListener('change', renderDrafts);
  els.draftRemoveBtn.addEventListener('click', () => {
    const id = els.draftSelect.value;
    const before = state.desk.drafts.length;
    state.desk.drafts = state.desk.drafts.filter((draft) => draft.id !== id);
    if (state.desk.drafts.length !== before) {
      markDirty();
      els.draftStatus.textContent = 'Draft removed from this page. The promoted count stays.';
    }
    renderDrafts();
  });

  /* Holds, counts and drafts exist nowhere else until they are saved. */
  window.addEventListener('beforeunload', (event) => {
    if (!state.dirty && !state.pending) return;
    event.preventDefault();
    event.returnValue = '';
  });

  render();
  Promise.all([loadContext().then(() => { state.listsTried = true; }), loadSwitchAndConfig()]).then(render);
}
