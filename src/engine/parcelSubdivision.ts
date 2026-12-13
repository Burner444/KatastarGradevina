import { BUILDING_PRESETS } from '../data/presets';
import type {
  BuildingConfig,
  ComplexBuildingInstance,
  SiteLocationConfig,
  ZadarZoneId,
} from '../types/building';
import { computeBom } from './bom';
import { computeInvestorFeasibility, getDefaultMultiUnitConfig } from './investor';
import { buildPpuZoningInfo, resolveIspuMunicipality } from './ppuZadar';
import { evaluateStructure } from './structural';
import {
  computeZadarPermitsReport,
  detectPermitMunicipality,
  recommendHepKwPerUnit,
  ZADAR_PERMIT_MUNICIPALITIES,
} from './zadarPermits';

export type SubdivisionRoadPlacement = 'west' | 'east' | 'north' | 'center' | 'none';
export type SubdivisionDirection = 'along_width' | 'along_depth' | 'custom_line';

export interface SourceParcelPiece {
  id: string;
  parcelNumber: string;
  cadastralMunicipality: string;
  areaM2: number;
  polygonLatLng: [number, number][];
  centroidLat: number;
  centroidLng: number;
}

export interface SubdivisionConfig {
  /** Number of target buildable lots when subdividing (2, 3, or 4) */
  lotCount: 2 | 3 | 4;
  /** Reserved private/public access road width in meters (3.5..5.5 m per Croatian PPU/GUP) */
  roadWidthM: number;
  /** Which side of the parcel hosts the access road corridor */
  roadPlacement: SubdivisionRoadPlacement;
  /** Split direction or custom user-drawn cut line on the DGU map */
  direction: SubdivisionDirection;
  /** Optional custom dividing line drawn by user on map: [startLatLng, endLatLng] */
  customCutLineLatLng?: [[number, number], [number, number]];
  /** Land purchase price per m² (EUR/m²) */
  landPriceEurM2: number;
  /** Target sale price for detached luxury villas (EUR/m² NKP) */
  villaSalePriceEurM2: number;
  /** Target sale price for apartments in 1 unified building (EUR/m² NKP) */
  apartmentSalePriceEurM2: number;
}

export interface SubdividedLotResult {
  index: number;
  label: string;
  areaM2: number;
  polygonLocalM: [number, number][];
  polygonLatLng: [number, number][];
  centroidLocalM: [number, number];
  centroidLatLng: [number, number];
  widthM: number;
  depthM: number;
  meetsMinParcelArea: boolean;
  maxFootprintM2: number;
  maxBgpM2: number;
  villaWidthM: number;
  villaLengthM: number;
  villaBgpM2: number;
  villaNkpM2: number;
  colorHex: string;
}

export interface StrategyFinancialSummary {
  title: string;
  subtitle: string;
  objectCountLabel: string;
  totalBgpM2: number;
  totalNkpM2: number;
  landCostEur: number;
  roadAndGeodesyCostEur: number;
  constructionCostEur: number;
  permitsCostEur: number;
  totalInvestmentEur: number;
  grossRevenueEur: number;
  netProfitEur: number;
  roiPct: number;
  profitPerLandM2Eur: number;
  estimatedMonths: number;
  legalPass: boolean;
  legalNotes: string[];
  configToLoad: BuildingConfig;
}

export interface ParcelSubdivisionReport {
  sourceParcels: SourceParcelPiece[];
  isMerged: boolean;
  originLat: number;
  originLng: number;
  unifiedPolygonLocalM: [number, number][];
  unifiedPolygonLatLng: [number, number][];
  totalParcelAreaM2: number;
  roadPolygonLocalM: [number, number][];
  roadPolygonLatLng: [number, number][];
  roadAreaM2: number;
  roadLengthM: number;
  roadSharePct: number;
  minParcelAreaRequiredM2: number;
  zoneCode: string;
  maxKig: number;
  maxKis: number;
  maxFloors: number;
  lots: SubdividedLotResult[];
  allLotsLegal: boolean;
  villasStrategy: StrategyFinancialSummary;
  apartmentStrategy: StrategyFinancialSummary;
  winner: 'villas' | 'apartment';
  winnerAdvantageEur: number;
  verdictHeadline: string;
  verdictExplanation: string;
}

export interface ZadarSubdivisionPreset {
  id: string;
  label: string;
  subtitle: string;
  zadarZone: ZadarZoneId;
  landPriceEurM2: number;
  villaSalePriceEurM2: number;
  apartmentSalePriceEurM2: number;
  parcels: SourceParcelPiece[];
}

const LOT_COLORS = ['#B8502A', '#1B6B40', '#1D4ED8', '#7C3AED'];

export function latLngToLocalM(
  lat: number,
  lng: number,
  originLat: number,
  originLng: number,
): [number, number] {
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((originLat * Math.PI) / 180);
  return [(lng - originLng) * mPerDegLng, (originLat - lat) * mPerDegLat];
}

export function localMToLatLng(
  xEastM: number,
  zSouthM: number,
  originLat: number,
  originLng: number,
): [number, number] {
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((originLat * Math.PI) / 180);
  return [originLat - zSouthM / mPerDegLat, originLng + xEastM / mPerDegLng];
}

function makeRectLatLng(
  centerLat: number,
  centerLng: number,
  widthM: number,
  depthM: number,
  rotDeg = 0,
): [number, number][] {
  const rad = (rotDeg * Math.PI) / 180;
  const hw = widthM / 2;
  const hd = depthM / 2;
  const corners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return corners.map(([x, z]) => {
    const rx = x * Math.cos(rad) - z * Math.sin(rad);
    const rz = x * Math.sin(rad) + z * Math.cos(rad);
    return localMToLatLng(rx, rz, centerLat, centerLng);
  });
}

/** Realistic ready-to-test Zadar County parcels (1,800 m² Kožino, 1,650 m² Sukošan, and 2 adjacent lots in Diklo for Okrupnjavanje!) */
export const ZADAR_SUBDIVISION_PRESETS: ZadarSubdivisionPreset[] = [
  {
    id: 'kozino_1800',
    label: 'Kožino — Velika čestica 1.800 m² (Parcelacija na 3 vile)',
    subtitle: 'k.o. Diklo (Kožino) · 60 × 30 m · Idealno za 3 luksuzne vile s bazenom ili 1 urbanu zgradu',
    zadarZone: 'zadar_3',
    landPriceEurM2: 215,
    villaSalePriceEurM2: 3650,
    apartmentSalePriceEurM2: 3250,
    parcels: [
      {
        id: 'preset-kozino-1',
        parcelNumber: '842/12',
        cadastralMunicipality: 'k.o. Diklo',
        areaM2: 1800,
        centroidLat: 44.1622,
        centroidLng: 15.1884,
        polygonLatLng: makeRectLatLng(44.1622, 15.1884, 60, 30, 12),
      },
    ],
  },
  {
    id: 'sukosan_1680',
    label: 'Sukošan — Obalna čestica 1.680 m² (Parcelacija)',
    subtitle: 'k.o. Sukošan · 56 × 30 m · Blizina marine Dalmacija · 3 vile vs. 9 apartmana',
    zadarZone: 'zadar_county',
    landPriceEurM2: 185,
    villaSalePriceEurM2: 3450,
    apartmentSalePriceEurM2: 3050,
    parcels: [
      {
        id: 'preset-sukosan-1',
        parcelNumber: '1755/14',
        cadastralMunicipality: 'k.o. Sukošan',
        areaM2: 1680,
        centroidLat: 44.0492,
        centroidLng: 15.3118,
        polygonLatLng: makeRectLatLng(44.0492, 15.3118, 56, 30, 6),
      },
    ],
  },
  {
    id: 'diklo_merge_2',
    label: 'Diklo — Okrupnjavanje 2 susjedne čestice (740 + 780 = 1.520 m²)',
    subtitle: 'k.o. Diklo · Spoji 2 susjedne k.č. za gradnju 1 urbane zgrade ili 3 vile!',
    zadarZone: 'zadar_1',
    landPriceEurM2: 340,
    villaSalePriceEurM2: 4350,
    apartmentSalePriceEurM2: 4100,
    parcels: [
      {
        id: 'preset-diklo-a',
        parcelNumber: '1248/3',
        cadastralMunicipality: 'k.o. Diklo',
        areaM2: 740,
        centroidLat: 44.1422,
        centroidLng: 15.2070,
        polygonLatLng: makeRectLatLng(44.1422, 15.2070, 24.5, 30.2, 0),
      },
      {
        id: 'preset-diklo-b',
        parcelNumber: '1248/4',
        cadastralMunicipality: 'k.o. Diklo',
        areaM2: 780,
        centroidLat: 44.1422,
        centroidLng: 15.2070 + 25.0 / (111320 * Math.cos((44.1422 * Math.PI) / 180)),
        polygonLatLng: makeRectLatLng(
          44.1422,
          15.2070 + 25.0 / (111320 * Math.cos((44.1422 * Math.PI) / 180)),
          25.5,
          30.6,
          0,
        ),
      },
    ],
  },
];

export function computePolyAreaM2(poly: [number, number][]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

export function computePolyCentroid(poly: [number, number][]): [number, number] {
  if (poly.length === 0) return [0, 0];
  let cx = 0;
  let cy = 0;
  let a2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const cross = x0 * y1 - x1 * y0;
    a2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(a2) < 1e-6) {
    const sx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const sy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    return [sx, sy];
  }
  return [cx / (3 * a2), cy / (3 * a2)];
}

/**
 * Clips a 2D polygon against half-plane: dot(p - linePt, normal) >= 0.
 * Exact Sutherland-Hodgman clipper for crisp lot & road geometry.
 */
function clipPolygonByHalfPlane(
  poly: [number, number][],
  px: number,
  py: number,
  nx: number,
  ny: number,
): [number, number][] {
  if (poly.length < 3) return [];
  const out: [number, number][] = [];
  const dist = (pt: [number, number]) => (pt[0] - px) * nx + (pt[1] - py) * ny;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = dist(a);
    const db = dist(b);
    const insideA = da >= -1e-6;
    const insideB = db >= -1e-6;

    if (insideA && insideB) {
      out.push(b);
    } else if (insideA && !insideB) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    } else if (!insideA && insideB) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      out.push(b);
    }
  }
  return out;
}

/** Monotone Chain 2D Convex Hull for clean merging (okrupnjavanje) of 2–3 adjacent parcels */
function computeConvexHull(pts: [number, number][]): [number, number][] {
  if (pts.length <= 3) return pts;
  const sorted = [...pts].sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: [number, number][] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function getBounds(poly: [number, number][]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: Math.max(1, maxX - minX),
    depth: Math.max(1, maxZ - minZ),
  };
}

/**
 * Full Croatian Parcel Subdivision (Parcelacija) & Merging (Okrupnjavanje) Engine:
 * - Geometrically merges 2+ adjacent parcels OR subdivides 1 large parcel into 2–4 buildable lots
 * - Automatically carves a 3.5–5.5 m legal access road corridor
 * - Evaluates real Croatian PPU/GUP compliance for every lot
 * - Compares real Zadar net profit & ROI: Selling N Detached Villas vs. Building 1 Multi-Unit Apartment Building
 * - Generates ready-to-load 3D BuildingConfig for BOTH strategies!
 */
export function computeParcelSubdivisionReport(
  sourceParcels: SourceParcelPiece[],
  subCfg: SubdivisionConfig,
  baseConfig: BuildingConfig,
  zadarZone: ZadarZoneId,
): ParcelSubdivisionReport {
  const safeParcels =
    sourceParcels.length > 0 ? sourceParcels : ZADAR_SUBDIVISION_PRESETS[0].parcels;
  const isMerged = safeParcels.length >= 2;

  // Compute common metric origin
  const allLatLngs = safeParcels.flatMap((p) => p.polygonLatLng);
  const originLat = allLatLngs.reduce((s, p) => s + p[0], 0) / Math.max(1, allLatLngs.length);
  const originLng = allLatLngs.reduce((s, p) => s + p[1], 0) / Math.max(1, allLatLngs.length);

  const localPolys = safeParcels.map((p) =>
    p.polygonLatLng.map(([lat, lng]) => latLngToLocalM(lat, lng, originLat, originLng)),
  );

  // Unified outer boundary: exact parcel if single, or clean merged hull if okrupnjavanje (2+ parcels)
  const unifiedPolygonLocalM: [number, number][] =
    localPolys.length === 1 ? localPolys[0] : computeConvexHull(localPolys.flat());
  const unifiedPolygonLatLng = unifiedPolygonLocalM.map(([x, z]) =>
    localMToLatLng(x, z, originLat, originLng),
  );

  const sumDeclaredArea = safeParcels.reduce((s, p) => s + p.areaM2, 0);
  const geomAreaM2 = Math.round(computePolyAreaM2(unifiedPolygonLocalM));
  const totalParcelAreaM2 = sumDeclaredArea > 50 ? Math.round(sumDeclaredArea) : geomAreaM2;

  // Resolve Croatian ISPU PPU/GUP legal limits at this Zadar County location
  const muni = resolveIspuMunicipality(originLat, originLng);
  const ppu =
    baseConfig.siteLocation?.ppuZoning ??
    buildPpuZoningInfo('M1', muni, 0.8, 'zadar-gis-model', muni.planTitle);
  const minParcelAreaRequiredM2 = Math.max(350, ppu.minParcelAreaM2 || 400);
  const maxKig = ppu.maxKig || 0.3;
  const maxKis = ppu.maxKis || 0.9;
  const maxFloors = Math.max(2, ppu.maxFloors || 3);

  // 1. AUTOMATIC ACCESS ROAD CORRIDOR CARVING (3.5..5.5 m)
  const bounds = getBounds(unifiedPolygonLocalM);
  const roadW = Math.max(3.5, Math.min(6.0, subCfg.roadWidthM));
  let roadPolygonLocalM: [number, number][] = [];
  let buildablePolys: [number, number][][] = [unifiedPolygonLocalM];

  if (subCfg.roadPlacement === 'west') {
    const cutX = bounds.minX + roadW;
    roadPolygonLocalM = clipPolygonByHalfPlane(unifiedPolygonLocalM, cutX, 0, -1, 0);
    buildablePolys = [clipPolygonByHalfPlane(unifiedPolygonLocalM, cutX, 0, 1, 0)];
  } else if (subCfg.roadPlacement === 'east') {
    const cutX = bounds.maxX - roadW;
    roadPolygonLocalM = clipPolygonByHalfPlane(unifiedPolygonLocalM, cutX, 0, 1, 0);
    buildablePolys = [clipPolygonByHalfPlane(unifiedPolygonLocalM, cutX, 0, -1, 0)];
  } else if (subCfg.roadPlacement === 'north') {
    const cutZ = bounds.minZ + roadW;
    roadPolygonLocalM = clipPolygonByHalfPlane(unifiedPolygonLocalM, 0, cutZ, 0, -1);
    buildablePolys = [clipPolygonByHalfPlane(unifiedPolygonLocalM, 0, cutZ, 0, 1)];
  } else if (subCfg.roadPlacement === 'center') {
    const midX = (bounds.minX + bounds.maxX) / 2;
    const leftX = midX - roadW / 2;
    const rightX = midX + roadW / 2;
    const roadStrip = clipPolygonByHalfPlane(
      clipPolygonByHalfPlane(unifiedPolygonLocalM, leftX, 0, 1, 0),
      rightX,
      0,
      -1,
      0,
    );
    roadPolygonLocalM = roadStrip;
    const leftSide = clipPolygonByHalfPlane(unifiedPolygonLocalM, leftX, 0, -1, 0);
    const rightSide = clipPolygonByHalfPlane(unifiedPolygonLocalM, rightX, 0, 1, 0);
    buildablePolys = [leftSide, rightSide].filter((p) => computePolyAreaM2(p) > 40);
  }

  const roadAreaM2 = Math.round(computePolyAreaM2(roadPolygonLocalM));
  const roadLengthM = roadAreaM2 > 0 ? Math.round(roadAreaM2 / Math.max(1, roadW)) : 0;
  const roadSharePct = Number(((roadAreaM2 / Math.max(1, totalParcelAreaM2)) * 100).toFixed(1));
  const roadPolygonLatLng = roadPolygonLocalM.map(([x, z]) =>
    localMToLatLng(x, z, originLat, originLng),
  );

  // 2. SUBDIVIDE BUILDABLE AREA INTO 2..4 LOTS (OR ALONG USER-DRAWN CUSTOM LINE!)
  let rawLotPolys: [number, number][][] = [];

  if (subCfg.direction === 'custom_line' && subCfg.customCutLineLatLng) {
    const [pA, pB] = subCfg.customCutLineLatLng;
    const [ax, az] = latLngToLocalM(pA[0], pA[1], originLat, originLng);
    const [bx, bz] = latLngToLocalM(pB[0], pB[1], originLat, originLng);
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const bp of buildablePolys) {
      const sideA = clipPolygonByHalfPlane(bp, ax, az, nx, nz);
      const sideB = clipPolygonByHalfPlane(bp, ax, az, -nx, -nz);
      if (computePolyAreaM2(sideA) > 35) rawLotPolys.push(sideA);
      if (computePolyAreaM2(sideB) > 35) rawLotPolys.push(sideB);
    }
    // If user wanted 3 or 4 lots with custom line, subdivide the largest resulting half cleanly!
    while (rawLotPolys.length < subCfg.lotCount && rawLotPolys.length > 0) {
      let maxIdx = 0;
      let maxArea = 0;
      rawLotPolys.forEach((p, idx) => {
        const a = computePolyAreaM2(p);
        if (a > maxArea) {
          maxArea = a;
          maxIdx = idx;
        }
      });
      const target = rawLotPolys[maxIdx];
      const tb = getBounds(target);
      const splitVert = tb.width >= tb.depth;
      const cx = (tb.minX + tb.maxX) / 2;
      const cz = (tb.minZ + tb.maxZ) / 2;
      const h1 = splitVert
        ? clipPolygonByHalfPlane(target, cx, 0, -1, 0)
        : clipPolygonByHalfPlane(target, 0, cz, 0, -1);
      const h2 = splitVert
        ? clipPolygonByHalfPlane(target, cx, 0, 1, 0)
        : clipPolygonByHalfPlane(target, 0, cz, 0, 1);
      if (computePolyAreaM2(h1) > 35 && computePolyAreaM2(h2) > 35) {
        rawLotPolys.splice(maxIdx, 1, h1, h2);
      } else {
        break;
      }
    }
  } else if (subCfg.roadPlacement === 'center' && buildablePolys.length === 2) {
    // Split left & right sides proportionally around the central road!
    const leftCount = Math.ceil(subCfg.lotCount / 2);
    const rightCount = Math.max(1, subCfg.lotCount - leftCount);
    const splitSide = (poly: [number, number][], n: number) => {
      const b = getBounds(poly);
      for (let i = 0; i < n; i++) {
        const z0 = b.minZ + (b.depth * i) / n;
        const z1 = b.minZ + (b.depth * (i + 1)) / n;
        let p = clipPolygonByHalfPlane(poly, 0, z0, 0, 1);
        p = clipPolygonByHalfPlane(p, 0, z1, 0, -1);
        if (computePolyAreaM2(p) > 35) rawLotPolys.push(p);
      }
    };
    splitSide(buildablePolys[0], leftCount);
    splitSide(buildablePolys[1], rightCount);
  } else {
    // Clean parallel strips along width or depth
    const mainPoly = buildablePolys[0] ?? unifiedPolygonLocalM;
    const b = getBounds(mainPoly);
    const splitAlongX = subCfg.direction === 'along_width';
    for (let i = 0; i < subCfg.lotCount; i++) {
      let lot = mainPoly;
      if (splitAlongX) {
        const x0 = b.minX + (b.width * i) / subCfg.lotCount;
        const x1 = b.minX + (b.width * (i + 1)) / subCfg.lotCount;
        lot = clipPolygonByHalfPlane(lot, x0, 0, 1, 0);
        lot = clipPolygonByHalfPlane(lot, x1, 0, -1, 0);
      } else {
        const z0 = b.minZ + (b.depth * i) / subCfg.lotCount;
        const z1 = b.minZ + (b.depth * (i + 1)) / subCfg.lotCount;
        lot = clipPolygonByHalfPlane(lot, 0, z0, 0, 1);
        lot = clipPolygonByHalfPlane(lot, 0, z1, 0, -1);
      }
      if (computePolyAreaM2(lot) > 35) rawLotPolys.push(lot);
    }
  }

  // Scale lot areas proportionally to official DGU total area so sums reconcile cleanly
  const rawTotalBuildableGeom = rawLotPolys.reduce((s, p) => s + computePolyAreaM2(p), 0);
  const targetBuildableArea = Math.max(100, totalParcelAreaM2 - roadAreaM2);
  const areaScale = rawTotalBuildableGeom > 0 ? targetBuildableArea / rawTotalBuildableGeom : 1;

  const lots: SubdividedLotResult[] = rawLotPolys.map((poly, idx) => {
    const areaM2 = Math.round(computePolyAreaM2(poly) * areaScale);
    const centroidLocalM = computePolyCentroid(poly);
    const centroidLatLng = localMToLatLng(centroidLocalM[0], centroidLocalM[1], originLat, originLng);
    const b = getBounds(poly);
    const maxFootprintM2 = Math.round(areaM2 * maxKig);
    const maxBgpM2 = Math.round(areaM2 * maxKis);

    // Fit optimal Adriatic villa inside this lot (respecting 3 m side setbacks & maxFootprintM2)
    const maxW = Math.max(7.5, Math.min(13.0, b.width - 6.0));
    const maxL = Math.max(7.0, Math.min(10.5, b.depth - 7.5));
    let villaW = Number(Math.min(maxW, Math.sqrt(maxFootprintM2 * 1.25)).toFixed(1));
    let villaL = Number(Math.min(maxL, maxFootprintM2 / Math.max(7.5, villaW)).toFixed(1));
    villaW = Math.max(7.5, Math.min(13.0, villaW));
    villaL = Math.max(7.0, Math.min(10.0, villaL));
    const villaFloors = Math.min(2, maxFloors);
    const villaBgpM2 = Math.round(villaW * villaL * villaFloors);
    const villaNkpM2 = Math.round(villaBgpM2 * 0.82);

    return {
      index: idx,
      label: `Gradilište ${idx + 1}`,
      areaM2,
      polygonLocalM: poly,
      polygonLatLng: poly.map(([x, z]) => localMToLatLng(x, z, originLat, originLng)),
      centroidLocalM,
      centroidLatLng,
      widthM: Number(b.width.toFixed(1)),
      depthM: Number(b.depth.toFixed(1)),
      meetsMinParcelArea: areaM2 >= minParcelAreaRequiredM2,
      maxFootprintM2,
      maxBgpM2,
      villaWidthM: villaW,
      villaLengthM: villaL,
      villaBgpM2,
      villaNkpM2,
      colorHex: LOT_COLORS[idx % LOT_COLORS.length],
    };
  });

  const allLotsLegal =
    lots.length >= 2 &&
    lots.every((l) => l.meetsMinParcelArea) &&
    (subCfg.roadPlacement === 'none' || roadW >= 3.5);

  const totalLandCostEur = Math.round(totalParcelAreaM2 * subCfg.landPriceEurM2);

  // Shared SiteLocationConfig representing this unified/merged parcel
  const unifiedSite: SiteLocationConfig = {
    name: isMerged
      ? `Okrupnjeno (${safeParcels.map((p) => `k.č. ${p.parcelNumber}`).join(' + ')})`
      : `${safeParcels[0].cadastralMunicipality.replace('k.o. ', '')} — k.č. ${safeParcels[0].parcelNumber}`,
    cadastralMunicipality: safeParcels[0].cadastralMunicipality,
    parcelNumber: safeParcels.map((p) => p.parcelNumber).join('+'),
    lat: originLat,
    lng: originLng,
    elevationM: baseConfig.siteLocation?.elevationM ?? 22,
    realSlopeDeg: baseConfig.siteLocation?.realSlopeDeg ?? 5,
    slopeAspectDeg: baseConfig.siteLocation?.slopeAspectDeg ?? 220,
    buildingRotationDeg: 0,
    parcelWidthM: Math.round(bounds.width),
    parcelDepthM: Math.round(bounds.depth),
    parcelPolygonWorldM: unifiedPolygonLocalM,
    setbackM: ppu.minSetbackM || 3,
    roadSetbackM: ppu.minRoadSetbackM || 5,
    detectedZadarZone: zadarZone,
    distanceToSeaKm: baseConfig.siteLocation?.distanceToSeaKm ?? 0.65,
    seaBearingDeg: baseConfig.siteLocation?.seaBearingDeg ?? 225,
    hasSeaView: baseConfig.siteLocation?.hasSeaView ?? true,
    terrainTextureMode: 'orthophoto',
    orthophotoOpacity: 0.95,
    ppuZoning: ppu,
  };

  // =========================================================================
  // STRATEGY A: PARCELACIJA -> N DETACHED VILLAS WITH POOLS & MEDITERRANEAN GARDEN
  // =========================================================================
  const avgLot = lots[0];
  const primaryVillaBase: BuildingConfig = {
    ...structuredClone(BUILDING_PRESETS.villa.config),
    projectName: `Parcelacija (${lots.length} vile) — ${unifiedSite.name}`,
    widthM: avgLot?.villaWidthM ?? 10.5,
    lengthM: avgLot?.villaLengthM ?? 8.5,
    floors: Math.min(2, maxFloors),
    hasBasement: false,
    hasLWing: false,
    hasPool: true,
    poolLengthM: 7.5,
    poolWidthM: 3.5,
    hasPergola: true,
    hasBalcony: true,
    masonry: 'porotherm_25_profi',
    facadeInsulation: 'rockwool_frontrock',
    facadeInsulationThicknessMm: 140,
    windowProfile: 'feal_termo85',
    glazing: 'triple_lowe_44',
    hvacSystem: 'heat_pump_pv',
    terrainSlopeDeg: Math.round(unifiedSite.realSlopeDeg),
    climateZone: 'coastal',
    seismicZone: 'dalmatia',
    siteLocation: unifiedSite,
  };

  // Place companion villas at the exact relative centroids of Lots 2..N for 1-click 3D Masterplan loading!
  const p0 = lots[0]?.centroidLocalM ?? [0, 0];
  const companionVillas: ComplexBuildingInstance[] = lots.slice(1).map((lot, idx) => ({
    id: `subdiv-villa-${idx + 2}`,
    name: `Vila ${idx + 2} (${lot.areaM2} m²)`,
    offsetX: Number((lot.centroidLocalM[0] - p0[0]).toFixed(1)),
    offsetZ: Number((lot.centroidLocalM[1] - p0[1]).toFixed(1)),
    rotationDeg: 0,
    widthM: lot.villaWidthM,
    lengthM: lot.villaLengthM,
    floors: Math.min(2, maxFloors),
    hasPool: true,
    facadeColorHex: idx % 2 === 0 ? '#f0ede6' : '#e7e1d5',
  }));
  const villasConfigToLoad: BuildingConfig = {
    ...primaryVillaBase,
    complexBuildings: companionVillas,
  };

  const vStruct = evaluateStructure(primaryVillaBase);
  const vBom = computeBom(primaryVillaBase, vStruct, {
    zadarZone,
    includePermitsAndUtilities: false,
  });
  const vMuniId = detectPermitMunicipality(primaryVillaBase, zadarZone);
  const vMuniSpec =
    ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === vMuniId) ?? ZADAR_PERMIT_MUNICIPALITIES[1];
  const vPermits = computeZadarPermitsReport(primaryVillaBase, {
    municipalityId: vMuniId,
    purpose: 'tourist_villa',
    lumpSumDiscount: true,
    hepPowerKwPerUnit: recommendHepKwPerUnit(primaryVillaBase),
    hasPublicSewer: vMuniSpec.publicSewerDefault,
    includeExecutionDesign: true,
    includeSupervision: true,
  });

  const villaCount = Math.max(1, lots.length);
  const villasTotalBgpM2 = lots.reduce((s, l) => s + l.villaBgpM2, 0);
  const villasTotalNkpM2 = lots.reduce((s, l) => s + l.villaNkpM2, 0);
  const villasConstructionEur = Math.round(vBom.turnkeyWithVatEur * villaCount * 0.96); // 4% serial build discount
  const villasPermitsEur = Math.round(vPermits.grandTotalEur * villaCount);
  // Access road asphalt + storm drainage + utility trench (~185 EUR/m²) + Geodetski parcelacijski elaborat (~2,400 + 550/lot)
  const villasRoadAndGeodesyEur = Math.round(
    roadAreaM2 * 185 + 2400 + villaCount * 550,
  );
  const villasTotalInvEur =
    totalLandCostEur + villasRoadAndGeodesyEur + villasConstructionEur + villasPermitsEur;
  // Detached luxury villas with private pool & garden carry slight scarcity value
  const villasGrossRevEur = Math.round(
    villasTotalNkpM2 * subCfg.villaSalePriceEurM2 + villaCount * 22000,
  );
  const villasNetProfitEur = villasGrossRevEur - villasTotalInvEur;
  const villasRoiPct = Number(((villasNetProfitEur / Math.max(1, villasTotalInvEur)) * 100).toFixed(1));

  const villaLegalNotes: string[] = [];
  if (allLotsLegal) {
    villaLegalNotes.push(
      `Svih ${villaCount} gradilišta zadovoljava min. površinu ≥ ${minParcelAreaRequiredM2} m² (zona ${ppu.zoneCode}).`,
    );
  } else {
    const tooSmall = lots.filter((l) => !l.meetsMinParcelArea);
    if (tooSmall.length > 0) {
      villaLegalNotes.push(
        `OPREZ: ${tooSmall.map((l) => `${l.label} (${l.areaM2} m²)`).join(', ')} ispod min. ${minParcelAreaRequiredM2} m² — smanjite broj gradilišta!`,
      );
    }
  }
  if (subCfg.roadPlacement !== 'none') {
    villaLegalNotes.push(
      `Rezerviran pristupni put širine ${roadW.toFixed(1)} m (${roadAreaM2} m², ${roadSharePct}% parcele) — uredan za obiteljske vile.`,
    );
  }

  const villasStrategy: StrategyFinancialSummary = {
    title: `Parcelacija: ${villaCount} zasebne vile s bazenom`,
    subtitle: `${lots.map((l) => `${l.areaM2} m²`).join(' · ')} + pristupni put ${roadW.toFixed(1)} m`,
    objectCountLabel: `${villaCount} vile (svaka s bazenom)`,
    totalBgpM2: villasTotalBgpM2,
    totalNkpM2: villasTotalNkpM2,
    landCostEur: totalLandCostEur,
    roadAndGeodesyCostEur: villasRoadAndGeodesyEur,
    constructionCostEur: villasConstructionEur,
    permitsCostEur: villasPermitsEur,
    totalInvestmentEur: villasTotalInvEur,
    grossRevenueEur: villasGrossRevEur,
    netProfitEur: villasNetProfitEur,
    roiPct: villasRoiPct,
    profitPerLandM2Eur: Math.round(villasNetProfitEur / Math.max(1, totalParcelAreaM2)),
    estimatedMonths: 14 + villaCount * 2,
    legalPass: allLotsLegal,
    legalNotes: villaLegalNotes,
    configToLoad: villasConfigToLoad,
  };

  // =========================================================================
  // STRATEGY B: UNIFIED / MERGED PARCEL -> 1 MULTI-UNIT APARTMENT BUILDING
  // =========================================================================
  const maxUnifiedFootprint = Math.round(totalParcelAreaM2 * maxKig);
  const aptFloors = Math.max(2, Math.min(maxFloors, totalParcelAreaM2 >= 1100 ? 4 : 3));
  const targetFloorArea = Math.min(maxUnifiedFootprint, Math.round((totalParcelAreaM2 * maxKis) / aptFloors));
  const aptW = Number(Math.max(12, Math.min(26, bounds.width - 8, Math.sqrt(targetFloorArea * 1.45))).toFixed(1));
  const aptL = Number(Math.max(10, Math.min(16, bounds.depth - 9, targetFloorArea / Math.max(12, aptW))).toFixed(1));
  const unitsPerFloor = Math.max(2, Math.min(5, Math.floor((aptW * aptL * 0.78) / 72)));
  const totalAptUnits = aptFloors * unitsPerFloor;
  const needsElevator = aptFloors >= 4;
  const needsUndergroundGarage = totalAptUnits >= 6;

  const aptPresetBase = structuredClone(BUILDING_PRESETS.apartment.config);
  const baseMu = getDefaultMultiUnitConfig(aptPresetBase, zadarZone);
  const aptConfigToLoad: BuildingConfig = {
    ...aptPresetBase,
    projectName: `1 Zgrada (${totalAptUnits} stanova) — ${unifiedSite.name}`,
    widthM: aptW,
    lengthM: aptL,
    floors: aptFloors,
    hasBasement: needsUndergroundGarage,
    hasBalcony: true,
    hasPool: false,
    hasPergola: false,
    roofShape: 'flat',
    roofCovering: 'sika_flat_gravel',
    masonry: 'porotherm_25_profi',
    facadeInsulation: 'rockwool_frontrock',
    facadeInsulationThicknessMm: 140,
    windowProfile: 'rehau_synego',
    glazing: 'triple_lowe_44',
    terrainSlopeDeg: Math.round(unifiedSite.realSlopeDeg),
    climateZone: 'coastal',
    seismicZone: 'dalmatia',
    multiUnit: {
      ...baseMu,
      enabled: true,
      unitsPerFloor,
      staircaseCores: unitsPerFloor >= 4 ? 2 : 1,
      hasElevator: needsElevator,
      hasUndergroundGarage: needsUndergroundGarage,
      garageSpaces: needsUndergroundGarage ? Math.ceil(totalAptUnits * 1.2) : 0,
      outdoorParkingSpaces: needsUndergroundGarage
        ? Math.ceil(totalAptUnits * 0.5)
        : Math.ceil(totalAptUnits * 1.5),
      hasPenthouseTerrace: true,
      landCostEur: totalLandCostEur,
      targetSalePriceEurM2: subCfg.apartmentSalePriceEurM2,
    },
    siteLocation: unifiedSite,
  };

  const aStruct = evaluateStructure(aptConfigToLoad);
  const aBom = computeBom(aptConfigToLoad, aStruct, {
    zadarZone,
    includePermitsAndUtilities: false,
  });
  const aMuniId = detectPermitMunicipality(aptConfigToLoad, zadarZone);
  const aMuniSpec =
    ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === aMuniId) ?? ZADAR_PERMIT_MUNICIPALITIES[1];
  const aPermits = computeZadarPermitsReport(aptConfigToLoad, {
    municipalityId: aMuniId,
    purpose: 'residential',
    lumpSumDiscount: true,
    hepPowerKwPerUnit: recommendHepKwPerUnit(aptConfigToLoad),
    hasPublicSewer: aMuniSpec.publicSewerDefault,
    includeExecutionDesign: true,
    includeSupervision: true,
  });
  const aInvestor = computeInvestorFeasibility(aptConfigToLoad, aBom, zadarZone);

  const aptGeodesyCostEur = isMerged ? 1950 : 0; // Geodetski elaborat spajanja čestica
  const aptConstructionEur = Math.round(aBom.turnkeyWithVatEur);
  const aptPermitsEur = Math.round(aPermits.grandTotalEur);
  const aptTotalInvEur = totalLandCostEur + aptGeodesyCostEur + aptConstructionEur + aptPermitsEur;
  const aptGrossRevEur = Math.round(aInvestor.totalRevenueEur);
  const aptNetProfitEur = aptGrossRevEur - aptTotalInvEur;
  const aptRoiPct = Number(((aptNetProfitEur / Math.max(1, aptTotalInvEur)) * 100).toFixed(1));

  const aptLegalPass = ppu.isBuildable && (roadW >= 5.0 || subCfg.roadPlacement === 'none');
  const aptLegalNotes: string[] = [
    `Zgrada ${aptW}×${aptL} m (${aptFloors} et., ${totalAptUnits} stanova) koristi 100% čestice bez gubitka na interni put (${roadAreaM2} m² ušteđeno!).`,
    needsUndergroundGarage
      ? `Uključena podzemna garaža (${aptConfigToLoad.multiUnit?.garageSpaces} GPM) + ${needsElevator ? 'lift (obvezan ≥4 et.)' : 'stubište'}.`
      : `Bez skupe podzemne garaže — svih ${Math.ceil(totalAptUnits * 1.5)} PM riješeno na parceli.`,
  ];
  if (subCfg.roadPlacement !== 'none' && roadW < 5.5) {
    aptLegalNotes.push(
      `OPREZ: Za višestambenu zgradu (${totalAptUnits} st.) GUP/PPU traži javni pristup širine ≥ 5.5 m (dvosmjerno + vatrogasci)!`,
    );
  }

  const apartmentStrategy: StrategyFinancialSummary = {
    title: `1 Zgrada na cijeloj čestici (${totalAptUnits} stanova)`,
    subtitle: `${aptW}×${aptL} m · P+${aptFloors - 1}${needsElevator ? ' · Lift' : ''}${needsUndergroundGarage ? ' · Garaža' : ''}`,
    objectCountLabel: `1 zgrada (${totalAptUnits} stanova)`,
    totalBgpM2: aBom.grossAreaM2,
    totalNkpM2: aInvestor.totalSaleableNkpM2,
    landCostEur: totalLandCostEur,
    roadAndGeodesyCostEur: aptGeodesyCostEur,
    constructionCostEur: aptConstructionEur,
    permitsCostEur: aptPermitsEur,
    totalInvestmentEur: aptTotalInvEur,
    grossRevenueEur: aptGrossRevEur,
    netProfitEur: aptNetProfitEur,
    roiPct: aptRoiPct,
    profitPerLandM2Eur: Math.round(aptNetProfitEur / Math.max(1, totalParcelAreaM2)),
    estimatedMonths: needsUndergroundGarage ? 20 : 16,
    legalPass: aptLegalPass,
    legalNotes: aptLegalNotes,
    configToLoad: aptConfigToLoad,
  };

  const winner: 'villas' | 'apartment' =
    villasNetProfitEur >= aptNetProfitEur ? 'villas' : 'apartment';
  const winnerAdvantageEur = Math.abs(villasNetProfitEur - aptNetProfitEur);

  const verdictHeadline =
    winner === 'villas'
      ? `Parcelacija na ${villaCount} vile donosi +${winnerAdvantageEur.toLocaleString('hr-HR')} € više profita od 1 zgrade!`
      : `1 višestambena zgrada (${totalAptUnits} st.) donosi +${winnerAdvantageEur.toLocaleString('hr-HR')} € više profita od ${villaCount} vile!`;

  const verdictExplanation =
    winner === 'villas'
      ? `Na ${totalParcelAreaM2} m² (${unifiedSite.cadastralMunicipality}) gradnja ${villaCount} zasebne vile ostvaruje ${villasRoiPct}% ROI (+${villasNetProfitEur.toLocaleString('hr-HR')} € neto) bez potrebe za skupom podzemnom garažom i liftom, uz mogućnost fazne gradnje jedne po jedne vile!`
      : `Spajanjem/očuvanjem cjelovite čestice od ${totalParcelAreaM2} m² ne gubite ${roadAreaM2} m² (${roadSharePct}%) na pristupni put, a zgrada s ${totalAptUnits} stanova ostvaruje ${aptRoiPct}% ROI (+${aptNetProfitEur.toLocaleString('hr-HR')} € neto).`;

  return {
    sourceParcels: safeParcels,
    isMerged,
    originLat,
    originLng,
    unifiedPolygonLocalM,
    unifiedPolygonLatLng,
    totalParcelAreaM2,
    roadPolygonLocalM,
    roadPolygonLatLng,
    roadAreaM2,
    roadLengthM,
    roadSharePct,
    minParcelAreaRequiredM2,
    zoneCode: ppu.zoneCode,
    maxKig,
    maxKis,
    maxFloors,
    lots,
    allLotsLegal,
    villasStrategy,
    apartmentStrategy,
    winner,
    winnerAdvantageEur,
    verdictHeadline,
    verdictExplanation,
  };
}

/** Downloads an exact WGS84 GeoJSON file containing original parcels, access road corridor & subdivided lots for QGIS / Geodesist */
export function downloadSubdivisionGeoJson(report: ParcelSubdivisionReport): void {
  const toRing = (latLngs: [number, number][]) => {
    if (latLngs.length === 0) return [];
    const ring = latLngs.map(([lat, lng]) => [Number(lng.toFixed(7)), Number(lat.toFixed(7))]);
    ring.push(ring[0]);
    return [ring];
  };

  const features = [
    {
      type: 'Feature',
      properties: {
        role: report.isMerged ? 'merged_parcel' : 'source_parcel',
        label: report.sourceParcels.map((p) => `k.č. ${p.parcelNumber}`).join(' + '),
        areaM2: report.totalParcelAreaM2,
        zoneCode: report.zoneCode,
      },
      geometry: {
        type: 'Polygon',
        coordinates: toRing(report.unifiedPolygonLatLng),
      },
    },
    ...(report.roadPolygonLatLng.length >= 3
      ? [
          {
            type: 'Feature',
            properties: {
              role: 'access_road_corridor',
              label: `Pristupni put (${report.roadAreaM2} m²)`,
              areaM2: report.roadAreaM2,
            },
            geometry: {
              type: 'Polygon',
              coordinates: toRing(report.roadPolygonLatLng),
            },
          },
        ]
      : []),
    ...report.lots.map((lot) => ({
      type: 'Feature',
      properties: {
        role: 'subdivided_lot',
        label: lot.label,
        areaM2: lot.areaM2,
        meetsMinParcelArea: lot.meetsMinParcelArea,
        maxFootprintM2: lot.maxFootprintM2,
        maxBgpM2: lot.maxBgpM2,
      },
      geometry: {
        type: 'Polygon',
        coordinates: toRing(lot.polygonLatLng),
      },
    })),
  ];

  const blob = new Blob(
    [JSON.stringify({ type: 'FeatureCollection', features }, null, 2)],
    { type: 'application/json' },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `parcelacija-${report.sourceParcels.map((p) => p.parcelNumber.replace('/', '_')).join('-')}.geojson`;
  a.click();
  URL.revokeObjectURL(url);
}
