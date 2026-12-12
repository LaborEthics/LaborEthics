# Indefinite & Unfilled Job Listings ("Ghost Jobs") — Initial Thinking

*Preliminary scoping & strategy notes — New York State, December 2026*  
*Companion exploration to [Human Review First NY](../NY_Ban_PreApplication_Video_Interviews.md)*

---

## 1. The Core Problem & Thesis

A growing share of white-collar job hunting now takes place inside a mirage. Job listings sit open for **5+ months**, cycle through automated **"Reposted"** refreshes multiple times, collect hundreds or thousands of tailored applications, and eventually disappear **without anyone ever being hired**.

Like mandatory pre-application AI video gates, indefinite and speculative job postings exploit an acute asymmetry:
- **White-collar and 1099 applicants have almost no labor protections** during the hiring process. Unemployed workers invest hours tailoring resumes, cover letters, portfolios, and unpaid assessments in good-faith reliance that an advertised job is real and actively hiring.
- **Job posters carry zero liability** when they leave roles up indefinitely to project artificial growth, placate burned-out teams, harvest candidate data, or passively fish for "unicorn" bargains with no intent to hire on a normal timeline.
- **Market-wide collateral damage:** Perpetual reposts and phantom listings poison trust across the entire job market, making it impossible for workers (and policymakers) to tell real labor demand apart from corporate theater.

At the same time, any serious proposal has to account for **genuinely hard-to-fill specialized roles** (such as niche PhD Research Scientists or Principal Systems Architects) and real mid-search budget shocks—otherwise business lobbies and legislative counsel will dismiss the proposal as an unworkable "forced hiring" mandate.

---

## 2. Where New York Law Stands Right Now (December 2026)

Before drafting a petition or legislative pitch, we have to account for a major baseline development in Albany:

- In mid-2026, both houses of the NY Legislature passed **Senate Bill `S8877` / Assembly Bill `A6292A`** (Sen. Michael Gianaris / Assemblymember Jonathan Jacobson). As of December 2026, it sits on **Governor Kathy Hochul's desk** awaiting signature or veto.
- **What `S8877` already covers:** Employers with **100+ employees** (plus third-party job boards) must display bold ALL-CAPS banners stating whether a listing is (1) a current vacancy intended to be filled in `<= 90` days by a stated date, (2) a current vacancy filling `> 90` days out, or (3) **not a current vacancy** (resume collection for future review). Filled jobs must be taken down within **14 days**, backed by **\$2,500 per-platform fines doubling every 30 days**.

### Why `S8877` Does NOT Fix What We Are Seeing

1. **Wide-open "Bucket #3" evergreen loophole:** Companies can slap the *"seeking resumes to review in the future"* banner on hundreds of posts and leave them live forever—with no time limit and no proof they ever hire from those pools.
2. **No curb on 30-day repost cycling or abandoned vacancies:** An employer can claim a current vacancy, let Workday/Greenhouse auto-refresh the listing on LinkedIn every 30 days (wiping `"Posted 5 months ago"` into `"Reposted 2 days ago"`), push the target fill date forward repeatedly, and close the role unfilled months later with zero consequence.
3. **`100+ W-2 employee` threshold misses key offenders:** Lean venture-backed companies and **1099 contractor / AI marketplaces** (`Mercor`, `Alignerr`, `Micro1`, `Outlier`)—which maintain permanent speculative "domain expert" listings—fall outside a 100-W2-employee cutoff.
4. **No close-out notice or data purge on unfilled jobs:** Employers face no requirement to tell applicants a role closed unfilled, nor to delete the resumes and personal data harvested from an abandoned listing.

*(Full statutory, international, empirical, and Reddit loophole details are documented in [PRELIMINARY_RESEARCH.md](./PRELIMINARY_RESEARCH.md).)*

---

## 3. Initial Rubric Thinking: How to Regulate Lifespans & Unfilled Posts Meaningfully

Rather than trying to fine *every* company that fails to make a hire (which breaks on legitimate specialized searches and sudden downturns), a durable statutory rubric can combine **four interlocking bright lines**:

### Pillar 1 — Immutable Posting & Repost History on Job Boards
- Prohibit job boards (LinkedIn, Indeed, etc.) and ATS career sites accessible to NY residents from resetting or hiding the original post timestamp when a role is refreshed, edited, or reposted for substantially the same job within a 12-month window.
- Every listing must visibly state: **`Originally Posted: [Date] · Reposted: [N] times`**, plus an explicit disclosure whenever an **internal or incumbent candidate** is already under consideration.

### Pillar 2 — 60-Day Standard Lifespan + "Active Human Search" Renewal Valve
- **Default cap:** Public vacancy postings expire at **60 calendar days** (comfortably above SHRM's 39–44 day median time-to-fill). Automated ATS renewals are prohibited.
- **How genuinely hard-to-fill roles (e.g., Research Scientists) renew:** An employer may renew an unfilled listing in **45-day increments** (up to a **180-day ceiling**, with documented audit records kept for 3 years per Ontario's model) **only if** an authorized officer attests at each renewal that:
  1. **Approved, funded headcount** remains active (not frozen or contingent on unclosed revenue); and
  2. **Bona fide human recruiting occurred in the prior 30 days**—meaning human interviews were conducted, *or* documented human review confirmed zero applicants met the objective minimum qualifications stated in the post.

### Pillar 3 — Objective "Bad-Faith" Fine Triggers (Escalating Monthly Penalties)
Apply `S8877`-scale civil penalties (**\$2,500+ per platform, doubling every 30 days**) when an unfilled or serially reposted listing crosses objective bad-faith lines:
1. **Unfunded or frozen persistence:** Posting a job without documented pre-approved budget/headcount, or leaving a listing active more than **7–14 days** after an internal hiring freeze, cancellation, or hire.
2. **The "90-Day Zero-Interview Ghost":** Keeping a listing live or reposted across **>90 cumulative days with zero human interviews conducted** despite receiving applicants who meet the stated minimum qualifications.
3. **Restricted "Talent Pool" Ads (New Jersey `S2136` model):** Ban non-vacancy "resume pipeline" ads unless the employer actually hired **at least 4 workers** into that role in the prior 12–18 months, and force all pipeline ads to **hard-expire at 90 days** with no renewals.

### Pillar 4 — Applicant Close-Out Notice + 30-Day Data Purge on Unfilled Roles
Even when an employer cancels a search for legitimate business reasons, eliminate the free data-harvesting upside:
- **Close-out notice:** Notify applicants within **14 days** when a role is filled, frozen, or closed unfilled (and notify interviewed candidates within **45 days** of their final interview, matching Ontario `O. Reg. 476/24`).
- **Mandatory 30-day deletion:** When a role closes **unfilled**, require permanent deletion of all collected resumes, assessments, contact data, and recordings within **30 days** unless the applicant affirmatively opts in *after* being told the role closed without a hire.

---

## 4. Open Questions to Resolve Before Writing an Action Plan

1. **Legislative & Campaign Positioning:**
   - Should this be framed for the **January 2027 Albany session** as a **"Close the Ghost-Job Loopholes" follow-on** to `S8877` / `A6292A` (lowering the threshold from 100 employees to 15–25 + covering `1099` platforms, capping Bucket #3, and adding repost/renewal rules)?
   - Should it live as a **standalone sister campaign/site** alongside *Human Review First NY* (reusing the NY ZIP legislator lookup and Firebase architecture), or be **combined** into a unified NY Fair Hiring platform?
2. **Calibration of the Time Numbers:**
   - Does **`60 days default -> 45-day active-interview renewals -> 180-day ceiling`** (with `90 days + 0 interviews = fine`) feel right, or should the default window be tighter (e.g., **45 days**)?
3. **Employer Size & `1099` Scope:**
   - What headcount threshold strikes the best political balance in Albany: **15+ employees** (matching NYC Human Rights / pay transparency norms), **25+ employees** (Ontario's threshold), or **10+ employees** (New Jersey `S2136`), plus explicit coverage of **1099 contractor platforms** posting to NY residents regardless of W-2 headcount?
4. **Primary Constituent Evidence to Collect:**
   - What real-world proof is easiest for NY job seekers to upload in under 60 seconds without friction?
     - Screenshots of listings showing `"Reposted"` / open 4–6+ months?
     - Rejection emails arriving the same week the exact same job is reposted fresh?
     - Links/captures of companies posting dozens of roles during public layoffs or hiring freezes?
