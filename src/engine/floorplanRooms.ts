import type {
  FloorplanLayout,
  FloorplanRoom,
  InternalWall,
  RoomKind,
} from '../types/building';

export interface RoomKindMeta {
  kind: RoomKind;
  labelHr: string;
  shortLabel: string;
  fillHex: string;
  strokeHex: string;
  furnitureSummary: string;
}

export const ROOM_KIND_META: Record<RoomKind, RoomKindMeta> = {
  living: {
    kind: 'living',
    labelHr: 'Dnevni boravak',
    shortLabel: 'Dnevni',
    fillHex: 'rgba(184, 80, 42, 0.08)',
    strokeHex: '#B8502A',
    furnitureSummary: 'Garnitura, tepih, stolić, TV komoda',
  },
  kitchen: {
    kind: 'kitchen',
    labelHr: 'Kuhinja',
    shortLabel: 'Kuhinja',
    fillHex: 'rgba(154, 88, 7, 0.09)',
    strokeHex: '#9A5807',
    furnitureSummary: 'Kuhinjski otok + radna ploča',
  },
  dining: {
    kind: 'dining',
    labelHr: 'Blagovaonica',
    shortLabel: 'Blagov.',
    fillHex: 'rgba(180, 120, 50, 0.08)',
    strokeHex: '#a16207',
    furnitureSummary: 'Hrastov stol + 4 stolice',
  },
  bedroom: {
    kind: 'bedroom',
    labelHr: 'Spavaća soba',
    shortLabel: 'Spavaća',
    fillHex: 'rgba(27, 107, 64, 0.08)',
    strokeHex: '#1B6B40',
    furnitureSummary: 'Bračni krevet, noćni ormarići, ormar',
  },
  bathroom: {
    kind: 'bathroom',
    labelHr: 'Kupaonica / WC',
    shortLabel: 'Kupaonica',
    fillHex: 'rgba(2, 132, 199, 0.11)',
    strokeHex: '#0284c7',
    furnitureSummary: 'Kada/tuš, umivaonik, WC, keramika',
  },
  office: {
    kind: 'office',
    labelHr: 'Radna soba / Ured',
    shortLabel: 'Ured',
    fillHex: 'rgba(99, 102, 241, 0.08)',
    strokeHex: '#4f46e5',
    furnitureSummary: 'Radni stol, stolica, polica',
  },
  hallway: {
    kind: 'hallway',
    labelHr: 'Hodnik / Ulaz',
    shortLabel: 'Hodnik',
    fillHex: 'rgba(120, 113, 108, 0.08)',
    strokeHex: '#78716c',
    furnitureSummary: 'Klupa, ugradbeni ormar',
  },
  storage: {
    kind: 'storage',
    labelHr: 'Ostava / Tehnička',
    shortLabel: 'Ostava',
    fillHex: 'rgba(83, 82, 77, 0.08)',
    strokeHex: '#53524D',
    furnitureSummary: 'Police, tehnička oprema / bojler',
  },
};

export function inferRoomKind(room: Pick<FloorplanRoom, 'name' | 'kind'>): RoomKind {
  if (room.kind && ROOM_KIND_META[room.kind]) return room.kind;
  const n = (room.name || '').toLowerCase();
  if (/kupaon|wc|toalet|tuš|bath/.test(n)) return 'bathroom';
  if (/kuhinj|kitchen/.test(n)) return 'kitchen';
  if (/blagov|dining/.test(n)) return 'dining';
  if (/spava|soba|bed|master/.test(n)) return 'bedroom';
  if (/radn|ured|office|study/.test(n)) return 'office';
  if (/hodnik|ulaz|predsob|stubiš|hall/.test(n)) return 'hallway';
  if (/ostav|tehni|spremi|kotlov|praon/.test(n)) return 'storage';
  return 'living';
}

function wallsApplyToFloor(
  wallFloor: 'all' | 'ground' | 'upper' | undefined,
  roomFloor: 'all' | 'ground' | 'upper' | undefined,
): boolean {
  const wf = wallFloor ?? 'all';
  const rf = roomFloor ?? 'all';
  if (wf === 'all' || rf === 'all') return true;
  return wf === rf;
}

/**
 * Ray-casts from a room's center (x, y) to the nearest enclosing internal/perimeter walls
 * in all 4 cardinal directions to compute exact enclosed room bounds and real net m²!
 */
export function computeRoomEnclosingBox(
  room: FloorplanRoom,
  internalWalls: InternalWall[],
  widthM: number,
  lengthM: number,
  wallThicknessM = 0.25,
): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  roomWidthM: number;
  roomDepthM: number;
  areaM2: number;
} {
  let minX = 0;
  let maxX = 1;
  let minY = 0;
  let maxY = 1;

  const rx = room.x;
  const ry = room.y;

  for (const w of internalWalls) {
    if (!wallsApplyToFloor(w.floor, room.floor)) continue;
    const dx = Math.abs(w.x2 - w.x1);
    const dy = Math.abs(w.y2 - w.y1);

    // Nearly vertical wall -> bounds left/right X if its Y span covers ry
    if (dy >= dx) {
      const wyMin = Math.min(w.y1, w.y2) - 0.02;
      const wyMax = Math.max(w.y1, w.y2) + 0.02;
      if (ry >= wyMin && ry <= wyMax) {
        const t = dy > 1e-4 ? (ry - w.y1) / (w.y2 - w.y1) : 0.5;
        const wx = w.x1 + Math.max(0, Math.min(1, t)) * (w.x2 - w.x1);
        if (wx < rx - 0.015 && wx > minX) minX = wx;
        if (wx > rx + 0.015 && wx < maxX) maxX = wx;
      }
    } else {
      // Nearly horizontal wall -> bounds top/bottom Y if its X span covers rx
      const wxMin = Math.min(w.x1, w.x2) - 0.02;
      const wxMax = Math.max(w.x1, w.x2) + 0.02;
      if (rx >= wxMin && rx <= wxMax) {
        const t = dx > 1e-4 ? (rx - w.x1) / (w.x2 - w.x1) : 0.5;
        const wy = w.y1 + Math.max(0, Math.min(1, t)) * (w.y2 - w.y1);
        if (wy < ry - 0.015 && wy > minY) minY = wy;
        if (wy > ry + 0.015 && wy < maxY) maxY = wy;
      }
    }
  }

  const innerW = Math.max(2, widthM - wallThicknessM * 2);
  const innerL = Math.max(2, lengthM - wallThicknessM * 2);
  const roomWidthM = Math.max(1.2, (maxX - minX) * innerW);
  const roomDepthM = Math.max(1.2, (maxY - minY) * innerL);
  // Deduct minor internal partition thickness (~4%) for realistic net usable floor area
  const areaM2 = Number(Math.max(2.5, roomWidthM * roomDepthM * 0.96).toFixed(1));

  return { minX, maxX, minY, maxY, roomWidthM, roomDepthM, areaM2 };
}

/**
 * Recalculates exact m² for all rooms whenever internal partition walls are dragged, added, or deleted.
 */
export function recalculateRoomsFromWalls(
  rooms: FloorplanRoom[],
  internalWalls: InternalWall[],
  widthM: number,
  lengthM: number,
  wallThicknessM = 0.25,
): FloorplanRoom[] {
  return rooms.map((rm) => {
    const box = computeRoomEnclosingBox(rm, internalWalls, widthM, lengthM, wallThicknessM);
    return {
      ...rm,
      kind: inferRoomKind(rm),
      wRatio: Number((box.maxX - box.minX).toFixed(3)),
      hRatio: Number((box.maxY - box.minY).toFixed(3)),
      areaM2: box.areaM2,
    };
  });
}

export type FloorplanTemplateId = 'open_villa' | 'family_3bed' | 'two_apartments';

/**
 * Generates clean, architectural 1-click room + partition layouts with real 3D furniture sync!
 */
export function applyFloorplanRoomTemplate(
  current: FloorplanLayout,
  templateId: FloorplanTemplateId,
  widthM: number,
  lengthM: number,
  wallThicknessM = 0.25,
): FloorplanLayout {
  let walls: InternalWall[] = [];
  let rooms: FloorplanRoom[] = [];

  if (templateId === 'open_villa') {
    walls = [
      // Ground floor: enclosed bathroom/WC in NE corner + hallway partition
      {
        id: 'iw-open-1',
        x1: 0.68,
        y1: 0,
        x2: 0.68,
        y2: 0.44,
        loadBearing: false,
        floor: 'ground',
        hasDoor: true,
        label: 'Pregrada kupaonice',
      },
      {
        id: 'iw-open-2',
        x1: 0.68,
        y1: 0.44,
        x2: 1,
        y2: 0.44,
        loadBearing: false,
        floor: 'ground',
        hasDoor: true,
        label: 'Pregrada kupaonice',
      },
      // Upper floor: central load-bearing spine + 2 bedrooms + bathroom
      {
        id: 'iw-open-3',
        x1: 0.5,
        y1: 0,
        x2: 0.5,
        y2: 1,
        loadBearing: true,
        floor: 'upper',
        hasDoor: true,
        label: 'Nosivi zid kata',
      },
      {
        id: 'iw-open-4',
        x1: 0.5,
        y1: 0.45,
        x2: 1,
        y2: 0.45,
        loadBearing: false,
        floor: 'upper',
        hasDoor: true,
        label: 'Pregrada spavaće',
      },
    ];
    rooms = [
      { id: 'rm-liv', name: 'Dnevni boravak', kind: 'living', floor: 'ground', x: 0.34, y: 0.72, areaM2: 34 },
      { id: 'rm-kit', name: 'Kuhinja s otokom', kind: 'kitchen', floor: 'ground', x: 0.32, y: 0.22, areaM2: 18 },
      { id: 'rm-din', name: 'Blagovaonica', kind: 'dining', floor: 'ground', x: 0.78, y: 0.72, areaM2: 16 },
      { id: 'rm-bath-g', name: 'Kupaonica / WC', kind: 'bathroom', floor: 'ground', x: 0.84, y: 0.22, areaM2: 8 },
      { id: 'rm-bed-1', name: 'Master spavaća', kind: 'bedroom', floor: 'upper', x: 0.25, y: 0.62, areaM2: 24 },
      { id: 'rm-bed-2', name: 'Spavaća soba 2', kind: 'bedroom', floor: 'upper', x: 0.75, y: 0.74, areaM2: 18 },
      { id: 'rm-bath-u', name: 'Kupaonica kat', kind: 'bathroom', floor: 'upper', x: 0.75, y: 0.22, areaM2: 11 },
    ];
  } else if (templateId === 'family_3bed') {
    walls = [
      {
        id: 'iw-fam-1',
        x1: 0.54,
        y1: 0,
        x2: 0.54,
        y2: 1,
        loadBearing: true,
        floor: 'all',
        hasDoor: true,
        label: 'Središnji nosivi zid',
      },
      {
        id: 'iw-fam-2',
        x1: 0.54,
        y1: 0.46,
        x2: 1,
        y2: 0.46,
        loadBearing: false,
        floor: 'all',
        hasDoor: true,
        label: 'Pregrada sobe',
      },
      {
        id: 'iw-fam-3',
        x1: 0,
        y1: 0.42,
        x2: 0.54,
        y2: 0.42,
        loadBearing: false,
        floor: 'upper',
        hasDoor: true,
        label: 'Pregrada kupaonice',
      },
    ];
    rooms = [
      { id: 'rm-f-liv', name: 'Dnevni boravak', kind: 'living', floor: 'ground', x: 0.27, y: 0.72, areaM2: 28 },
      { id: 'rm-f-kit', name: 'Kuhinja & blagov.', kind: 'kitchen', floor: 'ground', x: 0.27, y: 0.24, areaM2: 18 },
      { id: 'rm-f-bath', name: 'Kupaonica', kind: 'bathroom', floor: 'ground', x: 0.77, y: 0.23, areaM2: 9 },
      { id: 'rm-f-off', name: 'Gostinjska / Ured', kind: 'office', floor: 'ground', x: 0.77, y: 0.73, areaM2: 15 },
      { id: 'rm-f-b1', name: 'Spavaća 1', kind: 'bedroom', floor: 'upper', x: 0.27, y: 0.72, areaM2: 20 },
      { id: 'rm-f-b2', name: 'Spavaća 2', kind: 'bedroom', floor: 'upper', x: 0.77, y: 0.73, areaM2: 16 },
      { id: 'rm-f-b3', name: 'Dječja soba', kind: 'bedroom', floor: 'upper', x: 0.77, y: 0.23, areaM2: 13 },
      { id: 'rm-f-bu', name: 'Kupaonica kat', kind: 'bathroom', floor: 'upper', x: 0.27, y: 0.21, areaM2: 10 },
    ];
  } else {
    // two_apartments: symmetric 2-unit layout ideal for Zadar rental apartments!
    walls = [
      {
        id: 'iw-apt-mid',
        x1: 0.5,
        y1: 0,
        x2: 0.5,
        y2: 1,
        loadBearing: true,
        floor: 'all',
        hasDoor: false,
        label: 'Međustambeni zid (zvučni)',
      },
      {
        id: 'iw-apt-l1',
        x1: 0,
        y1: 0.44,
        x2: 0.5,
        y2: 0.44,
        loadBearing: false,
        floor: 'all',
        hasDoor: true,
        label: 'Pregrada Apt A',
      },
      {
        id: 'iw-apt-l2',
        x1: 0.26,
        y1: 0,
        x2: 0.26,
        y2: 0.44,
        loadBearing: false,
        floor: 'all',
        hasDoor: true,
        label: 'Kupaonica Apt A',
      },
      {
        id: 'iw-apt-r1',
        x1: 0.5,
        y1: 0.44,
        x2: 1,
        y2: 0.44,
        loadBearing: false,
        floor: 'all',
        hasDoor: true,
        label: 'Pregrada Apt B',
      },
      {
        id: 'iw-apt-r2',
        x1: 0.74,
        y1: 0,
        x2: 0.74,
        y2: 0.44,
        loadBearing: false,
        floor: 'all',
        hasDoor: true,
        label: 'Kupaonica Apt B',
      },
    ];
    rooms = [
      { id: 'rm-a-liv', name: 'Apt A — Dnevni/Kuh.', kind: 'living', floor: 'all', x: 0.25, y: 0.72, areaM2: 24 },
      { id: 'rm-a-bed', name: 'Apt A — Spavaća', kind: 'bedroom', floor: 'all', x: 0.13, y: 0.22, areaM2: 11 },
      { id: 'rm-a-bath', name: 'Apt A — Kupaonica', kind: 'bathroom', floor: 'all', x: 0.38, y: 0.22, areaM2: 6 },
      { id: 'rm-b-liv', name: 'Apt B — Dnevni/Kuh.', kind: 'living', floor: 'all', x: 0.75, y: 0.72, areaM2: 24 },
      { id: 'rm-b-bath', name: 'Apt B — Kupaonica', kind: 'bathroom', floor: 'all', x: 0.62, y: 0.22, areaM2: 6 },
      { id: 'rm-b-bed', name: 'Apt B — Spavaća', kind: 'bedroom', floor: 'all', x: 0.87, y: 0.22, areaM2: 11 },
    ];
  }

  return {
    ...current,
    internalWalls: walls,
    rooms: recalculateRoomsFromWalls(rooms, walls, widthM, lengthM, wallThicknessM),
  };
}
