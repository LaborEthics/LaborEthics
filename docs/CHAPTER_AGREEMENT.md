[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · **Chapter Agreement** · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Labor Ethics — US State Chapter Agreement

This plain-language agreement sets the ground rules for an affiliated US state chapter operating at `<state>.laborethics.org` under the **Labor Ethics** name. It is designed to protect job seekers, keep legal claims accurate, and keep supporter data under clear local stewardship without heavy legal paperwork.

For the full technical and DNS architecture behind chapters, see **[docs/CHAPTERS.md](./CHAPTERS.md)**.

---

## 1. Scope, Independent Status & Subdomain Brand

- The chapter may use the name **"Labor Ethics · \<State\> Chapter"** and the subdomain **`<state>.laborethics.org`** only for the state and campaigns explicitly listed in [`public/chapters.json`](../public/chapters.json).
- **Independent volunteer team (no partnership or agency):** An affiliated state chapter is an independent local volunteer effort—not a legal partner, joint venture, branch office, employee, or legal agent of Labor Ethics or its maintainers.
- **No financial or contract authority:** Neither a chapter nor its organizers may solicit or accept donations, open financial accounts, hire vendors, sign contracts, or incur debts or legal obligations under the **Labor Ethics** name. This affiliation also does not authorize endorsements of political candidates or commercial use of the Labor Ethics name or logo.
- Groups outside the United States—or groups that prefer full independence without review—fork this repository under their own brand and domain instead (see [FORKING.md](./FORKING.md) and [LICENSE](../LICENSE)).

## 2. Honesty & Primary-Source Rules

- Every chapter must follow [PRODUCT.md](./PRODUCT.md)'s confirmed-absence and primary-source rules:
  - **Never invent** signature counts, organizational endorsements, legislative sponsorships, bill numbers, or constituent quotes.
  - Every factual claim about a company, platform, or statute must cite a live, dated, **publicly accessible `https://` primary source** requiring no account login or NDA/clickwrap agreement (published terms of service, privacy policy, public help documentation, official legislative text, or agency guidance). Never publish behind-login portal screenshots or confidential assessment prompts on public pages.
  - Quote non-adjacent sentences separately (never joined with an ellipsis), note any countervailing public company policy statement accurately alongside contract text, keep framing free of absolutes or exaggeration, and never name or target individual non-executive employees, recruiters, or interviewers.
  - **Good-faith updates:** If a named company or agency updates its published terms or guidance and shares the live public URL, verify the change and update the citation promptly.

## 3. Hand-Verified Lawmaker Data & 180-Day Review

- Preliminary notes in [docs/research/](./research/README.md) are **never** ready to publish on their own. Before a chapter page goes live, the chapter must hand-verify its state legislative chambers, district offices, contact forms, and statewide committees against official legislature websites.
- The chapter must re-verify its lawmaker pack and `campaigns/<slug>/campaign.json` citations (`lastVerified`) at least once every **180 days** (or promptly after an election, redistricting, or legislative session turnover).

## 4. Supporter Privacy & Federated Data Custody

- **Static mode by default:** Every new chapter starts in no-database mode (`<meta name="intake-mode" content="static">`), collecting zero personal data and requiring no privacy officer or cloud backend.
- **Optional private petition mode (`intake-mode="firebase"`):** A chapter that chooses to collect constituent signatures or screenshots must:
  1. Host its Firestore and Storage database inside **its own Firebase project** (configured via `<meta name="firebase-config">` on its campaign HTML page—isolated from `laborethics.org` and other state chapters).
  2. Keep `firebase/firestore.rules` and `firebase/storage.rules` strictly write-only (`read`/`update`/`delete` closed to the public), never publish raw user submissions or screenshots on a public web page, and handle organizer exports locally using [tools/manage-submissions.html](../tools/manage-submissions.html) or [tools/district-evidence/](../tools/district-evidence/).
  3. Act as the sole, independent data controller for its own Firebase project and constituent submissions: name the chapter itself as data controller in the page's privacy notice, publish a working chapter contact email, and delete raw personal data on schedule (within 30 days after the targeted legislative session or stated deletion date).

## 5. Shared Repository, Placard Design & Pull-Request Workflow

- Chapter campaign pages (`public/<st>/...`) and region configs (`regions/us-<st>.config.json`, `public/regions/us-<st>.json`) live in the shared upstream repository under [`.github/CODEOWNERS`](../.github/CODEOWNERS).
- Chapters keep the zero-bundler architecture, strict CSP (`script-src 'self'`, `style-src 'self'`), WCAG AA accessibility, and Inverted Labor Compliance Placard design tokens ([DESIGN.md](./DESIGN.md)), and propose engine or copy improvements back to `main` via pull request so all states benefit.
- Every pull request must pass automated repository checks (`node tests/run_all.mjs` and `node scripts/build_hosting_config.mjs --check`).

## 6. Organizer Contacts

- Each chapter maintains at least **two named organizer contacts** (names and reachable email addresses) privately on file with the Labor Ethics maintainers so ownership never stalls on a single person.
- Public attribution on the campaign page may remain collective (for example, *"Organized by California job seekers"*) so individual job seekers do not risk employer retaliation.

## 7. Ending Affiliation & Subdomain Safety

- Either the chapter organizers or the Labor Ethics maintainers may end the chapter affiliation at any time with notice in a GitHub issue or by email.
- If a chapter winds down or stops maintaining its pages, organizers must notify the maintainers **before** deleting any external Firebase project or hosting resource.
- Upon termination or prolonged unresponsiveness on stale/broken legal data, the maintainers may remove the chapter's entry from `public/chapters.json`, take down or redirect `<state>.laborethics.org`, and remove any chapter DNS records immediately to prevent subdomain takeover or stale constituent routing.
- All MIT-licensed code and CC0-1.0 campaign copy remain free for the former chapter to continue hosting under its own brand and domain.

---

## Chapter Onboarding Checklist & Sign-Off Template

When opening a `Chapter: [State]` issue on GitHub to request an affiliated chapter, include:

```markdown
### State Chapter Request: [State Name] (`US-[XX]`)

- **Primary & backup organizer contacts (GitHub handles; private emails sent to maintainers):** @handle1, @handle2
- **Target campaign(s):** e.g., `human-review-first`
- **Intake mode:** `static` (recommended default) | `firebase` (own Firebase project ID: `...`)
- **Chapter contact email for public privacy/press inquiries (if using Firebase):** ...
- **Verification checklist:**
  - [ ] Hand-verified `regions/us-<xx>.config.json` and `public/regions/us-<xx>.json` against official legislature sites
  - [ ] Updated `docs/research/README.md` ledger row from preliminary to verified
  - [ ] Added `public/<xx>/<slug>/index.html` passing `node tests/run_all.mjs`
  - [ ] Reviewed and agreed to `docs/CHAPTER_AGREEMENT.md`
```
