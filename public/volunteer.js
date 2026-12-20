/* Forkable Volunteer Signup & Coverage Board controller.

   Reads all subdivisions, labels, grid coordinates, and lead capacities from the coverage pack
   named in <meta name="coverage-pack"> (default ../coverage.json). Contains zero hardcoded
   country names, state lists, or brand URLs.

   Intake modes from <meta name="intake-mode">:
     - "firebase": write-only Firestore `volunteers` collection (+ localhost preview fallback)
     - "static": zero-database mode (copyable signup text + optional mailto / issue URL)
     - "external": routes to a safe https:// external form from <meta name="volunteer-form-url"> */

import {
  DEFAULT_ROLE_TRACKS,
  checkCoverageAgainstChapters,
  checkCoveragePack,
  describeRegionCoverage,
  summarizeCoverage
} from './coverage.js';
import {
  checkChapterRegistry,
  placeForPostalCode,
  resolveFirebaseConfigSpec
} from './chapters.js';
import { syncNavRegionLinks } from './nav.js';

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GITHUB_HANDLE_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const SAFE_HTTPS_URL = /^https:\/\/\S+$/i;
const LOCAL_STORAGE_KEY = `le_volunteers_v1_${location.pathname.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'volunteer'}`;

const ROLE_LABELS = {
  state_lead: 'Chapter Co-Lead',
  research: 'Policy, Drafts & Lawmaker Verification',
  tech: 'Technical & Region Pack',
  general_volunteer: 'Backup / General State Volunteer'
};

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

/* Modern Web Guidance: Sync aria-invalid & dynamic aria-describedby with :user-invalid */
function setupAccessibleValidation(root = document) {
  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);
  let announceTimer;
  let announcedField;

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
      n.replaceWith(`${n.getAttribute('aria-label')}: `);
    });
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const isFieldUserInvalid = (el) => {
    if (supportsUserInvalid) {
      return el.matches(':user-invalid') || el.classList.contains('user-invalid-fallback');
    }
    return el.classList.contains('user-invalid-fallback');
  };

  const syncAria = (el, announce = false) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = isFieldUserInvalid(el);
    if (invalid) {
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  root.querySelectorAll('input, select, textarea').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
  });

  root.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasBlurred = true;
      dirtyState.set(el, state);
      if (state.hasInteracted && el.validity) {
        el.classList.toggle('user-invalid-fallback', !el.validity.valid);
        el.classList.toggle('user-valid-fallback', el.validity.valid);
      }
    }
    syncAria(el, true);
  }, true);

  root.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(el, state);
      if (state.hasBlurred && el.validity) {
        el.classList.toggle('user-invalid-fallback', !el.validity.valid);
        el.classList.toggle('user-valid-fallback', el.validity.valid);
      }
    } else if (el.validity?.valid) {
      el.classList.remove('user-invalid-fallback');
    }
    if (el.hasAttribute('aria-invalid')) syncAria(el, false);
  });

  root.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    syncAria(el, true);
  }, true);

  root.addEventListener('invalid', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    el.classList.add('user-invalid-fallback');
    announced.add(el);
    syncAria(el, false);
  }, true);

  root.addEventListener('reset', (e) => {
    setTimeout(() => {
      [...(e.target.elements || [])].forEach((el) => {
        el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
        syncAria(el, false);
      });
    });
  }, true);

  return { syncAria };
}

async function fetchSameOriginJson(path) {
  if (!path) return null;
  const url = new URL(path, document.baseURI);
  if (url.origin !== location.origin) return null;
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) return null;
  return res.json();
}

async function resolveFirebaseVolunteerBackend() {
  const allowLocalStaging = isLocalDevHost();
  let config = null;
  let useEmulators = false;

  const spec = resolveFirebaseConfigSpec(
    readMeta('firebase-config'),
    document.baseURI,
    new URL('./firebase-config.js', import.meta.url).href
  );
  if (spec.error) throw new Error(spec.error);

  try {
    const mod = await import(spec.moduleUrl);
    if (mod.FIREBASE_CONFIG?.projectId) config = mod.FIREBASE_CONFIG;
    useEmulators = Boolean(mod.USE_FIREBASE_EMULATORS);
  } catch {
    if (spec.explicit && !allowLocalStaging) {
      throw new Error('Configured <meta name="firebase-config"> module could not be loaded.');
    }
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

  const app = initializeApp(config);
  const db = getFirestore(app);
  if (useEmulators) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  return {
    mode: 'firebase',
    projectId: config.projectId,
    async submit(payload) {
      const docBody = {
        country: payload.country,
        region: payload.region,
        volunteerName: payload.volunteerName,
        volunteerEmail: payload.volunteerEmail,
        role: payload.role,
        createdAt: serverTimestamp()
      };
      if (payload.availability) docBody.availability = payload.availability;
      if (payload.githubHandle) docBody.githubHandle = payload.githubHandle;
      if (payload.note) docBody.note = payload.note;

      const docRef = await addDoc(collection(db, 'volunteers'), docBody);
      return { id: docRef.id };
    }
  };
}

function getLocalStagedVolunteers() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalStagedVolunteer(entry) {
  const entries = getLocalStagedVolunteers();
  entries.push(entry);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entries));
  return entries.length;
}

function resolveRelativeHref(rawUrl) {
  if (!rawUrl) return '../';
  if (rawUrl.startsWith('/')) return `..${rawUrl}`;
  return rawUrl;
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

document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('volunteer-form');
  if (!form) return;

  setupAccessibleValidation(form);

  const intakeModeRaw = readMeta('intake-mode').toLowerCase();
  const intakeMode = ['static', 'external', 'firebase'].includes(intakeModeRaw) ? intakeModeRaw : 'firebase';

  const regionSelect = document.getElementById('volunteer-region');
  const roleGroup = document.getElementById('volunteer-role');
  const selectedRole = () => form.querySelector('input[name="role"]:checked')?.value || '';
  const nameInput = document.getElementById('volunteer-name');
  const emailInput = document.getElementById('volunteer-email');
  const availabilitySelect = document.getElementById('volunteer-availability');
  const githubInput = document.getElementById('volunteer-github');
  const noteInput = document.getElementById('volunteer-note');
  const hpInput = document.getElementById('volunteer-company-url');
  const submitBtn = document.getElementById('volunteer-submit-btn');
  const submitError = document.getElementById('volunteer-submit-error');
  const storageNote = document.getElementById('volunteer-storage-note');

  const banner = document.getElementById('selected-region-banner');
  const bannerTitle = document.getElementById('banner-title');
  const bannerCopy = document.getElementById('banner-copy');
  const bannerLinkWrap = document.getElementById('banner-link-wrap');
  const bannerChapterLink = document.getElementById('banner-chapter-link');

  const staticPanel = document.getElementById('volunteer-static-panel');
  const staticOutput = document.getElementById('volunteer-static-output');
  const copyStaticBtn = document.getElementById('volunteer-copy-static-btn');
  const mailtoLink = document.getElementById('volunteer-mailto-link');
  const issueLink = document.getElementById('volunteer-issue-link');
  const externalPanel = document.getElementById('volunteer-external-panel');
  const externalLink = document.getElementById('volunteer-external-link');

  const receipt = document.getElementById('volunteer-receipt');
  const receiptHeading = document.getElementById('volunteer-receipt-heading');
  const receiptSummary = document.getElementById('volunteer-receipt-summary');
  const resetBtn = document.getElementById('volunteer-reset-btn');

  const statActive = document.getElementById('stat-active');
  const statForming = document.getElementById('stat-forming');
  const statOpen = document.getElementById('stat-open');
  const gridEl = document.getElementById('coverage-grid');
  const filterBtns = [...document.querySelectorAll('.coverage-filter-btn')];
  const selectionBar = document.getElementById('coverage-selection');
  const selectionTitle = document.getElementById('selection-title');
  const selectionDetail = document.getElementById('selection-detail');
  const selectionRoles = document.getElementById('selection-roles');
  const selectionCampaignLink = document.getElementById('selection-campaign-link');
  const selectionSignupBtn = document.getElementById('selection-signup-btn');
  const tableBody = document.getElementById('coverage-table-body');

  const state = {
    pack: null,
    selectedCode: '',
    filter: 'all',
    roleEditedByUser: false,
    backendAttempt: null
  };

  function getBackend() {
    if (!state.backendAttempt) {
      state.backendAttempt = resolveFirebaseVolunteerBackend().catch((err) => {
        console.error('Volunteer backend unavailable:', err);
        state.backendAttempt = null;
        return { mode: 'unavailable' };
      });
    }
    return state.backendAttempt;
  }

  function showSubmitError(msg) {
    submitError.textContent = msg;
    submitError.hidden = false;
  }

  function clearSubmitError() {
    submitError.hidden = true;
    submitError.textContent = '';
  }

  function selectedRegionObj() {
    return state.pack?.regions.find((r) => r.code === state.selectedCode) || null;
  }

  function renderRoleSlots(listEl, roles) {
    if (!listEl) return;
    listEl.replaceChildren(...roles.map((r) => el(
      'li',
      { class: 'role-slot-item', 'data-seat': r.state },
      el('span', { class: 'role-slot-dot', 'aria-hidden': 'true' }),
      el('span', { class: 'role-slot-name' }, r.shortLabel),
      el('span', { class: 'role-slot-state' }, r.stateLabel)
    )));
  }

  function updateRoleWaitlistState(region) {
    if (!roleGroup) return;
    const tracks = state.pack?.roleTracks || DEFAULT_ROLE_TRACKS;
    const desc = region ? describeRegionCoverage(region, state.pack?.unitLabel, tracks) : null;
    const previousVal = selectedRole();

    const roles = (desc ? desc.roles : tracks.map((t) => ({
      id: t.id, label: t.label, shortLabel: t.shortLabel, state: 'open', stateLabel: 'Open'
    })));
    const choices = [
      ...roles.map((r) => ({
        ...r,
        label: r.id === 'research' && r.label === 'Policy & Lawmaker Verification' ? ROLE_LABELS.research : r.label,
        stateLabel: r.state === 'filled' ? 'Filled · Waitlist' : r.stateLabel
      })),
      { id: 'general_volunteer', label: 'General State Volunteer', shortLabel: 'Backup', state: 'backup', stateLabel: 'Always open' }
    ];

    const nextVal = state.roleEditedByUser && choices.some((c) => c.id === previousVal)
      ? previousVal
      : (desc?.recommendedRole || previousVal || choices[0].id);

    roleGroup.replaceChildren(...choices.map((c) => {
      const radio = el('input', { type: 'radio', name: 'role', value: c.id, required: '' });
      radio.checked = c.id === nextVal;
      return el(
        'li',
        {},
        el(
          'label',
          { class: 'role-slot-item role-slot-choice', 'data-seat': c.state },
          radio,
          el('span', { class: 'role-slot-name' }, c.shortLabel || c.label),
          el('span', { class: 'visually-hidden' }, c.label),
          el('span', { class: 'role-slot-state' }, c.stateLabel)
        )
      );
    }));
  }

  function buildStaticSummaryText() {
    const region = selectedRegionObj();
    const regionLabel = region ? `${region.name} (${region.code})` : (regionSelect.value || 'Unspecified');
    const roleVal = selectedRole() || 'state_lead';
    const roleLabel = ROLE_LABELS[roleVal] || roleVal;
    const name = nameInput.value.trim() || '(not entered yet)';
    const email = emailInput.value.trim() || '(not entered yet)';
    const avail = availabilitySelect.options[availabilitySelect.selectedIndex]?.textContent || 'Flexible';
    const gh = githubInput.value.trim().replace(/^@/, '');
    const note = noteInput.value.trim();

    const lines = [
      `Volunteer Signup — ${regionLabel}`,
      `Role: ${roleLabel}`,
      `Name / Alias: ${name}`,
      `Email: ${email}`,
      `Availability: ${avail}`
    ];
    if (gh) lines.push(`GitHub: @${gh}`);
    if (note) lines.push(`Note: ${note}`);
    return lines.join('\n');
  }

  function updateStaticLinks() {
    if (intakeMode !== 'static') return;
    const body = buildStaticSummaryText();
    if (staticOutput) staticOutput.value = body;

    const contactEmail = readMeta('volunteer-contact-email');
    if (mailtoLink) {
      if (contactEmail && EMAIL_REGEX.test(contactEmail)) {
        const region = selectedRegionObj();
        const subject = encodeURIComponent(`Volunteer Signup: ${region ? region.name : 'Chapter'}`);
        const mailBody = encodeURIComponent(body);
        mailtoLink.href = `mailto:${contactEmail}?subject=${subject}&body=${mailBody}`;
        mailtoLink.hidden = false;
      } else {
        mailtoLink.hidden = true;
      }
    }

    const issueUrl = readMeta('volunteer-issue-url');
    if (issueLink) {
      if (issueUrl && SAFE_HTTPS_URL.test(issueUrl)) {
        issueLink.href = issueUrl;
        issueLink.hidden = false;
      } else {
        issueLink.hidden = true;
      }
    }
  }

  function updateSelectionUI() {
    const region = selectedRegionObj();
    if (!region) {
      if (banner) banner.hidden = true;
      return;
    }

    const desc = describeRegionCoverage(region, state.pack?.unitLabel, state.pack?.roleTracks);
    if (banner) {
      banner.hidden = false;
      banner.dataset.status = region.status;
      bannerTitle.textContent = `${region.name} (${region.abbr}) · ${desc.badgeText}`;
      bannerCopy.textContent = desc.summaryText;
      if (region.status === 'active' && region.chapterUrl) {
        bannerLinkWrap.hidden = false;
        bannerChapterLink.href = resolveRelativeHref(region.chapterUrl);
        bannerChapterLink.textContent = `Open ${region.name} campaign`;
      } else {
        bannerLinkWrap.hidden = true;
      }
    }

    if (selectionBar) {
      selectionBar.dataset.status = region.status;
      selectionTitle.textContent = `${region.name} · ${desc.badgeText}`;
      selectionDetail.textContent = `${desc.slotText}. ${desc.summaryText}`;
      renderRoleSlots(selectionRoles, desc.roles);
      if (region.status === 'active' && region.chapterUrl) {
        selectionCampaignLink.hidden = false;
        selectionCampaignLink.href = resolveRelativeHref(region.chapterUrl);
        selectionCampaignLink.textContent = `Open ${region.name} Campaign`;
      } else {
        selectionCampaignLink.hidden = true;
      }
    }

    if (gridEl) {
      gridEl.querySelectorAll('.coverage-tile').forEach((tile) => {
        tile.setAttribute('aria-pressed', tile.dataset.code === region.code ? 'true' : 'false');
      });
    }

    updateRoleWaitlistState(region);
    updateStaticLinks();
  }

  function clearRegionSelection() {
    state.selectedCode = '';
    syncNavRegionLinks('');
    if (banner) banner.hidden = true;
    if (gridEl) {
      gridEl.querySelectorAll('.coverage-tile').forEach((tile) => {
        tile.setAttribute('aria-pressed', 'false');
      });
    }
    if (selectionBar) {
      selectionBar.dataset.status = 'open';
      if (selectionTitle) selectionTitle.textContent = 'Select a state';
      if (selectionDetail) selectionDetail.textContent = '';
      if (selectionRoles) selectionRoles.replaceChildren();
      if (selectionCampaignLink) selectionCampaignLink.hidden = true;
    }
    updateRoleWaitlistState(null);
    updateStaticLinks();
  }

  function selectRegion(code, { syncSelect = true } = {}) {
    if (!code) {
      clearRegionSelection();
      if (syncSelect && regionSelect) regionSelect.value = '';
      return;
    }
    if (!state.pack) return;
    const match = state.pack.regions.find((r) => r.code === code);
    if (!match) return;
    state.selectedCode = match.code;
    syncNavRegionLinks(match.code);
    if (syncSelect && regionSelect && regionSelect.value !== match.code) {
      regionSelect.value = match.code;
      regionSelect.setCustomValidity('');
    }
    updateSelectionUI();
  }

  function applyFilter(filterName) {
    state.filter = filterName;
    filterBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.filter === filterName ? 'true' : 'false');
    });
    if (!gridEl) return;
    gridEl.querySelectorAll('.coverage-tile').forEach((tile) => {
      const matches = filterName === 'all' || tile.dataset.status === filterName;
      tile.dataset.muted = matches ? 'false' : 'true';
    });
  }

  function renderBoard(pack) {
    const totals = summarizeCoverage(pack);
    if (statActive) statActive.textContent = String(totals.activeCount);
    if (statForming) statForming.textContent = String(totals.formingCount);
    if (statOpen) statOpen.textContent = String(totals.openCount);

    if (regionSelect) {
      const unitLabel = pack.unitLabel || 'State';
      const sorted = [...pack.regions].sort((a, b) => a.name.localeCompare(b.name));
      regionSelect.replaceChildren(
        el('option', { value: '' }, `Choose a ${unitLabel.toLowerCase()}…`),
        ...sorted.map((r) => {
          const desc = describeRegionCoverage(r, unitLabel);
          return el('option', { value: r.code }, `${r.name} (${r.abbr}) — ${desc.badgeText}`);
        })
      );
    }

    if (gridEl) {
      gridEl.replaceChildren();
      if (pack.grid) {
        gridEl.setAttribute('data-cols', String(pack.grid.cols));
        const byCell = new Map(pack.regions.map((r) => [`${r.row},${r.col}`, r]));
        for (let r = 1; r <= pack.grid.rows; r += 1) {
          for (let c = 1; c <= pack.grid.cols; c += 1) {
            const region = byCell.get(`${r},${c}`);
            if (!region) {
              gridEl.append(el('span', { class: 'coverage-gap', 'aria-hidden': 'true' }));
              continue;
            }
            const desc = describeRegionCoverage(region, pack.unitLabel, pack.roleTracks);
            const btn = el(
              'button',
              {
                type: 'button',
                class: 'coverage-tile',
                'data-code': region.code,
                'data-status': region.status,
                'data-muted': 'false',
                'aria-pressed': region.code === state.selectedCode ? 'true' : 'false',
                'aria-label': `${region.name}: ${desc.badgeText}, ${desc.slotText} (${desc.roleSummaryText})`
              },
              el('span', { class: 'coverage-tile-abbr', 'aria-hidden': 'true' }, region.abbr),
              el('span', { class: 'coverage-tile-slots', 'aria-hidden': 'true' }, desc.shortTileLabel)
            );
            gridEl.append(btn);
          }
        }
      } else {
        gridEl.removeAttribute('data-cols');
        const sorted = [...pack.regions].sort((a, b) => a.name.localeCompare(b.name));
        for (const region of sorted) {
          const desc = describeRegionCoverage(region, pack.unitLabel, pack.roleTracks);
          gridEl.append(el(
            'button',
            {
              type: 'button',
              class: 'coverage-tile',
              'data-code': region.code,
              'data-status': region.status,
              'data-muted': 'false',
              'aria-pressed': region.code === state.selectedCode ? 'true' : 'false',
              'aria-label': `${region.name}: ${desc.badgeText}, ${desc.slotText} (${desc.roleSummaryText})`
            },
            el('span', { class: 'coverage-tile-abbr', 'aria-hidden': 'true' }, region.abbr),
            el('span', { class: 'coverage-tile-slots', 'aria-hidden': 'true' }, desc.shortTileLabel)
          ));
        }
      }
    }

    if (tableBody) {
      const sorted = [...pack.regions].sort((a, b) => a.name.localeCompare(b.name));
      tableBody.replaceChildren(...sorted.map((r) => {
        const desc = describeRegionCoverage(r, pack.unitLabel, pack.roleTracks);
        const actionCell = r.status === 'active' && r.chapterUrl
          ? el('td', { 'data-label': 'Action' }, el('a', { href: resolveRelativeHref(r.chapterUrl) }, `Open ${r.name} campaign`))
          : el('td', { 'data-label': 'Action' }, el('button', { type: 'button', class: 'btn-link-inline', 'data-pick-region': r.code }, `Volunteer in ${r.name}`));
        return el(
          'tr',
          {},
          el('th', { scope: 'row' }, `${r.name} `, el('span', { class: 'table-sub' }, r.code)),
          el('td', { 'data-label': 'Status' }, desc.badgeText),
          el('td', { 'data-label': 'Co-Lead Slots' }, `${r.leadsCount}/${r.targetMax} · ${desc.roleSummaryText}`),
          actionCell
        );
      }));
    }
  }

  /* Configure intake mode UI upfront */
  if (intakeMode === 'static') {
    if (staticPanel) staticPanel.hidden = false;
    if (submitBtn) submitBtn.hidden = true;
    if (storageNote) storageNote.textContent = 'Static mode active: no database requests are made and nothing is stored on a server.';
  } else if (intakeMode === 'external') {
    const extUrl = readMeta('volunteer-form-url');
    if (externalPanel) externalPanel.hidden = false;
    if (submitBtn) submitBtn.hidden = true;
    if (externalLink && SAFE_HTTPS_URL.test(extUrl)) {
      externalLink.href = extUrl;
    } else if (externalLink) {
      externalLink.setAttribute('aria-disabled', 'true');
      externalLink.addEventListener('click', (e) => {
        if (externalLink.getAttribute('aria-disabled') === 'true') e.preventDefault();
      });
    }
    if (storageNote) storageNote.textContent = 'External intake mode active: submissions go to the linked form.';
  }

  /* Event bindings */
  gridEl?.addEventListener('click', (e) => {
    const tile = e.target.closest('.coverage-tile');
    if (!tile) return;
    selectRegion(tile.dataset.code);
  });

  tableBody?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-pick-region]');
    if (!btn) return;
    selectRegion(btn.dataset.pickRegion);
    document.getElementById('volunteer-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    nameInput?.focus({ preventScroll: true });
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyFilter(btn.dataset.filter || 'all'));
  });

  regionSelect?.addEventListener('change', () => {
    if (regionSelect.value) selectRegion(regionSelect.value, { syncSelect: false });
    else clearRegionSelection();
  });

  roleGroup?.addEventListener('change', () => {
    state.roleEditedByUser = true;
    updateStaticLinks();
  });

  [nameInput, emailInput, githubInput].forEach((input) => {
    input?.addEventListener('input', () => input.setCustomValidity(''));
  });

  [nameInput, emailInput, availabilitySelect, githubInput, noteInput].forEach((input) => {
    input?.addEventListener('input', updateStaticLinks);
    input?.addEventListener('change', updateStaticLinks);
  });

  selectionSignupBtn?.addEventListener('click', () => {
    document.getElementById('volunteer-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    nameInput?.focus({ preventScroll: true });
  });

  copyStaticBtn?.addEventListener('click', async () => {
    updateStaticLinks();
    try {
      await navigator.clipboard.writeText(staticOutput.value);
      copyStaticBtn.textContent = 'Copied Signup Text';
    } catch {
      staticOutput.focus();
      staticOutput.select();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearSubmitError();

    if (intakeMode !== 'firebase') {
      updateStaticLinks();
      return;
    }

    if (hpInput && hpInput.value) return;

    const regionCode = (regionSelect?.value || '').trim();
    const role = selectedRole().trim();
    const volunteerName = (nameInput?.value || '').trim();
    const volunteerEmail = (emailInput?.value || '').trim();
    const githubHandle = (githubInput?.value || '').trim().replace(/^@+/, '');
    const availability = (availabilitySelect?.value || '').trim();
    const note = (noteInput?.value || '').trim();

    nameInput.setCustomValidity(volunteerName.length < 2 ? 'Enter a name or alias.' : '');
    emailInput.setCustomValidity(!EMAIL_REGEX.test(volunteerEmail) ? 'Enter a valid email address.' : '');
    githubInput.setCustomValidity(githubHandle && !GITHUB_HANDLE_REGEX.test(githubHandle) ? 'Invalid GitHub handle.' : '');

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    if (navigator.onLine === false) {
      showSubmitError('You are offline, so your volunteer signup was not saved. Reconnect and try again.');
      return;
    }

    const region = state.pack?.regions.find((r) => r.code === regionCode);
    const payload = {
      country: state.pack?.country || regionCode.slice(0, 2),
      region: regionCode,
      volunteerName,
      volunteerEmail,
      role,
      availability,
      githubHandle,
      note
    };

    submitBtn.disabled = true;
    const btnSpan = submitBtn.querySelector('span');
    const originalLabel = btnSpan?.textContent || 'Send Volunteer Signup';
    if (btnSpan) btnSpan.textContent = 'Sending…';

    try {
      const backend = await getBackend();
      if (backend.mode === 'unavailable') {
        showSubmitError('Could not reach the volunteer server. Check your connection and try again.');
        return;
      }

      const regionName = region ? region.name : regionCode;
      if (backend.mode === 'firebase') {
        const res = await backend.submit(payload);
        const refCode = res.id.slice(0, 8).toUpperCase();
        receiptSummary.textContent = `Volunteer signup received for ${regionName} (Reference #${refCode}). Maintainers will follow up at ${volunteerEmail}.`;
      } else {
        const count = saveLocalStagedVolunteer({
          id: crypto.randomUUID?.() ?? String(Date.now()),
          ...payload,
          createdAtIso: new Date().toISOString()
        });
        receiptSummary.textContent = `Staged locally in this browser for ${regionName} (Entry #${count}). Connect Firebase to accept live signups.`;
      }

      form.hidden = true;
      if (banner) banner.hidden = true;
      receipt.hidden = false;
      receiptHeading?.focus({ preventScroll: true });
    } catch (err) {
      console.error('Volunteer signup failed:', err);
      showSubmitError('Your volunteer signup was not saved. Check your entries and try again.');
    } finally {
      submitBtn.disabled = false;
      if (btnSpan) btnSpan.textContent = originalLabel;
    }
  });

  resetBtn?.addEventListener('click', () => {
    const keepRegion = state.selectedCode;
    form.reset();
    clearSubmitError();
    receipt.hidden = true;
    form.hidden = false;
    state.roleEditedByUser = false;
    if (keepRegion) selectRegion(keepRegion);
    regionSelect?.focus();
  });

  /* Load coverage pack + optional chapters registry */
  try {
    const [pack, chapters] = await Promise.all([
      fetchSameOriginJson(readMeta('coverage-pack') || '../coverage.json'),
      fetchSameOriginJson(readMeta('chapters-pack') || '../chapters.json').catch(() => null)
    ]);

    if (!pack) {
      throw new Error('Coverage pack could not be loaded.');
    }
    const problems = checkCoveragePack(pack);
    if (problems.length) {
      console.error('Coverage pack refused:', problems);
      throw new Error('Coverage pack failed validation.');
    }
    if (chapters && checkChapterRegistry(chapters).length === 0) {
      const syncProblems = checkCoverageAgainstChapters(pack, chapters);
      if (syncProblems.length) {
        console.warn('Coverage/chapters mismatch:', syncProblems);
      }
    }

    state.pack = pack;
    renderBoard(pack);

    const params = new URLSearchParams(location.search);
    const paramRegion = (params.get('region') || '').trim().toUpperCase();
    const paramZip = (params.get('zip') || '').replace(/\D/g, '').slice(0, 5);
    let initialCode = '';
    if (paramRegion && pack.regions.some((r) => r.code === paramRegion)) {
      initialCode = paramRegion;
    } else if (paramZip && pack.country === 'US') {
      const place = placeForPostalCode(paramZip);
      if (place?.region && pack.regions.some((r) => r.code === place.region)) {
        initialCode = place.region;
      }
    }
    if (!initialCode) {
      initialCode = pack.regions.find((r) => r.status === 'active')?.code || pack.regions[0]?.code || '';
    }
    if (initialCode) {
      selectRegion(initialCode);
    }
  } catch (err) {
    console.error('Coverage initialization failed:', err);
    if (storageNote) {
      storageNote.textContent = 'Could not load the coverage directory just now. You can still submit using the list above.';
    }
  }

  if (intakeMode === 'firebase' && storageNote) {
    getBackend().then((backend) => {
      if (backend.mode === 'firebase') {
        // Developer status only; visitors don't need backend details.
        storageNote.textContent = isLocalDevHost() ? `Connected to Firebase (${backend.projectId}).` : '';
      } else if (backend.mode === 'local') {
        storageNote.textContent = 'Local staging mode active (add Firebase config in firebase-config.js or deploy to Firebase Hosting for live intake).';
      }
    });
  }
});
