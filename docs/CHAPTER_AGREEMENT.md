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
  - Quote non-adjacent sentences separately (never joined with an ellipsis), note any countervailing public company policy statement accurately alongside contract text, keep framing free of absolutes or exaggeration, and never name or target individual non-executive employees, recruiters, or interviewers or link personal `linkedin.com/in/` profile URLs.
  - **Good-faith updates:** If a named company or agency updates its published terms or guidance and shares the live public URL, verify the change and update the citation promptly.

## 3. Hand-Verified Lawmaker Data & 180-Day Review

- Preliminary notes in [docs/research/](./research/README.md) are **never** ready to publish on their own. Before a chapter page goes live, the chapter must hand-verify its state legislative chambers, district offices, contact forms, and statewide committees against official legislature websites.
- The chapter must re-verify its lawmaker pack, state file (`campaigns/<slug>/states/us-<st>.json` in `laborethics/campaigns`), and campaign citations (`lastVerified`) at least once every **180 days** (or promptly after an election, redistricting, or legislative session turnover).

## 4. Supporter Privacy & Federated Data Custody

- **Static mode by default:** Every new chapter starts in no-database mode (`intake.mode: "static"` -> `<meta name="intake-mode" content="static">`), collecting zero personal data and requiring no privacy officer or cloud backend.
- **Optional private petition mode (`intake-mode="firebase"`):** A chapter that chooses to collect constituent signatures or screenshots must:
  1. Host its Firestore and Storage database inside **its own Firebase project** (configured via `public/<st>/<slug>/firebase-config.js` and `<meta name="firebase-config">` on its compiled campaign page—isolated from `laborethics.org` and other state chapters).
  2. Deploy the isolated write-only rules generated for that chapter (`firebase/chapters/<st>-<slug>.firestore.rules` and `firebase/chapters/<st>-<slug>.storage.rules`, keeping `read`/`update`/`delete` closed to the public), never publish raw user submissions or screenshots on a public web page, and handle organizer exports locally using [tools/manage-submissions.html](../tools/manage-submissions.html) or [tools/district-evidence/](../tools/district-evidence/).
  3. Act as the sole, independent data controller for its own Firebase project and constituent submissions: name the chapter itself as data controller in the page's privacy notice, publish a working chapter contact email, and delete raw personal data on schedule (within 30 days after the targeted legislative session or stated deletion date).

## 5. Two-Repository Workflow, Central Hosting & Placard Design

- State statute checks and committee summaries (`campaigns/<slug>/states/us-<st>.json`) live in **`github.com/laborethics/campaigns`**, while state lawmaker configs (`regions/us-<st>.config.json`, `public/regions/us-<st>.json`) and compiled chapter pages (`public/<st>/...`) live in **`github.com/laborethics/LaborEthics`** under [`.github/CODEOWNERS`](../.github/CODEOWNERS) and are hosted centrally by Labor Ethics at `<state>.laborethics.org` (state teams run zero web servers).
- Chapters keep the zero-bundler architecture, strict CSP (`script-src 'self'`, `style-src 'self'`), WCAG AA accessibility, and Inverted Labor Compliance Placard design tokens ([DESIGN.md](./DESIGN.md)), and propose engine or copy improvements via pull request so all states benefit.
- Every pull request must pass automated repository checks (`node scripts/validate.mjs` in `laborethics/campaigns`, and `node tests/run_all.mjs`, `node scripts/sync_campaigns.mjs --check`, and `node scripts/build_hosting_config.mjs --check` in `laborethics/LaborEthics`).

## 6. Organizer Contacts (1 to 3 Local Volunteers)

- Each chapter is formed by **1 to 3 local volunteers** and keeps at least **one verified organizer contact** (name and reachable email address) privately on file with the Labor Ethics maintainers to launch, adding a backup co-lead contact as others join so stewardship never stalls on a single person.
- Public attribution on the campaign page may remain collective (for example, *"Organized by California job seekers"*) so individual job seekers do not risk employer retaliation.

## 7. Ending Affiliation & Subdomain Safety

- Either the chapter organizers or the Labor Ethics maintainers may end the chapter affiliation at any time with notice in a GitHub issue or by email.
- If a chapter winds down or pauses petition intake, organizers must notify the maintainers **before** disabling or deleting any chapter-owned Firebase project.
- Upon termination or prolonged unresponsiveness on stale/broken legal data, the maintainers may remove the chapter's entry from `public/chapters.json`, take down or redirect `<state>.laborethics.org`, and remove any chapter DNS records immediately to prevent subdomain takeover or stale constituent routing.
- All MIT-licensed code and CC0-1.0 campaign copy remain free for the former chapter to continue hosting under its own brand and domain.

---

## Chapter Onboarding: Two Steps, in This Order

1. **Sign up privately** at [laborethics.org/volunteer/](https://laborethics.org/volunteer/) for your state and role. Maintainers use this signup to introduce co-leads in the same state. Names and emails here are never published.
2. **When your team is ready to work in the open,** file the public **[Launch an Approved Brief in My State](https://github.com/laborethics/campaigns/issues/new?template=03-launch-in-my-state.yml)** form in `laborethics/campaigns`. It asks for the campaign, your state code (`US-XX`), an official `.gov` statute link, and your intake mode. Use GitHub handles only there—never post private emails in a public issue.

Before your chapter goes live, the state team completes this checklist in that issue or its pull requests:

- [ ] Signed up on `https://laborethics.org/volunteer/` (1–3 local volunteers; a solo volunteer can start)
- [ ] Authored `campaigns/<slug>/states/us-<xx>.json` in `laborethics/campaigns` passing `node scripts/validate.mjs`
- [ ] Hand-verified `regions/us-<xx>.config.json` and `public/regions/us-<xx>.json` against official legislature `.gov` sites (`regions/AGENTS.md`) and updated `docs/research/README.md` from preliminary to verified
- [ ] Chose an intake mode: `static` (recommended default — zero database) or `firebase` (chapter-owned Firebase project, with a public chapter contact email for privacy inquiries)
- [ ] Reviewed and agreed to `docs/CHAPTER_AGREEMENT.md`
