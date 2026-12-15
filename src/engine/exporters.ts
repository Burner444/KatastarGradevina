import * as THREE from 'three';
import { MASONRY_CATALOG } from '../data/materials';
import type { BuildingConfig } from '../types/building';

function slugify(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'struktura-3d'
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports the active 3D building group as a binary glTF 2.0 (.GLB) model
 * ready for Blender, ArchiCAD, SketchUp, Rhino, Unreal, or Apple Quick Look!
 */
export async function exportBuildingToGlb(
  buildingGroup: THREE.Object3D,
  projectName: string,
): Promise<void> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      buildingGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          downloadBlob(blob, `${slugify(projectName)}.glb`);
          resolve();
        } else {
          const json = JSON.stringify(result);
          const blob = new Blob([json], { type: 'model/gltf+json' });
          downloadBlob(blob, `${slugify(projectName)}.gltf`);
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true },
    );
  });
}

/**
 * Generates an AutoCAD / ArchiCAD compatible ASCII DXF (R12/R2000) 2D floorplan
 * in real meters with structured architectural CAD layers:
 * ZIDOVI_VANJSKI, ZIDOVI_UNUTARNJI, OTVORI, STUPCI, PROSTORIJE, DODACI, KOTE.
 */
export function exportFloorplanToDxf(config: BuildingConfig): void {
  const W = config.widthM;
  const L = config.lengthM;
  const wallT = MASONRY_CATALOG[config.masonry].thicknessMm / 1000;

  const lines: string[] = [];
  const push = (...pairs: (string | number)[]) => {
    for (const p of pairs) lines.push(String(p));
  };

  // DXF Header + Layer Table
  push(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC'); // 6 = Meters
  push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER');

  const layers: [string, number][] = [
    ['ZIDOVI_VANJSKI', 7],
    ['ZIDOVI_UNUTARNJI', 30],
    ['OTVORI', 5],
    ['STUPCI', 3],
    ['PROSTORIJE', 8],
    ['DODACI', 4],
    ['KOTE', 1],
  ];
  for (const [name, color] of layers) {
    push(0, 'LAYER', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS');
  }
  push(0, 'ENDTAB', 0, 'ENDSEC');
  push(0, 'SECTION', 2, 'ENTITIES');

  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(
      0,
      'LINE',
      8,
      layer,
      10,
      x1.toFixed(4),
      20,
      y1.toFixed(4),
      30,
      0,
      11,
      x2.toFixed(4),
      21,
      y2.toFixed(4),
      31,
      0,
    );
  };

  const addRect = (layer: string, x: number, y: number, w: number, h: number) => {
    addLine(layer, x, y, x + w, y);
    addLine(layer, x + w, y, x + w, y + h);
    addLine(layer, x + w, y + h, x, y + h);
    addLine(layer, x, y + h, x, y);
  };

  const addText = (layer: string, x: number, y: number, height: number, text: string) => {
    push(
      0,
      'TEXT',
      8,
      layer,
      10,
      x.toFixed(4),
      20,
      y.toFixed(4),
      30,
      0,
      40,
      height.toFixed(3),
      1,
      text,
    );
  };

  // In DXF, +Y is North (so flip our 2D y=0 North -> Y=L, y=1 South -> Y=0)
  const fy = (normY: number) => (1 - normY) * L;

  // 1. Exterior Walls (outer + inner face)
  addRect('ZIDOVI_VANJSKI', 0, 0, W, L);
  addRect('ZIDOVI_VANJSKI', wallT, wallT, W - wallT * 2, L - wallT * 2);

  // 2. Internal Walls
  for (const iw of config.floorplan.internalWalls) {
    addLine('ZIDOVI_UNUTARNJI', iw.x1 * W, fy(iw.y1), iw.x2 * W, fy(iw.y2));
  }

  // 3. Structural Columns
  for (const c of config.floorplan.columns) {
    const s = c.sizeMm / 1000;
    addRect('STUPCI', c.x * W - s / 2, fy(c.y) - s / 2, s, s);
  }

  // 4. Exterior Openings
  for (const op of config.floorplan.openings) {
    if (op.side === 'south' || op.side === 'north') {
      const cx = op.positionRatio * W;
      const y = op.side === 'north' ? L - wallT : 0;
      addRect('OTVORI', cx - op.widthM / 2, y, op.widthM, wallT);
    } else {
      const cy = fy(op.positionRatio);
      const x = op.side === 'east' ? W - wallT : 0;
      addRect('OTVORI', x, cy - op.widthM / 2, wallT, op.widthM);
    }
  }

  // 5. Room Labels & Areas
  for (const rm of config.floorplan.rooms ?? []) {
    addText('PROSTORIJE', rm.x * W - 0.8, fy(rm.y) + 0.15, 0.24, rm.name.toUpperCase());
    addText('PROSTORIJE', rm.x * W - 0.5, fy(rm.y) - 0.22, 0.2, `${rm.areaM2.toFixed(1)} m2`);
  }

  // 6. Architectural Addons: Garage, L-Wing, Balcony, Pool
  if (config.hasGarage) {
    const gW = config.garageWidthM ?? 4.2;
    const gL = Math.min(L, 6.4);
    const gx = config.garageSide === 'east' ? W : -gW;
    addRect('DODACI', gx, L - gL, gW, gL);
    addText('DODACI', gx + 0.4, L - gL / 2, 0.24, `GARAZA ${(gW * gL).toFixed(1)} m2`);
  }
  if (config.hasLWing) {
    const lwW = Math.min(W * 0.55, config.lWingWidthM ?? 4.8);
    const lwL = config.lWingLengthM ?? 4.5;
    const lwx = config.lWingSide === 'east' ? W - lwW : 0;
    addRect('DODACI', lwx, -lwL, lwW, lwL);
    addText('DODACI', lwx + 0.4, -lwL / 2, 0.24, `L-KRILO ${(lwW * lwL).toFixed(1)} m2`);
  }
  if (config.hasBalcony && config.floors >= 2) {
    const bD = config.balconyDepthM ?? 1.7;
    const bSide = config.balconySide ?? 'south';
    if (bSide === 'south') {
      const bw = W * 0.62;
      addRect('DODACI', (W - bw) / 2, -bD, bw, bD);
    } else if (bSide === 'east') {
      const bh = L * 0.62;
      addRect('DODACI', W, (L - bh) / 2, bD, bh);
    } else {
      const bh = L * 0.62;
      addRect('DODACI', -bD, (L - bh) / 2, bD, bh);
    }
  }
  if (config.hasPool) {
    const pL = config.poolLengthM ?? 8.5;
    const pW = config.poolWidthM ?? 4.0;
    const py = -(Math.max(3.6, config.hasLWing ? (config.lWingLengthM ?? 4.5) + 0.8 : 3.6) + pW);
    addRect('DODACI', (W - pL) / 2, py, pL, pW);
    addText('DODACI', W / 2 - 1.2, py + pW / 2, 0.24, `BAZEN ${(pL * pW).toFixed(1)} m2`);
  }

  // 7. Overall Dimensions & Title Annotation
  addLine('KOTE', 0, L + 1.0, W, L + 1.0);
  addText('KOTE', W / 2 - 0.8, L + 1.2, 0.28, `${W.toFixed(2)} m (SJEVER)`);
  addLine('KOTE', -1.0, 0, -1.0, L);
  addText('KOTE', -2.6, L / 2, 0.28, `${L.toFixed(2)} m`);
  addText('KOTE', 0, L + 2.0, 0.34, `STRUKTURA 3D - ${config.projectName}`);

  push(0, 'ENDSEC', 0, 'EOF');

  const blob = new Blob([lines.join('\n')], { type: 'application/dxf' });
  downloadBlob(blob, `${slugify(config.projectName)}-tlocrt.dxf`);
}

/**
 * Builds a crisp Swiss architectural vector SVG string of the 2D floorplan
 * (reused for standalone .SVG download and Apartment Sales Brochure PDF!).
 */
export function buildFloorplanSvgString(config: BuildingConfig): string {
  const W = config.widthM;
  const L = config.lengthM;
  const masonry = MASONRY_CATALOG[config.masonry];
  const scale = 36;
  const pad = 110;
  const extraLeft = config.hasGarage && config.garageSide === 'west' ? (config.garageWidthM ?? 4.2) * scale : 0;
  const extraRight = config.hasGarage && config.garageSide === 'east' ? (config.garageWidthM ?? 4.2) * scale : 0;
  const extraBottom =
    (config.hasPool ? (config.poolWidthM ?? 4.0) * scale + 150 : 0) +
    (config.hasLWing ? (config.lWingLengthM ?? 4.5) * scale : 0);

  const bW = W * scale;
  const bL = L * scale;
  const ox = pad + extraLeft;
  const oy = pad;
  const svgW = ox + bW + pad + extraRight;
  const svgH = oy + bL + pad + extraBottom + 40;

  const wallPx = Math.max(6, (masonry.thicknessMm / 1000) * scale);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="background:#FCFBF8;font-family:Inter,-apple-system,sans-serif">`,
  );
  parts.push(`<defs><pattern id="g" width="${scale}" height="${scale}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><path d="M ${scale} 0 L 0 0 0 ${scale}" fill="none" stroke="#141413" stroke-opacity="0.08" stroke-width="1"/></pattern></defs>`);
  parts.push(`<rect x="${ox}" y="${oy}" width="${bW}" height="${bL}" fill="url(#g)" />`);

  // Title block
  parts.push(`<text x="28" y="34" font-size="16" font-weight="700" fill="#141413">STRUKTURA 3D — ${escapeXml(config.projectName)}</text>`);
  parts.push(`<text x="28" y="54" font-size="11" fill="#53524D" font-family="monospace">Gabariti: ${W.toFixed(1)} × ${L.toFixed(1)} m · ${config.floors} etaže · Zid: ${escapeXml(masonry.name)} · Nagib ${config.terrainSlopeDeg}°</text>`);

  // Perimeter wall
  parts.push(`<rect x="${ox}" y="${oy}" width="${bW}" height="${bL}" fill="none" stroke="#141413" stroke-width="${wallPx}" />`);

  // Internal walls
  for (const iw of config.floorplan.internalWalls) {
    parts.push(
      `<line x1="${ox + iw.x1 * bW}" y1="${oy + iw.y1 * bL}" x2="${ox + iw.x2 * bW}" y2="${oy + iw.y2 * bL}" stroke="${iw.loadBearing ? '#B8502A' : '#87857E'}" stroke-width="${iw.loadBearing ? 6 : 2.5}" ${iw.loadBearing ? '' : 'stroke-dasharray="5 3"'} />`,
    );
  }

  // Columns
  for (const c of config.floorplan.columns) {
    const s = Math.max(10, (c.sizeMm / 1000) * scale);
    parts.push(`<rect x="${ox + c.x * bW - s / 2}" y="${oy + c.y * bL - s / 2}" width="${s}" height="${s}" fill="#1B6B40" />`);
  }

  // Openings
  for (const op of config.floorplan.openings) {
    const fill = op.kind === 'entrance_door' ? '#B8502A' : '#3B7EA1';
    if (op.side === 'north' || op.side === 'south') {
      const rw = op.widthM * scale;
      const x = ox + op.positionRatio * bW - rw / 2;
      const y = (op.side === 'north' ? oy : oy + bL) - wallPx / 2;
      parts.push(`<rect x="${x}" y="${y}" width="${rw}" height="${wallPx}" fill="${fill}" />`);
    } else {
      const rh = op.widthM * scale;
      const x = (op.side === 'west' ? ox : ox + bW) - wallPx / 2;
      const y = oy + op.positionRatio * bL - rh / 2;
      parts.push(`<rect x="${x}" y="${y}" width="${wallPx}" height="${rh}" fill="${fill}" />`);
    }
  }

  // Room labels
  for (const rm of config.floorplan.rooms ?? []) {
    const rx = ox + rm.x * bW;
    const ry = oy + rm.y * bL;
    parts.push(`<text x="${rx}" y="${ry - 2}" text-anchor="middle" font-size="10" font-weight="600" fill="#141413">${escapeXml(rm.name.toUpperCase())}</text>`);
    parts.push(`<text x="${rx}" y="${ry + 11}" text-anchor="middle" font-size="9.5" font-family="monospace" fill="#53524D">${rm.areaM2.toFixed(1)} m²</text>`);
  }

  // Garage
  if (config.hasGarage) {
    const gW = (config.garageWidthM ?? 4.2) * scale;
    const gL = Math.min(L, 6.4) * scale;
    const gx = config.garageSide === 'east' ? ox + bW : ox - gW;
    parts.push(`<rect x="${gx}" y="${oy}" width="${gW}" height="${gL}" fill="#EFEDE8" stroke="#141413" stroke-width="4" />`);
    parts.push(`<text x="${gx + gW / 2}" y="${oy + gL / 2}" text-anchor="middle" font-size="10" font-weight="600" fill="#141413">GARAŽA</text>`);
  }

  // L-Wing
  if (config.hasLWing) {
    const lwW = Math.min(W * 0.55, config.lWingWidthM ?? 4.8) * scale;
    const lwL = (config.lWingLengthM ?? 4.5) * scale;
    const lwx = config.lWingSide === 'east' ? ox + bW - lwW : ox;
    parts.push(`<rect x="${lwx}" y="${oy + bL}" width="${lwW}" height="${lwL}" fill="#F6F5F1" stroke="#141413" stroke-width="${wallPx * 0.8}" />`);
    parts.push(`<text x="${lwx + lwW / 2}" y="${oy + bL + lwL / 2}" text-anchor="middle" font-size="10" font-weight="600" fill="#141413">L-KRILO</text>`);
  }

  // Pool
  if (config.hasPool) {
    const pL = (config.poolLengthM ?? 8.5) * scale;
    const pW = (config.poolWidthM ?? 4.0) * scale;
    const px = ox + (bW - pL) / 2;
    const py = oy + bL + Math.max(3.6, config.hasLWing ? (config.lWingLengthM ?? 4.5) + 0.8 : 3.6) * scale;
    parts.push(`<rect x="${px}" y="${py}" width="${pL}" height="${pW}" fill="#d2eef6" stroke="#2ca8c9" stroke-width="2" />`);
    parts.push(`<text x="${px + pL / 2}" y="${py + pW / 2 + 4}" text-anchor="middle" font-size="10" font-family="monospace" fill="#1b6d8a">BAZEN ${((config.poolLengthM ?? 8.5) * (config.poolWidthM ?? 4.0)).toFixed(1)} m²</text>`);
  }

  // Dimensions
  parts.push(`<text x="${ox + bW / 2}" y="${oy - 18}" text-anchor="middle" font-size="11" font-family="monospace" fill="#53524D">SJEVER (N) · ${W.toFixed(2)} m</text>`);
  parts.push(`<text x="${ox + bW / 2}" y="${oy + bL + 22}" text-anchor="middle" font-size="11" font-family="monospace" fill="#B8502A">JUG (S) · ${W.toFixed(2)} m</text>`);
  parts.push(`</svg>`);
  return parts.join('\n');
}

/**
 * Generates and downloads a crisp Swiss architectural vector SVG sheet of the 2D floorplan!
 */
export function exportFloorplanToSvg(config: BuildingConfig): void {
  const svgStr = buildFloorplanSvgString(config);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, `${slugify(config.projectName)}-tlocrt.svg`);
}

export function downloadDataUrlPng(dataUrl: string, projectName: string, suffix = 'render'): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${slugify(projectName)}-${suffix}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
