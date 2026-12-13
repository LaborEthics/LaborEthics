#!/usr/bin/env node
/* Sets, clears, or inspects the `admin: true` Firebase Auth custom claim required by
   firebase/firestore.rules and firebase/storage.rules. Zero third-party dependencies
   (Node 18+ stdlib + built-in fetch).

   Usage:
     node scripts/set_admin_claim.mjs --email organizer@example.org --admin true
     node scripts/set_admin_claim.mjs --uid <firebase-uid> --admin false
     node scripts/set_admin_claim.mjs --email organizer@example.org --check */

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const HELP_TEXT = `Labor Ethics — Firebase Organizer Admin Claim Helper (zero dependencies)

Usage:
  node scripts/set_admin_claim.mjs --email <address> --admin <true|false> [--service-account <path>]
  node scripts/set_admin_claim.mjs --uid <uid>       --admin <true|false> [--service-account <path>]
  node scripts/set_admin_claim.mjs --email <address> --check              [--service-account <path>]

Options:
  --email <address>          Firebase Auth user email to look up
  --uid <uid>                Firebase Auth localId (UID) to look up
  --admin <true|false>       Grant (true) or revoke (false) the admin custom claim
  --check                    Inspect current claims without modifying the user
  --service-account <path>   Path to Google service-account JSON (defaults to $GOOGLE_APPLICATION_CREDENTIALS)
  -h, --help                 Show this help message and exit

Notes:
  - Never commit service-account JSON files into Git.
  - After updating claims, sign out and back in so Firebase issues a fresh ID token.
`;

function fail(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { email: '', uid: '', admin: null, check: false, serviceAccount: '', help: false };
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

async function identityToolkitPost(projectId, endpoint, accessToken, payload) {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Identity Toolkit ${endpoint} failed: ${detail}`);
  }
  return data;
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

  const saPath = opts.serviceAccount || process.env.GOOGLE_APPLICATION_CREDENTIALS || '';
  if (!saPath) {
    fail('Provide --service-account <path> or set GOOGLE_APPLICATION_CREDENTIALS.');
  }

  let sa;
  try {
    sa = JSON.parse(readFileSync(saPath, 'utf8'));
  } catch (err) {
    fail(`Could not read service-account JSON at "${saPath}": ${err.message}`);
  }
  if (!sa?.project_id || !sa?.client_email || !sa?.private_key) {
    fail('Service-account JSON must contain project_id, client_email, and private_key.');
  }

  const accessToken = await fetchAccessToken(sa);
  const lookupPayload = opts.email ? { email: [opts.email] } : { localId: [opts.uid] };
  const lookupRes = await identityToolkitPost(sa.project_id, 'accounts:lookup', accessToken, lookupPayload);
  const user = Array.isArray(lookupRes.users) ? lookupRes.users[0] : null;
  if (!user?.localId) {
    fail(`No Firebase Auth user found for ${opts.email || opts.uid} in project ${sa.project_id}.`);
  }

  const currentClaims = parseClaims(user.customAttributes);

  if (opts.check) {
    console.log(`Project:          ${sa.project_id}`);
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

  await identityToolkitPost(sa.project_id, 'accounts:update', accessToken, {
    localId: user.localId,
    customAttributes: serialized
  });

  console.log(`Updated Firebase custom claims for ${user.email || user.localId}:`);
  console.log(`  project_id:       ${sa.project_id}`);
  console.log(`  localId:          ${user.localId}`);
  console.log(`  customAttributes: ${serialized}`);
  console.log('Next step: sign out and sign back in on tools/manage-submissions.html so your ID token refreshes.');
}

main().catch((err) => fail(err.message));
