# Research on Other Regions

Notes on how legislative offices can be reached outside New York. They exist so the framework is designed for more than one place. They are a starting point for whoever adds a region, not a source to build from unchecked.

A **region** is any first-level division of a country: a US state, a Canadian province, a German Land, and so on.

## What is verified and what is not

| Place | Status | Basis |
|---|---|---|
| **New York** | **Verified and built.** | Official pages opened by us on December 11, 2026. Region pack built from live sources. Every one of its 1,826 ZIPs tested in the page. |
| Other 49 US states, DC | **Preliminary.** | One external AI research session on December 11, 2026. Not independently checked. |
| US territories | **Preliminary.** | Same session, covered briefly. |
| Other countries | **Not received yet.** | Part B of the request has not come back. |

Treat every fact outside the New York row as a lead. Before a region is built, open its official pages again and confirm what these notes say.

Reasons the US findings may be wrong or already out of date:

- They were gathered five weeks after the November 2026 elections, while legislature sites and OpenStates were mid-transition.
- Several sites blocked automated reading (noted as `unknown` in the findings), so those rows rest on second sources.
- Nothing in them has been cross-checked by a second reader.

Two spot checks happened as a side effect of testing the builder (see below). Ohio's seat counts and vacancies matched the findings. New Jersey showed something the findings do not say: the first link OpenStates lists for a member can be a party caucus site, not an official page.

## Files

| File | What it is |
|---|---|
| `REGION_RESEARCH_HANDOFF.md` | The research request given to an external AI. Part A is the United States in full. Part B samples other countries by structural type. |
| `REGION_RESEARCH_FINDINGS_US.md` | What came back for Part A: an assumption scorecard, one row per chamber for 98 chambers, nine hard cases, exceptions by assumption, unknowns and sources. |
| `REGION_RESEARCH_FINDINGS_WORLD.md` | Part B. Not here yet. |

## What the US findings say, in short

Of 98 state and DC chambers, the research session rated 19 green (fits New York's shape with open data available), 66 yellow (small additions) and 13 red (a structural problem).

| Rating | States (worst chamber decides) |
|---|---|
| Green in every chamber | Indiana, Iowa, Louisiana, Nebraska, Ohio, Tennessee |
| Red in at least one chamber | Arizona, District of Columbia, Florida, Georgia, Mississippi, Missouri, New Hampshire, North Dakota, Texas, Vermont |
| Yellow | The other 34 |

The three findings that changed the design:

1. **A stable web address per seat is the exception.** 28 of 98 chambers have one. The rest key their pages to a person, a member id or a session year.
2. **Districts are not always one numbered seat.** 13 chambers elect several members per district or use one chamber only. 13 use letters or names for seats. 39 states share at least one ZIP area with a neighbour.
3. **Email breaks in two opposite ways.** 13 chambers send residents to a contact form on their official site. 6 chambers publish an address that belongs to the seat and outlives the member.

## What the framework does with this

The region pack (`public/regions/<code>.json`, validated by `public/region.js`) was reshaped on December 11, 2026 so it can hold these cases. New York's page did not change.

| Finding | In the pack | Tested by |
|---|---|---|
| Chambers differ in number and name | `chambers` is a list; each carries its own names and member title | Fixture test, one-chamber case |
| Several members per district | `holders` is a list; `seats` says how many seats there are | Fixture test; New Jersey trial build |
| Lettered or named seats | Office ids are text; `name` overrides "District N" | Fixture test |
| No stable page per seat | `officeUrl` is optional; a member's `profileUrl` and the chamber's `lookupUrl` stand in | Fixture test; New Jersey trial build |
| Address that belongs to the seat | `email` on the office, used ahead of personal addresses | Fixture test; Ohio trial build |
| Contact form only | `contactFormUrl`; the page says the email will not reach that office and points to the form | Fixture test |
| District lines redrawn since the data | `notice` on the chamber, shown with the results | Fixture test |
| A postal pattern cannot identify a region | The pattern is only a coarse gate for signing; the pack's postal table decides which offices are shown | New York, all ZIPs |

The fixture test is `node scripts/test_region_pack.mjs`. The fixture is a made-up region, `scripts/fixtures/hard-cases.region.json`.

**Trial builds.** To test that a second state needs no change to shared code, Ohio and New Jersey were built once in a scratch folder from a config file each, using patterns from the findings. Both packs passed the page's checks. Neither was kept or shipped, and neither state's facts were verified.

## Not handled yet

Known from the findings, deliberately not built:

- **Seats elected region-wide** alongside district seats: DC (four at-large members and a chair), Puerto Rico, Guam, the Virgin Islands.
- **Districts with a mixed number of seats:** Maryland, North Dakota, South Dakota, Vermont. The builder only takes one number per chamber.
- **A resident in two districts of the same chamber:** New Hampshire's floterial districts.
- **District names that differ between OpenStates and the Census files:** Massachusetts, Vermont, New Hampshire House, DC, Idaho House. The builder warns and no ZIP leads to those offices.
- **States that redrew districts after the 2024 Census files:** Alabama Senate, Michigan Senate, Mississippi, North Dakota, Washington. A `notice` can warn residents, but the ZIP table would still be stale.
- **Form-only chambers where OpenStates still lists an email:** California, New Jersey, South Carolina, Texas, Washington. Whether those addresses are read is unknown.
- **Postal codes that are not five digits,** and anything else about other countries. Waiting on Part B.

## Adding a region

1. Read its rows in the findings, then open the official pages and confirm them.
2. Copy `regions/us-ny.config.json`, rename it for the region, and change every value.
3. Run `python3 scripts/build_us_region.py regions/<code>.config.json` and read its warnings.
4. Run `node scripts/test_region_pack.mjs`.
5. Point a copy of the page at the new pack, and change the page's own wording and its postal pattern to match.

A region outside the US needs its own builder that writes the same pack shape.

## Related research

- [`COMPETITIVE_RESEARCH_GITHUB.md`](./COMPETITIVE_RESEARCH_GITHUB.md) — Survey of open-source civic/advocacy platforms on GitHub, license matrix, and patterns to borrow.
