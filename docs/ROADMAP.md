[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · **Roadmap (WIP)** · [AI Guide](./AI_GUIDE.md)

# Forking, Easy Setup & Roadmap (Work in Progress)

> **Status:** The core New York platform, visual design system, and data schemas work end-to-end today. Automated fork setup for new jurisdictions is **actively in progress** and documented openly here so contributors and AI assistants know what already runs vs. what still takes manual setup.

---

## 1. What Works Today

- **Platform UI & Design System:** Accessible placard UI, clean platform vs. campaign headers and footers, single-source tokens ([`public/style-guide/tokens.json`](../public/style-guide/tokens.json) synced via [`scripts/sync_design_tokens.mjs`](../scripts/sync_design_tokens.mjs)), machine-readable component registry ([`public/style-guide/components.json`](../public/style-guide/components.json)), zero dark patterns, interactive `/style-guide/` workbench at `public/style-guide/`, and automated design-system CI checks ([`tests/test_design_system.mjs`](../tests/test_design_system.mjs)).
- **Three-Layer Data Separation:** Platform code (`public/`), jurisdiction directories (`regions/`), and public-domain campaign briefs (`campaigns/`) are cleanly separated and covered by all 10 automated Node test suites (`node tests/run_all.mjs`).
- **Dual Deployment Modes:** Run with zero backend on any static host (`intake-mode="static"`), or deploy with write-only Firestore and Storage security rules (`firebase/`) on your own Firebase project (`intake-mode="firebase"`).
- **Verified New York Launch Path:** Complete `us-ny` region and boundary packs ([regions/us-ny.config.json](../regions/us-ny.config.json) → [public/regions/us-ny.json](../public/regions/us-ny.json) & [public/regions/us-ny.bounds.json](../public/regions/us-ny.bounds.json)) and `human-review-first` campaign brief ([campaigns/human-review-first/campaign.json](../campaigns/human-review-first/campaign.json)).
- **Local Organizer Briefing, Redaction & Privacy Tooling:** Local organizer & data custody hub ([tools/index.html](../tools/index.html)), zero-dependency admin claim helper ([scripts/set_admin_claim.mjs](../scripts/set_admin_claim.mjs)), pure-ESM district packet & erasure engine ([tools/submission-packet.mjs](../tools/submission-packet.mjs)), submissions desk ([tools/manage-submissions.html](../tools/manage-submissions.html)) for PII-free briefing packets, client-side `<canvas>` screenshot redaction, and 30-day deletion fulfillment, volunteer triage, 12-month retention & `coverage.json` desk ([tools/manage-volunteers.html](../tools/manage-volunteers.html)), plus the region-generic CLI district evidence briefing generator ([tools/district-evidence/](../tools/district-evidence/)).
- **Visitor Hub, Volunteer Coverage & Repo-Side Chapter Infrastructure:** `laborethics.org` is a visitor-first hub with a "find your state" ZIP lookup driven by [public/chapters.json](../public/chapters.json), forkable `/volunteer/` state coverage & private signup board ([public/volunteer/index.html](../public/volunteer/index.html), [public/coverage.json](../public/coverage.json), [tests/test_coverage.mjs](../tests/test_coverage.mjs)), organizer docs at `/platform/`, vanity `301` subdomain map (`volunteer.laborethics.org`, `design.laborethics.org`), out-of-state ZIP routing on campaign pages, per-page `<meta name="firebase-config">` custody isolation, deterministic multi-site hosting config generator ([scripts/build_hosting_config.mjs](../scripts/build_hosting_config.mjs)), [docs/CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md), [`.github/CODEOWNERS`](../.github/CODEOWNERS), and read-only PR CI ([`.github/workflows/verify.yml`](../.github/workflows/verify.yml)). See [CHAPTERS.md](./CHAPTERS.md).

---

## 2. Planned Improvements (Post-January 2027 Launch Roadmap)

The items below are **not yet built or verified** and represent the post-launch engineering roadmap, kept distinct from the lean New York MVP:

1. **State Chapters Live DNS Cutover (`<state>.laborethics.org`):** Post-January-2027 Firebase Hosting multi-site site provisioning, switching `public/chapters.json` to `https://ny.laborethics.org/human-review-first/` and running `node scripts/build_hosting_config.mjs --write`, GitHub org domain verification, and onboarding the first external US state chapter under [docs/CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md). See [CHAPTERS.md](./CHAPTERS.md).
2. **Draft & Scoping Campaigns:** Collaborating on [`campaigns/honest-pay-ranges/`](../campaigns/honest-pay-ranges/README.md) (the first formal `"status": "draft"` pack targeting states without job-posting pay-range laws, with spread-width and base-vs-equity guardrails) while monitoring executive action on NY `S8877` / `A6292A` before finalizing [`campaigns/ghost-jobs/`](../campaigns/ghost-jobs/README.md) into a `campaign.json` pack.
3. **Git-Native Proposal & Scoping Packs + Human-Curated Signals:** Extending [public/campaign.js](../public/campaign.js) with an offline, region-generic `proposal.json` validator for AI-assisted contributors, paired with human-curated community discussion (`r/laborethics`) and optional passive research signals (such as scheduled Terms-of-Service & legislative loophole watchers behind per-country adapters—keeping public pages 100% static, curated, and zero-login).
4. **Optional Hosted Chapter Organizer View:** Evaluating graduating the local [tools/manage-submissions.html](../tools/manage-submissions.html) packet/redaction desk to an invite-only federated organizer route once outside state chapters adopt Firebase intake (never a live web CMS).
5. **State Verification, Alphanumeric Postcodes & Guided Fork Tooling:** Hand-verifying additional US states ([docs/research/README.md](./research/README.md)), generalizing 5-digit postal cleaning in [public/app.js](../public/app.js) for non-US alphanumeric postcodes, adding a guided fork/brand-scrub CLI initializer, and consistent OpenGraph campaign card assets.

---

## 3. Forking Manually Today

Until a CLI setup script exists, you can configure a fork manually:

1. **Pick a deployment mode:** Start with the no-database static mode (`intake-mode="static"`, default for forks) unless your organization is ready to own and administer a Firebase project with petition submissions.
2. **Author your Region Pack and Campaign Brief:** Copy [regions/us-ny.config.json](../regions/us-ny.config.json) and [campaigns/human-review-first/campaign.json](../campaigns/human-review-first/campaign.json) into new files for your jurisdiction and issue, following [campaigns/README.md](../campaigns/README.md).
3. **Wire your HTML entry page:** Update `<meta name="region-pack">`, `<meta name="region">`, `<meta name="campaign">`, and `<meta name="intake-mode">` on your campaign page, review [PRODUCT.md](./PRODUCT.md) and [DESIGN.md](./DESIGN.md), and run `node tests/run_all.mjs`.
4. **Or hand off to an AI assistant:** Give an AI coding agent **[AGENTS.md](../AGENTS.md)** + **[FORKING.md](./FORKING.md)** and answer the 5 setup questions inside `FORKING.md`.

---

**Next:** Read **[Developers](./DEVELOPERS.md)** for CLI commands and architecture details, or **[FORKING.md](./FORKING.md)** to customize for your state or country.
