import {
  CLIMATE_ZONES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  INTERIOR_PLASTERS,
  MASONRY_CATALOG,
  MORTARS,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  ROOF_STRUCTURES,
  SLAB_TYPES,
} from '../data/materials';
import type { BuildingConfig, ZadarZoneId } from '../types/building';
import { ZADAR_ZONES } from './bom';

export type LayerAssemblyType = 'wall' | 'roof';

export type LayerTextureKind =
  | 'plaster'
  | 'brick'
  | 'ytong'
  | 'concrete'
  | 'clt'
  | 'timber_frame'
  | 'pir'
  | 'insulation_wool'
  | 'insulation_eps'
  | 'adhesive'
  | 'facade_render'
  | 'hpl_ventilated'
  | 'vapor_barrier'
  | 'membrane'
  | 'roof_tile'
  | 'metal_roof'
  | 'gravel'
  | 'green_roof'
  | 'timber';

export interface ExplodedLayerDatum {
  id: string;
  index: number;
  name: string;
  shortRole: string;
  brand: string;
  thicknessMm: number;
  /** Thermal conductivity W/(m·K) */
  lambda: number;
  /** Thermal resistance R = d / λ (m²K/W) */
  rValue: number;
  /** Share of total thermal resistance (%) */
  rSharePct: number;
  /** Vapor diffusion resistance factor μ */
  mu: number;
  /** Equivalent air layer thickness sd = μ · d (m) */
  sdM: number;
  /** Temperature at inner face of layer (°C) */
  tempStartC: number;
  /** Temperature at outer face of layer (°C) */
  tempEndC: number;
  /** Dew point temperature at inner face (°C) */
  dewPointStartC: number;
  /** Dew point temperature at outer face (°C) */
  dewPointEndC: number;
  /** True if temperature drops below dew point inside/at boundary of this layer */
  hasCondensationRisk: boolean;
  /** Installed cost in Zadar County (EUR/m² incl. 25% VAT) */
  costEurM2InclVat: number;
  /** Base material + labor cost (EUR/m² excl. VAT) */
  costEurM2Net: number;
  colorHex: string;
  textureKind: LayerTextureKind;
  engineeringNote: string;
}

export interface LayerAssemblyReport {
  type: LayerAssemblyType;
  title: string;
  subtitle: string;
  totalThicknessMm: number;
  uValue: number;
  uLimit: number;
  nzebPass: boolean;
  rTotal: number;
  indoorTempC: number;
  outdoorTempC: number;
  indoorRhPct: number;
  totalCostEurM2Net: number;
  totalCostEurM2InclVat: number;
  hasAnyCondensationRisk: boolean;
  condensationVerdict: string;
  layers: ExplodedLayerDatum[];
}

function satVaporPressurePa(tempC: number): number {
  if (tempC >= 0) {
    return 610.5 * Math.exp((17.269 * tempC) / (237.3 + tempC));
  }
  return 610.5 * Math.exp((21.875 * tempC) / (265.5 + tempC));
}

function dewPointFromPa(pPa: number): number {
  const clamped = Math.max(40, pPa);
  const ln = Math.log(clamped / 610.5);
  return (237.3 * ln) / (17.269 - ln);
}

interface RawSpec {
  id: string;
  name: string;
  shortRole: string;
  brand: string;
  thicknessMm: number;
  lambda: number;
  mu: number;
  colorHex: string;
  textureKind: LayerTextureKind;
  costEurM2Net: number;
  engineeringNote: string;
}

function solveGlaserAssembly(
  type: LayerAssemblyType,
  title: string,
  subtitle: string,
  raws: RawSpec[],
  rSi: number,
  rSe: number,
  uLimit: number,
  indoorTempC: number,
  outdoorTempC: number,
  indoorRhPct: number,
  outdoorRhPct: number,
): LayerAssemblyReport {
  const totalLayerR = raws.reduce((s, r) => s + r.thicknessMm / 1000 / Math.max(0.015, r.lambda), 0);
  const rTotal = rSi + totalLayerR + rSe;
  const uValue = Number((1 / rTotal).toFixed(3));
  const totalSd = Math.max(
    0.05,
    raws.reduce((s, r) => s + (r.thicknessMm / 1000) * r.mu, 0),
  );

  const pIn = satVaporPressurePa(indoorTempC) * (indoorRhPct / 100);
  const pOut = satVaporPressurePa(outdoorTempC) * (outdoorRhPct / 100);

  let cumR = rSi;
  let cumSd = 0;

  const layers: ExplodedLayerDatum[] = raws.map((raw, idx) => {
    const rVal = raw.thicknessMm / 1000 / Math.max(0.015, raw.lambda);
    const sdM = (raw.thicknessMm / 1000) * raw.mu;

    const tStart = indoorTempC - ((indoorTempC - outdoorTempC) * cumR) / rTotal;
    const pStart = pIn - ((pIn - pOut) * cumSd) / totalSd;
    const dpStart = dewPointFromPa(pStart);

    cumR += rVal;
    cumSd += sdM;

    const tEnd = indoorTempC - ((indoorTempC - outdoorTempC) * cumR) / rTotal;
    const pEnd = pIn - ((pIn - pOut) * cumSd) / totalSd;
    const dpEnd = dewPointFromPa(pEnd);

    // Condensation occurs if temperature falls below dew point (with small 0.2°C tolerance)
    const hasCondensationRisk = tStart < dpStart - 0.2 || tEnd < dpEnd - 0.2;

    return {
      id: raw.id,
      index: idx,
      name: raw.name,
      shortRole: raw.shortRole,
      brand: raw.brand,
      thicknessMm: raw.thicknessMm,
      lambda: Number(raw.lambda.toFixed(3)),
      rValue: Number(rVal.toFixed(3)),
      rSharePct: Math.round((rVal / Math.max(0.01, rTotal)) * 100),
      mu: raw.mu,
      sdM: Number(sdM.toFixed(2)),
      tempStartC: Number(tStart.toFixed(1)),
      tempEndC: Number(tEnd.toFixed(1)),
      dewPointStartC: Number(dpStart.toFixed(1)),
      dewPointEndC: Number(dpEnd.toFixed(1)),
      hasCondensationRisk,
      costEurM2Net: Math.round(raw.costEurM2Net),
      costEurM2InclVat: Math.round(raw.costEurM2Net * 1.25),
      colorHex: raw.colorHex,
      textureKind: raw.textureKind,
      engineeringNote: raw.engineeringNote,
    };
  });

  const totalThicknessMm = layers.reduce((s, l) => s + l.thicknessMm, 0);
  const totalCostEurM2Net = layers.reduce((s, l) => s + l.costEurM2Net, 0);
  const totalCostEurM2InclVat = Math.round(totalCostEurM2Net * 1.25);
  const riskLayers = layers.filter((l) => l.hasCondensationRisk);

  const condensationVerdict =
    riskLayers.length === 0
      ? 'Bez kondenzacije vodene pare — temperatura ostaje iznad točke rosišta u svim slojevima (Glaser OK).'
      : `Rizik rosišta u sloju: ${riskLayers.map((r) => r.shortRole).join(', ')} — povećajte vanjsku izolaciju ili dodajte parnu branu.`;

  return {
    type,
    title,
    subtitle,
    totalThicknessMm,
    uValue,
    uLimit,
    nzebPass: uValue <= uLimit,
    rTotal: Number(rTotal.toFixed(2)),
    indoorTempC,
    outdoorTempC,
    indoorRhPct,
    totalCostEurM2Net,
    totalCostEurM2InclVat,
    hasAnyCondensationRisk: riskLayers.length > 0,
    condensationVerdict,
    layers,
  };
}

/**
 * Builds both interactive 3D assemblies (External Wall & Roof/Ceiling) with full
 * thermal resistance, Glaser dew-point profile, and Zadar County €/m² layer pricing.
 */
export function buildLayerExplorerAssemblies(
  config: BuildingConfig,
  zadarZone: ZadarZoneId = 'zadar_2',
): Record<LayerAssemblyType, LayerAssemblyReport> {
  const climate = CLIMATE_ZONES[config.climateZone];
  const zIdx = ZADAR_ZONES[zadarZone].laborIndex;

  const masonry = MASONRY_CATALOG[config.masonry];
  const mortar = MORTARS[config.mortar];
  const facadeIns = FACADE_INSULATIONS[config.facadeInsulation];
  const facadeRender = FACADE_RENDERS[config.facadeRender];
  const interiorPlaster = INTERIOR_PLASTERS[config.interiorPlaster];
  const roofStruct = ROOF_STRUCTURES[config.roofStructure];
  const roofCover = ROOF_COVERINGS[config.roofCovering];
  const roofIns = ROOF_INSULATIONS[config.roofInsulation];
  const slabSpec = SLAB_TYPES[config.slabType];

  const outdoorTempC = climate.designTempExtC;
  const indoorTempC = 20;
  const indoorRhPct = 50;
  const outdoorRhPct = 80;

  // ------------------------------------------------------------------
  // 1. EXTERNAL WALL ASSEMBLY (Inside -> Outside)
  // ------------------------------------------------------------------
  const isNonMasonry =
    masonry.category === 'rc_wall' ||
    masonry.category === 'clt_timber' ||
    masonry.category === 'timber_frame' ||
    masonry.category === 'steel_pir';
  const effMasonryLambda = isNonMasonry
    ? masonry.lambda
    : masonry.lambda * mortar.lambdaImpactFactor;

  const masonryTex: LayerTextureKind =
    masonry.category === 'aac_ytong'
      ? 'ytong'
      : masonry.category === 'rc_wall'
        ? 'concrete'
        : masonry.category === 'clt_timber'
          ? 'clt'
          : masonry.category === 'timber_frame'
            ? 'timber_frame'
            : masonry.category === 'steel_pir'
              ? 'pir'
              : 'brick';

  const wallRaws: RawSpec[] = [
    {
      id: 'int_plaster',
      name: interiorPlaster.name,
      shortRole: 'Unutarnja žbuka',
      brand: interiorPlaster.brand,
      thicknessMm: interiorPlaster.thicknessMm,
      lambda: interiorPlaster.lambda,
      mu: interiorPlaster.mu,
      colorHex: '#edece6',
      textureKind: 'plaster',
      costEurM2Net: (interiorPlaster.priceEurM2 + 12) * zIdx,
      engineeringNote: 'Regulira vlagu u prostoru i osigurava zrakonepropusnost unutarnje plohe zida.',
    },
    {
      id: 'load_bearing',
      name: `${masonry.brand} ${masonry.name}`,
      shortRole: 'Nosivi zid',
      brand: masonry.brand,
      thicknessMm: masonry.thicknessMm,
      lambda: effMasonryLambda,
      mu: masonry.mu,
      colorHex: masonry.colorHex,
      textureKind: masonryTex,
      costEurM2Net: (masonry.priceEurM2 + 34 + mortar.priceEurM2) * zIdx,
      engineeringNote: `Glavni nosivi sloj (tlačna čvrstoća f_k ${masonry.fkMpa} MPa, masa ${masonry.densityKgM3} kg/m³, zvučna izolacija ${masonry.rwDb} dB).`,
    },
  ];

  const effFacadeThickMm =
    config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm;

  if (effFacadeThickMm > 0) {
    wallRaws.push({
      id: 'etics_adhesive',
      name: 'Polimercementno ljepilo + pričvrsnice',
      shortRole: 'Ljepilo + tiple',
      brand: 'Baumit / Rofix',
      thicknessMm: 5,
      lambda: 0.8,
      mu: 25,
      colorHex: '#9c9a92',
      textureKind: 'adhesive',
      costEurM2Net: 11 * zIdx,
      engineeringNote: 'Rubno-točkasto lijepljenje + 6–8 tipli/m² obvezno za dalmatinsku buru (EC1-1-4).',
    });

    const isWool =
      config.facadeInsulation === 'rockwool_frontrock' ||
      config.facadeInsulation === 'ventilated_hpl';
    wallRaws.push({
      id: 'facade_insulation',
      name: `${facadeIns.name} (${effFacadeThickMm} mm)`,
      shortRole: 'Toplinska izolacija',
      brand: facadeIns.brand,
      thicknessMm: effFacadeThickMm,
      lambda: facadeIns.lambda,
      mu: facadeIns.mu,
      colorHex: facadeIns.colorHex,
      textureKind: isWool ? 'insulation_wool' : 'insulation_eps',
      costEurM2Net:
        (facadeIns.priceEurM2Base +
          ((effFacadeThickMm - 120) / 10) * facadeIns.priceEurPer10mmDelta) *
        zIdx,
      engineeringNote: isWool
        ? 'Paropropusna i negoriva (A1) mineralna vuna — vrhunska ljetna i zvučna zaštita za Zadar.'
        : 'Visokoučinkovita ETICS toplinska izolacija s niskom toplinskom vodljivošću λ.',
    });
  }

  if (config.facadeInsulation === 'ventilated_hpl') {
    wallRaws.push({
      id: 'ventilated_hpl',
      name: 'Ventilirani zračni sloj + Fundermax HPL 8 mm',
      shortRole: 'Ventilirana HPL obloga',
      brand: 'Fundermax',
      thicknessMm: 48,
      lambda: 0.3,
      mu: 2,
      colorHex: '#4b5563',
      textureKind: 'hpl_ventilated',
      costEurM2Net: 98 * zIdx,
      engineeringNote: 'Zračni kanal uklanja ljetnu toplinu i vlagu; ekstremna otpornost na morsku sol.',
    });
  } else {
    wallRaws.push({
      id: 'facade_render',
      name: `${facadeRender.brand} ${facadeRender.name} + armirna mrežica`,
      shortRole: 'Završna fasada',
      brand: facadeRender.brand,
      thicknessMm: 6,
      lambda: 0.75,
      mu: facadeRender.mu,
      colorHex: config.facadeColorHex,
      textureKind: 'facade_render',
      costEurM2Net: (facadeRender.priceEurM2Addon + 16) * zIdx,
      engineeringNote: 'Vodoodbojna završna žbuka sa staklenom mrežicom 160 g/m² — štiti od kiše, UV-a i posolice.',
    });
  }

  const wallAssembly = solveGlaserAssembly(
    'wall',
    'Presjek vanjskog zida',
    `${masonry.name} + ${effFacadeThickMm > 0 ? `${facadeIns.name} ${effFacadeThickMm} mm` : 'bez ETICS izolacije'}`,
    wallRaws,
    0.13,
    0.04,
    climate.uWallLimit,
    indoorTempC,
    outdoorTempC,
    indoorRhPct,
    outdoorRhPct,
  );

  // ------------------------------------------------------------------
  // 2. ROOF / TOP CEILING ASSEMBLY (Inside -> Outside)
  // ------------------------------------------------------------------
  const isFlat = config.roofShape === 'flat';
  const roofRaws: RawSpec[] = [
    {
      id: 'roof_int_lining',
      name: isFlat ? 'Stropna gips-vapnena žbuka' : 'Knauf gips-kartonska ploča GKBI 12.5 mm',
      shortRole: 'Unutarnji strop',
      brand: 'Knauf',
      thicknessMm: 15,
      lambda: 0.25,
      mu: 8,
      colorHex: '#f3f2ec',
      textureKind: 'plaster',
      costEurM2Net: (isFlat ? 19 : 29) * zIdx,
      engineeringNote: 'Završna ravna unutarnja stropna ploha prostorija zadnjeg kata.',
    },
    {
      id: 'roof_structure',
      name: isFlat
        ? `AB stropna ploča (${slabSpec.name}, ${config.slabThicknessMm} mm)`
        : `${roofStruct.brand} ${roofStruct.name}`,
      shortRole: isFlat ? 'AB stropna ploča' : 'Krovna konstrukcija',
      brand: isFlat ? slabSpec.brand : roofStruct.brand,
      thicknessMm: isFlat ? config.slabThicknessMm : 160,
      lambda: isFlat ? 2.1 : roofStruct.id.startsWith('rc_') ? 2.1 : 0.14,
      mu: isFlat || roofStruct.id.startsWith('rc_') ? 80 : 35,
      colorHex: isFlat || roofStruct.id.startsWith('rc_') ? '#a8a69e' : '#b78952',
      textureKind: isFlat || roofStruct.id.startsWith('rc_') ? 'concrete' : 'timber',
      costEurM2Net: (isFlat ? slabSpec.priceEurM2Base + 24 : roofStruct.priceEurM2 + 28) * zIdx,
      engineeringNote: isFlat
        ? 'Nosiva armiranobetonska stropna ploča s padom za odvodnju oborinskih voda.'
        : 'Nosivo krovište dimenzionirano na vjetar (dalmatinska bura) i snijeg prema EC1.',
    },
  ];

  if (config.hasVaporBarrier) {
    roofRaws.push({
      id: 'vapor_barrier',
      name: 'Parna brana (PE/Alu folija, sd ≥ 100 m)',
      shortRole: 'Parna brana',
      brand: 'Knauf Homeseal / Bauder',
      thicknessMm: 2,
      lambda: 0.22,
      mu: 50000,
      colorHex: '#38bdf8',
      textureKind: 'vapor_barrier',
      costEurM2Net: 7 * zIdx,
      engineeringNote: 'Zaustavlja prodor unutarnje vlage u toplinsku izolaciju krova — sprječava kondenzaciju!',
    });
  }

  const roofInsIsWool =
    config.roofInsulation === 'rockwool_roof' ||
    config.roofInsulation === 'knauf_glass_wool' ||
    config.roofInsulation === 'steico_wood_fiber';
  roofRaws.push({
    id: 'roof_insulation',
    name: `${roofIns.brand} ${roofIns.name} (${config.roofInsulationThicknessMm} mm)`,
    shortRole: 'Toplinska izolacija',
    brand: roofIns.brand,
    thicknessMm: config.roofInsulationThicknessMm,
    lambda: roofIns.lambda,
    mu: config.roofInsulation === 'bachl_pir' ? 50 : 2,
    colorHex: config.roofInsulation === 'bachl_pir' ? '#eab308' : '#c7a454',
    textureKind: roofInsIsWool ? 'insulation_wool' : 'pir',
    costEurM2Net:
      (roofIns.priceEurM2Per100mm * (config.roofInsulationThicknessMm / 100) + 14) * zIdx,
    engineeringNote:
      'Ključni sloj za zaštitu od ljetnog pregrijavanja (dalmatinsko sunce) i zimskih gubitaka topline.',
  });

  roofRaws.push({
    id: 'roof_membrane',
    name: isFlat
      ? 'Hidroizolacijska TPO/PVC membrana 1.8 mm (zavarena)'
      : 'Paropropusna vodonepropusna folija + kontra-letve',
    shortRole: isFlat ? 'Hidroizolacija TPO' : 'Sekundarni pokrov',
    brand: isFlat ? 'Sika Sarnafil' : 'DuPont Tyvek',
    thicknessMm: isFlat ? 4 : 30,
    lambda: isFlat ? 0.17 : 0.18,
    mu: isFlat ? 15000 : 1,
    colorHex: isFlat ? '#334155' : '#475569',
    textureKind: 'membrane',
    costEurM2Net: (isFlat ? 36 : 16) * zIdx,
    engineeringNote: isFlat
      ? '100% vodonepropusna UV-stabilna membrana za ravne krovove i krovne terase.'
      : 'Omogućuje izlazak pare iz izolacije dok potpuno zaustavlja prodor kiše pod crijep.',
  });

  const coverTex: LayerTextureKind =
    roofCover.id === 'lindab_standing_seam'
      ? 'metal_roof'
      : roofCover.id === 'sika_flat_gravel'
        ? 'gravel'
        : roofCover.id === 'bauder_green_roof'
          ? 'green_roof'
          : 'roof_tile';
  roofRaws.push({
    id: 'roof_covering',
    name: `${roofCover.brand} ${roofCover.name}`,
    shortRole: 'Završni pokrov',
    brand: roofCover.brand,
    thicknessMm: coverTex === 'gravel' ? 50 : coverTex === 'green_roof' ? 100 : 32,
    lambda: 0.7,
    mu: 5,
    colorHex: roofCover.colorHex,
    textureKind: coverTex,
    costEurM2Net: (roofCover.priceEurM2 + 22) * zIdx,
    engineeringNote: `Završna zaštita od bure, tuče i UV zračenja (masa pokrova ${roofCover.weightKgM2} kg/m²).`,
  });

  const roofAssembly = solveGlaserAssembly(
    'roof',
    isFlat ? 'Presjek ravnog krova' : 'Presjek kosog krova',
    `${roofCover.name} + ${roofIns.name} ${config.roofInsulationThicknessMm} mm`,
    roofRaws,
    0.1,
    0.04,
    climate.uRoofLimit,
    indoorTempC,
    outdoorTempC,
    indoorRhPct,
    outdoorRhPct,
  );

  return {
    wall: wallAssembly,
    roof: roofAssembly,
  };
}
