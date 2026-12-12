# Research Request: How Legislative Offices Can Be Reached, Region by Region

**Prepared:** December 11, 2026
**For:** an external AI research session with live web access
**Return:** `REGION_RESEARCH_FINDINGS_US.md` (Part A) and `REGION_RESEARCH_FINDINGS_WORLD.md` (Part B), in the formats in section 8
**The two parts are independent** and can be run as two separate sessions.
**Status:** Part A came back on December 11, 2026 and is filed next to this request. Part B is still open.

This document is self-contained. You do not need access to our code.

---

## 1. What we are building and why we need you

We run an open-source civic petition page. A resident types a postal code, the page shows the legislative offices that represent that place, and one click opens a pre-written email to them.

It is meant to be a **framework**, not a single site. Anyone should be able to stand it up for their own country and, where the country is divided, for their own region. New York State is the only place built so far, and the United States is the first country we want fully working.

We are **not** asking you to build other places' data. We are asking what shapes that data comes in around the world, so the framework can hold all of them before we fix its design.

## 2. Words we use

| Word | Meaning |
|---|---|
| **Country** | A sovereign state. |
| **Region** | Any first-level division of a country: a US state, a Canadian province or territory, an Australian state, a German Land, a Swiss canton, a Japanese prefecture, a UK nation, and so on. Some countries have none that matter for lawmaking. |
| **Body** | A legislature that can pass the kind of law a campaign asks for. It may be national, regional, or both. |
| **Chamber** | One house of a body. |
| **Office** | One seat in a chamber, or one committee. This is the thing a resident writes to. |
| **Holder** | The person currently in an office. |

## 3. The design decision you are testing

Our model is "a list of offices", not "a list of people":

- **The office is the record.** A seat or a committee always appears, with a link to its official page.
- **The holder is an optional detail.** Name, party, email and phones are shown only when we have them. People change with every election, vacancy and reshuffle. The office does not.
- **An office with no email is never silently skipped.** The page says the email will not reach that office and points to its official page.

Current record, per seat, per chamber:

```json
"13": {
  "officeUrl": "https://www.nysenate.gov/district/13",
  "holders": [
    { "name": "…", "party": "D", "email": "…", "districtPhone": "…" }
  ]
}
```

Every field is optional. `holders` is left out when nobody is on file and lists several people in a multi-member district. `officeUrl` is left out when a chamber has no web address per seat, and the page then falls back to a member's own page or the official address-level lookup.

After the US findings (Part A) came back on December 11, 2026, the record gained these optional fields: `name` (a seat that is not "District N"), `seats` (how many seats the district has), `email` (an address that belongs to the seat), `contactFormUrl`, and on a holder `profileUrl` and `contactFormUrl`. A chamber can also carry a `lookupUrl` and a `notice` for residents. Part B should say whether this record survives outside the United States.

## 4. What we verified for New York (the worked example)

All checked by opening the pages on December 11, 2026.

| Question | NY Senate | NY Assembly |
|---|---|---|
| Seats | 63 numbered districts, one seat each | 150 numbered districts, one seat each |
| Address per seat | `https://www.nysenate.gov/district/{N}` | `https://nyassembly.gov/mem/?ad={NNN}` (three digits) |
| Seats tested | 1, 12, 13, 25, 63 resolve | 1, 34, 57, 150 resolve |
| Seat that should not exist | 64 returns 404 | 151 returns a generic directory page with status 200 |
| What the seat's page shows | Current senator's name, link to their page | Current member's name and email |
| Email | Per person only; no seat-level address found | Per person only; no seat-level address found |
| Committee address | `https://www.nysenate.gov/committees/{slug}`, lists the chair | not checked |
| Address-level lookup | `https://www.nysenate.gov/find-my-senator` | `https://nyassembly.gov/mem/search/` |
| Open data on holders (OpenStates CSV) | 62 of 63 seats have a holder; 62 of 62 emails; 61 of 62 district phones; 0 capitol phones | 150 of 150 holders; 150 emails; 148 district phones; 0 capitol phones |

Two things worth knowing from that work:

- **The data lagged the official site.** OpenStates had nobody for Senate District 12 while the Senate's own page for that district named a senator. The office model exists because of gaps like this.
- **Status codes mislead.** An invalid Assembly district returned a normal page with status 200. Judge a URL by what the page says, not by the status code.

Postal facts for NY: 1,826 ZIP areas in the Census files, of which 672 touch more than one district in at least one chamber. We keep a district when it covers at least 5% of the ZIP's land.

Our two US data sources:

- Holders: `https://data.openstates.org/people/current/{state}.csv` (for example `ny.csv`)
- Postal code to seat: Census 2020 ZCTA to 2024 legislative district relationship files, `https://www2.census.gov/geo/docs/maps-data/data/rel2020/cd-sld/tab20_sldu202420_zcta520_st{FIPS}.txt` (upper chamber) and `…sldl202420…` (lower chamber)

## 5. The assumptions we want you to try to break

Our New York build quietly assumes each of these. For each one, tell us where it fails and how.

**About the legislature**

| # | Assumption |
|---|---|
| A1 | The body has two chambers, and a resident has exactly one seat in each. |
| A2 | A seat is identified by a plain number. |
| A3 | Every resident has a member assigned by where they live. |
| A4 | New members take office on a fixed, predictable date after a scheduled election. |
| A5 | Committees have stable official pages that list the chair. |

**About reaching an office**

| # | Assumption |
|---|---|
| A6 | The chamber's official site has a web address per seat that keeps working when the holder changes. |
| A7 | That page, or one click from it, shows who holds the seat and how to contact them. |
| A8 | Members have a public email address, so a `mailto:` link works. |
| A9 | There is no seat-level or office-level email address, only personal ones. |
| A10 | The chamber has an official address-level "find my member" tool we can link to as a last resort. |

**About data**

| # | Assumption |
|---|---|
| A11 | Open data lists the current holder of nearly every seat, with an email, under terms that allow reuse. |
| A12 | Open data maps a postal code to the seats it touches. |
| A13 | A postal code alone tells you the region. |
| A14 | Postal codes are numeric and fixed-length, and a region's codes fit a short range pattern. |

**About the campaign's setting**

| # | Assumption |
|---|---|
| A15 | The law a campaign asks for is made at the region level. |
| A16 | One language, in Latin script, read left to right. |

We already suspect several of these fail somewhere: single-chamber bodies, seats that elect two or more members, seats with names or letter suffixes, members elected from party lists with no local seat, chambers that offer only a contact form, and countries where a postal code does not identify a region. Treat those as leads to confirm, not as facts.

## 6. Part A: the United States (complete coverage)

Cover the 49 states other than New York, plus DC. Add the five territories briefly, and say plainly if one is not worth supporting. Give **one row per chamber**.

1. **Structure.** Number of chambers, seats and districts. Seats per district. How districts are identified (number, number plus letter, name, other), with two real examples.
2. **Address per seat.** The URL pattern, whether it is keyed by district or by person, and which districts you tested. Test the first, a middle and the last district, plus one that should not exist.
3. **What that page shows.** Holder's name, email, phone, contact form, or nothing. If a seat is vacant today, what its page shows.
4. **Contact route.** Public email per member (yes or no, and the naming convention if there is one). Contact form only (yes or no). Whether the form demands an in-district address. Any seat-level or office-level email address.
5. **Last-resort lookup.** The official address-level lookup URL, and whether it can be linked with an address or ZIP already filled in.
6. **Committees.** The URL pattern for a committee page, whether it lists the chair, and the names of the committees that handle labor and technology or consumer protection in each chamber.
7. **Data sources.** From the OpenStates CSV for that state, count seats with a holder, holders with an email, and holders with a phone, against the real number of seats. Confirm both Census relationship files exist, and say whether the state has redrawn its legislative districts since the 2024 files.
8. **Calendar.** The date members elected in November 2026 take office, the date the 2027 session convenes, and when committee chairs are normally named.
9. **Postal pattern.** The state's ZIP ranges and any ZIP that sits outside them or is shared with a neighbouring state.

Then pick the six to ten states that break the most assumptions and describe each in a short paragraph: what a resident there would need to see on our page, and what our record would have to hold to show it.

## 7. Part B: other countries and their regions (a structured sample)

We cannot ask for every region on earth. We want one or two countries for each structural type below, chosen so that together they stretch the model as far as it will go. The example countries are our guesses at a fit. Confirm each fits its type, and swap in a better example where one exists.

| Type | What makes it different | Suggested examples to confirm |
|---|---|---|
| T1 | Federal; regions have their own legislatures with one member per seat | Canada |
| T2 | Federal; regional legislatures use multi-member seats, party lists or a mix | Germany, Australia |
| T3 | Not federal; one national body, one member per seat | France |
| T4 | Multi-member seats as the norm | Ireland |
| T5 | Members come from party lists with no local seat at all | Netherlands, Israel |
| T6 | Uneven division: some regions have their own legislature and others do not | United Kingdom, Spain |
| T7 | Very large, multilingual or non-Latin-script | India, Japan |
| T8 | Federal outside North America and Europe | Brazil, Mexico |

**For each country, fill in one profile with these numbered fields:**

1. **Regions.** What the first-level divisions are called, how many there are, whether a standard code list exists (for example ISO 3166-2), and any special or uneven units.
2. **Which level makes employment and hiring rules:** national, regional or shared. One sentence and a source. Do not analyse the law itself.
3. **Bodies and chambers** at each level that matters. How members are elected: one per seat, several per seat, party list, or a mix.
4. **Does every resident have a member assigned by where they live?** Yes, partly or no. If partly or no, who a resident would reasonably write to instead.
5. **Seat identity.** Number, name, or none.
6. **Address per seat** that survives a change of member: the pattern and the examples you tested.
7. **Contact route.** Public email, form only, or through a party or staff office. Any seat-level address.
8. **Postal codes.** Format. Whether a code alone identifies the region. Any open data mapping a code to a seat, with its source, licence and date.
9. **Open data on current members.** Source, licence, and how quickly it follows an election.
10. **Official "find my member" tool.** URL, and whether it can be linked with a postal code filled in.
11. **Calendar.** Fixed or variable election dates, and when members take office.
12. **Languages and scripts** used by official sites and by residents.
13. **Privacy law.** The name of the law that governs collecting names, emails and postal codes. Name only.
14. **Verdict.** Which assumptions in section 5 fail, and an ease rating.

**For each federal or divided country in the sample,** also give the region-level table used in Part A (one row per chamber). Cover every region where there are 16 or fewer. Where there are more, cover three that differ from each other and say why you chose them.

## 8. What to send back

**`REGION_RESEARCH_FINDINGS_US.md`**

1. **Summary, one page at most.** How many chambers satisfy each assumption, as counts. The three findings that most change our design.
2. **Table, one row per chamber**, with these columns in this order:
   `region | chamber | seats | districts | seats per district | seat ID style | office URL pattern | keyed by | seats tested | page shows | public email | form only | seat-level email | lookup URL | committee URL pattern | open-data holders/seats | open-data emails/holders | postal-to-seat data OK | term start | next session start | ease | checked on`
3. **Hard cases,** one paragraph each.
4. **Exceptions,** grouped by assumption.
5. **Unknowns,** and what would settle each.
6. **Sources,** each with the date you opened it.

**`REGION_RESEARCH_FINDINGS_WORLD.md`**

1. **Summary, one page at most.** Which assumptions survive outside the United States and which do not.
2. **Country profiles,** in the 14-field form above.
3. **Region tables** for the federal or divided countries, in the Part A columns.
4. **Recommended universal model.** The smallest set of records (country, region, body, chamber, office, holder) that covers every type T1 to T8, and what the page should do where a resident has several members or none. Say which parts the United States needs now and which can wait.
5. **Exceptions, unknowns and sources,** as in the US file.

"Ease" is green, yellow or red: green means the place fits the record in section 3 with open data available, yellow means small additions, red means a structural problem.

## 9. Rules for the research

- **Open the page. Do not answer from memory.** US legislatures changed in the November 2026 elections and sites are mid-transition. Record what the page shows on the day you open it, and note whether it names members-elect.
- **Write `unknown` instead of guessing.** A confident wrong pattern costs us more than a gap.
- **Every fact carries a URL and the date you opened it.**
- **Official legislature sites first.** Aggregators and encyclopedias are acceptable second sources if you label them.
- **Read only.** Do not submit contact forms, send emails to any office, create accounts or solve CAPTCHAs.
- **Stay on structure and contact.** Apart from field 2 of the country profile, do not research hiring law, AI law or any statute; that work is separate.
- **If one session does both parts, finish Part A first.** In Part B, fewer countries done properly beats more done thinly; list the types you did not reach.
