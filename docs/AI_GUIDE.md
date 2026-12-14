[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · [Roadmap (WIP)](./ROADMAP.md) · **AI Guide**

# AI Engineering & Forking Guide (`docs/AI_GUIDE.md`)

> **Status: Working Draft / Work in Progress.**  
> Root [`AGENTS.md`](../AGENTS.md) is automatically loaded by AI coding assistants and points here for deep architectural details. Parts of the universalization pipeline (one-command fork scaffolding, non-US postal codes, and remaining US state edge cases) are still evolving and are explicitly marked below so you never assume unbuilt automation already exists.

---

## 1. Read Order & Companion Truth Files

Before modifying code, copy, or configuration, read these files in order so you do not violate product, legal, or visual constraints:

1. [`PRODUCT.md`](./PRODUCT.md) — Product truth, target users, voice commitments, primary evidence on hand, and **confirmed absences** (what must never be invented).
2. [`DESIGN.md`](./DESIGN.md) & [`../public/style-guide/index.html`](../public/style-guide/index.html) — Visual tokens, typography rules, named design rules, and live CSS components.
3. [`FORKING.md`](./FORKING.md) — The 5 setup questions and 5 bounded adaptation surfaces for human-guided forks.
4. [`../campaigns/README.md`](../campaigns/README.md) — Portable `campaign.json` schema and plain-text safety validation rules.
5. [`./research/README.md`](./research/README.md) — What legislative data is verified (New York only) vs. preliminary external AI leads (other 49 US states and DC).

---

## 2. Product Model & Non-Negotiable Boundaries

### Three Independent Layers

This repository is intentionally split into three loosely coupled layers so organizers can reuse the website engine, swap geographies, or share policy campaigns independently:

| Layer | Where It Lives | License | What It Owns |
|---|---|---|---|
| **1. Platform (Engine)** | `public/`, `firebase/firestore.rules`, `firebase/storage.rules` | **MIT** | Layout, accessibility, postal-to-lawmaker lookup, email composer, client-side geolocation district matcher, `static` vs. `firebase` backend switch, and write-only cloud rules. Contains **no place names** and **no campaign copy**. |
| **2. Region Pack** | `public/regions/<code>.json` + `public/regions/<code>.bounds.json` + `regions/<code>.config.json` + `scripts/build_us_*.py` | **MIT** | Postal validation regex, locality prefixes, legislative chambers, office/seat records, incumbent holders, postal-to-office lookup map, and optional TIGER district polygons. |
| **3. Campaign Pack** | `campaigns/<slug>/campaign.json` (+ `RESEARCH.md`) | **CC0 1.0** | Plain-text policy demands, dated `https://` primary sources, `lastVerified` date, and neutral constituent letter template. |

### Hard Trust & Affiliation Boundary

See [`CHAPTERS.md`](./CHAPTERS.md) for the full chapter architecture:

- **Labor Ethics hub & listed US state chapters:** `laborethics.org` (visitor hub, `public/index.html`) and state subdomains (`<state>.laborethics.org`) listed in [`../public/chapters.json`](../public/chapters.json) under a written chapter agreement. These deployments may use the Labor Ethics name. **Do not scrub the brand from a listed chapter**, and never add a chapter to `chapters.json` without the maintainer's explicit instruction.
- **Independent forks:** all other deployments, including every non-US site. Self-hosted and self-verified. When helping someone fork this repo independently, you **must scrub** `Labor Ethics`, `laborethics.org`, `github.com/laborethics`, `privacy@laborethics.org`, and `contact@laborethics.org` and replace them with their own domain, repository URL, and contact email (see [`../LICENSE`](../LICENSE)).

As of December 2026, only Phase 1 of `CHAPTERS.md` is built: the NY campaign still lives at `laborethics.org/ny/human-review-first/`, no outside chapter exists, and `ny.laborethics.org` is not live yet.

### Honesty & Primary-Source Rules

- **Never fabricate social proof or legislative status.** As documented in `PRODUCT.md`, no live submission count, organizational endorsement, or 2027 bill number exists for Human Review First NY yet. Never invent signer counters, fake testimonials, bill numbers, or committee chairs.
- **Label illustrative examples explicitly.** Any synthetic example in docs or style guides must be plainly labeled as a specimen.
- **Verify live official sources before shipping a fork.** Every lawmaker page, committee address, statutory loophole, and company Terms of Service citation must be checked against live `https://` primary sources and dated (`lastVerified`).
- **Time theft leads; data harvesting sharpens.** Lead policy framing with unpaid labor asymmetry (shifting screening onto applicants before human review) backed by verbatim ToS clauses. Avoid brittle absolutes like *"zero human minutes"*, *"dump 100%"*, or *"every single applicant"*.

---

## 3. Complete Repository Map

```text
/
├── README.md                                 # Slim visual front door routing readers to docs/ and AGENTS.md
├── AGENTS.md                                 # Auto-loaded concise AI contract & read order
├── SECURITY.md                               # Responsible disclosure & supporter-privacy policy
├── LICENSE                                   # Dual MIT (code) / CC0 1.0 (policy text) + domain boundary
├── firebase.json                             # Generated: Firebase Hosting (`public/`), security headers, `firebase/` rules paths, emulator ports
│
├── public/                                   # Deployable web root (served directly as static files; NO bundler)
│   ├── index.html                            # Visitor hub (laborethics.org/): campaigns + "find your state" ZIP lookup
│   ├── hub.js                                # Hub-only ESM: ZIP -> state -> chapter routing (no network beyond ./chapters.json)
│   ├── chapters.js                           # Pure ESM: ZIP-prefix state table, checkChapterRegistry(), URL allow-list
│   ├── chapters.json                         # Registry of verified state chapters and their campaign URLs (docs/CHAPTERS.md)
│   ├── coverage.js                           # Pure ESM: forkable subdivision coverage validator & status helpers
│   ├── coverage.json                         # Public PII-free coverage pack (status + lead counts only; optional tile grid)
│   ├── volunteer.js                          # Volunteer signup & coverage board controller (firebase / static / external modes)
│   ├── volunteer/
│   │   └── index.html                        # Forkable volunteer signup & state coverage board (/volunteer/)
│   ├── drafts/
│   │   └── index.html                        # Draft proposals open for volunteer research (/drafts/)
│   ├── platform/
│   │   └── index.html                        # Organizer page (/platform/): building blocks, state chapters vs. forks
│   ├── styles.css                            # Shared stylesheet & all CSS custom properties
│   ├── fonts.css                             # @font-face rules for self-hosted WOFF2 fonts
│   ├── fonts/                                # barlow-condensed-{0,1}, public-sans-{0,normal-0..2}, jetbrains-mono-{0,1}
│   ├── app.js                                # Client engine: static/firebase modes, validation, lookup, geolocation, composer UI
│   ├── region.js                             # Pure ESM region-pack validator (`checkPack`) & lookup helpers
│   ├── district-locate.js                    # Pure ESM client-side point-in-polygon district matcher
│   ├── email-composer.js                     # Pure ESM multi-provider email composer & recipient readiness model
│   ├── campaign.js                           # Pure ESM Campaign Pack validator (`checkCampaignPack`, freshness, URL check)
│   ├── firebase-config.js                    # Optional Firebase web config + emulator toggle (unused in static mode)
│   ├── regions/
│   │   ├── us-ny.json                        # Generated NY region pack (63 Senate, 150 Assembly, 1,826 ZIPs)
│   │   └── us-ny.bounds.json                 # Generated NY legislative district polygons (lazy-loaded on click)
│   ├── ny/human-review-first/
│   │   └── index.html                        # Live NY campaign page (/ny/human-review-first)
│   └── style-guide/
│       ├── index.html                        # Visual Style Guide & interactive workbench (/style-guide/)
│       ├── style-guide.css                   # Scoped .sg-* styles inheriting ../styles.css
│       ├── style-guide.js                    # Invoker Commands handler (viewport, field states, dialog, copy)
│       ├── tokens.json                       # Single-source design tokens & WCAG AA contrast pairs
│       └── components.json                   # Machine-readable registry of shared UI components
│
├── campaigns/                                # One folder per campaign (active, draft & scoping)
│   ├── README.md                             # Campaign Pack format, lifecycle stages & decentralized sharing guide
│   ├── human-review-first/
│   │   ├── campaign.json                     # Reference CC0 data-only Campaign Pack ("status": "active")
│   │   └── RESEARCH.md                       # Primary-source research dossier for Human Review First NY
│   ├── honest-pay-ranges/
│   │   ├── campaign.json                     # First formal "status": "draft" Campaign Pack (open volunteer questions)
│   │   ├── README.md                         # Draft collaboration guide & promotion gates
│   │   └── RESEARCH.md                       # Pay-transparency statutes & wide-range/equity research dossier
│   └── ghost-jobs/
│       ├── README.md                         # Early scoping notes for 2nd NY campaign (indefinite/reposted jobs)
│       └── RESEARCH.md                       # Background research on NY S8877 / A6292A & ghost-job laws
│
├── regions/
│   └── us-ny.config.json                     # Hand-written NY input config for build_us_region.py & build_us_bounds.py
│
├── firebase/
│   ├── firestore.rules                       # Write-only public `submissions` & `volunteers` rules; admin-only read/delete
│   ├── firestore.indexes.json                # Firestore composite index definitions
│   ├── storage.rules                         # Write-only public PNG/JPEG/WebP upload rules; admin-only read/delete
│   └── storage.cors.json                     # Bucket CORS (GET from the local organizer desk only); applied with gcloud, not by firebase deploy
│
├── docs/                                     # Documentation, specs & public research
│   ├── OVERVIEW.md                           # Audience 1: Plain-English guide for workers & organizers
│   ├── DEVELOPERS.md                         # Audience 2: Architecture, local run, deploy modes, tests & discovery
│   ├── FORKING.md                            # 5-question, 5-surface fork checklist
│   ├── CHAPTERS.md                           # Hub + US state chapter architecture & phased plan
│   ├── CHAPTER_AGREEMENT.md                  # Plain-language affiliate chapter agreement & onboarding checklist
│   ├── AI_GUIDE.md                           # This file — verbose technical blueprint for AI assistants
│   ├── PRODUCT.md                            # Product truth, users, voice, evidence, confirmed absences
│   ├── DESIGN.md                             # Visual design system spec & tokens
│   ├── DESIGN_SYSTEM.md                      # Design system architecture, contribution protocol & graduation thresholds
│   ├── ROADMAP.md                            # Post-launch roadmap & status tracker (WIP)
│   ├── research/
│   │   ├── README.md                         # Verification ledger: NY verified; 49 states & DC preliminary
│   │   └── US_CHAMBERS.md                    # Unverified preliminary findings for 98 US chambers + 8 territory chambers
│   └── assets/
│       ├── banner.svg                        # Placard banner graphic embedded in README.md
│       ├── architecture.svg                  # Three-layer architecture diagram embedded in README.md
│       └── deploy-modes.svg                  # Static vs. Firebase deployment comparison embedded in docs/DEVELOPERS.md
│
├── .github/
│   ├── CODEOWNERS                            # Shared engine & per-chapter ownership rules
│   └── workflows/
│       └── verify.yml                        # Read-only PR CI: tests/run_all.mjs, hosting & token checks, and Firestore/Storage emulator rule suites
│
├── scripts/                                  # Offline Python/Node build, hosting, token-sync, claim & asset helpers
│   ├── sync_design_tokens.mjs                # Validates tokens.json + contrast pairs; syncs/verifies CSS, DESIGN.md & /style-guide/
│   ├── build_us_region.py                    # Builds public/regions/<code>.json from OpenStates + 2024 US Census
│   ├── build_us_bounds.py                    # Builds public/regions/<code>.bounds.json from 2024 Census TIGER
│   ├── build_hosting_config.mjs              # Generates/verifies single-site or multi-site firebase.json from public/chapters.json
│   ├── set_admin_claim.mjs                   # Zero-dependency Firebase Auth `admin: true` claim CLI (gcloud sign-in via --project, or a service-account key)
│   ├── build_docs_svgs.py                    # Renders docs/assets/*.svg using outlined WOFF2 brand fonts
│   └── export_icons.py                       # Renders crisp raster PNG/ICO favicons from logo geometry
│
├── tests/                                    # Automated verification suites
│   ├── run_all.mjs                           # One-command runner for all 10 Node unit/schema suites
│   ├── test_design_system.mjs                # Node 18+ tests: token parity, contrast, CSS/HTML purity, a11y, components.json
│   ├── test_region_pack.mjs                  # Node 18+ tests: hard-case fixture, refusals, HTML/rules pattern sync
│   ├── test_campaign_pack.mjs                # Node 18+ tests: Campaign Pack schema, safety refusals, freshness
│   ├── test_district_locate.mjs              # Node 18+ tests: point-in-polygon, border accuracy, ZIP mismatch guards
│   ├── test_email_composer.mjs               # Node 18+ tests: recipient readiness, presets, provider URLs, length caps
│   ├── test_chapters.mjs                     # Node 18+ tests: ZIP-prefix routing, chapter registry safety, hub link sync
│   ├── test_coverage.mjs                     # Node 18+ tests: coverage pack schema, chapter sync, waitlist/status helpers
│   ├── test_submission_packet.mjs            # Node 18+ tests: district packet rollups, PII scrubbing, 30-day erasure
│   ├── test_district_evidence.mjs            # Node 18+ tests: export reading, postal code→district join (NY + non-US), counts, CSV/HTML, CLI
│   ├── test_repo_hygiene.mjs                 # Node 18+ tests: no signer data, credentials, private notes or local paths tracked; fixtures synthetic
│   ├── test_firestore_rules.mjs              # Firebase Emulator test suite for firebase/firestore.rules
│   ├── test_storage_rules.mjs                # Firebase Emulator test suite for firebase/storage.rules
│   └── fixtures/
│       ├── hard-cases.region.json            # Synthetic multi-member/lettered/form-only test region pack
│       └── district-evidence/                # Synthetic region packs (incl. non-US QZ-NR) + example exports (marked "example": true)
│
├── tools/
│   ├── index.html                            # Local-only organizer hub, retention/custody policies & emergency pause playbook (NEVER deploy)
│   ├── browse-campaigns.html                 # Local-only organizer tool to search GitHub topics & inspect packs (NEVER deploy)
│   ├── manage-submissions.html               # Local-only organizer desk: district packets, canvas redactor & 30-day erasure (NEVER deploy)
│   ├── manage-submissions.css                # Scoped styles for tools/index.html, manage-submissions.html, and manage-volunteers.html
│   ├── manage-submissions.mjs                # Browser ES module controller for manage-submissions.html
│   ├── manage-volunteers.html                # Local-only organizer desk: volunteer triage, 12-month retention, erasure & coverage.json helper (NEVER deploy)
│   ├── manage-volunteers.mjs                 # Browser ES module controller for manage-volunteers.html
│   ├── submission-packet.mjs                 # Pure ESM packet rollup, PII scrubber & erasure helper
│   └── district-evidence/                    # Local-only, region-generic Node CLI: admin export → per-district briefing summary (NEVER deploy)
│       ├── evidence.mjs                      # Pure ESM: read exports, join postal codes to districts via any region pack, count
│       ├── render.mjs                        # Pure ESM: districts/postal-code CSV + print-styled HTML (no script, no inline styles)
│       ├── build.mjs                         # CLI: export file → .local/briefings/<date>/ HTML + CSVs + fonts/stylesheet
│       ├── firestore-export.mjs              # Firestore REST reader (injected fetch) + PII-minimizing export writer
│       ├── fetch-firestore.mjs               # CLI: live Firestore (admin token or gcloud) → .local/exports/*.json
│       └── district-evidence.css             # Placard print stylesheet copied next to each summary
│
└── .local/                                   # Gitignored private working files: notes, handoffs, exports, briefings (NEVER commit; AGENTS.md section 3)
```

---

## 4. Runtime Architecture & Client Engine (`public/`)

### Zero-Bundler Rule

There is no `package.json` build step, no TypeScript compiler, no React/Vue/Svelte, and no CSS preprocessor. Every file in `public/` runs natively in modern browsers using ES modules (`<script type="module">`) and relative paths. Never introduce a bundler, npm runtime dependency inside `public/`, external Google Fonts link, or analytics/telemetry script.

### Campaign Page `<meta>` Tag Contract

Every campaign HTML page (modeled on [`../public/ny/human-review-first/index.html`](../public/ny/human-review-first/index.html)) controls `public/app.js` through `<meta>` tags in `<head>`:

| `<meta name="...">` | Required? | Values / Format | Behavior in `public/app.js` & `tests/test_region_pack.mjs` |
|---|---|---|---|
| `region-pack` | **Yes (campaign pages)** | Relative or root-relative path inside `public/`, e.g. `../../regions/us-ny.json` | Fetched on load (same-origin enforced via `url.origin !== location.origin`), validated by `checkPack()`. **Never add this tag to non-campaign pages** like `/style-guide/` or `public/index.html`, because `test_region_pack.mjs` treats any HTML file declaring `region-pack` as a campaign petition page. |
| `intake-mode` | **Recommended** (defaults to `"firebase"` if omitted) | `"static"` or `"firebase"` | `"static"` disables all Firebase logic and hides `#petition-form`; `"firebase"` enables private signature/screenshot intake. |
| `region` | **Required in `firebase` mode** | ISO 3166-2 code matching `pack.region.code`, e.g. `US-NY` | Checked against `pack.region.code` (refuses pack on mismatch), validated against `REGION_CODE_REGEX = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/`, and checked against `firestore.rules` & `storage.rules` by `test_region_pack.mjs`. |
| `campaign` | **Required in `firebase` mode** | Slug matching `/^[a-z][a-z0-9-]{0,31}$/`, e.g. `video-gates` | Sent on every Firestore document and Storage path; must be allowlisted in `firestore.rules` and `storage.rules`. |
| `external-petition-url` | Optional (`static` mode only) | `https://...` URL | If present and `safeHttpsUrl()` passes, reveals `#external-petition-wrap` inside `#static-action-panel` linking to an external petition (Action Network, Coworker.org, etc.). |
| `hub-url` | Optional (defaults to `https://laborethics.org/`) | Same-site relative path (Phase 1 NY: `../../`) or an `https://` URL on `laborethics.org` / `*.laborethics.org` | When a visitor types a ZIP code outside the page's region, `renderZipStatus()` names the likely state (via `placeForPostalCode()` in `public/chapters.js`) and links to `<hub>?zip=<zip>#find-your-state`; also upgrades `a[data-hub-link]` links via `resolveHubLinkHref()`. Any other origin is ignored. Independent forks should point this at their own hub or remove it. |
| `firebase-config` | Optional (`firebase` mode only) | Same-origin `.js` or `.mjs` path without query or hash, e.g. `./firebase-config.js` | Resolved by `resolveFirebaseConfigSpec()` in `public/chapters.js`. When set, disables `/__/firebase/init.json` fallback so affiliated chapters hosted centrally write only to their own Firebase project. Must resolve inside `public/` and export `FIREBASE_CONFIG` (`tests/test_region_pack.mjs`). |

### How `public/app.js` Works

1. **Mode branching (`static` vs. `firebase`):**
   - In **`static` mode**, `app.js` never calls `getBackend()`, never imports `firebase-config.js`, never fetches `/__/firebase/init.json`, and never loads `gstatic.com` Firebase SDKs. It hides `#petition-header-firebase`, `#petition-form`, `.privacy-ledger`, and reveals `#static-action-panel` + `.static-privacy-note`.
   - In **`firebase` mode**, `resolveFirebaseBackend()` resolves `<meta name="firebase-config">` (via `resolveFirebaseConfigSpec()` in `public/chapters.js`) or defaults to `./firebase-config.js`; only when `<meta name="firebase-config">` is absent and `FIREBASE_CONFIG.projectId` is empty on HTTP(S) does it fetch `/__/firebase/init.json` (provided automatically by Firebase Hosting). If neither yields a `projectId`:
     - On local dev hosts (`isLocalDevHost()` — `file:`, `localhost`, `127.0.0.1`, `[::1]`, `.localhost`, `.test`, or private RFC1918 LAN IPs), it falls back to `{ mode: 'local' }` storing entries in `localStorage` (`LOCAL_STORAGE_KEY`) with a JSON export button so developers can preview without cloud credentials.
     - On any public host, it throws so missing config surfaces as a real submission error (`{ mode: 'unavailable' }`) rather than silently faking a saved signature.
   - If `USE_FIREBASE_EMULATORS = true` in `public/firebase-config.js`, `app.js` connects to Firestore on `127.0.0.1:8080` and Storage on `127.0.0.1:9199`. `tools/manage-submissions.mjs` also uses Auth on `127.0.0.1:9099`. The `emulators` block of `firebase.json` (emitted by `scripts/build_hosting_config.mjs`) pins the same ports, and `tests/test_chapters.mjs` fails if they drift. Emulator traffic is blocked by the production CSP, so rehearse from the plain `python3 -m http.server` preview, not the Hosting emulator.

2. **Postal code handling & 5-digit limitation:**
   - Constants at top of `public/app.js`: `POSTAL_CODE_DIGITS = 5` and `applyZipAcrossPage()` strips non-digits (`rawZip.replace(/[^\d]/g, '').slice(0, POSTAL_CODE_DIGITS)`).
   - **Important for non-US forks:** Any country with alphanumeric or non-5-digit postcodes (UK, Canada, etc.) requires updating `POSTAL_CODE_DIGITS`, `applyZipAcrossPage()`, `inputmode`, `maxlength`, and `pattern` in HTML + `firestore.rules`.

3. **Accessible deferred validation (`setupAccessibleValidation`):**
   - Forms use `novalidate` with CSS `:user-invalid` (plus `.user-invalid-fallback` for older engines) synced to `aria-invalid`, dynamic `aria-describedby` pointing to `[data-error]` elements, and a polite ARIA live announcer. Never show red error states before the user interacts with a field.

4. **Email & `mailto:` construction:**
   - District lawmakers returned by `region.officesFor(code)` are rendered into `#albany-contacts` (or your fork's contact section). If a chamber/office has `contactFormUrl` and no email, `app.js` directs the visitor to that official web form. If no district office email is found, `FALLBACK_RECIPIENT_SELECTOR` (`#statewide-offices a[data-fallback-recipient][href^="mailto:"]`) supplies fallback recipients.
   - `SAFE_MAILTO_LENGTH = 1900`: Windows truncates `mailto:` URLs past ~2,000 characters. When `isWindows()` is true and the generated `mailto:` URL exceeds `1900` chars, `app.js` replaces the URL body with `PASTE_PLACEHOLDER` and copies the full email body to the clipboard on click. **Preserve `SAFE_MAILTO_LENGTH = 1900`.**

5. **Screenshot uploads & follow-up evidence (`firebase` mode):**
   - `MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024` (8 MB), `ALLOWED_MIME_TYPES = Set(['image/png', 'image/jpeg', 'image/webp'])`.
   - When a signer clicks *"Add Another Screenshot"* (`#file-another-btn`), `payload.followUpOf` is set to `firstSubmissionId` so organizers can tell unique constituent signatures (documents *without* `followUpOf`) apart from follow-up screenshot uploads.
   - Hidden `#website-hp` honeypot input silently short-circuits bot fills without touching Firestore.

---

## 5. Data Schemas & Security Model

### A. Region Pack (`schemaVersion: 3` in `public/region.js`)

Validated by `checkPack(pack)` in `public/region.js` and tested by `tests/test_region_pack.mjs` (49 checks including `tests/fixtures/hard-cases.region.json`).

Key schema structure:

```json
{
  "schemaVersion": 3,
  "region": {
    "code": "US-NY",
    "country": "US",
    "name": "New York",
    "longName": "New York State",
    "abbr": "NY"
  },
  "postal": {
    "name": "ZIP",
    "pattern": "^(06390|1[0-4][0-9]{3})$",
    "unlistedReason": "Optional explanation when a valid code is absent from postalCodes",
    "localities": [
      { "prefixes": ["100", "101", "102"], "name": "Manhattan, NY" }
    ]
  },
  "chambers": [
    {
      "key": "senate",
      "name": "NY Senate",
      "shortName": "Senate",
      "memberTitle": "Senator",
      "memberLongTitle": "State Senator",
      "memberTitlePlural": "Senators",
      "lookupUrl": "https://...",
      "notice": "Optional redistricting/stale-data warning shown with results",
      "offices": {
        "25": {
          "name": "Optional override for 'District 25'",
          "seats": 1,
          "officeUrl": "https://...",
          "email": "optional-seat-level-email@example.gov",
          "contactFormUrl": "https://optional-form-only-url",
          "holders": [
            {
              "name": "Full Name",
              "party": "D",
              "email": "member@example.gov",
              "profileUrl": "https://...",
              "contactFormUrl": "https://...",
              "capitolPhone": "518-555-0100",
              "districtPhone": "718-555-0100"
            }
          ]
        }
      }
    }
  ],
  "postalCodes": {
    "10006": {
      "senate": ["27"],
      "assembly": ["61"]
    }
  }
}
```

**Design nuances built into `region.js`:**
- **The office (seat) is the primary record; `holders` is a list.** Supports vacant seats (`holders: []`), multi-member districts (`seats > 1` with multiple holders), lettered/named seats (custom `office.name`), and unicameral or multi-chamber legislatures (`chambers` is an ordered array).
- **Email resolution precedence:** `officeEmails(office)` returns `[office.email]` if the seat owns a persistent address; otherwise it collects every holder's `email`. `officeContactForm(office)` picks the first safe `https://` `contactFormUrl` on the office or its holders.
- **Security & prototype safety:** `region.js` uses `Object.prototype.hasOwnProperty.call` (`has()`) everywhere so strings like `constructor` or `__proto__` never match `postalCodes`, and `safeHttpsUrl()` rejects anything not starting with `https://`.

**Building a US State Pack:**
1. Copy `regions/us-ny.config.json` to `regions/us-<abbr>.config.json` and update every value (`openStatesSlug`, `censusFips`, `postal.pattern`, `localities`, `chambers`).
2. Run:
   ```bash
   python3 scripts/build_us_region.py regions/us-<abbr>.config.json
   ```
   This fetches `https://data.openstates.org/people/current/{slug}.csv` and `https://www2.census.gov/geo/docs/maps-data/data/rel2020/cd-sld/tab20_{layer}202420_zcta520_st{fips}.txt` (keeping districts covering ≥ `MIN_LAND_SHARE = 0.05` of a ZCTA's land).
3. Read every warning printed by the script, check [`./research/README.md`](./research/README.md) for known state quirks, and verify official chamber websites manually.

**Mandatory 3-Way Postal Pattern Sync:**
The exact regex string in `postal.pattern` (e.g. `^(06390|1[0-4][0-9]{3})$`) **must match verbatim** in:
1. `public/regions/<code>.json` -> `postal.pattern`
2. Campaign HTML `<input id="zip-code" pattern="...">` and `<input id="static-zip-code" pattern="...">`
3. `firebase/firestore.rules` -> `isValidPostalCode(region, code)` (if `firebase` mode is active)

`node tests/test_region_pack.mjs` automatically fails if any of those three disagree.

### B. Campaign Pack (`schemaVersion: 1` in `public/campaign.js`)

Validated by `checkCampaignPack(pack)` in `public/campaign.js` and tested by `tests/test_campaign_pack.mjs`.

- Lives at `campaigns/<slug>/campaign.json` (where `slug` matches `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` and equals the folder name).
- **Required fields:** `schemaVersion` (`1`), `slug`, `title`, `headline`, `summary`, `license` (recommended `CC0-1.0`), `lastVerified` (`YYYY-MM-DD`), `proposals` (`[{ title, body }]`), `evidence` (`[{ entity, subtitle?, requirement, finePrint, sources: [{ label, url, readDate? }] }]`), `letter` (`{ subject, body }`).
- **Optional fields:** `status` (`"draft"` or `"active"`, defaults to `"active"`), `draft` (allowed only when `status === "draft"`; `{ stage?, targetScope?, openQuestions?, promotionChecklist? }`), `recommendedMode` (`"static"` or `"firebase"`), `topics` (lowercase hyphenated tags), `companyOptions` (`[{ value, label }]` matching `/^[a-z0-9][a-z0-9_-]{0,48}$/`, unique values).
- **Safety rules enforced by `campaign.js`:**
  - `UNSAFE_MARKUP = /<\s*\/?\s*[a-z][^>]*>|javascript\s*:/i` rejects any HTML tags or `javascript:` strings anywhere in the JSON.
  - Every `evidence` item must include at least one `https://` primary source URL (`safeHttpsUrl()`).
  - `campaignFreshness()` flags any pack whose `lastVerified` is missing, invalid, or older than `RECOMMENDED_MAX_AGE_DAYS = 180`.
- **Note on campaign pages today:** Currently `public/ny/human-review-first/index.html` renders static HTML copy directly in the page (for instant SSR-like load and zero layout shift) while `campaigns/human-review-first/campaign.json` carries the portable, region-neutral pack for forks and `tools/browse-campaigns.html` inspection. When adapting copy in a fork, keep the page copy and `campaign.json` consistent.

### C. Firebase Security Rules (`firebase/firestore.rules` & `firebase/storage.rules`)

If a fork uses `intake-mode="firebase"`, both rules files work together as a strict **write-only intake funnel**:

- **Public permissions:** `allow create` only, subject to full schema validation. `allow read, update, delete` are **denied** to public users (`read` and `delete` require `request.auth != null && ('admin' in request.auth.token) && request.auth.token.admin == true`; `update` is `if false`).
- **Firestore `submissions/{submissionId}` fields (`firestore.rules`):**
  - Required: `region` (in `isValidRegion()`), `campaign` (in `isValidCampaign()`), `zipCode` (matches `isValidPostalCode(region, code)`), `signerName` (string, `<= 120` chars, trimmed `>= 2`), `createdAt` (`== request.time`).
  - Optional: `signerEmail` (`0..160` chars, empty or `EMAIL_REGEX`), `company` (allowlisted enum `'mercor'`, `'alignerr'`, `'outlier_scale'`, `'micro1'`, `'hirevue_corporate'`, `'other'`, or `''`), `companyOther` (`0..120` chars; non-empty only when `company` is `'other'` or `'hirevue_corporate'`), `note` (`0..2000` chars), `screenshotPath` (`evidence/{region}/{campaign}/{file}` matching `^[A-Za-z0-9_-]{8,64}\.(png|jpg|jpeg|webp)$`), `followUpOf` (`20`-char doc ID).
  - **Warning:** If your fork changes `<select id="company">` options in HTML, update the `company` enum check in `firebase/firestore.rules` and `tests/test_firestore_rules.mjs`.
- **Storage `evidence/{region}/{campaign}/{fileName}` (`firebase/storage.rules`):**
  - `allow create: if resource == null` (blocks overwriting existing files), region in `isAcceptedRegion(region)`, campaign in `isAcceptedCampaign(campaign)`, `0 < size <= 8 MB`, and `isMatchingSafeImage(fileName, contentType)` enforcing exact extension-to-MIME parity (`png`, `jpg`/`jpeg`, `webp`).
- **Keep regions & campaigns synced:** `isValidRegion()` / `isValidCampaign()` in `firebase/firestore.rules` must match `isAcceptedRegion()` / `isAcceptedCampaign()` in `firebase/storage.rules` (enforced by `tests/test_region_pack.mjs`).
- **What the repo cannot deploy:** the Blaze plan, the Firestore database and Storage bucket (and their permanent locations), the web app registration, Authentication providers and users, the `admin` claim, and the bucket CORS policy in `firebase/storage.cors.json` are all manual. [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md) is the ordered runbook. Send a fork owner there instead of improvising console steps, and never tell them Firebase mode runs on the free Spark plan (Cloud Storage requires Blaze).

### D. District Evidence Summaries (`tools/district-evidence/`, local only)

Organizers read submissions with their own admin access and turn them into a per-district summary for briefings with legislative staff. The tool is **region-generic**: every place fact comes from the region pack, and New York is only its first use case. Full steps are in [`DEVELOPERS.md` §5](./DEVELOPERS.md#5-district-evidence-summaries-for-lawmaker-briefings-local-only). In short:

```bash
node tools/district-evidence/fetch-firestore.mjs --project <YOUR_PROJECT_ID>   # or use a local-mode export
node tools/district-evidence/build.mjs .local/exports/firestore-submissions-<YOUR_PROJECT_ID>-<date>.json [--region <code>] [--campaign <code>]
```

- **Region-generic contract:** `evidence.mjs` reads chambers, office ids, seat names (`office.name`, else "District <id>", as in `public/region.js`), `postal.name`, `postal.pattern`, and `postalCodes` from the pack it is given. It filters submissions by their `region` and `campaign` fields. Never hardcode a region, chamber count, seat numbering, or postal code shape in the tool. The submission field `zipCode` is read as a generic postal code and matched as written, then ignoring case and spaces. `tests/test_district_evidence.mjs` runs a New York fixture and a synthetic non-US region (`QZ-NR`: one chamber, named multi-member seats, alphanumeric postcodes).
- **Counting contract:** signatures are submissions without `followUpOf`, and follow-ups are extra evidence only. A postal code that `postalCodes` lists in several districts of a chamber counts as "may be in" each one, in the pack's order, and is never forced into a single district. Unlisted codes are counted but not placed. Rows are offices (districts), not people. Holders on file are shown as secondary detail.
- **Privacy:** nothing the tool writes holds signer names, email addresses, or note text. The fetched export keeps only salted one-way keys (for flagging repeats) and a `hasNote` flag. Outputs go to gitignored `.local/` folders, and `.gitignore` also covers `firestore-submissions-*.json`, `laborethics-*-petition-*.json`, and `district-evidence-*.{html,csv}`. Never move the tool into `public/`, and never commit exports.
- **Campaign page is the source:** `build.mjs` matches the counted `region`/`campaign` to the page under `public/` with the same `<meta>` tags, then reads its region pack, `<title>`, and `#company` options from it. If you change the company list, the summary labels follow automatically. Without a page, it falls back to `public/regions/<code>.json` or `--region-pack`.
- **Committees:** region packs (schema v3) do not identify committees, so the tool shows committee details only when the organizer supplies them, by pinning offices with `--office "<chamber>:<office id>=<label>"`. Do not hardcode chairs in the tool. If a future pack schema adds committees, read them from the pack.
- **Examples:** fixtures under `tests/fixtures/district-evidence/` are synthetic and carry `"example": true`. The summary then shows an "Example data" banner and appends `-EXAMPLE` to file names. Never present fixture counts as real.

---

## 6. Design System & Editorial Voice Contract

See [`DESIGN.md`](./DESIGN.md), [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md), [`../public/style-guide/tokens.json`](../public/style-guide/tokens.json), [`../public/style-guide/components.json`](../public/style-guide/components.json), and [`../public/style-guide/index.html`](../public/style-guide/index.html) for full visual tokens, component contracts, and live specimens. Summary of non-negotiable UI rules:

- **Single-Source Tokens & Component Registry:** All visual tokens originate in `public/style-guide/tokens.json` (synced to CSS with `node scripts/sync_design_tokens.mjs --write` and checked via `--check`). Consult `public/style-guide/components.json` before authoring new UI markup; state chapters compose shared classes only (zero chapter-local `.css` files); and `tests/test_design_system.mjs` automatically enforces token parity, WCAG AA contrast, CSS purity, HTML accessibility, and registry alignment.

- **Visual North Star ("The Inverted Labor Compliance Placard"):** Saturated safety-yellow poster upper field (`#F4C430`, shade `#E3B321`) paired with crisp white (`#FFFFFF`) and cool municipal slate (`#EDF2F7` / `#DCE4EE`), press-black ink (`#11161F`), and civic slate blue (`#184A66`, hover `#0F354B`, wash `#E7F0F5`). Status colors: `--alert-red` (`#B42318` / `#FEF3F2`) and `--valid-green` (`#146C3B` / `#ECFDF3`).
- **Hard Bans:**
  - **Zero warm cream or beige** anywhere in the palette.
  - **Zero rounded corners** (`border-radius: 0` on everything).
  - **Zero stacked eyebrows or kickers** above headings (*Self-Standing Heading Rule*).
  - **Zero gradient text, pill buttons, or zero-blur offset drop shadows.** Shadows appear only on `.petition-panel` (`--shadow-sheet`).
  - **Strict monospace discipline** (*Honest Monospace Rule*): `JetBrains Mono` is only for postal codes, numeric counters, plain-text email boxes, and code/tokens—never decorative subtitles.
- **Named Contrast & Focus Rules:**
  - *Tinted-On-Yellow Rule:* Secondary copy on `#F4C430` always uses `--ink-on-yellow-sub` (`#1E2736`), never mid-gray.
  - *Dark-Bar Focus Rule:* Controls inside `.masthead` or `.site-footer` (`#11161F`) switch `:focus-visible` to `3px solid var(--notice-yellow)`.
- **Chrome Contracts (`.masthead` & `.site-footer`):**
  - Use `.masthead--platform` (white-outlined CTA + optional `.masthead-role` condensed uppercase descriptor behind a `1.5px` slate rule, keeping umbrella hub/platform chrome generic to worker rights rather than any single campaign) for hubs/docs/tools, and `.masthead--campaign` (solid `--notice-yellow` action CTA + `BRAND / CAMPAIGN` breadcrumb) for live campaign pages.
  - Mark any campaign header anchor link that matches the static-mode CTA (`Email Lawmakers`) with `data-hide-in-static` so `public/app.js` hides it when `#masthead-cta` flips in `static` mode.
  - Keep the full-viewport flex shell (`body { min-height: 100dvh; display: flex; flex-direction: column }`, `main > section:last-of-type { flex-grow: 1 }`, `.site-footer { margin-block-start: auto }`) so footers pin to the bottom on tall screens.
  - Use the static 2-column `.site-footer` component with an explicit variant class (`.site-footer--hub`, `.site-footer--platform`, `.site-footer--campaign`, or `.site-footer--tool`) and named brand slots: `.footer-brand-head` (root wordmark on Hub; `.masthead-role` on Platform; `BRAND / SUB` breadcrumb on Campaign/Tool), `.footer-headline` (plain primary line in white), optional `.footer-note` (muted disclaimer/repo note), and 2-column `.footer-groups`. Keep `data-hub-link` on campaign footer links back to the hub/platform; omit personal or founder email links and route platform/open-source communication to GitHub.
- **Editorial Voice:** Plainspoken, grounded, concrete, zero corporate HR or startup marketing buzzwords, zero courtroom theatrics (`docket`, `clerk stamp`, `ambush`), and low-friction form UX (require only postal code and name; explain optional screenshots persuasively without forcing them).

---

## 7. Step-by-Step Build & Adaptation Playbooks

### Playbook A: Guide a Human Through Forking for Another US State

1. **Ask the 5 setup questions** (from [`FORKING.md`](./FORKING.md)):
   1. Target jurisdiction (which state)?
   2. Campaign Pack (`campaigns/human-review-first/campaign.json`, community pack, or new pack)?
   3. Backend mode (`static` recommended default vs. `firebase`)?
   4. Optional external petition URL (for `static` mode)?
   5. Brand name, domain, repository URL, and contact/privacy email?
2. **Check `docs/research/README.md` and `docs/research/US_CHAMBERS.md`** for that state's chamber quirks, then verify official legislature websites live before building.
3. **Create region config & build pack:**
   - Copy `regions/us-ny.config.json` -> `regions/us-<xx>.config.json`.
   - Run `python3 scripts/build_us_region.py regions/us-<xx>.config.json`.
   - Check warnings for district mismatches or unlisted ZIPs.
4. **Create/update the campaign page:**
   - Copy `public/ny/human-review-first/index.html` to `public/<xx>/<slug>/index.html` (adjusting relative `../../` asset paths if depth changes).
   - Set `<meta name="region-pack">`, `<meta name="intake-mode">`, `<meta name="region">`, `<meta name="campaign">`, and matching `pattern="..."` on `#zip-code` / `#static-zip-code`.
   - Replace NY copy, local law loopholes, `#statewide-offices`, `#constituent-template`, privacy notice, and organizer attribution.
5. **If `firebase` mode:** Update `firebase/firestore.rules` (`isValidRegion`, `isValidCampaign`, `isValidPostalCode`, and `company` enum if changed), `firebase/storage.rules` (`isAcceptedRegion`, `isAcceptedCampaign`), `tests/test_firestore_rules.mjs`, `tests/test_storage_rules.mjs`, and `public/firebase-config.js` (if not deploying on Firebase Hosting). If `static` mode, you may delete `firebase.json`, `firebase/`, and `public/firebase-config.js`.
6. **Scrub NY branding** across `public/index.html`, `public/platform/index.html`, `public/volunteer/index.html`, `public/coverage.json`, and the campaign HTML (`laborethics.org`, `Labor Ethics`, `@laborethics.org`, and any `.launch-placeholder` elements). The brand also lives outside the pages: `public/hub.js` (visitor-facing sentences), `public/chapters.js` (`ALLOWED_HOST` and `DEFAULT_HUB_ORIGIN`), `scripts/build_hosting_config.mjs` (chapter host names), `tools/*.html` (titles, placeholder and privacy addresses), `SECURITY.md`, and `.github/CODEOWNERS` (every rule names the upstream reviewer). Use the whole-repository `grep` from the `FORKING.md` checklist, and change `ALLOWED_HOST` and `DEFAULT_HUB_ORIGIN` in `public/chapters.js`, or out-of-region visitors are still linked to `laborethics.org`. For an independent fork, also replace `public/chapters.json` with your own registry (or delete `chapters.json`, `chapters.js`, `hub.js`, and the `<meta name="hub-url">` tag). **Exception:** an affiliated Labor Ethics chapter keeps the brand; follow [`CHAPTERS.md`](./CHAPTERS.md) instead of this step.
7. **Run all verification checks** (Section 9) before handing back.

### Playbook B: Author a New Portable Campaign Pack

1. Create `campaigns/<slug>/campaign.json` matching `schemaVersion: 1` (use [`../campaigns/human-review-first/campaign.json`](../campaigns/human-review-first/campaign.json) as reference).
2. Ensure every named company or policy row has at least one verified `https://` primary source URL, zero HTML tags or `javascript:` links, and today's `lastVerified` ISO date.
3. Run `node tests/test_campaign_pack.mjs` and inspect it visually in `tools/browse-campaigns.html` (opened locally via `file://`).

### Playbook C: Adapt for Another Country (Non-US)

- `scripts/build_us_region.py` only supports US states (OpenStates + US Census). For Canada, UK, EU, etc., write a country-specific builder or script that outputs the exact `schemaVersion: 3` JSON format checked by `checkPack()` in `public/region.js`.
- If the country uses alphanumeric or non-5-digit postcodes (e.g. `SW1A 1AA`, `M5V 2T6`), update `POSTAL_CODE_DIGITS` and `applyZipAcrossPage()` in `public/app.js`, plus `inputmode`, `maxlength`, and `pattern` on `#zip-code` / `#static-zip-code` (and `firestore.rules` if using Firebase).

### Playbook D: Add a Non-Campaign Page Under `public/`

- Link `../fonts.css` and `../styles.css` (relative to page depth) and add page-specific styles in a scoped stylesheet.
- **Do not** add `<meta name="region-pack">` to non-campaign pages.
- **Do not** include literal `launch-placeholder` strings in shipped non-campaign HTML so pre-launch `grep -rn "launch-placeholder" public/ --include="*.html"` checks remain clean.

---

## 8. Known Gaps & Engineering Work Still to Revisit (WIP)

None of these is built. Do not describe any of them to a user as available. They are open engineering items tracked across the repo:

1. **Guided Fork / Brand-Scrub Automation:** Currently forking requires manual edits across the 5 surfaces in `docs/FORKING.md`. A CLI scaffold/scrub script is planned.
2. **US State Builder Edge Cases ([`./research/README.md`](./research/README.md)):**
   - At-large seats alongside district seats (DC, Puerto Rico, Guam, US Virgin Islands).
   - Mixed-seat districts within one chamber (MD, ND, SD, VT — `build_us_region.py` assumes one seat count per chamber).
   - Floterial districts where a resident falls in two districts of the same chamber (NH).
   - OpenStates-vs-Census district naming mismatches (MA, VT, NH House, DC, ID House).
   - States that redrew legislative districts after the 2024 Census ZCTA files (AL Senate, MI Senate, MS, ND, WA).
   - Form-only chambers where OpenStates still lists stale/unmonitored emails (CA, NJ, SC, TX, WA).
3. **Non-US Research & Alphanumeric Postcodes:** `docs/research/WORLD_CHAMBERS.md` has not been researched yet, and `public/app.js` still hardcodes 5-digit numeric postal cleaning (`POSTAL_CODE_DIGITS = 5`).
4. **Additional Starter Campaign Packs:** [`../campaigns/honest-pay-ranges/`](../campaigns/honest-pay-ranges/README.md) is the first formal `"status": "draft"` pack open for volunteer collaboration across states without pay-range posting laws; [`../campaigns/ghost-jobs/`](../campaigns/ghost-jobs/README.md) holds earlier scoping and preliminary statutory research on indefinite/reposted job listings, not yet turned into a `campaigns/<slug>/campaign.json` pack.
5. **Hosted Documentation Hub:** Expanding repo docs into a browsable GitHub Pages docs site alongside `/style-guide/`.
6. **Screenshot Packets & Redaction:** `tools/district-evidence/` CLI counts screenshots per district without downloading images; interactive `<canvas>` screenshot download and black-bar redaction live in `tools/manage-submissions.html` (which requires applying `firebase/storage.cors.json` to the bucket).
7. **No App Check or rate limiting on the public intake:** the rules validate shape, not volume. A script can file many valid-looking signatures or 8 MB uploads, and Firestore and Storage have no spending cap. App Check (reCAPTCHA Enterprise) would need reCAPTCHA hosts added to the CSP in `scripts/build_hosting_config.mjs`, a privacy-notice change, and a debug token for the organizer desk, so it is an open maintainer decision. See "Abuse and Cost" in [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md).
8. **Scheduled data deletion is manual:** the privacy notice's fixed deletion date and 30-day erasure are organizer tasks (desk erasure tool, then `firestore:delete` and `gcloud storage rm`). Nothing in the repo enforces the date.
9. **Pinned Firebase JS SDK:** `public/app.js`, `public/volunteer.js`, `tools/manage-submissions.mjs`, and `tools/manage-volunteers.mjs` import `firebasejs/11.1.0` from `gstatic.com`. Upgrading means changing all four files together and re-running the emulator rehearsal.

---

## 9. Mandatory Verification Checklist

Run these commands from the repo root after any edit:

```bash
# 1. All 9 pure-Node verification suites (region, campaign, district locate, email composer, chapters, submission packet, district evidence, design system, repo hygiene)
node tests/run_all.mjs

# 2. Confirm CSS, docs/DESIGN.md, and /style-guide/ match public/style-guide/tokens.json
node scripts/sync_design_tokens.mjs --check

# 3. Confirm firebase.json matches public/chapters.json
node scripts/build_hosting_config.mjs --check

# 4. Confirm no placeholder markers remain in public HTML
grep -rn "launch-placeholder" public/ --include="*.html"
```

If editing an **independent fork**, also verify NY branding is scrubbed:

```bash
grep -rniE "labor ?ethics" . --exclude-dir=.git --exclude-dir=.local --exclude-dir=node_modules
```

If **`intake-mode="firebase"`** is active and `firebase/firestore.rules` or `firebase/storage.rules` changed, run both local Firebase emulator suites (requires Node 20+, JDK 21+, and Firebase CLI):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```

Finally, preview locally (`python3 -m http.server 5050 --bind 127.0.0.1 -d public`) and inspect both desktop (`1440px`) and mobile (`360px`–`390px`) in a real browser—checking font loading, zero horizontal overflow, valid/out-of-region/split-district postal lookup, and in `static` mode confirming zero network requests to `firebase-config.js`, `/__/firebase/init.json`, or `gstatic.com`.
