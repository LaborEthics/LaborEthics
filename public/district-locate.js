/* Pure, region-neutral client-side district matching from browser geolocation coordinates.
   Never touches the DOM or the network, so scripts/test_district_locate.mjs can verify real
   coordinates, border accuracy circles, and ZIP-mismatch guards directly in Node. */

export const BOUNDS_SCHEMA_VERSION = 1;
const METERS_PER_DEG_LAT = 111320;
const DEG_TO_RAD = Math.PI / 180;

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* Validates a *.bounds.json pack before using it. Returns a list of problems (empty = safe). */
export function checkBoundsPack(pack) {
  const problems = [];
  if (!isRecord(pack)) return ['Bounds pack is not an object.'];
  if (pack.schemaVersion !== BOUNDS_SCHEMA_VERSION) {
    return [`schemaVersion is ${JSON.stringify(pack.schemaVersion)}; expected ${BOUNDS_SCHEMA_VERSION}.`];
  }
  if (typeof pack.region !== 'string' || !/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(pack.region)) {
    problems.push('region code is missing or malformed');
  }
  if (!Number.isInteger(pack.scale) || pack.scale <= 0) {
    problems.push('scale must be a positive integer');
  }
  if (!isRecord(pack.chambers) || Object.keys(pack.chambers).length === 0) {
    problems.push('chambers is missing or empty');
  } else {
    for (const [chamberKey, districts] of Object.entries(pack.chambers)) {
      if (!isRecord(districts) || Object.keys(districts).length === 0) {
        problems.push(`chamber "${chamberKey}" has no districts`);
        continue;
      }
      for (const [id, rec] of Object.entries(districts)) {
        if (!isRecord(rec) || !Array.isArray(rec.bbox) || rec.bbox.length !== 4
          || !Array.isArray(rec.rings) || rec.rings.length === 0) {
          problems.push(`${chamberKey} "${id}" is missing bbox or rings`);
          break;
        }
      }
    }
  }
  return problems;
}

/* Even-odd ray-casting on a single delta-encoded integer ring [x0, y0, dx1, dy1, ...].
   Runs without allocating decoded point arrays. */
function pointInDeltaRing(px, py, ring) {
  const len = ring.length;
  if (len < 6) return false;

  // First pass: find closing vertex (last point) so edge (last -> first) is tested cleanly.
  let x = ring[0];
  let y = ring[1];
  let prevX = x;
  let prevY = y;
  for (let i = 2; i < len; i += 2) {
    prevX += ring[i];
    prevY += ring[i + 1];
  }

  let inside = false;
  // Edge from last vertex to first vertex, then each subsequent edge.
  let curX = ring[0];
  let curY = ring[1];
  for (let i = 0; i < len; i += 2) {
    if (i > 0) {
      prevX = curX;
      prevY = curY;
      curX += ring[i];
      curY += ring[i + 1];
    }
    const intersects = ((curY > py) !== (prevY > py))
      && (px < ((prevX - curX) * (py - curY)) / (prevY - curY) + curX);
    if (intersects) inside = !inside;
  }
  return inside;
}

/* Even-odd parity across all rings of a district automatically handles multi-polygon islands and holes. */
export function pointInDistrict(lonInt, latInt, district) {
  const [minX, minY, maxX, maxY] = district.bbox;
  if (lonInt < minX || lonInt > maxX || latInt < minY || latInt > maxY) return false;
  let inside = false;
  for (const ring of district.rings) {
    if (pointInDeltaRing(lonInt, latInt, ring)) inside = !inside;
  }
  return inside;
}

/* Shortest distance (in meters) from (lon, lat) to any segment of a district's rings. */
export function distanceToDistrictBorderMeters(lon, lat, district, scale) {
  const mPerLon = METERS_PER_DEG_LAT * Math.cos(lat * DEG_TO_RAD);
  const invScale = 1 / scale;
  let minDistSq = Infinity;

  for (const ring of district.rings) {
    const len = ring.length;
    if (len < 6) continue;

    let lastX = ring[0];
    let lastY = ring[1];
    for (let i = 2; i < len; i += 2) {
      lastX += ring[i];
      lastY += ring[i + 1];
    }

    let prevX = lastX;
    let prevY = lastY;
    let curX = ring[0];
    let curY = ring[1];

    for (let i = 0; i < len; i += 2) {
      if (i > 0) {
        prevX = curX;
        prevY = curY;
        curX += ring[i];
        curY += ring[i + 1];
      }
      const ax = (prevX * invScale - lon) * mPerLon;
      const ay = (prevY * invScale - lat) * METERS_PER_DEG_LAT;
      const bx = (curX * invScale - lon) * mPerLon;
      const by = (curY * invScale - lat) * METERS_PER_DEG_LAT;

      const dx = bx - ax;
      const dy = by - ay;
      let d2;
      if (dx === 0 && dy === 0) {
        d2 = ax * ax + ay * ay;
      } else {
        let t = -(ax * dx + ay * dy) / (dx * dx + dy * dy);
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const cx = ax + t * dx;
        const cy = ay + t * dy;
        d2 = cx * cx + cy * cy;
      }
      if (d2 < minDistSq) minDistSq = d2;
    }
  }
  return Math.sqrt(minDistSq);
}

/* Resolves legislative districts for (lat, lon) with explicit accuracy-circle and ZIP-candidate guards.
   candidateOfficesByChamber: optional { [chamberKey]: string[] } from the user's entered ZIP code. */
export function locateDistricts({
  boundsPack,
  lat,
  lon,
  accuracyMeters = 0,
  candidateOfficesByChamber = null
} = {}) {
  if (!boundsPack || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { outcome: 'invalid', chambers: {}, appliedPicks: {}, accuracyMeters: 0 };
  }

  const scale = boundsPack.scale;
  const lonInt = Math.round(lon * scale);
  const latInt = Math.round(lat * scale);
  const accuracy = Number.isFinite(accuracyMeters) && accuracyMeters > 0 ? accuracyMeters : 0;

  // Pad bbox check by accuracy radius so we can detect neighboring districts inside the accuracy circle.
  const padLatInt = Math.ceil((accuracy / METERS_PER_DEG_LAT) * scale);
  const cosLat = Math.max(0.05, Math.cos(lat * DEG_TO_RAD));
  const padLonInt = Math.ceil((accuracy / (METERS_PER_DEG_LAT * cosLat)) * scale);

  const chambers = {};
  const appliedPicks = {};

  for (const [chamberKey, districts] of Object.entries(boundsPack.chambers)) {
    let matchedId = null;
    for (const [id, district] of Object.entries(districts)) {
      if (pointInDistrict(lonInt, latInt, district)) {
        matchedId = id;
        break;
      }
    }

    if (!matchedId) {
      chambers[chamberKey] = {
        status: 'outside-region',
        districtId: null,
        edgeDistanceMeters: null,
        accuracyMeters: accuracy
      };
      continue;
    }

    const candidates = Array.isArray(candidateOfficesByChamber?.[chamberKey])
      ? candidateOfficesByChamber[chamberKey]
      : null;

    // If the user already entered a ZIP and GPS lands in a district not associated with that ZIP,
    // they are likely not at home (or on a VPN). Warn honestly instead of picking a wrong office.
    if (candidates && candidates.length > 0 && !candidates.includes(matchedId)) {
      chambers[chamberKey] = {
        status: 'outside-zip',
        districtId: matchedId,
        edgeDistanceMeters: null,
        accuracyMeters: accuracy
      };
      continue;
    }

    const matchedDistrict = districts[matchedId];
    const edgeDistance = distanceToDistrictBorderMeters(lon, lat, matchedDistrict, scale);

    // If the browser's accuracy circle crosses the matched district's edge, check whether any
    // other district in this chamber lies within the accuracy radius.
    let overlapsOther = false;
    if (accuracy > 0 && edgeDistance < accuracy) {
      const checkIds = candidates && candidates.length > 1
        ? candidates.filter((id) => id !== matchedId && districts[id])
        : Object.keys(districts).filter((id) => id !== matchedId);

      for (const otherId of checkIds) {
        const other = districts[otherId];
        const [minX, minY, maxX, maxY] = other.bbox;
        if (lonInt < minX - padLonInt || lonInt > maxX + padLonInt
          || latInt < minY - padLatInt || latInt > maxY + padLatInt) {
          continue;
        }
        if (distanceToDistrictBorderMeters(lon, lat, other, scale) < accuracy) {
          overlapsOther = true;
          break;
        }
      }
    }

    if (overlapsOther) {
      chambers[chamberKey] = {
        status: 'ambiguous-accuracy',
        districtId: matchedId,
        edgeDistanceMeters: Math.round(edgeDistance),
        accuracyMeters: Math.round(accuracy)
      };
      continue;
    }

    chambers[chamberKey] = {
      status: 'matched',
      districtId: matchedId,
      edgeDistanceMeters: Math.round(edgeDistance),
      accuracyMeters: Math.round(accuracy)
    };
    appliedPicks[chamberKey] = matchedId;
  }

  const statuses = Object.values(chambers).map((c) => c.status);
  let outcome = 'outside-region';
  if (statuses.length && statuses.every((s) => s === 'matched')) {
    outcome = 'matched';
  } else if (statuses.some((s) => s === 'matched')) {
    outcome = 'partial';
  } else if (statuses.some((s) => s === 'outside-zip')) {
    outcome = 'outside-zip';
  } else if (statuses.some((s) => s === 'ambiguous-accuracy')) {
    outcome = 'ambiguous-accuracy';
  }

  return {
    outcome,
    chambers,
    appliedPicks,
    accuracyMeters: Math.round(accuracy)
  };
}
