// Tests firebase/firestore.rules against the local Firestore emulator. Most cases act as an
// unauthenticated public visitor; the draftSignals cases also act as a signed-in organizer with
// and without the admin claim. It never talks to a real Firebase project.
//
// Run from the project root before every rules deploy (needs Node 20+, JDK 21+, and the Firebase CLI):
//
//   npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
//
// Exit code is 0 when every case passes and 1 otherwise. When firestore.rules gains or loses
// a field or an allowed value, add or change a case here in the same edit.

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-hrf-ny';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const DB = `projects/${PROJECT}/databases/(default)`;
const BASE = `http://${HOST}/v1/${DB}/documents`;

const str = (v) => ({ stringValue: v });
let seq = 0;
const newId = () => `test${String(++seq).padStart(16, '0')}`;

// Creates /submissions/{id} the way public/app.js does: client fields plus a server timestamp.
async function create(fields, id = newId(), options = {}) {
  return createInCollection('submissions', fields, id, options);
}

async function createVolunteer(fields, id = newId(), options = {}) {
  return createInCollection('volunteers', fields, id, options);
}

// serverTime: false leaves createdAt to the caller, to prove the rules refuse a client's own clock.
async function createInCollection(collectionName, fields, id = newId(), { headers = {}, serverTime = true } = {}) {
  const write = {
    update: { name: `${DB}/documents/${collectionName}/${id}`, fields },
    currentDocument: { exists: false }
  };
  if (serverTime) write.updateTransforms = [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }];
  const res = await fetch(`${BASE}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ writes: [write] })
  });
  return { status: res.status, id };
}

// Creates /draftSignals/{id} the way public/dossier.js does: six fields, createdAt from the server,
// and an ID shaped like the ones Firestore generates (newId() returns 20 letters and digits).
async function createSignal(fields, options) {
  return createInCollection('draftSignals', fields, newId(), options);
}

const signalWithLink = (link, options) => createSignal({ ...signalBase, sourceUrl: str(link) }, options);

// The emulator accepts an unsigned token, so a case can act as a signed-in user with any claims.
// A real project never does: there the admin claim comes from scripts/set_admin_claim.mjs.
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function signedInAs(uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    iat: now,
    exp: now + 3600,
    auth_time: now,
    sub: uid,
    user_id: uid,
    firebase: { sign_in_provider: 'custom', identities: {} },
    ...claims
  };
  return { Authorization: `Bearer ${b64url({ alg: 'none', type: 'JWT' })}.${b64url(payload)}.` };
}
const ADMIN = signedInAs('test-organizer', { admin: true });
const NOT_ADMIN = signedInAs('test-visitor');
const ADMIN_CLAIM_AS_TEXT = signedInAs('test-visitor-2', { admin: 'true' });

// Every signature is filed under a region and a campaign, which the page declares in its
// <meta name="region"> and <meta name="campaign"> tags. Keep in step with firestore.rules.
const REGION = 'US-NY';
const CAMPAIGN = 'video-gates';
const FOLDER = `evidence/${REGION}/${CAMPAIGN}`;
const FILE = '10001_0123456789abcdef0123456789abcdef.png';

const tags = { region: str(REGION), campaign: str(CAMPAIGN) };
const base = { ...tags, zipCode: str('10001'), signerName: str('Test Signer') };
const without = (field) => Object.fromEntries(Object.entries(base).filter(([key]) => key !== field));

// Keep in step with the #company <select> in public/ny/human-review-first/index.html.
const FORM_COMPANY_VALUES = ['', 'mercor', 'alignerr', 'outlier_scale', 'micro1', 'hirevue_corporate', 'other'];

const volunteerBase = {
  country: str('US'),
  region: str('US-CA'),
  volunteerName: str('Test Volunteer'),
  volunteerEmail: str('volunteer@example.org'),
  role: str('state_lead')
};
const volunteerWithout = (field) => Object.fromEntries(Object.entries(volunteerBase).filter(([key]) => key !== field));
const VOLUNTEER_ROLES = ['state_lead', 'research', 'tech', 'general_volunteer'];
const VOLUNTEER_AVAILABILITY = ['', '2_4h', '5_8h', '8_plus_h', 'flexible'];

// A brief-page signal. Keep in step with isValidDraftSignal() in firestore.rules and with the
// document public/dossier.js sends.
const signalBase = {
  campaign: str('honest-pay-ranges'),
  region: str('US-OH'),
  kind: str('affected'),
  sourceUrl: str(''),
  note: str('')
};
const signalWithout = (field) => Object.fromEntries(Object.entries(signalBase).filter(([key]) => key !== field));
const SIGNAL_KINDS = ['affected', 'example'];
const signalDoc = (id) => `${BASE}/draftSignals/${id}`;

// [label, expected HTTP status, run]. 200 means the write was allowed, 403 means the rules refused it.
const cases = [
  ['minimal signature', 200, () => create(base)],
  ['full signature', 200, () => create({
    ...base,
    signerEmail: str('test@example.com'),
    company: str('mercor'),
    companyOther: str(''),
    note: str('Blocked at submit.'),
    screenshotPath: str(`${FOLDER}/${FILE}`)
  })],
  ['signature with no region', 403, () => create(without('region'))],
  ['signature with no campaign', 403, () => create(without('campaign'))],
  ['region this project does not accept', 403, () => create({ ...base, region: str('US-CA') })],
  ['region written in lower case', 403, () => create({ ...base, region: str('us-ny') })],
  ['region that is not text', 403, () => create({ ...base, region: { integerValue: '36' } })],
  ['campaign this project does not accept', 403, () => create({ ...base, campaign: str('ghost-jobs') })],
  ['campaign that is not text', 403, () => create({ ...base, campaign: { booleanValue: true } })],
  ['screenshot path with no region or campaign folder (the old layout)', 403, () => create({
    ...base, screenshotPath: str(`evidence/${FILE}`)
  })],
  ['screenshot path filed under another region', 403, () => create({
    ...base, screenshotPath: str(`evidence/US-CA/${CAMPAIGN}/${FILE}`)
  })],
  ['screenshot path filed under another campaign', 403, () => create({
    ...base, screenshotPath: str(`evidence/${REGION}/ghost-jobs/${FILE}`)
  })],
  ['screenshot path with an extra folder', 403, () => create({
    ...base, screenshotPath: str(`${FOLDER}/sub/${FILE}`)
  })],
  ['screenshot path outside the evidence folder', 403, () => create({
    ...base, screenshotPath: str(`other/${REGION}/${CAMPAIGN}/${FILE}`)
  })],
  ['follow-up with a valid first-submission id', 200, () => create({ ...base, followUpOf: str('AbCdEfGhIjKlMnOpQrSt') })],
  ['follow-up id too short', 403, () => create({ ...base, followUpOf: str('abc') })],
  ['follow-up id with a path character', 403, () => create({ ...base, followUpOf: str('AbCdEfGhIjKlMnOpQr/t') })],
  ['follow-up id not a string', 403, () => create({ ...base, followUpOf: { integerValue: '5' } })],
  ['unknown extra field', 403, () => create({ ...base, admin: { booleanValue: true } })],
  ['out-of-state ZIP', 403, () => create({ ...base, zipCode: str('90210') })],
  ['one-character name', 403, () => create({ ...base, signerName: str('A') })],
  ['whitespace-only name', 403, () => create({ ...base, signerName: str('    ') })],
  ['padded single-character name', 403, () => create({ ...base, signerName: str(' A ') })],
  ['companyOther populated when company is other', 200, () => create({
    ...base, company: str('other'), companyOther: str('Example Corp')
  })],
  ['companyOther populated when company is hirevue_corporate', 200, () => create({
    ...base, company: str('hirevue_corporate'), companyOther: str('Spark Hire')
  })],
  ['companyOther populated when company is mercor', 403, () => create({
    ...base, company: str('mercor'), companyOther: str('Unexpected Name')
  })],
  ['companyOther populated when company is omitted', 403, () => create({
    ...base, companyOther: str('Unexpected Name')
  })],
  ['email without a dot', 403, () => create({ ...base, signerEmail: str('a@b') })],
  ['every company value the form offers', 200, async () => {
    for (const value of FORM_COMPANY_VALUES) {
      const { status } = await create({ ...base, company: str(value) });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  // Handshake AI is intentionally excluded from the company list (see campaigns/human-review-first/RESEARCH.md).
  ['removed company value handshake_ai', 403, () => create({ ...base, company: str('handshake_ai') })],
  ['unknown company value', 403, () => create({ ...base, company: str('acme') })],
  ['submission with no createdAt', 403, () => create(base, newId(), { serverTime: false })],
  ['submission with forged createdAt timestamp', 403, () => create({
    ...base, createdAt: { timestampValue: '2020-01-01T00:00:00Z' }
  }, newId(), { serverTime: false })],
  ['submission with a short chosen ID', 403, () => create(base, 'my-submission')],
  ['submission with a 21-character ID', 403, () => create(base, 'a'.repeat(21))],
  ['submission with a 20-character ID containing underscore', 403, () => create(base, `test_${'0'.repeat(15)}`)],
  ['submission with an email address as its ID', 403, () => create(base, 'sender@example.org')],
  ['submission with a short chosen ID sent by an admin (claim is no bypass)', 403, () => create(
    base, 'my-submission', { headers: ADMIN }
  )],
  ['document written beneath a submission', 403, async () => {
    const first = await create(base);
    return createInCollection(`submissions/${first.id}/notes`, base);
  }],
  ['public read of the collection', 403, async () => ({ status: (await fetch(`${BASE}/submissions`)).status })],
  ['public overwrite of an existing signature', 403, async () => {
    const first = await create(base);
    const res = await fetch(`${BASE}/submissions/${first.id}?updateMask.fieldPaths=signerName`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { signerName: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['public delete of an existing submission', 403, async () => {
    const first = await create(base);
    return { status: (await fetch(`${BASE}/submissions/${first.id}`, { method: 'DELETE' })).status };
  }],
  ['signed-in non-admin reading submissions', 403, async () => ({
    status: (await fetch(`${BASE}/submissions`, { headers: NOT_ADMIN })).status
  })],
  ['signed-in non-admin deleting a submission', 403, async () => {
    const first = await create(base);
    return { status: (await fetch(`${BASE}/submissions/${first.id}`, { method: 'DELETE', headers: NOT_ADMIN })).status };
  }],
  ['signed-in user with text admin claim reading submissions', 403, async () => ({
    status: (await fetch(`${BASE}/submissions`, { headers: ADMIN_CLAIM_AS_TEXT })).status
  })],
  ['signed-in user with text admin claim deleting a submission', 403, async () => {
    const first = await create(base);
    return { status: (await fetch(`${BASE}/submissions/${first.id}`, { method: 'DELETE', headers: ADMIN_CLAIM_AS_TEXT })).status };
  }],
  ['admin reading submissions collection', 200, async () => ({
    status: (await fetch(`${BASE}/submissions`, { headers: ADMIN })).status
  })],
  ['admin reading one submission', 200, async () => {
    const first = await create(base);
    return { status: (await fetch(`${BASE}/submissions/${first.id}`, { headers: ADMIN })).status };
  }],
  ['admin overwrite of an existing submission (immutable)', 403, async () => {
    const first = await create(base);
    const res = await fetch(`${BASE}/submissions/${first.id}?updateMask.fieldPaths=signerName`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...ADMIN },
      body: JSON.stringify({ fields: { signerName: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['admin deleting a submission, which is then gone', 404, async () => {
    const first = await create(base);
    const removed = await fetch(`${BASE}/submissions/${first.id}`, { method: 'DELETE', headers: ADMIN });
    if (removed.status !== 200) return { status: removed.status };
    return { status: (await fetch(`${BASE}/submissions/${first.id}`, { headers: ADMIN })).status };
  }],

  // /volunteers/{volunteerId}
  ['minimal volunteer signup', 200, () => createVolunteer(volunteerBase)],
  ['full volunteer signup', 200, () => createVolunteer({
    ...volunteerBase,
    availability: str('5_8h'),
    githubHandle: str('civic-organizer'),
    note: str('Happy to help verify CA assembly offices.')
  })],
  ['every allowed volunteer role', 200, async () => {
    for (const role of VOLUNTEER_ROLES) {
      const { status } = await createVolunteer({ ...volunteerBase, role: str(role) });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  ['every allowed volunteer availability', 200, async () => {
    for (const availability of VOLUNTEER_AVAILABILITY) {
      const { status } = await createVolunteer({ ...volunteerBase, availability: str(availability) });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  ['volunteer missing country', 403, () => createVolunteer(volunteerWithout('country'))],
  ['volunteer missing region', 403, () => createVolunteer(volunteerWithout('region'))],
  ['volunteer missing volunteerName', 403, () => createVolunteer(volunteerWithout('volunteerName'))],
  ['volunteer missing volunteerEmail', 403, () => createVolunteer(volunteerWithout('volunteerEmail'))],
  ['volunteer missing role', 403, () => createVolunteer(volunteerWithout('role'))],
  ['volunteer country/region prefix mismatch', 403, () => createVolunteer({ ...volunteerBase, region: str('CA-ON') })],
  ['volunteer non-US jurisdiction rejected upstream', 403, () => createVolunteer({ ...volunteerBase, country: str('CA'), region: str('CA-ON') })],
  ['volunteer malformed email', 403, () => createVolunteer({ ...volunteerBase, volunteerEmail: str('not-an-email') })],
  ['volunteer empty email', 403, () => createVolunteer({ ...volunteerBase, volunteerEmail: str('') })],
  ['volunteer 1-char name', 403, () => createVolunteer({ ...volunteerBase, volunteerName: str('A') })],
  ['volunteer whitespace-only name', 403, () => createVolunteer({ ...volunteerBase, volunteerName: str('   ') })],
  ['volunteer invalid role', 403, () => createVolunteer({ ...volunteerBase, role: str('admin') })],
  ['volunteer invalid availability', 403, () => createVolunteer({ ...volunteerBase, availability: str('100h') })],
  ['volunteer invalid githubHandle with spaces/url', 403, () => createVolunteer({ ...volunteerBase, githubHandle: str('https://github.com/test') })],
  ['volunteer note over 1000 chars', 403, () => createVolunteer({ ...volunteerBase, note: str('x'.repeat(1001)) })],
  ['volunteer unknown extra field', 403, () => createVolunteer({ ...volunteerBase, admin: { booleanValue: true } })],
  ['volunteer with no createdAt', 403, () => createVolunteer(volunteerBase, newId(), { serverTime: false })],
  ['volunteer with forged createdAt timestamp', 403, () => createVolunteer({
    ...volunteerBase, createdAt: { timestampValue: '2020-01-01T00:00:00Z' }
  }, newId(), { serverTime: false })],
  ['volunteer with a short chosen ID', 403, () => createVolunteer(volunteerBase, 'my-volunteer')],
  ['volunteer with a 21-character ID', 403, () => createVolunteer(volunteerBase, 'a'.repeat(21))],
  ['volunteer with a 20-character ID containing underscore', 403, () => createVolunteer(volunteerBase, `test_${'0'.repeat(15)}`)],
  ['volunteer with an email address as its ID', 403, () => createVolunteer(volunteerBase, 'sender@example.org')],
  ['volunteer with a short chosen ID sent by an admin (claim is no bypass)', 403, () => createVolunteer(
    volunteerBase, 'my-volunteer', { headers: ADMIN }
  )],
  ['document written beneath a volunteer', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    return createInCollection(`volunteers/${first.id}/notes`, volunteerBase);
  }],
  ['public read of volunteers collection', 403, async () => ({ status: (await fetch(`${BASE}/volunteers`)).status })],
  ['public overwrite of an existing volunteer', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    const res = await fetch(`${BASE}/volunteers/${first.id}?updateMask.fieldPaths=volunteerName`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { volunteerName: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['public delete of an existing volunteer', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    const res = await fetch(`${BASE}/volunteers/${first.id}`, { method: 'DELETE' });
    return { status: res.status };
  }],
  ['signed-in non-admin reading volunteers', 403, async () => ({
    status: (await fetch(`${BASE}/volunteers`, { headers: NOT_ADMIN })).status
  })],
  ['signed-in non-admin deleting a volunteer', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    return { status: (await fetch(`${BASE}/volunteers/${first.id}`, { method: 'DELETE', headers: NOT_ADMIN })).status };
  }],
  ['signed-in user with text admin claim reading volunteers', 403, async () => ({
    status: (await fetch(`${BASE}/volunteers`, { headers: ADMIN_CLAIM_AS_TEXT })).status
  })],
  ['signed-in user with text admin claim deleting a volunteer', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    return { status: (await fetch(`${BASE}/volunteers/${first.id}`, { method: 'DELETE', headers: ADMIN_CLAIM_AS_TEXT })).status };
  }],
  ['admin reading volunteers collection', 200, async () => ({
    status: (await fetch(`${BASE}/volunteers`, { headers: ADMIN })).status
  })],
  ['admin reading one volunteer', 200, async () => {
    const first = await createVolunteer(volunteerBase);
    return { status: (await fetch(`${BASE}/volunteers/${first.id}`, { headers: ADMIN })).status };
  }],
  ['admin overwrite of an existing volunteer (immutable)', 403, async () => {
    const first = await createVolunteer(volunteerBase);
    const res = await fetch(`${BASE}/volunteers/${first.id}?updateMask.fieldPaths=volunteerName`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...ADMIN },
      body: JSON.stringify({ fields: { volunteerName: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['admin deleting a volunteer, which is then gone', 404, async () => {
    const first = await createVolunteer(volunteerBase);
    const removed = await fetch(`${BASE}/volunteers/${first.id}`, { method: 'DELETE', headers: ADMIN });
    if (removed.status !== 200) return { status: removed.status };
    return { status: (await fetch(`${BASE}/volunteers/${first.id}`, { headers: ADMIN })).status };
  }],

  // /draftSignals/{signalId}: anonymous notes from brief pages
  ['minimal signal (no link, no note)', 200, () => createSignal(signalBase)],
  ['full signal with an https link and a 500-character note', 200, () => createSignal({
    ...signalBase,
    kind: str('example'),
    sourceUrl: str('https://jobs.example.org/posting/4821?ref=board#pay'),
    note: str('x'.repeat(500))
  })],
  ['every signal kind the form offers', 200, async () => {
    for (const kind of SIGNAL_KINDS) {
      const { status } = await createSignal({ ...signalBase, kind: str(kind) });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  ['signal from any US state, D.C. or a territory, not only a chapter state', 200, async () => {
    for (const region of ['US-NY', 'US-CA', 'US-DC', 'US-PR', 'US-WY']) {
      const { status } = await createSignal({ ...signalBase, region: str(region) });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  ['signal naming a brief the rules hold no list of', 200, () => createSignal({ ...signalBase, campaign: str('a-brief-added-next-year') })],
  ['signal campaign of exactly 64 characters', 200, () => createSignal({ ...signalBase, campaign: str('a'.repeat(64)) })],
  ['signal link of exactly 500 characters', 200, () => createSignal({
    ...signalBase, sourceUrl: str(`https://example.org/${'a'.repeat(480)}`)
  })],
  ['signal link with a port, a query, brackets, an apostrophe and a fragment', 200, () => signalWithLink(
    "https://jobs.example.org:8443/posting/4821?filter[state]=OH&q=it's%20open#pay"
  )],
  ['signal link that is a host name alone', 200, () => signalWithLink('https://example.org')],
  ['signal link with a letter s after the scheme (the pattern escapes survive the rules file)', 200, () => signalWithLink(
    'https://status.example.org/posts/salaries'
  )],
  ['signal missing campaign', 403, () => createSignal(signalWithout('campaign'))],
  ['signal missing region', 403, () => createSignal(signalWithout('region'))],
  ['signal missing kind', 403, () => createSignal(signalWithout('kind'))],
  ['signal missing sourceUrl', 403, () => createSignal(signalWithout('sourceUrl'))],
  ['signal missing note', 403, () => createSignal(signalWithout('note'))],
  ['signal with no createdAt', 403, () => createSignal(signalBase, { serverTime: false })],
  ['signal with its own createdAt instead of the server time', 403, () => createSignal({
    ...signalBase, createdAt: { timestampValue: '2020-01-01T00:00:00Z' }
  }, { serverTime: false })],
  ['signal with a name field', 403, () => createSignal({ ...signalBase, name: str('Test Sender') })],
  ['signal with an email field', 403, () => createSignal({ ...signalBase, email: str('sender@example.org') })],
  ['signal with a screenshot path', 403, () => createSignal({
    ...signalBase, screenshotPath: str(`${FOLDER}/${FILE}`)
  })],
  ['signal with a hold mark written by the sender', 403, () => createSignal({ ...signalBase, hold: { booleanValue: true } })],
  ['signal campaign in upper case', 403, () => createSignal({ ...signalBase, campaign: str('Honest-Pay-Ranges') })],
  ['signal campaign with an underscore', 403, () => createSignal({ ...signalBase, campaign: str('honest_pay_ranges') })],
  ['signal campaign with a space', 403, () => createSignal({ ...signalBase, campaign: str('honest pay') })],
  ['signal campaign with a path character', 403, () => createSignal({ ...signalBase, campaign: str('briefs/honest-pay') })],
  ['signal campaign with a line break after a valid slug', 403, () => createSignal({ ...signalBase, campaign: str('honest-pay-ranges\n') })],
  ['signal campaign of 65 characters', 403, () => createSignal({ ...signalBase, campaign: str('a'.repeat(65)) })],
  ['signal campaign left empty', 403, () => createSignal({ ...signalBase, campaign: str('') })],
  ['signal campaign that is not text', 403, () => createSignal({ ...signalBase, campaign: { integerValue: '7' } })],
  ['signal region in lower case', 403, () => createSignal({ ...signalBase, region: str('us-oh') })],
  ['signal region outside the US', 403, () => createSignal({ ...signalBase, region: str('CA-ON') })],
  ['signal region with a full state name', 403, () => createSignal({ ...signalBase, region: str('US-OHIO') })],
  ['signal region with a three-letter code', 403, () => createSignal({ ...signalBase, region: str('US-OHX') })],
  ['signal region that is not text', 403, () => createSignal({ ...signalBase, region: { integerValue: '39' } })],
  ['signal kind the form does not offer', 403, () => createSignal({ ...signalBase, kind: str('complaint') })],
  ['signal kind left empty', 403, () => createSignal({ ...signalBase, kind: str('') })],
  ['signal kind that is not text', 403, () => createSignal({ ...signalBase, kind: { booleanValue: true } })],
  ['signal link over http', 403, () => createSignal({ ...signalBase, sourceUrl: str('http://jobs.example.org/posting/4821') })],
  ['signal link with a javascript: address', 403, () => createSignal({ ...signalBase, sourceUrl: str('javascript:alert(1)') })],
  ['signal link that is only the scheme', 403, () => createSignal({ ...signalBase, sourceUrl: str('https://') })],
  ['signal link with a space in it', 403, () => createSignal({ ...signalBase, sourceUrl: str('https://example.org/a b') })],
  ['signal link followed by a second line', 403, () => createSignal({
    ...signalBase, sourceUrl: str('https://example.org/a\nsender@example.org')
  })],
  ['signal link with text before the address', 403, () => createSignal({ ...signalBase, sourceUrl: str('see https://example.org/a') })],
  ['signal link with a tab in it', 403, () => signalWithLink('https://example.org/a\tb')],
  ['signal link with a vertical tab in it', 403, () => signalWithLink('https://example.org/a\u000bb')],
  ['signal link with a non-breaking space in it', 403, () => signalWithLink('https://example.org/a\u00a0b')],
  ['signal link with a direction-override character', 403, () => signalWithLink('https://example.org/\u202egro.elpmaxe')],
  ['signal link with a zero-width character', 403, () => signalWithLink('https://example.org/a\u200bb')],
  ['signal link with an accented letter left unencoded', 403, () => signalWithLink('https://example.org/caf\u00e9')],
  ['signal link with a double quote', 403, () => signalWithLink('https://example.org/"onmouseover="x')],
  ['signal link with an angle bracket', 403, () => signalWithLink('https://example.org/<b>')],
  ['signal link with a backtick', 403, () => signalWithLink('https://example.org/`x`')],
  ['signal link with a backslash', 403, () => signalWithLink('https://example.org/a\\b')],
  ['signal link with a user part before the host', 403, () => signalWithLink('https://example.org@other.example/')],
  ['signal link with the scheme in upper case', 403, () => signalWithLink('HTTPS://example.org/a')],
  ['signal link with no host before the path', 403, () => signalWithLink('https:///posting/4821')],
  ['signal link with no host before the fragment', 403, () => signalWithLink('https://#pay')],
  ['signal link whose host ends with a hyphen', 403, () => signalWithLink('https://example-/a')],
  ['signal link with a port that is not a number', 403, () => signalWithLink('https://example.org:port/a')],
  ['signal link of 501 characters', 403, () => createSignal({
    ...signalBase, sourceUrl: str(`https://example.org/${'a'.repeat(481)}`)
  })],
  ['signal link that is not text', 403, () => createSignal({ ...signalBase, sourceUrl: { nullValue: null } })],
  ['signal note of 501 characters', 403, () => createSignal({ ...signalBase, note: str('x'.repeat(501)) })],
  ['signal note that is not text', 403, () => createSignal({ ...signalBase, note: { integerValue: '5' } })],
  ['signal with an ID the sender chose (too short)', 403, () => createInCollection('draftSignals', signalBase, 'my-signal')],
  ['signal with an ID of 21 characters', 403, () => createInCollection('draftSignals', signalBase, 'a'.repeat(21))],
  ['signal with a 20-character ID that holds an underscore', 403, () => createInCollection(
    'draftSignals', signalBase, `test_${'0'.repeat(15)}`
  )],
  ['signal with an email address as its ID', 403, () => createInCollection('draftSignals', signalBase, 'sender@example.org')],
  ['signal with markup as its ID', 403, () => createInCollection('draftSignals', signalBase, '<img onerror=x>')],
  ['signal with a very long ID', 403, () => createInCollection('draftSignals', signalBase, 'a'.repeat(1400))],
  ['valid signal with an ID the sender chose, sent by an admin (the claim is no bypass)', 403, () => createInCollection(
    'draftSignals', signalBase, 'my-signal', { headers: ADMIN }
  )],
  ['document written beneath a signal', 403, async () => {
    const first = await createSignal(signalBase);
    return createInCollection(`draftSignals/${first.id}/notes`, signalBase);
  }],
  ['document written beneath a signal by an admin', 403, async () => {
    const first = await createSignal(signalBase);
    return createInCollection(`draftSignals/${first.id}/notes`, signalBase, newId(), { headers: ADMIN });
  }],
  ['malformed signal sent by an admin (the claim is no bypass)', 403, () => createSignal(
    { ...signalBase, kind: str('complaint') }, { headers: ADMIN }
  )],
  ['public read of the signals collection', 403, async () => ({ status: (await fetch(`${BASE}/draftSignals`)).status })],
  ['public read of one signal', 403, async () => {
    const first = await createSignal(signalBase);
    return { status: (await fetch(signalDoc(first.id))).status };
  }],
  ['public overwrite of an existing signal', 403, async () => {
    const first = await createSignal(signalBase);
    const res = await fetch(`${signalDoc(first.id)}?updateMask.fieldPaths=note`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { note: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['public delete of an existing signal', 403, async () => {
    const first = await createSignal(signalBase);
    return { status: (await fetch(signalDoc(first.id), { method: 'DELETE' })).status };
  }],
  ['signed-in user without the admin claim reading the signals', 403, async () => ({
    status: (await fetch(`${BASE}/draftSignals`, { headers: NOT_ADMIN })).status
  })],
  ['signed-in user without the admin claim deleting a signal', 403, async () => {
    const first = await createSignal(signalBase);
    return { status: (await fetch(signalDoc(first.id), { method: 'DELETE', headers: NOT_ADMIN })).status };
  }],
  ['signed-in user whose admin claim is the text "true", not true', 403, async () => ({
    status: (await fetch(`${BASE}/draftSignals`, { headers: ADMIN_CLAIM_AS_TEXT })).status
  })],
  ['admin reading the signals collection', 200, async () => ({
    status: (await fetch(`${BASE}/draftSignals`, { headers: ADMIN })).status
  })],
  ['admin reading one signal', 200, async () => {
    const first = await createSignal(signalBase);
    return { status: (await fetch(signalDoc(first.id), { headers: ADMIN })).status };
  }],
  ['admin overwrite of an existing signal (nobody may edit one)', 403, async () => {
    const first = await createSignal(signalBase);
    const res = await fetch(`${signalDoc(first.id)}?updateMask.fieldPaths=note`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...ADMIN },
      body: JSON.stringify({ fields: { note: str('Changed') } })
    });
    return { status: res.status };
  }],
  ['admin deleting a signal, which is then gone', 404, async () => {
    const first = await createSignal(signalBase);
    const removed = await fetch(signalDoc(first.id), { method: 'DELETE', headers: ADMIN });
    if (removed.status !== 200) return { status: removed.status };
    return { status: (await fetch(signalDoc(first.id), { headers: ADMIN })).status };
  }],
  // The petition's own lists are untouched by the signals collection.
  ['signature for a state signals accept but the petition does not', 403, () => create({ ...base, region: str('US-OH') })],
  ['signature for a brief signals accept but the petition does not', 403, () => create({ ...base, campaign: str('honest-pay-ranges') })],
  ['signal written into a collection the rules do not name', 403, () => createInCollection('signals', signalBase)]
];

let failed = 0;
try {
  for (const [label, expected, run] of cases) {
    const { status } = await run();
    const ok = status === expected;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: expected ${expected}, got ${status}`);
  }
} catch (error) {
  console.error(`Could not reach the Firestore emulator at ${HOST} (${error.cause?.code || error.message}).`);
  console.error('Run this script through "firebase emulators:exec"; the command is at the top of this file.');
  process.exit(1);
}
console.log(failed ? `${failed} FAILED` : `all ${cases.length} passed`);
process.exit(failed ? 1 : 0);
