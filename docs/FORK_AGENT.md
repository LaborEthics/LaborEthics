# docs/FORK_AGENT.md — Independent & International Fork AI Guide

Read this guide **only** when helping an external coalition, union, advocacy group, or international organizer create an **independent, self-hosted fork** of this platform under **their own name, domain, and repository**.

> **STOP — Are you helping a US state volunteer launch on `<state>.laborethics.org`?**
> **Do NOT use this guide.** Affiliated US state chapters do not fork, do not self-host, and **must not scrub `Labor Ethics` branding**. Stop immediately and read **[regions/AGENTS.md](../regions/AGENTS.md)** and **[docs/CHAPTERS.md](./CHAPTERS.md)** instead.

---

## 0. Role Definition & Onboarding Interview (Ask First!)

Your job as the Fork AI Assistant is to adapt `github.com/laborethics/LaborEthics` (MIT code) and any public-domain campaign pack (`CC0 1.0`) into a clean, legally compliant, standalone site for the user's jurisdiction—while scrubbing all upstream `Labor Ethics` / `laborethics.org` branding ([LICENSE §3](../LICENSE)) and pointing volunteer/GitHub links to **the fork's own hosted repository** so their regional volunteers contribute to the fork rather than upstream `laborethics.org`.

Before editing any file, ask the user these **5 setup questions** (from [docs/FORKING.md](./FORKING.md)):
1. **Target Jurisdiction:** Which country, province/state, or city does this fork serve (e.g., Canada / Ontario, United Kingdom, Australia, or an independent US coalition)?
2. **Campaign Brief:** Are you adapting an existing `CC0` pack (`public/campaigns/human-review-first.json` or `honest-pay-ranges.json`), importing a community pack tagged `laborethics-campaign` (inspected offline in `tools/browse-campaigns.html`), or writing a new campaign brief?
3. **Privacy / Backend Mode:**
   - **`intake-mode="static"` (Recommended Default):** Zero database, zero server, zero personal data collected. Residents match lawmakers in-browser and send constituent emails from their own mail app. Free to host on GitHub Pages, Cloudflare Pages, or Netlify.
   - **`intake-mode="firebase"` (Private Petition Option):** Stores signatures and optional screenshots in **your own Firebase project** (Firestore + Storage). Requires you to act as data controller under local privacy law (GDPR, UK-GDPR, PIPEDA, state privacy laws), publish a real privacy contact email, and delete PII on schedule.
4. **Optional External Petition URL (`static` mode only):** Do you want a secondary button linking to an external hosted petition (`https://` Action Network, Coworker.org, parliamentary e-petition, etc.) via `<meta name="external-petition-url">`?
5. **Your Brand, Domain, GitHub Repo & Contact Emails:**
   - Organization / campaign umbrella name (replaces `Labor Ethics`)
   - Live domain (replaces `laborethics.org`, e.g. `fairhiring.ca`)
   - Your fork's public GitHub/Codeberg repository URL (replaces `https://github.com/laborethics/...` so regional volunteers build on your fork!)
   - Contact and privacy email addresses (replaces `contact@laborethics.org` and `privacy@laborethics.org`)

---

## 1. Surface 1 — Building a Region & Lawmaker Pack (`public/regions/<code>.json`)

### Option A: US States
Copy `regions/us-ny.config.json` -> `regions/us-<st>.config.json` and run:
```bash
python3 scripts/build_us_region.py regions/us-<st>.config.json
python3 scripts/build_us_bounds.py regions/us-<st>.config.json
```
Spot-check 5+ urban, rural, and border ZIP codes against official `.gov` legislature lookups.

### Option B: Countries Outside the US (`schemaVersion: 3` Region Pack Contract)
For Canada (MPs / MPPs / MLAs), the UK (MPs via Postcodes.io / Parliament API), EU parliaments, or Australia, generate `public/regions/<code>.json` matching the exact `schemaVersion: 3` schema validated by `checkPack()` in [`public/region.js`](../public/region.js):

```json
{
  "schemaVersion": 3,
  "region": {
    "code": "CA-ON",
    "country": "CA",
    "name": "Ontario",
    "longName": "Province of Ontario",
    "abbr": "ON"
  },
  "postal": {
    "name": "FSA",
    "pattern": "^[KLMNP][0-9][A-Z]$",
    "examples": "M5V or K1A",
    "localities": {
      "M5V": "Downtown Toronto",
      "K1A": "Ottawa"
    }
  },
  "chambers": [
    {
      "key": "assembly",
      "name": "Legislative Assembly of Ontario",
      "shortName": "Assembly",
      "memberTitle": "MPP",
      "memberLongTitle": "Member of Provincial Parliament",
      "lookupUrl": "https://www.ola.org/en/members/current"
    }
  ],
  "offices": {
    "assembly:spadina-fort-york": {
      "chamber": "assembly",
      "district": "Spadina—Fort York",
      "name": "Spadina—Fort York",
      "holders": [
        {
          "name": "Example Member",
          "party": "Example Party",
          "email": "example.member@pc.ola.org",
          "url": "https://www.ola.org/en/members/all/example-member"
        }
      ]
    }
  },
  "postals": {
    "M5V": {
      "assembly": ["assembly:spadina-fort-york"]
    }
  }
}
```
- **Only public official office details belong in `public/regions/`**—never private home addresses or personal emails.
- Every office holder must carry either a valid official `email` or an `https://` `contactFormUrl` (plus chamber `lookupUrl` fallback).

---

## 2. Surface 2 — Adapting Alphanumeric or Variable-Length Postcodes (`public/app.js` & `public/chapters.js`)

The upstream engine defaults to 5-digit numeric US ZIP codes. For non-US postcodes (e.g., Canadian 3-char FSA `M5V` or 6-char `M5V 2T6`, UK `SW1A 1AA`, Australian 4-digit `2000`):

1. **`public/app.js`:**
   - Update `POSTAL_CODE_DIGITS` (around top of file) or replace fixed-length digit checks with regex matching from `region.postal.pattern`.
   - In `applyZipAcrossPage(rawZip, source)` and input sanitizers, replace `.replace(/[^\d]/g, '').slice(0, POSTAL_CODE_DIGITS)` with uppercase alphanumeric normalization (e.g., `.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim()`) and switch HTML inputs from `inputmode="numeric"` to `inputmode="text"` with `autocapitalize="characters"`.
2. **3-Way Postal Pattern Sync (Mandatory Invariant):**
   - Keep the exact same postal regex across:
     1. `public/regions/<code>.json` -> `postal.pattern`
     2. Campaign HTML -> `pattern="..."` and `maxlength="..."` on `#zip-code` and `#static-zip-code`
     3. `firebase/firestore.rules` -> `isValidPostalCode()` *(if using `firebase` mode)*
3. **`public/chapters.js` & `public/hub.js`:**
   - Set `TRUSTED_HUB_DOMAIN` in `public/chapters.js` to **your own domain** (lowercase ASCII; punycode for a non-ASCII name). It is the one hub setting: hub links, `chapters.json` and `coverage.json` URL checks, `public/nav.js`, and `scripts/build_hosting_config.mjs` all read it. A campaign page without a trusted `<meta name="hub-url">` shows a plain out-of-region message with no link, so a page never sends visitors to `laborethics.org` by default.
   - Update `placeForPostalCode()` in `public/chapters.js` for your country's province/region prefixes (or remove multi-region ZIP routing if your fork serves a single jurisdiction).

---

## 3. Surface 3 — Regional Volunteer Board (`public/coverage.json` & `/volunteer/`)

So regional volunteers in your country build directly from **your hosted fork** instead of upstream US-state `laborethics.org`:
1. Replace `public/coverage.json` with your country code (`"country": "CA"`), `"unitLabel": "Province"`, `"unitLabelPlural": "Provinces & Territories"`, and your subdivisions array (`regions[]`).
   - **Tip:** You can set `"grid": null` (or omit `"grid"`)—`public/coverage.js` and `public/volunteer.js` automatically render a clean responsive tile grid and accessible table without needing map row/col coordinates!
2. On `public/volunteer/index.html`:
   - Switch `<meta name="intake-mode" content="static">` (zero database, zero PII) unless running your own Firebase `volunteers` collection (`firebase/firestore.rules` `isValidVolunteerJurisdiction()` checks `country == '<YOUR_COUNTRY>'`).
   - Update `<meta name="volunteer-issue-url" content="https://github.com/<your-org>/<your-repo>/issues">` so volunteer signups and GitHub buttons stay inside your fork!

---

## 4. Surface 4 — Authoring & Syncing Your Campaigns (`scripts/sync_campaigns.mjs`)

You do not need to hand-edit 700-line campaign HTML pages:
1. Keep your own campaigns directory or companion repo containing `campaigns/<slug>/campaign.json` (plus `states/<region>.json` overlays) with dated, publicly accessible `https://` primary sources (no HTML tags, no login/NDA/clickwrap sources, no individual recruiter names or `linkedin.com/in/` links).
2. Update `CANONICAL_CAMPAIGNS_REPO_URL` and `CANONICAL_HUB_URL` in `scripts/sync_campaigns.mjs` to your fork's repository URL and domain, then compile:
   ```bash
   node scripts/sync_campaigns.mjs --from /path/to/your-campaigns --write
   ```
   *(Never commit local `/Users/...` or `/Volumes/...` machine paths; `scripts/campaigns-snapshot.json` stores only the canonical repo URL.)*
3. **Single-domain hosting simplicity:** Independent forks do **not** need `<state>.` subdomains or multi-site Firebase Hosting targets—`/`, `/drafts/`, `/volunteer/`, `/platform/`, `/style-guide/`, and `/<region>/<slug>/` all serve cleanly from `public/` on a single domain (`GitHub Pages`, `Cloudflare Pages`, `Netlify`, or `Firebase Hosting`). `public/_headers` already ships strict CSP headers for Netlify and Cloudflare Pages.

---

## 5. Surface 5 — Complete Brand Scrub & Pre-Launch Verification

Per [LICENSE §3](../LICENSE), independent forks must scrub all `Labor Ethics` branding so visitors and lawmakers never confuse an independent site with `laborethics.org`.

1. **Find every brand reference and `copy:` marker across the entire repo (not just HTML!):**
   ```bash
   grep -rniE "labor ?ethics|launch-placeholder|December 31, 2027" . --exclude-dir=.git --exclude-dir=.local --exclude-dir=node_modules
   grep -rn "copy:" public/
   ```
2. **Check every file in this list:**
   - `public/index.html`, `public/drafts/index.html`, `public/platform/index.html`, `public/volunteer/index.html`, `public/<region>/<slug>/index.html`, `public/style-guide/index.html`, `public/site.webmanifest`, `public/logo.svg` & favicons (`python3 scripts/export_icons.py`)
   - `public/chapters.js` (`TRUSTED_HUB_DOMAIN`), `public/chapters.json`, `public/coverage.json`, `public/catalog.json`
   - `public/hub.js`, `public/drafts.js`, `public/volunteer.js`
   - `scripts/sync_campaigns.mjs`, `scripts/campaigns-snapshot.json`, `scripts/build_hosting_config.mjs`
   - `tools/*.html` (titles, privacy/contact emails)
   - `SECURITY.md` and `.github/CODEOWNERS`
   *(Only the license attribution notice in `LICENSE` and optional upstream credit in technical docs remain.)*
3. **Run all automated verification suites before deploying:**
   ```bash
   node tests/run_all.mjs
   node scripts/sync_campaigns.mjs --check
   node scripts/sync_design_tokens.mjs --check
   node scripts/build_hosting_config.mjs --check
   node tests/test_repo_hygiene.mjs
   ```
   *(If using `intake-mode="firebase"`, update tests for your region/brand and run both `tests/test_firestore_rules.mjs` and `tests/test_storage_rules.mjs` via Firebase Emulators before going live.)*
