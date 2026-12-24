import {
  CONCRETE_CLASSES,
  FACADE_INSULATIONS,
  FOUNDATION_TYPES,
  FOUNDATION_XPS,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_COVERINGS,
  ROOF_STRUCTURES,
  SLAB_TYPES,
  WATERPROOFINGS,
  WINDOW_PROFILES,
} from '../data/materials';
import { computeBom } from './bom';
import { evaluateBuildingPhysics } from './buildingPhysics';
import { evaluateStructure } from './structural';
import type { BuildingConfig, EnergyClass } from '../types/building';

export type MaterialCompareCategoryId =
  | 'foundation_type'
  | 'concrete_class'
  | 'waterproofing'
  | 'foundation_xps'
  | 'masonry'
  | 'slab_type'
  | 'roof_structure'
  | 'roof_covering'
  | 'window_profile'
  | 'glazing'
  | 'facade_insulation'
  | 'hvac_system';

export interface MaterialCompareOption {
  id: string;
  label: string;
  sub: string;
  patch: Partial<BuildingConfig>;
  /** Estimated execution speed factor relative to baseline (0.65 = 35% faster, 1.25 = 25% slower) */
  speedFactor: number;
}

export interface MaterialCompareCategory {
  id: MaterialCompareCategoryId;
  phase: number;
  label: string;
  currentOptionId: (config: BuildingConfig) => string;
  defaultChallengerId: (currentId: string) => string;
  options: MaterialCompareOption[];
  /** Base days for this phase on a ~180 m² reference house */
  baseDays: number;
  metricLabel: string;
}

export interface MaterialSideSnapshot {
  optionId: string;
  label: string;
  sub: string;
  patch: Partial<BuildingConfig>;
  turnkeyEur: number;
  costPerM2Eur: number;
  annualEnergyEur: number;
  energyClass: EnergyClass;
  nzebPass: boolean;
  primaryMetricValue: string;
  facadeRwDb: number;
  buildDays: number;
  errorCount: number;
  warningCount: number;
}

export interface MaterialComparisonResult {
  category: MaterialCompareCategory;
  sideA: MaterialSideSnapshot;
  sideB: MaterialSideSnapshot;
  /** B - A (negative means B is cheaper) */
  priceDiffEur: number;
  /** A - B (positive means B saves €/year on heating/cooling) */
  annualEnergySavingsEur: number;
  savings15YearsEur: number;
  /** Payback in years if B is pricier AND saves energy annually */
  paybackYears: number | null;
  /** Positive means B yields MORE usable interior net m² (thinner exterior wall/insulation) */
  netAreaGainM2: number;
  /** Estimated Zadar market value of net m² gained/lost (~3.000 €/m²) */
  netAreaValueEur: number;
  /** A - B (positive means B builds faster by X days) */
  daysSaved: number;
  verdict: string;
}

function estimateMasonrySpeedFactor(id: string): number {
  if (id.startsWith('ytong')) return 0.72;
  if (id.startsWith('clt')) return 0.42;
  if (id.startsWith('timber')) return 0.55;
  if (id.startsWith('steel')) return 0.5;
  if (id.startsWith('ab_')) return 1.18;
  if (id.includes('profi')) return 0.86;
  return 1.0;
}

function estimateExteriorWallTotalM(config: BuildingConfig): number {
  const m = MASONRY_CATALOG[config.masonry];
  const masonryM = (m?.thicknessMm ?? 250) / 1000;
  const insM =
    config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;
  return masonryM + insM;
}

export const MATERIAL_COMPARE_CATEGORIES: MaterialCompareCategory[] = [
  {
    id: 'foundation_type',
    phase: 1,
    label: 'Tip temelja',
    currentOptionId: (c) => c.foundationType,
    defaultChallengerId: (cur) => (cur === 'raft' ? 'strip' : 'raft'),
    baseDays: 14,
    metricLabel: 'U_pod (W/m²K)',
    options: Object.values(FOUNDATION_TYPES).map((f) => ({
      id: f.id,
      label: f.name,
      sub: f.description,
      patch: { foundationType: f.id },
      speedFactor: f.id === 'raft' ? 0.85 : f.id === 'strip' ? 1.0 : 1.45,
    })),
  },
  {
    id: 'concrete_class',
    phase: 1,
    label: 'Klasa betona',
    currentOptionId: (c) => c.concreteClass,
    defaultChallengerId: (cur) => (cur === 'C25_30' ? 'C30_37' : 'C25_30'),
    baseDays: 10,
    metricLabel: 'Tlačna čvrstoća',
    options: Object.values(CONCRETE_CLASSES).map((cc) => ({
      id: cc.id,
      label: cc.name,
      sub: `f_ck ${cc.fckMpa} MPa · ${cc.priceEurM3} €/m³`,
      patch: { concreteClass: cc.id },
      speedFactor: 1.0,
    })),
  },
  {
    id: 'waterproofing',
    phase: 2,
    label: 'Hidroizolacija temelja',
    currentOptionId: (c) => c.waterproofing,
    defaultChallengerId: (cur) => (cur === 'sika_fpo' ? 'bitumen_2' : 'sika_fpo'),
    baseDays: 5,
    metricLabel: 'Otpornost tlaku vode',
    options: Object.values(WATERPROOFINGS).map((w) => ({
      id: w.id,
      label: w.name,
      sub: `${w.priceEurM2} €/m²`,
      patch: { waterproofing: w.id },
      speedFactor: w.id === 'white_tank' ? 0.78 : w.id === 'sika_fpo' ? 0.9 : 1.05,
    })),
  },
  {
    id: 'foundation_xps',
    phase: 2,
    label: 'XPS izolacija temelja',
    currentOptionId: (c) => c.foundationXpsGrade,
    defaultChallengerId: (cur) => (cur === 'xps_300' ? 'xps_500' : 'xps_300'),
    baseDays: 4,
    metricLabel: 'U_pod (W/m²K)',
    options: Object.values(FOUNDATION_XPS).map((x) => ({
      id: x.id,
      label: x.name,
      sub: `${x.compressiveKpa} kPa · ${x.priceEurM2Per100mm} €/m²`,
      patch: { foundationXpsGrade: x.id },
      speedFactor: 1.0,
    })),
  },
  {
    id: 'masonry',
    phase: 3,
    label: 'Nosivi zid (Opeka / Ytong / AB / CLT)',
    currentOptionId: (c) => c.masonry,
    defaultChallengerId: (cur) =>
      cur === 'porotherm_30_profi'
        ? 'ytong_300'
        : cur === 'ytong_300'
          ? 'porotherm_30_profi'
          : 'ytong_300',
    baseDays: 22,
    metricLabel: 'U_zid (W/m²K)',
    options: Object.values(MASONRY_CATALOG)
      .filter((m) => m.id !== 'porotherm_115_trap' && !m.id.startsWith('steel_pir'))
      .map((m) => ({
        id: m.id,
        label: m.name,
        sub: `${m.thicknessMm} mm · λ=${m.lambda} · ${m.priceEurM2} €/m²`,
        patch: { masonry: m.id },
        speedFactor: estimateMasonrySpeedFactor(m.id),
      })),
  },
  {
    id: 'slab_type',
    phase: 4,
    label: 'Međukatna ploča / strop',
    currentOptionId: (c) => c.slabType,
    defaultChallengerId: (cur) => (cur === 'rc_monolithic' ? 'semi_prefab_porotherm' : 'rc_monolithic'),
    baseDays: 14,
    metricLabel: 'Zvučna izolacija',
    options: Object.values(SLAB_TYPES).map((s) => ({
      id: s.id,
      label: s.name,
      sub: `${s.priceEurM2Base} €/m²`,
      patch: { slabType: s.id },
      speedFactor:
        s.id === 'clt_slab' ? 0.45 : s.id === 'semi_prefab_porotherm' ? 0.78 : s.id === 'steel_composite' ? 0.72 : 1.0,
    })),
  },
  {
    id: 'roof_structure',
    phase: 5,
    label: 'Krovna konstrukcija',
    currentOptionId: (c) => c.roofStructure,
    defaultChallengerId: (cur) =>
      cur === 'timber_c24_12x18' ? 'glulam_gl24_14x22' : 'timber_c24_12x18',
    baseDays: 14,
    metricLabel: 'U_krov (W/m²K)',
    options: Object.values(ROOF_STRUCTURES).map((rs) => ({
      id: rs.id,
      label: rs.name,
      sub: `${rs.priceEurM2} €/m²`,
      patch: { roofStructure: rs.id },
      speedFactor:
        rs.id === 'glulam_gl24_14x22' ? 0.84 : rs.id === 'steel_ipe_portal' ? 0.75 : rs.id.startsWith('rc_') ? 1.15 : 1.0,
    })),
  },
  {
    id: 'roof_covering',
    phase: 5,
    label: 'Pokrov krova',
    currentOptionId: (c) => c.roofCovering,
    defaultChallengerId: (cur) => (cur === 'tondach_mediteran' ? 'lindab_standing_seam' : 'tondach_mediteran'),
    baseDays: 8,
    metricLabel: 'U_krov (W/m²K)',
    options: Object.values(ROOF_COVERINGS).map((rc) => ({
      id: rc.id,
      label: rc.name,
      sub: `${rc.weightKgM2} kg/m² · ${rc.priceEurM2} €/m²`,
      patch: { roofCovering: rc.id },
      speedFactor: rc.id === 'lindab_standing_seam' ? 0.8 : 1.0,
    })),
  },
  {
    id: 'window_profile',
    phase: 6,
    label: 'Profil stolarije (PVC / ALU / Drvo-ALU)',
    currentOptionId: (c) => c.windowProfile,
    defaultChallengerId: (cur) =>
      cur === 'schuco_aws75' ? 'rehau_synego' : 'schuco_aws75',
    baseDays: 8,
    metricLabel: 'U_prozor (W/m²K)',
    options: Object.values(WINDOW_PROFILES).map((wp) => ({
      id: wp.id,
      label: wp.name,
      sub: `${wp.material} · Uf=${wp.uf} · ${wp.depthMm} mm`,
      patch: { windowProfile: wp.id },
      speedFactor: wp.material.toUpperCase().includes('ALU') ? 1.1 : 1.0,
    })),
  },
  {
    id: 'glazing',
    phase: 6,
    label: 'IZO ostakljenje',
    currentOptionId: (c) => c.glazing,
    defaultChallengerId: (cur) => (cur === 'triple_lowe_44' ? 'double_lowe' : 'triple_lowe_44'),
    baseDays: 6,
    metricLabel: 'U_prozor (W/m²K)',
    options: Object.values(GLAZINGS).map((g) => ({
      id: g.id,
      label: g.name,
      sub: `Ug=${g.ug} · Rw=${g.rwDb} dB · ${g.thicknessMm} mm`,
      patch: { glazing: g.id },
      speedFactor: 1.0,
    })),
  },
  {
    id: 'facade_insulation',
    phase: 7,
    label: 'Toplinska izolacija fasade (ETICS)',
    currentOptionId: (c) => c.facadeInsulation,
    defaultChallengerId: (cur) =>
      cur === 'rockwool_frontrock' ? 'eps_graphite_031' : 'rockwool_frontrock',
    baseDays: 16,
    metricLabel: 'U_zid (W/m²K)',
    options: Object.values(FACADE_INSULATIONS)
      .filter((fi) => fi.id !== 'none')
      .map((fi) => ({
        id: fi.id,
        label: fi.name,
        sub: `λ=${fi.lambda} · klasa ${fi.fireClass} · ${fi.brand}`,
        patch: { facadeInsulation: fi.id },
        speedFactor:
          fi.id === 'ventilated_hpl'
            ? 1.35
            : fi.id === 'rockwool_frontrock'
              ? 1.12
              : 1.0,
      })),
  },
  {
    id: 'hvac_system',
    phase: 8,
    label: 'Grijanje, hlađenje i OIE (HVAC)',
    currentOptionId: (c) => c.hvacSystem,
    defaultChallengerId: (cur) =>
      cur === 'heat_pump_daikin' ? 'heat_pump_pv' : 'heat_pump_daikin',
    baseDays: 12,
    metricLabel: 'Godišnji trošak (€/god)',
    options: Object.values(HVAC_SYSTEMS).map((hv) => ({
      id: hv.id,
      label: hv.name,
      sub: `SCOP ${hv.scop} · ${hv.baseCostEur.toLocaleString('hr-HR')} €`,
      patch: { hvacSystem: hv.id },
      speedFactor:
        hv.id === 'heat_pump_pv_hrv'
          ? 1.35
          : hv.id === 'gas_condensing'
            ? 0.85
            : 1.0,
    })),
  },
];

export function getCompareCategoriesForPhase(phaseId: number): MaterialCompareCategory[] {
  return MATERIAL_COMPARE_CATEGORIES.filter((cat) => cat.phase === phaseId);
}

function evaluateSide(
  baseConfig: BuildingConfig,
  category: MaterialCompareCategory,
  option: MaterialCompareOption,
): MaterialSideSnapshot {
  const cfg: BuildingConfig = { ...baseConfig, ...option.patch };
  const structural = evaluateStructure(cfg);
  const physics = evaluateBuildingPhysics(cfg);
  const bom = computeBom(cfg, structural);
  const checks = [...structural.checks, ...physics.checks];

  const areaScale = Math.max(0.65, Math.min(2.6, bom.grossAreaM2 / 180));
  const buildDays = Math.max(2, Math.round(category.baseDays * areaScale * option.speedFactor));

  let primaryMetricValue = `${physics.uWall} W/m²K`;
  if (category.id === 'foundation_type' || category.id === 'foundation_xps') {
    primaryMetricValue = `${physics.uFloor} W/m²K`;
  } else if (category.id === 'concrete_class') {
    primaryMetricValue = `${CONCRETE_CLASSES[cfg.concreteClass].fckMpa} MPa`;
  } else if (category.id === 'waterproofing') {
    primaryMetricValue = WATERPROOFINGS[cfg.waterproofing].handlesHighGroundwater
      ? 'Tlačna voda OK'
      : 'Kapilarna vlaga';
  } else if (category.id === 'slab_type') {
    primaryMetricValue = `L'n,w ${physics.impactSoundLnwDb} dB`;
  } else if (category.id === 'roof_structure' || category.id === 'roof_covering') {
    primaryMetricValue = `${physics.uRoof} W/m²K`;
  } else if (category.id === 'window_profile' || category.id === 'glazing') {
    primaryMetricValue = `${physics.uWindow} W/m²K`;
  } else if (category.id === 'hvac_system') {
    primaryMetricValue = `${Math.round(physics.annualHeatingCostEur).toLocaleString('hr-HR')} €/god`;
  }

  return {
    optionId: option.id,
    label: option.label,
    sub: option.sub,
    patch: option.patch,
    turnkeyEur: Math.round(bom.turnkeyWithVatEur),
    costPerM2Eur: Math.round(bom.turnkeyPerM2GrossEur),
    annualEnergyEur: Math.round(physics.annualHeatingCostEur),
    energyClass: physics.energyClass,
    nzebPass: physics.nzebPass,
    primaryMetricValue,
    facadeRwDb: physics.facadeRwDb,
    buildDays,
    errorCount: checks.filter((c) => c.status === 'error').length,
    warningCount: checks.filter((c) => c.status === 'warning').length,
  };
}

/**
 * Runs real Eurocode structural, nZEB building physics, and Zadar BOM engines
 * side-by-side for two candidate materials on the active construction phase.
 */
export function comparePhaseMaterials(
  config: BuildingConfig,
  categoryId: MaterialCompareCategoryId,
  optionAId: string,
  optionBId: string,
): MaterialComparisonResult | null {
  const category = MATERIAL_COMPARE_CATEGORIES.find((c) => c.id === categoryId);
  if (!category) return null;

  const optA = category.options.find((o) => o.id === optionAId) ?? category.options[0];
  const optB = category.options.find((o) => o.id === optionBId) ?? category.options[1] ?? optA;

  const sideA = evaluateSide(config, category, optA);
  const sideB = evaluateSide(config, category, optB);

  const priceDiffEur = sideB.turnkeyEur - sideA.turnkeyEur;
  const annualEnergySavingsEur = sideA.annualEnergyEur - sideB.annualEnergyEur;
  const savings15YearsEur = annualEnergySavingsEur * 15;
  const paybackYears =
    priceDiffEur > 100 && annualEnergySavingsEur > 10
      ? Math.round((priceDiffEur / annualEnergySavingsEur) * 10) / 10
      : null;

  // Net usable floor area gain/loss from wall thickness difference across all stories!
  const cfgA: BuildingConfig = { ...config, ...optA.patch };
  const cfgB: BuildingConfig = { ...config, ...optB.patch };
  const wallDiffM = estimateExteriorWallTotalM(cfgA) - estimateExteriorWallTotalM(cfgB);
  const perimeterM = 2 * (config.widthM + config.lengthM);
  const netAreaGainM2 = Math.round(perimeterM * wallDiffM * config.floors * 10) / 10;
  const netAreaValueEur = Math.round(netAreaGainM2 * 3000);

  const daysSaved = sideA.buildDays - sideB.buildDays;

  // Build crisp Croatian summary verdict
  const parts: string[] = [];
  if (priceDiffEur < -250) {
    parts.push(
      `Opcija B štedi ${Math.abs(priceDiffEur).toLocaleString('hr-HR')} € u startu`,
    );
  } else if (priceDiffEur > 250) {
    parts.push(`Opcija B je skuplja +${priceDiffEur.toLocaleString('hr-HR')} €`);
  } else {
    parts.push('Cijena investicije je praktički jednaka');
  }

  if (annualEnergySavingsEur >= 25) {
    parts.push(
      `štedi ${annualEnergySavingsEur.toLocaleString('hr-HR')} €/god. energije${paybackYears ? ` (povrat ${paybackYears} god.)` : ''}`,
    );
  } else if (annualEnergySavingsEur <= -25) {
    parts.push(`povećava račun energije za +${Math.abs(annualEnergySavingsEur)} €/god.`);
  }

  if (Math.abs(netAreaGainM2) >= 0.4) {
    parts.push(
      netAreaGainM2 > 0
        ? `donosi +${netAreaGainM2.toFixed(1)} m² neto stana (~+${netAreaValueEur.toLocaleString('hr-HR')} €)`
        : `uzima ${Math.abs(netAreaGainM2).toFixed(1)} m² neto površine`,
    );
  }

  if (daysSaved >= 2) {
    parts.push(`ubrzava izvedbu za ~${daysSaved} dana`);
  } else if (daysSaved <= -2) {
    parts.push(`produljuje izvedbu za ~${Math.abs(daysSaved)} dana`);
  }

  const verdict = `${parts.join(' · ')}.`;

  return {
    category,
    sideA,
    sideB,
    priceDiffEur,
    annualEnergySavingsEur,
    savings15YearsEur,
    paybackYears,
    netAreaGainM2,
    netAreaValueEur,
    daysSaved,
    verdict,
  };
}
