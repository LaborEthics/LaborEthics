# Lawmaker Email UX Redesign — External Review Handoff

**Project:** Labor Ethics (`laborethics.org`) — *Human Review First NY* (`/ny/human-review-first`) & Reusable Platform  
**Prepared:** December 11, 2026  
**Status:** Reviewed — proceed with revisions and explicit acceptance gates in Section 9.  
**Scope:** End-of-flow lawmaker email experience (`#albany-contacts`, `.letter-box`, `#submission-receipt`, and `public/app.js`) across both `firebase` and `static` intake modes.

**Companion Workspace Documents:**
- `HANDOFF.md` — Technical, legal-copy, privacy, and region-framework decisions (do not regress settled decisions in Section 3).
- `PRODUCT.md` — Product principles (*"Respect the exhausted applicant's time"*, under 90 seconds, no account signup, zero fabrication).
- `DESIGN.md` — *"The Inverted Labor Compliance Placard"* visual design system (`0px` sharp corners, high-contrast palette, accessibility rules).
- `campaigns/human-review-first/campaign.json` — Portable Campaign Pack format (already splits `letter.subject` and `letter.body`).

---

## 1. Executive Summary

After signing the New York petition (or entering a ZIP code in `static` mode), the highest-impact civic action a visitor can take is sending a real constituent email to their State Senator and Assemblymember. Today, that final step suffers from severe real-world friction:

1. **Desktop `mailto:` dead-end:** Clicking **Open in Email App** can send desktop webmail users (Gmail, Outlook.com, Yahoo) without a configured mail handler into an Apple Mail or Windows Mail setup wizard instead of a usable draft.
2. **Current Windows fallback always triggers:** The current NY letter is **330 words** and **3,033 URL-encoded characters with the longest NY recipient pair** (after decoding the textarea's HTML entities), exceeding `SAFE_MAILTO_LENGTH = 1900`. On Windows, the current implementation replaces the draft body with a clipboard-paste placeholder. This is a reproducible result of the current implementation, not a claim that every Windows mail client always truncates at one fixed length.
3. **Silent split-ZIP failures:** **72.7% of NYC ZIP codes** (`36.8%` statewide) span multiple legislative districts. Because `.letter-box` displays no `To:` recipients, users who miss the left-hand radio buttons silently omit one or both of their lawmakers.
4. **Unfilled placeholders & high-commitment ask:** Literal `[Your NY Street Address & ZIP Code]` is never replaced, and the draft volunteers every signer for *"15 minutes with your Legislative Director"*—making casual constituents stop and edit a 20-line monospace block or abandon the step altogether.
5. **Clunky manual copy-paste:** Clicking **Copy Email Text** copies `Subject: ...` fused into the body and omits recipient addresses entirely.

This document proposes a **100% client-side, zero-backend redesign** of the ending email experience that:
- Launches pre-filled drafts directly in **Gmail, Outlook.com, Yahoo Mail, or the user's native Mail App** (with smart device- and email-domain-aware defaults);
- Upgrades the raw `<textarea>` into a transparent **Email Envelope Composer** (`To`, optional committee `CC`, `Subject`, `Message`, each with 1-click Copy);
- Makes the default email **truly zero-edit send-ready** (zero `[brackets]`, concise ~140–170 words that fit comfortably under Windows's 1,900-char `mailto:` cap, with optional presets and in-memory personalization);
- Makes **split-ZIP selection unmistakable** without violating the rule against emailing non-constituent offices; and
- Preserves **full parity between `firebase` and `static` modes**, zero third-party scripts/APIs, and the campaign's privacy guarantees.

---

## 2. Baseline Audit of the Current Email Flow (Measured)

Inspection of `public/ny/human-review-first/index.html`, `public/app.js`, and `public/regions/us-ny.json` reveals seven concrete friction points:

| Friction Point | Current Implementation | Measured / Observed Impact |
|---|---|---|
| **1. `mailto:`-only launch** | `#mailto-btn` (`public/ny/human-review-first/index.html:479-481`) only generates `mailto:...`. | Desktop browser-mail users without a configured OS mail handler can hit an unconfigured OS mail app. In-app mobile browsers may also handle multi-recipient `mailto:` links inconsistently; test rather than assume. |
| **2. Current Windows fallback always triggers** | `SAFE_MAILTO_LENGTH = 1900` (`public/app.js:32, 616-625`). Current `#constituent-template` is **2,209** raw chars including subject and blank line (**330** whitespace-delimited words); **2,115** body-only chars, after HTML entity decoding. | Live and recomputed URLs measured **2,982–3,033 chars** across tested recipients. All exceed the **1,900** budget, so the existing Windows branch supplies `[Paste the email here. The full text was copied to your clipboard.]` instead of a pre-filled draft. The existing Windows branch supplies `[Paste the email here. The full text was copied to your clipboard.]` instead of a pre-filled draft. |
| **3. Split-ZIP invisibility** | Radio buttons render in `#local-reps-list` (`public/app.js:465-479`), unselected by default (`repPick.picks` empty). `.letter-box` has no `To:` preview. | **`152 / 209` NYC ZIPs (`72.7%`)** and **`672 / 1,826` NY ZIPs (`36.8%`)** span multiple districts in at least one chamber; **`228` NY ZIPs (`12.5%`)** split *both* chambers. Unpicked chambers are silently dropped; dual-split unpicked ZIPs silently fall back to `gonzalez@nysenate.gov` with literal `Hi [Senator / Assemblymember]'s team,`. |
| **4. Unfilled placeholder & intimidating closing ask** | `syncLetter()` (`public/app.js:631-655`) replaces `[Neighborhood/City, NY ZIP]`, `Hi ...`, and `[Your Name]`, but never touches `[Your NY Street Address & ZIP Code]`. Closing line asks to *"schedule 15 minutes with your Legislative Director"*. | Signers who click Send quickly transmit literal `[Your NY Street Address & ZIP Code]`. Casual constituents hesitate at offering a 15-minute briefing and drop off. |
| **5. High-friction copy fallback** | `#copy-template-btn` (`public/app.js:1093-1101`) copies raw `constituentTemplate.value` (`Subject: ...\n\nBody`). | ProtonMail, Fastmail, work-webmail, and future contact-form-only state users must manually copy recipient emails from the left column, paste the blob, then cut-and-paste `Subject:` out of the body. |
| **6. Unused petition context** | `#company`, `#company-other`, and `#note` collected seconds earlier are ignored when generating the constituent email. | Missed opportunity for effortless personalization (legislative aides weight unique personal constituent notes much higher than identical form letters). |
| **7. Abrupt auto-scroll into dense UI** | After submit (`public/app.js:1048-1054`), page waits `650ms` then scrolls past `#platforms` into a full 2-column directory + 3 statewide committees + 20-row monospace textarea. | Cognitive overload right after the user expected to be "done." |

*(Additional data note from `public/regions/us-ny.json`: `senate:12` currently has no email on file. For length testing, the conservative valid-address pair `senatorjbailey@nysenate.gov,souffrantforrestp@nyassembly.gov` is `60` chars, but those districts do not share a ZIP. The longest pair that actually co-occurs at one ZIP is `gounardes@nysenate.gov,souffrantforrestp@nyassembly.gov` at `11201` = `55` chars. Keep both fixtures distinct.)*

---

## 3. Rejected Alternative: Why Not Send Emails From Our Server?

The most intuitive UX question is: *"Why not add a 1-click 'Send Email Now' button directly on the site using a Cloud Function + SendGrid/Postmark, or Gmail OAuth?"*

We explicitly evaluated and **rejected** server-side or OAuth sending for five structural reasons:

1. **DMARC & `.gov` legislative spam filtering:** A server cannot send `From: constituent@gmail.com` (DMARC rejects spoofing). Sending `From: outreach@laborethics.org` with `Reply-To:` causes state legislative mail gateways and constituent CRMs to bucket messages as bulk advocacy form-mail—far lower weight and deliverability than a real email sent from a constituent's own inbox.
2. **Spam-relay abuse & CAPTCHA tax:** Any public unauthenticated endpoint that sends mail to NY State Senators becomes an immediate abuse target, requiring rate-limiting, CAPTCHAs (directly violating `PRODUCT.md` Principle #1), and paid transactional mail infrastructure.
3. **Breaks `intake-mode="static"` ($0 forkability):** One of the core architectural commitments of `laborethics.org` is that any organizer can deploy a zero-backend, zero-PII static site on GitHub Pages / Cloudflare Pages for `$0/month`.
4. **Gmail OAuth (`gmail.send`) is a non-starter:** Requesting Google's restricted `gmail.send` scope triggers mandatory CASA Tier 2 third-party security audits, scary OAuth consent screens, and steep drop-off.
5. **Preserves the `#privacy` contract:** Today's approved privacy notice promises: *"The letter to your lawmakers opens in your own email app. We never see it."* Keeping composition 100% client-side maintains zero liability over constituent correspondence.

---

## 4. Proposed Client-Side Email UX Architecture

The redesign is organized into **five modular pillars** that fit cleanly inside the existing vanilla HTML/CSS/ES-module stack (zero build step, zero third-party SDKs, full compatibility with `region.js` and future forks).

### Pillar 1: Direct Webmail Launchers + Smart Device/Domain Promotion

Replace the single `Open in Email App` button with direct compose actions supporting the clients job seekers actually use:

| Provider | Compose URL Pattern | Notes & Limits |
|---|---|---|
| **Gmail (Web)** | `https://mail.google.com/mail/?view=cm&fs=1&to={to}&cc={cc}&su={subject}&body={body}` | Candidate URL to validate with comma-separated `to`, optional `cc`, newlines, and full bodies. Do not claim an ~8 KB limit without a real-client test. Opens in new tab (`target="_blank" rel="noopener noreferrer"`). |
| **Outlook.com (Web)** | `https://outlook.live.com/mail/0/deeplink/compose?to={to}&cc={cc}&subject={subject}&body={body}` | Covers personal `@outlook.com`, `@hotmail.com`, `@live.com`, `@msn.com` accounts. Opens in new tab (`rel="noopener noreferrer"`). |
| **Yahoo Mail (Web)** | `https://compose.mail.yahoo.com/?to={to}&cc={cc}&subject={subject}&body={body}` | Covers `@yahoo.com` / `@ymail.com` / `@aol.com` users. Opens in new tab (`rel="noopener noreferrer"`). |
| **Default Mail App** | `mailto:{to}?cc={cc}&subject={subject}&body={body}` | Best option on **iOS / Android** (hands off natively to Apple Mail, Gmail app, Outlook mobile, etc.) and desktop Apple Mail / Thunderbird / Outlook desktop users. |

**Smart Default Ordering (Zero-Tracking, In-Memory Only):**
- **Mobile / coarse pointer (`(pointer: coarse)` or mobile UA):** Keep **Open in Mail App** (`mailto:`) as the primary blue button, because mobile `mail.google.com/mail/?view=cm` URLs often redirect awkwardly to mobile web or app-store banners instead of the native Gmail app. Keep webmail buttons available as secondary options underneath.
- **Desktop (`(pointer: fine)`):**
  - If the user optionally entered `#signer-email` in the petition form above, inspect its domain **strictly in browser memory** to promote their matching client as the primary button:
    - `@gmail.com` / `@googlemail.com` → primary: **Open in Gmail**
    - `@outlook.com` / `@hotmail.com` / `@live.com` / `@msn.com` → primary: **Open in Outlook**
    - `@yahoo.com` / `@ymail.com` → primary: **Open in Yahoo Mail**
    - `@icloud.com` / `@me.com` / `@mac.com` → primary: **Open in Mail App**
  - If no email was entered (or an unrecognized/custom domain was entered) on desktop: show **Open in Gmail** and **Open in Mail App** prominently alongside compact secondary buttons for **Outlook** and **Yahoo** (exact layout to be finalized in review—avoiding clutter while keeping 1-click access).

*(Edge-case safeguard: retain the existing Windows `> 1900`-char clipboard fallback ONLY on the `mailto:` action if a user switches to the long/detailed template or writes a very long custom edit—while webmail links carry the full text without truncation.)*

---

### Pillar 2: Structured "Email Envelope" Composer

Transform `.letter-box` from a bare `Subject: ...` textarea into a scannable, email-client-style envelope aligned with `DESIGN.md` (`0px` square corners, `1.5px`/`2px` press-black ink borders, tabular monospace strictly for addresses and plain-text email copy):

```text
┌────────────────────────────────────────────────────────────────────┐
│ READY-TO-SEND EMAIL TO YOUR NY LAWMAKERS                           │
├──────────┬─────────────────────────────────────────────┬───────────┤
│ TO       │ [Sen. Erik Bottcher] [Asm. Tony Simone]     │ Copy      │
│          │ [ ] Also CC Senate Internet & Tech Chair    │           │
├──────────┼─────────────────────────────────────────────┼───────────┤
│ SUBJECT  │ Constituent request (Jan 2027): Restrict…   │ Copy      │
├──────────┴─────────────────────────────────────────────┴───────────┤
│ Tone: [ Quick note (Recommended) ] [ Detailed + offer 15-min call ]│
│ Optional: [ + Add my Mercor note ]  (only shown if filled above)   │
├────────────────────────────────────────────────────────────────────┤
│ Hi Senator Erik Bottcher and Assemblymember Tony Simone's teams,   │
│                                                                    │
│ I live in Manhattan, NY (10001) and I'm writing to ask your        │
│ office to support a "Human Review First" bill in January 2027...   │
│                                                                    │
│ Thank you for your time,                                           │
│ Jane Doe                                                           │
│ Manhattan, NY 10001                                                │
├────────────────────────────────────────────────────────────────────┤
│ [ Open in Gmail ↗ ]  [ Mail App ]  [ Outlook ]  [ Yahoo ]          │
│ [ Copy Message ]   ✓ Copied / status live region                   │
└────────────────────────────────────────────────────────────────────┘
```

**Key UX Gains:**
1. **Total recipient transparency:** Users see *exactly* who receives the email before clicking Send. No more guessing what `mailto:` will populate.
2. **Opt-in statewide committee CC:** Right now, once a valid ZIP is entered, the Senate Internet & Technology Committee Chair (`gonzalez@nysenate.gov`) vanishes from the recipient list. An unchecked-by-default (or checked-by-default—see Open Question #3) toggle lets signers CC the relevant committee chair cleanly via the `cc` parameter without conflating her with their district reps (and deduplicates automatically if Sen. Gonzalez *is* the user's own district senator!).
3. **Zero-friction manual copy for every other client & web form:** Separate 1-click **Copy** buttons for `To`, `Subject`, and `Message` make ProtonMail, Fastmail, work webmail, and **contact-form-only lawmakers** (`officeContactForm(office)`) painless—never forcing users to slice `Subject:` out of the body.
4. **Contact-form-only office support (multi-state readiness):** When a matched office has no email but has a `contactFormUrl` (common in other US states per `research/REGION_RESEARCH_FINDINGS_US.md`, tested in `scripts/fixtures/hard-cases.region.json`), the `To:` row explicitly flags that office with a direct **Open Contact Form ↗** link right beside the **Copy Message** button.

---

### Pillar 3: Zero-Edit Send-Ready Default Letter + Optional Presets

Make the default email **immediately sendable without editing a single word**, while preserving the fuller policy brief for motivated constituents/organizers.

#### 3.1 Eliminate Unfilled `[Brackets]`
- Replace the never-filled `[Your NY Street Address & ZIP Code]` line with automatic locality + ZIP fill from what the user already typed (e.g., `Brooklyn, NY 11238`, or omitted gracefully before a ZIP is entered).
- Optional: offer a subtle, non-stored inline note or optional client-only street input (*"Add street address (optional, never saved — helps offices verify district)"*) if an organizer feels Albany offices strongly prefer a street address in constituent emails. See Open Question #2.

#### 3.2 Two-Preset Letter Structure (`Quick Note` Default vs. `Detailed + Briefing`)
- **Preset 1 — `Quick Note` (Default, ~140–170 words):**
  - Asks the lawmaker to support/sponsor the three-part *Human Review First* standard in January 2027.
  - Preserves all settled statutory phrasing from `HANDOFF.md` Section 3 (Rule #1 performance carve-out, Rule #2 individualized human review before video requests for shortlisted candidates, Rule #3 void AI-training/sublicensing clauses + *"deletion within 30 days unless another law requires a restricted copy to be kept"*).
  - **Removes** the intimidating *"Could I schedule 15 minutes with your Legislative Director..."* ask from the default.
  - **Proposed length target, not yet verified:** Test the final letter with the conservative valid-address pair (**60 chars**) and the longest actually co-occurring pair (**55 chars** at `11201`), longest member names, and longest locality (`Mid-Hudson & Adirondacks, NY`). The document reports **`1,722` URL-encoded chars**, but does not include the proposed letter text, so this review could not reproduce that result. Treat it as a target until the actual copy is supplied and tested. Keep the existing Windows clipboard fallback even for shorter letters.
- **Preset 2 — `Detailed + Request 15-Min Briefing` (~310 words):**
  - Preserves the current comprehensive NY letter naming Mercor, Alignerr's Terms of Use, NYC Local Law 144 gaps, and the 15-minute Legislative Director briefing offer—ideal for organizers or highly engaged constituents.
- **Preserving manual edits:** Just like `userEditedTemplate` today, once a user manually edits the textarea, automatic re-syncing stops unless they explicitly click a preset button or "Reset letter" (preventing accidental clobbering of user edits).

#### 3.3 Opt-In In-Memory Personalization (`firebase` mode)
- If the signer selected a company (`#company` / `#company-other`) or wrote a short story (`#note`) in the petition form above, display a subtle opt-in checkbox above the body:
  - `[ ] Include my experience from above`
- When checked, injects a clean 1–2 sentence paragraph right after the opening line (e.g., *"I recently ran into this with Mercor: [user's note]"* or *"I recently encountered a mandatory pre-application video screen with Mercor."*).
- Runs **100% client-side in browser memory while composing on this site**; no new campaign-server submission or storage is needed. Once the user chooses a compose destination, that provider necessarily receives the draft fields needed to open it. The user can edit the draft before sending. Update the privacy explanation accordingly; do not say the provider never receives it.

---

### Pillar 4: Fixing the Split-ZIP Bottleneck (72.7% of NYC)

Because `72.7%` of NYC ZIPs (`36.8%` statewide) span multiple districts, split-ZIP UX cannot be an edge case—it is the **primary NYC experience**.

We must preserve the settled civic rule in `public/app.js:708`: **never mass-email non-constituent offices** just because a ZIP overlaps them. Instead, make picking the right office effortless and impossible to miss:

1. **Inline street-lookup link right inside the split box:** Whenever a chamber has `items.length > 1`, place the chamber's `lookupUrl` (*"Not sure which Senator represents your block? Check by street ↗"*) immediately above or beside that chamber's radio buttons—rather than burying it at the bottom under *Key Albany Committees*.
2. **Clear visual grouping by chamber:** Group `#local-reps-list` with clear chamber subheadings (`NY Senate — Pick 1` / `NY Assembly — Matched ✓`) so a ZIP with 3 Senators + 2 Assemblymembers reads as two tiny 1-of-N decisions instead of a flat 5-card list.
3. **Explicit `To:` prompt & soft Send guard:**
   - While a split chamber is unpicked, the `To:` bar shows a crisp warning chip (e.g., `Senate: pick 1 on the left`) in addition to any already-matched chamber.
   - If the user clicks a Send button while **zero** district recipients are selected on a split ZIP (today's silent fallback trap!), intercept or highlight the unpicked chamber radio group (`scrollIntoView` + focus + status message: *"Choose your Senator or Assemblymember first so this goes to your office, or check 'CC Senate Internet & Tech Chair' to email the committee directly."*).
   - Once one chamber is picked (or both), the `To:` bar turns crisp and ready.
4. **Why we are NOT adding automatic street-address geocoding in v1:** Sending a user's full street address to a third-party geocoder (US Census Geocoder / Geocodio / OpenStates) breaks the explicit *"no address saved"* privacy posture (`public/ny/human-review-first/index.html:409`), introduces external API uptime/CORS dependencies, and adds latency. Linking directly to the official `.gov` lookup tools right next to the radio buttons avoids adding a geocoding dependency or sending an address to a geocoder from this page. It still takes the user to an external official site; do not describe the lookup as zero third-party data transfer.

---

### Pillar 5: Smoother Post-Sign Transition (Two Options for Review)

Right now, `650ms` after signing (`public/app.js:1048-1054`), the page auto-scrolls past `#platforms` into the full `#albany-contacts` section. Two cleaner handoff patterns are proposed for review:

- **Option A — Focused "Step 2" Arrival (Lower complexity, consistent layout):**
  - Keep the smooth scroll to `#albany-contacts` (or reduce disorientation by offering an immediate **"Step 2: Email Your Lawmakers ↓"** CTA in `#submission-receipt` alongside or instead of an automatic 650ms jump—note: automatic scrolling after 650ms can feel jarring to screen-reader and mobile users who are still reading their confirmation number!).
  - Place **Your Local Lawmakers** and the **Email Envelope Composer** side-by-side at the top of `#albany-contacts`, and tuck **Key Albany Committees (Statewide)** into a clean secondary row or `<details>` block beneath them so arriving signers see only *their reps + Send buttons*.
- **Option B — Inline 1-Click Send Inside `#submission-receipt` (Highest conversion for unambiguous ZIPs):**
  - For the `63.2%` of statewide ZIPs (`27.3%` NYC) where both Senator and Assemblymember match unambiguously, show a compact **"Step 2: Send Your Constituent Email"** bar *directly inside `#submission-receipt`* (`Open in Gmail` / `Open in Mail App` + `Preview or edit letter ↓` anchor link).
  - For split ZIPs, `#submission-receipt` explicitly says *"ZIP 10003 spans multiple districts — pick your lawmakers below to email them ↓"* and focuses `#local-reps-box`.
  - **Tradeoff:** Option B is intended to reduce drop-off for single-district signers, at the cost of allowing a user to open a draft they haven't previewed yet (mitigated because they still review and click Send inside their own Gmail/Mail app). This conversion claim needs measurement; Section 9 recommends the single-composer alternative.

---

## 5. Design System, Accessibility & Mobile Guardrails

All proposed UI additions must strictly follow `DESIGN.md`:

- **Geometry & Surfaces:** `0px` square corners everywhere (including recipient chips, tone toggle buttons, and envelope header rows). Flat `2px` / `1.5px` `--ink-black` borders; no rounded pills, no drop shadows.
- **Color Discipline:**
  - Primary send button uses `--civic-blue` (`#184A66`) / `--civic-blue-hover` (`#0F354B`) with white `Barlow Condensed` 800 text.
  - Secondary provider/copy buttons use `.btn-secondary-sm` (`--paper-white`, `1.5px solid --ink-black`, `--notice-yellow` hover).
  - Unpicked split-ZIP warning chip uses `--notice-yellow` / `--ink-on-yellow-sub` (never mid-gray on yellow) or `--alert-red-wash` / `--alert-red` only on attempted send without selection.
  - Verified matched recipient tags use `--civic-blue-wash` / `--civic-blue` (consistent with `.rep-badge`).
- **Typography:** `Public Sans` for labels/buttons, `Barlow Condensed` for headings/primary CTA, `JetBrains Mono` strictly for email addresses, postal codes, and the plain-text message body (*Honest Monospace Rule*). No uppercase eyebrows/kickers above headings (*Self-Standing Heading Rule*).
- **Accessibility:**
  - Every `Copy` button announces completion via an `aria-live="polite"` region (e.g., `"Copied recipient emails"`, `"Copied subject"`, `"Copied email message"`).
  - All provider external links (`Gmail`, `Outlook`, `Yahoo`) include `target="_blank" rel="noopener noreferrer"` and clear accessible text/indication that they open in a new tab.
  - Touch targets meet `≥48px` (`52px` on `@media (pointer: coarse)`).
  - Clicking `districtPhone` / `capitolPhone` (optional quick win): render phone numbers as `<a href="tel:...">` on mobile so callers can tap to call if they prefer calling over emailing.

---

## 6. Compatibility, Privacy & Test Impact

| System Surface | Compatibility & Required Checks |
|---|---|
| **`intake-mode="static"`** | Provide the same recipient and compose behavior. In static mode, `#static-signer-name` populates the signature and the personalization checkbox (`+ Include my experience`) stays hidden. The campaign server receives no typed form content during composition; an intentional webmail or lookup navigation is a separate external handoff. |
| **Region Framework (`public/region.js`)** | Remains 100% region-neutral. Multi-member districts, vacant seats, seat-level emails, unicameral regions, and contact-form-only seats (`officeContactForm`) continue to derive from `region.js` with zero NY hardcoding in `app.js`. |
| **Campaign Packs (`campaigns/<slug>/campaign.json`)** | Already stores `letter.subject` and `letter.body` separately (`public/campaign.js:152-157`), aligning directly with the split `Subject` / `Message` envelope! Optional future enhancement: allow an optional `letter.shortBody` in `campaign.json` schema (backwards-compatible). |
| **Security Rules & Tests** | Zero changes to `firestore.rules`, `storage.rules`, or `scripts/test_firestore_rules.mjs` / `test_storage_rules.mjs`. `node scripts/test_region_pack.mjs` and `node scripts/test_campaign_pack.mjs` must continue passing; add pure Node unit tests for URL builders (Gmail, Outlook, Yahoo, `mailto:`), length budgeting, and CC deduplication. |
| **Privacy Notice (`#privacy`) — APPROVAL CHECKPOINT** | Per `HANDOFF.md` Decision #7, `#privacy` wording was organizer-approved and may only change with explicit approval. Current copy states: *"The letter to your lawmakers opens in your own email app. We never see it."* Reviewer/organizer should confirm whether adding Gmail/Outlook/Yahoo webmail links warrants updating *"your own email app"* to *"your own email app or webmail"* (and updating `#static-privacy-note` accordingly). |
| **Settled Legal Copy Guardrails** | Both the `Quick Note` and `Detailed` letter presets must retain verified statutory wording: Rule #1 performance carve-out, Rule #2 individualized human review before video requests, and Rule #3 *"unless another law requires a restricted copy to be kept"* (29 C.F.R. § 1602.14 compatibility). |

---

## 7. Phased Implementation Plan (Post-Review)

### Phase 1 — Core Email UX Upgrade (Recommended MVP Scope)
1. **Envelope UI in `public/ny/human-review-first/index.html` & `public/styles.css`:** Add `To:` chip bar + Copy, opt-in statewide committee `CC` checkbox, separate `Subject:` input + Copy, clean `Message` body + Copy.
2. **Multi-Provider Launchers in `public/app.js`:** Wire `Gmail`, `Outlook.com`, `Yahoo`, and `Mail App (mailto:)` with device-aware (`pointer: coarse`) and in-memory `#signer-email` domain promotion + `rel="noopener noreferrer"`.
3. **Zero-Bracket Concise Default + Preset Toggle:** Ship the verified `< 1,900`-char `Quick Note` default (eliminating Windows truncation and `[Your NY Street Address & ZIP Code]`) alongside a 1-click `Detailed + 15-min briefing` toggle and opt-in `+ Include my experience` checkbox (in `firebase` mode).
4. **Split-ZIP Polish:** Surface inline chamber lookup links beside unpicked radio groups, show explicit unpicked status in the `To:` bar, and add the soft Send guard so split-ZIP users never silently miss their lawmakers.

### Phase 2 — Optional Polish (If Approved in Review)
1. **Post-Sign Handoff Refinement:** Implement Option B (inline quick-send inside `#submission-receipt` for unambiguous ZIPs) or replace the automatic `650ms` scroll with an explicit user-triggered scroll / focused arrival state.
2. **Clickable `tel:` Links & Post-Send "Done / Share" State:** Turn displayed district/capitol phone numbers into `tel:` links and show a lightweight confirmation/share strip after a user clicks a compose button (*"Sent your email? Share Human Review First NY with another NY job seeker"*).

---

## 8. External Reviewer Checklist & Open Decisions

Please review and advise on the following before implementation begins:

1. **Default Letter Length & Tone:** Do you agree with switching the default constituent email to the concise ~140–170-word `Quick Note` (removing *"schedule 15 minutes with your Legislative Director"* from the default and keeping the full version + briefing offer as a 1-click `Detailed` toggle)?
2. **Street Address Handling:** Legislative offices sometimes ask for a street address to confirm district residency, while exhausted applicants often prefer not to type it. Should we:
   - *(A — Recommended)* Sign cleanly as `Name / Locality, NY ZIP` with zero `[brackets]` and let users optionally add a street address in their mail client; or
   - *(B)* Add an optional, never-saved `Street address (optional, for email only)` input inside the envelope composer?
3. **Committee Chair CC Default:** When a valid local district rep is matched, should **`Also CC Senate Internet & Tech Chair (Sen. Gonzalez)`** default to **checked** (maximizes volume to the committee of jurisdiction) or **unchecked** (keeps outreach strictly targeted to the user's own district reps unless opted in)?
4. **Post-Sign Handoff (`Option A` vs. `Option B`):** Should we keep the focused scroll to `#albany-contacts` (and reconsider the automatic `650ms` scroll for accessibility), or also place 1-click send buttons directly inside `#submission-receipt` for unambiguous ZIPs?
5. **Webmail Provider Set & Edge Cases:** Are `Gmail`, `Outlook.com`, `Yahoo Mail`, and `Mail App (mailto:)` the right four launchers? Any concerns about `outlook.live.com` vs. `outlook.office.com` (personal vs. Microsoft 365 accounts), or mobile browsers mis-detecting `pointer: coarse`?
6. **Privacy Notice Sign-Off:** Does adding Gmail/Outlook/Yahoo webmail compose links require updating *"opens in your own email app"* in `#privacy` (line 502) and `#static-privacy-note` (line 522) to *"opens in your own email app or webmail"*?
7. **In-Memory Personalization (`+ Include my experience`):** Any defamation or moderation concern with offering a client-side checkbox that copies the user's own `#company` + `#note` into *their own* personal email draft (remember: the user sends it from their own inbox and edits it freely; `laborethics.org` never transmits it)?

---

## 9. Review Feedback & Implementation Decisions — December 12, 2026

**Review outcome: approve the direction, revise the plan before implementation.** The problem framing is strong: make recipients visible, provide a send-ready default, preserve manual copy, and stop the timed scroll. The largest risk is no longer the basic redesign; it is adding provider detection, presets, CC choices, personalization, and a second send location without first making the core recipient-to-draft path dependable.

### 9.1 Recommended Decisions (Resolves Section 8)

| Decision | Recommendation | Implementation consequence |
|---|---|---|
| **1. Default letter** | **Yes: make `Quick Note` the default and remove the 15-minute request from it.** Keep the detailed letter available, but do not label the presets as different “tones” when they change substance and commitments. | Name them **Short request** and **Detailed policy + meeting request**. Supply the actual short copy for organizer/legal review before implementation. Retain the settled three-rule wording; the opening should lead with time theft rather than AI-training policy. |
| **2. Street address** | **Choose A for v1: no street-address field.** A locality and ZIP make the letter send-ready without requesting more sensitive data. A street address may help an office verify residency, but it does not resolve an ambiguous ZIP into a district selection. | Show the signature as `Name / locality / ZIP`. Tell users that an office may ask for a street address to verify residency. Revisit an optional field only if that need is confirmed; do not describe a ZIP lookup as verified residency. |
| **3. Committee CC** | **Default unchecked.** Do not turn an individual constituent action into an automatic extra recipient. More volume is not evidence of more influence. | Explain the purpose beside the checkbox. CC is separate from the split-ZIP selection and cannot substitute for choosing a district office. Deduplicate the chair if already a selected local recipient. |
| **4. Post-sign transition** | **Choose a revised A: signed receipt → explicit “Email your lawmakers” action → one composer.** Do not implement Option B's second provider/send bar in the receipt. | Remove the `650ms` jump entirely. On submit, reveal the receipt and focus its heading without a delayed focus change. The receipt must explicitly say **“Signature saved; email not sent yet.”** Let the user activate the next step. There should be one canonical draft and one compose action area, not two places that can diverge. |
| **5. Providers** | **Use explicit, user-overridable provider choices; do not make Gmail the generic desktop default.** The supplied email domain is a useful hint, not proof of which account or app is signed in. | Provide one primary compose action, a visible **Change email service** choice, and separate copy actions. Do not require pointer detection for correctness. Retain Mail App on every device. Support Outlook work/school accounts through the appropriate Microsoft 365 compose route, rather than promising that the personal Outlook URL covers them. |
| **6. Privacy notice** | **Yes: organizer must approve a wording update.** “Your own email app or webmail” is clearer, but a provider link still sends the chosen draft fields to that provider. | Explain the handoff at the action, not only in the privacy section: **“Opens your selected service with this draft. You review and send it there.”** Update the static-mode and static-panel copy as well. No claim should imply that Gmail/Outlook/Yahoo never receive the draft. |
| **7. Personalization** | **Defer from the first implementation.** It adds editing, privacy, length, and state-management complexity to a flow that should be reliable first. | If added later, default unchecked and label it as an editable draft suggestion, not a verified statement. Do not automatically describe every selected platform as requiring a video interview; preserve the user's wording and attribution. |

### 9.2 Corrections to the Baseline and Claims

1. **The NYC split-ZIP statistic is reproducible when the city definition is explicit.** In `public/regions/us-ny.json`, ZIPs beginning `100`, `101`, `102`, `103`, `104`, `111`, `112`, `113`, `114`, or `116` produce **209 entries, 152 split across at least one chamber (72.7%)**. The statewide figures also check: **672/1,826 (36.8%)** split at least one chamber; **228 (12.5%)** split both. Adding Queens `11004`/`11005` produces **153/211 (72.5%)**. State the definition once and use the original 209-entry figure consistently; these are mapped ZCTA/postal-code relationships, not proof of individual residency or email completion.
2. **The current letter-length figures are reproducible after HTML decoding.** The live textarea is `2,209` raw characters including `Subject:` and its following blank line (`330` whitespace-delimited words); the body alone is `2,115` characters. A live initial `mailto:` measured `2,999` characters; recomputed examples at `10001`, `10003`, and selected `11238` measured `2,982–3,019`. With the conservative `60`-character encoding fixture, the URL is `3,033` characters. Record the counting convention and fixture rather than mixing body-only and whole-draft figures. All of these exceed the existing `1,900` safeguard.
3. **Replace categorical language about people and clients.** The repository proves the current Windows fallback fires for this long letter, not “100% Windows truncation” as a universal client fact. “Majority of desktop webmail users” needs a sourced audience measurement; say **“desktop webmail users without a configured mail handler”** instead. Do not use unmeasured claims such as “solves 90% of friction” or “dramatically cuts drop-off.”
4. **The `1,722` short-letter calculation is not reproducible yet.** Section 3.2 now labels it a target rather than a verified result. Commit the actual short and detailed letter text, then measure the final encoded URL with recipient, subject, greeting, signature, and any optional content included.
5. **Provider URL limits are hypotheses until tested.** The table's “~8 KB cleanly” statement and presumed comma-separated recipient behavior are not evidence of cross-client support. URL construction succeeding does not prove that the recipient's client populated all fields. Real-client tests are required before making support claims.
6. **Separate platform fallback from contact-form fallback.** A form-only office already shows a contact link in the directory. A combined email cannot also deliver through a form. When a form is required, offer a distinct **Open contact form → copy subject and message** path; do not imply that a mail compose action includes that office.
7. **A fallback recipient must be labeled as an alternative, not a local match.** Today an unresolved split ZIP can silently send to the statewide fallback while the greeting names no local lawmaker. The new design must show the actual destination and intent before opening anything.

### 9.3 Review Method & Observed States

Two independent reviews covered the design plan and implementation evidence. The design review used local browser inspection; the technical review used source checks, reproducible data measurements, the mechanical design detector, and available browser tooling. Browser checks confirmed:

- **Valid `10006`:** locality and a named two-lawmaker greeting populated, while the street-address placeholder remained.
- **Split `10001`:** Senate `47/28` and Assembly `75`. Leaving Senate unselected produced an Assembly-only email. This review deliberately permits that partial outreach after a visible warning; it does not require selecting both chambers.
- **Split `10003`:** Senate `27/59/28` and Assembly `66/74`; it is a useful dual-split fixture.
- **Split `11238`:** this ZIP is **not** an unambiguous test case. It maps to Senate `20/25` and Assembly `44/57`. With neither chamber selected, the current draft silently fell back to `gonzalez@nysenate.gov` with the generic district-lawmaker placeholder greeting. Use an actually unambiguous ZIP for that fixture.
- A synthetic local-only submission displayed the receipt; no email was sent or published. Provider integrations and every static-mode state were not exercised end to end.

The proposed design is not an implemented interface, so its conditional usability assessment must not be mistaken for a shipped-result score. The baseline heuristic assessment is **21/40 (Acceptable)**; the revised direction could reach **28/40 (Good)** if the interaction and acceptance contracts below are implemented and verified.

The mechanical detector returned **0 findings** for the campaign HTML. Local browser injection did not produce reliable detector-console evidence, and a separate tab could not be confirmed; no visual overlay is claimed. This does not replace the observed recipient and editing failures above. Real OS mail handling, actual Windows truncation, external provider behavior, clipboard writes, and mobile layout were not verified end to end. Baseline `node scripts/test_region_pack.mjs` (**49 checks**) and `node scripts/test_campaign_pack.mjs` (**21 checks**) passed; those tests cover existing behavior, not this proposed redesign.

| Heuristic | Baseline /4 | Main gap |
|---|---:|---|
| Visibility of system status | 2 | Recipients and draft/send status are not clear enough. |
| Match with the real world | 3 | Familiar letter concept; raw subject/body and technical choices obstruct it. |
| User control and freedom | 2 | Timed movement and undefined preset recovery weaken control. |
| Consistency and standards | 3 | Strong visual system; proposed controls need consistent semantics. |
| Error prevention | 1 | Silent omission, committee fallback, and placeholders remain possible. |
| Recognition rather than recall | 2 | Left-column choices must be mentally connected to an invisible recipient list. |
| Flexibility and efficiency | 2 | Useful alternate routes exist but need hierarchy. |
| Aesthetic and minimalist design | 2 | Dense directory and long monospace draft compete with the final action. |
| Error recognition and recovery | 2 | Form validation is helpful; recipient and editing recovery are incomplete. |
| Help and documentation | 2 | District selection and provider handoff need concise, contextual guidance. |

**Design-specificity verdict:** the recipient-transparent envelope fits the inverted labor-compliance placard and the real constituent task. Keep the three central questions visible—**Who receives this? What does it say? Where should the draft open?**—rather than letting provider settings turn it into a generic outreach dashboard.

### 9.4 Required Interaction Contract

**A. One canonical state; manual edits always win.**

- Store the selected office(s), optional CC, subject, body, provider preference, and dirty state in one model. Every visible recipient row and every provider/copy action reads that same state. Track subject and body edits separately so recipient changes do not overwrite an edited subject and subject edits do not freeze the body unnecessarily.
- Once the user edits subject or body, stop automatic regeneration of that edited content across ZIP changes, representative changes, CC changes, and personalization changes. Never silently discard an edited letter. Preserve the user-edited flag on rerenders; no reset/rebuild control is available in the current baseline, so the redesign must add an explicit recovery path.
- Changing recipients while an edited draft is open must show: **“Recipients changed. Your edited message was kept.”** Offer a deliberate **Update greeting** or **Rebuild letter** action rather than regenerating the whole body.
- A preset switch is a replacement action. Warn **“Replace your edits with this letter?”** when dirty; provide **Keep my edits** and **Replace letter**. A non-destructive separate draft or undo is preferable, but a confirmation is the minimum.
- Do not rely on the existing `blur`-only Firebase name sync for a zero-edit claim. Compose from the submitted petition snapshot in Firebase mode and the current static fields in static mode. Static mode needs a deliberate **Use this name in the letter** action or an immediate, non-destructive sync before edits begin. If the optional static name is empty, omit the name/signature line gracefully—never leave `[Your Name]` or an empty bracketed placeholder.
- Use **“Ready to review and send—no edits needed for the default”** rather than an absolute zero-edit guarantee for every state. Before ZIP lookup, an empty composer should explain the next action rather than display unresolved placeholders.
- If personalization is added later, insertion and removal must be deterministic and must not delete edits around the inserted paragraph or insert duplicates. Unchecking cannot regenerate the entire message.

**B. Recipient readiness must be more precise than one warning chip.**

Show one concise status per chamber: **Included**, **Choose one**, **No email — use contact form**, or **No office matched**. Show actual email addresses under recognizable names, with an optional CC group visually distinct from district recipients. Generate the greeting from the exact final recipient set; a committee-only draft must say **“Hello Senate Internet & Technology Committee staff”** (or its region-pack equivalent), not address the chair as a district lawmaker.

- If one chamber is matched and the other is unresolved, **allow emailing the matched office**. Explain who will receive it and offer the other chamber's lookup/contact path. Do not make two choices a prerequisite for one valid email.
- If no district recipient is selected, disable or intercept all provider actions and focus the first unresolved, properly labeled radio group. Do not silently use the committee fallback. Offer a separate **Email the committee instead** action, explaining that this is not their district office.
- Do not make a district radio look required when an official contact form is the available route. Vacant seats and missing holders need honest empty states, not a dead send button.
- Use chamber fieldsets/legends or equivalent radio-group labeling. Preserve the chosen recipient on a rerender, return focus predictably after an attempted send, and expose changing status text without replacing a large live region that rereads the whole directory.
- **Preserve generic region data.** Committee choices, contact-form actions, and recipient readiness must come from region/campaign configuration, not a new NY-specific checkbox hardcoded in `app.js`. “Unicameral” does not automatically mean every member is region-wide; preserve office/seat distinctions.

**C. Progressive disclosure is the design, not an extra layer of controls.**

The first view should contain: signed/next-step status, matched recipients or the choice needed, a readable message preview, and one primary **Open draft** action with its destination named. Keep **Short / Detailed**, CC, personalization, and provider alternatives in secondary areas. The proposed four providers + three field-copy buttons + two presets + CC + personalization + local radio cards is too many simultaneous decisions for the promised low-friction experience.

- Avoid the illustrated uppercase **READY-TO-SEND EMAIL** eyebrow above the heading; it conflicts with the Self-Standing Heading Rule. Use the heading itself: **“Review your email.”**
- Preserve readable Public Sans body copy in the editing surface. JetBrains Mono may remain for addresses, ZIPs, and raw plain-text copy, but a 20-row editable message should not become a wall of tiny monospace text. A readable editing surface can still serialize to plain text.
- On narrow screens, place recipient resolution immediately before the draft/actions it controls. A left-column instruction such as **“pick 1 on the left”** becomes wrong after the single-column breakpoint. Use **“Choose your Senator below”** or an explicit anchored action. Do not leave every statewide committee between local recipient selection and the composer.
- The current `field-sizing: content` textarea grows to the letter's full length and can push the action below a long mobile scroll. Use a bounded editing region or collapsed readable preview with **Edit message**, keeping recipient status and the primary compose action close to the summary.
- Provide a visible **Copy email** path for unsupported clients and failed launches. Separate **Copy recipients**, **Copy subject**, and **Copy message** are useful, but keep the routine path compact. On clipboard denial, select the relevant field and give device-appropriate instructions rather than reporting success.
- Keep the existing short Windows `mailto:` fallback, but do not replace a detailed draft with a paste placeholder without telling the user **before** they open it. Webmail and copy routes need equivalent failure guidance.

### 9.5 Accessibility and Post-Launch Truth

- The compose buttons open a **draft**, not a sent email. Say **“Draft opened in Gmail. Review and send it there.”** Never display a post-send confirmation merely because a link was clicked. Phase 2's **“Sent your email?”** share prompt is permissible as a question, but it is not delivery confirmation and must not be counted as one.
- New-tab links need an accessible new-tab indication. Preserve keyboard focus on the originating control when the user returns; offer **“Back to your draft”** without resetting edits or recipients.
- Announce only the concise changed status. Avoid moving focus after a timer, scrolling away from the receipt, or marking the whole representative list live on every keystroke.
- Minimum target sizes must include the compact copy/provider controls and radio labels, not only the existing primary/secondary buttons. Verify at 320–390 CSS px, 200% zoom, keyboard-only, VoiceOver/NVDA, and with reduced motion.
- No claim of “zero network requests” can include the user's intentional webmail navigation. Precisely distinguish **no campaign-server transmission during composition** from the necessary handoff to the selected provider.
- Street lookup links are also external disclosures of whatever the user enters on the official site. Label them **“Check on the official Senate/Assembly site”** and do not promise that looking up an address involves no third party.

### 9.6 Acceptance Gates Before Calling This Done

1. **Content gate:** Final `Quick Note` and `Detailed` copy are included in the repository and pass organizer/legal review. Both retain the settled three-rule language and contain no unresolved bracket placeholder on a valid, named submission. Also verify unknown locality, empty optional static name, no ZIP, vacant seat, and committee-only output; unknown signature/locality lines must be omitted gracefully.
2. **Recipient gate:** Test unambiguous, one-chamber-split, dual-split, vacant/no-holder, office-without-email, contact-form-only, multi-holder, unlisted-code, invalid-code, loading, and pack-failure states. A user can always identify who will and will not receive the message.
3. **Editing gate:** Change name, ZIP, representative, CC, preset, and provider before and after manual edits. No change silently destroys work; no stale recipient is hidden behind an old greeting; reset/rebuild is explicit.
4. **Provider gate:** Test actual Gmail personal, Outlook personal, Microsoft 365 work/school, Yahoo, iOS Mail/Gmail, Android mail handling, Windows `mailto:`, macOS `mailto:`, and an in-app browser. Check To, CC, subject, newlines, punctuation, Unicode, multiple recipients, and full body—not just whether a new tab opens.
5. **Fallback gate:** Deny clipboard permission, test unavailable/unconfigured mail handlers, and exercise >1,900-character Windows drafts. Every route leaves an actionable copy/contact-form path and never reports a send that did not happen.
6. **Mode and portability gate:** Run `node scripts/test_region_pack.mjs` and `node scripts/test_campaign_pack.mjs`. Add unit/browser coverage for provider URL construction, length budgeting, CC deduplication, manual-edit preservation, form-only routing, and both intake modes. Verify no new NY-specific facts leak into the reusable engine.
7. **Evidence gate:** If measuring effectiveness, count **compose attempts**, **copy fallbacks**, and **lookup usage** separately. Do not infer sent emails or legislative impact from a compose click. Any future measurement needs an explicit privacy review; this redesign itself requires no analytics.

### 9.7 Revised Delivery Order

1. **Foundation first:** explicit receipt-led transition, separate subject/body, canonical recipients, honest readiness states, manual-copy fallback, and edit-preservation behavior.
2. **Then the letter:** final concise copy, detailed preset with replacement protection, and reproducible encoded-length tests.
3. **Then provider choice:** Gmail/Outlook/Yahoo/Mail App with a user override and tested Microsoft 365 handling; no provider detection is required for a correct flow.
4. **Only after the above works:** optional personalization, phone links, and non-confirmation share prompts. Keep the implementation scoped to the existing ending flow; no accounts, backend mail sending, address geocoding, or analytics are needed.

**Bottom line:** the redesign is worth doing. Ship a trustworthy **signed → choose/confirm recipients → review → open draft → send in their own service** sequence. Recipient truth and preservation of the constituent's words matter more than provider cleverness or another row of buttons.
