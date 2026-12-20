import { inferRoomKind, ROOM_KIND_META } from './floorplanRooms';
import type {
  BathroomStyleId,
  BuildingConfig,
  FloorplanRoom,
  FurnitureTierId,
  InteriorDesignConfig,
  InteriorLightingId,
  InteriorStyleId,
  KitchenLayoutId,
  RoomFloorFinishId,
  RoomKind,
  StaircaseStyleId,
} from '../types/building';

export interface InteriorStylePalette {
  id: InteriorStyleId;
  nameHr: string;
  taglineHr: string;
  descriptionHr: string;
  wallHex: string;
  woodPrimaryHex: string;
  woodSecondaryHex: string;
  fabricHex: string;
  accentHex: string;
  rugHex: string;
  cabinetHex: string;
  worktopHex: string;
  metalHex: string;
  bathTileHex: string;
  ledHex: string;
  defaultLivingFloor: RoomFloorFinishId;
  defaultWetFloor: RoomFloorFinishId;
  costMultiplier: number;
  swatches: [string, string, string, string];
}

export const INTERIOR_STYLES: Record<InteriorStyleId, InteriorStylePalette> = {
  mediterranean_minimal: {
    id: 'mediterranean_minimal',
    nameHr: 'Mediteranski minimalizam',
    taglineHr: 'Topli vapneni bijeli tonovi, svijetli hrast i dalmatinski travertin',
    descriptionHr:
      'Prozračni jadranski stil s toplim bijelim zidovima, svijetlim četkanim hrastom, prirodnim lanom, terakota akcentima i kamenim pločama.',
    wallHex: '#f5f2eb',
    woodPrimaryHex: '#c29b6c',
    woodSecondaryHex: '#9c7850',
    fabricHex: '#e6e1d6',
    accentHex: '#c26038',
    rugHex: '#dcd6c8',
    cabinetHex: '#f1eee7',
    worktopHex: '#ebe6dc',
    metalHex: '#2e3136',
    bathTileHex: '#e8e2d5',
    ledHex: '#ffd7a1',
    defaultLivingFloor: 'travertine',
    defaultWetFloor: 'travertine',
    costMultiplier: 1.0,
    swatches: ['#f5f2eb', '#c29b6c', '#e6e1d6', '#c26038'],
  },
  japandi: {
    id: 'japandi',
    nameHr: 'Japandi',
    taglineHr: 'Skandinavska toplina + japanski mir · jasen, glina i mat kadulja',
    descriptionHr:
      'Smirena wabi-sabi estetika s niskim linijama namještaja, svijetlim jasenom, toplom bež-glinom, maslinasto-zelenim akcentima i skrivenom linearnom rasvjetom.',
    wallHex: '#ece6db',
    woodPrimaryHex: '#cfb089',
    woodSecondaryHex: '#7d6852',
    fabricHex: '#d8d0c3',
    accentHex: '#5c6e58',
    rugHex: '#cbc2b2',
    cabinetHex: '#dfd8ca',
    worktopHex: '#d8d1c5',
    metalHex: '#30302e',
    bathTileHex: '#d6d2c7',
    ledHex: '#ffe1b8',
    defaultLivingFloor: 'oak_parquet',
    defaultWetFloor: 'microcement',
    costMultiplier: 1.08,
    swatches: ['#ece6db', '#cfb089', '#5c6e58', '#7d6852'],
  },
  luxury_stone_walnut: {
    id: 'luxury_stone_walnut',
    nameHr: 'Luksuzni kamen & orah',
    taglineHr: 'Američki orah, tamni mramor/travertin, četkani mesing i antracit',
    descriptionHr:
      'High-end hotelski i rezidencijalni interijer za luksuzne zadarske vile: tamni orah po mjeri, Calacatta/Nero kamen, bouclé tkanine i mesingani detalji.',
    wallHex: '#e6e2da',
    woodPrimaryHex: '#5c3d28',
    woodSecondaryHex: '#3c271a',
    fabricHex: '#464950',
    accentHex: '#b8904a',
    rugHex: '#7b7871',
    cabinetHex: '#2a2c31',
    worktopHex: '#2f3238',
    metalHex: '#b8904a',
    bathTileHex: '#515459',
    ledHex: '#ffcf8e',
    defaultLivingFloor: 'oak_parquet',
    defaultWetFloor: 'travertine',
    costMultiplier: 1.28,
    swatches: ['#5c3d28', '#2a2c31', '#b8904a', '#e6e2da'],
  },
};

export const KITCHEN_LAYOUT_META: Record<
  KitchenLayoutId,
  { id: KitchenLayoutId; labelHr: string; descHr: string; baseEur: number }
> = {
  island: {
    id: 'island',
    labelHr: 'Kuhinja s otokom',
    descHr: 'Stražnji visoki elementi + skulpturalni kameni otok, indukcija/napa i 3 barske stolice',
    baseEur: 14800,
  },
  l_shape: {
    id: 'l_shape',
    labelHr: 'L-kuhinja (kutna)',
    descHr: 'Kutni donji i gornji elementi po mjeri + visoka kolona za pećnicu i hladnjak',
    baseEur: 10900,
  },
};

export const STAIRCASE_STYLE_META: Record<
  StaircaseStyleId,
  { id: StaircaseStyleId; labelHr: string; descHr: string; pricePerFlightEur: number }
> = {
  floating_oak_glass: {
    id: 'floating_oak_glass',
    labelHr: 'Lebdeća drvena + staklo',
    descHr: 'Skriveni čelični nosač, masivna hrast/orah gazišta i kaljena staklena ograda (16 mm)',
    pricePerFlightEur: 11800,
  },
  concrete_stone: {
    id: 'concrete_stone',
    labelHr: 'AB stubište + kamen',
    descHr: 'Monolitno AB stubište obloženo travertinom/kamenom sa stepenišnom LED rasvjetom',
    pricePerFlightEur: 8400,
  },
};

export const BATHROOM_STYLE_META: Record<
  BathroomStyleId,
  { id: BathroomStyleId; labelHr: string; descHr: string; baseEur: number }
> = {
  walkin_spa: {
    id: 'walkin_spa',
    labelHr: 'Walk-in stakleni SPA tuš',
    descHr: 'Walk-in kaljeno staklo, podžbukna rain-shower miješalica, dvostruki umivaonik i LED ogledalo',
    baseEur: 6900,
  },
  freestanding_tub: {
    id: 'freestanding_tub',
    labelHr: 'Samostojeća dizajnerska kada',
    descHr: 'Skulpturalna samostojeća kada sa podnom miješalicom, drveni ormarić i SPA rasvjeta',
    baseEur: 8600,
  },
};

export const INTERIOR_LIGHTING_META: Record<
  InteriorLightingId,
  { id: InteriorLightingId; labelHr: string; descHr: string; eurPerM2: number }
> = {
  recessed_spot: {
    id: 'recessed_spot',
    labelHr: 'Ugradbeni LED spotovi',
    descHr: 'Minimalistički ugradbeni LED downlighti u spuštenom stropu (CRI 90+)',
    eurPerM2: 32,
  },
  cove_linear: {
    id: 'cove_linear',
    labelHr: 'Skrivena linijska LED',
    descHr: 'Periferna indirektna LED traka u gipsanim kaskadama + magnetna šina',
    eurPerM2: 54,
  },
  designer_pendant: {
    id: 'designer_pendant',
    labelHr: 'Dizajnerske visilice + LED',
    descHr: 'Arhitektonske visilice iznad otoka/blagovaonice + ambijentalna rasvjeta',
    eurPerM2: 68,
  },
};

export const FURNITURE_TIER_META: Record<
  FurnitureTierId,
  { id: FurnitureTierId; labelHr: string; descHr: string; multiplier: number }
> = {
  standard: {
    id: 'standard',
    labelHr: 'Standard (Brzo useljenje)',
    descHr: 'Kvalitetan serijski namještaj + standardni aparati (idealno za najam / apartmane)',
    multiplier: 0.78,
  },
  custom_carpentry: {
    id: 'custom_carpentry',
    labelHr: 'Po mjeri — Stolar Zadar',
    descHr: 'Kuhinja, ormari i kupaonice po mjeri (Egger/FunderMax, Blum okovi, Bosch/Electrolux)',
    multiplier: 1.0,
  },
  designer_italian: {
    id: 'designer_italian',
    labelHr: 'Dizajnerski / Luksuzna vila',
    descHr: 'Talijanski namještaj, prirodni furnir/kamen, Miele aparati i KNX pametna rasvjeta',
    multiplier: 1.42,
  },
};

const FLOOR_FINISH_EUR_M2: Record<RoomFloorFinishId, { labelHr: string; eurM2: number }> = {
  oak_parquet: { labelHr: 'Troslojni četkani hrast parket', eurM2: 88 },
  travertine: { labelHr: 'Prirodni kamen / travertin ploče', eurM2: 112 },
  microcement: { labelHr: 'Bešavni arhitektonski mikrocement', eurM2: 105 },
  ceramic_tile: { labelHr: 'Porculanska keramika velikog formata', eurM2: 74 },
};

export function getDefaultInteriorConfig(config?: Partial<BuildingConfig>): InteriorDesignConfig {
  const existing = config?.interiorDesign;
  const isVilla = config?.buildingType === 'villa';
  return {
    style: existing?.style ?? (isVilla ? 'luxury_stone_walnut' : 'mediterranean_minimal'),
    kitchenLayout: existing?.kitchenLayout ?? 'island',
    staircaseStyle: existing?.staircaseStyle ?? 'floating_oak_glass',
    bathroomStyle: existing?.bathroomStyle ?? (isVilla ? 'freestanding_tub' : 'walkin_spa'),
    lightingType: existing?.lightingType ?? (isVilla ? 'cove_linear' : 'designer_pendant'),
    furnitureTier: existing?.furnitureTier ?? 'custom_carpentry',
    includeTurnkeyFurnitureInBom: existing?.includeTurnkeyFurnitureInBom ?? false,
  };
}

export function getEffectiveRoomStyle(
  room: Pick<FloorplanRoom, 'interiorStyle'> | undefined,
  interior: InteriorDesignConfig,
): InteriorStyleId {
  return room?.interiorStyle ?? interior.style;
}

export function getEffectiveRoomLighting(
  room: Pick<FloorplanRoom, 'lightingType'> | undefined,
  interior: InteriorDesignConfig,
): InteriorLightingId {
  return room?.lightingType ?? interior.lightingType;
}

export function getEffectiveRoomFloorFinish(
  room: Pick<FloorplanRoom, 'floorFinish' | 'kind' | 'name' | 'interiorStyle'>,
  interior: InteriorDesignConfig,
): RoomFloorFinishId {
  if (room.floorFinish) return room.floorFinish;
  const kind = inferRoomKind(room);
  const style = INTERIOR_STYLES[getEffectiveRoomStyle(room, interior)];
  if (kind === 'bathroom' || kind === 'kitchen' || kind === 'storage') {
    return style.defaultWetFloor;
  }
  return style.defaultLivingFloor;
}

export interface RoomInteriorCostBreakdown {
  roomId: string;
  roomName: string;
  kind: RoomKind;
  floorLabel: string;
  areaM2: number;
  styleId: InteriorStyleId;
  floorFinish: RoomFloorFinishId;
  lightingType: InteriorLightingId;
  floorFinishEur: number;
  wallPaintAndDoorsEur: number;
  lightingEur: number;
  furnitureAndEquipEur: number;
  furnitureDescHr: string;
  totalNetEur: number;
}

export interface InteriorTurnkeyBomReport {
  interior: InteriorDesignConfig;
  rooms: RoomInteriorCostBreakdown[];
  staircaseFlights: number;
  staircaseLabelHr: string;
  staircaseNetEur: number;
  finishesAndLightingNetEur: number;
  kitchenAndBathNetEur: number;
  furnitureAndJoineryNetEur: number;
  totalAreaM2: number;
  totalNetEur: number;
  vat25Eur: number;
  totalGrossEur: number;
  eurPerM2Gross: number;
}

function buildSynthesizedUpperRooms(config: BuildingConfig): FloorplanRoom[] {
  const netFloorM2 = Math.max(24, config.widthM * config.lengthM * 0.84);
  return [
    {
      id: 'auto-bed-1',
      name: 'Master spavaća soba',
      kind: 'bedroom',
      floor: 'upper',
      x: 0.28,
      y: 0.68,
      wRatio: 0.44,
      hRatio: 0.48,
      areaM2: Number((netFloorM2 * 0.34).toFixed(1)),
    },
    {
      id: 'auto-bed-2',
      name: 'Spavaća soba 2',
      kind: 'bedroom',
      floor: 'upper',
      x: 0.74,
      y: 0.68,
      wRatio: 0.4,
      hRatio: 0.46,
      areaM2: Number((netFloorM2 * 0.28).toFixed(1)),
    },
    {
      id: 'auto-bath-1',
      name: 'Kupaonica kat',
      kind: 'bathroom',
      floor: 'upper',
      x: 0.76,
      y: 0.24,
      wRatio: 0.28,
      hRatio: 0.34,
      areaM2: Number(Math.max(6.5, netFloorM2 * 0.14).toFixed(1)),
    },
  ];
}

function buildSynthesizedRooms(config: BuildingConfig): FloorplanRoom[] {
  const netFloorM2 = Math.max(24, config.widthM * config.lengthM * 0.84);
  const out: FloorplanRoom[] = [
    {
      id: 'auto-living',
      name: 'Dnevni boravak',
      kind: 'living',
      floor: 'ground',
      x: 0.28,
      y: 0.72,
      wRatio: 0.44,
      hRatio: 0.48,
      areaM2: Number((netFloorM2 * 0.36).toFixed(1)),
    },
    {
      id: 'auto-kitchen',
      name: 'Kuhinja',
      kind: 'kitchen',
      floor: 'ground',
      x: 0.26,
      y: 0.25,
      wRatio: 0.4,
      hRatio: 0.36,
      areaM2: Number((netFloorM2 * 0.18).toFixed(1)),
    },
    {
      id: 'auto-dining',
      name: 'Blagovaonica',
      kind: 'dining',
      floor: 'ground',
      x: 0.72,
      y: 0.72,
      wRatio: 0.36,
      hRatio: 0.42,
      areaM2: Number((netFloorM2 * 0.18).toFixed(1)),
    },
    {
      id: 'auto-bath-0',
      name: 'Kupaonica prizemlje',
      kind: 'bathroom',
      floor: 'ground',
      x: 0.78,
      y: 0.24,
      wRatio: 0.26,
      hRatio: 0.32,
      areaM2: Number(Math.max(5.5, netFloorM2 * 0.12).toFixed(1)),
    },
  ];

  if (config.floors >= 2) {
    out.push(...buildSynthesizedUpperRooms(config));
  }
  return out;
}

export function getDisplayInteriorRooms(config: BuildingConfig): FloorplanRoom[] {
  const rooms = config.floorplan.rooms ?? [];
  if (rooms.length === 0) return buildSynthesizedRooms(config);

  const isMultiFloorSingleFamily =
    config.floors >= 2 &&
    !config.multiUnit?.enabled &&
    config.buildingType !== 'steel_hall';

  if (!isMultiFloorSingleFamily) return rooms;

  const hasExplicitUpper = rooms.some((rm) => rm.floor === 'upper');
  if (hasExplicitUpper) return rooms;

  // Legacy presets (house, villa, clt_house) define ground-floor rooms without explicit `floor`.
  // Assign them cleanly to 'ground' and synthesize upper-floor bedrooms + bathroom so Dollhouse Floor 1 & Walkthrough are fully furnished and clickable!
  const normalizedGround: FloorplanRoom[] = rooms.map((rm) =>
    rm.floor ? rm : { ...rm, floor: 'ground' },
  );
  return [...normalizedGround, ...buildSynthesizedUpperRooms(config)];
}

/**
 * Calculates realistic Zadar 2025/2026 room-by-room turnkey interior finishes,
 * lighting, kitchen, bathroom, staircase, and bespoke furniture BOM.
 */
export function calculateInteriorTurnkeyBom(config: BuildingConfig): InteriorTurnkeyBomReport {
  const interior = getDefaultInteriorConfig(config);
  const tierMult = FURNITURE_TIER_META[interior.furnitureTier].multiplier;
  const displayRooms = getDisplayInteriorRooms(config);
  const multiUnitMultiplier =
    config.multiUnit?.enabled && config.multiUnit.unitsPerFloor > 1
      ? Math.max(1, config.multiUnit.unitsPerFloor * Math.max(1, config.floors))
      : 1;

  const rooms: RoomInteriorCostBreakdown[] = displayRooms.map((rm) => {
    const kind = inferRoomKind(rm);
    const styleId = getEffectiveRoomStyle(rm, interior);
    const styleMeta = INTERIOR_STYLES[styleId];
    const lightingType = getEffectiveRoomLighting(rm, interior);
    const floorFinish = getEffectiveRoomFloorFinish(rm, interior);

    const areaM2 = Math.max(3, rm.areaM2 || 14);
    const floorFinishEur = Math.round(areaM2 * FLOOR_FINISH_EUR_M2[floorFinish].eurM2);
    // Decorative paint / micro-skim + 1 architectural concealed/wood interior door (850 €)
    const hasDoor = kind !== 'living' && kind !== 'dining' && kind !== 'kitchen';
    const wallPaintAndDoorsEur = Math.round(
      areaM2 * 24 * styleMeta.costMultiplier + (hasDoor ? 890 : 0),
    );
    const lightingEur = Math.round(
      areaM2 * INTERIOR_LIGHTING_META[lightingType].eurPerM2 * styleMeta.costMultiplier,
    );

    let baseFurnEur = 0;
    let furnitureDescHr = ROOM_KIND_META[kind].furnitureSummary;

    if (kind === 'kitchen') {
      const kMeta = KITCHEN_LAYOUT_META[interior.kitchenLayout];
      baseFurnEur = kMeta.baseEur;
      furnitureDescHr = `${kMeta.labelHr} + radna ploča + ugradbeni aparati`;
    } else if (kind === 'bathroom') {
      const bMeta = BATHROOM_STYLE_META[interior.bathroomStyle];
      baseFurnEur = bMeta.baseEur;
      furnitureDescHr = `${bMeta.labelHr} + sanitarije, keramika zidova i ormarić`;
    } else if (kind === 'living') {
      baseFurnEur = 6800 + Math.round(areaM2 * 95);
      furnitureDescHr = 'Dizajnerska L-garnitura, tepih, stolić, TV zid po mjeri + zavjese';
    } else if (kind === 'dining') {
      baseFurnEur = 3400;
      furnitureDescHr = 'Masivni blagovaonski stol (hrast/orah) + 6 stolica';
    } else if (kind === 'bedroom') {
      baseFurnEur = 5200 + Math.round(areaM2 * 60);
      furnitureDescHr = 'Bračni krevet + madrac, 2 noćna ormarića, ugradbeni ormar do stropa';
    } else if (kind === 'office') {
      baseFurnEur = 2600;
      furnitureDescHr = 'Radni stol po mjeri, ergonomska stolica i zidne police';
    } else if (kind === 'hallway') {
      baseFurnEur = 2200;
      furnitureDescHr = 'Ugradbeni garderobni ormar, ogledalo i klupa na ulazu';
    } else {
      baseFurnEur = 1250;
      furnitureDescHr = 'Sustav polica i tehnički elementi praonice/ostave';
    }

    const furnitureAndEquipEur = Math.round(baseFurnEur * styleMeta.costMultiplier * tierMult);
    const totalNetEur =
      floorFinishEur + wallPaintAndDoorsEur + lightingEur + furnitureAndEquipEur;

    const floorLabel =
      rm.floor === 'upper'
        ? 'Kat'
        : rm.floor === 'ground'
          ? 'Prizemlje'
          : 'Sve etaže';

    return {
      roomId: rm.id,
      roomName: rm.name,
      kind,
      floorLabel,
      areaM2,
      styleId,
      floorFinish,
      lightingType,
      floorFinishEur,
      wallPaintAndDoorsEur,
      lightingEur,
      furnitureAndEquipEur,
      furnitureDescHr,
      totalNetEur,
    };
  });

  const staircaseFlights =
    config.buildingType === 'steel_hall' || config.multiUnit?.enabled
      ? 0
      : Math.max(0, config.floors - 1);
  const stairMeta = STAIRCASE_STYLE_META[interior.staircaseStyle];
  const staircaseNetEur = Math.round(
    staircaseFlights * stairMeta.pricePerFlightEur * INTERIOR_STYLES[interior.style].costMultiplier,
  );

  const singleUnitFinishesAndLighting = rooms.reduce(
    (s, r) => s + r.floorFinishEur + r.wallPaintAndDoorsEur + r.lightingEur,
    0,
  );
  const singleUnitKitchenAndBath = rooms
    .filter((r) => r.kind === 'kitchen' || r.kind === 'bathroom')
    .reduce((s, r) => s + r.furnitureAndEquipEur, 0);
  const singleUnitOtherFurniture = rooms
    .filter((r) => r.kind !== 'kitchen' && r.kind !== 'bathroom')
    .reduce((s, r) => s + r.furnitureAndEquipEur, 0);

  const finishesAndLightingNetEur = Math.round(singleUnitFinishesAndLighting * multiUnitMultiplier);
  const kitchenAndBathNetEur = Math.round(singleUnitKitchenAndBath * multiUnitMultiplier);
  const furnitureAndJoineryNetEur = Math.round(singleUnitOtherFurniture * multiUnitMultiplier);

  const totalNetEur =
    finishesAndLightingNetEur +
    kitchenAndBathNetEur +
    furnitureAndJoineryNetEur +
    staircaseNetEur;
  const vat25Eur = Math.round(totalNetEur * 0.25);
  const totalGrossEur = totalNetEur + vat25Eur;
  const totalAreaM2 = Number(
    (rooms.reduce((s, r) => s + r.areaM2, 0) * multiUnitMultiplier).toFixed(1),
  );
  const eurPerM2Gross = Math.round(totalGrossEur / Math.max(1, totalAreaM2));

  return {
    interior,
    rooms,
    staircaseFlights,
    staircaseLabelHr: stairMeta.labelHr,
    staircaseNetEur,
    finishesAndLightingNetEur,
    kitchenAndBathNetEur,
    furnitureAndJoineryNetEur,
    totalAreaM2,
    totalNetEur,
    vat25Eur,
    totalGrossEur,
    eurPerM2Gross,
  };
}

export function exportInteriorBomToCsv(
  projectName: string,
  report: InteriorTurnkeyBomReport,
): void {
  const rows: string[][] = [
    [
      'Prostorija / Stavka',
      'Etaža',
      'Površina (m²)',
      'Stil interijera',
      'Podna obloga (€)',
      'Zidovi i vrata (€)',
      'Rasvjeta (€)',
      'Namještaj / Oprema (€)',
      'Opis opreme',
      'Ukupno neto (€)',
    ],
  ];

  for (const r of report.rooms) {
    rows.push([
      r.roomName,
      r.floorLabel,
      r.areaM2.toFixed(1),
      INTERIOR_STYLES[r.styleId].nameHr,
      String(r.floorFinishEur),
      String(r.wallPaintAndDoorsEur),
      String(r.lightingEur),
      String(r.furnitureAndEquipEur),
      r.furnitureDescHr,
      String(r.totalNetEur),
    ]);
  }

  if (report.staircaseFlights > 0) {
    rows.push([
      `Unutarnje stubište (${report.staircaseFlights}× krak)`,
      'Etaže',
      '-',
      INTERIOR_STYLES[report.interior.style].nameHr,
      '0',
      '0',
      '0',
      String(report.staircaseNetEur),
      report.staircaseLabelHr,
      String(report.staircaseNetEur),
    ]);
  }

  rows.push([]);
  rows.push(['UKUPNO NETO (bez PDV)', '', report.totalAreaM2.toFixed(1), '', '', '', '', '', '', String(report.totalNetEur)]);
  rows.push(['PDV 25%', '', '', '', '', '', '', '', '', String(report.vat25Eur)]);
  rows.push(['UKUPNO KLJUČ U RUKE + NAMJEŠTAJ (s PDV)', '', '', '', '', '', '', '', `${report.eurPerM2Gross} €/m²`, String(report.totalGrossEur)]);

  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `troskovnik-interijera-${projectName.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
