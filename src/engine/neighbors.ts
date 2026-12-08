import type {
  BuildingConfig,
  NeighborBuildingFootprint,
  SiteLocationConfig,
  SolarSeason,
} from '../types/building';
import { computeSolarState } from '../scene/solar';
import { getCompassDirectionHr, sampleSiteElevationAtLocal } from './geolocation';

/**
 * Converts a True World point [worldEastM, worldSouthM] into building-local [localX, localZ]
 * given buildingRotationDeg (clockwise rotation of building relative to True North).
 */
export function worldToLocalPoint(
  worldE: number,
  worldS: number,
  buildingRotationDeg: number,
): [number, number] {
  const rad = (buildingRotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [worldE * c + worldS * s, -worldE * s + worldS * c];
}

interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}

interface OverpassWay {
  type: 'way';
  id: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: Array<OverpassNode | OverpassWay | { type: string }>;
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

function estimateBuildingHeightM(tags: Record<string, string> | undefined, idSeed: number): number {
  if (tags?.height) {
    const parsed = parseFloat(tags.height.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(parsed) && parsed >= 2.2 && parsed <= 60) {
      return Number(parsed.toFixed(1));
    }
  }
  if (tags?.['building:levels']) {
    const lvls = parseFloat(tags['building:levels']);
    if (Number.isFinite(lvls) && lvls >= 1 && lvls <= 18) {
      return Number((lvls * 3.05 + 1.1).toFixed(1));
    }
  }

  const kind = tags?.building ?? 'yes';
  const hash = (Math.abs(idSeed) % 100) / 100;
  if (kind === 'apartments' || kind === 'residential') {
    return Number((9.2 + hash * 4.2).toFixed(1));
  }
  if (kind === 'garage' || kind === 'shed' || kind === 'outbuilding' || kind === 'hut') {
    return Number((2.8 + hash * 1.1).toFixed(1));
  }
  if (kind === 'commercial' || kind === 'retail' || kind === 'industrial') {
    return Number((6.5 + hash * 3.0).toFixed(1));
  }
  // Typical Dalmatian/Zadar 2-story family house / villa (6.6m .. 9.6m)
  return Number((6.6 + hash * 3.0).toFixed(1));
}

/**
 * Generates a realistic Dalmatian neighborhood fallback context if OSM Overpass is offline
 * or the clicked coordinate is an unmapped greenfield plot.
 */
export function buildZadarUrbanContextFallback(
  lat: number,
  lng: number,
  parcelHalfClearM = 14,
): NeighborBuildingFootprint[] {
  const seed = Math.round(Math.abs(lat * 10000 + lng * 10000));
  const pseudo = (n: number) => {
    const x = Math.sin(seed * 0.13 + n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  const slots: Array<[number, number, number, number, number]> = [
    [-parcelHalfClearM - 12, -4, 11.5, 9.0, 7.6],
    [parcelHalfClearM + 13, -3, 12.0, 9.5, 8.4],
    [-parcelHalfClearM - 10, parcelHalfClearM + 12, 10.5, 8.8, 7.2],
    [parcelHalfClearM + 11, parcelHalfClearM + 14, 13.0, 9.5, 9.4],
    [0, parcelHalfClearM + 18, 12.5, 9.0, 7.8],
    [-parcelHalfClearM - 14, -parcelHalfClearM - 13, 11.0, 8.5, 8.2],
    [parcelHalfClearM + 14, -parcelHalfClearM - 14, 13.5, 10.0, 9.8],
    [2, -parcelHalfClearM - 16, 11.0, 8.8, 7.5],
    [-parcelHalfClearM - 30, 12, 13.0, 9.5, 8.8],
    [parcelHalfClearM + 30, 10, 14.0, 10.5, 10.2],
    [-18, parcelHalfClearM + 32, 12.0, 9.0, 7.4],
    [22, parcelHalfClearM + 34, 11.5, 8.5, 8.0],
  ];

  return slots.map(([cx, cz, w, d, baseH], idx) => {
    const rot = (pseudo(idx + 1) - 0.5) * 0.45;
    const jx = (pseudo(idx + 20) - 0.5) * 4;
    const jz = (pseudo(idx + 40) - 0.5) * 4;
    const x0 = cx + jx;
    const z0 = cz + jz;
    const hw = w / 2;
    const hd = d / 2;
    const corners: [number, number][] = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([px, pz]) => [
      Number((x0 + px * Math.cos(rot) - pz * Math.sin(rot)).toFixed(2)),
      Number((z0 + px * Math.sin(rot) + pz * Math.cos(rot)).toFixed(2)),
    ]);

    const dist = Math.hypot(x0, z0);
    const bearingDeg = Math.round(((Math.atan2(x0, -z0) * 180) / Math.PI + 360) % 360);
    return {
      id: `fallback-${idx}`,
      footprintWorldM: corners,
      heightM: Number((baseH + (pseudo(idx + 60) - 0.4) * 2.2).toFixed(1)),
      distanceM: Math.round(dist),
      bearingDeg,
      roofHint: idx % 3 === 0 ? 'flat' : 'pitched',
      label: idx % 4 === 0 ? 'Susjedna vila' : 'Susjedni objekt',
    };
  });
}

/**
 * Fetches REAL surrounding building footprints & heights from OpenStreetMap Overpass API
 * around (lat, lng) within `radiusM` meters, excluding any footprint sitting directly on top of the active site.
 */
export async function fetchOsmNeighborBuildings(
  lat: number,
  lng: number,
  radiusM = 110,
  excludeCenterRadiusM = 8.5,
): Promise<{
  buildings: NeighborBuildingFootprint[];
  source: 'osm-overpass' | 'zadar-urban-fallback';
}> {
  const query = `[out:json][timeout:8];(way["building"](around:${radiusM},${lat.toFixed(6)},${lng.toFixed(6)}););out body;>;out skel qt;`;

  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 7000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const elements = json.elements ?? [];

      const nodeMap = new Map<number, { lat: number; lon: number }>();
      const ways: OverpassWay[] = [];
      for (const el of elements) {
        if (el.type === 'node') {
          const n = el as OverpassNode;
          nodeMap.set(n.id, { lat: n.lat, lon: n.lon });
        } else if (el.type === 'way') {
          ways.push(el as OverpassWay);
        }
      }

      const buildings: NeighborBuildingFootprint[] = [];
      for (const w of ways) {
        if (!w.nodes || w.nodes.length < 4) continue;
        const pts: [number, number][] = [];
        for (let i = 0; i < w.nodes.length - 1; i++) {
          const nd = nodeMap.get(w.nodes[i]);
          if (!nd) continue;
          const worldE = Number(((nd.lon - lng) * mPerDegLng).toFixed(2));
          const worldS = Number((-(nd.lat - lat) * mPerDegLat).toFixed(2));
          pts.push([worldE, worldS]);
        }
        if (pts.length < 3) continue;

        // Compute centroid & distance from site center
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const dist = Math.hypot(cx, cz);

        // Exclude building standing right on the user's own plot center
        if (dist < excludeCenterRadiusM) continue;

        // Exclude giant distant hulls or tiny sheds (< 2.5m span)
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [px, pz] of pts) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        const span = Math.max(maxX - minX, maxZ - minZ);
        if (span < 2.8 || span > 75) continue;

        const bearingDeg = Math.round(((Math.atan2(cx, -cz) * 180) / Math.PI + 360) % 360);
        const heightM = estimateBuildingHeightM(w.tags, w.id);
        const roofShapeTag = w.tags?.['roof:shape'];
        const roofHint: 'flat' | 'pitched' =
          roofShapeTag === 'flat' || heightM >= 11 ? 'flat' : 'pitched';

        buildings.push({
          id: `osm-${w.id}`,
          footprintWorldM: pts,
          heightM,
          distanceM: Math.round(dist),
          bearingDeg,
          roofHint,
          label: w.tags?.name || w.tags?.['addr:housenumber'] ? `k.br. ${w.tags?.['addr:housenumber'] ?? w.tags?.name}` : undefined,
        });
      }

      if (buildings.length > 0) {
        buildings.sort((a, b) => a.distanceM - b.distanceM);
        return {
          buildings: buildings.slice(0, 56),
          source: 'osm-overpass',
        };
      }
      // Valid empty OSM area (greenfield outside village) -> return fallback so user still sees context
      break;
    } catch {
      // Try next mirror
    }
  }

  return {
    buildings: buildZadarUrbanContextFallback(lat, lng),
    source: 'zadar-urban-fallback',
  };
}

/** 2D ray-segment intersection distance t >= 0 from origin (0,0) along unit dir (dx, dz) */
function raySegmentHitDist(
  dx: number,
  dz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number | null {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const denom = dx * vz - dz * vx;
  if (Math.abs(denom) < 1e-6) return null;
  const t = (x1 * vz - z1 * vx) / denom;
  const u = (x1 * dz - z1 * dx) / denom;
  if (t > 1.0 && u >= 0 && u <= 1) return t;
  return null;
}

export interface FloorSeaViewResult {
  floorIndex: number; // 0 = Prizemlje, ... or config.floors for roof terrace
  floorLabel: string;
  isRoofTerrace?: boolean;
  eyeHeightAboveGroundM: number;
  eyeElevationSeaM: number;
  openSeaViewPct: number; // 0..100%
  status: 'panoramic' | 'partial' | 'blocked';
  blockingNeighborIds: string[];
  summaryNote: string;
}

/**
 * Performs 3D angular raycasting across a ±30° horizontal sea-view corridor toward the Adriatic Sea
 * for every floor of the user's building against real neighbor heights & DEM terrain elevations!
 */
export function analyzeSeaViewByFloor(
  config: BuildingConfig,
  site: SiteLocationConfig,
): FloorSeaViewResult[] {
  const neighbors = site.neighborBuildings ?? [];
  const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
  const seaDistM = Math.max(120, site.distanceToSeaKm * 1000);

  // Sample 13 rays across ±30° centered on seaBearingDeg
  const rayOffsetsDeg = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];

  const floorsToEvaluate: Array<{ idx: number; label: string; eyeH: number; isRoof?: boolean }> =
    Array.from({ length: config.floors }, (_, i) => ({
      idx: i,
      label: i === 0 ? 'Prizemlje' : `${i}. kat`,
      eyeH: Number((i * storyStep + 1.65).toFixed(1)),
    }));

  if (config.roofShape === 'flat') {
    floorsToEvaluate.push({
      idx: config.floors,
      label: 'Krovna terasa',
      eyeH: Number((config.floors * storyStep + 1.95).toFixed(1)),
      isRoof: true,
    });
  }

  return floorsToEvaluate.map((fl) => {
    const eyeElevSeaM = Number((site.elevationM + fl.eyeH).toFixed(1));
    // Sightline angle down toward Adriatic horizon (0 m n.v. at distance seaDistM)
    const seaHorizonAngle = Math.atan2(0 - eyeElevSeaM, seaDistM);

    let clearRays = 0;
    const blockingSet = new Set<string>();
    let closestBlocker: { dist: number; height: number; bearing: number } | null = null;

    for (const offDeg of rayOffsetsDeg) {
      const azRad = (((site.seaBearingDeg + offDeg) % 360) * Math.PI) / 180;
      const dx = Math.sin(azRad);
      const dz = -Math.cos(azRad);

      let rayBlocked = false;
      for (const nb of neighbors) {
        const pts = nb.footprintWorldM;
        let minHitT = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const [x1, z1] = pts[i];
          const [x2, z2] = pts[(i + 1) % pts.length];
          const hitT = raySegmentHitDist(dx, dz, x1, z1, x2, z2);
          if (hitT !== null && hitT < minHitT) {
            minHitT = hitT;
          }
        }
        if (minHitT < Infinity) {
          // Sample neighbor terrain elevation relative to site center
          const hitWorldE = dx * minHitT;
          const hitWorldS = dz * minHitT;
          const [lx, lz] = worldToLocalPoint(hitWorldE, hitWorldS, site.buildingRotationDeg);
          const nbTerrainOffset = sampleSiteElevationAtLocal(lx, lz, site);
          const nbRoofSeaElev = site.elevationM + nbTerrainOffset + nb.heightM;
          const obsAngle = Math.atan2(nbRoofSeaElev - eyeElevSeaM, minHitT);

          if (obsAngle > seaHorizonAngle + 0.004) {
            rayBlocked = true;
            blockingSet.add(nb.id);
            if (!closestBlocker || minHitT < closestBlocker.dist) {
              closestBlocker = { dist: Math.round(minHitT), height: nb.heightM, bearing: nb.bearingDeg };
            }
          }
        }
      }

      if (!rayBlocked) clearRays++;
    }

    const openSeaViewPct =
      site.distanceToSeaKm > 7.5
        ? 0
        : Math.round((clearRays / rayOffsetsDeg.length) * 100);

    const status: 'panoramic' | 'partial' | 'blocked' =
      openSeaViewPct >= 75 ? 'panoramic' : openSeaViewPct >= 35 ? 'partial' : 'blocked';

    let summaryNote = '';
    if (site.distanceToSeaKm > 7.5) {
      summaryNote = `Zaleđe (${site.distanceToSeaKm} km od obale) — nema izravnog pogleda na more.`;
    } else if (status === 'panoramic') {
      summaryNote = `Otvoren panoramski pogled na more (${getCompassDirectionHr(site.seaBearingDeg)}) bez zaklanjanja.`;
    } else if (closestBlocker) {
      summaryNote = `Susjed (${closestBlocker.height} m, na ${closestBlocker.dist} m ${getCompassDirectionHr(closestBlocker.bearing)}) zaklanja ${100 - openSeaViewPct}% vizure.`;
    } else {
      summaryNote = `Djelomičan pogled na more (${openSeaViewPct}% otvoreno).`;
    }

    return {
      floorIndex: fl.idx,
      floorLabel: fl.label,
      isRoofTerrace: fl.isRoof,
      eyeHeightAboveGroundM: fl.eyeH,
      eyeElevationSeaM: eyeElevSeaM,
      openSeaViewPct,
      status,
      blockingNeighborIds: Array.from(blockingSet),
      summaryNote,
    };
  });
}

export interface HourlyShadowSlot {
  hour: number;
  label: string;
  sunElevationDeg: number;
  shadedByNeighbor: boolean;
  blockerNote?: string;
}

export interface NeighborShadowReport {
  season: SolarSeason;
  slots: HourlyShadowSlot[];
  sunlitHoursCount: number;
  shadedHoursCount: number;
  summaryNote: string;
}

/**
 * Evaluates whether surrounding OSM buildings cast shadows onto the user's terrace & pool
 * across daylight hours (08:00..19:00) in Summer or Winter!
 */
export function analyzeNeighborShadows(
  config: BuildingConfig,
  site: SiteLocationConfig,
  season: SolarSeason,
): NeighborShadowReport {
  const neighbors = site.neighborBuildings ?? [];
  // Target point: South terrace / pool center in building-local space -> convert to True World
  const targetLocalZ = config.lengthM / 2 + (config.hasPool ? 4.5 : 2.0);
  const rotRad = (site.buildingRotationDeg * Math.PI) / 180;
  const targetWorldE = -targetLocalZ * Math.sin(rotRad);
  const targetWorldS = targetLocalZ * Math.cos(rotRad);

  const testHours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const slots: HourlyShadowSlot[] = [];

  for (const hour of testHours) {
    const sol = computeSolarState(hour, season, config.climateZone, 36, site);
    if (sol.elevationDeg <= 2.5) {
      slots.push({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        sunElevationDeg: sol.elevationDeg,
        shadedByNeighbor: false,
      });
      continue;
    }

    // Ray from terrace/pool toward the sun in True World (East+, South+)
    const sunAzRad = (sol.azimuthCompassDeg * Math.PI) / 180;
    const dx = Math.sin(sunAzRad);
    const dz = -Math.cos(sunAzRad);
    const tanSunAlt = Math.tan((sol.elevationDeg * Math.PI) / 180);

    let shaded = false;
    let blockerNote: string | undefined;

    for (const nb of neighbors) {
      const pts = nb.footprintWorldM;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        const hitT = raySegmentHitDist(
          dx,
          dz,
          x1 - targetWorldE,
          z1 - targetWorldS,
          x2 - targetWorldE,
          z2 - targetWorldS,
        );
        if (hitT !== null) {
          const hitWorldE = targetWorldE + dx * hitT;
          const hitWorldS = targetWorldS + dz * hitT;
          const [lx, lz] = worldToLocalPoint(hitWorldE, hitWorldS, site.buildingRotationDeg);
          const nbTerrOff = sampleSiteElevationAtLocal(lx, lz, site);
          const effH = nb.heightM + nbTerrOff;
          if (effH > hitT * tanSunAlt) {
            shaded = true;
            blockerNote = `Susjed (${nb.heightM} m, ${Math.round(hitT)} m ${getCompassDirectionHr(sol.azimuthCompassDeg)})`;
            break;
          }
        }
      }
      if (shaded) break;
    }

    slots.push({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      sunElevationDeg: sol.elevationDeg,
      shadedByNeighbor: shaded,
      blockerNote,
    });
  }

  const daylightSlots = slots.filter((s) => s.sunElevationDeg > 2.5);
  const shadedSlots = daylightSlots.filter((s) => s.shadedByNeighbor);
  const sunlitHoursCount = daylightSlots.length - shadedSlots.length;
  const shadedHoursCount = shadedSlots.length;

  let summaryNote = '';
  if (shadedHoursCount === 0) {
    summaryNote = `Terasa i bazen su potpuno bez sjene susjednih zgrada (${sunlitHoursCount} h sunca).`;
  } else {
    const shadedLabels = shadedSlots.map((s) => s.label).join(', ');
    summaryNote = `Susjedne zgrade bacaju sjenu na terasu/bazen u: ${shadedLabels} (${sunlitHoursCount} h čistog sunca).`;
  }

  return {
    season,
    slots,
    sunlitHoursCount,
    shadedHoursCount,
    summaryNote,
  };
}
