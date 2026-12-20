/* Pure ESM region-generic organizer packet, PII-scrubbing, and 30-day erasure helper.
   Used by tools/manage-submissions.mjs and tests/test_submission_packet.mjs.
   Contains zero hardcoded jurisdiction or campaign strings; all geography comes
   from a createRegion(pack) instance in ../public/region.js. */

import { holdersOf, seatName } from '../public/region.js';

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g;
const FORMULA_PREFIX_RE = /^[\s\r\n]*[=+\-@\t\r]/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toIsoDateTime(value) {
  if (!value) return '';
  if (typeof value?.toDate === 'function') {
    const dt = value.toDate();
    return Number.isNaN(dt?.getTime?.()) ? '' : dt.toISOString();
  }
  if (typeof value === 'object' && value !== null) {
    const secs = typeof value.seconds === 'number'
      ? value.seconds
      : (typeof value._seconds === 'number' ? value._seconds : null);
    if (secs !== null) {
      const nanos = typeof value.nanoseconds === 'number'
        ? value.nanoseconds
        : (typeof value._nanoseconds === 'number' ? value._nanoseconds : 0);
      const dt = new Date(secs * 1000 + Math.floor(nanos / 1e6));
      return Number.isNaN(dt.getTime()) ? '' : dt.toISOString();
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? '' : dt.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const dt = new Date(value.trim());
    return Number.isNaN(dt.getTime()) ? '' : dt.toISOString();
  }
  return '';
}

export function confirmationCodeFor(id) {
  return typeof id === 'string' && id.trim()
    ? id.trim().slice(0, 8).toUpperCase()
    : '';
}

export function normalizeSubmission(raw) {
  const id = String(raw?.id ?? '').trim();
  const followUpOf = String(raw?.followUpOf ?? '').trim();
  const createdAtIso = toIsoDateTime(raw?.createdAt) || toIsoDateTime(raw?.savedAt);

  return Object.freeze({
    id,
    confirmationCode: confirmationCodeFor(id),
    region: String(raw?.region ?? '').trim(),
    campaign: String(raw?.campaign ?? '').trim(),
    postalCode: String(raw?.postalCode ?? raw?.zipCode ?? '').trim(),
    signerName: String(raw?.signerName ?? '').trim(),
    signerEmail: String(raw?.signerEmail ?? '').trim(),
    company: String(raw?.company ?? '').trim(),
    companyOther: String(raw?.companyOther ?? '').trim(),
    note: String(raw?.note ?? '').trim(),
    screenshotPath: String(raw?.screenshotPath ?? '').trim(),
    followUpOf,
    isSignature: !followUpOf,
    createdAtIso
  });
}

export function scrubNotePii(note, { signerName = '', signerEmail = '', id = '', confirmationCode = '' } = {}) {
  let text = String(note ?? '').trim();
  if (!text) return '';

  const email = String(signerEmail ?? '').trim();
  if (email) {
    text = text.replace(new RegExp(escapeRegex(email), 'gi'), '[REDACTED]');
  }

  const name = String(signerName ?? '').trim();
  if (name.length >= 2) {
    text = text.replace(new RegExp(`(?<![A-Za-z0-9])${escapeRegex(name)}(?![A-Za-z0-9])`, 'gi'), '[REDACTED]');
    const tokens = name.split(/\s+/).map((t) => t.trim()).filter((t) => t.length >= 3);
    for (const token of tokens) {
      text = text.replace(new RegExp(`(?<![A-Za-z0-9])${escapeRegex(token)}(?![A-Za-z0-9])`, 'gi'), '[REDACTED]');
    }
  }

  const docId = String(id ?? '').trim();
  if (docId.length >= 6) {
    text = text.replace(new RegExp(escapeRegex(docId), 'gi'), '[REDACTED]');
  }
  const code = String(confirmationCode || confirmationCodeFor(docId)).trim();
  if (code.length >= 6) {
    text = text.replace(new RegExp(`#?${escapeRegex(code)}`, 'gi'), '[REDACTED]');
  }

  text = text.replace(EMAIL_RE, '[REDACTED EMAIL]');
  text = text.replace(PHONE_RE, '[REDACTED PHONE]');
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

export function summarizeSubmissions(rawRecords, { region = null, regionCode = '', campaign = '', companyLabels = {} } = {}) {
  const normalized = (Array.isArray(rawRecords) ? rawRecords : [])
    .map(normalizeSubmission)
    .filter((rec) => (!regionCode || rec.region === regionCode) && (!campaign || rec.campaign === campaign));

  const followUpScreenshotsByParent = new Map();
  let signatureCount = 0;
  let followUpCount = 0;
  let screenshotCount = 0;
  let noteCount = 0;
  let otherExamplesCount = 0;

  const companyMap = new Map();
  const ensureCompany = (key) => {
    if (!companyMap.has(key)) {
      const label = key === 'unspecified'
        ? 'Not specified'
        : (companyLabels[key] || key);
      companyMap.set(key, { key, label, signatures: 0, followUps: 0, screenshots: 0 });
    }
    return companyMap.get(key);
  };

  for (const rec of normalized) {
    if (rec.isSignature) signatureCount += 1;
    else {
      followUpCount += 1;
      if (rec.followUpOf && rec.screenshotPath) {
        followUpScreenshotsByParent.set(
          rec.followUpOf,
          (followUpScreenshotsByParent.get(rec.followUpOf) || 0) + 1
        );
      }
    }
    if (rec.screenshotPath) screenshotCount += 1;
    if (rec.note) noteCount += 1;
    if (rec.companyOther) otherExamplesCount += 1;

    const compKey = rec.company || 'unspecified';
    const compRow = ensureCompany(compKey);
    if (rec.isSignature) compRow.signatures += 1;
    else compRow.followUps += 1;
    if (rec.screenshotPath) compRow.screenshots += 1;
  }

  const byCompany = [...companyMap.values()].sort((a, b) => (
    b.signatures - a.signatures || a.key.localeCompare(b.key)
  ));

  const byChamber = [];
  if (region && Array.isArray(region.chambers)) {
    const chamberAccs = new Map();
    for (const chamber of region.chambers) {
      const officeMap = new Map();
      const entries = Object.entries(chamber.offices || {}).sort(([a], [b]) => (
        a.localeCompare(b, undefined, { numeric: true })
      ));
      for (const [officeId, office] of entries) {
        officeMap.set(officeId, {
          officeId,
          seatLabel: seatName(office, officeId),
          holderNames: holdersOf(office).map((h) => h.name),
          confirmedSignatures: 0,
          splitPostalSignatures: 0,
          screenshots: 0
        });
      }
      const chamberSummary = {
        chamberKey: chamber.key,
        chamberName: chamber.name,
        shortName: chamber.shortName,
        unlistedPostalSignatures: 0,
        outOfRegionSignatures: 0,
        offices: [...officeMap.values()]
      };
      byChamber.push(chamberSummary);
      chamberAccs.set(chamber.key, { chamberSummary, officeMap });
    }

    for (const rec of normalized) {
      if (!rec.isSignature) continue;
      const inRegion = region.accepts(rec.postalCode);
      const matched = inRegion ? region.officesFor(rec.postalCode) : null;
      const attachedScreenshots = (rec.screenshotPath ? 1 : 0)
        + (rec.id ? (followUpScreenshotsByParent.get(rec.id) || 0) : 0);

      for (const chamber of region.chambers) {
        const acc = chamberAccs.get(chamber.key);
        if (!inRegion) {
          acc.chamberSummary.outOfRegionSignatures += 1;
          continue;
        }
        if (!matched) {
          acc.chamberSummary.unlistedPostalSignatures += 1;
          continue;
        }
        const group = matched.find((g) => g.chamber.key === chamber.key);
        const items = group?.items || [];
        if (items.length === 0) {
          acc.chamberSummary.unlistedPostalSignatures += 1;
        } else if (items.length === 1) {
          const row = acc.officeMap.get(items[0].id);
          if (row) {
            row.confirmedSignatures += 1;
            row.screenshots += attachedScreenshots;
          }
        } else {
          for (const item of items) {
            const row = acc.officeMap.get(item.id);
            if (row) row.splitPostalSignatures += 1;
          }
        }
      }
    }
  }

  return {
    totalRecords: normalized.length,
    signatureCount,
    followUpCount,
    screenshotCount,
    noteCount,
    otherExamplesCount,
    byCompany,
    byChamber,
    _region: region,
    _regionCode: regionCode,
    _campaign: campaign,
    _companyLabels: companyLabels
  };
}

export function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeMarkdownText(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/^([ \t]*)([#>\-*+\[])/gm, '$1\\$2');
}

function escapeMarkdownCell(value) {
  return escapeMarkdownText(String(value ?? '').replace(/\r?\n/g, ' '));
}

export function buildDistrictCountsCsv(summary) {
  const header = [
    'chamber_key',
    'chamber_name',
    'office_id',
    'seat_label',
    'holders',
    'confirmed_signatures',
    'split_postal_possible_signatures',
    'screenshots'
  ];
  const lines = [header.join(',')];

  for (const chamber of summary?.byChamber || []) {
    for (const office of chamber.offices || []) {
      lines.push([
        chamber.chamberKey,
        chamber.chamberName,
        office.officeId,
        office.seatLabel,
        (office.holderNames || []).join('; '),
        office.confirmedSignatures,
        office.splitPostalSignatures,
        office.screenshots
      ].map(escapeCsvCell).join(','));
    }
  }

  return `${lines.join('\n')}\n`;
}

function recordTouchesOffice(rec, region, chamberKey, officeId) {
  if (!chamberKey && !officeId) return true;
  if (!region || !rec.postalCode || !region.accepts(rec.postalCode)) return false;
  const matched = region.officesFor(rec.postalCode);
  if (!matched) return false;
  return matched.some((group) => {
    if (chamberKey && group.chamber.key !== chamberKey) return false;
    if (!officeId) return group.items.length > 0;
    return group.items.some((item) => item.id === officeId);
  });
}

function coarseAreaLabel(rec, region) {
  const locality = region?.localityFor?.(rec.postalCode);
  if (locality) return locality;
  if (rec.postalCode) {
    const prefixLen = Math.min(3, Math.max(1, rec.postalCode.length - 2));
    return `${rec.postalCode.slice(0, prefixLen)}**`;
  }
  return 'Unlisted area';
}

export function buildLegislativeBriefingMarkdown(
  summary,
  rawRecords,
  {
    campaignTitle = '',
    regionLabel = '',
    chamberKey = '',
    officeId = '',
    includeScrubbedNotes = false,
    generatedAt = new Date().toISOString().slice(0, 10),
    region = summary?._region || null
  } = {}
) {
  const lines = [];
  const title = campaignTitle || summary?._campaign || 'Constituent Evidence Packet';
  const where = regionLabel || region?.longName || summary?._regionCode || 'Active Region';

  lines.push(`# ${escapeMarkdownText(title)} — Legislative Briefing Packet`);
  lines.push(`**Region:** ${escapeMarkdownText(where)}  `);
  lines.push(`**Generated:** ${escapeMarkdownText(generatedAt)}  `);
  lines.push(`**Unique Constituent Signatures:** ${summary?.signatureCount ?? 0} *(follow-up evidence uploads excluded from signer count: ${summary?.followUpCount ?? 0})*  `);
  lines.push(`**Uploaded Screenshots:** ${summary?.screenshotCount ?? 0} · **Constituent Notes:** ${summary?.noteCount ?? 0}`);
  lines.push('');

  lines.push('## Company / Platform Breakdown');
  lines.push('| Company / Platform | Unique Signers | Screenshot Uploads |');
  lines.push('| :--- | ---: | ---: |');
  if ((summary?.byCompany || []).length === 0) {
    lines.push('| *(No records)* | 0 | 0 |');
  } else {
    for (const row of summary.byCompany) {
      lines.push(`| ${escapeMarkdownCell(row.label)} | ${row.signatures} | ${row.screenshots} |`);
    }
  }
  lines.push('');

  lines.push('## District Breakdown');
  const chambers = (summary?.byChamber || []).filter((c) => !chamberKey || c.chamberKey === chamberKey);
  if (chambers.length === 0) {
    lines.push('*(No region chambers loaded.)*');
  } else {
    for (const chamber of chambers) {
      lines.push(`### ${escapeMarkdownText(chamber.chamberName)}`);
      const rows = (chamber.offices || []).filter((office) => (
        officeId
          ? office.officeId === officeId
          : (office.confirmedSignatures > 0 || office.splitPostalSignatures > 0 || office.screenshots > 0)
      ));
      if (rows.length === 0) {
        lines.push('No matched constituent signatures in the selected filter.');
      } else {
        lines.push('| District / Seat | Current Holder(s) | Confirmed in District | Possible (Split Postal Code) | Confirmed Screenshots |');
        lines.push('| :--- | :--- | ---: | ---: | ---: |');
        for (const office of rows) {
          const holders = office.holderNames.length ? office.holderNames.join(', ') : 'Vacant / On file';
          lines.push(`| ${escapeMarkdownCell(office.seatLabel)} | ${escapeMarkdownCell(holders)} | ${office.confirmedSignatures} | ${office.splitPostalSignatures} | ${office.screenshots} |`);
        }
      }
      if (!officeId && (chamber.unlistedPostalSignatures > 0 || chamber.outOfRegionSignatures > 0)) {
        lines.push(`*Unlisted in postal table: ${chamber.unlistedPostalSignatures} · Out-of-region: ${chamber.outOfRegionSignatures}*`);
      }
      lines.push('');
    }
  }

  if (includeScrubbedNotes) {
    const normalized = (Array.isArray(rawRecords) ? rawRecords : [])
      .map(normalizeSubmission)
      .filter((rec) => (!summary?._regionCode || rec.region === summary._regionCode)
        && (!summary?._campaign || rec.campaign === summary._campaign)
        && Boolean(rec.note)
        && recordTouchesOffice(rec, region, chamberKey, officeId));

    lines.push('## Auto-Scrubbed Constituent Notes (Organizer Must Review Before Sharing)');
    if (normalized.length === 0) {
      lines.push('*(No notes matching the current filter.)*');
    } else {
      for (const rec of normalized) {
        const area = coarseAreaLabel(rec, region);
        const compLabel = rec.company
          ? (summary?._companyLabels?.[rec.company] || rec.company)
          : '';
        const dateTag = rec.createdAtIso ? rec.createdAtIso.slice(0, 10) : '';
        const metaParts = [area, compLabel, dateTag].filter(Boolean).map(escapeMarkdownText).join(' · ');
        const scrubbed = scrubNotePii(rec.note, rec);
        if (scrubbed) {
          lines.push(`- **[${metaParts}]** ${escapeMarkdownText(scrubbed)}`);
        }
      }
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export function findErasureMatches(rawRecords, { confirmationCode = '', signerName = '', postalCode = '' } = {}) {
  const codeQuery = String(confirmationCode ?? '').trim().replace(/^#/, '').toUpperCase();
  const nameQuery = String(signerName ?? '').trim().toLowerCase();
  const postalQuery = String(postalCode ?? '').trim().toLowerCase();

  const hasCode = codeQuery.length >= 6;
  const hasNameAndPostal = nameQuery.length >= 2 && postalQuery.length >= 3;
  if (!hasCode && !hasNameAndPostal) {
    return {
      matchedRecords: [],
      docIdsToDelete: [],
      screenshotPathsToDelete: [],
      prefixCollision: false,
      collisionDocIds: []
    };
  }

  const normalized = (Array.isArray(rawRecords) ? rawRecords : []).map(normalizeSubmission);
  const primaryMatches = normalized.filter((rec) => {
    if (hasCode) {
      const codeMatches = rec.id.toUpperCase() === codeQuery
        || (codeQuery.length <= 8 && rec.confirmationCode.startsWith(codeQuery));
      if (!codeMatches) return false;
      if (nameQuery && rec.signerName.toLowerCase() !== nameQuery) return false;
      if (postalQuery && rec.postalCode.toLowerCase() !== postalQuery) return false;
      return true;
    }
    return rec.signerName.toLowerCase() === nameQuery && rec.postalCode.toLowerCase() === postalQuery;
  });

  const distinctPrimaryIds = [...new Set(primaryMatches.map((rec) => rec.followUpOf || rec.id).filter(Boolean))];
  const prefixCollision = hasCode && (distinctPrimaryIds.length > 1 || (primaryMatches.length > 1 && distinctPrimaryIds.length === 0));
  const collisionDocIds = prefixCollision ? [...new Set(primaryMatches.map((rec) => rec.id).filter(Boolean))] : [];

  const matchedIds = new Set(primaryMatches.map((rec) => rec.id).filter(Boolean));
  const matchedRecords = [...primaryMatches];
  const seenRecords = new Set(primaryMatches);

  // Fixed-point BFS loop to collect all follow-up documents linked via followUpOf in any order.
  let added = true;
  while (added) {
    added = false;
    for (const rec of normalized) {
      if (rec.followUpOf && matchedIds.has(rec.followUpOf) && !seenRecords.has(rec)) {
        seenRecords.add(rec);
        if (rec.id) matchedIds.add(rec.id);
        matchedRecords.push(rec);
        added = true;
      }
    }
  }

  const docIdsToDelete = [...new Set(matchedRecords.map((rec) => rec.id).filter(Boolean))];
  const screenshotPathsToDelete = [...new Set(matchedRecords.map((rec) => rec.screenshotPath).filter(Boolean))];

  return {
    matchedRecords,
    docIdsToDelete,
    screenshotPathsToDelete,
    prefixCollision,
    collisionDocIds
  };
}
