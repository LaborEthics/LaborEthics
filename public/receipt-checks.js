/* Receipt checks. A receipt is a primary-source link and excerpt a contributor wants to post.
   These checks find what must not be posted with one: shortened links, http://-only links,
   personal linkedin.com/in/ profile links, personal email addresses and phone numbers, HTML
   markup, and excerpts joined with an ellipsis.

   Pure ES module: no DOM, no network, no storage. It runs unchanged in a browser page and in
   Node, and imports nothing except ./campaign.js.

   The link and contact rules use the same host list and patterns as issue triage in the
   campaigns repository (scripts/triage_issue.mjs), so a page never accepts what triage would
   send back. Two deliberate differences:
     - A linkedin.com/in/ address typed without https:// is reported as well. Triage sees a
       profile link only when it has a scheme.
     - No brand is hardcoded. By default only example.org addresses are exempt from the email
       check. A caller that wants its own published contact domain left alone, as triage
       leaves its project's, passes that domain in exemptEmailDomains.

   Both sides are tested against one case table: tests/fixtures/receipt_check_cases.json.

   inspect(text, { requireLink = true, exemptEmailDomains = [] }) returns:
     {
       ok:            true when problems is empty,
       problems:      [{ code, message }] in a fixed order, where code is one of
                      'needs-https' | 'http-only' | 'shortener' | 'linkedin' | 'contact'
                      and message is a plain-language sentence for the contributor,
       httpsUrls:     https:// links that count as a source,
       httpOnlyUrls:  http:// links,
       shortenerUrls: links on a SHORTENER_HOSTS host, either scheme,
       linkedinUrls:  personal profile links, either scheme,
       emails:        email addresses that are not exempt,
       phones:        phone numbers
     }
   Every link is listed as typed, minus trailing sentence punctuation, and sits in exactly one
   of the four link lists.

   storableHttpsUrl(value, maxLength) returns one https:// address in the plain-ASCII form a
   write-only intake stores, or '' when the value cannot be written that way.

   The patterns are written for short form fields. Cap the input length before calling these
   functions with text from an untrusted sender. */

import { isValidIsoDate, safeHttpsUrl } from './campaign.js';

/* One implementation each, shared with Campaign Pack validation.
   safeHttpsUrl(value) returns the normalized address, or '' unless value is a string that
   starts with https:// and parses with a host. It checks the form of one address only;
   inspect() is what reports shorteners and profile links.
   isValidIsoDate(value) is true only for a real calendar date written YYYY-MM-DD, which is
   the form a receipt's read date takes. */
export { isValidIsoDate, safeHttpsUrl };

export const SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'shorturl.at',
  'rb.gy',
  'lnkd.in',
  'cutt.ly',
  'rebrand.ly',
  'tiny.cc'
]);

const URL_MATCH = /https?:\/\/[^\s)>"'`]+/gi;
const PERSONAL_LINKEDIN = /(?:^|\/\/|\.)linkedin\.com(?::\d{1,5})?\/+(?:in|pub)\//i;
const BARE_LINKEDIN = /(?:^|[\s(/.,:[`])linkedin\.com(?::\d{1,5})?\/+(?:in|pub)\//i;
const EMAIL_PATTERN = /(?<![a-z0-9._%+-])[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const PHONE_PATTERN = /(?<![A-Za-z0-9_])(?:(?:\+1[-.\s]?|1[-.\s])?(?:\(\d{3}\)[-.\s]?|\d{3}[-.\s])\d{3}[-.\s]\d{4}|\+1\d{10})(?![A-Za-z0-9_])/g;
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;
/* Same pattern as UNSAFE_MARKUP in ./campaign.js: receipt text is plain text, so "<b>" fails
   while "fewer than 15 employees (< 15)" passes. */
const UNSAFE_MARKUP = /<\s*\/?\s*[a-z][^>]*>|javascript\s*:/i;
const ELLIPSIS = /\.\.\.|…/;
/* Reserved for examples (RFC 2606), so an address there belongs to nobody. */
const DEFAULT_EXEMPT_EMAIL_DOMAINS = ['example.org'];

/* The form a link takes when a write-only intake stores it: one https:// address in plain
   ASCII. A host name of letters, digits, dots and hyphens, an optional port, then an optional
   path, query or fragment of printable ASCII other than the double quote, angle brackets,
   backtick and backslash. No whitespace of any kind, no control or direction-override
   characters, no markup, and no "user@" part in front of the host.
   The security rules for that intake hold the same pattern, character for character, in
   isEmptyOrHttpsUrl() (firebase/firestore.rules). tests/test_receipt_checks.mjs compares the
   two, so change both in one edit. */
export const STORED_HTTPS_URL_PATTERN = '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?([/?#][!#-;=?-\\[\\]-_a-~]*)?$';
export const STORED_HTTPS_URL_MAX_LENGTH = 500;
const STORED_HTTPS_URL = new RegExp(STORED_HTTPS_URL_PATTERN);

const asText = (value) => String(value || '');
const stripZeroWidth = (text) => text.replace(ZERO_WIDTH, '');

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function normalizeLinkedinText(text) {
  return text.replace(/\\/g, '/').replace(/linkedin\.com\.+(?=[:/]|$)/i, 'linkedin.com');
}

function isLinkedinUrl(raw) {
  const normalized = normalizeLinkedinText(asText(raw));
  const decoded = normalizeLinkedinText(safeDecode(normalized));
  if (PERSONAL_LINKEDIN.test(normalized) || PERSONAL_LINKEDIN.test(decoded)) return true;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    const path = safeDecode(parsed.pathname).replace(/\\/g, '/').replace(/\/{2,}/g, '/');
    if (/^\/(?:in|pub)\//i.test(path)) return true;
  }
  return false;
}

function exemptEmailDomains(options) {
  const extra = options && Array.isArray(options.exemptEmailDomains) ? options.exemptEmailDomains : [];
  const cleaned = extra
    .filter((domain) => typeof domain === 'string')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  return DEFAULT_EXEMPT_EMAIL_DOMAINS.concat(cleaned);
}

/* An address is exempt only on the exact domain, never on a subdomain of it. */
function isExemptEmail(addr, domains) {
  const lower = addr.toLowerCase();
  return domains.some((domain) => lower.endsWith(`@${domain}`));
}

/* True for one address that points at a personal profile, with or without a scheme. It reads
   a single address: for free text use inspect(), which also finds a profile address in the
   middle of a sentence. */
export function isPersonalLinkedin(value) {
  const text = asText(value);
  if (!text) return false;
  return isLinkedinUrl(text);
}

/* True when the text holds an HTML tag or a javascript: link. */
export function hasUnsafeMarkup(value) {
  return UNSAFE_MARKUP.test(asText(value));
}

/* True when an excerpt holds "..." or the single ellipsis character, the usual sign of two
   non-adjacent sentences joined into one quote. It cannot tell a splice from an ellipsis in
   the source's own wording, so warn the contributor rather than refuse the excerpt. */
export function hasEllipsisSplice(value) {
  return ELLIPSIS.test(asText(value));
}

/* Returns `value` as one https:// address in the stored form described above, or '' when it
   is not a full https:// address or cannot be written in that form within maxLength.
   Parsing the address already writes spaces, quote marks, angle brackets and any character
   outside ASCII as percent-escapes and an international host name in its ASCII form; the two
   characters it can leave behind are escaped here. Like safeHttpsUrl(), it checks the form of
   one address only: inspect() is what reports shorteners and profile links. */
export function storableHttpsUrl(value, maxLength = STORED_HTTPS_URL_MAX_LENGTH) {
  const normalized = safeHttpsUrl(asText(value).trim());
  if (!normalized) return '';
  const escaped = normalized.replace(/[`\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return escaped.length <= maxLength && STORED_HTTPS_URL.test(escaped) ? escaped : '';
}

/* Sorts every link, email address and phone number found in `text` and lists what the
   contributor has to fix. The return shape is described at the top of this file.
   options.requireLink (default true) matches issue triage, which wants at least one https://
   source. Pass false where the link is optional or is checked in a field of its own.
   options.exemptEmailDomains lists domains whose addresses are not personal, such as the
   deployment's own published contact domain. */
export function inspect(text, options) {
  const requireLink = !options || options.requireLink !== false;
  const exempt = exemptEmailDomains(options);
  const source = asText(text);
  const urls = source.match(URL_MATCH) || [];

  const httpsUrls = [];
  const httpOnlyUrls = [];
  const shortenerUrls = [];
  const linkedinUrls = [];

  for (const raw of urls) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    let parsed;
    try {
      parsed = new URL(cleaned);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
    if (isLinkedinUrl(cleaned)) {
      linkedinUrls.push(cleaned);
    } else if (SHORTENER_HOSTS.has(host)) {
      shortenerUrls.push(cleaned);
    } else if (parsed.protocol === 'https:') {
      httpsUrls.push(cleaned);
    } else if (parsed.protocol === 'http:') {
      httpOnlyUrls.push(cleaned);
    }
  }

  const contactSource = stripZeroWidth(source);
  const emails = (contactSource.match(EMAIL_PATTERN) || []).filter((addr) => !isExemptEmail(addr, exempt));
  const phones = contactSource.match(PHONE_PATTERN) || [];
  const bareLinkedinSource = normalizeLinkedinText(source);
  const bareLinkedinDecoded = normalizeLinkedinText(safeDecode(bareLinkedinSource));

  // Plain-language versions of the triage comments, in the same order.
  const problems = [];
  if (requireLink && httpsUrls.length === 0) {
    problems.push({
      code: 'needs-https',
      message: 'Add at least one direct https:// link to the source: company terms, an FAQ, a job posting, or an official statute or bill page.'
    });
  }
  if (httpOnlyUrls.length > 0 && httpsUrls.length === 0) {
    problems.push({
      code: 'http-only',
      message: 'Replace the http:// link with the https:// address of the same page.'
    });
  }
  if (shortenerUrls.length > 0) {
    problems.push({
      code: 'shortener',
      message: `Replace the shortened link (${shortenerUrls.join(', ')}) with the full https:// address it points to.`
    });
  }
  if (linkedinUrls.length > 0 || BARE_LINKEDIN.test(bareLinkedinSource) || BARE_LINKEDIN.test(bareLinkedinDecoded)) {
    problems.push({
      code: 'linkedin',
      message: 'Remove the personal linkedin.com/in/ profile link. Cite companies, platforms and public records, never an individual recruiter.'
    });
  }
  if (emails.length > 0 || phones.length > 0) {
    problems.push({
      code: 'contact',
      message: 'Remove the personal email address or phone number.'
    });
  }

  return {
    ok: problems.length === 0,
    problems,
    httpsUrls,
    httpOnlyUrls,
    shortenerUrls,
    linkedinUrls,
    emails,
    phones
  };
}

/* Replaces the email addresses and phone numbers inspect() can find, with the same
   options.exemptEmailDomains. It cannot find names, job titles or anything else that
   identifies a person, so a person still reads the text before it is posted. */
export function redactContacts(text, options) {
  const exempt = exemptEmailDomains(options);
  return stripZeroWidth(asText(text))
    .replace(EMAIL_PATTERN, (addr) => (isExemptEmail(addr, exempt) ? addr : '[email removed]'))
    .replace(PHONE_PATTERN, '[phone removed]');
}
