#!/usr/bin/env python3
"""Build a compact client-side district boundary pack: public/regions/<code>.bounds.json.

This optional companion file lets a campaign page resolve split ZIP codes locally in the user's
browser from navigator.geolocation coordinates—zero third-party APIs, zero coordinates sent over
the network. The file is lazy-loaded only if the user clicks "Use my location".

Sources:
  - 2024 US Census TIGER/Line state legislative district shapefiles (SLDU / SLDL), parsed with
    Python's standard library only (zero external packages).

Usage, from the project root:
    python3 scripts/build_us_bounds.py regions/us-ny.config.json
    python3 scripts/build_us_bounds.py regions/us-ny.config.json path/to/copy.bounds.json
"""

import datetime
import gzip
import io
import json
import math
import os
import struct
import sys
import urllib.request
import zipfile

SCHEMA_VERSION = 1
SCALE = 100000  # 1e-5 degrees (~1.1 m latitude precision)
# ~0.00018 deg (~18-20 m) keeps NYC street boundaries sharp while keeping the gzipped file tiny.
SIMPLIFY_TOLERANCE_DEG = 0.00018

TIGER_URL = "https://www2.census.gov/geo/tiger/TIGER2024/{layer_upper}/tl_2024_{fips}_{layer}.zip"
DISTRICT_FIELD = {"sldu": "SLDUST", "sldl": "SLDLST"}

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "region-bounds-builder/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def parse_dbf(data: bytes) -> list[dict[str, str]]:
    """Minimal pure-stdlib dBASE III/IV (.dbf) reader sufficient for Census TIGER tables."""
    if len(data) < 32:
        raise ValueError(f"Truncated DBF header ({len(data)} bytes)")
    num_records, header_len, record_len = struct.unpack_from("<IHH", data, 4)
    if header_len < 32 or header_len > len(data):
        raise ValueError(f"Invalid DBF header length {header_len} for {len(data)}-byte file")
    if record_len == 0 and num_records > 0:
        raise ValueError("Invalid DBF record length 0 with non-zero record count")
    fields = []
    pos = 32
    while pos < header_len and data[pos] != 0x0D:
        if pos + 32 > header_len or pos + 32 > len(data):
            raise ValueError(f"Truncated DBF field descriptor at offset {pos}")
        name = data[pos:pos + 11].split(b"\x00", 1)[0].decode("ascii", errors="ignore").strip()
        length = data[pos + 16]
        fields.append((name, length))
        pos += 32

    rows = []
    offset = header_len
    for _ in range(num_records):
        if offset + record_len > len(data):
            raise ValueError(
                f"Truncated DBF record at offset {offset} (expected {record_len} bytes, have {len(data) - offset})"
            )
        rec = data[offset:offset + record_len]
        offset += record_len
        if rec[0:1] == b"*":  # deleted record
            continue
        cursor = 1
        row = {}
        for name, length in fields:
            if cursor + length > len(rec):
                raise ValueError(f"DBF field {name!r} extends past record length {len(rec)}")
            raw = rec[cursor:cursor + length]
            cursor += length
            row[name] = raw.decode("utf-8", errors="replace").strip()
        rows.append(row)
    return rows


def parse_shp_polygons(data: bytes) -> list[list[list[tuple[float, float]]]]:
    """Minimal pure-stdlib ESRI Shapefile (.shp) reader for Polygon records (shape type 5)."""
    if len(data) < 100:
        raise ValueError(f"Truncated SHP header ({len(data)} bytes)")
    polygons = []
    pos = 100  # standard 100-byte file header
    total = len(data)
    while pos < total:
        if pos + 8 > total:
            raise ValueError(f"Truncated SHP record header at offset {pos}")
        _rec_num, content_words = struct.unpack_from(">II", data, pos)
        pos += 8
        content_bytes = content_words * 2
        end = pos + content_bytes
        if content_bytes < 4 or end > total:
            raise ValueError(f"Truncated SHP record body at offset {pos} ({content_bytes} bytes)")
        shape_type = struct.unpack_from("<I", data, pos)[0]
        if shape_type == 0:
            polygons.append([])
        elif shape_type == 5:
            if content_bytes < 44:
                raise ValueError(f"Truncated SHP polygon header at offset {pos} ({content_bytes} bytes)")
            num_parts, num_points = struct.unpack_from("<II", data, pos + 36)
            parts_end = pos + 44 + 4 * num_parts
            pts_end = parts_end + 16 * num_points
            if pts_end > end:
                raise ValueError(
                    f"SHP polygon data exceeds record boundary at offset {pos} "
                    f"(parts={num_parts}, points={num_points}, record={content_bytes} bytes)"
                )
            parts = struct.unpack_from(f"<{num_parts}I", data, pos + 44)
            raw_pts = struct.unpack_from(f"<{num_points * 2}d", data, parts_end)
            points = [(raw_pts[i], raw_pts[i + 1]) for i in range(0, len(raw_pts), 2)]
            rings = []
            for idx, start in enumerate(parts):
                stop = parts[idx + 1] if idx + 1 < num_parts else num_points
                if start > stop or stop > num_points:
                    raise ValueError(
                        f"Invalid SHP polygon part range [{start}, {stop}) for {num_points} points"
                    )
                ring = points[start:stop]
                if len(ring) >= 4:
                    rings.append(ring)
            polygons.append(rings)
        else:
            raise ValueError(f"Unsupported shapefile type {shape_type}")
        pos = end
    return polygons


def point_seg_dist_sq(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx = bx - ax
    dy = by - ay
    if dx == 0.0 and dy == 0.0:
        return (px - ax) ** 2 + (py - ay) ** 2
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    if t < 0.0:
        t = 0.0
    elif t > 1.0:
        t = 1.0
    cx = ax + t * dx
    cy = ay + t * dy
    return (px - cx) ** 2 + (py - cy) ** 2


def douglas_peucker(pts: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Iterative Douglas-Peucker polyline simplification (handles arbitrarily large rings)."""
    n = len(pts)
    if n <= 3 or tol <= 0:
        return pts
    tol_sq = tol * tol
    keep = bytearray(n)
    keep[0] = 1
    keep[n - 1] = 1
    stack = [(0, n - 1)]
    while stack:
        lo, hi = stack.pop()
        ax, ay = pts[lo]
        bx, by = pts[hi]
        max_d2 = -1.0
        far_idx = -1
        for i in range(lo + 1, hi):
            px, py = pts[i]
            d2 = point_seg_dist_sq(px, py, ax, ay, bx, by)
            if d2 > max_d2:
                max_d2 = d2
                far_idx = i
        if max_d2 > tol_sq and far_idx != -1:
            keep[far_idx] = 1
            stack.append((lo, far_idx))
            stack.append((far_idx, hi))
    return [pts[i] for i in range(n) if keep[i]]


def simplify_closed_ring(ring: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Simplify a closed ring by splitting at the farthest vertex from vertex 0 so the seam stays intact."""
    pts = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else list(ring)
    if len(pts) <= 3:
        return pts
    x0, y0 = pts[0]
    split = max(range(1, len(pts)), key=lambda i: (pts[i][0] - x0) ** 2 + (pts[i][1] - y0) ** 2)
    first_half = douglas_peucker(pts[:split + 1], tol)
    second_half = douglas_peucker(pts[split:] + [pts[0]], tol)
    merged = first_half[:-1] + second_half[:-1]
    return merged if len(merged) >= 3 else pts[:3]


def encode_ring(ring: list[tuple[float, float]]) -> tuple[list[int], list[int]] | None:
    """Quantize to SCALE integers and delta-encode [x0, y0, dx1, dy1, ...]. Returns (encoded, bbox)."""
    quant = []
    for lon, lat in ring:
        x = int(round(lon * SCALE))
        y = int(round(lat * SCALE))
        if not quant or quant[-1] != (x, y):
            quant.append((x, y))
    if len(quant) > 1 and quant[0] == quant[-1]:
        quant.pop()
    if len(quant) < 3:
        return None

    min_x = max_x = quant[0][0]
    min_y = max_y = quant[0][1]
    out = [quant[0][0], quant[0][1]]
    prev_x, prev_y = quant[0]
    for x, y in quant[1:]:
        if x < min_x:
            min_x = x
        elif x > max_x:
            max_x = x
        if y < min_y:
            min_y = y
        elif y > max_y:
            max_y = y
        out.append(x - prev_x)
        out.append(y - prev_y)
        prev_x, prev_y = x, y
    return out, [min_x, min_y, max_x, max_y]


def normalize_district_id(raw: str) -> str:
    value = (raw or "").strip()
    if not value or set(value.upper()) == {"Z"}:
        return ""
    stripped = value.lstrip("0")
    return stripped if stripped else value


def load_chamber_bounds(layer: str, fips: str) -> dict[str, dict]:
    url = TIGER_URL.format(layer_upper=layer.upper(), fips=fips, layer=layer.lower())
    print(f"Downloading {url} ...")
    raw_zip = fetch_bytes(url)
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
        names = zf.namelist()
        shp_name = next((n for n in names if n.lower().endswith(".shp")), None)
        dbf_name = next((n for n in names if n.lower().endswith(".dbf")), None)
        if not shp_name or not dbf_name:
            missing = [ext for ext, found in ((".shp", shp_name), (".dbf", dbf_name)) if not found]
            raise FileNotFoundError(
                f"{layer}: ZIP archive {url} is missing required file(s): {', '.join(missing)}"
            )
        rows = parse_dbf(zf.read(dbf_name))
        polygons = parse_shp_polygons(zf.read(shp_name))

    if len(rows) != len(polygons):
        raise ValueError(f"{layer}: DBF rows ({len(rows)}) != SHP records ({len(polygons)})")

    field = DISTRICT_FIELD[layer.lower()]
    districts: dict[str, dict] = {}
    for row, rings in zip(rows, polygons):
        district_id = normalize_district_id(row.get(field, ""))
        if not district_id:
            continue
        encoded_rings = []
        bbox = None
        for ring in rings:
            simplified = simplify_closed_ring(ring, SIMPLIFY_TOLERANCE_DEG)
            result = encode_ring(simplified)
            if not result:
                continue
            enc, rb = result
            encoded_rings.append(enc)
            if bbox is None:
                bbox = list(rb)
            else:
                bbox[0] = min(bbox[0], rb[0])
                bbox[1] = min(bbox[1], rb[1])
                bbox[2] = max(bbox[2], rb[2])
                bbox[3] = max(bbox[3], rb[3])
        if not encoded_rings or bbox is None:
            continue
        if district_id in districts:
            existing = districts[district_id]
            existing["rings"].extend(encoded_rings)
            eb = existing["bbox"]
            eb[0] = min(eb[0], bbox[0])
            eb[1] = min(eb[1], bbox[1])
            eb[2] = max(eb[2], bbox[2])
            eb[3] = max(eb[3], bbox[3])
        else:
            districts[district_id] = {"bbox": bbox, "rings": encoded_rings}
    return districts


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("Usage: python3 scripts/build_us_bounds.py regions/<code>.config.json [output.bounds.json]")
    with open(sys.argv[1], encoding="utf-8") as f:
        config = json.load(f)

    region_code = config["region"]["code"]
    fips = config["source"]["censusFips"]
    default_out = os.path.join(ROOT_DIR, "public", "regions", f"{region_code.lower()}.bounds.json")
    out_path = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else default_out

    chambers_out = {}
    for chamber in config["chambers"]:
        layer = chamber["source"]["censusLayer"]
        districts = load_chamber_bounds(layer, fips)
        chambers_out[chamber["key"]] = districts
        total_rings = sum(len(d["rings"]) for d in districts.values())
        total_pts = sum(len(r) // 2 for d in districts.values() for r in d["rings"])
        print(f"  {chamber['name']}: {len(districts)} districts, {total_rings} rings, {total_pts} points")

    # Cross-check against the shipped region pack if present.
    region_pack_path = os.path.join(ROOT_DIR, "public", "regions", f"{region_code.lower()}.json")
    if os.path.exists(region_pack_path):
        with open(region_pack_path, encoding="utf-8") as f:
            region_pack = json.load(f)
        for chamber in region_pack["chambers"]:
            expected = set(chamber["offices"].keys())
            found = set(chambers_out.get(chamber["key"], {}).keys())
            missing = sorted(expected - found)
            if missing:
                sys.exit(f"ERROR: {chamber['key']} missing polygons for offices: {', '.join(missing[:12])}")

    pack = {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": datetime.date.today().isoformat(),
        "region": region_code,
        "source": "2024 US Census TIGER/Line",
        "scale": SCALE,
        "chambers": chambers_out,
    }

    raw_json = json.dumps(pack, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    gz_size = len(gzip.compress(raw_json, compresslevel=9))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(raw_json)

    print(f"Wrote {out_path}: {len(raw_json) / 1024.0:.1f} KB raw ({gz_size / 1024.0:.1f} KB gzipped)")


if __name__ == "__main__":
    main()
