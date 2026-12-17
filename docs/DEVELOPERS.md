[Home](../README.md) · [Overview](./OVERVIEW.md) · **Developers** · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Developers & Technical Organizers

This guide covers architecture, local preview, deployment options, automated verification tests, organizer district evidence summaries, and decentralized campaign discovery.

![Deployment Modes: Static Zero-Database Mode vs Optional Firebase Petition Mode](./assets/deploy-modes.svg)

---

## 1. Three-Layer Architecture

The repository separates software from jurisdiction data and issue copy so groups can fork only what they need:

| Layer | Purpose | Location | License |
| :--- | :--- | :--- | :--- |
| **01 · Platform Engine** | Accessible UI, privacy guardrails, lookup logic, email composer, campaign sync compiler, and optional Firebase rules. | `public/`, `firebase/` | `MIT` |
| **02 · Region Pack** | State or municipal legislative metadata, official lookup portals, and district boundary checks. | `regions/`, `public/regions/` | `MIT` |
| **03 · Campaign Brief** | Public-domain issue explanation, policy ask, legal citations, constituent letter copy, and per-state overlays. | `github.com/laborethics/campaigns` (synced into `public/campaigns/` & `public/catalog.json`) | `CC0 1.0` |

Campaign HTML pages declare `<meta name="region-pack">`, `<meta name="region">`, `<meta name="campaign">`, and `<meta name="intake-mode">` (plus optional `<meta name="region-bounds">`), validated by [public/region.js](../public/region.js), [public/district-locate.js](../public/district-locate.js), and [tests/test_region_pack.mjs](../tests/test_region_pack.mjs).

---

## 2. Local Preview

No build step or package manager install is required to preview the platform:

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

Then open in your browser:

- **Visitor hub:** `http://127.0.0.1:5050/` ([public/index.html](../public/index.html)) — try `http://127.0.0.1:5050/?zip=90210#find-your-state`
- **Draft proposals:** `http://127.0.0.1:5050/drafts/` ([public/drafts/index.html](../public/drafts/index.html))
- **Volunteer & state coverage board:** `http://127.0.0.1:5050/volunteer/` ([public/volunteer/index.html](../public/volunteer/index.html)) — try `http://127.0.0.1:5050/volunteer/?region=US-CA`
- **Organizer / open-source page:** `http://127.0.0.1:5050/platform/` ([public/platform/index.html](../public/platform/index.html))
- **Active New York campaign (working example):** `http://127.0.0.1:5050/ny/human-review-first/` ([public/ny/human-review-first/index.html](../public/ny/human-review-first/index.html))
- **Live visual style guide:** `http://127.0.0.1:5050/style-guide/` ([public/style-guide/index.html](../public/style-guide/index.html))

---

## 3. Deploying Your Instance

### Option A: No-Database Static Hosting (Recommended Starting Point)

If your organization does not need to collect or store petition signatures:

1. Set `<meta name="intake-mode" content="static">` on your campaign HTML page.
2. Deploy `public/` directly to GitHub Pages, Netlify, Cloudflare Pages, Vercel, or any static web server so **zero personal data** touches a server.

### Option B: Private Petition Backend on Firebase

If your coalition needs validated petition submissions and optional screenshots under its own stewardship:

**Follow [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) step by step.** It covers everything the repository cannot do for you in the Firebase console, plus the retention duties, the abuse and cost limits, and a full local rehearsal with the emulators. In outline:

1. Create a Firebase project you control, upgrade it to the Blaze plan (Cloud Storage needs it), and set a budget alert.
2. In the console, create the Firestore database and the Storage bucket in the locations you choose. Do this before the first deploy: a deploy creates a missing database in a US location without asking.
3. Register a web app. On Firebase Hosting the page reads its config from `/__/firebase/init.json`. On any other host, paste the config into [public/firebase-config.js](../public/firebase-config.js), or point `<meta name="firebase-config">` at a chapter-specific config file when sharing static hosting.
4. Review [firebase.json](../firebase.json), [firebase/firestore.rules](../firebase/firestore.rules), [firebase/firestore.indexes.json](../firebase/firestore.indexes.json), and [firebase/storage.rules](../firebase/storage.rules). Run the emulator test suites below, then deploy:

```bash
npx -y firebase-tools@latest deploy --only hosting,firestore:rules,firestore:indexes,storage --project <YOUR_PROJECT_ID>
```

5. In **Authentication**, enable Email/Password, add your organizer users, and switch public sign-up off. Then grant each organizer the `admin: true` custom claim required to read submissions, redact screenshots, and fulfill 30-day deletion requests. With the Google Cloud CLI signed in, no key file is needed:

```bash
node scripts/set_admin_claim.mjs --project <YOUR_PROJECT_ID> --email organizer@example.org --admin true
```

6. Give the bucket the CORS policy in [firebase/storage.cors.json](../firebase/storage.cors.json), so the organizer desk can display screenshots:

```bash
gcloud storage buckets update gs://<YOUR_BUCKET> --cors-file=firebase/storage.cors.json
```

7. Run a local HTTP server from the repo root (`python3 -m http.server 5055 --bind 127.0.0.1`) and open `http://localhost:5055/tools/manage-submissions.html` to export PII-free district briefing packets, redact screenshots client-side, and delete records on request.

---

## 4. Verification & Test Suite

### Node Unit & Schema Tests (No Emulator Needed)

Run every suite in one command from the repository root:

```bash
node tests/run_all.mjs
```

*(Or run one suite on its own, for example `node tests/test_region_pack.mjs`. `tests/run_all.mjs` lists all sixteen.)*

Also verify synced campaigns, design tokens, generated hosting config, and that no unresolved fork placeholders remain inside `public/`:

```bash
node scripts/sync_campaigns.mjs --check
node scripts/sync_design_tokens.mjs --check
node scripts/build_hosting_config.mjs --check
grep -rn "launch-placeholder" public/ --include="*.html"
```

### Social Share Cards (Requires Python 3.10+)

```bash
python3 -m pip install -r scripts/requirements.txt
python3 scripts/build_social_cards.py --check
```

`scripts/requirements.txt` pins exact versions of Pillow, fontTools and brotli. The check compares rendered pixels with the committed `public/og/*.png`, so it gives the same answer on macOS, Linux and Windows as long as those versions are the ones installed.

### Firebase Rules Tests (Requires Node 22+, JDK 25+, and Firebase CLI)

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```

To try the whole intake on your own computer, organizer sign-in included, see [Rehearse Locally With the Emulators](./FIREBASE_SETUP.md#rehearse-locally-with-the-emulators-no-cloud-project). `firebase.json` pins the emulator ports the client code connects to.

### What Runs Automatically

- **`.github/workflows/verify.yml`** runs everything above on every pull request and push to `main`, and once a week. It holds no secrets, so it runs the same way on a pull request from a fork. It installs one exact Firebase CLI version (`FIREBASE_TOOLS_VERSION` in the workflow) instead of `latest`, so a new CLI release cannot fail a change that has nothing to do with it; raise that version by hand.
- **`.github/workflows/live-check.yml`** runs `scripts/check_live_site.mjs` after each push to `main` that changes `public/`, and once a day.
- **`.github/dependabot.yml`** opens one pull request a week when a pinned GitHub Action has a newer release.

`tests/test_repo_hygiene.mjs` checks every workflow file: each action pinned to a full commit hash, `permissions: {}` at the top, a time limit on every job, no `pull_request_target`, and no `${{ }}` expression inside a `run:` script.

### After a Publish

```bash
node scripts/check_live_site.mjs
```

Compares the published site with your checkout using read-only GET requests: every file in `public/` is live and identical, the response headers match `scripts/build_hosting_config.mjs`, and nothing outside `public/` (the organizer desks in `tools/`, the rules, the repository) is served. The site address is read from `public/sitemap.xml`; pass `--base-url https://your-site.example` to check another copy, or `--wait 600` to keep retrying while the host is still publishing.

### Region, Sync, Icon, Admin & SVG Helpers (`scripts/`)

- Compile `laborethics/campaigns` packs, scoping briefs, and state overlays into `public/`, `firebase/chapters/`, and `scripts/campaigns-snapshot.json`: `scripts/sync_campaigns.mjs` (`--from <dir> --write`, `--check`, `--routing-mode path|subdomain`).
- Build or refresh US region pack and boundary artifacts: [scripts/build_us_region.py](../scripts/build_us_region.py) and [scripts/build_us_bounds.py](../scripts/build_us_bounds.py).
- Validate and sync/verify design tokens across CSS, docs, and `/style-guide/`: [scripts/sync_design_tokens.mjs](../scripts/sync_design_tokens.mjs).
- Generate or verify single-site / multi-site `firebase.json` from `public/chapters.json`: [scripts/build_hosting_config.mjs](../scripts/build_hosting_config.mjs).
- Grant or inspect Firebase Auth `admin: true` organizer claims, with your Google Cloud CLI sign-in (`--project`) or a service-account key: [scripts/set_admin_claim.mjs](../scripts/set_admin_claim.mjs).
- Export raster icon assets: [scripts/export_icons.py](../scripts/export_icons.py).
- Render 1200x630 Open Graph / Twitter social cards under `public/og/`: `scripts/build_social_cards.py` (`--write` / `--check`).
- Rebuild outlined brand SVGs for repository docs: [scripts/build_docs_svgs.py](../scripts/build_docs_svgs.py).

---

## 5. District Evidence Summaries for Lawmaker Briefings (Local Only)

[tools/district-evidence/](../tools/district-evidence/) turns petition submissions into a per-district summary for short briefings with legislative staff: signatures, follow-up evidence, screenshots, and companies named, for each district (office) in each chamber. It runs on the organizer's own computer with Node 18+ and no install. Never deploy `tools/`, and never commit exports or summaries, because they come from signer data. `.gitignore` covers the default `.local/` folders and the file names the tool writes.

The tool works for any region that has a region pack. Chambers, districts, seat names, the postal code pattern, and the postal-code-to-district table all come from the pack (`public/regions/<code>.json`, `schemaVersion: 3`). Nothing in it assumes two chambers, numbered districts, or five-digit codes. The examples below use New York (`US-NY`, campaign `video-gates`), the first region it runs for. Swap in your own region code, project, and office ids.

### Step 1: Get an export

**Firebase mode (live intake).** Reading submissions needs admin access, exactly as `firebase/firestore.rules` allows. Sign in with the Google Cloud CLI (`gcloud auth login`) as an account with read access to the project's Firestore, then:

```bash
node tools/district-evidence/fetch-firestore.mjs --project <YOUR_PROJECT_ID>
```

Or set `FIRESTORE_ACCESS_TOKEN` to a Firebase ID token for an account with the `admin` custom claim. The token is sent only to the Firestore API and never saved. The export lands in `.local/exports/` and holds no signer names, email addresses, or note text. Each name or email becomes a one-way key, salted fresh on every run, so repeat signatures can still be flagged. Each note becomes a yes/no flag.

**Local staging mode.** Use the campaign page's **Export Locally Staged Packet** button. The downloaded `laborethics-<region>-petition-<date>.json` works as is.

### Step 2: Build the summary

```bash
node tools/district-evidence/build.mjs .local/exports/firestore-submissions-<YOUR_PROJECT_ID>-<date>.json
```

The tool counts the submissions whose `region` and `campaign` fields match, then finds the campaign page under `public/` with the same `<meta name="region">` and `<meta name="campaign">`. From that page it takes the region pack (`<meta name="region-pack">`), the title, and the company names. Without a matching page it falls back to `public/regions/<region code>.json`, or to `--region-pack`. It writes these files to `.local/briefings/<today>/`:

- `district-evidence-<region>-<campaign>-<date>.html`: open it in a browser, then **File → Print → Save as PDF**. It is styled for US Letter and links its own copy of the fonts and stylesheet.
- `…-districts.csv`: one row per district with evidence.
- `…-postal-codes.csv`: one row per postal code, with its districts in each chamber.

Labels come from the pack. A seat shows the office's own `name` ("North Ward") where the pack gives one, otherwise "District <id>". Postal codes go by the pack's `postal.name`: "ZIP" for New York.

Useful options (run with `--help` for all of them):

- `--region <code>` and `--campaign <code>`: choose which submissions to count when the export holds more than one region or campaign.
- `--region-pack <file>`: join with a specific region pack.
- `--office <chamber>:<office id>[=<label>]`: pins an office to the top of the summary, even with no evidence yet. The chamber key and office id are the ones in the region pack. Repeat it for each office. Region packs do not identify committees yet, so the label is yours to supply. Confirm who chairs each committee on its official page before you label it. New York example: `--office "senate:59=Chair, Senate Internet & Technology Committee"`.
- `--only-offices`: shows only the pinned offices and the postal codes that touch them, for a one-office handout.

### How the counts work

- A submission **without** `followUpOf` is a signature. One **with** it is the same signer adding evidence. It counts as a follow-up, never as a second signature.
- Postal codes are joined to districts with `postalCodes` in the region pack. (The submission field is named `zipCode` after the first region, and the tool reads it as any postal code.) A code is matched as written, then ignoring case and spaces, so `k1a0b1` finds `K1A 0B1`.
- If the pack puts a code in one district of a chamber, its submissions count **in district**. If the code spans several districts, they count as **may be in** each one, and the code reads "may be in X or Y" in the pack's order. In New York, that order puts the district with the largest land share first ("may be in District 47 or 28"). A signature from a split code is never assigned to a single district, so the "may be in" columns do not add up to the totals.
- Codes the region's pattern accepts but the pack does not list (New York PO Box ZIPs, for example) appear in the totals and are listed as not placed. Submissions for another region or campaign, or with a code outside the region, are left out and counted by reason.
- Signatures that share an email address, or a name and postal code, with an earlier signature are flagged as possible repeats and still counted.
- Lawmaker contacts are offices, not people. Rows are districts, and the members shown are whoever the pack lists for that office on its build date. Confirm who holds each seat before a briefing, especially around the start of a new legislative session.

To see the output without real data, build it from a synthetic fixture. Every page and file name is marked as example data. The first command uses New York. The second uses a made-up non-US region with one chamber, named seats, and alphanumeric postcodes:

```bash
node tools/district-evidence/build.mjs tests/fixtures/district-evidence/example-ny-local-export.json
```

```bash
node tools/district-evidence/build.mjs tests/fixtures/district-evidence/example-nonus-export.json --region-pack tests/fixtures/district-evidence/example-nonus.region.json
```

---

## 6. Where Campaigns Come From & Discovering Forks

- **Official Labor Ethics briefs** live in [`github.com/laborethics/campaigns`](https://github.com/laborethics/campaigns) and reach this site only through the sync compiler: `node scripts/sync_campaigns.mjs --from /path/to/campaigns --write`, then `--check` in CI. Nothing appears on `laborethics.org` without that reviewed sync.
- **Independent forks** have no central registry. They can add the GitHub repository topic **`laborethics-campaign`** (packs) or **`laborethics-site`** (live sites) so others can find them. Fork packs are unreviewed until you check their sources.
- Start at the local organizer hub (`http://localhost:5055/tools/`, [tools/index.html](../tools/index.html)) to preview a pack from `laborethics/campaigns` or a fork using [tools/browse-campaigns.html](../tools/browse-campaigns.html), manage briefing packets, screenshot redaction, and 30-day deletions using [tools/manage-submissions.html](../tools/manage-submissions.html), and triage volunteer signups, enforce 12-month retention, or update PII-free `public/coverage.json` using [tools/manage-volunteers.html](../tools/manage-volunteers.html) (never deploy `tools/` to a public web root).

---

## 7. Complete Documentation & Repository Map

### Top-Level Repository Layout

Matches [AGENTS.md §2](../AGENTS.md#2-repository-structure):

- `public/` — Deployable static web root (`index.html`, `drafts/` + `drafts.js` + `dossier.js` + `discussion-embed.js` + `giscus/` + `state-ribbon.js`, `nav.js`, `receipt-checks.js`, `catalog.json`, `campaigns/*.json`, `platform/`, `volunteer/` + `coverage.json` + `coverage.js` + `volunteer.js`, `ny/human-review-first/`, `style-guide/`, `og/` social cards, `robots.txt` + `sitemap.xml` + `llms.txt`, `chapters.json`, `chapters.js`, `hub.js`, `regions/`, `styles.css`, `fonts/`)
- `regions/` — Source configs (`us-ny.config.json`) + [regions/AGENTS.md](../regions/AGENTS.md)
- `firebase/` — Optional write-only root `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `storage.cors.json`, `brief-intake.json` (site-wide switch for the no-login form on brief pages), plus `chapters/` (isolated per-chapter rules bundles)
- `docs/` — Guides, specs, generated `assets/`, and `research/`
- `scripts/` & `tests/` — Offline Python/Node builders (`sync_campaigns.mjs`, `brief-discussions.json`, `campaigns-snapshot.json`, `build_us_region.py`, `build_us_bounds.py`, `sync_design_tokens.mjs`, `build_hosting_config.mjs`, `check_live_site.mjs`, `set_admin_claim.mjs`, `build_docs_svgs.py`, `export_icons.py`, `build_social_cards.py`, `requirements.txt`) and 16 Node test suites (`tests/run_all.mjs` including `test_campaign_sync.mjs`, `test_signal_desk.mjs`, `test_discussion_embed.mjs`, `test_seo_metadata.mjs`, and `test_live_check.mjs`) + 2 Firebase emulator rule suites
- `tools/` — Local-only organizer utilities (`index.html`, `browse-campaigns.html`, `manage-submissions.html`, `manage-volunteers.html`, `manage-signals.html` + `manage-signals.mjs`, `district-evidence/`; never deployed)
- `.github/` — `CODEOWNERS`, `dependabot.yml`, `workflows/verify.yml`, and `workflows/live-check.yml`
- Root files — `firebase.json`, `README.md`, `LICENSE`, `SECURITY.md`, `AGENTS.md`, `.gitignore`
- `.local/` — Gitignored private notes, handoffs, exports, and briefings

### Documentation Index

| File | Audience & Purpose |
| :--- | :--- |
| [README.md](../README.md) | Concise visual entry point and routing across all audiences |
| [AGENTS.md](../AGENTS.md) | Auto-loaded AI role router & platform maintainer contract |
| [regions/AGENTS.md](../regions/AGENTS.md) | AI guide for US state chapter volunteers (`US-XX`) |
| [SECURITY.md](../SECURITY.md) | Supporter privacy architecture and responsible vulnerability disclosure |
| [docs/OVERVIEW.md](./OVERVIEW.md) | Plain-English guide for workers, advocates, and organizers |
| [docs/DEVELOPERS.md](./DEVELOPERS.md) | This file — architecture, local run, deployment, tests, and district evidence summaries |
| [docs/FIREBASE_SETUP.md](./FIREBASE_SETUP.md) | Step-by-step Firebase project setup, retention duties, and emulator rehearsal (Firebase mode only) |
| [docs/FORKING.md](./FORKING.md) | Five-question customization workflow for independent forks |
| [docs/FORK_AGENT.md](./FORK_AGENT.md) | Opt-in AI guide for independent and non-US forks |
| [docs/CHAPTERS.md](./CHAPTERS.md) | Hub + US state chapter architecture (`<state>.laborethics.org`) and phased plan |
| [docs/CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md) | Plain-language affiliate chapter agreement and onboarding checklist |
| [docs/PARTICIPATION.md](./PARTICIPATION.md) | Proposed participation, discussion & decision-making plan (rings, decision types, consent process, Brief Dossiers, Option A → B) |
| [docs/ROADMAP.md](./ROADMAP.md) | Post-launch roadmap and feature status (work in progress) |
| [docs/AI_GUIDE.md](./AI_GUIDE.md) | Comprehensive technical blueprint for AI coding assistants |
| [docs/PRODUCT.md](./PRODUCT.md) | Voice, ethics, and non-negotiable supporter privacy rules |
| [docs/DESIGN.md](./DESIGN.md) | Inverted Labor Compliance Placard visual design system (`#F4C430` / `#184A66` / `#11161F`) |
| [docs/DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Design system architecture, token sync, component registry & graduation rules |
| [docs/research/README.md](./research/README.md) | State-by-state legislative directory verification status |
| [LICENSE](../LICENSE) | Dual `MIT` + `CC0 1.0` license terms and brand boundaries |

*(Portable campaign briefs, scoping packs, research dossiers, and per-state overlays live in the companion **`github.com/laborethics/campaigns`** repository.)*
