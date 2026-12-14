// Tests firebase/firestore.rules against the local Firestore emulator, acting as an unauthenticated
// public visitor. It never talks to a real Firebase project.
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
async function create(fields, id = newId()) {
  return createInCollection('submissions', fields, id);
}

async function createVolunteer(fields, id = newId()) {
  return createInCollection('volunteers', fields, id);
}

async function createInCollection(collectionName, fields, id = newId()) {
  const res = await fetch(`${BASE}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [{
        update: { name: `${DB}/documents/${collectionName}/${id}`, fields },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false }
      }]
    })
  });
  return { status: res.status, id };
}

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
  }]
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
