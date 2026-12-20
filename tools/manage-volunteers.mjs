/* Local-only Volunteer & Coverage Desk controller.
   Runs over a local HTTP server (never deployed to public/). */

import { checkCoveragePack } from '../public/coverage.js';

const SESSION_CONFIG_KEY = 'le_organizer_firebase_config';
const RETENTION_MAX_DAYS = 365;
const MS_PER_DAY = 86_400_000;

const state = {
  coveragePack: null,
  volunteers: [],
  pendingDeleteId: null,
  firebase: null
};

const $ = (id) => document.getElementById(id);

const els = {
  fileWarning: $('file-protocol-warning'),
  coveragePathInput: $('coverage-path-input'),
  coverageFileInput: $('coverage-file-input'),
  loadCoverageBtn: $('load-coverage-btn'),
  coverageStatus: $('coverage-status'),

  tabOffline: $('tab-offline'),
  tabFirebase: $('tab-firebase'),
  panelOffline: $('panel-offline'),
  panelFirebase: $('panel-firebase'),
  volunteersFileInput: $('volunteers-file-input'),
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

  kpiTotal: $('kpi-total'),
  kpiRegions: $('kpi-regions'),
  kpiLeads: $('kpi-leads'),
  kpiOpenWithSignups: $('kpi-open-with-signups'),
  kpiOverdueCard: $('kpi-overdue-card'),
  kpiOverdue: $('kpi-overdue'),
  filterSearchInput: $('filter-search-input'),
  filterRetentionSelect: $('filter-retention-select'),
  filterRegionSelect: $('filter-region-select'),
  filterRoleSelect: $('filter-role-select'),
  exportBackupBtn: $('export-backup-btn'),
  volunteersTableBody: $('volunteers-table-body'),

  editRegionSelect: $('edit-region-select'),
  editStatusSelect: $('edit-status-select'),
  editLeadsInput: $('edit-leads-input'),
  editRolesRow: $('edit-roles-row'),
  editChapterUrlInput: $('edit-chapter-url-input'),
  applyRegionUpdateBtn: $('apply-region-update-btn'),
  copyCoverageBtn: $('copy-coverage-btn'),
  downloadCoverageBtn: $('download-coverage-btn'),
  editorStatus: $('editor-status'),
  coverageJsonPreview: $('coverage-json-preview'),

  confirmDeleteDialog: $('confirm-delete-dialog'),
  deleteDialogSummary: $('delete-dialog-summary')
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

function recordCreatedMs(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw?.toDate === 'function') {
    const ms = raw.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'object') {
    const secs = typeof raw.seconds === 'number'
      ? raw.seconds
      : (typeof raw._seconds === 'number' ? raw._seconds : null);
    if (secs !== null) {
      const nanos = typeof raw.nanoseconds === 'number'
        ? raw.nanoseconds
        : (typeof raw._nanoseconds === 'number' ? raw._nanoseconds : 0);
      return secs * 1000 + Math.floor(nanos / 1e6);
    }
    return null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function recordAgeDays(v, nowMs = Date.now()) {
  const createdMs = recordCreatedMs(v?.createdAt ?? v?.createdAtIso);
  if (createdMs === null) return null;
  return Math.max(0, Math.floor((nowMs - createdMs) / MS_PER_DAY));
}

function formatTimestamp(raw) {
  const ms = recordCreatedMs(raw);
  if (ms !== null) return new Date(ms).toISOString().slice(0, 10);
  if (typeof raw === 'string' && raw.length >= 10) return raw.slice(0, 10);
  return '—';
}

function applyCoveragePack(pack, sourceLabel) {
  const problems = checkCoveragePack(pack);
  if (problems.length) {
    els.coverageStatus.textContent = `Invalid coverage pack (${sourceLabel}): ${problems[0]}`;
    return false;
  }
  state.coveragePack = structuredClone(pack);
  populateCoverageControls();
  renderCoveragePreview();
  renderVolunteerTable();
  els.coverageStatus.textContent = `Loaded ${pack.country} coverage pack (${pack.regions.length} regions) from ${sourceLabel}.`;
  return true;
}

async function loadCoverageFromPath() {
  const path = els.coveragePathInput.value.trim();
  if (!path) return;
  try {
    const url = new URL(path, document.baseURI);
    if (url.origin !== location.origin) throw new Error('Cross-origin paths are blocked.');
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const pack = await res.json();
    applyCoveragePack(pack, path);
  } catch (err) {
    els.coverageStatus.textContent = `Could not load coverage pack: ${err.message}`;
  }
}

function populateCoverageControls() {
  const regions = [...(state.coveragePack?.regions || [])].sort((a, b) => a.name.localeCompare(b.name));
  const prevFilter = els.filterRegionSelect.value;
  const prevEdit = els.editRegionSelect.value;

  els.filterRegionSelect.replaceChildren(
    el('option', { value: '' }, 'All regions'),
    ...regions.map((r) => el('option', { value: r.code }, `${r.name} (${r.code})`))
  );
  if (regions.some((r) => r.code === prevFilter)) els.filterRegionSelect.value = prevFilter;

  els.editRegionSelect.replaceChildren(
    ...regions.map((r) => el('option', { value: r.code }, `${r.name} (${r.code}) · ${r.status} (${r.leadsCount}/${r.targetMax})`))
  );
  if (regions.some((r) => r.code === prevEdit)) els.editRegionSelect.value = prevEdit;
  syncEditorFields();
}

function renderRoleEditorControls(region) {
  const tracks = state.coveragePack?.roleTracks;
  if (!Array.isArray(tracks) || tracks.length === 0) {
    els.editRolesRow.replaceChildren();
    els.editRolesRow.hidden = true;
    els.editLeadsInput.readOnly = false;
    return;
  }

  els.editRolesRow.hidden = false;
  els.editLeadsInput.readOnly = true;
  els.editRolesRow.replaceChildren(...tracks.map((track) => {
    const selectId = `edit-role-${track.id}`;
    const select = el(
      'select',
      { id: selectId, 'data-role-track': track.id },
      el('option', { value: 'open' }, 'open (needs volunteer)'),
      el('option', { value: 'shared' }, 'shared (covered temp — open for handoff)'),
      el('option', { value: 'filled' }, 'filled (dedicated primary owner)')
    );
    select.value = region?.roles?.[track.id] || 'open';
    select.addEventListener('change', () => {
      const filled = [...els.editRolesRow.querySelectorAll('select[data-role-track]')]
        .filter((s) => s.value === 'filled').length;
      els.editLeadsInput.value = String(filled);
      if (filled === 0) {
        els.editStatusSelect.value = 'open';
      } else if (els.editStatusSelect.value === 'open') {
        els.editStatusSelect.value = 'forming';
      }
    });
    return el(
      'div',
      { class: 'field' },
      el('label', { for: selectId }, `${track.label} (${track.shortLabel})`),
      select
    );
  }));
}

function syncEditorFields() {
  const code = els.editRegionSelect.value;
  const region = state.coveragePack?.regions.find((r) => r.code === code);
  if (!region) return;
  els.editStatusSelect.value = region.status;
  els.editLeadsInput.value = String(region.leadsCount);
  els.editChapterUrlInput.value = region.chapterUrl || '';
  renderRoleEditorControls(region);
}

function renderCoveragePreview() {
  if (!state.coveragePack) {
    els.coverageJsonPreview.value = '';
    return;
  }
  els.coverageJsonPreview.value = `${JSON.stringify(state.coveragePack, null, 2)}\n`;
}

function renderVolunteerTable() {
  const regionFilter = els.filterRegionSelect.value;
  const roleFilter = els.filterRoleSelect.value;
  const retentionFilter = els.filterRetentionSelect.value;
  const searchQuery = els.filterSearchInput.value.trim().toLowerCase();
  const nowMs = Date.now();
  const openSet = new Set(
    (state.coveragePack?.regions || []).filter((r) => r.status === 'open').map((r) => r.code)
  );

  const uniqueRegions = new Set();
  let leadApplicants = 0;
  const openWithSignups = new Set();
  let overdueCount = 0;

  for (const v of state.volunteers) {
    if (v.region) uniqueRegions.add(v.region);
    if (v.role === 'state_lead') leadApplicants += 1;
    if (v.region && openSet.has(v.region)) openWithSignups.add(v.region);
    const ageDays = recordAgeDays(v, nowMs);
    if (ageDays !== null && ageDays >= RETENTION_MAX_DAYS) overdueCount += 1;
  }

  els.kpiTotal.textContent = String(state.volunteers.length);
  els.kpiRegions.textContent = String(uniqueRegions.size);
  els.kpiLeads.textContent = String(leadApplicants);
  els.kpiOpenWithSignups.textContent = String(openWithSignups.size);
  els.kpiOverdue.textContent = String(overdueCount);
  els.kpiOverdueCard.dataset.tone = overdueCount > 0 ? 'warn' : '';
  els.exportBackupBtn.disabled = state.volunteers.length === 0;

  const filtered = state.volunteers.filter((v) => {
    if (regionFilter && v.region !== regionFilter) return false;
    if (roleFilter && v.role !== roleFilter) return false;
    const ageDays = recordAgeDays(v, nowMs);
    const isOverdue = ageDays !== null && ageDays >= RETENTION_MAX_DAYS;
    if (retentionFilter === 'overdue' && !isOverdue) return false;
    if (retentionFilter === 'within' && isOverdue) return false;
    if (searchQuery) {
      const haystack = [
        v.volunteerName,
        v.volunteerEmail,
        v.githubHandle,
        v.id
      ].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(searchQuery)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    els.volunteersTableBody.replaceChildren(
      el('tr', {}, el('td', { colspan: '9' }, state.volunteers.length ? 'No applicants match the selected filters.' : 'No volunteer records loaded yet.'))
    );
    return;
  }

  const canDelete = Boolean(state.firebase?.user && state.firebase?.isAdmin);
  els.volunteersTableBody.replaceChildren(...filtered.map((v) => {
    const deleteBtn = el('button', {
      type: 'button',
      class: 'btn-secondary-sm',
      'data-delete-id': v.id || ''
    }, 'Delete');
    if (!canDelete || !v.id) deleteBtn.disabled = true;

    const ageDays = recordAgeDays(v, nowMs);
    const isOverdue = ageDays !== null && ageDays >= RETENTION_MAX_DAYS;
    const dateChildren = [el('span', {}, formatTimestamp(v.createdAt ?? v.createdAtIso))];
    if (isOverdue) {
      dateChildren.push(el('br'), el('span', { class: 'retention-badge', 'data-tone': 'warn' }, `PAST 12M (${ageDays}d)`));
    }

    return el(
      'tr',
      isOverdue ? { 'data-overdue': 'true' } : {},
      el('td', {}, ...dateChildren),
      el('td', {}, v.region || '—'),
      el('td', {}, v.role || '—'),
      el('td', {}, v.volunteerName || '—'),
      el('td', {}, v.volunteerEmail || '—'),
      el('td', {}, v.availability || '—'),
      el('td', {}, v.githubHandle ? `@${v.githubHandle}` : '—'),
      el('td', {}, v.note || '—'),
      el('td', {}, deleteBtn)
    );
  }));
}

/* Source tabs */
function switchSourceTab(which) {
  const offline = which === 'offline';
  els.tabOffline.setAttribute('aria-selected', offline ? 'true' : 'false');
  els.tabFirebase.setAttribute('aria-selected', offline ? 'false' : 'true');
  els.panelOffline.hidden = !offline;
  els.panelFirebase.hidden = offline;
}

els.tabOffline.addEventListener('click', () => switchSourceTab('offline'));
els.tabFirebase.addEventListener('click', () => switchSourceTab('firebase'));

els.loadCoverageBtn.addEventListener('click', loadCoverageFromPath);
els.coverageFileInput.addEventListener('change', async () => {
  const file = els.coverageFileInput.files?.[0];
  if (!file) return;
  try {
    const pack = JSON.parse(await file.text());
    applyCoveragePack(pack, file.name);
  } catch (err) {
    els.coverageStatus.textContent = `Invalid JSON in ${file.name}: ${err.message}`;
  }
});

els.volunteersFileInput.addEventListener('change', async () => {
  const file = els.volunteersFileInput.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const list = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.entries) ? parsed.entries : (Array.isArray(parsed?.volunteers) ? parsed.volunteers : null));
    if (!list) throw new Error('Expected a JSON array or { volunteers: [...] } object.');
    state.volunteers = list;
    renderVolunteerTable();
    els.offlineStatus.textContent = `Loaded ${list.length} volunteer record(s) from ${file.name}.`;
  } catch (err) {
    els.offlineStatus.textContent = `Could not parse ${file.name}: ${err.message}`;
  }
});

els.filterSearchInput.addEventListener('input', renderVolunteerTable);
els.filterRetentionSelect.addEventListener('change', renderVolunteerTable);
els.filterRegionSelect.addEventListener('change', renderVolunteerTable);
els.filterRoleSelect.addEventListener('change', renderVolunteerTable);

els.exportBackupBtn.addEventListener('click', () => {
  if (!state.volunteers.length) return;
  const blob = new Blob([JSON.stringify(state.volunteers, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `firestore-volunteers-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

/* Editor for PII-free coverage.json */
els.editRegionSelect.addEventListener('change', syncEditorFields);

els.applyRegionUpdateBtn.addEventListener('click', () => {
  if (!state.coveragePack) return;
  const code = els.editRegionSelect.value;
  const draft = structuredClone(state.coveragePack);
  const region = draft.regions.find((r) => r.code === code);
  if (!region) return;

  region.status = els.editStatusSelect.value;
  const tracks = state.coveragePack.roleTracks;
  if (Array.isArray(tracks) && tracks.length > 0) {
    const roles = {};
    let filledCount = 0;
    for (const track of tracks) {
      const select = els.editRolesRow.querySelector(`select[data-role-track="${CSS.escape(track.id)}"]`);
      const seatState = select?.value || 'open';
      roles[track.id] = seatState;
      if (seatState === 'filled') filledCount += 1;
    }
    region.roles = roles;
    region.leadsCount = filledCount;
    els.editLeadsInput.value = String(filledCount);
  } else {
    region.leadsCount = Number.parseInt(els.editLeadsInput.value.trim(), 10);
  }
  const urlVal = els.editChapterUrlInput.value.trim();
  if (urlVal) region.chapterUrl = urlVal;
  else delete region.chapterUrl;

  const problems = checkCoveragePack(draft);
  if (problems.length) {
    els.editorStatus.textContent = `Refused update: ${problems[0]}`;
    return;
  }

  state.coveragePack = draft;
  populateCoverageControls();
  renderCoveragePreview();
  renderVolunteerTable();
  els.editorStatus.textContent = `Updated ${region.name} (${region.code}) to ${region.status} (${region.leadsCount}/${region.targetMax}).`;
});

els.copyCoverageBtn.addEventListener('click', async () => {
  if (!els.coverageJsonPreview.value) return;
  try {
    await navigator.clipboard.writeText(els.coverageJsonPreview.value);
    els.editorStatus.textContent = 'Copied PII-free coverage.json to clipboard.';
  } catch (err) {
    els.editorStatus.textContent = `Clipboard blocked (${err.message}); copy manually from the preview box.`;
  }
});

els.downloadCoverageBtn.addEventListener('click', () => {
  if (!els.coverageJsonPreview.value) return;
  const blob = new Blob([els.coverageJsonPreview.value], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'coverage.json';
  a.click();
  URL.revokeObjectURL(url);
});

/* Firebase Auth & Firestore Volunteers */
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
    // Ignore when empty or absent.
  }
  const cached = sessionStorage.getItem(SESSION_CONFIG_KEY);
  if (cached) els.firebaseConfigInput.value = cached;
}

function clearVolunteers() {
  state.volunteers = [];
  state.pendingDeleteId = null;
  els.offlineStatus.textContent = '';
  if (els.confirmDeleteDialog.open) els.confirmDeleteDialog.close();
  renderVolunteerTable();
}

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
      getFirestore, collection, query, orderBy, getDocs, doc, deleteDoc,
      connectFirestoreEmulator
    }
  ] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js')
  ]);

  for (const existing of getApps()) {
    await deleteApp(existing);
  }

  const app = initializeApp(config, 'volunteer-desk');
  const auth = getAuth(app);
  const db = getFirestore(app);

  if (els.useEmulatorsCheckbox.checked) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  if (state.firebase && state.firebase.projectId !== config.projectId) {
    clearVolunteers();
  }

  state.firebase = {
    app,
    auth,
    db,
    projectId: config.projectId,
    user: null,
    isAdmin: false,
    fns: {
      signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut,
      collection, query, orderBy, getDocs, doc, deleteDoc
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
      if (prevUid) clearVolunteers();
      else renderVolunteerTable();
      setAuthStatus('', el('span', {}, `Connected to "${config.projectId}". Sign in with an organizer account.`));
      return;
    }
    if (prevUid && prevUid !== user.uid) {
      clearVolunteers();
    }

    els.signoutBtn.hidden = false;
    try {
      const tokenRes = await user.getIdTokenResult(true);
      const isAdmin = tokenRes?.claims?.admin === true;
      state.firebase.isAdmin = isAdmin;
      els.fetchFirebaseBtn.disabled = !isAdmin;
      renderVolunteerTable();

      if (isAdmin) {
        setAuthStatus('ok',
          el('strong', {}, `Signed in as ${user.email || user.uid} (admin: true)`),
          el('span', {}, `Project: ${config.projectId}. Volunteer read and delete rules unlocked.`)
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
  const { db, fns } = state.firebase;
  setAuthStatus('', el('span', {}, 'Fetching volunteers from Firestore…'));
  try {
    const q = fns.query(fns.collection(db, 'volunteers'), fns.orderBy('createdAt', 'desc'));
    const snap = await fns.getDocs(q);
    state.volunteers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderVolunteerTable();
    setAuthStatus('ok', el('strong', {}, `Fetched ${state.volunteers.length} volunteer record(s).`));
  } catch (err) {
    setAuthStatus('warn', el('span', {}, `Firestore query failed: ${err.message}`));
  }
});

els.volunteersTableBody.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-delete-id]');
  if (!btn || btn.disabled) return;
  const id = btn.dataset.deleteId;
  if (!id || !state.firebase?.isAdmin) return;
  state.pendingDeleteId = id;
  els.deleteDialogSummary.textContent = `Permanently delete Firestore volunteer document "${id}" from project "${state.firebase.projectId}"?`;
  els.confirmDeleteDialog.showModal();
});

els.confirmDeleteDialog.addEventListener('close', async () => {
  const id = state.pendingDeleteId;
  state.pendingDeleteId = null;
  if (els.confirmDeleteDialog.returnValue !== 'delete' || !id || !state.firebase?.isAdmin) return;
  const { db, fns } = state.firebase;
  try {
    await fns.deleteDoc(fns.doc(db, 'volunteers', id));
    state.volunteers = state.volunteers.filter((v) => v.id !== id);
    renderVolunteerTable();
  } catch (err) {
    setAuthStatus('warn', el('span', {}, `Delete failed: ${err.message}`));
  }
});

await Promise.all([loadCoverageFromPath(), initFirebaseSessionConfig()]);
