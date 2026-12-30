/* Automated design system, token parity, CSS purity, HTML CSP/accessibility,
   and component registry contract tests.

   Run from the project root, no install needed:
       node tests/test_design_system.mjs */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

const {
  allTokenNames,
  checkDesignMdColors,
  checkStyleGuideSwatches,
  extractTokenBlock,
  renderTokenBlock,
  validateTokens
} = await import(pathToFileURL(join(ROOT, 'scripts', 'sync_design_tokens.mjs')).href);

const { applyRegionToHref, leavesPage } = await import(pathToFileURL(join(ROOT, 'public', 'nav.js')).href);

const TOKEN_HOST_FILES = new Set([
  'public/styles.css',
  'public/giscus/placard.css',
  'tools/district-evidence/district-evidence.css'
]);
const ALLOWED_CATEGORIES = new Set(['actions', 'data', 'chrome', 'layout', 'forms', 'overlays', 'civic']);
const ALLOWED_STATUSES = new Set(['stable', 'experimental']);
const MASTHEAD_MODIFIERS = ['masthead--platform', 'masthead--campaign'];
const FOOTER_MODIFIERS = ['site-footer--hub', 'site-footer--platform', 'site-footer--campaign', 'site-footer--tool'];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadTokens() {
  return JSON.parse(read('public', 'style-guide', 'tokens.json'));
}

function findFiles(dir, ext) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...findFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      found.push(full);
    }
  }
  return found.sort();
}

function getAttr(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${escapeRegex(name)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = attrs.match(re);
  if (!match) return null;
  return match[1] ?? match[2] ?? '';
}

function classTokens(attrs) {
  const raw = getAttr(attrs, 'class');
  if (!raw) return [];
  return raw.trim().split(/\s+/).filter(Boolean);
}

/**
 * Lint a CSS document against the placard design system rules.
 * Pure function exported so refusal tests exercise the exact production linter.
 */
export function lintCssText(cssText, {
  relPath = 'test.css',
  allowTokenBlock = false,
  allowedCustomPropPattern = null,
  allowedTokens = allTokenNames(loadTokens())
} = {}) {
  const errors = [];
  let source = cssText;

  if (allowTokenBlock) {
    source = source.replace(/\/\*\s*TOKENS:START\s*\*\/[\s\S]*?\/\*\s*TOKENS:END\s*\*\//g, '');
  }

  // Strip CSS comments after token block removal so marker comments are recognized first.
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '');

  for (const match of stripped.matchAll(/#[0-9a-fA-F]{3,8}(?![a-zA-Z0-9_-])/g)) {
    errors.push(`${relPath}: raw hex color "${match[0]}" outside token block.`);
  }
  for (const match of stripped.matchAll(/\brgba?\s*\(/gi)) {
    errors.push(`${relPath}: raw rgb/rgba color "${match[0]}" outside token block.`);
  }
  for (const match of stripped.matchAll(/\bhsla?\s*\(/gi)) {
    errors.push(`${relPath}: raw hsl/hsla color "${match[0]}" outside token block.`);
  }

  for (const match of stripped.matchAll(/\b(border(?:-(?:top|bottom|left|right|start|end)){0,2}-radius)\s*:\s*([^;{}]+)/gi)) {
    const prop = match[1];
    const value = match[2].replace(/\s*!important\s*$/i, '').trim();
    if (!/^(?:0(?:px)?|var\(--radius-none\))$/i.test(value)) {
      errors.push(`${relPath}: ${prop} must be 0, 0px, or var(--radius-none) (got "${value}").`);
    }
  }

  for (const match of stripped.matchAll(/\b(?:-webkit-)?background-clip\s*:\s*text\b/gi)) {
    errors.push(`${relPath}: forbidden "${match[0]}".`);
  }

  for (const match of stripped.matchAll(/\bbox-shadow\s*:\s*([^;{}]+)/gi)) {
    const value = match[1].replace(/\s*!important\s*$/i, '').trim();
    if (!/^(?:none|var\(--shadow-sheet\))$/i.test(value)) {
      errors.push(`${relPath}: box-shadow must be none or var(--shadow-sheet) (got "${value}").`);
    }
  }

  if (!allowTokenBlock && /(?:^|[^a-zA-Z0-9_-]):root(?![a-zA-Z0-9_-])/i.test(stripped)) {
    errors.push(`${relPath}: :root is allowed only in public/styles.css and tools/district-evidence/district-evidence.css.`);
  }

  for (const match of stripped.matchAll(/(?:^|[{;\s])(--[a-z0-9-]+)\s*:/gi)) {
    const propName = match[1];
    if (!allowedTokens.has(propName) && !(allowedCustomPropPattern && allowedCustomPropPattern.test(propName))) {
      errors.push(`${relPath}: undeclared custom property "${propName}" not in tokens.json.`);
    }
  }

  for (const match of stripped.matchAll(/\bvar\(\s*(--[a-z0-9-]+)/gi)) {
    const varName = match[1];
    if (!allowedTokens.has(varName)) {
      errors.push(`${relPath}: unknown token reference "var(${varName})" not in tokens.json.`);
    }
  }

  return errors;
}

/**
 * Lint a public HTML document for CSP, external assets, landmarks, headings,
 * masthead/footer modifiers, responsive table labels, summary headings, and control labels.
 */
export function lintHtmlText(htmlText, { relPath = 'test.html' } = {}) {
  const errors = [];
  const stripped = htmlText.replace(/<!--[\s\S]*?-->/g, '');

  if (/\sstyle\s*=/i.test(stripped)) {
    errors.push(`${relPath}: contains inline style="..." attribute.`);
  }

  for (const match of stripped.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const isJson = /\btype\s*=\s*["']application\/json["']/i.test(attrs);
    const isLdJson = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
    const src = getAttr(attrs, 'src');
    const hasSrcAttr = src !== null || /(?:^|\s)src(?:\s*=|\s|$)/i.test(attrs);
    const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
    const isLocalModuleSrc = isModule && Boolean(src) && !/^(?:https?:)?\/\//i.test(src.trim()) && !/\S/.test(body);
    if (isLdJson) {
      if (hasSrcAttr) {
        errors.push(`${relPath}: <script type="application/ld+json"> must not have a src attribute.`);
      } else {
        try {
          JSON.parse(body);
        } catch (err) {
          errors.push(`${relPath}: <script type="application/ld+json"> contains invalid JSON (${err.message}).`);
        }
      }
    } else if (!isJson && !isLocalModuleSrc) {
      errors.push(`${relPath}: has inline or external executable <script${attrs}>.`);
    }
  }

  for (const match of stripped.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1] || '';
    const href = (getAttr(attrs, 'href') || '').trim();
    const rel = (getAttr(attrs, 'rel') || '').toLowerCase();
    if (/^(?:https?:)?\/\//i.test(href) && (rel.includes('stylesheet') || rel.includes('preload') || /fonts\.google|fonts\.gstatic/i.test(href))) {
      errors.push(`${relPath}: external stylesheet or font link "${href}" is forbidden.`);
    }
  }

  // Strip <script> blocks after CSP validation so JSON text never interferes with tag linting.
  const markup = stripped.replace(/<script\b[\s\S]*?<\/script>/gi, '');

  const htmlTag = markup.match(/<html\b([^>]*)>/i);
  if (!htmlTag || !(getAttr(htmlTag[1] || '', 'lang') || '').trim()) {
    errors.push(`${relPath}: missing <html lang="...">.`);
  }

  let hasViewport = false;
  for (const match of markup.matchAll(/<meta\b([^>]*)>/gi)) {
    if ((getAttr(match[1] || '', 'name') || '').toLowerCase() === 'viewport') {
      hasViewport = true;
      break;
    }
  }
  if (!hasViewport) {
    errors.push(`${relPath}: missing <meta name="viewport"...>.`);
  }

  const titleMatch = markup.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch || !titleMatch[1].trim()) {
    errors.push(`${relPath}: missing non-empty <title>.`);
  }

  let hasSkipLink = false;
  for (const match of markup.matchAll(/<a\b([^>]*)>/gi)) {
    if (classTokens(match[1] || '').includes('skip-link')) {
      hasSkipLink = true;
      break;
    }
  }
  if (!hasSkipLink) {
    errors.push(`${relPath}: missing .skip-link.`);
  }

  // Strip <dialog> and <template> before checking document heading hierarchy.
  const headingScope = markup
    .replace(/<dialog\b[\s\S]*?<\/dialog>/gi, '')
    .replace(/<template\b[\s\S]*?<\/template>/gi, '');

  let h1Count = 0;
  let prevLevel = 0;
  for (const match of headingScope.matchAll(/<h([1-6])\b[^>]*>/gi)) {
    const level = Number(match[1]);
    if (level === 1) h1Count += 1;
    if (prevLevel > 0 && level > prevLevel + 1) {
      errors.push(`${relPath}: skipped heading level h${prevLevel} -> h${level}.`);
    }
    prevLevel = level;
  }
  if (h1Count !== 1) {
    errors.push(`${relPath}: expected exactly 1 <h1> outside <dialog>/<template> (found ${h1Count}).`);
  }

  for (const match of markup.matchAll(/<header\b([^>]*)>/gi)) {
    const classes = classTokens(match[1] || '');
    if (classes.includes('masthead') && !MASTHEAD_MODIFIERS.some((m) => classes.includes(m))) {
      errors.push(`${relPath}: <header class="masthead"> must include masthead--platform or masthead--campaign.`);
    }
  }

  for (const match of markup.matchAll(/<footer\b([^>]*)>/gi)) {
    const classes = classTokens(match[1] || '');
    if (classes.includes('site-footer') && !FOOTER_MODIFIERS.some((m) => classes.includes(m))) {
      errors.push(`${relPath}: <footer class="site-footer"> must include site-footer--hub, --platform, --campaign, or --tool.`);
    }
  }

  for (const match of markup.matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi)) {
    const tableClasses = classTokens(match[1] || '');
    if (!tableClasses.includes('statutory-table')) continue;
    const tableBody = match[2] || '';
    for (const tdMatch of tableBody.matchAll(/<td\b([^>]*)>/gi)) {
      const label = getAttr(tdMatch[1] || '', 'data-label');
      if (!label || !label.trim()) {
        errors.push(`${relPath}: <td> inside .statutory-table is missing non-empty data-label="...".`);
      }
    }
  }

  for (const match of markup.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)) {
    if (/<h[1-6]\b/i.test(match[1] || '')) {
      errors.push(`${relPath}: <summary> must not contain <h1..h6> headings.`);
    }
  }

  const labelForIds = new Set();
  const labelRanges = [];
  for (const match of markup.matchAll(/<label\b([^>]*)>[\s\S]*?<\/label>/gi)) {
    const forId = getAttr(match[1] || '', 'for');
    if (forId && forId.trim()) {
      labelForIds.add(forId.trim());
    }
    labelRanges.push([match.index, match.index + match[0].length]);
  }

  for (const match of markup.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    if (tag === 'input') {
      const inputType = (getAttr(attrs, 'type') || 'text').trim().toLowerCase();
      if (inputType === 'hidden') continue;
    }
    const id = (getAttr(attrs, 'id') || '').trim();
    const ariaLabel = (getAttr(attrs, 'aria-label') || '').trim();
    const ariaLabelledBy = (getAttr(attrs, 'aria-labelledby') || '').trim();
    const hasForLabel = Boolean(id && labelForIds.has(id));
    const hasAncestorLabel = labelRanges.some(([start, end]) => match.index >= start && match.index <= end);
    if (!hasForLabel && !hasAncestorLabel && !ariaLabel && !ariaLabelledBy) {
      errors.push(`${relPath}: <${tag}${id ? ` id="${id}"` : ''}> has no accessible label.`);
    }
  }

  const idCounts = new Map();
  const popoverIds = new Set();
  for (const match of markup.matchAll(/<[a-z0-9-]+\b([^>]*)>/gi)) {
    const attrs = match[1] || '';
    const id = (getAttr(attrs, 'id') || '').trim();
    if (!id) continue;
    idCounts.set(id, (idCounts.get(id) || 0) + 1);
    if (/(?:^|\s)popover(?:\s*=|\s|$)/i.test(attrs)) {
      popoverIds.add(id);
    }
  }

  for (const match of markup.matchAll(/\bpopovertarget\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const targetId = (match[1] ?? match[2] ?? '').trim();
    if (!targetId) {
      errors.push(`${relPath}: popovertarget attribute must not be empty.`);
    } else if (!popoverIds.has(targetId)) {
      errors.push(`${relPath}: popovertarget="${targetId}" does not match any element with [popover].`);
    } else if ((idCounts.get(targetId) || 0) !== 1) {
      errors.push(`${relPath}: popover target id="${targetId}" is duplicated (${idCounts.get(targetId)} elements).`);
    }
  }

  return errors;
}

/**
 * Validate public/style-guide/components.json against public/styles.css
 * and public/style-guide/index.html.
 */
export function lintComponentRegistry(registry, stylesCssText, styleGuideHtmlText) {
  const errors = [];
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return ['components.json must be a JSON object.'];
  }
  if (registry.schemaVersion !== 1) {
    errors.push(`schemaVersion must be 1 (got ${JSON.stringify(registry.schemaVersion)}).`);
  }
  if (!Array.isArray(registry.components) || registry.components.length === 0) {
    errors.push('components must be a non-empty array.');
    return errors;
  }

  const stylesNoComments = stylesCssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const seenIds = new Set();

  for (const comp of registry.components) {
    if (!comp || typeof comp !== 'object') {
      errors.push('Component entry must be an object.');
      continue;
    }
    if (typeof comp.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(comp.id)) {
      errors.push(`Invalid component id: ${JSON.stringify(comp.id)}.`);
    } else if (seenIds.has(comp.id)) {
      errors.push(`Duplicate component id: "${comp.id}".`);
    } else {
      seenIds.add(comp.id);
    }

    if (!ALLOWED_CATEGORIES.has(comp.category)) {
      errors.push(`${comp.id}: invalid category "${comp.category}".`);
    }
    if (!ALLOWED_STATUSES.has(comp.status)) {
      errors.push(`${comp.id}: invalid status "${comp.status}".`);
    }

    for (const field of ['name', 'cssSection', 'specimenId', 'summary', 'whenToUse', 'whenNotToUse', 'accessibility', 'html']) {
      if (typeof comp[field] !== 'string' || !comp[field].trim()) {
        errors.push(`${comp.id}: missing non-empty "${field}".`);
      }
    }

    if (!Array.isArray(comp.classes) || comp.classes.length === 0) {
      errors.push(`${comp.id}: classes must be a non-empty array.`);
    } else {
      for (const cls of comp.classes) {
        if (typeof cls !== 'string' || !/^\.[a-z][a-z0-9_-]*$/i.test(cls)) {
          errors.push(`${comp.id}: invalid class selector "${cls}".`);
          continue;
        }
        const selectorRe = new RegExp(`${escapeRegex(cls)}(?![a-zA-Z0-9_-])`);
        if (!selectorRe.test(stylesNoComments)) {
          errors.push(`${comp.id}: declared class "${cls}" was not found in public/styles.css.`);
        }
      }
    }

    if (typeof comp.cssSection === 'string' && comp.cssSection.trim()) {
      if (!stylesCssText.includes(comp.cssSection)) {
        errors.push(`${comp.id}: cssSection "${comp.cssSection}" was not found in public/styles.css.`);
      }
    }

    if (typeof comp.specimenId === 'string' && comp.specimenId.trim()) {
      const specimenRe = new RegExp(`\\bid\\s*=\\s*["']${escapeRegex(comp.specimenId)}["']`);
      if (!specimenRe.test(styleGuideHtmlText)) {
        errors.push(`${comp.id}: specimenId "${comp.specimenId}" was not found in public/style-guide/index.html.`);
      }
    }

    if (typeof comp.html === 'string' && comp.html.trim()) {
      if (/\sstyle\s*=/i.test(comp.html)) {
        errors.push(`${comp.id}: html snippet contains inline style="...".`);
      }
      if (/<script\b/i.test(comp.html)) {
        errors.push(`${comp.id}: html snippet contains <script>.`);
      }
      if (/javascript:/i.test(comp.html)) {
        errors.push(`${comp.id}: html snippet contains javascript:.`);
      }
      if (Array.isArray(comp.classes) && comp.classes.length > 0) {
        const bareClasses = comp.classes.map((c) => c.replace(/^\./, ''));
        const htmlClassValues = [...comp.html.matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)]
          .flatMap((m) => (m[1] ?? m[2] ?? '').trim().split(/\s+/));
        const hasDeclaredClass = bareClasses.some((cls) => htmlClassValues.includes(cls));
        if (!hasDeclaredClass) {
          errors.push(`${comp.id}: html snippet does not use any of its declared classes.`);
        }
      }
    }
  }

  return errors;
}

/**
 * Extract footer column titles and link labels from a page's <footer class="site-footer">.
 */
export function extractFooterNav(htmlText) {
  const stripped = htmlText.replace(/<!--[\s\S]*?-->/g, '');
  const footerMatch = stripped.match(/<footer\b[^>]*class\s*=\s*["'][^"']*\bsite-footer\b[^"']*["'][^>]*>([\s\S]*?)<\/footer>/i);
  if (!footerMatch) return null;
  const cols = [];
  for (const colMatch of footerMatch[1].matchAll(/<div\b[^>]*class\s*=\s*["'][^"']*\bfooter-col\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)) {
    const colHtml = colMatch[1];
    const titleMatch = colHtml.match(/<h[1-6]\b[^>]*class\s*=\s*["'][^"']*\bfooter-col-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
    const links = [...colHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
      .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
    cols.push({ title, links });
  }
  return cols;
}

/**
 * Verify that all pages in a group share identical footer column titles and link labels.
 */
export function checkFooterNavParity(pages) {
  const errors = [];
  if (pages.length < 2) return errors;
  const [baseline, ...rest] = pages;
  const baseNav = extractFooterNav(baseline.html);
  if (!baseNav || baseNav.length === 0) {
    return [`${baseline.relPath}: missing .site-footer navigation columns.`];
  }
  const baseSig = JSON.stringify(baseNav);
  for (const page of rest) {
    const nav = extractFooterNav(page.html);
    if (!nav || nav.length === 0) {
      errors.push(`${page.relPath}: missing .site-footer navigation columns.`);
      continue;
    }
    if (JSON.stringify(nav) !== baseSig) {
      errors.push(
        `${page.relPath}: footer navigation differs from ${baseline.relPath}.\n` +
        `    expected: ${baseSig}\n` +
        `    actual:   ${JSON.stringify(nav)}`
      );
    }
  }
  return errors;
}

function extractPageMasthead(htmlText) {
  const stripped = htmlText.replace(/<!--[\s\S]*?-->/g, '');
  const scope = stripped.split(/<main\b/i)[0];
  const headerMatch = scope.match(/<header\b([^>]*)>([\s\S]*?)<\/header>/i);
  if (!headerMatch) return null;
  const headerClasses = classTokens(headerMatch[1] || '');
  if (!headerClasses.includes('masthead')) return null;

  const body = headerMatch[2];
  const isPlatform = headerClasses.includes('masthead--platform');
  const hasRoleTag = /\bmasthead-role\b/.test(body);

  const navMatch = body.match(/<nav\b[^>]*class\s*=\s*["'][^"']*\bmasthead-nav\b[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i);
  const navHtml = navMatch ? navMatch[1] : '';
  const topBarHtml = navHtml.split(/<(?:button|div)\b/i)[0];
  const topLinks = [...topBarHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({
    href: (getAttr(m[1] || '', 'href') || '').trim(),
    classes: classTokens(m[1] || ''),
    ariaCurrent: (getAttr(m[1] || '', 'aria-current') || '').trim(),
    label: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  }));

  const menuBtnMatch = navHtml.match(/<button\b([^>]*class\s*=\s*["'][^"']*\bmasthead-menu-btn\b[^"']*["'][^>]*)>/i);
  const menuTarget = menuBtnMatch ? (getAttr(menuBtnMatch[1] || '', 'popovertarget') || '').trim() : '';

  const dirGroups = [];
  const dirMatch = navHtml.match(/<div\b([^>]*class\s*=\s*["'][^"']*\bsite-directory\b[^"']*["'][^>]*)>([\s\S]*?)<\/div>\s*$/i);
  const dirAttrs = dirMatch ? (dirMatch[1] || '') : '';
  const dirId = dirMatch ? (getAttr(dirAttrs, 'id') || '').trim() : '';
  const dirHasPopover = /(?:^|\s)popover(?:\s*=|\s|$)/i.test(dirAttrs);
  if (dirMatch) {
    for (const grpMatch of dirMatch[2].matchAll(/<div\b[^>]*class\s*=\s*["'][^"']*\bsite-directory-group\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)) {
      const grpHtml = grpMatch[1];
      const titleMatch = grpHtml.match(/<p\b[^>]*class\s*=\s*["'][^"']*\bsite-directory-group-title\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
      const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
      const links = [...grpHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => {
        const inner = m[1];
        const firstSpan = inner.match(/<span\b[^>]*>([\s\S]*?)<\/span>/i);
        const raw = firstSpan ? firstSpan[1] : inner;
        return raw.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      });
      dirGroups.push({ title, links });
    }
  }

  return {
    isPlatform,
    hasRoleTag,
    topLinks,
    menuTarget,
    dirId,
    dirHasPopover,
    dirGroups
  };
}

/**
 * Verify masthead link parity across all platform pages and directory parity across all public pages.
 */
export function checkMastheadNavParity(pages) {
  const errors = [];
  if (pages.length === 0) return errors;

  let baselinePlatform = null;
  let baselineDir = null;

  for (const page of pages) {
    const m = extractPageMasthead(page.html);
    if (!m) {
      errors.push(`${page.relPath}: missing <header class="masthead">.`);
      continue;
    }
    if (m.hasRoleTag) {
      errors.push(`${page.relPath}: <header class="masthead"> must not contain .masthead-role.`);
    }
    if (!m.menuTarget || !m.dirHasPopover || m.dirId !== m.menuTarget) {
      errors.push(`${page.relPath}: masthead must include .masthead-menu-btn linked to .site-directory[popover].`);
    }
    if (m.dirGroups.length === 0) {
      errors.push(`${page.relPath}: missing .site-directory-group lists inside masthead directory.`);
    } else {
      const sig = JSON.stringify(m.dirGroups);
      if (!baselineDir) {
        baselineDir = { relPath: page.relPath, sig };
      } else if (sig !== baselineDir.sig) {
        errors.push(
          `${page.relPath}: directory popover differs from ${baselineDir.relPath}.\n` +
          `    expected: ${baselineDir.sig}\n` +
          `    actual:   ${sig}`
        );
      }
    }

    if (m.isPlatform) {
      const labels = m.topLinks.map((l) => l.label);
      const sig = JSON.stringify(labels);
      if (!baselinePlatform) {
        baselinePlatform = { relPath: page.relPath, sig };
      } else if (sig !== baselinePlatform.sig) {
        errors.push(
          `${page.relPath}: platform masthead links differ from ${baselinePlatform.relPath}.\n` +
          `    expected: ${baselinePlatform.sig}\n` +
          `    actual:   ${sig}`
        );
      }
      for (const link of m.topLinks) {
        if (!link.classes.includes('masthead-cta') && link.href.startsWith('#')) {
          errors.push(`${page.relPath}: platform masthead link "${link.label}" must not use an on-page #anchor (${link.href}).`);
        }
      }
      const currentCount = m.topLinks.filter((l) => l.ariaCurrent === 'page').length;
      if (currentCount > 1) {
        errors.push(`${page.relPath}: platform masthead has ${currentCount} aria-current="page" links (expected <= 1).`);
      }
    }
  }

  return errors;
}

function runSuite() {
  let passed = 0;
  const failures = [];
  function test(name, fn) {
    try {
      fn();
      passed += 1;
    } catch (err) {
      failures.push(`${name}\n      ${String(err.message).split('\n').join('\n      ')}`);
    }
  }

  /* Group 1 — Token Schema & WCAG AA Contrast */
  test('Group 1: tokens.json schema and WCAG AA contrast pass', () => {
    const tokens = loadTokens();
    assert.deepEqual(validateTokens(tokens), []);
  });

  test('Group 1 refusal: low-contrast color and non-zero radius-none fail validateTokens()', () => {
    const lowContrast = loadTokens();
    lowContrast.colors['ink-muted'].value = '#FFFFFF';
    const contrastErrors = validateTokens(lowContrast);
    assert.ok(contrastErrors.some((e) => e.includes('WCAG contrast failure')), 'expected WCAG contrast failure');

    const rounded = loadTokens();
    rounded.borders['radius-none'].value = '4px';
    const radiusErrors = validateTokens(rounded);
    assert.ok(radiusErrors.some((e) => e.includes('radius-none')), 'expected radius-none failure');
  });

  /* Group 2 — Single-Source Token Parity */
  test('Group 2: single-source token parity across CSS, docs/DESIGN.md, and /style-guide/', () => {
    const tokens = loadTokens();
    assert.equal(
      extractTokenBlock(read('public', 'styles.css')),
      renderTokenBlock(tokens, { subset: 'all' }),
      'public/styles.css token block drift'
    );
    assert.equal(
      extractTokenBlock(read('tools', 'district-evidence', 'district-evidence.css')),
      renderTokenBlock(tokens, { subset: 'print' }),
      'tools/district-evidence/district-evidence.css token block drift'
    );
    assert.deepEqual(checkDesignMdColors(read('docs', 'DESIGN.md'), tokens), []);
    assert.deepEqual(checkStyleGuideSwatches(read('public', 'style-guide', 'index.html'), tokens), []);
  });

  /* Group 3 — CSS Purity, Geometry & Chapter Isolation */
  test('Group 3: all CSS files in public/ and tools/ pass purity, geometry, and chapter isolation checks', () => {
    const allowedTokens = allTokenNames(loadTokens());
    const cssFiles = [
      ...findFiles(join(ROOT, 'public'), '.css'),
      ...findFiles(join(ROOT, 'tools'), '.css')
    ];
    assert.ok(cssFiles.length > 0, 'expected CSS files under public/ and tools/');

    const allErrors = [];
    for (const file of cssFiles) {
      const relPath = relative(ROOT, file).replace(/\\/g, '/');
      if (/^public\/[a-z]{2}\/.*\.css$/i.test(relPath)) {
        allErrors.push(`${relPath}: state chapters must not ship chapter-local .css files.`);
      }
      const errors = lintCssText(readFileSync(file, 'utf8'), {
        relPath,
        allowTokenBlock: TOKEN_HOST_FILES.has(relPath),
        allowedCustomPropPattern: relPath === 'public/giscus/placard.css' ? /^--color-[a-z0-9-]+$/ : null,
        allowedTokens
      });
      allErrors.push(...errors);
    }
    assert.deepEqual(allErrors, []);
  });

  test('Group 3 refusal: lintCssText() catches raw colors, non-zero radius, shadows, background-clip, and unknown vars', () => {
    const allowedTokens = allTokenNames(loadTokens());
    const checkFails = (css, desc) => {
      const errs = lintCssText(css, { relPath: 'refusal.css', allowTokenBlock: false, allowedTokens });
      assert.ok(errs.length > 0, `expected lintCssText to fail for ${desc}`);
    };
    checkFails('.a { color: #123456; }', 'hex color');
    checkFails('.a { background: rgba(0,0,0,0.5); }', 'rgba color');
    checkFails('.a { border-radius: 6px; }', 'non-zero border-radius');
    checkFails('.a { box-shadow: 4px 4px 0 #000; }', 'custom box-shadow');
    checkFails('.a { background-clip: text; }', 'background-clip: text');
    checkFails('.a { color: var(--does-not-exist); }', 'unknown custom property var()');
  });

  /* Group 4 — HTML CSP, External Assets & Accessibility */
  test('Group 4: all HTML files in public/ pass CSP, external-asset, landmark, heading, table, and label checks', () => {
    const htmlFiles = findFiles(join(ROOT, 'public'), '.html');
    assert.ok(htmlFiles.length > 0, 'expected HTML files under public/');
    const allErrors = [];
    for (const file of htmlFiles) {
      const relPath = relative(ROOT, file).replace(/\\/g, '/');
      allErrors.push(...lintHtmlText(readFileSync(file, 'utf8'), { relPath }));
    }
    assert.deepEqual(allErrors, []);
  });

  test('Group 4 refusal: lintHtmlText() catches missing data-label, skipped headings, heading in summary, and unlabeled input', () => {
    const baseHtml = (body) => `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Test</title></head><body><a class="skip-link" href="#main">Skip</a><header class="masthead masthead--platform"></header><main id="main"><h1>Title</h1>${body}</main><footer class="site-footer site-footer--platform"></footer></body></html>`;

    assert.ok(
      lintHtmlText(baseHtml('<table class="statutory-table"><tbody><tr><td>Missing</td></tr></tbody></table>')).length > 0,
      'expected missing data-label failure'
    );
    assert.ok(
      lintHtmlText(baseHtml('<h3>Skipped</h3>')).length > 0,
      'expected h1 -> h3 skipped heading failure'
    );
    assert.ok(
      lintHtmlText(baseHtml('<details><summary><h2>Heading</h2></summary></details>')).length > 0,
      'expected heading inside summary failure'
    );
    assert.ok(
      lintHtmlText(baseHtml('<input type="text" id="orphan">')).length > 0,
      'expected unlabeled input failure'
    );
    assert.ok(
      lintHtmlText(baseHtml('<button type="button" popovertarget="missing-pop">Open</button>')).length > 0,
      'expected unmatched popovertarget failure'
    );
    assert.ok(
      lintHtmlText(baseHtml('<script type="application/ld+json" src="./bad.js"></script>')).length > 0,
      'expected JSON-LD with src attribute to fail'
    );
    assert.ok(
      lintHtmlText(baseHtml('<script type="application/ld+json">{bad json</script>')).length > 0,
      'expected malformed JSON-LD to fail'
    );
    assert.deepEqual(
      lintHtmlText(baseHtml('<script type="application/ld+json">{"@context":"https://schema.org"}</script>')),
      [],
      'expected valid inline JSON-LD to pass'
    );
  });

  test('Group 4: masthead and footer navigation parity match across all public/ pages (and tools/ footers)', () => {
    const publicHtmlFiles = findFiles(join(ROOT, 'public'), '.html');
    const hubPath = join(ROOT, 'public', 'index.html');
    const orderedPublic = [hubPath, ...publicHtmlFiles.filter((f) => f !== hubPath)];
    const publicPages = orderedPublic.map((file) => ({
      relPath: relative(ROOT, file).replace(/\\/g, '/'),
      html: readFileSync(file, 'utf8')
    }));
    assert.deepEqual(checkMastheadNavParity(publicPages), []);
    assert.deepEqual(checkFooterNavParity(publicPages), []);

    const baseFooterNav = extractFooterNav(publicPages[0].html);
    assert.deepEqual(baseFooterNav?.[0], {
      title: 'Campaigns',
      links: ['Active Campaigns', 'Proposals', 'Find Your State', 'State Coverage']
    });
    assert.deepEqual(baseFooterNav?.[1], {
      title: 'Project',
      links: ['Volunteer by State', 'For Organizers', 'GitHub']
    });
    for (const page of publicPages) {
      const footerNavMatch = page.html.match(/<footer\b[\s\S]*?<nav\b[^>]*class\s*=\s*["'][^"']*\bfooter-groups\b[^"']*["'][^>]*>([\s\S]*?)<\/nav>[\s\S]*?<\/footer>/i);
      assert.ok(footerNavMatch, `${page.relPath}: missing footer navigation`);
      for (const linkMatch of footerNavMatch[1].matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) {
        const href = linkMatch[1];
        assert.equal(
          /(?:^|\/)[a-z]{2}\/[a-z0-9-]+\//.test(href),
          false,
          `${page.relPath}: footer must not hardcode a state campaign route (${href})`
        );
        assert.equal(
          href.includes('style-guide/'),
          false,
          `${page.relPath}: footer must not link to style-guide/ (${href})`
        );
      }
    }

    const stylesCss = read('public', 'styles.css');
    const footerCurrentRule = stylesCss.match(/\.footer-links\s+a\[aria-current="page"\]\s*\{([^}]*)\}/);
    assert.ok(footerCurrentRule, 'expected .footer-links a[aria-current="page"] rule in public/styles.css');
    assert.equal(/text-decoration\s*:\s*underline/i.test(footerCurrentRule[1]), false, 'selected footer link must not be underlined');

    const toolHtmlFiles = findFiles(join(ROOT, 'tools'), '.html');
    const toolPages = toolHtmlFiles.map((file) => ({
      relPath: relative(ROOT, file).replace(/\\/g, '/'),
      html: readFileSync(file, 'utf8')
    }));
    assert.deepEqual(checkFooterNavParity(toolPages), []);
  });

  test('Group 4: main visitor pages contain zero <code> tags or inline-code classes', () => {
    const publicHtmlFiles = findFiles(join(ROOT, 'public'), '.html');
    const visitorPages = publicHtmlFiles
      .map((file) => ({
        relPath: relative(ROOT, file).replace(/\\/g, '/'),
        html: readFileSync(file, 'utf8')
      }))
      .filter(({ relPath }) => (
        relPath === 'public/index.html'
        || relPath === 'public/volunteer/index.html'
        || relPath === 'public/drafts/index.html'
        || /^public\/drafts\/[^/]+\/index\.html$/.test(relPath)
        || /^public\/[a-z]{2}\/[^/]+\/index\.html$/.test(relPath)
      ));

    assert.ok(visitorPages.length >= 6, 'expected hub, volunteer, drafts, dossier, and campaign pages');
    for (const page of visitorPages) {
      assert.equal(/<code\b/i.test(page.html), false, `${page.relPath}: visitor page must not contain <code> tags`);
      assert.equal(/\binline-code\b/.test(page.html), false, `${page.relPath}: visitor page must not use .inline-code`);
    }
  });

  test('Group 4 refusal: checkMastheadNavParity() catches drifted links, #anchor leaks, and .masthead-role tags', () => {
    const mkMasthead = ({ links, role = false }) => `
      <header class="masthead masthead--platform">
        ${role ? '<span class="masthead-role">Role</span>' : ''}
        <nav class="masthead-nav">
          ${links.map(([href, label, cta]) => `<a${cta ? ' class="masthead-cta"' : ''} href="${href}">${label}</a>`).join('')}
          <button type="button" class="masthead-menu-btn" popovertarget="site-directory">Menu</button>
          <div id="site-directory" class="site-directory" popover="auto">
            <div class="site-directory-group"><p class="site-directory-group-title">Act</p><ul class="site-directory-list"><li><a href="./"><span>Home</span></a></li></ul></div>
          </div>
        </nav>
      </header><main><h1>T</h1></main>`;
    const validA = mkMasthead({ links: [['./drafts/', 'Proposals'], ['./volunteer/', 'Volunteer'], ['./#find', 'Find', true]] });
    const driftedB = mkMasthead({ links: [['./drafts/', 'Drafts'], ['./volunteer/', 'Volunteer'], ['./#find', 'Find', true]] });
    const anchorLeak = mkMasthead({ links: [['#top', 'Proposals'], ['./volunteer/', 'Volunteer'], ['./#find', 'Find', true]] });
    const withRole = mkMasthead({ links: [['./drafts/', 'Proposals'], ['./volunteer/', 'Volunteer'], ['./#find', 'Find', true]], role: true });

    assert.ok(checkMastheadNavParity([{ relPath: 'a.html', html: validA }, { relPath: 'b.html', html: driftedB }]).length > 0);
    assert.ok(checkMastheadNavParity([{ relPath: 'a.html', html: anchorLeak }]).length > 0);
    assert.ok(checkMastheadNavParity([{ relPath: 'a.html', html: withRole }]).length > 0);
  });

  test('Group 4: applyRegionToHref() carries valid ?region=US-XX across hub links and leaves external links untouched', () => {
    assert.equal(applyRegionToHref('../drafts/', 'US-OH', 'https://laborethics.org/volunteer/'), '../drafts/?region=US-OH');
    assert.equal(applyRegionToHref('./drafts/honest-pay-ranges/', 'us-ca', 'https://laborethics.org/'), './drafts/honest-pay-ranges/?region=US-CA');
    assert.equal(applyRegionToHref('../platform/#chapters', 'US-OH', 'https://laborethics.org/volunteer/'), '../platform/?region=US-OH#chapters');
    assert.equal(applyRegionToHref('../drafts/?region=US-OH', '', 'https://laborethics.org/volunteer/'), '../drafts/');
    assert.equal(applyRegionToHref('../drafts/?region=US-OH', 'US-999', 'https://laborethics.org/volunteer/'), '../drafts/');
    assert.equal(applyRegionToHref('#find-your-state', 'US-OH', 'https://laborethics.org/'), '#find-your-state');
    assert.equal(applyRegionToHref('mailto:privacy@laborethics.org', 'US-OH', 'https://laborethics.org/'), 'mailto:privacy@laborethics.org');
    assert.equal(applyRegionToHref('https://github.com/laborethics', 'US-OH', 'https://laborethics.org/'), 'https://github.com/laborethics');
    assert.equal(applyRegionToHref('./ny/human-review-first/', 'US-OH', 'https://laborethics.org/'), './ny/human-review-first/');
    assert.equal(
      applyRegionToHref('https://laborethics.org/drafts/', 'US-OH', 'https://ny.laborethics.org/human-review-first/'),
      'https://laborethics.org/drafts/?region=US-OH'
    );
  });

  test('Group 4: leavesPage() picks out the links a framed landing page must open in the whole window', () => {
    const page = 'https://laborethics.org/?zip=10001#find-your-state';
    for (const href of ['./volunteer/', './volunteer/#coverage', './ny/human-review-first/', '/drafts/?region=US-OH', 'https://ny.laborethics.org/', 'https://github.com/laborethics']) {
      assert.equal(leavesPage(href, page), true, href);
    }
    for (const href of ['#campaigns', './', './#campaigns', 'https://laborethics.org/', 'mailto:privacy@laborethics.org', 'https://[']) {
      assert.equal(leavesPage(href, page), false, href);
    }
  });

  test('Group 4 refusal: checkFooterNavParity() catches drifted link labels or column titles', () => {
    const pageA = '<footer class="site-footer site-footer--hub"><nav class="footer-groups"><div class="footer-col"><h2 class="footer-col-title">Project</h2><ul class="footer-links"><li><a href="https://github.com/example">GitHub</a></li></ul></div></nav></footer>';
    const pageB = '<footer class="site-footer site-footer--platform"><nav class="footer-groups"><div class="footer-col"><h2 class="footer-col-title">Project</h2><ul class="footer-links"><li><a href="https://github.com/example">GitHub Repository</a></li></ul></div></nav></footer>';
    const errs = checkFooterNavParity([
      { relPath: 'public/index.html', html: pageA },
      { relPath: 'public/other/index.html', html: pageB }
    ]);
    assert.ok(errs.length > 0, 'expected footer parity mismatch to fail');
  });

  /* Group 5 — Component Registry Contract */
  test('Group 5: public/style-guide/components.json matches schema, public/styles.css, and /style-guide/', () => {
    const registry = JSON.parse(read('public', 'style-guide', 'components.json'));
    const stylesCss = read('public', 'styles.css');
    const styleGuideHtml = read('public', 'style-guide', 'index.html');
    assert.deepEqual(lintComponentRegistry(registry, stylesCss, styleGuideHtml), []);
  });

  test('Group 5 refusal: lintComponentRegistry() catches missing CSS class and missing specimen ID', () => {
    const registry = JSON.parse(read('public', 'style-guide', 'components.json'));
    const stylesCss = read('public', 'styles.css');
    const styleGuideHtml = read('public', 'style-guide', 'index.html');

    const missingClassReg = structuredClone(registry);
    missingClassReg.components[0].classes.push('.does-not-exist-in-css');
    assert.ok(
      lintComponentRegistry(missingClassReg, stylesCss, styleGuideHtml).length > 0,
      'expected missing class in CSS failure'
    );

    const missingSpecimenReg = structuredClone(registry);
    missingSpecimenReg.components[0].specimenId = 'specimen-does-not-exist';
    assert.ok(
      lintComponentRegistry(missingSpecimenReg, stylesCss, styleGuideHtml).length > 0,
      'expected missing specimenId in HTML failure'
    );
  });

  if (failures.length) {
    console.error(`\n${failures.length} design system test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
    console.error(`\n${passed} passed, ${failures.length} failed.`);
    process.exit(1);
  }
  console.log(`All ${passed} design system tests passed.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSuite();
}
