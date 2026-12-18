import * as THREE from 'three';
import type { BuildingConfig } from '../types/building';

export interface DimensionMetrics {
  widthM: number;
  lengthM: number;
  eaveHeightM: number;
  ridgeHeightM: number;
  setbacksM: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
}

/**
 * Computes live architectural dimensions and true parcel setback distances
 * (using the imported DGU/custom polygon extents when available, or parcel area fallback).
 */
export function computeDimensionMetrics(
  config: BuildingConfig,
  eaveY: number,
  ridgeY: number,
  facadeInsT: number,
): DimensionMetrics {
  const outerW = Number((config.widthM + facadeInsT * 2).toFixed(2));
  const outerL = Number((config.lengthM + facadeInsT * 2).toFixed(2));

  // Derive parcel extents from real DGU cadastral polygon or siteLocation / default parcel footprint
  const fallbackArea = Math.max(420, outerW * outerL * 3.2);
  let parcelW = Math.max(outerW + 7.2, Math.sqrt(fallbackArea) * 1.05);
  let parcelL = Math.max(outerL + 8.4, fallbackArea / Math.max(10, parcelW));

  const poly = config.siteLocation?.parcelPolygonWorldM;
  if (poly && poly.length >= 3) {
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
    if (Number.isFinite(minX) && maxX - minX > 4 && maxZ - minZ > 4) {
      parcelW = maxX - minX;
      parcelL = maxZ - minZ;
    }
  } else if (config.siteLocation?.parcelWidthM && config.siteLocation?.parcelDepthM) {
    parcelW = config.siteLocation.parcelWidthM;
    parcelL = config.siteLocation.parcelDepthM;
  }

  const setbackX = Math.max(0.5, Number(((parcelW - outerW) / 2).toFixed(2)));
  const setbackZ = Math.max(0.5, Number(((parcelL - outerL) / 2).toFixed(2)));

  return {
    widthM: outerW,
    lengthM: outerL,
    eaveHeightM: Number(eaveY.toFixed(2)),
    ridgeHeightM: Number(ridgeY.toFixed(2)),
    setbacksM: {
      north: setbackZ,
      south: setbackZ,
      east: setbackX,
      west: setbackX,
    },
  };
}

function makeLabelSprite(
  text: string,
  accentHex: string,
  trackMat: <T extends THREE.Material>(m: T) => T,
  disposableTextures: THREE.Texture[],
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;

  // Sleek Porsche dark architectural pill with crisp mono typography
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const pad = 6;
  const r = 18;
  ctx.fillStyle = 'rgba(14, 17, 24, 0.92)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2, r);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = '#F4F5F7';
  ctx.font = '700 32px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  disposableTextures.push(tex);

  const mat = trackMat(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.35, 0.62, 1);
  sprite.renderOrder = 1002;
  return sprite;
}

/**
 * Builds crisp 3D architectural dimension lines & parcel setback indicators around the building:
 * - Total outer width (W) and length (L)
 * - Eave height (vijenac) and ridge height (sljeme)
 * - Setback lines from building corners to parcel boundaries (green if >= 3.0 m GUP compliant, red if < 3.0 m)
 */
export function buildDimensionLines3D(params: {
  config: BuildingConfig;
  eaveY: number;
  ridgeY: number;
  facadeInsT: number;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  disposableTextures: THREE.Texture[];
}): THREE.Group {
  const { config, eaveY, ridgeY, facadeInsT, trackGeom, trackMat, disposableTextures } = params;
  const group = new THREE.Group();
  group.name = 'ArchitecturalDimensions3D';
  group.visible = false; // Toggled in 0 ms via "Kote" button in Viewport3D!

  const m = computeDimensionMetrics(config, eaveY, ridgeY, facadeInsT);
  const halfW = m.widthM / 2;
  const halfL = m.lengthM / 2;

  const lineCopperMat = trackMat(
    new THREE.LineBasicMaterial({ color: '#E8663A', transparent: true, opacity: 0.95, depthTest: false }),
  );
  const lineSkyMat = trackMat(
    new THREE.LineBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.95, depthTest: false }),
  );
  const lineGreenMat = trackMat(
    new THREE.LineBasicMaterial({ color: '#34D399', transparent: true, opacity: 0.95, depthTest: false }),
  );
  const lineRedMat = trackMat(
    new THREE.LineBasicMaterial({ color: '#F87171', transparent: true, opacity: 0.95, depthTest: false }),
  );

  const addDimLine = (
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    tickDir: THREE.Vector3,
    label: string,
    accentHex: string,
    mat: THREE.LineBasicMaterial,
    labelOffset = new THREE.Vector3(0, 0.38, 0),
  ) => {
    const tick = tickDir.clone().normalize().multiplyScalar(0.24);
    const pts = [
      p1,
      p2,
      p1.clone().sub(tick),
      p1.clone().add(tick),
      p2.clone().sub(tick),
      p2.clone().add(tick),
    ];
    const geo = trackGeom(new THREE.BufferGeometry().setFromPoints(pts));
    const segs = new THREE.LineSegments(geo, mat);
    segs.renderOrder = 1001;
    group.add(segs);

    const mid = p1.clone().add(p2).multiplyScalar(0.5).add(labelOffset);
    const sprite = makeLabelSprite(label, accentHex, trackMat, disposableTextures);
    sprite.position.copy(mid);
    group.add(sprite);
  };

  const yFloor = 0.16;

  // 1. Total Width (South front)
  const zSouthDim = halfL + 1.15;
  addDimLine(
    new THREE.Vector3(-halfW, yFloor, zSouthDim),
    new THREE.Vector3(halfW, yFloor, zSouthDim),
    new THREE.Vector3(0, 0, 1),
    `Š ${m.widthM.toFixed(2)} m`,
    '#E8663A',
    lineCopperMat,
    new THREE.Vector3(0, 0.42, 0.2),
  );

  // 2. Total Length (West flank)
  const xWestDim = -halfW - 1.15;
  addDimLine(
    new THREE.Vector3(xWestDim, yFloor, -halfL),
    new THREE.Vector3(xWestDim, yFloor, halfL),
    new THREE.Vector3(1, 0, 0),
    `D ${m.lengthM.toFixed(2)} m`,
    '#E8663A',
    lineCopperMat,
    new THREE.Vector3(-0.2, 0.42, 0),
  );

  // 3. Eave Height (Vijenac) at South-East corner
  const xEave = halfW + 0.85;
  const zEave = halfL + 0.45;
  addDimLine(
    new THREE.Vector3(xEave, 0, zEave),
    new THREE.Vector3(xEave, m.eaveHeightM, zEave),
    new THREE.Vector3(1, 0, 0),
    `Vijenac +${m.eaveHeightM.toFixed(2)} m`,
    '#38BDF8',
    lineSkyMat,
    new THREE.Vector3(1.15, 0, 0),
  );

  // 4. Total Ridge Height (Sljeme) if pitched roof rises noticeably above eave
  if (m.ridgeHeightM - m.eaveHeightM >= 0.35) {
    const xRidge = halfW + 1.65;
    addDimLine(
      new THREE.Vector3(xRidge, 0, 0),
      new THREE.Vector3(xRidge, m.ridgeHeightM, 0),
      new THREE.Vector3(1, 0, 0),
      `Sljeme +${m.ridgeHeightM.toFixed(2)} m`,
      '#38BDF8',
      lineSkyMat,
      new THREE.Vector3(1.2, 0.2, 0),
    );
  }

  // 5. Parcel Setback Indicators (Međa East & North — green >= GUP setback, red if violated)
  const reqSideSetback = config.siteLocation?.setbackM ?? 3.0;
  const reqRoadSetback = config.siteLocation?.roadSetbackM ?? 5.0;
  const eastOk = m.setbacksM.east >= reqSideSetback;
  addDimLine(
    new THREE.Vector3(halfW, yFloor, -halfL * 0.45),
    new THREE.Vector3(halfW + m.setbacksM.east, yFloor, -halfL * 0.45),
    new THREE.Vector3(0, 0, 1),
    `Međa ${m.setbacksM.east.toFixed(1)} m`,
    eastOk ? '#34D399' : '#F87171',
    eastOk ? lineGreenMat : lineRedMat,
    new THREE.Vector3(0, 0.42, 0),
  );

  const northOk = m.setbacksM.north >= reqRoadSetback;
  addDimLine(
    new THREE.Vector3(0, yFloor, -halfL),
    new THREE.Vector3(0, yFloor, -halfL - m.setbacksM.north),
    new THREE.Vector3(1, 0, 0),
    `Ulica ${m.setbacksM.north.toFixed(1)} m`,
    northOk ? '#34D399' : '#F87171',
    northOk ? lineGreenMat : lineRedMat,
    new THREE.Vector3(0, 0.42, 0),
  );

  return group;
}
