import type {
  BuildingConfig,
  SiteElevationGrid,
  SiteLocationConfig,
  ZadarZoneId,
} from '../types/building';

export interface ZadarSitePreset {
  id: string;
  name: string;
  subtitle: string;
  cadastralMunicipality: string;
  parcelNumber: string;
  lat: number;
  lng: number;
  defaultParcelW: number;
  defaultParcelD: number;
  defaultRotationDeg: number; // +Z main facade faces (180 + rot) % 360
  fallbackElevationM: number;
  fallbackSlopeDeg: number;
  fallbackAspectDeg: number;
  zone: ZadarZoneId;
}

export const ZADAR_SITE_PRESETS: ZadarSitePreset[] = [
  {
    id: 'diklo',
    name: 'Zadar — Diklo',
    subtitle: 'I. zona · Blaga padina s pogledom na Zadarski kanal i Ugljan',
    cadastralMunicipality: 'k.o. Diklo',
    parcelNumber: '1248/3',
    lat: 44.1422,
    lng: 15.2072,
    defaultParcelW: 24,
    defaultParcelD: 28,
    defaultRotationDeg: 42, // +Z faces 222° SW (towards sea & sunset!)
    fallbackElevationM: 22,
    fallbackSlopeDeg: 7.5,
    fallbackAspectDeg: 225,
    zone: 'zadar_1',
  },
  {
    id: 'puntamika',
    name: 'Zadar — Puntamika / Borik',
    subtitle: 'I. zona · Ravni obalni teren uz more i marinu',
    cadastralMunicipality: 'k.o. Zadar',
    parcelNumber: '4012/7',
    lat: 44.1312,
    lng: 15.2116,
    defaultParcelW: 22,
    defaultParcelD: 26,
    defaultRotationDeg: 35,
    fallbackElevationM: 8,
    fallbackSlopeDeg: 2.5,
    fallbackAspectDeg: 230,
    zone: 'zadar_1',
  },
  {
    id: 'bili_brig',
    name: 'Zadar — Bili Brig / Vidikovac',
    subtitle: 'II. zona · Uzvisina s panoramskim pogledom na grad i otoke',
    cadastralMunicipality: 'k.o. Zadar',
    parcelNumber: '6185/12',
    lat: 44.1296,
    lng: 15.2498,
    defaultParcelW: 22,
    defaultParcelD: 26,
    defaultRotationDeg: 45,
    fallbackElevationM: 54,
    fallbackSlopeDeg: 9.2,
    fallbackAspectDeg: 228,
    zone: 'zadar_2',
  },
  {
    id: 'kozino',
    name: 'Zadar — Kožino',
    subtitle: 'III. zona · Mediteranska padina za vile s bazenom',
    cadastralMunicipality: 'k.o. Kožino',
    parcelNumber: '842/5',
    lat: 44.1618,
    lng: 15.1886,
    defaultParcelW: 25,
    defaultParcelD: 30,
    defaultRotationDeg: 48,
    fallbackElevationM: 29,
    fallbackSlopeDeg: 8.4,
    fallbackAspectDeg: 232,
    zone: 'zadar_3',
  },
  {
    id: 'bibinje',
    name: 'Bibinje — Padina iznad magistrale',
    subtitle: 'Županija · Krševiti teren s otvorenim pogledom na Pašman',
    cadastralMunicipality: 'k.o. Bibinje',
    parcelNumber: '2310/4',
    lat: 44.0764,
    lng: 15.2882,
    defaultParcelW: 24,
    defaultParcelD: 28,
    defaultRotationDeg: 38,
    fallbackElevationM: 34,
    fallbackSlopeDeg: 10.5,
    fallbackAspectDeg: 218,
    zone: 'zadar_county',
  },
  {
    id: 'sukosan',
    name: 'Sukošan — Zlatna luka',
    subtitle: 'Županija · Blagi obalni nagib uz marinu Dalmacija',
    cadastralMunicipality: 'k.o. Sukošan',
    parcelNumber: '1755/9',
    lat: 44.0486,
    lng: 15.3112,
    defaultParcelW: 24,
    defaultParcelD: 26,
    defaultRotationDeg: 30,
    fallbackElevationM: 14,
    fallbackSlopeDeg: 4.2,
    fallbackAspectDeg: 215,
    zone: 'zadar_county',
  },
  {
    id: 'nin',
    name: 'Nin — Ždrijac / Ninska laguna',
    subtitle: 'Županija · Ravna parcela s pogledom na Velebit i lagunu',
    cadastralMunicipality: 'k.o. Nin',
    parcelNumber: '912/2',
    lat: 44.2442,
    lng: 15.1795,
    defaultParcelW: 24,
    defaultParcelD: 28,
    defaultRotationDeg: 15,
    fallbackElevationM: 5,
    fallbackSlopeDeg: 1.5,
    fallbackAspectDeg: 310,
    zone: 'zadar_county',
  },
  {
    id: 'privlaka',
    name: 'Privlaka — Sabunike',
    subtitle: 'Županija · Pješčana obala, apartmanske kuće i vile',
    cadastralMunicipality: 'k.o. Privlaka',
    parcelNumber: '3104/6',
    lat: 44.2648,
    lng: 15.1258,
    defaultParcelW: 22,
    defaultParcelD: 26,
    defaultRotationDeg: 55,
    fallbackElevationM: 9,
    fallbackSlopeDeg: 2.8,
    fallbackAspectDeg: 245,
    zone: 'zadar_county',
  },
  {
    id: 'crno',
    name: 'Zadar — Crno (Poslovna / stambena zona)',
    subtitle: 'III. zona · Ravni krški plato idealan za obiteljske kuće i hale',
    cadastralMunicipality: 'k.o. Crno',
    parcelNumber: '519/11',
    lat: 44.1228,
    lng: 15.2845,
    defaultParcelW: 30,
    defaultParcelD: 34,
    defaultRotationDeg: 0,
    fallbackElevationM: 68,
    fallbackSlopeDeg: 3.1,
    fallbackAspectDeg: 205,
    zone: 'zadar_3',
  },
  {
    id: 'biograd',
    name: 'Biograd na Moru — Kumenat',
    subtitle: 'Županija · Pogled na Pašmanski kanal i Kornate',
    cadastralMunicipality: 'k.o. Biograd',
    parcelNumber: '2844/3',
    lat: 43.9362,
    lng: 15.4525,
    defaultParcelW: 24,
    defaultParcelD: 28,
    defaultRotationDeg: 40,
    fallbackElevationM: 19,
    fallbackSlopeDeg: 5.8,
    fallbackAspectDeg: 220,
    zone: 'zadar_county',
  },
];

/**
 * Representative Adriatic coastline points along Zadarska županija
 * (Vir / Privlaka -> Nin -> Petrčane -> Kožino -> Diklo -> Puntamika -> Poluotok -> Bibinje -> Sukošan -> Sv. Filip i Jakov -> Biograd -> Pakoštane)
 */
const ZADAR_COASTLINE_POINTS: [number, number][] = [
  [44.302, 15.075], // Vir
  [44.273, 15.112], // Privlaka W
  [44.259, 15.148], // Sabunike
  [44.248, 15.178], // Nin Ždrijac
  [44.209, 15.146], // Zaton
  [44.184, 15.161], // Petrčane
  [44.160, 15.178], // Kožino obala
  [44.142, 15.199], // Diklo obala
  [44.129, 15.206], // Puntamika
  [44.118, 15.222], // Zadar Poluotok
  [44.104, 15.239], // Kolovare / Arbanasi
  [44.086, 15.258], // Gaženica
  [44.070, 15.278], // Bibinje obala
  [44.047, 15.303], // Sukošan obala
  [44.012, 15.355], // Turanj
  [43.963, 15.419], // Sv. Filip i Jakov
  [43.937, 15.442], // Biograd na Moru
  [43.908, 15.505], // Pakoštane
];

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function compassBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLon = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function computeSeaMetrics(
  lat: number,
  lng: number,
  elevationM: number,
): { seaBearingDeg: number; distanceToSeaKm: number; hasSeaView: boolean } {
  let minKm = Infinity;
  let bestPt: [number, number] = ZADAR_COASTLINE_POINTS[6];

  for (const pt of ZADAR_COASTLINE_POINTS) {
    const d = haversineKm(lat, lng, pt[0], pt[1]);
    if (d < minKm) {
      minKm = d;
      bestPt = pt;
    }
  }

  // If the coordinate is essentially on the shoreline, point SW (225°) towards Zadar Channel
  const seaBearingDeg =
    minKm < 0.08 ? 225 : Math.round(compassBearingDeg(lat, lng, bestPt[0], bestPt[1]));
  const distanceToSeaKm = Number(minKm.toFixed(2));
  const hasSeaView = distanceToSeaKm <= 1.2 || (distanceToSeaKm <= 4.5 && elevationM >= 18);

  return { seaBearingDeg, distanceToSeaKm, hasSeaView };
}

/**
 * Auto-detects Zadar County municipal contribution zone from WGS84 coordinates.
 */
export function detectZadarZone(lat: number, lng: number): {
  zone: ZadarZoneId;
  municipality: string;
} {
  // Center of Zadar Poluotok
  const distPoluotok = haversineKm(lat, lng, 44.1194, 15.2314);
  const sea = computeSeaMetrics(lat, lng, 10);

  // Within City of Zadar boundaries (~8 km radius, inland to Crno/Bokanjac/Kožino)
  if (lat >= 44.085 && lat <= 44.195 && lng >= 15.14 && lng <= 15.305) {
    if (distPoluotok <= 3.6 && sea.distanceToSeaKm <= 1.1) {
      return {
        zone: 'zadar_1',
        municipality: lat > 44.136 ? 'k.o. Diklo' : 'k.o. Zadar',
      };
    }
    if (distPoluotok <= 4.8) {
      return { zone: 'zadar_2', municipality: 'k.o. Zadar' };
    }
    if (lat > 44.15) return { zone: 'zadar_3', municipality: 'k.o. Kožino' };
    if (lng > 15.265) return { zone: 'zadar_3', municipality: 'k.o. Crno' };
    return { zone: 'zadar_3', municipality: 'k.o. Bokanjac' };
  }

  // Surrounding Zadar County municipalities
  if (lat > 44.22 && lng < 15.16) return { zone: 'zadar_county', municipality: 'k.o. Privlaka' };
  if (lat > 44.22) return { zone: 'zadar_county', municipality: 'k.o. Nin' };
  if (lat < 44.085 && lat >= 44.058) return { zone: 'zadar_county', municipality: 'k.o. Bibinje' };
  if (lat < 44.058 && lat >= 44.015) return { zone: 'zadar_county', municipality: 'k.o. Sukošan' };
  if (lat < 43.96) return { zone: 'zadar_county', municipality: 'k.o. Biograd' };
  return { zone: 'zadar_county', municipality: 'k.o. Zadarska županija' };
}

export function getCompassDirectionHr(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  const labels = ['S', 'SI', 'I', 'JI', 'J', 'JZ', 'Z', 'SZ'];
  return labels[Math.round(norm / 45) % 8];
}

export function getCompassFullHr(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  const labels = [
    'Sjever (S)',
    'Sjeveroistok (SI)',
    'Istok (I)',
    'Jugoistok (JI)',
    'Jug (J)',
    'Jugozapad (JZ)',
    'Zapad (Z)',
    'Sjeverozapad (SZ)',
  ];
  return labels[Math.round(norm / 45) % 8];
}

/**
 * Generates a realistic fallback 5x5 elevation grid (Zadar coastal slope towards sea)
 * if Open-Meteo Elevation API is offline or unreachable.
 */
export function buildFallbackElevationGrid(
  slopeDeg: number,
  aspectDeg: number,
  halfSpanM = 24,
): SiteElevationGrid {
  const size = 5;
  const offsetsM: number[] = [];
  const radSlope = (Math.min(28, Math.max(0, slopeDeg)) * Math.PI) / 180;
  const aspectRad = (aspectDeg * Math.PI) / 180;
  // Unit vector pointing DOWNHILL in (East +X, South +Z) world coordinates
  const downE = Math.sin(aspectRad);
  const downS = -Math.cos(aspectRad);
  const tanS = Math.tan(radSlope);

  for (let row = 0; row < size; row++) {
    const worldS = -halfSpanM + (row / (size - 1)) * (2 * halfSpanM);
    for (let col = 0; col < size; col++) {
      const worldE = -halfSpanM + (col / (size - 1)) * (2 * halfSpanM);
      // Downhill direction lowers elevation; add subtle natural karst undulation
      const proj = worldE * downE + worldS * downS;
      const micro =
        Math.sin(worldE * 0.14) * Math.cos(worldS * 0.13) * Math.min(0.45, tanS * 2.2);
      offsetsM.push(Number((-proj * tanS + micro).toFixed(2)));
    }
  }
  // Re-zero center cell
  const center = offsetsM[Math.floor((size * size) / 2)];
  return {
    size,
    halfSpanM,
    offsetsM: offsetsM.map((v) => Number((v - center).toFixed(2))),
    source: 'zadar-topography-model',
  };
}

/**
 * Fetches a real 5x5 Digital Elevation Model (DEM) grid around (lat, lng)
 * using the free keyless Open-Meteo Elevation API (Copernicus DEM 90m/30m).
 * Computes exact center elevation, least-squares slope angle, and downhill aspect azimuth.
 */
export async function fetchRealTerrainAtCoordinate(
  lat: number,
  lng: number,
  fallbackElevationM = 18,
  fallbackSlopeDeg = 5.5,
  fallbackAspectDeg = 225,
): Promise<{
  elevationM: number;
  realSlopeDeg: number;
  slopeAspectDeg: number;
  elevationGrid: SiteElevationGrid;
}> {
  const size = 5;
  const halfSpanM = 24;
  // Convert meters to degrees latitude/longitude at this latitude
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);

  // Sample slightly wider (50m half-span for DEM resolution, mapped to 24m local terrain)
  const sampleHalfSpanM = 48;
  const lats: string[] = [];
  const lngs: string[] = [];
  const coordsMeta: { worldE: number; worldS: number }[] = [];

  for (let row = 0; row < size; row++) {
    // row 0 = North (-sampleHalfSpanM South), row 4 = South (+sampleHalfSpanM)
    const worldS = -sampleHalfSpanM + (row / (size - 1)) * (2 * sampleHalfSpanM);
    const pLat = lat - worldS / mPerDegLat;
    for (let col = 0; col < size; col++) {
      // col 0 = West (-sampleHalfSpanM East), col 4 = East (+sampleHalfSpanM)
      const worldE = -sampleHalfSpanM + (col / (size - 1)) * (2 * sampleHalfSpanM);
      const pLng = lng + worldE / mPerDegLng;
      lats.push(pLat.toFixed(6));
      lngs.push(pLng.toFixed(6));
      coordsMeta.push({ worldE, worldS });
    }
  }

  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5500);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lngs.join(',')}`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timeout);

    if (!res.ok) throw new Error(`DEM HTTP ${res.status}`);
    const data = (await res.json()) as { elevation?: number[] };
    const elevs = data.elevation;
    if (!Array.isArray(elevs) || elevs.length !== size * size) {
      throw new Error('Invalid DEM response');
    }

    const centerIdx = Math.floor((size * size) / 2);
    const centerElev = elevs[centerIdx];

    // Least-squares plane fit: h(E, S) = a*E + b*S + c
    let sumEE = 0;
    let sumSS = 0;
    let sumEH = 0;
    let sumSH = 0;
    for (let i = 0; i < elevs.length; i++) {
      const e = coordsMeta[i].worldE;
      const s = coordsMeta[i].worldS;
      const h = elevs[i] - centerElev;
      sumEE += e * e;
      sumSS += s * s;
      sumEH += e * h;
      sumSH += s * h;
    }
    const dh_dE = sumEH / Math.max(1, sumEE);
    const dh_dS = sumSH / Math.max(1, sumSS);

    const gradMag = Math.hypot(dh_dE, dh_dS);
    const realSlopeDeg = Number(Math.min(28, (Math.atan(gradMag) * 180) / Math.PI).toFixed(1));

    // Downhill direction vector is (-dh_dE, -dh_dS) in (East, South)
    // Compass azimuth: North is (0, -1), East is (1, 0), South is (0, 1), West is (-1, 0)
    // az = atan2(downE, -downS)
    const downE = -dh_dE;
    const downS = -dh_dS;
    const slopeAspectDeg =
      gradMag < 0.004
        ? fallbackAspectDeg
        : Math.round(((Math.atan2(downE, -downS) * 180) / Math.PI + 360) % 360);

    // Scale offsets proportionally from sampleHalfSpanM (48m) to terrain halfSpanM (24m)
    const scaleRatio = halfSpanM / sampleHalfSpanM;
    const offsetsM = elevs.map((el) => Number(((el - centerElev) * scaleRatio).toFixed(2)));

    return {
      elevationM: Math.max(0, Math.round(centerElev)),
      realSlopeDeg,
      slopeAspectDeg,
      elevationGrid: {
        size,
        halfSpanM,
        offsetsM,
        source: 'open-meteo-dem',
      },
    };
  } catch {
    // Graceful fallback using realistic Zadar County topography model
    const sea = computeSeaMetrics(lat, lng, fallbackElevationM);
    const aspect = fallbackAspectDeg ?? sea.seaBearingDeg;
    return {
      elevationM: fallbackElevationM,
      realSlopeDeg: fallbackSlopeDeg,
      slopeAspectDeg: aspect,
      elevationGrid: buildFallbackElevationGrid(fallbackSlopeDeg, aspect, halfSpanM),
    };
  }
}

/**
 * Bilinearly samples the real 5x5 DEM elevation grid at a building-local (x, z) point,
 * properly transforming local coordinates into True East/South world coordinates using buildingRotationDeg.
 */
export function sampleSiteElevationAtLocal(
  localX: number,
  localZ: number,
  site: SiteLocationConfig,
): number {
  const grid = site.elevationGrid;
  const rotRad = (site.buildingRotationDeg * Math.PI) / 180;
  // Building-local (x, z) -> True World (East +, South +)
  const worldE = localX * Math.cos(rotRad) - localZ * Math.sin(rotRad);
  const worldS = localX * Math.sin(rotRad) + localZ * Math.cos(rotRad);

  if (!grid || grid.offsetsM.length !== grid.size * grid.size) {
    // Analytic tilted plane using realSlopeDeg and slopeAspectDeg
    const rad = (site.realSlopeDeg * Math.PI) / 180;
    const aspRad = (site.slopeAspectDeg * Math.PI) / 180;
    const downE = Math.sin(aspRad);
    const downS = -Math.cos(aspRad);
    return -(worldE * downE + worldS * downS) * Math.tan(rad);
  }

  const { size, halfSpanM, offsetsM } = grid;
  const uRaw = ((worldE + halfSpanM) / (2 * halfSpanM)) * (size - 1);
  const vRaw = ((worldS + halfSpanM) / (2 * halfSpanM)) * (size - 1);

  const u = Math.max(0, Math.min(size - 1.0001, uRaw));
  const v = Math.max(0, Math.min(size - 1.0001, vRaw));

  const c0 = Math.floor(u);
  const r0 = Math.floor(v);
  const c1 = Math.min(size - 1, c0 + 1);
  const r1 = Math.min(size - 1, r0 + 1);

  const tx = u - c0;
  const ty = v - r0;

  const h00 = offsetsM[r0 * size + c0];
  const h10 = offsetsM[r0 * size + c1];
  const h01 = offsetsM[r1 * size + c0];
  const h11 = offsetsM[r1 * size + c1];

  const h0 = h00 * (1 - tx) + h10 * tx;
  const h1 = h01 * (1 - tx) + h11 * tx;
  return h0 * (1 - ty) + h1 * ty;
}

/** Exact Shoelace area (m²) of a 2D polygon */
export function computePolygonAreaM2(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

export function computePolygonPerimeterM(pts: [number, number][]): number {
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    total += Math.hypot(x2 - x1, y2 - y1);
  }
  return Number(total.toFixed(1));
}

export function pointInPolygon2D(px: number, py: number, poly: [number, number][]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/**
 * Computes exact inward offset polygon (građevinska linija) for any irregular cadastral parcel:
 * - Default neighbor boundary setback: `defaultSetbackM` (typical 3.0 m)
 * - Street frontage edge `roadEdgeIndex`: `roadSetbackM` (typical 5.0 m)
 */
export function insetPolygonM(
  poly: [number, number][],
  defaultSetbackM = 3.0,
  roadEdgeIndex = 0,
  roadSetbackM = 5.0,
): [number, number][] {
  const n = poly.length;
  if (n < 3) return [];

  // Centroid for fallback shrinkage on extreme acute corners
  const cx = poly.reduce((s, p) => s + p[0], 0) / n;
  const cy = poly.reduce((s, p) => s + p[1], 0) / n;

  // Build shifted line for each edge i -> (i+1)
  const lines: Array<{ px: number; py: number; dx: number; dy: number }> = [];
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % n];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const len = Math.hypot(ex, ey);
    if (len < 0.05) {
      lines.push({ px: x1, py: y1, dx: 1, dy: 0 });
      continue;
    }
    const tx = ex / len;
    const ty = ey / len;
    // Candidate perpendicular normal; orient strictly inward using midpoint probe
    let nx = -ty;
    let ny = tx;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (!pointInPolygon2D(mx + nx * 0.25, my + ny * 0.25, poly)) {
      nx = -nx;
      ny = -ny;
    }
    const dist = i === roadEdgeIndex ? Math.max(defaultSetbackM, roadSetbackM) : defaultSetbackM;
    lines.push({
      px: x1 + nx * dist,
      py: y1 + ny * dist,
      dx: tx,
      dy: ty,
    });
  }

  // Intersect adjacent offset lines (i-1) and i
  const result: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const denom = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(denom) < 1e-4) {
      result.push([l2.px, l2.py]);
    } else {
      const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / denom;
      let ix = l1.px + t * l1.dx;
      let iy = l1.py + t * l1.dy;
      // Guard against spiky acute-angle miters flying outside parcel
      const origDist = Math.hypot(poly[i][0] - cx, poly[i][1] - cy);
      const newDist = Math.hypot(ix - cx, iy - cy);
      if (newDist > origDist * 1.15) {
        const shrink = Math.max(0.25, (origDist - defaultSetbackM) / Math.max(1, origDist));
        ix = cx + (poly[i][0] - cx) * shrink;
        iy = cy + (poly[i][1] - cy) * shrink;
      }
      result.push([Number(ix.toFixed(2)), Number(iy.toFixed(2))]);
    }
  }

  return computePolygonAreaM2(result) >= 16 ? result : [];
}

/** Rotates True World [worldE, worldS] into building-local [localX, localZ] */
function worldToLocal2D(worldE: number, worldS: number, rotDeg: number): [number, number] {
  const rad = (rotDeg * Math.PI) / 180;
  return [
    worldE * Math.cos(rad) + worldS * Math.sin(rad),
    -worldE * Math.sin(rad) + worldS * Math.cos(rad),
  ];
}

export interface GupAutoFitProposal {
  widthM: number;
  lengthM: number;
  floors: number;
  buildingRotationDeg: number;
  footprintM2: number;
  grossAreaM2: number;
  parcelAreaM2: number;
  kig: number;
  kis: number;
  suggestedUnitsPerFloor: number;
  fitsInsideSetback: boolean;
}

/**
 * GUP Zadar Auto-Fit Optimizer:
 * Finds the largest buildable rectangle (W × L) + optimal rotation + max GUP-compliant floors
 * that fits 100% inside the drawn irregular parcel's inset setback polygon (3m / 5m)
 * while respecting GUP Zadar k_ig <= 0.35 and k_is <= 1.20!
 */
export function computeGupAutoFit(
  config: BuildingConfig,
  site: SiteLocationConfig,
): GupAutoFitProposal {
  const zone = site.ppuZoning;
  const kigLimit = zone
    ? zone.isBuildable
      ? zone.maxKig
      : 0.0
    : config.buildingType === 'steel_hall'
      ? 0.5
      : 0.35;
  const kisLimit = zone
    ? zone.isBuildable
      ? zone.maxKis
      : 0.0
    : config.buildingType === 'steel_hall'
      ? 1.5
      : 1.2;
  const maxZoneFloors = zone ? (zone.isBuildable ? zone.maxFloors : 0) : 6;
  const maxEaveH = zone ? (zone.isBuildable ? zone.maxEaveHeightM : 0) : 18;

  const hasPoly = Boolean(site.parcelPolygonWorldM && site.parcelPolygonWorldM.length >= 3);
  const polyWorld: [number, number][] = hasPoly
    ? site.parcelPolygonWorldM!
    : [
        [-site.parcelWidthM / 2, -site.parcelDepthM / 2],
        [site.parcelWidthM / 2, -site.parcelDepthM / 2],
        [site.parcelWidthM / 2, site.parcelDepthM / 2],
        [-site.parcelWidthM / 2, site.parcelDepthM / 2],
      ];

  const parcelAreaM2 = Math.max(100, Math.round(computePolygonAreaM2(polyWorld)));
  const maxKigFootprintM2 = parcelAreaM2 * kigLimit;

  const insetWorld = insetPolygonM(
    polyWorld,
    site.setbackM,
    site.roadEdgeIndex ?? 0,
    site.roadSetbackM ?? 5.0,
  );
  const testPolyWorld = insetWorld.length >= 3 ? insetWorld : polyWorld;

  // Candidate rotations: current rotation, sea-facing rotation, and angles aligned with parcel edges (every 15° fallback)
  const candRots = new Set<number>([
    site.buildingRotationDeg,
    Math.round(((site.seaBearingDeg - 180 + 360) % 360) / 5) * 5,
    0,
  ]);
  for (let i = 0; i < polyWorld.length; i++) {
    const [x1, y1] = polyWorld[i];
    const [x2, y2] = polyWorld[(i + 1) % polyWorld.length];
    const ang = Math.round((((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI) + 360) % 180);
    candRots.add(ang);
  }

  let bestW = Math.min(config.widthM, 10);
  let bestL = Math.min(config.lengthM, 8);
  let bestRot = site.buildingRotationDeg;
  let bestArea = 0;
  let foundValid = false;

  for (const rot of candRots) {
    const localPoly = testPolyWorld.map(([we, ws]) => worldToLocal2D(we, ws, rot));
    for (let w = 6; w <= 26; w += 0.5) {
      for (let l = 6; l <= 18; l += 0.5) {
        const area = w * l;
        if (area <= bestArea || area > maxKigFootprintM2) continue;
        // Check all 4 corners + 4 edge midpoints inside inset polygon
        const hw = w / 2;
        const hl = l / 2;
        const pts: [number, number][] = [
          [-hw, -hl],
          [hw, -hl],
          [hw, hl],
          [-hw, hl],
          [0, -hl],
          [0, hl],
          [-hw, 0],
          [hw, 0],
        ];
        if (pts.every(([px, pz]) => pointInPolygon2D(px, pz, localPoly))) {
          bestW = w;
          bestL = l;
          bestRot = rot;
          bestArea = area;
          foundValid = true;
        }
      }
    }
  }

  const footprintM2 = Math.round(bestW * bestL);
  const storyH = config.floorHeightM + config.slabThicknessMm / 1000;
  const maxFloorsByHeight = maxEaveH > 0 ? Math.max(1, Math.floor((maxEaveH + 0.3) / storyH)) : 1;
  const maxFloorsByKis = Math.max(
    1,
    Math.min(
      Math.max(1, maxZoneFloors),
      maxFloorsByHeight,
      Math.floor((parcelAreaM2 * Math.max(0.3, kisLimit)) / Math.max(36, footprintM2)),
    ),
  );
  const chosenFloors = config.multiUnit?.enabled
    ? maxFloorsByKis
    : Math.min(maxFloorsByKis, Math.max(config.floors, 2));

  const grossAreaM2 = Math.round(footprintM2 * chosenFloors);
  const suggestedUnitsPerFloor = Math.max(1, Math.min(5, Math.floor((footprintM2 * 0.8) / 58)));

  return {
    widthM: bestW,
    lengthM: bestL,
    floors: chosenFloors,
    buildingRotationDeg: ((bestRot % 360) + 360) % 360,
    footprintM2,
    grossAreaM2,
    parcelAreaM2,
    kig: Number((footprintM2 / parcelAreaM2).toFixed(2)),
    kis: Number((grossAreaM2 / parcelAreaM2).toFixed(2)),
    suggestedUnitsPerFloor,
    fitsInsideSetback: foundValid,
  };
}

export interface GupParcelMetrics {
  parcelAreaM2: number;
  footprintM2: number;
  grossAreaM2: number;
  kig: number;
  kigLimit: number;
  kigPass: boolean;
  kis: number;
  kisLimit: number;
  kisPass: boolean;
  eaveHeightM: number;
  eaveHeightLimitM: number;
  eavePass: boolean;
  maxFloorsLimit: number;
  floorsPass: boolean;
  isBuildable: boolean;
  minSetbackActualM: number;
  setbackPass: boolean;
  greenSharePct: number;
  greenLimitPct: number;
  greenPass: boolean;
}

/**
 * Computes GUP Zadar / Croatian spatial plan coefficients for the chosen parcel & building footprint.
 * Supports BOTH rectangular parcels and exact drawn irregular cadastral polygons!
 */
export function computeGupParcelMetrics(
  config: BuildingConfig,
  site: SiteLocationConfig,
): GupParcelMetrics {
  const hasPoly = Boolean(site.parcelPolygonWorldM && site.parcelPolygonWorldM.length >= 3);
  const parcelAreaM2 = hasPoly
    ? Math.max(80, Math.round(computePolygonAreaM2(site.parcelPolygonWorldM!)))
    : Math.max(100, Math.round(site.parcelWidthM * site.parcelDepthM));

  const garageM2 = config.hasGarage ? (config.garageWidthM ?? 4.2) * Math.min(config.lengthM, 6.2) : 0;
  const lWingM2 = config.hasLWing ? (config.lWingWidthM ?? 5.0) * (config.lWingLengthM ?? 4.8) : 0;
  const footprintM2 = Math.round(config.widthM * config.lengthM + garageM2 + lWingM2);
  const grossAreaM2 = Math.round(
    config.widthM * config.lengthM * config.floors + garageM2 + lWingM2 * Math.min(config.floors, 2),
  );

  // Official PPU/GUP Zadar & County zone limits (falls back to Zadar residential S/M1 if unset)
  const zone = site.ppuZoning;
  const isBuildable = zone ? zone.isBuildable : true;
  const kigLimit = zone
    ? zone.maxKig
    : config.buildingType === 'steel_hall'
      ? 0.5
      : 0.35;
  const kisLimit = zone
    ? zone.maxKis
    : config.buildingType === 'steel_hall'
      ? 1.5
      : 1.2;
  const eaveHeightLimitM = zone ? zone.maxEaveHeightM : 12.5;
  const maxFloorsLimit = zone ? zone.maxFloors : 4;
  const greenLimitPct = zone ? zone.minGreenPct : 30;

  const eaveHeightM = Number(
    (config.floors * (config.floorHeightM + config.slabThicknessMm / 1000) + (config.roofShape === 'flat' ? 0.55 : 0.15)).toFixed(1),
  );

  const kig = Number((footprintM2 / parcelAreaM2).toFixed(2));
  const kis = Number((grossAreaM2 / parcelAreaM2).toFixed(2));

  let minSetbackActualM = 0;
  let setbackPass = true;

  if (hasPoly) {
    const localPoly = site.parcelPolygonWorldM!.map(([we, ws]) =>
      worldToLocal2D(we, ws, site.buildingRotationDeg),
    );
    const insetWorld = insetPolygonM(
      site.parcelPolygonWorldM!,
      site.setbackM,
      site.roadEdgeIndex ?? 0,
      site.roadSetbackM ?? 5.0,
    );
    const localInset = insetWorld.map(([we, ws]) =>
      worldToLocal2D(we, ws, site.buildingRotationDeg),
    );
    const hw = config.widthM / 2;
    const hl = config.lengthM / 2;
    const bldgCorners: [number, number][] = [
      [-hw, -hl],
      [hw, -hl],
      [hw, hl],
      [-hw, hl],
    ];
    let minD = Infinity;
    let allInsideParcel = true;
    for (const [bx, bz] of bldgCorners) {
      if (!pointInPolygon2D(bx, bz, localPoly)) allInsideParcel = false;
      for (let i = 0; i < localPoly.length; i++) {
        const [x1, z1] = localPoly[i];
        const [x2, z2] = localPoly[(i + 1) % localPoly.length];
        const d = pointToSegmentDist2D(bx, bz, x1, z1, x2, z2);
        if (d < minD) minD = d;
      }
    }
    minSetbackActualM = allInsideParcel ? Number(minD.toFixed(1)) : 0;
    setbackPass =
      allInsideParcel &&
      (localInset.length >= 3
        ? bldgCorners.every(([bx, bz]) => pointInPolygon2D(bx, bz, localInset))
        : minSetbackActualM >= site.setbackM - 0.05);
  } else {
    const totalSpanX = config.widthM + (config.hasGarage ? (config.garageWidthM ?? 4.2) : 0);
    const totalSpanZ =
      config.lengthM +
      (config.hasLWing ? (config.lWingLengthM ?? 4.8) : 0) +
      (config.hasPool ? (config.poolWidthM ?? 3.6) + 2.5 : 0);

    const marginX = (site.parcelWidthM - totalSpanX) / 2;
    const marginZ = (site.parcelDepthM - totalSpanZ) / 2;
    minSetbackActualM = Number(Math.max(0, Math.min(marginX, marginZ)).toFixed(1));
    setbackPass = minSetbackActualM >= site.setbackM - 0.05;
  }

  const pavedM2 = footprintM2 + 38 + (config.hasPool ? (config.poolLengthM ?? 8) * (config.poolWidthM ?? 3.6) + 18 : 0);
  const greenSharePct = Math.max(0, Math.min(95, Math.round(((parcelAreaM2 - pavedM2) / parcelAreaM2) * 100)));

  return {
    parcelAreaM2,
    footprintM2,
    grossAreaM2,
    kig,
    kigLimit,
    kigPass: isBuildable && kig <= kigLimit + 0.005,
    kis,
    kisLimit,
    kisPass: isBuildable && kis <= kisLimit + 0.005,
    eaveHeightM,
    eaveHeightLimitM,
    eavePass: isBuildable && eaveHeightM <= eaveHeightLimitM + 0.1,
    maxFloorsLimit,
    floorsPass: isBuildable && config.floors <= maxFloorsLimit,
    isBuildable,
    minSetbackActualM,
    setbackPass,
    greenSharePct,
    greenLimitPct,
    greenPass: greenSharePct >= greenLimitPct,
  };
}

export interface AddressSearchResult {
  displayName: string;
  lat: number;
  lng: number;
}

/**
 * Searches addresses & streets in Zadar & Zadarska županija using OpenStreetMap Nominatim.
 */
export async function searchZadarLocation(query: string): Promise<AddressSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  try {
    const q = encodeURIComponent(
      trimmed.toLowerCase().includes('zadar') || trimmed.toLowerCase().includes('hrvatska')
        ? trimmed
        : `${trimmed}, Zadarska županija, Hrvatska`,
    );
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=hr&viewbox=14.8,44.45,15.8,43.85&q=${q}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const items = (await res.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return items.map((it) => ({
      displayName: it.display_name,
      lat: parseFloat(it.lat),
      lng: parseFloat(it.lon),
    }));
  } catch {
    return [];
  }
}
