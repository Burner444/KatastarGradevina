import type { BuildingConfig, FloorplanOpening } from '../types/building';

/** Snaps any meter value cleanly to 10 cm (0.10 m) increments */
export function snapTo10cm(meters: number): number {
  return Math.round(meters * 10) / 10;
}

/** Snaps rotation angles cleanly to 1° or 5° increments */
export function snapAngleDeg(deg: number, step = 1): number {
  const snapped = Math.round(deg / step) * step;
  return ((snapped % 360) + 360) % 360;
}

export interface WindowDragMetrics {
  positionRatio: number;
  /** Distance from left facade corner to opening left jamb (m) */
  distLeftM: number;
  /** Distance from opening right jamb to right facade corner (m) */
  distRightM: number;
  /** Center position measured from left corner (m) */
  centerFromLeftM: number;
  /** True if opening enters corner tie-column zone */
  cornerWarning: boolean;
}

/**
 * Converts a dragged 3D signed offset along a facade wall (relative to wall center)
 * into a 10 cm snapped opening positionRatio plus exact live distances to both wall corners!
 */
export function computeWindowDragMetrics(
  opening: FloorplanOpening,
  wallSpanM: number,
  signedOffsetFromCenterM: number,
  tieColumnSizeMm: number,
): WindowDragMetrics {
  const halfW = opening.widthM / 2;
  const minClearance = 0.25;
  const minCenter = Math.min(wallSpanM / 2, halfW + minClearance);
  const maxCenter = Math.max(wallSpanM / 2, wallSpanM - halfW - minClearance);

  // Snap left-edge distance to 10 cm for clean architectural masonry modularity!
  const rawLeftEdge = wallSpanM / 2 + signedOffsetFromCenterM - halfW;
  const snappedLeftEdge = snapTo10cm(rawLeftEdge);
  const clampedCenter = Math.min(maxCenter, Math.max(minCenter, snappedLeftEdge + halfW));

  const distLeftM = Number(Math.max(0, clampedCenter - halfW).toFixed(2));
  const distRightM = Number(Math.max(0, wallSpanM - (clampedCenter + halfW)).toFixed(2));
  const positionRatio = Number(
    Math.min(0.92, Math.max(0.08, clampedCenter / Math.max(1, wallSpanM))).toFixed(4),
  );

  const tieMin = Math.max(0.2, tieColumnSizeMm / 1000) + 0.14;
  const cornerWarning = distLeftM < tieMin || distRightM < tieMin;

  return {
    positionRatio,
    distLeftM,
    distRightM,
    centerFromLeftM: Number(clampedCenter.toFixed(2)),
    cornerWarning,
  };
}

export interface ParcelGupLiveCheck {
  northM: number;
  southM: number;
  eastM: number;
  westM: number;
  minSideSetbackM: number;
  requiredSideM: number;
  requiredRoadM: number;
  rotationDeg: number;
  offsetX: number;
  offsetZ: number;
  isGupCompliant: boolean;
  violations: string[];
}

/**
 * Evaluates live GUP Zadar / Croatian spatial planning setbacks (3.0 m side / 5.0 m road)
 * as the user drags or rotates the building in 3D on the parcel!
 */
export function computeParcelGupCheck(
  config: BuildingConfig,
  offsetX: number,
  offsetZ: number,
  rotationDeg: number,
  facadeInsT: number,
): ParcelGupLiveCheck {
  const outerW = config.widthM + facadeInsT * 2;
  const outerL = config.lengthM + facadeInsT * 2;
  const requiredSideM = config.siteLocation?.setbackM ?? 3.0;
  const requiredRoadM = config.siteLocation?.roadSetbackM ?? 5.0;

  // Determine parcel bounding box in local scene meters
  const fallbackArea = Math.max(420, outerW * outerL * 3.2);
  let minPX = -Math.max(outerW / 2 + 3.6, (Math.sqrt(fallbackArea) * 1.05) / 2);
  let maxPX = -minPX;
  let minPZ = -Math.max(outerL / 2 + 4.2, fallbackArea / Math.max(10, maxPX - minPX) / 2);
  let maxPZ = -minPZ;

  const poly = config.siteLocation?.parcelPolygonWorldM;
  if (poly && poly.length >= 3) {
    let lx0 = Infinity;
    let lx1 = -Infinity;
    let lz0 = Infinity;
    let lz1 = -Infinity;
    for (const [x, z] of poly) {
      if (x < lx0) lx0 = x;
      if (x > lx1) lx1 = x;
      if (z < lz0) lz0 = z;
      if (z > lz1) lz1 = z;
    }
    if (Number.isFinite(lx0) && lx1 - lx0 > 4 && lz1 - lz0 > 4) {
      minPX = lx0;
      maxPX = lx1;
      minPZ = lz0;
      maxPZ = lz1;
    }
  } else if (config.siteLocation?.parcelWidthM && config.siteLocation?.parcelDepthM) {
    minPX = -config.siteLocation.parcelWidthM / 2;
    maxPX = config.siteLocation.parcelWidthM / 2;
    minPZ = -config.siteLocation.parcelDepthM / 2;
    maxPZ = config.siteLocation.parcelDepthM / 2;
  }

  // Compute rotated building footprint corners around (offsetX, offsetZ)
  const rad = (rotationDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const hw = outerW / 2;
  const hl = outerL / 2;
  const corners: [number, number][] = [
    [-hw, -hl],
    [hw, -hl],
    [hw, hl],
    [-hw, hl],
  ];

  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinZ = Infinity;
  let bMaxZ = -Infinity;
  for (const [cx, cz] of corners) {
    const rx = offsetX + cx * cosA - cz * sinA;
    const rz = offsetZ + cx * sinA + cz * cosA;
    if (rx < bMinX) bMinX = rx;
    if (rx > bMaxX) bMaxX = rx;
    if (rz < bMinZ) bMinZ = rz;
    if (rz > bMaxZ) bMaxZ = rz;
  }

  const westM = Number((bMinX - minPX).toFixed(2));
  const eastM = Number((maxPX - bMaxX).toFixed(2));
  const northM = Number((bMinZ - minPZ).toFixed(2)); // -Z is street/north frontage
  const southM = Number((maxPZ - bMaxZ).toFixed(2));

  const minSideSetbackM = Number(Math.min(westM, eastM, southM).toFixed(2));
  const violations: string[] = [];

  if (northM < requiredRoadM) {
    violations.push(`Sjever (ulica) ${northM.toFixed(1)} m < ${requiredRoadM.toFixed(1)} m`);
  }
  if (southM < requiredSideM) {
    violations.push(`Južna međa ${southM.toFixed(1)} m < ${requiredSideM.toFixed(1)} m`);
  }
  if (eastM < requiredSideM) {
    violations.push(`Istočna međa ${eastM.toFixed(1)} m < ${requiredSideM.toFixed(1)} m`);
  }
  if (westM < requiredSideM) {
    violations.push(`Zapadna međa ${westM.toFixed(1)} m < ${requiredSideM.toFixed(1)} m`);
  }

  return {
    northM,
    southM,
    eastM,
    westM,
    minSideSetbackM,
    requiredSideM,
    requiredRoadM,
    rotationDeg: snapAngleDeg(rotationDeg),
    offsetX: snapTo10cm(offsetX),
    offsetZ: snapTo10cm(offsetZ),
    isGupCompliant: violations.length === 0,
    violations,
  };
}
