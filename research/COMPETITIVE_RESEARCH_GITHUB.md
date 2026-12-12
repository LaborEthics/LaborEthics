# Competitive Research: Open-Source Civic & Advocacy Platforms on GitHub

**Date:** December 12, 2026  
**Scope:** Survey of comparable GitHub repositories across lightweight advocacy sites, full-stack civic platforms, legislative data/delivery infrastructure, and hiring-fairness / ghost-job tooling. Eight high-signal repositories were shallow-cloned (`--depth 1`) locally for source inspection.

This document records verified observations from live GitHub metadata and cloned source files so `laborethics.org` can identify market white space, respect license boundaries, and borrow proven patterns cleanly.

---

## 1. GitHub Landscape Overview (Four Tiers)

### Tier 1: Lightweight & Forkable Advocacy / Petition Peers

| Repository | Stars / Forks | Stack & Last Push | Primary Focus |
|---|---|---|---|
| [`defund12/defund12.org`](https://github.com/defund12/defund12.org) | 179 ★ / 75 forks | TypeScript + Gatsby static site; last pushed Jan 2023 | Shareable, per-city `mailto:` advocacy links with PR-contributed Markdown templates. |
| [`5calls/5calls`](https://github.com/5calls/5calls) (+ `ios`, `android`) | 24 ★ (web) / 169 ★ (iOS) | Hugo static shell + React islands + Go API; last pushed Nov 2026 | ZIP/address-to-representative lookup paired with issue call scripts and outcome tracking. |
| [`Alioun/open-letter`](https://github.com/Alioun/open-letter) | 4 ★ / 1 fork | Bun JS + SQLCipher (encrypted SQLite); last pushed Dec 2026 | Self-hosted single-campaign petition and open-letter engine with email verification and newsletters. |
| [`fightforthefuture/battleforthenet`](https://github.com/fightforthefuture/battleforthenet) | 345 ★ / 38 forks | Nuxt/Vue static frontend + external APIs; last pushed Jun 2022 *(archived)* | Single-issue mass campaign landing page with embeddable widgets and A/B experiments. |
| [`mysociety/writetothem`](https://github.com/mysociety/writetothem) | 60 ★ / 11 forks | PHP + Perl + Postgres + MapIt; last pushed Nov 2026 | UK postcode-to-representative writing service across local, devolved, and national tiers. |
| [`peal333/advocacy-appeal-kit`](https://github.com/peal333/advocacy-appeal-kit) | 1 ★ / 0 forks | Vanilla JS + JSON Schema + browser ZIP exporter; last pushed Oct 2026 | Dual-path (AI prompt + visual `editor.html`) portable static appeal site generator. |

### Tier 2: Heavyweight Open-Source Civic & Democracy Platforms

These projects target institutional governments or large movement networks rather than `$0/mo` solo-organizer forks:

- **[`decidim/decidim`](https://github.com/decidim/decidim)** (1,866 ★ / 496 forks, Ruby on Rails, AGPL-3.0, active Dec 2026) — Institutional participatory-democracy framework (originally built for Barcelona) for municipal consultations, proposals, assemblies, and voting.
- **[`consuldemocracy/consuldemocracy`](https://github.com/consuldemocracy/consuldemocracy)** (1,565 ★ / 1,122 forks, Ruby on Rails, AGPL-3.0, active Dec 2026) — Municipal open-government suite (originally Madrid) for participatory budgeting, polls, and citizen legislation.
- **[`activist-org/activist`](https://github.com/activist-org/activist)** (782 ★ / 643 forks, TypeScript, AGPL-3.0, active Dec 2026) — Global activism hub for organizing events, petitions, and organizational microsites on a shared platform.
- **[`EFForg/action-center-platform`](https://github.com/EFForg/action-center-platform)** (559 ★ / 74 forks, Ruby on Rails + Docker + Postgres + S3 + Twilio, AGPL-3.0, active Apr 2026) — EFF's full-stack digital advocacy engine supporting call campaigns, congressional form delivery, email actions, petitions, and tweet actions.

### Tier 3: Legislative Data & Form-Delivery Infrastructure

- **[`unitedstates/congress-legislators`](https://github.com/unitedstates/congress-legislators)** (2,486 ★ / 569 forks, CC0-1.0, active Dec 2026) — Canonical YAML/JSON/CSV dataset of US federal legislators, committees, and IDs.
- **[`unitedstates/contact-congress`](https://github.com/unitedstates/contact-congress)** (660 ★ / 209 forks, CC0-1.0, active Dec 2026) — Reverse-engineered YAML step specs for federal congressional web contact forms.
- **[`openstates/people`](https://github.com/openstates/people)** (164 ★ / 131 forks, CC0-1.0, active Dec 2026) — State legislator and governor YAML data (already used by `scripts/build_us_region.py`).
- **[`resistbot/contact-officials`](https://github.com/resistbot/contact-officials)** (39 ★, CC0-1.0, active Nov 2026) — YAML contact-form step specs for US governors, mayors, and state legislative chambers that use consistent per-chamber web forms.

### Tier 4: Domain-Adjacent Repos (Ghost Jobs, AI Interviews, Hiring Fairness)

Searches across GitHub for `ghost jobs`, `ai interview`, and `hiring fairness` confirm there is **no competing open-source legislative campaign** on this policy front:

- **Ghost-job repos are job-seeker utilities, not policy organizing:** e.g. `roleband/roleband` (12 ★, Apache-2.0), `lukejones3/job-market-analytics` (6 ★), `chandranshB/argus` (5 ★, AGPL-3.0), `hkedia08/ghostless` (4 ★, MIT), and browser extensions (`judahpaul16/ghost-post`, `bmccall17/Ghost-Job-Detector`). They score or filter postings for individual applicants; none route constituent evidence to lawmakers.
- **AI-interview repos are predominantly *builders* or interview-prep simulators** (e.g. `getFrontend/app-ai-interviews`, `ildrm/open-source-ai-interview-platform`), with occasional governance/audit MCP tools (`SynomosAI/hr-hiring-fairness-checker`, `ai.saifs/hiring-fairness`), rather than worker-protection advocacy.

---

## 2. License & Code-Lifting Matrix (Cloned Repos)

`laborethics.org` publishes its engine and region packs under **MIT** and its campaign packs under **CC0 1.0**. Any code or data lifted directly into this repository must be license-compatible (MIT, ISC, BSD, or CC0). Repos under **AGPL-3.0** or lacking a license grant are **study-only**: we may learn from their UX and architecture, never copy their code.

| Inspected Repo | Upstream Repo | Verified License File / Grant | Policy for `laborethics.org` |
|---|---|---|---|
| `contact-officials` | `resistbot/contact-officials` | `LICENSE` — **CC0 1.0 Universal** | **Liftable (public domain)** — schemas, state chamber form URLs, and meta-variable conventions can be used directly. |
| `defund12.org` | `defund12/defund12.org` | `LICENSE` — **MIT License** | **Liftable with attribution** — TypeScript/React patterns and Markdown template ideas. |
| `open-letter` | `Alioun/open-letter` | `LICENSE` — **MIT License** | **Liftable with attribution** — config schema ideas, privacy/retention guards, seed/demo safety patterns. |
| `battleforthenet` | `fightforthefuture/battleforthenet` | `LICENSE.md` — **ISC License** | **Liftable with attribution** — widget/embed concepts and static campaign UX patterns. |
| `action-center-platform` | `EFForg/action-center-platform` | `LICENSE` — **GNU AGPLv3** | **Study-only** — do NOT copy code; study target routing and multi-service compose patterns only. |
| `writetothem` | `mysociety/writetothem` | `LICENSE.txt` — **GNU AGPL** *(mySociety.org Software Licensing)* | **Study-only** — do NOT copy code; study verification, split-area UX, and abuse prevention only. |
| `5calls` | `5calls/5calls` | *No LICENSE file present* | **Study-only** — do NOT copy code; study issue schema, split-district lookup UX, and static/island architecture only. |
| `advocacy-appeal-kit` | `peal333/advocacy-appeal-kit` | *No LICENSE file (`README.md` explicitly states license is pending / "not a completed license grant")* | **Study-only** — do NOT copy code; study AI-guided workflow prompts, JSON schema validation rules, and safety guardrails only. |

---

## 3. Deep-Dive Findings by Cloned Codebase

### 3.1 `defund12.org` (`MIT`)
- **Files examined:** `README.md`, `EMAIL_TEMPLATE_STYLE_GUIDE.md`, `gatsby-node.ts`, `src/DefundUtils.ts`, `src/components/email/Email.tsx`, `_emails/us/new_york/nyc.md`.
- **Architecture:** Gatsby static site turning PR-contributed Markdown frontmatter (`_emails/**/*.md` with `permalink`, `city`, `state`, `recipients`, `cc`, `body`) into individual route pages (`gatsby-node.ts`) plus `redirect_from` aliases.
- **What it does well:**
  - **Shareable, zero-friction entry points:** Each locality has a clean permalink (`/nyc`) that by default opens the user's mail client (`componentDidMount()` calls `this.openEmail()`), while `?browse` strips the query parameter with `window.history.replaceState` and lets the user preview/copy first.
  - **Explicit copy fallbacks:** `Email.tsx` exposes one-click copy buttons next to `To:`, `CC:`, and `Message:` alongside `badMailtoMessage` helper text—essential when `mailto:` fails silently on desktop/mobile.
  - **Contributor editorial guardrails:** `EMAIL_TEMPLATE_STYLE_GUIDE.md` enforces plainspoken first-person copy, local budget citations, and explicit placeholder markers (`[YOUR NAME]`).
- **Where it falls short for `laborethics.org`:**
  - Requires a Node/Gatsby build step (`yarn`, GraphQL queries) and hardcodes recipient email lists inside campaign Markdown files rather than separating region lawmaker data from campaign policy briefs.
  - Uses `mailto:?bcc=...` and `document.execCommand("copy")` (legacy), has no ZIP-to-district routing, no webmail provider switcher (Gmail/Outlook/Yahoo), and no evidence/petition collection. (Note: `public/app.js` in `laborethics.org` already surpasses `defund12` on webmail providers, Windows `mailto:` length handling, and async clipboard fallbacks.)
- **Worth adopting:**
  - **URL-parameter deep links** (e.g. `?zip=11238` or `?code=...`) so organizers and Reddit/LinkedIn shares can pre-resolve a user's district on arrival—something `public/app.js` does not currently read from `window.location.search`.

### 3.2 `Alioun/open-letter` (`MIT`)
- **Files examined:** `README.md`, `config/letters/example/index.js`, `config/privacy.js`, `config/region.js`, `db/erasure.js`, `server/backup.js`.
- **Architecture:** Self-hosted Bun + encrypted SQLCipher SQLite petition and newsletter app. One config folder (`config/letters/<slug>/index.js` + `content.jsx`) drives branding, theme tokens, copy, FAQ, legal entity metadata, and retention periods.
- **What it does well:**
  - **Retention and erasure as enforced config invariants (`config/privacy.js`):** Every retention period (`confirmationLinkHours`, `settingsLinkDays`, `signerRetentionYears`, `backupRetentionHours`, `erasureLogDays`, `deliveryLogDays`, `adminLogDays`, `signupLogDays`) is declared in one module and validated at startup (`resolvePrivacy(cfg)` throws if `erasureLogDays * 24 < backupRetentionHours`, preventing a backup restore from resurrecting an erased signer).
  - **HMAC-keyed erasure log (`db/erasure.js`) & encrypted snapshots (`server/backup.js`):** Refuses to write unencrypted backups in production and ensures deletions replay cleanly.
  - **Safe demo seeding:** `README.md` notes `db:seed` refuses to run in production or against a non-empty non-demo database without `--force`.
- **Where it falls short for `laborethics.org`:**
  - Heavy operational footprint (Bun + Rust SQLCipher + SMTP/Resend transactional email + Docker/Caddy) with **no zero-backend static mode**, **no ZIP-to-lawmaker lookup**, and **no screenshot/evidence attachment** flow.
- **Worth adopting (for `firebase` mode & governance):**
  - Borrow the **explicit retention-schedule contract** in campaign/fork documentation (and optional metadata or export/purge helper) so forks choosing `intake-mode="firebase"` declare and enforce how long raw PII and Storage screenshots are retained before legislative retirement.

### 3.3 `resistbot/contact-officials` (`CC0 1.0`)
- **Files examined:** `README.md`, `states/*`, `states/CA/lower.yaml`, `states/NJ/lower.yaml`, `states/TX/lower.yaml`.
- **Architecture:** Declarative YAML browser-automation steps (extending `unitedstates/contact-congress`) for delivering messages to governors, mayors, and state legislators whose chambers use standardized web contact forms.
- **What it does well:**
  - **Chamber-level templates via `$META_*` variables (`README.md`):** Instead of maintaining 120–181 separate files per state, it parameterizes chamber-wide forms with `$META_OFFICIAL_DISTRICT`, `$META_OFFICIAL_DISTRICT_ZFILL`, `$META_OFFICIAL_URL`, `$META_OFFICIAL_LAST_SEGMENT_OF_URL`, and `$META_OFFICIAL_STATE_LEGISLATOR_INDEX`.
  - **Covers the exact form-only states flagged in `research/README.md`:** Has live `upper.yaml` + `lower.yaml` definitions (plus `governor.yaml`) for **AZ, CA, FL (chambers), KY, NJ, OH, OK, SC, TX, UT (chambers), WA**, plus `governor.yaml` across almost all states (including **NY**).
- **Where it falls short for `laborethics.org`:**
  - Designed for server-side headless form automation (including CAPTCHA solving and required street-address/phone inputs)—which `laborethics.org` intentionally avoids in static/Firebase mode.
- **Worth lifting directly (`CC0 1.0`):**
  - Use `states/<ST>/upper.yaml`, `lower.yaml`, and `governor.yaml` as a **verified cross-check and URL-pattern source** when building US state region packs in `scripts/build_us_region.py`. For example, `CA/lower.yaml` reveals the deterministic per-seat form URL `https://lcmspubcontact.lc.ca.gov/PublicLCMS/ContactPopup.php?district=AD$META_OFFICIAL_DISTRICT_ZFILL`, and `TX/lower.yaml` / `NJ/lower.yaml` expose exact field constraints (like 2,000-character limits or required topic dropdowns) that help warn users or populate `contactFormUrl` cleanly.

### 3.4 `5calls/5calls` (*Study-only — no LICENSE*)
- **Files examined:** `Readme.md`, `react/src/common/models/contact.ts`, `react/src/common/models/issue.ts`, `react/src/components/Location.tsx`, `react/src/components/Reps.tsx`, `react/src/utils/contactUtils.tsx`, `react/src/utils/api.ts`.
- **Architecture:** Hugo static site (fast initial HTML render) hydrated with focused React islands (`Location`, `Reps`, `ActiveContact`, `Script`, `Outcomes`) backed by a separate Go/OpenStates API.
- **What it does well:**
  - **Granular `contactAreas` targeting (`issue.ts`):** Issues declare an ordered array of target levels (`US Senate`, `US House`, `Governor`, `StateUpper`, `StateLower`, `SecretaryOfState`, `AttorneyGeneral`) and `filteredContacts` routes/orders recipients accordingly, including handling split areas returning multiple House reps (`// sometimes we pass back multiple house reps, the first is most likely` in `contactUtils.tsx`).
  - **Sequential step-by-step action guidance (`Reps.tsx`):** Shows clear toast/inline progression (`Contacted X! Next up: call Y`) so users don't lose track across multiple targets.
  - **Hybrid static-first performance:** Content renders immediately as static HTML before interactive lookup components hydrate.
- **Where it falls short for `laborethics.org`:**
  - Depends on a central backend API for location/rep lookup and call counts, requires Hugo + Yarn/React builds, and focuses on phone calls rather than email + documentary evidence collection.
- **Worth learning from:**
  - The **`contactAreas` / target-tier vocabulary** and explicit handling of **ambiguous/split ZIPs** (e.g. clarifying when a ZIP spans multiple districts or multi-seat chambers).

### 3.5 `EFForg/action-center-platform` (*Study-only — AGPL-3.0*)
- **Files examined:** `README.md`, `app/models/congress_message_campaign.rb`, `app/models/email_campaign.rb`, `app/models/petition.rb`.
- **Architecture:** Full-stack Ruby on Rails + Postgres + Docker application integrating SmartyStreets, Google Civic Information API, Twilio (`call-congress`), and `phantom-of-the-capitol` (for congressional web forms).
- **What it does well:**
  - **Multi-provider email compose URLs (`email_campaign.rb`):** Generates `default` (`mailto:` with `%20` space encoding), `gmail` (`mail.google.com/mail/?view=cm&fs=1...`), and `hotmail` (`outlook.live.com/...`) compose links cleanly—already matched independently by `laborethics.org`'s provider picker in `public/app.js`.
  - **API caching vs. Terms compliance awareness (`email_campaign.rb`):** Explicitly documents Google Civic API prohibitions against storing returned state legislator emails in a backend database—a problem `laborethics.org` avoids entirely by bundling open CC0 OpenStates + Census ZCTA data statically in `public/regions/<code>.json`.
  - **Target-level helper copy overrides (`email_campaign.rb`):** Supports per-chamber (`legislatorLowerBody`, `legislatorUpperBody`, `headOfGovernment`) or single-target (`target_bioguide_id`) custom UI copy overrides.
- **Where it falls short for `laborethics.org`:**
  - Heavy Rails/Docker/S3/API-key infrastructure impossible for casual grassroots forks to host at `$0/mo`.

### 3.6 `fightforthefuture/battleforthenet` (`ISC`)
- **Files examined:** `README.md`, `config.json`, `components/PetitionForm.vue`, `pages/newyork.vue`.
- **Architecture:** Nuxt.js (Vue) static-generated site with campaign-specific landing pages (`pages/california.vue`, `pages/maryland.vue`, `pages/newyork.vue`), `Scoreboard` components, `Experiment.vue` / `Variant.vue`, and external APIs for petition/call submission.
- **What it does well:**
  - **State-specific landing routes** alongside the main national page, plus a **clear "Clear" / customizer pattern** inside `PetitionForm.vue` so signers can replace or edit prefilled letter text with minimal friction.
  - **Embeddable coalition widget model** (`redalert-widget` linked from `README.md`), letting allied sites embed the action form.
- **Where it falls short for `laborethics.org`:**
  - Heavy reliance on third-party trackers/services in `config.json` (Google Analytics, Fathom, Sentry, Mapbox) and external Mothership/CallPower backends—contrary to `laborethics.org`'s zero-tracker, zero-CDN, self-contained design.

### 3.7 `mysociety/writetothem` (*Study-only — AGPL*)
- **Files examined:** `README.md`, `web/who.php`, `web/write.php`, `web/confirm.php`.
- **Architecture:** Long-running UK PHP/Perl/Postgres platform powered by MapIt postcode-to-voting-area resolution.
- **What it does well:**
  - **Honest multi-tier representative display (`who.php`):** Resolves a single postcode into every relevant democratic tier (local council, devolved assembly/parliament, UK Parliament, Lords) with grammatically correct prep/title formatting (`fix_dear_lord_address` in `write.php`).
  - **Rate-limiting + post-send classification (`confirm.php`):** Uses `fyr_rate_limit` and asks the constituent *after* confirmation whether their message was personal casework or policy campaigning—keeping pre-send friction low while producing structured aggregate analytics.
- **Where it falls short for `laborethics.org`:**
  - Heavy legacy PHP/Perl/Postgres stack deeply coupled to UK MapIt/parliamentary hierarchies (`README.md` itself advises builders to look elsewhere for reusable templates).

### 3.8 `peal333/advocacy-appeal-kit` (*Study-only — license pending*)
- **Files examined:** `README.md`, `campaign.schema.json`, `prompts/GUIDED_WORKFLOW.md`, `app/workflow/campaign-format.md`.
- **Architecture:** Zero-dependency static kit featuring a strict JSON Schema (`campaign.schema.json`), a local browser visual editor (`editor.html`), a Node.js exporter (`app/tools/export-campaign.cjs`) that produces three distinct ZIPs (`-project.zip`, `-website.zip`, `-editable-backup.zip`), and detailed AI prompts (`prompts/GUIDED_WORKFLOW.md`, `GUIDED_UPDATE_WORKFLOW.md`).
- **What it does well:**
  - **AI-first + offline-editor parity:** Very close philosophically to `laborethics.org`'s `REPLICATE_WITH_AI.md` + `AI_GUIDE.md` + `tools/browse-campaigns.html` workflow, but goes further on **non-technical user packaging**:
    - Separates **visitor website output** from **editable project/backup bundles** so organizers never accidentally publish editor tooling or drafts.
    - Enforces strict **anti-fabrication & privacy rules** inside `GUIDED_WORKFLOW.md` and `campaign-format.md` (empty `sources`/`timeline`/`event` by default, never invent countdown timestamps, never imply endorsement from listed efforts, reject unknown JSON keys, cap image sizes/megapixels).
    - Documents zero-CLI drag-and-drop deployment handoffs (Cloudflare Pages Direct Upload, Netlify Drop, Vercel Drop).
- **Where it falls short for `laborethics.org`:**
  - Has **no legislative / postal-code lookup** (contacts are a flat manual list), **no petition/evidence backend option**, and **no completed open-source license**.

---

## 4. Market White Space & Positioning of `laborethics.org`

Inspecting the actual codebases confirms that `laborethics.org` occupies a distinct, uncrowded niche on GitHub:

1. **Zero-build vanilla runtime + two-mode switch (`static` vs. `firebase`):** Unlike Gatsby (`defund12`), Hugo+React (`5calls`), Nuxt (`battleforthenet`), Rails (`action-center-platform`, `decidim`, `consul`), or Bun+Rust (`open-letter`), `laborethics.org` requires no bundler or build pipeline and flips between `$0/mo` zero-PII static mode and private Firestore/Storage evidence intake via a single `<meta name="intake-mode">` tag.
2. **Clean 3-layer separation (`Engine [MIT]` / `Region Pack [MIT]` / `Campaign Pack [CC0]`):** Most peers either hardcode contacts into campaign files (`defund12`, `advocacy-appeal-kit`) or couple the UI to a central API/database (`5calls`, `writetothem`, `action-center-platform`). Separating region data from portable `campaign.json` briefs lets any organizer pair any policy brief with any jurisdiction.
3. **District-verified constituent evidence packets:** Existing petition tools count unverified clicks (`open-letter`, generic Change.org clones) or send blind emails (`defund12`). None pair postal-code legislative routing with optional screenshot uploads and primary-source ToS/statutory dossiers built specifically for legislative committee staffers.

---

## 5. Prioritized Recommendations (What to Borrow or Adapt)

Mapped directly against open items in [README.md](../README.md#L169-L176) and [research/README.md](./README.md#L69-L80):

| Priority | Idea / Pattern | Source Repo & License | How It Helps `laborethics.org` |
|---|---|---|---|
| **1 (High)** | **Cross-check & seed form-only US state chambers** using `$META_*` URL patterns and field notes | `resistbot/contact-officials` (**CC0 1.0**) | Directly accelerates the "form-only chamber overrides" and remaining-states gaps in `research/README.md` (`CA`, `NJ`, `SC`, `TX`, `WA`, `AZ`, `FL`, `KY`, `OH`, `OK`, `UT`), especially deterministic form URLs like CA's `ContactPopup.php?district=AD##`. |
| **2 (High)** | **Add `?zip=` (or `?code=`) query-parameter prefill** to `public/app.js` | `defund12.org` (**MIT**) pattern | Currently `public/` has no `URLSearchParams` support. Allowing `.../ny/human-review-first/?zip=11238` lets district captains and social posts drop visitors straight into pre-resolved lawmakers without adding any tracking. |
| **3 (Medium)** | **Add a clear retention-period contract + retirement checklist** for `firebase` mode | `Alioun/open-letter` (**MIT**, `config/privacy.js`) | Complement `README.md`'s legislative-session retirement note with explicit retention metadata or a documented purge/export checklist so forks running `intake-mode="firebase"` don't retain constituent PII/screenshots indefinitely. |
| **4 (Medium)** | **Zero-CLI drag-and-drop publish guide + strict export separation** in `REPLICATE_WITH_AI.md` | `peal333/advocacy-appeal-kit` (*Study-only*) | Add concise drag-and-drop instructions (Cloudflare Pages Direct Upload / Netlify Drop for `public/` only, warning never to upload `tools/`, `research/`, or `scripts/` as the live web root) for non-developer organizers. |
| **5 (Low)** | **Multi-tier / split-district clarity & post-action sharing** | `5calls` & `writetothem` (*Study-only*) | Keep `5calls`'s clear ordering/framing when a single ZIP maps to multiple overlapping districts or multi-seat chambers, and preserve `laborethics.org`'s low-friction post-submit/post-draft UX. |
| **6 (Low)** | **Tag GitHub repo with standard civic-tech discovery topics** | GitHub ecosystem | Alongside `laborethics-site` and `laborethics-campaign`, add `#civic-tech`, `#grassroots`, and `#activism` when publishing so organizers searching GitHub find the template. |

---

## 6. Next Research Phase (Non-GitHub / SaaS Platforms)

GitHub only captures open-source codebases. To complete the competitive picture on organizer workflow, conversion rates, and lawmaker credibility, the next research phase should evaluate **proprietary / SaaS and civic advocacy platforms**:

- **Action Network** & **ControlShift** (movement infrastructure, distributed chapter/campaign pages, email/SMS delivery)
- **Coworker.org** (worker-led corporate and labor campaigns)
- **Resistbot** (consumer UX for SMS/chat-to-lawmaker delivery)
- **Change.org** (high-volume petition funnel, social proof vs. legislative staffer skepticism)
- **5 Calls** (production UX & issue-to-call conversion benchmarks)
