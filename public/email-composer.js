/* Pure, region-neutral lawmaker email composition logic.
   This module never touches the DOM and holds no facts about a place, so
   tests/test_email_composer.mjs can exercise every recipient, preset,
   provider, and length edge case directly in Node. */

import {
  emailedHolders, formatList, greetingFor, holdersOf, officeContactForm, officeEmails, safeHttpsUrl, seatName
} from './region.js';

// Windows hands mailto: links to desktop mail apps through a shell call that can reject URLs past ~2,000 chars.
export const SAFE_MAILTO_LENGTH = 1900;
export const PASTE_PLACEHOLDER = '[Paste the email here. The full text was copied to your clipboard.]';

export const PROVIDERS = Object.freeze([
  {
    id: 'mailto',
    label: 'Email app',
    description: 'Opens the default mail app on your device',
    opensNewTab: false
  },
  {
    id: 'gmail',
    label: 'Gmail',
    description: 'Opens Gmail compose in a new tab',
    opensNewTab: true
  },
  {
    id: 'outlook',
    label: 'Outlook.com (personal)',
    description: 'Opens Outlook.com / Hotmail / Live in a new tab',
    opensNewTab: true
  },
  {
    id: 'office365',
    label: 'Outlook (work / school)',
    description: 'Opens Microsoft 365 Outlook in a new tab',
    opensNewTab: true
  },
  {
    id: 'yahoo',
    label: 'Yahoo Mail',
    description: 'Opens Yahoo Mail compose in a new tab',
    opensNewTab: true
  }
]);

const PROVIDER_BY_ID = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

const DOMAIN_HINTS = new Map([
  ['gmail.com', 'gmail'],
  ['googlemail.com', 'gmail'],
  ['outlook.com', 'outlook'],
  ['hotmail.com', 'outlook'],
  ['live.com', 'outlook'],
  ['msn.com', 'outlook'],
  ['yahoo.com', 'yahoo'],
  ['ymail.com', 'yahoo'],
  ['aol.com', 'yahoo'],
  ['icloud.com', 'mailto'],
  ['me.com', 'mailto'],
  ['mac.com', 'mailto']
]);

export function getProvider(id) {
  return PROVIDER_BY_ID.get(id) || PROVIDERS[0];
}

/* Optional domain hint from an email address the visitor entered in this session.
   Never forces Gmail as a generic desktop default, and defers to Email app on coarse pointers
   where mobile webmail URLs often redirect awkwardly instead of opening native mail apps. */
export function detectProviderHint(email, { isCoarsePointer = false } = {}) {
  if (isCoarsePointer) return null;
  const trimmed = String(email || '').trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 1 || at === trimmed.length - 1) return null;
  const domain = trimmed.slice(at + 1);
  return DOMAIN_HINTS.get(domain) || null;
}

function dedupeRecipientEntries(entries) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    const email = String(entry?.email || '').trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...entry, email });
  }
  return out;
}

function chosenOffice(items, pickedId) {
  if (!items || !items.length) return null;
  return (items.length === 1 ? items[0] : items.find((item) => item.id === pickedId)) || null;
}

function buildCommitteeGreeting(committees) {
  const explicit = committees.map((c) => (c.greeting || '').trim()).filter(Boolean);
  if (explicit.length === 1) return explicit[0];
  const names = [...new Set(committees.map((c) => (c.name || '').trim()).filter(Boolean))];
  if (names.length) return `Hello ${formatList(names)} staff,`;
  return 'Hello,';
}

/* Computes canonical recipient readiness across all chambers, committee CC, and committee-only mode.
   Never silently routes an unresolved split ZIP to the statewide fallback committee. */
export function resolveRecipientPlan({
  region = null,
  code = '',
  picks = {},
  committees = [],
  includeCommitteeCc = false,
  committeeOnly = false,
  regionLoadFailed = false
} = {}) {
  const cleanCode = String(code || '').trim();
  const validCommittees = (committees || []).filter((c) => c && c.email);
  const committeeEntries = dedupeRecipientEntries(
    validCommittees.map((c) => ({
      email: c.email,
      label: c.name || c.email,
      chair: c.chair || '',
      greeting: c.greeting || ''
    }))
  );
  const committeeFallback = {
    available: committeeEntries.length > 0,
    entries: committeeEntries,
    emails: committeeEntries.map((c) => c.email),
    names: [...new Set(committeeEntries.map((c) => c.label))],
    greeting: buildCommitteeGreeting(committeeEntries)
  };

  const chambers = [];
  const toEntries = [];
  const greetingGroups = [];
  const seatOnlyLabels = [];
  const contactFormOffices = [];
  const notices = [];

  const hasValidRegion = Boolean(region);
  const hasCode = cleanCode.length > 0;
  const accepted = hasValidRegion && hasCode && region.accepts(cleanCode);
  const matched = accepted ? region.officesFor(cleanCode) : null;

  if (hasValidRegion) {
    for (const chamber of region.chambers) {
      const matchedChamber = matched?.find((group) => group.chamber.key === chamber.key);
      const items = matchedChamber?.items || [];
      const lookupUrl = safeHttpsUrl(chamber.lookupUrl);

      if (!matched) {
        chambers.push({
          chamber,
          status: 'no-match',
          statusLabel: 'No office matched',
          items: [],
          chosen: null,
          emails: [],
          holders: [],
          seatLabel: '',
          contactFormUrl: '',
          officeUrl: '',
          lookupUrl
        });
        continue;
      }

      if (items.length === 0) {
        chambers.push({
          chamber,
          status: 'no-match',
          statusLabel: 'No office matched',
          items: [],
          chosen: null,
          emails: [],
          holders: [],
          seatLabel: '',
          contactFormUrl: '',
          officeUrl: '',
          lookupUrl
        });
        continue;
      }

      const chosen = chosenOffice(items, picks[chamber.key]);
      if (items.length > 1 && !chosen) {
        chambers.push({
          chamber,
          status: 'choose',
          statusLabel: 'Choose one',
          items,
          chosen: null,
          emails: [],
          holders: [],
          seatLabel: '',
          contactFormUrl: '',
          officeUrl: '',
          lookupUrl
        });
        if (chamber.notice) notices.push(chamber.notice);
        continue;
      }

      const office = chosen.office;
      const seat = seatName(office, chosen.id);
      const officeLabel = `${chamber.name} ${seat}`;
      const emails = officeEmails(office);
      const reachedHolders = emailedHolders(office);
      const allHolders = holdersOf(office);
      const formUrl = officeContactForm(office);
      const officeUrl = safeHttpsUrl(office?.officeUrl);

      if (emails.length) {
        chambers.push({
          chamber,
          status: 'included',
          statusLabel: 'Included',
          items,
          chosen,
          emails,
          holders: reachedHolders,
          allHolders,
          seatLabel: seat,
          officeLabel,
          contactFormUrl: formUrl,
          officeUrl,
          lookupUrl
        });
        greetingGroups.push({ chamber, holders: reachedHolders });
        if (!reachedHolders.length) seatOnlyLabels.push(officeLabel);

        if (office?.email) {
          const holderNames = allHolders.map((h) => h.name).filter(Boolean);
          toEntries.push({
            email: office.email,
            label: holderNames.length ? `${formatList(holderNames)} (${officeLabel})` : officeLabel,
            chamberKey: chamber.key,
            officeLabel
          });
        } else {
          for (const holder of reachedHolders) {
            toEntries.push({
              email: holder.email,
              label: `${chamber.memberTitle} ${holder.name}`,
              chamberKey: chamber.key,
              officeLabel
            });
          }
        }
      } else if (formUrl) {
        chambers.push({
          chamber,
          status: 'contact-form',
          statusLabel: 'No email — use contact form',
          items,
          chosen,
          emails: [],
          holders: [],
          allHolders,
          seatLabel: seat,
          officeLabel,
          contactFormUrl: formUrl,
          officeUrl,
          lookupUrl
        });
        contactFormOffices.push({
          chamber,
          officeLabel,
          holders: allHolders,
          contactFormUrl: formUrl,
          officeUrl,
          lookupUrl
        });
      } else {
        chambers.push({
          chamber,
          status: 'no-email',
          statusLabel: 'No email on file',
          items,
          chosen,
          emails: [],
          holders: [],
          allHolders,
          seatLabel: seat,
          officeLabel,
          contactFormUrl: '',
          officeUrl,
          lookupUrl
        });
        if (officeUrl || lookupUrl) {
          contactFormOffices.push({
            chamber,
            officeLabel,
            holders: allHolders,
            contactFormUrl: '',
            officeUrl,
            lookupUrl
          });
        }
      }

      if (chamber.notice) notices.push(chamber.notice);
    }
  }

  const dedupedDistrictTo = dedupeRecipientEntries(toEntries);
  const unresolvedChambers = chambers.filter((c) => c.status === 'choose');
  const hasDistrictRecipients = dedupedDistrictTo.length > 0;
  const hasUnresolvedSplit = unresolvedChambers.length > 0;
  const firstUnresolvedChamberKey = unresolvedChambers[0]?.chamber.key || null;

  let mode = 'unresolved';
  let to = [];
  let cc = [];
  let ccAlreadyIncluded = false;
  let greeting = 'Hello,';

  if (committeeOnly && committeeFallback.available) {
    mode = 'committee-only';
    to = committeeFallback.entries.map((c) => ({
      email: c.email,
      label: c.label,
      chamberKey: 'committee'
    }));
    cc = [];
    greeting = committeeFallback.greeting;
  } else if (hasDistrictRecipients) {
    mode = 'district';
    to = dedupedDistrictTo;
    const toSet = new Set(to.map((entry) => entry.email.toLowerCase()));
    const availableCc = committeeFallback.entries.filter((c) => !toSet.has(c.email.toLowerCase()));
    ccAlreadyIncluded = committeeFallback.available && availableCc.length === 0;
    if (includeCommitteeCc && availableCc.length) {
      cc = availableCc.map((c) => ({ email: c.email, label: c.label }));
    }
    const namedGreeting = greetingFor(greetingGroups);
    if (namedGreeting) {
      greeting = namedGreeting;
    } else if (seatOnlyLabels.length) {
      greeting = `Hello ${formatList(seatOnlyLabels)} staff,`;
    } else {
      greeting = 'Hello,';
    }
  } else {
    mode = 'unresolved';
    to = [];
    cc = [];
    greeting = 'Hello,';
  }

  if (regionLoadFailed) {
    notices.push('The lawmaker directory could not be loaded. Use the official street lookup links or email the committee instead.');
  } else if (hasValidRegion && hasCode && accepted && !matched && region.unlistedReason) {
    notices.push(region.unlistedReason);
  }

  return {
    code: cleanCode,
    regionAccepted: accepted,
    regionListed: Boolean(matched),
    regionLoadFailed,
    mode,
    chambers,
    to,
    toEmails: to.map((entry) => entry.email),
    cc,
    ccEmails: cc.map((entry) => entry.email),
    ccAlreadyIncluded,
    hasDistrictRecipients,
    hasUnresolvedSplit,
    firstUnresolvedChamberKey,
    contactFormOffices,
    committeeFallback,
    greeting,
    notices: [...new Set(notices.filter(Boolean))]
  };
}

/* Builds clean, bracket-free opener and closing lines for every combination of locality, postal code, and name. */
export function buildLocationParts({ locality = '', regionLongName = '', postalName = 'ZIP', code = '', regionAccepted = false } = {}) {
  const cleanLocality = String(locality || '').trim();
  const cleanRegion = String(regionLongName || '').trim();
  const cleanCode = regionAccepted ? String(code || '').trim() : '';

  let openerLocation = '';
  let signatureLocation = '';

  if (cleanLocality && cleanCode) {
    openerLocation = `${cleanLocality} (${cleanCode})`;
    signatureLocation = `${cleanLocality} ${cleanCode}`;
  } else if (cleanRegion && cleanCode) {
    openerLocation = `${cleanRegion} (${postalName} ${cleanCode})`;
    signatureLocation = `${cleanRegion} ${cleanCode}`;
  } else if (cleanCode) {
    openerLocation = `${postalName} ${cleanCode}`;
    signatureLocation = `${postalName} ${cleanCode}`;
  }

  return { openerLocation, signatureLocation };
}

/* Generates a clean, zero-placeholder subject + body from a preset definition and current recipient plan.
   Preset shape:
     {
       id: 'short' | 'detailed',
       subject: string,
       openerWithLocation: string,  // contains '{{location}}'
       openerWithoutLocation: string,
       middle: string,
       signoff: string              // e.g. 'Thanks'
     }
   `personal` is the signer's own words (from the petition form), placed between the opener and the ask. */
export function composeDraft({
  preset,
  plan,
  locality = '',
  regionLongName = '',
  postalName = 'ZIP',
  code = '',
  signerName = '',
  personal = ''
}) {
  const subject = String(preset?.subject || '').trim();
  const greeting = String(plan?.greeting || 'Hello,').trim();
  const cleanName = String(signerName || '').trim();
  const validName = cleanName.length >= 2 ? cleanName : '';

  const { openerLocation, signatureLocation } = buildLocationParts({
    locality,
    regionLongName,
    postalName,
    code,
    regionAccepted: Boolean(plan?.regionAccepted)
  });

  const opener = openerLocation
    ? String(preset?.openerWithLocation || '').replaceAll('{{location}}', openerLocation)
    : String(preset?.openerWithoutLocation || '');

  const signoff = String(preset?.signoff || 'Thanks').trim();
  const signatureLines = [validName, signatureLocation].filter(Boolean);
  const closing = signatureLines.length
    ? `${signoff},\n${signatureLines.join('\n')}`
    : `${signoff}.`;

  const sections = [
    greeting,
    opener.trim(),
    String(personal || '').trim(),
    String(preset?.middle || '').trim(),
    closing
  ].filter(Boolean);
  return {
    subject,
    body: sections.join('\n\n')
  };
}

/* Updates only the first non-empty line (the greeting) of a user-edited letter without touching the rest. */
export function updateGreetingLine(editedBody, newGreeting) {
  const greeting = String(newGreeting || '').trim();
  if (!greeting) return String(editedBody || '');
  const text = String(editedBody || '');
  const lines = text.split(/\r?\n/);
  const firstIdx = lines.findIndex((line) => line.trim() !== '');
  if (firstIdx === -1) return greeting;
  lines[firstIdx] = greeting;
  return lines.join('\n');
}

function encodeQuery(params) {
  const parts = [];
  for (const [key, value] of params) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${key}=${encodeURIComponent(value)}`);
  }
  return parts.join('&');
}

/* Builds the launch URL for the chosen email service, plus honest Windows mailto length metadata. */
export function buildProviderUrl(providerId, {
  to = [],
  cc = [],
  subject = '',
  body = '',
  isWindows = false
} = {}) {
  const provider = getProvider(providerId);
  const toStr = to.join(',');
  const ccStr = cc.join(',');

  if (provider.id === 'gmail') {
    const query = encodeQuery([
      ['view', 'cm'],
      ['fs', '1'],
      ['to', toStr],
      ['cc', ccStr],
      ['su', subject],
      ['body', body]
    ]);
    const url = `https://mail.google.com/mail/?${query}`;
    return { provider, url, fullLength: url.length, truncatedOnWindows: false, opensNewTab: true };
  }

  if (provider.id === 'outlook') {
    const query = encodeQuery([
      ['to', toStr],
      ['cc', ccStr],
      ['subject', subject],
      ['body', body]
    ]);
    const url = `https://outlook.live.com/mail/0/deeplink/compose?${query}`;
    return { provider, url, fullLength: url.length, truncatedOnWindows: false, opensNewTab: true };
  }

  if (provider.id === 'office365') {
    const query = encodeQuery([
      ['to', toStr],
      ['cc', ccStr],
      ['subject', subject],
      ['body', body]
    ]);
    const url = `https://outlook.office.com/mail/deeplink/compose?${query}`;
    return { provider, url, fullLength: url.length, truncatedOnWindows: false, opensNewTab: true };
  }

  if (provider.id === 'yahoo') {
    const query = encodeQuery([
      ['to', toStr],
      ['cc', ccStr],
      ['subject', subject],
      ['body', body]
    ]);
    const url = `https://compose.mail.yahoo.com/?${query}`;
    return { provider, url, fullLength: url.length, truncatedOnWindows: false, opensNewTab: true };
  }

  // Default: mailto:
  const fullQuery = encodeQuery([
    ['cc', ccStr],
    ['subject', subject],
    ['body', body]
  ]);
  const fullUrl = `mailto:${toStr}${fullQuery ? `?${fullQuery}` : ''}`;
  const truncatedOnWindows = Boolean(isWindows && fullUrl.length > SAFE_MAILTO_LENGTH);

  if (!truncatedOnWindows) {
    return { provider, url: fullUrl, fullLength: fullUrl.length, truncatedOnWindows: false, opensNewTab: false };
  }

  const firstLine = String(body).split(/\r?\n/).find((line) => line.trim()) || '';
  const buildShortUrl = (greetingText) => {
    const shortBody = greetingText ? `${greetingText}\n\n${PASTE_PLACEHOLDER}` : PASTE_PLACEHOLDER;
    const shortQuery = encodeQuery([
      ['cc', ccStr],
      ['subject', subject],
      ['body', shortBody]
    ]);
    return `mailto:${toStr}${shortQuery ? `?${shortQuery}` : ''}`;
  };

  // Slice by Unicode code points so surrogate pairs (e.g. emoji) are never split.
  const greetingPoints = [...firstLine].slice(0, 200);
  let shortUrl = buildShortUrl(greetingPoints.join(''));
  if (shortUrl.length > SAFE_MAILTO_LENGTH) {
    let lo = 0;
    let hi = greetingPoints.length;
    let bestUrl = buildShortUrl('');
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const candidate = buildShortUrl(greetingPoints.slice(0, mid).join('').trimEnd());
      if (candidate.length <= SAFE_MAILTO_LENGTH) {
        bestUrl = candidate;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    shortUrl = bestUrl;
  }
  return {
    provider,
    url: shortUrl,
    fullLength: fullUrl.length,
    truncatedOnWindows: true,
    opensNewTab: false
  };
}

export function formatRecipientsForCopy({ to = [], cc = [] } = {}) {
  const all = [...to, ...cc].filter(Boolean);
  return all.join(', ');
}
