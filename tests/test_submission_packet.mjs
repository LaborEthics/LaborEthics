/* Checks the organizer packet, PII-scrubbing, CSV/Markdown export, and 30-day erasure helpers
   in tools/submission-packet.mjs against both the synthetic multi-chamber fixture and the NY pack.

   Run from the project root, no emulator or install needed:
       node tests/test_submission_packet.mjs */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRegion } from '../public/region.js';
import {
  buildDistrictCountsCsv,
  buildLegislativeBriefingMarkdown,
  confirmationCodeFor,
  findErasureMatches,
  normalizeSubmission,
  scrubNotePii,
  summarizeSubmissions
} from '../tools/submission-packet.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (...parts) => JSON.parse(readFileSync(join(ROOT, ...parts), 'utf8'));

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    failures.push(`${name}\n      ${String(err.message).split('\n').join('\n      ')}`);
  }
}

const hardCasesRegion = createRegion(readJson('tests', 'fixtures', 'hard-cases.region.json'));
const nyRegion = createRegion(readJson('public', 'regions', 'us-ny.json'));

test('confirmationCodeFor matches 8-char uppercase prefix from app.js', () => {
  assert.equal(confirmationCodeFor('x9Kp2LmN8qRsTuVwXyZ1'), 'X9KP2LMN');
  assert.equal(confirmationCodeFor(''), '');
  assert.equal(confirmationCodeFor(null), '');
});

test('normalizeSubmission handles Firestore Timestamps, zipCode aliases, and followUpOf', () => {
  const ts = { toDate: () => new Date('2026-12-12T15:30:00.000Z') };
  const primary = normalizeSubmission({
    id: 'x9Kp2LmN8qRsTuVwXyZ1',
    region: 'ZZ-TST',
    campaign: 'video-gates',
    zipCode: '90001',
    signerName: 'Jordan Rivera',
    signerEmail: 'jordan.rivera@example.org',
    company: 'mercor',
    note: 'Blocked before submitting.',
    screenshotPath: 'evidence/ZZ-TST/video-gates/90001_abc12345.png',
    createdAt: ts
  });
  assert.equal(primary.confirmationCode, 'X9KP2LMN');
  assert.equal(primary.postalCode, '90001');
  assert.equal(primary.isSignature, true);
  assert.equal(primary.createdAtIso, '2026-12-12T15:30:00.000Z');

  const followUp = normalizeSubmission({
    id: 'a1Bc2DeF3gHi4JkL5mNo',
    region: 'ZZ-TST',
    campaign: 'video-gates',
    postalCode: '90001',
    signerName: 'Jordan Rivera',
    company: 'mercor',
    followUpOf: 'x9Kp2LmN8qRsTuVwXyZ1',
    screenshotPath: 'evidence/ZZ-TST/video-gates/90001_def67890.png',
    createdAt: { seconds: 1765553400, nanoseconds: 0 }
  });
  assert.equal(followUp.isSignature, false);
  assert.ok(followUp.createdAtIso.startsWith('2025-'));
});

test('summarizeSubmissions counts unique signatures vs followUpOf and separates split postal codes', () => {
  const records = [
    {
      id: 'x9Kp2LmN8qRsTuVwXyZ1',
      region: 'ZZ-TST',
      campaign: 'video-gates',
      zipCode: '90001', // unambiguous: senate A, house 7A
      signerName: 'Jordan Rivera',
      signerEmail: 'jordan.rivera@example.org',
      company: 'mercor',
      note: 'Call me at 718-555-0199 or email jordan.rivera@example.org — Jordan Rivera',
      screenshotPath: 'evidence/ZZ-TST/video-gates/90001_first111.png',
      createdAt: '2026-12-12T10:00:00.000Z'
    },
    {
      id: 'followUpDoc1234567890',
      region: 'ZZ-TST',
      campaign: 'video-gates',
      zipCode: '90001',
      signerName: 'Jordan Rivera',
      company: 'mercor',
      followUpOf: 'x9Kp2LmN8qRsTuVwXyZ1',
      screenshotPath: 'evidence/ZZ-TST/video-gates/90001_second22.png',
      createdAt: '2026-12-12T10:05:00.000Z'
    },
    {
      id: 'splitUserDoc123456789',
      region: 'ZZ-TST',
      campaign: 'video-gates',
      zipCode: '90002', // split: senate [A, B], house [7B, Addison-1]
      signerName: 'Alex Kim',
      company: 'alignerr',
      note: 'Forced camera screen.',
      createdAt: '2026-12-12T11:00:00.000Z'
    },
    {
      id: 'wrongCampaignDoc12345',
      region: 'ZZ-TST',
      campaign: 'ghost-jobs',
      zipCode: '90001',
      signerName: 'Other User',
      company: 'other',
      createdAt: '2026-12-12T12:00:00.000Z'
    }
  ];

  const summary = summarizeSubmissions(records, {
    region: hardCasesRegion,
    regionCode: 'ZZ-TST',
    campaign: 'video-gates',
    companyLabels: { mercor: 'Mercor', alignerr: 'Alignerr (Labelbox)' }
  });

  assert.equal(summary.totalRecords, 3);
  assert.equal(summary.signatureCount, 2);
  assert.equal(summary.followUpCount, 1);
  assert.equal(summary.screenshotCount, 2);
  assert.equal(summary.noteCount, 2);

  const mercorRow = summary.byCompany.find((c) => c.key === 'mercor');
  assert.equal(mercorRow.label, 'Mercor');
  assert.equal(mercorRow.signatures, 1);
  assert.equal(mercorRow.followUps, 1);
  assert.equal(mercorRow.screenshots, 2);

  const senate = summary.byChamber.find((c) => c.chamberKey === 'senate');
  const distA = senate.offices.find((o) => o.officeId === 'A');
  const distB = senate.offices.find((o) => o.officeId === 'B');
  assert.equal(distA.confirmedSignatures, 1);
  assert.equal(distA.splitPostalSignatures, 1);
  assert.equal(distA.screenshots, 2);
  assert.equal(distB.confirmedSignatures, 0);
  assert.equal(distB.splitPostalSignatures, 1);

  const house = summary.byChamber.find((c) => c.chamberKey === 'house');
  assert.equal(house.offices.find((o) => o.officeId === '7A').confirmedSignatures, 1);
  assert.equal(house.offices.find((o) => o.officeId === '7B').splitPostalSignatures, 1);
  assert.equal(house.offices.find((o) => o.officeId === 'Addison-1').splitPostalSignatures, 1);
});

test('summarizeSubmissions works with NY region pack (unambiguous vs split NY ZIPs)', () => {
  const records = [
    { id: 'nyDoc111111111111111', region: 'US-NY', campaign: 'video-gates', zipCode: '11238', signerName: 'Sam Lee', company: 'micro1' },
    { id: 'nyDoc222222222222222', region: 'US-NY', campaign: 'video-gates', zipCode: '90210', signerName: 'Out State', company: 'other' }
  ];
  const summary = summarizeSubmissions(records, { region: nyRegion, regionCode: 'US-NY', campaign: 'video-gates' });
  assert.equal(summary.signatureCount, 2);
  const senate = summary.byChamber.find((c) => c.chamberKey === 'senate');
  assert.equal(senate.outOfRegionSignatures, 1);
  const matched11238 = nyRegion.officesFor('11238').find((g) => g.chamber.key === 'senate').items;
  const totalIn11238 = matched11238.reduce((sum, item) => {
    const office = senate.offices.find((o) => o.officeId === item.id);
    return sum + office.confirmedSignatures + office.splitPostalSignatures;
  }, 0);
  assert.equal(totalIn11238, matched11238.length);
});

test('zero-PII leakage in CSV and Markdown briefing exports', () => {
  const piiRecord = {
    id: 'x9Kp2LmN8qRsTuVwXyZ1',
    region: 'ZZ-TST',
    campaign: 'video-gates',
    zipCode: '90001',
    signerName: 'Jordan Rivera',
    signerEmail: 'jordan.rivera@example.org',
    company: 'mercor',
    companyOther: '',
    note: 'I am Jordan Rivera. Reach me at jordan.rivera@example.org or 718-555-0199. Ref #X9KP2LMN.',
    screenshotPath: 'evidence/ZZ-TST/video-gates/90001_secret999.png',
    createdAt: '2026-12-12T10:00:00.000Z'
  };

  const scrubbed = scrubNotePii(piiRecord.note, piiRecord);
  assert.ok(!scrubbed.includes('Jordan'));
  assert.ok(!scrubbed.includes('Rivera'));
  assert.ok(!scrubbed.includes('jordan.rivera@example.org'));
  assert.ok(!scrubbed.includes('718-555-0199'));
  assert.ok(!scrubbed.includes('X9KP2LMN'));

  const summary = summarizeSubmissions([piiRecord], {
    region: hardCasesRegion,
    regionCode: 'ZZ-TST',
    campaign: 'video-gates',
    companyLabels: { mercor: 'Mercor' }
  });

  const csv = buildDistrictCountsCsv(summary);
  const mdNoNotes = buildLegislativeBriefingMarkdown(summary, [piiRecord], {
    campaignTitle: 'Human Review First',
    regionLabel: 'Testland',
    includeScrubbedNotes: false,
    generatedAt: '2026-12-12'
  });
  const mdWithNotes = buildLegislativeBriefingMarkdown(summary, [piiRecord], {
    campaignTitle: 'Human Review First',
    regionLabel: 'Testland',
    chamberKey: 'senate',
    officeId: 'A',
    includeScrubbedNotes: true,
    generatedAt: '2026-12-12'
  });

  for (const output of [csv, mdNoNotes, mdWithNotes]) {
    for (const secret of ['Jordan', 'Rivera', 'jordan.rivera@example.org', '718-555-0199', 'x9Kp2LmN', 'X9KP2LMN', 'secret999.png', 'evidence/ZZ-TST']) {
      assert.ok(!output.includes(secret), `Found forbidden PII "${secret}" in output:\n${output}`);
    }
  }
  assert.ok(mdWithNotes.includes('Test City, TL'));
  assert.ok(mdWithNotes.includes('[REDACTED]'));
});

test('buildDistrictCountsCsv neutralizes formula injection prefixes', () => {
  const evilRegion = createRegion({
    ...readJson('tests', 'fixtures', 'hard-cases.region.json'),
    chambers: [{
      key: 'senate',
      name: '=CMD|calc',
      shortName: 'Senate',
      memberTitle: 'Senator',
      offices: {
        A: { name: '+SUM(1,2)', holders: [{ name: '@EvilHolder' }] }
      }
    }],
    postalCodes: { '90001': { senate: ['A'] } }
  });
  const summary = summarizeSubmissions([], { region: evilRegion });
  const csv = buildDistrictCountsCsv(summary);
  assert.ok(!csv.includes(',=CMD'));
  assert.ok(!csv.includes(',+SUM'));
  assert.ok(!csv.includes(',@EvilHolder'));
});

test('findErasureMatches cascades followUpOf documents and refuses underspecified queries', () => {
  const records = [
    {
      id: 'x9Kp2LmN8qRsTuVwXyZ1',
      region: 'US-NY',
      campaign: 'video-gates',
      zipCode: '11238',
      signerName: 'Jordan Rivera',
      screenshotPath: 'evidence/US-NY/video-gates/11238_one11111.png'
    },
    {
      id: 'childDoc9876543210ab',
      region: 'US-NY',
      campaign: 'video-gates',
      zipCode: '11238',
      signerName: 'Jordan Rivera',
      followUpOf: 'x9Kp2LmN8qRsTuVwXyZ1',
      screenshotPath: 'evidence/US-NY/video-gates/11238_two22222.png'
    },
    {
      id: 'unrelatedDoc12345678',
      region: 'US-NY',
      campaign: 'video-gates',
      zipCode: '10001',
      signerName: 'Pat Taylor',
      screenshotPath: 'evidence/US-NY/video-gates/10001_three333.png'
    }
  ];

  // Underspecified query must return empty
  const empty = findErasureMatches(records, { signerName: 'Jordan Rivera' });
  assert.deepEqual(empty.docIdsToDelete, []);

  // Match by 8-char confirmation code with # prefix
  const byCode = findErasureMatches(records, { confirmationCode: '#x9kp2lmn' });
  assert.deepEqual(byCode.docIdsToDelete, ['x9Kp2LmN8qRsTuVwXyZ1', 'childDoc9876543210ab']);
  assert.deepEqual(byCode.screenshotPathsToDelete, [
    'evidence/US-NY/video-gates/11238_one11111.png',
    'evidence/US-NY/video-gates/11238_two22222.png'
  ]);

  // Match by case-insensitive name + postal code
  const byNameZip = findErasureMatches(records, { signerName: 'jordan rivera', postalCode: '11238' });
  assert.deepEqual(byNameZip.docIdsToDelete, ['x9Kp2LmN8qRsTuVwXyZ1', 'childDoc9876543210ab']);

  // Conflicting name on code match prevents accidental deletion
  const mismatch = findErasureMatches(records, { confirmationCode: 'X9KP2LMN', signerName: 'Pat Taylor' });
  assert.deepEqual(mismatch.docIdsToDelete, []);
});

if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} submission packet checks passed.`);
