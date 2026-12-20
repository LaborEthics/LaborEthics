/* Checks the district evidence tool (tools/district-evidence/): reading exports, joining postal codes
   to districts, counting signatures and follow-ups, the CSV and HTML it writes, the Firestore reader,
   and the command line end to end. The tool is region-generic; New York is its first use.

   Run from the project root, no emulator, network or install needed:
       node tests/test_district_evidence.mjs

   Fixtures (tests/fixtures/district-evidence/) are synthetic and say so ("example": true):
     - example.region.json: a made-up region, ZZ-TST, small enough to count by hand.
     - example-export.json: thirteen made-up submissions against it, covering every counting rule.
     - example-ny-local-export.json: made-up New York submissions in the shape of the campaign page's
       local-mode export, run against the shipped public/regions/us-ny.json.
     - example-nonus.region.json + example-nonus-export.json: a made-up non-US region (QZ-NR) with one
       chamber, named multi-member seats and alphanumeric postcodes, so the join is shown not to lean
       on US shapes (two chambers, numbered districts, five-digit ZIPs). */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalPostal, decodeFirestoreDocument, normalizeSubmission, parseCampaignPage, parseOfficeOption,
  placementText, readExport, seatList, summarize, timestampToIso
} from '../tools/district-evidence/evidence.mjs';
import { csvCell, districtsCsv, postalCodesCsv, renderHtml } from '../tools/district-evidence/render.mjs';
import { FETCHED_FIELDS, buildExport, documentsUrl, fetchSubmissions, minimizeSubmission } from '../tools/district-evidence/firestore-export.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');
const fixture = (name) => JSON.parse(read('tests', 'fixtures', 'district-evidence', name));

const { checkPack } = await import(`data:text/javascript;base64,${Buffer.from(read('public', 'region.js')).toString('base64')}`);

let passed = 0;
const failures = [];
const pending = [];
function test(name, fn) {
  const record = (err) => failures.push(`${name}\n      ${String(err?.stack || err).split('\n').slice(0, 6).join('\n      ')}`);
  try {
    const result = fn();
    if (result && typeof result.then === 'function') {
      pending.push(result.then(() => { passed += 1; }, record));
      return;
    }
    passed += 1;
  } catch (err) {
    record(err);
  }
}

// A small RFC 4180 reader, enough for the files the tool writes.
function parseCsv(textIn) {
  const textBody = textIn.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < textBody.length; i += 1) {
    const ch = textBody[i];
    if (quoted) {
      if (ch === '"' && textBody[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && textBody[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((key, i) => [key, cells[i]])));
}

const pack = fixture('example.region.json');
const exampleExport = fixture('example-export.json');
const companyOptions = [
  { value: 'mercor', label: 'Mercor' },
  { value: 'alignerr', label: 'Alignerr / Labelbox' },
  { value: 'other', label: 'Other company' }
];
const exampleSummary = (options = {}) =>
  summarize(readExport(exampleExport).submissions, pack, { campaign: 'test-campaign', companyOptions, ...options });
const districtOf = (summary, chamberKey, id) =>
  summary.chambers.find((chamber) => chamber.key === chamberKey).districts.find((district) => district.id === id);
const counts = ({ signatures, followUps, screenshots, notes, companies }) => ({ signatures, followUps, screenshots, notes, companies });
const chamberOf = (summary, key) => summary.chambers.find((chamber) => chamber.key === key);

/* 1. Fixtures */

test('the example region packs are valid region packs', () => {
  assert.deepEqual(checkPack(pack), []);
  assert.deepEqual(checkPack(fixture('example-nonus.region.json')), []);
});

test('every fixture export says it is example data', () => {
  for (const name of readdirSync(join(ROOT, 'tests', 'fixtures', 'district-evidence')).filter((n) => n.includes('export'))) {
    assert.equal(fixture(name).example, true, `${name} must carry "example": true`);
  }
});

/* 2. Reading exports */

test('readExport reads the local-mode array, the tool\'s own file, REST responses and id-keyed maps', () => {
  const local = fixture('example-ny-local-export.json').submissions;
  assert.equal(readExport(local).submissions.length, local.length);
  assert.equal(readExport(local).example, false, 'a bare array carries no example flag');

  const own = readExport(exampleExport);
  assert.equal(own.submissions.length, 13);
  assert.equal(own.example, true);

  const rest = readExport({
    documents: [{
      name: 'projects/demo/databases/(default)/documents/submissions/AbCdEfGhIjKlMnOpQrSt',
      fields: { zipCode: { stringValue: '90001' }, createdAt: { timestampValue: '2026-11-01T10:00:00.123456Z' } }
    }]
  });
  assert.deepEqual(rest.submissions, [{ zipCode: '90001', createdAt: '2026-11-01T10:00:00.123456Z', id: 'AbCdEfGhIjKlMnOpQrSt' }]);

  const map = readExport({ __collections__: { submissions: { X1: { zipCode: '90001' }, X2: { zipCode: '90002' } } } });
  assert.deepEqual(map.submissions.map((s) => s.id), ['X1', 'X2']);
  assert.deepEqual(readExport({ Y1: { zipCode: '90001' } }).submissions[0].id, 'Y1');
});

test('readExport refuses files that are not submission exports', () => {
  assert.throws(() => readExport('text'), /does not look like a submissions export/);
  assert.throws(() => readExport({ schemaVersion: 3, region: 'x' }), /does not look like a submissions export/);
  assert.throws(() => readExport([1, 2]), /must be an object/);
});

test('decodeFirestoreDocument decodes every REST value type', () => {
  const doc = decodeFirestoreDocument({
    name: 'projects/p/databases/(default)/documents/submissions/abc',
    fields: {
      s: { stringValue: 'x' }, i: { integerValue: '42' }, d: { doubleValue: 1.5 }, b: { booleanValue: true },
      n: { nullValue: null }, t: { timestampValue: '2026-01-01T00:00:00Z' },
      a: { arrayValue: { values: [{ stringValue: 'y' }, { integerValue: '1' }] } },
      m: { mapValue: { fields: { k: { stringValue: 'v' } } } }, e: { arrayValue: {} }
    }
  });
  assert.deepEqual(doc, { s: 'x', i: 42, d: 1.5, b: true, n: null, t: '2026-01-01T00:00:00Z', a: ['y', 1], m: { k: 'v' }, e: [], id: 'abc' });
});

test('timestampToIso reads ISO strings, serialized Timestamps and milliseconds', () => {
  assert.equal(timestampToIso('2026-11-01T10:00:00Z'), '2026-11-01T10:00:00.000Z');
  assert.equal(timestampToIso({ seconds: 1793527500, nanoseconds: 5e8 }), '2026-11-01T10:05:00.500Z');
  assert.equal(timestampToIso({ _seconds: 1793527500, _nanoseconds: 0 }), '2026-11-01T10:05:00.000Z');
  assert.equal(timestampToIso(0), '1970-01-01T00:00:00.000Z');
  assert.equal(timestampToIso(null), null);
  assert.equal(timestampToIso('not a date'), null);
  assert.equal(timestampToIso({}), null);
});

test('normalizeSubmission keeps no names, emails or note text', () => {
  const sub = normalizeSubmission({
    id: 'x', region: 'ZZ-TST', campaign: 'c', zipCode: ' 90001 ', signerName: ' Example  Person ',
    signerEmail: 'Person@Example.com', note: 'private words', screenshotMeta: { name: 'a.png' }, createdAtIso: '2026-01-01T00:00:00Z'
  });
  assert.equal(sub.postalCode, '90001');
  assert.equal(sub.hasScreenshot, true);
  assert.equal(sub.hasNote, true);
  assert.equal(sub.emailKey, 'person@example.com');
  assert.equal(sub.namePostalKey, 'example person|90001');
  assert.equal(normalizeSubmission({ postalCode: 'k1a 0b1' }).postalCode, 'k1a 0b1', 'postalCode is read too');
  assert.equal(canonicalPostal(' k1a  0b1 '), 'K1A0B1');
  assert.equal(JSON.stringify(sub).includes('private words'), false);
  assert.equal('signerName' in sub || 'signerEmail' in sub || 'note' in sub, false);
});

/* 3. Counting */

test('signatures are submissions without followUpOf; follow-ups count as evidence only', () => {
  const { totals } = exampleSummary();
  assert.equal(totals.submissions, 9);
  assert.equal(totals.signatures, 7);
  assert.equal(totals.followUps, 2);
  assert.equal(totals.screenshots, 5);
  assert.equal(totals.notes, 2);
  assert.deepEqual(totals.companies, { mercor: 2, alignerr: 1, other: 1 });
});

test('a ZIP in one district counts in district; a split ZIP counts as "may be in" each district, never forced into one', () => {
  const summary = exampleSummary();
  assert.deepEqual(counts(districtOf(summary, 'senate', '1').inDistrict),
    { signatures: 2, followUps: 1, screenshots: 2, notes: 1, companies: { mercor: 1, alignerr: 1 } });
  assert.deepEqual(counts(districtOf(summary, 'senate', '1').mayBe),
    { signatures: 1, followUps: 1, screenshots: 1, notes: 0, companies: { mercor: 1 } });
  assert.deepEqual(counts(districtOf(summary, 'senate', '2').inDistrict),
    { signatures: 0, followUps: 0, screenshots: 0, notes: 0, companies: {} });
  assert.deepEqual(counts(districtOf(summary, 'senate', '2').mayBe),
    { signatures: 2, followUps: 1, screenshots: 2, notes: 1, companies: { mercor: 1, other: 1 } });
  assert.deepEqual(counts(districtOf(summary, 'senate', '3').inDistrict),
    { signatures: 2, followUps: 0, screenshots: 0, notes: 0, companies: {} });
  assert.deepEqual(counts(districtOf(summary, 'house', '10').inDistrict),
    { signatures: 3, followUps: 2, screenshots: 3, notes: 1, companies: { mercor: 2, alignerr: 1 } });
  assert.deepEqual(counts(districtOf(summary, 'house', '11').mayBe),
    { signatures: 1, followUps: 0, screenshots: 1, notes: 1, companies: { other: 1 } });

  const senate2 = districtOf(summary, 'senate', '2');
  assert.deepEqual(senate2.postalCodesIn, []);
  assert.deepEqual(senate2.postalCodesShared, ['90002', '90003']);
  assert.deepEqual(senate2.sharedWith, ['1', '3']);
  assert.equal(districtOf(summary, 'senate', '4'), undefined, 'an office with no evidence is not listed unless pinned');

  const senate = summary.chambers.find((c) => c.key === 'senate');
  assert.equal(senate.districtsWithSignatures, 2);
  assert.equal(senate.districtsMaybeOnly, 1);
  assert.equal(senate.officeCount, 4);
});

test('postal code rows keep the region pack\'s district order and read "may be in X or Y"', () => {
  const summary = exampleSummary();
  const row = summary.postalCodes.find((r) => r.postalCode === '90003');
  assert.deepEqual(row.offices, { senate: ['3', '2'], house: ['10', '11'] });
  const senate = chamberOf(summary, 'senate');
  assert.equal(placementText(senate, row.offices.senate), 'may be in District 3 or 2');
  assert.equal(placementText(senate, ['5', '6', '7']), 'may be in District 5, 6 or 7');
  assert.equal(placementText(senate, ['9']), 'District 9');
  assert.equal(placementText(senate, []), 'no district listed');
  assert.equal(row.locality, 'Test City, TL');
  assert.deepEqual(summary.postalCodes.map((r) => r.postalCode), ['90001', '90002', '90003', '90004']);
});

test('a postal code the region accepts but the table does not list is counted but not placed', () => {
  const { unplaced } = exampleSummary();
  assert.deepEqual(unplaced.postalCodes.map((row) => row.postalCode), ['91234']);
  assert.equal(unplaced.counts.signatures, 1);
  assert.equal(unplaced.counts.screenshots, 1);
});

test('submissions for another region or campaign, or without a usable postal code, are left out by reason', () => {
  assert.deepEqual(exampleSummary().excluded, { otherRegion: 1, otherCampaign: 1, missingPostalCode: 1, postalCodeOutsideRegion: 1, total: 4 });
});

test('an export with several campaigns needs one chosen', () => {
  assert.throws(() => summarize(readExport(exampleExport).submissions, pack), /more than one campaign.*other-campaign, test-campaign.*--campaign/);
  const other = summarize(readExport(exampleExport).submissions, pack, { campaign: 'other-campaign' });
  assert.equal(other.totals.signatures, 1);
});

test('repeat signatures (same email, or same name and postal code) are flagged and still counted; follow-ups are not repeats', () => {
  const summary = exampleSummary();
  assert.equal(summary.totals.possibleRepeats, 2);
  assert.equal(summary.totals.signatures, 7);
});

test('date range spans the included submissions only', () => {
  assert.deepEqual(exampleSummary().dateRange, { first: '2026-11-01T10:00:00.000Z', last: '2026-11-12T09:00:00.000Z' });
});

test('pinned offices are listed with their label even with no evidence; unknown offices are refused', () => {
  const summary = exampleSummary({ offices: [parseOfficeOption('senate:4=Example committee chair'), parseOfficeOption('house:10')] });
  const senate4 = districtOf(summary, 'senate', '4');
  assert.equal(senate4.pinned, true);
  assert.equal(senate4.label, 'Example committee chair');
  assert.equal(senate4.inDistrict.signatures, 0);
  assert.equal(districtOf(summary, 'house', '10').pinned, true);
  assert.deepEqual(summary.pinned, [{ chamber: 'senate', district: '4' }, { chamber: 'house', district: '10' }]);
  assert.throws(() => exampleSummary({ offices: [parseOfficeOption('senate:99')] }), /no office "99"/);
  assert.throws(() => exampleSummary({ offices: [parseOfficeOption('assembly:1')] }), /no chamber "assembly"/);
  assert.throws(() => parseOfficeOption('59'), /chamber:district/);
  assert.deepEqual(parseOfficeOption(' senate : 59 = Chair, Senate Internet & Technology '),
    { chamber: 'senate', district: '59', label: 'Chair, Senate Internet & Technology' });
});

test('names of built-in object properties are never treated as listed postal codes', () => {
  const loose = structuredClone(pack);
  loose.postal.pattern = '.*';
  const summary = summarize(['constructor', '__proto__', 'toString'].map((zipCode) =>
    ({ region: 'ZZ-TST', campaign: 'c', zipCode, signerName: 'Example' })), loose);
  assert.equal(summary.postalCodes.length, 0);
  assert.equal(summary.unplaced.counts.signatures, 3);
});

/* 4. A region with none of the first region's shapes */

const nonUs = fixture('example-nonus.region.json');
const nonUsSummary = (options = {}) => summarize(readExport(fixture('example-nonus-export.json')).submissions, nonUs, options);

test('non-US region: one chamber, named seats and alphanumeric postcodes join and count the same way', () => {
  const summary = nonUsSummary();
  assert.equal(summary.region.code, 'QZ-NR');
  assert.equal(summary.campaign, 'test-campaign', 'the only campaign for the region is picked; other regions are ignored');
  assert.equal(summary.chambers.length, 1);
  assert.equal(summary.totals.signatures, 6);
  assert.equal(summary.totals.followUps, 1);
  const harbour = districtOf(summary, 'assembly', 'harbour-north');
  assert.equal(harbour.seatName, 'Harbour North');
  assert.deepEqual(harbour.holders, ['Example Member Ash', 'Example Member Birch']);
  assert.deepEqual(counts(harbour.inDistrict), { signatures: 2, followUps: 0, screenshots: 1, notes: 0, companies: { 'example-co': 1 } });
  assert.deepEqual(counts(harbour.mayBe), { signatures: 1, followUps: 1, screenshots: 1, notes: 1, companies: { 'example-co': 1 } });
  assert.deepEqual(harbour.postalCodesIn, ['A1A 1A1'], '"a1a1a1" is matched to the table entry "A1A 1A1"');
  assert.deepEqual(harbour.sharedWith, ['river-east']);
  assert.equal(districtOf(summary, 'assembly', 'river-east').inDistrict.signatures, 1);
  assert.equal(districtOf(summary, 'assembly', 'uplands'), undefined);
  const assembly = chamberOf(summary, 'assembly');
  assert.equal(assembly.districtsWithSignatures, 2);
  assert.equal(assembly.officeCount, 3);
});

test('non-US region: split postcodes read with the pack\'s seat names, never "District <id>"', () => {
  const summary = nonUsSummary();
  const assembly = chamberOf(summary, 'assembly');
  const row = summary.postalCodes.find((r) => r.postalCode === 'A1A 2B2');
  assert.equal(placementText(assembly, row.offices.assembly), 'may be in Harbour North or River East');
  assert.equal(placementText(assembly, ['uplands']), 'Uplands');
  assert.equal(seatList(assembly, ['river-east']), 'River East');
  assert.equal(row.locality, 'Harbourtown, NR');
  const rows = parseCsv(postalCodesCsv(summary));
  assert.deepEqual(Object.keys(rows[0]).slice(0, 5), ['Postcode', 'Area', 'Assembly district', 'Placement', 'Signatures']);
  assert.equal(rows.find((r) => r.Postcode === 'A1A 2B2').Placement, 'Assembly: may be in Harbour North or River East');
  const html = renderHtml(summary, { example: true });
  assert.match(html, /By Postcode</);
  assert.match(html, /may be in Harbour North or River East/);
  assert.doesNotMatch(html, /District harbour|District river|\bZIP\b|Census/);
});

test('non-US region: unlisted postcodes group across case and spacing; codes outside the pattern are left out', () => {
  const summary = nonUsSummary();
  assert.deepEqual(summary.unplaced.postalCodes.map((r) => [r.postalCode, r.counts.signatures]), [['C3C 4D4', 2]]);
  assert.deepEqual(summary.excluded, { otherRegion: 1, otherCampaign: 0, missingPostalCode: 0, postalCodeOutsideRegion: 1, total: 2 });
});

test('non-US region: named seats can be pinned by their office id', () => {
  const summary = nonUsSummary({ offices: [parseOfficeOption('assembly:uplands=Example committee chair')] });
  const uplands = districtOf(summary, 'assembly', 'uplands');
  assert.equal(uplands.label, 'Example committee chair');
  assert.equal(uplands.seatName, 'Uplands');
  assert.match(renderHtml(summary, {}), /Northshire Legislative Assembly Uplands/);
  assert.throws(() => nonUsSummary({ offices: [parseOfficeOption('assembly:1')] }), /office ids include harbour-north, river-east, uplands/);
});

/* 5. New York, the first region: the shipped region pack and campaign page */

test('NY local-mode example export joins to the shipped us-ny.json, with split ZIPs reported as "may be in"', () => {
  const ny = JSON.parse(read('public', 'regions', 'us-ny.json'));
  const page = parseCampaignPage(read('public', 'ny', 'human-review-first', 'index.html'));
  const subs = fixture('example-ny-local-export.json').submissions;
  const summary = summarize(subs, ny, { campaign: page.campaign, companyOptions: page.companyOptions });

  assert.equal(summary.totals.signatures, subs.filter((s) => !s.followUpOf).length);
  assert.equal(summary.totals.followUps, subs.filter((s) => s.followUpOf).length);
  assert.equal(summary.totals.screenshots, subs.filter((s) => s.screenshotMeta).length);

  // Expected districts come from the pack itself, so a rebuilt pack does not break the test, but the
  // fixture must still hold a ZIP the pack splits and one it does not list.
  const split = subs.map((s) => s.zipCode).filter((code) => ny.postalCodes[code]?.senate?.length > 1);
  assert.ok(split.length > 0, 'example-ny-local-export.json no longer has a ZIP split between Senate districts; pick another');
  assert.ok(subs.some((s) => !Object.hasOwn(ny.postalCodes, s.zipCode)), 'example-ny-local-export.json no longer has an unlisted ZIP; pick another');

  for (const code of new Set(subs.map((s) => s.zipCode))) {
    const record = ny.postalCodes[code];
    if (!record) {
      assert.ok(summary.unplaced.postalCodes.some((row) => row.postalCode === code), `${code} should be listed as not placed`);
      continue;
    }
    const signatures = subs.filter((s) => s.zipCode === code && !s.followUpOf).length;
    for (const chamber of ny.chambers) {
      const ids = record[chamber.key];
      for (const id of ids) {
        const district = districtOf(summary, chamber.key, id);
        const bucket = ids.length === 1 ? district.inDistrict : district.mayBe;
        assert.ok(bucket.signatures >= signatures, `${code} -> ${chamber.key} ${id}`);
        assert.ok((ids.length === 1 ? district.postalCodesIn : district.postalCodesShared).includes(code));
      }
    }
  }
  const splitRow = summary.postalCodes.find((row) => row.postalCode === split[0]);
  assert.match(placementText(chamberOf(summary, 'senate'), splitRow.offices.senate), /^may be in District \S+ or \S+$/);
});

test('the NY campaign page names its region, campaign, pack and companies, and the companies match firestore.rules', () => {
  const page = parseCampaignPage(read('public', 'ny', 'human-review-first', 'index.html'));
  assert.equal(page.region, 'US-NY');
  assert.equal(page.campaign, 'video-gates');
  assert.equal(page.regionPack, '../../regions/us-ny.json');
  assert.match(page.title, /^Human Review First NY/);
  const rules = read('firebase', 'firestore.rules');
  const allowed = [...(rules.match(/let allowedCompanies = \[([\s\S]*?)\];/)?.[1] || '').matchAll(/'([^']*)'/g)].map((m) => m[1]).filter(Boolean);
  assert.deepEqual(page.companyOptions.map((o) => o.value), allowed);
  assert.equal(page.companyOptions.find((o) => o.value === 'alignerr').label, 'Alignerr / Labelbox');
});

/* 6. CSV */

test('csvCell quotes commas, quotes and line breaks, and defuses spreadsheet formulas', () => {
  assert.equal(csvCell(3), '3');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a, b'), '"a, b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line\nbreak'), '"line\nbreak"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('=CMD'), "'=CMD");
  assert.equal(csvCell(' =1+1'), "' =1+1");
  assert.equal(csvCell('\n=1+1'), '"\'\n=1+1"');
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell('@SUM'), "'@SUM");
});

test('districts CSV has one row per office with evidence, split counts, and company columns', () => {
  const rows = parseCsv(districtsCsv(exampleSummary({ offices: [parseOfficeOption('senate:4=Example chair')] })));
  assert.equal(rows.length, 6, '4 Senate offices (one pinned, empty) and 2 House offices');
  const senate2 = rows.find((r) => r.Chamber === 'TL Senate' && r.District === '2');
  assert.ok('ZIPs shared with other districts' in senate2, 'column names use the pack\'s postal.name');
  assert.equal(senate2['Signatures in district'], '0');
  assert.equal(senate2['Signatures that may be in district'], '2');
  assert.equal(senate2['ZIPs shared with other districts'], '90002 90003');
  assert.equal(senate2['Shares ZIPs with'], 'District 1; District 3');
  assert.equal(senate2['Mercor: may be in district'], '1');
  assert.equal(senate2['Other company: may be in district'], '1');
  assert.equal(senate2['On file (region pack 2026-01-01)'], 'Example Senator Two');
  const senate4 = rows.find((r) => r.Chamber === 'TL Senate' && r.District === '4');
  assert.equal(senate4.Priority, 'Example chair');
  assert.equal(senate4['Signatures in district'], '0');
});

test('postal code CSV reads "may be in" for split codes and lists unplaced codes with the reason', () => {
  const rows = parseCsv(postalCodesCsv(exampleSummary()));
  const split = rows.find((r) => r.ZIP === '90003');
  assert.equal(split['Senate district'], 'District 3 or 2');
  assert.equal(split.Placement, 'Senate: may be in District 3 or 2; House: may be in District 10 or 11');
  assert.equal(rows.find((r) => r.ZIP === '90001').Placement, 'Senate: District 1; House: District 10');
  const unplaced = rows.find((r) => r.ZIP === '91234');
  assert.match(unplaced.Placement, /^Not placed: .*PO Box/);
  assert.equal(unplaced.Signatures, '1');
  assert.equal(rows.length, 5);
});

test('with only pinned offices, the CSVs hold those offices and the postal codes that touch them', () => {
  const summary = exampleSummary({ offices: [parseOfficeOption('senate:3')] });
  const districts = parseCsv(districtsCsv(summary, { onlyPinned: true }));
  assert.deepEqual(districts.map((r) => `${r.Chamber} ${r.District}`), ['TL Senate 3']);
  const codes = parseCsv(postalCodesCsv(summary, { onlyPinned: true }));
  assert.deepEqual(codes.map((r) => r.ZIP), ['90003', '90004']);
});

/* 7. HTML */

test('the HTML summary has no script, no inline styles, and no signer names, emails or notes', () => {
  const html = renderHtml(exampleSummary({ offices: [parseOfficeOption('senate:4')] }), { title: 'Example', example: true });
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /<style/i);
  assert.match(html, /<link rel="stylesheet" href="district-evidence\.css">/);
  for (const sub of exampleExport.submissions) {
    for (const field of ['signerName', 'signerEmail', 'note', 'companyOther', 'screenshotPath']) {
      if (sub[field]) assert.equal(html.includes(sub[field]), false, `${field} "${sub[field]}" leaked into the HTML`);
    }
  }
});

test('the HTML summary marks example data, reads "may be in", and escapes organizer text', () => {
  const summary = exampleSummary({ offices: [parseOfficeOption('senate:4=<img src=x onerror=alert(1)>')] });
  const html = renderHtml(summary, { title: '<b>Title</b>', example: true });
  assert.match(html, /<title>EXAMPLE — /);
  assert.match(html, /Example data\./);
  assert.match(html, /may be in District 3 or 2/);
  assert.match(html, /No signatures or follow-ups on file from this district/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;b&gt;Title&lt;\/b&gt;/);
  assert.match(html, /2 signatures share an email address/);
  assert.doesNotMatch(renderHtml(summary, { example: false }), /Example data\./);
});

/* 8. Reading Firestore */

test('documentsUrl asks only for the fields the summary needs', () => {
  const url = new URL(documentsUrl({ project: 'demo-project', pageToken: 'next' }));
  assert.equal(url.origin + url.pathname, 'https://firestore.googleapis.com/v1/projects/demo-project/databases/(default)/documents/submissions');
  assert.deepEqual(url.searchParams.getAll('mask.fieldPaths'), FETCHED_FIELDS);
  assert.equal(FETCHED_FIELDS.includes('companyOther'), false);
  assert.equal(url.searchParams.get('pageToken'), 'next');
  assert.throws(() => documentsUrl({ project: 'bad/../project' }), /not a Firebase project ID/);
  assert.throws(() => documentsUrl({ project: 'demo-project', database: 'x/y' }), /not a Firestore database ID/);
});

test('fetchSubmissions follows pages and sends the token only in the Authorization header', async () => {
  const seen = [];
  const pages = [
    { documents: [{ name: 'projects/p/databases/(default)/documents/submissions/AAAAAAAAAAAAAAAAAAAA', fields: { zipCode: { stringValue: '90001' } } }], nextPageToken: 'p2' },
    { documents: [{ name: 'projects/p/databases/(default)/documents/submissions/BBBBBBBBBBBBBBBBBBBB', fields: { zipCode: { stringValue: '90002' } } }] }
  ];
  const fakeFetch = async (url, init) => {
    seen.push({ url, init });
    return { ok: true, status: 200, json: async () => pages[seen.length - 1] };
  };
  const docs = await fetchSubmissions({ fetch: fakeFetch, token: 'test-token', project: 'demo-project' });
  assert.deepEqual(docs.map((d) => d.id), ['AAAAAAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBBBBBB']);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].init.headers.Authorization, 'Bearer test-token');
  assert.ok(seen[0].init.signal instanceof AbortSignal, 'fetchSubmissions must pass an AbortSignal timeout');
  assert.equal(seen.some(({ url }) => url.includes('test-token')), false);
  assert.equal(new URL(seen[1].url).searchParams.get('pageToken'), 'p2');
});

test('fetchSubmissions explains a refusal without repeating the token', async () => {
  const fakeFetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Missing or insufficient permissions.' } }) });
  await assert.rejects(fetchSubmissions({ fetch: fakeFetch, token: 'secret-token', project: 'demo-project' }), (err) => {
    assert.match(err.message, /403: Missing or insufficient permissions\..*admin claim/);
    assert.equal(err.message.includes('secret-token'), false);
    return true;
  });
});

test('the saved Firestore export drops names, emails and notes but still spots repeats', () => {
  const keys = new Map();
  const keyFor = (value) => {
    if (!keys.has(value)) keys.set(value, `k${keys.size}`);
    return keys.get(value);
  };
  const records = [
    { id: 'A1aaaaaaaaaaaaaaaaaa', region: 'ZZ-TST', campaign: 'test-campaign', zipCode: '90001', signerName: 'Example Signer A', signerEmail: 'a@example.com', note: 'Example note', company: 'mercor', screenshotPath: 'evidence/ZZ-TST/test-campaign/90001_aaaaaaaa.png', createdAt: '2026-11-01T10:00:00Z' },
    { id: 'A2aaaaaaaaaaaaaaaaaa', region: 'ZZ-TST', campaign: 'test-campaign', zipCode: '90001', signerName: 'Example Signer Other', signerEmail: 'A@Example.com', createdAt: '2026-11-02T10:00:00Z' },
    { id: 'A3aaaaaaaaaaaaaaaaaa', region: 'ZZ-TST', campaign: 'test-campaign', zipCode: '90001', signerName: 'Example Signer A', followUpOf: 'A1aaaaaaaaaaaaaaaaaa', createdAt: '2026-11-03T10:00:00Z' }
  ];
  const exported = buildExport(records, { project: 'demo-project', exportedAt: '2026-12-01T00:00:00.000Z', keyFor });
  const json = JSON.stringify(exported);
  for (const secret of ['Example Signer', 'a@example.com', 'A@Example.com', 'Example note']) assert.equal(json.includes(secret), false, secret);
  assert.equal(exported.minimized, true);
  assert.equal(exported.submissions[0].hasNote, true);
  assert.equal(exported.submissions[0].emailKey, exported.submissions[1].emailKey, 'email keys ignore case');
  assert.equal(exported.submissions[2].followUpOf, 'A1aaaaaaaaaaaaaaaaaa');
  assert.equal(minimizeSubmission({ zipCode: '90001' }, keyFor).emailKey, '');

  const summary = summarize(readExport(JSON.parse(json)).submissions, pack);
  assert.equal(summary.totals.signatures, 2);
  assert.equal(summary.totals.followUps, 1);
  assert.equal(summary.totals.possibleRepeats, 1);
  assert.equal(summary.totals.notes, 1);
  assert.equal(summary.totals.screenshots, 1);
});

/* 9. The command line, end to end */

const run = (args) => spawnSync(process.execPath, [join(ROOT, 'tools', 'district-evidence', 'build.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });

test('build.mjs writes the HTML, both CSVs, the stylesheet and fonts from the example export', () => {
  const out = mkdtempSync(join(tmpdir(), 'district-evidence-'));
  try {
    const res = run([
      join('tests', 'fixtures', 'district-evidence', 'example-export.json'),
      '--region-pack', join('tests', 'fixtures', 'district-evidence', 'example.region.json'),
      '--campaign', 'test-campaign', '--office', 'senate:4=Example chair', '--out', out
    ]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /7 signatures, 2 follow-ups, 5 screenshots, 2 written notes \(2 possible repeat signatures, still counted\)/);
    assert.match(res.stdout, /EXAMPLE DATA/);
    const files = readdirSync(out);
    const html = files.find((f) => f.endsWith('-EXAMPLE.html'));
    assert.ok(html, `no example HTML in ${files.join(', ')}`);
    assert.match(html, /^district-evidence-zz-tst-test-campaign-\d{4}-\d{2}-\d{2}-EXAMPLE\.html$/);
    assert.ok(files.includes(html.replace('.html', '-districts.csv')));
    assert.ok(files.includes(html.replace('.html', '-postal-codes.csv')));
    assert.ok(files.includes('district-evidence.css'));
    assert.ok(files.includes('fonts.css'));
    assert.ok(readdirSync(join(out, 'fonts')).some((f) => f.endsWith('.woff2')));
    const codes = parseCsv(readFileSync(join(out, html.replace('.html', '-postal-codes.csv')), 'utf8'));
    assert.equal(codes.find((r) => r.ZIP === '90002').Placement, 'Senate: may be in District 2 or 1; House: District 10');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('build.mjs finds the NY campaign page and region pack on its own', () => {
  const out = mkdtempSync(join(tmpdir(), 'district-evidence-'));
  try {
    const res = run([join('tests', 'fixtures', 'district-evidence', 'example-ny-local-export.json'), '--out', out, '--office', 'senate:59', '--only-offices']);
    assert.equal(res.status, 0, res.stderr);
    const files = readdirSync(out);
    const html = files.find((f) => f.endsWith('.html'));
    assert.match(html, /^district-evidence-us-ny-video-gates-senate-59-\d{4}-\d{2}-\d{2}-EXAMPLE\.html$/);
    const page = readFileSync(join(out, html), 'utf8');
    assert.match(page, /<p class="de-campaign">Human Review First NY<\/p>/);
    assert.match(page, /Outlier \/ Scale AI/);
    const districts = parseCsv(readFileSync(join(out, html.replace('.html', '-districts.csv')), 'utf8'));
    assert.deepEqual(districts.map((r) => `${r.Chamber} ${r.District}`), ['NY Senate 59']);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('build.mjs picks one region from a mixed export with --region or --region-pack', () => {
  const file = join('tests', 'fixtures', 'district-evidence', 'example-nonus-export.json');
  const mixed = run([file, '--out', join(tmpdir(), 'district-evidence-unused')]);
  assert.equal(mixed.status, 1);
  assert.match(mixed.stderr, /several regions \(QZ-NR, US-NY\)\. Choose one with --region/);
  assert.match(run([file, '--region', 'QZ-NR', '--out', join(tmpdir(), 'district-evidence-unused')]).stderr,
    /no region pack for QZ-NR at public\/regions\/qz-nr\.json/, 'a region with no shipped pack asks for --region-pack');

  const out = mkdtempSync(join(tmpdir(), 'district-evidence-'));
  try {
    const nonUs = run([file, '--region-pack', join('tests', 'fixtures', 'district-evidence', 'example-nonus.region.json'), '--office', 'assembly:uplands', '--out', out]);
    assert.equal(nonUs.status, 0, nonUs.stderr);
    assert.match(nonUs.stdout, /the Province of Northshire, campaign test-campaign/);
    assert.match(nonUs.stdout, /Northshire Legislative Assembly: signatures from 2 of 3 districts/);
    assert.match(nonUs.stdout, /Postcodes not in the region pack's table/);
    const csv = readdirSync(out).find((f) => f.startsWith('district-evidence-qz-nr-test-campaign-') && f.endsWith('-postal-codes.csv'));
    assert.ok(csv, readdirSync(out).join(', '));
    const rows = parseCsv(readFileSync(join(out, csv), 'utf8'));
    assert.equal(rows.find((r) => r.Postcode === 'A1A 2B2')['Assembly district'], 'Harbour North or River East');

    const ny = run([file, '--region', 'US-NY', '--out', out]);
    assert.equal(ny.status, 0, ny.stderr);
    assert.match(ny.stdout, /New York State, campaign video-gates/);
    assert.match(ny.stdout, /1 signature,/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('build.mjs refuses bad input with a plain message', () => {
  const missing = run(['tests/fixtures/district-evidence/no-such-file.json']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /could not read the export/);
  const both = run([join('tests', 'fixtures', 'district-evidence', 'example-export.json'), '--region-pack', join('tests', 'fixtures', 'district-evidence', 'example.region.json')]);
  assert.equal(both.status, 1);
  assert.match(both.stderr, /Choose one with --campaign/);
  const office = run([join('tests', 'fixtures', 'district-evidence', 'example-ny-local-export.json'), '--office', 'senate:999', '--out', join(tmpdir(), 'district-evidence-unused')]);
  assert.equal(office.status, 1);
  assert.match(office.stderr, /no office "999"/);
  assert.equal(existsSync(join(tmpdir(), 'district-evidence-unused')), false, 'nothing is written when the input is refused');
});

test('the export and briefing file names the tool writes are ignored by git', () => {
  const names = [
    '.local/exports/firestore-submissions-demo-project-2026-12-01.json',
    'firestore-submissions-demo-project-2026-12-01.json',
    'laborethics-us-ny-petition-2026-12-01.json',
    'district-evidence-us-ny-video-gates-2026-12-01.html',
    'district-evidence-us-ny-video-gates-2026-12-01-districts.csv',
    'district-evidence-qz-nr-test-campaign-2026-12-01-postal-codes.csv'
  ];
  const res = spawnSync('git', ['check-ignore', '--no-index', ...names], { cwd: ROOT, encoding: 'utf8' });
  if (res.error) return; // git not installed: nothing to check
  assert.deepEqual(res.stdout.trim().split('\n').sort(), [...names].sort());
  const tracked = spawnSync('git', ['check-ignore', '--no-index', 'tools/district-evidence/district-evidence.css', 'tests/fixtures/district-evidence/example-export.json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(tracked.stdout.trim(), '', 'the tool and its fixtures must not be ignored');
});

await Promise.all(pending);
if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} district evidence checks passed.`);
