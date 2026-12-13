/* Saves the live Firestore submissions collection as an export file for build.mjs.

   Local organizer tool: run it on your own computer with your own admin access. Run from the
   repository root:

       node tools/district-evidence/fetch-firestore.mjs --project <firebase-project-id> [options]

   Access token, in this order:
     1. FIRESTORE_ACCESS_TOKEN in the environment: a Firebase ID token for an account with the admin
        claim, or a Google OAuth token for an account with read access to the project's Firestore.
     2. Otherwise the output of `gcloud auth print-access-token` (Google Cloud CLI, after gcloud auth login).
   The token is sent only to the Firestore API and is never printed or saved.

   Options:
     --project ID         Firebase project ID (required).
     --database ID        Firestore database. Default: (default).
     --out FILE           Where to save. Default: .local/exports/firestore-submissions-<project>-<today>.json
                          (ignored by git).
     --emulator HOST:PORT Read from a local Firestore emulator instead (for testing; no token needed).

   The saved file holds no signer names, email addresses or note text (see firestore-export.mjs).
   Next step:  node tools/district-evidence/build.mjs <saved file> */

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FIRESTORE_API, buildExport, checkTarget, fetchSubmissions } from './firestore-export.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function fail(message) {
  console.error(`fetch-firestore: ${message}`);
  process.exit(1);
}

let args;
try {
  args = parseArgs({
    options: {
      project: { type: 'string' },
      database: { type: 'string', default: '(default)' },
      out: { type: 'string' },
      emulator: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  });
} catch (err) {
  fail(`${err.message}\nRun with --help for usage.`);
}
const opts = args.values;

if (opts.help || !opts.project) {
  const usage = readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*([\s\S]*?)\*\//)[1];
  console.log(usage.replace(/^ {3}/gm, '').trim());
  process.exit(opts.help ? 0 : 1);
}

try {
  checkTarget({ project: opts.project, database: opts.database });
} catch (err) {
  fail(err.message);
}

let apiBase = FIRESTORE_API;
let token = process.env.FIRESTORE_ACCESS_TOKEN || '';
if (opts.emulator) {
  if (!/^(localhost|127\.0\.0\.1|\[::1\]):\d{2,5}$/.test(opts.emulator)) fail('--emulator must be a local address such as 127.0.0.1:8080.');
  apiBase = `http://${opts.emulator}/v1`;
  // The emulator treats "owner" as an admin that skips security rules.
  token = 'owner';
} else if (!token) {
  const gcloud = spawnSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' });
  if (gcloud.error || gcloud.status !== 0) {
    fail('no access token. Set FIRESTORE_ACCESS_TOKEN, or install the Google Cloud CLI and run `gcloud auth login` first.');
  }
  token = gcloud.stdout.trim();
}

// A fresh salt each run: keys match within this export only, and cannot be checked against a guess later.
const salt = randomBytes(32);
const keyFor = (value) => createHash('sha256').update(salt).update(value).digest('hex').slice(0, 24);

let records;
try {
  records = await fetchSubmissions({ fetch: globalThis.fetch, token, project: opts.project, database: opts.database, apiBase });
} catch (err) {
  fail(err.message);
}

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const outFile = opts.out ? resolve(opts.out) : join(ROOT, '.local', 'exports', `firestore-submissions-${opts.project}-${today}.json`);
mkdirSync(dirname(outFile), { recursive: true });
const exported = buildExport(records, { project: opts.project, database: opts.database, exportedAt: now.toISOString(), keyFor });
writeFileSync(outFile, `${JSON.stringify(exported, null, 2)}\n`, { mode: 0o600 });

const followUps = exported.submissions.filter((sub) => sub.followUpOf).length;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shown = relative(process.cwd(), outFile).startsWith('..') ? outFile : relative(process.cwd(), outFile);
console.log(`Saved ${count(exported.submissions.length, 'submission')} (${count(exported.submissions.length - followUps, 'signature')}, ${count(followUps, 'follow-up')}) to ${shown}`);
console.log(`Next: node tools/district-evidence/build.mjs ${shown}`);

const ignored = spawnSync('git', ['check-ignore', '-q', outFile], { cwd: ROOT });
if (ignored.status === 1) console.warn(`fetch-firestore: ${shown} is inside the repository and not ignored by git. Do not commit it.`);
