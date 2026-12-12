/* Region logic, shared by every deployment. Nothing in this file names a place: every fact about a
   region comes from its region pack (public/regions/<code>.json), validated by checkPack() below.

   Vocabulary: a country is divided into regions (a US state, a Canadian province, and so on). A
   region has chambers. A chamber has offices, one per seat or district. An office may have holders,
   the people in it now. The office is the record; holders are optional and change.

   This file does not touch the page, so scripts/test_region_pack.mjs can run it in Node. */

// Bump together with SCHEMA_VERSION in scripts/build_us_region.py.
export const PACK_SCHEMA_VERSION = 3;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const REGION_CODE = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;
const CHAMBER_KEY = /^[a-z][a-z0-9-]{0,31}$/;
const MAX_PROBLEMS = 25;

const has = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

// Only https addresses from a pack are turned into links.
export function safeHttpsUrl(value) {
  return typeof value === 'string' && value.startsWith('https://') ? value : '';
}

// The whole code has to match, as it does in the form field's pattern and in firestore.rules.
function compilePostalPattern(pattern) {
  return new RegExp(`^(?:${pattern})$`);
}

/* Everything that would make the page show wrong or broken contact details. An empty list means the
   pack is safe to use. The page refuses a pack with problems and falls back to the lookup links. */
export function checkPack(pack) {
  const problems = [];
  const add = (message) => {
    if (problems.length < MAX_PROBLEMS) problems.push(message);
  };
  const optionalText = (owner, field, where) => {
    if (has(owner, field) && typeof owner[field] !== 'string') add(`${where}: ${field} must be text`);
  };
  const optionalUrl = (owner, field, where) => {
    if (has(owner, field) && !safeHttpsUrl(owner[field])) add(`${where}: ${field} must start with https://`);
  };
  const optionalEmail = (owner, field, where) => {
    if (has(owner, field) && !(typeof owner[field] === 'string' && EMAIL.test(owner[field]))) {
      add(`${where}: ${field} is not an email address`);
    }
  };

  if (!isRecord(pack)) return ['The pack is not an object.'];
  if (pack.schemaVersion !== PACK_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; this page reads version ${PACK_SCHEMA_VERSION}.`];
  }

  const region = pack.region;
  if (!isRecord(region)) add('region is missing');
  else {
    if (!(typeof region.code === 'string' && REGION_CODE.test(region.code))) add('region.code must look like "US-NY"');
    if (!(typeof region.country === 'string' && /^[A-Z]{2}$/.test(region.country))) add('region.country must be a two-letter country code');
    if (!isText(region.name)) add('region.name is missing');
    optionalText(region, 'longName', 'region');
    optionalText(region, 'abbr', 'region');
  }

  const postal = pack.postal;
  let accepts = null;
  if (!isRecord(postal)) add('postal is missing');
  else {
    if (!isText(postal.name)) add('postal.name is missing');
    try {
      if (!isText(postal.pattern)) throw new Error('missing');
      accepts = compilePostalPattern(postal.pattern);
    } catch {
      add('postal.pattern is missing or is not a valid pattern');
    }
    optionalText(postal, 'unlistedReason', 'postal');
    if (has(postal, 'localities')) {
      const ok = Array.isArray(postal.localities) && postal.localities.every((entry) =>
        isRecord(entry) && isText(entry.name) && Array.isArray(entry.prefixes)
        && entry.prefixes.length > 0 && entry.prefixes.every(isText));
      if (!ok) add('postal.localities must be a list of { prefixes: [...], name }');
    }
  }

  const chamberOffices = new Map();
  if (!Array.isArray(pack.chambers) || pack.chambers.length === 0) add('chambers is empty');
  else {
    for (const chamber of pack.chambers) {
      if (!isRecord(chamber)) {
        add('a chamber is not an object');
        continue;
      }
      const where = `chamber "${chamber.key}"`;
      if (!(typeof chamber.key === 'string' && CHAMBER_KEY.test(chamber.key))) {
        add(`${where}: key must be lowercase letters, digits or hyphens`);
      } else if (chamberOffices.has(chamber.key)) {
        add(`${where}: key is used twice`);
      }
      for (const field of ['name', 'shortName', 'memberTitle']) {
        if (!isText(chamber[field])) add(`${where}: ${field} is missing`);
      }
      for (const field of ['memberLongTitle', 'memberTitlePlural', 'notice']) optionalText(chamber, field, where);
      optionalUrl(chamber, 'lookupUrl', where);

      const offices = isRecord(chamber.offices) ? chamber.offices : {};
      if (Object.keys(offices).length === 0) add(`${where}: no offices`);
      chamberOffices.set(chamber.key, offices);

      for (const [id, office] of Object.entries(offices)) {
        const seat = `${where} office "${id}"`;
        if (!isRecord(office)) {
          add(`${seat}: not an object`);
          continue;
        }
        optionalText(office, 'name', seat);
        optionalUrl(office, 'officeUrl', seat);
        optionalUrl(office, 'contactFormUrl', seat);
        optionalEmail(office, 'email', seat);
        if (has(office, 'seats') && !(Number.isInteger(office.seats) && office.seats >= 1)) {
          add(`${seat}: seats must be a whole number, 1 or more`);
        }
        if (has(office, 'holders') && !Array.isArray(office.holders)) add(`${seat}: holders must be a list`);
        for (const holder of Array.isArray(office.holders) ? office.holders : []) {
          if (!isRecord(holder) || !isText(holder.name)) {
            add(`${seat}: a holder has no name`);
            continue;
          }
          const who = `${seat} holder "${holder.name}"`;
          optionalEmail(holder, 'email', who);
          optionalUrl(holder, 'profileUrl', who);
          optionalUrl(holder, 'contactFormUrl', who);
          for (const field of ['party', 'capitolPhone', 'districtPhone']) optionalText(holder, field, who);
        }
      }
    }
  }

  if (!isRecord(pack.postalCodes) || Object.keys(pack.postalCodes).length === 0) add('postalCodes is empty');
  else {
    for (const [code, record] of Object.entries(pack.postalCodes)) {
      if (accepts && !accepts.test(code)) add(`postal code ${code} does not match postal.pattern, so the page would call it out of region`);
      if (!isRecord(record)) {
        add(`postal code ${code}: not an object`);
        continue;
      }
      for (const [key, ids] of Object.entries(record)) {
        const offices = chamberOffices.get(key);
        if (!offices) add(`postal code ${code}: "${key}" is not a chamber`);
        else if (!Array.isArray(ids)) add(`postal code ${code}: ${key} must be a list of office ids`);
        else {
          for (const id of ids) {
            if (!has(offices, id)) add(`postal code ${code}: ${key} office "${id}" has no record`);
          }
        }
      }
    }
  }

  return problems;
}

/* A checked pack, wrapped with the questions the page asks about a region. */
export function createRegion(pack) {
  const { region, postal, chambers, postalCodes } = pack;
  const accepts = compilePostalPattern(postal.pattern);
  const localities = postal.localities || [];

  return {
    code: region.code,
    country: region.country,
    // "New York", as in "a New York ZIP"
    name: region.name,
    // "New York State", as in "outside New York State"
    longName: region.longName || region.name,
    // "NY", as in "your NY lawmakers"
    abbr: region.abbr || region.name,
    // What residents call the code: "ZIP"
    postalName: postal.name,
    // Why a code in the region's range may be missing from the table
    unlistedReason: postal.unlistedReason || '',
    chambers,

    // In the region's range of codes. A coarse test: ranges overlap neighbours and include codes no map lists.
    accepts: (code) => accepts.test(code),

    // In the table of codes that are matched to offices.
    isListed: (code) => has(postalCodes, code),

    // A plain-language place for a code ("Brooklyn, NY"), or null when the pack has none for it.
    localityFor(code) {
      if (!accepts.test(code)) return null;
      const match = localities.find((entry) => entry.prefixes.some((prefix) => code.startsWith(prefix)));
      return match ? match.name : null;
    },

    // Every office the code touches, chamber by chamber. Null when the code is not in the table.
    officesFor(code) {
      if (!has(postalCodes, code)) return null;
      const record = postalCodes[code];
      return chambers.map((chamber) => ({
        chamber,
        items: (has(record, chamber.key) ? record[chamber.key] : [])
          .map((id) => ({ id, office: has(chamber.offices, id) ? chamber.offices[id] : null }))
      }));
    }
  };
}

// The people on file for an office. Empty when the seat is vacant or the data has nobody.
export function holdersOf(office) {
  return office?.holders || [];
}

// How many seats the office has. More than one in a multi-member district.
export function seatCount(office) {
  return office?.seats || 1;
}

// "District 12", or the seat's own name where seats are not numbered ("Ward 1", "7th Hampden").
export function seatName(office, id) {
  return office?.name || `District ${id}`;
}

/* Where an email to the office goes: the seat's own address where the chamber has one, since it
   outlives the person, and otherwise the address of each person on file. */
export function officeEmails(office) {
  if (office?.email) return [office.email];
  return holdersOf(office).map((holder) => holder.email).filter(Boolean);
}

/* The people an email to the office reaches, who are the ones the letter greets: everyone on file
   when the seat has its own address, otherwise those with an address of their own. */
export function emailedHolders(office) {
  const holders = holdersOf(office);
  return office?.email ? holders : holders.filter((holder) => holder.email);
}

// A contact form for the office, when that is how it takes messages.
export function officeContactForm(office) {
  const forms = [office?.contactFormUrl, ...holdersOf(office).map((holder) => holder.contactFormUrl)];
  return forms.map(safeHttpsUrl).find(Boolean) || '';
}

// "Senator" for one person, "Senators" for several.
export function memberTitle(chamber, count = 1) {
  return count > 1 ? (chamber.memberTitlePlural || `${chamber.memberTitle}s`) : chamber.memberTitle;
}

export function formatList(items) {
  if (items.length <= 1) return items[0] || '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/* The letter's opening line, addressed to whoever holds the chosen offices:
   "Hi Senator A and Assemblymembers B and C's teams,". Empty when nobody is on file.
   groups: [{ chamber, holders }], in chamber order. */
export function greetingFor(groups) {
  const named = groups.filter((group) => group.holders.length > 0);
  if (!named.length) return '';
  const parts = named.map(({ chamber, holders }) =>
    `${memberTitle(chamber, holders.length)} ${formatList(holders.map((holder) => holder.name))}`);
  const people = named.reduce((total, group) => total + group.holders.length, 0);
  return `Hi ${parts.join(' and ')}'s ${people > 1 ? 'teams' : 'team'},`;
}
