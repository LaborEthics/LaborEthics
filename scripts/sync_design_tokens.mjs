/* Validates public/style-guide/tokens.json and syncs or verifies CSS/doc/style-guide parity.

   Usage from repository root:
     node scripts/sync_design_tokens.mjs --check   # default; exits 1 on drift or contrast failure
     node scripts/sync_design_tokens.mjs --write   # updates TOKENS:START..TOKENS:END in CSS targets */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS_PATH = join(ROOT, 'public', 'style-guide', 'tokens.json');
const STYLES_CSS_PATH = join(ROOT, 'public', 'styles.css');
const GISCUS_CSS_PATH = join(ROOT, 'public', 'giscus', 'placard.css');
const PRINT_CSS_PATH = join(ROOT, 'tools', 'district-evidence', 'district-evidence.css');
const DESIGN_MD_PATH = join(ROOT, 'docs', 'DESIGN.md');
const STYLE_GUIDE_HTML_PATH = join(ROOT, 'public', 'style-guide', 'index.html');

const START_MARKER = '/* TOKENS:START */';
const END_MARKER = '/* TOKENS:END */';
const HEX_COLOR_RE = /^#[0-9A-F]{6}$/i;

const TOKEN_GROUPS = [
  { key: 'colors', label: 'Color Tokens' },
  { key: 'fonts', label: 'Font Stacks' },
  { key: 'typeScale', label: 'Type Scale' },
  { key: 'spacing', label: 'Spacing, Borders & Layout Geometry' },
  { key: 'borders', label: null },
  { key: 'layout', label: null },
  { key: 'elevation', label: null }
];

function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((offset) => {
    const linear = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return linear <= 0.03928 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
  });
  return (0.2126 * channels[0]) + (0.7152 * channels[1]) + (0.0722 * channels[2]);
}

export function contrastRatio(hexA, hexB) {
  if (!HEX_COLOR_RE.test(hexA) || !HEX_COLOR_RE.test(hexB)) {
    throw new Error(`Expected 6-digit hex colors, got "${hexA}" and "${hexB}".`);
  }
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function allTokenNames(tokens) {
  const names = new Set();
  for (const { key } of TOKEN_GROUPS) {
    const group = tokens?.[key];
    if (!group || typeof group !== 'object') continue;
    for (const token of Object.keys(group)) {
      names.add(`--${token}`);
    }
  }
  return names;
}

export function validateTokens(tokens) {
  const errors = [];
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) {
    return ['tokens.json must be a JSON object.'];
  }
  if (tokens.schemaVersion !== 1) {
    errors.push(`schemaVersion must be 1 (got ${JSON.stringify(tokens.schemaVersion)}).`);
  }
  if (typeof tokens.name !== 'string' || !tokens.name.trim()) {
    errors.push('name must be a non-empty string.');
  }

  for (const { key } of TOKEN_GROUPS) {
    const group = tokens[key];
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      errors.push(`Missing token group "${key}".`);
      continue;
    }
    for (const [tokenName, entry] of Object.entries(group)) {
      if (!/^[a-z][a-z0-9-]*$/.test(tokenName)) {
        errors.push(`${key}.${tokenName}: invalid token name.`);
      }
      if (!entry || typeof entry !== 'object' || typeof entry.value !== 'string' || !entry.value.trim()) {
        errors.push(`${key}.${tokenName}: missing non-empty string "value".`);
        continue;
      }
      if (key === 'colors') {
        if (!HEX_COLOR_RE.test(entry.value)) {
          errors.push(`colors.${tokenName}: value "${entry.value}" must be a 6-digit #RRGGBB hex.`);
        }
        if (typeof entry.role !== 'string' || !entry.role.trim()) {
          errors.push(`colors.${tokenName}: missing "role".`);
        }
      }
    }
  }

  if (tokens.borders?.['radius-none']?.value !== '0px') {
    errors.push(`borders.radius-none must remain "0px" (got ${JSON.stringify(tokens.borders?.['radius-none']?.value)}).`);
  }

  if (!Array.isArray(tokens.contrastPairs) || tokens.contrastPairs.length === 0) {
    errors.push('contrastPairs must be a non-empty array.');
  } else {
    for (const pair of tokens.contrastPairs) {
      const fgHex = tokens.colors?.[pair?.fg]?.value;
      const bgHex = tokens.colors?.[pair?.bg]?.value;
      if (!fgHex || !bgHex) {
        errors.push(`contrastPairs entry references unknown color token(s): ${pair?.fg} / ${pair?.bg}.`);
        continue;
      }
      const min = Number(pair.min);
      if (!Number.isFinite(min) || min < 3) {
        errors.push(`contrastPairs ${pair.fg}/${pair.bg}: invalid min threshold ${pair.min}.`);
        continue;
      }
      const ratio = contrastRatio(fgHex, bgHex);
      if (ratio < min) {
        errors.push(
          `WCAG contrast failure for ${pair.fg} (${fgHex}) on ${pair.bg} (${bgHex}): ${ratio.toFixed(2)}:1 < ${min}:1.`
        );
      }
    }
  }

  return errors;
}

export function renderTokenBlock(tokens, { subset = 'all' } = {}) {
  const lines = [`  ${START_MARKER}`];
  let inGeometrySection = false;

  for (const { key, label } of TOKEN_GROUPS) {
    const group = tokens[key];
    const entries = Object.entries(group).filter(([, entry]) => (
      subset === 'print' ? Boolean(entry.printSubset) : true
    ));
    if (!entries.length) continue;

    if (subset === 'all') {
      if (label) {
        if (lines.length > 1) lines.push('');
        lines.push(`  /* ${label} */`);
        inGeometrySection = key === 'spacing';
      } else if (inGeometrySection && (key === 'borders' || key === 'layout' || key === 'elevation')) {
        lines.push('');
      }
    } else if (lines.length > 1) {
      lines.push('');
    }

    for (const [name, entry] of entries) {
      lines.push(`  --${name}: ${entry.value};`);
    }
  }

  lines.push(`  ${END_MARKER}`);
  return lines.join('\n');
}

export function extractTokenBlock(cssText) {
  const start = cssText.indexOf(START_MARKER);
  const end = cssText.indexOf(END_MARKER);
  if (start === -1 || end === -1 || end < start) {
    return null;
  }
  const lineStart = cssText.lastIndexOf('\n', start);
  const sliceStart = lineStart === -1 ? start : lineStart + 1;
  return cssText.slice(sliceStart, end + END_MARKER.length);
}

export function replaceTokenBlock(cssText, renderedBlock) {
  const start = cssText.indexOf(START_MARKER);
  const end = cssText.indexOf(END_MARKER);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`Missing ${START_MARKER} ... ${END_MARKER} markers.`);
  }
  const lineStart = cssText.lastIndexOf('\n', start);
  const sliceStart = lineStart === -1 ? start : lineStart + 1;
  return `${cssText.slice(0, sliceStart)}${renderedBlock}${cssText.slice(end + END_MARKER.length)}`;
}

export function checkDesignMdColors(markdownText, tokens) {
  const errors = [];
  const fmMatch = markdownText.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) {
    return ['docs/DESIGN.md is missing YAML frontmatter.'];
  }
  const colorsMatch = fmMatch[1].match(/(?:^|\n)colors:\n((?:  [a-z0-9-]+:.*\n?)*)/);
  if (!colorsMatch) {
    return ['docs/DESIGN.md frontmatter is missing the colors: block.'];
  }

  const parsed = new Map();
  for (const line of colorsMatch[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([a-z0-9-]+):\s*"?(#[0-9A-Fa-f]{6})"?$/);
    if (!match) {
      errors.push(`docs/DESIGN.md colors entry could not be parsed: "${trimmed}".`);
      continue;
    }
    parsed.set(match[1], match[2].toUpperCase());
  }

  for (const [name, entry] of Object.entries(tokens.colors)) {
    const actual = parsed.get(name);
    const expected = entry.value.toUpperCase();
    if (!actual) {
      errors.push(`docs/DESIGN.md colors frontmatter is missing "${name}: \\"${expected}\\"".`);
    } else if (actual !== expected) {
      errors.push(`docs/DESIGN.md color "${name}" is ${actual}; tokens.json has ${expected}.`);
    }
  }
  for (const name of parsed.keys()) {
    if (!Object.hasOwn(tokens.colors, name)) {
      errors.push(`docs/DESIGN.md has undocumented color "${name}" not present in tokens.json.`);
    }
  }

  return errors;
}

export function checkStyleGuideSwatches(htmlText, tokens) {
  const errors = [];
  for (const [name, entry] of Object.entries(tokens.colors)) {
    const expected = entry.value.toUpperCase();
    const re = new RegExp(`<code\\s+id="tok-${name}">([^<]+)</code>`, 'i');
    const match = htmlText.match(re);
    if (!match) {
      errors.push(`public/style-guide/index.html is missing color swatch <code id="tok-${name}">${expected}</code>.`);
      continue;
    }
    const actual = match[1].trim().toUpperCase();
    if (actual !== expected) {
      errors.push(`public/style-guide/index.html swatch #tok-${name} shows ${actual}; tokens.json has ${expected}.`);
    }
  }
  return errors;
}

function checkCssSync(path, renderedBlock, label) {
  const cssText = readFileSync(path, 'utf8');
  const current = extractTokenBlock(cssText);
  if (!current) {
    return `${label} is missing ${START_MARKER} ... ${END_MARKER} markers.`;
  }
  if (current !== renderedBlock) {
    return `${label} :root tokens do not match public/style-guide/tokens.json. Run: node scripts/sync_design_tokens.mjs --write`;
  }
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = args[0] || '--check';
  if (args.length > 1 || !['--check', '--write'].includes(flag)) {
    console.error('Usage: node scripts/sync_design_tokens.mjs [--check | --write]');
    process.exit(1);
  }

  const tokens = JSON.parse(readFileSync(TOKENS_PATH, 'utf8'));
  const tokenErrors = validateTokens(tokens);
  if (tokenErrors.length) {
    console.error(`Invalid public/style-guide/tokens.json:\n  - ${tokenErrors.join('\n  - ')}`);
    process.exit(1);
  }

  const allBlock = renderTokenBlock(tokens, { subset: 'all' });
  const printBlock = renderTokenBlock(tokens, { subset: 'print' });

  if (flag === '--write') {
    for (const [filePath, block, label] of [
      [STYLES_CSS_PATH, allBlock, 'public/styles.css'],
      [GISCUS_CSS_PATH, allBlock, 'public/giscus/placard.css'],
      [PRINT_CSS_PATH, printBlock, 'tools/district-evidence/district-evidence.css']
    ]) {
      const updated = replaceTokenBlock(readFileSync(filePath, 'utf8'), block);
      writeFileSync(filePath, updated, 'utf8');
      console.log(`Synced tokens into ${label}.`);
    }
    process.exit(0);
  }

  const problems = [
    checkCssSync(STYLES_CSS_PATH, allBlock, 'public/styles.css'),
    checkCssSync(GISCUS_CSS_PATH, allBlock, 'public/giscus/placard.css'),
    checkCssSync(PRINT_CSS_PATH, printBlock, 'tools/district-evidence/district-evidence.css'),
    ...checkDesignMdColors(readFileSync(DESIGN_MD_PATH, 'utf8'), tokens),
    ...checkStyleGuideSwatches(readFileSync(STYLE_GUIDE_HTML_PATH, 'utf8'), tokens)
  ].filter(Boolean);

  if (problems.length) {
    console.error(`Design token check FAILED:\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }

  console.log(`Design tokens verified across CSS, docs/DESIGN.md, and /style-guide/ (${allTokenNames(tokens).size} tokens, ${tokens.contrastPairs.length} WCAG contrast pairs).`);
}
