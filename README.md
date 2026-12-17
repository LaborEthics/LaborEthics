![Labor Ethics](./docs/assets/banner.svg)

Open civic campaign software, state legislative lookup directories, and public-domain issue briefs—built so workers and community organizers can run clean, accountable campaigns without tracking cookies, account walls, or dark patterns.

Includes the active New York campaign (**Human Review First**, `/ny/human-review-first/`)—a live legislative drive you can also inspect as a working example of the platform—which runs either as a **no-database static website** (default) or as a **private petition website on your own Firebase project**.

---

## Guides

| Audience | Read First | What You Will Find |
| :--- | :--- | :--- |
| **Everyone & Organizers** | **[docs/OVERVIEW.md](./docs/OVERVIEW.md)** | Plain-English explanation, privacy choices, NY policy ask, and how to reuse campaign copy |
| **Developers & Technical Leads** | **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** | Architecture, static vs. Firebase deployment, test commands, and decentralized discovery |
| **AI Coding Assistants** | **[AGENTS.md](./AGENTS.md)** | Role router sending policy drafters to `laborethics/campaigns`, US state volunteers to [regions/AGENTS.md](./regions/AGENTS.md), independent forks to [docs/FORK_AGENT.md](./docs/FORK_AGENT.md) + [docs/FORKING.md](./docs/FORKING.md), and maintainers to [docs/AI_GUIDE.md](./docs/AI_GUIDE.md) |
| **Forking & Roadmap** | **[docs/ROADMAP.md](./docs/ROADMAP.md)** | What works today, unverified jurisdictions, and easy-setup work in progress |
| **US State Chapter Organizers** | **[docs/CHAPTERS.md](./docs/CHAPTERS.md)** | Run your state as part of Labor Ethics on `<state>.laborethics.org`: tiers, registry, DNS, and phased plan |

---

## System Architecture

![Three-Layer Architecture: Platform Engine, Region Pack, and Campaign Brief](./docs/assets/architecture.svg)

---

## Local Preview & Tests

Run the site locally with Python (no build step):

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

Open `http://127.0.0.1:5050/` (visitor hub), `http://127.0.0.1:5050/drafts/` (drafts & campaign pipeline), `http://127.0.0.1:5050/volunteer/` (volunteer & state coverage), `http://127.0.0.1:5050/platform/` (state teams & open-source overview), `http://127.0.0.1:5050/ny/human-review-first/` (NY campaign), or `http://127.0.0.1:5050/style-guide/` (design tokens). Run all verification suites in one command before pushing changes:

```bash
node tests/run_all.mjs
```

See **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** for full deployment options and Firebase emulator rule tests, and **[docs/FIREBASE_SETUP.md](./docs/FIREBASE_SETUP.md)** for the step-by-step Firebase project setup.

---

## For AI Agents

Modern AI tools auto-load **[AGENTS.md](./AGENTS.md)** from the repository root and route automatically by role. If you are creating an **independent or non-US fork**, you can paste this starter prompt directly:

> Read `AGENTS.md`, `docs/FORK_AGENT.md`, `docs/FORKING.md`, `docs/PRODUCT.md`, and `docs/DESIGN.md` in this repository first. Ask me the 5 setup questions from `docs/FORKING.md`, then adapt the region pack, campaign brief, and UI copy for my jurisdiction and run `node tests/run_all.mjs`.

*(Want to research policy issues, submit receipts, or localize a brief for a US state? Work in the companion CC0 repository **`github.com/laborethics/campaigns`** and its `AGENTS.md`.)*

---

## Repository Layout

- **`public/`** — Deployable static web root (visitor hub `index.html`, proposal ledger `/drafts/` + `drafts.js`, compiled brief pages `/drafts/<slug>/` + `dossier.js` + `discussion-embed.js` + `giscus/placard.css`, synced `catalog.json` manifest & `campaigns/*.json` CC0 packs, state-onboarding page `/platform/`, volunteer & coverage board `/volunteer/` + `coverage.json`, compiled `/ny/human-review-first/`, `/style-guide/`, `og/` 1200x630 social cards, `robots.txt` + `sitemap.xml` + `llms.txt` discovery files, `chapters.json` registry, `nav.js` wayfinding helpers, JS modules, CSS, fonts)
- **`regions/`** — Jurisdiction builder configs (`us-ny.config.json`) + `AGENTS.md` (US state chapter volunteer AI guide)
- **`firebase/`** — Optional write-only root `firestore.rules`, `firestore.indexes.json`, and `storage.rules`, `storage.cors.json` for the local organizer desk, `brief-intake.json` (site-wide switch for the no-login form on brief pages, `static` by default), plus `chapters/` (isolated per-chapter rules bundles)
- **`docs/`** — Documentation (`OVERVIEW.md`, `DEVELOPERS.md`, `FORKING.md`, `FORK_AGENT.md`, `CHAPTERS.md`, `CHAPTER_AGREEMENT.md`, `PARTICIPATION.md`, `AI_GUIDE.md`, `PRODUCT.md`, `DESIGN.md`, `DESIGN_SYSTEM.md`, `ROADMAP.md`, `FIREBASE_SETUP.md`), generated `assets/`, and 50-state legislative directory research (`docs/research/`)
- **`scripts/`** & **`tests/`** — Offline Python/Node pack, campaign-sync (`sync_campaigns.mjs`, `brief-discussions.json`, `campaigns-snapshot.json`), token, hosting, social-card (`build_social_cards.py`), and admin builders plus automated Node/emulator test suites (`tests/run_all.mjs` including `test_campaign_sync.mjs`, `test_discussion_embed.mjs`, and `test_seo_metadata.mjs`)
- **`tools/`** — Local-only organizer tools (`index.html` hub & custody policies, `browse-campaigns.html`, `manage-submissions.html`, `manage-volunteers.html`, `manage-signals.html`, and `district-evidence/`; never deployed publicly)
- **`.github/`** — `CODEOWNERS`, `dependabot.yml`, and the read-only `workflows/verify.yml` (CI checks) and `workflows/live-check.yml` (published site matches `main`)
- **Root files** — `firebase.json` (generated), `README.md`, `LICENSE`, `SECURITY.md`, `AGENTS.md`, `.gitignore`
- **`.local/`** — Not in the repository: each contributor's own notes, exports and deployment details, ignored by git ([AGENTS.md](./AGENTS.md) section 3 has the filing rules)

*(Portable campaign briefs, scoping packs, research dossiers, and per-state overlays live in **`github.com/laborethics/campaigns`** and sync into `laborethics/LaborEthics` via `scripts/sync_campaigns.mjs`.)*

---

## License & Security

Code and region packs are licensed under **MIT**; public-domain campaign copy in `github.com/laborethics/campaigns` (and synced `public/campaigns/`) is dedicated under **CC0 1.0** ([LICENSE](./LICENSE)). See [SECURITY.md](./SECURITY.md) for supporter privacy architecture and responsible vulnerability disclosure.
