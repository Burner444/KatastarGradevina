import * as THREE from 'three';
import { computeSolarState } from '../scene/solar';
import { worldToLocalPoint } from './neighbors';
import type { BuildingConfig, SolarSeason } from '../types/building';

export interface SunHoursCell {
  x: number;
  z: number;
  hours: number;
  zone: 'pool' | 'terrace';
  blockedByNeighbor: boolean;
  blockedByOwnBuilding: boolean;
}

export interface SunHoursHeatmapReport {
  season: SolarSeason;
  seasonLabel: string;
  maxPossibleHours: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  cols: number;
  rows: number;
  cells: SunHoursCell[];
  poolAvgHours: number;
  poolMaxHours: number;
  poolMinHours: number;
  terraceAvgHours: number;
  /** Percentage of pool + terrace area receiving >= 6 hours of direct sun (or >= 3h in winter) */
  wellSunlitPct: number;
  neighborShadowLossHours: number;
  ownShadowLossHours: number;
  verdict: string;
}

interface AxisBoxObstacle {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'own' | 'pergola' | 'neighbor';
  /** 1.0 = opaque wall/building, 0.55 = bioclimatic louvre pergola */
  opacity: number;
}

/** Fast Slab Ray-AABB intersection test (origin -> dir, t > 0.05) */
function rayHitsBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  b: AxisBoxObstacle,
): boolean {
  let tmin = 0.05;
  let tmax = 220;

  const axes: [number, number, number, number][] = [
    [ox, dx, b.minX, b.maxX],
    [oy, dy, b.minY, b.maxY],
    [oz, dz, b.minZ, b.maxZ],
  ];

  for (const [o, d, bMin, bMax] of axes) {
    if (Math.abs(d) < 1e-6) {
      if (o < bMin || o > bMax) return false;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return tmax >= 0.05;
}

/** Collects real 3D shadow-casting obstacles (main building, L-wing, garage, pergola, OSM neighbors) */
function collectShadowObstacles(config: BuildingConfig): AxisBoxObstacle[] {
  const obstacles: AxisBoxObstacle[] = [];
  const W = config.widthM;
  const L = config.lengthM;
  const slabT = config.slabThicknessMm / 1000;
  const storyStep = config.floorHeightM + slabT;
  const eaveY = config.floors * storyStep;
  const roofRise =
    config.roofShape === 'flat'
      ? 0.58
      : Math.tan((config.roofPitchDeg * Math.PI) / 180) * (L * 0.5);
  const totalH = eaveY + roofRise * 0.65;
  const facadeInsT = config.facadeInsulation !== 'none' ? config.facadeInsulationThicknessMm / 1000 : 0;

  // 1. Main building volume
  obstacles.push({
    minX: -(W / 2 + facadeInsT),
    maxX: W / 2 + facadeInsT,
    minY: 0,
    maxY: totalH,
    minZ: -(L / 2 + facadeInsT),
    maxZ: L / 2 + facadeInsT,
    kind: 'own',
    opacity: 1.0,
  });

  // 2. L-shape courtyard wing projecting South
  if (config.hasLWing) {
    const lwW = Math.min(W * 0.55, config.lWingWidthM ?? 4.8);
    const lwL = config.lWingLengthM ?? 4.5;
    const lwSide = config.lWingSide ?? 'east';
    const lwSign = lwSide === 'east' ? 1 : -1;
    const cx = lwSign * (W / 2 - lwW / 2);
    const cz = L / 2 + facadeInsT + lwL / 2 - 0.04;
    obstacles.push({
      minX: cx - lwW / 2,
      maxX: cx + lwW / 2,
      minY: 0,
      maxY: storyStep + 0.35,
      minZ: cz - lwL / 2,
      maxZ: cz + lwL / 2,
      kind: 'own',
      opacity: 1.0,
    });
  }

  // 3. Attached side garage
  if (config.hasGarage) {
    const gW = config.garageWidthM ?? 4.2;
    const gL = Math.min(L, 6.4);
    const gSign = config.garageSide === 'east' ? 1 : -1;
    const cx = gSign * (W / 2 + facadeInsT + gW / 2);
    obstacles.push({
      minX: cx - gW / 2,
      maxX: cx + gW / 2,
      minY: 0,
      maxY: Math.min(storyStep, 3.1),
      minZ: -gL / 2,
      maxZ: gL / 2,
      kind: 'own',
      opacity: 1.0,
    });
  }

  // 4. Bioclimatic pergola canopy over south patio (partial shade opacity = 0.65)
  if (config.hasPergola) {
    const lwW = config.hasLWing ? Math.min(W * 0.55, config.lWingWidthM ?? 4.8) : 0;
    const lwSide = config.lWingSide ?? 'east';
    const pergW = Math.min(5.2, config.hasLWing ? W - lwW - 0.5 : W * 0.62);
    const pergD = 3.2;
    const pergX = config.hasLWing
      ? lwSide === 'east'
        ? -(lwW / 2 + 0.2)
        : lwW / 2 + 0.2
      : 0;
    const pergZ = L / 2 + facadeInsT + pergD / 2;
    const pergH = Math.min(config.floorHeightM - 0.05, 2.75);
    obstacles.push({
      minX: pergX - pergW / 2,
      maxX: pergX + pergW / 2,
      minY: pergH - 0.22,
      maxY: pergH + 0.08,
      minZ: pergZ - pergD / 2,
      maxZ: pergZ + pergD / 2,
      kind: 'pergola',
      opacity: 0.65,
    });
  }

  // 5. Real OpenStreetMap neighbor buildings around Zadar parcel
  const site = config.siteLocation;
  if (site?.neighborBuildings && site.neighborBuildings.length > 0 && site.showNeighborsIn3D !== false) {
    const rotDeg = site.buildingRotationDeg ?? 0;
    for (const nb of site.neighborBuildings) {
      if (!nb.footprintWorldM || nb.footprintWorldM.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [we, ws] of nb.footprintWorldM) {
        const [lx, lz] = worldToLocalPoint(we, ws, rotDeg);
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (lz < minZ) minZ = lz;
        if (lz > maxZ) maxZ = lz;
      }
      if (!Number.isFinite(minX)) continue;
      obstacles.push({
        minX,
        maxX,
        minY: -2,
        maxY: Math.max(3.5, nb.heightM),
        minZ,
        maxZ,
        kind: 'neighbor',
        opacity: 1.0,
      });
    }
  }

  return obstacles;
}

/** Computes exact outdoor bounds covering the south terrace + pool deck */
export function getPoolAndTerraceBounds(config: BuildingConfig): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  poolBox: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
} {
  const W = config.widthM;
  const L = config.lengthM;
  const facadeInsT = config.facadeInsulation !== 'none' ? config.facadeInsulationThicknessMm / 1000 : 0;
  const lwW = config.hasLWing ? Math.min(W * 0.55, config.lWingWidthM ?? 4.8) : 0;
  const lwL = config.hasLWing ? config.lWingLengthM ?? 4.5 : 0;
  const lwSide = config.lWingSide ?? 'east';

  // South terrace deck
  let minX = -(W * 0.42);
  let maxX = W * 0.42;
  const minZ = L / 2 + facadeInsT + 0.15;
  let maxZ = minZ + 3.2;

  let poolBox: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  if (config.hasPool) {
    const pL = config.poolLengthM ?? 8.5;
    const pW = config.poolWidthM ?? 4.0;
    const poolCenterX = config.hasLWing
      ? lwSide === 'east'
        ? -Math.min(1.8, lwW * 0.35)
        : Math.min(1.8, lwW * 0.35)
      : 0;
    const poolCenterZ = L / 2 + facadeInsT + Math.max(3.6, lwL + 0.6) + pW / 2;
    poolBox = {
      minX: poolCenterX - pL / 2,
      maxX: poolCenterX + pL / 2,
      minZ: poolCenterZ - pW / 2,
      maxZ: poolCenterZ + pW / 2,
    };
    minX = Math.min(minX, poolBox.minX - 1.4);
    maxX = Math.max(maxX, poolBox.maxX + 1.4);
    maxZ = Math.max(maxZ, poolBox.maxZ + 1.4);
  }

  return { minX, maxX, minZ, maxZ, poolBox };
}

/**
 * Computes direct sunlight hours heatmap across the 3D pool & terrace deck
 * by ray-casting 29 solar angles (06:00 → 20:00, 0.5h step) against the building,
 * pergola, and real OSM neighbor buildings!
 */
export function computeSunHoursHeatmap(
  config: BuildingConfig,
  season: SolarSeason = 'summer',
): SunHoursHeatmapReport {
  const obstacles = collectShadowObstacles(config);
  const { minX, maxX, minZ, maxZ, poolBox } = getPoolAndTerraceBounds(config);

  const spanX = Math.max(2, maxX - minX);
  const spanZ = Math.max(2, maxZ - minZ);
  const cols = Math.max(12, Math.min(28, Math.round(spanX * 1.8)));
  const rows = Math.max(10, Math.min(24, Math.round(spanZ * 1.8)));

  // Precompute solar direction unit vectors for 06:00 .. 20:00 at 0.5h step
  const stepH = 0.5;
  const sunDirs: [number, number, number][] = [];
  for (let h = 6.0; h <= 20.0 + 1e-6; h += stepH) {
    const s = computeSolarState(h, season, config.climateZone, 40, config.siteLocation);
    if (s.elevationDeg >= 6) {
      const len = Math.hypot(s.position[0], s.position[1], s.position[2]) || 1;
      sunDirs.push([s.position[0] / len, s.position[1] / len, s.position[2] / len]);
    }
  }
  const maxPossibleHours = Number((sunDirs.length * stepH).toFixed(1));

  const cells: SunHoursCell[] = [];
  let poolSum = 0;
  let poolCount = 0;
  let poolMax = 0;
  let poolMin = 99;
  let terraceSum = 0;
  let terraceCount = 0;
  let wellSunlitCount = 0;
  let neighborLostTotal = 0;
  let ownLostTotal = 0;

  const targetSunThreshold = season === 'winter' ? 3.0 : 6.0;
  const sampleY = 0.25;

  for (let r = 0; r < rows; r++) {
    const z = minZ + ((r + 0.5) / rows) * spanZ;
    for (let c = 0; c < cols; c++) {
      const x = minX + ((c + 0.5) / cols) * spanX;
      const inPool =
        poolBox !== null &&
        x >= poolBox.minX &&
        x <= poolBox.maxX &&
        z >= poolBox.minZ &&
        z <= poolBox.maxZ;

      let directH = 0;
      let cellNeighborBlocked = false;
      let cellOwnBlocked = false;
      let cellNeighborLoss = 0;
      let cellOwnLoss = 0;

      for (const [dx, dy, dz] of sunDirs) {
        let transmittance = 1.0;
        let hitNeighbor = false;
        let hitOwn = false;

        for (const ob of obstacles) {
          if (rayHitsBox(x, sampleY, z, dx, dy, dz, ob)) {
            if (ob.kind === 'neighbor') hitNeighbor = true;
            else hitOwn = true;
            transmittance = Math.min(transmittance, 1 - ob.opacity);
            if (transmittance <= 0.01) break;
          }
        }

        directH += stepH * transmittance;
        const loss = stepH * (1 - transmittance);
        if (loss > 0.01) {
          if (hitNeighbor) {
            cellNeighborBlocked = true;
            cellNeighborLoss += loss;
          } else if (hitOwn) {
            cellOwnBlocked = true;
            cellOwnLoss += loss;
          }
        }
      }

      const roundedH = Number(directH.toFixed(1));
      cells.push({
        x,
        z,
        hours: roundedH,
        zone: inPool ? 'pool' : 'terrace',
        blockedByNeighbor: cellNeighborBlocked,
        blockedByOwnBuilding: cellOwnBlocked,
      });

      if (inPool) {
        poolSum += roundedH;
        poolCount += 1;
        if (roundedH > poolMax) poolMax = roundedH;
        if (roundedH < poolMin) poolMin = roundedH;
      } else {
        terraceSum += roundedH;
        terraceCount += 1;
      }

      if (roundedH >= targetSunThreshold) wellSunlitCount += 1;
      neighborLostTotal += cellNeighborLoss;
      ownLostTotal += cellOwnLoss;
    }
  }

  const totalCells = Math.max(1, cells.length);
  const poolAvgHours = poolCount > 0 ? Number((poolSum / poolCount).toFixed(1)) : Number((terraceSum / Math.max(1, terraceCount)).toFixed(1));
  const terraceAvgHours = terraceCount > 0 ? Number((terraceSum / terraceCount).toFixed(1)) : poolAvgHours;
  const wellSunlitPct = Math.round((wellSunlitCount / totalCells) * 100);
  const neighborShadowLossHours = Number((neighborLostTotal / totalCells).toFixed(1));
  const ownShadowLossHours = Number((ownLostTotal / totalCells).toFixed(1));

  const seasonLabel =
    season === 'summer'
      ? 'Srpanj (Ljeto)'
      : season === 'winter'
        ? 'Prosinac (Zima)'
        : 'Ožujak / Rujan';

  const verdict =
    poolAvgHours >= (season === 'winter' ? 4.5 : 8.5)
      ? `Izvrsna osunčanost (${poolAvgHours} h/dan) — bazen i terasa primaju cjelodnevno jadransko sunce.`
      : neighborShadowLossHours >= 1.5
        ? `Susjedni objekti zaklanjaju ~${neighborShadowLossHours} h/dan — razmotri pomak bazena prema jugu/zapadu.`
        : `Uravnotežen omjer sunca (${poolAvgHours} h/dan) i ugodne sjene vlastite kuće/pergole.`;

  return {
    season,
    seasonLabel,
    maxPossibleHours,
    bounds: { minX, maxX, minZ, maxZ },
    cols,
    rows,
    cells,
    poolAvgHours,
    poolMaxHours: poolCount > 0 ? poolMax : terraceAvgHours,
    poolMinHours: poolCount > 0 ? poolMin : 0,
    terraceAvgHours,
    wellSunlitPct,
    neighborShadowLossHours,
    ownShadowLossHours,
    verdict,
  };
}

/** Maps direct sun hours ratio (0..1) into vivid architectural solar heatmap RGB */
function sunRatioToRgb(t: number): [number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  // 0.0 = Deep Shadow Blue (#1e3a8a) -> 0.35 = Cyan (#06b6d4) -> 0.6 = Lime/Yellow (#eab308) -> 0.85 = Warm Orange (#f97316) -> 1.0 = Solar Red (#ef4444)
  const stops: [number, [number, number, number]][] = [
    [0.0, [30, 58, 138]],
    [0.28, [6, 182, 212]],
    [0.55, [234, 179, 8]],
    [0.8, [249, 115, 22]],
    [1.0, [239, 68, 68]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (c >= t0 && c <= t1) {
      const f = (c - t0) / Math.max(1e-5, t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return [239, 68, 68];
}

/**
 * Renders the Sun-Hours Heatmap into a crisp smooth CanvasTexture with tile grid & hour labels
 * to overlay directly onto the 3D pool and terrace deck!
 */
export function createSunHoursHeatmapTexture(report: SunHoursHeatmapReport): THREE.CanvasTexture {
  const texW = 512;
  const texH = 512;
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext('2d')!;

  const cellW = texW / report.cols;
  const cellH = texH / report.rows;
  const maxRef = Math.max(4, report.maxPossibleHours);

  // Paint colored heatmap tiles
  for (let r = 0; r < report.rows; r++) {
    for (let c = 0; c < report.cols; c++) {
      const cell = report.cells[r * report.cols + c];
      const [rr, gg, bb] = sunRatioToRgb(cell.hours / maxRef);
      ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, 0.86)`;
      ctx.fillRect(c * cellW, r * cellH, Math.ceil(cellW), Math.ceil(cellH));

      // Subtle architectural tile grout lines
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(c * cellW, r * cellH, cellW, cellH);

      // Draw crisp hour label on every 3rd cell so user reads exact hours directly on 3D tiles!
      if (r % 3 === 1 && c % 3 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(cell.hours)}h`, c * cellW + cellW / 2, r * cellH + cellH / 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
