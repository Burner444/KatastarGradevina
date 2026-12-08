import type {
  ClimateZoneId,
  ConcreteClassId,
  FacadeInsulationId,
  FacadeRenderId,
  FloorScreedId,
  FoundationTypeId,
  FoundationXpsId,
  GlazingId,
  HvacSystemId,
  InteriorPlasterId,
  MasonryId,
  MortarId,
  PartitionWallId,
  RebarBarConfigId,
  RebarMeshId,
  RoofCoveringId,
  RoofInsulationId,
  RoofShapeId,
  RoofStructureId,
  SeismicZoneId,
  ShadingId,
  SlabTypeId,
  SoilClassId,
  TieColumnRebarId,
  WaterproofingId,
  WindowColorId,
  WindowInstallId,
  WindowProfileId,
} from '../types/building';

export interface PhaseInfo {
  id: number;
  code: string;
  title: string;
  shortTitle: string;
  description: string;
}

export const PHASES: PhaseInfo[] = [
  {
    id: 0,
    code: 'F0',
    title: 'Parcela, teren i tlocrt',
    shortTitle: 'Parcela & Tlocrt',
    description: 'Lokacija, seizmička i klimatska zona, nagib terena, tlo, gabariti i 2D tlocrt.',
  },
  {
    id: 1,
    code: 'F1',
    title: 'Iskop, temelji i armatura',
    shortTitle: 'Temelji & B500B',
    description: 'Građevinska jama, podložni beton, tip temelja, klasa betona, čelik B500B i potporni zid.',
  },
  {
    id: 2,
    code: 'F2',
    title: 'Hidro i termo izolacija temelja',
    shortTitle: 'Hidro & XPS',
    description: 'Zaštita od kapilarne i podzemne vode (bitumen, Sika FPO, bijela kada) i XPS izolacija.',
  },
  {
    id: 3,
    code: 'F3',
    title: 'Zidanje, serklaži i pregrade',
    shortTitle: 'Zidanje & Serklaži',
    description: 'Nosivi zidovi (Porotherm, Ytong, Nexe, AB), mort/ljepilo, vertikalni serklaži (EC8) i pregrade.',
  },
  {
    id: 4,
    code: 'F4',
    title: 'Međukatna konstrukcija',
    shortTitle: 'Ploče & Stropovi',
    description: 'Monolitna AB ploča ili polumontažni strop, debljina prema rasponu i armaturne mreže.',
  },
  {
    id: 5,
    code: 'F5',
    title: 'Krovna konstrukcija i pokrov',
    shortTitle: 'Krov & Pokrov',
    description: 'Geometrija i nagib krova, drvena građa C24/GL24h ili AB, termoizolacija, parna brana i pokrov.',
  },
  {
    id: 6,
    code: 'F6',
    title: 'Vanjska stolarija i stakla',
    shortTitle: 'Stolarija & Stakla',
    description: 'PVC, ALU ili Drvo-ALU profili, dvoslojna ili troslojna IZO stakla, RAL montaža i sjenila.',
  },
  {
    id: 7,
    code: 'F7',
    title: 'Fasada i toplinska ovojnica',
    shortTitle: 'Fasada (ETICS)',
    description: 'ETICS izolacija (EPS, grafitni EPS, kamena vuna A1) ili ventilirana fasada i završna žbuka.',
  },
  {
    id: 8,
    code: 'F8',
    title: 'Unutarnji slojevi, podovi i HVAC',
    shortTitle: 'Interijer & OIE',
    description: 'Unutarnje žbuke, plivajući pod protiv udarnog zvuka, dizalica topline, fotonapon i rekuperacija.',
  },
];

// ---- GEOTECHNICS, SEISMIC & CLIMATE (HR EUROCODE & nZEB) ----

export interface SoilSpec {
  id: SoilClassId;
  name: string;
  ec8Class: string;
  allowableStressKpa: number;
  soilFactorS: number;
  excavationEurM3: number;
  colorHex: string;
  subsoilHex: string;
  description: string;
}

export const SOIL_CLASSES: Record<SoilClassId, SoilSpec> = {
  A: {
    id: 'A',
    name: 'Klasa A — Stijena / dalmatinski krš (pikamer)',
    ec8Class: 'Tlo A (vs,30 > 800 m/s)',
    allowableStressKpa: 600,
    soilFactorS: 1.0,
    excavationEurM3: 52,
    colorHex: '#8d877a',
    subsoilHex: '#6b675e',
    description: 'Tipično za Zadar i zaleđe (živi kamen/vapnenac); izvrsna nosivost, skuplji iskop pikamerom + odvoz.',
  },
  B: {
    id: 'B',
    name: 'Klasa B — Zbijeni šljunak / kamenito tlo',
    ec8Class: 'Tlo B (vs,30 360–800 m/s)',
    allowableStressKpa: 300,
    soilFactorS: 1.2,
    excavationEurM3: 28,
    colorHex: '#947e5c',
    subsoilHex: '#736145',
    description: 'Vrlo dobra nosivost i ocjeditost (Ravni kotari / okolica Zadra), povoljno za temeljenje.',
  },
  C: {
    id: 'C',
    name: 'Klasa C — Čvrsta glina / crvenica',
    ec8Class: 'Tlo C (vs,30 180–360 m/s)',
    allowableStressKpa: 160,
    soilFactorS: 1.15,
    excavationEurM3: 22,
    colorHex: '#7c5d41',
    subsoilHex: '#5e442d',
    description: 'Umjerena nosivost, brži strojni iskop, potrebna dobra drenaža.',
  },
  D: {
    id: 'D',
    name: 'Klasa D — Meko tlo / nasip / priobalni mulj',
    ec8Class: 'Tlo D (vs,30 < 180 m/s)',
    allowableStressKpa: 85,
    soilFactorS: 1.35,
    excavationEurM3: 26,
    colorHex: '#5b4c3d',
    subsoilHex: '#3f352b',
    description: 'Niska nosivost i snažno pojačanje potresnih valova — zahtijeva AB temeljnu ploču ili pilote!',
  },
};

export interface SeismicZoneSpec {
  id: SeismicZoneId;
  name: string;
  regionExample: string;
  agG: number; // peak ground acceleration (fraction of g) for 475 yr return period
  minMasonryMm: number;
  maxMasonryFloorsNoRcCore: number;
  description: string;
}

export const SEISMIC_ZONES: Record<SeismicZoneId, SeismicZoneSpec> = {
  slavonia: {
    id: 'slavonia',
    name: 'Niska seizmičnost (0.10g)',
    regionExample: 'Osijek, Vukovar, Istočna Slavonija',
    agG: 0.10,
    minMasonryMm: 240,
    maxMasonryFloorsNoRcCore: 4,
    description: 'HRN EN 1998-1 (475 god.): nisko ubrzanje tla, standardni vertikalni serklaži.',
  },
  istria: {
    id: 'istria',
    name: 'Umjerena seizmičnost (0.16g)',
    regionExample: 'Pula, Rijeka, Istra, Sjeverni Jadran',
    agG: 0.16,
    minMasonryMm: 250,
    maxMasonryFloorsNoRcCore: 3,
    description: 'Umjerena potresna aktivnost — obvezni omeđeni zidovi s AB serklažima.',
  },
  zagreb: {
    id: 'zagreb',
    name: 'Visoka seizmičnost (0.26g)',
    regionExample: 'Zagreb, Medvednica, Petrinja, Karlovac',
    agG: 0.26,
    minMasonryMm: 250,
    maxMasonryFloorsNoRcCore: 3,
    description: 'Visoka potresna zona RH — stroga pravila EC8, gušći serklaži, preporučena AB ploča/jezgra.',
  },
  dalmatia: {
    id: 'dalmatia',
    name: 'Vrlo visoka seizmičnost (0.34g)',
    regionExample: 'Dubrovnik, Ston, Makarska, Južna Dalmacija',
    agG: 0.34,
    minMasonryMm: 250,
    maxMasonryFloorsNoRcCore: 2,
    description: 'Najviša potresna ugroženost u RH — za ≥ 3 kata preporučena puna AB konstrukcija i jaka armatura.',
  },
};

export interface ClimateZoneSpec {
  id: ClimateZoneId;
  name: string;
  regionExample: string;
  hdd: number; // heating degree days
  designTempExtC: number;
  snowLoadSkKnM2: number;
  windBaseSpeedMs: number;
  uWallLimit: number; // HR nZEB Tehnički propis
  uRoofLimit: number;
  uFloorLimit: number;
  uWindowLimit: number;
  qHndNzebLimit: number; // kWh/m2a approx reference
  ePrimNzebLimit: number;
  frostDepthMm: number;
}

export const CLIMATE_ZONES: Record<ClimateZoneId, ClimateZoneSpec> = {
  continental: {
    id: 'continental',
    name: 'Kontinentalna Hrvatska',
    regionExample: 'Zagreb, Varaždin, Osijek, Karlovac',
    hdd: 3050,
    designTempExtC: -15,
    snowLoadSkKnM2: 1.25,
    windBaseSpeedMs: 25,
    uWallLimit: 0.30,
    uRoofLimit: 0.25,
    uFloorLimit: 0.40,
    uWindowLimit: 1.40,
    qHndNzebLimit: 45,
    ePrimNzebLimit: 45,
    frostDepthMm: 800,
  },
  mountain: {
    id: 'mountain',
    name: 'Gorska Hrvatska (Lika / Gorski kotar)',
    regionExample: 'Delnice, Gospić, Ogulin',
    hdd: 3950,
    designTempExtC: -20,
    snowLoadSkKnM2: 3.50,
    windBaseSpeedMs: 30,
    uWallLimit: 0.25,
    uRoofLimit: 0.20,
    uFloorLimit: 0.35,
    uWindowLimit: 1.20,
    qHndNzebLimit: 50,
    ePrimNzebLimit: 50,
    frostDepthMm: 1000,
  },
  coastal: {
    id: 'coastal',
    name: 'Primorska Hrvatska (Jadran / Bura)',
    regionExample: 'Split, Zadar, Rijeka, Dubrovnik',
    hdd: 1450,
    designTempExtC: -4,
    snowLoadSkKnM2: 0.50,
    windBaseSpeedMs: 42, // olujna bura!
    uWallLimit: 0.45,
    uRoofLimit: 0.30,
    uFloorLimit: 0.50,
    uWindowLimit: 1.60,
    qHndNzebLimit: 25,
    ePrimNzebLimit: 35,
    frostDepthMm: 600,
  },
};

// ---- PHASE 1: FOUNDATIONS, CONCRETE & REBAR ----

export interface FoundationTypeSpec {
  id: FoundationTypeId;
  name: string;
  description: string;
  minConcreteClass: ConcreteClassId;
}

export const FOUNDATION_TYPES: Record<FoundationTypeId, FoundationTypeSpec> = {
  strip: {
    id: 'strip',
    name: 'Trakasti AB temelji + nadtemeljni zid',
    description: 'Klasično ekonomično rješenje za čvrsta tla (klasa A, B, C) i objekte do 2–3 kata.',
    minConcreteClass: 'C25_30',
  },
  raft: {
    id: 'raft',
    name: 'Armiranobetonska temeljna ploča',
    description: 'Ravnomjerno prenosi opterećenje, smanjuje diferencijalno slijeganje, izvrsna za seizmiku i nZEB (kontinuirani XPS).',
    minConcreteClass: 'C25_30',
  },
  piles_raft: {
    id: 'piles_raft',
    name: 'AB temeljna ploča na pilotima (Ø500 mm)',
    description: 'Duboko temeljenje za meka/nasuta tla (klasa D), visoke zgrade ili vrlo strme padine.',
    minConcreteClass: 'C30_37',
  },
};

export interface ConcreteSpec {
  id: ConcreteClassId;
  name: string;
  brand: string;
  fckMpa: number;
  fcdMpa: number;
  densityKgM3: number;
  lambda: number;
  exposureClasses: string;
  priceEurM3: number; // concrete + pump + placement
}

export const CONCRETE_CLASSES: Record<ConcreteClassId, ConcreteSpec> = {
  C20_25: {
    id: 'C20_25',
    name: 'Beton C20/25',
    brand: 'Betonara Zadar / Cemex (s pumpom i ugradnjom)',
    fckMpa: 20,
    fcdMpa: 13.3,
    densityKgM3: 2400,
    lambda: 2.1,
    exposureClasses: 'XC1, XC2',
    priceEurM3: 128,
  },
  C25_30: {
    id: 'C25_30',
    name: 'Beton C25/30 (standard konstrukcijski)',
    brand: 'Betonara Zadar / Cemex (s mikserom i pumpom)',
    fckMpa: 25,
    fcdMpa: 16.7,
    densityKgM3: 2450,
    lambda: 2.3,
    exposureClasses: 'XC2, XC3, XC4',
    priceEurM3: 138,
  },
  C30_37: {
    id: 'C30_37',
    name: 'Beton C30/37 VDP (vodonepropusni)',
    brand: 'Cemex Waterproof / Zadar (s pumpom)',
    fckMpa: 30,
    fcdMpa: 20.0,
    densityKgM3: 2500,
    lambda: 2.3,
    exposureClasses: 'XC4, XD1, XF2, VDP',
    priceEurM3: 156,
  },
  C35_45: {
    id: 'C35_45',
    name: 'Beton C35/45 (visoka čvrstoća)',
    brand: 'Cemex Structo / Zadar (s pumpom)',
    fckMpa: 35,
    fcdMpa: 23.3,
    densityKgM3: 2520,
    lambda: 2.4,
    exposureClasses: 'XC4, XD2, XS2, XF3',
    priceEurM3: 178,
  },
};

export interface RebarMeshSpec {
  id: RebarMeshId;
  name: string;
  barDiameterMm: number;
  spacingMm: number;
  areaCm2PerM: number;
  kgPerM2SingleLayer: number;
  priceEurKg: number; // supplied & tied B500B
}

export const REBAR_MESHES: Record<RebarMeshId, RebarMeshSpec> = {
  Q188: {
    id: 'Q188',
    name: 'Mreža Q188 (Ø6 / 150 mm)',
    barDiameterMm: 6,
    spacingMm: 150,
    areaCm2PerM: 1.88,
    kgPerM2SingleLayer: 2.96,
    priceEurKg: 1.85,
  },
  Q257: {
    id: 'Q257',
    name: 'Mreža Q257 (Ø7 / 150 mm)',
    barDiameterMm: 7,
    spacingMm: 150,
    areaCm2PerM: 2.57,
    kgPerM2SingleLayer: 4.04,
    priceEurKg: 1.85,
  },
  Q335: {
    id: 'Q335',
    name: 'Mreža Q335 (Ø8 / 150 mm)',
    barDiameterMm: 8,
    spacingMm: 150,
    areaCm2PerM: 3.35,
    kgPerM2SingleLayer: 5.26,
    priceEurKg: 1.85,
  },
  Q503: {
    id: 'Q503',
    name: 'Mreža Q503 (Ø10 / 150 mm)',
    barDiameterMm: 10,
    spacingMm: 150,
    areaCm2PerM: 5.03,
    kgPerM2SingleLayer: 7.90,
    priceEurKg: 1.85,
  },
};

export interface RebarBarConfigSpec {
  id: RebarBarConfigId;
  name: string;
  barCount: number;
  barDiameterMm: number;
  areaCm2: number;
  kgPerM: number; // incl. stirrups Ø8/150
}

export const REBAR_BAR_CONFIGS: Record<RebarBarConfigId, RebarBarConfigSpec> = {
  '4x12': { id: '4x12', name: '4Ø12 + vilice Ø8/200 (B500B)', barCount: 4, barDiameterMm: 12, areaCm2: 4.52, kgPerM: 5.8 },
  '6x12': { id: '6x12', name: '6Ø12 + vilice Ø8/150 (B500B)', barCount: 6, barDiameterMm: 12, areaCm2: 6.79, kgPerM: 8.2 },
  '6x14': { id: '6x14', name: '6Ø14 + vilice Ø8/150 (B500B)', barCount: 6, barDiameterMm: 14, areaCm2: 9.24, kgPerM: 10.6 },
  '8x16': { id: '8x16', name: '8Ø16 + vilice Ø10/125 (B500B)', barCount: 8, barDiameterMm: 16, areaCm2: 16.08, kgPerM: 17.4 },
};

// ---- PHASE 2: WATERPROOFING & XPS ----

export interface WaterproofingSpec {
  id: WaterproofingId;
  name: string;
  brand: string;
  handlesHighGroundwater: boolean;
  handlesMediumGroundwater: boolean;
  sdM: number;
  priceEurM2: number;
  description: string;
}

export const WATERPROOFINGS: Record<WaterproofingId, WaterproofingSpec> = {
  bitumen_1: {
    id: 'bitumen_1',
    name: 'Bitumenska ljepenka V4 (1 sloj)',
    brand: 'Katran / Busscher & Hoffmann',
    handlesHighGroundwater: false,
    handlesMediumGroundwater: false,
    sdM: 80,
    priceEurM2: 16,
    description: 'Samo protiv kapilarne vlage na suhom tlu — nedovoljno kod podzemne vode ili podruma!',
  },
  bitumen_2: {
    id: 'bitumen_2',
    name: 'Dvostruki polimer-bitumen Elastomer 4+4 mm',
    brand: 'Katran Bituval / Bauder',
    handlesHighGroundwater: false,
    handlesMediumGroundwater: true,
    sdM: 180,
    priceEurM2: 34,
    description: 'Pouzdana hidroizolacija za srednju vlagu tla i klasične temelje.',
  },
  sika_fpo: {
    id: 'sika_fpo',
    name: 'SikaProof A+ 12 (FPO membrana)',
    brand: 'Sika Hrvatska',
    handlesHighGroundwater: true,
    handlesMediumGroundwater: true,
    sdM: 250,
    priceEurM2: 52,
    description: 'Potpuno prianjajuća membrana na svježi beton — vrhunska zaštita kod visokih podzemnih voda.',
  },
  white_tank: {
    id: 'white_tank',
    name: 'Bijela kada (VDP beton + Sika WT-200 P)',
    brand: 'Sika + Cemex VDP C30/37',
    handlesHighGroundwater: true,
    handlesMediumGroundwater: true,
    sdM: 300,
    priceEurM2: 64,
    description: 'Konstrukcijska vodonepropusnost s bubrećim trakama u radnim reškama — za podrume u vodi.',
  },
};

export interface XpsSpec {
  id: FoundationXpsId;
  name: string;
  brand: string;
  compressiveKpa: number;
  designCreepKpa: number; // long-term safe load ~40% of CS(10)
  lambda: number;
  mu: number;
  priceEurM2Per100mm: number;
}

export const FOUNDATION_XPS: Record<FoundationXpsId, XpsSpec> = {
  xps_300: {
    id: 'xps_300',
    name: 'XPS 300 kPa (standard pod/sokl)',
    brand: 'Austrotherm XPS TOP 30 / Fibran 300-L',
    compressiveKpa: 300,
    designCreepKpa: 130,
    lambda: 0.035,
    mu: 150,
    priceEurM2Per100mm: 24,
  },
  xps_500: {
    id: 'xps_500',
    name: 'XPS 500 kPa (pod temeljnu ploču)',
    brand: 'Austrotherm XPS TOP 50 / Fibran 500-L',
    compressiveKpa: 500,
    designCreepKpa: 220,
    lambda: 0.036,
    mu: 180,
    priceEurM2Per100mm: 36,
  },
  xps_700: {
    id: 'xps_700',
    name: 'XPS 700 kPa (teška opterećenja / zgrade)',
    brand: 'Austrotherm XPS TOP 70 / Fibran 700-L',
    compressiveKpa: 700,
    designCreepKpa: 320,
    lambda: 0.037,
    mu: 200,
    priceEurM2Per100mm: 48,
  },
};

// ---- PHASE 3: MASONRY, MORTAR & TIE COLUMNS ----

export type MasonryCategory =
  | 'clay_brick'
  | 'aac_ytong'
  | 'concrete_block'
  | 'rc_wall'
  | 'clt_timber'
  | 'timber_frame'
  | 'steel_pir';

export interface MasonrySpec {
  id: MasonryId;
  name: string;
  brand: string;
  category: MasonryCategory;
  thicknessMm: number;
  unitLengthMm: number;
  unitHeightMm: number;
  unitsPerM2: number;
  lambda: number; // W/mK
  densityKgM3: number;
  fkMpa: number; // characteristic compressive strength of masonry (or concrete fck for RC)
  fvk0Mpa: number; // initial shear strength
  mu: number;
  specificHeatJkgK: number;
  rwDb: number; // bare wall acoustic insulation
  requiresPrecisionMortar: boolean;
  isLoadBearingApproved: boolean;
  priceEurM2: number; // material + laying
  colorHex: string;
  badge?: string;
}

export const MASONRY_CATALOG: Record<MasonryId, MasonrySpec> = {
  porotherm_25_s: {
    id: 'porotherm_25_s',
    name: 'Porotherm 25 S (250 mm)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 250,
    unitLengthMm: 375,
    unitHeightMm: 238,
    unitsPerM2: 10.7,
    lambda: 0.29,
    densityKgM3: 820,
    fkMpa: 3.8,
    fvk0Mpa: 0.22,
    mu: 8,
    specificHeatJkgK: 1000,
    rwDb: 47,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 74,
    colorHex: '#b85437',
    badge: 'Klasični bestseller',
  },
  porotherm_30_s: {
    id: 'porotherm_30_s',
    name: 'Porotherm 30 S (300 mm)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 300,
    unitLengthMm: 250,
    unitHeightMm: 238,
    unitsPerM2: 16.0,
    lambda: 0.25,
    densityKgM3: 800,
    fkMpa: 4.1,
    fvk0Mpa: 0.24,
    mu: 8,
    specificHeatJkgK: 1000,
    rwDb: 49,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 88,
    colorHex: '#b55034',
  },
  porotherm_25_profi: {
    id: 'porotherm_25_profi',
    name: 'Porotherm 25 PROFI (250 mm brušena)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 250,
    unitLengthMm: 375,
    unitHeightMm: 249,
    unitsPerM2: 10.7,
    lambda: 0.21,
    densityKgM3: 800,
    fkMpa: 4.6,
    fvk0Mpa: 0.28,
    mu: 7,
    specificHeatJkgK: 1000,
    rwDb: 48,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 84,
    colorHex: '#c25b3a',
    badge: 'Brušena / Dryfix',
  },
  porotherm_30_profi: {
    id: 'porotherm_30_profi',
    name: 'Porotherm 30 PROFI (300 mm brušena)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 300,
    unitLengthMm: 250,
    unitHeightMm: 249,
    unitsPerM2: 16.0,
    lambda: 0.18,
    densityKgM3: 780,
    fkMpa: 4.9,
    fvk0Mpa: 0.30,
    mu: 7,
    specificHeatJkgK: 1000,
    rwDb: 50,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 98,
    colorHex: '#c05737',
    badge: 'Preporučeno HR',
  },
  porotherm_38_izo: {
    id: 'porotherm_38_izo',
    name: 'Porotherm 38 IZO PROFI (380 mm + kamena vuna)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 380,
    unitLengthMm: 250,
    unitHeightMm: 249,
    unitsPerM2: 16.0,
    lambda: 0.088,
    densityKgM3: 680,
    fkMpa: 4.2,
    fvk0Mpa: 0.26,
    mu: 6,
    specificHeatJkgK: 1000,
    rwDb: 51,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 138,
    colorHex: '#bd5a3c',
    badge: 'Monolit bez ETICS-a',
  },
  porotherm_44_izo: {
    id: 'porotherm_44_izo',
    name: 'Porotherm 44 IZO PROFI (440 mm + kamena vuna)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 440,
    unitLengthMm: 250,
    unitHeightMm: 249,
    unitsPerM2: 16.0,
    lambda: 0.082,
    densityKgM3: 660,
    fkMpa: 4.2,
    fvk0Mpa: 0.26,
    mu: 6,
    specificHeatJkgK: 1000,
    rwDb: 52,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 158,
    colorHex: '#ba5639',
    badge: 'nZEB Monolit',
  },
  nexe_25: {
    id: 'nexe_25',
    name: 'Nexe TB 25 Termo blok (250 mm)',
    brand: 'Nexe Našice (HR)',
    category: 'clay_brick',
    thicknessMm: 250,
    unitLengthMm: 375,
    unitHeightMm: 238,
    unitsPerM2: 10.7,
    lambda: 0.26,
    densityKgM3: 830,
    fkMpa: 3.9,
    fvk0Mpa: 0.22,
    mu: 8,
    specificHeatJkgK: 1000,
    rwDb: 47,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 64,
    colorHex: '#ad4b31',
    badge: 'Hrvatski proizvod',
  },
  nexe_30: {
    id: 'nexe_30',
    name: 'Nexe TB 30 Termo blok (300 mm)',
    brand: 'Nexe Našice (HR)',
    category: 'clay_brick',
    thicknessMm: 300,
    unitLengthMm: 250,
    unitHeightMm: 238,
    unitsPerM2: 16.0,
    lambda: 0.22,
    densityKgM3: 810,
    fkMpa: 4.1,
    fvk0Mpa: 0.24,
    mu: 8,
    specificHeatJkgK: 1000,
    rwDb: 49,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 76,
    colorHex: '#aa482e',
  },
  ytong_250: {
    id: 'ytong_250',
    name: 'Ytong Termoblok 250 (250 mm porobeton)',
    brand: 'Xella Ytong',
    category: 'aac_ytong',
    thicknessMm: 250,
    unitLengthMm: 625,
    unitHeightMm: 200,
    unitsPerM2: 8.0,
    lambda: 0.11,
    densityKgM3: 480,
    fkMpa: 2.6,
    fvk0Mpa: 0.18,
    mu: 6,
    specificHeatJkgK: 1000,
    rwDb: 44,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 82,
    colorHex: '#e6e1d3',
  },
  ytong_300: {
    id: 'ytong_300',
    name: 'Ytong Termoblok 300 (300 mm porobeton)',
    brand: 'Xella Ytong',
    category: 'aac_ytong',
    thicknessMm: 300,
    unitLengthMm: 625,
    unitHeightMm: 200,
    unitsPerM2: 8.0,
    lambda: 0.10,
    densityKgM3: 460,
    fkMpa: 2.7,
    fvk0Mpa: 0.19,
    mu: 6,
    specificHeatJkgK: 1000,
    rwDb: 46,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 96,
    colorHex: '#e8e3d5',
  },
  ytong_365: {
    id: 'ytong_365',
    name: 'Ytong Termoblok Plus 365 (365 mm)',
    brand: 'Xella Ytong',
    category: 'aac_ytong',
    thicknessMm: 365,
    unitLengthMm: 625,
    unitHeightMm: 200,
    unitsPerM2: 8.0,
    lambda: 0.09,
    densityKgM3: 420,
    fkMpa: 2.3,
    fvk0Mpa: 0.16,
    mu: 5,
    specificHeatJkgK: 1000,
    rwDb: 47,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 118,
    colorHex: '#ebe7dc',
  },
  ytong_400: {
    id: 'ytong_400',
    name: 'Ytong Termoblok 400 (400 mm)',
    brand: 'Xella Ytong',
    category: 'aac_ytong',
    thicknessMm: 400,
    unitLengthMm: 625,
    unitHeightMm: 200,
    unitsPerM2: 8.0,
    lambda: 0.085,
    densityKgM3: 400,
    fkMpa: 2.2,
    fvk0Mpa: 0.15,
    mu: 5,
    specificHeatJkgK: 1000,
    rwDb: 48,
    requiresPrecisionMortar: true,
    isLoadBearingApproved: true,
    priceEurM2: 132,
    colorHex: '#ede9df',
  },
  beton_blok_200: {
    id: 'beton_blok_200',
    name: 'Betonski šuplji blok 200 (200 mm)',
    brand: 'Samoborka',
    category: 'concrete_block',
    thicknessMm: 200,
    unitLengthMm: 390,
    unitHeightMm: 190,
    unitsPerM2: 12.5,
    lambda: 0.72,
    densityKgM3: 1350,
    fkMpa: 6.0,
    fvk0Mpa: 0.25,
    mu: 25,
    specificHeatJkgK: 1000,
    rwDb: 52,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 58,
    colorHex: '#8c9094',
  },
  beton_blok_250: {
    id: 'beton_blok_250',
    name: 'Betonski blok 250 (250 mm — visoka akustika)',
    brand: 'Samoborka',
    category: 'concrete_block',
    thicknessMm: 250,
    unitLengthMm: 390,
    unitHeightMm: 190,
    unitsPerM2: 12.5,
    lambda: 0.68,
    densityKgM3: 1450,
    fkMpa: 6.5,
    fvk0Mpa: 0.28,
    mu: 28,
    specificHeatJkgK: 1000,
    rwDb: 55,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 72,
    colorHex: '#84888d',
  },
  ab_zid_200: {
    id: 'ab_zid_200',
    name: 'Armiranobetonski zid 200 mm (C25/30 + Q335)',
    brand: 'Cemex + Čelik B500B',
    category: 'rc_wall',
    thicknessMm: 200,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 2.3,
    densityKgM3: 2450,
    fkMpa: 16.7,
    fvk0Mpa: 1.45,
    mu: 80,
    specificHeatJkgK: 1000,
    rwDb: 59,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 164,
    colorHex: '#949aa1',
    badge: 'Max potresna otpornost',
  },
  ab_zid_250: {
    id: 'ab_zid_250',
    name: 'Armiranobetonski zid 250 mm (C30/37 + Q335)',
    brand: 'Cemex + Čelik B500B',
    category: 'rc_wall',
    thicknessMm: 250,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 2.3,
    densityKgM3: 2500,
    fkMpa: 20.0,
    fvk0Mpa: 1.75,
    mu: 90,
    specificHeatJkgK: 1000,
    rwDb: 62,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 194,
    colorHex: '#8a9099',
    badge: 'Zgrade / Dubrovnik 0.34g',
  },
  clt_120: {
    id: 'clt_120',
    name: 'CLT 120 mm (5-slojno križno lamelirano drvo)',
    brand: 'Binderholz / KLH / Stora Enso (EC5)',
    category: 'clt_timber',
    thicknessMm: 120,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 0.13,
    densityKgM3: 480,
    fkMpa: 21.0,
    fvk0Mpa: 2.2,
    mu: 40,
    specificHeatJkgK: 2100,
    rwDb: 46,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 188,
    colorHex: '#cfa169',
    badge: 'Masivno drvo CLT',
  },
  clt_160: {
    id: 'clt_160',
    name: 'CLT 160 mm (5-slojni za višekatnice)',
    brand: 'Binderholz / KLH / Stora Enso (EC5)',
    category: 'clt_timber',
    thicknessMm: 160,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 0.13,
    densityKgM3: 480,
    fkMpa: 24.0,
    fvk0Mpa: 2.5,
    mu: 45,
    specificHeatJkgK: 2100,
    rwDb: 49,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 228,
    colorHex: '#c7975c',
    badge: 'CLT Višekatnice',
  },
  timber_frame_210: {
    id: 'timber_frame_210',
    name: 'Montažni drveni okvir 210 mm (KVH 160 + vuna + Fermacell)',
    brand: 'Domprojekt / Domusplus / Marles',
    category: 'timber_frame',
    thicknessMm: 210,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 0.048,
    densityKgM3: 210,
    fkMpa: 12.0,
    fvk0Mpa: 1.4,
    mu: 18,
    specificHeatJkgK: 1600,
    rwDb: 47,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 162,
    colorHex: '#d5b07c',
    badge: 'Montažna kuća',
  },
  steel_pir_120: {
    id: 'steel_pir_120',
    name: 'Čelični okvir HEA/IPE (S355) + PIR sendvič panel 120 mm',
    brand: 'ArcelorMittal S355 + Kingspan QuadCore',
    category: 'steel_pir',
    thicknessMm: 120,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 0.022,
    densityKgM3: 185,
    fkMpa: 35.0,
    fvk0Mpa: 3.4,
    mu: 200,
    specificHeatJkgK: 1400,
    rwDb: 38,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 168,
    colorHex: '#6c7682',
    badge: 'Čelična hala EC3',
  },
  steel_pir_160: {
    id: 'steel_pir_160',
    name: 'Čelični okvir HEA/IPE (S355) + PIR sendvič panel 160 mm',
    brand: 'ArcelorMittal S355 + Trimo / Kingspan',
    category: 'steel_pir',
    thicknessMm: 160,
    unitLengthMm: 1000,
    unitHeightMm: 1000,
    unitsPerM2: 1,
    lambda: 0.021,
    densityKgM3: 195,
    fkMpa: 38.0,
    fvk0Mpa: 3.6,
    mu: 220,
    specificHeatJkgK: 1400,
    rwDb: 41,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: true,
    priceEurM2: 194,
    colorHex: '#5e6874',
    badge: 'Hala / Hladnjača',
  },
  porotherm_115_trap: {
    id: 'porotherm_115_trap',
    name: 'Porotherm 11.5 (115 mm — PREGRADNA OPEKA!)',
    brand: 'Wienerberger',
    category: 'clay_brick',
    thicknessMm: 115,
    unitLengthMm: 500,
    unitHeightMm: 238,
    unitsPerM2: 8.0,
    lambda: 0.36,
    densityKgM3: 750,
    fkMpa: 1.6,
    fvk0Mpa: 0.12,
    mu: 8,
    specificHeatJkgK: 1000,
    rwDb: 39,
    requiresPrecisionMortar: false,
    isLoadBearingApproved: false,
    priceEurM2: 36,
    colorHex: '#cb6244',
    badge: 'Test statike: NENOSIVO',
  },
};

export interface MortarSpec {
  id: MortarId;
  name: string;
  brand: string;
  forPrecisionOnly: boolean;
  lambdaImpactFactor: number; // multiplier on masonry lambda
  priceEurM2: number;
}

export const MORTARS: Record<MortarId, MortarSpec> = {
  cement_m5: {
    id: 'cement_m5',
    name: 'Produžni mort M5 (klasični 12 mm)',
    brand: 'Samoborka / Baumit MM50',
    forPrecisionOnly: false,
    lambdaImpactFactor: 1.06,
    priceEurM2: 8,
  },
  thermo_m5: {
    id: 'thermo_m5',
    name: 'Termoizolacijski mort M5 (perlit)',
    brand: 'Baumit ThermoMörtel 50',
    forPrecisionOnly: false,
    lambdaImpactFactor: 1.0,
    priceEurM2: 14,
  },
  dryfix_thin: {
    id: 'dryfix_thin',
    name: 'Tankoslojni mort / PU Dryfix (1 mm)',
    brand: 'Wienerberger Dryfix / Ytong Tankoslojni',
    forPrecisionOnly: true,
    lambdaImpactFactor: 0.96,
    priceEurM2: 11,
  },
};

export interface TieColumnSpec {
  id: TieColumnRebarId;
  name: string;
  barCount: number;
  barDiameterMm: number;
  kgPerM: number;
  shearBoostFactor: number;
}

export const TIE_COLUMN_REBARS: Record<TieColumnRebarId, TieColumnSpec> = {
  none: {
    id: 'none',
    name: 'BEZ vertikalnih serklaža (opasno u potresu!)',
    barCount: 0,
    barDiameterMm: 0,
    kgPerM: 0,
    shearBoostFactor: 0.45,
  },
  '4x12': {
    id: '4x12',
    name: '4Ø12 + vilice Ø8/150 (min. EC8 za nisku zonu)',
    barCount: 4,
    barDiameterMm: 12,
    kgPerM: 6.4,
    shearBoostFactor: 1.0,
  },
  '4x14': {
    id: '4x14',
    name: '4Ø14 + vilice Ø8/125 (preporučeno Zagreb / Istra)',
    barCount: 4,
    barDiameterMm: 14,
    kgPerM: 8.4,
    shearBoostFactor: 1.25,
  },
  '4x16': {
    id: '4x16',
    name: '4Ø16 + vilice Ø8/100 (pojačano EC8 / Dalmacija)',
    barCount: 4,
    barDiameterMm: 16,
    kgPerM: 10.8,
    shearBoostFactor: 1.5,
  },
};

export interface PartitionWallSpec {
  id: PartitionWallId;
  name: string;
  brand: string;
  thicknessMm: number;
  weightKgM2: number;
  rwDb: number;
  priceEurM2: number;
}

export const PARTITION_WALLS: Record<PartitionWallId, PartitionWallSpec> = {
  porotherm_115: {
    id: 'porotherm_115',
    name: 'Porotherm 11.5 PROFI + obostrana žbuka',
    brand: 'Wienerberger',
    thicknessMm: 145,
    weightKgM2: 140,
    rwDb: 44,
    priceEurM2: 52,
  },
  ytong_125: {
    id: 'ytong_125',
    name: 'Ytong ZP 125 (125 mm porobeton)',
    brand: 'Xella Ytong',
    thicknessMm: 125,
    weightKgM2: 85,
    rwDb: 42,
    priceEurM2: 56,
  },
  knauf_w112: {
    id: 'knauf_w112',
    name: 'Knauf W112 (2×GK + 75 mm Rockwool)',
    brand: 'Knauf + Rockwool',
    thicknessMm: 125,
    weightKgM2: 52,
    rwDb: 55,
    priceEurM2: 64,
  },
};

// ---- PHASE 4: SLABS ----

export interface SlabTypeSpec {
  id: SlabTypeId;
  name: string;
  brand: string;
  densityKgM3: number;
  maxSpanToDepthRatio: number;
  rwDbBase: number;
  priceEurM2Base: number;
  description: string;
}

export const SLAB_TYPES: Record<SlabTypeId, SlabTypeSpec> = {
  rc_monolithic: {
    id: 'rc_monolithic',
    name: 'Monolitna armiranobetonska ploča',
    brand: 'Cemex / Nexe + B500B',
    densityKgM3: 2500,
    maxSpanToDepthRatio: 30,
    rwDbBase: 56,
    priceEurM2Base: 92,
    description: 'Najbolja kruta dijafragma za potres (EC8), vrhunska zvučna izolacija i veliki rasponi.',
  },
  semi_prefab_porotherm: {
    id: 'semi_prefab_porotherm',
    name: 'Polumontažni strop (Porotherm / Fert gredice)',
    brand: 'Wienerberger Porotherm Strop',
    densityKgM3: 1550,
    maxSpanToDepthRatio: 24,
    rwDbBase: 51,
    priceEurM2Base: 84,
    description: 'Manja vlastita težina i brza ugradnja bez pune oplate, ali ograničen raspon (~6.0 m).',
  },
  clt_slab: {
    id: 'clt_slab',
    name: 'CLT masivna drvena međukatna ploča',
    brand: 'Binderholz / KLH BBS (EC5)',
    densityKgM3: 480,
    maxSpanToDepthRatio: 27,
    rwDbBase: 48,
    priceEurM2Base: 145,
    description: 'Suha brza montaža, 5× lakša od betona — preporučeno opteretiti šljunkom/estrihom radi akustike.',
  },
  steel_composite: {
    id: 'steel_composite',
    name: 'Čelični spregnuti strop (IPE nosači + trapezni lim + beton)',
    brand: 'ArcelorMittal Cofraplus / S355 (EC4)',
    densityKgM3: 1400,
    maxSpanToDepthRatio: 42,
    rwDbBase: 52,
    priceEurM2Base: 138,
    description: 'Veliki slobodni rasponi (do 12–16 m) bez unutarnjih stupova — idealno za hale i otvorene prostore.',
  },
};

// ---- PHASE 5: ROOF ----

export interface RoofShapeSpec {
  id: RoofShapeId;
  name: string;
  defaultPitchDeg: number;
  minPitchDeg: number;
  maxPitchDeg: number;
}

export const ROOF_SHAPES: Record<RoofShapeId, RoofShapeSpec> = {
  gable: { id: 'gable', name: 'Dvostrešni krov', defaultPitchDeg: 30, minPitchDeg: 14, maxPitchDeg: 45 },
  hip: { id: 'hip', name: 'Četverostrešni krov', defaultPitchDeg: 25, minPitchDeg: 15, maxPitchDeg: 38 },
  mono: { id: 'mono', name: 'Jednostrešni krov', defaultPitchDeg: 14, minPitchDeg: 7, maxPitchDeg: 25 },
  flat: { id: 'flat', name: 'Ravni krov (nagib 2%)', defaultPitchDeg: 2, minPitchDeg: 2, maxPitchDeg: 5 },
};

export interface RoofStructureSpec {
  id: RoofStructureId;
  name: string;
  brand: string;
  isFlatCompatible: boolean;
  isSlopedCompatible: boolean;
  bendingCapacityKnM: number; // relative structural capacity for snow/span
  weightKgM2: number;
  priceEurM2: number;
}

export const ROOF_STRUCTURES: Record<RoofStructureId, RoofStructureSpec> = {
  timber_c24_10x14: {
    id: 'timber_c24_10x14',
    name: 'Drvena građa C24 — rogovi 10×14 cm',
    brand: 'KVH Smreka C24 (HRN EN 338)',
    isFlatCompatible: false,
    isSlopedCompatible: true,
    bendingCapacityKnM: 12.5,
    weightKgM2: 32,
    priceEurM2: 68,
  },
  timber_c24_12x18: {
    id: 'timber_c24_12x18',
    name: 'Drvena građa C24 — rogovi 12×18 cm',
    brand: 'KVH Smreka C24 (HRN EN 338)',
    isFlatCompatible: false,
    isSlopedCompatible: true,
    bendingCapacityKnM: 22.0,
    weightKgM2: 42,
    priceEurM2: 86,
  },
  glulam_gl24_14x22: {
    id: 'glulam_gl24_14x22',
    name: 'Lamelirano drvo GL24h — 14×22 cm',
    brand: 'BSH Lamelirana građa GL24h',
    isFlatCompatible: false,
    isSlopedCompatible: true,
    bendingCapacityKnM: 38.0,
    weightKgM2: 48,
    priceEurM2: 124,
  },
  steel_ipe_portal: {
    id: 'steel_ipe_portal',
    name: 'Čelični portalni okvir IPE 300/360 + Z-podrožnice (S355)',
    brand: 'Čelična konstrukcija EC3 (S355J2)',
    isFlatCompatible: true,
    isSlopedCompatible: true,
    bendingCapacityKnM: 92.0,
    weightKgM2: 36,
    priceEurM2: 118,
  },
  rc_sloped_180: {
    id: 'rc_sloped_180',
    name: 'Kosa armiranobetonska ploča 180 mm',
    brand: 'Cemex C25/30 + B500B',
    isFlatCompatible: false,
    isSlopedCompatible: true,
    bendingCapacityKnM: 55.0,
    weightKgM2: 450,
    priceEurM2: 135,
  },
  rc_flat_220: {
    id: 'rc_flat_220',
    name: 'Ravna AB krovna ploča 220 mm + beton u padu',
    brand: 'Cemex C30/37 + B500B',
    isFlatCompatible: true,
    isSlopedCompatible: false,
    bendingCapacityKnM: 60.0,
    weightKgM2: 560,
    priceEurM2: 142,
  },
};

export interface RoofCoveringSpec {
  id: RoofCoveringId;
  name: string;
  brand: string;
  minPitchDeg: number;
  maxPitchDeg: number;
  weightKgM2: number;
  windResistanceMs: number;
  priceEurM2: number;
  colorHex: string;
  pattern: 'clay_tile' | 'concrete_tile' | 'standing_seam' | 'gravel_flat' | 'green_roof';
}

export const ROOF_COVERINGS: Record<RoofCoveringId, RoofCoveringSpec> = {
  tondach_kontinental: {
    id: 'tondach_kontinental',
    name: 'Tondach Kontinental Plus (glineni crijep)',
    brand: 'Wienerberger Tondach',
    minPitchDeg: 22,
    maxPitchDeg: 60,
    weightKgM2: 42,
    windResistanceMs: 38,
    priceEurM2: 44,
    colorHex: '#9e3e27',
    pattern: 'clay_tile',
  },
  tondach_mediteran: {
    id: 'tondach_mediteran',
    name: 'Tondach Mediteran Plus (za buru / Jadran)',
    brand: 'Wienerberger Tondach',
    minPitchDeg: 20,
    maxPitchDeg: 50,
    weightKgM2: 46,
    windResistanceMs: 48,
    priceEurM2: 49,
    colorHex: '#b95a38',
    pattern: 'clay_tile',
  },
  bramac_tegalit: {
    id: 'bramac_tegalit',
    name: 'Bramac Tegalit Protector (ravni betonski, antracit)',
    brand: 'BMI Bramac',
    minPitchDeg: 22,
    maxPitchDeg: 60,
    weightKgM2: 48,
    windResistanceMs: 45,
    priceEurM2: 46,
    colorHex: '#373c44',
    pattern: 'concrete_tile',
  },
  lindab_standing_seam: {
    id: 'lindab_standing_seam',
    name: 'Lindab SRP Click (falcani lim, antracit)',
    brand: 'Lindab / Ruukki',
    minPitchDeg: 7,
    maxPitchDeg: 60,
    weightKgM2: 6,
    windResistanceMs: 46,
    priceEurM2: 52,
    colorHex: '#2f353d',
    pattern: 'standing_seam',
  },
  sika_flat_gravel: {
    id: 'sika_flat_gravel',
    name: 'Sika Sarnafil TPO membrana + balast šljunak',
    brand: 'Sika Sarnafil',
    minPitchDeg: 2,
    maxPitchDeg: 6,
    weightKgM2: 95,
    windResistanceMs: 50,
    priceEurM2: 72,
    colorHex: '#8d8f8b',
    pattern: 'gravel_flat',
  },
  bauder_green_roof: {
    id: 'bauder_green_roof',
    name: 'Ekstenzivni zeleni krov (sedum + drenaža)',
    brand: 'BauderGREEN / Sika',
    minPitchDeg: 2,
    maxPitchDeg: 6,
    weightKgM2: 140,
    windResistanceMs: 55,
    priceEurM2: 118,
    colorHex: '#4f7a44',
    pattern: 'green_roof',
  },
};

export interface RoofInsulationSpec {
  id: RoofInsulationId;
  name: string;
  brand: string;
  lambda: number;
  densityKgM3: number;
  mu: number;
  specificHeatJkgK: number;
  priceEurM2Per100mm: number;
}

export const ROOF_INSULATIONS: Record<RoofInsulationId, RoofInsulationSpec> = {
  rockwool_roof: {
    id: 'rockwool_roof',
    name: 'Kamena vuna (A1 negorivo, akustika)',
    brand: 'Rockwool Multirock / Hardrock',
    lambda: 0.035,
    densityKgM3: 55,
    mu: 1.2,
    specificHeatJkgK: 1030,
    priceEurM2Per100mm: 19,
  },
  knauf_glass_wool: {
    id: 'knauf_glass_wool',
    name: 'Mineralna staklena vuna Unifit 032',
    brand: 'Knauf Insulation (ECOSE)',
    lambda: 0.032,
    densityKgM3: 26,
    mu: 1.0,
    specificHeatJkgK: 1030,
    priceEurM2Per100mm: 16,
  },
  bachl_pir: {
    id: 'bachl_pir',
    name: 'PIR termoizolacijske ploče (λ=0.022)',
    brand: 'BACHL tecta-PUR / Austrotherm PIR',
    lambda: 0.022,
    densityKgM3: 32,
    mu: 60,
    specificHeatJkgK: 1400,
    priceEurM2Per100mm: 36,
  },
  steico_wood_fiber: {
    id: 'steico_wood_fiber',
    name: 'Ploče od drvenih vlakana (ljetni fazni pomak)',
    brand: 'STEICO flex 036',
    lambda: 0.036,
    densityKgM3: 60,
    mu: 2,
    specificHeatJkgK: 2100,
    priceEurM2Per100mm: 32,
  },
};

// ---- PHASE 6: WINDOWS, DOORS & GLAZING ----

export type WindowMaterialFamily = 'PVC' | 'ALU' | 'Drvo' | 'Drvo-ALU';

export interface WindowProfileSpec {
  id: WindowProfileId;
  name: string;
  brand: string;
  material: WindowMaterialFamily;
  depthMm: number;
  chambersOrBreak: string;
  uf: number; // W/m2K
  maxGlazingMm: number;
  maxSpanWidthM: number; // structural stiffness limit for single sliding/wide frame
  windLoadClass: string;
  priceEurM2Frame: number;
}

export const WINDOW_PROFILES: Record<WindowProfileId, WindowProfileSpec> = {
  gealan_s8000: {
    id: 'gealan_s8000',
    name: 'Gealan S8000 IQ (74 mm)',
    brand: 'Gealan PVC',
    material: 'PVC',
    depthMm: 74,
    chambersOrBreak: '6 komora, 2 brtve',
    uf: 1.20,
    maxGlazingMm: 44,
    maxSpanWidthM: 2.6,
    windLoadClass: 'C2/B3',
    priceEurM2Frame: 210,
  },
  rehau_synego: {
    id: 'rehau_synego',
    name: 'Rehau Synego MD (80 mm)',
    brand: 'REHAU PVC',
    material: 'PVC',
    depthMm: 80,
    chambersOrBreak: '7 komora, 3 brtve (MD)',
    uf: 0.94,
    maxGlazingMm: 51,
    maxSpanWidthM: 3.1,
    windLoadClass: 'C4/B4',
    priceEurM2Frame: 275,
  },
  rehau_geneo: {
    id: 'rehau_geneo',
    name: 'Rehau Geneo RAU-FIPRO X (86 mm)',
    brand: 'REHAU PVC + staklena vlakna',
    material: 'PVC',
    depthMm: 86,
    chambersOrBreak: '6 komora, 3 brtve, pasivni cert.',
    uf: 0.79,
    maxGlazingMm: 53,
    maxSpanWidthM: 3.6,
    windLoadClass: 'C5/B5',
    priceEurM2Frame: 345,
  },
  salamander_bluevo92: {
    id: 'salamander_bluevo92',
    name: 'Salamander bluEvolution 92 (92 mm)',
    brand: 'Salamander PVC',
    material: 'PVC',
    depthMm: 92,
    chambersOrBreak: '6 komora, 3 brtve',
    uf: 0.92,
    maxGlazingMm: 60,
    maxSpanWidthM: 3.2,
    windLoadClass: 'C4/B4',
    priceEurM2Frame: 295,
  },
  feal_termo85: {
    id: 'feal_termo85',
    name: 'Feal Termo 85 (ALU prekinuti most)',
    brand: 'FEAL Aluminij',
    material: 'ALU',
    depthMm: 85,
    chambersOrBreak: 'Poliamid 34 mm + pjena',
    uf: 1.35,
    maxGlazingMm: 56,
    maxSpanWidthM: 5.5,
    windLoadClass: 'C5 (bura OK)',
    priceEurM2Frame: 420,
  },
  schuco_aws75: {
    id: 'schuco_aws75',
    name: 'Schüco AWS 75.SI+ (Super Insulation ALU)',
    brand: 'Schüco',
    material: 'ALU',
    depthMm: 75,
    chambersOrBreak: 'Isolator zona + 3 brtve',
    uf: 0.92,
    maxGlazingMm: 61,
    maxSpanWidthM: 6.0,
    windLoadClass: 'C5 (ekstremna bura)',
    priceEurM2Frame: 560,
  },
  schuco_aws90: {
    id: 'schuco_aws90',
    name: 'Schüco AWS 90.SI+ (Pasivni ALU)',
    brand: 'Schüco',
    material: 'ALU',
    depthMm: 90,
    chambersOrBreak: 'Pasivna izolacijska jezgra',
    uf: 0.71,
    maxGlazingMm: 68,
    maxSpanWidthM: 6.5,
    windLoadClass: 'C5 (ekstremna bura)',
    priceEurM2Frame: 680,
  },
  lokve_wood78: {
    id: 'lokve_wood78',
    name: 'Lokve Eurofalc 78 (lamelirana smreka/ariš)',
    brand: 'Stolarija Lokve (HR)',
    material: 'Drvo',
    depthMm: 78,
    chambersOrBreak: '3-slojno lamelirano drvo, 2 brtve',
    uf: 1.15,
    maxGlazingMm: 44,
    maxSpanWidthM: 3.4,
    windLoadClass: 'C3/B4',
    priceEurM2Frame: 410,
  },
  internorm_wood_alu: {
    id: 'internorm_wood_alu',
    name: 'Internorm HF 410 (Drvo-ALU 92 mm)',
    brand: 'Internorm / Lokve Thermo',
    material: 'Drvo-ALU',
    depthMm: 92,
    chambersOrBreak: 'I-tec jezgra + vanjska ALU obloga',
    uf: 0.85,
    maxGlazingMm: 54,
    maxSpanWidthM: 4.8,
    windLoadClass: 'C5',
    priceEurM2Frame: 620,
  },
};

export interface GlazingSpec {
  id: GlazingId;
  name: string;
  brand: string;
  thicknessMm: number;
  panes: 2 | 3;
  ug: number; // W/m2K
  psiG: number; // spacer linear thermal bridge W/mK
  gFactor: number; // solar heat gain
  rwDb: number;
  priceEurM2Addon: number;
  tintHex: string;
}

export const GLAZINGS: Record<GlazingId, GlazingSpec> = {
  double_lowe: {
    id: 'double_lowe',
    name: 'Dvoslojno IZO 4-16-4 Low-E + Argon (24 mm)',
    brand: 'AGC / Saint-Gobain',
    thicknessMm: 24,
    panes: 2,
    ug: 1.10,
    psiG: 0.065,
    gFactor: 0.63,
    rwDb: 32,
    priceEurM2Addon: 45,
    tintHex: '#7ab8d9',
  },
  triple_lowe_44: {
    id: 'triple_lowe_44',
    name: 'Troslojno IZO 4-16-4-16-4 Low-E + Argon + Warm-Edge (44 mm)',
    brand: 'Saint-Gobain Planitherm / Swisspacer',
    thicknessMm: 44,
    panes: 3,
    ug: 0.60,
    psiG: 0.036,
    gFactor: 0.52,
    rwDb: 35,
    priceEurM2Addon: 115,
    tintHex: '#5fa4c9',
  },
  triple_passive_48: {
    id: 'triple_passive_48',
    name: 'Troslojno Pasivno 4-18-4-18-4 Low-E + Argon/Krypton (48 mm)',
    brand: 'AGC Thermobel Top 0.5',
    thicknessMm: 48,
    panes: 3,
    ug: 0.50,
    psiG: 0.032,
    gFactor: 0.50,
    rwDb: 36,
    priceEurM2Addon: 165,
    tintHex: '#4f97bd',
  },
  triple_acoustic_45db: {
    id: 'triple_acoustic_45db',
    name: 'Troslojno Akustično 44.2 Si-16-4-16-6 (46 mm, 45 dB!)',
    brand: 'Saint-Gobain Stadip Silence',
    thicknessMm: 46,
    panes: 3,
    ug: 0.60,
    psiG: 0.036,
    gFactor: 0.49,
    rwDb: 45,
    priceEurM2Addon: 220,
    tintHex: '#4a8db3',
  },
  triple_solar_control: {
    id: 'triple_solar_control',
    name: 'Troslojno Solar Control SKN 176 (44 mm, g=0.37)',
    brand: 'Saint-Gobain Cool-Lite',
    thicknessMm: 44,
    panes: 3,
    ug: 0.55,
    psiG: 0.036,
    gFactor: 0.37,
    rwDb: 36,
    priceEurM2Addon: 185,
    tintHex: '#3f849e',
  },
};

export const WINDOW_INSTALLS: Record<
  WindowInstallId,
  { id: WindowInstallId; name: string; psiReduction: number; priceEurPerMPerimeter: number; description: string }
> = {
  pur_foam: {
    id: 'pur_foam',
    name: 'Klasična montaža (PUR pjena)',
    psiReduction: 0,
    priceEurPerMPerimeter: 14,
    description: 'Standardna ugradnja, mogući toplinski mostovi i prodor vlage u spojnicu.',
  },
  ral_tape: {
    id: 'ral_tape',
    name: 'RAL montaža (3-slojne Illbruck brtvene trake)',
    psiReduction: 0.03,
    priceEurPerMPerimeter: 32,
    description: 'Paronepropusna traka iznutra + paropropusna vodonepropusna izvana — preporučeno za nZEB!',
  },
};

export const SHADING_OPTIONS: Record<
  ShadingId,
  { id: ShadingId; name: string; solarReduction: number; priceEurM2: number }
> = {
  none: { id: 'none', name: 'Bez vanjskih sjenila', solarReduction: 0, priceEurM2: 0 },
  alu_shutters: { id: 'alu_shutters', name: 'ALU rolete s izoliranom kutijom', solarReduction: 0.65, priceEurM2: 145 },
  raffstore: { id: 'raffstore', name: 'Vanjske ALU žaluzine (Raffstore na motor)', solarReduction: 0.78, priceEurM2: 235 },
};

export const WINDOW_COLORS: Record<WindowColorId, { id: WindowColorId; name: string; hex: string }> = {
  white_9016: { id: 'white_9016', name: 'Bijela (RAL 9016)', hex: '#eef0f2' },
  anthracite_7016: { id: 'anthracite_7016', name: 'Antracit siva (RAL 7016)', hex: '#2e333a' },
  golden_oak: { id: 'golden_oak', name: 'Zlatni hrast (dekor)', hex: '#9e6632' },
  dark_walnut: { id: 'dark_walnut', name: 'Tamni orah / drvo', hex: '#4f311c' },
  anodized_alu: { id: 'anodized_alu', name: 'Prirodni eloksirani ALU', hex: '#9fa6ad' },
};

// ---- PHASE 7: FACADE (ETICS / VENTILATED) ----

export interface FacadeInsulationSpec {
  id: FacadeInsulationId;
  name: string;
  brand: string;
  lambda: number;
  mu: number;
  densityKgM3: number;
  specificHeatJkgK: number;
  fireClass: 'A1' | 'E';
  rwBonusDb: number;
  priceEurM2Base: number; // adhesive + mesh + labor + insulation base for 120mm
  priceEurPer10mmDelta: number;
  colorHex: string;
  description: string;
}

export const FACADE_INSULATIONS: Record<FacadeInsulationId, FacadeInsulationSpec> = {
  none: {
    id: 'none',
    name: 'Bez dodatne fasadne izolacije (samo žbuka)',
    brand: '—',
    lambda: 0.7,
    mu: 15,
    densityKgM3: 0,
    specificHeatJkgK: 1000,
    fireClass: 'A1',
    rwBonusDb: 0,
    priceEurM2Base: 26,
    priceEurPer10mmDelta: 0,
    colorHex: '#d4cfc7',
    description: 'Moguće jedino s debelim IZO PROFI 38/44 ili Ytong 400 blokom (provjeri nZEB granicu!).',
  },
  eps_white_70: {
    id: 'eps_white_70',
    name: 'Bijeli EPS-F 70 (stiropor)',
    brand: 'Austrotherm / Baumit StarTherm',
    lambda: 0.039,
    mu: 35,
    densityKgM3: 16,
    specificHeatJkgK: 1450,
    fireClass: 'E',
    rwBonusDb: -1, // classic EPS resonance slight penalty on masonry
    priceEurM2Base: 48,
    priceEurPer10mmDelta: 1.4,
    colorHex: '#f1f4f7',
    description: 'Najekonomičniji ETICS sustav (~48–56 €/m² bez PDV + skela); klasa požara E.',
  },
  eps_graphite_031: {
    id: 'eps_graphite_031',
    name: 'Grafitni EPS-F Plus 031 (sivi stiropor)',
    brand: 'Baumit StarTherm / Röfix EPS-F 031',
    lambda: 0.031,
    mu: 40,
    densityKgM3: 16,
    specificHeatJkgK: 1450,
    fireClass: 'E',
    rwBonusDb: 0,
    priceEurM2Base: 55,
    priceEurPer10mmDelta: 1.8,
    colorHex: '#636870',
    description: '20% bolja toplinska izolacija od bijelog EPS-a (~55–65 €/m² bez PDV + skela). Klasa požara E.',
  },
  rockwool_frontrock: {
    id: 'rockwool_frontrock',
    name: 'Kamena vuna ETICS (A1 negorivo, paropropusno)',
    brand: 'Rockwool Frontrock Super / Knauf FKD-S',
    lambda: 0.035,
    mu: 1.3,
    densityKgM3: 105,
    specificHeatJkgK: 1030,
    fireClass: 'A1',
    rwBonusDb: 7,
    priceEurM2Base: 76,
    priceEurPer10mmDelta: 2.8,
    colorHex: '#7e7d47',
    description: 'Vrhunska akustika (+7 dB), paropropusnost i OBAVEZNO za zgrade > 11 m (~76–88 €/m² bez PDV + skela).',
  },
  baumit_open_reflect: {
    id: 'baumit_open_reflect',
    name: 'Baumit OpenReflect (paropropusni EPS)',
    brand: 'Baumit openSystem',
    lambda: 0.031,
    mu: 10,
    densityKgM3: 17,
    specificHeatJkgK: 1450,
    fireClass: 'E',
    rwBonusDb: 2,
    priceEurM2Base: 76,
    priceEurPer10mmDelta: 2.4,
    colorHex: '#8d9298',
    description: 'Perforirane grafitne ploče koje dišu gotovo kao opeka — odlično protiv kondenzacije.',
  },
  ventilated_hpl: {
    id: 'ventilated_hpl',
    name: 'Ventilirana fasada (Rockwool + Fundermax HPL)',
    brand: 'Rockwool Ventirock + Fundermax / ALU',
    lambda: 0.034,
    mu: 1.2,
    densityKgM3: 65,
    specificHeatJkgK: 1030,
    fireClass: 'A1',
    rwBonusDb: 9,
    priceEurM2Base: 195,
    priceEurPer10mmDelta: 2.6,
    colorHex: '#595f66',
    description: 'Arhitektonski premium: zračni sloj sprječava ljetno pregrijavanje i vlagu, trajnost 50+ god.',
  },
};

export interface FacadeRenderSpec {
  id: FacadeRenderId;
  name: string;
  brand: string;
  mu: number;
  sdM: number; // for ~2mm finish + basecoat
  priceEurM2Addon: number;
  note: string;
}

export const FACADE_RENDERS: Record<FacadeRenderId, FacadeRenderSpec> = {
  silicone_baumit: {
    id: 'silicone_baumit',
    name: 'Silikonska žbuka 1.5 mm',
    brand: 'Baumit SilikonTop',
    mu: 35,
    sdM: 0.14,
    priceEurM2Addon: 12,
    note: 'Odlična vodoodbojnost i visoka paropropusnost (idealna za EPS i kamenu vunu).',
  },
  silicate_rofix: {
    id: 'silicate_rofix',
    name: 'Silikatno-silikonska žbuka 2.0 mm',
    brand: 'Röfix SiSi-Putz',
    mu: 22,
    sdM: 0.09,
    priceEurM2Addon: 14,
    note: 'Najviša paropropusnost i otpornost na alge — vrhunski par za kamenu vunu.',
  },
  lotusan_sto: {
    id: 'lotusan_sto',
    name: 'StoLotusan (samočisteća lotos-efekt)',
    brand: 'Sto AG',
    mu: 30,
    sdM: 0.12,
    priceEurM2Addon: 22,
    note: 'Kiša ispire prljavštinu s fasade; dugotrajna postojanost boje.',
  },
  acrylic_basic: {
    id: 'acrylic_basic',
    name: 'Akrilna žbuka (niska paropropusnost)',
    brand: 'Standard Akril 1.5 mm',
    mu: 250,
    sdM: 0.95,
    priceEurM2Addon: 4,
    note: 'NE preporučuje se na kamenu vunu — blokira izlazak vodene pare (rizik vlage)!',
  },
};

export const FACADE_COLOR_SWATCHES = [
  { name: 'Arhitektonska bijela', hex: '#eceae4', hbw: 85 },
  { name: 'Toplo pješčana', hex: '#dfd5c3', hbw: 72 },
  { name: 'Svijetlo siva beton', hex: '#cfd2d6', hbw: 66 },
  { name: 'Mediteranska oker', hex: '#d8be98', hbw: 56 },
  { name: 'Terakota toplina', hex: '#c48367', hbw: 35 },
  { name: 'Kadulja zelena', hex: '#a5b2a3', hbw: 46 },
  { name: 'Tamni antracit (HBW < 20!)', hex: '#383d45', hbw: 14 },
];

// ---- PHASE 8: INTERIOR & HVAC ----

export const INTERIOR_PLASTERS: Record<
  InteriorPlasterId,
  { id: InteriorPlasterId; name: string; brand: string; thicknessMm: number; lambda: number; mu: number; priceEurM2: number }
> = {
  lime_cement_vc40: {
    id: 'lime_cement_vc40',
    name: 'Vapneno-cementna strojna žbuka (15 mm)',
    brand: 'Samoborka VC 40 / Baumit MPI 25',
    thicknessMm: 15,
    lambda: 0.85,
    mu: 15,
    priceEurM2: 18,
  },
  gypsum_knauf_mp75: {
    id: 'gypsum_knauf_mp75',
    name: 'Gips-vapnena strojna žbuka (15 mm)',
    brand: 'Knauf MP 75',
    thicknessMm: 15,
    lambda: 0.51,
    mu: 10,
    priceEurM2: 17,
  },
};

export const FLOOR_SCREEDS: Record<
  FloorScreedId,
  {
    id: FloorScreedId;
    name: string;
    brand: string;
    impactSoundLnwDb: number;
    thicknessMm: number;
    priceEurM2: number;
    description: string;
  }
> = {
  eps_t_cement: {
    id: 'eps_t_cement',
    name: 'EPS-T 20 mm + cementni estrih 55 mm',
    brand: 'Austrotherm EPS-T + Samoborka Estrih',
    impactSoundLnwDb: 52,
    thicknessMm: 75,
    priceEurM2: 34,
    description: 'Standardni plivajući pod — granično zadovoljava udarni zvuk za obiteljske kuće (≤ 58 dB).',
  },
  rockwool_steprock_cement: {
    id: 'rockwool_steprock_cement',
    name: 'Rockwool Steprock 30 mm + cementni estrih 60 mm',
    brand: 'Rockwool Steprock HD',
    impactSoundLnwDb: 44,
    thicknessMm: 90,
    priceEurM2: 46,
    description: 'Izvrsna zaštita od udarnog zvuka (koraci na katu) — preporučeno za zgrade i kuće na kat!',
  },
  rockwool_anhydrite: {
    id: 'rockwool_anhydrite',
    name: 'Rockwool Steprock 30 mm + samonivelirajući anhidritni estrih',
    brand: 'Rockwool + Knauf FE 50 (za podno grijanje)',
    impactSoundLnwDb: 43,
    thicknessMm: 85,
    priceEurM2: 58,
    description: 'Najbolja toplinska vodljivost za podno grijanje i vrhunska zvučna izolacija.',
  },
};

export interface HvacSpec {
  id: HvacSystemId;
  name: string;
  brand: string;
  scop: number; // seasonal efficiency
  primaryEnergyFactor: number; // f_p
  renewableSharePct: number;
  hasSolarPv: boolean;
  hasHrvVentilation: boolean;
  ventilationHeatRecovery: number; // 0..0.85
  baseCostEur: number;
  costPerM2Eur: number;
  energyPriceEurPerKwh: number;
}

export const HVAC_SYSTEMS: Record<HvacSystemId, HvacSpec> = {
  gas_condensing: {
    id: 'gas_condensing',
    name: 'Plinski kondenzacijski bojler + radijatori',
    brand: 'Vaillant ecoTEC plus',
    scop: 0.94,
    primaryEnergyFactor: 1.095,
    renewableSharePct: 0,
    hasSolarPv: false,
    hasHrvVentilation: false,
    ventilationHeatRecovery: 0,
    baseCostEur: 5500,
    costPerM2Eur: 55,
    energyPriceEurPerKwh: 0.065,
  },
  heat_pump_daikin: {
    id: 'heat_pump_daikin',
    name: 'Dizalica topline zrak-voda + podno grijanje',
    brand: 'Daikin Altherma 3 / Vaillant aroTHERM',
    scop: 4.1,
    primaryEnergyFactor: 1.614, // HR električna energija
    renewableSharePct: 68,
    hasSolarPv: false,
    hasHrvVentilation: false,
    ventilationHeatRecovery: 0,
    baseCostEur: 11500,
    costPerM2Eur: 85,
    energyPriceEurPerKwh: 0.16,
  },
  heat_pump_pv: {
    id: 'heat_pump_pv',
    name: 'Dizalica topline + Fotonaponska elektrana (8 kWp)',
    brand: 'Daikin Altherma 3 + SolarEdge / Longi PV',
    scop: 4.2,
    primaryEnergyFactor: 0.72, // net with PV self-consumption
    renewableSharePct: 88,
    hasSolarPv: true,
    hasHrvVentilation: false,
    ventilationHeatRecovery: 0,
    baseCostEur: 19500,
    costPerM2Eur: 90,
    energyPriceEurPerKwh: 0.06,
  },
  heat_pump_pv_hrv: {
    id: 'heat_pump_pv_hrv',
    name: 'Dizalica topline + PV (8 kWp) + Rekuperacija zraka',
    brand: 'Daikin + Longi PV + Zehnder ComfoAir Q',
    scop: 4.3,
    primaryEnergyFactor: 0.55,
    renewableSharePct: 92,
    hasSolarPv: true,
    hasHrvVentilation: true,
    ventilationHeatRecovery: 0.82,
    baseCostEur: 27500,
    costPerM2Eur: 115,
    energyPriceEurPerKwh: 0.05,
  },
};
