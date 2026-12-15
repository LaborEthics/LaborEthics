# Security & Supporter Privacy Policy

Labor Ethics builds civic advocacy software where protecting job seekers and constituents from retaliation, tracking, and data exposure is a core requirement.

## Architecture & Security Posture

- **Zero-Database Static Mode (`intake-mode="static"`):** Recommended default for independent forks. Collects zero personal data, loads zero database SDKs, and runs entirely in the visitor's browser.
- **Write-Only Firebase Intake (`intake-mode="firebase"`):** When petition or volunteer intake is enabled on an organizer's own Firebase project, root `firebase/firestore.rules` and `firebase/storage.rules` (restricted strictly to official hub / `US-NY` projects) and generated chapter rules in `firebase/chapters/<st>-<slug>.{firestore,storage}.rules` enforce write-only public `create` access with strict schema, server-timestamp, jurisdiction/postal-code, size (`<= 8 MB`), and raster MIME/extension checks across `submissions` (plus `evidence/` screenshots) and central `volunteers`. Public `read`, `update`, and `delete` are denied (`admin == true` custom token claim required for read/delete; `update` is denied completely).
- **Federated Chapter Custody (`laborethics.org` + `<state>.laborethics.org`):** Hub `admin: true` claims belong strictly to core hub maintainers on the central project (`volunteers` intake lives centrally on the hub). Affiliated US state chapters (`operator: "chapter"`) configure `public/<st>/<slug>/firebase-config.js` (verified by `scripts/sync_campaigns.mjs` to use a distinct `projectId` from the official hub) and deploy their isolated `firebase/chapters/<st>-<slug>.{firestore,storage}.rules` bundle to their own separate Firebase project, so a chapter organizer never gains read access to NY signatures or multi-state volunteer records.
- **Strict Browser Isolation (`firebase.json`, `public/_headers`):** Enforces `Content-Security-Policy` (no `unsafe-inline` or `unsafe-eval`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=()`.
- **Data-Only Campaign & Scoping Packs (`public/campaign.js`, `scripts/sync_campaigns.mjs`):** Portable packs synced from `github.com/laborethics/campaigns` into `public/campaigns/*.json` and `public/catalog.json` reject HTML markup, scripts, personal `linkedin.com/in/` profile links, and non-`https://` URLs.

## Data Retention & Erasure Commitments

- **Zero Public PII:** Published coverage rosters (`public/coverage.json`), chapter registries (`public/chapters.json`), and district evidence packets contain counts, district totals, and role availability states only—never personal names, emails, free-text notes, or unredacted screenshots.
- **30-Day Erasure SLA:** Signers and volunteers can request deletion at any time via **[privacy@laborethics.org](mailto:privacy@laborethics.org)**; organizers fulfill requests within 30 days using the local erasure tools in [tools/manage-submissions.html](./tools/manage-submissions.html) and [tools/manage-volunteers.html](./tools/manage-volunteers.html).
- **Campaign Petition Retention (`submissions` & `evidence/`):** All signer PII and original Storage screenshots are deleted after exporting PII-free district totals by each campaign's published close date (New York: December 31, 2027), with Cloud Storage soft-delete cleared and Firestore point-in-time recovery / scheduled backups left disabled.
- **Volunteer Retention (`volunteers`):** Unmatched or inactive volunteer applications are deleted after **12 months (365 days)** (flagged automatically in [tools/manage-volunteers.html](./tools/manage-volunteers.html)).
- **Abusive or Illegal Upload Handling (`evidence/` Storage):** Organizers reviewing write-only Storage buckets must never open, preview, or download suspected illegal/contraband files onto a local machine. Temporarily lock `firebase/storage.rules` (or the chapter's `firebase/chapters/<st>-<slug>.storage.rules`) with `allow create: if false;` if an attack is active, record only the object path and timestamp metadata, report through platform Trust & Safety / legal channels, and purge server-side (keeping Storage soft-delete cleared).
- **Contributor Commit Email Privacy:** Contributors who prefer not to expose a personal email address in public git commit history should configure GitHub's `users.noreply.github.com` commit address before opening pull requests.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities or potential PII exposure bugs.

- Email **[privacy@laborethics.org](mailto:privacy@laborethics.org)** (or **[contact@laborethics.org](mailto:contact@laborethics.org)**) with steps to reproduce and affected files.
- If you operate an independent fork on your own domain and Firebase project, you are the sole data custodian for your deployment; please ensure your fork publishes its own working security and privacy contact address.
