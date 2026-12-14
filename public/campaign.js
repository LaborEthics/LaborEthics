/* Portable Campaign Pack validation, shared by tests/test_campaign_pack.mjs and local organizer tools.
   A Campaign Pack is strictly data-only JSON (no HTML, no executable JS) so organizers can share and
   inspect issue briefs safely across states and countries without running untrusted code.

   Vocabulary:
     - Platform: the reusable site template, styles, and region/intake engine.
     - Region Pack (public/regions/<code>.json): geography, postal codes, chambers, and lawmakers.
     - Campaign Pack (campaigns/<slug>/campaign.json): issue demands, dated primary-source evidence,
       and a region-neutral constituent letter template. */

export const CAMPAIGN_SCHEMA_VERSION = 1;
export const RECOMMENDED_MAX_AGE_DAYS = 180;
export const CAMPAIGN_STATUSES = ['draft', 'active'];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const OPTION_VALUE = /^[a-z0-9][a-z0-9_-]{0,48}$/;
const UNSAFE_MARKUP = /<\s*\/?\s*[a-z][^>]*>|javascript\s*:/i;
const MAX_PROBLEMS = 25;

const has = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

export function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname ? parsed.href : '';
  } catch {
    return '';
  }
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function campaignFreshness(pack, now = new Date()) {
  if (!isValidIsoDate(pack?.lastVerified)) {
    return { daysOld: null, stale: true, label: 'Unverified date' };
  }
  const [y, m, d] = pack.lastVerified.split('-').map(Number);
  const verifiedMs = Date.UTC(y, m - 1, d);
  const nowUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysOld = Math.max(0, Math.floor((nowUtcMs - verifiedMs) / 86_400_000));
  const stale = daysOld > RECOMMENDED_MAX_AGE_DAYS;
  return {
    daysOld,
    stale,
    label: stale
      ? `Stale (${daysOld} days since ${pack.lastVerified} — re-check sources before publishing)`
      : `Verified ${pack.lastVerified} (${daysOld}d ago)`
  };
}

export function campaignStatus(pack) {
  return pack?.status === 'draft' ? 'draft' : 'active';
}

/* Returns an array of problem descriptions. An empty list means the pack is safe and structurally sound. */
export function checkCampaignPack(pack) {
  const problems = [];
  const add = (message) => {
    if (problems.length < MAX_PROBLEMS) problems.push(message);
  };
  const checkPlainText = (value, where, required = true) => {
    if (!required && (value === undefined || value === null || value === '')) return;
    if (!isText(value)) {
      add(`${where} is missing or empty`);
      return;
    }
    if (UNSAFE_MARKUP.test(value)) {
      add(`${where} contains HTML markup or javascript: links (packs must be plain text)`);
    }
  };
  const checkPlainTextList = (value, where) => {
    if (!Array.isArray(value)) {
      add(`${where} must be a list of plain-text items`);
      return;
    }
    value.forEach((entry, idx) => {
      checkPlainText(entry, `${where}[${idx}]`);
    });
  };

  if (!isRecord(pack)) return ['The campaign pack is not an object.'];
  if (pack.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; expected ${CAMPAIGN_SCHEMA_VERSION}.`];
  }

  if (!(typeof pack.slug === 'string' && SLUG.test(pack.slug))) {
    add('slug must be lowercase letters, digits, and hyphens (e.g. "human-review-first")');
  }
  if (has(pack, 'status') && !CAMPAIGN_STATUSES.includes(pack.status)) {
    add('status must be "draft" or "active"');
  }
  const status = campaignStatus(pack);
  if (has(pack, 'draft')) {
    if (status !== 'draft') {
      add('draft metadata is only allowed when status is "draft"');
    } else if (!isRecord(pack.draft)) {
      add('draft must be an object');
    } else {
      checkPlainText(pack.draft.stage, 'draft.stage', false);
      checkPlainText(pack.draft.targetScope, 'draft.targetScope', false);
      if (has(pack.draft, 'openQuestions')) {
        checkPlainTextList(pack.draft.openQuestions, 'draft.openQuestions');
      }
      if (has(pack.draft, 'promotionChecklist')) {
        checkPlainTextList(pack.draft.promotionChecklist, 'draft.promotionChecklist');
      }
    }
  }
  checkPlainText(pack.title, 'title');
  checkPlainText(pack.headline, 'headline');
  checkPlainText(pack.summary, 'summary');
  checkPlainText(pack.license, 'license');
  checkPlainText(pack.recommendedMode, 'recommendedMode', false);
  if (has(pack, 'recommendedMode') && pack.recommendedMode !== 'static' && pack.recommendedMode !== 'firebase') {
    add('recommendedMode must be "static" or "firebase"');
  }

  if (!isValidIsoDate(pack.lastVerified)) {
    add('lastVerified must be a valid YYYY-MM-DD date');
  }

  if (has(pack, 'topics')) {
    if (!Array.isArray(pack.topics) || !pack.topics.every((t) => typeof t === 'string' && SLUG.test(t))) {
      add('topics must be a list of lowercase hyphenated tags');
    }
  }

  if (!Array.isArray(pack.proposals) || pack.proposals.length === 0) {
    add('proposals must be a non-empty list of policy points');
  } else {
    pack.proposals.forEach((item, idx) => {
      const where = `proposals[${idx}]`;
      if (!isRecord(item)) {
        add(`${where} is not an object`);
        return;
      }
      checkPlainText(item.title, `${where}.title`);
      checkPlainText(item.body, `${where}.body`);
    });
  }

  if (!Array.isArray(pack.evidence)) {
    add('evidence must be a list (can be empty only when no entities are named)');
  } else {
    pack.evidence.forEach((row, idx) => {
      const where = `evidence[${idx}]`;
      if (!isRecord(row)) {
        add(`${where} is not an object`);
        return;
      }
      checkPlainText(row.entity, `${where}.entity`);
      checkPlainText(row.subtitle, `${where}.subtitle`, false);
      checkPlainText(row.requirement, `${where}.requirement`);
      checkPlainText(row.finePrint, `${where}.finePrint`);

      if (!Array.isArray(row.sources) || row.sources.length === 0) {
        add(`${where}.sources must include at least one primary-source https:// URL`);
      } else {
        row.sources.forEach((src, sIdx) => {
          const sWhere = `${where}.sources[${sIdx}]`;
          if (!isRecord(src)) {
            add(`${sWhere} is not an object`);
            return;
          }
          checkPlainText(src.label, `${sWhere}.label`);
          if (!safeHttpsUrl(src.url)) {
            add(`${sWhere}.url must be a valid https:// URL`);
          }
          if (has(src, 'readDate') && !isValidIsoDate(src.readDate)) {
            add(`${sWhere}.readDate must be a valid YYYY-MM-DD date`);
          }
        });
      }
    });
  }

  if (!isRecord(pack.letter)) {
    add('letter is missing');
  } else {
    checkPlainText(pack.letter.subject, 'letter.subject');
    checkPlainText(pack.letter.body, 'letter.body');
  }

  if (has(pack, 'companyOptions')) {
    if (!Array.isArray(pack.companyOptions)) {
      add('companyOptions must be a list');
    } else {
      const seen = new Set();
      pack.companyOptions.forEach((opt, idx) => {
        const where = `companyOptions[${idx}]`;
        if (!isRecord(opt)) {
          add(`${where} is not an object`);
          return;
        }
        if (!(typeof opt.value === 'string' && OPTION_VALUE.test(opt.value))) {
          add(`${where}.value must be lowercase letters, digits, hyphens, or underscores`);
        } else if (seen.has(opt.value)) {
          add(`${where}.value "${opt.value}" is duplicated`);
        } else {
          seen.add(opt.value);
        }
        checkPlainText(opt.label, `${where}.label`);
      });
    }
  }

  return problems;
}
