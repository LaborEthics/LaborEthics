import {
  checkPack, createRegion, emailedHolders, greetingFor, holdersOf, officeContactForm, officeEmails, safeHttpsUrl,
  seatCount, seatName
} from './region.js';

/* This file holds no facts about a place. Everything the page knows about its region (name, postal
   codes, chambers, offices, who holds them) comes from the region pack named in
   <meta name="region-pack"> in index.html. Wording that is campaign copy stays in index.html.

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
// Region-wide offices are listed in #statewide-offices in index.html. A mailto link there marked
// data-fallback-recipient gets the email when no matched district office has an address on file.
const FALLBACK_RECIPIENT_SELECTOR = '#statewide-offices a[data-fallback-recipient][href^="mailto:"]';
// Used only when the letter in index.html has no "Subject:" line of its own.
const FALLBACK_EMAIL_SUBJECT = 'Constituent request';
// Windows hands mailto: links to desktop mail apps through a call that drops URLs much past 2,000 characters.
const SAFE_MAILTO_LENGTH = 1900;
const PASTE_PLACEHOLDER = '[Paste the email here. The full text was copied to your clipboard.]';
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

  try {
    const mod = await import('./firebase-config.js');
    if (mod.FIREBASE_CONFIG?.projectId) config = mod.FIREBASE_CONFIG;
    useEmulators = Boolean(mod.USE_FIREBASE_EMULATORS);
  } catch {
    // firebase-config.js is optional on Firebase Hosting, which serves /__/firebase/init.json.
  }

  if (!config && location.protocol.startsWith('http')) {
    try {
      const res = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.projectId) config = json;
      }
    } catch (err) {
      // A dev server has no init.json. Anywhere else a failed fetch is an outage, not a cue to stage locally.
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

/* Resolves to a backend, or to { mode: 'unavailable' } when the page cannot store signatures right now.
   A failed attempt is not kept, so the next submit tries again. */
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

// crypto.randomUUID is missing on plain-http LAN previews, which are not secure contexts.
function newLocalEntryId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function buildMailLink(email) {
  const link = document.createElement('a');
  link.href = `mailto:${email}`;
  link.textContent = email;
  return link;
}

// A link that opens in a new tab. `subject` completes the accessible name, since a row can hold several such links.
function buildOutsideLink(url, text, subject) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = text;
  link.setAttribute('aria-label', `${text}: ${subject}`);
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

// One person's own contact details: email, phones, and their member page or contact form where the pack has them.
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

/* One row per office, meaning a seat or district. The office is always listed. The people who hold it,
   their emails and their phones appear only when the pack has them: none for a vacant seat, several
   for a multi-member district. `pick` is set when the postal code spans several offices in this
   chamber: the signer chooses the one that represents their address, and only that office is emailed. */
function buildOfficeItem({ chamber, id, office, pick }) {
  const li = document.createElement('li');
  const holders = holdersOf(office);
  const only = holders.length === 1 ? holders[0] : null;
  const seat = seatName(office, id);
  const officeName = `${chamber.name} ${seat}`;
  const officeUrl = safeHttpsUrl(office?.officeUrl);
  const lookupUrl = safeHttpsUrl(chamber.lookupUrl);

  const badge = document.createElement('span');
  badge.className = 'rep-badge';
  badge.textContent = `${chamber.name} · ${seat}${only?.party ? ` (${only.party})` : ''}`;
  li.append(badge);

  // Each block is a heading line plus the links under it.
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
      ? `Its official page shows who holds ${them} and how to reach the office.`
      : `Use the street lookup links below to find who holds ${them}.`;
    const links = document.createElement('div');
    links.className = 'rep-links';
    blocks.push({ head: buildRepHead(holders.length ? '' : officeName, `We have no name on file for ${what}. ${next}`), links });
  }

  // Details of the seat itself go last: they stay true when the people change.
  const seatLinks = blocks[blocks.length - 1].links;
  if (office?.email) seatLinks.append(buildMailLink(office.email));
  if (officeUrl) seatLinks.append(buildOutsideLink(officeUrl, 'Official district page', officeName));
  const formUrl = safeHttpsUrl(office?.contactFormUrl);
  if (formUrl) seatLinks.append(buildOutsideLink(formUrl, 'Official contact form', officeName));
  if (!officeUrl && lookupUrl && !holders.some((holder) => safeHttpsUrl(holder.profileUrl))) {
    seatLinks.append(buildOutsideLink(lookupUrl, 'Official street lookup', chamber.name));
  }

  for (const { head, links } of blocks) {
    li.append(head);
    if (links.childNodes.length) li.append(links);
  }

  if (pick) {
    const label = document.createElement('label');
    label.className = 'rep-pick';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = `rep-pick-${chamber.key}`;
    radio.value = id;
    radio.checked = pick.selected;
    const text = document.createElement('span');
    text.textContent = only
      ? `${only.name} is my ${chamber.memberTitle.toLowerCase()}`
      : `${seat} is my ${chamber.shortName} district`;
    label.append(radio, text);
    li.append(label);
  }

  return li;
}

document.addEventListener('DOMContentLoaded', () => {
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
  const footerTopLink = document.getElementById('footer-top-link');

  const contactsSection = document.getElementById('albany-contacts');
  const contactsHeading = document.getElementById('contacts-heading');
  const signedNote = document.getElementById('contacts-signed-note');
  const repZipLookup = document.getElementById('rep-zip-lookup');
  const localRepsList = document.getElementById('local-reps-list');
  const localRepsNote = document.getElementById('local-reps-note');
  const mailtoBtn = document.getElementById('mailto-btn');
  const copyTemplateBtn = document.getElementById('copy-template-btn');
  const constituentTemplate = document.getElementById('constituent-template');
  const copyFeedback = document.getElementById('copy-feedback');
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
    if (skipLink) {
      skipLink.textContent = 'Skip to Lawmaker Lookup';
      skipLink.setAttribute('href', '#petition');
    }
    if (footerTopLink) {
      footerTopLink.textContent = 'Back to Top';
      footerTopLink.setAttribute('href', '#main-content');
    }
    const externalUrl = safeHttpsUrl(document.querySelector('meta[name="external-petition-url"]')?.content?.trim());
    if (externalUrl && externalPetitionWrap && externalPetitionLink) {
      externalPetitionLink.href = externalUrl;
      externalPetitionWrap.hidden = false;
    }
  }

  const { syncAria } = form && !isStaticMode ? setupAccessibleValidation(form) : { syncAria: () => {} };
  let activeObjectUrl = null;
  let userEditedTemplate = false;
  // The page's region, once its pack has loaded. Null while loading, and for good if the load fails.
  let region = null;
  let regionLoadFailed = false;
  let mailtoNeedsPaste = false;
  // Set after the first saved signature, so "Add Another Screenshot" is stored as a follow-up, not a second signer.
  let firstSubmissionId = null;

  // The letter exactly as written in index.html. Every auto-fill starts from it, so nothing stale carries over.
  const baseTemplate = constituentTemplate.defaultValue;
  // The prompt shown before a postal code is entered, exactly as written in index.html.
  const emptyRepsMessage = localRepsList.querySelector('.local-reps-empty')?.textContent.trim()
    || 'Enter your postal code to display your lawmakers here.';
  /* Who the lawmaker email is currently addressed to. `groups` holds the people it reaches in the chosen
     offices, chamber by chamber, for the greeting. `recipients` holds the addresses it is sent to. */
  const letterTarget = { code: '', groups: [], recipients: [] };
  // The office the signer chose in each chamber, by chamber key, when their postal code spans several.
  const repPick = { code: '', picks: {} };

  /* Lawmaker email: letter text, recipients and mailto link */
  // Read once: the region-wide list is static markup.
  const fallbackRecipients = [...document.querySelectorAll(FALLBACK_RECIPIENT_SELECTOR)]
    .map((link) => link.getAttribute('href').slice('mailto:'.length).split('?')[0].trim())
    .filter((email) => EMAIL_REGEX.test(email));

  const splitLetterText = (raw, fallbackSubject) => {
    const lines = raw.split(/\r?\n/);
    if (lines[0]?.startsWith('Subject:')) {
      return {
        subject: lines[0].slice('Subject:'.length).trim(),
        body: lines.slice(1).join('\n').replace(/^\n+/, '')
      };
    }
    return { subject: fallbackSubject, body: raw };
  };

  // If the signer deletes the subject line, the email keeps the subject the letter was written with.
  const baseSubject = splitLetterText(baseTemplate, FALLBACK_EMAIL_SUBJECT).subject;
  const splitLetter = () => splitLetterText(constituentTemplate.value, baseSubject);

  const buildMailto = (subject, body) => {
    const recipients = [...new Set(letterTarget.recipients.length ? letterTarget.recipients : fallbackRecipients)];
    return `mailto:${recipients.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const updateMailtoHref = () => {
    const { subject, body } = splitLetter();
    let href = buildMailto(subject, body);
    mailtoNeedsPaste = href.length > SAFE_MAILTO_LENGTH && isWindows();
    if (mailtoNeedsPaste) {
      // Too long to survive the hand-off on Windows: open a short draft and put the letter on the clipboard.
      const greeting = (body.split('\n').find((line) => line.trim()) || '').slice(0, 200);
      href = buildMailto(subject, `${greeting}\n\n${PASTE_PLACEHOLDER}`);
    }
    mailtoBtn.href = href;
  };

  // Where a code is, in plain words: its locality if the pack names one, otherwise the region. Empty if unknown.
  const placeFor = (code) => (region?.accepts(code) ? region.localityFor(code) || region.longName : '');

  const syncLetter = () => {
    if (!userEditedTemplate) {
      const { code, groups } = letterTarget;
      let text = baseTemplate;

      const place = placeFor(code);
      if (place) {
        text = text.replace(/I live in \[[^\]]+\]/, () => `I live in ${place} (${code})`);
      }

      const greeting = greetingFor(groups);
      if (greeting) {
        text = text.replace(/^Hi .*$/m, () => greeting);
      }

      const activeNameInput = isStaticMode ? staticNameInput : nameInput;
      const name = activeNameInput?.value.trim() || '';
      if (name.length >= 2) {
        text = text.replace(/\n\[Your Name\]\n/, () => `\n${name}\n`);
      }

      constituentTemplate.value = text;
    }
    updateMailtoHref();
  };

  const setLetterTarget = (code, groups = [], recipients = []) => {
    letterTarget.code = code;
    letterTarget.groups = groups;
    letterTarget.recipients = recipients;
    syncLetter();
  };

  let copyFeedbackTimer;
  const showCopyFeedback = (message, clearAfterMs = 3500) => {
    clearTimeout(copyFeedbackTimer);
    copyFeedback.textContent = message;
    if (clearAfterMs) {
      copyFeedbackTimer = setTimeout(() => {
        copyFeedback.textContent = '';
      }, clearAfterMs);
    }
  };

  /* Offices matched to the postal code */
  // One office per chamber: the code's only office there, or the one the signer picked.
  const chosenOffice = (items, pickedId) =>
    (items.length === 1 ? items[0] : items.find((item) => item.id === pickedId)) || null;

  // "State Senator and Assemblymember": the people a resident is looking for, one title per chamber.
  const lawmakerTitles = (field) =>
    region.chambers.map((chamber) => chamber[field] || chamber.memberTitle).join(' and ');

  const showRepsMessage = (message) => {
    const li = document.createElement('li');
    li.className = 'local-reps-empty';
    const span = document.createElement('span');
    span.textContent = message;
    li.append(span);
    localRepsList.replaceChildren(li);
  };

  const setRepsNote = (message) => {
    localRepsNote.hidden = !message;
    localRepsNote.textContent = message;
  };

  // Addresses the letter to whoever holds the chosen offices, and says so when an office cannot be emailed.
  const targetChosenOffices = (code) => {
    const matched = region?.officesFor(code);
    if (!matched) return;

    const notes = [];
    const split = matched.filter(({ items }) => items.length > 1).map(({ chamber }) => chamber);
    if (split.length) {
      const districts = split.map((chamber) => chamber.shortName).join(' and ');
      const members = split.map((chamber) => chamber.memberTitle.toLowerCase()).join(' and ');
      notes.push(`${region.postalName} ${code} spans more than one ${districts} district. Choose your ${members} above so the email goes only to the offices that represent you. The street lookup links below confirm which ones cover your exact block.`);
    }

    const groups = [];
    const recipients = [];
    for (const { chamber, items } of matched) {
      const chosen = chosenOffice(items, repPick.picks[chamber.key]);
      if (chosen) {
        // The greeting names only people the email reaches, never someone it will not be sent to.
        groups.push({ chamber, holders: emailedHolders(chosen.office) });
        const emails = officeEmails(chosen.office);
        recipients.push(...emails);
        if (!emails.length) {
          let where = 'the street lookup links below';
          if (officeContactForm(chosen.office)) where = 'its contact form above';
          else if (safeHttpsUrl(chosen.office?.officeUrl)) where = 'its official district page above';
          notes.push(`We have no email on file for ${chamber.name} ${seatName(chosen.office, chosen.id)}, so this email will not go to that office. Use ${where} to reach it.`);
        }
      }
      // Anything the pack says residents should know about this chamber, such as district lines redrawn since the data was built.
      if (items.length && chamber.notice) notes.push(chamber.notice);
    }

    setRepsNote(notes.join(' '));
    setLetterTarget(code, groups, recipients);
  };

  const renderLocalReps = (rawCode) => {
    const code = (rawCode || '').trim();
    if (repPick.code !== code) {
      repPick.code = code;
      repPick.picks = {};
    }

    if (code.length < POSTAL_CODE_DIGITS) {
      setRepsNote('');
      showRepsMessage(emptyRepsMessage);
      setLetterTarget('');
      return;
    }

    if (!region) {
      setRepsNote('');
      showRepsMessage(regionLoadFailed
        ? "We couldn't load the lawmaker directory. Use the street lookup links below to find your lawmakers."
        : 'Loading the lawmaker directory…');
      setLetterTarget(code);
      return;
    }

    if (!region.accepts(code)) {
      setRepsNote('');
      showRepsMessage(`${region.postalName} ${code} is outside ${region.longName}. Enter a ${POSTAL_CODE_DIGITS}-digit ${region.abbr} ${region.postalName} code to display your ${lawmakerTitles('memberLongTitle')}.`);
      setLetterTarget('');
      return;
    }

    const matched = region.officesFor(code);
    if (!matched) {
      const locality = region.localityFor(code);
      setRepsNote(`${region.unlistedReason ? `${region.unlistedReason} ` : ''}Use the street lookup links below to find your exact ${lawmakerTitles('memberTitle')}.`);
      showRepsMessage(`${region.postalName} ${code}${locality ? ` (${locality})` : ''} is not in our district directory.`);
      setLetterTarget(code);
      return;
    }

    localRepsList.replaceChildren(
      ...matched.flatMap(({ chamber, items }) => items.map(({ id, office }) => buildOfficeItem({
        chamber,
        id,
        office,
        pick: items.length > 1 ? { selected: repPick.picks[chamber.key] === id } : null
      })))
    );

    targetChosenOffices(code);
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
      el.textContent = staticCopy
        ? `${region.postalName} ${cleaned} is outside ${region.longName} — enter a ${region.abbr} ${region.postalName} to look up lawmakers.`
        : `${region.postalName} ${cleaned} is outside ${region.longName} — enter a ${region.abbr} ${region.postalName} to sign.`;
    } else if (!region.isListed(cleaned)) {
      // In the region's range of codes, which is all the form can check: not proof the code exists.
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

    renderLocalReps(cleaned);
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

  /* Every listener is attached before anything waits on the network, so the form never falls back
     to a native POST while the lawmaker directory or the Firebase SDK is still loading. */
  constituentTemplate.addEventListener('input', () => {
    userEditedTemplate = true;
    updateMailtoHref();
  });

  /* Sync ZIP inputs bidirectionally */
  zipInput?.addEventListener('input', () => applyZipAcrossPage(zipInput.value, 'petition'));
  staticZipInput?.addEventListener('input', () => applyZipAcrossPage(staticZipInput.value, 'static'));
  repZipLookup?.addEventListener('input', () => applyZipAcrossPage(repZipLookup.value, 'lookup'));

  nameInput?.addEventListener('input', () => nameInput.setCustomValidity(''));
  nameInput?.addEventListener('blur', syncLetter);
  staticNameInput?.addEventListener('input', syncLetter);
  emailInput?.addEventListener('input', () => emailInput.setCustomValidity(''));

  staticActionForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const zip = staticZipInput?.value.trim() || '';
    if (zip) applyZipAcrossPage(zip, 'static');
    else syncLetter();
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    contactsSection?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start'
    });
    contactsHeading?.focus({ preventScroll: true });
  });

  localRepsList.addEventListener('change', (e) => {
    const radio = e.target;
    if (!radio.matches?.('input[type="radio"][name^="rep-pick-"]')) return;
    repPick.picks[radio.name.slice('rep-pick-'.length)] = radio.value;
    targetChosenOffices(repPick.code);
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

  /* Petition Submission + Smooth Auto-Scroll to Pre-Filled Lawmaker Email */
  if (form && !isStaticMode) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearSubmitError();

    const hp = document.getElementById('website-hp');
    if (hp && hp.value) return;

    // The rules check the trimmed name and a stricter email pattern than type="email" does.
    const signerName = nameInput.value.trim();
    const signerEmail = emailInput.value.trim();
    nameInput.setCustomValidity(signerName.length < 2 ? 'Enter your name.' : '');
    emailInput.setCustomValidity(signerEmail && !EMAIL_REGEX.test(signerEmail) ? 'Enter a valid email address.' : '');

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    // The field's pattern has already checked the code. This catches a page whose pattern and pack disagree.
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
    const payload = {
      zipCode,
      region: INTAKE_TAGS?.region || '',
      campaign: INTAKE_TAGS?.campaign || '',
      locality: placeFor(zipCode),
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
        confirmation = `Signed. Confirmation #${code}.`;
        receiptSummary.textContent = `Signed by ${payload.signerName} (${where}) — Confirmation #${code}${screenshotFile ? ' with your screenshot attached' : ''}. Scrolling down to your ${lawmakers}…`;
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
        receiptSummary.textContent = `Saved locally for ${payload.signerName} (${where}) — Entry #${count}${screenshotFile ? ` with ${screenshotFile.name} attached` : ''}. Scrolling down to your ${lawmakers}…`;
      }
      firstSubmissionId ??= submissionId;

      if (letterTarget.code !== zipCode) applyZipAcrossPage(zipCode, 'submit');
      else syncLetter();

      form.hidden = true;
      receiptBox.hidden = false;
      receiptHeading.focus({ preventScroll: true });

      // The confirmation travels with the scroll, so it is still on screen and read out after focus moves.
      signedNote.textContent = `${confirmation} One more step: email your ${lawmakers}.`;
      signedNote.hidden = false;

      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => {
        contactsSection.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start'
        });
        signedNote.focus({ preventScroll: true });
      }, 650);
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

  /* Open in Email App */
  mailtoBtn.addEventListener('click', async () => {
    if (!mailtoNeedsPaste) return;
    try {
      await navigator.clipboard.writeText(splitLetter().body);
      showCopyFeedback('Email text copied. Paste it into the message that opens.', 12000);
    } catch {
      constituentTemplate.select();
      showCopyFeedback('Press Ctrl+C to copy the email, then paste it into the message that opens.', 0);
    }
  });

  /* Copy Constituent Email */
  copyTemplateBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(constituentTemplate.value);
      showCopyFeedback('Copied to clipboard.');
    } catch {
      constituentTemplate.select();
      showCopyFeedback('Press Cmd+C or Ctrl+C to copy.', 0);
    }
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

  /* Initial state, then network loads. Neither one blocks the form. */
  updateExportButtonVisibility();
  const restoredZip = (isStaticMode ? staticZipInput?.value : zipInput?.value)?.trim() || repZipLookup?.value.trim() || '';
  if (restoredZip.length === POSTAL_CODE_DIGITS) applyZipAcrossPage(restoredZip, 'init');
  else syncLetter();

  loadRegion().then((loaded) => {
    region = loaded;
    regionLoadFailed = !loaded;
    const zip = (isStaticMode ? staticZipInput?.value : zipInput?.value)?.trim() || repZipLookup?.value.trim() || '';
    if (zip.length === POSTAL_CODE_DIGITS) applyZipAcrossPage(zip, 'init');
  });

  if (!isStaticMode && storageModeNote) {
    getBackend().then((backend) => {
      if (backend.mode === 'firebase') {
        storageModeNote.textContent = `Connected to Firebase (${backend.projectId}) — submissions are private to campaign organizers.`;
      } else if (backend.mode === 'local') {
        storageModeNote.textContent = 'Local staging mode active (add Firebase config in firebase-config.js or deploy to Firebase Hosting for live cloud intake).';
      } else {
        storageModeNote.textContent = '';
      }
    });
  }
});
