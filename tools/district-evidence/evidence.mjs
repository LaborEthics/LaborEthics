/* District evidence: joins petition submissions to legislative districts and counts them.

   Region-generic: every fact about a place (its chambers, offices, seat names, postal code pattern and
   postal code table) comes from the region pack the caller passes in, the same schemaVersion 3 file
   public/region.js checks. Nothing here knows about any one country, state, chamber count, seat
   numbering or postal code shape. New York (public/regions/us-ny.json) is the first region using it.

   Local organizer tool. Never deployed: nothing under tools/ is copied into public/.
   This module touches no files, network or page, so tests/test_district_evidence.mjs runs it in Node
   and a future browser tool could load it unchanged. tools/district-evidence/build.mjs is the
   command-line front end.

   Counting rules, which the summary states in plain words:
     - A submission without followUpOf is a signature. One with followUpOf is the same signer adding
       evidence (another screenshot, another company), so it is counted as a follow-up, never as a
       second signature. See the data model at the top of firebase/firestore.rules.
     - A postal code is joined to districts with the region pack's postalCodes table. (Submissions
       store it in a field named zipCode, after the first region; it is read as any postal code.) When
       the table puts a code in one district of a chamber, its submissions count "in district". When it
       puts the code in several, they count as "may be in" each of them, and the code is reported as
       "may be in X or Y". A signature is never assigned to one district of a split code. The districts
       of a split code keep the region pack's order (the US builder puts the largest land share first).
     - A code is matched to the table as written, then ignoring case and spaces, so "k1a0b1" finds a
       table entry "K1A 0B1". A code the region's pattern accepts but the table does not list is counted
       in the totals and listed as not placed. A submission for another region or campaign, or with a
       code outside the region, is left out and counted by reason.
     - Signatures that share an email address, or a name and postal code, with an earlier signature are
       counted as possible repeats. They are flagged, not removed.

   Region pack vocabulary (chambers, offices, holders) is the one public/region.js uses. */

export const EXPORT_KIND = 'district-evidence-export';

const has = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const naturalCompare = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });

/* ---------------------------------------------------------------------------------------------
   Reading exports
   --------------------------------------------------------------------------------------------- */

// One Firestore REST value ({ stringValue: 'x' }, { timestampValue: '...' }, ...) as plain JSON.
export function decodeFirestoreValue(value) {
  if (!isRecord(value)) return null;
  if (has(value, 'stringValue')) return value.stringValue;
  if (has(value, 'timestampValue')) return value.timestampValue;
  if (has(value, 'integerValue')) return Number(value.integerValue);
  if (has(value, 'doubleValue')) return Number(value.doubleValue);
  if (has(value, 'booleanValue')) return value.booleanValue === true;
  if (has(value, 'nullValue')) return null;
  if (has(value, 'referenceValue')) return value.referenceValue;
  if (has(value, 'bytesValue')) return value.bytesValue;
  if (has(value, 'geoPointValue')) return { ...value.geoPointValue };
  if (has(value, 'arrayValue')) return (value.arrayValue?.values || []).map(decodeFirestoreValue);
  if (has(value, 'mapValue')) return decodeFirestoreFields(value.mapValue?.fields);
  return null;
}

function decodeFirestoreFields(fields) {
  const out = {};
  for (const [key, value] of Object.entries(isRecord(fields) ? fields : {})) out[key] = decodeFirestoreValue(value);
  return out;
}

// A Firestore REST document ({ name: '.../submissions/<id>', fields: {...} }) as { id, ...fields }.
export function decodeFirestoreDocument(doc) {
  const id = typeof doc?.name === 'string' ? doc.name.split('/').pop() : '';
  return { ...decodeFirestoreFields(doc?.fields), id };
}

const isFirestoreDocument = (item) => isRecord(item) && typeof item.name === 'string' && isRecord(item.fields);
const fromIdMap = (map) => Object.entries(map).map(([id, data]) => ({ ...(isRecord(data) ? data : {}), id: text(data?.id) || id }));

/* The submissions in an export file, whatever wrote it:
     - the page's local-mode "Export Locally Staged Packet" button (a JSON array, see public/app.js);
     - tools/district-evidence/fetch-firestore.mjs ({ kind, submissions: [...] });
     - a Firestore REST list response ({ documents: [...] }) or an array of REST documents;
     - an id-keyed map ({ "<id>": {...} }, or { __collections__: { submissions: {...} } }).
   example is true only when the file says so ("example": true), as the test fixtures do. */
export function readExport(json) {
  const meta = isRecord(json) ? json : {};
  let items;
  if (Array.isArray(json)) items = json;
  else if (Array.isArray(meta.submissions)) items = meta.submissions;
  else if (Array.isArray(meta.documents)) items = meta.documents;
  else if (isRecord(meta.submissions)) items = fromIdMap(meta.submissions);
  else if (isRecord(meta.__collections__?.submissions)) items = fromIdMap(meta.__collections__.submissions);
  else if (isRecord(json) && Object.values(json).length > 0 && Object.values(json).every(isRecord)) items = fromIdMap(json);
  else throw new Error('This file does not look like a submissions export: expected a list of submissions.');

  const submissions = items.map((item) => (isFirestoreDocument(item) ? decodeFirestoreDocument(item) : item));
  if (!submissions.every(isRecord)) throw new Error('Every submission in the export must be an object.');
  return {
    submissions,
    example: meta.example === true,
    minimized: meta.minimized === true,
    exportedAt: timestampToIso(meta.exportedAt)
  };
}

/* A createdAt in any shape an export may hold it: an ISO string (REST, local mode's createdAtIso),
   { seconds, nanoseconds } or { _seconds, _nanoseconds } (a serialized Firestore Timestamp), or
   milliseconds. Null when there is none or it cannot be read. */
export function timestampToIso(value) {
  if (value == null || value === '') return null;
  let ms = NaN;
  if (typeof value === 'string') ms = Date.parse(value);
  else if (typeof value === 'number') ms = value;
  else if (isRecord(value)) {
    if (typeof value.timestampValue === 'string') ms = Date.parse(value.timestampValue);
    else {
      const seconds = Number(value.seconds ?? value._seconds);
      const nanos = Number(value.nanoseconds ?? value._nanoseconds ?? value.nanos ?? 0);
      if (Number.isFinite(seconds)) ms = seconds * 1000 + Math.floor((Number.isFinite(nanos) ? nanos : 0) / 1e6);
    }
  }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

const foldName = (name) => name.toLowerCase().replace(/\s+/g, ' ');

// The form of a postal code used to match it, case and spacing aside: "k1a 0b1" -> "K1A0B1".
export const canonicalPostal = (code) => String(code).toUpperCase().replace(/\s+/g, '');

/* One submission reduced to what the counts need. Names, emails and notes are not kept: a name or
   email survives only as a comparison key for spotting repeats, and a note only as hasNote. An export
   written by fetch-firestore.mjs already holds keys (emailKey, namePostalKey) and flags (hasNote) instead.
   The postal code is read from zipCode, the field firestore.rules defines, or from postalCode. */
export function normalizeSubmission(raw, index = 0) {
  const postalCode = text(raw.postalCode) || text(raw.zipCode);
  const name = text(raw.signerName);
  return {
    index,
    id: text(raw.id) || `#${index + 1}`,
    region: text(raw.region),
    campaign: text(raw.campaign),
    postalCode,
    isFollowUp: text(raw.followUpOf) !== '',
    hasScreenshot: text(raw.screenshotPath) !== '' || isRecord(raw.screenshotMeta) || raw.hasScreenshot === true,
    hasNote: text(raw.note) !== '' || raw.hasNote === true,
    company: text(raw.company),
    createdAt: timestampToIso(raw.createdAt ?? raw.createdAtIso),
    emailKey: text(raw.emailKey) || text(raw.signerEmail).toLowerCase(),
    namePostalKey: text(raw.namePostalKey) || (name ? `${foldName(name)}|${canonicalPostal(postalCode)}` : '')
  };
}

/* ---------------------------------------------------------------------------------------------
   Counting
   --------------------------------------------------------------------------------------------- */

export const emptyCounts = () => ({ signatures: 0, followUps: 0, screenshots: 0, notes: 0, companies: {} });

function addSubmission(counts, sub) {
  if (sub.isFollowUp) counts.followUps += 1;
  else counts.signatures += 1;
  if (sub.hasScreenshot) counts.screenshots += 1;
  if (sub.hasNote) counts.notes += 1;
  if (sub.company) counts.companies[sub.company] = (counts.companies[sub.company] || 0) + 1;
}

function addCounts(target, source) {
  target.signatures += source.signatures;
  target.followUps += source.followUps;
  target.screenshots += source.screenshots;
  target.notes += source.notes;
  for (const [company, n] of Object.entries(source.companies)) target.companies[company] = (target.companies[company] || 0) + n;
}

export const hasEvidence = (counts) => counts.signatures + counts.followUps > 0;

// "senate:59=Chair, Senate Internet & Technology Committee" -> { chamber: 'senate', district: '59', label }
export function parseOfficeOption(value) {
  const match = /^\s*([a-z][a-z0-9-]*)\s*:\s*([^=]+?)\s*(?:=(.*))?$/.exec(String(value));
  if (!match) throw new Error(`"${value}" is not an office. Write it as chamber:district, e.g. senate:59, or senate:59=Label.`);
  return { chamber: match[1], district: match[2], label: text(match[3] || '') };
}

function newDistrict(chamber, id) {
  const office = has(chamber.offices, id) ? chamber.offices[id] : null;
  return {
    id,
    seatName: seatNameOf(office, id),
    holders: (office?.holders || []).map((holder) => holder.name),
    officeUrl: typeof office?.officeUrl === 'string' && office.officeUrl.startsWith('https://') ? office.officeUrl : '',
    label: '',
    pinned: false,
    inDistrict: emptyCounts(),
    mayBe: emptyCounts(),
    postalCodesIn: [],
    postalCodesShared: [],
    sharedWith: []
  };
}

// As seatName() in public/region.js: the office's own name ("North Ward", "7th Hampden"), else "District <id>".
const seatNameOf = (office, id) => (typeof office?.name === 'string' && office.name.trim() ? office.name.trim() : `District ${id}`);

function localityFor(postal, code) {
  const match = (postal.localities || []).find((entry) => entry.prefixes.some((prefix) => code.startsWith(prefix)));
  return match ? match.name : '';
}

/* The district summary for one region and campaign.

   pack:    a region pack that passes checkPack() in public/region.js.
   options: campaign       - the campaign code to count; needed when the export holds several.
            offices        - [{ chamber, district, label }] to list even with no evidence, labelled
                             (committee chairs, say). The region pack does not name committees, so the
                             organizer supplies them.
            companyOptions - [{ value, label }] from the campaign page's company list, for labels. */
export function summarize(rawSubmissions, pack, options = {}) {
  const regionCode = pack.region.code;
  const accepts = new RegExp(`^(?:${pack.postal.pattern})$`);
  const subs = rawSubmissions.map((raw, index) => normalizeSubmission(raw, index));

  const inRegion = subs.filter((sub) => sub.region === regionCode);
  const campaignsFound = [...new Set(inRegion.map((sub) => sub.campaign))].sort();
  let campaign = text(options.campaign || '');
  if (!campaign) {
    if (campaignsFound.length > 1) {
      throw new Error(`The export holds more than one campaign for ${regionCode} (${campaignsFound.join(', ')}). Choose one with --campaign.`);
    }
    campaign = campaignsFound[0] || '';
  }

  // The table's own key for a code: as written, else ignoring case and spaces. Null when not listed.
  const byCanonical = new Map();
  for (const key of Object.keys(pack.postalCodes)) {
    if (isRecord(pack.postalCodes[key]) && !byCanonical.has(canonicalPostal(key))) byCanonical.set(canonicalPostal(key), key);
  }
  const tableKey = (code) => (has(pack.postalCodes, code) && isRecord(pack.postalCodes[code]) ? code : byCanonical.get(canonicalPostal(code)) || null);
  const inRange = (code) => accepts.test(code) || accepts.test(code.toUpperCase());

  const excluded = { otherRegion: 0, otherCampaign: 0, missingPostalCode: 0, postalCodeOutsideRegion: 0 };
  const included = [];
  for (const sub of subs) {
    if (sub.region !== regionCode) excluded.otherRegion += 1;
    else if (sub.campaign !== campaign) excluded.otherCampaign += 1;
    else if (!sub.postalCode) excluded.missingPostalCode += 1;
    else {
      sub.tableKey = tableKey(sub.postalCode);
      if (sub.tableKey || inRange(sub.postalCode)) included.push(sub);
      else excluded.postalCodeOutsideRegion += 1;
    }
  }
  excluded.total = excluded.otherRegion + excluded.otherCampaign + excluded.missingPostalCode + excluded.postalCodeOutsideRegion;

  // Possible repeats, in the order the signatures came in.
  const byTime = [...included].filter((sub) => !sub.isFollowUp).sort((a, b) =>
    (a.createdAt && b.createdAt ? a.createdAt.localeCompare(b.createdAt) : (a.createdAt ? -1 : b.createdAt ? 1 : 0))
    || a.index - b.index);
  const seenEmail = new Set();
  const seenNamePostal = new Set();
  let possibleRepeats = 0;
  for (const sub of byTime) {
    if ((sub.emailKey && seenEmail.has(sub.emailKey)) || (sub.namePostalKey && seenNamePostal.has(sub.namePostalKey))) possibleRepeats += 1;
    if (sub.emailKey) seenEmail.add(sub.emailKey);
    if (sub.namePostalKey) seenNamePostal.add(sub.namePostalKey);
  }

  // Postal code by postal code. A listed code is shown as the table writes it. Unlisted codes that
  // differ only in case or spacing share a row, shown as first seen, in capitals.
  const totals = emptyCounts();
  const placedCodes = new Map();
  const unplacedCodes = new Map();
  for (const sub of included) {
    addSubmission(totals, sub);
    const key = sub.tableKey || canonicalPostal(sub.postalCode);
    const code = sub.tableKey || sub.postalCode.toUpperCase().replace(/\s+/g, ' ');
    const rows = sub.tableKey ? placedCodes : unplacedCodes;
    if (!rows.has(key)) {
      const record = sub.tableKey ? pack.postalCodes[sub.tableKey] : null;
      rows.set(key, {
        postalCode: code,
        locality: localityFor(pack.postal, code),
        offices: record
          ? Object.fromEntries(pack.chambers.map((chamber) => [chamber.key, has(record, chamber.key) ? [...record[chamber.key]] : []]))
          : null,
        counts: emptyCounts()
      });
    }
    addSubmission(rows.get(key).counts, sub);
  }

  // District by district, chamber by chamber.
  const chambers = pack.chambers.map((chamber) => {
    const districts = new Map();
    const entry = (id) => {
      if (!districts.has(id)) districts.set(id, newDistrict(chamber, id));
      return districts.get(id);
    };
    for (const row of placedCodes.values()) {
      const ids = row.offices[chamber.key] || [];
      for (const id of ids) {
        const district = entry(id);
        if (ids.length === 1) {
          addCounts(district.inDistrict, row.counts);
          district.postalCodesIn.push(row.postalCode);
        } else {
          addCounts(district.mayBe, row.counts);
          district.postalCodesShared.push(row.postalCode);
          for (const other of ids) if (other !== id && !district.sharedWith.includes(other)) district.sharedWith.push(other);
        }
      }
    }
    return { chamber, districts, entry };
  });

  // Offices the organizer asked for, listed even with nothing on file yet.
  const pinned = [];
  for (const office of options.offices || []) {
    const group = chambers.find(({ chamber }) => chamber.key === office.chamber);
    if (!group) throw new Error(`${office.chamber}:${office.district}: the region pack has no chamber "${office.chamber}" (it has ${pack.chambers.map((c) => c.key).join(', ')}).`);
    if (!has(group.chamber.offices, office.district)) {
      const ids = Object.keys(group.chamber.offices);
      throw new Error(`${office.chamber}:${office.district}: ${group.chamber.name} has no office "${office.district}" in the region pack (its office ids include ${ids.slice(0, 4).join(', ')}${ids.length > 4 ? ', …' : ''}).`);
    }
    const district = group.entry(office.district);
    district.pinned = true;
    if (office.label) district.label = office.label;
    pinned.push({ chamber: office.chamber, district: office.district });
  }

  const sortCodes = (rows) => [...rows.values()].sort((a, b) => naturalCompare(a.postalCode, b.postalCode));
  const placed = sortCodes(placedCodes);
  const unplaced = sortCodes(unplacedCodes);
  const unplacedCounts = emptyCounts();
  for (const row of unplaced) addCounts(unplacedCounts, row.counts);

  const dates = included.map((sub) => sub.createdAt).filter(Boolean).sort();

  return {
    region: { code: regionCode, name: pack.region.name, longName: pack.region.longName || pack.region.name },
    packGeneratedAt: typeof pack.generatedAt === 'string' ? pack.generatedAt : '',
    unlistedReason: pack.postal.unlistedReason || '',
    // What residents call the code, used as a noun as public/app.js does: "ZIP", "Postcode".
    postalName: pack.postal.name,
    postalNamePlural: `${pack.postal.name}s`,
    campaign,
    campaignsFound,
    companyOptions: (options.companyOptions || []).filter((option) => option.value),
    dateRange: { first: dates[0] || null, last: dates[dates.length - 1] || null },
    totals: { ...totals, submissions: included.length, possibleRepeats },
    unplaced: { counts: unplacedCounts, postalCodes: unplaced },
    excluded,
    pinned,
    chambers: chambers.map(({ chamber, districts }) => {
      const list = [...districts.values()]
        .filter((district) => district.pinned || hasEvidence(district.inDistrict) || hasEvidence(district.mayBe))
        .sort((a, b) => naturalCompare(a.id, b.id));
      for (const district of list) {
        district.sharedWith.sort(naturalCompare);
        district.postalCodesIn.sort(naturalCompare);
        district.postalCodesShared.sort(naturalCompare);
      }
      return {
        key: chamber.key,
        name: chamber.name,
        shortName: chamber.shortName,
        memberTitle: chamber.memberTitle,
        officeCount: Object.keys(chamber.offices).length,
        // Seats the pack names itself ("North Ward"); every other seat reads "District <id>".
        seatNames: Object.fromEntries(Object.entries(chamber.offices)
          .filter(([, office]) => typeof office?.name === 'string' && office.name.trim())
          .map(([id, office]) => [id, office.name.trim()])),
        districtsWithSignatures: list.filter((d) => d.inDistrict.signatures > 0).length,
        districtsMaybeOnly: list.filter((d) => d.inDistrict.signatures === 0 && d.mayBe.signatures > 0).length,
        districts: list
      };
    }),
    postalCodes: placed
  };
}

/* ---------------------------------------------------------------------------------------------
   Wording shared by the CSV and HTML
   --------------------------------------------------------------------------------------------- */

export function formatOr(items) {
  if (items.length <= 1) return items[0] || '';
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

// A seat's name in a summarized chamber: the pack's own name for it, else "District <id>".
export function seatName(chamber, id) {
  return has(chamber.seatNames, id) ? chamber.seatNames[id] : `District ${id}`;
}

// Several seats in one phrase: "District 47 or 28" where the pack names none of them,
// "North Ward or River Ward" where it names them.
export function seatList(chamber, ids) {
  if (ids.every((id) => !has(chamber.seatNames, id))) return `District ${formatOr(ids)}`;
  return formatOr(ids.map((id) => seatName(chamber, id)));
}

// Where a postal code puts a signer in one chamber: "District 75", or "may be in District 47 or 28".
export function placementText(chamber, ids) {
  if (!ids || ids.length === 0) return 'no district listed';
  if (ids.length === 1) return seatName(chamber, ids[0]);
  return `may be in ${seatList(chamber, ids)}`;
}

// Labels for company codes, from the campaign page; a code with no label is shown as itself.
export function companyColumns(summary) {
  const labels = new Map(summary.companyOptions.map((option) => [option.value, option.label]));
  const seen = new Set();
  const collect = (counts) => Object.keys(counts.companies).forEach((value) => seen.add(value));
  collect(summary.totals);
  const columns = summary.companyOptions.map((option) => ({ value: option.value, label: option.label }));
  for (const value of [...seen].sort()) if (!labels.has(value)) columns.push({ value, label: value });
  return columns;
}

/* The campaign page facts the summary uses, read from its HTML: the region and campaign it files
   signatures under, its region pack path, its title, and the options of its #company select
   (which firestore.rules must accept). */
export function parseCampaignPage(html) {
  const meta = (name) => decodeEntities(html.match(new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`))?.[1] ?? '');
  const select = html.match(/<select\b[^>]*\bid="company"[^>]*>([\s\S]*?)<\/select>/)?.[1] || '';
  const companyOptions = [...select.matchAll(/<option\b[^>]*\bvalue="([^"]*)"[^>]*>([\s\S]*?)<\/option>/g)]
    .map((match) => ({ value: decodeEntities(match[1]), label: decodeEntities(match[2].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim() }))
    .filter((option) => option.value);
  return {
    title: decodeEntities(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim(),
    region: meta('region'),
    campaign: meta('campaign'),
    regionPack: meta('region-pack'),
    companyOptions
  };
}

function decodeEntities(value) {
  return String(value)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
