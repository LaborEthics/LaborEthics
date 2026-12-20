/* Checks public/receipt-checks.js, the shared checks for primary-source receipts, against the
   case table in tests/fixtures/receipt_check_cases.json. The campaigns repository runs its issue
   triage against a byte-for-byte copy of the same table, so both sides answer to the same cases.

   Run from the project root, no install needed:
       node tests/test_receipt_checks.mjs

   Four parts:
     1. The case table itself: every section present, case names unique, every problem code and
        both outcomes of every yes/no check covered.
     2. One test per table case, for inspect() and for each single-value check.
     3. Behaviour the table cannot express in JSON: missing arguments, repeated calls, junk
        options, redactContacts() removing every contact inspect() reports, and
        storableHttpsUrl() writing a link in the form firebase/firestore.rules accepts.
     4. The module is pure and shared: no browser global or brand in its source, no import
        except ./campaign.js, a clean import in a Node process where touching any browser
        global throws, and one implementation of safeHttpsUrl() and isValidIsoDate(). */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const MODULE_URL = pathToFileURL(join(ROOT, 'public', 'receipt-checks.js')).href;
const TABLE_PATH = join(ROOT, 'tests', 'fixtures', 'receipt_check_cases.json');

const checks = await import(MODULE_URL);
const campaign = await import(pathToFileURL(join(ROOT, 'public', 'campaign.js')).href);
const source = read('public', 'receipt-checks.js');
const tableBytes = readFileSync(TABLE_PATH);
const table = JSON.parse(tableBytes.toString('utf8'));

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

const PROBLEM_CODES = ['needs-https', 'http-only', 'shortener', 'linkedin', 'contact'];
const LISTS = ['httpsUrls', 'httpOnlyUrls', 'shortenerUrls', 'linkedinUrls', 'emails', 'phones'];
const RETURN_KEYS = ['ok', 'problems', ...LISTS];
const codesOf = (report) => report.problems.map((problem) => problem.code);

/* Each single-value section of the table, with how its cases are run. */
const SINGLE_VALUE_CHECKS = [
  ['safeHttpsUrl', (c) => checks.safeHttpsUrl(c.value)],
  ['hasUnsafeMarkup', (c) => checks.hasUnsafeMarkup(c.text)],
  ['isPersonalLinkedin', (c) => checks.isPersonalLinkedin(c.value)],
  ['hasEllipsisSplice', (c) => checks.hasEllipsisSplice(c.text)],
  ['isValidIsoDate', (c) => checks.isValidIsoDate(c.value)],
  ['redactContacts', (c) => checks.redactContacts(c.text, c.options)]
];
const YES_NO_SECTIONS = ['hasUnsafeMarkup', 'isPersonalLinkedin', 'hasEllipsisSplice', 'isValidIsoDate'];
const SECTIONS = ['inspect', ...SINGLE_VALUE_CHECKS.map(([section]) => section)];

/* 1. The case table. */

test('case table has every section, with unique case names', () => {
  for (const section of SECTIONS) {
    assert.ok(Array.isArray(table[section]) && table[section].length > 0, `missing or empty section "${section}"`);
    const names = table[section].map((c) => c.name);
    assert.ok(names.every((name) => typeof name === 'string' && name.trim() !== ''), `unnamed case in "${section}"`);
    const repeated = names.filter((name, idx) => names.indexOf(name) !== idx);
    assert.deepEqual(repeated, [], `repeated case name in "${section}"`);
  }
});

test('case table spells inspect() expectations with known keys and codes only', () => {
  for (const c of table.inspect) {
    const unknownKeys = Object.keys(c.expect).filter((key) => !['ok', 'codes', ...LISTS].includes(key));
    assert.deepEqual(unknownKeys, [], `unknown expect key in "${c.name}"`);
    assert.equal(typeof c.expect.ok, 'boolean', `expect.ok in "${c.name}"`);
    const unknownCodes = c.expect.codes.filter((code) => !PROBLEM_CODES.includes(code));
    assert.deepEqual(unknownCodes, [], `unknown problem code in "${c.name}"`);
  }
});

test('case table covers every problem code and both outcomes of every yes/no check', () => {
  const seen = new Set(table.inspect.flatMap((c) => c.expect.codes));
  assert.deepEqual(PROBLEM_CODES.filter((code) => !seen.has(code)), [], 'problem codes with no inspect() case');
  for (const list of LISTS) {
    assert.ok(table.inspect.some((c) => (c.expect[list] || []).length > 0), `no inspect() case fills ${list}`);
  }
  for (const section of YES_NO_SECTIONS) {
    assert.ok(table[section].some((c) => c.expect === true), `no "true" case in ${section}`);
    assert.ok(table[section].some((c) => c.expect === false), `no "false" case in ${section}`);
  }
});

/* 2. One test per table case. */

test('module exports the receipt-check API and nothing else', () => {
  assert.deepEqual(Object.keys(checks).sort(), [
    'SHORTENER_HOSTS',
    'STORED_HTTPS_URL_MAX_LENGTH',
    'STORED_HTTPS_URL_PATTERN',
    'hasEllipsisSplice',
    'hasUnsafeMarkup',
    'inspect',
    'isPersonalLinkedin',
    'isValidIsoDate',
    'redactContacts',
    'safeHttpsUrl',
    'storableHttpsUrl'
  ]);
  assert.ok(checks.SHORTENER_HOSTS instanceof Set);
  assert.equal(typeof checks.STORED_HTTPS_URL_PATTERN, 'string');
  assert.equal(typeof checks.STORED_HTTPS_URL_MAX_LENGTH, 'number');
  const constants = ['SHORTENER_HOSTS', 'STORED_HTTPS_URL_PATTERN', 'STORED_HTTPS_URL_MAX_LENGTH'];
  for (const [name, value] of Object.entries(checks)) {
    if (!constants.includes(name)) assert.equal(typeof value, 'function', name);
  }
});

test('SHORTENER_HOSTS matches the table, and every host is reported over https and http', () => {
  assert.deepEqual([...checks.SHORTENER_HOSTS].sort(), [...table.shortenerHosts].sort());
  const fullSource = 'https://terms.example.org/candidate-terms';
  for (const host of table.shortenerHosts) {
    for (const scheme of ['https', 'http']) {
      const short = `${scheme}://${host}/specimen`;
      const alone = checks.inspect(short);
      assert.deepEqual(codesOf(alone), ['needs-https', 'shortener'], `${short} alone`);
      assert.deepEqual(alone.shortenerUrls, [short], `${short} alone`);
      const beside = checks.inspect(`${short} and ${fullSource}`);
      assert.deepEqual(codesOf(beside), ['shortener'], `${short} beside a full source`);
      assert.deepEqual(beside.shortenerUrls, [short], `${short} beside a full source`);
      assert.deepEqual(beside.httpsUrls, [fullSource], `${short} beside a full source`);
      assert.ok(beside.problems[0].message.includes(short), 'the shortener message names the link');
    }
  }
});

for (const c of table.inspect) {
  test(`inspect: ${c.name}`, () => {
    const report = checks.inspect(c.text, c.options);
    assert.deepEqual(Object.keys(report), RETURN_KEYS, 'return shape');
    assert.equal(report.ok, c.expect.ok, 'ok');
    assert.equal(report.ok, report.problems.length === 0, 'ok is true exactly when problems is empty');
    assert.deepEqual(codesOf(report), c.expect.codes, 'problem codes, in order');
    for (const problem of report.problems) {
      assert.deepEqual(Object.keys(problem), ['code', 'message'], 'problem shape');
      assert.ok(typeof problem.message === 'string' && problem.message.trim() !== '', 'problem message');
      assert.equal(checks.hasUnsafeMarkup(problem.message), false, 'problem message is plain text');
    }
    for (const list of LISTS) {
      assert.deepEqual(report[list], c.expect[list] || [], list);
    }
    assert.deepEqual(checks.inspect(c.text, c.options), report, 'same answer on a second call');
  });
}

for (const [section, run] of SINGLE_VALUE_CHECKS) {
  for (const c of table[section]) {
    test(`${section}: ${c.name}`, () => {
      assert.strictEqual(run(c), c.expect);
      assert.strictEqual(run(c), c.expect, 'same answer on a second call');
    });
  }
}

/* 3. Behaviour the table cannot express in JSON. */

test('inspect() and the single-value checks accept missing and non-text arguments', () => {
  assert.deepEqual(codesOf(checks.inspect()), ['needs-https']);
  assert.deepEqual(codesOf(checks.inspect(undefined, {})), ['needs-https']);
  assert.deepEqual(codesOf(checks.inspect(undefined, { requireLink: false })), []);
  assert.deepEqual(codesOf(checks.inspect(42, null)), ['needs-https']);
  // Only an explicit false turns the link requirement off.
  for (const requireLink of [undefined, null, 0, '', true]) {
    assert.deepEqual(codesOf(checks.inspect('', { requireLink })), ['needs-https'], `requireLink: ${String(requireLink)}`);
  }
  assert.equal(checks.hasUnsafeMarkup(), false);
  assert.equal(checks.hasEllipsisSplice(), false);
  assert.equal(checks.isPersonalLinkedin(), false);
  assert.equal(checks.isValidIsoDate(), false);
  assert.equal(checks.safeHttpsUrl(), '');
  assert.equal(checks.redactContacts(), '');
});

test('exemptEmailDomains ignores junk and never exempts more than the exact domain', () => {
  const text = 'recruiter@staffing.example https://terms.example.org/candidate-terms';
  const junk = [
    'staffing.example',
    { 0: 'staffing.example', length: 1 },
    [],
    ['', '   ', '@', null, undefined, 7, {}],
    ['example', '.example', 'affing.example', 'mail.staffing.example']
  ];
  for (const exemptEmailDomains of junk) {
    const report = checks.inspect(text, { exemptEmailDomains });
    assert.deepEqual(report.emails, ['recruiter@staffing.example'], JSON.stringify(exemptEmailDomains));
    assert.equal(
      checks.redactContacts(text, { exemptEmailDomains }),
      '[email removed] https://terms.example.org/candidate-terms',
      JSON.stringify(exemptEmailDomains)
    );
  }
  for (const exemptEmailDomains of [['staffing.example'], ['  @STAFFING.example  ']]) {
    assert.deepEqual(checks.inspect(text, { exemptEmailDomains }).emails, [], JSON.stringify(exemptEmailDomains));
    assert.equal(checks.redactContacts(text, { exemptEmailDomains }), text, JSON.stringify(exemptEmailDomains));
  }
});

test('redactContacts() removes every contact inspect() reports', () => {
  for (const c of table.inspect) {
    const redacted = checks.redactContacts(c.text, c.options);
    const after = checks.inspect(redacted, c.options);
    assert.deepEqual(after.emails, [], `emails left in "${c.name}"`);
    assert.deepEqual(after.phones, [], `phone numbers left in "${c.name}"`);
    assert.ok(!codesOf(after).includes('contact'), `contact problem left in "${c.name}"`);
  }
});

/* storableHttpsUrl(): the stored form of a link. These cases are not in the shared case table
   because issue triage in the campaigns repository has no stored form to check. */

const STORABLE_CASES = [
  ['a plain address', 'https://jobs.example.org/posting/4821', 'https://jobs.example.org/posting/4821'],
  ['surrounding spaces are trimmed and a bare host gains its slash', '  https://example.org  ', 'https://example.org/'],
  ['a host in capitals is written in lower case', 'https://Example.ORG/Careers', 'https://example.org/Careers'],
  ['a space becomes a percent-escape', 'https://example.org/open roles?q=a b', 'https://example.org/open%20roles?q=a%20b'],
  ['an accented letter becomes percent-escapes', 'https://example.org/caf\u00e9', 'https://example.org/caf%C3%A9'],
  ['an international host takes its ASCII form', 'https://b\u00fccher.example/', 'https://xn--bcher-kva.example/'],
  ['quote marks and angle brackets become percent-escapes', 'https://example.org/<b>"x"', 'https://example.org/%3Cb%3E%22x%22'],
  ['a backtick and a backslash left in a query are escaped', 'https://example.org/a?b=`c\\d', 'https://example.org/a?b=%60c%5Cd'],
  ['a direction-override character becomes percent-escapes', 'https://example.org/\u202egro', 'https://example.org/%E2%80%AEgro'],
  ['brackets, an apostrophe, a port and a fragment survive', "https://jobs.example.org:8443/p?filter[state]=OH#pay", "https://jobs.example.org:8443/p?filter[state]=OH#pay"],
  ['a link of exactly the stored maximum', `https://example.org/${'a'.repeat(480)}`, `https://example.org/${'a'.repeat(480)}`],
  ['a link one character over the stored maximum', `https://example.org/${'a'.repeat(481)}`, ''],
  ['http:// only', 'http://example.org/', ''],
  ['a scheme in capitals', 'HTTPS://example.org/', ''],
  ['a javascript: address', 'javascript:alert(1)', ''],
  ['a user part before the host', 'https://example.org@other.example/', ''],
  ['an address written as numbers in brackets', 'https://[::1]/', ''],
  ['a host with an underscore', 'https://a_b.example.org/', ''],
  ['text before the address', 'see https://example.org/a', ''],
  ['an empty value', '', ''],
  ['a value that is not text', 42, '']
];

for (const [name, input, expected] of STORABLE_CASES) {
  test(`storableHttpsUrl(): ${name}`, () => {
    assert.equal(checks.storableHttpsUrl(input), expected);
  });
}

test('storableHttpsUrl() returns only what its own pattern and length limit accept', () => {
  const pattern = new RegExp(checks.STORED_HTTPS_URL_PATTERN);
  const outputs = STORABLE_CASES.map(([, input]) => checks.storableHttpsUrl(input)).filter(Boolean);
  assert.ok(outputs.length >= 10, 'accepted cases present');
  for (const output of outputs) {
    assert.match(output, pattern);
    assert.ok(output.length <= checks.STORED_HTTPS_URL_MAX_LENGTH, output);
    assert.equal(checks.storableHttpsUrl(output), output, 'a stored link is stored unchanged');
    assert.doesNotMatch(output, /[^\x21-\x7e]|["<>`\\]/, 'printable ASCII without quote, bracket, backtick or backslash');
  }
});

test('storableHttpsUrl() honours a shorter limit and survives missing arguments', () => {
  assert.equal(checks.storableHttpsUrl('https://example.org/abcdef', 20), '');
  assert.equal(checks.storableHttpsUrl('https://example.org/a', 21), 'https://example.org/a');
  assert.equal(checks.storableHttpsUrl(), '');
  assert.equal(checks.storableHttpsUrl(null), '');
});

test('stored-link pattern and length are the ones firebase/firestore.rules enforces', () => {
  const rules = read('firebase', 'firestore.rules');
  const helper = rules.match(/function isEmptyOrHttpsUrl\(data, field, maxLen\) \{[\s\S]*?\n    \}/);
  assert.ok(helper, 'isEmptyOrHttpsUrl() found in firebase/firestore.rules');
  const literal = helper[0].match(/\.matches\('([^']+)'\)/);
  assert.ok(literal, 'pattern found in isEmptyOrHttpsUrl()');
  // A rules string and a JavaScript string both write one backslash as two.
  assert.equal(literal[1].replaceAll('\\\\', '\\'), checks.STORED_HTTPS_URL_PATTERN);
  const jsLiteral = source.match(/^export const STORED_HTTPS_URL_PATTERN = '([^']+)';$/m);
  assert.ok(jsLiteral, 'pattern literal found in public/receipt-checks.js');
  assert.equal(jsLiteral[1], literal[1], 'the two source files hold the same characters');
  assert.match(rules, new RegExp(`isEmptyOrHttpsUrl\\(data, 'sourceUrl', ${checks.STORED_HTTPS_URL_MAX_LENGTH}\\)`));
});

/* 4. Pure and shared. */

test('source names no browser global', () => {
  assert.ok(!source.includes('window.'), 'window. reference');
  assert.ok(!source.includes('document.'), 'document. reference');
  // Comments count too: the file has no reason to name any of these.
  const named = source.match(/\b(?:window|document|navigator|location|localStorage|sessionStorage|globalThis|self)\b/g) || [];
  assert.deepEqual(named, [], 'browser globals named in public/receipt-checks.js');
});

test('source imports nothing except ./campaign.js', () => {
  const specifiers = [
    ...source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g)
  ].map((match) => match[1]);
  assert.deepEqual([...new Set(specifiers)], ['./campaign.js']);
  assert.doesNotMatch(source, /\brequire\s*\(/);
  assert.doesNotMatch(source, /\bimport\s*\(/, 'no dynamic import');
});

test('source hardcodes no brand, region or campaign', () => {
  assert.doesNotMatch(source, /labor\s*ethics/i, 'brand');
  // Region codes and campaign slugs come from the packs this checkout ships.
  const packNames = (folder) => [
    ...new Set(
      readdirSync(join(ROOT, 'public', folder))
        .filter((name) => name.endsWith('.json'))
        .map((name) => name.split('.')[0])
    )
  ];
  const regions = packNames('regions');
  const slugs = packNames('campaigns');
  assert.ok(regions.length > 0, 'expected at least one region pack to compare against');
  assert.ok(slugs.length > 0, 'expected at least one synced campaign pack to compare against');
  const lower = source.toLowerCase();
  for (const region of regions) {
    assert.ok(!lower.includes(region.toLowerCase()), `region code "${region.toUpperCase()}"`);
  }
  for (const slug of slugs) {
    assert.ok(!lower.includes(slug.toLowerCase()), `campaign slug "${slug}"`);
  }
});

/* The child process first confirms it has no window or document, then makes every browser
   global throw when read, and only then imports the module and runs the whole table. */
const PLAIN_NODE_SCRIPT = `
import { readFileSync } from 'node:fs';
const [moduleUrl, tablePath] = process.argv.slice(1);
if (typeof window !== 'undefined' || typeof document !== 'undefined') {
  throw new Error('expected a Node process with no window or document');
}
const touched = [];
for (const name of ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'self', 'top', 'parent', 'frames']) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      touched.push(name);
      throw new Error('public/receipt-checks.js read the browser global "' + name + '"');
    }
  });
}
const checks = await import(moduleUrl);
const table = JSON.parse(readFileSync(tablePath, 'utf8'));
const out = {
  exports: Object.keys(checks).sort(),
  shortenerHosts: [...checks.SHORTENER_HOSTS],
  inspect: table.inspect.map((c) => checks.inspect(c.text, c.options)),
  safeHttpsUrl: table.safeHttpsUrl.map((c) => checks.safeHttpsUrl(c.value)),
  hasUnsafeMarkup: table.hasUnsafeMarkup.map((c) => checks.hasUnsafeMarkup(c.text)),
  isPersonalLinkedin: table.isPersonalLinkedin.map((c) => checks.isPersonalLinkedin(c.value)),
  hasEllipsisSplice: table.hasEllipsisSplice.map((c) => checks.hasEllipsisSplice(c.text)),
  isValidIsoDate: table.isValidIsoDate.map((c) => checks.isValidIsoDate(c.value)),
  redactContacts: table.redactContacts.map((c) => checks.redactContacts(c.text, c.options)),
  touched
};
process.stdout.write(JSON.stringify(out));
`;

test('module imports and runs in plain Node with no DOM globals', () => {
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', PLAIN_NODE_SCRIPT, MODULE_URL, TABLE_PATH], {
    encoding: 'utf8'
  });
  assert.equal(res.status, 0, `child process failed:\n${res.stderr}`);
  const out = JSON.parse(res.stdout);
  assert.deepEqual(out.touched, [], 'browser globals read');
  assert.deepEqual(out.exports, Object.keys(checks).sort());
  assert.deepEqual(out.shortenerHosts, [...checks.SHORTENER_HOSTS]);
  assert.deepEqual(out.inspect, table.inspect.map((c) => checks.inspect(c.text, c.options)));
  for (const [section, run] of SINGLE_VALUE_CHECKS) {
    assert.deepEqual(out[section], table[section].map((c) => run(c)), section);
    assert.deepEqual(out[section], table[section].map((c) => c.expect), section);
  }
});

test('safeHttpsUrl() and isValidIsoDate() are the public/campaign.js implementations', () => {
  assert.strictEqual(checks.safeHttpsUrl, campaign.safeHttpsUrl);
  assert.strictEqual(checks.isValidIsoDate, campaign.isValidIsoDate);
});

test('unsafe-markup pattern is the one public/campaign.js uses', () => {
  const pattern = (text, file) => {
    const found = text.match(/^const UNSAFE_MARKUP = (\/.+\/[a-z]*);$/m);
    assert.ok(found, `no UNSAFE_MARKUP pattern found in ${file}`);
    return found[1];
  };
  assert.equal(pattern(source, 'public/receipt-checks.js'), pattern(read('public', 'campaign.js'), 'public/campaign.js'));
});

/* 5. Non-conflicting security & ReDoS regression checks (fixture table kept intact). */

test('LinkedIn normalization catches port, backslash, double-slash, encoded, /pub/, and punctuation boundaries', () => {
  const badUrls = [
    'https://linkedin.com:443/in/jane-doe',
    'https://linkedin.com/in\\jane-doe',
    'https://www.linkedin.com.//in//jane-doe',
    'https://linkedin.com/%69n/jane-doe',
    'https://www.linkedin.com/pub/jane-doe/1/2/3'
  ];
  for (const url of badUrls) {
    assert.equal(checks.isPersonalLinkedin(url), true, `isPersonalLinkedin: ${url}`);
    const report = checks.inspect(url);
    assert.ok(codesOf(report).includes('linkedin'), `inspect codes for ${url}: ${codesOf(report)}`);
  }

  for (const text of [
    'see,linkedin.com/in/jane-doe',
    'ref:linkedin.com/in/jane-doe',
    '[linkedin.com/in/jane-doe]',
    '`linkedin.com/in/jane-doe`',
    'linkedin.com/pub/jane-doe/1/2/3',
    'linkedin.com/in\\jane-doe'
  ]) {
    const report = checks.inspect(text, { requireLink: false });
    assert.ok(codesOf(report).includes('linkedin'), `bare linkedin in "${text}"`);
  }
});

test('trailing dot on shortener host is caught', () => {
  const report = checks.inspect('https://bit.ly./specimen');
  assert.ok(codesOf(report).includes('shortener'));
  assert.deepEqual(report.shortenerUrls, ['https://bit.ly./specimen']);
});

test('zero-width characters do not evade email detection or redaction', () => {
  const obfuscated = 'Contact rec\u200Bruiter@staffing.example or a\u200Db\uFEFF@example.test.';
  const report = checks.inspect(obfuscated, { requireLink: false });
  assert.ok(codesOf(report).includes('contact'));
  assert.deepEqual(report.emails, ['recruiter@staffing.example', 'ab@example.test']);
  const redacted = checks.redactContacts(obfuscated);
  assert.equal(redacted, 'Contact [email removed] or [email removed].');
  assert.deepEqual(checks.inspect(redacted, { requireLink: false }).emails, []);
});

test('EMAIL_PATTERN stays fast on 20k chars without @ (ReDoS guard)', () => {
  const payload = 'a'.repeat(20000);
  const start = performance.now();
  const report = checks.inspect(payload, { requireLink: false });
  const elapsedMs = performance.now() - start;
  assert.equal(report.ok, true);
  assert.ok(elapsedMs < 50, `inspect(20k chars) took ${elapsedMs.toFixed(1)} ms (>= 50 ms)`);
});

test('phone pattern catches tel:+1 E.164, preserves outer parens, and stays fast on 20k digits', () => {
  const tel = checks.inspect('Dial tel:+15555550147 now.', { requireLink: false });
  assert.deepEqual(tel.phones, ['+15555550147']);
  assert.equal(checks.redactContacts('Dial tel:+15555550147 now.'), 'Dial tel:[phone removed] now.');

  assert.equal(checks.redactContacts('Call (555-555-0143) today.'), 'Call ([phone removed]) today.');
  assert.equal(checks.redactContacts('Call (555)555-0149 today.'), 'Call [phone removed] today.');

  const digits = '5'.repeat(20000);
  const start = performance.now();
  const report = checks.inspect(digits, { requireLink: false });
  const elapsedMs = performance.now() - start;
  assert.equal(report.ok, true);
  assert.ok(elapsedMs < 50, `inspect(20k digits) took ${elapsedMs.toFixed(1)} ms (>= 50 ms)`);
});

if (failures.length) {
  console.error(`\n${failures.length} receipt check test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`Case table sha256: ${createHash('sha256').update(tableBytes).digest('hex')}`);
console.log(`All ${passed} receipt check tests passed.`);
