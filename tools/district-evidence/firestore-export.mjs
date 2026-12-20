/* Reads the Firestore submissions collection over the REST API and reduces it to what the district
   summary needs. fetch-firestore.mjs is the command-line front end; this module takes fetch and the
   hash function as arguments so tests/test_district_evidence.mjs can run it with no network.

   Reading needs admin access, as firebase/firestore.rules intends: either a Firebase ID token for an
   account with the admin custom claim (the rules' isAdmin()), or a Google OAuth token for an account
   with read access to the project's Firestore (IAM, for example from gcloud). The token is sent only
   to the Firestore API and never written anywhere.

   What is written to disk holds no signer names, email addresses or note text: a name or email
   becomes a salted one-way key, comparable only within the same export, so repeat signatures can
   still be spotted, and a note becomes hasNote. */

import { EXPORT_KIND, canonicalPostal, decodeFirestoreDocument, timestampToIso } from './evidence.mjs';

export const FIRESTORE_API = 'https://firestore.googleapis.com/v1';
export const COLLECTION = 'submissions';

// The fields the summary reads (zipCode is the schema's name for any region's postal code).
// companyOther is not fetched: it is free text the summary never shows.
export const FETCHED_FIELDS = [
  'region', 'campaign', 'zipCode', 'signerName', 'signerEmail', 'company', 'note',
  'screenshotPath', 'followUpOf', 'createdAt'
];

const PROJECT_ID = /^[a-z][a-z0-9-]{4,62}$/;
const DATABASE_ID = /^(\(default\)|[a-z][a-z0-9-]{2,62})$/;

export function checkTarget({ project, database = '(default)' }) {
  if (!PROJECT_ID.test(project || '')) throw new Error(`"${project}" is not a Firebase project ID (lower-case letters, digits and hyphens).`);
  if (!DATABASE_ID.test(database)) throw new Error(`"${database}" is not a Firestore database ID.`);
}

export function documentsUrl({ apiBase = FIRESTORE_API, project, database = '(default)', pageSize = 300, pageToken = '' }) {
  checkTarget({ project, database });
  const url = new URL(`${apiBase}/projects/${project}/databases/${database}/documents/${COLLECTION}`);
  url.searchParams.set('pageSize', String(pageSize));
  for (const field of FETCHED_FIELDS) url.searchParams.append('mask.fieldPaths', field);
  if (pageToken) url.searchParams.set('pageToken', pageToken);
  return url.toString();
}

function explainStatus(status) {
  if (status === 401) return ' The token is missing, expired or not valid. Get a fresh one and try again.';
  if (status === 403) {
    return ' This account may not read submissions. Use an account with the admin claim, or one with read access to this project\'s Firestore.';
  }
  if (status === 404) return ' Check the project ID and database.';
  return '';
}

// Every submission document, page by page, decoded to plain objects.
export async function fetchSubmissions({ fetch, token, project, database = '(default)', apiBase = FIRESTORE_API, pageSize = 300 }) {
  if (typeof fetch !== 'function') throw new Error('fetch is not available. Use Node 18 or newer.');
  if (!token) throw new Error('No access token.');
  const documents = [];
  let pageToken = '';
  for (let page = 0; page < 10000; page += 1) {
    const res = await fetch(documentsUrl({ apiBase, project, database, pageSize, pageToken }), {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000)
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const detail = typeof body?.error?.message === 'string' ? `: ${body.error.message}` : '';
      throw new Error(`Firestore answered ${res.status}${detail}.${explainStatus(res.status)}`);
    }
    for (const doc of body?.documents || []) documents.push(decodeFirestoreDocument(doc));
    pageToken = body?.nextPageToken || '';
    if (!pageToken) return documents;
  }
  throw new Error('Stopped after 10,000 pages; the collection is larger than this tool expects.');
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/* One submission without its personal text. keyFor(value) must return the same key for the same
   value within one export, and must not be reversible (fetch-firestore.mjs uses a salted SHA-256). */
export function minimizeSubmission(record, keyFor) {
  const email = text(record.signerEmail).toLowerCase();
  const name = text(record.signerName).toLowerCase().replace(/\s+/g, ' ');
  const postalCode = text(record.zipCode);
  const out = {
    id: text(record.id),
    region: text(record.region),
    campaign: text(record.campaign),
    zipCode: postalCode,
    company: text(record.company),
    createdAt: timestampToIso(record.createdAt),
    hasNote: text(record.note) !== '',
    emailKey: email ? keyFor(`email:${email}`) : '',
    namePostalKey: name ? keyFor(`name:${name}|${canonicalPostal(postalCode)}`) : ''
  };
  if (text(record.screenshotPath)) out.screenshotPath = text(record.screenshotPath);
  if (text(record.followUpOf)) out.followUpOf = text(record.followUpOf);
  return out;
}

export function buildExport(records, { project, database = '(default)', exportedAt, keyFor }) {
  return {
    kind: EXPORT_KIND,
    exportedAt,
    source: `firestore:projects/${project}/databases/${database}/documents/${COLLECTION}`,
    minimized: true,
    note: 'Admin export for district evidence summaries. Holds no names, email addresses or note text, but keep it private and never commit it.',
    submissions: records.map((record) => minimizeSubmission(record, keyFor))
  };
}
