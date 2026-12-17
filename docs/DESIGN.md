---
name: Labor Ethics — Human Review First NY
description: Open-source foundation (laborethics.org) and New York State public applicant notice / constituent petition against mandatory pre-application AI and one-way video interviews.
colors:
  notice-yellow: "#F4C430"
  notice-yellow-shade: "#E3B321"
  civic-blue: "#184A66"
  civic-blue-hover: "#0F354B"
  civic-blue-wash: "#E7F0F5"
  alert-red: "#B42318"
  alert-red-hover: "#8E1B12"
  alert-red-wash: "#FEF3F2"
  valid-green: "#146C3B"
  valid-green-wash: "#ECFDF3"
  ink-black: "#11161F"
  ink-on-yellow-sub: "#1E2736"
  ink-on-dark-muted: "#D7DEE8"
  ink-muted: "#364152"
  border-control: "#526071"
  paper-white: "#FFFFFF"
  paper-ledger: "#EDF2F7"
  paper-wash: "#DCE4EE"
typography:
  display:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "clamp(2.2rem, 4.1vw, 3.85rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "clamp(1.9rem, 3vw, 2.55rem)"
    fontWeight: 800
    lineHeight: 1.04
  title:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "1.95rem"
    fontWeight: 800
    lineHeight: 1.05
  body:
    fontFamily: "'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  lead:
    fontFamily: "'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.08rem"
    fontWeight: 400
    lineHeight: 1.55
  sm:
    fontFamily: "'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 400
    lineHeight: 1.5
  xs:
    fontFamily: "'Public Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 700
  mono:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.82rem"
    fontWeight: 500
rounded:
  sharp: "0px"
spacing:
  xs: "0.35rem"
  sm: "0.65rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2.25rem"
  section: "3.5rem"
components:
  button-primary:
    backgroundColor: "{colors.civic-blue}"
    textColor: "{colors.paper-white}"
    typography: "{typography.title}"
    rounded: "{rounded.sharp}"
    padding: "0.8rem 1.25rem"
    height: "50px"
  button-primary-hover:
    backgroundColor: "{colors.civic-blue-hover}"
  button-secondary:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.sharp}"
    padding: "0.65rem 1.15rem"
    height: "50px"
  button-secondary-sm:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.sharp}"
    padding: "0.4rem 0.75rem"
    height: "38px"
  input-field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.sharp}"
    padding: "0.65rem 0.75rem"
    height: "48px"
  surface-petition:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.sharp}"
    padding: "1.75rem 1.65rem 1.85rem"
  site-footer:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.paper-white}"
    mutedTextColor: "{colors.ink-on-dark-muted}"
    linkColor: "{colors.notice-yellow}"
    rounded: "{rounded.sharp}"
    padding: "2rem var(--gutter-x)"
---

# Design System: Labor Ethics (`laborethics.org`) — Human Review First NY

## Overview

**Creative North Star: "The Inverted Labor Compliance Placard"**

Human Review First NY turns the mandatory New York State Department of Labor breakroom compliance notice inside out. Instead of posting employer rules to workers, it states job-seeker rights plainly beside a short New York constituent petition and optional screenshot upload.

The system is direct, architectural, and uncluttered. It pairs saturated safety-yellow poster stock (`notice-yellow`) with crisp white intake paper (`paper-white`), cool municipal bond (`paper-ledger`), heavy press-black rules (`ink-black`), and condensed display lettering (`Barlow Condensed`).

**Key Characteristics:**
- Safety-yellow poster frame owning the upper petition split, balanced by white and cool slate (`paper-ledger`) lower sections.
- Square-cornered (`0px` radius) ledger geometry divided by `4px` outer poster frames and `2px`/`1px` structural hairlines.
- Self-hosted condensed grotesque display headings (`Barlow Condensed`), plainspoken body prose (`Public Sans`), and tabular monospace (`JetBrains Mono`) strictly for ZIP codes, numbers, and plain-text email copy.
- Low-friction petition UX: only NY ZIP code and name are required, while screenshot uploads are cleanly highlighted in a welcoming optional callout box rather than gated behind mandatory friction.

## Colors

### Primary
- **Statutory Safety Yellow** (`notice-yellow`): Primary field color for the upper hero poster sheet, plus high-contrast focus outlines and primary navigation CTA on dark bars.
- **Amber Rule Shade** (`notice-yellow-shade`): Tonal step used for the Local Law 144 callout note inside the yellow hero column.

### Secondary
- **Albany Civic Slate Blue** (`civic-blue` / hover `civic-blue-hover` / wash `civic-blue-wash`): Interactive action ink—used for the primary `"Sign the NY Petition"` button, links, focus rings on light paper, and the optional screenshot callout box.

### Tertiary
- **Violation Vermilion** (`alert-red` / hover `alert-red-hover` / wash `alert-red-wash`): Reserved for required-field marks, destructive action controls, out-of-state ZIP notices, and deferred `:user-invalid` validation states.
- **Verified Filing Green** (`valid-green` / wash `valid-green-wash`): Reserved for inline NY ZIP verification, `:user-valid` field borders, completed petition receipts, and clipboard feedback.

### Neutral
- **Press Black Ink** (`ink-black`): Display and body ink, sticky masthead and footer grounds, table headers, and structural poster rules.
- **Tinted Poster Sub-Ink** (`ink-on-yellow-sub`): Secondary running prose over `notice-yellow`.
- **Dark-Bar Footer Ink** (`ink-on-dark-muted`): Secondary footer prose over `ink-black`.
- **Sworn Ledger White** (`paper-white`): Primary reading and form surface for the petition panel, 3-point rule list, company table, and email box.
- **Cool Municipal Bond** (`paper-ledger` / wash `paper-wash`): Alternating lower section background, alternating table rows, and email textarea background.
- **Docket Slate Muted** (`ink-muted`) & **Control Rule Slate** (`border-control`): Secondary hints and high-contrast input borders.

### Named Rules
**The Tinted-On-Yellow Rule.** Secondary copy placed on `notice-yellow` always uses `ink-on-yellow-sub`, never mid-gray.
**The Dark-Bar Focus Rule.** Any interactive control sitting on `ink-black` (masthead, footer) switches its `:focus-visible` outline from `civic-blue` to `notice-yellow` so keyboard focus exceeds 10:1 contrast.

## Typography

**Display Font:** `Barlow Condensed` (with `Arial Narrow`, `sans-serif` fallback)
**Body Font:** `Public Sans` (with system sans-serif fallback)
**Label/Mono Font:** `JetBrains Mono` (with `ui-monospace` fallback)

### Hierarchy
- **Display** (800 weight, `clamp(2.2rem, 4.1vw, 3.85rem)`, `0.98` line-height, uppercase): Hero headline.
- **Headline** (800 weight, `clamp(1.9rem, 3vw, 2.55rem)`, `1.04` line-height, uppercase): Section headings.
- **Title** (800 weight, `1.25rem`–`1.95rem`, `1.05` line-height, uppercase): Petition panel heading, email box heading, and primary buttons.
- **Body** (400/600/700 weight, `1rem`, `1.55` line-height, `60–64ch` measure): Argument prose, 3-point law summary, table descriptions, and form labels.
- **Label / Tabular Mono** (500/700 weight, `0.72rem`–`0.82rem`, `tabular-nums`): 5-digit NY ZIP inputs, inline NY region confirmation, and editable constituent email box.

### Named Rules
**The Self-Standing Heading Rule.** Headings never carry an uppercase eyebrow or kicker stacked above them.
**The Honest Monospace Rule.** `JetBrains Mono` is reserved strictly for postal codes, numeric steps (`1.`, `2.`, `3.`), and plain-text email templates.

## Layout

The page uses three primary bands inside a `1340px` max-width container:
1. **Poster Hero & Petition Split (`7:5` desktop grid):** Left column presents the problem, 3-point NY proposal, and Local Law 144 note; right column (`min-width: 350px`) houses the `#petition` form.
2. **Company Comparison Table (`#platforms`):** Three-column table (`Company`, `What They Require`, `What Their Fine Print Says`).
3. **Albany Lawmaker Directory & Editable Email (`#albany-contacts`):** Two-column layout pairing NY representative contacts with an auto-populated editable email template.

At `≤1080px`, grids collapse to single columns. At `≤680px`, the sticky masthead compacts to brand + `"Sign Petition"` CTA, and the 3-column table reflows into stacked full-width `2px`-bordered ledger blocks with `data-label` field headers.

## Elevation & Depth

Surfaces remain flat printed sheets defined by `4px`, `2px`, and `1.5px` press-black ink rules. Only the white `#petition` form panel uses a soft ambient lift (`0 16px 36px -14px rgba(17, 22, 31, 0.22)`) to stand forward from the yellow poster frame.

## Shapes

All panels, inputs, buttons, callout boxes, and table borders use crisp `0px` square corners (`rounded.sharp`).

## Components

### Buttons, Status &amp; Metadata
- **Primary (`btn-primary`):** `civic-blue` fill with `paper-white` uppercase `Barlow Condensed` 800 text (`50px` min-height), darkening to `civic-blue-hover` on hover.
- **Secondary (`btn-secondary` & `btn-secondary-sm`):** `paper-white` fill, `ink-black` border (`2px` at `50px` height alongside primary CTAs; `1.5px` at `38px` height for compact inline controls), highlighting to `notice-yellow` on hover.
- **Status & Metadata (`campaign-status`, `meta-label`, `rep-badge`):** Borderless typography with zero pastel box fills (`campaign-status` pairs an `8px` square green or red indicator with uppercase `Public Sans`; `meta-label` and `rep-badge` stay clean borderless text).

### Inputs & Screenshot Callout
- **Inputs:** `0px` radius, `1.5px solid` `border-control`, `48px` min-height (`52px` on touch). Validation is deferred to `:user-invalid` with live ARIA sync.
- **Screenshot Callout (`screenshot-callout`):** Soft `civic-blue-wash` box with `1.5px solid` `civic-blue` border framing the optional upload alongside plain-language copy explaining why NY screenshots help without forcing an upload.

### Navigation & Footer
- **Two-Tier Sticky Masthead (`.masthead`) & Context Strip (`.context-strip`):** `ink-black` bar with `notice-yellow` placard mark. Uses two explicit variants:
  - `.masthead--platform` (visitor hub, proposals ledger, brief dossiers, volunteer board, organizer platform page, style guide, and local tools): invariant direct top-bar links (`Proposals`, `Volunteer`, `For Organizers`) with a bottom `notice-yellow` bar on `aria-current="page"` / `data-active-section="true"`, a white-outlined `Find Your State` CTA, and `.masthead-menu-btn` (`Menu`) opening a native `popover="auto"` `.site-directory` sheet listing all destinations by status. No `.masthead-role` descriptor or `#anchor` links appear in `.masthead--platform` on public pages.
  - `.masthead--campaign` (live advocacy pages): `BRAND / CAMPAIGN` yellow-slash breadcrumb, focused page-section jumps (`data-hide-in-static` on duplicate anchor links), solid `notice-yellow` action CTA, and the same `.masthead-menu-btn` + `.site-directory` popover (with `data-hub-link` resolution).
  - `.context-strip` (non-sticky Tier 2 bar below the masthead on Brief Dossiers, For Organizers, and Style Guide): pairs `.context-breadcrumb` (`<ol class="context-breadcrumb-list">`) with horizontal `.context-jumps` (`#anchor` links and `/style-guide/` Index trigger).
- **Sticky Viewport Shell:** `body` uses a full-viewport flex column (`min-height: 100dvh; display: flex; flex-direction: column`), `main` flex-grows with `main > section:last-of-type { flex-grow: 1 }`, and `.site-footer` pins to the bottom (`margin-block-start: auto; flex-shrink: 0`) so tall/oversized screens never show empty canvas below the footer.
- **Componentized 2-Column Site Footer (`.site-footer`):** Static per-page `ink-black` band pairing `.footer-brand` with a 2-column `.footer-groups` link grid. Every footer uses four named slots:
  - `.footer-brand-head`: shared brand lockup (root wordmark alone on the Hub so it doesn't repeat the header descriptor above `.footer-headline`; `.masthead-role` on Platform; `BRAND / SUB` breadcrumb on Campaign/Tool pages).
  - `.footer-headline`: one concise, plain-English primary line in `paper-white` (`1rem`, weight `600`, `max-width: 56ch`) stating who runs the page or what it is for—no slogans or marketing jargon.
  - `.footer-note` *(optional)*: quieter secondary line in `ink-on-dark-muted` (`0.9rem`, `max-width: 60ch`) for disclaimers (e.g., government non-affiliation), GitHub/repo notes, or local-tool safety reminders.
  - `.footer-groups`: two `.footer-col` lists (`<h2 class="footer-col-title">` + `.footer-links`). Every public page shares the exact same two global columns (`Campaigns`: Active Campaigns, Proposals, Find Your State, State Coverage; `Project`: Volunteer by State, For Organizers, GitHub) with `aria-current="page"` on the current page—individual campaigns and the Style Guide are never listed in the global footer (Style Guide is linked from `/platform/` and the Site Directory). Local `tools/*.html` pages share their own consistent two columns (`Local Tools` | `Docs & Code`). Both masthead and footer sets are checked for parity in `tests/test_design_system.mjs`.
- **Footer Variants:**
  - `.site-footer--hub` (`public/index.html`): root wordmark + umbrella worker-rights `.footer-headline` + shared `Campaigns` | `Project` links.
  - `.site-footer--platform` (`public/platform/index.html`): `BRAND | FOR ORGANIZERS` lockup, organizer/open-source scope, shared `Campaigns` | `Project` links.
  - `.site-footer--campaign` (`public/<region>/<slug>/index.html`): `BRAND / CAMPAIGN · REGION` lockup, collective organizer attribution in `.footer-headline`, independence disclaimer in `.footer-note`, optional hidden `#export-local-btn`, and `data-hub-link` on global `Campaigns` | `Project` links so subdomain chapters resolve cleanly back to `laborethics.org`.
  - `.site-footer--tool` (`public/style-guide/` with shared `Campaigns` | `Project` links; `tools/*.html` with `BRAND / TOOL` lockup, purpose in `.footer-headline`, local safety note in `.footer-note`, and local links).
- Footers never include personal or founder email links; platform inquiries route to GitHub. Live specimens are published in `public/style-guide/index.html`.

### Reusable Civic Campaign Components
- **Bill Tracker (`.bill-tracker`):** Container-queried legislative progress card (`container-type: inline-size`) pairing `.bill-tracker-head` (title, `.bill-tracker-badges`, and tabular mono `.bill-id`) and `.bill-tracker-summary` above a `.bill-steps` grid. Each `.bill-step` uses `data-state="done" | "current" | "upcoming"` for `valid-green-wash`, `notice-yellow`, or `paper-ledger` state styling and stacks to a single column at `@container (max-width: 560px)` above `.bill-tracker-meta`.
- **Hearing Notice (`.hearing-notice`):** Container-queried hearing and public-comment card framed by a `4px` `ink-black` left border, a `notice-yellow` `.hearing-notice-head` (with `.hearing-date` in tabular mono), `.hearing-notice-body`, a `.hearing-meta` definition grid (collapsing to one column at `@container (max-width: 520px)`), and `.hearing-actions`.
- **Evidence Excerpt (`.evidence-excerpt`):** Primary-source or statutory quotation card with a `4px` `civic-blue` left accent (or `ink-black` on `paper-ledger` via `.evidence-excerpt--statute`), `.evidence-quote` (supporting `.evidence-mark` `notice-yellow` highlights), and `.evidence-citation` (with tabular mono `.evidence-ref`).

### Social Share Cards (`1200×630` Open Graph &amp; Twitter PNGs)
Generated deterministically into `public/og/*.png` by [`scripts/build_social_cards.py`](../scripts/build_social_cards.py) from `tokens.json`, `catalog.json`, and the self-hosted WOFF2 fonts (`Barlow Condensed` 800, `Public Sans` 500, `JetBrains Mono` 700), with zero gradients, `0px` corners, and `76px` horizontal / `48px` vertical body safe margins:
- **Live State Campaign (`campaign-yellow`):** `public/og/<st>-<slug>.png`, emitted automatically for every `liveStates` entry in `catalog.json` (and previewable via `--render-campaign`). Uses a `92px` `ink-black` top bar (`42px` square LE mark, `LABOR ETHICS`, `<STATE> · LIVE CAMPAIGN` in `notice-yellow`), a `notice-yellow` poster body framed by `4px` `ink-black` side rules, `96px`/`84px` uppercase `Barlow Condensed 800` title, `34px` `Public Sans 500` deck in `ink-on-yellow-sub`, and a `68px` `ink-black` footer showing the canonical path in `notice-yellow`.
- **Brief Dossier (`brief`):** `public/og/draft-<slug>.png`, emitted automatically for every campaign in `catalog.json`. Uses a `paper-white` body with a `16px` left stage accent bar (`valid-green` ready, `notice-yellow` draft, `civic-blue` scoping), `82px`/`74px` title, `30px` `ink-muted` deck, and a borderless `12px` square stage indicator + uppercase mono label.
- **Hub &amp; Platform (`hub`):** `public/og/<page>.png` (`home`, `drafts`, `volunteer`, `platform`, `style-guide`). Uses a `paper-white` body with a `16px` `notice-yellow` (visitor pages) or `civic-blue` (organizer/design pages) left accent bar.

## Machine-Readable Enforcement

Design tokens, component contracts, and visual/accessibility invariants are machine-checked rather than left to manual review:
- **Single-source tokens:** [`public/style-guide/tokens.json`](../public/style-guide/tokens.json) defines all colors, typography, spacing, borders, layout geometry, elevation, and WCAG AA contrast pairs.
- **Token sync & parity:** [`scripts/sync_design_tokens.mjs`](../scripts/sync_design_tokens.mjs) syncs tokens into `public/styles.css` and `tools/district-evidence/district-evidence.css` (`--write`) and verifies parity with `docs/DESIGN.md` frontmatter and `/style-guide/` (`--check`).
- **Component registry:** [`public/style-guide/components.json`](../public/style-guide/components.json) catalogs shared classes, usage boundaries, accessibility notes, specimen IDs, and canonical HTML.
- **Automated linter & CI gate:** [`tests/test_design_system.mjs`](../tests/test_design_system.mjs) verifies token contrast, CSS purity (`0px` corners, no raw colors), strict CSP/HTML accessibility, chapter CSS isolation, and registry parity. See [`docs/DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) for the contributor guide.

## Do's and Don'ts

### Do:
- **Do** keep petition friction minimal (require only NY ZIP code and name; make screenshots clearly optional yet persuasive).
- **Do** validate form inputs only after user interaction (`:user-invalid` + ARIA sync) with persistent hints above fields.
- **Do** reflow multi-column tables into stacked labeled blocks at `≤680px` so zero text clips off-screen.

### Don't:
- **Don't** place warm cream or beige backgrounds anywhere in the palette; non-yellow neutrals stay crisp white or cool municipal slate (`#EDF2F7`).
- **Don't** add eyebrows/kickers above headings, redundant UI mockups, or bureaucratic jargon (`docket`, `clerk stamp`, `ambush`).
- **Don't** use rounded pill buttons, pastel-bordered badge/chip boxes, gradient text, or zero-blur neobrutalist drop shadows.
