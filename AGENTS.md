# AGENTS.md — AI Assistant Instructions

This file is automatically read by AI coding assistants (Codex, Claude Code, Cursor, Antigravity, GitHub Copilot, Windsurf). Read the linked specs in `docs/` before making substantive changes.

## 1. Read Order

1. **[docs/PRODUCT.md](./docs/PRODUCT.md)** — Product truth, target users, voice rules, primary evidence, and **confirmed absences** (never invent counts, endorsements, or bill numbers).
2. **[docs/DESIGN.md](./docs/DESIGN.md)**, **[docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md)**, **[public/style-guide/tokens.json](./public/style-guide/tokens.json)**, **[public/style-guide/components.json](./public/style-guide/components.json)** & **[public/style-guide/index.html](./public/style-guide/index.html)** — *"The Inverted Labor Compliance Placard"* visual tokens, component registry, `0px` sharp geometry, and CSS/contribution rules.
3. **[docs/FORKING.md](./docs/FORKING.md)** — 5 setup questions and 5 adaptation surfaces when helping someone fork for another state, country, or campaign.
4. **[docs/CHAPTERS.md](./docs/CHAPTERS.md)** — Hub + US state chapter model (`<state>.laborethics.org`), US state chapters vs. independent forks, `public/chapters.json`, [docs/CHAPTER_AGREEMENT.md](./docs/CHAPTER_AGREEMENT.md), and the phased plan (live cloud/DNS cutover and Phase 3 onboarding are **not live yet**).
5. **[docs/AI_GUIDE.md](./docs/AI_GUIDE.md)** — Full technical blueprint: schemas, `<meta>` tags, runtime engine, security rules, and WIP gaps.
6. **[docs/FIREBASE_SETUP.md](./docs/FIREBASE_SETUP.md)** — Only when working on `intake-mode="firebase"`: the console steps the repo cannot perform (Blaze plan, database, bucket, sign-in, bucket CORS), retention duties, and the emulator rehearsal.

## 2. Repository Structure

- `public/` — Deployable static web root (zero bundler, vanilla HTML/CSS/ES modules, self-hosted WOFF2 fonts). `index.html` is the visitor hub, `platform/` is the organizer/open-source page, `style-guide/` holds the interactive workbench + `tokens.json` + `components.json`, and `chapters.json` + `chapters.js` + `hub.js` power state routing.
- `campaigns/<slug>/` — One folder per campaign: portable `campaign.json` (`CC0 1.0`) + `RESEARCH.md` dossier (draft campaigns omit `campaign.json` until ready).
- `regions/` — Source configs (`us-ny.config.json`) used by `scripts/build_us_region.py` and `scripts/build_us_bounds.py` to build `public/regions/*`.
- `firebase/` — Optional write-only `firestore.rules`, `firestore.indexes.json`, and `storage.rules` (referenced by root `firebase.json`), plus `storage.cors.json` (bucket CORS for the local organizer desk, applied with `gcloud`).
- `docs/` — Project documentation (`OVERVIEW.md`, `DEVELOPERS.md`, `FIREBASE_SETUP.md`, `FORKING.md`, `AI_GUIDE.md`, `PRODUCT.md`, `DESIGN.md`, `DESIGN_SYSTEM.md`, `ROADMAP.md`, `research/`).
- `scripts/` — Offline Python/Node build, token-sync, hosting, and asset scripts (`sync_design_tokens.mjs`, `build_hosting_config.mjs`, `build_us_region.py`, `build_us_bounds.py`, `build_docs_svgs.py`, `export_icons.py`).
- `tests/` — Automated Node 18+ test suites (`run_all.mjs`, `test_*.mjs` including `test_design_system.mjs`, `fixtures/`); the two Firebase emulator suites need Node 20+ for the Firebase CLI.
- `tools/` — Local-only organizer utilities (`browse-campaigns.html`, `manage-submissions.html`, and `district-evidence/` region-generic per-district briefing summaries — never deploy to `public/`, never commit exports).
- `.local/` — Gitignored local scratchpad/handoff directory (never commit `*_HANDOFF.md` or `.local/` files).

## 3. Non-Negotiable Invariants

- **Zero build pipeline & strict CSP:** Keep vanilla HTML, CSS, and ES modules in `public/`. Never add bundlers, npm runtime packages in `public/`, external font CDNs, analytics trackers, inline `<script>` code, or inline `style="..."` attributes (`firebase.json` enforces `script-src 'self' https://www.gstatic.com; style-src 'self'`).
- **Static mode by default for forks:** Default independent forks to `<meta name="intake-mode" content="static">` (zero database, zero PII). Only enable `firebase` when the fork owner explicitly takes on data-controller duties on their own Firebase project.
- **3-way postal pattern sync:** Keep the postal regex identical across `public/regions/<code>.json` (`postal.pattern`), campaign HTML (`#zip-code` / `#static-zip-code` `pattern`), and `firebase/firestore.rules` (`isValidPostalCode`).
- **Data-only Campaign Packs:** `campaigns/<slug>/campaign.json` must contain plain text and dated `https://` primary-source URLs only—zero HTML tags or `javascript:` links.
- **Write-only Firebase intake:** Never open public `read`, `update`, or `delete` access in `firebase/firestore.rules` or `firebase/storage.rules`, and never add a public or wildcard origin to `firebase/storage.cors.json`.
- **Generated `firebase.json`:** Never edit it by hand. Change `scripts/build_hosting_config.mjs` and run it with `--write`. Its `emulators` ports must match the ports in `public/app.js` and `tools/manage-submissions.mjs`.
- **Placard visual rules:** `0px` corners everywhere; safety yellow (`#F4C430`), civic blue (`#184A66`), ink black (`#11161F`), white (`#FFFFFF`), and cool slate (`#EDF2F7`)—no warm cream/beige, no stacked eyebrows above headings, and preserve `SAFE_MAILTO_LENGTH = 1900` in `public/email-composer.js`.
- **Design system & component registry:** Visual tokens live in `public/style-guide/tokens.json` (synced into CSS via `node scripts/sync_design_tokens.mjs --write`, verified with `--check`). Always consult `public/style-guide/components.json` before authoring new UI markup; state chapters compose shared classes only (zero chapter-local `.css` files); and new shared components require `public/styles.css` + `public/style-guide/components.json` + a `/style-guide/` specimen + passing `tests/test_design_system.mjs`.
- **Brand boundary on forks:** Only the official site and affiliated US state chapters listed in `public/chapters.json` (with a chapter agreement, see [docs/CHAPTERS.md](./docs/CHAPTERS.md)) may use the Labor Ethics name. Scrub `Labor Ethics`, `laborethics.org`, and `@laborethics.org` when adapting an independent fork (see [LICENSE](./LICENSE)). Never add a chapter to `chapters.json` on your own initiative; that requires the maintainer.
- **Chapter registry safety:** `public/chapters.json` may only point to root-relative paths or `https://` URLs on `laborethics.org` / `*.laborethics.org` (enforced by `checkChapterRegistry()`), and every active campaign in it must also be linked from `public/index.html` without JavaScript.
- **No unverified lawmaker data:** The hub routes visitors only to verified chapters. Never compose lawmaker emails for states whose region data is still preliminary in `docs/research/`.

## 4. Required Verification Before Finishing

```bash
node tests/run_all.mjs
node scripts/sync_design_tokens.mjs --check
node scripts/build_hosting_config.mjs --check
grep -rn "launch-placeholder" public/ --include="*.html"
```

If `firebase/firestore.rules` or `firebase/storage.rules` changed (requires Node 20+, JDK 21+, Firebase CLI):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```
