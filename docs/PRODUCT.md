# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Full-stack web application backed by Firebase (Firebase Hosting, Cloud Firestore for NY constituent testimonies/ZIP codes/letter sign-ons, and Firebase Storage for screenshot evidence uploads), built with clean vanilla HTML/CSS/ES modules so there is zero brittle bundler overhead and instant local/cloud deployment.

## Users

- **Primary users:** New York State job seekers and 1099 remote contractors (including software developers, designers, and domain workers) who encounter mandatory pre-application AI or one-way video interview gates while applying for work.
- **Secondary audience:** New York State legislative staffers (Legislative Directors for the Senate Internet & Technology Committee, Senate Labor Committee, Assembly Labor Committee, and district offices statewide) and NY Attorney General investigators evaluating constituent evidence ahead of the January 2027 Albany legislative session.

## Product Purpose

**Human Review First NY** explains why mandatory pre-application and mass-blasted video interviews are abusive time theft, exposes how AI hiring platforms' Terms of Service claim perpetual AI-training rights over unpaid interview recordings, and collects verified New York constituent petition signatures and evidence (NY ZIP code and name are required; email, company/platform encountered, a screenshot of the blocked application or mandatory video prompt, and a short note are all optional).

## Positioning

Unlike generic online petitions that collect unverified global clicks Albany offices ignore, **Human Review First NY** builds a district-verified New York constituent evidence packet—pairing real New York ZIP codes with primary-source screenshots of blocked Submit buttons and exact Terms of Service clauses—around a pragmatic, passable Labor Law standard ("Human Review First").

## Operating Context

- Job seekers encounter this campaign from Reddit (`r/recruitinghell`, `r/nycjobs`), LinkedIn, and peer shares, often right after hitting an unexpected mandatory 20-to-40-minute webcam interview gate while batch-applying at home on desktop or mobile.
- Organizers export or review verified NY submissions by ZIP code / legislative district to bring concrete constituent proof into 15-minute Zoom briefings with Albany Legislative Directors for the January 2027 legislative session.

## Capabilities and Constraints

- Must clearly articulate the three-part **Human Review First** legislative ask for New York Labor Law (covering both W-2 employers and out-of-state 1099 platforms recruiting NY residents):
  1. No video or audio interview required just to submit a job or 1099 contractor application—except for roles where on-camera or vocal performance is the core job itself (such as actors, broadcasters, voiceover artists, or on-camera creators). Ordinary remote work, Zoom meetings, or general "communication skills" do not qualify.
  2. Prohibit automated mass video-interview requests after submission: require individualized human review first, and limit recorded or AI video interviews to a genuinely shortlisted group of candidates for an active open role—closing the automated post-submit email blast loophole. (No numeric shortlist cap.)
  3. Voiding fine-print clauses that claim AI-training or sublicensing rights over applicant interview recordings, with deletion within 30 days unless another law requires a restricted copy to be kept.
- Must collect and store: NY 5-digit ZIP code (validated for NY State ranges or flagged cleanly) and signer name, both required. Everything else is optional, because a long questionnaire would mirror the applicant friction the campaign protests: email, platform/employer encountered (Mercor, Alignerr / Labelbox, Outlier / Scale AI, Micro1, a one-way video interview link such as HireVue, Spark Hire or VidCruiter, or other), screenshot image upload (PNG/JPG/WebP, with a reminder to crop out personal data), and a short note.
- Handshake AI and Turing are intentionally left off the company list (Handshake's video step is reported as a ~15-second ID/location clip, and Turing's AI interview is track-dependent); applicants who meet either can enter it under "Other company".
- Must function smoothly locally (with graceful local fallback/preview mode before Firebase project credentials are connected) and in production on Firebase.
- Never fabricate submission counts, endorsements, legislative sponsorships, or testimonials; any illustrative UI demonstration must be unmistakably labeled as an example.

## Brand Commitments

- **Umbrella Foundation & Domain:** Labor Ethics (`laborethics.org`) — visitor-first hub that routes people to their state's campaign, with the open-source platform pitch kept on `/platform/`. Labor Ethics runs New York; other US states may join as affiliated chapters on `<state>.laborethics.org` (see `docs/CHAPTERS.md`; no outside chapter exists yet). Non-US groups fork independently (`static` or `firebase` mode).
- **What Labor Ethics does:** Gathers the concerns and evidence of workers and job seekers, organizes them, and carries them to state legislators. It proposes changes, asks lawmakers to introduce new bills, and may research or draft parts of a proposal, but it does not write legislation; lawmakers and their staff do. The purpose is to give workers a voice. Copy says "propose", "ask lawmakers to", or "push for", never "draft bills", "write laws", or "model legislation".
- **Not a petition host:** Visitors cannot post their own campaigns. Every campaign is researched and run by Labor Ethics or a listed chapter, and the hub says so.
- **First NY Campaign Title & Path:** Human Review First NY (`/ny/human-review-first`)
- **Organizer attribution:** Anonymous collective credit — *"Organized by New York job seekers"* (no personal organizer name or personal ZIP published on the public page).
- **Voice:** Succinct, plainspoken, sharp, human prose. Direct and grounded in real job-seeker experience—never corporate HR speak, bloated policy jargon, or generic startup marketing hype.
- **No "fast / easy" marketing:** Never advertise how quick a form is (no `~20 sec` or `~60 sec` badges, no "in under a minute") and never list "no account / no trackers" as selling points. A short form shows its own brevity. State a privacy fact once, next to the field it applies to, only where it changes trust. Principle 1 below is a design goal, not page copy.
- **No needless self-description:** Don't announce internal facts a visitor doesn't need (who runs which state, what is not built yet). Avoid saying anything false instead; keep the rest in the docs.

## Evidence on Hand

- Verified research dossier in `github.com/laborethics/campaigns` (`campaigns/human-review-first/RESEARCH.md`, synced into `public/campaigns/human-review-first.json`):
  - **Alignerr (Labelbox)** Terms of Use clause claiming an *"unlimited, irrevocable, worldwide, royalty-free, sublicenseable through multiple tiers, perpetual right"* to use applicant interview video, audio, and likeness *"to train or improve artificial intelligence technology"* for zero compensation.
  - **Mercor** Terms of Service (Section 3.1, "User Content") granting an *"irrevocable, perpetual, transferable, sublicensable (through multiple tiers), fully paid, royalty-free, and worldwide right and license"* over User Content for purposes that include *"training models."* The terms do not single out interview recordings, and Mercor's help pages say interview data will not be used to train AI models, apart from its own internal recommendation models.
  - **Micro1** Candidate Privacy Policy (updated July 21, 2026) saying de-identified interview audio, video, and transcripts may be used to train Micro1's own models, and that data is not shared with AI model companies to train theirs. The opt-out applies to future training only.
  - **NYC Local Law 144** gaps: it applies only when software scores or ranks candidates for a job tied to New York City, does not stop employers from requiring a video interview upfront or make them offer an alternative, never mentions independent contractors, and does not reach jobs with no New York City tie.
- **Confirmed absences (must not fabricate):** No live constituent submission count, organizational endorsements, or bill numbers for the proposed 2027 bill exist yet.

## Product Principles

1. **Respect the exhausted applicant's time:** Submitting evidence on our site must take under 90 seconds, require no account signup, and never put unnecessary friction in front of a job seeker.
2. **Primary evidence over empty clicks:** Every design and form choice prioritizes district-verifiable NY proof (ZIP code + screenshot + plainspoken story) that moves Albany staffers.
3. **Time theft leads; data harvesting sharpens:** Keep unpaid labor asymmetry (screening work shifted onto job seekers before any human shortlists them) as the universal lead argument, backed by the ToS AI-training clauses as concise documentary proof. Avoid absolutes such as "zero human minutes", "dump 100%" or "every single applicant".
4. **Honest civic authority:** Show real statutory loopholes and verbatim ToS language without exaggeration or fabricated social proof.

## Accessibility & Inclusion

- WCAG AA contrast and full keyboard/screen-reader accessibility across the entire page and evidence upload form (crucial because automated video interviews disproportionately harm disabled, neurodivergent, older, and accented New Yorkers).
