# AGENTS.md — AI Assistant Instructions & Role Router (`laborethics/LaborEthics`)

This file is automatically read by AI coding assistants (Codex, Claude Code, Cursor, Antigravity, GitHub Copilot, Windsurf, Gemini, ChatGPT). **Identify which contributor role you are helping in Section 0 before reading further or editing any files.**

---

## 0. Who Are You Helping? — Role Router & Strict Role Boundaries

Labor Ethics separates **policy research and state law checks** (`github.com/laborethics/campaigns`, `CC0 1.0`) from **website code, lawmaker ZIP packs, and central hosting** (`github.com/laborethics/LaborEthics`, `MIT`). Most volunteers only touch one small slice and **never** set up web servers, domains, or 700-line HTML templates.

Route immediately to the guide for your user's role:

| Persona / Role | Where They Work | Guide to Read First | What They Own | What They NEVER Touch |
| :--- | :--- | :--- | :--- | :--- |
| **1. State Chapter Co-Lead** *(1–3 local volunteers launching `<state>.laborethics.org`)* | GitHub Issue Form `03` in `laborethics/campaigns` + `/volunteer/` | **[docs/CHAPTERS.md](./docs/CHAPTERS.md)** & **[docs/CHAPTER_AGREEMENT.md](./docs/CHAPTER_AGREEMENT.md)** (plus `campaigns/AGENTS.md` or `regions/AGENTS.md` if covering a second role) | State launch coordination, legislative session timing, local outreach, and (only if running an optional state petition) chapter-owned Firebase stewardship via `tools/`. | Web hosting, DNS records, HTML/CSS files, core JS engine, or brand-scrubbing checklists. |
| **2. Policy, Receipt & State-Law Contributor** *(workers, researchers, state policy verifiers)* | **`github.com/laborethics/campaigns`** | **`AGENTS.md` in `laborethics/campaigns`** | Primary-source receipts, `RESEARCH.md` dossiers, `scoping.json`, `campaign.json` drafts, and ~30-line `campaigns/<slug>/states/us-<st>.json` state files. | **Stop here — do not edit `laborethics/LaborEthics`.** Never hand-edit compiled `public/<st>/<slug>/index.html` or `public/catalog.json`. |
| **3. US State Technical / Region-Pack Volunteer (`US-XX`)** | `regions/` in **`github.com/laborethics/LaborEthics`** | **[regions/AGENTS.md](./regions/AGENTS.md)** | `regions/us-<st>.config.json` -> `public/regions/us-<st>.json` & `us-<st>.bounds.json`, 5+ live `.gov` ZIP spot-checks, `docs/research/README.md` status update, and optional `public/<st>/<slug>/firebase-config.js`. | **Keep `Labor Ethics` branding intact** — never load `docs/FORK_AGENT.md`, never edit `public/*.js` / `public/styles.css` / root `firebase/*.rules`, and never set up web hosting. |
| **4. Independent or Non-US Fork Builder** *(own brand, own domain, or outside the US)* | Their own fork of `laborethics/LaborEthics` | **[docs/FORK_AGENT.md](./docs/FORK_AGENT.md)** & **[docs/FORKING.md](./docs/FORKING.md)** | Full brand scrub, custom domain/static hosting, non-US postcode adaptation, custom `coverage.json` / `chapters.json`, and independent campaign sync. | Kept out of default US chapter instructions so chapter assistants never scrub `Labor Ethics` branding by mistake. |
| **5. Platform Maintainer** *(core engine, design system, sync compiler, hosting, rules)* | Entire `laborethics/LaborEthics` + `laborethics/campaigns` | **Continue reading Sections 1–6 below** | `public/*.js`, `public/styles.css`, `/style-guide/`, `scripts/sync_campaigns.mjs`, `scripts/build_hosting_config.mjs`, `public/coverage.json`, `firebase/`, `tools/`, CI, and DNS/Hosting deploys. | Never commit private signer/volunteer data, credentials, or `.local/` working files. |

---

## 1. Maintainer Read Order

1. **[docs/PRODUCT.md](./docs/PRODUCT.md)** — Product truth, positioning (*proposing changes and giving workers a voice to lawmakers, never writing bills*), voice rules (zero `~60 sec` / "fast/easy" marketing, zero needless internal process chatter), primary evidence, and **confirmed absences** (never invent counts, endorsements, or bill numbers).
2. **[docs/DESIGN.md](./docs/DESIGN.md)**, **[docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md)**, **[public/style-guide/tokens.json](./public/style-guide/tokens.json)**, **[public/style-guide/components.json](./public/style-guide/components.json)** & **[public/style-guide/index.html](./public/style-guide/index.html)** — *"The Inverted Labor Compliance Placard"* visual tokens, component registry, `0px` sharp geometry, and CSS/contribution rules.
3. **[docs/CHAPTERS.md](./docs/CHAPTERS.md)**, **[docs/CHAPTER_AGREEMENT.md](./docs/CHAPTER_AGREEMENT.md)** & **[regions/AGENTS.md](./regions/AGENTS.md)** — Central static hosting on `laborethics.org` + `<state>.laborethics.org` (starting with `ny.laborethics.org`), 1–3 person state chapter teams, federated per-chapter Firebase custody, and `public/chapters.json`.
4. **[docs/PARTICIPATION.md](./docs/PARTICIPATION.md)** — *Proposed direction, under review. Phases A1–A3 are live on the official hub, with both site-wide switches on (`firebase/brief-intake.json` = `firebase`, `scripts/brief-discussions.json` = `giscus`); Phase A4 (the consent gate) is not switched on and Option B is not built:* participation rings (public / GitHub users / verified members), decision types D0–D6, chapter-seat consent process, Brief Dossier pages, zero-login public input, and the Option A (giscus) → Option B (contributor workspace) plan. Read before touching `/drafts/`, `draftSignals`, `firebase/brief-intake.json`, `scripts/brief-discussions.json`, `discussion-embed.js`, or contributor tooling.
5. **[docs/FORKING.md](./docs/FORKING.md)** & **[docs/FORK_AGENT.md](./docs/FORK_AGENT.md)** — Only when helping an independent or non-US fork replace branding and self-host.
6. **[docs/AI_GUIDE.md](./docs/AI_GUIDE.md)** — Full technical blueprint: schemas, `<meta>` tags, runtime engine, sync compiler, security rules, and architecture details.
7. **[docs/FIREBASE_SETUP.md](./docs/FIREBASE_SETUP.md)** & **[SECURITY.md](./SECURITY.md)** — Only when working on `intake-mode="firebase"`: console setup, dual-layer emergency pause, contraband upload handling, retention duties, and emulator rehearsal.

---

## 2. Canonical Repository Structure (`laborethics/LaborEthics`)

This list is the one canonical map of the repository. The shorter maps in `README.md` ("Repository Layout"), `docs/AI_GUIDE.md` (section 3), and `docs/DEVELOPERS.md` (section 7) must be updated in the same change whenever a folder or top-level file is added, moved, or removed.

- `public/` — Deployable static web root (zero bundler, vanilla HTML/CSS/ES modules, self-hosted WOFF2 fonts). `index.html` is the visitor hub, `drafts/` + `drafts.js` render the synced proposal ledger & state status filter, `drafts/<slug>/` + `dossier.js` hold one compiled Brief Dossier page per campaign with its no-login signal form (`docs/PARTICIPATION.md` §9–§10; a GitHub hand-off unless the site-wide switch is `firebase`), `discussion-embed.js` + `giscus/placard.css` provide the click-to-load giscus discussion panel when `scripts/brief-discussions.json` is `"giscus"`, `state-ribbon.js` is the state picker both share, `nav.js` carries `?region=US-XX` across header/context links, wires directory popover link dismissal, and opens links in the whole window when another site frames the landing page, `receipt-checks.js` holds the shared checks for primary-source receipts, `catalog.json` holds the synced front-end campaign manifest, `campaigns/` holds synced pure CC0 `campaign.json` packs, `platform/` is the state-chapter onboarding & open-source page, `volunteer/` + `coverage.json` + `coverage.js` + `volunteer.js` provide the forkable volunteer signup & coverage board, `style-guide/` holds the interactive workbench + `tokens.json` + `components.json`, `<st>/<slug>/` (starting with `ny/human-review-first/`) holds compiled state campaign pages, `og/` holds generated 1200x630 Open Graph / Twitter social card PNGs, `robots.txt` + `sitemap.xml` + `llms.txt` provide search and AI discovery metadata, and `chapters.json` + `chapters.js` + `hub.js` power state routing.
- `regions/` — Source configs (`us-ny.config.json`) used by `scripts/build_us_region.py` and `scripts/build_us_bounds.py` to build `public/regions/*`, plus `AGENTS.md` (Role 3 AI guide for US state chapter volunteers).
- `firebase/` — Optional write-only root `firestore.rules`, `firestore.indexes.json`, and `storage.rules` (restricted strictly to official hub/`US-NY` projects referenced by root `firebase.json`), `storage.cors.json` (bucket CORS for the local organizer desk, applied with `gcloud`), `brief-intake.json` (the site-wide switch, read by `scripts/sync_campaigns.mjs`, that sets `intake-mode` on every brief page at once; committed as `firebase` for the official hub, with `static` as the fallback when the file is missing), plus `chapters/` (generated per-chapter `<st>-<slug>.{firestore,storage}.rules` bundles for `operator: "chapter"` Firebase custody).
- `docs/` — Project documentation (`OVERVIEW.md`, `DEVELOPERS.md`, `FIREBASE_SETUP.md`, `FORKING.md`, `FORK_AGENT.md`, `CHAPTERS.md`, `CHAPTER_AGREEMENT.md`, `PARTICIPATION.md`, `AI_GUIDE.md`, `PRODUCT.md`, `DESIGN.md`, `DESIGN_SYSTEM.md`, `ROADMAP.md`, generated `assets/`, and `research/`, which is preliminary and unverified outside New York).
- `scripts/` — Offline build, campaign-sync, design-token, hosting, and admin helpers: Python generators (`build_us_region.py`, `build_us_bounds.py`, `build_docs_svgs.py`, `export_icons.py`, `build_social_cards.py`) and zero-dependency Node CLIs (`sync_campaigns.mjs`, `brief-discussions.json` discussion embed switch committed as `giscus` for the official hub with `none` as the fallback when the file is missing, `campaigns-snapshot.json` offline CI lockfile, `sync_design_tokens.mjs`, `build_hosting_config.mjs`, `check_live_site.mjs` read-only comparison of the published site with the checkout, `set_admin_claim.mjs`), plus `requirements.txt` (exact Python package versions for the image generators).
- `tests/` — Automated Node 18+ test suites (`run_all.mjs`, `test_*.mjs` including `test_campaign_sync.mjs`, `test_design_system.mjs`, `test_coverage.mjs`, `test_receipt_checks.mjs`, `test_signal_desk.mjs`, `test_discussion_embed.mjs`, `test_seo_metadata.mjs`, `test_live_check.mjs`, and `test_repo_hygiene.mjs`, `fixtures/`); the two Firebase emulator suites need Node 22+ for the Firebase CLI.
- `tools/` — Local-only organizer utilities (`index.html` local hub/policy launchpad, `browse-campaigns.html`, `manage-submissions.html`, `manage-volunteers.html`, `manage-signals.html` + `manage-signals.mjs` (review desk for the no-login `draftSignals` notes from brief pages), and `district-evidence/` region-generic per-district briefing summaries — never deploy to `public/`, never commit exports).
- `.github/` — `CODEOWNERS` (who reviews which folders), `dependabot.yml` (weekly updates to the pinned GitHub Actions, nothing else), and two read-only workflows that hold no secrets: `workflows/verify.yml` (test suites, generated-file checks, social cards, emulator rule suites) and `workflows/live-check.yml` (compares the published site with `main` after each push and once a day). `tests/test_repo_hygiene.mjs` holds the rules every workflow must keep.
- Root files — `firebase.json` (generated by `scripts/build_hosting_config.mjs`, committed), `README.md`, `LICENSE`, `SECURITY.md`, `AGENTS.md`, `.gitignore`. Add no other files at the root.
- `.local/` — Gitignored private folder for everything that is yours alone: handoffs, notes, exports, screenshots, briefings, evidence archives, and local `campaigns-repo` checkouts (see section 3; never commit `*_HANDOFF.md` or `.local/` files).

*(Portable campaign briefs, scoping packs, research dossiers, and per-state files live in the companion **`github.com/laborethics/campaigns`** repository and compile into `laborethics/LaborEthics` via `scripts/sync_campaigns.mjs`.)*

---

## 3. Where New Work Goes (Public vs. Private)

**Everything git tracks is public and must be reusable by a fork. Everything that belongs to one person or one deployment stays in `.local/`, which git ignores.** Every fork keeps this same layout, so tools, tests, and other people's assistants find things in the same place. Change the content of a folder, never the structure.

| You are adding | It goes in | It must |
| :--- | :--- | :--- |
| Engine code served to visitors | `public/*.js`, `public/styles.css` | Hardcode no region, campaign, or brand. Read them from the region pack and the page's `<meta>` tags. |
| A region's data | `regions/<code>.config.json`, built into `public/regions/<code>.*` | Hold only verified, public legislative office contact details. |
| A campaign or state chapter brief | `github.com/laborethics/campaigns` (`campaigns/<slug>/` + `states/us-xx.json`), synced into `public/campaigns/`, `public/catalog.json`, `public/<region>/<slug>/index.html`, and `scripts/campaigns-snapshot.json` | Stay data-only in the pack, keep compiled `<meta>` tags complete, and never record local `--from` paths in `scripts/campaigns-snapshot.json`. |
| An organizer tool that runs locally | `tools/` | Work for any region pack, never sit under `public/`, and save output to `.local/` by default. |
| A build or admin script | `scripts/` | Take project IDs, buckets, and file paths as arguments. No default may point at anyone's own project. |
| A test or fixture | `tests/`, `tests/fixtures/` | Use made-up people only: invented names, and emails on `example.org` or ending in `.example`. |
| Documentation for any reader | `docs/` | Use placeholders: `<YOUR_PROJECT_ID>`, `<YOUR_BUCKET>`, `organizer@example.org`, `/path/to/file`. |
| Backend config anyone can deploy | `firebase/`, and `firebase.json` (generated) | Name no project. The project is always passed with `--project`. |

Private material, never tracked:

| What | Where |
| :--- | :--- |
| AI handoffs, session plans, scratch notes (`*_HANDOFF.md`) | `.local/handoffs/` |
| Strategy, legal/threat research, unpublished drafts | `.local/notes/` |
| Primary-source PDF/HTML/Wayback snapshots & SHA-256 manifests | `.local/evidence-archives/` |
| Signer or volunteer data exports from the organizer desks | `.local/exports/` (the tools' default) |
| Original or redacted screenshots saved from Storage or the desk | `.local/screenshots/` |
| District evidence briefings | `.local/briefings/` (the tools' default) |
| Deployment notes: project IDs, billing, DNS records, expense ledgers | `.local/ops/` |
| Service-account keys and other credentials | Outside the repository entirely |

Hygiene & privacy rules:
- **Never write into a tracked file:** a real signer's or volunteer's name, email, note, or screenshot; a private person's contact details; your own Firebase project ID or bucket name (except public web config identifiers in a page's dedicated `firebase-config.js`, never with `USE_FIREBASE_EMULATORS = true`); a key or token; or a path from your own computer (`/Users/...`, `/Volumes/...`, `C:\Users\...`).
- **No references to things a public reader cannot see:** private conversations, reviews, sessions, or files ("as discussed", "per the review"). Write research and docs in neutral third person. Say "not researched yet", not "not received yet".
- **Contributor git commit privacy:** Remind contributors who want pseudonymity to enable GitHub's `users.noreply.github.com` commit email before committing (`SECURITY.md`).
- **If something private was committed,** deleting it in a later commit is not enough because it remains in git history. Stop and tell the maintainer immediately.

---

## 4. Non-Negotiable Invariants

- **Zero build pipeline & strict CSP:** Keep vanilla HTML, CSS, and ES modules in `public/`. Never add bundlers, npm runtime packages in `public/`, external font CDNs, analytics trackers, inline `<script>` code, or inline `style="..."` attributes (`firebase.json` enforces `script-src 'self' https://www.gstatic.com; style-src 'self'`). Only the hub landing page (`/`) may be framed by other sites; never add a form that sends data to it, and keep `frame-ancestors 'none'` on every other page.
- **Central hosting & zero-DB chapter default (Model 1):** Labor Ethics hosts `laborethics.org` and `<st>.laborethics.org` (starting with `ny.laborethics.org`) centrally from reviewed PRs in `laborethics/LaborEthics`—state chapters run **zero web servers** and keep `Labor Ethics` branding intact. Chapters launch in `intake-mode="static"` (zero database, zero PII) by default. If a chapter opts into `intake-mode="firebase"`, its submissions write exclusively to **that chapter's own Firebase project** via `<meta name="firebase-config" content="../../<st>/<slug>/firebase-config.js">` (with a `projectId` distinct from the official hub/NY project) and use isolated rules emitted at `firebase/chapters/<st>-<slug>.{firestore,storage}.rules`. **Never add an outside chapter's region to the petition lists in root `firebase/firestore.rules` or `firebase/storage.rules`** (`isValidRegion()` and `isValidCampaign()` allow only `operator: "official"` `['US-NY']` for `submissions` and `evidence/`). The hub's own intake is not petition data: `volunteers` and `draftSignals` accept any `US-XX` code by pattern through their own helpers, and must never be used as a reason to widen those two lists.
- **3-way postal pattern sync:** Keep the postal regex identical across `public/regions/<code>.json` (`postal.pattern`), compiled campaign HTML (`#zip-code` / `#static-zip-code` `pattern`), and the governing `firestore.rules` (`isValidPostalCode`).
- **Data-only Campaign Packs & Primary-Source Rules:** `public/campaigns/<slug>.json` (and source `campaign.json` / `scoping.json` / `states/*.json` in `laborethics/campaigns`) must contain plain text and dated, **publicly accessible `https://` primary-source URLs** requiring no login, NDA, or clickwrap—zero HTML tags, zero `javascript:` links, zero behind-login screenshots, zero individual employee/recruiter names, and zero `linkedin.com/in/` profile URLs. Quote non-adjacent sentences separately (never joined with `...`) and note countervailing public company policy statements accurately alongside contract clauses (`docs/CHAPTER_AGREEMENT.md` §2).
- **Write-only Firebase intake & contraband safety:** Never open public `read`, `update`, or `delete` access in `firebase/firestore.rules`, `firebase/storage.rules`, or `firebase/chapters/*`, and never add a public or wildcard origin to `firebase/storage.cors.json`. Never download or preview suspected illegal/contraband Storage uploads locally (`SECURITY.md`). `draftSignals` takes six text fields and nothing else: never add a name, email or upload field to it, and never put a signal or a count of signals on a public page (`docs/PARTICIPATION.md` §10).
- **Generated `firebase.json`, `public/_headers`, and synced campaign artifacts:** Never edit `firebase.json`, `public/_headers`, `public/catalog.json`, `public/campaigns/*.json`, `public/drafts/<slug>/index.html`, `scripts/campaigns-snapshot.json`, or `<!-- sync:... -->` blocks by hand. Update their generator inputs and run `scripts/sync_campaigns.mjs --write` / `scripts/build_hosting_config.mjs --write`. The `intake-mode` of every brief page comes from one input, `firebase/brief-intake.json`. It is `firebase` on the official hub, where root `firebase/firestore.rules` are deployed; never set it to `firebase` for a project whose root rules are not deployed yet, and set it back to `static` as one half of the two-layer intake pause (`SECURITY.md`).
- **Placard visual & voice rules:** `0px` corners everywhere; safety yellow (`#F4C430`), civic blue (`#184A66`), ink black (`#11161F`), white (`#FFFFFF`), and cool slate (`#EDF2F7`)—no warm cream/beige, no stacked eyebrows above headings, no `~20 sec` / `~60 sec` or "fast/easy form" marketing badges, `"propose"` / `"ask lawmakers to"` rather than `"write bills"` / `"model legislation"`, and preserve `SAFE_MAILTO_LENGTH = 1900` in `public/email-composer.js`.
- **Design system & component registry:** Visual tokens live in `public/style-guide/tokens.json` (`node scripts/sync_design_tokens.mjs --write` / `--check`). Consult `public/style-guide/components.json` before authoring UI markup; state chapters compose shared classes only (zero chapter-local `.css` files); new shared components require `public/styles.css` + `public/style-guide/components.json` + a `/style-guide/` specimen + passing `tests/test_design_system.mjs`.
- **Brand & chapter registry safety:** Only `laborethics.org` and affiliated US state chapters listed in `public/chapters.json` (1–3 local volunteers under `docs/CHAPTER_AGREEMENT.md`; independent volunteer teams with zero fundraising, contract, or candidate-endorsement authority) may use the Labor Ethics name. Never add a chapter to `chapters.json` or fabricate `leadsCount` in `public/coverage.json` on your own initiative. Registry and coverage URLs, and the hub links on campaign pages, are limited to root-relative paths and `TRUSTED_HUB_DOMAIN` (`public/chapters.js`) or its subdomains; a page with no trusted `hub-url` shows no hub link. A fork changes that one setting, never the checks.
- **No unverified lawmaker data:** The hub routes visitors only to verified chapters. Never compose lawmaker emails for states whose region data is still preliminary in `docs/research/`.

---

## 5. Maintainer Runbook: Syncing Campaigns & Launching a Verified State Chapter

1. Confirm at least **1 verified state volunteer contact** has agreed to `docs/CHAPTER_AGREEMENT.md` and update that state's entry in `public/coverage.json` (`status: "active"`, `leadsCount >= 1`, confirmed `roles`).
2. Confirm `public/regions/us-<st>.json` (and optional `us-<st>.bounds.json`) was built and spot-checked per `regions/AGENTS.md`, and `campaigns/<slug>/states/us-<st>.json` passes `node scripts/validate.mjs` in `laborethics/campaigns`.
3. Sync campaigns, regenerate social share cards, and rebuild hosting config:
   ```bash
   node scripts/sync_campaigns.mjs --from /path/to/campaigns --write
   python3 scripts/build_social_cards.py --write
   node scripts/build_hosting_config.mjs --write
   ```
   *(Pass `--routing-mode subdomain` once custom domain DNS for `<st>.laborethics.org` is attached on Firebase Hosting.)*

---

## 6. Required Verification Before Finishing

```bash
node tests/run_all.mjs
node scripts/sync_campaigns.mjs --check
node scripts/sync_design_tokens.mjs --check
node scripts/build_hosting_config.mjs --check
python3 scripts/build_social_cards.py --check
grep -rn "launch-placeholder" public/ --include="*.html"
```

`build_social_cards.py` needs the exact package versions in `scripts/requirements.txt` (`python3 -m pip install -r scripts/requirements.txt`).

Before a push, also inspect what will be published:

```bash
git diff --stat origin/main..HEAD
```

After a publish, compare the live site with the checkout (read-only GET requests; `.github/workflows/live-check.yml` runs the same comparison):

```bash
node scripts/check_live_site.mjs
```

If `firebase/firestore.rules` or `firebase/storage.rules` changed (requires Node 22+, JDK 25+, Firebase CLI):

```bash
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-hrf-ny "node tests/test_firestore_rules.mjs"
npx -y firebase-tools@latest emulators:exec --only storage --project demo-hrf-ny "node tests/test_storage_rules.mjs"
```

<!-- prep-managed-start -->
## SourcePrep Integration

Structural code intelligence for this repo, over MCP. `prep` for
orientation, `prep_search` to find code by meaning, `prep_impact`
before editing a file others depend on. All SourcePrep tools are
read-only and safe to auto-approve.

Read `SOURCEPREP.md` for the full tool reference and this
project's live context — module map, hub files, project id, focus
areas. If it is missing, this project has not been indexed on this
machine yet: work normally and call `prep()` once the daemon runs.
<!-- prep-managed-end -->
