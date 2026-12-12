[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · **Roadmap (WIP)** · [AI Guide](../AI_GUIDE.md)

# Forking, Easy Setup & Roadmap (Work in Progress)

> **Status:** The core New York platform, visual design system, and data schemas work end-to-end today. Turnkey fork tooling for new jurisdictions is **actively in progress** and documented openly here so contributors and AI assistants know what already runs vs. what still takes manual setup.

---

## 1. What Works Today

- **Platform UI & Design System:** Accessible placard UI, clean platform vs. campaign headers and footers, high-contrast tokens, zero dark patterns, and live style guide at `public/style-guide/`.
- **Three-Layer Data Separation:** Platform code (`public/`), jurisdiction directories (`regions/`), and public-domain campaign briefs (`campaigns/`) are cleanly separated and covered by Node validation tests (`scripts/test_region_pack.mjs` and `scripts/test_campaign_pack.mjs`).
- **Dual Deployment Modes:** Run with zero backend on any static host, or deploy with strict Firestore and Storage security rules on your own Firebase project.
- **Verified New York Launch Path:** Complete `us-ny` region pack ([regions/us-ny.config.json](../regions/us-ny.config.json) → [public/regions/us-ny.json](../public/regions/us-ny.json)) and `human-review-first` campaign brief ([campaigns/human-review-first/campaign.json](../campaigns/human-review-first/campaign.json)).

---

## 2. Known Gaps & Planned Improvements (Work in Progress)

The items below are **not yet built or verified** and represent where fork tooling and research are headed next:

1. **One-Command Fork Initializer (Planned):** Replacing manual edits across `<meta name="region-pack">`, `<meta name="campaign-pack">`, `firebase.json`, and placeholder campaign routes with a guided setup script.
2. **State Verification Beyond New York (In Research):** Per [research/README.md](../research/README.md), 49 U.S. states and D.C. currently have only preliminary lookup notes and have not been hand-verified end-to-end the way New York has.
3. **National / Multi-Jurisdiction Lookups (Not Yet Built):** Verified federal, municipal, and international representative lookup builders are not yet shipped alongside state legislative lookups.
4. **Future Campaign Scopes (Scoping):** Early scoping for a potential second New York effort on ghost jobs and fake listings lives in [ghost-jobs/README.md](../ghost-jobs/README.md).
5. **Visual Asset Generation for Campaign Cards (Planned):** Consistent social preview and OpenGraph image templates matched to each fork's jurisdiction and campaign brief.

---

## 3. Forking Today in 4 Steps

Until the turnkey CLI initializer lands, you can launch an independent site today in four steps:

1. **Pick a deployment mode:** Start with the no-database static mode (default) unless your organization is ready to own and administer a Firebase project with petition submissions.
2. **Author your Region Pack and Campaign Brief:** Copy [regions/us-ny.config.json](../regions/us-ny.config.json) and [campaigns/human-review-first/campaign.json](../campaigns/human-review-first/campaign.json) into new files for your jurisdiction and issue, following [campaigns/README.md](../campaigns/README.md).
3. **Wire your HTML entry page:** Update `<meta name="region-pack">` and `<meta name="campaign-pack">` on your campaign page, review [PRODUCT.md](../PRODUCT.md) and [DESIGN.md](../DESIGN.md), and run the pack tests (`node scripts/test_region_pack.mjs` and `node scripts/test_campaign_pack.mjs`).
4. **Or hand off to an AI assistant:** Give an AI coding agent **[AI_GUIDE.md](../AI_GUIDE.md)** + **[REPLICATE_WITH_AI.md](../REPLICATE_WITH_AI.md)** and answer the 5 setup questions inside `REPLICATE_WITH_AI.md`.

---

**Next:** Read **[Developers](./DEVELOPERS.md)** for CLI commands and architecture details, or **[AI_GUIDE.md](../AI_GUIDE.md)** to customize with an AI coding assistant.
