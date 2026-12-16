/* Forkable coverage board pack validator & status helpers. Pure ES module: no DOM, no network.

   Used by:
     - public/volunteer.js (public /volunteer/ signup & coverage board)
     - tools/manage-volunteers.mjs (local organizer volunteer desk)
     - tests/test_coverage.mjs

   Contains zero hardcoded places, names, or countries. A fork in any country replaces
   public/coverage.json with its own subdivisions, target lead bounds, optional role tracks,
   and optional tile grid. */

import { isAllowedChapterUrl, TRUSTED_HUB_DOMAIN } from './chapters.js';

export const COVERAGE_SCHEMA_VERSION = 1;
export const COVERAGE_STATUSES = ['active', 'forming', 'open'];
export const VOLUNTEER_ROLES = ['state_lead', 'research', 'tech', 'general_volunteer'];
export const VOLUNTEER_AVAILABILITY = ['', '2_4h', '5_8h', '8_plus_h', 'flexible'];
export const ROLE_SEAT_STATES = ['open', 'shared', 'filled'];
export const DEFAULT_ROLE_TRACKS = [
  { id: 'state_lead', label: 'Chapter Co-Lead', shortLabel: 'Lead' },
  { id: 'research', label: 'Policy & Lawmaker Verification', shortLabel: 'Policy' },
  { id: 'tech', label: 'Technical & Region Pack', shortLabel: 'Tech' }
];

const MAX_PROBLEMS = 25;
const UNSAFE_MARKUP = /<[a-z!/?]|javascript:/i;
const COUNTRY_REGEX = /^[A-Z]{2}$/;
const REGION_CODE_REGEX = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const TRACK_ID_REGEX = /^[a-z][a-z0-9_]{0,31}$/;
const STATUS_SET = new Set(COVERAGE_STATUSES);
const SEAT_STATE_SET = new Set(ROLE_SEAT_STATES);

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPlainText = (v) => typeof v === 'string' && v.trim().length > 0 && !UNSAFE_MARKUP.test(v);
const isIntInRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/**
 * Validate a coverage pack JSON object (public/coverage.json).
 * Returns an array of problem descriptions; an empty array means valid.
 */
export function checkCoveragePack(pack) {
  const problems = [];
  const add = (msg) => {
    if (problems.length < MAX_PROBLEMS) problems.push(msg);
  };
  const plain = (value, where) => {
    if (typeof value !== 'string' || !value.trim()) add(`${where} is missing or empty`);
    else if (UNSAFE_MARKUP.test(value)) add(`${where} contains HTML markup or javascript: links`);
  };

  if (!isRecord(pack)) return ['Coverage pack is not an object.'];
  if (pack.schemaVersion !== COVERAGE_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; expected ${COVERAGE_SCHEMA_VERSION}.`];
  }

  if (typeof pack.country !== 'string' || !COUNTRY_REGEX.test(pack.country)) {
    add('country must be a 2-letter uppercase ISO country code (e.g. "US")');
  }
  plain(pack.unitLabel, 'unitLabel');
  plain(pack.unitLabelPlural, 'unitLabelPlural');

  if (!isRecord(pack.targetLeads)) {
    add('targetLeads must be an object with min and max');
  } else {
    if (!isIntInRange(pack.targetLeads.min, 1, 10)) add('targetLeads.min must be an integer between 1 and 10');
    if (!isIntInRange(pack.targetLeads.max, 1, 10)) add('targetLeads.max must be an integer between 1 and 10');
    if (Number.isInteger(pack.targetLeads.min) && Number.isInteger(pack.targetLeads.max) && pack.targetLeads.max < pack.targetLeads.min) {
      add('targetLeads.max must be >= targetLeads.min');
    }
  }

  let trackIds = null;
  if (pack.roleTracks !== undefined && pack.roleTracks !== null) {
    if (!Array.isArray(pack.roleTracks) || pack.roleTracks.length < 1 || pack.roleTracks.length > 6) {
      add('roleTracks must be an array of 1 to 6 role objects');
    } else {
      trackIds = [];
      const seenTracks = new Set();
      pack.roleTracks.forEach((track, i) => {
        const at = `roleTracks[${i}]`;
        if (!isRecord(track)) {
          add(`${at} is not an object`);
          return;
        }
        if (typeof track.id !== 'string' || !TRACK_ID_REGEX.test(track.id)) {
          add(`${at}.id must be lowercase snake_case`);
        } else if (seenTracks.has(track.id)) {
          add(`${at}.id "${track.id}" is listed twice`);
        } else {
          seenTracks.add(track.id);
          trackIds.push(track.id);
        }
        plain(track.label, `${at}.label`);
        plain(track.shortLabel, `${at}.shortLabel`);
      });
    }
  }

  let hasGrid = false;
  let gridCols = 0;
  let gridRows = 0;
  if (pack.grid !== undefined && pack.grid !== null) {
    if (!isRecord(pack.grid)) {
      add('grid must be null or an object with cols and rows');
    } else {
      hasGrid = true;
      gridCols = pack.grid.cols;
      gridRows = pack.grid.rows;
      if (!isIntInRange(gridCols, 1, 16)) add('grid.cols must be an integer between 1 and 16');
      if (!isIntInRange(gridRows, 1, 24)) add('grid.rows must be an integer between 1 and 24');
    }
  }

  if (!Array.isArray(pack.regions) || pack.regions.length === 0) {
    add('regions must be a non-empty array');
    return problems;
  }

  const seenCodes = new Set();
  const seenCells = new Set();

  pack.regions.forEach((region, index) => {
    const at = `regions[${index}]`;
    if (!isRecord(region)) {
      add(`${at} is not an object`);
      return;
    }

    if (typeof region.code !== 'string' || !REGION_CODE_REGEX.test(region.code)) {
      add(`${at}.code must look like XX-YYY (e.g. US-NY)`);
    } else {
      if (typeof pack.country === 'string' && COUNTRY_REGEX.test(pack.country) && !region.code.startsWith(`${pack.country}-`)) {
        add(`${at}.code ${region.code} must start with ${pack.country}-`);
      }
      if (seenCodes.has(region.code)) add(`${at}.code ${region.code} is listed twice`);
      seenCodes.add(region.code);
    }

    plain(region.abbr, `${at}.abbr`);
    if (typeof region.abbr === 'string' && region.abbr.trim().length > 6) {
      add(`${at}.abbr must be 6 characters or fewer`);
    }
    plain(region.name, `${at}.name`);

    if (!STATUS_SET.has(region.status)) {
      add(`${at}.status must be "active", "forming", or "open"`);
    }

    const targetMax = region.targetMax ?? pack.targetLeads?.max;
    if (!isIntInRange(targetMax, 1, 10)) {
      add(`${at}.targetMax must be an integer between 1 and 10`);
    } else if (!isIntInRange(region.leadsCount, 0, targetMax)) {
      add(`${at}.leadsCount must be an integer between 0 and ${targetMax}`);
    } else {
      if (region.status === 'open' && region.leadsCount !== 0) {
        add(`${at} has status "open" so leadsCount must be 0`);
      }
      if (region.status === 'forming' && region.leadsCount < 1) {
        add(`${at} has status "forming" so leadsCount must be >= 1`);
      }
    }

    if (trackIds && trackIds.length > 0) {
      if (!isRecord(region.roles)) {
        add(`${at}.roles must be an object matching roleTracks`);
      } else {
        const expectedSet = new Set(trackIds);
        const actualKeys = Object.keys(region.roles);
        for (const key of actualKeys) {
          if (!expectedSet.has(key)) add(`${at}.roles has unexpected key "${key}"`);
        }
        let filledCount = 0;
        let sharedCount = 0;
        for (const id of trackIds) {
          if (!(id in region.roles)) {
            add(`${at}.roles is missing "${id}"`);
            continue;
          }
          const seatState = region.roles[id];
          if (!SEAT_STATE_SET.has(seatState)) {
            add(`${at}.roles.${id} must be "open", "shared", or "filled"`);
          } else {
            if (seatState === 'filled') filledCount += 1;
            if (seatState === 'shared') sharedCount += 1;
          }
        }
        if (Number.isInteger(region.leadsCount) && region.leadsCount !== filledCount) {
          add(`${at}.leadsCount (${region.leadsCount}) must equal filled role count (${filledCount})`);
        }
        if (sharedCount > 0 && filledCount < 1) {
          add(`${at} has a "shared" role without at least 1 "filled" primary role`);
        }
        if (region.status === 'open' && (filledCount > 0 || sharedCount > 0)) {
          add(`${at} has status "open" so every role in roles must be "open"`);
        }
      }
    }

    if (region.chapterUrl !== undefined && region.chapterUrl !== null && region.chapterUrl !== '') {
      if (region.status !== 'active') {
        add(`${at}.chapterUrl may only be set when status is "active"`);
      }
      if (!isAllowedChapterUrl(region.chapterUrl)) {
        add(`${at}.chapterUrl must be a root-relative path or an https:// ${TRUSTED_HUB_DOMAIN} URL`);
      }
    }

    if (hasGrid) {
      if (!isIntInRange(region.row, 1, gridRows) || !isIntInRange(region.col, 1, gridCols)) {
        add(`${at} must define integer row (1..${gridRows}) and col (1..${gridCols}) inside grid`);
      } else {
        const cellKey = `${region.row},${region.col}`;
        if (seenCells.has(cellKey)) add(`${at} shares grid cell (${region.row}, ${region.col}) with another region`);
        seenCells.add(cellKey);
      }
    }
  });

  return problems;
}

/**
 * Verify that public/coverage.json and public/chapters.json agree on active chapters.
 */
export function checkCoverageAgainstChapters(coveragePack, chapterRegistry) {
  const problems = [];
  if (!isRecord(coveragePack) || !Array.isArray(coveragePack.regions)) {
    return ['coveragePack.regions is missing'];
  }
  if (!isRecord(chapterRegistry) || !Array.isArray(chapterRegistry.chapters)) {
    return ['chapterRegistry.chapters is missing'];
  }

  const byCode = new Map(coveragePack.regions.map((r) => [r?.code, r]));
  const activeRegistryByCode = new Map();

  for (const ch of chapterRegistry.chapters) {
    if (ch?.status !== 'active') continue;
    activeRegistryByCode.set(ch.region, ch);
    const entry = byCode.get(ch.region);
    if (!entry) {
      problems.push(`Active chapter ${ch.region} in chapters.json is missing from coverage.json`);
      continue;
    }
    if (entry.status !== 'active') {
      problems.push(`Active chapter ${ch.region} in chapters.json has status "${entry.status}" in coverage.json (expected "active")`);
    }
    const primaryUrl = ch.campaigns?.[0]?.url || '';
    if (primaryUrl && entry.chapterUrl !== primaryUrl) {
      problems.push(`Active chapter ${ch.region} chapterUrl "${entry.chapterUrl || ''}" does not match chapters.json "${primaryUrl}"`);
    }
  }

  if (coveragePack.country === 'US') {
    for (const entry of coveragePack.regions) {
      if (entry?.status === 'active' && !activeRegistryByCode.has(entry.code)) {
        problems.push(`coverage.json marks ${entry.code} as "active", but it is not an active chapter in chapters.json`);
      }
    }
  }

  return problems;
}

/**
 * Describe each role seat for a region, supporting optional two-hat ("shared") handoff tracking.
 */
export function describeRegionRoles(region, roleTracks = DEFAULT_ROLE_TRACKS) {
  const tracks = Array.isArray(roleTracks) && roleTracks.length ? roleTracks : DEFAULT_ROLE_TRACKS;
  const count = Number.isInteger(region?.leadsCount) ? region.leadsCount : 0;
  const rawRoles = isRecord(region?.roles) ? region.roles : null;

  return tracks.map((track, index) => {
    let state = rawRoles?.[track.id];
    if (!SEAT_STATE_SET.has(state)) {
      state = index < count ? 'filled' : 'open';
    }
    if (state === 'filled') {
      return {
        id: track.id,
        label: track.label,
        shortLabel: track.shortLabel,
        state,
        stateLabel: 'Filled',
        optionSuffix: 'Filled (waitlist)',
        isAvailable: false
      };
    }
    if (state === 'shared') {
      return {
        id: track.id,
        label: track.label,
        shortLabel: track.shortLabel,
        state,
        stateLabel: 'Covered temp · Open',
        optionSuffix: 'Covered temp (open to take over)',
        isAvailable: true
      };
    }
    return {
      id: track.id,
      label: track.label,
      shortLabel: track.shortLabel,
      state: 'open',
      stateLabel: 'Open',
      optionSuffix: 'Open',
      isAvailable: true
    };
  });
}

/**
 * Compute plain-language coverage status labels for a single subdivision.
 */
export function describeRegionCoverage(region, unitLabel = 'State', roleTracks = DEFAULT_ROLE_TRACKS) {
  const max = Number.isInteger(region?.targetMax) ? region.targetMax : 3;
  const count = Number.isInteger(region?.leadsCount) ? region.leadsCount : 0;
  const isFull = count >= max;
  const safeUnit = isPlainText(unitLabel) ? unitLabel.trim() : 'State';
  const roles = describeRegionRoles(region, roleTracks);
  const openRoles = roles.filter((r) => r.state === 'open');
  const sharedRoles = roles.filter((r) => r.state === 'shared');
  const availableRoles = roles.filter((r) => r.isAvailable);
  const openRoleLabels = availableRoles.map((r) => r.shortLabel);
  const recommendedRole = openRoles[0]?.id || sharedRoles[0]?.id || 'general_volunteer';
  const roleSummaryText = roles.map((r) => `${r.shortLabel}: ${r.stateLabel}`).join(' · ');

  if (region?.status === 'active') {
    return {
      isFull,
      waitlistOnly: isFull,
      badgeText: 'Active chapter',
      slotText: isFull
        ? `Team full (${count}/${max}) · Backup waitlist open`
        : `Chapter live · ${count}/${max} leads`,
      shortTileLabel: 'LIVE',
      summaryText: isFull
        ? `${safeUnit} chapter is live and its ${max}-lead team is full. General volunteer and backup signups are open.`
        : `${safeUnit} chapter is live (${count} of ${max} co-leads confirmed). Open roles can be taken over anytime.`,
      roles,
      openRoleLabels,
      recommendedRole,
      roleSummaryText
    };
  }

  if (region?.status === 'forming') {
    return {
      isFull,
      waitlistOnly: isFull,
      badgeText: 'Forming',
      slotText: isFull
        ? `Lead team full (${count}/${max}) · Waitlist open`
        : `${count} of ${max} leads confirmed`,
      shortTileLabel: `${count}/${max}`,
      summaryText: isFull
        ? `${safeUnit} organizing team has ${count} of ${max} co-leads confirmed. Sign up to join the backup/volunteer waitlist.`
        : `${safeUnit} organizing team is forming (${count} of ${max} co-leads confirmed). Pick an open or temporary role below.`,
      roles,
      openRoleLabels,
      recommendedRole,
      roleSummaryText
    };
  }

  return {
    isFull: false,
    waitlistOnly: false,
    badgeText: 'Needs leads',
    slotText: `0 of ${max} leads`,
    shortTileLabel: `0/${max}`,
    summaryText: `No ${safeUnit.toLowerCase()} chapter yet (0 of ${max} co-leads). Step up for any open role to help verify local lawmakers and launch.`,
    roles,
    openRoleLabels,
    recommendedRole,
    roleSummaryText
  };
}

/**
 * Summarize coverage counts across all regions in a pack.
 */
export function summarizeCoverage(pack) {
  const regions = Array.isArray(pack?.regions) ? pack.regions : [];
  let activeCount = 0;
  let formingCount = 0;
  let openCount = 0;
  let fullCount = 0;

  for (const r of regions) {
    if (r?.status === 'active') activeCount += 1;
    else if (r?.status === 'forming') formingCount += 1;
    else if (r?.status === 'open') openCount += 1;
    if (Number.isInteger(r?.leadsCount) && Number.isInteger(r?.targetMax) && r.leadsCount >= r.targetMax) {
      fullCount += 1;
    }
  }

  return {
    total: regions.length,
    activeCount,
    formingCount,
    openCount,
    fullCount
  };
}

function pluralizeUnit(unit, count) {
  if (count === 1) return unit;
  if (/[bcdfghjklmnpqrstvwxz]y$/i.test(unit)) return `${unit.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/i.test(unit)) return `${unit}es`;
  return `${unit}s`;
}

/**
 * Format a compact one-line coverage summary for the visitor hub.
 */
export function formatHubCoverageLine(pack) {
  const { activeCount, formingCount, openCount } = summarizeCoverage(pack);
  const unit = isPlainText(pack?.unitLabel) ? pack.unitLabel.trim().toLowerCase() : 'region';
  const parts = [];

  if (activeCount > 0) {
    parts.push(`${activeCount} ${pluralizeUnit(unit, activeCount)} live`);
  }
  if (formingCount > 0) {
    parts.push(
      parts.length === 0
        ? `${formingCount} ${pluralizeUnit(unit, formingCount)} forming`
        : `${formingCount} forming`
    );
  }
  if (openCount > 0) {
    const verb = openCount === 1 ? 'needs' : 'need';
    parts.push(
      parts.length === 0
        ? `${openCount} ${pluralizeUnit(unit, openCount)} ${verb} volunteers`
        : `${openCount} ${verb} volunteers`
    );
  }

  return parts.length ? parts.join(' · ') : `0 ${pluralizeUnit(unit, 0)} live`;
}
