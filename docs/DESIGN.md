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
---

# Design System: Labor Ethics (`laborethics.org`) — Human Review First NY

## Overview

**Creative North Star: "The Inverted Labor Compliance Placard"**

Human Review First NY turns the mandatory New York State Department of Labor breakroom compliance notice inside out. Instead of posting employer rules to workers, it states job-seeker rights plainly beside a 20-second New York constituent petition and optional screenshot upload.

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
- **Violation Vermilion** (`alert-red` / wash `alert-red-wash`): Reserved for required-field marks, out-of-state ZIP notices, and deferred `:user-invalid` validation states.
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
- **Sticky Masthead (`.masthead`):** `ink-black` bar with `notice-yellow` placard mark. Uses two explicit variants: `.masthead--platform` (open-source hub, style guide, and local tools: muted `Open-Source Platform` role and white-outlined CTA) and `.masthead--campaign` (live advocacy pages: `BRAND / CAMPAIGN` breadcrumb, `data-hide-in-static` on duplicate anchor links, and solid `notice-yellow` action CTA).
- **2-Column Grouped Footer (`.site-footer`):** `ink-black` band pairing `.footer-brand` (mark + concise scope line) with a 2-column `.footer-groups` link grid (separating campaign/local links from open-source links). Footers do not include founder/contact email links; platform inquiries route to GitHub.

## Do's and Don'ts

### Do:
- **Do** keep petition friction minimal (require only NY ZIP code and name; make screenshots clearly optional yet persuasive).
- **Do** validate form inputs only after user interaction (`:user-invalid` + ARIA sync) with persistent hints above fields.
- **Do** reflow multi-column tables into stacked labeled blocks at `≤680px` so zero text clips off-screen.

### Don't:
- **Don't** place warm cream or beige backgrounds anywhere in the palette; non-yellow neutrals stay crisp white or cool municipal slate (`#EDF2F7`).
- **Don't** add eyebrows/kickers above headings, redundant UI mockups, or bureaucratic jargon (`docket`, `clerk stamp`, `ambush`).
- **Don't** use rounded pill buttons, pastel-bordered badge/chip boxes, gradient text, or zero-blur neobrutalist drop shadows.
