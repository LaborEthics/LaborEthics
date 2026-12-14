![Labor Ethics](./docs/assets/banner.svg)

Open civic campaign software, state legislative lookup directories, and public-domain issue briefs—built so workers and community organizers can run clean, accountable campaigns without tracking cookies, account walls, or dark patterns.

Includes the active New York campaign (**Human Review First**, `/ny/human-review-first/`)—a live legislative drive you can also inspect as a working example of the platform—which runs either as a **no-database static website** (default) or as a **private petition website on your own Firebase project**.

---

## Guides

| Audience | Read First | What You Will Find |
| :--- | :--- | :--- |
| **Everyone & Organizers** | **[docs/OVERVIEW.md](./docs/OVERVIEW.md)** | Plain-English explanation, privacy choices, NY policy ask, and how to reuse campaign copy |
| **Developers & Technical Leads** | **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** | Architecture, static vs. Firebase deployment, test commands, and decentralized discovery |
| **AI Coding Assistants** | **[AGENTS.md](./AGENTS.md)** + **[docs/FORKING.md](./docs/FORKING.md)** | Auto-loaded AI contract, [docs/AI_GUIDE.md](./docs/AI_GUIDE.md) blueprint, and 5-question fork workflow |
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

Open `http://127.0.0.1:5050/` (visitor hub), `http://127.0.0.1:5050/drafts/` (draft proposals), `http://127.0.0.1:5050/volunteer/` (volunteer & state coverage), `http://127.0.0.1:5050/ny/human-review-first/` (NY campaign), or `http://127.0.0.1:5050/style-guide/` (design tokens). Run all verification suites in one command before pushing changes:

```bash
node tests/run_all.mjs
```

See **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** for full deployment options and Firebase emulator rule tests, and **[docs/FIREBASE_SETUP.md](./docs/FIREBASE_SETUP.md)** for the step-by-step Firebase project setup.

---

## For AI Agents

Modern AI tools auto-load **[AGENTS.md](./AGENTS.md)** from the repository root. You can also paste this starter prompt directly:

> Read `AGENTS.md`, `docs/FORKING.md`, `docs/PRODUCT.md`, and `docs/DESIGN.md` in this repository first. Ask me the 5 setup questions from `docs/FORKING.md`, then adapt the region pack, campaign brief, and UI copy for my jurisdiction and run `node tests/run_all.mjs`.

---

## Repository Layout

- **`public/`** — Deployable static web root (visitor hub `index.html`, draft proposals `/drafts/`, organizer page `/platform/`, volunteer & coverage board `/volunteer/` + `coverage.json`, `/ny/human-review-first/`, `/style-guide/`, `chapters.json` registry, JS modules, CSS, fonts)
- **`campaigns/`** — Portable Campaign Packs & research dossiers (active `human-review-first/`, draft `honest-pay-ranges/`, plus scoping `ghost-jobs/`)
- **`regions/`** — Jurisdiction builder configs (`us-ny.config.json`)
- **`firebase/`** — Optional write-only `firestore.rules`, `firestore.indexes.json`, and `storage.rules`, plus `storage.cors.json` for the local organizer desk
- **`docs/`** — Documentation, visual design & product specs, and 50-state legislative directory research (`docs/research/`)
- **`scripts/`** & **`tests/`** — Offline Python pack/asset builders and zero-dependency Node/emulator test suites
- **`tools/`** — Local-only organizer tools (`index.html` hub & custody policies, `browse-campaigns.html`, `manage-submissions.html`, `manage-volunteers.html`, and `district-evidence/`; never deployed publicly)
- **`.local/`** — Not in the repository: each contributor's own notes, exports and deployment details, ignored by git ([AGENTS.md](./AGENTS.md) section 3 has the filing rules)

---

## License & Security

Code and region packs are licensed under **MIT**; public-domain campaign copy in `campaigns/` is dedicated under **CC0 1.0** ([LICENSE](./LICENSE)). See [SECURITY.md](./SECURITY.md) for supporter privacy architecture and responsible vulnerability disclosure.
