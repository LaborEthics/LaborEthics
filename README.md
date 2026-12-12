# Labor Ethics (`laborethics.org`)

Labor law mostly protects workers *after* they are hired, leaving job seekers and 1099 contractors to fend for themselves during the application process. **Labor Ethics** runs focused New York hiring-fairness campaigns and publishes the open-source site platform plus portable Campaign Packs so organizers anywhere can spin up their own independent campaign.

[1. For Everyone](#1-for-everyone) · [2. For Developers & Technical Organizers](#2-for-developers--technical-organizers) · [3. For AI Agents](#3-for-ai-agents) · [4. Forking & Easy Setup (Work in Progress)](#4-forking--easy-setup-work-in-progress)

---

## 1. For Everyone

If you have applied for work lately, you already know the pattern: you spend an hour filling out forms on your own time, hit **Submit**, and get blocked by a prompt demanding a 20-to-40-minute AI or one-way video interview before a human has even glanced at your resume. Or you apply, and an automated email blasts you the same camera demand minutes later.

Then comes the fine print. Several major hiring platforms bury Terms of Service clauses claiming perpetual, royalty-free rights to train AI models on those unpaid interview recordings.

### Our First Live Campaign: Human Review First NY

Our active New York campaign (`/ny/human-review-first`) asks Albany lawmakers to put a simple, passable standard into New York Labor Law for the January 2027 legislative session—covering both W-2 jobs and out-of-state 1099 platforms recruiting New York residents:

1. **Let people apply first.** No video or audio interview required just to submit an application—with a narrow exception for roles where being on camera or on mic *is* the core job (actors, broadcasters, voiceover artists, on-camera creators). Ordinary remote jobs, Zoom meetings, and general "communication skills" do not qualify.
2. **Require human review before video interviews.** Stop automated post-apply video blasts. Limit recorded or AI video interviews to candidates who were genuinely shortlisted by a human for an active open role.
3. **Stop training AI on job interviews.** Void fine-print clauses that claim AI-training or sublicensing rights over applicant recordings, and delete interview files within 30 days unless another law requires keeping a restricted copy.

### Two Pieces Anyone Can Borrow

We built this repository so organizers in other states and countries can reuse the pieces separately:

- **The Platform** — a fast, zero-tracking campaign website template with ZIP-to-lawmaker lookup and a switch between **Static Mode** (no database, no personal data stored) and **Firebase Mode** (private petition signatures and optional screenshots).
- **Campaign Packs** — plain-text JSON files (`campaigns/<slug>/campaign.json`) holding policy proposals, dated primary sources, and neutral letter templates that can be paired with any state or country.

> **Scope & Trust Boundary:** `laborethics.org` hosts and vouches **only** for the New York campaign(s) listed on its homepage. We are not a central national hub and we do not endorse or verify external forks. Organizers elsewhere copy the platform, verify local laws and sources themselves, and publish under their own domain and name.

---

## 2. For Developers & Technical Organizers

### Architecture at a Glance

The site uses clean vanilla HTML, CSS, and ES modules inside `public/`—no bundler, no build step, no third-party font CDNs, and no analytics trackers. Everything splits into three independent layers:

| Layer | Files | License | Purpose |
|---|---|---|---|
| **Platform (Engine)** | `public/styles.css`, `public/app.js`, `public/region.js`, `public/campaign.js`, `firestore.rules`, `storage.rules` | **MIT** | Accessible placard UI, ZIP/postal lookup, `static` vs. `firebase` mode switch, and write-only security rules. |
| **Region Pack** | `public/regions/<code>.json`, `scripts/build_us_region.py` | **MIT** | Postal validation regex, locality prefixes, legislative chambers, and official lawmaker contact records. |
| **Campaign Pack** | `campaigns/<slug>/campaign.json` | **CC0 1.0** | Plain-text policy demands, dated `https://` primary sources, `lastVerified` date, and neutral letter template. |

### Local Preview (30 Seconds)

Serve `public/` directly with Python (or any static server):

```bash
python3 -m http.server 5050 --bind 127.0.0.1 -d public
```

- **Foundation homepage:** `http://127.0.0.1:5050/`
- **Human Review First NY:** `http://127.0.0.1:5050/ny/human-review-first/`
- **Style Guide & Design System:** `http://127.0.0.1:5050/style-guide/`
- **Local Campaign Inspector (organizer-only):** open [`tools/browse-campaigns.html`](./tools/browse-campaigns.html) directly in your browser (works over `file://`; kept outside `public/` so it is never deployed live).

### Two Deployment Modes (`<meta name="intake-mode">`)

Every campaign page chooses its backend behavior with one `<meta>` tag in `<head>`:

```html
<meta name="intake-mode" content="static">   <!-- or "firebase" -->
```

#### Option A: Static Mode (`content="static"` — Recommended Default for Forks)

- **Zero backend, \$0/month:** `public/app.js` skips `firebase-config.js`, `/__/firebase/init.json`, and all Firebase SDK imports.
- **Zero stored PII:** The petition form swaps to an in-browser postal lookup and pre-filled lawmaker email workflow (plus an optional `<meta name="external-petition-url" content="https://...">` link for Action Network, Coworker.org, etc.).
- **Host anywhere:** Deploy `public/` to **GitHub Pages**, **Cloudflare Pages**, or **Netlify**. Static forks can delete `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `storage.rules`, and `public/firebase-config.js`.

#### Option B: Firebase Mode (`content="firebase"` — Private Petition & Screenshot Intake)

Keep `content="firebase"` when an active local team is ready to act as data custodian for constituent signatures and optional screenshots in its own Firebase project:

1. Confirm no launch placeholders remain in any HTML page:
   ```bash
   grep -rn "launch-placeholder" public/ --include="*.html"
   ```
2. Select or create your Firebase project:
   ```bash
   npx -y firebase-tools@latest use --add
   ```
3. Deploy Hosting, Cloud Firestore rules/indexes, and Cloud Storage rules:
   ```bash
   npx -y firebase-tools@latest deploy --only hosting,firestore,storage
   ```
   *(On Firebase Hosting, `public/app.js` detects `/__/firebase/init.json` automatically. On Cloudflare Pages or Netlify with a Firebase backend, paste your web app config into `public/firebase-config.js`.)*
4. **Retiring a campaign after a legislative session:** Export your constituent summary, delete raw PII and screenshots per your privacy notice, switch `<meta name="intake-mode" content="static">`, and redeploy so the brief and lawmaker lookup stay online indefinitely with zero upkeep.

### Running Tests

**Region packs, HTML/rules pattern sync, and Campaign Pack checks** (Node 18+, no emulator required):

```bash
node scripts/test_region_pack.mjs
node scripts/test_campaign_pack.mjs
```

**Firebase security rules tests** (Node 18+, Java, and Firebase CLI; runs locally against emulators without touching a live project):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node scripts/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node scripts/test_storage_rules.mjs"
```

### Decentralized Discovery

- Publish standalone Campaign Packs with the GitHub topic **`laborethics-campaign`**.
- Publish live independent forks with the GitHub topic **`laborethics-site`**.
- Inspect and validate community packs locally using [`tools/browse-campaigns.html`](./tools/browse-campaigns.html) before copying anything—external packs are never auto-published on `laborethics.org`.

### Documentation Map (Browsable on GitHub)

All project specifications and research live directly in this repository (and the live Style Guide ships inside `public/style-guide/` so static forks and GitHub Pages host it automatically):

| Document | What It Covers |
|---|---|
| [`DESIGN.md`](./DESIGN.md) | Complete visual design tokens, named rules, and component specs |
| [`public/style-guide/index.html`](./public/style-guide/index.html) | Live Style Guide & AI quick-reference webpage (`/style-guide/`) |
| [`PRODUCT.md`](./PRODUCT.md) | Product truth, target users, voice commitments, and confirmed absences |
| [`REPLICATE_WITH_AI.md`](./REPLICATE_WITH_AI.md) | Step-by-step adaptation guide for another state, country, or campaign |
| [`campaigns/README.md`](./campaigns/README.md) | Portable `campaign.json` schema, safety checks, and sharing guide |
| [`research/README.md`](./research/README.md) | Verified NY data vs. preliminary research on the other 49 states & DC |
| [`NY_Ban_PreApplication_Video_Interviews.md`](./NY_Ban_PreApplication_Video_Interviews.md) | Primary-source research dossier for Human Review First NY |
| [`ghost-jobs/README.md`](./ghost-jobs/README.md) | Preliminary scoping for a second NY campaign on indefinite/reposted listings |
| [`LICENSE`](./LICENSE) | Dual MIT / CC0 1.0 license and `laborethics.org` domain boundary |

---

## 3. For AI Agents

This section is an operational brief for AI coding assistants (Claude, Gemini, ChatGPT, Cursor, Antigravity) helping a human inspect, maintain, or fork this repository.

### Read Order Before Editing Anything

1. [`PRODUCT.md`](./PRODUCT.md) — mission, voice, evidence boundaries, and confirmed absences (never fabricate counts, endorsements, or bill numbers).
2. [`DESIGN.md`](./DESIGN.md) and [`public/style-guide/index.html`](./public/style-guide/index.html) — exact CSS tokens, named rules, component classes, and UI copy rules.
3. [`REPLICATE_WITH_AI.md`](./REPLICATE_WITH_AI.md) — the 5 setup questions and 5 bounded adaptation surfaces.
4. [`campaigns/README.md`](./campaigns/README.md) — strict data-only `campaign.json` contract.
5. [`research/README.md`](./research/README.md) — what is verified (New York only) vs. unverified preliminary leads elsewhere.

### Non-Negotiable System Invariants

- **Zero build pipeline:** Keep vanilla HTML, CSS, and ES modules in `public/`. Do not introduce React, Tailwind, bundlers, external font CDNs, or third-party tracking scripts; use the self-hosted WOFF2 fonts in `public/fonts.css`.
- **Static Mode by default for forks:** Default forks to `<meta name="intake-mode" content="static">`. Only configure `firebase` when the human explicitly accepts data-controller responsibilities (domestic cloud region, working contact email, privacy notice, and post-session deletion schedule).
- **Keep postal regexes in sync across three places:** `postal.pattern` in `public/regions/<code>.json`, `pattern="..."` on `#zip-code` / `#static-zip-code` in HTML, and `isValidPostalCode()` in `firestore.rules` (Firebase mode) must match identically. For non-5-digit postcodes (UK, Canada, etc.), also update `POSTAL_CODE_DIGITS` and `applyZipAcrossPage()` in `public/app.js`.
- **Keep `campaign.json` strictly data-only:** Plain text and live `https://` primary sources with a valid `lastVerified` ISO date only. No HTML tags, `<script>`, or `javascript:` URLs.
- **Keep Firebase write-only:** Public users may only `create` valid submissions; `read`, `update`, and `delete` stay restricted to `request.auth.token.admin == true` in `firestore.rules` and `storage.rules`.
- **Honor the placard design system:** `0px` square corners, safety yellow (`#F4C430`) + crisp white (`#FFFFFF`) + cool slate (`#EDF2F7`)—never warm cream or beige, never stacked uppercase eyebrows above headings, and never remove `SAFE_MAILTO_LENGTH = 1900` in `public/app.js`.
- **Scrub New York branding in independent forks:** Replace `Labor Ethics`, `laborethics.org`, `privacy@laborethics.org`, `contact@laborethics.org`, and all `.launch-placeholder` elements with the fork owner's own details.

### 5 Questions to Ask the User Before Forking

1. **Jurisdiction:** Which US state, province, or country will this site cover?
2. **Campaign Pack:** Are we adapting `campaigns/human-review-first/campaign.json`, importing a community pack, or authoring a new `campaigns/<slug>/campaign.json`?
3. **Backend mode:** `static` (recommended default, zero PII, $0 hosting) or `firebase` (private petition + screenshot intake)?
4. **External petition URL (Static mode only):** Do you have an `https://` Action Network, Coworker.org, or similar link for `<meta name="external-petition-url">`?
5. **Your brand, domain, and contact email:** What organization name, domain, repository URL, and contact/privacy email replace `laborethics.org`?

### Copy-Paste Starter Prompt for Humans

```text
Read README.md, REPLICATE_WITH_AI.md, DESIGN.md, and public/style-guide/index.html.
Ask me the 5 setup questions, then help me adapt this repository for [State / Country]
using [campaigns/human-review-first/campaign.json or a new campaign] in [static / firebase] mode.
Verify all tests and link/placeholder checks before finishing.
```

### Required Verification Before Finishing Any Fork or Edit

```bash
node scripts/test_region_pack.mjs
node scripts/test_campaign_pack.mjs
grep -rn "laborethics\.org\|launch-placeholder" public/ --include="*.html"
```

*(If running in `firebase` mode, also run both local emulator suites for `firestore.rules` and `storage.rules` listed in Section 2.)*

---

## 4. Forking & Easy Setup (Work in Progress)

> **Status: Work in Progress.** The New York campaign, static/Firebase engine, US region pack generator, Campaign Pack validator, and Style Guide work end-to-end today. The items below are actively planned to make forking and localizing the repository faster for non-technical organizers.

### What Works Today

- Live NY reference campaign (`public/ny/human-review-first/index.html`) with verified 1,826-ZIP NY legislative routing
- Toggleable `static` ($0/mo, zero PII) and `firebase` (write-only Firestore + Storage) backend modes
- US state region pack builder (`scripts/build_us_region.py`) pulling OpenStates + US Census ZCTA data
- Portable Campaign Pack format (`campaigns/<slug>/campaign.json`) + offline inspector (`tools/browse-campaigns.html`)
- Live visual Style Guide (`/style-guide/`) + automated Node and Firebase emulator test suites

### Planned Setup Improvements for Future Forkers

- [ ] **Guided fork & brand-scrub script:** One CLI helper to rename `laborethics.org`, swap contact emails, scaffold a new campaign folder, and update `<meta>` tags without manual search-and-replace.
- [ ] **Hosted GitHub Pages docs hub:** Publish a clean browsable documentation index on GitHub Pages alongside `/style-guide/` so organizers and developers can read setup guides without cloning first.
- [ ] **Remaining US state & territory edge cases** (documented in [`research/README.md`](./research/README.md)): at-large seats alongside district seats (DC & territories), mixed-seat districts (MD, ND, SD, VT), floterial districts (NH), post-2024 redistricting updates (AL, MI, MS, ND, WA), and form-only chamber overrides.
- [ ] **International regions & alphanumeric postcodes:** Complete non-US legislative research (`research/REGION_RESEARCH_FINDINGS_WORLD.md`) and generalize `POSTAL_CODE_DIGITS` and `applyZipAcrossPage()` in `public/app.js` beyond 5-digit numeric codes.
- [ ] **Additional starter Campaign Packs:** Evaluate turning the [`ghost-jobs/`](./ghost-jobs/README.md) research (indefinite/reposted unfilled job listings) into a second portable Campaign Pack.

### Forking Today (4-Step Quickstart)

1. **Fork** this repository (and update [`LICENSE`](./LICENSE) affiliation references on your own pages).
2. **Follow [`REPLICATE_WITH_AI.md`](./REPLICATE_WITH_AI.md)**—or paste the prompt from Section 3 into your AI coding assistant.
3. **Run tests & local preview** (`node scripts/test_region_pack.mjs`, `node scripts/test_campaign_pack.mjs`, and `python3 -m http.server 5050 --bind 127.0.0.1 -d public`).
4. **Deploy `public/` in `static` mode** to GitHub Pages, Cloudflare Pages, or Netlify (or deploy to your own Firebase project), and add GitHub topics `laborethics-site` / `laborethics-campaign` if sharing publicly.

---

## License

- **Code, templates, scripts, and security rules:** [MIT License](./LICENSE)
- **Policy proposals, Campaign Packs, constituent letters, and research dossiers:** [CC0 1.0 Public Domain](./LICENSE)
- **Affiliation boundary:** **Labor Ethics** and **`laborethics.org`** belong solely to the New York project; independent forks must use their own domain, branding, and contact details.
