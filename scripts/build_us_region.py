#!/usr/bin/env python3
"""Build the region pack for one US state: public/regions/<code>.json.

A region pack is the one file the page loads for everything it knows about a region: its name,
how its postal codes look, its legislative chambers, every seat as an office, and which offices
each postal code touches. The page code itself names no place.

The office (a seat) is the record. Who holds it is an optional detail, because people change with
every election, primary and vacancy while the seat and its official page stay put. A seat with
nobody on file is still listed.

This script fills the pack from two things:
  1. A short hand-written config, regions/<code>.config.json: names, postal pattern, chambers.
  2. Two public sources that cover every US state: the OpenStates current-legislator CSV (who holds
     each seat) and the 2024 Census ZCTA-to-district relationship files (which districts a ZIP
     touches, and the full list of districts).

Usage, from the project root:
    python3 scripts/build_us_region.py regions/us-ny.config.json                    # rewrites public/regions/us-ny.json
    python3 scripts/build_us_region.py regions/us-ny.config.json path/to/copy.json  # writes elsewhere, to compare first

Then run `node tests/test_region_pack.mjs`, which checks the pack with the same code the page uses.

Only New York has been built and verified with this script. It handles numbered or lettered
districts whose ids match between OpenStates and the Census files. It prints a warning where they
do not match (named districts, as in Massachusetts or Vermont), and it does not yet handle seats
elected region-wide or districts with a mixed number of seats. See docs/research/README.md.

A region outside the US needs its own builder that writes the same pack shape.
"""

import csv
import datetime
import io
import json
import os
import re
import sys
import urllib.request
from collections import defaultdict

# Bump together with PACK_SCHEMA_VERSION in public/region.js whenever the shape of the pack changes.
SCHEMA_VERSION = 3

OPENSTATES_CSV = "https://data.openstates.org/people/current/{slug}.csv"
CENSUS_FILE = ("https://www2.census.gov/geo/docs/maps-data/data/rel2020/cd-sld/"
               "tab20_{layer}202420_zcta520_st{fips}.txt")
CENSUS_GEOID_COLUMN = {"sldu": "GEOID_SLDU2024_20", "sldl": "GEOID_SLDL2024_20"}

# A district is kept for a ZIP when it covers at least this share of the ZIP's land.
MIN_LAND_SHARE = 0.05

# Shown when a ZIP is in the region's range but missing from the Census files.
UNLISTED_REASON = "It may be a PO Box or single-building ZIP, which Census district maps leave out."

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

REGION_CODE = re.compile(r"^[A-Z]{2}(-[A-Z0-9]{1,3})?$")
CHAMBER_KEY = re.compile(r"^[a-z][a-z0-9-]{0,31}$")
DISTRICT_SLOT = re.compile(r"\{district(?::0>(\d+))?\}")
NUMBERED_DISTRICT = re.compile(r"^(\d+)([A-Za-z]*)$")


def fetch_text(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "region-pack-builder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8-sig")


def fill(pattern: str, district: str) -> str:
    """Put a district id into a URL or email pattern. {district} is the id as written and
    {district:0>3} pads it with zeros to three characters."""
    return DISTRICT_SLOT.sub(lambda m: district.rjust(int(m.group(1)), "0") if m.group(1) else district, pattern)


def party_abbrev(party: str) -> str:
    p = (party or "").strip()
    for prefix, short in (("Democratic", "D"), ("Republican", "R"), ("Independent", "I"),
                          ("Conservative", "C"), ("Working", "WFP"), ("Libertarian", "L"), ("Green", "G")):
        if p.startswith(prefix):
            return short
    if p.lower().startswith("nonpartisan"):
        return ""
    return p[:3]


def normalize_district(raw: str) -> str:
    """District ids as people write them: no padding zeros, so Census "007" and "07A" become "7" and "7A"."""
    value = (raw or "").strip()
    return (value.lstrip("0") or "0") if value[:1].isdigit() else value


def district_sort_key(district: str) -> tuple:
    """Numbered districts in numeric order (7 before 7A before 10), then named ones alphabetically."""
    match = NUMBERED_DISTRICT.match(district)
    return (0, int(match.group(1)), match.group(2)) if match else (1, 0, district)


def read_config(path: str) -> dict:
    with open(path, encoding="utf-8") as f:
        config = json.load(f)

    problems = []
    region = config.get("region") or {}
    if not REGION_CODE.match(region.get("code") or ""):
        problems.append('region.code must look like "US-NY"')
    if region.get("country") != "US":
        problems.append('region.country must be "US": this builder only knows the US sources')
    if not region.get("name"):
        problems.append("region.name is missing")

    postal = config.get("postal") or {}
    if not postal.get("name"):
        problems.append('postal.name is missing (what residents call the code, such as "ZIP")')
    try:
        re.compile(postal.get("pattern") or "(")
    except re.error:
        problems.append("postal.pattern is missing or is not a valid pattern")

    source = config.get("source") or {}
    if not source.get("openStatesSlug") or not re.fullmatch(r"\d{2}", source.get("censusFips") or ""):
        problems.append('source needs openStatesSlug (such as "ny") and a two-digit censusFips (such as "36")')

    chambers = config.get("chambers") or []
    if not chambers:
        problems.append("chambers is empty")
    seen = set()
    for chamber in chambers:
        key = chamber.get("key") or ""
        label = f'chamber "{key}"'
        if not CHAMBER_KEY.match(key) or key in seen:
            problems.append(f"{label}: key must be unique, lowercase letters, digits or hyphens")
        seen.add(key)
        for field in ("name", "shortName", "memberTitle"):
            if not chamber.get(field):
                problems.append(f"{label}: {field} is missing")
        for field in ("lookupUrl", "officeUrl"):
            if chamber.get(field) and not chamber[field].startswith("https://"):
                problems.append(f"{label}: {field} must start with https://")
        chamber_source = chamber.get("source") or {}
        if not chamber_source.get("openStatesChamber"):
            problems.append(f'{label}: source.openStatesChamber is missing ("upper", "lower" or "legislature")')
        if chamber_source.get("censusLayer") not in CENSUS_GEOID_COLUMN:
            problems.append(f'{label}: source.censusLayer must be "sldu" or "sldl"')
        seats = chamber.get("seatsPerDistrict", 1)
        if not isinstance(seats, int) or seats < 1:
            problems.append(f"{label}: seatsPerDistrict must be a whole number, 1 or more")

    if problems:
        for problem in problems:
            print(f"ERROR in {path}: {problem}")
        sys.exit("Nothing written: fix the config first.")
    return config


def first_https_link(links: str) -> str:
    for link in re.split(r"[;\s]+", links or ""):
        if link.startswith("https://"):
            return link
    return ""


def load_holders(slug: str) -> dict:
    """Who currently holds each seat: OpenStates chamber -> district -> the people on file."""
    raw = fetch_text(OPENSTATES_CSV.format(slug=slug))
    holders: dict = defaultdict(lambda: defaultdict(list))
    for row in csv.DictReader(io.StringIO(raw)):
        chamber = (row.get("current_chamber") or "").strip()
        district = normalize_district(row.get("current_district") or "")
        name = (row.get("name") or "").strip()
        if not chamber or not district or not name:
            continue
        holders[chamber][district].append({
            "name": name,
            "party": party_abbrev(row.get("current_party") or ""),
            "email": (row.get("email") or "").strip(),
            "capitolPhone": (row.get("capitol_voice") or "").strip(),
            "districtPhone": (row.get("district_voice") or "").strip(),
            "profileUrl": first_https_link(row.get("links") or ""),
        })
    return holders


def parse_crosswalk(layer: str, fips: str) -> tuple:
    """Return (ZIP -> the districts covering enough of its land, every district in the state)."""
    raw = fetch_text(CENSUS_FILE.format(layer=layer, fips=fips))
    geoid_col = CENSUS_GEOID_COLUMN[layer]
    zip_areas: dict = defaultdict(lambda: defaultdict(int))
    all_districts: set = set()

    for row in csv.DictReader(io.StringIO(raw), delimiter="|"):
        zcta = (row.get("GEOID_ZCTA5_20") or "").strip()
        geoid = (row.get(geoid_col) or "").strip()
        # Only keep this state's districts
        if not geoid.startswith(fips):
            continue
        district = normalize_district(geoid[len(fips):])
        # "ZZZ" is the Census code for land that belongs to no district
        if not district or district.upper().startswith("ZZ"):
            continue
        all_districts.add(district)
        if len(zcta) != 5:
            continue
        try:
            area_land = int(row.get("AREALAND_PART") or 0)
        except ValueError:
            area_land = 0
        if area_land > 0:
            zip_areas[zcta][district] += area_land

    result = {}
    for zcta, district_areas in zip_areas.items():
        ranked = sorted(district_areas.items(), key=lambda kv: kv[1], reverse=True)
        total_land = sum(area for _, area in ranked)
        if total_land > 0:
            result[zcta] = [d for i, (d, area) in enumerate(ranked) if i == 0 or area / total_land >= MIN_LAND_SHARE]
    return result, all_districts


def build_holder(person: dict, keep_profile_url: bool) -> dict:
    """Only the fields that have a value. profileUrl is kept where the chamber has no page per seat."""
    fields = ["name", "party", "email", "capitolPhone", "districtPhone"]
    if keep_profile_url:
        fields.append("profileUrl")
    return {field: person[field] for field in fields if person.get(field)}


def build_offices(chamber: dict, people_by_district: dict, districts) -> dict:
    """One record per district. `holders` is present only when someone is on file for the seat."""
    url_pattern = chamber.get("officeUrl") or ""
    email_pattern = chamber.get("officeEmail") or ""
    seats = chamber.get("seatsPerDistrict", 1)
    offices = {}
    for district in sorted(set(districts) | set(people_by_district), key=district_sort_key):
        office = {}
        if url_pattern:
            office["officeUrl"] = fill(url_pattern, district)
        if email_pattern:
            office["email"] = fill(email_pattern, district)
        if seats > 1:
            office["seats"] = seats
        people = people_by_district.get(district) or []
        if people:
            office["holders"] = [build_holder(person, keep_profile_url=not url_pattern) for person in people]
        offices[district] = office
    return offices


def build_pack(config: dict, holders: dict, crosswalks: dict, generated_at: str) -> dict:
    """crosswalks: chamber key -> (ZIP -> districts, every district)."""
    postal = {"name": config["postal"]["name"], "pattern": config["postal"]["pattern"],
              "unlistedReason": config["postal"].get("unlistedReason", UNLISTED_REASON)}
    if config["postal"].get("localities"):
        postal["localities"] = config["postal"]["localities"]

    chambers = []
    for chamber in config["chambers"]:
        zip_map, districts = crosswalks[chamber["key"]]
        people = holders.get(chamber["source"]["openStatesChamber"], {})
        record = {field: chamber[field]
                  for field in ("key", "name", "shortName", "memberTitle", "memberLongTitle",
                                "memberTitlePlural", "lookupUrl", "notice")
                  if chamber.get(field)}
        record["offices"] = build_offices(chamber, people, districts)
        chambers.append(record)

    all_zips = sorted(set().union(*(crosswalks[c["key"]][0] for c in config["chambers"])))
    return {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": generated_at,
        "region": config["region"],
        "postal": postal,
        "chambers": chambers,
        "postalCodes": {z: {c["key"]: crosswalks[c["key"]][0].get(z, []) for c in config["chambers"]}
                        for z in all_zips},
    }


def check_pack(pack: dict) -> list:
    """Problems that would break the page. An empty list means the file is safe to publish."""
    problems = []
    # The whole code has to match, as it does in the form field and in firestore.rules.
    accepts = re.compile(pack["postal"]["pattern"])
    outside = [code for code in pack["postalCodes"] if not accepts.fullmatch(code)]
    if outside:
        problems.append(f"{len(outside)} postal code(s) in the Census files do not match postal.pattern, so the "
                        f"page would call them out of region: {', '.join(outside[:12])}"
                        f"{' ...' if len(outside) > 12 else ''}. Widen the pattern to accept them.")
    for chamber in pack["chambers"]:
        key, offices = chamber["key"], chamber["offices"]
        if not offices:
            problems.append(f"{key}: no offices")
        referenced = {d for record in pack["postalCodes"].values() for d in record.get(key, [])}
        for district in sorted(referenced - set(offices), key=district_sort_key):
            problems.append(f"{key} district {district} is used by a postal code but has no office record")
        for district, office in offices.items():
            for field in ("officeUrl", "contactFormUrl"):
                if field in office and not office[field].startswith("https://"):
                    problems.append(f"{key} district {district}: {field} must start with https://")
            for holder in office.get("holders", []):
                if not holder.get("name"):
                    problems.append(f"{key} district {district}: a holder has no name")
    return problems


def report_gaps(pack: dict, crosswalks: dict) -> None:
    """Print what the source data is missing, so a stale or partial roster is visible at build time."""
    for chamber in pack["chambers"]:
        label, offices = chamber["name"], chamber["offices"]
        census_districts = crosswalks[chamber["key"]][1]

        unmatched = sorted((d for d, office in offices.items() if d not in census_districts), key=district_sort_key)
        if unmatched:
            print(f"WARNING: {label}: {len(unmatched)} district(s) have members on file but are not in the Census "
                  f"files ({', '.join(unmatched[:8])}{' ...' if len(unmatched) > 8 else ''}). No postal code will "
                  "lead to them. This usually means the two sources name districts differently.")

        short = [d for d, office in offices.items() if len(office.get("holders", [])) < office.get("seats", 1)]
        if short:
            print(f"WARNING: {label}: nobody on file for every seat in district(s) {', '.join(short)}. "
                  "Each is still listed as an office.")
        crowded = [d for d, office in offices.items() if len(office.get("holders", [])) > office.get("seats", 1)]
        if crowded:
            print(f"WARNING: {label}: more members on file than seats in district(s) {', '.join(crowded)}. "
                  "Check for a stale row, or set seatsPerDistrict.")

        people = [holder for office in offices.values() for holder in office.get("holders", [])]
        for field in ("email", "districtPhone", "capitolPhone"):
            filled = sum(1 for holder in people if holder.get(field))
            if filled < len(people):
                print(f"WARNING: {label}: {field} filled for {filled} of {len(people)} members.")


def describe_office(chamber: dict, district: str) -> str:
    office = chamber["offices"][district]
    people = office.get("holders", [])
    who = ", ".join(f"{p['name']} ({p.get('email') or 'no email'})" for p in people) or "nobody on file"
    return f"{chamber['shortName']} {district}: {who}"


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("Usage: python3 scripts/build_us_region.py regions/<code>.config.json [output.json]")
    config = read_config(sys.argv[1])
    default_out = os.path.join(ROOT_DIR, "public", "regions", f"{config['region']['code'].lower()}.json")
    out_path = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else default_out

    source = config["source"]
    holders = load_holders(source["openStatesSlug"])
    crosswalks = {chamber["key"]: parse_crosswalk(chamber["source"]["censusLayer"], source["censusFips"])
                  for chamber in config["chambers"]}

    pack = build_pack(config, holders, crosswalks, datetime.date.today().isoformat())

    problems = check_pack(pack)
    if problems:
        for problem in problems:
            print(f"ERROR: {problem}")
        sys.exit(f"Nothing written: {len(problems)} problem(s) found.")
    report_gaps(pack, crosswalks)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(pack, f, separators=(",", ":"), ensure_ascii=False)

    print(f"Wrote {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")
    for chamber in pack["chambers"]:
        offices = chamber["offices"]
        filled = sum(1 for office in offices.values() if office.get("holders"))
        print(f"{chamber['name']}: {len(offices)} offices, {filled} with a member on file")
    codes = sorted(pack["postalCodes"])
    print(f"Postal codes: {len(codes)}")
    for sample in (codes[0], codes[len(codes) // 2], codes[-1]) if codes else ():
        record = pack["postalCodes"][sample]
        found = [describe_office(chamber, d) for chamber in pack["chambers"] for d in record.get(chamber["key"], [])]
        print(f"  {sample}: {' | '.join(found)}")


if __name__ == "__main__":
    main()
