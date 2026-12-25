import { MASONRY_CATALOG, ROOF_COVERINGS, ROOF_SHAPES } from '../data/materials';
import { getDisplayInteriorRooms } from './interiorDesign';
import type {
  BomReport,
  BuildingConfig,
  FacadeSide,
  FloorplanOpening,
  FloorplanRoom,
  PhysicsReport,
  StructuralReport,
} from '../types/building';

export interface DrawingRenderOptions {
  showDimensions?: boolean;
  showGrid?: boolean;
  showLegend?: boolean;
}

export interface TechnicalDrawingPackage {
  floorplanSvgs: { floorIndex: number; label: string; svg: string }[];
  elevationsSvg: string;
  sectionSvg: string;
  elevationLevelsM: { label: string; zM: number }[];
  scaleLabel: string;
}

function escXml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtLevel(zM: number): string {
  if (Math.abs(zM) < 0.005) return '±0.00';
  return `${zM > 0 ? '+' : ''}${zM.toFixed(2)}`;
}

function computeRoofGeometry(config: BuildingConfig) {
  const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
  const eaveY = config.floors * storyStep;
  const pitchRad = (config.roofPitchDeg * Math.PI) / 180;
  const overhang = config.roofShape === 'flat' ? 0.2 : 0.65;
  let ridgeRise = 0.58;
  if (config.roofShape === 'gable' || config.roofShape === 'hip') {
    ridgeRise = Math.max(0.9, (config.lengthM / 2 + overhang) * Math.tan(pitchRad));
  } else if (config.roofShape === 'mono') {
    ridgeRise = Math.max(0.8, (config.lengthM + overhang * 2) * Math.tan(pitchRad));
  }
  const ridgeY = eaveY + ridgeRise;
  const wallT = (MASONRY_CATALOG[config.masonry]?.thicknessMm ?? 250) / 1000;
  const insT =
    config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;
  const totalWallT = wallT + insT;
  return { storyStep, eaveY, ridgeRise, ridgeY, overhang, wallT, insT, totalWallT };
}

function openingAppliesToFloor(op: FloorplanOpening, floorIdx: number): boolean {
  if (op.floors === 'all') return true;
  if (op.floors === 'ground') return floorIdx === 0;
  if (op.floors === 'upper') return floorIdx > 0;
  return true;
}

function roomAppliesToFloor(room: FloorplanRoom, floorIdx: number): boolean {
  if (!room.floor || room.floor === 'all') return true;
  if (room.floor === 'ground') return floorIdx === 0;
  return floorIdx > 0;
}

function roomBoxM(r: FloorplanRoom, W: number, L: number) {
  const wr = r.wRatio ?? 0.34;
  const hr = r.hRatio ?? 0.34;
  const x0 = Math.max(0.03, Math.min(0.97 - wr, r.x - wr / 2)) * W;
  const y0 = Math.max(0.03, Math.min(0.97 - hr, r.y - hr / 2)) * L;
  return { x0, y0, w: wr * W, h: hr * L };
}

function buildTitleBlockSvg(
  x: number,
  y: number,
  w: number,
  h: number,
  sheetTitle: string,
  sheetCode: string,
  config: BuildingConfig,
  bom: BomReport,
  physics: PhysicsReport,
): string {
  const parcelStr = config.siteLocation
    ? `${config.siteLocation.name} · k.č. ${config.siteLocation.parcelNumber}`
    : 'Zadarska županija (Idejni nacrt)';
  const today = new Date().toLocaleDateString('hr-HR');
  return `
    <g transform="translate(${x},${y})">
      <rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff" stroke="#111827" stroke-width="1.4" />
      <line x1="0" y1="24" x2="${w}" y2="24" stroke="#111827" stroke-width="0.9" />
      <line x1="0" y1="48" x2="${w}" y2="48" stroke="#111827" stroke-width="0.9" />
      <line x1="${w - 86}" y1="0" x2="${w - 86}" y2="${h}" stroke="#111827" stroke-width="0.9" />
      <text x="8" y="15" font-family="ui-monospace, monospace" font-size="9" font-weight="700" fill="#b8502a">STRUKTURA 3D · ARHITEKTONSKI NACRT</text>
      <text x="${w - 78}" y="15" font-family="ui-monospace, monospace" font-size="9" font-weight="700" fill="#111827">M 1:100</text>
      <text x="8" y="39" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#111827">${escXml(config.projectName)} — ${escXml(sheetTitle)}</text>
      <text x="${w - 78}" y="39" font-family="ui-monospace, monospace" font-size="10" font-weight="700" fill="#111827">${escXml(sheetCode)}</text>
      <text x="8" y="62" font-family="ui-monospace, monospace" font-size="8.5" fill="#374151">${escXml(parcelStr)} · BRP ${bom.grossAreaM2} m² · Razred ${physics.energyClass}</text>
      <text x="${w - 78}" y="62" font-family="ui-monospace, monospace" font-size="8.5" fill="#374151">${today}</text>
    </g>
  `;
}

/**
 * Generates an architectural 1:100 Floorplan SVG for a specific floor (0 = Ground, 1 = 1st Floor, etc.)
 * complete with exterior walls, ETICS hatch, interior partitions, room names & m²,
 * doors/windows/sliding walls, staircase, terrace/pool/garage, North arrow & dual outer dimensions.
 */
export function buildFloorplanSvg(
  config: BuildingConfig,
  bom: BomReport,
  physics: PhysicsReport,
  floorIndex: number,
  opts: DrawingRenderOptions = {},
): string {
  const showDimensions = opts.showDimensions !== false;
  const showGrid = opts.showGrid !== false;
  const W = config.widthM;
  const L = config.lengthM;
  const { totalWallT, storyStep } = computeRoofGeometry(config);

  const svgW = 1120;
  const svgH = 780;
  const padL = 130;
  const padT = 110;
  const padR = 130;
  const padB = 155;

  const extraWest = config.hasGarage && config.garageSide === 'west' ? (config.garageWidthM ?? 4.2) + 0.5 : 0;
  const extraEast = config.hasGarage && config.garageSide === 'east' ? (config.garageWidthM ?? 4.2) + 0.5 : 0;
  const extraSouth =
    floorIndex === 0 && config.hasPool
      ? (config.poolWidthM ?? 4.0) + 3.4
      : floorIndex === 0
        ? 2.8
        : config.hasBalcony
          ? (config.balconyDepthM ?? 1.7) + 0.5
          : 0.5;

  const worldW = W + extraWest + extraEast;
  const worldL = L + extraSouth;
  const scale = Math.min((svgW - padL - padR) / Math.max(6, worldW), (svgH - padT - padB) / Math.max(6, worldL));

  const ox = padL + (svgW - padL - padR - worldW * scale) / 2 + extraWest * scale;
  const oy = padT + (svgH - padT - padB - worldL * scale) / 2;

  const tx = (xM: number) => ox + xM * scale;
  const ty = (yM: number) => oy + yM * scale;
  const wallPx = Math.max(5, totalWallT * scale);

  const rooms = getDisplayInteriorRooms(config).filter((r) => roomAppliesToFloor(r, floorIndex));
  const floorLabel = floorIndex === 0 ? 'TLOCRT PRIZEMLJA' : `TLOCRT ${floorIndex}. KATA`;
  const levelStr = fmtLevel(floorIndex * storyStep);

  const gridLines: string[] = [];
  if (showGrid) {
    for (let gx = 40; gx < svgW - 20; gx += 40) {
      gridLines.push(`<line x1="${gx}" y1="30" x2="${gx}" y2="${svgH - 30}" stroke="#e5e7eb" stroke-width="0.6" />`);
    }
    for (let gy = 40; gy < svgH - 20; gy += 40) {
      gridLines.push(`<line x1="30" y1="${gy}" x2="${svgW - 30}" y2="${gy}" stroke="#e5e7eb" stroke-width="0.6" />`);
    }
  }

  // Ground-floor contextual additions (Garage, South Terrace & Pool)
  const extrasSvg: string[] = [];
  if (floorIndex === 0 && config.hasGarage) {
    const gW = config.garageWidthM ?? 4.2;
    const gL = Math.min(L, 6.2);
    const gxM = config.garageSide === 'west' ? -gW : W;
    extrasSvg.push(`
      <rect x="${tx(gxM)}" y="${ty(0)}" width="${gW * scale}" height="${gL * scale}" fill="#f8fafc" stroke="#111827" stroke-width="${Math.max(3, wallPx * 0.7)}" />
      <text x="${tx(gxM + gW / 2)}" y="${ty(gL / 2) - 4}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#111827">GARAŽA</text>
      <text x="${tx(gxM + gW / 2)}" y="${ty(gL / 2) + 12}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="#4b5563">${(gW * gL).toFixed(1)} m²</text>
    `);
  }

  if (floorIndex === 0) {
    const tW = W * 0.78;
    const tX = (W - tW) / 2;
    extrasSvg.push(`
      <rect x="${tx(tX)}" y="${ty(L)}" width="${tW * scale}" height="${2.5 * scale}" fill="#faf8f5" stroke="#6b7280" stroke-width="1" stroke-dasharray="4 3" />
      <text x="${tx(W / 2)}" y="${ty(L + 1.3)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" fill="#6b7280">JUŽNA TERASA (${(tW * 2.5).toFixed(1)} m²)</text>
    `);

    if (config.hasPool) {
      const pL = config.poolLengthM ?? 8.5;
      const pW = config.poolWidthM ?? 4.0;
      const pX = (W - pL) / 2 + (config.poolOffsetX ?? 0);
      const pY = L + 2.8 + (config.poolOffsetZ ?? 0);
      extrasSvg.push(`
        <rect x="${tx(pX)}" y="${ty(pY)}" width="${pL * scale}" height="${pW * scale}" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.6" />
        <text x="${tx(pX + pL / 2)}" y="${ty(pY + pW / 2) + 4}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" font-weight="700" fill="#0369a1">BAZEN ${pL.toFixed(1)}×${pW.toFixed(1)} m (${(pL * pW).toFixed(1)} m²)</text>
      `);
    }
  } else if (config.hasBalcony) {
    const bD = config.balconyDepthM ?? 1.7;
    const bW = W * 0.62;
    const bX = (W - bW) / 2;
    extrasSvg.push(`
      <rect x="${tx(bX)}" y="${ty(L)}" width="${bW * scale}" height="${bD * scale}" fill="#f8fafc" stroke="#111827" stroke-width="1.2" />
      <text x="${tx(W / 2)}" y="${ty(L + bD / 2) + 3}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">BALKON ${(bW * bD).toFixed(1)} m²</text>
    `);
  }

  // Rooms & Partitions
  const roomsSvg = rooms
    .map((r) => {
      const box = roomBoxM(r, W, L);
      const rx = tx(box.x0);
      const ry = ty(box.y0);
      const rw = box.w * scale;
      const rh = box.h * scale;
      const areaM2 = r.areaM2 > 0 ? r.areaM2 : Math.max(1.5, box.w * box.h * 0.92);
      return `
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#ffffff" stroke="#374151" stroke-width="1.5" />
        <text x="${rx + rw / 2}" y="${ry + rh / 2 - 4}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10.5" font-weight="600" fill="#111827">${escXml(r.name)}</text>
        <text x="${rx + rw / 2}" y="${ry + rh / 2 + 11}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" fill="#4b5563">${areaM2.toFixed(1)} m²</text>
      `;
    })
    .join('');

  // Staircase symbol when floors >= 2
  let stairSvg = '';
  if (config.floors >= 2) {
    const stW = Math.min(2.2, W * 0.2);
    const stL = Math.min(3.6, L * 0.36);
    const sx = tx(W - stW - 0.55);
    const sy = ty(0.55);
    const steps: string[] = [];
    const stepCount = 11;
    for (let i = 0; i <= stepCount; i++) {
      const yy = sy + (i / stepCount) * (stL * scale);
      steps.push(`<line x1="${sx}" y1="${yy}" x2="${sx + stW * scale}" y2="${yy}" stroke="#4b5563" stroke-width="0.9" />`);
    }
    stairSvg = `
      <g>
        <rect x="${sx}" y="${sy}" width="${stW * scale}" height="${stL * scale}" fill="#f3f4f6" stroke="#111827" stroke-width="1.2" />
        ${steps.join('')}
        <line x1="${sx + (stW * scale) / 2}" y1="${sy + stL * scale - 6}" x2="${sx + (stW * scale) / 2}" y2="${sy + 8}" stroke="#b8502a" stroke-width="1.4" />
        <polygon points="${sx + (stW * scale) / 2},${sy + 4} ${sx + (stW * scale) / 2 - 4},${sy + 12} ${sx + (stW * scale) / 2 + 4},${sy + 12}" fill="#b8502a" />
      </g>
    `;
  }

  // Openings (windows, sliding walls, entrance door with swing arc!)
  const openingsSvg = config.floorplan.openings
    .filter((op) => openingAppliesToFloor(op, floorIndex))
    .map((op) => {
      const isHoriz = op.side === 'north' || op.side === 'south';
      const span = isHoriz ? W : L;
      const centerM = Math.max(op.widthM / 2 + 0.3, Math.min(span - op.widthM / 2 - 0.3, op.positionRatio * span));
      const lenPx = op.widthM * scale;
      if (isHoriz) {
        const yEdge = op.side === 'north' ? ty(0) : ty(L);
        const x0 = tx(centerM - op.widthM / 2);
        const doorArc =
          op.kind === 'entrance_door' || op.kind === 'balcony_door'
            ? `<path d="M ${x0} ${yEdge} A ${lenPx} ${lenPx} 0 0 ${op.side === 'north' ? 0 : 1} ${x0 + lenPx} ${yEdge + (op.side === 'north' ? lenPx : -lenPx)}" fill="none" stroke="#b8502a" stroke-width="1" stroke-dasharray="3 2" />`
            : '';
        return `
          <rect x="${x0}" y="${yEdge - wallPx / 2 - 1}" width="${lenPx}" height="${wallPx + 2}" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
          <line x1="${x0}" y1="${yEdge}" x2="${x0 + lenPx}" y2="${yEdge}" stroke="${op.kind === 'sliding_wall' ? '#0284c7' : '#111827'}" stroke-width="${op.kind === 'sliding_wall' ? 2.4 : 1.5}" />
          ${doorArc}
        `;
      }
      const xEdge = op.side === 'west' ? tx(0) : tx(W);
      const y0 = ty(centerM - op.widthM / 2);
      return `
        <rect x="${xEdge - wallPx / 2 - 1}" y="${y0}" width="${wallPx + 2}" height="${lenPx}" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
        <line x1="${xEdge}" y1="${y0}" x2="${xEdge}" y2="${y0 + lenPx}" stroke="${op.kind === 'sliding_wall' ? '#0284c7' : '#111827'}" stroke-width="${op.kind === 'sliding_wall' ? 2.4 : 1.5}" />
      `;
    })
    .join('');

  // Architectural outer dimension lines
  let dimsSvg = '';
  if (showDimensions) {
    const dimTopY = ty(0) - 34;
    const dimLeftX = tx(0) - 38;
    const totalWcm = Math.round(W * 100);
    const totalLcm = Math.round(L * 100);
    const innerWcm = Math.round(Math.max(1, W - totalWallT * 2) * 100);
    const innerLcm = Math.round(Math.max(1, L - totalWallT * 2) * 100);
    dimsSvg = `
      <g stroke="#111827" stroke-width="1" fill="#111827" font-family="ui-monospace, monospace" font-size="10">
        <!-- Top overall width -->
        <line x1="${tx(0)}" y1="${dimTopY}" x2="${tx(W)}" y2="${dimTopY}" />
        <line x1="${tx(0)}" y1="${dimTopY - 6}" x2="${tx(0)}" y2="${ty(0) - 6}" stroke-dasharray="2 2" stroke="#9ca3af" />
        <line x1="${tx(W)}" y1="${dimTopY - 6}" x2="${tx(W)}" y2="${ty(0) - 6}" stroke-dasharray="2 2" stroke="#9ca3af" />
        <line x1="${tx(0) - 4}" y1="${dimTopY + 4}" x2="${tx(0) + 4}" y2="${dimTopY - 4}" stroke-width="1.6" />
        <line x1="${tx(W) - 4}" y1="${dimTopY + 4}" x2="${tx(W) + 4}" y2="${dimTopY - 4}" stroke-width="1.6" />
        <text x="${tx(W / 2)}" y="${dimTopY - 6}" text-anchor="middle" font-weight="700">${W.toFixed(2)} m (${totalWcm} cm · svijetlo ${innerWcm} cm)</text>

        <!-- Left overall depth -->
        <line x1="${dimLeftX}" y1="${ty(0)}" x2="${dimLeftX}" y2="${ty(L)}" />
        <line x1="${dimLeftX - 6}" y1="${ty(0)}" x2="${tx(0) - 6}" y2="${ty(0)}" stroke-dasharray="2 2" stroke="#9ca3af" />
        <line x1="${dimLeftX - 6}" y1="${ty(L)}" x2="${tx(0) - 6}" y2="${ty(L)}" stroke-dasharray="2 2" stroke="#9ca3af" />
        <line x1="${dimLeftX - 4}" y1="${ty(0) + 4}" x2="${dimLeftX + 4}" y2="${ty(0) - 4}" stroke-width="1.6" />
        <line x1="${dimLeftX - 4}" y1="${ty(L) + 4}" x2="${dimLeftX + 4}" y2="${ty(L) - 4}" stroke-width="1.6" />
        <text x="${dimLeftX - 10}" y="${ty(L / 2)}" text-anchor="middle" font-weight="700" transform="rotate(-90 ${dimLeftX - 10} ${ty(L / 2)})">${L.toFixed(2)} m (${totalLcm} cm · svijetlo ${innerLcm} cm)</text>

        <!-- Section A-A cut line -->
        <line x1="${tx(-0.7)}" y1="${ty(L / 2)}" x2="${tx(W + 0.7)}" y2="${ty(L / 2)}" stroke="#b8502a" stroke-width="1.3" stroke-dasharray="10 4 2 4" />
        <text x="${tx(-0.85)}" y="${ty(L / 2) - 5}" text-anchor="end" font-weight="700" fill="#b8502a">A</text>
        <text x="${tx(W + 0.85)}" y="${ty(L / 2) - 5}" text-anchor="start" font-weight="700" fill="#b8502a">A</text>
      </g>
    `;
  }

  // North Compass Rose rotated by actual parcel orientation
  const northDeg = -(config.siteLocation?.buildingRotationDeg ?? 0);
  const northSvg = `
    <g transform="translate(${svgW - 88}, 86) rotate(${northDeg})">
      <circle cx="0" cy="0" r="22" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
      <polygon points="0,-18 -6,4 0,-1 6,4" fill="#111827" />
      <text x="0" y="-25" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#111827">S</text>
    </g>
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="background:#ffffff">
    <defs>
      <pattern id="wallHatch-${floorIndex}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#111827" stroke-width="1.2" />
      </pattern>
    </defs>
    <rect x="16" y="16" width="${svgW - 32}" height="${svgH - 32}" fill="#ffffff" stroke="#111827" stroke-width="1.8" />
    ${gridLines.join('')}
    <text x="38" y="48" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#111827">${floorLabel} · KOTA ${levelStr} m</text>
    <text x="38" y="65" font-family="ui-monospace, monospace" font-size="10" fill="#4b5563">Vanjski zid ${(totalWallT * 100).toFixed(0)} cm (${escXml(MASONRY_CATALOG[config.masonry]?.name ?? config.masonry)} + ETICS ${config.facadeInsulationThicknessMm} mm) · Mjerilo 1:100</text>
    ${extrasSvg.join('')}
    <!-- Exterior hatched structural + ETICS wall shell -->
    <rect x="${tx(0)}" y="${ty(0)}" width="${W * scale}" height="${L * scale}" fill="url(#wallHatch-${floorIndex})" stroke="#111827" stroke-width="2" />
    <rect x="${tx(totalWallT)}" y="${ty(totalWallT)}" width="${Math.max(10, (W - totalWallT * 2) * scale)}" height="${Math.max(10, (L - totalWallT * 2) * scale)}" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
    ${roomsSvg}
    ${stairSvg}
    ${openingsSvg}
    ${dimsSvg}
    ${northSvg}
    ${buildTitleBlockSvg(svgW - 436, svgH - 96, 404, 72, floorLabel, `LIST A-0${floorIndex + 1}`, config, bom, physics)}
  </svg>`;
}

/**
 * Generates a single A3-ready sheet containing all 4 Architectural Elevations (South, North, East, West)
 * with exact window/sliding-door placement, roof profile, balconies, sloped terrain & elevation markers.
 */
export function buildElevationsSvg(
  config: BuildingConfig,
  bom: BomReport,
  physics: PhysicsReport,
  opts: DrawingRenderOptions = {},
): string {
  const showDimensions = opts.showDimensions !== false;
  const svgW = 1120;
  const svgH = 780;
  const { storyStep, eaveY, ridgeY, overhang } = computeRoofGeometry(config);
  const sides: { side: FacadeSide; title: string; spanM: number; bx: number; by: number }[] = [
    { side: 'south', title: 'JUŽNO PROČELJE (GLAVNO)', spanM: config.widthM, bx: 45, by: 75 },
    { side: 'north', title: 'SJEVERNO PROČELJE (ULAZ)', spanM: config.widthM, bx: 575, by: 75 },
    { side: 'east', title: 'ISTOČNO PROČELJE', spanM: config.lengthM, bx: 45, by: 390 },
    { side: 'west', title: 'ZAPADNO PROČELJE', spanM: config.lengthM, bx: 575, by: 390 },
  ];

  const boxW = 495;
  const boxH = 290;
  const maxSpan = Math.max(config.widthM, config.lengthM) + 4;
  const maxH = ridgeY + 3.2;
  const scale = Math.min((boxW - 115) / maxSpan, (boxH - 72) / maxH);

  const panels = sides
    .map((s) => {
      const groundY = s.by + boxH - 44;
      const leftX = s.bx + (boxW - s.spanM * scale) / 2;
      const bW = s.spanM * scale;
      const eavePx = eaveY * scale;
      const ridgePx = ridgeY * scale;
      const ohPx = overhang * scale;

      // Roof silhouette according to roofShape & facade orientation
      let roofPoly = '';
      const isGableEnd = (s.side === 'east' || s.side === 'west') && config.roofShape === 'gable';
      if (config.roofShape === 'flat') {
        roofPoly = `<rect x="${leftX - ohPx * 0.4}" y="${groundY - ridgePx}" width="${bW + ohPx * 0.8}" height="${ridgePx - eavePx}" fill="#e5e7eb" stroke="#111827" stroke-width="1.5" />`;
      } else if (isGableEnd) {
        roofPoly = `<polygon points="${leftX - ohPx},${groundY - eavePx} ${leftX + bW / 2},${groundY - ridgePx} ${leftX + bW + ohPx},${groundY - eavePx}" fill="#f3f4f6" stroke="#111827" stroke-width="1.6" />`;
      } else if (config.roofShape === 'mono') {
        const highLeft = s.side === 'east';
        roofPoly = `<polygon points="${leftX - ohPx},${groundY - (highLeft ? ridgePx : eavePx)} ${leftX + bW + ohPx},${groundY - (highLeft ? eavePx : ridgePx)} ${leftX + bW + ohPx},${groundY - eavePx} ${leftX - ohPx},${groundY - eavePx}" fill="#e5e7eb" stroke="#111827" stroke-width="1.6" />`;
      } else {
        // Long pitched roof slope (gable front/back or hip)
        const inset = config.roofShape === 'hip' ? Math.min(bW * 0.22, 2.2 * scale) : 0;
        roofPoly = `<polygon points="${leftX - ohPx},${groundY - eavePx} ${leftX + inset},${groundY - ridgePx} ${leftX + bW - inset},${groundY - ridgePx} ${leftX + bW + ohPx},${groundY - eavePx}" fill="#e5e7eb" stroke="#111827" stroke-width="1.6" />`;
      }

      // Openings on this elevation across all floors
      const opItems: string[] = [];
      for (let f = 0; f < config.floors; f++) {
        const floorBaseY = groundY - f * storyStep * scale;
        for (const op of config.floorplan.openings) {
          if (op.side !== s.side || !openingAppliesToFloor(op, f)) continue;
          const cx = leftX + op.positionRatio * bW;
          const ow = op.widthM * scale;
          const oh = op.heightM * scale;
          const ox = Math.max(leftX + 3, Math.min(leftX + bW - ow - 3, cx - ow / 2));
          const oy = floorBaseY - op.sillHeightM * scale - oh;
          opItems.push(`
            <rect x="${ox}" y="${oy}" width="${ow}" height="${oh}" fill="#dbeafe" stroke="#111827" stroke-width="1.2" />
            <line x1="${ox + ow / 2}" y1="${oy}" x2="${ox + ow / 2}" y2="${oy + oh}" stroke="#374151" stroke-width="0.8" />
          `);
        }
      }

      // Floor slab lines & elevation height markers
      const levelMarks: string[] = [];
      if (showDimensions) {
        const markX = leftX + bW + 16;
        const levels = [
          { z: 0, lbl: '±0.00' },
          ...Array.from({ length: config.floors }, (_, i) => ({
            z: (i + 1) * storyStep,
            lbl: fmtLevel((i + 1) * storyStep),
          })),
          { z: ridgeY, lbl: `${fmtLevel(ridgeY)} (slj.)` },
        ];
        for (const lv of levels) {
          const ly = groundY - lv.z * scale;
          levelMarks.push(`
            <line x1="${leftX + bW + 2}" y1="${ly}" x2="${markX + 44}" y2="${ly}" stroke="#6b7280" stroke-width="0.7" stroke-dasharray="2 2" />
            <polygon points="${markX},${ly} ${markX - 4},${ly - 5} ${markX + 4},${ly - 5}" fill="#111827" />
            <text x="${markX + 7}" y="${ly - 2}" font-family="ui-monospace, monospace" font-size="8.5" font-weight="600" fill="#111827">${lv.lbl}</text>
          `);
        }
      }

      return `
        <g>
          <rect x="${s.bx}" y="${s.by}" width="${boxW}" height="${boxH}" fill="#ffffff" stroke="#d1d5db" stroke-width="1" />
          <text x="${s.bx + 12}" y="${s.by + 18}" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#111827">${s.title}</text>
          <text x="${s.bx + boxW - 12}" y="${s.by + 18}" text-anchor="end" font-family="ui-monospace, monospace" font-size="9" fill="#6b7280">L = ${s.spanM.toFixed(2)} m</text>
          <!-- Sloped terrain line -->
          <line x1="${s.bx + 16}" y1="${groundY}" x2="${s.bx + boxW - 16}" y2="${groundY}" stroke="#111827" stroke-width="1.8" />
          <!-- Facade body -->
          <rect x="${leftX}" y="${groundY - eavePx}" width="${bW}" height="${eavePx}" fill="#faf8f5" stroke="#111827" stroke-width="1.6" />
          ${roofPoly}
          ${opItems.join('')}
          ${levelMarks.join('')}
        </g>
      `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="background:#ffffff">
    <rect x="16" y="16" width="${svgW - 32}" height="${svgH - 32}" fill="#ffffff" stroke="#111827" stroke-width="1.8" />
    <text x="38" y="48" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#111827">PROČELJA OBJEKTA (JUG · SJEVER · ISTOK · ZAPAD)</text>
    <text x="38" y="64" font-family="ui-monospace, monospace" font-size="10" fill="#4b5563">Krov: ${escXml(ROOF_SHAPES[config.roofShape].name)} (${config.roofPitchDeg}°) · Pokrov: ${escXml(ROOF_COVERINGS[config.roofCovering].name)} · Vijenac ${fmtLevel(eaveY)} m · Sljeme ${fmtLevel(ridgeY)} m</text>
    ${panels}
    ${buildTitleBlockSvg(svgW - 436, svgH - 96, 404, 72, '4 PROČELJA', 'LIST A-05', config, bom, physics)}
  </svg>`;
}

/**
 * Generates Architectural Cross-Section A–A SVG showing foundations, basement (if enabled),
 * ground & intermediate RC slabs, walls, roof structure + insulation, elevation markers & wall layer legend.
 */
export function buildSectionSvg(
  config: BuildingConfig,
  _structural: StructuralReport,
  bom: BomReport,
  physics: PhysicsReport,
  opts: DrawingRenderOptions = {},
): string {
  const showLegend = opts.showLegend !== false;
  const svgW = 1120;
  const svgH = 780;
  const { storyStep, eaveY, ridgeY, overhang, totalWallT } = computeRoofGeometry(config);
  const foundDepthM = config.hasBasement ? 2.85 : Math.max(0.85, config.foundationDepthMm / 1000);
  const totalVertM = foundDepthM + ridgeY + 2.2;
  const drawW = showLegend ? 680 : 960;
  const scale = Math.min((drawW - 140) / (config.widthM + 3.5), (svgH - 210) / totalVertM);

  const groundY = 120 + (ridgeY + 1.0) * scale;
  const leftX = 95 + (drawW - 140 - config.widthM * scale) / 2;
  const bW = config.widthM * scale;
  const wallPx = Math.max(6, totalWallT * scale);
  const slabPx = Math.max(5, (config.slabThicknessMm / 1000) * scale);
  const foundPx = foundDepthM * scale;

  // Floor slabs
  const slabsSvg: string[] = [];
  for (let f = 0; f <= config.floors; f++) {
    const sy = groundY - f * storyStep * scale;
    slabsSvg.push(`<rect x="${leftX}" y="${sy - slabPx}" width="${bW}" height="${slabPx}" fill="#9ca3af" stroke="#111827" stroke-width="1.3" />`);
    if (f < config.floors) {
      const midY = sy - (config.floorHeightM * scale) / 2;
      slabsSvg.push(
        `<text x="${leftX + bW / 2}" y="${midY}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="#4b5563">${f === 0 ? 'PRIZEMLJE' : `${f}. KAT`} · h = ${config.floorHeightM.toFixed(2)} m</text>`,
      );
    }
  }

  // Foundations & Basement
  const foundSvg = config.hasBasement
    ? `
      <rect x="${leftX}" y="${groundY}" width="${bW}" height="${foundPx}" fill="#f3f4f6" stroke="#111827" stroke-width="1.8" />
      <rect x="${leftX - 8}" y="${groundY + foundPx - 10}" width="${bW + 16}" height="10" fill="#6b7280" stroke="#111827" stroke-width="1.4" />
      <text x="${leftX + bW / 2}" y="${groundY + foundPx / 2}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="#374151">PODRUM / SUTEREN (${fmtLevel(-foundDepthM)} m)</text>
    `
    : `
      <rect x="${leftX - 8}" y="${groundY}" width="${bW + 16}" height="${Math.max(12, (config.raftThicknessMm / 1000) * scale)}" fill="#6b7280" stroke="#111827" stroke-width="1.4" />
      <rect x="${leftX - 10}" y="${groundY + Math.max(12, (config.raftThicknessMm / 1000) * scale)}" width="${bW + 20}" height="${Math.max(6, (config.foundationXpsThicknessMm / 1000) * scale)}" fill="#bae6fd" stroke="#0284c7" stroke-width="0.9" />
      <rect x="${leftX - 14}" y="${groundY + Math.max(18, foundPx * 0.55)}" width="${bW + 28}" height="8" fill="#d6d3d1" stroke="#57534e" stroke-width="0.8" />
    `;

  // Roof section triangle/trapezoid
  const ohPx = overhang * scale;
  const eavePx = eaveY * scale;
  const ridgePx = ridgeY * scale;
  const roofSectionSvg =
    config.roofShape === 'flat'
      ? `
        <rect x="${leftX}" y="${groundY - ridgePx}" width="${wallPx}" height="${ridgePx - eavePx}" fill="#6b7280" stroke="#111827" stroke-width="1.3" />
        <rect x="${leftX + bW - wallPx}" y="${groundY - ridgePx}" width="${wallPx}" height="${ridgePx - eavePx}" fill="#6b7280" stroke="#111827" stroke-width="1.3" />
        <rect x="${leftX + wallPx}" y="${groundY - eavePx - 10}" width="${bW - wallPx * 2}" height="10" fill="#fde68a" stroke="#92400e" stroke-width="1" />
      `
      : `
        <polygon points="${leftX - ohPx},${groundY - eavePx} ${leftX + bW / 2},${groundY - ridgePx} ${leftX + bW + ohPx},${groundY - eavePx}" fill="#fef3c7" fill-opacity="0.45" stroke="#111827" stroke-width="1.8" />
        <line x1="${leftX}" y1="${groundY - eavePx}" x2="${leftX + bW / 2}" y2="${groundY - ridgePx + 10}" stroke="#92400e" stroke-width="3" />
        <line x1="${leftX + bW}" y1="${groundY - eavePx}" x2="${leftX + bW / 2}" y2="${groundY - ridgePx + 10}" stroke="#92400e" stroke-width="3" />
      `;

  // Elevation markers on left side
  const levels = [
    { z: -foundDepthM, lbl: `${fmtLevel(-foundDepthM)} (temelj)` },
    { z: 0, lbl: '±0.00 (prizemlje)' },
    ...Array.from({ length: config.floors }, (_, i) => ({
      z: (i + 1) * storyStep,
      lbl: `${fmtLevel((i + 1) * storyStep)} (${i + 1 === config.floors ? 'vijenac' : `${i + 1}. kat`})`,
    })),
    { z: ridgeY, lbl: `${fmtLevel(ridgeY)} (sljeme)` },
  ];
  const levelSvg = levels
    .map((lv) => {
      const ly = groundY - lv.z * scale;
      return `
        <line x1="${leftX - 75}" y1="${ly}" x2="${leftX - 4}" y2="${ly}" stroke="#6b7280" stroke-width="0.8" stroke-dasharray="3 2" />
        <polygon points="${leftX - 18},${ly} ${leftX - 23},${ly - 6} ${leftX - 13},${ly - 6}" fill="#b8502a" />
        <text x="${leftX - 78}" y="${ly + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="9" font-weight="700" fill="#111827">${lv.lbl}</text>
      `;
    })
    .join('');

  // Wall layers legend on right side
  const legendSvg = showLegend
    ? `
      <g transform="translate(730, 96)">
        <rect x="0" y="0" width="354" height="530" fill="#f9fafb" stroke="#111827" stroke-width="1.2" />
        <text x="14" y="24" font-family="system-ui, sans-serif" font-size="12" font-weight="800" fill="#111827">SLOJEVI VANJSKOG ZIDA (U = ${physics.uWall} W/m²K)</text>
        <line x1="14" y1="34" x2="340" y2="34" stroke="#d1d5db" stroke-width="1" />
        ${physics.wallLayers
          .map(
            (layer, idx) => `
          <g transform="translate(14, ${50 + idx * 36})">
            <rect x="0" y="0" width="12" height="22" fill="${layer.colorHex}" stroke="#111827" stroke-width="0.8" />
            <text x="20" y="10" font-family="system-ui, sans-serif" font-size="10.5" font-weight="600" fill="#111827">${escXml(layer.name)}</text>
            <text x="20" y="22" font-family="ui-monospace, monospace" font-size="9" fill="#4b5563">d = ${layer.thicknessMm} mm · λ = ${layer.lambda} W/mK</text>
          </g>
        `,
          )
          .join('')}
        <line x1="14" y1="330" x2="340" y2="330" stroke="#d1d5db" stroke-width="1" />
        <text x="14" y="352" font-family="system-ui, sans-serif" font-size="11.5" font-weight="800" fill="#111827">TEHNIČKI SAŽETAK (HR EUROKOD &amp; nZEB)</text>
        <text x="14" y="374" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• Gabariti: ${config.widthM.toFixed(2)} × ${config.lengthM.toFixed(2)} m · Etaže: ${config.floors}</text>
        <text x="14" y="392" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• BRP: ${bom.grossAreaM2} m² · Visina sljemena: ${ridgeY.toFixed(2)} m</text>
        <text x="14" y="410" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• U_zid = ${physics.uWall} · U_krov = ${physics.uRoof} · U_prozor = ${physics.uWindow} W/m²K</text>
        <text x="14" y="428" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• Energetski razred: ${physics.energyClass} (${physics.nzebPass ? 'nZEB ZADOVOLJAVA' : 'DOPUNITI IZOLACIJU'})</text>
        <text x="14" y="446" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• Zvučna izolacija fasade: Rw = ${physics.facadeRwDb} dB</text>
        <text x="14" y="464" font-family="ui-monospace, monospace" font-size="9.5" fill="#374151">• Procjena ključ u ruke (s PDV): ${Math.round(bom.turnkeyWithVatEur).toLocaleString('hr-HR')} €</text>
      </g>
    `
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" height="100%" style="background:#ffffff">
    <rect x="16" y="16" width="${svgW - 32}" height="${svgH - 32}" fill="#ffffff" stroke="#111827" stroke-width="1.8" />
    <text x="38" y="48" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#111827">KARAKTERISTIČNI PRESJEK A–A (M 1:100)</text>
    <text x="38" y="64" font-family="ui-monospace, monospace" font-size="10" fill="#4b5563">Svijetla visina kata ${config.floorHeightM.toFixed(2)} m · AB ploča ${config.slabThicknessMm} mm · Krovni nagib ${config.roofPitchDeg}°</text>
    <!-- Ground terrain -->
    <line x1="36" y1="${groundY}" x2="${showLegend ? 705 : svgW - 36}" y2="${groundY}" stroke="#111827" stroke-width="2" />
    ${foundSvg}
    <!-- Left & Right cut walls -->
    <rect x="${leftX}" y="${groundY - eavePx}" width="${wallPx}" height="${eavePx}" fill="#1f2937" />
    <rect x="${leftX + bW - wallPx}" y="${groundY - eavePx}" width="${wallPx}" height="${eavePx}" fill="#1f2937" />
    ${slabsSvg.join('')}
    ${roofSectionSvg}
    ${levelSvg}
    ${legendSvg}
    ${buildTitleBlockSvg(svgW - 436, svgH - 96, 404, 72, 'PRESJEK A–A', 'LIST A-06', config, bom, physics)}
  </svg>`;
}

export function buildTechnicalDrawingPackage(
  config: BuildingConfig,
  structural: StructuralReport,
  bom: BomReport,
  physics: PhysicsReport,
  opts: DrawingRenderOptions = {},
): TechnicalDrawingPackage {
  const { storyStep, ridgeY } = computeRoofGeometry(config);
  const floorplanSvgs = Array.from({ length: config.floors }, (_, f) => ({
    floorIndex: f,
    label: f === 0 ? 'Prizemlje' : `${f}. Kat`,
    svg: buildFloorplanSvg(config, bom, physics, f, opts),
  }));

  const elevationLevelsM = [
    { label: 'Prizemlje', zM: 0 },
    ...Array.from({ length: config.floors }, (_, i) => ({
      label: i + 1 === config.floors ? 'Vijenac' : `${i + 1}. Kat`,
      zM: Number(((i + 1) * storyStep).toFixed(2)),
    })),
    { label: 'Sljeme krova', zM: Number(ridgeY.toFixed(2)) },
  ];

  return {
    floorplanSvgs,
    elevationsSvg: buildElevationsSvg(config, bom, physics, opts),
    sectionSvg: buildSectionSvg(config, structural, bom, physics, opts),
    elevationLevelsM,
    scaleLabel: '1:100 (A3)',
  };
}

/**
 * Exports a clean ASCII AutoCAD DXF (AC1009 / R12 compatible) in real meters (1:1)
 * with separated CAD layers: WALLS, OPENINGS, ROOF, DIMS, TEXT.
 * Opens cleanly in AutoCAD, ArchiCAD, BricsCAD, and LibreCAD.
 */
export function generateTechnicalDxf(config: BuildingConfig): string {
  const lines: string[] = [];
  const push = (...items: (string | number)[]) => {
    for (const it of items) lines.push(String(it));
  };

  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(0, 'LINE', 8, layer, 10, x1.toFixed(3), 20, y1.toFixed(3), 11, x2.toFixed(3), 21, y2.toFixed(3));
  };
  const addRect = (layer: string, x: number, y: number, w: number, h: number) => {
    addLine(layer, x, y, x + w, y);
    addLine(layer, x + w, y, x + w, y + h);
    addLine(layer, x + w, y + h, x, y + h);
    addLine(layer, x, y + h, x, y);
  };
  const addText = (layer: string, x: number, y: number, height: number, text: string) => {
    push(0, 'TEXT', 8, layer, 10, x.toFixed(3), 20, y.toFixed(3), 40, height.toFixed(2), 1, text);
  };

  push(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  push(0, 'SECTION', 2, 'ENTITIES');

  const W = config.widthM;
  const L = config.lengthM;
  const { totalWallT, storyStep, eaveY, ridgeY } = computeRoofGeometry(config);

  // 1. Floorplans laid out horizontally in meters (1:1)
  for (let f = 0; f < config.floors; f++) {
    const ox = f * (W + 6);
    addRect('WALLS', ox, 0, W, L);
    addRect('WALLS', ox + totalWallT, totalWallT, W - totalWallT * 2, L - totalWallT * 2);
    addText('TEXT', ox, L + 1.1, 0.45, `${f === 0 ? 'TLOCRT PRIZEMLJA' : `TLOCRT ${f}. KATA`} (${fmtLevel(f * storyStep)} m)`);

    // Rooms
    const rooms = getDisplayInteriorRooms(config).filter((r) => roomAppliesToFloor(r, f));
    for (const r of rooms) {
      const box = roomBoxM(r, W, L);
      const rx = ox + box.x0;
      const ry = L - box.y0 - box.h;
      const rw = box.w;
      const rh = box.h;
      addRect('WALLS', rx, ry, rw, rh);
      addText('TEXT', rx + 0.3, ry + rh / 2, 0.25, `${r.name} ${(r.areaM2 > 0 ? r.areaM2 : rw * rh * 0.92).toFixed(1)} m2`);
    }

    // Outer dimension lines
    addLine('DIMS', ox, -1.2, ox + W, -1.2);
    addText('DIMS', ox + W / 2 - 0.8, -1.7, 0.3, `${W.toFixed(2)} m`);
    addLine('DIMS', ox - 1.2, 0, ox - 1.2, L);
    addText('DIMS', ox - 2.6, L / 2, 0.3, `${L.toFixed(2)} m`);
  }

  // 2. South Elevation + Section A-A placed neatly below floorplans
  const elevY = -(ridgeY + 6);
  addRect('WALLS', 0, elevY, W, eaveY);
  if (config.roofShape === 'flat') {
    addRect('ROOF', 0, elevY + eaveY, W, ridgeY - eaveY);
  } else {
    addLine('ROOF', -0.5, elevY + eaveY, W / 2, elevY + ridgeY);
    addLine('ROOF', W / 2, elevY + ridgeY, W + 0.5, elevY + eaveY);
  }
  addText('TEXT', 0, elevY - 1.0, 0.45, `JUZNO PROCELJE · SLJEME ${fmtLevel(ridgeY)} m`);

  // Cross-Section A-A next to South Elevation
  const secX = W + 6;
  addRect('WALLS', secX, elevY, W, eaveY);
  for (let f = 1; f <= config.floors; f++) {
    addLine('WALLS', secX, elevY + f * storyStep, secX + W, elevY + f * storyStep);
  }
  addLine('ROOF', secX - 0.5, elevY + eaveY, secX + W / 2, elevY + ridgeY);
  addLine('ROOF', secX + W / 2, elevY + ridgeY, secX + W + 0.5, elevY + eaveY);
  addText('TEXT', secX, elevY - 1.0, 0.45, 'PRESJEK A-A (M 1:100)');

  push(0, 'ENDSEC', 0, 'EOF');
  return lines.join('\n');
}

export function downloadTextAsset(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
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
 * Opens an A3 Landscape print-ready HTML document containing all 1:100 sheets
 * (each floorplan, 4 elevations, and section A-A) ready for browser Print / Save as PDF.
 */
export function openTechnicalDrawingsPrintSheet(
  pkg: TechnicalDrawingPackage,
  projectName: string,
): boolean {
  const win = window.open('', '_blank', 'width=1280,height=900');
  if (!win) return false;
  const sheets = [
    ...pkg.floorplanSvgs.map((f) => f.svg),
    pkg.elevationsSvg,
    pkg.sectionSvg,
  ];
  const html = `<!doctype html>
<html lang="hr">
<head>
  <meta charset="utf-8" />
  <title>${escXml(projectName)} — Tehnički nacrti M 1:100 (A3)</title>
  <style>
    @page { size: A3 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #e5e7eb; font-family: system-ui, sans-serif; }
    .toolbar { position: sticky; top: 0; z-index: 10; background: #141413; color: #fff; padding: 10px 18px; display: flex; justify-content: space-between; align-items: center; }
    .toolbar button { background: #d4522e; color: #fff; border: none; padding: 8px 16px; border-radius: 5px; font-weight: 700; cursor: pointer; }
    .sheet { width: 100%; max-width: 1180px; margin: 16px auto; background: #fff; box-shadow: 0 8px 30px rgba(0,0,0,0.12); page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none; }
      .sheet { margin: 0; max-width: none; box-shadow: none; height: 100vh; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>${escXml(projectName)}</strong> · Komplet tehničkih nacrta M 1:100 (A3 · ${sheets.length} listova)</span>
    <button onclick="window.print()">Ispiši / Spremi PDF (A3)</button>
  </div>
  ${sheets.map((svg) => `<div class="sheet">${svg}</div>`).join('')}
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
