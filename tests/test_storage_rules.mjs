// Tests firebase/storage.rules against the local Cloud Storage emulator. It never talks to a real
// Firebase project.
//
// Run from the project root before every rules deploy (needs Node 20+, JDK 21+, and the Firebase CLI):
//
//   npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
//
// Exit code is 0 when every case passes and 1 otherwise. When storage.rules changes (file types,
// size limit, file-name pattern, who may read), add or change a case here in the same edit.

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-hrf-ny';
const HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
const BUCKET = `${PROJECT}.appspot.com`;
const BASE = `http://${HOST}/v0/b/${BUCKET}/o`;
const MAX_BYTES = 8 * 1024 * 1024; // keep in step with storage.rules and MAX_SCREENSHOT_BYTES in public/app.js

// Every screenshot is filed under a region and a campaign. Keep in step with storage.rules.
const REGION = 'US-NY';
const CAMPAIGN = 'video-gates';
const FOLDER = `evidence/${REGION}/${CAMPAIGN}`;

let seq = 0;
// Same shape public/app.js uses: evidence/{region}/{campaign}/{zip}_{32 hex characters}.{ext}
const newPath = (ext = 'png') => `${FOLDER}/10001_${String(++seq).padStart(32, '0')}.${ext}`;
const objectUrl = (path) => `${BASE}/${encodeURIComponent(path)}`;

// The emulator decodes sign-in tokens without checking a signature, so an unsigned token is
// enough to act as a signed-in user. Real Firebase verifies the signature.
function fakeToken(claims) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: 'test-user',
    user_id: 'test-user',
    iat: now,
    exp: now + 3600,
    auth_time: now,
    firebase: { identities: {}, sign_in_provider: 'custom' },
    ...claims
  };
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.`;
}
const asUser = (claims) => ({ Authorization: `Firebase ${fakeToken(claims)}` });

// Uploads the way the Firebase web SDK's uploadBytes does: one multipart request carrying the
// metadata (name and content type) followed by the file bytes.
async function upload(path, { contentType = 'image/png', size = 1024, headers = {} } = {}) {
  const boundary = `rules-test-${Date.now()}-${seq}`;
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n`
      + `${JSON.stringify({ name: path, contentType })}\r\n`
      + `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`
    ),
    Buffer.alloc(size, 1),
    Buffer.from(`\r\n--${boundary}--`)
  ]);
  const res = await fetch(`${BASE}?name=${encodeURIComponent(path)}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'multipart',
      'Content-Type': `multipart/related; boundary=${boundary}`,
      ...headers
    },
    body
  });
  return { status: res.status, path };
}

// Uploads one valid screenshot and hands back its path, for the read/overwrite/delete cases.
async function existingFile() {
  const { status, path } = await upload(newPath());
  if (status !== 200) throw new Error(`setup upload was refused with ${status}`);
  return path;
}
const statusOf = async (url, init) => ({ status: (await fetch(url, init)).status });

// [label, expected HTTP status, run]. 200 means allowed, 403 means the rules refused it.
const cases = [
  ['every file type the form accepts', 200, async () => {
    for (const [ext, contentType] of [['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp']]) {
      const { status } = await upload(newPath(ext), { contentType });
      if (status !== 200) return { status };
    }
    return { status: 200 };
  }],
  ['file of exactly 8 MB', 200, () => upload(newPath(), { size: MAX_BYTES })],
  ['file one byte over 8 MB', 403, () => upload(newPath(), { size: MAX_BYTES + 1 })],
  ['empty file', 403, () => upload(newPath(), { size: 0 })],
  ['non-image content type', 403, () => upload(newPath(), { contentType: 'text/html' })],
  ['image type the form does not accept (GIF)', 403, () => upload(newPath(), { contentType: 'image/gif' })],
  ['SVG image (can carry scripts)', 403, () => upload(newPath(), { contentType: 'image/svg+xml' })],
  ['mismatched extension and content type (.png with image/webp)', 403, () => upload(newPath('png'), { contentType: 'image/webp' })],
  ['mismatched extension and content type (.jpg with image/png)', 403, () => upload(newPath('jpg'), { contentType: 'image/png' })],
  ['file extension outside the allowed list', 403, () => upload(`${FOLDER}/10001_abcdefabcdef.gif`)],
  ['file name shorter than 8 characters', 403, () => upload(`${FOLDER}/short.png`)],
  ['file name with a disallowed character', 403, () => upload(`${FOLDER}/10001 abcdefabcdef.png`)],
  ['file name with a second extension', 403, () => upload(`${FOLDER}/10001_abcdef.html.png`)],
  ['upload outside the evidence folder', 403, () => upload(`other/${REGION}/${CAMPAIGN}/10001_abcdefabcdef.png`)],
  ['upload into a subfolder of the campaign folder', 403, () => upload(`${FOLDER}/sub/10001_abcdefabcdef.png`)],
  ['upload straight into evidence (the old layout)', 403, () => upload('evidence/10001_abcdefabcdef.png')],
  ['upload with a region folder but no campaign folder', 403, () => upload(`evidence/${REGION}/10001_abcdefabcdef.png`)],
  ['upload under a region this project does not accept', 403, () => upload(`evidence/US-CA/${CAMPAIGN}/10001_abcdefabcdef.png`)],
  ['upload under a campaign this project does not accept', 403, () => upload(`evidence/${REGION}/ghost-jobs/10001_abcdefabcdef.png`)],
  ['public overwrite of an existing screenshot', 403, async () => upload(await existingFile())],
  ['public read of a screenshot\'s details', 403, async () => statusOf(objectUrl(await existingFile()))],
  ['public download of a screenshot', 403, async () => statusOf(`${objectUrl(await existingFile())}?alt=media`)],
  ['public listing of the evidence folder', 403, () => statusOf(`${BASE}?prefix=${encodeURIComponent('evidence/')}`)],
  ['public listing of the campaign folder', 403, () => statusOf(`${BASE}?prefix=${encodeURIComponent(`${FOLDER}/`)}`)],
  ['public delete of a screenshot', 403, async () => statusOf(objectUrl(await existingFile()), { method: 'DELETE' })],
  ['signed-in user without the admin claim cannot download', 403, async () => statusOf(
    `${objectUrl(await existingFile())}?alt=media`, { headers: asUser({}) }
  )],
  ['signed-in user without the admin claim cannot delete', 403, async () => statusOf(
    objectUrl(await existingFile()), { method: 'DELETE', headers: asUser({}) }
  )],
  ['signed-in user whose admin claim is text "true" cannot download', 403, async () => statusOf(
    `${objectUrl(await existingFile())}?alt=media`, { headers: asUser({ admin: 'true' }) }
  )],
  ['signed-in user whose admin claim is text "true" cannot delete', 403, async () => statusOf(
    objectUrl(await existingFile()), { method: 'DELETE', headers: asUser({ admin: 'true' }) }
  )],
  ['file name stem of 65 characters (over 64-character limit)', 403, () => upload(`${FOLDER}/${'a'.repeat(65)}.png`)],
  ['organizer with the admin claim can download', 200, async () => statusOf(
    `${objectUrl(await existingFile())}?alt=media`, { headers: asUser({ admin: true }) }
  )],
  ['organizer with the admin claim can delete', 204, async () => statusOf(
    objectUrl(await existingFile()), { method: 'DELETE', headers: asUser({ admin: true }) }
  )],
  ['organizer with the admin claim still cannot overwrite', 403, async () => upload(
    await existingFile(), { headers: asUser({ admin: true }) }
  )]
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
  if (error.cause?.code) {
    console.error(`Could not reach the Storage emulator at ${HOST} (${error.cause.code}).`);
    console.error('Run this script through "firebase emulators:exec"; the command is at the top of this file.');
  } else {
    console.error(`Test run stopped: ${error.message}`);
  }
  process.exit(1);
}
console.log(failed ? `${failed} FAILED` : `all ${cases.length} passed`);
process.exit(failed ? 1 : 0);
