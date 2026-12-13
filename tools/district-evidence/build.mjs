/* Builds a district evidence summary (HTML for printing, plus two CSV files) from a submissions export.

   Region-generic: the region, its chambers, seat names and postal code table all come from a region
   pack (public/regions/<code>.json, schemaVersion 3). New York is the first region using it.

   Local organizer tool: run it on your own computer, never deploy it. Run from the repository root:

       node tools/district-evidence/build.mjs <export.json> [options]

   <export.json> is any of:
     - a file written by tools/district-evidence/fetch-firestore.mjs (live Firestore, admin access);
     - a campaign page's "Export Locally Staged Packet" download (local staging mode);
     - a Firestore REST list response, or an id-keyed map of submission documents.

   Which submissions are counted: those whose region and campaign fields match. With one region and
   one campaign in the export, that pair is used. Otherwise choose with --region and --campaign.

   Options:
     --out DIR                  Folder to write to. Default: .local/briefings/<today>/ (ignored by git).
     --region CODE              Region code to count (as in <meta name="region">, e.g. US-NY). Needed only
                                when the export holds more than one.
     --campaign CODE            Campaign code to count (as in <meta name="campaign">). Needed only when
                                the export holds more than one for the region.
     --office CHAMBER:ID[=LABEL]
                                Pin an office to the top of the summary, listed even with no evidence yet.
                                CHAMBER and ID are the chamber key and office id in the region pack.
                                Repeat for each office. NY example:
                                --office "senate:59=Chair, Senate Internet & Technology Committee"
                                Region packs do not name committee chairs, so you supply the label.
     --only-offices             Show only the --office offices and the postal codes that touch them: a
                                one-office handout for a single briefing.
     --campaign-page FILE       The campaign page to take the title and company names from. Default:
                                the page under public/ whose <meta name="region"> and <meta name="campaign">
                                match the counted submissions.
     --region-pack FILE         Region pack to join postal codes with. Default: the campaign page's
                                <meta name="region-pack">, else public/regions/<region code, lower case>.json.
     --title TEXT               Campaign name for the header. Default: the campaign page's <title>.

   Writes district-evidence-<region>-<campaign>-<date>.html, -districts.csv and -postal-codes.csv, plus
   the stylesheet and fonts the HTML needs. Open the HTML in a browser and print it (Save as PDF).
   Nothing written holds signer names, email addresses or notes. */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseCampaignPage, parseOfficeOption, readExport, summarize } from './evidence.mjs';
import { districtsCsv, postalCodesCsv, renderHtml } from './render.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const PUBLIC = join(ROOT, 'public');

// public/region.js, loaded from its source text so this works whether or not Node treats a bare .js file as a module.
const { checkPack } = await import(`data:text/javascript;base64,${readFileSync(join(PUBLIC, 'region.js')).toString('base64')}`);

function fail(message) {
  console.error(`district-evidence: ${message}`);
  process.exit(1);
}

function localDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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

function readJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    return fail(`could not read ${what} ${relative(process.cwd(), file) || file}: ${err.message}`);
  }
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      region: { type: 'string' },
      campaign: { type: 'string' },
      office: { type: 'string', multiple: true },
      'only-offices': { type: 'boolean' },
      'campaign-page': { type: 'string' },
      'region-pack': { type: 'string' },
      title: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  });
} catch (err) {
  fail(`${err.message}\nRun with --help for usage.`);
}
const { values: opts, positionals } = args;

if (opts.help || positionals.length !== 1) {
  const usage = readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*([\s\S]*?)\*\//)[1];
  console.log(usage.replace(/^ {3}/gm, '').trim());
  process.exit(opts.help ? 0 : 1);
}

const exportFile = resolve(positionals[0]);
let exported;
try {
  exported = readExport(readJson(exportFile, 'the export'));
} catch (err) {
  fail(err.message);
}

if (exported.submissions.length === 0) fail('the export holds no submissions.');

let offices;
try {
  offices = (opts.office || []).map(parseOfficeOption);
} catch (err) {
  fail(err.message);
}
if (opts['only-offices'] && offices.length === 0) fail('--only-offices needs at least one --office.');

// Which region and campaign: the pairs the export holds, narrowed by --region and --campaign.
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const pairs = [...new Map(exported.submissions
  .map((sub) => ({ region: text(sub.region), campaign: text(sub.campaign) }))
  .filter((pair) => pair.region)
  .map((pair) => [`${pair.region}\u0000${pair.campaign}`, pair])).values()]
  .filter((pair) => (opts.region ? pair.region === opts.region : true))
  .filter((pair) => (opts.campaign ? pair.campaign === opts.campaign : true));
const listPairs = (list) => list.map((pair) => `${pair.region} ${pair.campaign || '(no campaign)'}`).join(', ');

let packFile = opts['region-pack'] ? resolve(opts['region-pack']) : '';
let regionCode = opts.region || '';
if (packFile) {
  if (!existsSync(packFile)) fail(`no region pack at ${opts['region-pack']}.`);
  const code = readJson(packFile, 'the region pack')?.region?.code;
  if (regionCode && code !== regionCode) fail(`--region ${regionCode} does not match the region pack, which is for ${code}.`);
  regionCode = code;
}
if (!regionCode) {
  const regions = [...new Set(pairs.map((pair) => pair.region))];
  if (regions.length === 0) fail(opts.campaign ? `no submission in the export is for campaign ${opts.campaign}.` : 'no submission in the export names a region.');
  if (regions.length > 1) fail(`the export holds several regions (${regions.join(', ')}). Choose one with --region.`);
  regionCode = regions[0];
}
const regionPairs = pairs.filter((pair) => pair.region === regionCode);

let page = null;
if (opts['campaign-page']) {
  const file = resolve(opts['campaign-page']);
  if (!existsSync(file)) fail(`no campaign page at ${opts['campaign-page']}`);
  page = { ...parseCampaignPage(readFileSync(file, 'utf8')), file };
} else {
  const matches = findHtmlFiles(PUBLIC)
    .map((file) => ({ ...parseCampaignPage(readFileSync(file, 'utf8')), file }))
    .filter((candidate) => candidate.regionPack && candidate.region === regionCode && candidate.campaign)
    .filter((candidate) => regionPairs.some((pair) => pair.campaign === candidate.campaign));
  if (matches.length > 1) {
    fail(`the export holds submissions for several campaign pages in ${regionCode} (${listPairs(matches)}). Choose one with --campaign.`);
  }
  page = matches[0] || null;
}

if (!packFile) {
  packFile = page?.regionPack
    ? (page.regionPack.startsWith('/') ? join(PUBLIC, page.regionPack.slice(1)) : resolve(dirname(page.file), page.regionPack))
    : join(PUBLIC, 'regions', `${regionCode.toLowerCase()}.json`);
}
if (!existsSync(packFile)) fail(`no region pack for ${regionCode} at ${relative(process.cwd(), packFile)}. Pass one with --region-pack.`);
const pack = readJson(packFile, 'the region pack');
const problems = checkPack(pack);
if (problems.length) fail(`the region pack ${relative(process.cwd(), packFile)} fails its checks:\n  ${problems.join('\n  ')}`);

let summary;
try {
  summary = summarize(exported.submissions, pack, {
    campaign: opts.campaign || (page?.region === pack.region.code ? page.campaign : ''),
    offices,
    companyOptions: page?.region === pack.region.code ? page.companyOptions : []
  });
} catch (err) {
  fail(err.message);
}
if (summary.totals.submissions === 0) {
  console.warn(`district-evidence: no submission in the export is for ${summary.region.code}${summary.campaign ? ` campaign ${summary.campaign}` : ''}; the summary will be empty.`);
}

// Write the files.
const today = localDate();
const outDir = opts.out ? resolve(opts.out) : join(ROOT, '.local', 'briefings', today);
mkdirSync(join(outDir, 'fonts'), { recursive: true });
const stem = [
  'district-evidence',
  summary.region.code.toLowerCase(),
  summary.campaign || 'all',
  ...(opts['only-offices'] ? offices.map((o) => `${o.chamber}-${o.district}`) : []),
  today,
  ...(exported.example ? ['EXAMPLE'] : [])
].join('-').replace(/[^A-Za-z0-9._-]+/g, '_');

const htmlFile = join(outDir, `${stem}.html`);
const districtsFile = join(outDir, `${stem}-districts.csv`);
const postalCodesFile = join(outDir, `${stem}-postal-codes.csv`);
const onlyPinned = Boolean(opts['only-offices']);

writeFileSync(htmlFile, renderHtml(summary, {
  // "Human Review First NY — Labor Ethics" -> "Human Review First NY": the campaign, not the site.
  title: opts.title || (page?.title || '').split(/\s+[—–|]\s+/)[0],
  sourceName: basename(exportFile),
  preparedAt: new Date().toISOString(),
  example: exported.example,
  onlyPinned
}));
writeFileSync(districtsFile, districtsCsv(summary, { onlyPinned }));
writeFileSync(postalCodesFile, postalCodesCsv(summary, { onlyPinned }));
copyFileSync(join(HERE, 'district-evidence.css'), join(outDir, 'district-evidence.css'));
copyFileSync(join(PUBLIC, 'fonts.css'), join(outDir, 'fonts.css'));
for (const font of readdirSync(join(PUBLIC, 'fonts')).filter((name) => name.endsWith('.woff2'))) {
  copyFileSync(join(PUBLIC, 'fonts', font), join(outDir, 'fonts', font));
}

// Report.
const t = summary.totals;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const show = (file) => (relative(process.cwd(), file).startsWith('..') || isAbsolute(relative(process.cwd(), file)) ? file : relative(process.cwd(), file));
const lines = [
  `District evidence for ${summary.region.longName}, campaign ${summary.campaign || '(none)'}${exported.example ? ' — EXAMPLE DATA' : ''}`,
  `  ${count(t.signatures, 'signature')}, ${count(t.followUps, 'follow-up')}, ${count(t.screenshots, 'screenshot')}, ${count(t.notes, 'written note')}`
    + (t.possibleRepeats ? ` (${count(t.possibleRepeats, 'possible repeat signature')}, still counted)` : ''),
  ...summary.chambers.map((c) => `  ${c.name}: signatures from ${c.districtsWithSignatures} of ${count(c.officeCount, 'district')}`
    + (c.districtsMaybeOnly ? `, and ${c.districtsMaybeOnly} more that may hold some` : '')),
  ...(summary.unplaced.postalCodes.length ? [`  Not placed in a district: ${count(summary.unplaced.counts.signatures, 'signature')} (${summary.postalNamePlural} not in the region pack's table)`] : []),
  ...(summary.excluded.total ? [`  Left out: ${count(summary.excluded.total, 'submission')} for another region or campaign, or with no ${summary.postalName} in the region`] : []),
  'Wrote:',
  `  ${show(htmlFile)}   open it, then File > Print > Save as PDF`,
  `  ${show(districtsFile)}`,
  `  ${show(postalCodesFile)}`
];
console.log(lines.join('\n'));

// Exported submissions are signer data: say so when the summary lands somewhere git would pick up.
const ignored = spawnSync('git', ['check-ignore', '-q', htmlFile], { cwd: ROOT });
if (ignored.status === 1) {
  console.warn(`district-evidence: ${show(outDir)} is inside the repository and not ignored by git. Do not commit these files.`);
}
