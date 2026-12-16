[Home](../README.md) · [Overview](./OVERVIEW.md) · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · **Participation** · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Participation, Discussion & Decision-Making Plan

> **Status: Proposed direction, under review (December 2026). Phase A repository code is built:** Phases 0, A1 (Brief Dossier pages at `/drafts/<slug>/`), A2 (zero-login `draftSignals` form and `/tools/manage-signals.html` review desk), A3 (`public/discussion-embed.js`, `public/giscus/placard.css`, `scripts/brief-discussions.json`, and `/drafts/**`-scoped CSP), and A4 (`consent-gate.yml` and `scripts/consent_gate.mjs` in `laborethics/campaigns`) are built and verified by automated tests. Both site-wide switches remain **off** by default (`firebase/brief-intake.json` is `"mode": "static"` and `scripts/brief-discussions.json` is `"provider": "none"`), and operational GitHub organization setup (installing the giscus and Consent-Gate apps, branch rulesets, opening discussion threads, and Firebase `draftSignals` deploy) plus all of **Option B** are **not set up or built yet**.
> This document explains how the public, GitHub contributors, and verified state chapter volunteers would each take part in Labor Ethics campaigns, who decides which campaigns launch or get promoted, and the two-stage technical plan (Option A, then Option B) for a branded front end that ties drafts, discussions, and decisions together. Anything marked **Phase A**, **Phase B**, or **Open** is **not live**—do not describe it on public pages or in copy as if it exists.
>
> Companion documents: [CHAPTERS.md](./CHAPTERS.md) (hosting, chapters, registry), [CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md) (chapter ground rules), [PRODUCT.md](./PRODUCT.md) (honesty and voice rules), [ROADMAP.md](./ROADMAP.md) (post-launch roadmap; item 6 is Phase B of this plan).

---

## Contents

1. [The Problem This Plan Solves](#1-the-problem-this-plan-solves)
2. [Design Principles](#2-design-principles)
3. [The Three Participation Rings](#3-the-three-participation-rings)
4. [Decision Types & Who Decides](#4-decision-types--who-decides)
5. [The Consent Process (Final Comment Period)](#5-the-consent-process-final-comment-period)
6. [Membership: Joining, Seats, Inactivity & Privacy](#6-membership-joining-seats-inactivity--privacy)
7. [Bootstrapping: Rules While Only New York Exists](#7-bootstrapping-rules-while-only-new-york-exists)
8. [GitHub Configuration (Shared by Options A and B)](#8-github-configuration-shared-by-options-a-and-b)
9. [The Branded Brief Dossier Pages (Shared by Options A and B)](#9-the-branded-brief-dossier-pages-shared-by-options-a-and-b)
10. [Ring 3: Zero-Login Public Input](#10-ring-3-zero-login-public-input)
11. [Option A: Zero-Backend MVP (giscus + Consent-Gate Action)](#11-option-a-zero-backend-mvp-giscus--consent-gate-action)
12. [Option B: Branded Contributor Workspace (Thin GitHub Proxy)](#12-option-b-branded-contributor-workspace-thin-github-proxy)
13. [Moving From Option A to Option B](#13-moving-from-option-a-to-option-b)
14. [Alternatives Considered](#14-alternatives-considered)
15. [Risks & Mitigations](#15-risks--mitigations)
16. [Phased Work Plan & Checklists](#16-phased-work-plan--checklists)
17. [Open Decisions](#17-open-decisions)
18. [Glossary](#18-glossary)

---

## 1. The Problem This Plan Solves

Labor Ethics started with a small number of researched campaigns written by a few people. The chapter model in [CHAPTERS.md](./CHAPTERS.md) plans for **1–3 volunteers per US state**. Once dozens of states have teams, the project could have **100 or more volunteers** plus a much larger number of GitHub users and members of the public who want to weigh in.

Today the answers to these questions are informal:

| Question | Today | What breaks at 100 volunteers |
|---|---|---|
| Who decides a draft is good enough to launch? | The maintainer, case by case. | One person becomes a bottleneck and a single point of failure; decisions look arbitrary to volunteers. |
| How does a campaign stay in one state vs. get promoted to every state? | Not defined. The two-axis model (brief `stage` vs. per-state `rolloutStatus`) exists in data, but no rule says who moves things between stages. | States wait on each other, or a single state's priorities leak into national briefs. |
| How do GitHub users take part? | `/drafts/` sends everyone to raw `github.com/laborethics/campaigns` Discussions and Issue Forms. | Discussion is scattered; anyone's comment looks as authoritative as a chapter co-lead's; there is no record of *why* something was decided. |
| How does the public take part? | Only through a GitHub account (receipt Issue Form, Discussions). | Most workers have no GitHub account, and job seekers who do often will not link their real, résumé-linked profile to criticism of employers. |

The plan answers these with **three participation rings** (who can do what), **seven decision types** (what needs which approval), and a **front end** that makes the whole process visible on `laborethics.org` without turning the public site into a forum.

---

## 2. Design Principles

1. **Not a petition host.** Visitors still cannot publish campaigns. Every campaign is researched and run by Labor Ethics or a listed chapter ([PRODUCT.md](./PRODUCT.md) Brand Commitments). Nothing a visitor or GitHub user submits appears on a public campaign page without human review and a reviewed `sync_campaigns.mjs` run.
2. **Evidence over clicks.** Public input is valued as *evidence* (primary-source receipts, "this happened in my state") and as *structured perspective on genuine trade-offs*, never as a popularity vote that forces a policy outcome. No public counters are shown until the numbers are reviewed and real ([PRODUCT.md](./PRODUCT.md) confirmed absences).
3. **Open discussion, accountable decisions.** Anyone with a GitHub account can discuss, critique, and propose fixes. Only verified chapter seats and designated reviewers make binding decisions, and every binding decision leaves a public written record.
4. **Local autonomy, shared standards.** A state chapter can run a state-only campaign without 49 other states voting on it, but it must pass the same quality and safety review as everything else on the Labor Ethics domain.
5. **One seat per state, not one vote per person.** A 3-person chapter does not outvote a 1-person chapter. States are the unit because lawmakers, statutes, and sessions are per state.
6. **GitHub stays the system of record.** Ratified briefs, state overlays, decision records, and code live in Git. The front end is a view and a convenience layer; if it is switched off, everything still works on GitHub.
7. **No new servers until they earn their keep.** Option A adds zero servers. Option B adds one small stateless proxy, and only once Option A's limits are actually hit.
8. **Constituent pages stay untouched.** Nothing in this plan changes `/ny/human-review-first/` or any compiled state campaign page, their strict CSP, or their zero-login petition flow.
9. **Protect the people taking part.** Pseudonymous GitHub accounts are welcome. Chapter rosters are not published as files in the repository. Public input collects the minimum data needed.
10. **Forkable.** Independent forks can turn every participation feature off (static mode) or point it at their own repository and project through `<meta>` tags, consistent with [FORKING.md](./FORKING.md).

---

## 3. The Three Participation Rings

```mermaid
flowchart TB
  subgraph R3["Ring 3 · Public (no login)"]
    P1["Read dossiers, sources, state status, open questions"]
    P2["Read discussions (read-only)"]
    P3["Submit a zero-login signal or receipt"]
  end
  subgraph R2["Ring 2 · Any GitHub user"]
    G1["Comment and reply in Discussions"]
    G2["Share receipts via Issue Forms"]
    G3["Open pull requests"]
    G4["Vote in non-binding community polls"]
  end
  subgraph R1["Ring 1 · Verified members"]
    M1["Chapter seats: consent, stand aside, block"]
    M2["Policy reviewers: required PR approvals"]
    M3["Maintainers: merge, brand and safety stewardship"]
  end
  R3 -->|"reviewed by volunteers"| R2
  R2 -->|"input considered, not counted"| R1
  R1 -->|"decision record + sync"| Site["laborethics.org"]
```

### 3.1 Ring 3 — The Public (no login)

**Who:** Job seekers, workers, 1099 contractors, voters, reporters, legislative staff. Anyone arriving from Reddit, LinkedIn, or a shared link.

**Can do:**
- Read every campaign's **Brief Dossier** page (`/drafts/<slug>/`, §9): proposals, primary sources, 50-state status, open questions, and the promotion checklist.
- Read the discussion on that campaign (rendered read-only; no account needed to read).
- Submit a **zero-login signal** (§10): "this affects me in my state" and, optionally, a public `https://` link to a job posting, terms of service page, or other public evidence, plus a short note.
- (Optional experiment, deferred) Answer a structured trade-off survey on a specific open question (§14.3).

**Cannot do:** Post publicly, vote on decisions, upload files through the drafts pages, or see anyone else's submissions.

**Why this shape:** It removes the GitHub login wall for the people the campaigns exist to serve, while keeping their input private and reviewed, which prevents spam, brigading, and accidental self-doxxing.

### 3.2 Ring 2 — Any GitHub User (open community)

**Who:** Anyone with a GitHub account: tech workers, researchers, curious lawyers, prospective volunteers, independent fork builders.

**Can do:**
- Comment and reply in the campaign's Discussion threads in `laborethics/campaigns`.
- Share receipts through the existing Issue Forms (`01-share-receipt.yml`), propose campaigns (`02-propose-campaign.yml`), and open pull requests.
- React and vote in **non-binding** community polls (GitHub Discussions Polls category).
- Comment on Final Comment Period (FCP) pull requests—their arguments are read and must be answered if they raise a factual or legal problem.

**Cannot do:** Start official ratification threads, cast counted consent or block positions, approve merges, or change the stage of a brief.

**How the boundary is enforced (not just by policy):**
- **Announcement-format Discussion categories** let only maintainers start ratification and dossier threads; anyone can still reply (§8.1).
- **Branch protection and `CODEOWNERS`** mean only designated reviewers can approve merges to `main`.
- **The consent-gate check** (§11.5) counts positions only from accounts on Ring 1 GitHub teams. A Ring 2 user typing `/block` is shown in the thread as input but is not counted.

### 3.3 Ring 1 — Verified Members (internal decision-makers)

Ring 1 has three roles. One person can hold more than one.

| Role | Who | Decision power | GitHub mechanism |
|---|---|---|---|
| **Chapter seat** | The 1–3 co-leads of each **active** state chapter (signed [CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md), `status: "active"` in `public/coverage.json`) | One seat per state in consent processes (§5) | Member of the org team `chapter-us-<st>` (child of `chapter-council`) |
| **Policy reviewer** | Experienced volunteers trusted to check legal accuracy, sourcing, and honesty rules; drawn from any state | Required approvals on state launches and stage changes (§4) | Member of the org team `policy-reviewers`; listed in `CODEOWNERS` by team |
| **Maintainer** | Core project team (today: the New York / hub maintainers) | Merges; brand, legal-safety, and honesty stewardship; emergency pause (§4, D5) | Member of the org team `maintainers`; repository admin/maintain permission |

**Maintainer limits.** Maintainers are stewards, not a policy majority. Their objection to a promotion must be written and rest on the same grounds as a chapter block (§5.4)—factual or legal error, honesty-rule violation, brand or legal risk to the project, or a conflict with the chapter agreement. A maintainer's preference about policy content counts as one comment, not a veto.

---

## 4. Decision Types & Who Decides

Every change to a campaign falls into one of seven decision types. The type decides how much review it needs. Labels with these names are applied to PRs in `laborethics/campaigns` so the consent-gate check knows which rule to apply.

| Type | Label | Example | Required to merge | Typical time |
|---|---|---|---|---|
| **D0 · Correction** | `decision:correction` | Typo, broken link, refreshed `readDate`, updated company ToS quote after a good-faith change | Passing `validate.mjs` + **1** policy reviewer or maintainer approval | Days |
| **D1 · New scoping brief** | `decision:scoping` | A proposed issue (from Issue Form `02`) becomes `campaigns/<slug>/scoping.json` | A named **champion** (any Ring 1 or Ring 2 contributor who commits to maintaining the brief) + **1** maintainer triage approval | Days |
| **D2 · Scoping → Draft** | `decision:draft` | `scoping.json` becomes `campaign.json` with `stage: "draft"` | Promotion checklist §4.1 complete + **1** policy reviewer + **1** maintainer approval | 1–2 weeks |
| **D3 · State launch** | `decision:state-launch` | `states/us-<st>.json` moves `verifying → live` for a `ready` brief, or a chapter proposes a **state-only** campaign | Chapter's own co-lead approval + **2** policy reviewers **from other states** + all existing sync gates (`coverage.json` active, verified region pack) + maintainer merge | 1–2 weeks |
| **D4 · Draft → Ready (national promotion)** | `decision:promotion` | `honest-pay-ranges` moves `stage: "draft" → "ready"` | Promotion checklist §4.2 complete + **14-day FCP with chapter-seat consent** (§5) + maintainer merge | 14+ days |
| **D5 · Pause, withdrawal or demotion** | `decision:pause` | A legal error is found in a live campaign; a `ready` brief needs to return to `draft` | **Emergency pause:** any maintainer, immediately, with a written reason. **Permanent withdrawal or demotion:** follows D4 rules | Immediate / 14 days |
| **D6 · Governance change** | `decision:governance` | Changes to this document, the chapter agreement, decision thresholds, or seat rules | **21-day FCP** with chapter-seat consent + maintainer merge | 21+ days |

**What "state-only" means (D3).** A chapter can launch a campaign that targets only its own state (for example, an amendment to a statute that exists only there). It never needs national promotion. The campaign appears on `<st>.laborethics.org` and on the dossier page with a **State-only** badge. If other states later want it, it can enter the D2 → D4 path as a multi-state brief.

**Why D3 requires reviewers from other states.** Out-of-state reviewers have no stake in the local campaign and catch blind spots: overclaiming, missing countervailing company statements, or wording that would hurt the brand nationally.

### 4.1 Checklist for D2 (Scoping → Draft)

- [ ] At least **3** dated, publicly accessible `https://` primary sources (statutes, published terms, agency guidance) supporting the core problem.
- [ ] A scan of existing state law: states that already address the issue are listed as `excluded` in `targeting` with a `.gov` source and `readDate` (as `honest-pay-ranges` does today).
- [ ] Proposals written as asks to lawmakers ("propose", "ask lawmakers to"), never as bill text ([PRODUCT.md](./PRODUCT.md)).
- [ ] Open questions listed in `draft.openQuestions`, each one mapped to its own Discussion thread (§8.2).
- [ ] A named champion who answers comments and keeps `lastVerified` fresh.
- [ ] Passes `node scripts/validate.mjs` in `laborethics/campaigns`.

### 4.2 Checklist for D4 (Draft → Ready)

- [ ] Every open question is **resolved** and the resolution is written into the brief, with a link to the Discussion thread where it was settled. Resolved questions are removed from `draft.openQuestions` as the campaigns lifecycle already requires.
- [ ] **Multi-state pull:** either the brief has run live in at least **1** state and at least **2** other chapters have asked to adopt it, **or** at least **3** chapters co-sponsor promotion. (While fewer than 3 chapters exist, see §7.)
- [ ] All sources re-verified within the last **180 days** (the freshness window the validator already warns on).
- [ ] Countervailing public company statements noted next to contract clauses ([CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md) §2).
- [ ] A decision record file is included in the PR (§5.6).
- [ ] FCP completed with no unresolved blocks (§5).

---

## 5. The Consent Process (Final Comment Period)

D4, permanent D5, and D6 decisions use a **consent** process, adapted from sociocratic consent and the Rust / Python RFC "final comment period" pattern.

### 5.1 Consent, not majority

The question is not "is this the best possible brief?" but **"is this safe and accurate enough to launch, with no serious objection?"** This avoids endless debate and avoids a majority overriding a state that sees a real problem.

### 5.2 Positions

Only Ring 1 chapter seats (and maintainers, within the limits in §3.3) cast counted positions. Positions are posted as comments on the **Promotion PR** in `laborethics/campaigns`, one per line, at the start of a comment:

| Command | Meaning |
|---|---|
| `/consent` | "Safe and accurate enough to launch." |
| `/stand-aside <optional reason>` | "I have concerns but will not stop it." Concerns are recorded in the decision record. |
| `/block <reason>` | "This would cause real harm; it must change before launch." A reason is required and must fit §5.4. |
| `/withdraw-block` | Clears this seat's earlier block after the issue is fixed. |

Ring 2 users may write the same commands; the check records them as community input but does not count them.

### 5.3 Timeline

```mermaid
flowchart LR
  A["Champion opens Promotion PR<br/>(label decision:promotion)"] --> B["Maintainer confirms checklist<br/>and posts FCP notice<br/>in Announcements"]
  B --> C["14-day FCP<br/>(21 days for D6)"]
  C --> D{"Unresolved blocks?"}
  D -- "No, and minimum consents met" --> E["consent-gate passes<br/>maintainer merges"]
  D -- "Yes" --> F["Amend, narrow scope,<br/>or state opt-out"]
  F --> C
  E --> G["sync_campaigns.mjs<br/>stage becomes ready on site"]
```

- The FCP clock starts when the maintainer posts the FCP notice (in the Announcements Discussion category and as a pinned PR comment).
- **Minimum participation:** at least `min(3, number of chapter seats)` explicit `/consent` positions. Silence is not counted as consent for D4 and D6.
- If the minimum is not met by day 14, the FCP is **extended once by 7 days**. If it is still not met, the PR stays open as `draft` and the champion may try again later.
- A substantive change to the brief during FCP (anything beyond D0-type corrections) **restarts** the clock.

### 5.4 Valid grounds for a block

A block must name at least one of these:

1. **Factual or legal error** — a claim is wrong or a source does not say what the brief says.
2. **Honesty-rule violation** — conflicts with [PRODUCT.md](./PRODUCT.md) or [CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md) §2 (fabrication, exaggeration, missing countervailing statements, doxxing risk).
3. **Harm to an active campaign** — national promotion would undercut a live state campaign or a bill already moving in a legislature.
4. **Brand or legal risk** — exposes the project or volunteers to legal risk, or contradicts what Labor Ethics does.

A preference ("I'd rather cap spreads at 10%, not \$50,000") is a **concern**, posted with `/stand-aside` or as a normal comment. The consent-gate check cannot judge whether a reason is valid; maintainers mark a block as out of scope in the decision record with a written explanation, which itself can be challenged under D6.

### 5.5 Resolving blocks: amend, narrow, or opt out

1. **Amend** the brief so the problem goes away (most common).
2. **State opt-out instead of national block.** If the objection only applies to the blocking chapter's state (for example, a bill already moving there), the brief marks that state `excluded` in `targeting` with a source, and the chapter withdraws the block. National briefs never force a state to run them.
3. **Narrow scope** (for example, remove one proposal and keep it as a separate draft).
4. If a block is still unresolved after **30 days**, the PR closes and the brief stays `draft`. There is no override vote: a legal or factual problem one chapter can see is worth fixing before launch.

### 5.6 Decision records

Every D4, D5 (permanent), and D6 PR adds one file:

```text
decisions/YYYY-MM-DD-<slug>-<type>.md
```

Template:

```markdown
# <Campaign title> — <decision type> (YYYY-MM-DD)

- **Decision:** Promote `<slug>` from `draft` to `ready`.
- **PR:** https://github.com/laborethics/campaigns/pull/<n>
- **FCP:** <start date> → <end date> (<days> days)
- **Final tally:** <n> consent · <n> stand aside · 0 unresolved blocks (link to final consent-gate comment)
- **Open questions resolved:** <one line each, linking each Discussion thread>
- **Concerns recorded (stand-asides):** <one line each>
- **State opt-outs:** <US-XX: reason, source>
```

Decision records are written in neutral third person, contain GitHub handles only (never emails or names), and are CC0 like the rest of the campaigns repository. The dossier page links to them (§9).

---

## 6. Membership: Joining, Seats, Inactivity & Privacy

### 6.1 Moving from Ring 2 to Ring 1

| Path | Steps |
|---|---|
| **Chapter co-lead** | 1. Private signup at `/volunteer/`. 2. Maintainers introduce co-leads in the same state. 3. Sign the chapter agreement; one verified contact on file privately. 4. `coverage.json` updated to `active` by a maintainer. 5. Added to `chapter-us-<st>` team. |
| **Policy reviewer** | Nominated by a maintainer or any chapter seat after **at least 3** substantive merged contributions or reviews in `laborethics/campaigns`; confirmed by a maintainer with no chapter seat objecting within 7 days. Added to `policy-reviewers`. |
| **Maintainer** | D6 governance decision. |

### 6.2 Seats

- One seat per active chapter. A chapter's co-leads speak for the seat.
- **Co-leads who disagree:** any co-lead's `/block` counts as the seat's block (protective default). A seat counts as `/consent` only when at least one co-lead consents and none block.
- **Forming chapters** (`status: "forming"` in `coverage.json`) may comment but do not hold a seat until active.
- New York is run by the official maintainers and holds a seat like any other chapter, in addition to the maintainer role (§3.3).

### 6.3 Inactivity

- A seat with no activity in `laborethics/campaigns` (comments, reviews, positions) for **90 days** is marked **dormant** and excluded from minimum-participation counts. Any co-lead activity restores it immediately.
- Policy reviewers inactive for **180 days** are moved to an emeritus list and removed from the required-reviewer team, so PRs do not stall waiting on absent reviewers.

### 6.4 Privacy and safety of members

- **No committed roster file.** Ring 1 membership lives in GitHub organization teams, not in a public `stewards.json`. The consent-gate check reads team membership through a GitHub App token (§11.5).
- **Team visibility.** `CODEOWNERS` can only reference teams that are *visible* within the organization and have write access to the repository. Use visible teams for `policy-reviewers` and `chapter-us-<st>` (visible to organization members) and avoid naming individual handles in `CODEOWNERS`. Verify current GitHub visibility rules before relying on them.
- **Pseudonyms are fine.** Volunteers may use a dedicated GitHub account and GitHub's `users.noreply.github.com` commit email ([SECURITY.md](../SECURITY.md)). Counted positions are public comments, so taking part in a vote reveals that a handle is a member; volunteers should know this before joining.
- **Collective public credit** on campaign pages is unchanged ("Organized by New York job seekers").

---

## 7. Bootstrapping: Rules While Only New York Exists

As of December 2026 only the New York chapter exists, run by the official maintainers. Consent rules that assume many chapters would be theater with one seat. Until **3 chapters** are active:

| Rule | Bootstrapping version |
|---|---|
| D4 multi-state pull | Replaced by: at least **2 forming or active state teams** (from `coverage.json`) have asked to adopt the brief, **or** the brief targets a state where a live campaign already exists. |
| FCP participants | Maintainers + policy reviewers act as the interim council. The FCP still runs **in public** for the full 14 days so Ring 2 can raise problems. |
| Minimum consents | `min(3, maintainers + policy reviewers)`. |
| D3 out-of-state reviewers | Any 2 policy reviewers or maintainers not on that state's chapter. |

When the third chapter becomes active, a maintainer posts an Announcement and the full rules apply to every FCP opened after that date. This switch is itself recorded in `decisions/`.

**At scale (10 or more chapters):** D2 and D3 reviews may be delegated to a rotating **Policy Editorial Circle** of 5–7 policy reviewers (6-month terms, no more than one per state), while D4 and D6 stay with the full chapter council. Creating the circle is a D6 decision.

---

## 8. GitHub Configuration (Shared by Options A and B)

These settings are the backbone of both options. They are configured once in the `laborethics` organization and the `laborethics/campaigns` repository.

### 8.1 Discussion categories in `laborethics/campaigns`

| Category | Format | Who can start threads | Purpose |
|---|---|---|---|
| **Announcements** | Announcement | Maintainers | FCP notices, governance changes, decision summaries |
| **Campaign Dossiers** | Announcement | Maintainers | Exactly one thread per campaign; the main discussion embedded on `/drafts/<slug>/`. Anyone can reply. |
| **Open Questions** | Announcement | Maintainers | One thread per open question, created when a brief enters D2; marked resolved (and locked) when settled |
| **Ideas** | Open-ended | Anyone | New campaign ideas and early brainstorming before Issue Form `02` |
| **Polls** | Poll | Anyone | Non-binding community polls; never counted as decisions |
| **Q&A** | Question / Answer | Anyone | Help for contributors and volunteers |

Using **Announcement** format for dossier and open-question threads matters: only maintainers can create them, so nobody can spam new "official-looking" threads, but every GitHub user can still reply.

### 8.2 Linking threads to campaign data

Add optional fields to campaign packs in `laborethics/campaigns` (schema change validated by `validate.mjs`, compiled by `sync_campaigns.mjs`, checked by `checkCampaignPack()` / `checkScopingPack()` in `public/campaign.js`):

```json
"community": {
  "discussionNumber": 42,
  "openQuestionDiscussions": [43, 44, 45, 46, 47],
  "decisions": ["decisions/2027-03-01-honest-pay-ranges-promotion.md"]
}
```

- `discussionNumber` points at the campaign's **Campaign Dossiers** thread.
- `openQuestionDiscussions[i]` lines up with `draft.openQuestions[i]`.
- Numbers, not titles, so the embed never fuzzy-matches the wrong thread and never auto-creates new threads.

### 8.3 Teams

```text
@laborethics/maintainers         (maintain/admin on both repos)
@laborethics/policy-reviewers    (write on laborethics/campaigns; required reviewers)
@laborethics/chapter-council     (parent team; no direct members)
  ├─ @laborethics/chapter-us-ny
  ├─ @laborethics/chapter-us-ca  (example, only once a CA chapter is active)
  └─ ...
```

### 8.4 Branch protection / rulesets on `laborethics/campaigns:main`

- Require pull requests; no direct pushes.
- Require the existing `validate` workflow to pass.
- Require **CODEOWNERS** review; `CODEOWNERS` references teams (for example `/campaigns/*/states/us-ny.json @laborethics/chapter-us-ny @laborethics/policy-reviewers`).
- Require the **`consent-gate`** status check (§11.5). The check passes immediately for PRs that do not carry a decision label requiring consent.
- Dismiss stale approvals when new commits are pushed.

### 8.5 Labels

`decision:correction`, `decision:scoping`, `decision:draft`, `decision:state-launch`, `decision:promotion`, `decision:pause`, `decision:governance`, `fcp:active`, `fcp:extended`, `fcp:blocked`, `fcp:passed`.

A small check fails a PR that changes a brief's `stage` field without the matching decision label, so stage changes cannot slip through as "corrections".

### 8.6 PR template for promotions

`.github/PULL_REQUEST_TEMPLATE/promotion.md` in `laborethics/campaigns` contains the §4.2 checklist and the decision record template so champions do not have to remember them.

---

## 9. The Branded Brief Dossier Pages (Shared by Options A and B)

### 9.1 What changes

Today, `/drafts/` is a single page of summary cards whose buttons leave the site for raw GitHub pages, and `tools/browse-campaigns.html` offers a richer view only locally. The plan adds **one compiled, static dossier page per campaign**, generated by `scripts/sync_campaigns.mjs` alongside the existing outputs:

```text
public/drafts/index.html               ← existing pipeline ledger (cards link to dossiers)
public/drafts/<slug>/index.html        ← NEW: one Brief Dossier per campaign (ready, draft, scoping)
```

Examples: `/drafts/human-review-first/`, `/drafts/honest-pay-ranges/`, `/drafts/ghost-jobs/`.

These pages are **generated artifacts** like compiled campaign pages: never hand-edited, covered by `sync_campaigns.mjs --check`, and built only from reviewed campaign data. They contain no user-generated content in their HTML.

### 9.2 Page layout

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Masthead (platform)                    Active Campaigns · Volunteer  │
├──────────────────────────────────────────────────────────────────────┤
│ HONEST PAY RANGES                                  [Draft] [Multi-state]
│ Require Real, Clear Pay Ranges on Every Job Posting.                 │
│ Last verified 2026-12-13 · CC0 · Champion: collective credit         │
├──────────────────────────────────────────────────────────────────────┤
│ 1. PROMOTION CHECKLIST                                               │
│   ✓ Primary sources (≥3)   ✓ State-law exclusions   ◻ Open questions 0/5 resolved
│   ◻ Multi-state pull       ◻ Final comment period (not started)      │
├──────────────────────────────────────────────────────────────────────┤
│ 2. WHAT WE'RE ASKING LAWMAKERS FOR (proposals, numbered)             │
├──────────────────────────────────────────────────────────────────────┤
│ 3. EVIDENCE & PRIMARY SOURCES (label, date read, link)               │
├──────────────────────────────────────────────────────────────────────┤
│ 4. STATUS BY STATE   [state filter]                                  │
│   Live · Verifying · Not targeted (with .gov source) · State-only · Open
├──────────────────────────────────────────────────────────────────────┤
│ 5. OPEN QUESTIONS (each links to / embeds its own thread)            │
├──────────────────────────────────────────────────────────────────────┤
│ 6. HIT THIS IN YOUR STATE? (Ring 3 zero-login signal, §10)           │
├──────────────────────────────────────────────────────────────────────┤
│ 7. DISCUSSION (Option A: giscus panel · Option B: native workspace)  │
├──────────────────────────────────────────────────────────────────────┤
│ 8. DECISION HISTORY (links to decisions/*.md records)                │
├──────────────────────────────────────────────────────────────────────┤
│ Footer (platform)                                                    │
└──────────────────────────────────────────────────────────────────────┘
```

### 9.3 Content rules for dossiers

- Copy follows [PRODUCT.md](./PRODUCT.md): "propose", "ask lawmakers to"; no "fast/easy" badges; no internal process chatter beyond what a visitor needs to understand status.
- The promotion checklist is **computed from data** (sources count, `targeting`, `openQuestions`, `rollout`, decision labels), never typed by hand, so it cannot claim progress that has not happened.
- No signer counts, signal counts, or "N people support this" figures in Phase A (§10.5).
- Every external link passes the existing `safeHttpsUrl` style checks; all DOM built with `textContent`, zero `innerHTML`, as in `public/drafts.js`.

### 9.4 Design system work

New shared components need entries in `public/styles.css`, `public/style-guide/components.json`, a `/style-guide/` specimen, and passing `tests/test_design_system.mjs` ([DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)). Expected components:

| Component | Purpose |
|---|---|
| `promotion-checklist` | Placard-style gate list with done / not done states (icon + text, not color alone) |
| `stage-badge` / `scope-badge` | `Scoping`, `Draft`, `Ready`, `Live in NY`, `State-only`, `Multi-state` |
| `state-status-grid` | Compact 50-state + DC status grid reusing `coverage.json` tile data where present |
| `signal-form` | Ring 3 zero-login form (§10) |
| `discussion-panel` | Click-to-load container for giscus (A) or native thread list (B) |
| `decision-log` | List of decision records with date, type, and outcome |

All use `0px` corners and the placard palette ([DESIGN.md](./DESIGN.md)).

**Built so far:** one combined `brief-dossier` component, laid out with the `flat-bands` layout component, covers the path-to-launch tracker, stage and meta badges (reusing `campaign-status` and `meta-label`), numbered asks, the state readout (with the shared `state-ribbon` picker), evidence rows, open questions, the computed promotion checklist, and the decision history. The share panel hands off to the public receipt form on GitHub and the discussion band links to the thread. The zero-login form (§10) is a variant of the same `brief-dossier` component, composed from the shared form primitives rather than a separate `signal-form` component, and appears only when the site-wide switch is `firebase`. The embedded `discussion-panel` component is built and registered in `/style-guide/`, and activates on brief pages when `scripts/brief-discussions.json` is set to `"giscus"`.

---

## 10. Ring 3: Zero-Login Public Input

### 10.1 What a visitor sees

On each dossier page (not on constituent campaign pages):

> **Hit this in your state?**
> Tell the volunteers working on this proposal. No account needed.
> - State *(required, dropdown)*
> - What happened *(required: "This affects me" · "I have a public example")*
> - Public link *(optional, `https://` only — a job posting, published terms, or agency page)*
> - Short note *(optional, up to 500 characters; a reminder not to include names, emails, or employer-confidential details)*
> - [Send to the volunteers]

### 10.2 Where it goes

- A **write-only** Firestore collection on the hub project, `draftSignals`, following the pattern of `volunteers` and `submissions` in `firebase/firestore.rules`: public `create` with strict schema validation, **admin-only** `read`/`delete`, `update` denied, `createdAt == request.time`. A create is also refused unless the document ID is a 20-character Firestore auto ID, so an ID cannot carry text of the sender's choosing.
- Fields, all six required and no other accepted:
  - `campaign`: the brief's slug, checked **by shape only** (`^[a-z0-9-]{1,64}$`). The rules hold no list of briefs, so adding a brief needs no rules change. A list would stop no one, since every slug is printed on the public site; the review desk discards a signal that names a brief it does not know.
  - `region`: `^US-[A-Z]{2}$`, every US state, D.C., and territory, as `volunteers` already accepts, and likewise checked by shape only: the review desk discards a code that is not a real one. This is hub-level intake, not petition data: the lists that guard petition `submissions` (`isValidRegion`, `isValidCampaign`) are not used and not widened.
  - `kind`: `affected` or `example`.
  - `sourceUrl`: empty, or one plain-ASCII `https://` address of at most 500 characters: a host, an optional port, then only characters that are safe in an address. Whitespace of any kind, control and direction-changing characters, quotes, angle brackets, backticks, backslashes and a sign-in part (`user@host`) are refused. The page rewrites what a visitor pastes into this form (`storableHttpsUrl()` in `public/receipt-checks.js`), and a test keeps that function's pattern identical to the one in the rules.
  - `note`: at most 500 characters; may be empty.
  - `createdAt`: the server's time.
- **No name, no email, no file upload.** The document has no field for one. This keeps personal data minimal and avoids the contraband-upload handling burden described in [SECURITY.md](../SECURITY.md). A sender can still type a personal detail into the note or the link. The page refuses a note in which the shared receipt checks find an email address, a phone number or a personal profile link, but those checks cannot find a name, so signals stay private and are read only by an organizer.
- Because `update` is denied, nothing can be written back onto a signal. An organizer's "hold" mark and the internal tally are kept in the review desk's own export file, not in a second collection.
- Rules changes follow the project's Firestore rules process: written beside the existing collections, read by a reviewer who did not write them, and passing the emulator suite in `tests/test_firestore_rules.mjs` before deploy (AGENTS.md §6).

### 10.3 How it is reviewed

- The local organizer desk [tools/manage-signals.html](../tools/manage-signals.html) shows one signal at a time, runs the shared checks in `public/receipt-checks.js` (personal LinkedIn profiles, emails, phone numbers, URL shorteners, `http://`-only links, HTML markup), and lets a reviewer:
  - **Promote a valid example** toward a GitHub receipt Issue, credited collectively by state. The desk keeps a draft stripped of anything personal and opens the public receipt form with the brief, the state and the source link filled in; the reviewer opens the source and adds the company name and its exact wording. The stripped note is never sent to GitHub. Promoting is refused until the contact details the checks found have been removed and the reviewer has confirmed reading the link and the note.
  - **Hold a signal and tally demand by state** for internal prioritization (which states to recruit for, which drafts have real local pull).
  - **Delete** spam, anything containing personal data, and any signal that names a brief or a state code the checkout does not know (these are discarded without being counted). A deletion cannot be taken back, so the desk waits a few seconds before sending it and offers an undo in that time. Promoting ends in the same delayed delete.
- Holds, the tally and the stripped drafts stay on the reviewer's computer, in the desk file saved under `.local/exports/`. They are not shared between reviewers, and no count from them is published (§10.5).
- **Retention is by age, because a note with no sender cannot be found for a deletion request.** A signal is deleted from Firestore when it is promoted or rejected, and only counts are kept. A signal still untriaged or on hold is deleted after **12 months (365 days)**, the same window as `volunteers`; the desk flags signals nearing it. [SECURITY.md](../SECURITY.md) carries the commitment and [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) the steps.

### 10.4 Forks and static mode

The form reads `<meta name="intake-mode">`. In `static` mode it renders a prefilled link to the receipt Issue Form instead (`01-share-receipt.yml`), so forks without Firebase still get a working, honest call to action.

One tracked file, `firebase/brief-intake.json`, sets that tag on **every** brief page at once: `"mode"` is `static` (the default, and the committed value until the rules are deployed) or `firebase`, and `"firebaseConfig"` names the hub's config module. `scripts/sync_campaigns.mjs` reads it in `--write` and in `--check`, so a page that disagrees with the switch fails CI, and it refuses `firebase` unless that config names the project the root rules deploy to. Changing the switch and running `node scripts/sync_campaigns.mjs --write` is the whole change: no brief or state file is touched. If the collection refuses a write while a page is open (the rules-level pause), the page falls back to the same GitHub hand-off for the rest of the visit.

### 10.5 Why no public counters (yet)

Unreviewed counts are easy to inflate and would invite "N people support this" claims that [PRODUCT.md](./PRODUCT.md) forbids unless real. Reviewed counts could later appear on dossiers as clearly labeled figures ("Reviewed examples from Ohio: 12"), but only through a D6 decision and only from reviewed data compiled at sync time—never live from Firestore.

### 10.6 Abuse resistance

- Schema-only rules cannot rate-limit. The form launches without extra tooling: a honeypot field, the shared receipt checks, strict field limits, and a budget alert as the early warning.
- **Decided (O4, 2026-12-16): no Firebase App Check at launch.** It would add a Google-hosted attestation script and a CSP change scoped to `/drafts/**`. The response to a flood is the **pause**, at both layers: the site-wide switch back to `static` (every brief page at once) and `allow create: if false` on `draftSignals`. [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) has the steps. App Check stays available as a later, deliberate decision if pauses become frequent.

---

## 11. Option A: Zero-Backend MVP (giscus + Consent-Gate Action)

**Goal:** Ship the branded dossiers, the Ring 3 form, an embedded discussion, and enforceable Ring 1 decisions with **zero new servers and \$0 ongoing cost**.

### 11.1 What Option A contains

| Piece | Where | New infrastructure |
|---|---|---|
| Brief Dossier pages | `public/drafts/<slug>/` via `sync_campaigns.mjs` | None |
| Ring 3 signal form | Dossier pages → Firestore `draftSignals` | None (existing hub Firebase project) |
| Discussion panel | Dossier pages → giscus iframe → `laborethics/campaigns` Discussions | None (uses the hosted giscus app) |
| Consent-gate check | GitHub Action in `laborethics/campaigns` | A GitHub App (free) for reading team membership |
| Decision records | `decisions/` in `laborethics/campaigns` | None |

### 11.2 How giscus fits

[giscus](https://giscus.app/) is an MIT-licensed widget that renders a GitHub Discussion inside an iframe served from `giscus.app`. Visitors can read without signing in; to comment or react they authorize the giscus GitHub App.

Configuration for Labor Ethics:

| Setting | Value | Why |
|---|---|---|
| Repository | `laborethics/campaigns` | Discussions already live there |
| Mapping | `number` with `community.discussionNumber` | Exact thread; never fuzzy-matches; never auto-creates threads |
| Category | **Campaign Dossiers** (Announcement format) | Only maintainers create threads |
| Reactions | On | Lightweight Ring 2 signal; not counted for decisions |
| Input position | Bottom | Contributors read existing replies before adding their own |
| Lazy loading | On (and click-to-load, §11.3) | No third-party request until a visitor asks for it |
| Theme | Custom placard theme CSS served from `laborethics.org` | Brand consistency (0px corners, placard palette) |
| `giscus.json` in `laborethics/campaigns` | `{"origins": ["https://laborethics.org"], "originsRegex": ["http://localhost:[0-9]+", "http://127\\.0\\.0\\.1:[0-9]+"]}` | Other sites cannot embed the project's discussions |

### 11.3 Content Security Policy: self-hosted loader, click-to-load

The standard giscus `client.js` would require loosening CSP more than necessary: it loads a script from `giscus.app`, prepends a stylesheet from `giscus.app/default.css` (needs `style-src https://giscus.app`), and stores the giscus session in the embedding site's `localStorage`.

Option A avoids most of that:

1. **Self-hosted loader module** (`public/discussion-embed.js`, MIT-compatible reimplementation of the small giscus client) that builds the iframe URL from `<meta>` tags, listens for `postMessage` resize events from `https://giscus.app` only, and sets iframe height through the CSSOM (allowed under `style-src 'self'`). No external script, no external stylesheet on the parent page.
2. **Click-to-load:** the discussion panel shows a placard button ("Load discussion — connects to giscus.app and GitHub") so no third-party connection happens on page view, and the privacy trade-off is stated next to the control that triggers it.
3. **Persistent sign-in (Open decision O2, decided):** the loader keeps the giscus session in `localStorage`, as the standard giscus client does, so contributors stay signed in across visits until they choose **Sign out** in the widget (which clears it). The trade-off: any script running on `laborethics.org` could read that stored session and post comments as that contributor through the giscus app. That risk stays low because the site's CSP only allows the project's own scripts plus the Firebase SDK from `www.gstatic.com`, no third-party script ever runs on the parent page, and the session cannot reach petition data, volunteer data, or repository contents. Constituent campaign pages never load the loader. If the threat model changes (for example, a new third-party script on the apex origin), switch to `sessionStorage` or move discussions to Option B's separate origin.
4. **Path-scoped CSP:** only `/drafts/**` gains `frame-src https://giscus.app`. Every other path, including all constituent campaign pages, keeps the current policy unchanged. Implemented in `scripts/build_hosting_config.mjs` (never by hand-editing `firebase.json` or `public/_headers`), with a test asserting that campaign pages' CSP is byte-identical to today. Firebase Hosting's behavior when two header rules set the same key must be confirmed in the emulator; the generator should emit exactly one CSP per path.
5. **Custom theme CORS:** giscus loads custom theme CSS inside its iframe with `crossorigin="anonymous"`, so the theme file (for example `public/giscus/placard.css`) needs an `Access-Control-Allow-Origin: https://giscus.app` header for that path only, also emitted by the generator.

### 11.4 What Option A cannot do (accepted limits)

- The iframe cannot show **role badges** ("NY co-lead", "Policy reviewer").
- GitHub **Polls** do not render interactively inside the giscus iframe; poll threads are linked out.
- One embedded thread per page is practical; **open questions link out** to their own threads instead of rendering as tabs.
- Consent positions are cast on GitHub (on the Promotion PR), not from the dossier page.
- Commenting requires authorizing the hosted giscus app (a third party). Self-hosting giscus with a project-owned GitHub App is possible later (§14.2).

### 11.5 The consent-gate GitHub Action

A workflow in `laborethics/campaigns`, for example `.github/workflows/consent-gate.yml` plus `scripts/consent_gate.mjs` (zero dependencies, like `triage_issue.mjs`):

**Triggers:** `pull_request_target` (opened, reopened, synchronize, labeled, unlabeled — checking out the trusted base branch only), `issue_comment` (created, edited, deleted) on PRs, daily `schedule` cron (for 14-day / 21-day clock expiration and 30-day block timeout), and `workflow_dispatch`.

**Behavior:**

1. If the PR has no label requiring consent (`decision:promotion`, permanent `decision:pause`, `decision:governance`), report commit status `consent-gate` → success (after checking that any stage-transitioning brief carries its matching `decision:*` label).
2. Otherwise, read all PR comments; for each comment author, determine membership in `chapter-us-*`, `policy-reviewers`, `maintainers` using a **GitHub App installation token** with organization *Members: read* (the default `GITHUB_TOKEN` cannot read team membership). Mint the App JWT natively using Node `crypto` (`RSA-SHA256`, `CONSENT_APP_ID`, `CONSENT_APP_PRIVATE_KEY`) with zero external action dependencies.
3. Take each author's **latest** position command; collapse co-leads into seats (§6.2); ignore dormant seats for minimums (§6.3).
4. Compute: FCP start (from the `fcp:active` label event), days elapsed, consents, stand-asides, blocks, minimum met.
5. Post or update one **sticky tally comment** and set the commit status:
   - **pending** while the FCP is running or minimum not met,
   - **failure** while any counted block is unresolved,
   - **success** when the FCP length has elapsed, minimum is met, and no counted blocks remain.
6. Apply `fcp:passed` / `fcp:blocked` / `fcp:extended` labels accordingly. A scheduled daily run updates elapsed time.

**Security notes:**
- The workflow checks out the trusted base branch only and reads PR comments and labels through the GitHub REST API without executing PR head code.
- Comment bodies are untrusted input: parse only the leading command token; never interpolate comment text into shell commands (the same discipline `triage_issue.mjs` follows by reading from environment variables).
- The App's private key is stored as an Actions secret, never committed ([SECURITY.md](../SECURITY.md)).

### 11.6 Option A work items by repository

**`laborethics/LaborEthics` (this repository):**
- `scripts/sync_campaigns.mjs`: emit `public/drafts/<slug>/index.html`; link ledger cards to dossiers; include new `community` fields in `public/catalog.json`.
- `public/campaign.js`: validate new `community` fields.
- `public/dossier.js` (with the picker it shares with `public/drafts.js` in `public/state-ribbon.js`): state filter, signal form, click-to-load panel. The checklist is rendered at compile time by `scripts/sync_campaigns.mjs`.
- `public/discussion-embed.js`: self-hosted giscus loader.
- `public/giscus/placard.css`: custom giscus theme.
- `scripts/build_hosting_config.mjs`: path-scoped CSP for `/drafts/**`, CORS header for the theme file.
- `firebase/firestore.rules` + emulator tests: `draftSignals` collection.
- `tools/`: signal review desk.
- Design system components (§9.4) and tests: `test_campaign_sync.mjs`, `test_design_system.mjs`, a CSP regression test for campaign pages.

**`laborethics/campaigns`:**
- Discussion categories, teams, labels, branch rules (§8).
- `giscus.json`, `decisions/` folder with README and template, promotion PR template.
- `scripts/validate.mjs`: new `community` fields; stage-change-requires-label check.
- `.github/workflows/consent-gate.yml` + `scripts/consent_gate.mjs` + tests.
- Update `campaigns/README.md` lifecycle section to point at the decision types.

---

## 12. Option B: Branded Contributor Workspace (Thin GitHub Proxy)

**Goal:** Replace the giscus iframe with a native, fully branded contributor experience that shows roles, renders polls and per-question threads, and lets Ring 1 members act without leaving the site—while GitHub remains the system of record. This is [ROADMAP.md](./ROADMAP.md) item 6.

### 12.1 Where it lives

- A **dedicated multi-letter origin**, `contribute.laborethics.org`, serving static placard pages plus a small backend-for-frontend (BFF).
- Public pages on `laborethics.org` and `<st>.laborethics.org` stay static, zero-login, and keep their CSP. Dossier pages link to (or lightly preview) the workspace instead of embedding giscus.
- **Requires amending D11** in [CHAPTERS.md](./CHAPTERS.md). In plain terms, D11 says the only real websites under the Labor Ethics domain are `laborethics.org` itself and two-letter state chapter sites (`ny.laborethics.org`); every longer name such as `volunteer.laborethics.org` is just a redirect to a page on `laborethics.org`. The rule keeps hosting simple and stops anyone confusing a functional subdomain with a state. Option B needs a real site with its own sign-in on a longer name, so it needs a written, narrow exception. Recorded as **Open decision O5**.

### 12.2 Architecture

```mermaid
sequenceDiagram
  participant V as Contributor browser (contribute.laborethics.org)
  participant W as Thin BFF (stateless)
  participant G as GitHub API (GraphQL/REST)
  V->>W: GET /api/discussions?campaign=slug (no login)
  W->>G: Query with installation token (cached ~60s at edge)
  G-->>W: Thread, comments, poll data
  W-->>V: Sanitized JSON (no HTML)
  V->>W: /auth/login
  W->>G: GitHub App OAuth (state + PKCE)
  G-->>W: User token (expiring)
  W-->>V: Sealed __Host- cookie (HttpOnly, Secure, SameSite=Lax)
  V->>W: POST /api/discussions/reply (CSRF token)
  W->>G: addDiscussionComment as the user
```

**Key properties:**
- **GitHub App, not OAuth App or personal tokens:** fine-grained permissions (Discussions, Issues, Pull requests, Contents on the user's fork; organization Members read for role badges), expiring user tokens.
- **No database.** Session data is sealed (encrypted and authenticated) into an `HttpOnly`, `Secure`, `SameSite=Lax`, `__Host-` prefixed cookie scoped to `contribute.laborethics.org` only. Labor Ethics stores no contributor tokens at rest.
- **Narrow endpoints, never an open GitHub proxy:** fixed operations targeting `laborethics/campaigns` (and the signed-in user's own fork for PRs) only.
- **CSRF protection:** `POST` + JSON + exact `Origin` + `Sec-Fetch-Site: same-origin` + a CSRF token derived from the session.
- **Untrusted content handling:** comments come from arbitrary GitHub users; render from Markdown source with a strict text/block renderer (`textContent`, zero `innerHTML` of GitHub `bodyHTML`); do not auto-load external images or avatars (prevents tracking pixels and IP leaks); strict CSP on the workspace origin.
- **Rate limits:** cached logged-out reads protect the installation's GraphQL quota; per-IP and per-user limits on mutations.

### 12.3 Features Option B adds over Option A

| Feature | How |
|---|---|
| Native placard UI, no iframe | Static pages + JSON from BFF |
| **Role badges** ("NY co-lead", "Policy reviewer", "Maintainer") | BFF checks team membership with the installation token; cached |
| **Per-open-question tabs** | Renders each `openQuestionDiscussions[i]` thread under its question |
| **Interactive polls** | GraphQL `addDiscussionPollVote` as the signed-in user, for threads in the Polls category (still non-binding) |
| **Consent buttons for Ring 1** | Shown only to signed-in seat holders on an active FCP; clicking posts the same `/consent` / `/stand-aside` / `/block <reason>` comment on the Promotion PR as the user. The consent-gate Action remains the only tally—the UI is a convenience, not a second source of truth |
| **Pre-validated receipts** | Same checks as `validate.mjs` / `triage_issue.mjs` in the browser and in the BFF before an Issue is created, preventing personal data from ever entering Git history |
| **Guided state-overlay PRs** | Form builds `campaigns/<slug>/states/us-<st>.json`, validates it, then fork → branch → `createCommitOnBranch` (GitHub-signed, respects noreply email) → PR |
| **FCP dashboard** | Lists active FCPs, days remaining, tally, and the viewer's own seat status |

### 12.4 Hosting choices (Open decision O6)

| Host | Pros | Cons |
|---|---|---|
| **Cloudflare Worker** | Generous free tier, edge caching built in, simple secrets | Custom domain requires the `laborethics.org` zone (or a delegated subzone) on Cloudflare |
| **Firebase Cloud Functions / Cloud Run** | Same Google project family as Hosting; Hosting rewrites can route a separate site to it | Requires the Blaze (pay-as-you-go) plan; cold starts |

Either is a few hundred lines with no database. The choice depends on where DNS lives and on billing preferences.

### 12.5 Option B non-goals

- Never a public petition host; nothing posted through the workspace appears on `laborethics.org` without review and sync.
- Never touches constituent `submissions`, `evidence/` uploads, `volunteers`, or `draftSignals` data.
- Never required: Git CLI, AI assistants reading `campaigns/AGENTS.md`, and plain GitHub web links remain first-class.

---

## 13. Moving From Option A to Option B

### 13.1 Why the move is cheap

Options A and B share **everything except the discussion panel**: the governance model (§§3–7), GitHub configuration (§8), dossier pages (§9), Ring 3 input (§10), the consent-gate Action, and decision records. Discussions themselves stay in `laborethics/campaigns`, so there is **no data migration**.

A single `<meta>` tag on dossier pages selects the provider, compiled by `sync_campaigns.mjs`:

```html
<meta name="discussion-provider" content="giscus">      <!-- Option A -->
<meta name="discussion-provider" content="workspace">   <!-- Option B -->
<meta name="discussion-provider" content="none">        <!-- forks / static -->
```

### 13.2 Triggers for starting Option B

Start Option B when **any two** of these are true:

- At least **3 active chapters** (consent processes become routine).
- At least **2 FCPs** completed under Option A, with feedback that casting positions on GitHub PRs is confusing.
- Contributors repeatedly ask for **per-question threads**, **polls**, or **role visibility**.
- giscus limitations or third-party dependence block a needed feature or raise a privacy concern.
- Volunteers repeatedly leak personal data into receipts or PRs that pre-validation would have stopped.

### 13.3 Cutover steps

1. Build and deploy the workspace on `contribute.laborethics.org` behind a feature flag; giscus stays live.
2. Run both for one FCP cycle; compare.
3. Flip `discussion-provider` to `workspace` in one sync; remove the `/drafts/**` `frame-src` exception and the theme CORS header in the same release.
4. Keep `giscus.json` origin restrictions until the giscus app is uninstalled from the repository.

---

## 14. Alternatives Considered

### 14.1 Hosted forum or governance apps (Discourse, Loomio, Decidim)

- **Discourse** — strong forum with polls, voting, and accepted-answer plugins, plus email login. Rejected for now: requires running a Rails/Postgres/Redis server (or paying for hosting), splits discussion away from Git history, and is unnecessary when most contributors are comfortable with GitHub.
- **Loomio** — purpose-built consent and proposal voting for cooperatives. Rejected for now: a separate workspace and subscription, and decisions would have to be copied back into Git manually. Its consent model directly inspired §5.
- **Decidim** — full participatory-democracy platform for cities. Far heavier than this project needs.

These remain options if the volunteer base becomes mostly non-technical.

### 14.2 Self-hosting giscus

giscus can be self-hosted with a project-owned GitHub App (it is a Next.js app). This removes the dependency on the hosted `giscus.app` but adds a server to run—at which point Option B's purpose-built BFF offers more for similar effort.

### 14.3 Pol.is for structured public trade-offs (deferred experiment)

[Pol.is](https://pol.is/) lets participants agree or disagree with short statements and maps opinion clusters to show where people agree across factions, without accounts. It could help on genuinely contested open questions (for example, `honest-pay-ranges` question 1: fixed-dollar spread cap vs. percentage cap vs. one-level-per-posting rule). Deferred because it adds a third-party embed (CSP change and third-party cookies) and results need careful, non-binding interpretation. If tried: one question at a time, click-to-load on that dossier only, results summarized by the champion into the Open Questions thread, and never treated as a vote.

### 14.4 Public binding votes

Rejected. Open internet votes are easy to brigade (bots, employer astroturf, viral swarms) and conflict with "evidence over clicks." Public input shapes decisions through evidence and structured perspective, not counts.

### 14.5 Utterances (GitHub Issues-based comments)

Rejected: would mix discussions into the Issues tracker used for receipts and triage, and Issues lack threaded replies.

---

## 15. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Consent rules become theater while only NY exists | Bootstrapping rules (§7); full rules switch on at 3 active chapters with a public announcement |
| A single chapter blocks national progress indefinitely | Valid-grounds rule (§5.4); state opt-out instead of national block (§5.5); 30-day close-out |
| Volunteers stop showing up and decisions stall | Dormant-seat rule (§6.3); FCP extension once; emeritus reviewers |
| Brigading or spam in Discussions | Announcement-format categories; GitHub moderation (hide, lock, block); `giscus.json` origin restriction; consent counts only Ring 1 |
| Spam through the zero-login form | Strict schema rules; no public display; review desk; a two-layer pause (site-wide switch to `static` plus `allow create: if false`); no App Check at launch (O4, decided) |
| Personal data in public receipts or comments | Ring 3 form collects no names or emails and shows a reminder; desk anti-doxxing checks; Option B pre-validation before anything reaches Git |
| Exposing volunteers to retaliation | No committed roster; pseudonymous accounts welcome; collective public credit; teams instead of handles in `CODEOWNERS` |
| CSP loosening reaches constituent pages | Path-scoped header generated by `build_hosting_config.mjs`; regression test asserts campaign-page CSP unchanged |
| Third-party dependence on `giscus.app` | Click-to-load; origin-restricted `giscus.json`; Option B as the planned exit; self-host fallback (§14.2) |
| Consent-gate token leakage or untrusted-input injection | GitHub App with minimal permissions; secrets in Actions; no PR-code checkout; command-token parsing only |
| Dossier checklist overstates progress | Checklist computed from synced data only; `sync_campaigns.mjs --check` in CI |
| Public counters invite fabricated social proof | No counters in Phase A; any later reviewed counts require D6 and come from reviewed, synced data only |
| Option B adds a live origin and session surface | Separate origin with `__Host-` cookie; no database; narrow endpoints; D11 amendment reviewed explicitly (O5) |
| Work distracts from the January 2027 NY session | None of this touches `/ny/human-review-first/`; schedule Phase A build work after launch-critical items (O1) |

---

## 16. Phased Work Plan & Checklists

### Phase 0 — Governance foundations (no code)

Repository files (prepared in a `laborethics/campaigns` working copy, awaiting review and merge):

- [x] `decisions/README.md` with the process summary and record template.
- [x] `.github/PULL_REQUEST_TEMPLATE/promotion.md` with the §4.2 checklist.
- [x] `giscus.json` restricting embeds to `https://laborethics.org` and local development origins.
- [x] `campaigns/README.md` lifecycle points at decision types D0–D6 and documents the optional thread-number fields.
- [x] `CODEOWNERS` examples switched from personal handles to team references.
- [x] `scripts/validate.mjs` accepts and validates `community.discussionNumber`, `community.openQuestionDiscussions`, and `community.decisions` (each listed record must exist under `decisions/`).

GitHub settings (organization admin, in the GitHub web UI):

- [ ] Review and adopt this document (D6-equivalent while bootstrapping: maintainers + public comment period).
- [ ] Create Discussion categories (§8.1) and one **Campaign Dossiers** thread per existing campaign; one **Open Questions** thread per open question on `honest-pay-ranges` (5) and `ghost-jobs` (4); then add the thread numbers to each pack.
- [ ] Create teams (§8.3) and labels (§8.5).
- [ ] Turn on branch rules (§8.4) once the consent-gate check exists.

### Phase A1 — Brief Dossier pages

- [x] Schema: `community.discussionNumber` and `community.openQuestionDiscussions` validated in `public/campaign.js` (packs and catalog) and passed through to `public/catalog.json`; more thread numbers than open questions is refused. `community.decisions` lists decision record paths (`decisions/YYYY-MM-DD-<slug>-<type>.md`), validated the same way.
- [x] `sync_campaigns.mjs` emits `public/drafts/<slug>/index.html` for every campaign (ready, draft, scoping), links each ledger row to it, skips the pages in the footer pass, and reports or removes stale dossiers.
- [x] `brief-dossier` design-system component (`public/styles.css`, `components.json`, `/style-guide/` specimen).
- [x] Path-to-launch tracker, proposals, status by state (state picker in `public/dossier.js`; the page is complete without scripts), evidence and sources, open questions (with per-question thread links when numbers are set), a promotion checklist computed from the brief's data, and a decision history built from `community.decisions`. Each page declares `<meta name="discussion-provider" content="none">` until the embedded panel ships.
- [x] Tests in `tests/test_campaign_sync.mjs`; `node tests/run_all.mjs` and all sync, token, and hosting checks pass.

### Phase A2 — Ring 3 zero-login input

- [x] `draftSignals` Firestore rules authored through the project's rules process (written beside `volunteers`, read by a reviewer who did not write them); emulator cases added to `tests/test_firestore_rules.mjs`.
- [x] Signal form on dossier pages (`public/dossier.js`) with static-mode fallback, switched for every brief page at once by `firebase/brief-intake.json`.
- [x] Local review desk `tools/manage-signals.html`, saving its desk file to `.local/exports/` by default; logic covered by `tests/test_signal_desk.mjs`.
- [x] Retention and deletion duties for `draftSignals` added to [SECURITY.md](../SECURITY.md) and [FIREBASE_SETUP.md](./FIREBASE_SETUP.md).
- [ ] Rules deployed to the hub project, the switch set to `firebase`, and one test signal sent, reviewed and deleted on the live site (FIREBASE_SETUP.md, "turn it on, in this order").

### Phase A3 — giscus discussion panel

- [ ] Install the giscus app on `laborethics/campaigns`; keep `giscus.json` origin restrictions verified in live production once discussions exist (then flip `scripts/brief-discussions.json` from `"none"` to `"giscus"`).
- [x] `public/discussion-embed.js` self-hosted loader (click-to-load, persistent `localStorage` session with sign-out, origin-checked `postMessage`).
- [x] `public/giscus/placard.css` custom theme.
- [x] `build_hosting_config.mjs`: `frame-src https://giscus.app` for `/drafts/**` only; CORS header for the theme file; regression tests for campaign-page and chapter CSP.
- [ ] Accessibility pass on live giscus embed: verify keyboard focus into and out of the loaded iframe in a browser once threads exist (`[data-load-discussion]` / `Hide discussion` focus return and descriptive iframe title are implemented and unit-tested).

### Phase A4 — Consent-gate Action

- [ ] Create the GitHub App (organization Members: read; Pull requests and Issues: read/write for comments, labels, statuses) and configure `CONSENT_APP_ID` / `CONSENT_APP_PRIVATE_KEY` secrets.
- [x] `consent-gate.yml` + `scripts/consent_gate.mjs` + unit tests (`scripts/test_consent_gate.mjs`) with made-up handles.
- [ ] Require `consent-gate` and `validate` checks in branch rules.
- [ ] Dry-run one FCP (for example, a D6 adoption of this document) before the first real promotion.

### Phase B — Contributor workspace (after §13.2 triggers)

- [x] Decide O5 (D11 amendment: approved for `contribute.laborethics.org`) and O6 (hosting: Cloudflare Workers + Static Assets).
- [ ] B1: Read-only cached discussions + per-question tabs + role badges.
- [ ] B2: Sign-in, replies, poll voting, pre-validated receipts.
- [ ] B3: Ring 1 consent buttons + FCP dashboard (posting through the user's token; Action remains the tally).
- [ ] B4: Guided state-overlay PR builder.
- [ ] Cutover (§13.3); remove giscus CSP exceptions.

---

## 17. Open Decisions

| # | Question | Recommended default |
|---|---|---|
| O1 | When does Phase A build start relative to the January 2027 NY session? | **Decided:** started December 2026. Phase A work stays on `/drafts/**` and never touches `/ny/human-review-first/` |
| O2 | Store the giscus session in `sessionStorage` (re-sign-in per browser session) or `localStorage` (persistent)? | **Decided:** `localStorage` (persistent), with the reasoning in §11.3 |
| O3 | FCP length for D4: 14 days, or longer during legislative sessions when volunteers are busy? | **Decided:** 14 days for `decision:promotion` (D4) and permanent `decision:pause` (D5); 21 days for `decision:governance` (D6); extendable once by 7 days |
| O4 | Add App Check (or another abuse control) to the Ring 3 form from day one? | **Decided (2026-12-16):** no App Check at launch. The response to a flood is the two-layer pause in §10.6; App Check remains a later, deliberate decision |
| O5 | Allow one live multi-letter subdomain (`contribute.laborethics.org`) for Option B? Today, decision D11 in [CHAPTERS.md](./CHAPTERS.md) says only two kinds of live sites exist under the domain—`laborethics.org` itself and two-letter state chapter sites such as `ny.laborethics.org`—while every longer name (`www.`, `volunteer.`, `design.`, `platform.`) is only a redirect back to a page on `laborethics.org`. Option B needs a real site with its own sign-in on a longer name, so D11 would need a written exception. | **Decided (2026-12-16):** approved one narrowly scoped exception to [CHAPTERS.md](./CHAPTERS.md) D11 for `contribute.laborethics.org` when Phase B ships |
| O6 | Host the Option B BFF on Cloudflare Workers or Firebase/Cloud Run? | **Decided (2026-12-16):** Cloudflare Workers + Static Assets on `contribute.laborethics.org` (same-origin `__Host-le_gh` cookie, matching Cloudflare DNS) |
| O7 | Should reviewed Ring 3 counts ever appear publicly on dossiers? | Not in Phase A; revisit as a D6 decision with reviewed data only |
| O8 | Who is the first policy reviewer cohort, and how many before full D3 rules apply? | At least 2 non-NY reviewers before the first outside-state launch |

---

## 18. Glossary

| Term | Meaning |
|---|---|
| **Brief / Campaign Pack** | A campaign's data in `laborethics/campaigns` (`scoping.json` or `campaign.json`, plus `RESEARCH.md` and `states/` overlays) |
| **Stage** | Brief maturity: `scoping` → `draft` → `ready` |
| **Rollout status** | Per-state progress of a brief: `open`, `excluded`, `verifying`, `live` |
| **Champion** | The contributor who commits to maintaining a brief and answering discussion |
| **Chapter seat** | One counted position per active state chapter in consent processes |
| **FCP** | Final Comment Period: the fixed window in which seats post consent, stand-aside, or block positions |
| **Consent** | "Safe and accurate enough to launch," not "my favorite option" |
| **Block** | A reasoned objection on the grounds in §5.4 that must be resolved before launch |
| **State opt-out** | Marking one state `excluded` in a national brief instead of blocking it for everyone |
| **Dossier** | The compiled public page for one campaign at `/drafts/<slug>/` |
| **Ring 1 / 2 / 3** | Verified members / any GitHub user / the public without login |
| **Consent-gate** | The GitHub Action and required status check that tallies Ring 1 positions on decision PRs |
| **BFF** | Backend-for-frontend: the thin, stateless proxy in Option B |
