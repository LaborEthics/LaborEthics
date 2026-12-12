![Labor Ethics Platform](./docs/assets/banner.svg)

Open civic campaign software, state legislative lookup directories, and public-domain issue briefs—built so workers and community organizers can run clean, accountable campaigns without tracking cookies, account walls, or dark patterns.

Ships with a verified New York reference campaign (**Human Review First**, `/ny/human-review-first/`) that runs either as a **no-database static website** (default) or as a **private petition website on your own Firebase project**.

---

## Choose Your Guide

| Audience | Read First | What You Will Find |
| :--- | :--- | :--- |
| **Everyone & Organizers** | **[docs/OVERVIEW.md](./docs/OVERVIEW.md)** | Plain-English explanation, privacy choices, NY policy ask, and how to reuse campaign copy |
| **Developers & Technical Leads** | **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** | Architecture, static vs. Firebase deployment, test commands, and decentralized discovery |
| **AI Coding Assistants** | **[AI_GUIDE.md](./AI_GUIDE.md)** + **[REPLICATE_WITH_AI.md](./REPLICATE_WITH_AI.md)** | Full codebase blueprint, invariants, and 5-question fork setup workflow *(WIP)* |
| **Forking & Roadmap** | **[docs/ROADMAP.md](./docs/ROADMAP.md)** | What works today, unverified jurisdictions, and easy-setup work in progress |

---

## System Architecture

![Three-Layer Architecture: Platform Engine, Region Pack, and Campaign Brief](./docs/assets/architecture.svg)

---

## 30-Second Local Preview & Tests

Run the site locally with Python (zero build step required):

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

Open `http://127.0.0.1:5050/` (platform landing), `http://127.0.0.1:5050/ny/human-review-first/` (NY campaign), or `http://127.0.0.1:5050/style-guide/` (design tokens). Validate data packs before pushing changes:

```bash
node scripts/test_region_pack.mjs && node scripts/test_campaign_pack.mjs
```

See **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** for full deployment, district-lookup, email-composer, and Firebase emulator rule tests.

---

## For AI Agents

Point an AI coding assistant at **[AI_GUIDE.md](./AI_GUIDE.md)** (verbose technical blueprint) and **[REPLICATE_WITH_AI.md](./REPLICATE_WITH_AI.md)** (5 setup questions & checklist). Copy-paste starter prompt:

> Read `AI_GUIDE.md`, `REPLICATE_WITH_AI.md`, `PRODUCT.md`, and `DESIGN.md` in this repository first. Ask me the 5 setup questions from `REPLICATE_WITH_AI.md`, then adapt the region pack, campaign brief, and UI copy for my jurisdiction and run the verification checks in `docs/DEVELOPERS.md`.

---

## Documentation Map

- **[docs/OVERVIEW.md](./docs/OVERVIEW.md)** — Plain-language overview for everyone & non-technical organizers
- **[docs/DEVELOPERS.md](./docs/DEVELOPERS.md)** — Setup, static vs. Firebase hosting modes, tests & discovery (`laborethics-campaign` / `laborethics-site`)
- **[docs/ROADMAP.md](./docs/ROADMAP.md)** — Work-in-progress fork tooling, state coverage status & 4-step fork path today
- **[PRODUCT.md](./PRODUCT.md)** & **[DESIGN.md](./DESIGN.md)** — Voice principles, privacy rules & visual placard system
- **[campaigns/README.md](./campaigns/README.md)** & **[research/README.md](./research/README.md)** — Campaign JSON schema & state verification status

---

## Forking & Status (Work in Progress)

The core platform, visual design system, and New York launch pack work end-to-end today; turnkey single-command fork tooling and verified lookup packs for the remaining 49 states & D.C. are actively in progress. See **[docs/ROADMAP.md](./docs/ROADMAP.md)**.

## License & Trust Boundary

Code and region packs are licensed under **MIT**; public-domain campaign copy in `campaigns/` is dedicated under **CC0 1.0** ([LICENSE](./LICENSE)). Independent forks never share supporter data with `laborethics.org` and should direct questions or bug reports to this repository on GitHub.
