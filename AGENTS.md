# AGENTS.md — AI Assistant Instructions

This file is automatically read by AI coding assistants (Codex, Claude Code, Cursor, Antigravity, GitHub Copilot, Windsurf). Read the linked specs in `docs/` before making substantive changes.

## 1. Read Order

1. **[docs/PRODUCT.md](./docs/PRODUCT.md)** — Product truth, target users, voice rules, primary evidence, and **confirmed absences** (never invent counts, endorsements, or bill numbers).
2. **[docs/DESIGN.md](./docs/DESIGN.md)** & **[public/style-guide/index.html](./public/style-guide/index.html)** — *"The Inverted Labor Compliance Placard"* visual tokens, `0px` sharp geometry, and CSS rules.
3. **[docs/FORKING.md](./docs/FORKING.md)** — 5 setup questions and 5 adaptation surfaces when helping someone fork for another state, country, or campaign.
4. **[docs/AI_GUIDE.md](./docs/AI_GUIDE.md)** — Full technical blueprint: schemas, `<meta>` tags, runtime engine, security rules, and WIP gaps.

## 2. Repository Structure

- `public/` — Deployable static web root (zero bundler, vanilla HTML/CSS/ES modules, self-hosted WOFF2 fonts).
- `campaigns/<slug>/` — One folder per campaign: portable `campaign.json` (`CC0 1.0`) + `RESEARCH.md` dossier (draft campaigns omit `campaign.json` until ready).
- `regions/` — Source configs (`us-ny.config.json`) used by `scripts/build_us_region.py` and `scripts/build_us_bounds.py` to build `public/regions/*`.
- `firebase/` — Optional write-only `firestore.rules`, `firestore.indexes.json`, and `storage.rules` (referenced by root `firebase.json`).
- `docs/` — Project documentation (`OVERVIEW.md`, `DEVELOPERS.md`, `FORKING.md`, `AI_GUIDE.md`, `PRODUCT.md`, `DESIGN.md`, `ROADMAP.md`, `research/`).
- `scripts/` — Offline Python build/asset generators (`build_us_region.py`, `build_us_bounds.py`, `build_docs_svgs.py`, `export_icons.py`).
- `tests/` — Automated Node 18+ test suites (`run_all.mjs`, `test_*.mjs`, `fixtures/`).
- `tools/` — Local-only organizer utilities (`browse-campaigns.html`, `district-evidence/` region-generic per-district briefing summaries — never deploy to `public/`, never commit exports).
- `.local/` — Gitignored local scratchpad/handoff directory (never commit `*_HANDOFF.md` or `.local/` files).

## 3. Non-Negotiable Invariants

- **Zero build pipeline & strict CSP:** Keep vanilla HTML, CSS, and ES modules in `public/`. Never add bundlers, npm runtime packages in `public/`, external font CDNs, analytics trackers, inline `<script>` code, or inline `style="..."` attributes (`firebase.json` enforces `script-src 'self' https://www.gstatic.com; style-src 'self'`).
- **Static mode by default for forks:** Default independent forks to `<meta name="intake-mode" content="static">` (zero database, zero PII). Only enable `firebase` when the fork owner explicitly takes on data-controller duties on their own Firebase project.
- **3-way postal pattern sync:** Keep the postal regex identical across `public/regions/<code>.json` (`postal.pattern`), campaign HTML (`#zip-code` / `#static-zip-code` `pattern`), and `firebase/firestore.rules` (`isValidPostalCode`).
- **Data-only Campaign Packs:** `campaigns/<slug>/campaign.json` must contain plain text and dated `https://` primary-source URLs only—zero HTML tags or `javascript:` links.
- **Write-only Firebase intake:** Never open public `read`, `update`, or `delete` access in `firebase/firestore.rules` or `firebase/storage.rules`.
- **Placard visual rules:** `0px` corners everywhere; safety yellow (`#F4C430`), civic blue (`#184A66`), ink black (`#11161F`), white (`#FFFFFF`), and cool slate (`#EDF2F7`)—no warm cream/beige, no stacked eyebrows above headings, and preserve `SAFE_MAILTO_LENGTH = 1900` in `public/email-composer.js`.
- **Brand boundary on forks:** Scrub `Labor Ethics`, `laborethics.org`, and `@laborethics.org` when adapting an independent fork (see [LICENSE](./LICENSE)).

## 4. Required Verification Before Finishing

```bash
node tests/run_all.mjs
grep -rn "launch-placeholder" public/ --include="*.html"
```

If `firebase/firestore.rules` or `firebase/storage.rules` changed (requires Node 18+, JDK 21+, Firebase CLI):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```
