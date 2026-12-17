[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · [Design](./DESIGN.md) · **Design System** · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Design System Engineering & Contributor Guide ("Placard Kit")

> **Scope & Status (December 2026):**
> This guide documents how the **Inverted Labor Compliance Placard** design system is engineered, enforced, and extended across the hub, state chapters, local organizer tools, and independent forks.
> **What Exists Today** (§1–§5) is strictly separated from **Future Backlog & Graduation Thresholds** (§6, not built yet). Never describe §6 items as live.

---

## 1. Why "Placard Kit" Instead of Storybook (For Now)

This repository ships zero `package.json`, zero `node_modules`, zero CSS preprocessors, and zero frontend bundlers. Instead of an external component-explorer app, the project runs a native **Placard Kit** built out of four plain-file artifacts:

1. **Token Source ([`public/style-guide/tokens.json`](../public/style-guide/tokens.json)):** Single source of truth for colors, font stacks, type scale, spacing, border widths, layout geometry, elevation, and 28 WCAG AA contrast pairs.
2. **Token Sync & Parity CLI ([`scripts/sync_design_tokens.mjs`](../scripts/sync_design_tokens.mjs)):** Pure Node 18+ ESM script that validates `tokens.json` and syncs/checks CSS custom properties across [`public/styles.css`](../public/styles.css) and [`tools/district-evidence/district-evidence.css`](../tools/district-evidence/district-evidence.css), plus hex parity in [`docs/DESIGN.md`](./DESIGN.md) and [`public/style-guide/index.html`](../public/style-guide/index.html).
3. **Component Registry & Interactive Workbench ([`public/style-guide/components.json`](../public/style-guide/components.json) + [`public/style-guide/index.html`](../public/style-guide/index.html)):** Machine-readable catalog of shared CSS components paired with a live static workbench hosted canonically at `/style-guide/` (`https://laborethics.org/style-guide/`, with `https://design.laborethics.org/` configured as a `301` edge redirect to `/style-guide/`, see [CHAPTERS.md](./CHAPTERS.md) §4.3) so sibling assets (`./style-guide.css`, `./tokens.json`, `./components.json`) resolve identically in local preview, on the hub, and on independent single-domain forks (responsive width preview toggles, interactive form states, `<dialog>` preview, brand icons, reproducible `1200×630` social share card templates, and copyable canonical HTML).
4. **Social Share Card Generator ([`scripts/build_social_cards.py`](../scripts/build_social_cards.py)):** Deterministic Python generator (Pillow + `fontTools`) that reads `tokens.json`, `catalog.json`, and self-hosted WOFF2 fonts to write and verify (`--write` / `--check`) all `1200×630` PNG social cards in `public/og/`, including reproducible `campaign-yellow` cards for every live state campaign and a `--render-campaign` preview mode.
5. **Automated Design-System CI Gate ([`tests/test_design_system.mjs`](../tests/test_design_system.mjs) & [`tests/test_seo_metadata.mjs`](../tests/test_seo_metadata.mjs)):** Runs inside `node tests/run_all.mjs` and GitHub Actions ([`.github/workflows/verify.yml`](../.github/workflows/verify.yml)) alongside `node scripts/sync_design_tokens.mjs --check`.

**Why this beats Storybook at current scale:**
- **Zero-friction forking:** Anyone cloning the repo for a new state or country ([FORKING.md](./FORKING.md)) can edit plain HTML/CSS/ESM, preview with `python3 -m http.server 5050 --bind 127.0.0.1 -d public`, and deploy `public/` to any static host without installing npm dependencies or maintaining lockfiles.
- **Zero-indirection AI editing:** AI coding agents inspect `tokens.json`, `components.json`, `public/styles.css`, and `/style-guide/` directly—no JSX compilation, CSS-in-JS runtime, or Storybook build step stands between the spec and the deployed CSS.
- **Strict CSP compatibility:** Production headers in [`firebase.json`](../firebase.json) enforce `script-src 'self' https://www.gstatic.com; style-src 'self'` with zero inline `<script>` or `style="..."` attributes; a static native workbench exercises the exact same CSP constraints as production pages.

---

## 2. Design System Architecture & Single Source of Truth

### 2.1 Token Groups in `public/style-guide/tokens.json`

`tokens.json` (`schemaVersion: 1`) defines **51 CSS custom properties** across seven groups plus **28 automated contrast checks**:

| Group | Count | Role & Notes |
|---|---|---|
| `colors` | 18 | `#RRGGBB` palette across `poster-action`, `status`, and `ink-paper` groups; each entry declares `value`, `group`, `role`, and `printSubset`. |
| `fonts` | 3 | Self-hosted font stacks (`--font-display`, `--font-body`, `--font-mono`). All 3 carry `printSubset: true`. |
| `typeScale` | 11 | `--text-display` through `--text-mono-sm` (`printSubset: false`). |
| `spacing` | 6 | `--space-xs` (`0.35rem`) through `--space-section` (`3.5rem`); 5 carry `printSubset: true`. |
| `borders` | 5 | `--radius-none` (locked to `"0px"`), `--border-poster` (`4px`), `--border-heavy` (`2px`), `--border-control-w` (`1.5px`), `--border-thin` (`1px`). 3 carry `printSubset: true`. |
| `layout` | 5 | `--container-max` (`1340px`), `--gutter-x` (`1.5rem`), and control heights (`48px`, `50px`, `38px`). |
| `elevation` | 3 | `--ease-out-expo`, `--shadow-sheet` (reserved solely for `.petition-panel`), and `--scrim-dark`. |
| `contrastPairs` | 28 | Foreground/background pairs checked by `validateTokens()`: `min: 4.5` for text pairs (26 pairs) and `min: 3.0` for non-text `--border-control` borders on `--paper-white` and `--paper-ledger` (2 pairs). |

**The `printSubset` flag:** `tools/district-evidence/build.mjs` copies `district-evidence.css` beside offline district briefing HTML so summaries open and print standalone. Marking `"printSubset": true` on 22 core tokens (11 colors, 3 font stacks, 5 spacing steps, 3 border widths) keeps the print stylesheet lean while still sourcing every color and dimension from `tokens.json`.

### 2.2 Token Sync (`scripts/sync_design_tokens.mjs`)

- **`node scripts/sync_design_tokens.mjs --write`** validates `tokens.json` (schema, 6-digit hex colors, `borders["radius-none"].value === "0px"`, and all 28 `contrastPairs`) and rewrites the `/* TOKENS:START */ ... /* TOKENS:END */` block in:
  - `public/styles.css` (`subset: 'all'` — all 51 tokens)
  - `tools/district-evidence/district-evidence.css` (`subset: 'print'` — 22 `printSubset` tokens)
- **`node scripts/sync_design_tokens.mjs --check`** (default; fails with exit code `1` on drift) runs the same validation and verifies exact parity across:
  1. `public/styles.css` (`TOKENS:START..TOKENS:END`)
  2. `tools/district-evidence/district-evidence.css` (`TOKENS:START..TOKENS:END`)
  3. `docs/DESIGN.md` YAML frontmatter `colors:` block (all 18 hex values)
  4. `public/style-guide/index.html` color swatch `<code id="tok-<name>">` elements

### 2.3 Automated Enforcement (`tests/test_design_system.mjs`)

`tests/test_design_system.mjs` exports pure `lintCssText()` and `lintHtmlText()` helpers (with refusal self-tests) and enforces five check groups in CI:

1. **Token Schema & WCAG AA Contrast:** `validateTokens(tokens)` passes; mutations to low-contrast colors or non-zero `radius-none` fail.
2. **Single-Source Token Parity:** CSS token blocks, `docs/DESIGN.md` frontmatter colors, and `/style-guide/` swatches all match `tokens.json`.
3. **CSS Purity, Geometry & Chapter Isolation (all `.css` in `public/` and `tools/`):**
   - Zero raw `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` colors outside the `TOKENS:START..TOKENS:END` blocks.
   - Any `border-radius` declaration must be `0`, `0px`, or `var(--radius-none)`.
   - Zero `background-clip: text` or `-webkit-background-clip: text`; any `box-shadow` must be `none` or `var(--shadow-sheet)`.
   - `:root` is allowed only in `public/styles.css` and `tools/district-evidence/district-evidence.css`; all custom property declarations (such as `--gutter-x` inside `@media (max-width: 680px)`) and `var(--...)` references must exist in `tokens.json`.
   - Zero chapter-local `.css` files under `public/<st>/` (`/^public\/[a-z]{2}\/.*\.css$/`).
4. **HTML CSP, External Assets & Accessibility (all `.html` in `public/`):**
   - Zero inline `style="..."` attributes, zero inline executable `<script>` blocks (only `type="application/json"` or `type="module"` with non-external `src`), and zero external stylesheet/CDN font links.
   - Required `<html lang="...">`, `<meta name="viewport">`, `<title>`, and `.skip-link`.
   - Outside `<dialog>` and `<template>`: exactly one `<h1>` and zero skipped heading levels (`h1` -> `h3` fails).
   - Explicit `.masthead--platform` or `.masthead--campaign` on `.masthead` headers, and explicit `.site-footer--hub|platform|campaign|tool` on `.site-footer` footers.
   - Every `<td>` inside `table.statutory-table` carries a non-empty `data-label="..."` for `<= 680px` mobile card reflow.
   - Zero headings (`<h1>`–`<h6>`) inside `<summary>`, and every non-hidden `<input>`, `<select>`, and `<textarea>` has an accessible label (`<label for>`, ancestor `<label>`, `aria-label`, or `aria-labelledby`).
5. **Component Registry Contract (`public/style-guide/components.json`):**
   - Valid `schemaVersion: 1`, unique kebab-case IDs, valid `category` and `status`, non-empty `whenToUse`/`whenNotToUse`/`accessibility`/`html`.
   - Every `cssSection` and declared `.class` exists in `public/styles.css`, every `specimenId` exists in `public/style-guide/index.html`, and every canonical `html` snippet is CSP-safe and uses at least one declared class.

### 2.4 Reproducible Social Share Cards (`scripts/build_social_cards.py`)

`public/og/*.png` holds deterministic `1200×630` Open Graph / Twitter share cards rendered from `tokens.json`, `catalog.json`, and `public/fonts/*.woff2`:
- **`python3 scripts/build_social_cards.py --write`** generates the 5 hub/platform cards, one `draft-<slug>.png` (`brief`) card per proposal in `catalog.json`, and one `<st>-<slug>.png` (`campaign-yellow`) card for every entry in `rollout.liveStates`.
- **`python3 scripts/build_social_cards.py --check`** verifies every PNG in `public/og/` matches the deterministic output byte-for-byte.
- **`python3 scripts/build_social_cards.py --render-campaign --state ... --abbr ... --title ... --deck ... --path ... --out ...`** renders a standalone `campaign-yellow` card preview before a new state launch is added to `catalog.json`.

---

## 3. AI & Multi-Chapter Collaboration Protocol

### 3.1 Discovering & Composing Existing Components

Before writing new markup or CSS, both human contributors and AI assistants must:
1. Read [`public/style-guide/components.json`](../public/style-guide/components.json) (or browse `/style-guide/`) to find the closest existing primitive, its required classes, accessibility rules, and canonical HTML structure.
2. Check [`docs/DESIGN.md`](./DESIGN.md) for the named visual rules (*Tinted-On-Yellow*, *Dark-Bar Focus*, *Self-Standing Heading*, *Honest Monospace*) and [`docs/PRODUCT.md`](./PRODUCT.md) for copy/honesty rules.
3. Compose markup using existing classes from `public/styles.css` rather than inventing one-off wrappers or custom colors.

### 3.2 Chapter Isolation Rule (`public/<st>/`)

Under the single-repo chapter model ([CHAPTERS.md](./CHAPTERS.md) Model 1), state chapter directories (`public/ny/`, and future `public/<st>/` chapters) **compose approved shared classes only and must never add chapter-local `.css` files**.
- `tests/test_design_system.mjs` fails automatically if any `.css` file is placed under `public/<st>/`.
- Keeping all chapter styling in `public/styles.css` guarantees that accessibility fixes, CSP-safe controls, and mobile reflow improvements reach every state chapter at once without CSS drift.

### 3.3 Step-by-Step PR Protocol for Adding a Shared Component

When a verified campaign needs a pattern that no existing component in `components.json` covers:

1. **Design & Necessity Check:** Confirm the pattern is reusable across campaigns/chapters, obeys `0px` placard geometry and palette rules ([DESIGN.md](./DESIGN.md)), and avoids fabricated metrics or dark patterns ([PRODUCT.md](./PRODUCT.md)).
2. **Add CSS to `public/styles.css`:** Place the new component under a clear section header (such as `Reusable Civic Campaign Components`), using `var(--...)` tokens from `tokens.json` only—never raw hex/rgb values, never non-zero `border-radius`, and never manual edits inside `TOKENS:START..TOKENS:END`. Use `@container` queries (`container-type: inline-size`) when layout depends on the component's own width rather than viewport width.
3. **Register in `public/style-guide/components.json`:** Add an entry with unique kebab-case `id`, `name`, `category`, `status`, `cssSection`, `classes`, `specimenId` (`"specimen-<id>"`), `summary`, `whenToUse`, `whenNotToUse`, `accessibility`, `variants`, and CSP-safe canonical `html`.
4. **Add a Live Specimen to `/style-guide/`:** Add a matching `id="specimen-<id>"` specimen in `public/style-guide/index.html` using **clearly labeled synthetic placeholder copy** (e.g., `SPECIMEN · S0000 / A0000`—never live or invented bill numbers, counts, or endorsements).
5. **Run Full Verification Locally:**
   ```bash
   node tests/run_all.mjs
   node scripts/sync_design_tokens.mjs --check
   node scripts/build_hosting_config.mjs --check
   grep -rn "launch-placeholder" public/ --include="*.html"
   ```
6. **Maintainer Review via `.github/CODEOWNERS`:** Changes to `/public/*.css`, `/public/style-guide/`, `/scripts/`, and `/tests/` require maintainer sign-off (`contact@laborethics.org`) before merging to `main`.

---

## 4. Currently Shipped Civic Kit Primitives

Beyond core page chrome (`.masthead`, `.site-footer`, `.poster-hero`), forms (`.field`, `.screenshot-callout`, `.submission-receipt`), tables (`.statutory-table`), hub cards (`.campaign-card`, `.mode-card`), and dialogs (`.confirm-dialog`), `public/styles.css` ships three reusable civic campaign primitives (`/* Reusable Civic Campaign Components */`). All `/style-guide/` specimens for these primitives use synthetic placeholder copy per [`docs/PRODUCT.md`](./PRODUCT.md).

### `.bill-tracker`
- **Purpose:** Displays legislative stage progress for a verified bill without inventing counts or fake urgency.
- **Anatomy:** `.bill-tracker` (`container-type: inline-size`) containing `.bill-tracker-head` (`<h3>` + `.bill-tracker-badges` with monospace `.bill-id` and `.campaign-status`), `.bill-tracker-summary`, ordered `<ol class="bill-steps">` with `.bill-step` items (`data-state="done" | "current" | "upcoming"`, `.bill-step-num`, `.bill-step-label`), and `.bill-tracker-meta`.
- **Responsive behavior:** At `@container (max-width: 560px)`, `.bill-steps` collapses from an auto-fit horizontal grid into a single vertical ledger stack.
- **Guardrail:** On live campaign pages, only display verified bill numbers backed by primary legislative records; in `/style-guide/`, keep placeholder IDs unmistakably labeled as specimens.

### `.hearing-notice`
- **Purpose:** Announces a scheduled committee hearing or public comment deadline in the high-contrast placard header format.
- **Anatomy:** `.hearing-notice` (`container-type: inline-size`, `4px` `--ink-black` start rule) containing `.hearing-notice-head` (`--notice-yellow` band with `<h3>` + monospace `.hearing-date`), and `.hearing-notice-body` with plain-language summary `<p>`, `<dl class="hearing-meta">` definition list (`<dt>`/`<dd>` for committee, location, and deadline), and `.hearing-actions` (`.btn-primary` / `.btn-secondary`).
- **Responsive behavior:** At `@container (max-width: 520px)`, `.hearing-meta` stacks to one column and action buttons expand to full width (`width: 100%`).

### `.evidence-excerpt`
- **Purpose:** Quotes verbatim documentary proof—either an employer/platform Terms of Service clause or a statutory loophole—with a dated primary-source citation.
- **Anatomy:** `.evidence-excerpt` (`4px` `--civic-blue` start border on `--paper-white`), or `.evidence-excerpt--statute` modifier (`4px` `--ink-black` start border on `--paper-ledger`), containing `.evidence-quote` (with optional `<mark class="evidence-mark">` safety-yellow highlight on exact quoted phrases) and `.evidence-citation` (source description + monospace `.evidence-ref`).
- **Guardrail:** Every real campaign excerpt must quote verbatim from a verified source and link or cite a dated `https://` primary record.

---

## 5. Re-Theming an Independent Fork

Independent forks (all non-US deployments, or US sites not affiliated via [`docs/CHAPTERS.md`](./CHAPTERS.md)) **must** remove all `Labor Ethics`, `laborethics.org`, and `@laborethics.org` branding per [`LICENSE`](../LICENSE) and [`docs/FORKING.md`](./FORKING.md) before customizing the visual theme. Affiliated US chapters keep the shared Labor Ethics palette.

To re-theme an independent fork without breaking accessibility or CI checks:

1. **Edit `public/style-guide/tokens.json`:** Update color hex values (`colors`), font stacks (`fonts`), spacing, or layout values. Keep `borders["radius-none"].value` at `"0px"` unless you intentionally modify the geometry assertion in your fork's `tests/test_design_system.mjs`.
2. **Sync CSS targets:**
   ```bash
   node scripts/sync_design_tokens.mjs --write
   ```
   This updates `public/styles.css` and `tools/district-evidence/district-evidence.css` automatically.
3. **Update docs & style-guide swatches:** Sync the YAML frontmatter `colors:` block in `docs/DESIGN.md` and the `<code id="tok-<name>">` hex labels in `public/style-guide/index.html` to match your updated `tokens.json`.
4. **Verify contrast and purity:**
   ```bash
   node scripts/sync_design_tokens.mjs --check
   node tests/run_all.mjs
   ```
   The 28-pair `contrastPairs` check in `sync_design_tokens.mjs` automatically fails if any re-themed foreground/background combination drops below WCAG AA (`4.5:1` for text, `3.0:1` for `--border-control` borders).
5. **Replace brand mark, icons & social cards:** Swap `public/logo.svg` for your own organization's mark, regenerate the PNG/ICO favicons in `public/` (`python3 scripts/export_icons.py` if reusing the Python exporter), and regenerate `public/og/*.png` (`python3 scripts/build_social_cards.py --write`, updating the static hub titles/domains inside `build_card_specs()` for your fork).

---

## 6. Reasonable Future Expansion & Graduation Thresholds (Not Built Yet)

> **Important:** Nothing in this section exists in the repository today. These are explicit backlog candidates and engineering thresholds so contributors know *when* to expand the kit—and why we are not adding heavyweight tooling prematurely.

### 6.1 Grounded Future Component Candidates (Not Built Yet)

- **Filterable multi-chapter / multi-issue directory** (extending `.campaign-list` / `.campaign-card` on `public/index.html`): Do not build until **5+ active chapters or 3+ active campaigns** exist; with 1–2 campaigns, a static scannable list is faster and clearer.
- **Printable breakroom / flyer placard sheet** (extending the `printSubset` tokens in `tools/district-evidence/district-evidence.css`): Add only when organizers request physical handouts or breakroom flyers for an active campaign.
- **Statutory before/after comparison block** (e.g., showing current-law gaps such as NY `S8877` Bucket #3 beside proposed fixes in [`campaigns/ghost-jobs/README.md`](../campaigns/ghost-jobs/README.md)): Add only when a second campaign graduates from scoping notes into a live `campaign.json` and campaign page.

### 6.2 Engineering Graduation Thresholds (Not Built Yet)

| Future Tooling | Trigger / Graduation Threshold | Scope Boundary |
|---|---|---|
| **CI-only Playwright + `axe-core` visual & accessibility regression** against `/style-guide/` and campaign pages | Graduate here when multi-chapter PR volume or interactive component complexity (container queries, `<dialog>`, responsive table reflow, keyboard focus flows) outgrows static HTML/CSS regex/DOM linting. | Keep Playwright and `axe-core` strictly in an isolated CI/dev harness—**never** introduce build steps or npm runtime dependencies into `public/`. |
| **Vanilla Web Components + Custom Elements Manifest (`custom-elements.json`) + Storybook (with `@storybook/addon-mcp`)** | Graduate here **only if** stateful interactive widgets exceed **~25 components** *or* the UI kit is spun out into a standalone external package consumed by separate repositories. | Below ~25 components, most UI remains declarative HTML+CSS paired with `public/app.js` and `public/hub.js`; adding Web Component boilerplate and a Storybook/Vite toolchain sooner would sacrifice zero-dependency forking and strict-CSP simplicity. |
