# Security & Supporter Privacy Policy

Labor Ethics builds civic advocacy software where protecting job seekers and constituents from retaliation, tracking, and data exposure is a core requirement.

## Architecture & Security Posture

- **Zero-Database Static Mode (`intake-mode="static"`):** Recommended default for independent forks. Collects zero personal data, loads zero database SDKs, and runs entirely in the visitor's browser.
- **Write-Only Firebase Intake (`intake-mode="firebase"`):** When petition intake is enabled on an organizer's own Firebase project, `firebase/firestore.rules` and `firebase/storage.rules` enforce write-only public `create` access with strict schema, server-timestamp, postal-code, size (`<= 8 MB`), and raster MIME/extension checks. Public `read`, `update`, and `delete` are denied (`admin == true` custom token claim required for read/delete; `update` is denied completely).
- **Strict Browser Isolation (`firebase.json`):** Enforces `Content-Security-Policy` (no `unsafe-inline` or `unsafe-eval`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=()`.
- **Data-Only Campaign Packs (`public/campaign.js`):** Portable `campaign.json` packs reject HTML markup, scripts, and non-`https://` URLs.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities or potential PII exposure bugs.

- Email **[privacy@laborethics.org](mailto:privacy@laborethics.org)** (or **[contact@laborethics.org](mailto:contact@laborethics.org)**) with steps to reproduce and affected files.
- If you operate an independent fork on your own domain and Firebase project, you are the sole data custodian for your deployment; please ensure your fork publishes its own working security and privacy contact address.
