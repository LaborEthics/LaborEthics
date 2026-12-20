/* Checks the pure lawmaker email composer logic and the shipped NY campaign letter presets.

   Run from the project root, no emulator or install needed:
       node tests/test_email_composer.mjs

   Four parts:
     1. Recipient readiness across unambiguous, single-split, dual-split, vacant/no-email,
        contact-form-only, multi-holder, unlisted, invalid, and pack-failure states.
     2. Draft composition: zero unresolved brackets, graceful omission for empty static name /
        unknown locality / no ZIP, the signer's own words placed between opener and ask,
        committee-only greeting, and greeting-only edit updates.
     3. Provider URL builders (Email app, Gmail, Outlook.com, Microsoft 365, Yahoo) +
        domain hint rules + Windows mailto length threshold.
     4. Shipped HTML presets in public/ny/human-review-first/index.html: settled legal copy,
        zero unresolved placeholders, and reproducible encoded-length verification on both
        the 60-char conservative fixture and the 55-char co-occurring 11201 fixture. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

// Load ES modules from source without requiring package.json "type": "module".
const regionSource = read('public', 'region.js');
const regionUrl = `data:text/javascript;base64,${Buffer.from(regionSource).toString('base64')}`;
const { createRegion } = await import(regionUrl);

const composerSource = read('public', 'email-composer.js')
  .replace(/from\s+['"]\.\/region\.js['"]/, `from '${regionUrl}'`);
const composerUrl = `data:text/javascript;base64,${Buffer.from(composerSource).toString('base64')}`;
const {
  PASTE_PLACEHOLDER,
  PROVIDERS,
  SAFE_MAILTO_LENGTH,
  buildProviderUrl,
  composeDraft,
  detectProviderHint,
  formatRecipientsForCopy,
  resolveRecipientPlan,
  updateGreetingLine
} = await import(composerUrl);

const nyRegion = createRegion(JSON.parse(read('public', 'regions', 'us-ny.json')));
const hardRegion = createRegion(JSON.parse(read('tests', 'fixtures', 'hard-cases.region.json')));

const nyCommittees = [
  {
    name: 'NYS Senate Internet & Technology Committee',
    chair: 'Chair: Sen. Kristen Gonzalez',
    email: 'gonzalez@nysenate.gov',
    greeting: 'Hello Senate Internet & Technology Committee staff,'
  }
];

const testCommittees = [
  {
    name: 'State Labor Committee',
    email: 'labor@state.example',
    greeting: 'Hello State Labor Committee staff,'
  }
];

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

/* 1. Recipient readiness states */
test('unambiguous NY ZIP 10006 includes both chambers and greets both holders', () => {
  const plan = resolveRecipientPlan({
    region: nyRegion,
    code: '10006',
    picks: {},
    committees: nyCommittees
  });
  assert.equal(plan.mode, 'district');
  assert.equal(plan.hasUnresolvedSplit, false);
  assert.deepEqual(plan.chambers.map((c) => c.status), ['included', 'included']);
  assert.deepEqual(plan.toEmails, ['kavanagh@nysenate.gov', 'fallc@nyassembly.gov']);
  assert.deepEqual(plan.ccEmails, []);
  assert.equal(plan.greeting, "Hi Senator Brian Kavanagh and Assemblymember Charles Fall's teams,");
});

test('single-chamber split NY ZIP 10001 allows partial outreach to matched Assembly while flagging Senate', () => {
  const plan = resolveRecipientPlan({
    region: nyRegion,
    code: '10001',
    picks: {},
    committees: nyCommittees
  });
  assert.equal(plan.mode, 'district');
  assert.equal(plan.hasDistrictRecipients, true);
  assert.equal(plan.hasUnresolvedSplit, true);
  assert.equal(plan.firstUnresolvedChamberKey, 'senate');
  assert.deepEqual(plan.chambers.map((c) => c.status), ['choose', 'included']);
  assert.deepEqual(plan.toEmails, ['simonet@nyassembly.gov']);
  assert.equal(plan.greeting, "Hi Assemblymember Tony Simone's team,");

  const resolved = resolveRecipientPlan({
    region: nyRegion,
    code: '10001',
    picks: { senate: '47' },
    committees: nyCommittees
  });
  assert.equal(resolved.hasUnresolvedSplit, false);
  assert.deepEqual(resolved.toEmails, ['bottcher@nysenate.gov', 'simonet@nyassembly.gov']);
  assert.equal(resolved.greeting, "Hi Senator Erik Bottcher and Assemblymember Tony Simone's teams,");
});

test('dual-split NY ZIPs 10003 and 10011 stay unresolved and never silently fall back to committee', () => {
  for (const zip of ['10003', '10011']) {
    const plan = resolveRecipientPlan({
      region: nyRegion,
      code: zip,
      picks: {},
      committees: nyCommittees
    });
    assert.equal(plan.mode, 'unresolved', zip);
    assert.deepEqual(plan.toEmails, [], zip);
    assert.deepEqual(plan.ccEmails, [], zip);
    assert.equal(plan.hasUnresolvedSplit, true, zip);
    assert.equal(plan.firstUnresolvedChamberKey, 'senate', zip);
    assert.equal(plan.greeting, 'Hello,', zip);
  }
});

test('explicit committee-only alternative uses committee staff greeting rather than district lawmaker greeting', () => {
  const plan = resolveRecipientPlan({
    region: nyRegion,
    code: '10003',
    picks: {},
    committees: nyCommittees,
    committeeOnly: true
  });
  assert.equal(plan.mode, 'committee-only');
  assert.deepEqual(plan.toEmails, ['gonzalez@nysenate.gov']);
  assert.deepEqual(plan.ccEmails, []);
  assert.equal(plan.greeting, 'Hello Senate Internet & Technology Committee staff,');
});

test('committee CC is opt-in and deduplicated when chair is already a local recipient', () => {
  const withCc = resolveRecipientPlan({
    region: nyRegion,
    code: '10006',
    picks: {},
    committees: nyCommittees,
    includeCommitteeCc: true
  });
  assert.deepEqual(withCc.toEmails, ['kavanagh@nysenate.gov', 'fallc@nyassembly.gov']);
  assert.deepEqual(withCc.ccEmails, ['gonzalez@nysenate.gov']);
  assert.equal(withCc.ccAlreadyIncluded, false);

  // 11102 is single-senate District 59 (Sen. Kristen Gonzalez)
  const deduped = resolveRecipientPlan({
    region: nyRegion,
    code: '11102',
    picks: {},
    committees: nyCommittees,
    includeCommitteeCc: true
  });
  assert.equal(deduped.toEmails.includes('gonzalez@nysenate.gov'), true);
  assert.deepEqual(deduped.ccEmails, []);
  assert.equal(deduped.ccAlreadyIncluded, true);
});

test('vacant / no-email NY Senate District 12 reports honest no-email state without blocking Assembly', () => {
  const plan = resolveRecipientPlan({
    region: nyRegion,
    code: '11101',
    picks: { senate: '12', assembly: '37' },
    committees: nyCommittees
  });
  assert.equal(plan.mode, 'district');
  assert.equal(plan.chambers[0].status, 'no-email');
  assert.equal(plan.chambers[0].officeUrl, 'https://www.nysenate.gov/district/12');
  assert.equal(plan.chambers[1].status, 'included');
  assert.deepEqual(plan.toEmails, ['valdezc@nyassembly.gov']);
});

test('hard-cases fixture: multi-member, vacant seat email, contact-form-only, empty seat, unlisted, invalid, load failure', () => {
  // Multi-member 90001: 3 house members, 2 have emails
  const multi = resolveRecipientPlan({ region: hardRegion, code: '90001', committees: testCommittees });
  assert.equal(multi.mode, 'district');
  assert.deepEqual(multi.toEmails, ['ortiz@senate.example', 'brandt@house.example', 'devlin@house.example']);
  assert.equal(multi.greeting, "Hi Senator Gale Ortiz and Delegates Ana Brandt and Cy Devlin's teams,");

  // Seat-level email with no holder (90003 house 12, pick only house by omitting senate? 90003 has senate A + house 12)
  const seatEmail = resolveRecipientPlan({ region: hardRegion, code: '90003', committees: testCommittees });
  assert.equal(seatEmail.toEmails.includes('h12@house.example'), true);
  // Test vacant seat-only greeting when only that seat is emailed
  const singleChamberPack = JSON.parse(read('tests', 'fixtures', 'hard-cases.region.json'));
  singleChamberPack.chambers = [singleChamberPack.chambers[1]];
  for (const rec of Object.values(singleChamberPack.postalCodes)) delete rec.senate;
  const seatOnlyPlan = resolveRecipientPlan({
    region: createRegion(singleChamberPack),
    code: '90003',
    committees: testCommittees
  });
  assert.equal(seatOnlyPlan.mode, 'district');
  assert.deepEqual(seatOnlyPlan.toEmails, ['h12@house.example']);
  assert.equal(seatOnlyPlan.greeting, 'Hello TL House District 12 staff,');

  // Contact-form-only 90004 (house 13 has contactFormUrl, no email; senate has no office)
  const formOnly = resolveRecipientPlan({ region: hardRegion, code: '90004', committees: testCommittees });
  assert.equal(formOnly.mode, 'unresolved');
  assert.deepEqual(formOnly.toEmails, []);
  assert.equal(formOnly.chambers[0].status, 'no-match');
  assert.equal(formOnly.chambers[1].status, 'contact-form');
  assert.equal(formOnly.contactFormOffices.length, 1);
  assert.equal(formOnly.contactFormOffices[0].contactFormUrl, 'https://house.example/districts/13/contact');

  // Seat with nothing on file 90005
  const emptySeat = resolveRecipientPlan({ region: hardRegion, code: '90005', committees: testCommittees });
  assert.equal(emptySeat.mode, 'unresolved');
  assert.equal(emptySeat.chambers[1].status, 'no-email');

  // Unlisted valid code 91234
  const unlisted = resolveRecipientPlan({ region: hardRegion, code: '91234', committees: testCommittees });
  assert.equal(unlisted.mode, 'unresolved');
  assert.equal(unlisted.regionAccepted, true);
  assert.equal(unlisted.regionListed, false);
  assert.ok(unlisted.notices.some((n) => n.includes('PO Box')));

  // Out-of-region 80001
  const out = resolveRecipientPlan({ region: hardRegion, code: '80001', committees: testCommittees });
  assert.equal(out.mode, 'unresolved');
  assert.equal(out.regionAccepted, false);

  // Pack load failure
  const failed = resolveRecipientPlan({ region: null, code: '10006', committees: nyCommittees, regionLoadFailed: true });
  assert.equal(failed.mode, 'unresolved');
  assert.ok(failed.notices.some((n) => n.includes('could not be loaded')));
  const failedCommittee = resolveRecipientPlan({
    region: null,
    code: '10006',
    committees: nyCommittees,
    regionLoadFailed: true,
    committeeOnly: true
  });
  assert.equal(failedCommittee.mode, 'committee-only');
  assert.deepEqual(failedCommittee.toEmails, ['gonzalez@nysenate.gov']);
});

/* 2. Draft composition & edit preservation */
const samplePreset = {
  id: 'short',
  subject: 'Constituent request: Support bill',
  openerWithLocation: 'I live in {{location}} and I am writing to ask for support.',
  openerWithoutLocation: 'I am a resident writing to ask for support.',
  middle: 'Core legislative ask goes here.',
  signoff: 'Thanks'
};

test('composeDraft omits empty static name, unknown locality, and missing ZIP cleanly with zero brackets', () => {
  const plan = resolveRecipientPlan({ region: nyRegion, code: '10006', committees: nyCommittees });

  // Named + known locality
  const full = composeDraft({
    preset: samplePreset,
    plan,
    locality: 'Manhattan, NY',
    regionLongName: 'New York State',
    postalName: 'ZIP',
    code: '10006',
    signerName: 'Jane Doe'
  });
  assert.ok(full.body.includes('I live in Manhattan, NY (10006)'));
  assert.ok(full.body.endsWith('Thanks,\nJane Doe\nManhattan, NY 10006'));
  assert.equal(/[\[\]{}]/.test(full.body), false);

  // Empty optional static name
  const unnamed = composeDraft({
    preset: samplePreset,
    plan,
    locality: 'Manhattan, NY',
    regionLongName: 'New York State',
    postalName: 'ZIP',
    code: '10006',
    signerName: ''
  });
  assert.ok(unnamed.body.endsWith('Thanks,\nManhattan, NY 10006'));
  assert.equal(/[\[\]{}]/.test(unnamed.body), false);

  // Valid ZIP with unknown locality
  const unlistedPlan = resolveRecipientPlan({ region: hardRegion, code: '91234', committees: testCommittees });
  const unknownLoc = composeDraft({
    preset: samplePreset,
    plan: unlistedPlan,
    locality: '',
    regionLongName: 'Testland',
    postalName: 'ZIP',
    code: '91234',
    signerName: 'Alex Rivera'
  });
  assert.ok(unknownLoc.body.includes('I live in Testland (ZIP 91234)'));
  assert.ok(unknownLoc.body.endsWith('Thanks,\nAlex Rivera\nTestland 91234'));

  // No ZIP and no name
  const emptyPlan = resolveRecipientPlan({ region: nyRegion, code: '', committees: nyCommittees });
  const bare = composeDraft({
    preset: samplePreset,
    plan: emptyPlan,
    locality: '',
    regionLongName: 'New York State',
    postalName: 'ZIP',
    code: '',
    signerName: ''
  });
  assert.ok(bare.body.startsWith('Hello,\n\nI am a resident writing to ask for support.'));
  assert.ok(bare.body.endsWith('Thanks.'));
  assert.equal(/[\[\]{}]/.test(bare.body), false);
});

test('composeDraft puts the signer\'s own words between the opener and the ask, and drops them when blank', () => {
  const plan = resolveRecipientPlan({ region: nyRegion, code: '10006', committees: nyCommittees });
  const base = {
    preset: samplePreset,
    plan,
    locality: 'Manhattan, NY',
    regionLongName: 'New York State',
    postalName: 'ZIP',
    code: '10006',
    signerName: 'Jane Doe'
  };
  const personal = 'I ran into a required video interview myself when I applied with Mercor. It took 40 minutes.';

  const withWords = composeDraft({ ...base, personal });
  assert.ok(withWords.body.includes(
    `I live in Manhattan, NY (10006) and I am writing to ask for support.\n\n${personal}\n\nCore legislative ask goes here.`
  ));
  assert.ok(withWords.body.endsWith('Thanks,\nJane Doe\nManhattan, NY 10006'));

  const plain = composeDraft(base);
  assert.equal(composeDraft({ ...base, personal: '' }).body, plain.body);
  assert.equal(composeDraft({ ...base, personal: '   \n ' }).body, plain.body);
  assert.equal(plain.body.includes('Mercor'), false);
});

test('updateGreetingLine replaces only the first non-empty line and preserves all user edits', () => {
  const edited = 'Hi Senator A\'s team,\n\nMy custom personal paragraph.\n\nSigned,\nPat';
  const updated = updateGreetingLine(edited, "Hi Senator B and Assemblymember C's teams,");
  assert.equal(updated, "Hi Senator B and Assemblymember C's teams,\n\nMy custom personal paragraph.\n\nSigned,\nPat");
});

/* 3. Provider URL builders & domain hints */
test('all five providers construct valid URLs with multiple recipients, CC, Unicode, and newlines', () => {
  const args = {
    to: ['gonzalez@nysenate.gov', 'gonzalezrojasj@nyassembly.gov'],
    cc: ['committee@nysenate.gov'],
    subject: 'Constituent request: "Human Review First" — NY',
    body: 'Hi Senator González,\n\nLine two with — em-dash & quotes.'
  };

  assert.equal(PROVIDERS.length, 5);
  for (const provider of PROVIDERS) {
    const built = buildProviderUrl(provider.id, args);
    assert.equal(built.provider.id, provider.id);
    assert.equal(built.truncatedOnWindows, false);
    if (provider.id === 'mailto') {
      assert.ok(built.url.startsWith('mailto:gonzalez@nysenate.gov,gonzalezrojasj@nyassembly.gov?'));
      assert.ok(built.url.includes('cc=committee%40nysenate.gov'));
      assert.equal(built.opensNewTab, false);
    } else {
      const parsed = new URL(built.url);
      assert.equal(parsed.protocol, 'https:');
      assert.equal(built.opensNewTab, true);
      assert.equal(parsed.searchParams.get('to'), 'gonzalez@nysenate.gov,gonzalezrojasj@nyassembly.gov');
      assert.equal(parsed.searchParams.get('cc'), 'committee@nysenate.gov');
      const subjectParam = provider.id === 'gmail' ? 'su' : 'subject';
      assert.equal(parsed.searchParams.get(subjectParam), args.subject);
      assert.equal(parsed.searchParams.get('body'), args.body);
    }
  }

  // Empty CC must be omitted cleanly
  const noCc = buildProviderUrl('gmail', { ...args, cc: [] });
  assert.equal(new URL(noCc.url).searchParams.has('cc'), false);
  const noCcMailto = buildProviderUrl('mailto', { ...args, cc: [] });
  assert.equal(noCcMailto.url.includes('cc='), false);
});

test('detectProviderHint never defaults generic desktop users to Gmail and respects coarse pointers', () => {
  assert.equal(detectProviderHint(''), null);
  assert.equal(detectProviderHint('person@custom-domain.org'), null);
  assert.equal(detectProviderHint('person@gmail.com', { isCoarsePointer: true }), null);
  assert.equal(detectProviderHint('person@gmail.com', { isCoarsePointer: false }), 'gmail');
  assert.equal(detectProviderHint('person@hotmail.com', { isCoarsePointer: false }), 'outlook');
  assert.equal(detectProviderHint('person@yahoo.com', { isCoarsePointer: false }), 'yahoo');
  assert.equal(detectProviderHint('person@icloud.com', { isCoarsePointer: false }), 'mailto');
});

test('Windows mailto length safeguard flags long drafts honestly without affecting webmail providers', () => {
  const longBody = 'Hi Senator,\n\n' + 'A'.repeat(2200);
  const winMailto = buildProviderUrl('mailto', {
    to: ['kavanagh@nysenate.gov'],
    subject: 'Test',
    body: longBody,
    isWindows: true
  });
  assert.equal(winMailto.truncatedOnWindows, true);
  assert.ok(winMailto.fullLength > SAFE_MAILTO_LENGTH);
  assert.ok(decodeURIComponent(winMailto.url).includes(PASTE_PLACEHOLDER));

  const macMailto = buildProviderUrl('mailto', {
    to: ['kavanagh@nysenate.gov'],
    subject: 'Test',
    body: longBody,
    isWindows: false
  });
  assert.equal(macMailto.truncatedOnWindows, false);

  const winGmail = buildProviderUrl('gmail', {
    to: ['kavanagh@nysenate.gov'],
    subject: 'Test',
    body: longBody,
    isWindows: true
  });
  assert.equal(winGmail.truncatedOnWindows, false);
});

test('Windows mailto fallback never splits emoji surrogate pairs and stays within SAFE_MAILTO_LENGTH', () => {
  const emojiGreeting = 'a' + '😀'.repeat(105);
  const emojiRes = buildProviderUrl('mailto', {
    to: ['kavanagh@nysenate.gov'],
    subject: 'Test',
    body: `${emojiGreeting}\n\n${'x'.repeat(1000)}`,
    isWindows: true
  });
  assert.equal(emojiRes.truncatedOnWindows, true);
  assert.ok(emojiRes.url.length <= SAFE_MAILTO_LENGTH, `emoji url length ${emojiRes.url.length} > ${SAFE_MAILTO_LENGTH}`);
  assert.ok(decodeURIComponent(emojiRes.url).includes(PASTE_PLACEHOLDER));

  const euroGreeting = '€'.repeat(200);
  const euroRes = buildProviderUrl('mailto', {
    to: ['kavanagh@nysenate.gov'],
    subject: 'Test',
    body: `${euroGreeting}\n\n${'x'.repeat(100)}`,
    isWindows: true
  });
  assert.equal(euroRes.truncatedOnWindows, true);
  assert.ok(euroRes.url.length <= SAFE_MAILTO_LENGTH, `euro url length ${euroRes.url.length} > ${SAFE_MAILTO_LENGTH}`);
  assert.ok(decodeURIComponent(euroRes.url).includes(PASTE_PLACEHOLDER));
});

test('formatRecipientsForCopy combines To and CC cleanly', () => {
  assert.equal(
    formatRecipientsForCopy({ to: ['a@ny.gov', 'b@ny.gov'], cc: ['c@ny.gov'] }),
    'a@ny.gov, b@ny.gov, c@ny.gov'
  );
});

/* 4. Shipped NY campaign presets check (public/ny/human-review-first/index.html) */
const nyHtml = read('public', 'ny', 'human-review-first', 'index.html');
const presetsMatch = nyHtml.match(/<script\s+type="application\/json"\s+id="letter-presets">([\s\S]*?)<\/script>/);

test('public/ny/human-review-first/index.html defines valid short and detailed letter presets', () => {
  assert.ok(presetsMatch, 'Missing <script type="application/json" id="letter-presets"> in NY campaign HTML');
  const presets = JSON.parse(presetsMatch[1]);
  assert.ok(presets.short && presets.detailed, 'Both short and detailed presets must be defined');

  for (const key of ['short', 'detailed']) {
    const p = presets[key];
    assert.ok(p.subject && p.openerWithLocation && p.openerWithoutLocation && p.middle && p.signoff, `Preset ${key} missing required fields`);
    // Settled statutory wording guardrail (29 C.F.R. § 1602.14 retention clause)
    assert.ok(p.middle.includes('unless another law requires a restricted copy to be kept'), `Preset ${key} must keep settled retention wording`);
  }

  // Short preset must not volunteer the signer for a 15-minute briefing
  assert.equal(/15 minutes/i.test(presets.short.middle), false, 'Short preset must omit 15-minute briefing request');
  // Detailed preset preserves the briefing offer
  assert.equal(/15 minutes/i.test(presets.detailed.middle), true, 'Detailed preset should keep 15-minute briefing request');
});

test('NY company list carries the email sentence for named companies and the one-way-link option', () => {
  const select = nyHtml.match(/<select id="company"[^>]*>/)?.[0] || '';
  const defaultLine = select.match(/data-letter-line="([^"]*)"/)?.[1] || '';
  assert.ok(defaultLine.includes('{{company}}'), '#company needs a data-letter-line with {{company}}');
  const linkOption = nyHtml.match(/<option value="hirevue_corporate"[^>]*>/)?.[0] || '';
  const linkLine = linkOption.match(/data-letter-line="([^"]*)"/)?.[1] || '';
  assert.ok(linkLine, 'The one-way video link option needs its own data-letter-line (its label is not a company name)');
  assert.equal(linkLine.includes('{{company}}'), false);
});

test('shipped NY short preset stays under Windows SAFE_MAILTO_LENGTH on both worst-case fixtures (with CC)', () => {
  assert.ok(presetsMatch, 'letter-presets script required');
  const presets = JSON.parse(presetsMatch[1]);

  // Fixture A: Conservative valid-address pair (60 chars) + longest NY member names + longest locality + long signer name
  const syntheticLongPlan = {
    regionAccepted: true,
    greeting: "Hi Senator Patricia Canzoneri-Fitzpatrick and Assemblymember Phara Souffrant Forrest's teams,"
  };
  const worstCaseShort = composeDraft({
    preset: presets.short,
    plan: syntheticLongPlan,
    locality: 'Mid-Hudson & Adirondacks, NY',
    regionLongName: 'New York State',
    postalName: 'ZIP',
    code: '12401',
    signerName: 'Alexandra Montgomery-Fitzgerald'
  });
  assert.equal(/[\[\]{}]/.test(worstCaseShort.body), false, 'Short draft contains unresolved bracket placeholder');

  const conservative60 = buildProviderUrl('mailto', {
    to: ['senatorjbailey@nysenate.gov', 'souffrantforrestp@nyassembly.gov'],
    cc: ['gonzalez@nysenate.gov'],
    subject: worstCaseShort.subject,
    body: worstCaseShort.body,
    isWindows: true
  });
  assert.equal(
    conservative60.truncatedOnWindows,
    false,
    `Short preset exceeded SAFE_MAILTO_LENGTH on 60-char fixture with CC: ${conservative60.fullLength} > ${SAFE_MAILTO_LENGTH}`
  );

  // Fixture B: Longest actually co-occurring valid pair at ZIP 11201 (55 chars)
  const plan11201 = resolveRecipientPlan({
    region: nyRegion,
    code: '11201',
    picks: { senate: '26', assembly: '57' },
    committees: nyCommittees,
    includeCommitteeCc: true
  });
  assert.deepEqual(plan11201.toEmails, ['gounardes@nysenate.gov', 'souffrantforrestp@nyassembly.gov']);
  const draft11201 = composeDraft({
    preset: presets.short,
    plan: plan11201,
    locality: nyRegion.localityFor('11201'),
    regionLongName: nyRegion.longName,
    postalName: nyRegion.postalName,
    code: '11201',
    signerName: 'Alexandra Montgomery-Fitzgerald'
  });
  const url11201 = buildProviderUrl('mailto', {
    to: plan11201.toEmails,
    cc: plan11201.ccEmails,
    subject: draft11201.subject,
    body: draft11201.body,
    isWindows: true
  });
  assert.equal(
    url11201.truncatedOnWindows,
    false,
    `Short preset exceeded SAFE_MAILTO_LENGTH on 11201 fixture: ${url11201.fullLength} > ${SAFE_MAILTO_LENGTH}`
  );

  // Detailed preset is expected to trigger Windows fallback honestly
  const detailedDraft = composeDraft({
    preset: presets.detailed,
    plan: plan11201,
    locality: nyRegion.localityFor('11201'),
    regionLongName: nyRegion.longName,
    postalName: nyRegion.postalName,
    code: '11201',
    signerName: 'Jane Doe'
  });
  assert.equal(/[\[\]{}]/.test(detailedDraft.body), false, 'Detailed draft contains unresolved bracket placeholder');
  const detailedWin = buildProviderUrl('mailto', {
    to: plan11201.toEmails,
    cc: plan11201.ccEmails,
    subject: detailedDraft.subject,
    body: detailedDraft.body,
    isWindows: true
  });
  assert.equal(detailedWin.truncatedOnWindows, true);
  assert.ok(detailedWin.fullLength > SAFE_MAILTO_LENGTH);
});

if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} email composer checks passed.`);
