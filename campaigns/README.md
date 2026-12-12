# Campaigns & Portable Campaign Packs (`campaigns/<slug>/`)

Every campaign in this repository—both active and draft—lives in its own folder under `campaigns/<slug>/`:

| Folder | Status | Contents |
| :--- | :--- | :--- |
| **[`human-review-first/`](./human-review-first/campaign.json)** | **Active** (`/ny/human-review-first/`) | [`campaign.json`](./human-review-first/campaign.json) (portable CC0 Campaign Pack) + [`RESEARCH.md`](./human-review-first/RESEARCH.md) (primary-source dossier) |
| **[`ghost-jobs/`](./ghost-jobs/README.md)** | **Draft / Scoping** | [`README.md`](./ghost-jobs/README.md) (4-pillar statutory rubric) + [`RESEARCH.md`](./ghost-jobs/RESEARCH.md) (empirical & legislative dossier; no `campaign.json` yet) |

A **Campaign Pack** (`campaign.json`) separates *what a campaign is asking for* from *the website code* (`public/`) and *the state/country lawmaker directory* (`public/regions/`), so organizers can share a policy campaign across states or countries without bundling executable code.

---

## What Goes Inside a Campaign Pack

Each pack lives at `campaigns/<slug>/campaign.json` (or `campaign.json` at the root of a standalone campaign repository) and contains **plain text and `https://` URLs only**:

- `schemaVersion`: `1`
- `slug`: lowercase hyphenated identifier (must match folder name, e.g. `human-review-first`)
- `title`, `headline`, `summary`: plain-text campaign overview
- `license`: SPDX identifier (recommended: `CC0-1.0` so advocates and legislative staffers can reuse text freely)
- `lastVerified`: `YYYY-MM-DD` date when every source URL and policy summary was last checked (packs older than 180 days are flagged as stale)
- `recommendedMode`: `"static"` (recommended default for zero PII) or `"firebase"`
- `proposals`: ordered list of `{ title, body }` statutory demands
- `evidence`: list of `{ entity, subtitle?, requirement, finePrint, sources: [{ label, url, readDate? }] }` — **every named entity must cite at least one live `https://` primary source**
- `letter`: `{ subject, body }` region-neutral constituent email template
- `companyOptions` *(optional)*: `{ value, label }` choices for Firebase intake dropdowns

*(Draft folders inside `campaigns/` that do not yet have a `campaign.json` are skipped automatically by `tests/test_campaign_pack.mjs` until promoted.)*

---

## How to Share a Campaign Decentrally

1. Create or update `campaigns/<your-slug>/campaign.json` (or publish a standalone GitHub repo with `campaign.json` at its root).
2. Validate it locally before pushing:
   ```bash
   node tests/test_campaign_pack.mjs
   ```
3. Add the GitHub repository topic **`laborethics-campaign`** (and if you also host a live independent site using the platform, tag your site repo **`laborethics-site`**).

---

## How to Inspect & Reuse Someone Else's Campaign Pack Safely

Because `laborethics.org` does **not** maintain a central directory or vouch for outside repos, every organizer verifies community packs locally:

1. Open [`tools/browse-campaigns.html`](../tools/browse-campaigns.html) in your browser (it works directly via `file://` or localhost and is **never** deployed to `public/`).
2. Search GitHub topic **`laborethics-campaign`**, fetch any `owner/repo`, or open a downloaded `.json` file.
3. Confirm the validator shows **`VALID DATA-ONLY PACK`**, check the `lastVerified` date, click through every `https://` primary-source link yourself, and adapt the text to your local statutes before publishing on your own domain.

### Built-In Safety Rules (`public/campaign.js`)
- **No executable code:** Refuses HTML tags (`<script>`, `<a>`, `<iframe>`, etc.) and `javascript:` links anywhere in the JSON.
- **Primary sources required:** Refuses any evidence row without at least one `https://` source URL.
- **Freshness tracking:** Flags packs whose `lastVerified` date is missing, invalid, or older than 180 days.
