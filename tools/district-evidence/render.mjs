/* Writes a district summary from tools/district-evidence/evidence.mjs as CSV and as print-styled HTML.

   Pure string building: no files, network or page. The HTML holds no script and no inline styles;
   it links fonts.css and district-evidence.css, which build.mjs copies next to it. Every value is
   escaped, and no signer name, email, note or screenshot ever reaches either format: the summary
   does not carry them. Every place word comes from the region pack: chamber names, seat names, and
   what residents call a postal code (postal.name, such as "ZIP" or "Postcode"). */

import { companyColumns, hasEvidence, placementText, seatList, seatName } from './evidence.mjs';

/* ---------------------------------------------------------------------------------------------
   Shared helpers
   --------------------------------------------------------------------------------------------- */

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const num = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const day = (iso) => (iso ? iso.slice(0, 10) : '');

// The offices to show: every district with evidence, or only the pinned ones.
function selectDistricts(summary, onlyPinned) {
  return summary.chambers.map((chamber) => ({
    ...chamber,
    districts: chamber.districts.filter((district) => (onlyPinned ? district.pinned : true))
  }));
}

// Postal code rows touching any pinned office, when only pinned offices are shown.
function selectPostalCodes(summary, onlyPinned) {
  if (!onlyPinned) return summary.postalCodes;
  const wanted = new Set(summary.pinned.map((office) => `${office.chamber}:${office.district}`));
  return summary.postalCodes.filter((row) =>
    Object.entries(row.offices).some(([chamber, ids]) => ids.some((id) => wanted.has(`${chamber}:${id}`))));
}

const byEvidence = (a, b) =>
  (b.inDistrict.signatures - a.inDistrict.signatures)
  || (b.mayBe.signatures - a.mayBe.signatures)
  || ((b.inDistrict.followUps + b.mayBe.followUps) - (a.inDistrict.followUps + a.mayBe.followUps))
  || String(a.id).localeCompare(String(b.id), 'en', { numeric: true });

function placementLine(summary, row) {
  return summary.chambers.map((chamber) => `${chamber.shortName}: ${placementText(chamber, row.offices[chamber.key])}`).join('; ');
}

// "District 47 or 28" / "North Ward or River Ward" for a postal code's seats in one chamber.
const seatsText = (chamber, ids) => (ids && ids.length ? seatList(chamber, ids) : '');

/* ---------------------------------------------------------------------------------------------
   CSV
   --------------------------------------------------------------------------------------------- */

// RFC 4180 quoting, and a leading apostrophe on text a spreadsheet would run as a formula.
export function csvCell(value) {
  if (typeof value === 'number') return String(value);
  let cell = String(value ?? '');
  if (/^[\s\r\n]*[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  return /[",\r\n]/.test(cell) || cell !== cell.trim() ? `"${cell.replace(/"/g, '""')}"` : cell;
}

// A byte order mark first, so spreadsheet apps read accented names as UTF-8.
const toCsv = (rows) => `﻿${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

/* One row per office with evidence (or pinned): counts in district, counts that may be in district,
   the postal codes behind each, and a pair of columns per company. */
export function districtsCsv(summary, { onlyPinned = false } = {}) {
  const companies = companyColumns(summary);
  const codes = `${summary.postalNamePlural}`;
  const header = [
    'Chamber', 'District', 'Seat', `On file (region pack ${summary.packGeneratedAt || 'date unknown'})`, 'Priority',
    'Signatures in district', 'Signatures that may be in district',
    'Follow-ups in district', 'Follow-ups that may be in district',
    'Screenshots in district', 'Screenshots that may be in district',
    'Notes in district', 'Notes that may be in district',
    `${codes} in district`, `${codes} shared with other districts`, `Shares ${codes} with`,
    ...companies.flatMap((company) => [`${company.label}: in district`, `${company.label}: may be in district`])
  ];
  const rows = [header];
  for (const chamber of selectDistricts(summary, onlyPinned)) {
    for (const d of chamber.districts) {
      rows.push([
        chamber.name, d.id, d.seatName, d.holders.join('; '), d.label || (d.pinned ? 'Pinned' : ''),
        d.inDistrict.signatures, d.mayBe.signatures,
        d.inDistrict.followUps, d.mayBe.followUps,
        d.inDistrict.screenshots, d.mayBe.screenshots,
        d.inDistrict.notes, d.mayBe.notes,
        d.postalCodesIn.join(' '), d.postalCodesShared.join(' '),
        d.sharedWith.map((id) => seatName(chamber, id)).join('; '),
        ...companies.flatMap((company) => [d.inDistrict.companies[company.value] || 0, d.mayBe.companies[company.value] || 0])
      ]);
    }
  }
  return toCsv(rows);
}

/* One row per postal code with its districts in each chamber ("District 47 or 28" when the code is
   split), its counts, and the codes the region pack could not place. */
export function postalCodesCsv(summary, { onlyPinned = false } = {}) {
  const companies = companyColumns(summary);
  const header = [
    `${summary.postalName}`, 'Area',
    ...summary.chambers.map((chamber) => `${chamber.shortName} district`),
    'Placement', 'Signatures', 'Follow-ups', 'Screenshots', 'Notes',
    ...companies.map((company) => company.label)
  ];
  const row = (code, districts, placement) => [
    code.postalCode, code.locality, ...districts, placement,
    code.counts.signatures, code.counts.followUps, code.counts.screenshots, code.counts.notes,
    ...companies.map((company) => code.counts.companies[company.value] || 0)
  ];
  const rows = [header];
  for (const code of selectPostalCodes(summary, onlyPinned)) {
    rows.push(row(code, summary.chambers.map((chamber) => seatsText(chamber, code.offices[chamber.key])), placementLine(summary, code)));
  }
  if (!onlyPinned) {
    const reason = `Not placed: the region pack's ${summary.postalName} table does not list it. ${summary.unlistedReason}`.trim();
    for (const code of summary.unplaced.postalCodes) rows.push(row(code, summary.chambers.map(() => ''), reason));
  }
  return toCsv(rows);
}

/* ---------------------------------------------------------------------------------------------
   HTML
   --------------------------------------------------------------------------------------------- */

function stat(value, one, many = `${one}s`) {
  const label = value === 1 ? one : many;
  return `<li><span class="de-stat-num">${num(value)}</span><span class="de-stat-label">${escapeHtml(label)}</span></li>`;
}

// "3" with "+1 may be" beneath it when some of the evidence comes from shared postal codes.
function splitCount(inDistrict, mayBe) {
  const extra = mayBe > 0 ? `<span class="de-maybe">+${num(mayBe)} may be</span>` : '';
  return `<span class="de-num">${num(inDistrict)}</span>${extra}`;
}

function companyList(summary, district) {
  const items = companyColumns(summary)
    .map((company) => ({
      label: company.label,
      inDistrict: district.inDistrict.companies[company.value] || 0,
      mayBe: district.mayBe.companies[company.value] || 0
    }))
    .filter((company) => company.inDistrict + company.mayBe > 0)
    .map((company) => `<li>${escapeHtml(company.label)} ${company.inDistrict
      ? `<span class="de-num">${num(company.inDistrict)}</span>${company.mayBe ? ` <span class="de-maybe">+${num(company.mayBe)} may be</span>` : ''}`
      : `<span class="de-num">${num(company.mayBe)}</span> <span class="de-maybe">may be</span>`}</li>`);
  return items.length ? `<ul class="de-companies">${items.join('')}</ul>` : '<span class="de-none">None named</span>';
}

function officeHeading(chamber, district) {
  const holders = district.holders.length ? district.holders.join(', ') : 'No member on file';
  const label = district.label ? `<span class="de-priority">${escapeHtml(district.label)}</span>` : '';
  return `<strong class="de-seat">${escapeHtml(district.seatName)}</strong><span class="de-holder">${escapeHtml(holders)}</span>${label}`;
}

function pinnedCard(summary, chamber, district) {
  const any = hasEvidence(district.inDistrict) || hasEvidence(district.mayBe);
  const shared = district.sharedWith.length
    ? `<p class="de-card-note">Shared ${escapeHtml(summary.postalNamePlural)} also touch ${escapeHtml(chamber.shortName)} ${escapeHtml(seatList(chamber, district.sharedWith))}.</p>`
    : '';
  const codeList = (label, list) => (list.length
    ? `<div><dt>${escapeHtml(label)}</dt><dd class="de-codes">${list.map(escapeHtml).join(' ')}</dd></div>`
    : '');
  const body = any
    ? `<ul class="de-stats de-stats--card">
        ${stat(district.inDistrict.signatures, 'signature in district', 'signatures in district')}
        ${stat(district.mayBe.signatures, 'signature may be in district', 'signatures may be in district')}
        ${stat(district.inDistrict.followUps + district.mayBe.followUps, 'follow-up')}
        ${stat(district.inDistrict.screenshots + district.mayBe.screenshots, 'screenshot')}
      </ul>
      ${shared}
      <dl class="de-card-facts">
        <div><dt>Companies named</dt><dd>${companyList(summary, district)}</dd></div>
        ${codeList(`${summary.postalNamePlural} in district`, district.postalCodesIn)}
        ${codeList(`${summary.postalNamePlural} shared with other districts`, district.postalCodesShared)}
      </dl>`
    : `<p class="de-card-note">No signatures or follow-ups on file from this district's ${escapeHtml(summary.postalNamePlural)} yet.</p>`;
  return `<article class="de-card">
      <h3>${escapeHtml(chamber.name)} ${escapeHtml(district.seatName)}</h3>
      <p class="de-card-holder">${escapeHtml(district.holders.join(', ') || 'No member on file')}${
        district.label ? ` · <span class="de-priority">${escapeHtml(district.label)}</span>` : ''}</p>
      ${body}
    </article>`;
}

function chamberSection(summary, chamber) {
  const rows = [...chamber.districts].sort(byEvidence).map((d) => `<tr>
          <th scope="row">${officeHeading(chamber, d)}</th>
          <td>${`<span class="de-num">${num(d.inDistrict.signatures)}</span>`}</td>
          <td><span class="de-num">${num(d.mayBe.signatures)}</span>${d.sharedWith.length
            ? `<span class="de-shared">shared with ${escapeHtml(seatList(chamber, d.sharedWith))}</span>` : ''}</td>
          <td>${splitCount(d.inDistrict.followUps, d.mayBe.followUps)}</td>
          <td>${splitCount(d.inDistrict.screenshots, d.mayBe.screenshots)}</td>
          <td>${splitCount(d.inDistrict.notes, d.mayBe.notes)}</td>
          <td>${companyList(summary, d)}</td>
        </tr>`).join('');
  const lead = `Signatures from ${plural(chamber.districtsWithSignatures, 'district')} of ${num(chamber.officeCount)}`
    + (chamber.districtsMaybeOnly ? `, and ${plural(chamber.districtsMaybeOnly, 'more district')} that may hold some.` : '.');
  return `<section class="de-section de-chamber" aria-labelledby="chamber-${escapeHtml(chamber.key)}">
      <h2 id="chamber-${escapeHtml(chamber.key)}">${escapeHtml(chamber.name)}</h2>
      <p class="de-lead">${escapeHtml(lead)}</p>
      ${rows ? `<table class="de-table">
        <thead>
          <tr>
            <th scope="col">Office</th>
            <th scope="col">Signatures in district</th>
            <th scope="col">May be in district</th>
            <th scope="col">Follow-ups</th>
            <th scope="col">Screenshots</th>
            <th scope="col">Notes</th>
            <th scope="col">Companies named</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>` : '<p class="de-none">No submissions placed in this chamber yet.</p>'}
    </section>`;
}

function postalCodeSection(summary, codes, onlyPinned) {
  const rows = codes.map((code) => `<tr>
          <th scope="row"><span class="de-code">${escapeHtml(code.postalCode)}</span>${code.locality
            ? `<span class="de-holder">${escapeHtml(code.locality)}</span>` : ''}</th>
          ${summary.chambers.map((chamber) => {
            const ids = code.offices[chamber.key] || [];
            return `<td${ids.length > 1 ? ' class="de-split"' : ''}>${escapeHtml(placementText(chamber, ids))}</td>`;
          }).join('')}
          <td><span class="de-num">${num(code.counts.signatures)}</span></td>
          <td><span class="de-num">${num(code.counts.followUps)}</span></td>
          <td><span class="de-num">${num(code.counts.screenshots)}</span></td>
        </tr>`).join('');
  return `<section class="de-section" aria-labelledby="postal-heading">
      <h2 id="postal-heading">By ${escapeHtml(summary.postalName)}</h2>
      <p class="de-lead">${onlyPinned ? `${escapeHtml(summary.postalNamePlural)} that touch the offices above. ` : ''}Where a ${escapeHtml(summary.postalName)} spans more than one district, it reads "may be in" each of them, in the region pack's order.</p>
      ${rows ? `<table class="de-table de-table--codes">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(summary.postalName)}</th>
            ${summary.chambers.map((chamber) => `<th scope="col">${escapeHtml(chamber.name)}</th>`).join('')}
            <th scope="col">Signatures</th>
            <th scope="col">Follow-ups</th>
            <th scope="col">Screenshots</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>` : `<p class="de-none">No ${escapeHtml(summary.postalNamePlural)} to show.</p>`}
    </section>`;
}

function leftOutSection(summary) {
  const { unplaced, excluded } = summary;
  const items = [];
  if (unplaced.postalCodes.length) {
    items.push(`<li><strong>${plural(unplaced.counts.signatures, 'signature')} and ${plural(unplaced.counts.followUps, 'follow-up')} not placed in a district.</strong> Their ${escapeHtml(summary.postalNamePlural)} are in ${escapeHtml(summary.region.longName)} but not in the region pack's table${
      summary.unlistedReason ? ` (${escapeHtml(summary.unlistedReason.replace(/\.$/, ''))})` : ''}: <span class="de-codes">${unplaced.postalCodes.map((code) => escapeHtml(code.postalCode)).join(' ')}</span>. They are in the totals above.</li>`);
  }
  if (excluded.total) {
    const reasons = [
      [excluded.otherRegion, 'filed for another region'],
      [excluded.otherCampaign, 'filed for another campaign'],
      [excluded.missingPostalCode, `missing a ${summary.postalName}`],
      [excluded.postalCodeOutsideRegion, `with a ${summary.postalName} outside ${summary.region.longName}`]
    ].filter(([n]) => n > 0).map(([n, why]) => `${num(n)} ${why}`);
    items.push(`<li><strong>${plural(excluded.total, 'submission')} left out of every count:</strong> ${escapeHtml(reasons.join('; '))}.</li>`);
  }
  if (!items.length) return '';
  return `<section class="de-section" aria-labelledby="left-out-heading">
      <h2 id="left-out-heading">Not placed or left out</h2>
      <ul class="de-list">${items.join('')}</ul>
    </section>`;
}

/* The whole summary page.
   options: title       - campaign name for the header (the campaign page's <title>)
            sourceName  - the export's file name, shown so the reader knows what was counted
            preparedAt  - ISO time the summary was made
            example     - true for sample data: the title and a banner at the top say so
            onlyPinned  - show only the pinned offices and the postal codes that touch them */
export function renderHtml(summary, options = {}) {
  const { title = '', sourceName = '', preparedAt = '', example = false, onlyPinned = false } = options;
  const totals = summary.totals;
  const chambers = selectDistricts(summary, onlyPinned);
  const pinnedCards = summary.pinned.map(({ chamber: key, district: id }) => {
    const chamber = summary.chambers.find((c) => c.key === key);
    return pinnedCard(summary, chamber, chamber.districts.find((d) => d.id === id));
  });
  const range = summary.dateRange.first
    ? `${day(summary.dateRange.first)} to ${day(summary.dateRange.last)} (UTC)`
    : 'no dates in the export';
  const reach = summary.chambers.map((chamber) =>
    stat(chamber.districtsWithSignatures, `${chamber.shortName} district with signatures`, `${chamber.shortName} districts with signatures`)).join('');
  const repeats = totals.possibleRepeats
    ? `<p class="de-note">${plural(totals.possibleRepeats, 'signature')} share an email address, or a name and ${escapeHtml(summary.postalName)}, with an earlier signature. They are counted above; check them before quoting a number.</p>`
    : '';
  const banner = example
    ? '<p class="de-example" role="note"><strong>Example data.</strong> Built from a synthetic test file. These are not real submissions; do not share these counts.</p>'
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>${example ? 'EXAMPLE — ' : ''}District evidence — ${escapeHtml(title || summary.region.longName)}</title>
  <link rel="stylesheet" href="fonts.css">
  <link rel="stylesheet" href="district-evidence.css">
</head>
<body>
  <main class="de-sheet">
    ${banner}
    <header class="de-poster">
      <h1>District evidence summary</h1>
      ${title ? `<p class="de-campaign">${escapeHtml(title)}</p>` : ''}
      <dl class="de-facts">
        <div><dt>Region</dt><dd>${escapeHtml(summary.region.longName)}</dd></div>
        <div><dt>Campaign code</dt><dd>${escapeHtml(summary.campaign || 'none')}</dd></div>
        <div><dt>Submissions dated</dt><dd>${escapeHtml(range)}</dd></div>
        <div><dt>Prepared</dt><dd>${escapeHtml(day(preparedAt))}${sourceName ? ` from ${escapeHtml(sourceName)}` : ''}</dd></div>
        <div><dt>Districts and members from</dt><dd>Region pack generated ${escapeHtml(summary.packGeneratedAt || 'on an unknown date')}</dd></div>
      </dl>
    </header>

    <section class="de-section" aria-labelledby="totals-heading">
      <h2 id="totals-heading">Totals</h2>
      <ul class="de-stats">
        ${stat(totals.signatures, 'signature')}
        ${stat(totals.followUps, 'follow-up')}
        ${stat(totals.screenshots, 'screenshot')}
        ${stat(totals.notes, 'written note')}
        ${reach}
      </ul>
      ${repeats}
    </section>

    <section class="de-section de-rules" aria-labelledby="rules-heading">
      <h2 id="rules-heading">How to read these counts</h2>
      <ul class="de-list">
        <li><strong>Signature:</strong> a petition submission. <strong>Follow-up:</strong> the same signer adding another screenshot or company; it is evidence, not a second signature.</li>
        <li><strong>In district:</strong> the signer's ${escapeHtml(summary.postalName)} lies in this one district of the chamber, by the region pack's ${escapeHtml(summary.postalName)} table.</li>
        <li><strong>May be in district:</strong> the ${escapeHtml(summary.postalName)} spans this district and others, so the signer may live in any of them. Each such signature counts once under every district it may be in, so these columns do not add up to the totals.</li>
        <li>Counts are submissions on file, not checked voter records. Members shown are the ones on file in the region pack; confirm who holds a seat before a briefing.</li>
      </ul>
    </section>

    ${pinnedCards.length ? `<section class="de-section" aria-labelledby="priority-heading">
      <h2 id="priority-heading">Priority offices</h2>
      <div class="de-cards">${pinnedCards.join('')}</div>
    </section>` : ''}

    ${onlyPinned ? '' : chambers.map((chamber) => chamberSection(summary, chamber)).join('')}

    ${postalCodeSection(summary, selectPostalCodes(summary, onlyPinned), onlyPinned)}

    ${onlyPinned ? '' : leftOutSection(summary)}

    <footer class="de-footer">
      <p>Prepared on the organizer's own computer from an admin export. It holds counts only: no signer names, email addresses, notes or screenshots.</p>
    </footer>
  </main>
</body>
</html>
`;
}
