/* Checks the Signal Review Desk (tools/manage-signals.mjs and tools/manage-signals.html): the
   local-only page where an organizer reviews the notes sent without a login from a brief page.

   Run from the project root, no install needed:
       node tests/test_signal_desk.mjs

   Four parts:
     1. The desk's own logic, which the module keeps free of the page, the network and storage:
        what the shared receipt checks find in a signal, what "Strip Contact Details" removes,
        the 12-month flags, the tally, the desk file and the receipt draft.
     2. The desk file: it holds holds, counts and stripped drafts only, round-trips, and a file
        of any other kind is refused.
     3. Rules of the house, read from the source: signal text reaches the page as text only,
        nothing is written back to Firestore, every id the module looks up exists in the page,
        and the page says what the module does (the delay, the shortcuts, where things live).
     4. The desk agrees with the rest of the repository: the collection name and limits in
        firebase/firestore.rules, the form's field names on the brief page, and the ignore list.

   Every person, company and address below is made up. */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const desk = await import(pathToFileURL(join(ROOT, 'tools', 'manage-signals.mjs')).href);
const source = read('tools', 'manage-signals.mjs');
const page = read('tools', 'manage-signals.html');

let passed = 0;
const failures = [];
const pendingTests = [];
function test(name, fn) {
  const fail = (err) => {
    failures.push(name);
    console.error(`FAIL: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`);
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      pendingTests.push(out.then(() => { passed += 1; }, fail));
    } else {
      passed += 1;
    }
  } catch (err) {
    fail(err);
  }
}

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-16T12:00:00Z');
const signal = (over = {}) => desk.normalizeSignal('Ab3dEf6hIj9kLm2nOp5q', {
  campaign: 'honest-pay-ranges',
  region: 'US-OH',
  kind: 'example',
  sourceUrl: 'https://jobs.example.org/posting/4821',
  note: 'The posting lists a range of $40,000 to $240,000 for one role.',
  createdAt: { seconds: Math.floor((NOW - 3 * DAY) / 1000) },
  ...over
});
const CONTEXT = {
  campaigns: new Map([['honest-pay-ranges', { title: 'Honest Pay Ranges' }], ['ghost-jobs', { title: 'Ghost Jobs' }]]),
  regions: new Map([['US-OH', 'Ohio'], ['US-CA', 'California']])
};

/* ---------------------------------- 1. Desk logic ---------------------------------- */

test('the module loads in Node without a page and does not start the desk', () => {
  assert.equal(typeof document, 'undefined');
  for (const name of ['normalizeSignal', 'findSignalMatches', 'stripSignal', 'highlightSegments', 'retentionState',
    'classifySignal', 'tallyRows', 'bumpTally', 'buildDeskFile', 'parseDeskFile', 'buildReceiptDraft', 'exportFileName']) {
    assert.equal(typeof desk[name], 'function', `missing export ${name}`);
  }
});

test('normalizeSignal keeps the six fields as capped text and nothing else', () => {
  const made = desk.normalizeSignal('x'.repeat(200), {
    campaign: 'c'.repeat(200), region: 'US-OH-EXTRA-LONG', kind: 'k'.repeat(99), sourceUrl: 'u'.repeat(900),
    note: 'n'.repeat(900), createdAt: { seconds: 1_800_000_000 }, name: 'Avery Example', email: 'avery@example.org'
  });
  assert.deepEqual(Object.keys(made).sort(), ['campaign', 'createdMs', 'id', 'kind', 'note', 'region', 'sourceUrl']);
  assert.equal(made.id.length, 64);
  assert.equal(made.campaign.length, 64);
  assert.equal(made.sourceUrl.length, 500);
  assert.equal(made.note.length, 500);
  assert.equal(made.createdMs, 1_800_000_000_000);
  assert.ok(!JSON.stringify(made).includes('avery'));
});

test('normalizeSignal turns a missing or non-text field into empty text and a missing date into null', () => {
  const made = desk.normalizeSignal('abc', { campaign: 7, region: null, kind: {}, sourceUrl: ['x'], note: undefined });
  assert.deepEqual(made, { id: 'abc', campaign: '', region: '', kind: '', sourceUrl: '', note: '', createdMs: null });
  assert.deepEqual(desk.normalizeSignal('abc', undefined).note, '');
});

test('createdMs reads a Firestore timestamp, a seconds object, an ISO string and a number', () => {
  assert.equal(desk.createdMs({ toDate: () => new Date(NOW) }), NOW);
  assert.equal(desk.createdMs({ seconds: 10 }), 10_000);
  assert.equal(desk.createdMs('2026-12-16T12:00:00Z'), NOW);
  assert.equal(desk.createdMs(NOW), NOW);
  for (const bad of [null, undefined, 'not a date', {}, NaN]) assert.equal(desk.createdMs(bad), null);
});

test('retention: fine before day 335, nearing from day 335, past from day 365, unknown without a date', () => {
  const aged = (days) => desk.retentionState(signal({ createdAt: NOW - days * DAY }), NOW);
  assert.equal(desk.RETENTION_MAX_DAYS, 365);
  assert.deepEqual(aged(0), { state: 'ok', ageDays: 0, daysLeft: 365 });
  assert.equal(aged(334).state, 'ok');
  assert.deepEqual(aged(335), { state: 'nearing', ageDays: 335, daysLeft: 30 });
  assert.deepEqual(aged(364), { state: 'nearing', ageDays: 364, daysLeft: 1 });
  assert.deepEqual(aged(365), { state: 'past', ageDays: 365, daysLeft: 0 });
  assert.equal(aged(900).state, 'past');
  assert.deepEqual(desk.retentionState(signal({ createdAt: null }), NOW), { state: 'unknown', ageDays: null, daysLeft: null });
});

test('a clean signal is not flagged', () => {
  const found = desk.findSignalMatches(signal());
  assert.deepEqual(found, { flags: [], matches: [], personal: false });
});

test('the desk flags what the shared receipt checks flag, including their example.org exemption', () => {
  // public/receipt-checks.js lets example.org addresses through so documentation can show one.
  assert.equal(desk.findSignalMatches(signal({ note: 'organizer@example.org' })).personal, false);
  assert.equal(desk.findSignalMatches(signal({ note: 'organizer@mail.example' })).personal, true);
});

test('contact details in the note are flagged as personal, with the exact text to highlight', () => {
  const found = desk.findSignalMatches(signal({
    note: 'Ask Jordan at jordan.reyes@mail.example or (555) 010-0142. Profile: linkedin.com/in/jordan-reyes-example'
  }));
  assert.equal(found.personal, true);
  assert.deepEqual(found.flags.map((flag) => flag.code), ['email', 'phone', 'profile']);
  assert.ok(found.matches.includes('jordan.reyes@mail.example'));
  assert.ok(found.matches.some((piece) => piece.includes('555')));
  assert.ok(found.matches.some((piece) => piece.includes('linkedin.com/in/jordan-reyes-example')));
});

test('a personal profile link in the link field is flagged, a company page is not', () => {
  assert.equal(desk.findSignalMatches(signal({ sourceUrl: 'https://www.linkedin.com/in/jordan-reyes-example', note: '' })).personal, true);
  assert.equal(desk.findSignalMatches(signal({ sourceUrl: 'https://www.linkedin.com/company/example-employer', note: '' })).personal, false);
});

test('a shortened link, an http:// link and markup are flagged but are not personal', () => {
  const found = desk.findSignalMatches(signal({
    sourceUrl: 'https://bit.ly/3example', note: 'See http://jobs.example.org/old and <b>this</b>.'
  }));
  assert.equal(found.personal, false);
  assert.deepEqual(found.flags.map((flag) => flag.code), ['shortener', 'http-only', 'markup']);
});

test('flag labels count what was found, in the singular and the plural', () => {
  const one = desk.findSignalMatches(signal({ note: 'a@mail.example' }));
  const two = desk.findSignalMatches(signal({ note: 'a@mail.example and b@mail.example' }));
  assert.equal(one.flags[0].label, '1 email address');
  assert.equal(two.flags[0].label, '2 email addresses');
});

test('highlightSegments puts the original text back together and marks only what was found', () => {
  const note = 'Write to pat@mail.example, then call 555-010-0199. Again: pat@mail.example';
  const found = desk.findSignalMatches(signal({ note, sourceUrl: '' }));
  const segments = desk.highlightSegments(note, found.matches);
  assert.equal(segments.map((segment) => segment.text).join(''), note);
  const marked = segments.filter((segment) => segment.match).map((segment) => segment.text);
  assert.equal(marked.filter((piece) => piece === 'pat@mail.example').length, 2);
  assert.ok(marked.some((piece) => piece.includes('555')));
  assert.ok(segments.some((segment) => !segment.match));
});

test('highlightSegments merges overlapping finds and copes with nothing to mark', () => {
  assert.deepEqual(desk.highlightSegments('abcdef', ['abc', 'bcd']), [{ text: 'abcd', match: true }, { text: 'ef', match: false }]);
  assert.deepEqual(desk.highlightSegments('abcdef', []), [{ text: 'abcdef', match: false }]);
  assert.deepEqual(desk.highlightSegments('abcdef', ['', null, 'zz']), [{ text: 'abcdef', match: false }]);
  assert.deepEqual(desk.highlightSegments('', ['a']), []);
  assert.deepEqual(desk.highlightSegments(undefined, ['a']), []);
});

test('stripping removes every contact detail the checks can find, and leaves the rest of the note', () => {
  const dirty = signal({
    note: 'Recruiter Jordan (jordan.reyes@mail.example, 555-010-0142, https://www.linkedin.com/in/jordan-reyes-example) said the range was a placeholder.'
  });
  const stripped = desk.stripSignal(dirty);
  for (const gone of ['jordan.reyes@mail.example', '555-010-0142', 'linkedin.com/in/']) {
    assert.ok(!stripped.note.includes(gone), `still contains ${gone}`);
  }
  assert.ok(stripped.note.includes('said the range was a placeholder'));
  assert.equal(stripped.sourceUrl, dirty.sourceUrl);
  assert.equal(stripped.linkDropped, false);
  assert.equal(desk.findSignalMatches({ ...dirty, ...stripped }).personal, false);
  assert.equal(dirty.note.includes('jordan.reyes@mail.example'), true, 'the fetched signal itself is not changed');
});

test('stripping drops a link that is a personal profile or carries a contact detail, and keeps a clean one', () => {
  const profile = desk.stripSignal(signal({ sourceUrl: 'https://www.linkedin.com/in/jordan-reyes-example' }));
  assert.deepEqual([profile.sourceUrl, profile.linkDropped], ['', true]);
  const emailed = desk.stripSignal(signal({ sourceUrl: 'https://jobs.example.org/apply?contact=pat@mail.example' }));
  assert.deepEqual([emailed.sourceUrl, emailed.linkDropped], ['', true]);
  const clean = desk.stripSignal(signal());
  assert.deepEqual([clean.sourceUrl, clean.linkDropped], ['https://jobs.example.org/posting/4821', false]);
  const none = desk.stripSignal(signal({ sourceUrl: '' }));
  assert.deepEqual([none.sourceUrl, none.linkDropped], ['', false]);
});

test('stripping twice changes nothing more', () => {
  const dirty = signal({ note: 'pat@mail.example / 555-010-0199 / linkedin.com/in/pat-example' });
  const once = desk.stripSignal(dirty);
  const twice = desk.stripSignal({ ...dirty, ...once });
  assert.equal(twice.note, once.note);
});

test('a brief, state or kind this checkout does not know is called out; an empty list calls nothing unknown', () => {
  assert.deepEqual(desk.classifySignal(signal(), CONTEXT), { unknownCampaign: false, unknownRegion: false, unknownKind: false });
  assert.equal(desk.classifySignal(signal({ campaign: 'made-up-brief' }), CONTEXT).unknownCampaign, true);
  assert.equal(desk.classifySignal(signal({ region: 'US-ZZ' }), CONTEXT).unknownRegion, true);
  assert.equal(desk.classifySignal(signal({ kind: 'other' }), CONTEXT).unknownKind, true);
  assert.deepEqual(desk.classifySignal(signal({ campaign: 'made-up-brief', region: 'US-ZZ' })),
    { unknownCampaign: false, unknownRegion: false, unknownKind: false });
});

test('the tally counts by state and brief, and pull leaves rejected signals out', () => {
  const state = desk.emptyDeskState();
  desk.bumpTally(state.tally, 'US-OH', 'honest-pay-ranges', 'promoted');
  desk.bumpTally(state.tally, 'US-OH', 'honest-pay-ranges', 'promoted');
  desk.bumpTally(state.tally, 'US-OH', 'honest-pay-ranges', 'rejected');
  desk.bumpTally(state.tally, 'US-OH', 'honest-pay-ranges', 'agedOut');
  desk.bumpTally(state.tally, 'US-CA', 'ghost-jobs', 'rejected');
  state.holds.aaaa = { campaign: 'honest-pay-ranges', region: 'US-OH', heldAt: '2026-12-01T00:00:00.000Z' };
  state.holds.bbbb = { campaign: 'ghost-jobs', region: 'US-TX', heldAt: '2026-12-02T00:00:00.000Z' };
  assert.deepEqual(desk.tallyRows(state), [
    { region: 'US-CA', campaign: 'ghost-jobs', held: 0, promoted: 0, rejected: 1, agedOut: 0, pull: 0 },
    { region: 'US-OH', campaign: 'honest-pay-ranges', held: 1, promoted: 2, rejected: 1, agedOut: 1, pull: 4 },
    { region: 'US-TX', campaign: 'ghost-jobs', held: 1, promoted: 0, rejected: 0, agedOut: 0, pull: 1 }
  ]);
  assert.deepEqual(desk.tallyRows(desk.emptyDeskState()), []);
});

test('the tally refuses a count it does not keep and never goes below zero', () => {
  const state = desk.emptyDeskState();
  assert.throws(() => desk.bumpTally(state.tally, 'US-OH', 'ghost-jobs', 'tallied'), /Unknown tally count/);
  desk.bumpTally(state.tally, 'US-OH', 'ghost-jobs', 'promoted', -3);
  assert.equal(state.tally['US-OH|ghost-jobs'].promoted, 0);
});

/* ---------------------------------- 2. The desk file ---------------------------------- */

function filledDeskState() {
  const state = desk.emptyDeskState();
  state.holds.Hold00000000000000a1 = { campaign: 'ghost-jobs', region: 'US-TX', heldAt: '2026-12-02T10:00:00.000Z' };
  desk.bumpTally(state.tally, 'US-OH', 'honest-pay-ranges', 'promoted');
  desk.bumpTally(state.tally, 'US-CA', 'ghost-jobs', 'rejected');
  state.drafts.push({
    id: 'Draft0000000000000b2', campaign: 'honest-pay-ranges', region: 'US-OH', kind: 'example',
    sourceUrl: 'https://jobs.example.org/posting/4821', note: 'Range of $40,000 to $240,000.', promotedAt: '2026-12-10T09:30:00.000Z'
  });
  return state;
}

test('the desk file is named for the ignore list and dated', () => {
  assert.equal(desk.exportFileName(new Date('2026-12-16T23:59:00Z')), 'draft-signals-desk-2026-12-16.json');
});

test('the desk file round-trips through JSON', () => {
  const state = filledDeskState();
  const file = desk.buildDeskFile(state, new Date(NOW));
  assert.equal(file.kind, 'draft-signals-desk');
  assert.equal(file.version, 1);
  assert.equal(file.savedAt, '2026-12-16T12:00:00.000Z');
  assert.deepEqual(desk.parseDeskFile(JSON.parse(JSON.stringify(file))), state);
  assert.deepEqual(desk.parseDeskFile(desk.buildDeskFile(desk.emptyDeskState())), desk.emptyDeskState());
});

test('the desk file holds holds, counts and stripped drafts, and no other field', () => {
  const file = desk.buildDeskFile(filledDeskState(), new Date(NOW));
  assert.deepEqual(Object.keys(file), ['kind', 'version', 'savedAt', 'about', 'holds', 'tally', 'drafts']);
  assert.deepEqual(Object.keys(file.holds[0]), ['id', 'campaign', 'region', 'heldAt']);
  assert.deepEqual(Object.keys(file.tally[0]), ['region', 'campaign', 'promoted', 'rejected', 'agedOut']);
  assert.deepEqual(Object.keys(file.drafts[0]), ['id', 'campaign', 'region', 'kind', 'sourceUrl', 'note', 'promotedAt']);
  assert.match(file.about, /\.local\/exports\//);
  assert.match(file.about, /[Nn]ever commit/);
});

test('a hold in the desk file carries no link and no note', () => {
  const state = desk.emptyDeskState();
  state.holds.Hold00000000000000a1 = {
    campaign: 'ghost-jobs', region: 'US-TX', heldAt: '2026-12-02T10:00:00.000Z',
    note: 'pat@mail.example', sourceUrl: 'https://jobs.example.org/x'
  };
  const text = JSON.stringify(desk.buildDeskFile(state));
  assert.ok(!text.includes('pat@mail.example'));
  assert.ok(!text.includes('jobs.example.org'));
});

test('a file of any other kind is refused whole, in plain words', () => {
  const good = () => JSON.parse(JSON.stringify(desk.buildDeskFile(filledDeskState(), new Date(NOW))));
  const refuseValue = (value, pattern) => {
    assert.throws(() => desk.parseDeskFile(value), (err) => {
      assert.match(err.message, /^Not a Signal Review Desk file: /);
      assert.match(err.message, pattern);
      return true;
    }, `expected a refusal matching ${pattern}`);
  };
  const refuse = (change, pattern) => {
    const file = good();
    change(file);
    refuseValue(file, pattern);
  };
  for (const notAFile of [null, undefined, [], 'text', 7, [{ name: 'Avery Example', email: 'avery@example.org', region: 'US-OH' }]]) {
    refuseValue(notAFile, /not a JSON object/);
  }
  refuseValue({ exportedAt: '2026-12-01', volunteers: [{ name: 'Avery Example', email: 'avery@example.org' }] }, /"kind"/);
  refuse((f) => { f.kind = 'volunteers'; }, /"kind"/);
  refuse((f) => { f.version = 2; }, /version/);
  refuse((f) => { delete f.holds; }, /"holds" is not a list/);
  refuse((f) => { f.tally = {}; }, /"tally" is not a list/);
  refuse((f) => { f.drafts = Array.from({ length: 5001 }, () => f.drafts[0]); }, /more than 5000/);
  refuse((f) => { f.holds[0].id = '../../etc'; }, /signal ID/);
  refuse((f) => { f.holds[0].campaign = 'Ghost Jobs'; }, /valid brief/);
  refuse((f) => { f.holds[0].region = 'Texas'; }, /state code/);
  refuse((f) => { f.holds[0].heldAt = 'yesterday'; }, /valid date/);
  refuse((f) => { f.tally[0].promoted = -1; }, /"promoted" count/);
  refuse((f) => { f.tally[0].rejected = 1.5; }, /"rejected" count/);
  refuse((f) => { f.tally[0].agedOut = '3'; }, /"agedOut" count/);
  refuse((f) => { f.tally.push({ ...f.tally[0] }); }, /twice/);
  refuse((f) => { f.drafts[0].kind = 'other'; }, /valid kind/);
  refuse((f) => { f.drafts[0].sourceUrl = 'javascript:alert(1)'; }, /invalid link/);
  refuse((f) => { f.drafts[0].sourceUrl = 'http://jobs.example.org/a'; }, /invalid link/);
  refuse((f) => { f.drafts[0].note = 'n'.repeat(501); }, /invalid note/);
  refuse((f) => { f.drafts[0].promotedAt = 12; }, /valid date/);
  refuse((f) => { f.drafts[0] = null; }, /not an object/);
});

test('loading a desk file drops any field it does not keep', () => {
  const file = JSON.parse(JSON.stringify(desk.buildDeskFile(filledDeskState(), new Date(NOW))));
  file.holds[0].email = 'avery@example.org';
  file.drafts[0].senderName = 'Avery Example';
  file.extra = { anything: true };
  const loaded = desk.parseDeskFile(file);
  assert.ok(!JSON.stringify(loaded).includes('avery'));
  assert.ok(!JSON.stringify(loaded).includes('Avery'));
});

/* ---------------------------------- Receipt draft ---------------------------------- */

const FORM = 'https://github.com/example-org/campaigns/issues/new?template=01-share-receipt.yml';
const draft = (over = {}) => ({
  id: 'Draft0000000000000b2', campaign: 'honest-pay-ranges', region: 'US-OH', kind: 'example',
  sourceUrl: 'https://jobs.example.org/posting/4821?ref=a%20b', note: 'Range of $40,000 to $240,000.',
  promotedAt: '2026-12-10T09:30:00.000Z', ...over
});

test('the receipt link prefills the brief, the state and the source link, and nothing else', () => {
  const built = desk.buildReceiptDraft(draft(), { campaignTitle: 'Honest Pay Ranges', regionName: 'Ohio', shareReceiptUrl: FORM });
  const url = new URL(built.issueUrl);
  assert.equal(url.origin + url.pathname, 'https://github.com/example-org/campaigns/issues/new');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['campaign', 'jurisdiction', 'source_url', 'template']);
  assert.equal(url.searchParams.get('template'), '01-share-receipt.yml');
  assert.equal(url.searchParams.get('campaign'), 'Honest Pay Ranges');
  assert.equal(url.searchParams.get('jurisdiction'), 'Ohio');
  assert.equal(url.searchParams.get('source_url'), 'https://jobs.example.org/posting/4821?ref=a%20b');
  assert.deepEqual([built.filled, built.total], [3, 5]);
});

test('the note never goes into the receipt link, only into the text kept on this computer', () => {
  const built = desk.buildReceiptDraft(draft({ note: 'A very particular stripped note' }),
    { campaignTitle: 'Honest Pay Ranges', regionName: 'Ohio', shareReceiptUrl: FORM });
  assert.ok(!decodeURIComponent(built.issueUrl).includes('particular'));
  assert.match(built.text, /Stripped note: A very particular stripped note/);
  assert.match(built.text, /stays on this computer, not sent to GitHub/);
  assert.match(built.text, /No individual is named/);
});

test('a draft without a link says so, and leaves the source field for the reviewer', () => {
  const built = desk.buildReceiptDraft(draft({ sourceUrl: '' }), { campaignTitle: 'Honest Pay Ranges', regionName: 'Ohio', shareReceiptUrl: FORM });
  assert.equal(new URL(built.issueUrl).searchParams.has('source_url'), false);
  assert.equal(built.filled, 2);
  assert.match(built.text, /this signal has none/);
  assert.match(built.text, /Company or hiring platform name/);
  assert.match(built.text, /exact wording/);
});

test('an unsafe link or form address is never turned into a link', () => {
  const badLink = desk.buildReceiptDraft(draft({ sourceUrl: 'javascript:alert(1)' }), { campaignTitle: 'Honest Pay Ranges', regionName: 'Ohio', shareReceiptUrl: FORM });
  assert.equal(new URL(badLink.issueUrl).searchParams.has('source_url'), false);
  for (const form of ['', 'javascript:alert(1)', 'http://github.com/example-org/campaigns/issues/new', undefined]) {
    assert.equal(desk.buildReceiptDraft(draft(), { campaignTitle: 'Honest Pay Ranges', regionName: 'Ohio', shareReceiptUrl: form }).issueUrl, '');
  }
});

test('a draft whose brief or state could not be looked up fills in less and says what is missing', () => {
  const built = desk.buildReceiptDraft(draft(), { shareReceiptUrl: FORM });
  assert.deepEqual([...new URL(built.issueUrl).searchParams.keys()].sort(), ['source_url', 'template']);
  assert.equal(built.filled, 1);
  assert.match(built.text, /could not look up the brief's title/);
  assert.match(built.text, /could not look up the state's name/);
});

/* ---------------------------------- 3. Rules of the house ---------------------------------- */

const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('signal text reaches the page as text only', () => {
  for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'DOMParser', 'eval(', 'new Function']) {
    assert.ok(!code.includes(banned), `tools/manage-signals.mjs uses ${banned}`);
  }
});

test('the desk reads and deletes signals and never writes one', () => {
  for (const banned of ['setDoc', 'addDoc', 'updateDoc', 'writeBatch', 'runTransaction', 'uploadBytes', 'firebase-storage']) {
    assert.ok(!code.includes(banned), `tools/manage-signals.mjs uses ${banned}`);
  }
  assert.ok(code.includes('deleteDoc'));
  assert.ok(code.includes('getDocs'));
});

test('the desk keeps signals, holds, counts and drafts out of browser storage', () => {
  assert.ok(!code.includes('localStorage'), 'the desk must not use localStorage');
  assert.ok(!code.includes('indexedDB'), 'the desk must not use indexedDB');
  const stored = [...code.matchAll(/sessionStorage\.(?:setItem|getItem|removeItem)\(([^,)]+)/g)].map((m) => m[1].trim());
  assert.ok(stored.length > 0);
  assert.deepEqual([...new Set(stored)], ['SESSION_CONFIG_KEY'], 'sessionStorage may hold the Firebase web config only');
});

test('the desk asks Firestore for a bounded page, oldest first', () => {
  assert.match(code, /orderBy\('createdAt', 'asc'\)/);
  assert.match(code, /fns\.limit\(FETCH_PAGE_SIZE\)/);
  assert.ok(desk.FETCH_PAGE_SIZE > 0 && desk.FETCH_PAGE_SIZE <= 500);
});

test('the desk never fetches a link a stranger sent', () => {
  const fetched = [...code.matchAll(/fetchSameOriginJson\(([^)]*)\)/g)].map((m) => m[1].trim()).filter((arg) => arg !== 'path');
  assert.deepEqual(fetched.sort(), ["'../firebase/brief-intake.json'", "'../public/catalog.json'", "'../public/coverage.json'"]);
  assert.equal([...code.matchAll(/\bfetch\(/g)].length, 1, 'one fetch call, inside fetchSameOriginJson');
  assert.match(code, /url\.origin !== location\.origin/);
});

test('a link is opened only as a checked https:// address, in a new tab, without a referrer', () => {
  assert.match(code, /href: safeLink, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer'/);
  assert.match(code, /const safeLink = safeHttpsUrl\(copy\.sourceUrl\)/);
});

test('every id the module looks up exists once in the page', () => {
  const ids = new Set([...source.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]));
  ids.delete('strip-btn');
  ids.delete('confirm-read-checkbox'); // both built by the module for the signal on show
  assert.ok(ids.size > 30, `expected the module to look up many ids, found ${ids.size}`);
  const missing = [...ids].filter((id) => (page.match(new RegExp(`\\bid="${id}"`, 'g')) || []).length !== 1);
  assert.deepEqual(missing, []);
});

test('the page loads the module as its only script, with no inline script or style', () => {
  const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.match(scripts[0][1], /type="module" src="\.\/manage-signals\.mjs"/);
  assert.equal(scripts[0][2].trim(), '');
  assert.ok(!/\sstyle\s*=/.test(page));
  assert.ok(!/\son[a-z]+\s*=/.test(page), 'no inline event handler');
});

test('the page says a delete cannot be undone, how long the delay is, and that work stays on this computer', () => {
  const words = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(words, /A Firestore delete cannot be taken back\./);
  assert.ok(words.includes(`wait ${desk.DELETE_DELAY_SECONDS} seconds before the delete is sent`));
  assert.match(words, /Undo cancels it in that time/);
  assert.match(words, /Holds, counts and drafts stay on this computer\./);
  assert.match(words, /\.local\/exports\//);
  assert.match(words, /Internal prioritization only\. Never public\./);
  assert.ok(words.includes(`Fetch the Next ${desk.FETCH_PAGE_SIZE}`));
  assert.ok(desk.DELETE_DELAY_SECONDS >= 5 && desk.DELETE_DELAY_SECONDS <= 30);
});

test('the four large buttons exist, start disabled, and carry the shortcut letters P, H, Z and D', () => {
  for (const [id, letter] of [['btn-promote', 'P'], ['btn-hold', 'H'], ['btn-undo', 'Z'], ['btn-delete', 'D']]) {
    const found = page.match(new RegExp(`<button type="button" id="${id}" class="[^"]+" disabled>[^<]+<kbd class="key-hint" hidden>${letter}</kbd></button>`));
    assert.ok(found, `button #${id} with shortcut ${letter}`);
  }
});

test('single-key shortcuts are off until switched on and ignore modifiers and held keys', () => {
  assert.match(page, /<input type="checkbox" id="shortcuts-toggle">/);
  assert.match(code, /shortcutsOn: false/);
  assert.match(code, /if \(!state\.shortcutsOn \|\| event\.repeat\) return;/);
  assert.match(code, /if \(event\.metaKey \|\| event\.ctrlKey \|\| event\.altKey \|\| event\.shiftKey\) return;/);
  assert.match(code, /if \(!shortcutAllowedHere\(\)\) return;/);
});

test('Promote needs the strip step and the reviewer\'s confirmation', () => {
  assert.match(code, /Boolean\(signal\.stripped\) && signal\.confirmed === true/);
  assert.match(code, /els\.promoteBtn\.disabled = sending \|\| !canPromote\(signal\);/);
  assert.match(code, /if \(action === 'promote' && !canPromote\(signal\)\)/);
  assert.match(code, /signal\.confirmed = false;/);
});

test('counts and drafts are recorded only after Firestore has confirmed the delete', () => {
  const body = code.slice(code.indexOf('async function sendPending()'), code.indexOf('async function flushPending()'));
  const deleted = body.indexOf('await fns.deleteDoc(');
  assert.ok(deleted > 0);
  for (const later of ["bumpTally(state.desk.tally, signal.region, signal.campaign, 'promoted')", 'state.desk.drafts.unshift(', 'delete state.desk.holds[signal.id]']) {
    assert.ok(body.indexOf(later) > deleted, `${later} must come after the delete`);
  }
  assert.match(body, /catch \(err\) \{\s*if \(state\.pending === pending\) restorePending\(\);/);
});

test('the page is not under public/ and is linked from the organizer hub', () => {
  const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'public'], { cwd: ROOT, encoding: 'utf8' });
  assert.ok(!/manage-signals/.test(tracked));
  assert.match(read('tools', 'index.html'), /href="\.\/manage-signals\.html">Open Signals Desk<\/a>/);
});

/* ---------------------------------- 4. In step with the repository ---------------------------------- */

const rules = read('firebase', 'firestore.rules');
const dossier = read('public', 'dossier.js');

test('the desk reads the collection the rules and the brief page write', () => {
  assert.equal(desk.SIGNAL_COLLECTION, 'draftSignals');
  assert.match(rules, /match \/draftSignals\/\{signalId\}/);
  assert.match(dossier, /SIGNAL_COLLECTION = 'draftSignals'/);
});

test('the rules let an organizer read and delete a signal, and no one change one', () => {
  const block = rules.slice(rules.indexOf('match /draftSignals/{signalId}'));
  const end = block.indexOf('\n    }');
  const body = block.slice(0, end);
  assert.match(body, /allow read: if isAdmin\(\);/);
  assert.match(body, /allow delete: if isAdmin\(\);/);
  assert.match(body, /allow update: if false;/);
});

test('the desk caps the link and the note where the rules do', () => {
  assert.match(rules, /isEmptyOrHttpsUrl\(data, 'sourceUrl', 500\)/);
  assert.match(rules, /validTrimmedStringLength\(data, 'note', 0, 500\)/);
  const made = desk.normalizeSignal('abc', { sourceUrl: 'u'.repeat(501), note: 'n'.repeat(501) });
  assert.deepEqual([made.sourceUrl.length, made.note.length], [500, 500]);
});

test('the desk prefills the receipt form with the field names the brief page uses', () => {
  for (const field of ['campaign', 'jurisdiction']) {
    assert.ok(dossier.includes(`url.searchParams.set('${field}'`), `public/dossier.js sets ${field}`);
    assert.ok(source.includes(`url.searchParams.set('${field}'`), `the desk sets ${field}`);
  }
  assert.ok(source.includes("url.searchParams.set('source_url'"));
});

test('the desk file name is on the ignore list and in the hygiene check', () => {
  assert.match(read('.gitignore'), /^draft-signals-desk-\*\.json$/m);
  assert.match(read('tests', 'test_repo_hygiene.mjs'), /draft-signals-desk-/);
  assert.match(desk.exportFileName(), /^draft-signals-desk-\d{4}-\d{2}-\d{2}\.json$/);
});

test('delete coordinator serializes in-flight deletes and cancels stale post-delete mutations on sign-out', async () => {
  assert.equal(typeof desk.createDeleteCoordinator, 'function');
  const queue = desk.createDeleteCoordinator();
  let resolveDelete;
  const events = [];
  const mutState = { promoted: 0 };

  const first = queue.run(async (isStale) => {
    events.push('delete:start');
    await new Promise((resolve) => { resolveDelete = resolve; });
    events.push('delete:resolved');
    if (isStale()) return;
    mutState.promoted += 1;
    events.push('state:mutated');
  });

  // Wait for first task to begin running
  await Promise.resolve();
  assert.ok(queue.inFlight);

  let flushedAfterDelete = false;
  let followUpRan = false;
  const flushing = queue.flush(async () => {
    flushedAfterDelete = events.includes('delete:resolved');
    followUpRan = true;
  });

  assert.equal(followUpRan, false, 'flush must await in-flight delete before continuing');
  queue.invalidate(); // simulates clearSignals() on sign-out or project switch
  resolveDelete();
  await Promise.all([first, flushing]);

  assert.equal(flushedAfterDelete, true);
  assert.equal(followUpRan, true);
  assert.equal(mutState.promoted, 0, 'stale delete completion must not mutate desk state after sign-out');
  assert.equal(queue.inFlight, null);
});

test('sendPending disables action buttons while sending and clearSignals invalidates session generation', () => {
  assert.match(code, /function clearSignals\(\) \{[^}]*deleteQueue\.invalidate\(\);/);
  assert.match(code, /const sending = Boolean\(state\.pending\?\.sending\);/);
  assert.match(code, /els\.promoteBtn\.disabled = sending \|\| !canPromote\(signal\);/);
  assert.match(code, /els\.holdBtn\.disabled = sending \|\|/);
  assert.match(code, /els\.deleteBtn\.disabled = sending \|\|/);
  assert.match(code, /async function fetchSignals\(\{ more = false \} = \{\}\) \{[\s\S]*?const gen = deleteQueue\.gen;[\s\S]*?await flushPending\(\);[\s\S]*?if \(deleteQueue\.gen !== gen \|\| !isAdmin\(\)\) return;/);
  assert.match(code, /if \(state\.firebase\) clearSignals\(\);/);
  assert.match(code, /p: \(\) => !els\.promoteBtn\.disabled && scheduleDelete\(current\(\), 'promote'\)/);
});

await Promise.all(pendingTests);

if (failures.length) {
  console.error(`\n${failures.length} signal desk test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} signal desk tests passed.`);
