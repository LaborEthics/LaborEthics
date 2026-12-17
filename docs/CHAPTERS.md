[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · **Chapters** · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# State Chapters & the Unified Platform Plan

> **Status: Approved direction, Phase 1 in progress (December 2026).**
> This document records *why* Labor Ethics is moving from "one site plus disconnected forks" to "one public hub plus US state chapters on `<state>.laborethics.org`", every decision made along the way, the risks we found when we double-checked the plan, and the exact build phases. It is written for maintainers, prospective chapter organizers, and AI coding assistants. Anything marked **Phase 2** or **Open** is **not built yet**—do not describe it as live.

---

## 1. The Problem We Are Solving

### 1.1 Visitors could not tell the advocacy site from the software project

The old `laborethics.org` homepage tried to speak to two audiences at once:

- **Job seekers and voters** who arrive from Reddit or LinkedIn and want to act on a campaign in under a minute.
- **Organizers and developers** who want the MIT-licensed code and CC0 campaign briefs.

The top navigation's **"Start a Campaign"** button and the half-page "Two Open-Source Building Blocks" section read, to an ordinary visitor used to Change.org, like *"anyone can post a petition here."* That is false—`laborethics.org` publishes only researched legislative campaigns—and it invited confusion about who stands behind a campaign.

### 1.2 Sister campaigns in other states lived in total isolation

Under the old [FORKING.md](./FORKING.md) model, a Californian who wanted to run the same video-interview campaign had to:

1. Fork the repo, rebuild the region pack, and edit the copy.
2. Buy their own domain and set up their own hosting.
3. Strip every trace of Labor Ethics branding (required by [LICENSE §3](../LICENSE)).

The result: two near-identical campaigns with no link between them, no shared improvements, and a New York page that told a California visitor only *"enter a NY ZIP code"*—a dead end for the many out-of-state people who click a viral link.

### 1.3 What we want instead

- A visitor-first public hub that answers *"What is this issue, and where do I act in my state?"*
- US state chapters that look and feel like one platform, run by local organizers, without the maintainer having to host, moderate, or hold data for every state.
- One shared open-source codebase where every chapter's fixes and verified state data flow back to everyone.
- Countries outside the US continue to fork independently under their own brand.

---

## 2. Decisions

| # | Decision | Status | Notes |
|---|---|---|---|
| D1 | Use the `<state>.laborethics.org` subdomain pattern for US state chapters (`ny.laborethics.org`, `ca.laborethics.org`, …). | **Decided** | Matches how voters think ("my state's page") and keeps one brand. |
| D2 | `laborethics.org` becomes a visitor-first landing page: what Labor Ethics does, active chapters, a "find your state" ZIP lookup, state campaign flow, and links to `/drafts/` and `/platform/`. | **Decided** | Built in Phase 1. |
| D3 | The open-source and organizer pitch moves to `laborethics.org/platform/`, which links to GitHub for code and docs. | **Decided (recommended default)** | A short web page is friendlier to non-technical organizers than a README. GitHub stays the source of truth for code. |
| D4 | The maintainer runs New York and manages DNS; other US states are run by chapter organizers. | **Decided** | |
| D5 | Countries outside the US fork the repo onto their own domain and brand, exactly as [FORKING.md](./FORKING.md) describes. | **Decided** | Unchanged. |
| D6 | Out-of-state ZIP routing (former "Option C") on every chapter page and on the hub. | **Decided** | Built in Phase 1. |
| D7 | National ZIP lookup (former "Option D") **routes only to verified chapters**; it never emails lawmakers from unverified state data. | **Decided** | See §7. |
| D8 | Content-control model for chapters: **single shared repository with pull-request review** (Model 1) vs. pure DNS delegation (Model 2). | **Decided — Model 1** | Shared upstream repository with PR review and `.github/CODEOWNERS` (§5). |
| D9 | Hosting model for chapters: central hosting deployed from the shared repo (H1) + federated per-chapter Firebase project custody via `<meta name="firebase-config">`. | **Decided — H1 + federated custody** | Static hosting from shared repo; any chapter petition writes only to its own Firebase project (§6). |
| D10 | Timing: two phases (visitor-facing changes before the January 2027 session; subdomain move after launch). | **Decided (recommended default)** | Moving NY's URL a few weeks before session risks breaking links already shared. |
| D11 | Reserve live hosted subdomains strictly for US state chapters (`<st>.laborethics.org`); serve multi-letter functional subdomains (`www.`, `volunteer.`, `design.`, `platform.`) as stateless `301` edge redirects to apex paths on `laborethics.org`. | **Decided** | Avoids extra Hosting targets, preserves relative asset paths (`./style-guide.css`, `./tokens.json`), and prevents collision with 2-letter USPS codes (§4). One narrow future exception is approved for `contribute.laborethics.org` in Phase B of [PARTICIPATION.md](./PARTICIPATION.md) (§12, O5). |

---

## 3. How the Network Works & Two Paths for Organizers

`laborethics.org` is the public visitor hub: it introduces the issues and routes US visitors by ZIP code to verified state campaigns on `<state>.laborethics.org` (starting with New York as the first state campaign).

For anyone looking to launch a campaign elsewhere, there are **two organizer paths** (replacing the old model where every US state had to fork in isolation). [LICENSE §3](../LICENSE), [AGENTS.md](../AGENTS.md), [FORKING.md](./FORKING.md), and [AI_GUIDE.md](./AI_GUIDE.md) have been updated to match:

| Organizer Path | Where it lives | Brand | Who runs it | Who holds supporter data | How it joins |
|---|---|---|---|---|---|
| **US State Chapter** | `<st>.laborethics.org` | "Labor Ethics · \<State\> Chapter" | 1–3 local state volunteers (zero web hosting) | The chapter itself, if it collects anything (static mode collects nothing) | Written chapter agreement (§8) + listing in `public/chapters.json` + DNS record |
| **Independent Fork** | Fork owner's own domain | Fork owner's own brand (Labor Ethics name scrubbed) | Anyone, anywhere | Fork owner | No permission needed (MIT + CC0) |

Rules that follow from this:

- **Only `laborethics.org` and listed chapters may use the name.** A deployment may say "Labor Ethics" only if it is the hosted hub or a state chapter listed in `public/chapters.json` with a signed chapter agreement. Everyone else must scrub the brand, as before.
- **Chapters are not endorsements of every word.** Each state chapter page names its organizers (collective credit is fine) and its own contact address.
- **Campaigns outside the US are always independent forks.** The subdomain system is for US states (and, if ever needed, US territories) only.

---

## 4. Domain, Subdomain & URL Map

### 4.1 Phase 1 — Single-Origin Launch (Before January 2027 Session)

| URL | Audience | Content |
|---|---|---|
| `laborethics.org/` | Voters, job seekers | What Labor Ethics does, active chapters, "find your state" ZIP lookup, state campaign flow, and draft-proposals link (`public/index.html`) |
| `laborethics.org/drafts/` | Volunteers, job seekers | Draft proposals in research before asking state lawmakers to act (`public/drafts/index.html`) |
| `laborethics.org/drafts/<slug>/` | Volunteers, job seekers, reporters | Generated Brief Dossier for each campaign: asks, sources, open questions, and status by state (`public/drafts/<slug>/index.html`, compiled by `scripts/sync_campaigns.mjs`; see [PARTICIPATION.md](./PARTICIPATION.md)) |
| `laborethics.org/ny/human-review-first/` | NY constituents | **Unchanged** live NY campaign (`public/ny/human-review-first/index.html`, no link breakage) |
| `laborethics.org/volunteer/` | Prospective state leads & contributors | State coverage board (`1–3` co-leads per state, `?region=US-XX` prefill) & private volunteer signup (`public/volunteer/index.html`) |
| `laborethics.org/platform/` | Organizers, developers | Open-source building blocks, US state chapters vs. independent forks (`public/platform/index.html`) |
| `laborethics.org/style-guide/` | Designers, contributors | Interactive design system workbench, `tokens.json`, and `components.json` (`public/style-guide/index.html`) |

Public same-origin JSON data endpoints served from `public/`:
- `laborethics.org/chapters.json` (verified chapter registry)
- `laborethics.org/coverage.json` (PII-free 50-state/DC volunteer coverage & role states)
- `laborethics.org/catalog.json` (synced campaign pipeline manifest: ready, draft, and scoping status + per-state targeting, read by `hub.js` and `drafts.js`)
- `laborethics.org/campaigns/<slug>.json` (synced pure CC0-1.0 Campaign Packs compiled from `github.com/laborethics/campaigns`)
- `laborethics.org/style-guide/tokens.json` & `laborethics.org/style-guide/components.json` (design tokens & component registry)

### 4.2 Phase 2 — State Chapter Subdomains (Post-Launch Cutover)

| URL | Content |
|---|---|
| `laborethics.org/` | Visitor hub (unchanged) |
| `laborethics.org/drafts/`, `laborethics.org/volunteer/`, `laborethics.org/platform/`, `laborethics.org/style-guide/` | Canonical shared project pages on apex (unchanged) |
| `ny.laborethics.org/human-review-first/` | NY campaign, moved here |
| `laborethics.org/ny/human-review-first/` | Permanent **301 redirect** to `https://ny.laborethics.org/human-review-first/` |
| `ca.laborethics.org/human-review-first/` *(example)* | Verified California chapter campaign, only once a CA chapter is verified and listed in `public/chapters.json` |
| `<st>.laborethics.org/{drafts,platform,volunteer,style-guide}/` | Permanent **301 redirects** back to `https://laborethics.org/{drafts,platform,volunteer,style-guide}/` (emitted automatically by `scripts/build_hosting_config.mjs`) |

Phase 2 path note: chapter pages use `../../` relative asset paths. A browser resolves `../../app.js` from both `/ny/human-review-first/` and `/human-review-first/` to `/app.js`, because `..` cannot climb above the site root. So the same HTML file works at either depth, which keeps the move cheap.

### 4.3 Vanity 301-Redirect Subdomains & Defensive Domains (DNS / Edge Layer)

| Domain / Subdomain | Redirect Target (`301`) | Notes |
|---|---|---|
| `www.laborethics.org/*` | `https://laborethics.org/<path>` | Canonical apex normalization |
| `volunteer.laborethics.org/*` | `https://laborethics.org/volunteer/` | Memorable volunteer & state-coverage URL; preserves `?region=US-XX` query parameters |
| `design.laborethics.org/*` | `https://laborethics.org/style-guide/` | Memorable design-system URL; preserves subpaths such as `/tokens.json` and `/components.json` |
| `platform.laborethics.org/*` *(optional)* | `https://laborethics.org/platform/` | Organizer & open-source documentation alias |
| `laborethics.com` / `laborethics.work` *(optional)* | `https://laborethics.org/` | Optional defensive domain redirects |

Redirecting functional subdomains at the DNS/edge layer rather than hosting them on separate Firebase Hosting targets keeps live origins strictly `laborethics.org` + `<st>.laborethics.org`, avoids extra Hosting targets, consolidates link authority, and preserves `./` sibling asset resolution (`./style-guide.css`, `./tokens.json`, `./components.json`) without special rewrite rules.

### 4.4 Subdomain Namespace Rules, Email & Local-Only Boundaries

- **Two-letter subdomains (`^[a-z]{2}\.laborethics\.org$`) are strictly reserved for US states, D.C. (`dc`), and US territories (`pr`, `vi`, `as`, `gu`, `mp`).** Never use two-letter English words (`be.`, `do.`, `go.`, `hi.`, `in.`, `me.`, `ok.`, `or.`) for non-chapter services, preventing collisions with USPS codes (`IN`, `ME`, `OK`, `OR`, `HI`).
- **Local-only organizer utilities never receive a public subdomain.** `tools/index.html` (Local Organizer & Data Custody Hub), `tools/manage-submissions.html`, `tools/manage-volunteers.html`, `tools/manage-signals.html`, `tools/browse-campaigns.html`, and `tools/district-evidence/` run strictly on `127.0.0.1` / `localhost` and are never deployed to `public/`.
- **Pinned local loopback origins & ports:** `http://127.0.0.1:5050` (`public/` static site preview), `http://localhost:5055` and `http://127.0.0.1:5055` (`tools/` local desks—the exact two origins permitted by `firebase/storage.cors.json`), and `127.0.0.1` ports `5060` (Hosting), `4000` (Emulator UI), `9099` (Auth), `8080` (Firestore), and `9199` (Storage) for the local Firebase Emulator Suite.
- **Official project email addresses (`@laborethics.org`):** `contact@laborethics.org` (general, chapter coordination, `.github/CODEOWNERS`) and `privacy@laborethics.org` (30-day constituent/volunteer erasure & `SECURITY.md` vulnerability reports).
- **Official external handles:** `https://github.com/laborethics` (source code & `laborethics-campaign` / `laborethics-site` discovery topics) and `https://www.reddit.com/r/laborethics` (community discussion & primary-source receipt threads).

### 4.5 Copy That Changes Later (`copy:` markers)

Some visitor-facing text is only true for the current phase or for this deployment. Each such passage carries an HTML comment marker directly above it, so it can be found and updated in one pass instead of hunted for:

```html
<!-- copy:subdomain — chapters live at /<st>/<slug>/ today; update at the Phase 2 cutover -->
```

| Marker | What the text depends on | When to update | Find it |
|---|---|---|---|
| `copy:subdomain` | Where state chapters live (a path such as `/ny/` today; `<st>.laborethics.org` after Phase 2) | Phase 2 cutover (§9) | `grep -rn "copy:subdomain" public/` |
| `copy:coverage` | No-JavaScript fallback text mirrored from `public/coverage.json` counts | Whenever `coverage.json` changes (a test checks they match) | `grep -rn "copy:coverage" public/` |
| `copy:session` | Legislative session dates and deadlines (for example "Jan 2027 Session") | Each new session | `grep -rn "copy:session" public/` |
| `copy:fork` | Text and links an independent fork must replace beyond the brand name: the source repository link, US-state framing, the volunteer issue URL | When forking (see [FORKING.md](./FORKING.md)) | `grep -rn "copy:fork" public/` |

Rules: onboarding prose describes `<state>.laborethics.org` (starting with `ny.laborethics.org`) as the standard chapter setup, while clickable campaign links (`href="./ny/human-review-first/"`) match `public/chapters.json` until `scripts/sync_campaigns.mjs --routing-mode subdomain` flips them atomically at DNS cutover. Mark any path-dependent passage with `copy:subdomain`. Markers are HTML comments, so they never reach visitors and are ignored by the CSP and placeholder checks.

---

## 5. Content Control: Who Approves What Appears Under `laborethics.org` (D8 — Model 1)

When a stranger's page appears at `ca.laborethics.org`, visitors, reporters, and legislative staff will treat it as Labor Ethics speaking. Whatever model we pick has to answer: **can the maintainer see and stop a bad change before it goes live?**

### Model 1 — Two-repo separation + single platform repo with PR review (recommended)

- **Policy content lives in `github.com/laborethics/campaigns` (CC0):** Policy briefs (`campaigns/<slug>/campaign.json` or `scoping.json`), `RESEARCH.md` dossiers, open questions, and ~30-line per-state chapter overlays (`states/us-<st>.json`) are drafted and discussed there without touching HTML, CSS, or Firebase rules.
- **Website engine, region packs, and hosting live in `laborethics/LaborEthics` (MIT):** State technical volunteers build `regions/us-<st>.config.json` -> `public/regions/us-<st>.json` (guided by [regions/AGENTS.md](../regions/AGENTS.md)). Running `node scripts/sync_campaigns.mjs --from <campaigns-dir> --write` compiles `public/<st>/<slug>/index.html`, `public/catalog.json`, `public/campaigns/<slug>.json`, `public/chapters.json`, synced lists in `public/index.html` and `public/drafts/index.html`, `scripts/campaigns-snapshot.json` (the offline CI lockfile), and—when an outside chapter uses Firebase—isolated per-chapter rules in `firebase/chapters/<st>-<slug>.{firestore,storage}.rules`.
- **Two-axis rollout gating:** Brief maturity (`scoping` -> `draft` -> `ready`) and per-state rollout (`open` / `excluded` / `verifying` / `live`) stay independent, and `sync_campaigns.mjs` refuses `rolloutStatus: "live"` unless `public/coverage.json` has human-confirmed `leadsCount >= 1`, `status === "active"`, and a verified `public/regions/us-<st>.json`.
- A `CODEOWNERS` file gives each chapter's organizers ownership of their own region/page folders, while changes to shared engine files (`public/*.js`, `public/styles.css`, `firebase/`) need maintainer review.
- Deploys happen from `main` only, after review and after `node tests/run_all.mjs` and `node scripts/sync_campaigns.mjs --check` pass in CI.
- **Pros:** the maintainer keeps final say over everything on the domain; non-technical policy contributors never collide with platform code; fixes to the email composer, accessibility, or lookup logic reach all states at once; state data accumulates cleanly.
- **Cons:** chapter PRs span `laborethics/campaigns` (overlay) and `laborethics/LaborEthics` (region pack + sync); the maintainer (or delegated reviewers) must review shared-code PRs and run `sync_campaigns.mjs` promptly.

### Model 2 — Pure DNS delegation

- The chapter hosts its own fork anywhere; the maintainer adds a `CNAME` record pointing `<st>.laborethics.org` at it.
- **Pros:** almost no maintainer involvement after setup.
- **Cons:** the maintainer cannot see or stop content before it goes live under the brand; forks drift away from upstream; subdomain-takeover risk (§6.3) is higher because the maintainer does not control the host.

**Recommendation:** Model 1. It is the only model that matches the goal of "we'll all actually be working on the whole thing," and it protects the brand. Model 2 can remain an exception for a long-established partner organization.

**Who decides what launches:** Model 1 settles *where* changes are reviewed. *Who* approves which kind of change—state-only launches, national promotion from `draft` to `ready`, pauses, and governance changes—is proposed in [PARTICIPATION.md](./PARTICIPATION.md) (decision types D0–D6 and the chapter-seat consent process). That plan is not adopted or built yet.

---

## 6. Hosting & DNS (D9 — Central Static Hosting + Federated Firebase Custody)

### 6.1 Option H1 — Central hosting deployed from the shared repo (adopted with Model 1)

- One Firebase project owned by the maintainer, with **multiple Hosting sites**: `laborethics-hub` (apex domain), `laborethics-ny`, later `laborethics-ca`, and so on. Firebase Hosting supports many sites per project, each with its own custom domain.
- `scripts/build_hosting_config.mjs` deterministically generates `firebase.json` from `public/chapters.json`. While NY lives at `/ny/human-review-first/`, it emits a single-site config; once any chapter URL switches to `https://<st>.laborethics.org/...`, it emits a `hosting` targets array (`hub`, `ny`, `ca`, …) with rewrites (`/human-review-first/**` → `/<st>/human-review-first/index.html`), permanent `301` redirects from old paths, and identical strict CSP headers on every target.
- A GitHub Actions workflow (`.github/workflows/verify.yml`) checks every Node test suite (`tests/run_all.mjs`), campaign sync parity (`scripts/sync_campaigns.mjs --check`), design-token sync, hosting config sync, the social share cards, and both Firebase emulator rules suites on every pull request and push to `main`. A second workflow (`.github/workflows/live-check.yml`) compares the published site with `main` after each push and once a day.
- **Static hosting is effectively free** at this scale, and chapters never need a hosting account.
- Chapter petitions (if a chapter chooses `intake-mode="firebase"`) write to **the chapter's own Firebase project**, never the maintainer's. Each chapter page declares `<meta name="firebase-config" content="../../<st>/<slug>/firebase-config.js">` (for example `../../ca/human-review-first/firebase-config.js`, a same-origin `.js`/`.mjs` module resolved by `resolveFirebaseConfigSpec()` in `public/chapters.js`) whose `projectId` must differ from the official NY/hub project, and deploys its own isolated rules bundle generated at `firebase/chapters/<st>-<slug>.{firestore,storage}.rules` (root `firebase/firestore.rules` and `firebase/storage.rules` stay restricted to `operator: "official"` regions so outside-chapter PII can never enter the maintainer's database). Resolving `../../` climbs to the site root cleanly at both `/<st>/<slug>/` (Phase 1) and `https://<st>.laborethics.org/<slug>/` (Phase 2) without colliding with the `/<slug>/**` HTML rewrite, and explicitly disables fallback to `/__/firebase/init.json` on shared Hosting. Central `volunteers` intake (`/volunteer/`) remains on the hub Firebase project overseen by core hub maintainers, so state chapter organizers only manage their own state's petition `submissions`.

### 6.2 Option H2 — Chapter-owned hosting behind a `CNAME`

- The chapter deploys to GitHub Pages, Cloudflare Pages, Netlify, or its own Firebase Hosting site, and the maintainer adds a single DNS record.
- Simpler to start, but pairs with Model 2's content-control problems.

### 6.3 Subdomain takeover (applies to H2, and to any stale DNS record)

If a chapter deletes its hosting site but `ca.laborethics.org` still points at the provider, someone else can claim that hostname on the provider and publish anything under the Labor Ethics name. Required safeguards:

1. **Verify `laborethics.org` in the GitHub organization's Pages settings** so no other account can attach a `*.laborethics.org` hostname to GitHub Pages.
2. The chapter agreement requires the chapter to **notify the maintainer before shutting down hosting**.
3. The maintainer removes the DNS record the same day a chapter is retired, and reviews every DNS record against live sites at least twice a year.
4. Never use a wildcard `*.laborethics.org` record pointing at a shared provider.

### 6.4 Content Security Policy constraints

`firebase.json` currently sends `connect-src 'self' …` and `style-src 'self'`. Consequences:

- `ny.laborethics.org` **cannot fetch** `laborethics.org/chapters.json` (different origin). That is why Phase 1 routing is designed to need **no cross-origin fetch** (§7).
- Chapters cannot load shared CSS or JS from the hub's origin. Each site must serve its own copy of the engine files. Under H1 this is automatic: every site deploys the same `public/` directory.
- If a chapter runs its own Firebase project, its Firestore and Storage endpoints are already covered by `https://*.googleapis.com` in `connect-src`.

---

## 7. Cross-State Routing (Option C + limited Option D)

### 7.1 How it works

1. **ZIP prefix → state.** US ZIP codes' first three digits map to a state (for example `900`–`961` = California). `public/chapters.js` holds this table as a pure ES module, with no network calls. Some ZIP codes near state lines are imperfect matches, so the wording always says *"looks like a California ZIP code"* rather than asserting it.
2. **State → chapter.** `public/chapters.json` lists verified chapters and their campaign URLs. It is a plain-data file in the repo and is deployed with every site, so any page can read it **from its own origin**.
3. **On a chapter campaign page** (today: the NY page), typing an out-of-state ZIP code now shows: *"90210 looks like a California ZIP code. This page can only reach New York lawmakers."* plus a link to `laborethics.org/?zip=90210#find-your-state`.
4. **On the hub**, the "find your state" lookup reads `?zip=` (or user input) and shows either the state's chapter campaigns or an honest *"No California chapter yet"* message linking directly to `/volunteer/?region=US-CA` and `/platform/#chapters`.
5. **Private volunteer intake & coverage board (`/volunteer/`):** `public/coverage.json` tracks each state's status (`active`, `forming`, `open`), confirmed co-lead slot counts (`1–3` target), and per-role availability (`roleTracks` with `"open" | "shared" | "filled"` seat states so one person can temporarily cover a second role until another volunteer takes it over—zero personal names or handles published). Volunteer signups write to the write-only `volunteers` Firestore collection (`intake-mode="firebase"`), are reviewed locally in `tools/manage-volunteers.html`, and maintainers manually update `public/coverage.json` only after confirming fit.

### 7.2 Why Option D stays limited

[docs/research/README.md](./research/README.md) records that only New York's lawmaker data has been verified end to end. A national page that composed emails to lawmakers in 49 other states from preliminary data could send constituents to the wrong offices, which breaks the project's honesty rules. So the national lookup **routes to verified chapters only** and never drafts emails for states without a chapter.

### 7.3 `public/chapters.json` schema (version 1)

```json
{
  "schemaVersion": 1,
  "hub": "https://laborethics.org/",
  "chapters": [
    {
      "region": "US-NY",
      "name": "New York",
      "status": "active",
      "operator": "official",
      "campaigns": [
        {
          "campaign": "video-gates",
          "title": "Human Review First · NY",
          "url": "/ny/human-review-first/"
        }
      ]
    }
  ]
}
```

Field rules (enforced by `checkChapterRegistry()` in `public/chapters.js` and `tests/test_chapters.mjs`):

- `region`: ISO 3166-2 US code (`US-XX`), unique across the file.
- `name`: plain text state name, no HTML.
- `status`: `"active"` only for now (planned or retired chapters are simply left out).
- `operator`: `"official"` (maintained directly by the core project team, such as NY) or `"chapter"` (affiliated state chapter team).
- `campaigns[].campaign`: same shape as `<meta name="campaign">` (`video-gates`).
- `campaigns[].title`: plain text.
- `campaigns[].url`: either a root-relative path (`/ny/human-review-first/`, used in Phase 1 while NY lives on the apex domain) or an `https://` URL on `laborethics.org` or a `*.laborethics.org` subdomain. Nothing else is accepted, so the registry can never send visitors to an unrelated site.
- The hub's no-JavaScript fallback list in `public/index.html` must link every active campaign in the registry; a test checks this so the two never drift.

---

## 8. Chapter Agreement

The plain-language chapter agreement lives in **[docs/CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md)**. It covers:

1. **Scope:** the chapter may use "Labor Ethics · \<State\> Chapter" and `<st>.laborethics.org` only for campaigns listed in `chapters.json`.
2. **Honesty rules:** follow [PRODUCT.md](./PRODUCT.md)'s confirmed-absence rules—no invented signer counts, endorsements, bill numbers, or testimonials; every claim carries a dated primary source.
3. **Verification:** state lawmaker data and legal analysis must be hand-verified before launch and re-verified at least every 180 days (the same freshness window the campaign-pack validator flags).
4. **Data custody:** chapters start in `intake-mode="static"`. A chapter that collects signatures does so in **its own** Firebase project via `<meta name="firebase-config">`, names itself as data controller in its privacy notice, publishes a working contact address, and deletes raw personal data after the campaign.
5. **Design and code:** use the shared engine and placard design system; propose engine changes upstream under `.github/CODEOWNERS`.
6. **Contact:** 1 to 3 local volunteers, with at least one verified organizer contact privately on file with the maintainer to launch (adding a backup co-lead contact as others join; names need not appear publicly).
7. **Exit:** either side can end the affiliation; the chapter gives notice before shutting down hosting; the maintainer removes the DNS record and the `chapters.json` entry.

---

## 9. Phased Build Plan

### Phase 1 — Visitor clarity and routing (now, before January 2027)

- [x] Write this document.
- [x] Add `public/chapters.json` (registry) and `public/chapters.js` (pure ESM: ZIP-prefix → state table, registry validator, routing helper).
- [x] Add `tests/test_chapters.mjs` and include it in `tests/run_all.mjs`.
- [x] Move the open-source pitch from the homepage to `public/platform/index.html`.
- [x] Rewrite `public/index.html` as a visitor hub: issue summary, active chapters, "find your state" lookup (`public/hub.js`), no "Start a Campaign" button, explicit "not a user-submitted petition site" line.
- [x] Add the forkable `/volunteer/` coverage & private signup board (`public/volunteer/index.html`, `public/coverage.json`, `tools/manage-volunteers.html`) and local organizer hub (`tools/index.html`).
- [x] NY campaign page: out-of-state ZIP codes name the likely state and link to the hub.
- [x] Update [LICENSE](../LICENSE), [AGENTS.md](../AGENTS.md), [FORKING.md](./FORKING.md), [AI_GUIDE.md](./AI_GUIDE.md), [ROADMAP.md](./ROADMAP.md), and [OVERVIEW.md](./OVERVIEW.md) for the three-tier model.

### Phase 2 — Subdomains (repo tooling ready; cloud & DNS cutover after the NY launch)

Repo-side engineering completed:

- [x] Decide D8 (Model 1: shared repo + PR review) and D9 (Option H1: central static hosting + federated per-chapter Firebase project custody).
- [x] Draft the plain-language chapter agreement in [docs/CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md).
- [x] Add `<meta name="firebase-config">` isolation (`resolveFirebaseConfigSpec()` in `public/chapters.js`, disabling `/__/firebase/init.json` fallback when set) and `[data-hub-link]` subdomain nav upgrades (`resolveHubLinkHref()`).
- [x] Build deterministic multi-site `firebase.json` generator (`scripts/build_hosting_config.mjs`) handling `hub` 301 redirects, chapter `/human-review-first/**` rewrites, `/drafts`, `/platform`, `/volunteer` & `/style-guide` 301s, and strict CSP parity across all targets.
- [x] Add `.github/CODEOWNERS` and read-only PR verification workflow (`.github/workflows/verify.yml`).

Post-January-2027 cloud & DNS cutover (external maintainer actions):

- [ ] Provision second Firebase Hosting site and apply targets:
  ```bash
  npx -y firebase-tools@latest hosting:sites:create laborethics-ny --project <YOUR_PROJECT_ID>
  npx -y firebase-tools@latest target:apply hosting hub <HUB_SITE_ID> --project <YOUR_PROJECT_ID>
  npx -y firebase-tools@latest target:apply hosting ny laborethics-ny --project <YOUR_PROJECT_ID>
  ```
- [ ] Flip the sync compiler routing mode (`node scripts/sync_campaigns.mjs --from <campaigns-dir> --write --routing-mode subdomain`) so `public/chapters.json` moves NY to `https://ny.laborethics.org/human-review-first/`, `<meta name="hub-url">` flips to `https://laborethics.org/`, and `public/index.html` updates atomically; regenerate `firebase.json` (`node scripts/build_hosting_config.mjs --write`), attach `ny.laborethics.org` custom domain DNS, and deploy both targets.
- [ ] Update every passage marked `copy:subdomain` (§4.5) so it describes the live subdomains.
- [ ] Verify `laborethics.org` in GitHub organization Pages settings (takeover protection).

### Phase 3 — First outside chapter (when a real organizer appears)

- [ ] Chapter agreement signed; at least one verified organizer contact on file; `public/coverage.json` updated with real volunteer leads (`leadsCount >= 1`, `status: "active"`).
- [ ] `regions/us-<st>.config.json` built and hand-verified per [regions/AGENTS.md](../regions/AGENTS.md); research ledger updated from "preliminary" to "verified" for that state.
- [ ] Per-state overlay `campaigns/<slug>/states/us-<st>.json` authored in `laborethics/campaigns` (`intake.mode: "static"` default, or chapter-owned `firebase` with `public/<st>/<slug>/firebase-config.js` and generated `firebase/chapters/<st>-<slug>.{firestore,storage}.rules`).
- [ ] Synced with `node scripts/sync_campaigns.mjs --from <campaigns-dir> --write`, hosting target + DNS record added, and `chapters.json` entry published in the same release.

---

## 10. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Brand misuse on a chapter subdomain | Model 1 PR review; chapter agreement; ability to remove DNS and registry entry quickly |
| Subdomain takeover from a stale DNS record | §6.3 safeguards; prefer central hosting (H1) |
| Visitors assume Labor Ethics holds chapter petition data | Chapters default to static mode; chapter privacy notice names the chapter as controller |
| Emailing wrong lawmakers in unverified states | National lookup routes to verified chapters only (§7.2) |
| Breaking shared NY links before session | Phase 1 keeps the NY URL unchanged; Phase 2 uses a 301 redirect |
| ZIP codes that cross state lines | "Looks like" wording; the destination page's own lookup still validates the ZIP code |
| Registry and hub fallback list drift apart | `tests/test_chapters.mjs` checks every active campaign is linked from `public/index.html` |
| AI assistants scrubbing the brand from legitimate chapters | AGENTS.md and AI_GUIDE.md now describe the chapter tier explicitly |
