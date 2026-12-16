[Home](../README.md) · **Overview** · [Developers](./DEVELOPERS.md) · [Forking](./FORKING.md) · [Chapters](./CHAPTERS.md) · [Roadmap (WIP)](./ROADMAP.md) · [AI Guide](./AI_GUIDE.md)

# Labor Ethics Platform — Overview for Everyone

**For workers, advocates, organizers, and anyone trying to understand what this project does and how they can use it.**

Labor Ethics is open civic infrastructure for running worker-rights campaigns and contacting state or local representatives cleanly, without dark patterns, tracking cookies, or account walls.

---

## 1. What This Project Is

Many hiring and workplace abuses—like automated one-way video interviews used to screen out applicants before a human ever reviews an application—affect people locally, state by state. Launching a trustworthy website to explain an issue, share facts, and help constituents contact the right lawmakers usually requires hiring developers or relying on commercial petition platforms that harvest supporter data.

This repository gives any community group or organizer two reusable pieces:

1. **The Website Platform (`public/`):** Clean, accessible, plain-English web pages with zero advertising, zero tracking cookies, and strict supporter privacy guardrails.
2. **Shareable Campaign Briefs & Region Packs (`github.com/laborethics/campaigns` -> `public/campaigns/` + `regions/`):** Portable JSON files containing a jurisdiction's representative lookup links, issue summary, legal citations, and constituent talking points.

---

## 2. Two Privacy Modes (No Database by Default)

You do **not** have to collect anyone's personal data to use this software. Choose the option that fits your organization:

| Option | How It Works | What You Store | Best For |
| :--- | :--- | :--- | :--- |
| **No-Database Option (Default)** | Visitors read the issue brief, look up their state or local representatives via official lookup links, and draft their own email or phone message. | **Nothing.** Zero database, zero supporter records, zero server cost. | Groups and individuals who want zero custody of supporter data. |
| **Private Petition Option (Optional)** | Run the included Firebase configuration on **your own Firebase project** so supporters can submit signed petition letters and contribute to public counts. | Only what you configure in your own Firebase project (names, district, comments, or optional proof you review). | Coalitions running a formal signature drive under their own legal and privacy policy. |

> **Important:** Forking or cloning this repository does **not** send your supporters' data to the creators of this repo or to `laborethics.org`. Every instance runs independently.

---

## 3. Two Ways to Launch in Your Area

`laborethics.org` routes visitors by ZIP code to verified state campaigns (starting with New York). If you want to organize where you live, pick the path that fits your group:

| Path | Where | Who it's for |
| :--- | :--- | :--- |
| **US State Chapter** | `<state>.laborethics.org` | 1–3 local US volunteers who want to run their state's campaign under the Labor Ethics banner, under a short chapter agreement, without buying a domain or hosting a website |
| **Independent Fork** | Your own domain and brand | Anyone, anywhere, including every campaign outside the US and groups using their own brand |

See **[CHAPTERS.md](./CHAPTERS.md)** for how state chapters and cross-state ZIP routing work, or **[FORKING.md](./FORKING.md)** to launch independently.

### Where to go on the site

| Page | Who it's for | What you do there |
| :--- | :--- | :--- |
| [`laborethics.org/`](https://laborethics.org/) | Workers, job seekers, voters | See active campaigns and find your state by ZIP code |
| [`/drafts/`](https://laborethics.org/drafts/) | Anyone curious, researchers | See proposals still in research and which states each one targets |
| [`/volunteer/`](https://laborethics.org/volunteer/) | People who want to help launch their state | Check state coverage and sign up privately for a role |
| [`/platform/`](https://laborethics.org/platform/) | Organizers and developers | Learn the four launch steps, where each role works, and chapter vs. fork |

A US state chapter starts with the private signup on `/volunteer/`. When the team is ready to work in the open, it files the public **Launch in My State** form in `laborethics/campaigns` (details in [CHAPTER_AGREEMENT.md](./CHAPTER_AGREEMENT.md)).

---

## 4. Active Campaign in Action: Human Review First · NY

The repository includes our active New York campaign (`/ny/human-review-first/`), which also serves as a working example of the platform in action. Its plain-English policy ask has three parts:

1. **Let People Apply First (Narrow Performance Exception):** Employers and 1099 platforms cannot require a video or audio interview just to submit an application—except for roles where on-camera or vocal performance is the core job itself.
2. **Require Human Review Before Video Interviews:** Prohibit automated mass video-interview requests after submission; require individualized human review first and limit recorded or AI video interviews to a genuinely shortlisted group of candidates for an active open role.
3. **Stop Training AI on Job Interviews:** Void fine-print clauses claiming AI-training or sublicensing rights over applicant interview recordings, and require deletion within 30 days unless another law requires a restricted copy to be kept.

New York was verified first—complete with NYS Senate and NYS Assembly lookup guidance—while remaining states and local campaigns are tracked in [docs/research/README.md](./research/README.md) and [ROADMAP.md](./ROADMAP.md).

---

## 5. What Anyone Can Do Right Now

- **Read or share the New York campaign:** Inspect [public/ny/human-review-first/index.html](../public/ny/human-review-first/index.html) or preview the site locally (see [Developers](./DEVELOPERS.md)).
- **Borrow or help research plain-language campaign copy:** All campaign briefs in `github.com/laborethics/campaigns` (and synced into `public/campaigns/`) are dedicated to the public domain (`CC0 1.0`). Adapt the issue text, emails, and talking points for your state or union without asking permission, or discuss draft proposals on `/drafts/`.
- **Launch an independent fork with AI help:** Point an AI coding assistant at [AGENTS.md](../AGENTS.md), [FORK_AGENT.md](./FORK_AGENT.md), and [FORKING.md](./FORKING.md) to adapt the lookup directory and copy to your jurisdiction.
- **Help research or launch a US state chapter:** See [docs/research/README.md](./research/README.md) and [regions/AGENTS.md](../regions/AGENTS.md) to help verify legislator lookup directories and state rules outside New York.

---

## 6. Trust & Open-Source Boundaries

- **Software License (`MIT`):** Website code, styles, build tests, and region lookup packs are free to reuse, modify, and self-host with attribution. See [LICENSE](../LICENSE).
- **Campaign Copy (`CC0 1.0`):** Issue briefs and constituent templates in `github.com/laborethics/campaigns` (synced to `public/campaigns/`) are public domain.
- **Independence:** Independent forks must not use the `laborethics.org` domain name or imply official endorsement by the upstream maintainers. Affiliated US state chapters listed in `public/chapters.json` are the only exception (see [CHAPTERS.md](./CHAPTERS.md)). Keep contact and coordination on GitHub rather than listing founder email addresses on forked campaign pages.

---

**Next:** Ready to preview locally, fork, or deploy? Read **[Developers & Technical Organizers →](./DEVELOPERS.md)** or check **[Roadmap (WIP) →](./ROADMAP.md)**.
