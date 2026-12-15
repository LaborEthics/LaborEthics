# regions/AGENTS.md — US State Chapter Volunteer Guide (`US-XX`)

Read this guide when helping **1 to 3 local volunteers** launch or maintain an affiliated **Labor Ethics** US state chapter (`<state>.laborethics.org`, such as `ny.laborethics.org` or `oh.laborethics.org`) and build that state's verified lawmaker directory (`regions/us-<st>.config.json` -> `public/regions/us-<st>.json`).

> **STOP — Check who you are helping first:**
> - **Creating an independent site under another organization's name, or outside the United States?** Stop reading this file and load **[docs/FORK_AGENT.md](../docs/FORK_AGENT.md)** + **[docs/FORKING.md](../docs/FORKING.md)** instead.
> - **Only researching policy briefs, sharing fine-print receipts, or writing the ~30-line `states/us-<st>.json` state law summary?** Work in **`github.com/laborethics/campaigns`** using its root `AGENTS.md`—zero code or Python scripts required.

---

## 0. How US State Chapters Work (Zero Self-Hosting, Simple 1–3 Person Roles)

Launching a state chapter has been stripped down so volunteers never wrestle with web servers, domains, or 700-line HTML templates:

1. **Central static hosting on `<state>.laborethics.org` (zero web servers for volunteers):**
   - Labor Ethics compiles and hosts `laborethics.org` and every verified state chapter subdomain (`<st>.laborethics.org`) centrally from reviewed pull requests in **`github.com/laborethics/LaborEthics`**.
   - State volunteers **never** buy domains, manage DNS, pay hosting bills, or hand-edit `public/<st>/<slug>/index.html` (which `scripts/sync_campaigns.mjs` compiles automatically).
2. **Keep `Labor Ethics` branding intact:**
   - Affiliated US state chapters run under the shared **"Labor Ethics · \<State\> Chapter"** banner per [docs/CHAPTERS.md](../docs/CHAPTERS.md) and [docs/CHAPTER_AGREEMENT.md](../docs/CHAPTER_AGREEMENT.md). **Never scrub `Labor Ethics` or `laborethics.org`** when helping a US state chapter.
   - **Independent volunteer status:** A state chapter is an independent local volunteer team (not a legal partner, employee, or agent) and has **no authority to solicit/accept donations, open bank accounts, sign contracts, or endorse political candidates** under the Labor Ethics name (`docs/CHAPTER_AGREEMENT.md` §1).
3. **Zero-database `static` mode by default (optional chapter Firebase later):**
   - **Default (`intake-mode="static"`):** Every new chapter starts with **zero database and zero personal data stored**. Constituents enter their 5-digit ZIP code in-browser, match their State Senator and Representative/Assemblymember locally, and open a pre-filled email in their own mail app or official legislative web form. Volunteers need **zero cloud accounts and zero privacy-officer overhead**.
   - **Optional (`intake-mode="firebase"`):** Only if a state team explicitly decides to collect constituent petition signatures/screenshots does that team create **its own** Firebase project (see Section 4 below and [docs/FIREBASE_SETUP.md](../docs/FIREBASE_SETUP.md)). Supporter data goes exclusively to that chapter's Firebase project—never to the hub maintainer's database.
4. **How the 3 State Chapter Roles Fit Together (1 Solo Volunteer Can Start!):**
   - A state chapter team has **1 to 3 local volunteers** across three clear roles. **One solo volunteer can cover Roles 1–3 temporarily to launch their state** (`"shared"` role slots on `/volunteer/`), then hand off roles as a 2nd or 3rd volunteer joins:
     - **Role 1 — Chapter Co-Lead:** Signs up on `/volunteer/` (or opens Issue Form `03-launch-in-my-state.yml` in `laborethics/campaigns`), agrees to [docs/CHAPTER_AGREEMENT.md](../docs/CHAPTER_AGREEMENT.md), tracks the state legislature's session calendar, and leads local outreach/briefings.
     - **Role 2 — Policy, Drafts & Lawmaker Verification:** Works in **`github.com/laborethics/campaigns`** (guided by its `AGENTS.md`) to check current state statutes on official `.gov` sites, verify key legislative committee URLs, and write the ~30-line `campaigns/<slug>/states/us-<st>.json` file.
     - **Role 3 — Technical & Region Pack *(THIS GUIDE)*:** Works here in **`github.com/laborethics/LaborEthics`** (`regions/`) to generate `public/regions/us-<st>.json` + `us-<st>.bounds.json` from official OpenStates + US Census data and spot-check sample ZIP codes against official `.gov` district lookups.

### Interactive AI Starter Check (Ask the Volunteer First)
When a state volunteer asks for help, confirm:
1. **Which state (`US-XX`) and which `"ready"` campaign (e.g., `human-review-first`) are you preparing?**
2. **Do you want to keep your personal email private in git commits?** *(If yes, tell them before their first commit to turn on GitHub's `Keep my email addresses private` setting and run `git config user.email "<id>+<handle>@users.noreply.github.com"`.)*
3. **Are you launching in the standard zero-database `static` mode** (recommended), or also connecting an optional chapter-owned Firebase project?

---

## 1. Step-by-Step Walkthrough: Building & Verifying a State Region Pack (`US-XX`)

### Step 1: Read Preliminary Chamber Notes & Known State Quirks
Read [docs/research/README.md](../docs/research/README.md) and your state's entries in [docs/research/US_CHAMBERS.md](../docs/research/US_CHAMBERS.md). Treat `docs/research/` strictly as an unverified lead sheet—never publish without checking official `.gov` pages live. Watch specifically for these structural quirks:

| Quirk Category | States / Jurisdictions Affected | What You Must Check |
| :--- | :--- | :--- |
| **Unicameral legislature** | `NE`, `DC` | `chambers[]` has **1** chamber entry instead of 2. Confirm exact `memberTitle` (`Senator` in NE; `Councilmember` in DC; also at-large vs. ward seats in DC). |
| **Multi-member districts** | `AZ`, `ID`, `MD` (House subdistricts), `ND`, `NH`, `NJ`, `SD`, `VT`, `WA`, `WV` (check post-redistricting single-member transition) | One district maps to **2+ seat holders** in `holders[]`. Confirm `build_us_region.py` captures all seats in each district without overwriting one member with another, and verify `email-composer.js` addresses all matched district members cleanly. |
| **Named or lettered district IDs** | `AK` (Senate `A`–`T`), `MA` (`1st Suffolk`, etc.), `NH` (county + number + floterials), `VT` (`Chittenden-13`), `ME` (non-voting tribal seats) | Census TIGER `SLDU`/`SLDL` codes (`GEOID`) sometimes format named districts differently from OpenStates district strings. Inspect every unmatched-district warning emitted by `build_us_region.py`! |
| **Web-form-only chambers (no public `mailto:` addresses)** | `CA`, `FL` House, `MO` Senate, `NJ`, `PA` House, `SC`, `TX`, `WA` | Many state chambers hide member email addresses behind per-member or chamber-wide web contact forms (often gated by street address + CAPTCHA). Never invent or scrape guessed email patterns! Leave `email` empty on form-only offices and ensure `contactFormUrl` / chamber `lookupUrl` points to the official `.gov` contact page (`public/app.js` automatically switches the UI to copy-fields + official contact form handoff!). |
| **Seat-level / generic inbox addresses** | `IN` (`s12@iga.in.gov` / web form), `OH` (`rep01@ohiohouse.gov`, `sd01@ohiosenate.gov`) | Verify on the official `.gov` member page that seat-numbered addresses are the active public constituent channel. |

---

### Step 2: Verify Official State Legislature Websites Live
Open your state legislature's official `.gov` website and confirm:
1. Official chamber names (e.g., `General Assembly`, `House of Delegates`, `State Assembly`, `House of Representatives`, `State Senate`).
2. Official member titles (`Senator`, `Representative`, `Assemblymember`, `Delegate`).
3. Official "Find My Legislator" street-address lookup URLs (`lookupUrl`) for each chamber—critical for constituents whose 5-digit ZIP code crosses district boundaries.
4. Any recent redistricting maps (e.g., 2024/2026 court-ordered redraws in `OH`, `WI`, `GA`, `NC`, `AL`, `LA`, `NY`) or vacant seats from special elections.

---

### Step 3: Create `regions/us-<st>.config.json`
Copy [`regions/us-ny.config.json`](./us-ny.config.json) to `regions/us-<st>.config.json` (lowercase 2-letter USPS code, e.g., `regions/us-oh.config.json`). Every field below is required unless marked optional:

```json
{
  "region": {
    "code": "US-OH",
    "country": "US",
    "name": "Ohio",
    "longName": "State of Ohio",
    "abbr": "OH"
  },
  "postal": {
    "name": "ZIP",
    "pattern": "^4[3-5][0-9]{3}$",
    "examples": "43215 or 44114",
    "localities": {
      "430": "Central Ohio",
      "432": "Columbus",
      "441": "Cleveland",
      "452": "Cincinnati"
    }
  },
  "source": {
    "openStatesSlug": "oh",
    "censusFips": "39"
  },
  "chambers": [
    {
      "key": "upper",
      "name": "Ohio Senate",
      "shortName": "Senate",
      "memberTitle": "Sen.",
      "memberLongTitle": "State Senator",
      "lookupUrl": "https://www.ohiosenate.gov/members/district-map",
      "source": {
        "openStatesChamber": "upper",
        "censusLayer": "sldu"
      }
    },
    {
      "key": "lower",
      "name": "Ohio House of Representatives",
      "shortName": "House",
      "memberTitle": "Rep.",
      "memberLongTitle": "State Representative",
      "lookupUrl": "https://www.ohiohouse.gov/members/district-map",
      "source": {
        "openStatesChamber": "lower",
        "censusLayer": "sldl"
      }
    }
  ]
}
```
- **Check `postal.pattern` carefully:** Include any genuine out-of-range border ZIP anomalies (like Fishers Island `06390` in NY `^(06390|1[0-4][0-9]{3})$`) and verify against `placeForPostalCode()` in `public/chapters.js` and `tests/test_chapters.mjs`.

---

### Step 4: Run the Offline Region & Boundary Builders
From the `laborethics/LaborEthics` repository root:

```bash
python3 scripts/build_us_region.py regions/us-<st>.config.json
python3 scripts/build_us_bounds.py regions/us-<st>.config.json
```

- `build_us_region.py` downloads official OpenStates people data + US Census ZCTA-to-legislative-district relationship tables and writes `public/regions/us-<st>.json`.
- `build_us_bounds.py` builds quantized district boundary polygons into `public/regions/us-<st>.bounds.json` so visitors in split-district ZIP codes can resolve their exact district client-side with zero external API call (`public/district-locate.js`).
- **Read every warning printed to the terminal:** investigate any district with `0` holders (confirm whether it is a genuine current vacancy on the official `.gov` site vs. a district-name mismatch), any holder missing both `email` and `contactFormUrl`, or any unexpected ZIP count.

---

### Step 5: Hand-Verify at Least 5 Real ZIP Codes Against Official `.gov` Lookups
Never trust upstream bulk data blindly. Test at least **5 real ZIP codes** in your generated `public/regions/us-<st>.json` against your state legislature's official `.gov` lookup:
1. **Two dense urban ZIP codes** (usually split across 2–4 House/Senate districts — verify all overlapping districts appear).
2. **Two rural or small-town ZIP codes** (usually 1-to-1 district matches).
3. **One state-border ZIP code** (confirm only in-state districts are matched and `postal.pattern` accepts it).

Confirm member names, party/district numbers, and email addresses or `contactFormUrl` links match the live `.gov` roster, then update your state's row in [`docs/research/README.md`](../docs/research/README.md) from preliminary to verified (with today's `YYYY-MM-DD` verification date).

---

### Step 6: Pair With Your ~30-Line State File in `laborethics/campaigns`
If a Policy co-lead hasn't written it yet, open **`github.com/laborethics/campaigns`** (following its root `AGENTS.md`, Workflow D) and add `campaigns/<slug>/states/us-<st>.json` (~30 lines covering your state's statutory gap, dated `.gov` source, official committee links, and `"intake": { "mode": "static" }`).
- Use `"rolloutStatus": "verifying"` before volunteer confirmation, or `"live"` once coordinated with maintainers.

---

## 2. Optional Advanced Path: Chapter-Owned Firebase Petition Custody

**Skip this section completely if launching in the recommended `static` mode.**

If your state chapter explicitly chooses to collect constituent signatures and screenshots (`"intake": { "mode": "firebase" }` in `states/us-<st>.json`):
1. Follow [docs/FIREBASE_SETUP.md](../docs/FIREBASE_SETUP.md) to create **your chapter's own** Firebase project (Firestore + Storage, domestic US location, PITR/backups off, Storage soft-delete cleared). Your state chapter acts as the sole, independent data controller (`docs/CHAPTER_AGREEMENT.md` §4).
2. Commit your chapter's public Firebase web config identifiers at `public/<st>/<slug>/firebase-config.js` (modeled on `public/ny/human-review-first/firebase-config.js`, with `USE_FIREBASE_EMULATORS = false` and your chapter's distinct `projectId`).
3. **Never edit root `firebase/firestore.rules` or `firebase/storage.rules`!** Root rules belong exclusively to the official NY/hub project so your state's constituent PII can never accidentally write into the maintainer's database. Instead, when `scripts/sync_campaigns.mjs` runs, it automatically generates isolated rules tailored to your state's `postal.pattern` at:
   - `firebase/chapters/<st>-<slug>.firestore.rules`
   - `firebase/chapters/<st>-<slug>.storage.rules`
   Deploy those generated rules directly to your chapter's Firebase project (`--project <YOUR_CHAPTER_PROJECT_ID>`), and triage/redact/erase submissions locally on `127.0.0.1:5055` using `tools/manage-submissions.html` (never open or download suspected illegal/contraband Storage uploads locally; see `SECURITY.md`).

---

## 3. Verification & PR Checklist Before Submitting

Run from the root of `laborethics/LaborEthics`:

```bash
node tests/test_region_pack.mjs
node tests/run_all.mjs
```

Confirm before opening your pull request:
- [ ] `public/regions/us-<st>.json` (and `us-<st>.bounds.json`) passes all checks in `node tests/test_region_pack.mjs`.
- [ ] Zero edits were made to shared engine files (`public/*.js`, `public/styles.css`, `public/style-guide/`, `docs/PRODUCT.md`, or root `firebase/*.rules`).
- [ ] `Labor Ethics` branding was kept intact, and zero personal paths (`/Users/...`, `/Volumes/...`) or private volunteer emails/names were written into tracked files (`node tests/test_repo_hygiene.mjs`).
- [ ] At least **1 state volunteer** has signed up on `/volunteer/` (or via Issue Form `03-launch-in-my-state.yml`) and agreed to [docs/CHAPTER_AGREEMENT.md](../docs/CHAPTER_AGREEMENT.md).
