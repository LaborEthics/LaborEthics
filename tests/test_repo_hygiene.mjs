/* Checks that nothing private is tracked by git or about to be added: no signer data, no
   credentials, no working notes, no paths from someone's own computer. It also checks that the
   test fixtures use made-up people only, and that the GitHub Actions workflows keep to a few
   safety rules. AGENTS.md section 3 is the filing rule this protects.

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

/* 4. GitHub Actions workflows. Each run is handed a token for this repository, so these rules keep
   that token read-only by default and keep other people's code and text away from it. They are
   read line by line (no YAML package), which works because the workflows keep GitHub's usual
   two-space layout; a workflow these checks cannot read fails instead of passing unread. */
const workflows = texts.filter(([rel]) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel));
const indentOf = (line) => line.length - line.trimStart().length;
const isBlankOrComment = (line) => /^\s*(#.*)?$/.test(line);

/* The lines of the step (the "- ..." list item) that holds line number `index`. */
function stepAround(lines, index) {
  let start = index;
  while (start > 0 && !/^\s*- /.test(lines[start])) start -= 1;
  const indent = indentOf(lines[start]);
  let end = start + 1;
  while (end < lines.length && (isBlankOrComment(lines[end]) || indentOf(lines[end]) > indent)) end += 1;
  return lines.slice(start, end);
}

/* The shell script of every "run:" step (one-line, block scalar with optional indicator/comment,
   or plain multi-line scalar), plus the set of 0-based line indices belonging to script bodies. */
function parseRunScripts(text) {
  const lines = text.split('\n');
  const scripts = [];
  const bodyLines = new Set();
  lines.forEach((line, index) => {
    const run = /^(\s*(?:- )?)run:\s*(.*)$/.exec(line);
    if (!run) return;
    const keyIndent = line.indexOf('run:');
    const rhs = run[2];
    const isBlock = /^[|>](?:\d[+-]?|[+-]?\d)?(?:\s+#.*|\s*)$/.test(rhs);
    const isEmpty = rhs.trim() === '' || /^#/.test(rhs);
    if (!isBlock && !isEmpty) {
      scripts.push([index + 1, rhs]);
      return;
    }
    const body = [];
    for (let j = index + 1; j < lines.length; j += 1) {
      if (lines[j].trim() !== '' && indentOf(lines[j]) <= keyIndent) break;
      body.push(lines[j]);
      bodyLines.add(j);
    }
    scripts.push([index + 1, body.join('\n')]);
  });
  return { scripts, bodyLines };
}

/* Each job under "jobs:", as [id, its lines]. */
function jobBlocks(text) {
  const lines = text.split('\n');
  const jobs = [];
  for (let i = lines.findIndex((line) => /^jobs:\s*(?:#.*)?$/.test(line)) + 1; i > 0 && i < lines.length; i += 1) {
    if (isBlankOrComment(lines[i])) continue;
    if (indentOf(lines[i]) === 0) break;
    const id = /^ {2}([A-Za-z_][\w-]*):\s*(?:#.*)?$/.exec(lines[i]);
    if (id) jobs.push([id[1], []]);
    else if (jobs.length) jobs.at(-1)[1].push(lines[i]);
  }
  return jobs;
}

function findUnpinnedActions(text) {
  const found = [];
  const { bodyLines } = parseRunScripts(text);
  text.split('\n').forEach((line, index) => {
    if (bodyLines.has(index) || isBlankOrComment(line)) return;
    if (/[{,]\s*uses\s*:/.test(line)) {
      found.push(`${index + 1}  flow-style uses: mapping is not allowed`);
      return;
    }
    const uses = /^\s*(?:- )?uses:\s*(\S+)\s*(.*)$/.exec(line);
    if (!uses || uses[1].startsWith('./')) return;
    const pinned = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(uses[1]) && /^#\s*v\d/.test(uses[2]);
    if (!pinned) found.push(`${index + 1}  ${uses[1]}`);
  });
  return found;
}

function findPermissionIssues(text) {
  const issues = [];
  const { bodyLines } = parseRunScripts(text);
  if (!/^permissions:\s*\{\}\s*(?:#.*)?$/m.test(text)) issues.push('add "permissions: {}" at the top level');
  const jobs = jobBlocks(text);
  if (jobs.length === 0) issues.push('no job could be read under "jobs:"');
  for (const [id, lines] of jobs) {
    if (!lines.some((line) => /^ {4}timeout-minutes:\s*\d+\s*(?:#.*)?$/.test(line))) {
      issues.push(`job "${id}" needs timeout-minutes`);
    }
    if (!lines.some((line) => /^ {4}permissions:/.test(line))) {
      issues.push(`job "${id}" needs explicit read-only permissions`);
    }
  }
  text.split('\n').forEach((line, index) => {
    if (bodyLines.has(index) || isBlankOrComment(line)) return;
    const uncommented = line.replace(/#.*$/, '');
    if (/\bwrite-all\b/.test(uncommented) || /:\s*write\b/.test(uncommented)) {
      issues.push(`line ${index + 1} grants write permission`);
    }
    if (/\bsecrets\./.test(uncommented)) {
      issues.push(`line ${index + 1} references secrets.`);
    }
  });
  return issues;
}

function findUnsafeTriggers(text) {
  const found = [];
  const { bodyLines } = parseRunScripts(text);
  text.split('\n').forEach((line, index) => {
    if (bodyLines.has(index) || isBlankOrComment(line)) return;
    const uncommented = line.replace(/#.*$/, '');
    if (/\b(pull_request_target|workflow_run)\b/.test(uncommented)) found.push(index + 1);
  });
  return found;
}

function findRunInjections(text) {
  const found = [];
  for (const [line, script] of parseRunScripts(text).scripts) {
    if (script.includes('${{')) found.push(line);
  }
  return found;
}

test('every action is pinned to a full commit hash, with its version in a comment', () => {
  const found = [];
  for (const [rel, text] of workflows) {
    for (const hit of findUnpinnedActions(text)) found.push(`  ${rel}:${hit}`);
  }
  none(found, 'Write "uses: owner/action@<40-character commit hash> # v1.2.3". A tag such as @v4 can be moved to different code:');
});

test('every workflow starts with no permissions, keeps jobs read-only with no secrets, and sets time limits', () => {
  const found = [];
  for (const [rel, text] of workflows) {
    for (const hit of findPermissionIssues(text)) found.push(`  ${rel}: ${hit}`);
  }
  none(found, 'Grant each job only read permissions under its own "permissions:", keep workflows secret-free, and cap how long they may run:');
});

test('no workflow runs on pull_request_target or workflow_run', () => {
  // Those triggers hand a write token and the repository's secrets to a run started by a stranger's
  // pull request. Nothing in this repository needs them: "pull_request" runs the same checks read-only.
  const found = [];
  for (const [rel, text] of workflows) {
    for (const line of findUnsafeTriggers(text)) found.push(`  ${rel}:${line}`);
  }
  none(found, 'Use "pull_request" instead:');
});

test('every checkout drops its token afterwards', () => {
  const found = [];
  for (const [rel, text] of workflows) {
    const lines = text.split('\n');
    const { bodyLines } = parseRunScripts(text);
    lines.forEach((line, index) => {
      if (bodyLines.has(index) || isBlankOrComment(line)) return;
      if (!/^\s*(?:- )?uses:\s*actions\/checkout@/.test(line)) return;
      if (!stepAround(lines, index).some((l) => /^\s*persist-credentials:\s*false\s*(?:#.*)?$/.test(l))) {
        found.push(`  ${rel}:${index + 1}`);
      }
    });
  }
  none(found, 'Add "with: persist-credentials: false", so later steps cannot read the token from .git/config:');
});

test('no ${{ }} expression is written inside a run: script', () => {
  // GitHub pastes the value into the script before the shell reads it, so a pull request title or
  // branch name can become a command. Put the value in "env:" and read "$NAME" in the script.
  const found = [];
  for (const [rel, text] of workflows) {
    for (const line of findRunInjections(text)) found.push(`  ${rel}:${line}`);
  }
  none(found, 'Move the expression to the step\'s "env:" and use the environment variable in the script:');
});

test('workflow security checks catch common YAML bypasses', () => {
  assert.ok(findRunInjections('steps:\n  - run: | # comment\n      echo ${{ github.head_ref }}\n').length === 1);
  assert.ok(findRunInjections('steps:\n  - run: |2\n        echo ${{ github.event.pull_request.title }}\n').length === 1);
  assert.ok(findRunInjections('steps:\n  - run:\n      echo ${{ github.head_ref }}\n').length === 1);
  assert.ok(findUnpinnedActions('steps:\n  - { name: x, uses: actions/checkout@v4 }\n').length === 1);
  assert.ok(findUnsafeTriggers('on:\n  workflow_run:\n    workflows: [Verify]\n').length === 1);
  const badPerm = 'permissions: {}\njobs:\n  j:\n    timeout-minutes: 5\n    permissions:\n      contents: write\n';
  assert.ok(findPermissionIssues(badPerm).some((msg) => msg.includes('write permission')));
  const withSecret = 'permissions: {}\njobs:\n  j:\n    timeout-minutes: 5\n    permissions:\n      contents: read\n    steps:\n      - env:\n          T: ${{ secrets.GITHUB_TOKEN }}\n';
  assert.ok(findPermissionIssues(withSecret).some((msg) => msg.includes('secrets.')));
});

if (failures.length) {
  console.error(`\n${failures.length} repo hygiene check(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} repo hygiene checks passed.`);
