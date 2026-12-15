/* Checks the region logic and every region pack, with the same code the page runs.

   Run from the project root, no emulator or install needed:
       node tests/test_region_pack.mjs

   Three parts:
     1. Hard cases. tests/fixtures/hard-cases.region.json is a made-up region holding the shapes
        found in other US states: several members per district, lettered and named seats, an address
        that belongs to the seat, a seat reached only by contact form, a seat with nothing on file.
     2. Refusals. A pack that would show wrong or unsafe contact details must be refused.
     3. Shipped packs. Every file in public/regions/ must pass, and every campaign HTML page under
        public/ that declares <meta name="region-pack"> must agree with its form postal pattern.
        When intake-mode is firebase the page must also declare the region and campaign its
        signatures are filed under, and firebase/firestore.rules and firebase/storage.rules must accept both. */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

// Loaded from its source text, so this works whether or not Node treats a bare .js file as a module.
const source = read('public', 'region.js');
const {
  PACK_SCHEMA_VERSION, checkPack, createRegion, emailedHolders, greetingFor, holdersOf, memberTitle,
  officeContactForm, officeEmails, safeHttpsUrl, seatCount, seatName
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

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

const fixture = () => JSON.parse(read('tests', 'fixtures', 'hard-cases.region.json'));
const officeAt = (region, code, chamberKey, index = 0) =>
  region.officesFor(code).find((group) => group.chamber.key === chamberKey).items[index];

/* 1. Hard cases */
test('the hard-case fixture is a valid pack', () => {
  assert.deepEqual(checkPack(fixture()), []);
});

test('a postal code is accepted by the region pattern, whole code only', () => {
  const region = createRegion(fixture());
  assert.equal(region.accepts('90001'), true);
  assert.equal(region.accepts('80001'), false);
  assert.equal(region.accepts('9000'), false);
  assert.equal(region.accepts('900011'), false);
});

test('a code can be in range without being in the table', () => {
  const region = createRegion(fixture());
  assert.equal(region.accepts('91234'), true);
  assert.equal(region.isListed('91234'), false);
  assert.equal(region.officesFor('91234'), null);
});

test('names of built-in object properties are not mistaken for postal codes or offices', () => {
  const pack = fixture();
  pack.postal.pattern = '.*';
  pack.postalCodes['90006'] = { senate: ['A'], house: ['7A'] };
  const region = createRegion(pack);
  for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(region.isListed(word), false, word);
    assert.equal(region.officesFor(word), null, word);
  }
});

test('locality comes from the first matching prefix, and is null where the pack names none', () => {
  const region = createRegion(fixture());
  assert.equal(region.localityFor('90001'), 'Test City, TL');
  assert.equal(region.localityFor('91234'), null);
  assert.equal(region.localityFor('80001'), null);
});

test('offices come back chamber by chamber, in the pack\'s chamber order', () => {
  const region = createRegion(fixture());
  const groups = region.officesFor('90002');
  assert.deepEqual(groups.map((group) => group.chamber.key), ['senate', 'house']);
  assert.deepEqual(groups[0].items.map((item) => item.id), ['A', 'B']);
  assert.deepEqual(groups[1].items.map((item) => item.id), ['7B', 'Addison-1']);
});

test('a chamber missing from a postal record has no offices there', () => {
  const region = createRegion(fixture());
  assert.deepEqual(officeAt(region, '90003', 'senate').id, 'A');
  assert.deepEqual(region.officesFor('90004').find((group) => group.chamber.key === 'senate').items, []);
  assert.deepEqual(region.officesFor('90005').find((group) => group.chamber.key === 'senate').items, []);
});

test('a multi-member district lists every member and emails those with an address', () => {
  const { id, office } = officeAt(createRegion(fixture()), '90001', 'house');
  assert.equal(seatName(office, id), 'District 7A');
  assert.equal(seatCount(office), 3);
  assert.deepEqual(holdersOf(office).map((holder) => holder.name), ['Ana Brandt', 'Bo Castell', 'Cy Devlin']);
  assert.deepEqual(officeEmails(office), ['brandt@house.example', 'devlin@house.example']);
});

test('a seat with fewer members on file than seats still counts its seats', () => {
  const { office } = officeAt(createRegion(fixture()), '90002', 'house', 0);
  assert.equal(seatCount(office), 2);
  assert.equal(holdersOf(office).length, 1);
});

test('a named seat keeps its name', () => {
  const { id, office } = officeAt(createRegion(fixture()), '90002', 'house', 1);
  assert.equal(seatName(office, id), 'Addison-1');
});

test('an address that belongs to the seat is used even when the seat is vacant', () => {
  const { office } = officeAt(createRegion(fixture()), '90003', 'house');
  assert.deepEqual(holdersOf(office), []);
  assert.deepEqual(officeEmails(office), ['h12@house.example']);
});

test('a seat reached only by contact form has no email and reports its form', () => {
  const { office } = officeAt(createRegion(fixture()), '90004', 'house');
  assert.deepEqual(officeEmails(office), []);
  assert.equal(officeContactForm(office), 'https://house.example/districts/13/contact');
});

test('a member\'s own contact form counts when the seat has none', () => {
  const { office } = officeAt(createRegion(fixture()), '90001', 'house');
  assert.equal(officeContactForm(office), 'https://house.example/contact/devlin');
});

test('the letter greets only the people the email reaches', () => {
  const region = createRegion(fixture());
  // Three members, one with no address: he is listed on the page but not greeted.
  assert.deepEqual(emailedHolders(officeAt(region, '90001', 'house').office).map((holder) => holder.name),
    ['Ana Brandt', 'Cy Devlin']);
  // A member with no address whose office takes a form: nobody to greet, so the email goes elsewhere.
  assert.deepEqual(emailedHolders(officeAt(region, '90004', 'house').office), []);
  // A seat with its own address reaches whoever sits in it.
  const pack = fixture();
  pack.chambers[1].offices['12'].holders = [{ name: 'Ira Holt' }];
  assert.deepEqual(emailedHolders(officeAt(createRegion(pack), '90003', 'house').office).map((holder) => holder.name),
    ['Ira Holt']);
  assert.deepEqual(emailedHolders(null), []);
});

test('a seat with nothing on file is still an office', () => {
  const { id, office } = officeAt(createRegion(fixture()), '90005', 'house');
  assert.deepEqual(office, {});
  assert.equal(seatName(office, id), 'District 14');
  assert.equal(seatCount(office), 1);
  assert.deepEqual(officeEmails(office), []);
  assert.equal(officeContactForm(office), '');
});

test('an office id with no record comes back as null, not as a crash', () => {
  const pack = fixture();
  delete pack.chambers[1].offices['14'];
  const { office } = officeAt(createRegion(pack), '90005', 'house');
  assert.equal(office, null);
  assert.deepEqual(holdersOf(office), []);
  assert.deepEqual(officeEmails(office), []);
  assert.equal(seatName(office, '14'), 'District 14');
});

test('the greeting names every member of the chosen offices', () => {
  const region = createRegion(fixture());
  const [senate, house] = region.chambers;
  const three = holdersOf(house.offices['7A']);
  const one = holdersOf(senate.offices.A);
  assert.equal(greetingFor([{ chamber: senate, holders: one }, { chamber: house, holders: three }]),
    "Hi Senator Gale Ortiz and Delegates Ana Brandt, Bo Castell, and Cy Devlin's teams,");
  assert.equal(greetingFor([{ chamber: senate, holders: one }]), "Hi Senator Gale Ortiz's team,");
  assert.equal(greetingFor([{ chamber: senate, holders: [] }, { chamber: house, holders: [] }]), '');
  assert.equal(greetingFor([]), '');
});

test('a member title is pluralised, with an override where adding "s" is wrong', () => {
  assert.equal(memberTitle({ memberTitle: 'Senator' }, 2), 'Senators');
  assert.equal(memberTitle({ memberTitle: 'Senator' }, 1), 'Senator');
  assert.equal(memberTitle({ memberTitle: 'Assemblyman', memberTitlePlural: 'Assemblymen' }, 2), 'Assemblymen');
});

test('a region with one chamber works', () => {
  const pack = fixture();
  pack.chambers = [pack.chambers[1]];
  for (const record of Object.values(pack.postalCodes)) delete record.senate;
  assert.deepEqual(checkPack(pack), []);
  const groups = createRegion(pack).officesFor('90001');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].chamber.key, 'house');
});

test('only https addresses are treated as links', () => {
  assert.equal(safeHttpsUrl('https://house.example/x'), 'https://house.example/x');
  for (const bad of ['http://house.example/x', 'javascript:alert(1)', '//house.example', '', null, 7]) {
    assert.equal(safeHttpsUrl(bad), '', String(bad));
  }
});

/* 2. Refusals */
const refusals = [
  ['an older schema version', (p) => { p.schemaVersion = PACK_SCHEMA_VERSION - 1; }, 'schemaVersion'],
  ['a missing region', (p) => { delete p.region; }, 'region is missing'],
  ['a region code in the wrong form', (p) => { p.region.code = 'testland'; }, 'region.code'],
  ['a postal pattern that does not compile', (p) => { p.postal.pattern = '('; }, 'postal.pattern'],
  ['a postal code outside the pattern', (p) => { p.postalCodes['80001'] = { house: ['14'] }; }, 'does not match postal.pattern'],
  ['a postal code pointing at an office with no record', (p) => { p.postalCodes['90001'].house = ['99']; }, 'has no record'],
  ['a postal code naming a chamber that does not exist', (p) => { p.postalCodes['90001'].council = ['1']; }, 'is not a chamber'],
  ['a chamber key with capitals', (p) => { p.chambers[0].key = 'Senate'; }, 'key must be'],
  ['two chambers with the same key', (p) => { p.chambers[1].key = 'senate'; }, 'used twice'],
  ['a chamber with no name', (p) => { delete p.chambers[0].name; }, 'name is missing'],
  ['a chamber with no offices', (p) => { p.chambers[0].offices = {}; }, 'no offices'],
  ['an office page that is not https', (p) => { p.chambers[0].offices.A.officeUrl = 'http://senate.example/a'; }, 'officeUrl must start with https://'],
  ['a script address as a member page', (p) => { p.chambers[1].offices['7A'].holders[1].profileUrl = 'javascript:alert(1)'; }, 'profileUrl must start with https://'],
  ['a lookup address that is not https', (p) => { p.chambers[1].lookupUrl = 'ftp://house.example'; }, 'lookupUrl must start with https://'],
  ['a seat address that is not an email', (p) => { p.chambers[1].offices['12'].email = 'h12 at house'; }, 'not an email address'],
  ['a member address that is not an email', (p) => { p.chambers[0].offices.A.holders[0].email = 'ortiz@senate'; }, 'not an email address'],
  ['a member with no name', (p) => { delete p.chambers[0].offices.A.holders[0].name; }, 'holder has no name'],
  ['holders that are not a list', (p) => { p.chambers[0].offices.A.holders = { name: 'Gale Ortiz' }; }, 'holders must be a list'],
  ['a seat count of zero', (p) => { p.chambers[1].offices['7A'].seats = 0; }, 'seats must be'],
  ['an empty postal table', (p) => { p.postalCodes = {}; }, 'postalCodes is empty']
];
for (const [name, damage, expected] of refusals) {
  test(`refuses ${name}`, () => {
    const pack = fixture();
    damage(pack);
    const problems = checkPack(pack);
    assert.ok(problems.some((problem) => problem.includes(expected)),
      `expected a problem mentioning "${expected}", got ${JSON.stringify(problems)}`);
  });
}

test('refuses something that is not a pack at all', () => {
  for (const junk of [null, [], 'pack', 3]) assert.notDeepEqual(checkPack(junk), []);
});

/* 3. Shipped packs */
const packDir = join(ROOT, 'public', 'regions');
const packFiles = existsSync(packDir)
  ? readdirSync(packDir).filter((name) => name.endsWith('.json') && !name.endsWith('.bounds.json')).sort()
  : [];
const summaries = [];

test('at least one region pack is shipped', () => {
  assert.ok(packFiles.length > 0, 'public/regions/ holds no .json file');
});

for (const file of packFiles) {
  const pack = JSON.parse(read('public', 'regions', file));

  test(`${file} passes the pack checks`, () => {
    assert.deepEqual(checkPack(pack), []);
  });

  test(`${file} is named after its region code`, () => {
    assert.equal(file, `${pack.region.code.toLowerCase()}.json`);
  });

  test(`${file}: every office gives a resident somewhere to go`, () => {
    const deadEnds = [];
    for (const chamber of pack.chambers) {
      for (const [id, office] of Object.entries(chamber.offices)) {
        const reachable = safeHttpsUrl(office.officeUrl) || officeEmails(office).length || officeContactForm(office)
          || holdersOf(office).some((holder) => safeHttpsUrl(holder.profileUrl)) || safeHttpsUrl(chamber.lookupUrl);
        if (!reachable) deadEnds.push(`${chamber.key} ${id}`);
      }
    }
    assert.deepEqual(deadEnds, []);
  });

  test(`${file}: every listed postal code leads to at least one office`, () => {
    const region = createRegion(pack);
    const empty = Object.keys(pack.postalCodes)
      .filter((code) => region.officesFor(code).every((group) => group.items.length === 0));
    assert.deepEqual(empty, []);
  });

  const codes = Object.values(pack.postalCodes);
  summaries.push(`${pack.region.code}: ${pack.chambers.map((chamber) => {
    const offices = Object.values(chamber.offices);
    return `${chamber.name} ${offices.length} offices (${offices.filter((office) => holdersOf(office).length).length} with a member on file)`;
  }).join(', ')}; ${codes.length} postal codes, ${codes.filter((record) => Object.values(record).some((ids) => ids.length > 1)).length} spanning more than one office in a chamber`);
}

function findHtmlFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findHtmlFiles(full));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found.sort();
}

/* The rules files name the regions and campaigns they accept in one-line lists inside small
   functions, and firestore.rules holds one postal pattern per region. These read them back. */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rulesList(rules, functionName) {
  const body = rules.match(new RegExp(`function ${functionName}\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\s*\\}`))?.[0] || '';
  const list = body.match(/\bin\s*\[([^\]]*)\]/)?.[1];
  return list === undefined ? null : [...list.matchAll(/'([^']*)'/g)].map((match) => match[1]);
}
function rulesPostalPattern(rules, regionCode) {
  const line = rules.match(new RegExp(`region == '${escapeRegex(regionCode)}' && code\\.matches\\('([^']+)'\\)`));
  return line?.[1]?.replace(/\\\\/g, '\\');
}

function extractProjectId(jsText) {
  return jsText.match(/\bprojectId\s*:\s*["']([^"']+)["']/)?.[1]?.trim() || '';
}

function resolveCampaignOperator(chaptersRegistry, { relPath, region, campaign }) {
  if (!chaptersRegistry || !Array.isArray(chaptersRegistry.chapters)) return 'official';
  const matchRel = relPath.replace(/\\/g, '/').match(/^public\/([a-z]{2})\/([^/]+)\/index\.html$/);
  const pathSuffix = matchRel ? `/${matchRel[1]}/${matchRel[2]}/` : '';
  const ch = chaptersRegistry.chapters.find((c) => c.region === region);
  if (ch && ch.campaigns?.some((entry) => entry.campaign === campaign || (pathSuffix && entry.url.endsWith(pathSuffix)))) {
    return ch.operator || 'official';
  }
  return 'official';
}

export function validateFirebasePageRules({
  relPath,
  declaredRegion,
  declaredCampaign,
  pattern,
  operator,
  firestoreRules,
  storageRules,
  firebaseConfigMeta,
  chapterProjectId,
  officialProjectId,
  rootFirestoreRules
}) {
  if (operator === 'chapter') {
    assert.ok(firebaseConfigMeta !== undefined,
      `${relPath} is an operator:"chapter" firebase page and must declare <meta name="firebase-config">`);
    assert.ok(chapterProjectId, `${relPath}: chapter firebase-config must declare a non-empty projectId`);
    if (officialProjectId) {
      assert.notEqual(chapterProjectId, officialProjectId,
        `${relPath}: chapter firebase-config projectId "${chapterProjectId}" must differ from official hub projectId`);
    }
    if (rootFirestoreRules) {
      const rootRegions = rulesList(rootFirestoreRules, 'isValidRegion') || [];
      assert.ok(!rootRegions.includes(declaredRegion),
        `root firebase/firestore.rules must not accept outside chapter region ${declaredRegion}`);
    }
  }

  assert.ok(rulesList(firestoreRules, 'isValidRegion')?.includes(declaredRegion),
    `isValidRegion() does not accept ${declaredRegion} for ${relPath}`);
  assert.ok(rulesList(firestoreRules, 'isValidCampaign')?.includes(declaredCampaign),
    `isValidCampaign() does not accept ${declaredCampaign} for ${relPath}`);
  assert.ok(rulesList(storageRules, 'isAcceptedRegion')?.includes(declaredRegion),
    `isAcceptedRegion() does not accept ${declaredRegion} for ${relPath}`);
  assert.ok(rulesList(storageRules, 'isAcceptedCampaign')?.includes(declaredCampaign),
    `isAcceptedCampaign() does not accept ${declaredCampaign} for ${relPath}`);
  assert.equal(rulesPostalPattern(firestoreRules, declaredRegion), pattern,
    `postal pattern for ${declaredRegion} in firestore.rules, for ${relPath}`);
}

// A fork that runs without Firebase may delete the firebase/ rules files; then there is nothing to keep in step.
const haveRules = existsSync(join(ROOT, 'firebase', 'firestore.rules')) && existsSync(join(ROOT, 'firebase', 'storage.rules'));
if (haveRules) {
  test('firebase/firestore.rules and firebase/storage.rules accept the same regions and campaigns', () => {
    const firestoreRules = read('firebase', 'firestore.rules');
    const storageRules = read('firebase', 'storage.rules');
    const regions = rulesList(firestoreRules, 'isValidRegion');
    const campaigns = rulesList(firestoreRules, 'isValidCampaign');
    assert.ok(regions?.length, 'isValidRegion() in firebase/firestore.rules lists no regions');
    assert.ok(campaigns?.length, 'isValidCampaign() in firebase/firestore.rules lists no campaigns');
    assert.deepEqual(rulesList(storageRules, 'isAcceptedRegion'), regions, 'isAcceptedRegion() in firebase/storage.rules');
    assert.deepEqual(rulesList(storageRules, 'isAcceptedCampaign'), campaigns, 'isAcceptedCampaign() in firebase/storage.rules');
    for (const code of regions) {
      assert.ok(rulesPostalPattern(firestoreRules, code), `isValidPostalCode() in firebase/firestore.rules has no line for ${code}`);
    }
  });
}

const publicDir = join(ROOT, 'public');
const campaignPages = findHtmlFiles(publicDir)
  .map((fullPath) => ({ fullPath, relPath: relative(ROOT, fullPath), html: readFileSync(fullPath, 'utf8') }))
  .filter(({ html }) => /<meta\s+name="region-pack"\s+content="[^"]+"/.test(html));

test('at least one campaign HTML page declares a region pack', () => {
  assert.ok(campaignPages.length > 0, 'no HTML file under public/ has <meta name="region-pack">');
});

const chaptersRegistry = existsSync(join(ROOT, 'public', 'chapters.json'))
  ? JSON.parse(read('public', 'chapters.json'))
  : null;
const officialCfgPath = join(ROOT, 'public', 'ny', 'human-review-first', 'firebase-config.js');
const officialProjectId = existsSync(officialCfgPath) ? extractProjectId(readFileSync(officialCfgPath, 'utf8')) : '';

test('federated chapter rules helper validates isolated chapter rules and refuses projectId collisions', () => {
  const sampleFs = `
    function isValidRegion(region) {
      return region is string && region in ['US-OH'];
    }
    function isValidCampaign(campaign) {
      return campaign is string && campaign in ['human-review-first'];
    }
    function isValidPostalCode(region, code) {
      return code is string && (
        (region == 'US-OH' && code.matches('^4[3-5][0-9]{3}$'))
      );
    }
  `;
  const sampleSt = `
    function isAcceptedRegion(region) {
      return region in ['US-OH'];
    }
    function isAcceptedCampaign(campaign) {
      return campaign in ['human-review-first'];
    }
  `;
  const rootFs = read('firebase', 'firestore.rules');

  validateFirebasePageRules({
    relPath: 'public/oh/human-review-first/index.html',
    declaredRegion: 'US-OH',
    declaredCampaign: 'human-review-first',
    pattern: '^4[3-5][0-9]{3}$',
    operator: 'chapter',
    firestoreRules: sampleFs,
    storageRules: sampleSt,
    firebaseConfigMeta: '../../oh/human-review-first/firebase-config.js',
    chapterProjectId: 'ohio-chapter-proj',
    officialProjectId: 'official-hub-proj',
    rootFirestoreRules: rootFs
  });

  assert.throws(() => validateFirebasePageRules({
    relPath: 'public/oh/human-review-first/index.html',
    declaredRegion: 'US-OH',
    declaredCampaign: 'human-review-first',
    pattern: '^4[3-5][0-9]{3}$',
    operator: 'chapter',
    firestoreRules: sampleFs,
    storageRules: sampleSt,
    firebaseConfigMeta: '../../oh/human-review-first/firebase-config.js',
    chapterProjectId: 'official-hub-proj',
    officialProjectId: 'official-hub-proj',
    rootFirestoreRules: rootFs
  }), /must differ from official hub projectId/);

  assert.throws(() => validateFirebasePageRules({
    relPath: 'public/oh/human-review-first/index.html',
    declaredRegion: 'US-OH',
    declaredCampaign: 'human-review-first',
    pattern: '^4[3-5][0-9]{3}$',
    operator: 'chapter',
    firestoreRules: sampleFs,
    storageRules: sampleSt,
    firebaseConfigMeta: undefined,
    chapterProjectId: 'ohio-chapter-proj',
    officialProjectId: 'official-hub-proj',
    rootFirestoreRules: rootFs
  }), /must declare <meta name="firebase-config">/);
});

for (const { fullPath, relPath, html } of campaignPages) {
  test(`${relPath}: region-pack exists, intake-mode is valid, and region, campaign and postal patterns agree`, () => {
    const packPath = html.match(/<meta\s+name="region-pack"\s+content="([^"]+)"/)?.[1];
    assert.ok(packPath, `${relPath} has no <meta name="region-pack">`);
    const file = packPath.startsWith('/')
      ? join(publicDir, packPath.slice(1))
      : resolve(dirname(fullPath), packPath);
    assert.ok(existsSync(file), `${packPath} (resolved from ${relPath}) does not exist under public/`);
    const pack = JSON.parse(readFileSync(file, 'utf8'));
    const pattern = pack.postal.pattern;
    const boundsPath = html.match(/<meta\s+name="region-bounds"\s+content="([^"]+)"/)?.[1];
    if (boundsPath) {
      const boundsFile = boundsPath.startsWith('/')
        ? join(publicDir, boundsPath.slice(1))
        : resolve(dirname(fullPath), boundsPath);
      assert.ok(existsSync(boundsFile), `${boundsPath} (resolved from ${relPath}) does not exist under public/`);
      const bounds = JSON.parse(readFileSync(boundsFile, 'utf8'));
      assert.equal(bounds.region, pack.region.code, `<meta name="region-bounds"> in ${relPath} against ${packPath}`);
    }
    const declaredRegion = html.match(/<meta\s+name="region"\s+content="([^"]*)"/)?.[1];
    const declaredCampaign = html.match(/<meta\s+name="campaign"\s+content="([^"]*)"/)?.[1];
    // A page that names a region must name its pack's region, or app.js refuses the pack.
    if (declaredRegion !== undefined) {
      assert.equal(declaredRegion, pack.region.code, `<meta name="region"> in ${relPath} against ${packPath}`);
    }

    const modeMeta = html.match(/<meta\s+name="intake-mode"\s+content="([^"]+)"/)?.[1];
    if (modeMeta !== undefined) {
      assert.ok(modeMeta === 'firebase' || modeMeta === 'static',
        `${relPath}: intake-mode must be "firebase" or "static", got ${JSON.stringify(modeMeta)}`);
    }
    const mode = modeMeta || 'firebase';

    for (const id of ['zip-code', 'static-zip-code']) {
      const field = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0] || '';
      if (field) {
        assert.equal(field.match(/\bpattern="([^"]+)"/)?.[1], pattern, `pattern on #${id} in ${relPath}`);
      }
    }

    const activeHtml = html.replace(/<!--[\s\S]*?-->/g, '');
    const firebaseConfigMeta = activeHtml.match(/<meta\s+name="firebase-config"\s+content="([^"]+)"/)?.[1];
    let chapterProjectId = '';
    if (firebaseConfigMeta !== undefined) {
      assert.ok(!/^[a-z][a-z0-9+.-]*:/i.test(firebaseConfigMeta) && !firebaseConfigMeta.startsWith('//'),
        `${relPath}: <meta name="firebase-config"> must be a relative or root-relative path inside public/`);
      assert.match(firebaseConfigMeta, /\.(?:m?js)$/,
        `${relPath}: <meta name="firebase-config"> must point to a .js or .mjs file`);
      const cfgFile = firebaseConfigMeta.startsWith('/')
        ? join(publicDir, firebaseConfigMeta.slice(1))
        : resolve(dirname(fullPath), firebaseConfigMeta);
      assert.ok(cfgFile.startsWith(publicDir + '/') || cfgFile === publicDir,
        `${relPath}: <meta name="firebase-config"> escapes public/`);
      assert.ok(existsSync(cfgFile), `${firebaseConfigMeta} (resolved from ${relPath}) does not exist under public/`);
      const cfgText = readFileSync(cfgFile, 'utf8');
      assert.ok(/\bFIREBASE_CONFIG\b/.test(cfgText),
        `${firebaseConfigMeta} must export FIREBASE_CONFIG`);
      chapterProjectId = extractProjectId(cfgText);
    }

    if (mode === 'firebase') {
      const zipField = html.match(/<input\b[^>]*\bid="zip-code"[^>]*>/)?.[0] || '';
      assert.ok(zipField, `${relPath} is in firebase mode but has no #zip-code input`);
      assert.ok(declaredRegion, `${relPath} is in firebase mode but has no <meta name="region">`);
      assert.match(declaredCampaign || '', /^[a-z][a-z0-9-]{0,31}$/,
        `${relPath} is in firebase mode and needs <meta name="campaign"> (lower-case letters, digits and hyphens)`);

      const operator = resolveCampaignOperator(chaptersRegistry, {
        relPath,
        region: declaredRegion,
        campaign: declaredCampaign
      });
      const rootFs = read('firebase', 'firestore.rules');
      let firestoreRules = rootFs;
      let storageRules = read('firebase', 'storage.rules');

      if (operator === 'chapter') {
        const pathMatch = relPath.replace(/\\/g, '/').match(/^public\/([a-z]{2})\/([^/]+)\/index\.html$/);
        assert.ok(pathMatch, `${relPath} must live under public/<st>/<slug>/index.html`);
        const chapterPrefix = `${pathMatch[1]}-${pathMatch[2]}`;
        const chapterFsPath = join(ROOT, 'firebase', 'chapters', `${chapterPrefix}.firestore.rules`);
        const chapterStPath = join(ROOT, 'firebase', 'chapters', `${chapterPrefix}.storage.rules`);
        assert.ok(existsSync(chapterFsPath), `Missing federated rules file firebase/chapters/${chapterPrefix}.firestore.rules`);
        assert.ok(existsSync(chapterStPath), `Missing federated rules file firebase/chapters/${chapterPrefix}.storage.rules`);
        firestoreRules = readFileSync(chapterFsPath, 'utf8');
        storageRules = readFileSync(chapterStPath, 'utf8');
      }

      validateFirebasePageRules({
        relPath,
        declaredRegion,
        declaredCampaign,
        pattern,
        operator,
        firestoreRules,
        storageRules,
        firebaseConfigMeta,
        chapterProjectId,
        officialProjectId,
        rootFirestoreRules: rootFs
      });
    }
  });
}

for (const line of summaries) console.log(line);
if (failures.length) {
  console.error(`\n${failures.length} FAILED, ${passed} passed\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}
console.log(`All ${passed} region checks passed.`);
