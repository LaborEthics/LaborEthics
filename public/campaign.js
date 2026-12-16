/* Portable Campaign Pack validation, shared by tests/test_campaign_pack.mjs,
   scripts/sync_campaigns.mjs, public/hub.js, public/drafts.js, and local organizer tools.
   A Campaign Pack is strictly data-only JSON (no HTML, no executable JS) so organizers can share and
   inspect issue briefs safely across states and countries without running untrusted code.

   Vocabulary:
     - Platform: the reusable site template, styles, and region/intake engine.
     - Region Pack (public/regions/<code>.json): geography, postal codes, chambers, and lawmakers.
     - Campaign Pack (campaigns/<slug>/campaign.json): issue demands, dated primary-source evidence,
       and a region-neutral constituent letter template.
     - Scoping Pack (campaigns/<slug>/scoping.json): early statutory research and open questions.
     - State Overlay (campaigns/<slug>/states/us-<st>.json): state rollout, loophole, offices, and intake. */

export const CAMPAIGN_SCHEMA_VERSION = 1;
export const RECOMMENDED_MAX_AGE_DAYS = 180;
export const CAMPAIGN_STATUSES = ['draft', 'active'];
export const CAMPAIGN_STAGES = ['scoping', 'draft', 'ready'];
export const TARGETING_ELIGIBILITIES = ['target', 'open', 'excluded'];
export const OVERLAY_ROLLOUT_STATUSES = ['verifying', 'live'];
export const OVERLAY_OPERATORS = ['official', 'chapter'];
/* Decision record types, as they end a record's file name (decisions/README.md in the campaigns repository). */
export const DECISION_RECORD_TYPES = ['correction', 'scoping', 'draft', 'state-launch', 'promotion', 'pause', 'governance'];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const OPTION_VALUE = /^[a-z0-9][a-z0-9_-]{0,48}$/;
const REGION_CODE = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const CAMPAIGN_ID = /^[a-z][a-z0-9-]{0,31}$/;
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROOT_RELATIVE_PATH = /^\/(?!\/)[A-Za-z0-9\-._~/]*$/;
const UNSAFE_MARKUP = /<\s*\/?\s*[a-z][^>]*>|javascript\s*:/i;
const DOXXING_URL = /linkedin\.com\/in\/|mailto:/i;
const MAX_PROBLEMS = 25;

const has = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isDiscussionNumber = (value) => Number.isInteger(value) && value > 0 && value < 1e7;

/* Optional GitHub Discussion links (docs/PARTICIPATION.md §8.2): community.discussionNumber is the
   campaign's main thread; community.openQuestionDiscussions[i] lines up with the i-th open question
   (null when that question has no thread yet). Numbers, never titles, so pages never fuzzy-match. */
function checkDiscussionNumbers(community, where, add) {
  if (has(community, 'discussionNumber') && community.discussionNumber !== undefined && !isDiscussionNumber(community.discussionNumber)) {
    add(`${where}.discussionNumber must be a positive whole number`);
  }
  if (has(community, 'openQuestionDiscussions') && community.openQuestionDiscussions !== undefined) {
    if (!Array.isArray(community.openQuestionDiscussions)) {
      add(`${where}.openQuestionDiscussions must be a list of positive whole numbers (or null)`);
    } else {
      community.openQuestionDiscussions.forEach((value, idx) => {
        if (value !== null && !isDiscussionNumber(value)) {
          add(`${where}.openQuestionDiscussions[${idx}] must be a positive whole number or null`);
        }
      });
    }
  }
}

/* Optional decision history (docs/PARTICIPATION.md §5.6): community.decisions lists the campaign's
   decision records as repository-relative paths, decisions/YYYY-MM-DD-<slug>-<type>.md. A path is
   data, never a URL: pages build the link from the campaigns repository address themselves. */
const DECISION_RECORD_PATH = /^decisions\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

/* Returns { path, date, type } for a well-formed record path, or null. */
export function parseDecisionRecordPath(value) {
  if (typeof value !== 'string') return null;
  const match = DECISION_RECORD_PATH.exec(value);
  if (!match || !isValidIsoDate(match[1])) return null;
  // Longest type first, so "state-launch" is not read as a slug ending in "state" plus "launch".
  const type = [...DECISION_RECORD_TYPES]
    .sort((a, b) => b.length - a.length)
    .find((candidate) => match[2].endsWith(`-${candidate}`));
  return type ? { path: value, date: match[1], type } : null;
}

function checkDecisionRecords(community, where, add) {
  if (!has(community, 'decisions') || community.decisions === undefined) return;
  if (!Array.isArray(community.decisions)) {
    add(`${where}.decisions must be a list of decision record paths`);
    return;
  }
  const seen = new Set();
  community.decisions.forEach((value, idx) => {
    if (!parseDecisionRecordPath(value)) {
      add(`${where}.decisions[${idx}] must look like "decisions/YYYY-MM-DD-<slug>-<type>.md" with a real date and a known decision type`);
    } else if (seen.has(value)) {
      add(`${where}.decisions[${idx}] repeats "${value}"`);
    }
    seen.add(value);
  });
}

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
  if (pack?.stage === 'draft') return 'draft';
  if (pack?.stage === 'ready') return 'active';
  return pack?.status === 'draft' ? 'draft' : 'active';
}

export function campaignStage(pack) {
  if (pack?.stage === 'scoping') return 'scoping';
  if (pack?.stage === 'draft') return 'draft';
  if (pack?.stage === 'ready') return 'ready';
  return pack?.status === 'draft' ? 'draft' : 'ready';
}

function createValidatorContext() {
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
  const checkPlainTextList = (value, where, { minItems = 0 } = {}) => {
    if (!Array.isArray(value)) {
      add(`${where} must be a list of plain-text items`);
      return;
    }
    if (value.length < minItems) {
      add(`${where} must include at least ${minItems} item(s)`);
      return;
    }
    value.forEach((entry, idx) => {
      checkPlainText(entry, `${where}[${idx}]`);
    });
  };
  const checkSourceUrl = (url, where) => {
    if (typeof url === 'string' && DOXXING_URL.test(url)) {
      add(`${where} must not link to personal profiles (linkedin.com/in/) or mailto: addresses`);
      return;
    }
    if (!safeHttpsUrl(url)) {
      add(`${where} must be a valid https:// URL`);
    }
  };
  const checkSources = (sources, where, { requireReadDate = false } = {}) => {
    if (!Array.isArray(sources) || sources.length === 0) {
      add(`${where} must include at least one primary-source https:// URL`);
      return;
    }
    sources.forEach((src, sIdx) => {
      const sWhere = `${where}[${sIdx}]`;
      if (!isRecord(src)) {
        add(`${sWhere} is not an object`);
        return;
      }
      checkPlainText(src.label, `${sWhere}.label`);
      checkSourceUrl(src.url, `${sWhere}.url`);
      if (requireReadDate || has(src, 'readDate')) {
        if (!isValidIsoDate(src.readDate)) {
          add(`${sWhere}.readDate must be a valid YYYY-MM-DD date`);
        }
      }
    });
  };
  const checkTargeting = (targeting, where = 'targeting') => {
    if (!isRecord(targeting)) {
      add(`${where} must be an object`);
      return;
    }
    if (targeting.defaultEligibility !== 'open' && targeting.defaultEligibility !== 'listed_only') {
      add(`${where}.defaultEligibility must be "open" or "listed_only"`);
    }
    checkPlainText(targeting.scopeSummary, `${where}.scopeSummary`);
    if (!isRecord(targeting.states)) {
      add(`${where}.states must be an object keyed by region code`);
      return;
    }
    for (const [regionCode, entry] of Object.entries(targeting.states)) {
      const rWhere = `${where}.states.${regionCode}`;
      if (!REGION_CODE.test(regionCode)) {
        add(`${rWhere} key must be an ISO 3166-2 region code (e.g. "US-NY")`);
      }
      if (!isRecord(entry)) {
        add(`${rWhere} must be an object`);
        continue;
      }
      if (!TARGETING_ELIGIBILITIES.includes(entry.eligibility)) {
        add(`${rWhere}.eligibility must be "target", "open", or "excluded"`);
      }
      checkPlainText(entry.reason, `${rWhere}.reason`, entry.eligibility === 'excluded');
      const hasSourceUrl = has(entry, 'sourceUrl') && entry.sourceUrl !== undefined && entry.sourceUrl !== '';
      if (hasSourceUrl) {
        checkSourceUrl(entry.sourceUrl, `${rWhere}.sourceUrl`);
        checkPlainText(entry.sourceLabel, `${rWhere}.sourceLabel`, true);
        if (!isValidIsoDate(entry.readDate)) {
          add(`${rWhere}.readDate must be a valid YYYY-MM-DD date`);
        }
      } else {
        checkPlainText(entry.sourceLabel, `${rWhere}.sourceLabel`, false);
        if (has(entry, 'readDate') && entry.readDate !== undefined && entry.readDate !== '' && !isValidIsoDate(entry.readDate)) {
          add(`${rWhere}.readDate must be a valid YYYY-MM-DD date`);
        }
      }
    }
  };
  const checkCommunity = (community, where = 'community') => {
    if (!isRecord(community)) {
      add(`${where} must be an object`);
      return;
    }
    if (!safeHttpsUrl(community.repoUrl)) {
      add(`${where}.repoUrl must be a valid https:// URL`);
    }
    checkPlainText(community.folderPath, `${where}.folderPath`);
    if (isText(community.folderPath) && (community.folderPath.startsWith('/') || community.folderPath.includes('..') || community.folderPath.includes('\\'))) {
      add(`${where}.folderPath must be a clean relative path inside the repository`);
    }
    if (has(community, 'discussionUrl') && community.discussionUrl !== undefined && community.discussionUrl !== '' && !safeHttpsUrl(community.discussionUrl)) {
      add(`${where}.discussionUrl must be a valid https:// URL`);
    }
    if (has(community, 'issuesUrl') && community.issuesUrl !== undefined && community.issuesUrl !== '' && !safeHttpsUrl(community.issuesUrl)) {
      add(`${where}.issuesUrl must be a valid https:// URL`);
    }
    checkDiscussionNumbers(community, where, add);
    checkDecisionRecords(community, where, add);
  };
  const checkPlainRecord = (obj, where) => {
    if (!isRecord(obj)) {
      add(`${where} must be an object`);
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null || v === '') continue;
      if (typeof v !== 'string') {
        add(`${where}.${k} must be plain text`);
      } else if (UNSAFE_MARKUP.test(v)) {
        add(`${where}.${k} contains HTML markup or javascript: links (packs must be plain text)`);
      }
    }
  };

  return {
    problems,
    add,
    checkPlainText,
    checkPlainTextList,
    checkSourceUrl,
    checkSources,
    checkTargeting,
    checkCommunity,
    checkPlainRecord
  };
}

/* Returns an array of problem descriptions. An empty list means the pack is safe and structurally sound. */
export function checkCampaignPack(pack) {
  if (!isRecord(pack)) return ['The campaign pack is not an object.'];
  if (pack.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; expected ${CAMPAIGN_SCHEMA_VERSION}.`];
  }

  const {
    problems, add, checkPlainText, checkPlainTextList, checkSources, checkTargeting, checkCommunity
  } = createValidatorContext();

  if (!(typeof pack.slug === 'string' && SLUG.test(pack.slug))) {
    add('slug must be lowercase letters, digits, and hyphens (e.g. "human-review-first")');
  }
  if (has(pack, 'status') && !CAMPAIGN_STATUSES.includes(pack.status)) {
    add('status must be "draft" or "active"');
  }
  if (has(pack, 'stage') && pack.stage !== 'draft' && pack.stage !== 'ready') {
    add('stage must be "draft" or "ready" in campaign.json');
  }
  if (has(pack, 'stage') && has(pack, 'status')) {
    if (pack.stage === 'draft' && pack.status !== 'draft') {
      add(`stage "draft" conflicts with status "${pack.status}" (expected "draft")`);
    }
    if (pack.stage === 'ready' && pack.status !== 'active') {
      add(`stage "ready" conflicts with status "${pack.status}" (expected "active")`);
    }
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

  if (has(pack, 'targeting')) {
    checkTargeting(pack.targeting, 'targeting');
  }

  if (has(pack, 'community')) {
    checkCommunity(pack.community, 'community');
  }

  if (has(pack, 'companyField')) {
    if (!isRecord(pack.companyField)) {
      add('companyField must be an object');
    } else {
      checkPlainText(pack.companyField.label, 'companyField.label', true);
      checkPlainText(pack.companyField.placeholder, 'companyField.placeholder', false);
      checkPlainText(pack.companyField.defaultLetterLine, 'companyField.defaultLetterLine', false);
      if (has(pack.companyField, 'allowOtherFor')) {
        if (!Array.isArray(pack.companyField.allowOtherFor) || !pack.companyField.allowOtherFor.every((v) => typeof v === 'string' && OPTION_VALUE.test(v))) {
          add('companyField.allowOtherFor must be a list of companyOptions value keys');
        }
      }
    }
  }

  if (has(pack, 'evidenceSection')) {
    if (!isRecord(pack.evidenceSection)) {
      add('evidenceSection must be an object');
    } else {
      checkPlainText(pack.evidenceSection.heading, 'evidenceSection.heading', true);
      checkPlainText(pack.evidenceSection.lead, 'evidenceSection.lead', false);
      checkPlainText(pack.evidenceSection.disclaimer, 'evidenceSection.disclaimer', false);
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
      checkSources(row.sources, `${where}.sources`, { requireReadDate: false });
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
        checkPlainText(opt.letterLine, `${where}.letterLine`, false);
      });
    }
  }

  return problems;
}

/* Validates early statutory research briefs (campaigns/<slug>/scoping.json, stage: "scoping"). */
export function checkScopingPack(pack) {
  if (!isRecord(pack)) return ['The scoping pack is not an object.'];
  if (pack.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; expected ${CAMPAIGN_SCHEMA_VERSION}.`];
  }

  const {
    problems, add, checkPlainText, checkPlainTextList, checkSources, checkTargeting, checkCommunity
  } = createValidatorContext();

  if (!(typeof pack.slug === 'string' && SLUG.test(pack.slug))) {
    add('slug must be lowercase letters, digits, and hyphens (e.g. "ghost-jobs")');
  }
  if (pack.stage !== 'scoping') {
    add('stage must be "scoping"');
  }
  checkPlainText(pack.title, 'title');
  checkPlainText(pack.headline, 'headline');
  checkPlainText(pack.summary, 'summary');
  checkPlainText(pack.license, 'license');
  if (!isValidIsoDate(pack.lastVerified)) {
    add('lastVerified must be a valid YYYY-MM-DD date');
  }
  checkPlainText(pack.targetScope, 'targetScope');
  checkPlainTextList(pack.openQuestions, 'openQuestions', { minItems: 1 });
  checkSources(pack.sources, 'sources', { requireReadDate: true });
  checkCommunity(pack.community, 'community');
  if (has(pack, 'targeting')) {
    checkTargeting(pack.targeting, 'targeting');
  }

  return problems;
}

/* Validates per-state rollout & localization overlays (campaigns/<slug>/states/us-<st>.json). */
export function checkStateOverlay(overlay) {
  if (!isRecord(overlay)) return ['The state overlay is not an object.'];
  if (overlay.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(overlay.schemaVersion)}; expected ${CAMPAIGN_SCHEMA_VERSION}.`];
  }

  const {
    problems, add, checkPlainText, checkSourceUrl, checkSources, checkPlainRecord
  } = createValidatorContext();

  if (has(overlay, 'hubUrl')) {
    add('hubUrl is forbidden in state overlays (routing is derived by the platform)');
  }
  if (!(typeof overlay.campaignSlug === 'string' && SLUG.test(overlay.campaignSlug))) {
    add('campaignSlug must be lowercase letters, digits, and hyphens');
  }
  if (has(overlay, 'intakeCampaignId') && !(typeof overlay.intakeCampaignId === 'string' && CAMPAIGN_ID.test(overlay.intakeCampaignId))) {
    add('intakeCampaignId must be lowercase letters, digits, and hyphens (1-32 chars)');
  }
  if (!(typeof overlay.region === 'string' && REGION_CODE.test(overlay.region))) {
    add('region must be an ISO 3166-2 region code (e.g. "US-NY")');
  }
  if (!OVERLAY_ROLLOUT_STATUSES.includes(overlay.rolloutStatus)) {
    add('rolloutStatus must be "verifying" or "live"');
  }
  if (!OVERLAY_OPERATORS.includes(overlay.operator)) {
    add('operator must be "official" or "chapter"');
  }
  if (!isValidIsoDate(overlay.lastVerified)) {
    add('lastVerified must be a valid YYYY-MM-DD date');
  }

  if (!isRecord(overlay.session)) {
    add('session must be an object');
  } else {
    checkPlainText(overlay.session.badge, 'session.badge');
    checkPlainText(overlay.session.shortLabel, 'session.shortLabel');
    checkPlainText(overlay.session.leadSentence, 'session.leadSentence', false);
    checkPlainText(overlay.session.contactsHeading, 'session.contactsHeading', false);
    checkPlainText(overlay.session.contactsIntro, 'session.contactsIntro', false);
  }

  if (!isRecord(overlay.loophole)) {
    add('loophole must be an object');
  } else {
    checkPlainText(overlay.loophole.heading, 'loophole.heading');
    checkPlainText(overlay.loophole.body, 'loophole.body');
    if (has(overlay.loophole, 'sources')) {
      checkSources(overlay.loophole.sources, 'loophole.sources', { requireReadDate: true });
    }
  }

  checkPlainText(overlay.organizerCredit, 'organizerCredit');
  checkPlainText(overlay.statewideOfficesHeading, 'statewideOfficesHeading', false);

  if (!Array.isArray(overlay.statewideOffices)) {
    add('statewideOffices must be an array');
  } else {
    overlay.statewideOffices.forEach((office, idx) => {
      const where = `statewideOffices[${idx}]`;
      if (!isRecord(office)) {
        add(`${where} is not an object`);
        return;
      }
      checkPlainText(office.name, `${where}.name`);
      checkPlainText(office.subtitle, `${where}.subtitle`, false);
      checkPlainText(office.phones, `${where}.phones`, false);
      if (has(office, 'email') && office.email !== undefined && office.email !== '') {
        if (typeof office.email !== 'string' || !EMAIL_REGEX.test(office.email.trim()) || UNSAFE_MARKUP.test(office.email)) {
          add(`${where}.email must be a valid email address`);
        }
      }
      checkPlainText(office.committeeName, `${where}.committeeName`, false);
      checkPlainText(office.committeeGreeting, `${where}.committeeGreeting`, false);
      checkPlainText(office.committeePurpose, `${where}.committeePurpose`, false);
      if (has(office, 'fallbackRecipient')) {
        if (isRecord(office.fallbackRecipient)) {
          checkPlainText(office.fallbackRecipient.committeeName, `${where}.fallbackRecipient.committeeName`, false);
          checkPlainText(office.fallbackRecipient.committeeGreeting, `${where}.fallbackRecipient.committeeGreeting`, false);
          checkPlainText(office.fallbackRecipient.committeePurpose, `${where}.fallbackRecipient.committeePurpose`, false);
        } else if (typeof office.fallbackRecipient !== 'boolean') {
          add(`${where}.fallbackRecipient must be an object or boolean`);
        }
      }
      if (has(office, 'links')) {
        if (!Array.isArray(office.links)) {
          add(`${where}.links must be an array`);
        } else {
          office.links.forEach((link, lIdx) => {
            const lWhere = `${where}.links[${lIdx}]`;
            if (!isRecord(link)) {
              add(`${lWhere} is not an object`);
              return;
            }
            checkPlainText(link.label, `${lWhere}.label`);
            checkSourceUrl(link.url, `${lWhere}.url`);
            checkPlainText(link.ariaLabel, `${lWhere}.ariaLabel`, false);
            checkPlainText(link.srHint, `${lWhere}.srHint`, false);
          });
        }
      }
    });
  }

  let intakeMode = '';
  if (!isRecord(overlay.intake)) {
    add('intake must be an object');
  } else {
    intakeMode = overlay.intake.mode;
    if (intakeMode !== 'static' && intakeMode !== 'firebase') {
      add('intake.mode must be "static" or "firebase"');
    }
    checkPlainText(overlay.intake.zipExamples, 'intake.zipExamples', false);
    if (has(overlay.intake, 'firebaseConfig') && overlay.intake.firebaseConfig !== undefined && overlay.intake.firebaseConfig !== '') {
      checkPlainText(overlay.intake.firebaseConfig, 'intake.firebaseConfig', true);
      if (typeof overlay.intake.firebaseConfig === 'string' && (!/\.(?:m?js)$/.test(overlay.intake.firebaseConfig) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(overlay.intake.firebaseConfig))) {
        add('intake.firebaseConfig must be a relative or root-relative .js/.mjs path');
      }
    }
    if (has(overlay.intake, 'externalPetitionUrl') && overlay.intake.externalPetitionUrl !== undefined && overlay.intake.externalPetitionUrl !== '') {
      if (!safeHttpsUrl(overlay.intake.externalPetitionUrl)) {
        add('intake.externalPetitionUrl must be a valid https:// URL');
      }
    }
  }

  if (intakeMode === 'firebase' && !isRecord(overlay.privacy)) {
    add('privacy is required when intake.mode is "firebase"');
  } else if (has(overlay, 'privacy')) {
    if (!isRecord(overlay.privacy)) {
      add('privacy must be an object');
    } else {
      const requirePromises = intakeMode === 'firebase';
      checkPlainText(overlay.privacy.lastUpdated, 'privacy.lastUpdated', true);
      checkPlainText(overlay.privacy.deletionDate, 'privacy.deletionDate', requirePromises);
      checkPlainText(overlay.privacy.emailPurpose, 'privacy.emailPurpose', requirePromises);
      if (requirePromises || (has(overlay.privacy, 'contactEmail') && overlay.privacy.contactEmail !== undefined && overlay.privacy.contactEmail !== '')) {
        if (typeof overlay.privacy.contactEmail !== 'string' || !EMAIL_REGEX.test(overlay.privacy.contactEmail.trim()) || UNSAFE_MARKUP.test(overlay.privacy.contactEmail)) {
          add('privacy.contactEmail must be a valid email address');
        }
      }
      checkPlainText(overlay.privacy.whatWeCollect, 'privacy.whatWeCollect', false);
      checkPlainText(overlay.privacy.whoSeesIt, 'privacy.whoSeesIt', false);
      checkPlainText(overlay.privacy.howLongExtra, 'privacy.howLongExtra', false);
      checkPlainText(overlay.privacy.removeExtra, 'privacy.removeExtra', false);
    }
  }

  if (has(overlay, 'page')) {
    if (!isRecord(overlay.page)) {
      add('page must be an object');
    } else {
      for (const [k, v] of Object.entries(overlay.page)) {
        if (k === 'proposals') {
          if (!Array.isArray(v) || v.length === 0) {
            add('page.proposals must be a non-empty array');
          } else {
            v.forEach((item, idx) => {
              if (!isRecord(item)) {
                add(`page.proposals[${idx}] is not an object`);
                return;
              }
              checkPlainText(item.title, `page.proposals[${idx}].title`);
              checkPlainText(item.body, `page.proposals[${idx}].body`);
            });
          }
          continue;
        }
        if (v === undefined || v === null || v === '') continue;
        if (typeof v !== 'string') add(`page.${k} must be plain text`);
        else if (UNSAFE_MARKUP.test(v)) add(`page.${k} contains HTML markup or javascript: links (packs must be plain text)`);
      }
    }
  }
  if (has(overlay, 'contacts')) {
    if (!isRecord(overlay.contacts)) {
      add('contacts must be an object');
    } else {
      for (const [k, v] of Object.entries(overlay.contacts)) {
        if (v === undefined || v === null || v === '') continue;
        if (typeof v !== 'string') add(`contacts.${k} must be plain text`);
        else if (UNSAFE_MARKUP.test(v)) add(`contacts.${k} contains HTML markup or javascript: links (packs must be plain text)`);
      }
      if (has(overlay.contacts, 'defaultEmail') && overlay.contacts.defaultEmail !== '' && !EMAIL_REGEX.test(String(overlay.contacts.defaultEmail).trim())) {
        add('contacts.defaultEmail must be a valid email address');
      }
    }
  }
  if (has(overlay, 'formCopy')) checkPlainRecord(overlay.formCopy, 'formCopy');
  if (has(overlay, 'evidenceSectionOverride')) checkPlainRecord(overlay.evidenceSectionOverride, 'evidenceSectionOverride');
  if (has(overlay, 'footerNote')) checkPlainText(overlay.footerNote, 'footerNote', false);

  if (has(overlay, 'letterPresets')) {
    if (!isRecord(overlay.letterPresets)) {
      add('letterPresets must be an object');
    } else {
      for (const [presetKey, preset] of Object.entries(overlay.letterPresets)) {
        const pWhere = `letterPresets.${presetKey}`;
        if (!isRecord(preset)) {
          add(`${pWhere} must be an object`);
          continue;
        }
        checkPlainText(preset.id, `${pWhere}.id`);
        checkPlainText(preset.label, `${pWhere}.label`);
        checkPlainText(preset.subject, `${pWhere}.subject`);
        checkPlainText(preset.openerWithLocation, `${pWhere}.openerWithLocation`);
        checkPlainText(preset.openerWithoutLocation, `${pWhere}.openerWithoutLocation`);
        checkPlainText(preset.middle, `${pWhere}.middle`);
        checkPlainText(preset.signoff, `${pWhere}.signoff`);
      }
    }
  }

  return problems;
}

function isSafeCatalogUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  if (ROOT_RELATIVE_PATH.test(value)) return !value.includes('..');
  return Boolean(safeHttpsUrl(value));
}

/* Validates the synced front-end campaign manifest (public/catalog.json). */
export function checkCampaignCatalog(catalog) {
  if (!isRecord(catalog)) return ['The campaign catalog is not an object.'];
  if (catalog.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(catalog.schemaVersion)}; expected ${CAMPAIGN_SCHEMA_VERSION}.`];
  }

  const {
    problems, add, checkPlainText, checkPlainTextList, checkTargeting
  } = createValidatorContext();

  if (!safeHttpsUrl(catalog.campaignsRepoUrl)) {
    add('campaignsRepoUrl must be a valid https:// URL');
  }
  if (!Array.isArray(catalog.items)) {
    add('items must be an array');
    return problems;
  }

  const seenSlugs = new Set();
  catalog.items.forEach((item, idx) => {
    const where = `items[${idx}]`;
    if (!isRecord(item)) {
      add(`${where} is not an object`);
      return;
    }
    if (!(typeof item.slug === 'string' && SLUG.test(item.slug))) {
      add(`${where}.slug must be lowercase hyphenated text`);
    } else if (seenSlugs.has(item.slug)) {
      add(`${where}.slug "${item.slug}" is duplicated`);
    } else {
      seenSlugs.add(item.slug);
    }
    if (!CAMPAIGN_STAGES.includes(item.stage)) {
      add(`${where}.stage must be "scoping", "draft", or "ready"`);
    }
    checkPlainText(item.title, `${where}.title`);
    checkPlainText(item.headline, `${where}.headline`);
    checkPlainText(item.summary, `${where}.summary`);
    checkPlainText(item.license, `${where}.license`);
    if (!isValidIsoDate(item.lastVerified)) {
      add(`${where}.lastVerified must be a valid YYYY-MM-DD date`);
    }

    if (!Array.isArray(item.proposals)) {
      add(`${where}.proposals must be an array`);
    } else {
      if ((item.stage === 'draft' || item.stage === 'ready') && item.proposals.length === 0) {
        add(`${where}.proposals must be non-empty for stage "${item.stage}"`);
      }
      item.proposals.forEach((prop, pIdx) => {
        if (!isRecord(prop)) {
          add(`${where}.proposals[${pIdx}] is not an object`);
          return;
        }
        checkPlainText(prop.title, `${where}.proposals[${pIdx}].title`);
        checkPlainText(prop.body, `${where}.proposals[${pIdx}].body`);
      });
    }

    if (!Array.isArray(item.openQuestions)) {
      add(`${where}.openQuestions must be an array`);
    } else {
      checkPlainTextList(item.openQuestions, `${where}.openQuestions`);
    }

    if (has(item, 'targeting') && item.targeting !== null) {
      checkTargeting(item.targeting, `${where}.targeting`);
    }

    if (!isRecord(item.rollout)) {
      add(`${where}.rollout must be an object`);
    } else {
      if (!Array.isArray(item.rollout.liveStates)) {
        add(`${where}.rollout.liveStates must be an array`);
      } else {
        item.rollout.liveStates.forEach((st, sIdx) => {
          const sWhere = `${where}.rollout.liveStates[${sIdx}]`;
          if (!isRecord(st)) {
            add(`${sWhere} is not an object`);
            return;
          }
          if (!(typeof st.region === 'string' && REGION_CODE.test(st.region))) {
            add(`${sWhere}.region must be an ISO 3166-2 region code`);
          }
          checkPlainText(st.name, `${sWhere}.name`);
          checkPlainText(st.abbr, `${sWhere}.abbr`);
          checkPlainText(st.title, `${sWhere}.title`);
          checkPlainText(st.sessionBadge, `${sWhere}.sessionBadge`);
          if (!OVERLAY_OPERATORS.includes(st.operator)) {
            add(`${sWhere}.operator must be "official" or "chapter"`);
          }
          if (!isSafeCatalogUrl(st.url)) {
            add(`${sWhere}.url must be a root-relative path or valid https:// URL`);
          }
        });
      }
      if (!Array.isArray(item.rollout.verifyingStates)) {
        add(`${where}.rollout.verifyingStates must be an array`);
      } else {
        item.rollout.verifyingStates.forEach((st, sIdx) => {
          const sWhere = `${where}.rollout.verifyingStates[${sIdx}]`;
          if (!isRecord(st)) {
            add(`${sWhere} is not an object`);
            return;
          }
          if (!(typeof st.region === 'string' && REGION_CODE.test(st.region))) {
            add(`${sWhere}.region must be an ISO 3166-2 region code`);
          }
          checkPlainText(st.name, `${sWhere}.name`);
          checkPlainText(st.abbr, `${sWhere}.abbr`);
          if (has(st, 'operator') && !OVERLAY_OPERATORS.includes(st.operator)) {
            add(`${sWhere}.operator must be "official" or "chapter"`);
          }
          checkPlainText(st.sessionBadge, `${sWhere}.sessionBadge`, false);
        });
      }
    }

    if (!isRecord(item.community)) {
      add(`${where}.community must be an object`);
    } else {
      if (!safeHttpsUrl(item.community.folderUrl)) {
        add(`${where}.community.folderUrl must be a valid https:// URL`);
      }
      for (const optKey of ['discussionUrl', 'issuesUrl', 'shareReceiptUrl', 'launchStateUrl']) {
        if (has(item.community, optKey) && item.community[optKey] !== undefined && item.community[optKey] !== '' && !safeHttpsUrl(item.community[optKey])) {
          add(`${where}.community.${optKey} must be a valid https:// URL`);
        }
      }
      checkDiscussionNumbers(item.community, `${where}.community`, add);
      checkDecisionRecords(item.community, `${where}.community`, add);
    }
  });

  return problems;
}
