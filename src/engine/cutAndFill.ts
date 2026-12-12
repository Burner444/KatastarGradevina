import { SOIL_CLASSES } from '../data/materials';
import type { BuildingConfig, ZadarZoneId } from '../types/building';
import { ZADAR_ZONES } from './bom';
import { sampleSiteElevationAtLocal } from './geolocation';

export type CutFillZoneKind = 'building' | 'pool' | 'garage' | 'lwing' | 'yard' | 'natural';

export interface CutFillOptions {
  zadarZone?: ZadarZoneId;
  /** Reuse crushed excavated karst stone on site as fill/tampon (reduces haulage & import!) */
  reuseCrushedStoneOnSite?: boolean;
  /** Optional user override for hydraulic breaker (pikamer) rate in EUR/m³ excl. VAT */
  customKarstRateEurM3?: number;
}

export interface RetainingWallSegment {
  id: string;
  side: 'north' | 'south' | 'east' | 'west';
  sideLabelHr: string;
  role: 'uphill_cut' | 'downhill_fill';
  roleLabelHr: string;
  /** Exact local 3D endpoints (meters) for 1:1 3D scene rendering */
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Terrain height along start and end of this wall (meters) */
  startTerrainY: number;
  endTerrainY: number;
  /** Pad/yard reference height (meters) */
  padY: number;
  lengthM: number;
  minHeightM: number;
  maxHeightM: number;
  avgHeightM: number;
  thicknessMm: number;
  concreteM3: number;
  rebarKg: number;
  drainageM: number;
  costEurExclVat: number;
  costEurInclVat: number;
}

export interface CutFillHeatmapCell {
  col: number;
  row: number;
  x: number;
  z: number;
  origY: number;
  targetY: number;
  /** Positive = cut (excavation), Negative = fill (embankment) */
  deltaM: number;
  zone: CutFillZoneKind;
}

export interface SlopeProfileSample {
  distM: number;
  origY: number;
  carvedY: number;
  zone: CutFillZoneKind;
}

export interface CutAndFillReport {
  plateauBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  /** Excavation (Cut) volumes in bank m³ */
  cutBuildingM3: number;
  cutPoolM3: number;
  cutYardM3: number;
  totalCutM3: number;
  /** Karst strata breakdown of totalCutM3 */
  topsoilM3: number;
  karstHammerM3: number;
  deepRockBlastM3: number;
  /** Embankment / leveled terrace fill (Fill) in compacted m³ */
  totalFillM3: number;
  /** Reused crushed rock/earth from excavation (m³) */
  reusedOnSiteM3: number;
  /** Net loose surplus to haul away to landfill/recycler (m³ incl. bulking factor) */
  exportLooseM3: number;
  /** Number of 12 m³ dump truck (kiper) trips */
  dumpTruckTrips12m3: number;
  /** Imported crushed limestone tampon 0-63 mm if fill exceeds reusable cut (m³) */
  importTamponM3: number;
  maxCutDepthM: number;
  maxFillDepthM: number;
  /** Automatic N/S/E/W reinforced concrete retaining walls */
  retainingWalls: RetainingWallSegment[];
  totalRetainingWallLengthM: number;
  totalRetainingConcreteM3: number;
  totalRetainingRebarKg: number;
  /** Zadar County realistic 2025/2026 cost breakdown (EUR) */
  excavationCostExclVatEur: number;
  haulageAndTamponExclVatEur: number;
  retainingWallsExclVatEur: number;
  drainageAndGeotextileExclVatEur: number;
  totalExclVatEur: number;
  totalInclVatEur: number;
  soilLabel: string;
  karstRateUsedEurM3: number;
  /** Visualization data for interactive Cut & Fill modal */
  heatmapCols: number;
  heatmapRows: number;
  heatmapSpanX: number;
  heatmapSpanZ: number;
  heatmapCells: CutFillHeatmapCell[];
  profileAxisLabel: string;
  profileSamples: SlopeProfileSample[];
}

/** Evaluates natural uncarved terrain elevation Y (m) at local (x, z) — exact match to buildBuilding3D.ts */
export function evaluateNaturalTerrainY(x: number, z: number, config: BuildingConfig): number {
  if (config.siteLocation) {
    return sampleSiteElevationAtLocal(x, z, config.siteLocation);
  }
  const rad = (config.terrainSlopeDeg * Math.PI) / 180;
  const axisCoord = config.slopeDirection === 'north_south' ? -z : -x;
  return Math.tan(rad) * axisCoord;
}

/** Computes the exact bounding box of the leveled yard/terrace plateau around building, garage, L-wing & pool */
export function getCarvedPlateauBounds(config: BuildingConfig): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const W = config.widthM;
  const L = config.lengthM;
  const margin = 2.0;

  let minX = -W / 2 - margin;
  let maxX = W / 2 + margin;
  let minZ = -L / 2 - margin;
  let maxZ = L / 2 + margin;

  if (config.hasGarage) {
    const gw = config.garageWidthM ?? 4.2;
    if ((config.garageSide ?? 'west') === 'west') {
      minX = Math.min(minX, -W / 2 - gw - 1.4);
    } else {
      maxX = Math.max(maxX, W / 2 + gw + 1.4);
    }
  }

  if (config.hasLWing) {
    const lwW = config.lWingWidthM ?? 5.0;
    const lwL = config.lWingLengthM ?? 4.8;
    if ((config.lWingSide ?? 'east') === 'west') {
      minX = Math.min(minX, -W / 2 - lwW - 1.4);
    } else {
      maxX = Math.max(maxX, W / 2 + lwW + 1.4);
    }
    maxZ = Math.max(maxZ, L / 2 + Math.max(margin, lwL * 0.45));
  }

  if (config.hasPool) {
    const poolL = config.poolLengthM ?? 8.0;
    const poolW = config.poolWidthM ?? 3.6;
    const poolBackZ = L / 2 + 1.85 + poolW + 1.5;
    minX = Math.min(minX, -poolL / 2 - 1.8);
    maxX = Math.max(maxX, poolL / 2 + 1.8);
    maxZ = Math.max(maxZ, poolBackZ);
  }

  return { minX, maxX, minZ, maxZ };
}

/**
 * Evaluates target carved elevation Y (m) and zone kind at local (x, z) for both
 * exact Cut & Fill volume integration AND real 3D terrain mesh carving!
 */
export function evaluateCarvedTargetAt(
  x: number,
  z: number,
  config: BuildingConfig,
  origY: number,
  phase = 8,
): { targetY: number; zone: CutFillZoneKind } {
  const W = config.widthM;
  const L = config.lengthM;
  const basementH = config.hasBasement ? 2.65 : 0;
  const raftT = config.foundationType === 'strip' ? 0.25 : config.raftThicknessMm / 1000;
  const xpsT = config.foundationXpsThicknessMm / 1000;
  const foundExcavDepth =
    config.foundationType === 'strip'
      ? Math.max(0.85, config.foundationDepthMm / 1000)
      : raftT + xpsT + 0.35;
  const buildingCutY = -(basementH + foundExcavDepth);

  // 1. Main building + basement / foundation pit (+0.55m working over-dig)
  if (Math.abs(x) <= W / 2 + 0.55 && Math.abs(z) <= L / 2 + 0.55) {
    return { targetY: buildingCutY, zone: 'building' };
  }

  // 2. Swimming pool carved basin (behind south terrace)
  if (config.hasPool) {
    const poolL = config.poolLengthM ?? 8.0;
    const poolW = config.poolWidthM ?? 3.6;
    const pzMin = L / 2 + 1.55;
    const pzMax = L / 2 + 1.85 + poolW + 0.35;
    if (Math.abs(x) <= poolL / 2 + 0.35 && z >= pzMin && z <= pzMax) {
      return { targetY: -1.72, zone: 'pool' };
    }
  }

  // 3. Attached garage foundation pad
  if (config.hasGarage) {
    const gw = config.garageWidthM ?? 4.2;
    const gl = Math.min(L, 6.2);
    const gxMin = (config.garageSide ?? 'west') === 'west' ? -W / 2 - gw - 0.35 : W / 2;
    const gxMax = (config.garageSide ?? 'west') === 'west' ? -W / 2 : W / 2 + gw + 0.35;
    if (x >= gxMin && x <= gxMax && z >= -L / 2 - 0.35 && z <= -L / 2 + gl + 0.35) {
      return { targetY: -0.68, zone: 'garage' };
    }
  }

  // 4. Optional L-Wing foundation pad
  if (config.hasLWing) {
    const lwW = config.lWingWidthM ?? 5.0;
    const lwL = config.lWingLengthM ?? 4.8;
    const lxMin = (config.lWingSide ?? 'east') === 'west' ? -W / 2 - lwW - 0.35 : W / 2;
    const lxMax = (config.lWingSide ?? 'east') === 'west' ? -W / 2 : W / 2 + lwW + 0.35;
    const lzMin = L / 2 - lwL - 0.35;
    const lzMax = L / 2 + 0.4;
    if (x >= lxMin && x <= lxMax && z >= lzMin && z <= lzMax) {
      return { targetY: -foundExcavDepth, zone: 'lwing' };
    }
  }

  // 5. Leveled yard / terrace plateau inside retaining walls
  const bounds = getCarvedPlateauBounds(config);
  const padY = -0.06;
  if (x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ) {
    // At Phase 0..1 only cut down (don't show finished fill yet); at Phase 2+ show leveled terrace pad
    if (phase <= 1) {
      return { targetY: Math.min(origY, padY), zone: 'yard' };
    }
    return { targetY: padY, zone: 'yard' };
  }

  return { targetY: origY, zone: 'natural' };
}

/**
 * Evaluates smooth carved 3D vertex elevation for buildBuilding3D.ts terrain mesh
 * (smoothly transitions outside retaining plateau while sharply recessing basement & pool!).
 */
export function evaluateCarved3DMeshVertexY(
  vx: number,
  vz: number,
  config: BuildingConfig,
  visiblePhase: number,
): { y: number; cutDepthM: number; fillDepthM: number } {
  const origY = evaluateNaturalTerrainY(vx, vz, config);
  if (visiblePhase < 1) {
    return { y: origY, cutDepthM: 0, fillDepthM: 0 };
  }

  const bounds = getCarvedPlateauBounds(config);
  const dxOut = Math.max(0, bounds.minX - vx, vx - bounds.maxX);
  const dzOut = Math.max(0, bounds.minZ - vz, vz - bounds.maxZ);
  const distOut = Math.hypot(dxOut, dzOut);
  const blendWidth = 1.9;

  if (distOut >= blendWidth) {
    return { y: origY, cutDepthM: 0, fillDepthM: 0 };
  }

  const { targetY, zone } = evaluateCarvedTargetAt(vx, vz, config, origY, visiblePhase);
  let y = targetY;

  if (zone === 'natural' && distOut < blendWidth) {
    // Smooth embankment transition just outside the retaining wall plateau
    const padY = -0.06;
    const t = distOut / blendWidth;
    const smooth = t * t * (3 - 2 * t);
    const edgeY = visiblePhase <= 1 ? Math.min(origY, padY) : padY;
    y = edgeY + (origY - edgeY) * smooth;
  }

  return {
    y,
    cutDepthM: Math.max(0, origY - y),
    fillDepthM: Math.max(0, y - origY),
  };
}

/**
 * Computes full engineering Cut & Fill karst excavation volumes, haulage truck trips,
 * perimeter N/S/E/W AB retaining walls with heights & steel/concrete quantities,
 * Zadar County pricing, and 2D heatmap + slope cross-section profile!
 */
export function computeCutAndFillReport(
  config: BuildingConfig,
  options?: CutFillOptions,
): CutAndFillReport {
  const zSpec = ZADAR_ZONES[options?.zadarZone ?? config.siteLocation?.detectedZadarZone ?? 'zadar_2'];
  const zIdx = zSpec.laborIndex;
  const soil = SOIL_CLASSES[config.soilClass];
  const reuseCrushed = options?.reuseCrushedStoneOnSite ?? true;

  const bounds = getCarvedPlateauBounds(config);
  const padExtra = 3.2;
  const gridMinX = bounds.minX - padExtra;
  const gridMaxX = bounds.maxX + padExtra;
  const gridMinZ = bounds.minZ - padExtra;
  const gridMaxZ = bounds.maxZ + padExtra;

  const cols = 34;
  const rows = 34;
  const spanX = gridMaxX - gridMinX;
  const spanZ = gridMaxZ - gridMinZ;
  const cellW = spanX / cols;
  const cellD = spanZ / rows;
  const cellAreaM2 = cellW * cellD;

  let cutBuildingM3 = 0;
  let cutPoolM3 = 0;
  let cutYardM3 = 0;
  let totalFillM3 = 0;
  let topsoilM3 = 0;
  let karstHammerM3 = 0;
  let deepRockBlastM3 = 0;
  let maxCutDepthM = 0;
  let maxFillDepthM = 0;

  const heatmapCells: CutFillHeatmapCell[] = [];

  for (let r = 0; r < rows; r++) {
    const z = gridMinZ + (r + 0.5) * cellD;
    for (let c = 0; c < cols; c++) {
      const x = gridMinX + (c + 0.5) * cellW;
      const origY = evaluateNaturalTerrainY(x, z, config);
      const { targetY, zone } = evaluateCarvedTargetAt(x, z, config, origY, 8);
      const deltaM = origY - targetY; // + = cut, - = fill

      if (zone !== 'natural') {
        if (deltaM > 0.01) {
          const vol = deltaM * cellAreaM2;
          if (deltaM > maxCutDepthM) maxCutDepthM = deltaM;

          if (zone === 'pool') cutPoolM3 += vol;
          else if (zone === 'yard') cutYardM3 += vol;
          else cutBuildingM3 += vol;

          // Realistic Zadar karst depth stratification (humus -> vapnenac pikamer -> duboki živi kamen)
          if (config.soilClass === 'A') {
            const top = Math.min(deltaM, 0.3);
            const mid = Math.max(0, Math.min(deltaM, 2.2) - 0.3);
            const deep = Math.max(0, deltaM - 2.2);
            topsoilM3 += top * cellAreaM2;
            karstHammerM3 += mid * cellAreaM2;
            deepRockBlastM3 += deep * cellAreaM2;
          } else if (config.soilClass === 'B') {
            const top = Math.min(deltaM, 0.75);
            const mid = Math.max(0, deltaM - 0.75);
            topsoilM3 += top * cellAreaM2;
            karstHammerM3 += mid * cellAreaM2;
          } else {
            topsoilM3 += deltaM * cellAreaM2;
          }
        } else if (deltaM < -0.01) {
          const fillDepth = -deltaM;
          if (fillDepth > maxFillDepthM) maxFillDepthM = fillDepth;
          totalFillM3 += fillDepth * cellAreaM2;
        }
      }

      heatmapCells.push({
        col: c,
        row: r,
        x: Number(x.toFixed(2)),
        z: Number(z.toFixed(2)),
        origY: Number(origY.toFixed(2)),
        targetY: Number(targetY.toFixed(2)),
        deltaM: Number(deltaM.toFixed(2)),
        zone,
      });
    }
  }

  cutBuildingM3 = Math.round(cutBuildingM3);
  cutPoolM3 = Math.round(cutPoolM3);
  cutYardM3 = Math.round(cutYardM3);
  const totalCutM3 = cutBuildingM3 + cutPoolM3 + cutYardM3;
  totalFillM3 = Math.round(totalFillM3);
  topsoilM3 = Math.round(topsoilM3);
  karstHammerM3 = Math.round(karstHammerM3);
  deepRockBlastM3 = Math.round(deepRockBlastM3);

  // Material reuse & haulage balance (bulking factor 1.32 for Dalmatian limestone karst)
  const bulkingFactor =
    config.soilClass === 'A' ? 1.32 : config.soilClass === 'B' ? 1.22 : 1.15;
  const reusableRockM3 = reuseCrushed
    ? Math.round((karstHammerM3 + deepRockBlastM3) * 0.75 + topsoilM3 * 0.35)
    : 0;
  const reusedOnSiteM3 = Math.min(totalFillM3, reusableRockM3);
  const importTamponM3 = Math.max(0, totalFillM3 - reusedOnSiteM3);
  const surplusBankM3 = Math.max(0, totalCutM3 - reusedOnSiteM3);
  const exportLooseM3 = Math.round(surplusBankM3 * bulkingFactor);
  const dumpTruckTrips12m3 = exportLooseM3 > 0 ? Math.ceil(exportLooseM3 / 12) : 0;

  // -------------------------------------------------------------------------
  // AUTOMATIC PERIMETER AB RETAINING WALLS (N / S / E / W around plateau)
  // -------------------------------------------------------------------------
  const padY = -0.06;
  const retainingWalls: RetainingWallSegment[] = [];
  const sides: Array<{
    side: 'north' | 'south' | 'east' | 'west';
    labelHr: string;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
  }> = [
    {
      side: 'north',
      labelHr: 'Sjever (N)',
      x1: bounds.minX,
      z1: bounds.minZ,
      x2: bounds.maxX,
      z2: bounds.minZ,
    },
    {
      side: 'south',
      labelHr: 'Jug (S)',
      x1: bounds.minX,
      z1: bounds.maxZ,
      x2: bounds.maxX,
      z2: bounds.maxZ,
    },
    {
      side: 'west',
      labelHr: 'Zapad (W)',
      x1: bounds.minX,
      z1: bounds.minZ,
      x2: bounds.minX,
      z2: bounds.maxZ,
    },
    {
      side: 'east',
      labelHr: 'Istok (E)',
      x1: bounds.maxX,
      z1: bounds.minZ,
      x2: bounds.maxX,
      z2: bounds.maxZ,
    },
  ];

  const minRetainThresholdM = 0.52;
  for (const s of sides) {
    const segLen = Math.hypot(s.x2 - s.x1, s.z2 - s.z1);
    const nSamples = Math.max(8, Math.round(segLen));
    const diffs: number[] = [];
    const origYs: number[] = [];
    for (let i = 0; i <= nSamples; i++) {
      const t = i / nSamples;
      const sx = s.x1 + (s.x2 - s.x1) * t;
      const sz = s.z1 + (s.z2 - s.z1) * t;
      const oy = evaluateNaturalTerrainY(sx, sz, config);
      origYs.push(oy);
      diffs.push(oy - padY);
    }

    // Check uphill cut retention (terrain above pad) & downhill fill retention (terrain below pad)
    const maxPos = Math.max(...diffs);
    const maxNeg = Math.max(...diffs.map((d) => -d));
    const role: 'uphill_cut' | 'downhill_fill' | null =
      maxPos >= minRetainThresholdM
        ? 'uphill_cut'
        : maxNeg >= minRetainThresholdM
          ? 'downhill_fill'
          : null;
    if (!role) continue;

    // Extract active span indices where |diff| >= 0.35 m
    let iStart = -1;
    let iEnd = -1;
    for (let i = 0; i <= nSamples; i++) {
      const h = role === 'uphill_cut' ? diffs[i] : -diffs[i];
      if (h >= 0.32) {
        if (iStart === -1) iStart = i;
        iEnd = i;
      }
    }
    if (iStart === -1 || iEnd <= iStart) continue;

    const t0 = iStart / nSamples;
    const t1 = iEnd / nSamples;
    const wx1 = Number((s.x1 + (s.x2 - s.x1) * t0).toFixed(2));
    const wz1 = Number((s.z1 + (s.z2 - s.z1) * t0).toFixed(2));
    const wx2 = Number((s.x1 + (s.x2 - s.x1) * t1).toFixed(2));
    const wz2 = Number((s.z1 + (s.z2 - s.z1) * t1).toFixed(2));
    const wallLenM = Number(Math.hypot(wx2 - wx1, wz2 - wz1).toFixed(1));
    if (wallLenM < 2.2) continue;

    const activeHs: number[] = [];
    for (let i = iStart; i <= iEnd; i++) {
      const h = role === 'uphill_cut' ? diffs[i] : -diffs[i];
      activeHs.push(Math.max(0.45, h + 0.15));
    }
    const minH = Number(Math.min(...activeHs).toFixed(2));
    const maxH = Number(Math.max(...activeHs).toFixed(2));
    const avgH = Number((activeHs.reduce((a, b) => a + b, 0) / activeHs.length).toFixed(2));

    const thicknessMm = Math.max(
      config.retainingWallThicknessMm,
      maxH >= 2.5 ? 300 : maxH >= 1.5 ? 250 : 200,
    );
    const stemT = thicknessMm / 1000;
    // L-footing heel width (~0.65 * avgH, min 0.9m) × 0.35m thick + stem volume
    const footingArea = Math.max(0.9, avgH * 0.65) * 0.35;
    const stemArea = avgH * stemT;
    const concreteM3 = Number(((stemArea + footingArea) * wallLenM).toFixed(1));
    const rebarKg = Math.round(concreteM3 * 115); // 115 kg/m³ B500B for cantilever retaining wall
    const drainageM = Number(wallLenM.toFixed(1));

    // Realistic Zadar 2025/2026 AB retaining wall cost: concrete C25/30 + formwork + B500B rebar + waterproofing
    const costEurExclVat = Math.round(
      (concreteM3 * 165 + wallLenM * avgH * 2 * 44 + rebarKg * 1.95 + wallLenM * avgH * 24) * zIdx,
    );

    retainingWalls.push({
      id: `rw-${s.side}`,
      side: s.side,
      sideLabelHr: s.labelHr,
      role,
      roleLabelHr:
        role === 'uphill_cut' ? 'Usjek (pridržava brdo)' : 'Nasip (pridržava terasu/bazen)',
      x1: wx1,
      z1: wz1,
      x2: wx2,
      z2: wz2,
      startTerrainY: Number(origYs[iStart].toFixed(2)),
      endTerrainY: Number(origYs[iEnd].toFixed(2)),
      padY,
      lengthM: wallLenM,
      minHeightM: minH,
      maxHeightM: maxH,
      avgHeightM: avgH,
      thicknessMm,
      concreteM3,
      rebarKg,
      drainageM,
      costEurExclVat,
      costEurInclVat: Math.round(costEurExclVat * 1.25),
    });
  }

  const totalRetainingWallLengthM = Number(
    retainingWalls.reduce((s, w) => s + w.lengthM, 0).toFixed(1),
  );
  const totalRetainingConcreteM3 = Number(
    retainingWalls.reduce((s, w) => s + w.concreteM3, 0).toFixed(1),
  );
  const totalRetainingRebarKg = retainingWalls.reduce((s, w) => s + w.rebarKg, 0);

  // -------------------------------------------------------------------------
  // ZADAR COUNTY 2025/2026 PRICING (EUR excl. & incl. 25% VAT)
  // -------------------------------------------------------------------------
  const karstRateUsedEurM3 = options?.customKarstRateEurM3 ?? soil.excavationEurM3;
  const topsoilRate = config.soilClass === 'A' ? 20 : Math.min(26, karstRateUsedEurM3);
  const deepBlastRate = Math.round(karstRateUsedEurM3 * 1.3);

  const excavationCostExclVatEur = Math.round(
    (topsoilM3 * topsoilRate +
      karstHammerM3 * karstRateUsedEurM3 +
      deepRockBlastM3 * deepBlastRate) *
      zIdx,
  );

  // Haulage of surplus rock/spoil (~14.5 €/m³ loose to Diklo/reciklaža) + site crushing/compaction of reused rock (~11 €/m³) + imported tampon 0-63mm (~26 €/m³ ugrađeno)
  const haulageAndTamponExclVatEur = Math.round(
    (exportLooseM3 * 14.5 + reusedOnSiteM3 * 11 + importTamponM3 * 26) * zIdx,
  );

  const retainingWallsExclVatEur = retainingWalls.reduce((s, w) => s + w.costEurExclVat, 0);
  const drainageAndGeotextileExclVatEur = Math.round(
    (totalRetainingWallLengthM * 42 + (config.hasBasement ? (config.widthM + config.lengthM) * 2 * 38 : 0)) *
      zIdx,
  );

  const totalExclVatEur =
    excavationCostExclVatEur +
    haulageAndTamponExclVatEur +
    retainingWallsExclVatEur +
    drainageAndGeotextileExclVatEur;
  const totalInclVatEur = Math.round(totalExclVatEur * 1.25);

  // -------------------------------------------------------------------------
  // STEEPEST-SLOPE CROSS-SECTION PROFILE (for clean 2D elevation chart)
  // -------------------------------------------------------------------------
  const useEW =
    config.siteLocation
      ? Math.abs(Math.sin(((config.siteLocation.slopeAspectDeg - config.siteLocation.buildingRotationDeg) * Math.PI) / 180)) >
        Math.abs(Math.cos(((config.siteLocation.slopeAspectDeg - config.siteLocation.buildingRotationDeg) * Math.PI) / 180))
      : config.slopeDirection === 'east_west';

  const profileSamples: SlopeProfileSample[] = [];
  const pMin = useEW ? gridMinX : gridMinZ;
  const pMax = useEW ? gridMaxX : gridMaxZ;
  const nProf = 48;
  for (let i = 0; i <= nProf; i++) {
    const coord = pMin + ((pMax - pMin) * i) / nProf;
    const px = useEW ? coord : 0;
    const pz = useEW ? 0 : coord;
    const origY = evaluateNaturalTerrainY(px, pz, config);
    const { targetY, zone } = evaluateCarvedTargetAt(px, pz, config, origY, 8);
    profileSamples.push({
      distM: Number((coord - pMin).toFixed(1)),
      origY: Number(origY.toFixed(2)),
      carvedY: Number(targetY.toFixed(2)),
      zone,
    });
  }

  return {
    plateauBounds: bounds,
    cutBuildingM3,
    cutPoolM3,
    cutYardM3,
    totalCutM3,
    topsoilM3,
    karstHammerM3,
    deepRockBlastM3,
    totalFillM3,
    reusedOnSiteM3,
    exportLooseM3,
    dumpTruckTrips12m3,
    importTamponM3,
    maxCutDepthM: Number(maxCutDepthM.toFixed(2)),
    maxFillDepthM: Number(maxFillDepthM.toFixed(2)),
    retainingWalls,
    totalRetainingWallLengthM,
    totalRetainingConcreteM3,
    totalRetainingRebarKg,
    excavationCostExclVatEur,
    haulageAndTamponExclVatEur,
    retainingWallsExclVatEur,
    drainageAndGeotextileExclVatEur,
    totalExclVatEur,
    totalInclVatEur,
    soilLabel: soil.name,
    karstRateUsedEurM3,
    heatmapCols: cols,
    heatmapRows: rows,
    heatmapSpanX: Number(spanX.toFixed(1)),
    heatmapSpanZ: Number(spanZ.toFixed(1)),
    heatmapCells,
    profileAxisLabel: useEW ? 'Presjek Zapad → Istok (X)' : 'Presjek Sjever → Jug (Z)',
    profileSamples,
  };
}

export function exportCutAndFillCsv(report: CutAndFillReport, projectName: string): void {
  const rows: string[][] = [
    ['Kategorija', 'Stavka', 'Količina', 'Jedinica', 'Iznos (EUR bez PDV)', 'Iznos (EUR s PDV)'],
    [
      'ISKOP (CUT)',
      `Iskop temeljna jama / podrum / objekt (${report.soilLabel})`,
      String(report.cutBuildingM3),
      'm³',
      '',
      '',
    ],
    ['ISKOP (CUT)', 'Iskop za bazen u terenu', String(report.cutPoolM3), 'm³', '', ''],
    ['ISKOP (CUT)', 'Planiranje i usjek okućnice/terase', String(report.cutYardM3), 'm³', '', ''],
    [
      'ISKOP (CUT)',
      `Ukupno iskop (Humus ${report.topsoilM3} + Pikamer ${report.karstHammerM3} + Duboki krš ${report.deepRockBlastM3} m³)`,
      String(report.totalCutM3),
      'm³',
      String(report.excavationCostExclVatEur),
      String(Math.round(report.excavationCostExclVatEur * 1.25)),
    ],
    [
      'ODVOZ / NASIP',
      `Odvoz viška kamena (${report.dumpTruckTrips12m3} kipera) + tampon (${report.importTamponM3} m³)`,
      String(report.exportLooseM3),
      'm³',
      String(report.haulageAndTamponExclVatEur),
      String(Math.round(report.haulageAndTamponExclVatEur * 1.25)),
    ],
    ...report.retainingWalls.map((rw) => [
      'POTPORNI ZID',
      `AB potporni zid ${rw.sideLabelHr} — ${rw.roleLabelHr} (H ${rw.minHeightM}–${rw.maxHeightM} m, d=${rw.thicknessMm} mm)`,
      String(rw.lengthM),
      'm',
      String(rw.costEurExclVat),
      String(rw.costEurInclVat),
    ]),
    [
      'DRENAŽA',
      'Drenažne cijevi Ø110, batuda, čepasta folija i geotekstil',
      String(report.totalRetainingWallLengthM),
      'm',
      String(report.drainageAndGeotextileExclVatEur),
      String(Math.round(report.drainageAndGeotextileExclVatEur * 1.25)),
    ],
    [
      'UKUPNO',
      'Sveukupno zemljani radovi, iskop u kršu i AB potporni zidovi',
      '',
      '',
      String(report.totalExclVatEur),
      String(report.totalInclVatEur),
    ],
  ];

  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(projectName || 'projekt').replace(/\s+/g, '_')}_cut_and_fill_krs.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
