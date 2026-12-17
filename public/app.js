import {
  checkPack, createRegion, holdersOf, officeContactForm, officeEmails, safeHttpsUrl, seatCount, seatName
} from './region.js';
import {
  PROVIDERS, buildProviderUrl, composeDraft, formatRecipientsForCopy, getProvider,
  resolveRecipientPlan, updateGreetingLine
} from './email-composer.js';
import { checkBoundsPack, locateDistricts } from './district-locate.js';
import { placeForPostalCode, resolveFirebaseConfigSpec, resolveHubLinkHref } from './chapters.js';
import { syncMastheadLayouts, syncNavRegionLinks } from './nav.js';

/* This file holds no facts about a place. Everything the page knows about its region (name, postal
   codes, chambers, offices, who holds them) comes from the region pack named in
   <meta name="region-pack"> in index.html. Campaign copy, letter presets, and statewide committees
   stay in index.html.

   Every saved signature and screenshot is filed under the page's region and campaign, which the page
   declares in <meta name="region"> and <meta name="campaign">. firestore.rules and storage.rules
   accept only the regions and campaigns they list.

   Backend mode comes from <meta name="intake-mode">:
     - "firebase" (default): enables the constituent petition form + Firebase/local staging intake.
     - "static": zero-backend mode (no Firebase fetches, no database, no PII stored); switches the
       top action panel to a browser-only postal lookup + direct lawmaker email flow. */

// Same pattern firestore.rules enforces on signerEmail, so the form never sends an address the rules reject.
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LOCAL_STORAGE_KEY = `le_petition_v2_${location.pathname.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'root'}`;
const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
// Postal codes are handled as five digits, which is true of every US region. Other shapes are not supported yet.
const POSTAL_CODE_DIGITS = 5;
// Region-wide committees live in #statewide-offices in index.html. A mailto link marked
// data-fallback-recipient supplies optional committee CC and the explicit committee-only alternative.
const FALLBACK_RECIPIENT_SELECTOR = '#statewide-offices a[data-fallback-recipient][href^="mailto:"]';
const FALLBACK_EMAIL_SUBJECT = 'Constituent request';
// The shapes of a region code (ISO 3166-2, such as US-NY) and a campaign name (such as video-gates).
const REGION_CODE_REGEX = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;
const CAMPAIGN_REGEX = /^[a-z][a-z0-9-]{0,31}$/;

/* Where this page's signatures and screenshots are filed. Both values are written in the page itself,
   so a signature can still be saved when the region pack fails to load. Null when either is missing or
   malformed, and then the page saves nothing. */
function readIntakeTags() {
  const read = (name) => (document.querySelector(`meta[name="${name}"]`)?.content || '').trim();
  const region = read('region');
  const campaign = read('campaign');
  return REGION_CODE_REGEX.test(region) && CAMPAIGN_REGEX.test(campaign) ? { region, campaign } : null;
}
const INTAKE_TAGS = readIntakeTags();

/* Where to send visitors who type a ZIP code from another state: the hub's "find your state" lookup
   (docs/CHAPTERS.md). <meta name="hub-url"> may be a relative path while the campaign shares the hub's
   origin (Phase 1: "../../") or an https://laborethics.org URL once it moves to a subdomain (Phase 2).
   Anything that is neither on this site nor on laborethics.org is ignored. */
function hubLookupHref(zip) {
  const rawHubMeta = (document.querySelector('meta[name="hub-url"]')?.content || '').trim();
  const url = new URL(resolveHubLinkHref(rawHubMeta, '', document.baseURI));
  url.searchParams.set('zip', zip);
  url.hash = 'find-your-state';
  return url.href;
}

/* The region pack. Only a file on this site is loaded, and a pack that fails its checks is refused,
   so nothing is shown from data the page would misread. Resolves to null when there is no usable pack. */
async function loadRegion() {
  try {
    const path = document.querySelector('meta[name="region-pack"]')?.content;
    if (!path) return null;
    const url = new URL(path, document.baseURI);
    if (url.origin !== location.origin) return null;
    const res = await fetch(url);
    if (!res.ok) return null;
    const pack = await res.json();
    const problems = checkPack(pack);
    if (problems.length) {
      console.error('Region pack refused:', problems);
      return null;
    }
    // Signatures are filed under the region the page declares, so the lawmakers shown must be that region's.
    const declared = (document.querySelector('meta[name="region"]')?.content || '').trim();
    if (declared && pack.region.code !== declared) {
      console.error(`Region pack refused: it describes ${pack.region.code}, but this page declares ${declared}.`);
      return null;
    }
    return createRegion(pack);
  } catch (err) {
    console.error('Region pack unavailable:', err);
    return null;
  }
}

/* Local staging keeps entries in this browser only, so it is a developer preview. On any public
   host a missing backend has to surface as an error, never as a saved signature. */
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

function isWindows() {
  return /^win/i.test(navigator.userAgentData?.platform || navigator.platform || '');
}

function isCoarsePointer() {
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

function copyShortcutLabel() {
  return /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '')
    ? 'Cmd+C'
    : 'Ctrl+C';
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

/* Firebase Backend Resolution (Hosting auto-init or explicit config; local staging on dev hosts only) */
async function resolveFirebaseBackend() {
  if (!INTAKE_TAGS) {
    throw new Error('This page needs <meta name="region"> and <meta name="campaign"> before it can save signatures.');
  }
  const allowLocalStaging = isLocalDevHost();
  let config = null;
  let useEmulators = false;

  const spec = resolveFirebaseConfigSpec(
    document.querySelector('meta[name="firebase-config"]')?.content,
    document.baseURI,
    new URL('./firebase-config.js', import.meta.url).href
  );
  if (spec.error) {
    throw new Error(spec.error);
  }

  try {
    const mod = await import(spec.moduleUrl);
    if (mod.FIREBASE_CONFIG?.projectId) config = mod.FIREBASE_CONFIG;
    useEmulators = Boolean(mod.USE_FIREBASE_EMULATORS);
  } catch {
    if (spec.explicit && !allowLocalStaging) {
      throw new Error('Configured <meta name="firebase-config"> module could not be loaded.');
    }
    // Default firebase-config.js is optional on Firebase Hosting, which serves /__/firebase/init.json.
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
    { getFirestore, collection, addDoc, serverTimestamp, connectFirestoreEmulator },
    { getStorage, ref, uploadBytes, connectStorageEmulator }
  ] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js'),
    import('https://www.gstatic.com/firebasejs/11.1.0/firebase-storage.js')
  ]);

  const app = initializeApp(config);
  const db = getFirestore(app);
  const storage = getStorage(app);

  if (useEmulators) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }

  return {
    mode: 'firebase',
    projectId: config.projectId,
    async submit(payload, screenshotFile) {
      let screenshotPath = '';
      if (screenshotFile) {
        const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
        const ext = extMap[screenshotFile.type] || 'png';
        const token = crypto.randomUUID().replace(/-/g, '');
        screenshotPath = `evidence/${payload.region}/${payload.campaign}/${payload.zipCode}_${token}.${ext}`;
        const storageRef = ref(storage, screenshotPath);
        await uploadBytes(storageRef, screenshotFile, { contentType: screenshotFile.type });
      }

      const docBody = {
        region: payload.region,
        campaign: payload.campaign,
        zipCode: payload.zipCode,
        signerName: payload.signerName,
        createdAt: serverTimestamp()
      };
      if (payload.signerEmail) docBody.signerEmail = payload.signerEmail;
      if (payload.company) docBody.company = payload.company;
      if (payload.companyOther) docBody.companyOther = payload.companyOther;
      if (payload.note) docBody.note = payload.note;
      if (screenshotPath) docBody.screenshotPath = screenshotPath;
      if (payload.followUpOf) docBody.followUpOf = payload.followUpOf;

      const docRef = await addDoc(collection(db, 'submissions'), docBody);
      return { id: docRef.id, screenshotPath };
    }
  };
}

let backendAttempt = null;

function getBackend() {
  if (!backendAttempt) {
    const attempt = resolveFirebaseBackend().catch((err) => {
      console.error('Signature backend unavailable:', err);
      if (backendAttempt === attempt) backendAttempt = null;
      return { mode: 'unavailable' };
    });
    backendAttempt = attempt;
  }
  return backendAttempt;
}

function getLocalStagedEntries() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalStagedEntry(entry) {
  const entries = getLocalStagedEntries();
  entries.push(entry);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entries));
  return entries.length;
}

function newLocalEntryId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function buildMailLink(email) {
  const link = document.createElement('a');
  link.href = `mailto:${email}`;
  link.textContent = email;
  return link;
}

function buildOutsideLink(url, text, subject) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = text;
  const sr = document.createElement('span');
  sr.className = 'visually-hidden';
  sr.textContent = ' (opens in a new tab)';
  link.append(sr);
  if (subject) {
    link.setAttribute('aria-label', `${text}: ${subject} (opens in a new tab)`);
  }
  return link;
}

function buildRepHead(title, note) {
  const head = document.createElement('div');
  head.className = 'rep-head';
  if (title) {
    const strong = document.createElement('strong');
    strong.textContent = title;
    head.append(strong);
  }
  if (note) {
    const span = document.createElement('span');
    span.textContent = note;
    head.append(span);
  }
  return head;
}

function buildHolderLinks(holder) {
  const links = document.createElement('div');
  links.className = 'rep-links';
  if (holder.email) links.append(buildMailLink(holder.email));

  const phones = [];
  if (holder.districtPhone) phones.push(`District: ${holder.districtPhone}`);
  if (holder.capitolPhone) phones.push(`Capitol: ${holder.capitolPhone}`);
  if (phones.length) {
    const span = document.createElement('span');
    span.textContent = phones.join(' · ');
    links.append(span);
  }

  const profileUrl = safeHttpsUrl(holder.profileUrl);
  if (profileUrl) links.append(buildOutsideLink(profileUrl, 'Member page', holder.name));
  const formUrl = safeHttpsUrl(holder.contactFormUrl);
  if (formUrl) links.append(buildOutsideLink(formUrl, 'Contact form', holder.name));
  return links;
}

function buildOfficeDetails({ chamber, id, office }) {
  const wrap = document.createElement('div');
  wrap.className = 'rep-office-details';
  const holders = holdersOf(office);
  const only = holders.length === 1 ? holders[0] : null;
  const seat = seatName(office, id);
  const officeName = `${chamber.name} ${seat}`;
  const officeUrl = safeHttpsUrl(office?.officeUrl);
  const lookupUrl = safeHttpsUrl(chamber.lookupUrl);

  const badge = document.createElement('span');
  badge.className = 'rep-badge';
  badge.textContent = `${seat}${only?.party ? ` (${only.party})` : ''}`;
  wrap.append(badge);

  const blocks = holders.map((holder) => ({
    head: buildRepHead(only || !holder.party ? holder.name : `${holder.name} (${holder.party})`),
    links: buildHolderLinks(holder)
  }));

  const seats = seatCount(office);
  const unnamed = seats - holders.length;
  if (unnamed > 0) {
    const what = seats === 1 ? 'this seat' : `${unnamed} of this district's ${seats} seats`;
    const them = unnamed === 1 ? 'it' : 'them';
    const next = officeUrl
      ? `Check its official page for current contact details for ${them}.`
      : `Use the official lookup site to check who holds ${them}.`;
    const links = document.createElement('div');
    links.className = 'rep-links';
    blocks.push({ head: buildRepHead(holders.length ? '' : officeName, `No name on file for ${what}. ${next}`), links });
  }

  const seatLinks = blocks[blocks.length - 1].links;
  if (office?.email) seatLinks.append(buildMailLink(office.email));
  if (officeUrl) seatLinks.append(buildOutsideLink(officeUrl, 'Official district page', officeName));
  const formUrl = safeHttpsUrl(office?.contactFormUrl);
  if (formUrl) seatLinks.append(buildOutsideLink(formUrl, 'Official contact form', officeName));
  if (!officeUrl && lookupUrl && !holders.some((holder) => safeHttpsUrl(holder.profileUrl))) {
    seatLinks.append(buildOutsideLink(lookupUrl, `Check on the official ${chamber.name} site`));
  }

  for (const { head, links } of blocks) {
    wrap.append(head);
    if (links.childNodes.length) wrap.append(links);
  }

  return { wrap, only, seat };
}

function buildChamberGroup({ chamber, items, pickedId, code }) {
  const lookupUrl = safeHttpsUrl(chamber.lookupUrl);

  if (items.length > 1) {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'rep-chamber-group rep-chamber-fieldset';
    fieldset.id = `chamber-group-${chamber.key}`;

    const legend = document.createElement('legend');
    legend.className = 'rep-chamber-legend';
    legend.textContent = `${chamber.name} — Choose your ${chamber.memberTitle}`;
    fieldset.append(legend);

    const helper = document.createElement('p');
    helper.className = 'rep-chamber-lookup';
    helper.append(`ZIP ${code} is split between ${items.length} districts. Choose yours below`);
    if (lookupUrl) {
      helper.append(', or ');
      helper.append(buildOutsideLink(lookupUrl, `check on the official ${chamber.name} site`));
    }
    helper.append('.');
    fieldset.append(helper);

    const radioGroup = document.createElement('div');
    radioGroup.className = 'rep-radio-group';

    for (const { id, office } of items) {
      const option = document.createElement('div');
      option.className = 'rep-option-card';

      const { wrap, only, seat } = buildOfficeDetails({ chamber, id, office });
      const radioId = `rep-opt-${chamber.key}-${id.replace(/[^a-z0-9_-]/gi, '_')}`;

      const row = document.createElement('div');
      row.className = 'rep-pick-row';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.id = radioId;
      radio.name = `rep-pick-${chamber.key}`;
      radio.value = id;
      radio.checked = pickedId === id;

      const label = document.createElement('label');
      label.className = 'rep-pick';
      label.htmlFor = radioId;
      const hasEmail = officeEmails(office).length > 0;
      const formUrl = officeContactForm(office);
      if (only) {
        label.textContent = hasEmail
          ? `${only.name} is my ${chamber.memberTitle.toLowerCase()}`
          : formUrl
            ? `${only.name} is my ${chamber.memberTitle.toLowerCase()} (uses contact form)`
            : `${only.name} is my ${chamber.memberTitle.toLowerCase()} (no email on file)`;
      } else {
        label.textContent = `${seat} is my ${chamber.shortName} district`;
      }

      row.append(radio, label);
      option.append(row, wrap);
      radioGroup.append(option);
    }

    fieldset.append(radioGroup);
    return fieldset;
  }

  const card = document.createElement('div');
  card.className = 'rep-chamber-group rep-chamber-single';
  card.id = `chamber-group-${chamber.key}`;

  const heading = document.createElement('div');
  heading.className = 'rep-chamber-head';
  const title = document.createElement('strong');
  title.textContent = chamber.name;
  heading.append(title);
  card.append(heading);

  if (items.length === 1) {
    const { wrap } = buildOfficeDetails({ chamber, id: items[0].id, office: items[0].office });
    card.append(wrap);
  } else {
    const empty = document.createElement('p');
    empty.className = 'local-reps-empty';
    empty.textContent = `No ${chamber.name} office matched for this postal code.`;
    card.append(empty);
  }

  return card;
}

document.addEventListener('DOMContentLoaded', () => {
  const rawHubMeta = (document.querySelector('meta[name="hub-url"]')?.content || '').trim();
  if (rawHubMeta) {
    document.querySelectorAll('a[data-hub-link]').forEach((a) => {
      a.href = resolveHubLinkHref(rawHubMeta, a.getAttribute('data-hub-link') || '', document.baseURI);
    });
  }
  syncNavRegionLinks();

  const petitionPanel = document.getElementById('petition');
  const petitionHeaderFirebase = document.getElementById('petition-header-firebase');
  const form = document.getElementById('petition-form');
  const zipInput = document.getElementById('zip-code');
  const zipStatus = document.getElementById('zip-status');
  const nameInput = document.getElementById('signer-name');
  const emailInput = document.getElementById('signer-email');
  const companySelect = document.getElementById('company');
  const companyOtherWrap = document.getElementById('company-other-wrap');
  const companyOtherInput = document.getElementById('company-other');
  const screenshotInput = document.getElementById('screenshot');
  const screenshotPreview = document.getElementById('screenshot-preview');
  const screenshotThumbSlot = document.getElementById('screenshot-thumb-slot');
  const screenshotName = document.getElementById('screenshot-name');
  const screenshotSize = document.getElementById('screenshot-size');
  const screenshotClear = document.getElementById('screenshot-clear');
  const screenshotErrorText = document.getElementById('screenshot-error-text');
  const noteInput = document.getElementById('note');
  const submitBtn = document.getElementById('submit-petition-btn');
  const submitError = document.getElementById('submit-error');
  const storageModeNote = document.getElementById('storage-mode-note');
  const receiptBox = document.getElementById('submission-receipt');
  const receiptHeading = document.getElementById('receipt-heading');
  const receiptSummary = document.getElementById('receipt-summary');
  const receiptEmailCta = document.getElementById('receipt-email-cta');
  const fileAnotherBtn = document.getElementById('file-another-btn');

  const staticActionPanel = document.getElementById('static-action-panel');
  const staticActionForm = document.getElementById('static-action-form');
  const staticZipInput = document.getElementById('static-zip-code');
  const staticZipStatus = document.getElementById('static-zip-status');
  const staticNameInput = document.getElementById('static-signer-name');
  const externalPetitionWrap = document.getElementById('external-petition-wrap');
  const externalPetitionLink = document.getElementById('external-petition-link');
  const privacyLedgerFirebase = document.getElementById('privacy-ledger-firebase');
  const staticPrivacyNote = document.getElementById('static-privacy-note');
  const mastheadCta = document.getElementById('masthead-cta');
  const skipLink = document.getElementById('skip-link');

  const contactsSection = document.getElementById('albany-contacts');
  const contactsHeading = document.getElementById('contacts-heading');
  const signedNote = document.getElementById('contacts-signed-note');
  const repZipLookup = document.getElementById('rep-zip-lookup');
  const splitLocateBar = document.getElementById('split-locate-bar');
  const locateDistrictBtn = document.getElementById('locate-district-btn');
  const locateStatus = document.getElementById('locate-status');
  const repsStatusLive = document.getElementById('reps-status-live');
  const localRepsList = document.getElementById('local-reps-list');
  const localRepsNote = document.getElementById('local-reps-note');

  const composerHeading = document.getElementById('composer-heading');
  const recipientStatusList = document.getElementById('recipient-status-list');
  const recipientsCopyFallback = document.getElementById('recipients-copy-fallback');
  const recipientAltBar = document.getElementById('recipient-alt-bar');
  const contactFormPanel = document.getElementById('contact-form-panel');
  const emailSubjectInput = document.getElementById('email-subject');
  const editKeptNotice = document.getElementById('edit-kept-notice');
  const editKeptText = document.getElementById('edit-kept-text');
  const updateGreetingBtn = document.getElementById('update-greeting-btn');
  const rebuildLetterBtn = document.getElementById('rebuild-letter-btn');
  const toggleEditBtn = document.getElementById('toggle-edit-btn');
  const resetLetterBtn = document.getElementById('reset-letter-btn');
  const messagePreview = document.getElementById('message-preview');
  const constituentTemplate = document.getElementById('constituent-template');
  const windowsLengthNote = document.getElementById('windows-length-note');
  const openDraftBtn = document.getElementById('open-draft-btn');
  const openDraftLabel = document.getElementById('open-draft-label');
  const copyTemplateBtn = document.getElementById('copy-template-btn');
  const copyFeedback = document.getElementById('copy-feedback');
  const backToDraftBtn = document.getElementById('back-to-draft-btn');
  const serviceDisclosure = document.getElementById('service-disclosure');
  const serviceCurrentLabel = document.getElementById('service-current-label');
  const providerChoices = document.getElementById('provider-choices');
  const providerHintNote = document.getElementById('provider-hint-note');
  const presetCurrentLabel = document.getElementById('preset-current-label');
  const presetChoices = document.getElementById('preset-choices');
  const ccOptionBlock = document.getElementById('cc-option-block');
  const ccCommitteeToggle = document.getElementById('cc-committee-toggle');
  const ccCommitteeLabel = document.getElementById('cc-committee-label');
  const ccCommitteeHint = document.getElementById('cc-committee-hint');
  const copyRecipientsBtn = document.getElementById('copy-recipients-btn');
  const copySubjectBtn = document.getElementById('copy-subject-btn');
  const copyBodyBtn = document.getElementById('copy-body-btn');
  const replaceDraftDialog = document.getElementById('replace-draft-dialog');
  const exportLocalBtn = document.getElementById('export-local-btn');

  const declaredMode = (document.querySelector('meta[name="intake-mode"]')?.content || '').trim().toLowerCase();
  const isStaticMode = declaredMode === 'static' || !form;

  if (isStaticMode) {
    if (petitionHeaderFirebase) petitionHeaderFirebase.hidden = true;
    if (form) form.hidden = true;
    if (receiptBox) receiptBox.hidden = true;
    if (staticActionPanel) {
      staticActionPanel.hidden = false;
      if (petitionPanel) petitionPanel.setAttribute('aria-labelledby', 'static-action-heading');
    }
    if (privacyLedgerFirebase) privacyLedgerFirebase.hidden = true;
    if (staticPrivacyNote) staticPrivacyNote.hidden = false;
    if (exportLocalBtn) exportLocalBtn.hidden = true;
    if (mastheadCta) {
      mastheadCta.textContent = 'Email Lawmakers';
      mastheadCta.setAttribute('href', '#albany-contacts');
    }
    document.querySelectorAll('[data-hide-in-static]').forEach((el) => {
      el.hidden = true;
    });
    syncMastheadLayouts();
    if (skipLink) {
      skipLink.textContent = 'Skip to Lawmaker Lookup';
      skipLink.setAttribute('href', '#petition');
    }
    const externalUrl = safeHttpsUrl(document.querySelector('meta[name="external-petition-url"]')?.content?.trim());
    if (externalUrl && externalPetitionWrap && externalPetitionLink) {
      externalPetitionLink.href = externalUrl;
      externalPetitionWrap.hidden = false;
    }
  }

  const { syncAria } = form && !isStaticMode ? setupAccessibleValidation(form) : { syncAria: () => {} };
  let activeObjectUrl = null;
  let region = null;
  let regionLoadFailed = false;
  let boundsPackPromise = null;
  let firstSubmissionId = null;

  const boundsMetaPath = (document.querySelector('meta[name="region-bounds"]')?.content || '').trim();
  const canUseBrowserLocation = Boolean(boundsMetaPath && navigator.geolocation);

  const loadBoundsPack = () => {
    if (!boundsMetaPath) return Promise.resolve(null);
    if (!boundsPackPromise) {
      boundsPackPromise = (async () => {
        const url = new URL(boundsMetaPath, document.baseURI);
        if (url.origin !== location.origin) return null;
        const res = await fetch(url);
        if (!res.ok) return null;
        const pack = await res.json();
        const problems = checkBoundsPack(pack);
        if (problems.length) {
          console.error('Region bounds pack refused:', problems);
          return null;
        }
        if (region && pack.region !== region.code) {
          console.error(`Bounds pack region ${pack.region} does not match ${region.code}.`);
          return null;
        }
        return pack;
      })().catch((err) => {
        console.error('Region bounds pack unavailable:', err);
        boundsPackPromise = null;
        return null;
      });
    }
    return boundsPackPromise;
  };

  const setLocateStatus = (message, tone = 'info') => {
    if (!locateStatus) return;
    locateStatus.hidden = !message;
    locateStatus.dataset.tone = tone;
    locateStatus.textContent = '';
    if (message) {
      requestAnimationFrame(() => {
        locateStatus.textContent = message;
      });
    }
  };

  const updateLocateBarVisibility = (matched) => {
    if (!splitLocateBar) return;
    const isSplit = Boolean(matched && matched.some(({ items }) => items.length > 1));
    splitLocateBar.hidden = !(canUseBrowserLocation && isSplit);
    if (splitLocateBar.hidden) setLocateStatus('');
  };

  const emptyRepsMessage = localRepsList?.querySelector('.local-reps-empty')?.textContent.trim()
    || 'Enter your postal code to display your lawmakers here.';
  const initialRecipientEmptyMessage = recipientStatusList?.querySelector('.recipient-status-empty')?.textContent.trim()
    || 'Matched from your postal code.';

  const fallbackCommittees = [...document.querySelectorAll(FALLBACK_RECIPIENT_SELECTOR)]
    .map((link) => {
      const email = link.getAttribute('href').slice('mailto:'.length).split('?')[0].trim();
      const row = link.closest('li');
      const name = (link.dataset.committeeName || row?.querySelector('.rep-head strong')?.textContent || '').trim();
      const chair = (row?.querySelector('.rep-head span')?.textContent || '').trim();
      const greeting = (link.dataset.committeeGreeting || '').trim();
      const purpose = (link.dataset.committeePurpose || '').trim();
      return { email, name, chair, greeting, purpose };
    })
    .filter((entry) => EMAIL_REGEX.test(entry.email));

  function readLetterPresets() {
    const raw = document.getElementById('letter-presets')?.textContent;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.short && parsed?.detailed) return parsed;
      } catch (err) {
        console.error('Could not parse #letter-presets:', err);
      }
    }
    return {
      short: {
        id: 'short',
        label: 'Short request',
        subject: emailSubjectInput?.defaultValue || FALLBACK_EMAIL_SUBJECT,
        openerWithLocation: '',
        openerWithoutLocation: '',
        middle: constituentTemplate?.defaultValue || '',
        signoff: 'Thanks'
      }
    };
  }

  const presets = readLetterPresets();

  /* One canonical state model for recipients, CC, preset, provider, and independent subject/body dirty flags. */
  const state = {
    code: '',
    picks: {},
    includeCommitteeCc: false,
    committeeOnly: false,
    presetId: 'short',
    providerId: 'mailto',
    providerChosenByUser: false,
    providerHintedFromEmail: false,
    subject: emailSubjectInput?.value || presets.short.subject || FALLBACK_EMAIL_SUBJECT,
    body: constituentTemplate?.value || '',
    subjectDirty: false,
    bodyDirty: false,
    editMode: false,
    submittedSnapshot: null,
    lastPlan: null,
    lastBuiltUrl: null,
    lastRecipientSignature: '',
    dirtyNoticeReason: '',
    pendingPresetId: null
  };

  /* Progressive enhancement: bounded readable preview with explicit "Edit message" toggle */
  const setEditMode = (editing, { focusEditor = false } = {}) => {
    state.editMode = Boolean(editing);
    if (!messagePreview || !constituentTemplate || !toggleEditBtn) return;
    toggleEditBtn.hidden = false;
    toggleEditBtn.setAttribute('aria-expanded', String(state.editMode));
    toggleEditBtn.textContent = state.editMode ? 'Preview message' : 'Edit message';
    messagePreview.hidden = state.editMode;
    constituentTemplate.hidden = !state.editMode;
    if (state.editMode && focusEditor) {
      constituentTemplate.focus();
    }
  };

  const renderMessagePreview = (text) => {
    if (!messagePreview) return;
    const paragraphs = String(text || '').split(/\n{2,}/).filter((block) => block.trim() !== '');
    const nodes = paragraphs.map((block) => {
      const p = document.createElement('p');
      const lines = block.split('\n');
      lines.forEach((line, idx) => {
        if (idx > 0) p.append(document.createElement('br'));
        p.append(document.createTextNode(line));
      });
      return p;
    });
    messagePreview.replaceChildren(...nodes);
  };

  let feedbackTimer;
  const showFeedback = (message, { persist = false, showBackLink = false, tone = 'info' } = {}) => {
    if (!copyFeedback) return;
    clearTimeout(feedbackTimer);
    copyFeedback.dataset.tone = tone;
    copyFeedback.textContent = '';
    requestAnimationFrame(() => {
      copyFeedback.textContent = message;
    });
    if (backToDraftBtn) backToDraftBtn.hidden = !showBackLink;
    if (!persist && message) {
      feedbackTimer = setTimeout(() => {
        copyFeedback.textContent = '';
        copyFeedback.dataset.tone = 'info';
        if (backToDraftBtn) backToDraftBtn.hidden = true;
      }, 6000);
    }
  };

  const clearFeedback = () => {
    if (!copyFeedback) return;
    clearTimeout(feedbackTimer);
    copyFeedback.textContent = '';
    copyFeedback.dataset.tone = 'info';
    if (backToDraftBtn) backToDraftBtn.hidden = true;
  };

  const announceRepsStatus = (message) => {
    if (!repsStatusLive) return;
    repsStatusLive.textContent = '';
    requestAnimationFrame(() => {
      repsStatusLive.textContent = message;
    });
  };

  const scrollAndFocus = (el, block = 'center') => {
    if (!el) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block });
    el.focus({ preventScroll: true });
  };

  const focusChamberChoice = (chamberKey) => {
    const group = document.getElementById(`chamber-group-${chamberKey}`);
    const target = group?.querySelector('input[type="radio"]') || group;
    scrollAndFocus(target);
  };

  const activeSignerName = () => {
    if (isStaticMode) return staticNameInput?.value.trim() || '';
    if (state.submittedSnapshot) return state.submittedSnapshot.signerName;
    return nameInput?.value.trim() || '';
  };

  const activeSignerEmail = () => {
    if (isStaticMode) return '';
    if (state.submittedSnapshot) return state.submittedSnapshot.signerEmail;
    return emailInput?.value.trim() || '';
  };

  /* The signer's own words for the draft: one sentence about the company (template from the campaign page's
     data-letter-line, on the chosen option or on #company, with {{company}}), then their note. */
  const personalFromPetition = () => {
    const option = companySelect?.selectedOptions?.[0];
    let companyLine = '';
    if (option?.value) {
      const name = option.value === 'other' ? companyOtherInput?.value.trim() || '' : option.textContent.trim();
      const template = option.dataset.letterLine || companySelect.dataset.letterLine || '';
      if (template && (name || !template.includes('{{company}}'))) companyLine = template.replaceAll('{{company}}', name);
    }
    return [companyLine, noteInput?.value.trim() || ''].filter(Boolean).join(' ');
  };

  // Only after signing, so the draft never changes while someone is still filling in the petition.
  const activePersonal = () => (isStaticMode ? '' : state.submittedSnapshot?.personal || '');

  const localityForCode = (code) => (region?.accepts(code) ? region.localityFor(code) || '' : '');

  const lawmakerTitles = (field) =>
    region ? region.chambers.map((chamber) => chamber[field] || chamber.memberTitle).join(' and ') : 'lawmakers';

  const setRepsNote = (message) => {
    if (!localRepsNote) return;
    localRepsNote.hidden = !message;
    localRepsNote.textContent = message;
  };

  const showRepsEmpty = (message) => {
    if (!localRepsList) return;
    const p = document.createElement('p');
    p.className = 'local-reps-empty';
    p.textContent = message;
    localRepsList.replaceChildren(p);
  };

  /* Build provider radio options inside "Change email service" disclosure once */
  const renderProviderOptions = () => {
    if (!providerChoices) return;
    const frag = document.createDocumentFragment();
    for (const provider of PROVIDERS) {
      const row = document.createElement('div');
      row.className = 'choice-row';
      const id = `provider-opt-${provider.id}`;

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.id = id;
      radio.name = 'email-provider';
      radio.value = provider.id;
      radio.checked = state.providerId === provider.id;

      const label = document.createElement('label');
      label.className = 'choice-label';
      label.htmlFor = id;
      const strong = document.createElement('strong');
      strong.textContent = provider.label;
      const desc = document.createElement('span');
      desc.textContent = provider.description;
      label.append(strong, desc);

      row.append(radio, label);
      frag.append(row);
    }
    providerChoices.replaceChildren(frag);
  };

  const syncProviderControls = () => {
    const provider = getProvider(state.providerId);
    if (serviceCurrentLabel) serviceCurrentLabel.textContent = provider.label;
    providerChoices?.querySelectorAll('input[name="email-provider"]').forEach((radio) => {
      radio.checked = radio.value === provider.id;
    });
    if (providerHintNote) {
      if (state.providerHintedFromEmail && !state.providerChosenByUser) {
        providerHintNote.hidden = false;
        providerHintNote.textContent = `Suggested from the email address you entered (${provider.label}). Switch anytime.`;
      } else {
        providerHintNote.hidden = true;
        providerHintNote.textContent = '';
      }
    }
  };

  /* Render recipient readiness rows ("Who receives this?") */
  const renderRecipientPanel = (plan) => {
    if (!recipientStatusList) return;
    const items = [];

    if (plan.mode === 'committee-only') {
      const li = document.createElement('li');
      li.className = 'recipient-status-item recipient-status-item--alt';
      const head = document.createElement('div');
      head.className = 'recipient-status-head';
      const label = document.createElement('strong');
      label.textContent = 'Alternative recipient (not your district office)';
      const stateTag = document.createElement('span');
      stateTag.className = 'recipient-state recipient-state--alt';
      stateTag.textContent = 'Committee staff';
      head.append(label, stateTag);
      li.append(head);

      for (const entry of plan.to) {
        const detail = document.createElement('div');
        detail.className = 'recipient-detail';
        const who = document.createElement('span');
        who.textContent = entry.label;
        const addr = document.createElement('code');
        addr.className = 'recipient-email';
        addr.textContent = entry.email;
        detail.append(who, addr);
        li.append(detail);
      }
      items.push(li);
    } else if (!plan.chambers.length || !plan.code || plan.code.length < POSTAL_CODE_DIGITS) {
      const li = document.createElement('li');
      li.className = 'recipient-status-item';
      const span = document.createElement('span');
      span.className = 'recipient-status-empty';
      span.textContent = plan.regionLoadFailed
        ? 'The lawmaker directory could not be loaded. Use the official street lookup links or email the committee instead.'
        : initialRecipientEmptyMessage;
      li.append(span);
      items.push(li);
    } else if (!plan.regionAccepted || !plan.regionListed) {
      const li = document.createElement('li');
      li.className = 'recipient-status-item';
      const head = document.createElement('div');
      head.className = 'recipient-status-head';
      const label = document.createElement('strong');
      label.textContent = `${region?.postalName || 'ZIP'} ${plan.code}`;
      const stateTag = document.createElement('span');
      stateTag.className = 'recipient-state recipient-state--muted';
      stateTag.textContent = 'No office matched';
      head.append(label, stateTag);
      const detail = document.createElement('p');
      detail.className = 'recipient-inline-note';
      detail.textContent = !plan.regionAccepted
        ? `Outside ${region?.longName || 'this region'}. Enter a valid in-region postal code to match your lawmakers.`
        : `${plan.notices[0] || 'Not in our district directory.'} Use the official street lookup links below to find your lawmakers.`;
      li.append(head, detail);
      items.push(li);
    } else {
      for (const entry of plan.chambers) {
        if (entry.status === 'included') {
          const matchedEntries = plan.to.filter((t) => t.chamberKey === entry.chamber.key);
          for (const rec of matchedEntries) {
            const li = document.createElement('li');
            li.className = 'recipient-status-item recipient-status-item--included';
            const row = document.createElement('div');
            row.className = 'recipient-status-row';
            const detail = document.createElement('div');
            detail.className = 'recipient-detail';
            const who = document.createElement('strong');
            who.textContent = rec.label;
            const addr = document.createElement('code');
            addr.className = 'recipient-email';
            addr.textContent = rec.email;
            detail.append(who, addr);
            const badge = document.createElement('span');
            badge.className = 'recipient-state recipient-state--included';
            badge.textContent = entry.statusLabel;
            row.append(detail, badge);
            li.append(row);
            items.push(li);
          }
          continue;
        }

        if (entry.status === 'choose') {
          const li = document.createElement('li');
          li.className = 'recipient-status-item recipient-status-item--choose';
          const row = document.createElement('div');
          row.className = 'recipient-status-row';
          const detail = document.createElement('div');
          detail.className = 'recipient-detail';
          const title = document.createElement('strong');
          title.textContent = entry.chamber.name;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-link-inline';
          btn.textContent = `Select your ${entry.chamber.memberTitle}`;
          btn.addEventListener('click', () => focusChamberChoice(entry.chamber.key));
          detail.append(title, btn);
          const badge = document.createElement('span');
          badge.className = 'recipient-state recipient-state--choose';
          badge.textContent = entry.statusLabel;
          row.append(detail, badge);
          li.append(row);
          items.push(li);
          continue;
        }

        const li = document.createElement('li');
        li.className = `recipient-status-item recipient-status-item--${entry.status}`;

        const head = document.createElement('div');
        head.className = 'recipient-status-head';
        const title = document.createElement('strong');
        title.textContent = entry.chamber.name;
        const badge = document.createElement('span');
        badge.className = `recipient-state recipient-state--${entry.status}`;
        badge.textContent = entry.statusLabel;
        head.append(title, badge);
        li.append(head);

        if (entry.status === 'contact-form') {
          const note = document.createElement('p');
          note.className = 'recipient-inline-note';
          note.textContent = `${entry.officeLabel} takes messages through an official web form and is not included in the email draft.`;
          li.append(note);
        } else if (entry.status === 'no-email') {
          const note = document.createElement('p');
          note.className = 'recipient-inline-note';
          note.textContent = `${entry.officeLabel} has no email on file, so this email will not reach it.`;
          li.append(note);
          if (entry.officeUrl) {
            const actions = document.createElement('div');
            actions.className = 'recipient-inline-actions';
            actions.append(buildOutsideLink(entry.officeUrl, 'Official district page', entry.officeLabel));
            li.append(actions);
          }
        } else {
          const note = document.createElement('p');
          note.className = 'recipient-inline-note';
          note.textContent = 'No district matched for this chamber.';
          li.append(note);
        }

        items.push(li);
      }

      for (const rec of plan.cc) {
        const li = document.createElement('li');
        li.className = 'recipient-status-item recipient-status-item--cc';
        const row = document.createElement('div');
        row.className = 'recipient-status-row';
        const detail = document.createElement('div');
        detail.className = 'recipient-detail';
        const who = document.createElement('strong');
        who.textContent = rec.label;
        const addr = document.createElement('code');
        addr.className = 'recipient-email';
        addr.textContent = rec.email;
        detail.append(who, addr);
        const badge = document.createElement('span');
        badge.className = 'recipient-state recipient-state--cc';
        badge.textContent = 'CC';
        row.append(detail, badge);
        li.append(row);
        items.push(li);
      }
    }

    recipientStatusList.replaceChildren(...items);

    /* Explicit alternative bar ("Email the committee instead" vs "Switch back to district lawmakers") */
    if (recipientAltBar) {
      recipientAltBar.replaceChildren();
      if (plan.mode === 'committee-only') {
        recipientAltBar.hidden = false;
        const p = document.createElement('p');
        p.textContent = 'This draft goes to committee staff, not your district office.';
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'btn-secondary-sm';
        backBtn.textContent = 'Switch back to district lawmakers';
        backBtn.addEventListener('click', () => {
          state.committeeOnly = false;
          clearFeedback();
          recomputeAndRender({ reason: 'recipient-mode' });
          if (state.lastPlan?.firstUnresolvedChamberKey) {
            focusChamberChoice(state.lastPlan.firstUnresolvedChamberKey);
          }
        });
        recipientAltBar.append(p, backBtn);
      } else if (plan.mode === 'unresolved' && plan.committeeFallback.available) {
        recipientAltBar.hidden = false;
        const p = document.createElement('p');
        p.textContent = plan.hasUnresolvedSplit
          ? 'Pick at least one district lawmaker above to address your representatives, or send to the committee instead.'
          : 'No district email is ready yet. You can email committee staff instead (not your district office).';
        const altBtn = document.createElement('button');
        altBtn.type = 'button';
        altBtn.className = 'btn-secondary-sm';
        altBtn.textContent = 'Email the committee instead';
        altBtn.addEventListener('click', () => {
          state.committeeOnly = true;
          clearFeedback();
          recomputeAndRender({ reason: 'recipient-mode' });
        });
        recipientAltBar.append(p, altBtn);
      } else {
        recipientAltBar.hidden = true;
      }
    }

    /* Separate contact-form fallback path (never implied to be inside the email compose action) */
    if (contactFormPanel) {
      const formOffices = plan.contactFormOffices.filter((office) => office.contactFormUrl);
      if (formOffices.length && plan.mode !== 'committee-only') {
        contactFormPanel.hidden = false;
        contactFormPanel.replaceChildren();

        const title = document.createElement('strong');
        title.textContent = 'Separate step: official contact form';
        const desc = document.createElement('p');
        desc.textContent = 'Email drafts cannot submit through a web form. Open the form below, then copy your subject and message to paste in.';
        contactFormPanel.append(title, desc);

        const actions = document.createElement('div');
        actions.className = 'contact-form-actions';
        for (const office of formOffices) {
          const link = buildOutsideLink(office.contactFormUrl, `Open ${office.officeLabel} contact form`);
          link.className = 'btn-secondary-sm';
          actions.append(link);
        }
        const copySubj = document.createElement('button');
        copySubj.type = 'button';
        copySubj.className = 'btn-secondary-sm';
        copySubj.textContent = 'Copy subject';
        copySubj.addEventListener('click', () => copyField('subject'));
        const copyMsg = document.createElement('button');
        copyMsg.type = 'button';
        copyMsg.className = 'btn-secondary-sm';
        copyMsg.textContent = 'Copy message';
        copyMsg.addEventListener('click', () => copyField('body'));
        actions.append(copySubj, copyMsg);
        contactFormPanel.append(actions);
      } else {
        contactFormPanel.hidden = true;
        contactFormPanel.replaceChildren();
      }
    }

    /* Committee CC option inside "Letter options & copy fields" */
    if (ccOptionBlock && ccCommitteeToggle && ccCommitteeLabel && ccCommitteeHint) {
      if (plan.committeeFallback.available && plan.mode === 'district') {
        ccOptionBlock.hidden = false;
        const primaryCommittee = fallbackCommittees[0];
        const names = plan.committeeFallback.names.join(' & ');
        const emails = plan.committeeFallback.emails.join(', ');
        ccCommitteeLabel.textContent = `Also CC ${names} (${emails})`;
        if (plan.ccAlreadyIncluded) {
          ccCommitteeToggle.checked = false;
          ccCommitteeToggle.disabled = true;
          ccCommitteeHint.textContent = 'Already included in your district recipients above (not duplicated).';
        } else {
          ccCommitteeToggle.disabled = false;
          ccCommitteeToggle.checked = state.includeCommitteeCc;
          ccCommitteeHint.textContent = primaryCommittee?.purpose
            || 'Adds committee staff as a CC copy in addition to your district lawmakers.';
        }
      } else {
        ccOptionBlock.hidden = true;
      }
    }
  };

  /* Render Open Draft button & pre-click Windows length notice */
  const renderComposeAction = (plan) => {
    if (!openDraftBtn || !openDraftLabel) return;
    const provider = getProvider(state.providerId);
    const built = buildProviderUrl(provider.id, {
      to: plan.toEmails,
      cc: plan.ccEmails,
      subject: state.subject,
      body: state.body,
      isWindows: isWindows()
    });
    state.lastBuiltUrl = built;

    if (plan.mode === 'unresolved') {
      openDraftBtn.setAttribute('aria-disabled', 'true');
      openDraftBtn.href = '#local-reps-box';
      openDraftBtn.removeAttribute('target');
      openDraftBtn.removeAttribute('rel');
      openDraftLabel.textContent = `Open draft in ${provider.label}`;
      if (windowsLengthNote) {
        windowsLengthNote.hidden = true;
        windowsLengthNote.textContent = '';
      }
      return;
    }

    openDraftBtn.removeAttribute('aria-disabled');
    openDraftBtn.href = built.url;
    if (built.opensNewTab) {
      openDraftBtn.target = '_blank';
      openDraftBtn.rel = 'noopener noreferrer';
      openDraftLabel.textContent = `Open draft in ${provider.label}`;
      const sr = document.createElement('span');
      sr.className = 'visually-hidden';
      sr.textContent = ' (opens in a new tab)';
      openDraftLabel.append(sr);
    } else {
      openDraftBtn.removeAttribute('target');
      openDraftBtn.removeAttribute('rel');
      openDraftLabel.textContent = `Open draft in ${provider.label}`;
    }

    if (windowsLengthNote) {
      if (built.truncatedOnWindows) {
        windowsLengthNote.hidden = false;
        windowsLengthNote.textContent = 'This draft is longer than Windows desktop mail links reliably carry. Opening Email app copies the full message to your clipboard so you can paste it in—or pick Gmail, Outlook, or Yahoo under Change email service.';
      } else {
        windowsLengthNote.hidden = true;
        windowsLengthNote.textContent = '';
      }
    }
  };

  /* Master canonical recompute & render (never clobbers dirty user edits) */
  const recomputeAndRender = ({ reason = '', forceRebuild = false } = {}) => {
    const plan = resolveRecipientPlan({
      region,
      code: state.code,
      picks: state.picks,
      committees: fallbackCommittees,
      includeCommitteeCc: state.includeCommitteeCc,
      committeeOnly: state.committeeOnly,
      regionLoadFailed
    });

    if (reason === 'pick' && plan.hasDistrictRecipients && state.committeeOnly) {
      state.committeeOnly = false;
      return recomputeAndRender({ reason: 'pick-switch' });
    }

    const recipientSignature = JSON.stringify({
      mode: plan.mode,
      to: plan.toEmails,
      cc: plan.ccEmails,
      greeting: plan.greeting
    });
    const recipientsChanged = Boolean(state.lastRecipientSignature) && state.lastRecipientSignature !== recipientSignature;
    state.lastRecipientSignature = recipientSignature;
    state.lastPlan = plan;

    // The device's default email app stays the default until the visitor picks another service.
    if (!state.providerChosenByUser) {
      state.providerId = 'mailto';
      state.providerHintedFromEmail = false;
    }

    const activePreset = presets[state.presetId] || presets.short;
    const generated = composeDraft({
      preset: activePreset,
      plan,
      locality: localityForCode(state.code),
      regionLongName: region?.longName || '',
      postalName: region?.postalName || 'ZIP',
      code: state.code,
      signerName: activeSignerName(),
      personal: activePersonal()
    });

    if (forceRebuild) {
      state.subject = generated.subject;
      state.body = generated.body;
      state.subjectDirty = false;
      state.bodyDirty = false;
      state.dirtyNoticeReason = '';
    } else {
      if (!state.subjectDirty) state.subject = generated.subject;
      if (!state.bodyDirty) {
        state.body = generated.body;
        state.dirtyNoticeReason = '';
      } else if (recipientsChanged && reason !== 'init') {
        state.dirtyNoticeReason = 'recipients';
      } else if (reason === 'details') {
        state.dirtyNoticeReason = 'details';
      }
    }

    if (emailSubjectInput && emailSubjectInput.value !== state.subject) {
      emailSubjectInput.value = state.subject;
    }
    if (constituentTemplate && constituentTemplate.value !== state.body) {
      constituentTemplate.value = state.body;
    }
    renderMessagePreview(state.body);

    if (resetLetterBtn) {
      resetLetterBtn.hidden = !(state.subjectDirty || state.bodyDirty);
    }

    if (editKeptNotice && editKeptText) {
      const showNotice = Boolean(state.bodyDirty && state.dirtyNoticeReason);
      editKeptNotice.hidden = !showNotice;
      if (showNotice) {
        editKeptText.textContent = state.dirtyNoticeReason === 'recipients'
          ? 'Recipients changed. Your edited message was kept.'
          : 'Your details changed. Your edited message was kept.';
      }
    }

    if (presetCurrentLabel) {
      presetCurrentLabel.textContent = activePreset.label || (state.presetId === 'detailed' ? 'Detailed policy + meeting request' : 'Short request');
    }
    presetChoices?.querySelectorAll('input[name="letter-preset"]').forEach((radio) => {
      radio.checked = radio.value === state.presetId;
    });

    if (recipientsCopyFallback) {
      recipientsCopyFallback.hidden = true;
    }

    setRepsNote(plan.notices.join(' '));
    renderRecipientPanel(plan);
    syncProviderControls();
    renderComposeAction(plan);
  };

  /* Render left-column directory only when postal code changes or pack finishes loading (preserves radio focus!) */
  const renderLocalRepsDirectory = (rawCode, { announce = false } = {}) => {
    const code = (rawCode || '').trim();
    const codeChanged = state.code !== code;
    if (codeChanged) {
      state.code = code;
      state.picks = {};
      state.committeeOnly = false;
      clearFeedback();
      setLocateStatus('');
    }

    if (code.length < POSTAL_CODE_DIGITS) {
      updateLocateBarVisibility(null);
      showRepsEmpty(emptyRepsMessage);
      recomputeAndRender({ reason: codeChanged ? 'zip' : 'init' });
      return;
    }

    if (!region) {
      updateLocateBarVisibility(null);
      showRepsEmpty(regionLoadFailed
        ? 'We could not load the lawmaker directory. Use the official street lookup links or email the committee instead.'
        : 'Loading the lawmaker directory…');
      recomputeAndRender({ reason: 'init' });
      return;
    }

    if (!region.accepts(code)) {
      updateLocateBarVisibility(null);
      showRepsEmpty(`${region.postalName} ${code} is outside ${region.longName}. Enter a ${POSTAL_CODE_DIGITS}-digit ${region.abbr} ${region.postalName} code to display your ${lawmakerTitles('memberLongTitle')}.`);
      recomputeAndRender({ reason: 'zip' });
      if (announce) announceRepsStatus(`${region.postalName} ${code} is outside ${region.longName}.`);
      return;
    }

    const matched = region.officesFor(code);
    if (!matched) {
      updateLocateBarVisibility(null);
      const locality = region.localityFor(code);
      showRepsEmpty(`${region.postalName} ${code}${locality ? ` (${locality})` : ''} is not in our district directory. Use the official street lookup links below to find your ${lawmakerTitles('memberTitle')}.`);
      recomputeAndRender({ reason: 'zip' });
      if (announce) announceRepsStatus(`${region.postalName} ${code} is not in our district directory.`);
      return;
    }

    updateLocateBarVisibility(matched);
    const groups = matched.map(({ chamber, items }) =>
      buildChamberGroup({ chamber, items, pickedId: state.picks[chamber.key], code })
    );
    localRepsList.replaceChildren(...groups);
    recomputeAndRender({ reason: codeChanged ? 'zip' : 'init' });

    if (announce && state.lastPlan) {
      const summary = state.lastPlan.chambers
        .map((c) => `${c.chamber.shortName}: ${c.statusLabel}`)
        .join('; ');
      announceRepsStatus(`${region.postalName} ${code} matched. ${summary}.`);
    }
  };

  const renderZipStatus = (el, cleaned, staticCopy) => {
    if (!el) return;
    if (cleaned.length < POSTAL_CODE_DIGITS || !region) {
      el.hidden = true;
      el.dataset.state = 'idle';
      el.textContent = '';
      return;
    }
    const locality = region.localityFor(cleaned);
    el.hidden = false;
    if (!region.accepts(cleaned)) {
      el.dataset.state = 'out-of-state';
      const place = placeForPostalCode(cleaned);
      const pageRegion = INTAKE_TAGS?.region || region.code;
      if (place?.kind === 'military') {
        el.textContent = `${region.postalName} ${cleaned} is a ${place.name} ${region.postalName}. Use the ${region.abbr} ${region.postalName} where you are registered to vote.`;
      } else if (place && place.region !== pageRegion) {
        // Another state: say so plainly and point to the hub, which knows which states have a chapter.
        el.replaceChildren(`${region.postalName} ${cleaned} looks like it is for ${place.name}, outside ${region.longName}. This page can only reach ${region.abbr} lawmakers. `);
        const link = document.createElement('a');
        link.href = hubLookupHref(cleaned);
        link.textContent = `Find the campaign for ${place.name}`;
        el.append(link);
      } else {
        el.textContent = staticCopy
          ? `${region.postalName} ${cleaned} is outside ${region.longName} — enter a ${region.abbr} ${region.postalName} to look up lawmakers.`
          : `${region.postalName} ${cleaned} is outside ${region.longName} — enter a ${region.abbr} ${region.postalName} to sign.`;
      }
    } else if (!region.isListed(cleaned)) {
      el.dataset.state = 'unlisted';
      el.textContent = `${cleaned} is in the ${region.name} range${locality ? ` (${locality})` : ''} but not in our district directory.`;
    } else {
      el.dataset.state = 'in-state';
      el.textContent = `${region.name} ${region.postalName}: ${locality ? `${locality} (${cleaned})` : cleaned}`;
    }
  };

  const applyZipAcrossPage = (rawZip, source) => {
    const cleaned = rawZip.replace(/[^\d]/g, '').slice(0, POSTAL_CODE_DIGITS);
    if (zipInput && source !== 'petition' && zipInput.value !== cleaned) {
      zipInput.value = cleaned;
    }
    if (staticZipInput && source !== 'static' && staticZipInput.value !== cleaned) {
      staticZipInput.value = cleaned;
    }
    if (repZipLookup && source !== 'lookup' && repZipLookup.value !== cleaned) {
      repZipLookup.value = cleaned;
    }
    zipInput?.setCustomValidity('');

    renderZipStatus(zipStatus, cleaned, false);
    renderZipStatus(staticZipStatus, cleaned, true);
    renderLocalRepsDirectory(cleaned, { announce: source !== 'init' && cleaned.length === POSTAL_CODE_DIGITS });
  };

  /* Copy helpers with honest clipboard-denial fallback (never claims success when blocked) */
  const copyField = async (which) => {
    const plan = state.lastPlan;
    const shortcut = copyShortcutLabel();

    if (which === 'recipients') {
      const text = formatRecipientsForCopy({ to: plan?.toEmails || [], cc: plan?.ccEmails || [] });
      if (!text) {
        showFeedback('No recipient email addresses are selected yet.');
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        showFeedback('Copied recipient email addresses.');
      } catch {
        if (recipientsCopyFallback) {
          recipientsCopyFallback.value = text;
          recipientsCopyFallback.hidden = false;
          recipientsCopyFallback.focus();
          recipientsCopyFallback.select();
        }
        showFeedback(`Clipboard access was blocked. Press ${shortcut} to copy the highlighted recipient addresses.`, { persist: true, tone: 'warning' });
      }
      return;
    }

    if (which === 'subject') {
      const text = state.subject;
      try {
        await navigator.clipboard.writeText(text);
        showFeedback('Copied email subject.');
      } catch {
        emailSubjectInput?.focus();
        emailSubjectInput?.select();
        showFeedback(`Clipboard access was blocked. Press ${shortcut} to copy the highlighted subject.`, { persist: true, tone: 'warning' });
      }
      return;
    }

    // body
    try {
      await navigator.clipboard.writeText(state.body);
      showFeedback('Copied email message.');
    } catch {
      setEditMode(true, { focusEditor: true });
      constituentTemplate?.select();
      showFeedback(`Clipboard access was blocked. Press ${shortcut} to copy the highlighted message.`, { persist: true, tone: 'warning' });
    }
  };

  const updateExportButtonVisibility = () => {
    if (!exportLocalBtn || isStaticMode) return;
    const count = isLocalDevHost() ? getLocalStagedEntries().length : 0;
    if (count > 0) {
      exportLocalBtn.hidden = false;
      exportLocalBtn.textContent = `Export Locally Staged Packet (${count} JSON)`;
    } else {
      exportLocalBtn.hidden = true;
    }
  };

  const showSubmitError = (message) => {
    submitError.textContent = message;
    submitError.hidden = false;
  };

  const clearSubmitError = () => {
    submitError.hidden = true;
    submitError.textContent = '';
  };

  /* Wire composer editing events (independent subject/body dirty flags) */
  emailSubjectInput?.addEventListener('input', () => {
    state.subject = emailSubjectInput.value;
    state.subjectDirty = true;
    if (resetLetterBtn) resetLetterBtn.hidden = false;
    if (state.lastPlan) renderComposeAction(state.lastPlan);
  });

  constituentTemplate?.addEventListener('input', () => {
    state.body = constituentTemplate.value;
    state.bodyDirty = true;
    renderMessagePreview(state.body);
    if (resetLetterBtn) resetLetterBtn.hidden = false;
    if (state.lastPlan) renderComposeAction(state.lastPlan);
  });

  toggleEditBtn?.addEventListener('click', () => {
    setEditMode(!state.editMode, { focusEditor: !state.editMode });
  });

  updateGreetingBtn?.addEventListener('click', () => {
    if (!state.lastPlan) return;
    state.body = updateGreetingLine(state.body, state.lastPlan.greeting);
    state.dirtyNoticeReason = '';
    if (constituentTemplate) constituentTemplate.value = state.body;
    renderMessagePreview(state.body);
    if (editKeptNotice) editKeptNotice.hidden = true;
    renderComposeAction(state.lastPlan);
    showFeedback('Greeting updated; your edited message was kept.');
  });

  rebuildLetterBtn?.addEventListener('click', () => {
    recomputeAndRender({ reason: 'rebuild', forceRebuild: true });
    showFeedback('Letter rebuilt with current recipients and details.');
  });

  resetLetterBtn?.addEventListener('click', () => {
    recomputeAndRender({ reason: 'reset', forceRebuild: true });
    showFeedback('Letter reset to default.');
  });

  /* Preset switching with dirty-edit confirmation modal (<dialog>) */
  presetChoices?.addEventListener('change', (e) => {
    const radio = e.target;
    if (!radio.matches?.('input[name="letter-preset"]')) return;
    const requestedId = radio.value;
    if (!presets[requestedId] || requestedId === state.presetId) return;

    if (state.subjectDirty || state.bodyDirty) {
      // Revert visual radio until confirmed in dialog
      presetChoices.querySelectorAll('input[name="letter-preset"]').forEach((item) => {
        item.checked = item.value === state.presetId;
      });
      state.pendingPresetId = requestedId;
      if (replaceDraftDialog?.showModal) {
        replaceDraftDialog.showModal();
      } else if (window.confirm('Replace your edits with this letter?')) {
        state.presetId = requestedId;
        state.pendingPresetId = null;
        recomputeAndRender({ reason: 'preset', forceRebuild: true });
        showFeedback(`Switched to ${presets[requestedId].label}.`);
      }
      return;
    }

    state.presetId = requestedId;
    recomputeAndRender({ reason: 'preset', forceRebuild: true });
    showFeedback(`Switched to ${presets[requestedId].label}.`);
  });

  replaceDraftDialog?.addEventListener('close', () => {
    const decision = replaceDraftDialog.returnValue;
    replaceDraftDialog.returnValue = '';
    const nextId = state.pendingPresetId;
    state.pendingPresetId = null;
    if (decision === 'replace' && nextId && presets[nextId]) {
      state.presetId = nextId;
      recomputeAndRender({ reason: 'preset', forceRebuild: true });
      showFeedback(`Switched to ${presets[nextId].label}.`);
    }
  });

  /* Provider choice & Committee CC toggle */
  providerChoices?.addEventListener('change', (e) => {
    const radio = e.target;
    if (!radio.matches?.('input[name="email-provider"]')) return;
    state.providerId = radio.value;
    state.providerChosenByUser = true;
    state.providerHintedFromEmail = false;
    syncProviderControls();
    if (state.lastPlan) renderComposeAction(state.lastPlan);
    if (serviceDisclosure) serviceDisclosure.open = false;
    showFeedback(`Email service set to ${getProvider(state.providerId).label}.`);
  });

  ccCommitteeToggle?.addEventListener('change', () => {
    state.includeCommitteeCc = ccCommitteeToggle.checked;
    recomputeAndRender({ reason: 'cc' });
  });

  /* Open draft click: intercept unresolved state; report truthful draft-opened status (never "sent") */
  openDraftBtn?.addEventListener('click', async (e) => {
    const plan = state.lastPlan;
    if (!plan || plan.mode === 'unresolved') {
      e.preventDefault();
      if (plan?.hasUnresolvedSplit && plan.firstUnresolvedChamberKey) {
        focusChamberChoice(plan.firstUnresolvedChamberKey);
        showFeedback('Choose a lawmaker for your district first, or select "Email the committee instead."', { persist: true, tone: 'warning' });
      } else if (!state.code || state.code.length < POSTAL_CODE_DIGITS) {
        scrollAndFocus(repZipLookup);
        showFeedback('Enter a 5-digit New York ZIP code first, or select "Email the committee instead."', { persist: true, tone: 'warning' });
      } else if (plan?.contactFormOffices?.some((o) => o.contactFormUrl)) {
        scrollAndFocus(contactFormPanel?.querySelector('a') || contactFormPanel);
        showFeedback('Your matched office uses a web contact form. Open the form and copy your subject and message.', { persist: true, tone: 'warning' });
      } else {
        scrollAndFocus(recipientAltBar?.querySelector('button') || repZipLookup);
        showFeedback('No district email address is ready yet. Use the official lookup links or select "Email the committee instead."', { persist: true, tone: 'warning' });
      }
      return;
    }

    const built = state.lastBuiltUrl;
    const provider = getProvider(state.providerId);

    if (built?.truncatedOnWindows) {
      try {
        await navigator.clipboard.writeText(state.body);
        showFeedback('Full message copied. Paste it into the draft that opens in your email app, then review and send it there.', { persist: true, showBackLink: true });
      } catch {
        setEditMode(true, { focusEditor: true });
        constituentTemplate?.select();
        showFeedback(`Your email app is opening, but clipboard copy was blocked. Press ${copyShortcutLabel()} to copy the highlighted message, then paste it into the draft.`, { persist: true, showBackLink: true, tone: 'warning' });
      }
      return;
    }

    if (built?.opensNewTab) {
      showFeedback(`Draft opened in ${provider.label}. Review and send it there.`, { persist: true, showBackLink: true });
    } else {
      showFeedback('Draft handed off to your email app. Review and send it there.', { persist: true, showBackLink: true });
    }
  });

  backToDraftBtn?.addEventListener('click', () => {
    scrollAndFocus(composerHeading, 'start');
  });

  copyTemplateBtn?.addEventListener('click', () => copyField('body'));
  copyRecipientsBtn?.addEventListener('click', () => copyField('recipients'));
  copySubjectBtn?.addEventListener('click', () => copyField('subject'));
  copyBodyBtn?.addEventListener('click', () => copyField('body'));

  /* Sync ZIP, name, and email inputs live (non-destructive if user already edited letter) */
  zipInput?.addEventListener('input', () => applyZipAcrossPage(zipInput.value, 'petition'));
  staticZipInput?.addEventListener('input', () => applyZipAcrossPage(staticZipInput.value, 'static'));
  repZipLookup?.addEventListener('input', () => applyZipAcrossPage(repZipLookup.value, 'lookup'));

  nameInput?.addEventListener('input', () => {
    nameInput.setCustomValidity('');
    recomputeAndRender({ reason: 'details' });
  });
  staticNameInput?.addEventListener('input', () => {
    recomputeAndRender({ reason: 'details' });
  });
  emailInput?.addEventListener('input', () => {
    emailInput.setCustomValidity('');
    recomputeAndRender({ reason: 'details' });
  });

  /* Subtle client-side geolocation for split ZIPs (coordinates never leave the browser) */
  locateDistrictBtn?.addEventListener('click', async () => {
    if (!canUseBrowserLocation || !region || !state.code) return;
    const matched = region.officesFor(state.code);
    if (!matched) return;

    const labelSpan = locateDistrictBtn.querySelector('span');
    const originalLabel = labelSpan?.textContent || 'Use my location';
    locateDistrictBtn.disabled = true;
    if (labelSpan) labelSpan.textContent = 'Checking location…';
    setLocateStatus('Checking your district locally in this browser…');

    const getPosition = () => new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000
      });
    });

    try {
      const [boundsPack, position] = await Promise.all([loadBoundsPack(), getPosition()]);
      if (!boundsPack) {
        setLocateStatus('Could not load the local district map. Pick your district below or check on the official site.', 'warning');
        return;
      }

      const candidateOfficesByChamber = {};
      for (const { chamber, items } of matched) {
        candidateOfficesByChamber[chamber.key] = items.map((item) => item.id);
      }

      const result = locateDistricts({
        boundsPack,
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        accuracyMeters: position.coords.accuracy,
        candidateOfficesByChamber
      });

      const appliedLabels = [];
      for (const [chamberKey, districtId] of Object.entries(result.appliedPicks)) {
        const chamberGroup = matched.find((g) => g.chamber.key === chamberKey);
        const officeItem = chamberGroup?.items.find((item) => item.id === districtId);
        if (!chamberGroup || !officeItem) continue;
        state.picks[chamberKey] = districtId;
        const radio = localRepsList?.querySelector(
          `input[type="radio"][name="rep-pick-${CSS.escape(chamberKey)}"][value="${CSS.escape(districtId)}"]`
        );
        if (radio) radio.checked = true;
        appliedLabels.push(`${chamberGroup.chamber.shortName} ${seatName(officeItem.office, districtId)}`);
      }

      if (appliedLabels.length) {
        clearFeedback();
        recomputeAndRender({ reason: 'pick' });
      }

      const accText = result.accuracyMeters >= 1000
        ? `~${(result.accuracyMeters / 1000).toFixed(1)} km`
        : `~${result.accuracyMeters} m`;

      if (result.outcome === 'matched') {
        setLocateStatus(`Matched ${appliedLabels.join(' and ')} from your location.`, 'success');
      } else if (result.outcome === 'partial') {
        const ambiguousChambers = region.chambers
          .filter((c) => result.chambers[c.key]?.status === 'ambiguous-accuracy')
          .map((c) => c.shortName);
        const extra = ambiguousChambers.length
          ? ` Browser accuracy (${accText}) overlaps more than one ${ambiguousChambers.join(' / ')} district—verify below.`
          : ' Verify the remaining chamber below.';
        setLocateStatus(`Matched ${appliedLabels.join(' and ')}.${extra}`, 'info');
      } else if (result.outcome === 'outside-zip') {
        setLocateStatus(`Your current location doesn't match ${region.postalName} ${state.code} (only use location if you're at home).`, 'warning');
      } else if (result.outcome === 'ambiguous-accuracy') {
        setLocateStatus(`Browser location accuracy (${accText}) overlaps multiple districts in ${region.postalName} ${state.code}—pick yours below or check the official site.`, 'warning');
      } else {
        setLocateStatus(`Your current location appears to be outside ${region.longName}.`, 'warning');
      }
    } catch (err) {
      if (err?.code === 1) {
        setLocateStatus('Location permission was declined. Pick your district below or check on the official site.', 'warning');
      } else {
        setLocateStatus('Could not get a location fix from your browser. Pick your district below or check on the official site.', 'warning');
      }
    } finally {
      locateDistrictBtn.disabled = false;
      if (labelSpan) labelSpan.textContent = originalLabel;
    }
  });

  /* Split-ZIP district radio choice (updates state without destroying radio DOM or focus) */
  localRepsList?.addEventListener('change', (e) => {
    const radio = e.target;
    if (!radio.matches?.('input[type="radio"][name^="rep-pick-"]')) return;
    const chamberKey = radio.name.slice('rep-pick-'.length);
    state.picks[chamberKey] = radio.value;
    clearFeedback();
    recomputeAndRender({ reason: 'pick' });
    const pickedChamber = state.lastPlan?.chambers.find((c) => c.chamber.key === chamberKey);
    if (pickedChamber) {
      announceRepsStatus(`${pickedChamber.chamber.name} set to ${pickedChamber.officeLabel}: ${pickedChamber.statusLabel}.`);
    }
  });

  /* Static-mode explicit jump button (user-activated, never timed) */
  staticActionForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const zip = staticZipInput?.value.trim() || '';
    if (zip) applyZipAcrossPage(zip, 'static');
    else recomputeAndRender({ reason: 'details' });
    const firstRadio = state.lastPlan?.firstUnresolvedChamberKey
      ? document.getElementById(`chamber-group-${state.lastPlan.firstUnresolvedChamberKey}`)?.querySelector('input[type="radio"]')
      : null;
    if (firstRadio) scrollAndFocus(firstRadio, 'center');
    else scrollAndFocus(contactsSection || contactsHeading, 'start');
    if (!firstRadio) contactsHeading?.focus({ preventScroll: true });
  });

  /* Receipt explicit next-step CTA (user-activated, replaces timed 650ms jump) */
  receiptEmailCta?.addEventListener('click', (e) => {
    e.preventDefault();
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    contactsSection?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    const target = signedNote && !signedNote.hidden ? signedNote : contactsHeading;
    target?.focus({ preventScroll: true });
  });

  /* Conditional optional company name */
  companySelect?.addEventListener('change', () => {
    const showOther = companySelect.value === 'other' || companySelect.value === 'hirevue_corporate';
    if (companyOtherWrap) companyOtherWrap.hidden = !showOther;
    if (!showOther && companyOtherInput) companyOtherInput.value = '';
  });

  /* Screenshot Upload Validation & Preview */
  const clearScreenshot = () => {
    if (!screenshotInput) return;
    screenshotInput.value = '';
    screenshotInput.setCustomValidity('');
    screenshotInput.classList.remove('user-invalid-fallback', 'user-valid-fallback');
    syncAria(screenshotInput, false);
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
    screenshotThumbSlot?.replaceChildren();
    if (screenshotPreview) screenshotPreview.hidden = true;
  };

  screenshotInput?.addEventListener('change', () => {
    const file = screenshotInput.files?.[0];
    screenshotInput.setCustomValidity('');
    if (!file) {
      clearScreenshot();
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      screenshotErrorText.textContent = 'Screenshot must be a PNG, JPG, or WebP image.';
      screenshotInput.setCustomValidity(screenshotErrorText.textContent);
      screenshotInput.classList.add('user-invalid-fallback');
      syncAria(screenshotInput, true);
      screenshotPreview.hidden = true;
      return;
    }

    if (file.size > MAX_SCREENSHOT_BYTES) {
      screenshotErrorText.textContent = 'Screenshot is over 8 MB. Crop or compress it and try again.';
      screenshotInput.setCustomValidity(screenshotErrorText.textContent);
      screenshotInput.classList.add('user-invalid-fallback');
      syncAria(screenshotInput, true);
      screenshotPreview.hidden = true;
      return;
    }

    screenshotInput.classList.remove('user-invalid-fallback');
    syncAria(screenshotInput, false);
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = URL.createObjectURL(file);
    const thumb = document.createElement('img');
    thumb.src = activeObjectUrl;
    thumb.alt = 'Selected screenshot preview';
    thumb.width = 88;
    thumb.height = 58;
    screenshotThumbSlot.replaceChildren(thumb);
    screenshotName.textContent = file.name;
    screenshotSize.textContent = `${Math.max(1, Math.round(file.size / 1024))} KB`;
    screenshotPreview.hidden = false;
  });

  screenshotClear?.addEventListener('click', clearScreenshot);

  /* Petition Submission -> Honest receipt (no timed auto-scroll) */
  if (form && !isStaticMode) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearSubmitError();

    const hp = document.getElementById('website-hp');
    if (hp && hp.value) return;

    const signerName = nameInput.value.trim();
    const signerEmail = emailInput.value.trim();
    nameInput.setCustomValidity(signerName.length < 2 ? 'Enter your name.' : '');
    emailInput.setCustomValidity(signerEmail && !EMAIL_REGEX.test(signerEmail) ? 'Enter a valid email address.' : '');

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const zipCode = zipInput.value.trim();
    if (region && !region.accepts(zipCode)) {
      zipInput.focus();
      return;
    }

    if (navigator.onLine === false) {
      showSubmitError('You are offline, so your signature was not saved. Reconnect and try again.');
      return;
    }

    const screenshotFile = screenshotInput.files?.[0] || null;
    const locality = localityForCode(zipCode) || (region?.accepts(zipCode) ? region.longName : '');
    const payload = {
      zipCode,
      region: INTAKE_TAGS?.region || '',
      campaign: INTAKE_TAGS?.campaign || '',
      locality,
      signerName,
      signerEmail,
      company: companySelect.value,
      companyOther: companyOtherInput.value.trim(),
      note: noteInput.value.trim()
    };
    if (firstSubmissionId) payload.followUpOf = firstSubmissionId;

    submitBtn.disabled = true;
    const originalBtnLabel = submitBtn.querySelector('span').textContent;
    submitBtn.querySelector('span').textContent = 'Signing…';

    try {
      const backend = await getBackend();
      if (backend.mode === 'unavailable') {
        showSubmitError('We could not reach the signature server, so your signature was not saved. Check your connection and try again, or reload the page.');
        return;
      }

      let submissionId;
      let confirmation;
      const where = payload.locality ? `${payload.locality}, ${payload.zipCode}` : payload.zipCode;
      const lawmakers = region ? `${region.abbr} lawmakers` : 'lawmakers';
      if (backend.mode === 'firebase') {
        const result = await backend.submit(payload, screenshotFile);
        submissionId = result.id;
        const code = result.id.slice(0, 8).toUpperCase();
        confirmation = `Signed (Confirmation #${code}).`;
        receiptSummary.textContent = `Signed by ${payload.signerName} (${where}) — Confirmation #${code}${screenshotFile ? ' with your screenshot attached' : ''}. Review your recipients and open a draft below when you're ready to email your ${lawmakers}.`;
      } else {
        submissionId = newLocalEntryId();
        const count = saveLocalStagedEntry({
          id: submissionId,
          ...payload,
          screenshotMeta: screenshotFile
            ? { name: screenshotFile.name, sizeBytes: screenshotFile.size, type: screenshotFile.type }
            : null,
          createdAtIso: new Date().toISOString()
        });
        updateExportButtonVisibility();
        confirmation = `Saved locally as entry #${count}.`;
        receiptSummary.textContent = `Saved locally for ${payload.signerName} (${where}) — Entry #${count}${screenshotFile ? ` with ${screenshotFile.name} attached` : ''}. Review your recipients and open a draft below when you're ready to email your ${lawmakers}.`;
      }
      firstSubmissionId ??= submissionId;
      // A follow-up screenshot with no note keeps the words from the first signature.
      const personal = personalFromPetition() || state.submittedSnapshot?.personal || '';
      state.submittedSnapshot = { signerName, signerEmail, zipCode, id: submissionId, personal };

      if (state.code !== zipCode) applyZipAcrossPage(zipCode, 'submit');
      else recomputeAndRender({ reason: 'submit' });

      form.hidden = true;
      receiptBox.hidden = false;
      receiptHeading.focus({ preventScroll: true });

      signedNote.textContent = `${confirmation} Email not sent yet — confirm your recipients and open your draft below.`;
      signedNote.hidden = false;
    } catch (err) {
      console.error('Signature not saved:', err);
      showSubmitError('Your signature was not saved. Check your connection and try again.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = originalBtnLabel;
    }
  });

  fileAnotherBtn?.addEventListener('click', () => {
    const savedZip = zipInput.value;
    const savedName = nameInput.value;
    const savedEmail = emailInput.value;
    form.reset();
    clearScreenshot();
    clearSubmitError();
    companyOtherWrap.hidden = true;
    zipInput.value = savedZip;
    nameInput.value = savedName;
    emailInput.value = savedEmail;
    receiptBox.hidden = true;
    form.hidden = false;
    companySelect.focus();
  });

  /* Organizer Local Export */
  exportLocalBtn?.addEventListener('click', () => {
    const entries = getLocalStagedEntries();
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = region?.code?.toLowerCase() || 'campaign';
    a.download = `laborethics-${slug}-petition-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  /* Initial render, then async region pack & backend checks */
  renderProviderOptions();
  setEditMode(false);
  updateExportButtonVisibility();

  const restoredZip = (isStaticMode ? staticZipInput?.value : zipInput?.value)?.trim() || repZipLookup?.value.trim() || '';
  if (restoredZip.length === POSTAL_CODE_DIGITS) applyZipAcrossPage(restoredZip, 'init');
  else recomputeAndRender({ reason: 'init', forceRebuild: true });

  loadRegion().then((loaded) => {
    region = loaded;
    regionLoadFailed = !loaded;
    const zip = (isStaticMode ? staticZipInput?.value : zipInput?.value)?.trim() || repZipLookup?.value.trim() || '';
    if (zip.length === POSTAL_CODE_DIGITS) applyZipAcrossPage(zip, 'init');
    else recomputeAndRender({ reason: 'init' });
  });

  if (!isStaticMode && storageModeNote) {
    getBackend().then((backend) => {
      if (backend.mode === 'firebase') {
        // Developer status only; visitors don't need backend details.
        storageModeNote.textContent = isLocalDevHost()
          ? `Connected to Firebase (${backend.projectId}) — submissions are private to campaign organizers.`
          : '';
      } else if (backend.mode === 'local') {
        storageModeNote.textContent = 'Local staging mode active (add Firebase config in firebase-config.js or deploy to Firebase Hosting for live cloud intake).';
      } else {
        storageModeNote.textContent = '';
      }
    });
  }
});
