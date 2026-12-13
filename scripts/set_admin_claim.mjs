#!/usr/bin/env node
/* Sets, clears, or inspects the `admin: true` Firebase Auth custom claim required by
   firebase/firestore.rules and firebase/storage.rules. Zero third-party dependencies
   (Node 18+ stdlib + built-in fetch).

   Usage:
     node scripts/set_admin_claim.mjs --email organizer@example.org --admin true
     node scripts/set_admin_claim.mjs --uid <firebase-uid> --admin false
     node scripts/set_admin_claim.mjs --email organizer@example.org --check

   Credentials, one of:
     --project <id>             Your own Google sign-in through the Google Cloud CLI
                                (`gcloud auth login`). No key file to store or leak.
     --service-account <path>   A downloaded service-account JSON key
                                (or $GOOGLE_APPLICATION_CREDENTIALS).
   See docs/FIREBASE_SETUP.md, step 7. */

import { spawnSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const HELP_TEXT = `Labor Ethics — Firebase Organizer Admin Claim Helper (zero dependencies)

Usage:
  node scripts/set_admin_claim.mjs --email <address> --admin <true|false> <credentials>
  node scripts/set_admin_claim.mjs --uid <uid>       --admin <true|false> <credentials>
  node scripts/set_admin_claim.mjs --email <address> --check              <credentials>

Options:
  --email <address>          Firebase Auth user email to look up
  --uid <uid>                Firebase Auth localId (UID) to look up
  --admin <true|false>       Grant (true) or revoke (false) the admin custom claim
  --check                    Inspect current claims without modifying the user
  -h, --help                 Show this help message and exit

Credentials (one of):
  --project <id>             Firebase project ID. Uses your own Google sign-in from the Google Cloud CLI
                             (run "gcloud auth login" first). Your account needs Owner or Editor on the
                             project (or Firebase Authentication Admin plus Service Usage Consumer).
                             No key file is involved.
  --service-account <path>   Path to a Google service-account JSON key
                             (defaults to $GOOGLE_APPLICATION_CREDENTIALS)

Notes:
  - The user must already exist in Firebase Authentication (docs/FIREBASE_SETUP.md, step 7).
  - Never commit service-account JSON files into Git, and delete the key when you are done.
  - After updating claims, sign out and back in so Firebase issues a fresh ID token.
`;

function fail(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { email: '', uid: '', admin: null, check: false, serviceAccount: '', project: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      return opts;
    }
    if (arg === '--check') {
      opts.check = true;
      continue;
    }
    const next = () => {
      if (i + 1 >= argv.length) fail(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };
    if (arg === '--email') opts.email = next().trim();
    else if (arg === '--uid') opts.uid = next().trim();
    else if (arg === '--service-account') opts.serviceAccount = next().trim();
    else if (arg === '--project') opts.project = next().trim();
    else if (arg === '--admin') {
      const val = next().trim().toLowerCase();
      if (val === 'true') opts.admin = true;
      else if (val === 'false') opts.admin = false;
      else fail(`--admin must be "true" or "false" (got "${val}")`);
    } else {
      fail(`Unknown argument: ${arg}\nRun with --help for usage.`);
    }
  }
  return opts;
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signServiceAccountJwt(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/identitytoolkit',
    iat: now,
    exp: now + 300
  }));
  const unsigned = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(sa.private_key)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${unsigned}.${signature}`;
}

async function fetchAccessToken(sa) {
  const assertion = signServiceAccountJwt(sa);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const detail = data.error_description || data.error || `HTTP ${res.status}`;
    throw new Error(`OAuth token exchange failed: ${detail}`);
  }
  return data.access_token;
}

// A personal Google sign-in has no project of its own, so Google asks which project the call
// is billed and rate-limited against. A service account already belongs to its project.
function requestHeaders({ accessToken, quotaProject }) {
  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
  if (quotaProject) headers['x-goog-user-project'] = quotaProject;
  return headers;
}

async function identityToolkitPost(creds, endpoint, payload) {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: requestHeaders(creds),
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const status = data?.error?.status ? ` [${data.error.status}]` : '';
    const detail = `${data?.error?.message || `HTTP ${res.status}`}${status}`;
    const hint = res.status === 403 && creds.quotaProject
      ? ' Your Google account needs Owner or Editor on this project (or Firebase Authentication Admin plus Service Usage Consumer), and Authentication must have been opened once in the Firebase console.'
      : '';
    throw new Error(`Identity Toolkit ${endpoint} failed: ${detail}${hint}`);
  }
  return data;
}

const PROJECT_ID = /^[a-z][a-z0-9-]{4,62}$/;

/* Works out who is calling: a service-account key when one is given, otherwise the Google Cloud
   CLI sign-in for --project. Returns { projectId, accessToken, quotaProject }. */
async function resolveCredentials(opts) {
  const saPath = opts.serviceAccount || (opts.project ? '' : process.env.GOOGLE_APPLICATION_CREDENTIALS || '');

  if (saPath) {
    let sa;
    try {
      sa = JSON.parse(readFileSync(saPath, 'utf8'));
    } catch (err) {
      fail(`Could not read service-account JSON at "${saPath}": ${err.message}`);
    }
    if (!sa?.project_id || !sa?.client_email || !sa?.private_key) {
      fail('Service-account JSON must contain project_id, client_email, and private_key.');
    }
    if (opts.project && opts.project !== sa.project_id) {
      fail(`--project "${opts.project}" does not match the service account's project "${sa.project_id}".`);
    }
    return { projectId: sa.project_id, accessToken: await fetchAccessToken(sa), quotaProject: '' };
  }

  if (!opts.project) {
    fail('Provide --project <id> (uses your Google Cloud CLI sign-in), or --service-account <path> / GOOGLE_APPLICATION_CREDENTIALS.');
  }
  if (!PROJECT_ID.test(opts.project)) {
    fail(`"${opts.project}" is not a Firebase project ID (lower-case letters, digits and hyphens).`);
  }
  // A fixed command string through the shell, so Windows finds gcloud.cmd. Nothing user-supplied is in it.
  const gcloud = spawnSync('gcloud auth print-access-token', { encoding: 'utf8', shell: true });
  if (gcloud.error || gcloud.status !== 0 || !gcloud.stdout.trim()) {
    fail('Could not get an access token from the Google Cloud CLI. Install it and run `gcloud auth login` first, or use --service-account <path>.');
  }
  return { projectId: opts.project, accessToken: gcloud.stdout.trim(), quotaProject: opts.project };
}

function parseClaims(raw) {
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Existing customAttributes is not a JSON object.');
  }
  return parsed;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP_TEXT);
    return;
  }

  if (!opts.email && !opts.uid) fail('Provide either --email <address> or --uid <uid>. Run with --help for usage.');
  if (opts.email && opts.uid) fail('Provide only one of --email or --uid, not both.');
  if (!opts.check && opts.admin === null) fail('Specify --admin true, --admin false, or --check.');
  if (opts.check && opts.admin !== null) fail('Cannot combine --check with --admin.');

  const creds = await resolveCredentials(opts);
  const lookupPayload = opts.email ? { email: [opts.email] } : { localId: [opts.uid] };
  const lookupRes = await identityToolkitPost(creds, 'accounts:lookup', lookupPayload);
  const user = Array.isArray(lookupRes.users) ? lookupRes.users[0] : null;
  if (!user?.localId) {
    fail(`No Firebase Auth user found for ${opts.email || opts.uid} in project ${creds.projectId}. Create the user first (docs/FIREBASE_SETUP.md, step 7).`);
  }

  const currentClaims = parseClaims(user.customAttributes);

  if (opts.check) {
    console.log(`Project:          ${creds.projectId}`);
    console.log(`UID (localId):    ${user.localId}`);
    console.log(`Email:            ${user.email || '(none)'}`);
    console.log(`customAttributes: ${JSON.stringify(currentClaims)}`);
    return;
  }

  const nextClaims = { ...currentClaims };
  if (opts.admin) nextClaims.admin = true;
  else delete nextClaims.admin;

  const serialized = JSON.stringify(nextClaims);
  if (Buffer.byteLength(serialized, 'utf8') > 1000) {
    fail('Serialized customAttributes exceeds Firebase Auth 1000-byte limit.');
  }

  await identityToolkitPost(creds, 'accounts:update', {
    localId: user.localId,
    customAttributes: serialized
  });

  console.log(`Updated Firebase custom claims for ${user.email || user.localId}:`);
  console.log(`  project_id:       ${creds.projectId}`);
  console.log(`  localId:          ${user.localId}`);
  console.log(`  customAttributes: ${serialized}`);
  console.log('Next step: sign out and sign back in on tools/manage-submissions.html so your ID token refreshes.');
}

main().catch((err) => fail(err.message));
