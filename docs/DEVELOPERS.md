[Home](../README.md) · [Overview](./OVERVIEW.md) · **Developers** · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](../AI_GUIDE.md)

# Developers & Technical Organizers

This guide covers architecture, local preview, deployment options, automated verification tests, and decentralized campaign discovery.

![Deployment Modes: Static Zero-Database Mode vs Optional Firebase Petition Mode](./assets/deploy-modes.svg)

---

## 1. Three-Layer Architecture

The repository separates software from jurisdiction data and issue copy so groups can fork only what they need:

| Layer | Purpose | Location | License |
| :--- | :--- | :--- | :--- |
| **01 · Platform Engine** | Accessible UI, privacy guardrails, lookup logic, email composer, and optional Firebase backend rules. | `public/`, `firestore.rules`, `storage.rules` | `MIT` |
| **02 · Region Pack** | State or municipal legislative metadata, official lookup portals, and district boundary checks. | `regions/`, `public/regions/` | `MIT` |
| **03 · Campaign Brief** | Public-domain issue explanation, policy ask, legal citations, and constituent letter copy. | `campaigns/` | `CC0 1.0` |

Campaign HTML pages connect the layers using `<meta name="region-pack">` and `<meta name="campaign-pack">` tags, loaded by [public/region.js](../public/region.js) and [public/campaign.js](../public/campaign.js).

---

## 2. Quick Local Preview (30 Seconds)

No build step or package manager install is required to preview the platform:

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

Then open in your browser:

- **Platform landing page:** `http://127.0.0.1:5050/` ([public/index.html](../public/index.html))
- **Reference New York campaign:** `http://127.0.0.1:5050/ny/human-review-first/` ([public/ny/human-review-first/index.html](../public/ny/human-review-first/index.html))
- **Live visual style guide:** `http://127.0.0.1:5050/style-guide/` ([public/style-guide/index.html](../public/style-guide/index.html))

---

## 3. Deploying Your Instance

### Option A: No-Database Static Hosting (Recommended Starting Point)

If your organization does not need to collect or store petition signatures:

1. Deploy `public/` directly to GitHub Pages, Netlify, Cloudflare Pages, Vercel, or any static web server.
2. Keep Firebase submission disabled or point users strictly to official legislative lookup and mailto/call actions so **zero personal data** touches a server.

### Option B: Private Petition Backend on Firebase

If your coalition needs validated petition submissions and tallies under its own stewardship:

1. Create a Firebase project you control and update [public/firebase-config.js](../public/firebase-config.js) with your project config (do not point to someone else's database).
2. Review [firebase.json](../firebase.json), [firestore.rules](../firestore.rules), [firestore.indexes.json](../firestore.indexes.json), and [storage.rules](../storage.rules).
3. Run the emulator test suites below, then deploy with Firebase CLI:

```bash
npx -y firebase-tools@latest deploy --only hosting,firestore:rules,firestore:indexes,storage --non-interactive --project <YOUR_PROJECT_ID>
```

---

## 4. Verification & Test Suite

### Node Unit & Schema Tests (No Emulator Needed)

Run these from the repository root after editing UI scripts, region packs, or campaign briefs:

```bash
node scripts/test_region_pack.mjs
node scripts/test_campaign_pack.mjs
node scripts/test_district_locate.mjs
node scripts/test_email_composer.mjs
```

Also verify no unresolved fork placeholders were left inside `public/`:

```bash
grep -rn "launch-placeholder" public/ --include="*.html"
```

### Firebase Rules Tests (Requires Node 18+, Java, and Firebase CLI)

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node scripts/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node scripts/test_storage_rules.mjs"
```

### Region & Icon Helpers

- Build or refresh US region pack and boundary artifacts: [scripts/build_us_region.py](../scripts/build_us_region.py) and [scripts/build_us_bounds.py](../scripts/build_us_bounds.py).
- Export raster icon assets: [scripts/export_icons.py](../scripts/export_icons.py).

---

## 5. Decentralized Discovery & Federation

Labor Ethics has no central registry server or lock-in directory:

- Add GitHub repository topic **`laborethics-campaign`** or **`laborethics-site`** so organizers can discover peer instances cleanly.
- Browse community campaign packs directly from the repo root using [tools/browse-campaigns.html](../tools/browse-campaigns.html) (serve the repo root locally with `python3 -m http.server 5050 --bind 127.0.0.1` and visit `http://127.0.0.1:5050/tools/browse-campaigns.html`).

---

## 6. Complete Documentation Map

| File | Audience & Purpose |
| :--- | :--- |
| [README.md](../README.md) | Concise visual entry point and routing across all audiences |
| [docs/OVERVIEW.md](./OVERVIEW.md) | Plain-English guide for workers, advocates, and organizers |
| [docs/DEVELOPERS.md](./DEVELOPERS.md) | This file — architecture, local run, deployment, and tests |
| [docs/ROADMAP.md](./ROADMAP.md) | Forking quickstart and Work-in-Progress tracker |
| [AI_GUIDE.md](../AI_GUIDE.md) | Comprehensive technical blueprint for AI coding assistants (WIP) |
| [REPLICATE_WITH_AI.md](../REPLICATE_WITH_AI.md) | Five-question customization workflow for AI-assisted forks |
| [PRODUCT.md](../PRODUCT.md) | Voice, ethics, and non-negotiable supporter privacy rules |
| [DESIGN.md](../DESIGN.md) | Inverted Labor Compliance Placard visual design system (`#F4C430` / `#184A66` / `#11161F`) |
| [campaigns/README.md](../campaigns/README.md) | Campaign brief JSON schema and content guardrails |
| [research/README.md](../research/README.md) | State-by-state legislative directory verification status |
| [ghost-jobs/README.md](../ghost-jobs/README.md) | Early scoping notes for a potential second NY campaign |
| [LICENSE](../LICENSE) | Dual `MIT` + `CC0 1.0` license terms and brand boundaries |
