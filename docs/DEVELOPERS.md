[Home](../README.md) · [Overview](./OVERVIEW.md) · **Developers** · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Developers & Technical Organizers

This guide covers architecture, local preview, deployment options, automated verification tests, and decentralized campaign discovery.

![Deployment Modes: Static Zero-Database Mode vs Optional Firebase Petition Mode](./assets/deploy-modes.svg)

---

## 1. Three-Layer Architecture

The repository separates software from jurisdiction data and issue copy so groups can fork only what they need:

| Layer | Purpose | Location | License |
| :--- | :--- | :--- | :--- |
| **01 · Platform Engine** | Accessible UI, privacy guardrails, lookup logic, email composer, and optional Firebase backend rules. | `public/`, `firebase/` | `MIT` |
| **02 · Region Pack** | State or municipal legislative metadata, official lookup portals, and district boundary checks. | `regions/`, `public/regions/` | `MIT` |
| **03 · Campaign Brief** | Public-domain issue explanation, policy ask, legal citations, and constituent letter copy. | `campaigns/` | `CC0 1.0` |

Campaign HTML pages declare `<meta name="region-pack">`, `<meta name="region">`, `<meta name="campaign">`, and `<meta name="intake-mode">` (plus optional `<meta name="region-bounds">`), validated by [public/region.js](../public/region.js), [public/district-locate.js](../public/district-locate.js), and [tests/test_region_pack.mjs](../tests/test_region_pack.mjs).

---

## 2. Local Preview

No build step or package manager install is required to preview the platform:

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

Then open in your browser:

- **Visitor hub:** `http://127.0.0.1:5050/` ([public/index.html](../public/index.html)) — try `http://127.0.0.1:5050/?zip=90210#find-your-state`
- **Organizer / open-source page:** `http://127.0.0.1:5050/platform/` ([public/platform/index.html](../public/platform/index.html))
- **Reference New York campaign:** `http://127.0.0.1:5050/ny/human-review-first/` ([public/ny/human-review-first/index.html](../public/ny/human-review-first/index.html))
- **Live visual style guide:** `http://127.0.0.1:5050/style-guide/` ([public/style-guide/index.html](../public/style-guide/index.html))

---

## 3. Deploying Your Instance

### Option A: No-Database Static Hosting (Recommended Starting Point)

If your organization does not need to collect or store petition signatures:

1. Set `<meta name="intake-mode" content="static">` on your campaign HTML page.
2. Deploy `public/` directly to GitHub Pages, Netlify, Cloudflare Pages, Vercel, or any static web server so **zero personal data** touches a server.

### Option B: Private Petition Backend on Firebase

If your coalition needs validated petition submissions and optional screenshots under its own stewardship:

1. Create a Firebase project you control (and update [public/firebase-config.js](../public/firebase-config.js) if hosting outside Firebase Hosting).
2. Review [firebase.json](../firebase.json), [firebase/firestore.rules](../firebase/firestore.rules), [firebase/firestore.indexes.json](../firebase/firestore.indexes.json), and [firebase/storage.rules](../firebase/storage.rules).
3. Run the emulator test suites below, then deploy with Firebase CLI:

```bash
npx -y firebase-tools@latest deploy --only hosting,firestore:rules,firestore:indexes,storage --non-interactive --project <YOUR_PROJECT_ID>
```

4. Grant your organizer Firebase Auth account the `admin: true` custom claim required to read submissions, redact screenshots, and fulfill 30-day deletion requests:

```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node scripts/set_admin_claim.mjs --email organizer@example.org --admin true
```

5. Run a local HTTP server from the repo root (`python3 -m http.server 5055 --bind 127.0.0.1`) and open `http://127.0.0.1:5055/tools/manage-submissions.html` to export PII-free district briefing packets, redact screenshots client-side, and delete records on request.

---

## 4. Verification & Test Suite

### Node Unit & Schema Tests (No Emulator Needed)

Run all six suites in one command from the repository root:

```bash
node tests/run_all.mjs
```

*(Or run individual suites in `tests/`: `test_region_pack.mjs`, `test_campaign_pack.mjs`, `test_district_locate.mjs`, `test_email_composer.mjs`, `test_chapters.mjs`, `test_submission_packet.mjs`.)*

Also verify no unresolved fork placeholders were left inside `public/`:

```bash
grep -rn "launch-placeholder" public/ --include="*.html"
```

### Firebase Rules Tests (Requires Node 18+, JDK 21+, and Firebase CLI)

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```

### Region, Icon, Admin & SVG Helpers (`scripts/`)

- Build or refresh US region pack and boundary artifacts: [scripts/build_us_region.py](../scripts/build_us_region.py) and [scripts/build_us_bounds.py](../scripts/build_us_bounds.py).
- Grant or inspect Firebase Auth `admin: true` organizer claims: [scripts/set_admin_claim.mjs](../scripts/set_admin_claim.mjs).
- Export raster icon assets: [scripts/export_icons.py](../scripts/export_icons.py).
- Rebuild outlined brand SVGs for repository docs: [scripts/build_docs_svgs.py](../scripts/build_docs_svgs.py).

---

## 5. Decentralized Discovery & Federation

Labor Ethics has no central registry server or lock-in directory:

- Add GitHub repository topic **`laborethics-campaign`** or **`laborethics-site`** so organizers can discover peer instances cleanly.
- Inspect community campaign packs locally using [tools/browse-campaigns.html](../tools/browse-campaigns.html), and manage briefing packets, screenshot redaction, and 30-day deletions locally using [tools/manage-submissions.html](../tools/manage-submissions.html) (never deploy `tools/` to a public web root).

---

## 6. Complete Documentation Map

| File | Audience & Purpose |
| :--- | :--- |
| [README.md](../README.md) | Concise visual entry point and routing across all audiences |
| [AGENTS.md](../AGENTS.md) | Auto-loaded AI coding assistant instructions |
| [SECURITY.md](../SECURITY.md) | Supporter privacy architecture and responsible vulnerability disclosure |
| [docs/OVERVIEW.md](./OVERVIEW.md) | Plain-English guide for workers, advocates, and organizers |
| [docs/DEVELOPERS.md](./DEVELOPERS.md) | This file — architecture, local run, deployment, and tests |
| [docs/FORKING.md](./FORKING.md) | Five-question customization workflow for human or AI-assisted forks |
| [docs/CHAPTERS.md](./CHAPTERS.md) | Hub + US state chapter architecture (`<state>.laborethics.org`) and phased plan |
| [docs/ROADMAP.md](./ROADMAP.md) | Post-launch roadmap and feature status (work in progress) |
| [docs/AI_GUIDE.md](./AI_GUIDE.md) | Comprehensive technical blueprint for AI coding assistants |
| [docs/PRODUCT.md](./PRODUCT.md) | Voice, ethics, and non-negotiable supporter privacy rules |
| [docs/DESIGN.md](./DESIGN.md) | Inverted Labor Compliance Placard visual design system (`#F4C430` / `#184A66` / `#11161F`) |
| [docs/research/README.md](./research/README.md) | State-by-state legislative directory verification status |
| [campaigns/README.md](../campaigns/README.md) | Active & draft campaigns (`human-review-first/`, `ghost-jobs/`) and JSON schema |
| [LICENSE](../LICENSE) | Dual `MIT` + `CC0 1.0` license terms and brand boundaries |
