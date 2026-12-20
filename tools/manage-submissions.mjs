/* Local-only Organizer Briefing, Redaction & Privacy Desk controller.
   Runs entirely in the browser over a local HTTP server (never deployed to public/). */

import { checkPack, createRegion } from '../public/region.js';
import { checkCampaignPack } from '../public/campaign.js';
import {
  buildDistrictCountsCsv,
  buildLegislativeBriefingMarkdown,
  findErasureMatches,
  normalizeSubmission,
  summarizeSubmissions
} from './submission-packet.mjs';

const SESSION_CONFIG_KEY = 'le_organizer_firebase_config';

const state = {
  region: null,
  regionPack: null,
  campaignPack: null,
  companyLabels: {},
  rawRecords: [],
  normalizedRecords: [],
  summary: null,
  erasurePlan: { matchedRecords: [], docIdsToDelete: [], screenshotPathsToDelete: [], prefixCollision: false, collisionDocIds: [] },
  firebase: null, // { app, auth, db, storage, fns, user, isAdmin }
  canvas: {
    bitmap: null,
    boxes: [],
    dragStart: null,
    dragCurrent: null,
    fileLabel: 'redacted-evidence'
  }
};

const $ = (id) => document.getElementById(id);

const els = {
  fileWarning: $('file-protocol-warning'),
  regionPathInput: $('region-path-input'),
  campaignPathInput: $('campaign-path-input'),
  regionFileInput: $('region-file-input'),
  campaignSlugInput: $('campaign-slug-input'),
  loadContextBtn: $('load-context-btn'),
  contextStatus: $('context-status'),

  tabOffline: $('tab-offline'),
  tabFirebase: $('tab-firebase'),
  panelOffline: $('panel-offline'),
  panelFirebase: $('panel-firebase'),
  submissionsFileInput: $('submissions-file-input'),
  offlineStatus: $('offline-status'),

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
  fetchFirebaseBtn: $('fetch-firebase-btn'),

  kpiSignatures: $('kpi-signatures'),
  kpiFollowups: $('kpi-followups'),
  kpiScreenshots: $('kpi-screenshots'),
  kpiNotes: $('kpi-notes'),
  companyTableBody: $('company-table-body'),
  chamberViewSelect: $('chamber-view-select'),
  districtTableBody: $('district-table-body'),
  districtOverflowNote: $('district-overflow-note'),
  exportChamberSelect: $('export-chamber-select'),
  exportOfficeSelect: $('export-office-select'),
  includeNotesCheckbox: $('include-notes-checkbox'),
  markdownPreview: $('markdown-preview'),
  copyMarkdownBtn: $('copy-markdown-btn'),
  downloadCsvBtn: $('download-csv-btn'),
  exportStatus: $('export-status'),

  screenshotSelect: $('screenshot-select'),
  localImageInput: $('local-image-input'),
  loadStorageImageBtn: $('load-storage-image-btn'),
  undoRedactionBtn: $('undo-redaction-btn'),
  clearRedactionsBtn: $('clear-redactions-btn'),
  downloadRedactedBtn: $('download-redacted-btn'),
  redactStatus: $('redact-status'),
  redactionCanvas: $('redaction-canvas'),

  eraseCodeInput: $('erase-code-input'),
  eraseNameInput: $('erase-name-input'),
  erasePostalInput: $('erase-postal-input'),
  eraseSearchBtn: $('erase-search-btn'),
  eraseDeleteBtn: $('erase-delete-btn'),
  eraseStatus: $('erase-status'),
  erasureResults: $('erasure-results'),
  confirmErasureDialog: $('confirm-erasure-dialog'),
  erasureDialogSummary: $('erasure-dialog-summary')
};

if (location.protocol.startsWith('http') && els.fileWarning) {
  els.fileWarning.hidden = true;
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

function applyRegionPack(pack, sourceLabel) {
  const problems = checkPack(pack);
  if (problems.length) {
    els.contextStatus.textContent = `Region pack invalid (${sourceLabel}): ${problems[0]}`;
    return false;
  }
  state.regionPack = pack;
  state.region = createRegion(pack);
  populateChamberSelectors();
  recomputeAll();
  return true;
}

function applyCampaignPack(pack) {
  const problems = checkCampaignPack(pack);
  if (problems.length) return false;
  state.campaignPack = pack;
  const labels = {};
  for (const opt of pack.companyOptions || []) {
    if (opt?.value && opt?.label) labels[opt.value] = opt.label;
  }
  state.companyLabels = labels;
  recomputeAll();
  return true;
}

async function loadContextFromPaths() {
  const regionPath = els.regionPathInput.value.trim();
  const campaignPath = els.campaignPathInput.value.trim();
  const messages = [];

  if (regionPath) {
    try {
      const url = new URL(regionPath, document.baseURI);
      if (url.origin !== location.origin) throw new Error('Cross-origin region paths are blocked.');
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pack = await res.json();
      if (applyRegionPack(pack, regionPath)) {
        messages.push(`Region ${pack.region.code} (${pack.region.name}) loaded.`);
      }
    } catch (err) {
      messages.push(`Could not load region pack (${err.message}).`);
    }
  }

  if (campaignPath) {
    try {
      const url = new URL(campaignPath, document.baseURI);
      if (url.origin !== location.origin) throw new Error('Cross-origin campaign paths are blocked.');
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cPack = await res.json();
      if (applyCampaignPack(cPack)) {
        messages.push(`Campaign labels loaded from "${cPack.title}".`);
      }
    } catch (err) {
      messages.push(`Campaign labels skipped (${err.message}).`);
    }
  }

  els.contextStatus.textContent = messages.join(' ') || 'Context unchanged.';
}

function populateChamberSelectors() {
  const chambers = state.region?.chambers || [];
  const prevView = els.chamberViewSelect.value;
  const prevExport = els.exportChamberSelect.value;

  els.chamberViewSelect.replaceChildren();
  els.exportChamberSelect.replaceChildren(el('option', { value: '' }, 'All chambers'));

  if (chambers.length === 0) {
    els.chamberViewSelect.append(el('option', { value: '' }, 'No chambers in pack'));
  } else {
    for (const chamber of chambers) {
      els.chamberViewSelect.append(el('option', { value: chamber.key }, chamber.name));
      els.exportChamberSelect.append(el('option', { value: chamber.key }, chamber.name));
    }
    els.chamberViewSelect.value = chambers.some((c) => c.key === prevView) ? prevView : chambers[0].key;
    els.exportChamberSelect.value = chambers.some((c) => c.key === prevExport) ? prevExport : '';
  }
  populateExportOfficeSelect();
}

function populateExportOfficeSelect() {
  const chamberKey = els.exportChamberSelect.value;
  const prevOffice = els.exportOfficeSelect.value;
  els.exportOfficeSelect.replaceChildren(el('option', { value: '' }, 'All offices with activity'));

  const chamberSummary = (state.summary?.byChamber || []).find((c) => c.chamberKey === chamberKey);
  if (chamberSummary) {
    for (const office of chamberSummary.offices) {
      const label = office.holderNames.length
        ? `${office.seatLabel} — ${office.holderNames.join(', ')}`
        : office.seatLabel;
      els.exportOfficeSelect.append(el('option', { value: office.officeId }, label));
    }
    if (chamberSummary.offices.some((o) => o.officeId === prevOffice)) {
      els.exportOfficeSelect.value = prevOffice;
    }
  }
}

function recomputeAll() {
  const regionCode = state.region?.code || '';
  const campaign = els.campaignSlugInput.value.trim();

  state.normalizedRecords = state.rawRecords
    .map(normalizeSubmission)
    .filter((rec) => (!regionCode || rec.region === regionCode)
      && (!campaign || rec.campaign === campaign));

  state.summary = summarizeSubmissions(state.rawRecords, {
    region: state.region,
    regionCode,
    campaign,
    companyLabels: state.companyLabels
  });

  renderRollup();
  renderScreenshotPicker();
  renderExportPreview();
  if (els.eraseCodeInput.value.trim() || els.eraseNameInput.value.trim() || els.erasePostalInput.value.trim()) {
    runErasureSearch();
  }
}

function renderRollup() {
  const s = state.summary;
  els.kpiSignatures.textContent = String(s?.signatureCount ?? 0);
  els.kpiFollowups.textContent = String(s?.followUpCount ?? 0);
  els.kpiScreenshots.textContent = String(s?.screenshotCount ?? 0);
  els.kpiNotes.textContent = String(s?.noteCount ?? 0);

  if (!s || s.byCompany.length === 0) {
    els.companyTableBody.replaceChildren(
      el('tr', {}, el('td', { colspan: '4' }, 'No submissions loaded for this filter.'))
    );
  } else {
    els.companyTableBody.replaceChildren(...s.byCompany.map((row) => el('tr', {},
      el('td', {}, row.label),
      el('td', { class: 'num' }, String(row.signatures)),
      el('td', { class: 'num' }, String(row.followUps)),
      el('td', { class: 'num' }, String(row.screenshots))
    )));
  }

  const chamberKey = els.chamberViewSelect.value;
  const chamber = (s?.byChamber || []).find((c) => c.chamberKey === chamberKey);
  if (!chamber) {
    els.districtTableBody.replaceChildren(
      el('tr', {}, el('td', { colspan: '5' }, 'Load a region pack to see district counts.'))
    );
    els.districtOverflowNote.textContent = '';
  } else {
    const activeRows = chamber.offices.filter(
      (o) => o.confirmedSignatures > 0 || o.splitPostalSignatures > 0 || o.screenshots > 0
    );
    const rowsToRender = activeRows.length ? activeRows : chamber.offices.slice(0, 15);
    els.districtTableBody.replaceChildren(...rowsToRender.map((office) => el('tr', {},
      el('td', {}, office.seatLabel),
      el('td', {}, office.holderNames.join(', ') || 'Vacant / On file'),
      el('td', { class: 'num' }, String(office.confirmedSignatures)),
      el('td', { class: 'num' }, String(office.splitPostalSignatures)),
      el('td', { class: 'num' }, String(office.screenshots))
    )));
    const extras = [];
    if (!activeRows.length && chamber.offices.length > 15) {
      extras.push(`Showing first 15 of ${chamber.offices.length} seats (0 signatures so far).`);
    }
    if (chamber.unlistedPostalSignatures > 0) extras.push(`Unlisted postal codes: ${chamber.unlistedPostalSignatures}`);
    if (chamber.outOfRegionSignatures > 0) extras.push(`Out-of-region codes: ${chamber.outOfRegionSignatures}`);
    els.districtOverflowNote.textContent = extras.join(' · ');
  }
  populateExportOfficeSelect();
}

function renderExportPreview() {
  if (!state.summary) {
    els.markdownPreview.value = '';
    return;
  }
  const md = buildLegislativeBriefingMarkdown(state.summary, state.rawRecords, {
    campaignTitle: state.campaignPack?.title || els.campaignSlugInput.value.trim(),
    regionLabel: state.region?.longName || state.region?.name || '',
    chamberKey: els.exportChamberSelect.value,
    officeId: els.exportOfficeSelect.value,
    includeScrubbedNotes: els.includeNotesCheckbox.checked,
    region: state.region
  });
  els.markdownPreview.value = md;
}

function renderScreenshotPicker() {
  const withShots = state.normalizedRecords.filter((rec) => Boolean(rec.screenshotPath));
  els.screenshotSelect.replaceChildren();
  if (withShots.length === 0) {
    els.screenshotSelect.append(el('option', { value: '' }, 'No screenshots in loaded submissions'));
    els.loadStorageImageBtn.disabled = true;
    return;
  }
  for (const rec of withShots) {
    const label = `#${rec.confirmationCode || 'LOCAL'} · ${rec.postalCode || '??'} · ${rec.company || 'unspecified'} · ${rec.screenshotPath.split('/').pop()}`;
    els.screenshotSelect.append(el('option', { value: rec.screenshotPath }, label));
  }
  els.loadStorageImageBtn.disabled = !(state.firebase?.user && state.firebase?.isAdmin);
}

/* Source Tab Switching */
function switchSourceTab(which) {
  const offline = which === 'offline';
  els.tabOffline.setAttribute('aria-selected', offline ? 'true' : 'false');
  els.tabFirebase.setAttribute('aria-selected', offline ? 'false' : 'true');
  els.panelOffline.hidden = !offline;
  els.panelFirebase.hidden = offline;
}

els.tabOffline.addEventListener('click', () => switchSourceTab('offline'));
els.tabFirebase.addEventListener('click', () => switchSourceTab('firebase'));

/* Offline JSON Import */
els.submissionsFileInput.addEventListener('change', async () => {
  const file = els.submissionsFileInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.entries) ? parsed.entries : (Array.isArray(parsed?.submissions) ? parsed.submissions : null));
    if (!list) throw new Error('Expected a JSON array or { entries: [...] } object.');
    state.rawRecords = list;
    recomputeAll();
    els.offlineStatus.textContent = `Loaded ${list.length} raw record(s) from ${file.name}.`;
  } catch (err) {
    els.offlineStatus.textContent = `Could not parse ${file.name}: ${err.message}`;
  }
});

els.regionFileInput.addEventListener('change', async () => {
  const file = els.regionFileInput.files?.[0];
  if (!file) return;
  try {
    const pack = JSON.parse(await file.text());
    if (applyRegionPack(pack, file.name)) {
      els.contextStatus.textContent = `Loaded local region file ${file.name} (${pack.region.code}).`;
    }
  } catch (err) {
    els.contextStatus.textContent = `Invalid region JSON in ${file.name}: ${err.message}`;
  }
});

els.loadContextBtn.addEventListener('click', loadContextFromPaths);
els.campaignSlugInput.addEventListener('input', recomputeAll);
els.chamberViewSelect.addEventListener('change', renderRollup);
els.exportChamberSelect.addEventListener('change', () => {
  populateExportOfficeSelect();
  renderExportPreview();
});
els.exportOfficeSelect.addEventListener('change', renderExportPreview);
els.includeNotesCheckbox.addEventListener('change', renderExportPreview);

/* Export Buttons */
els.copyMarkdownBtn.addEventListener('click', async () => {
  if (!els.markdownPreview.value) return;
  try {
    await navigator.clipboard.writeText(els.markdownPreview.value);
    els.exportStatus.textContent = 'Briefing Markdown copied to clipboard.';
  } catch (err) {
    els.exportStatus.textContent = `Clipboard unavailable (${err.message}); copy manually from the box above.`;
  }
});

els.downloadCsvBtn.addEventListener('click', () => {
  if (!state.summary) return;
  const csv = buildDistrictCountsCsv(state.summary);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const code = (state.region?.code || 'region').toLowerCase();
  const slug = (els.campaignSlugInput.value.trim() || 'campaign').toLowerCase();
  a.href = url;
  a.download = `${code}-${slug}-district-counts.csv`;
  a.click();
  URL.revokeObjectURL(url);
  els.exportStatus.textContent = `Downloaded ${a.download}.`;
});

/* Canvas Redactor */
function redrawCanvas() {
  const canvas = els.redactionCanvas;
  const ctx = canvas.getContext('2d');
  const { bitmap, boxes, dragStart, dragCurrent } = state.canvas;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!bitmap) {
    ctx.fillStyle = '#EDF2F7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#364152';
    ctx.font = '14px sans-serif';
    ctx.fillText('No screenshot loaded yet.', 20, 40);
    return;
  }

  ctx.drawImage(bitmap, 0, 0);
  ctx.fillStyle = '#11161F';
  for (const box of boxes) {
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }

  if (dragStart && dragCurrent) {
    const rx = Math.min(dragStart.x, dragCurrent.x);
    const ry = Math.min(dragStart.y, dragCurrent.y);
    const rw = Math.abs(dragCurrent.x - dragStart.x);
    const rh = Math.abs(dragCurrent.y - dragStart.y);
    ctx.fillStyle = 'rgba(17, 22, 31, 0.78)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = '#F4C430';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);
  }
}

function updateRedactorButtons() {
  const hasImage = Boolean(state.canvas.bitmap);
  els.undoRedactionBtn.disabled = !hasImage || state.canvas.boxes.length === 0;
  els.clearRedactionsBtn.disabled = !hasImage || state.canvas.boxes.length === 0;
  els.downloadRedactedBtn.disabled = !hasImage;
}

function resetRedactionCanvas() {
  state.canvas.bitmap?.close?.();
  state.canvas.bitmap = null;
  state.canvas.boxes = [];
  state.canvas.dragStart = null;
  state.canvas.dragCurrent = null;
  state.canvas.fileLabel = 'redacted-evidence';
  els.redactionCanvas.width = 640;
  els.redactionCanvas.height = 240;
  redrawCanvas();
  updateRedactorButtons();
  els.redactStatus.textContent = '';
}

function clearSubmissionData() {
  state.rawRecords = [];
  state.normalizedRecords = [];
  state.summary = null;
  state.erasurePlan = {
    matchedRecords: [],
    docIdsToDelete: [],
    screenshotPathsToDelete: [],
    prefixCollision: false,
    collisionDocIds: []
  };
  els.offlineStatus.textContent = '';
  els.exportStatus.textContent = '';
  els.eraseCodeInput.value = '';
  els.eraseNameInput.value = '';
  els.erasePostalInput.value = '';
  els.eraseStatus.textContent = '';
  els.erasureResults.replaceChildren();
  if (els.confirmErasureDialog.open) els.confirmErasureDialog.close();
  resetRedactionCanvas();
  renderRollup();
  renderScreenshotPicker();
  renderExportPreview();
  updateErasureDeleteButton();
}

async function loadBlobIntoRedactor(blob, label) {
  const bitmap = await createImageBitmap(blob);
  state.canvas.bitmap?.close?.();
  state.canvas.bitmap = bitmap;
  state.canvas.boxes = [];
  state.canvas.dragStart = null;
  state.canvas.dragCurrent = null;
  state.canvas.fileLabel = label.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-') || 'redacted-evidence';
  els.redactionCanvas.width = bitmap.width;
  els.redactionCanvas.height = bitmap.height;
  redrawCanvas();
  updateRedactorButtons();
  els.redactStatus.textContent = `Loaded ${label} (${bitmap.width}x${bitmap.height}px). Drag on the image to draw black redaction bars.`;
}

function canvasPointFromPointer(event) {
  const canvas = els.redactionCanvas;
  const rect = canvas.getBoundingClientRect();
  const borderLeft = canvas.clientLeft || 0;
  const borderTop = canvas.clientTop || 0;
  const innerWidth = Math.max(1, canvas.clientWidth || (rect.width - borderLeft * 2));
  const innerHeight = Math.max(1, canvas.clientHeight || (rect.height - borderTop * 2));
  const scaleX = canvas.width / innerWidth;
  const scaleY = canvas.height / innerHeight;
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left - borderLeft) * scaleX)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top - borderTop) * scaleY))
  };
}

els.redactionCanvas.addEventListener('pointerdown', (e) => {
  if (!state.canvas.bitmap) return;
  els.redactionCanvas.setPointerCapture(e.pointerId);
  const pt = canvasPointFromPointer(e);
  state.canvas.dragStart = pt;
  state.canvas.dragCurrent = pt;
  redrawCanvas();
});

els.redactionCanvas.addEventListener('pointermove', (e) => {
  if (!state.canvas.dragStart) return;
  state.canvas.dragCurrent = canvasPointFromPointer(e);
  redrawCanvas();
});

function finishDrag(e) {
  if (!state.canvas.dragStart) return;
  const start = state.canvas.dragStart;
  const end = canvasPointFromPointer(e);
  state.canvas.dragStart = null;
  state.canvas.dragCurrent = null;

  const w = Math.abs(end.x - start.x);
  const h = Math.abs(end.y - start.y);
  if (w >= 4 && h >= 4) {
    state.canvas.boxes.push({
      x: Math.round(Math.min(start.x, end.x)),
      y: Math.round(Math.min(start.y, end.y)),
      w: Math.round(w),
      h: Math.round(h)
    });
  }
  redrawCanvas();
  updateRedactorButtons();
}

els.redactionCanvas.addEventListener('pointerup', finishDrag);
els.redactionCanvas.addEventListener('pointercancel', () => {
  state.canvas.dragStart = null;
  state.canvas.dragCurrent = null;
  redrawCanvas();
});

els.undoRedactionBtn.addEventListener('click', () => {
  state.canvas.boxes.pop();
  redrawCanvas();
  updateRedactorButtons();
});

els.clearRedactionsBtn.addEventListener('click', () => {
  state.canvas.boxes = [];
  redrawCanvas();
  updateRedactorButtons();
});

els.localImageInput.addEventListener('change', async () => {
  const file = els.localImageInput.files?.[0];
  if (!file) return;
  try {
    await loadBlobIntoRedactor(file, file.name);
  } catch (err) {
    els.redactStatus.textContent = `Could not decode image: ${err.message}`;
  }
});

els.downloadRedactedBtn.addEventListener('click', () => {
  const { bitmap, boxes, fileLabel } = state.canvas;
  if (!bitmap) return;
  const offscreen = document.createElement('canvas');
  offscreen.width = bitmap.width;
  offscreen.height = bitmap.height;
  const ctx = offscreen.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  ctx.fillStyle = '#11161F';
  for (const b of boxes) ctx.fillRect(b.x, b.y, b.w, b.h);

  offscreen.toBlob((blob) => {
    if (!blob) {
      els.redactStatus.textContent = 'PNG export failed in this browser.';
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileLabel}-redacted.png`;
    a.click();
    URL.revokeObjectURL(url);
    els.redactStatus.textContent = `Exported ${a.download} (${boxes.length} redaction box(es), EXIF stripped).`;
  }, 'image/png');
});

/* Firebase Connection, Admin Check, Fetch, Storage Fetch & Erasure */
function setAuthStatus(tone, ...nodes) {
  els.authStatusBox.dataset.tone = tone;
  els.authStatusBox.replaceChildren(...nodes);
}

async function initFirebaseSessionConfig() {
  try {
    const mod = await import('../public/firebase-config.js');
    if (mod.FIREBASE_CONFIG?.projectId) {
      els.firebaseConfigInput.value = JSON.stringify(mod.FIREBASE_CONFIG, null, 2);
      if (mod.USE_FIREBASE_EMULATORS) els.useEmulatorsCheckbox.checked = true;
      return;
    }
  } catch {
    // Ignore when firebase-config.js is empty or absent.
  }
  const cached = sessionStorage.getItem(SESSION_CONFIG_KEY);
  if (cached) els.firebaseConfigInput.value = cached;
}

async function connectFirebase() {
  const raw = els.firebaseConfigInput.value.trim();
  if (!raw) {
    setAuthStatus('warn', el('span', {}, 'Paste a Firebase Web Config JSON object first (or populate public/firebase-config.js).'));
    return;
  }
  let config;
  try {
    config = JSON.parse(raw);
    if (!config?.projectId || !config?.apiKey) throw new Error('Config must include at least apiKey and projectId.');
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
      getFirestore, collection, query, where, orderBy, getDocs, doc, deleteDoc,
      connectFirestoreEmulator
    },
    {
      getStorage, ref, getBytes, deleteObject, connectStorageEmulator
    }
  ] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-storage.js')
  ]);

  for (const existing of getApps()) {
    await deleteApp(existing);
  }

  const app = initializeApp(config, 'organizer-desk');
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);

  if (els.useEmulatorsCheckbox.checked) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }

  if (state.firebase && state.firebase.projectId !== config.projectId) {
    clearSubmissionData();
  }

  state.firebase = {
    app,
    auth,
    db,
    storage,
    projectId: config.projectId,
    user: null,
    isAdmin: false,
    fns: {
      signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut,
      collection, query, where, orderBy, getDocs, doc, deleteDoc, ref, getBytes, deleteObject
    }
  };

  onAuthStateChanged(auth, async (user) => {
    if (!state.firebase || state.firebase.auth !== auth) return;
    const prevUid = state.firebase.user?.uid || '';
    state.firebase.user = user;
    if (!user) {
      state.firebase.isAdmin = false;
      els.signoutBtn.hidden = true;
      els.fetchFirebaseBtn.disabled = true;
      if (prevUid) clearSubmissionData();
      else {
        renderScreenshotPicker();
        updateErasureDeleteButton();
      }
      setAuthStatus('', el('span', {}, `Connected to project "${config.projectId}". Sign in with an organizer account.`));
      return;
    }
    if (prevUid && prevUid !== user.uid) {
      clearSubmissionData();
    }

    els.signoutBtn.hidden = false;
    try {
      const tokenRes = await user.getIdTokenResult(true);
      const isAdmin = tokenRes?.claims?.admin === true;
      state.firebase.isAdmin = isAdmin;
      els.fetchFirebaseBtn.disabled = !isAdmin;
      renderScreenshotPicker();
      updateErasureDeleteButton();

      if (isAdmin) {
        setAuthStatus('ok',
          el('strong', {}, `Signed in as ${user.email || user.uid} (admin: true)`),
          el('span', {}, `Project: ${config.projectId}. Firestore read and 30-day delete rules are unlocked.`)
        );
      } else {
        const cmd = `node scripts/set_admin_claim.mjs --project ${config.projectId} --email ${user.email || '<your-email>'} --admin true`;
        setAuthStatus('warn',
          el('strong', {}, `Signed in as ${user.email || user.uid}, but admin claim is missing.`),
          el('span', {}, 'Grant the organizer claim locally, then sign out and sign back in:'),
          el('code', {}, cmd)
        );
      }
    } catch (err) {
      setAuthStatus('warn', el('span', {}, `Could not inspect ID token claims: ${err.message}`));
    }
  });
}

els.connectFirebaseBtn.addEventListener('click', () => {
  connectFirebase().catch((err) => {
    setAuthStatus('warn', el('span', {}, `Firebase connection error: ${err.message}`));
  });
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
    const provider = new state.firebase.fns.GoogleAuthProvider();
    await state.firebase.fns.signInWithPopup(state.firebase.auth, provider);
  } catch (err) {
    setAuthStatus('warn', el('span', {}, `Google sign-in failed: ${err.message}`));
  }
});

els.signoutBtn.addEventListener('click', async () => {
  if (!state.firebase) return;
  await state.firebase.fns.signOut(state.firebase.auth);
});

els.fetchFirebaseBtn.addEventListener('click', async () => {
  if (!state.firebase?.isAdmin) return;
  const regionCode = state.region?.code;
  const campaignSlug = els.campaignSlugInput.value.trim();
  if (!regionCode || !campaignSlug) {
    setAuthStatus('warn', el('span', {}, 'Load a region pack and specify a campaign slug first.'));
    return;
  }

  const { db, fns } = state.firebase;
  setAuthStatus('', el('span', {}, `Fetching ${regionCode} / ${campaignSlug} submissions from Firestore…`));
  try {
    const q = fns.query(
      fns.collection(db, 'submissions'),
      fns.where('region', '==', regionCode),
      fns.where('campaign', '==', campaignSlug),
      fns.orderBy('createdAt', 'desc')
    );
    const snap = await fns.getDocs(q);
    state.rawRecords = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    recomputeAll();
    setAuthStatus('ok',
      el('strong', {}, `Fetched ${state.rawRecords.length} document(s) for ${regionCode} / ${campaignSlug}.`),
      el('span', {}, `Unique signatures: ${state.summary?.signatureCount ?? 0}.`)
    );
  } catch (err) {
    setAuthStatus('warn', el('span', {}, `Firestore query failed: ${err.message}`));
  }
});

els.loadStorageImageBtn.addEventListener('click', async () => {
  const path = els.screenshotSelect.value;
  if (!path || !state.firebase?.isAdmin) return;
  const { storage, fns } = state.firebase;
  els.redactStatus.textContent = `Fetching ${path} from Firebase Storage…`;
  try {
    const bytes = await fns.getBytes(fns.ref(storage, path), 9 * 1024 * 1024);
    const ext = path.split('.').pop()?.toLowerCase();
    const mime = ext === 'webp' ? 'image/webp' : (ext === 'png' ? 'image/png' : 'image/jpeg');
    await loadBlobIntoRedactor(new Blob([bytes], { type: mime }), path.split('/').pop() || 'screenshot.png');
  } catch (err) {
    els.redactStatus.textContent = `Could not download from Storage (${err.message}). If CORS is not configured on the bucket yet, download the file from Firebase Console and open it with the offline file picker.`;
  }
});

/* 30-Day Privacy Erasure */
function updateErasureDeleteButton() {
  const hasMatches = state.erasurePlan.docIdsToDelete.length > 0;
  const liveReady = Boolean(state.firebase?.user && state.firebase?.isAdmin);
  els.eraseDeleteBtn.disabled = !(hasMatches && liveReady);
}

function renderErasureResults(plan) {
  els.erasureResults.replaceChildren(...plan.matchedRecords.map((rec) => {
    const roleTag = rec.isSignature ? 'Primary signature' : `Follow-up screenshot of ${rec.followUpOf}`;
    return el('li', { class: 'erasure-item' },
      el('strong', {}, `#${rec.confirmationCode || 'LOCAL'} · ${rec.signerName || '(no name)'} · ${rec.postalCode || '(no postal)'} · ${roleTag}`),
      el('span', { class: 'erasure-meta' }, `Doc ID: ${rec.id || '(local)'} · Created: ${rec.createdAtIso || '(unknown)'}`),
      el('span', { class: 'erasure-meta' }, `Screenshot: ${rec.screenshotPath || 'None'}`)
    );
  }));
}

function runErasureSearch() {
  const plan = findErasureMatches(state.rawRecords, {
    confirmationCode: els.eraseCodeInput.value,
    signerName: els.eraseNameInput.value,
    postalCode: els.erasePostalInput.value
  });
  state.erasurePlan = plan;

  if (plan.matchedRecords.length === 0) {
    els.eraseStatus.textContent = '0 matching records found (enter >= 6 chars of confirmation code, or full name + >= 3 chars of postal code).';
    els.erasureResults.replaceChildren();
    updateErasureDeleteButton();
    return;
  }

  const collisionNote = plan.prefixCollision
    ? ` WARNING: Multiple distinct submissions share this code prefix (${plan.collisionDocIds.join(', ')}). Enter the full 8-character code or add Name + Postal Code before deleting.`
    : '';
  els.eraseStatus.textContent = `Found ${plan.matchedRecords.length} record(s) and ${plan.screenshotPathsToDelete.length} Storage screenshot(s).${collisionNote}`;
  renderErasureResults(plan);
  updateErasureDeleteButton();
}

els.eraseSearchBtn.addEventListener('click', runErasureSearch);

els.eraseDeleteBtn.addEventListener('click', () => {
  const { docIdsToDelete, screenshotPathsToDelete, prefixCollision } = state.erasurePlan;
  if (!docIdsToDelete.length || !state.firebase?.isAdmin) return;
  const warning = prefixCollision ? ' WARNING: Multiple distinct submissions share this confirmation-code prefix — confirm every listed record before proceeding.' : '';
  els.erasureDialogSummary.textContent = `Permanently delete ${docIdsToDelete.length} Firestore submission document(s) and ${screenshotPathsToDelete.length} Storage screenshot(s) from project "${state.firebase.projectId}"?${warning}`;
  els.confirmErasureDialog.showModal();
});

els.confirmErasureDialog.addEventListener('close', async () => {
  if (els.confirmErasureDialog.returnValue !== 'delete') return;
  if (!state.firebase?.isAdmin) return;

  const { db, storage, fns } = state.firebase;
  const { matchedRecords, docIdsToDelete, screenshotPathsToDelete } = state.erasurePlan;
  els.eraseStatus.textContent = 'Deleting matched Storage object(s) and Firestore document(s)…';

  const deletedShots = new Set();
  const failedShots = [];
  for (const path of screenshotPathsToDelete) {
    try {
      await fns.deleteObject(fns.ref(storage, path));
      deletedShots.add(path);
    } catch (err) {
      if (err?.code === 'storage/object-not-found') {
        deletedShots.add(path);
      } else {
        failedShots.push({ path, error: err?.message || String(err) });
      }
    }
  }

  const deletedDocs = new Set();
  const failedDocs = [];
  const skippedDocs = [];
  for (const docId of docIdsToDelete) {
    const linkedShots = matchedRecords
      .filter((rec) => rec.id === docId && rec.screenshotPath)
      .map((rec) => rec.screenshotPath);
    if (linkedShots.some((p) => !deletedShots.has(p))) {
      skippedDocs.push(docId);
      continue;
    }
    try {
      await fns.deleteDoc(fns.doc(db, 'submissions', docId));
      deletedDocs.add(docId);
    } catch (err) {
      failedDocs.push({ docId, error: err?.message || String(err) });
    }
  }

  state.rawRecords = state.rawRecords.filter((rec) => !deletedDocs.has(String(rec?.id ?? '').trim()));

  const regionCode = state.region?.code || '';
  const campaign = els.campaignSlugInput.value.trim();
  state.normalizedRecords = state.rawRecords
    .map(normalizeSubmission)
    .filter((rec) => (!regionCode || rec.region === regionCode)
      && (!campaign || rec.campaign === campaign));
  state.summary = summarizeSubmissions(state.rawRecords, {
    region: state.region,
    regionCode,
    campaign,
    companyLabels: state.companyLabels
  });

  const remainingDocs = docIdsToDelete.filter((id) => !deletedDocs.has(id));
  const remainingShots = screenshotPathsToDelete.filter((p) => !deletedShots.has(p));
  const remainingRecords = matchedRecords
    .filter((rec) => !deletedDocs.has(rec.id))
    .map((rec) => (rec.screenshotPath && deletedShots.has(rec.screenshotPath) ? { ...rec, screenshotPath: '' } : rec));
  const remainingPrimaryIds = [...new Set(remainingRecords.map((rec) => rec.followUpOf || rec.id).filter(Boolean))];
  const prefixCollision = remainingPrimaryIds.length > 1;
  state.erasurePlan = {
    matchedRecords: remainingRecords,
    docIdsToDelete: remainingDocs,
    screenshotPathsToDelete: remainingShots,
    prefixCollision,
    collisionDocIds: prefixCollision ? remainingDocs : []
  };

  renderRollup();
  renderScreenshotPicker();
  renderExportPreview();
  renderErasureResults(state.erasurePlan);
  updateErasureDeleteButton();

  if (failedShots.length === 0 && failedDocs.length === 0 && skippedDocs.length === 0) {
    els.eraseStatus.textContent = `Deleted ${deletedDocs.size} Firestore document(s) and ${deletedShots.size} Storage file(s).`;
    return;
  }

  const firstError = failedShots[0]?.error || failedDocs[0]?.error || 'unknown error';
  const skippedNote = skippedDocs.length
    ? ` Skipped ${skippedDocs.length} doc(s) whose Storage screenshot deletion failed.`
    : '';
  els.eraseStatus.textContent = `Partial deletion: deleted ${deletedDocs.size} of ${docIdsToDelete.length} Firestore document(s) (${remainingDocs.length} remaining) and ${deletedShots.size} of ${screenshotPathsToDelete.length} Storage file(s) (${remainingShots.length} remaining).${skippedNote} First error: ${firstError}`;
});

/* Initial Boot */
redrawCanvas();
await Promise.all([loadContextFromPaths(), initFirebaseSessionConfig()]);
