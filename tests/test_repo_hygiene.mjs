/* Checks that nothing private is tracked by git or about to be added: no signer data, no
   credentials, no working notes, no paths from someone's own computer. It also checks that the
   test fixtures use made-up people only. AGENTS.md section 3 is the filing rule this protects.

   Run from the project root, no install needed:
       node tests/test_repo_hygiene.mjs

   It reads the files git tracks plus the untracked files git would offer to add (ignored files
   are left alone, so your own .local/ folder is never read). Outside a git checkout it has
   nothing to compare against and skips. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024
});
if (listed.error || listed.status !== 0) {
  console.log('Skipped repo hygiene checks: not a git checkout (or git is not installed).');
  process.exit(0);
}
// A file deleted on disk but not yet committed is still listed; there is nothing left to publish.
const files = listed.stdout.split('\0').filter((rel) => rel && existsSync(join(ROOT, rel)));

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
const none = (found, message) => assert.ok(found.length === 0, `${message}\n${found.slice(0, 12).join('\n')}`);

/* 1. Files that must never be published, by path. Keep in step with .gitignore. */
const PRIVATE_PATHS = [
  [/^\.local\//, 'private working folder'],
  [/^\.claude\//, 'AI assistant session folder'],
  [/^\.impeccable\//, 'design review tooling folder'],
  [/handoff[^/]*\.md$/i, 'AI handoff note'],
  [/(^|\/)\.env(\.(?!example$)[^/]+)?$/, 'environment file'],
  [/(^|\/)\.firebaserc$/, 'file naming your own Firebase project'],
  [/service-?account[^/]*\.json$/i, 'service-account key'],
  [/-firebase-adminsdk-[^/]*\.json$/i, 'service-account key'],
  [/credentials[^/]*\.json$/i, 'credentials file'],
  [/\.(pem|key|p12|pfx)$/i, 'private key'],
  [/(^|\/)firestore-submissions-[^/]*\.json$/, 'signer data export'],
  [/(^|\/)firestore-volunteers-[^/]*\.json$/, 'volunteer data export'],
  [/(^|\/)draft-signals-desk-[^/]*\.json$/, 'signal review desk file'],
  [/-petition-\d{4}-\d{2}-\d{2}[^/]*\.json$/, 'signer data export'],
  [/-volunteers-\d{4}-\d{2}-\d{2}[^/]*\.json$/, 'volunteer data export'],
  [/(^|\/)district-evidence-[^/]*\.(html|csv)$/, 'district evidence briefing'],
  [/-district-counts[^/]*\.csv$/, 'organizer desk export'],
  [/-redacted[^/]*\.png$/, 'screenshot from a signer'],
  [/(^|\/)(firebase|firestore|storage|ui|pubsub|database)-debug\.log/, 'emulator log']
];

test('no private, signer-data or credential file is tracked or waiting to be added', () => {
  const found = [];
  for (const rel of files) {
    const hit = PRIVATE_PATHS.find(([pattern]) => pattern.test(rel));
    if (hit) found.push(`  ${rel}  (${hit[1]})`);
  }
  none(found, 'Move these to .local/ or outside the repository, and never commit them:');
});

test('organizer tools stay out of the deployed public/ folder', () => {
  const toolNames = new Set(
    files
      .filter((rel) => rel.startsWith('tools/'))
      .map((rel) => basename(rel))
      .filter((name) => name !== 'index.html' && name !== 'README.md')
  );
  const found = files
    .filter((rel) => {
      if (!rel.startsWith('public/')) return false;
      if (toolNames.has(basename(rel)) || /(^|\/)tools\//.test(rel.slice('public/'.length))) return true;
      if (rel.endsWith('.html')) {
        const html = readFileSync(join(ROOT, rel), 'utf8');
        if (/manage-submissions\.css|\bdesk-workspace\b/.test(html)) return true;
      }
      return false;
    })
    .map((rel) => `  ${rel}`);
  none(found, 'These look like organizer tools inside public/, which is served to everyone:');
});

/* 2. Text that must never be published, by content. */
const TEXT_FILE = /\.(md|mjs|js|json|html|css|yml|yaml|py|rules|txt|svg|webmanifest|toml|sh)$|(^|\/)(LICENSE|CODEOWNERS|\.gitignore|\.gitattributes)$/;
const texts = files
  .filter((rel) => TEXT_FILE.test(rel) && statSync(join(ROOT, rel)).size < 4 * 1024 * 1024)
  .map((rel) => [rel, readFileSync(join(ROOT, rel), 'utf8')]);

function linesMatching(pattern, { skip = () => false } = {}) {
  const found = [];
  for (const [rel, text] of texts) {
    if (skip(rel)) continue;
    text.split('\n').forEach((line, index) => {
      if (pattern.test(line)) found.push(`  ${rel}:${index + 1}`);
    });
  }
  return found;
}

test('no path from a contributor\'s own computer', () => {
  // A named home folder or a mounted drive. Write placeholders such as /path/to/key.json instead.
  const found = linesMatching(/(\/Users\/|\/home\/)[A-Za-z0-9._-]+\/|\/Volumes\/[^/\s"'`]+\/|\b[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/);
  none(found, 'These lines name a folder on someone\'s own computer:');
});

test('no private key, access token or service-account body', () => {
  const found = linesMatching(
    /-----BEGIN [A-Z ]*PRIVATE KEY-----|"private_key"\s*:\s*"|"type"\s*:\s*"service_account"|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bya29\.[A-Za-z0-9._-]{20,}/
  );
  none(found, 'These lines look like a secret. Remove it, then revoke it where it was issued:');
});

test('a Firebase web API key appears only in a page\'s own firebase-config file', () => {
  // The web config is a public identifier, and a campaign page may ship one. Anywhere else it is
  // someone's project leaking into shared code, docs or tests.
  const found = linesMatching(/\bAIza[0-9A-Za-z_-]{30,}/, {
    skip: (rel) => /^public\/(.*\/)?firebase-config\.m?js$/.test(rel)
  });
  none(found, 'Use a placeholder such as "<YOUR_API_KEY>" here:');
});

/* 3. Fixtures are made-up people. */
const RESERVED_EMAIL_DOMAIN = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost)$/i;

test('every email address in tests/fixtures/ uses a reserved example domain', () => {
  const found = [];
  for (const [rel, text] of texts) {
    if (!rel.startsWith('tests/fixtures/')) continue;
    for (const [, domain] of text.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)) {
      if (!RESERVED_EMAIL_DOMAIN.test(domain)) found.push(`  ${rel}: @${domain}`);
    }
  }
  none(found, 'Fixtures must not hold real addresses. Use example.org or a name ending in .example:');
});

if (failures.length) {
  console.error(`\n${failures.length} repo hygiene check(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} repo hygiene checks passed.`);
