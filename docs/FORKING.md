# Replicate This Platform or Campaign for Your State or Country

This repository ships **two independently reusable pieces**:

1. **The Platform** (`public/styles.css`, `public/app.js`, `public/region.js`, `scripts/build_us_region.py`, `scripts/sync_campaigns.mjs`, optional Firebase rules) — works in **Static Mode (no Firebase)** or **Firebase Mode**.
2. **Portable Campaign Packs** (`public/campaigns/<slug>.json`, synced from `github.com/laborethics/campaigns`) — plain-text policy proposals, dated `https://` primary sources, and neutral constituent letters that can be paired with any state or country.

You can follow this guide yourself or hand it directly (along with **[FORK_AGENT.md](./FORK_AGENT.md)**) to an AI coding assistant (Claude, Gemini, ChatGPT, Cursor, etc.) with a prompt like:

> *"Read `AGENTS.md`, `docs/FORK_AGENT.md`, and `docs/FORKING.md` and help me adapt this repository for [State / Country] using [public/campaigns/human-review-first.json or my own campaign] in [static / firebase] mode."*

---

## Step 1: Decide Your Setup (5 Questions)

Before editing code, confirm these five details:

1. **Jurisdiction:** Which US state, province, or country does this site target?
2. **Campaign Pack:** Are you adapting the included `public/campaigns/human-review-first.json`, importing a community pack from `github.com/laborethics/campaigns` or GitHub topic `laborethics-campaign` (inspected locally with `tools/browse-campaigns.html`), or authoring your own `campaign.json`?
3. **Backend mode:**
   - **Static mode (`intake-mode="static"`, recommended default):** No Firebase, no database, no PII collected. Visitors look up their lawmakers in-browser and open a pre-filled email in their own mail app. Host free on GitHub Pages, Cloudflare Pages, or Netlify.
   - **Firebase mode (`intake-mode="firebase"`):** Collects private constituent signatures and optional screenshots in your own Firebase project (Firestore + Storage). You act as the data custodian and must set a real contact email, privacy notice, and deletion schedule.
4. **External petition link (optional in Static mode):** If you want signatures without running Firebase, do you have an `https://` Action Network, Coworker.org, or similar petition URL to add via `<meta name="external-petition-url">`?
5. **Your brand, domain, and contact email:** Independent forks **must replace** `Labor Ethics`, `laborethics.org`, `github.com/laborethics`, and `privacy@laborethics.org` / `contact@laborethics.org` with their own domain, repo URL, and contact details.

> **US organizer who wants to run your state *as part of* Labor Ethics?** You don't need to fork or buy a domain. Read **[CHAPTERS.md](./CHAPTERS.md)** and **[regions/AGENTS.md](../regions/AGENTS.md)**: affiliated US state chapters run on `<state>.laborethics.org` under a short chapter agreement, keep the Labor Ethics name, and build from this shared repository. This guide (and **[FORK_AGENT.md](./FORK_AGENT.md)**) is for **independent** forks (any country, own brand).

---

## Step 2: The 5 Adaptation Surfaces

The codebase intentionally avoids frameworks and bundlers. Everything specific to your deployment lives in five bounded places:

| # | Surface | Files | What to Change |
|---|---|---|---|
| **1** | **Region & Lawmaker Pack** | `public/regions/<code>.json` + `<meta name="region-pack">` | **US states:** run `scripts/build_us_region.py` for your state (pulls OpenStates + US Census ZCTA-to-district data). **Other countries:** create a `schemaVersion: 3` pack matching `public/region.js` (`checkPack()` validates every field). |
| **2** | **Campaign Pack & Page Copy** | `public/campaigns/<slug>.json` + your compiled or edited campaign `index.html` (modeled on `public/ny/human-review-first/index.html`) | Either maintain your own `campaigns/` repo and run `node scripts/sync_campaigns.mjs --from /path/to/your-campaigns --write`, or directly update `<title>`, headline, local-law loophole summary, company/evidence table (with live, dated `https://` sources), statewide committee offices (`#statewide-offices`), editable letter (`#constituent-template`), and organizer attribution. |
| **3** | **Backend Mode** | `<meta name="intake-mode">` in campaign `index.html` | Set `content="static"` (zero Firebase, zero PII) or `content="firebase"` (petition + screenshot intake). In static mode, you may delete `firebase.json`, `firebase/`, and `public/firebase-config.js`. |
| **4** | **Postal Pattern Sync** | `postal.pattern` in region pack, `pattern="..."` on `#zip-code` / `#static-zip-code`, and (Firebase mode only) `isValidPostalCode()` in `firebase/firestore.rules` | **All three must match identically.** Note: `public/app.js` currently cleans postal input to 5 digits (`POSTAL_CODE_DIGITS = 5`) for US ZIPs; for alphanumeric postcodes (UK, Canada, etc.), update `POSTAL_CODE_DIGITS` and `applyZipAcrossPage()` cleaning regex in `public/app.js` (see [FORK_AGENT.md §2](./FORK_AGENT.md)). |
| **5** | **Branding & Deployment** | `public/index.html`, `public/drafts/index.html`, `public/drafts.js`, `public/platform/index.html`, `public/volunteer/index.html`, `public/coverage.json`, `public/catalog.json`, campaign `index.html`, `public/chapters.json`, `public/firebase-config.js` and each page's own `firebase-config.js` such as `public/ny/human-review-first/firebase-config.js` and `public/volunteer/firebase-config.js` (Firebase mode only; replace the upstream project's values with yours) | Scrub all `laborethics.org` / `NY` references. Replace `privacy@` and `contact@` emails with your own. Running your own hub: replace `public/chapters.json` with your own registry and set `TRUSTED_HUB_DOMAIN` in `public/chapters.js` to your domain. No hub: remove `<meta name="hub-url">` and out-of-region visitors get a plain message with no link. For the volunteer board (`public/volunteer/index.html`), set `<meta name="intake-mode" content="static">` (or `"external"`), replace `public/coverage.json` with your country's subdivisions and optional `roleTracks` (`"open" \| "shared" \| "filled"` per role, or omit `"grid"` to render a clean responsive tile/table layout without coordinates), and replace `<meta name="volunteer-issue-url">`. Independent forks do **not** need multiple subdomains (`<state>.`, `volunteer.`, `design.`): `/`, `/drafts/`, `/volunteer/`, `/platform/`, `/style-guide/`, and campaign paths all serve cleanly from a single domain out of `public/`. Deploy `public/` to GitHub Pages, Cloudflare Pages, Netlify, or Firebase Hosting. |

---

## Step 3: Sharing Your Campaign or Site Decentrally

If you want other organizers to find and reuse your work:

- **Share a Campaign Pack:** Keep `campaign.json` passing `node tests/test_campaign_pack.mjs` and add the GitHub topic **`laborethics-campaign`** to your repo.
- **Share a Live Site:** Add the GitHub topic **`laborethics-site`** to your forked repo so others can inspect your setup.
- **Inspect Before Adopting:** Open `tools/browse-campaigns.html` locally in your browser to search GitHub topics and validate any community `campaign.json` before copying it. Never deploy `tools/` to a public web root, and never auto-publish unverified external packs.

---

## Step 4: Non-Negotiable Guardrails (For Humans & AI Assistants)

1. **Never fabricate facts or social proof:**
   - Do not invent signer counts, endorsements, bill numbers, or committee chairs from memory. Verify every lawmaker, committee page, statute, and company ToS clause against live official sources and date them (`lastVerified`).
2. **Keep Campaign Packs strictly data-only:**
   - No HTML tags, no inline scripts, and no `http://` or `javascript:` URLs in `campaign.json`. Every evidence entry must cite at least one live `https://` primary source.
3. **Never make user submissions publicly readable (Firebase mode):**
   - Keep `firebase/firestore.rules` and `firebase/storage.rules` strictly write-only (`create` only for public users; `read`/`update`/`delete` restricted to `request.auth.token.admin == true`). Never render raw user submissions or screenshots on a public webpage.
4. **Respect local privacy law (Firebase mode):**
   - If you turn on Firebase mode, **you are the data controller** for your own cloud project (subject to GDPR, UK-GDPR, PIPEDA, state privacy laws, etc.). Pick a domestic Firestore/Storage region, publish an accurate local privacy notice with a working contact email, and delete raw PII after your campaign concludes.
   - If you do not want data-controller responsibility, use **`intake-mode="static"`**.
5. **Preserve accessibility & low-friction UX:**
   - Keep WCAG AA contrast, `:user-invalid` + ARIA live validation, self-hosted fonts (no tracking scripts), and `SAFE_MAILTO_LENGTH = 1900` in `public/email-composer.js` (prevents truncated `mailto:` bodies on Windows).

---

## Step 5: Pre-Launch Verification Checklist

Run these checks before publishing your fork:

- [ ] **All unit, pack, locate, and composer tests pass:**
  ```bash
  node tests/run_all.mjs
  ```
- [ ] **No leftover brand, `launch-placeholder` or NY deletion-date strings anywhere in the repository**, not only in the HTML (Firebase mode: set your own deletion date in the privacy section):
  ```bash
  grep -rniE "labor ?ethics|launch-placeholder|December 31, 2027" . --exclude-dir=.git --exclude-dir=.local --exclude-dir=node_modules
  ```
  Read every hit. The ones outside the pages are easy to miss: `public/hub.js` and `public/drafts.js` (visitor-facing sentences), `public/chapters.js` (`TRUSTED_HUB_DOMAIN`), `scripts/build_hosting_config.mjs` (chapter host names), `scripts/sync_campaigns.mjs` and `scripts/campaigns-snapshot.json` (canonical source repo metadata), `tools/*.html` (titles, placeholder and privacy addresses), `SECURITY.md`, and `.github/CODEOWNERS` (every rule names the upstream reviewer). Only the attribution and name-use terms in [LICENSE](../LICENSE) and the upstream links in the docs you keep may stay.
- [ ] **Every `copy:` marked passage is rewritten for your deployment.** Run `grep -rn "copy:" public/` and read each hit. `copy:fork` marks the source repository link, US-state framing, and volunteer issue URL; `copy:subdomain`, `copy:coverage`, and `copy:session` mark text tied to the upstream rollout, coverage counts, and legislative calendar (see [CHAPTERS.md §4.5](./CHAPTERS.md#45-copy-that-changes-later-copy-markers)).
- [ ] **Out-of-region visitors go to your own hub, or get no link.** A campaign page links only to the hub named in `<meta name="hub-url">`, and only when that hub is on the page's own site or on `TRUSTED_HUB_DOMAIN` in `public/chapters.js` (`laborethics.org` upstream). Without a trusted hub it shows a plain "outside this region" message with no link. If you run your own hub on another domain, set `TRUSTED_HUB_DOMAIN` to it: that one value also lets your `chapters.json` and `coverage.json` pass their checks, tells `public/nav.js` which hub links carry `?region=`, and names the hosts in `scripts/build_hosting_config.mjs`. Then type a postal code from another region on your campaign page and check where the link goes, or that there is none.
- [ ] **Nothing private is tracked:**
  ```bash
  node tests/test_repo_hygiene.mjs
  ```
  Keep your notes, exports and deployment details in `.local/`, as laid out in [AGENTS.md](../AGENTS.md) section 3.
- [ ] **Local preview tested on desktop and mobile (`360px`):**
  ```bash
  python3 -m http.server 5050 --bind 127.0.0.1 -d public
  ```
  - Test a valid in-region postal code, an out-of-region postal code, and a split-district postal code (if applicable).
  - Verify the pre-filled email subject, greeting, recipients, and "Copy Email Text" button.
- [ ] **If using Static mode:** Confirm in browser DevTools Network tab that zero requests are made to `firebase-config.js`, `/__/firebase/init.json`, or `gstatic.com`.
- [ ] **If using Firebase mode:** Work through [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) (Blaze plan, database and bucket locations, sign-in, bucket CORS, deletion duties), and run both emulator rule tests before deploying:
  ```bash
  npx -y firebase-tools@latest emulators:exec --only firestore --project demo-fork "node tests/test_firestore_rules.mjs"
  npx -y firebase-tools@latest emulators:exec --only storage --project demo-fork "node tests/test_storage_rules.mjs"
  ```
