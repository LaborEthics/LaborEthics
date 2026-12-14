# Honest Pay Ranges — Draft Campaign

> **Status: `draft` (`campaign.json` `status: "draft"`) — Open for Volunteer Collaboration.**  
> This is the first Labor Ethics campaign using the formal `draft` lifecycle stage so volunteers across states can refine the statutory ask, settle open policy questions, and verify local laws before launching live state pages.

---

## 1. Why This Starts Outside New York

New York already requires employers with four or more employees to post salary ranges under **Labor Law § 194-b** (effective September 17, 2023), while **a majority of U.S. states** still have no statewide requirement to include pay ranges in job postings.

At the same time, real-world experience in New York and other early states exposed two glaring weaknesses that the proposal addresses from day one:

1. **Uselessly wide ranges (e.g., `$80,000–$270,000`):** Without an "upon hire" single-level rule or spread cap, employers can bundle junior through principal bands into a single posting and technically claim compliance.
2. **Base cash vs. startup equity and variable pay:** New York's law applies strictly to base salary/hourly pay and does not require disclosing equity, bonuses, or benefits—leaving startup applicants and sales/tech workers guessing how much of a package is guaranteed cash versus illiquid stock options or uncapped OTE.

**Longer-term NY option:** Once volunteers stabilize this multi-state proposal, New York organizers may spin up a focused follow-on campaign amending Labor Law § 194-b to curb ultra-wide spreads and require explicit base-vs-equity/bonus clarity.

---

## 2. Draft Policy Pillars (in `campaign.json`)

1. **Real "upon hire" base pay ranges:** Minimum and maximum base salary or hourly wage reasonably expected on day one for public, internal, promotion, and remote roles—no open-ended `"$60k+"` or `"up to $120k"` placeholders.
2. **Curb absurdly wide spreads:** Require single-level (or per-level) ranges backed by an objective width guardrail (such as Ontario's `CAD $50,000` spread cap—without Ontario's loophole that exempts postings ending above `CAD $200,000` from pay disclosure—or a statutory percentage ceiling).
3. **Separate base cash from equity, bonuses, and commissions:** Require plain-English disclosure of benefits and non-base compensation (including startup stock options, RSUs, profit-sharing, bonuses, and commissions) labeled separately from guaranteed base pay.
4. **Keep ranges intact on job boards & enforce compliance:** Prevent third-party aggregators from stripping pay ranges when scraping/reposting, protect applicants from retaliation, and back enforcement with real agency penalties rather than `$0` cure-only warnings.

---

## 3. Open Questions for Volunteers

These exact questions live in `draft.openQuestions` inside [`campaign.json`](./campaign.json):

1. **Range-width guardrail:** Fixed dollar cap (Ontario's `$50,000` model, without Ontario's `>$200,000` pay-disclosure exemption loophole), percentage cap from minimum/midpoint (the `+/- 10%` proposal originally introduced in California `SB 642`), or a single-job-level rule—which is most defensible and passable in target states?
2. **Startup equity & variable pay:** Should startups disclose only instrument type + whether equity is offered (options, RSUs, profit-sharing), or also target share/value estimates—without exposing private cap tables?
3. **Employer threshold & 1099 scope:** Should the proposal target `4+` (NY), `10+` (NJ), `15+` (CA/WA/IL), or `25+` (MA/ON) employees, and should `1099` contractor postings be covered (as NYC's Human Rights Law already covers independent contractors, whereas NY State's `Labor Law § 194-b` does not)?
4. **First target states:** Which states without job-posting pay-range laws (e.g., PA, MI, VA, OH, NC, TX, FL) have local volunteers ready to verify state statutes and build a Region Pack?
5. **Future NY follow-on:** Should a separate NY amendment pack target wide ranges and equity/bonus clarity under `Labor Law § 194-b`?

---

## 4. How to Contribute & Promote to `active`

- **Inspect & validate locally:** Open [`tools/browse-campaigns.html`](../../tools/browse-campaigns.html) in a browser to inspect [`campaign.json`](./campaign.json) (and its draft questions), and run:
  ```bash
  node tests/test_campaign_pack.mjs
  ```
- **Join a state team or propose edits:** Sign up at `/volunteer/` (`public/volunteer/index.html`) or open a pull request updating [`campaign.json`](./campaign.json) and [`RESEARCH.md`](./RESEARCH.md) with primary-source `https://` citations.
- **Promotion gates (`draft.promotionChecklist`):** A campaign stays `draft`—listed on `/drafts/` (`public/drafts/index.html`), and never in `public/chapters.json` or active listings on `public/index.html`—until volunteers settle the open policy questions, verify the target state's laws and Region Pack against live official sources, re-check all `https://` URLs, remove the `draft` block, and flip `status` to `"active"`.
