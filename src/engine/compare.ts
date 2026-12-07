import {
  CONCRETE_CLASSES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  FLOOR_SCREEDS,
  FOUNDATION_TYPES,
  FOUNDATION_XPS,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  ROOF_SHAPES,
  SLAB_TYPES,
  TIE_COLUMN_REBARS,
  WATERPROOFINGS,
  WINDOW_INSTALLS,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
} from '../types/building';
import { computeBom } from './bom';
import { evaluateBuildingPhysics } from './buildingPhysics';
import { evaluateStructure } from './structural';

export interface EvaluatedVariant {
  label: string;
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  errorCount: number;
  warningCount: number;
  tco25YearsEur: number;
}

export interface ConfigDiffItem {
  category: string;
  valueA: string;
  valueB: string;
}

export type PaybackStatus =
  | 'immediate_win'
  | 'payback_calculated'
  | 'no_payback'
  | 'cheaper_but_higher_opex'
  | 'equal';

export interface ComparisonReport {
  a: EvaluatedVariant;
  b: EvaluatedVariant;
  diffs: ConfigDiffItem[];
  /** B - A (negative means B is cheaper) */
  deltaInvestmentEur: number;
  deltaCostPerM2Eur: number;
  /** B - A (negative means B saves money on annual heating) */
  deltaAnnualHeatingEur: number;
  /** B - A over 25 years (Investment + 25 * Annual Heating) */
  deltaTco25YearsEur: number;
  /** B - A (positive means B has better acoustic insulation) */
  deltaFacadeRwDb: number;
  /** B - A (negative means B has lower heat loss U_wall) */
  deltaUWall: number;
  /** B - A (negative means B has lower U_window) */
  deltaUWindow: number;
  /** B - A (negative means B uses less heating energy kWh/m2a) */
  deltaQHnd: number;
  paybackStatus: PaybackStatus;
  paybackYears: number | null;
  paybackHeadline: string;
  paybackDetail: string;
}

export function evaluateVariant(label: string, config: BuildingConfig): EvaluatedVariant {
  const structural = evaluateStructure(config);
  const physics = evaluateBuildingPhysics(config);
  const bom = computeBom(config, structural);
  const allChecks = [...structural.checks, ...physics.checks];
  const errorCount = allChecks.filter((c) => c.status === 'error').length;
  const warningCount = allChecks.filter((c) => c.status === 'warning').length;
  const tco25YearsEur = bom.grandTotalEur + physics.annualHeatingCostEur * 25;

  return {
    label,
    config,
    structural,
    physics,
    bom,
    errorCount,
    warningCount,
    tco25YearsEur,
  };
}

export function compareVariants(
  configA: BuildingConfig,
  labelA: string,
  configB: BuildingConfig,
  labelB: string,
): ComparisonReport {
  const a = evaluateVariant(labelA, configA);
  const b = evaluateVariant(labelB, configB);

  const deltaInvestmentEur = b.bom.grandTotalEur - a.bom.grandTotalEur;
  const deltaCostPerM2Eur = b.bom.costPerM2GrossEur - a.bom.costPerM2GrossEur;
  const deltaAnnualHeatingEur = b.physics.annualHeatingCostEur - a.physics.annualHeatingCostEur;
  const deltaTco25YearsEur = b.tco25YearsEur - a.tco25YearsEur;
  const deltaFacadeRwDb = Number((b.physics.facadeRwDb - a.physics.facadeRwDb).toFixed(1));
  const deltaUWall = Number((b.physics.uWall - a.physics.uWall).toFixed(3));
  const deltaUWindow = Number((b.physics.uWindow - a.physics.uWindow).toFixed(2));
  const deltaQHnd = Number((b.physics.qHndKwhM2a - a.physics.qHndKwhM2a).toFixed(1));

  // Real Payback / ROI Calculation
  let paybackStatus: PaybackStatus = 'equal';
  let paybackYears: number | null = null;
  let paybackHeadline = 'Identični troškovi';
  let paybackDetail = 'Varijanta A i Varijanta B imaju istu investiciju i godišnji trošak grijanja.';

  if (Math.abs(deltaInvestmentEur) < 100 && Math.abs(deltaAnnualHeatingEur) < 5) {
    paybackStatus = 'equal';
  } else if (deltaInvestmentEur <= 0 && deltaAnnualHeatingEur <= 0) {
    paybackStatus = 'immediate_win';
    paybackHeadline = 'Odmah isplativo';
    paybackDetail = `Varijanta B je jeftinija za ${Math.abs(deltaInvestmentEur).toLocaleString('hr-HR')} € u gradnji i štedi ${Math.abs(deltaAnnualHeatingEur).toLocaleString('hr-HR')} €/god na grijanju.`;
  } else if (deltaInvestmentEur > 0 && deltaAnnualHeatingEur < 0) {
    paybackStatus = 'payback_calculated';
    const annualSaving = Math.abs(deltaAnnualHeatingEur);
    paybackYears = Number((deltaInvestmentEur / annualSaving).toFixed(1));
    paybackHeadline = `${paybackYears.toLocaleString('hr-HR')} god`;
    paybackDetail =
      paybackYears <= 25
        ? `Veća investicija (+${deltaInvestmentEur.toLocaleString('hr-HR')} €) vraća se kroz uštedu grijanja (${annualSaving} €/god) za ${paybackYears} god.`
        : `Ušteda grijanja je ${annualSaving} €/god — dug rok povrata (${paybackYears} god); isplativost leži i u akustici, trajnosti ili nZEB standardu.`;
  } else if (deltaInvestmentEur > 0 && deltaAnnualHeatingEur >= 0) {
    paybackStatus = 'no_payback';
    paybackHeadline = 'Bez energ. povrata';
    paybackDetail = `Varijanta B je skuplja u gradnji (+${deltaInvestmentEur.toLocaleString('hr-HR')} €) bez uštede na grijanju (+${deltaAnnualHeatingEur} €/god) — opravdana jedino zbog statike, akustike ili estetike.`;
  } else if (deltaInvestmentEur < 0 && deltaAnnualHeatingEur > 0) {
    paybackStatus = 'cheaper_but_higher_opex';
    const breakEven = Number((Math.abs(deltaInvestmentEur) / deltaAnnualHeatingEur).toFixed(1));
    paybackYears = breakEven;
    paybackHeadline = `B štedi ${Math.abs(deltaInvestmentEur).toLocaleString('hr-HR')} €`;
    paybackDetail = `Varijanta B ima nižu početnu cijenu, ali veći račun grijanja (+${deltaAnnualHeatingEur} €/god); skuplja Varijanta A sustiže je nakon ${breakEven} god.`;
  }

  const diffs = collectConfigDiffs(configA, configB);

  return {
    a,
    b,
    diffs,
    deltaInvestmentEur,
    deltaCostPerM2Eur,
    deltaAnnualHeatingEur,
    deltaTco25YearsEur,
    deltaFacadeRwDb,
    deltaUWall,
    deltaUWindow,
    deltaQHnd,
    paybackStatus,
    paybackYears,
    paybackHeadline,
    paybackDetail,
  };
}

function collectConfigDiffs(a: BuildingConfig, b: BuildingConfig): ConfigDiffItem[] {
  const diffs: ConfigDiffItem[] = [];
  const check = (category: string, va: string, vb: string) => {
    if (va !== vb) diffs.push({ category, valueA: va, valueB: vb });
  };

  check('Gabariti', `${a.widthM}×${a.lengthM} m (${a.floors} et.)`, `${b.widthM}×${b.lengthM} m (${b.floors} et.)`);
  check('Temelji', `${FOUNDATION_TYPES[a.foundationType].name} (${CONCRETE_CLASSES[a.concreteClass].name.split(' ')[1]})`, `${FOUNDATION_TYPES[b.foundationType].name} (${CONCRETE_CLASSES[b.concreteClass].name.split(' ')[1]})`);
  check('Hidroizolacija', WATERPROOFINGS[a.waterproofing].name, WATERPROOFINGS[b.waterproofing].name);
  check('Temeljni XPS', `${FOUNDATION_XPS[a.foundationXpsGrade].compressiveKpa} kPa · ${a.foundationXpsThicknessMm} mm`, `${FOUNDATION_XPS[b.foundationXpsGrade].compressiveKpa} kPa · ${b.foundationXpsThicknessMm} mm`);
  check('Nosivi zidovi', MASONRY_CATALOG[a.masonry].name, MASONRY_CATALOG[b.masonry].name);
  check('Serklaži (EC8)', TIE_COLUMN_REBARS[a.tieColumnRebar].name, TIE_COLUMN_REBARS[b.tieColumnRebar].name);
  check('Međukatna ploča', `${SLAB_TYPES[a.slabType].name} (${a.slabThicknessMm} mm)`, `${SLAB_TYPES[b.slabType].name} (${b.slabThicknessMm} mm)`);
  check('Krov i pokrov', `${ROOF_SHAPES[a.roofShape].name} · ${ROOF_COVERINGS[a.roofCovering].name}`, `${ROOF_SHAPES[b.roofShape].name} · ${ROOF_COVERINGS[b.roofCovering].name}`);
  check('Izolacija krova', `${ROOF_INSULATIONS[a.roofInsulation].name} (${a.roofInsulationThicknessMm} mm)`, `${ROOF_INSULATIONS[b.roofInsulation].name} (${b.roofInsulationThicknessMm} mm)`);
  check('Stolarija profil', WINDOW_PROFILES[a.windowProfile].name, WINDOW_PROFILES[b.windowProfile].name);
  check('IZO Staklo', GLAZINGS[a.glazing].name, GLAZINGS[b.glazing].name);
  check('Montaža stolarije', WINDOW_INSTALLS[a.windowInstall].name, WINDOW_INSTALLS[b.windowInstall].name);
  check(
    'Fasada (ETICS)',
    a.facadeInsulation === 'none'
      ? 'Bez dodatne izolacije'
      : `${FACADE_INSULATIONS[a.facadeInsulation].name} (${a.facadeInsulationThicknessMm} mm)`,
    b.facadeInsulation === 'none'
      ? 'Bez dodatne izolacije'
      : `${FACADE_INSULATIONS[b.facadeInsulation].name} (${b.facadeInsulationThicknessMm} mm)`,
  );
  check('Završna žbuka', FACADE_RENDERS[a.facadeRender].name, FACADE_RENDERS[b.facadeRender].name);
  check('Plivajući pod', FLOOR_SCREEDS[a.floorScreed].name, FLOOR_SCREEDS[b.floorScreed].name);
  check('Grijanje & OIE', HVAC_SYSTEMS[a.hvacSystem].name, HVAC_SYSTEMS[b.hvacSystem].name);

  return diffs;
}

export interface ComparisonScenario {
  id: string;
  title: string;
  subtitle: string;
  buildPair: (base: BuildingConfig) => {
    labelA: string;
    configA: BuildingConfig;
    labelB: string;
    configB: BuildingConfig;
  };
}

/** Curated Croatian real-world engineering scenarios applied cleanly to the user's current geometry */
export const COMPARISON_SCENARIOS: ComparisonScenario[] = [
  {
    id: 'porotherm_rockwool_vs_ytong',
    title: 'Porotherm 25 + 16 cm Vuna vs Ytong 400',
    subtitle: 'Klasično ziđe + kamena vuna A1 protiv monolitnog porobetona bez ETICS-a',
    buildPair: (base) => ({
      labelA: 'A: Porotherm 25 PROFI + 16 cm Vuna',
      configA: {
        ...structuredClone(base),
        masonry: 'porotherm_25_profi',
        mortar: 'dryfix_thin',
        facadeInsulation: 'rockwool_frontrock',
        facadeInsulationThicknessMm: 160,
        facadeRender: 'silicate_rofix',
      },
      labelB: 'B: Ytong 400 monolit (bez ETICS)',
      configB: {
        ...structuredClone(base),
        masonry: 'ytong_400',
        mortar: 'dryfix_thin',
        facadeInsulation: 'none',
        facadeInsulationThicknessMm: 0,
        facadeRender: 'silicone_baumit',
      },
    }),
  },
  {
    id: 'pvc_vs_alu',
    title: 'PVC Rehau Synego vs ALU Schüco AWS 75',
    subtitle: 'Usporedba cijene, toplinske prolaznosti Uw, statike velikih stijena i buke',
    buildPair: (base) => ({
      labelA: 'A: PVC Rehau Synego 80 + 3-slojno',
      configA: {
        ...structuredClone(base),
        windowProfile: 'rehau_synego',
        glazing: 'triple_lowe_44',
        windowInstall: 'ral_tape',
      },
      labelB: 'B: ALU Schüco AWS 75.SI+ + Akustično 45 dB',
      configB: {
        ...structuredClone(base),
        windowProfile: 'schuco_aws75',
        glazing: 'triple_acoustic_45db',
        windowInstall: 'ral_tape',
      },
    }),
  },
  {
    id: 'eps_vs_rockwool',
    title: 'Grafitni EPS 16 cm vs Kamena vuna 16 cm',
    subtitle: 'Cijena vs požarna klasa A1, zvučna izolacija (+7 dB) i paropropusnost',
    buildPair: (base) => ({
      labelA: 'A: Grafitni EPS 031 (160 mm)',
      configA: {
        ...structuredClone(base),
        facadeInsulation: 'eps_graphite_031',
        facadeInsulationThicknessMm: 160,
        facadeRender: 'silicone_baumit',
      },
      labelB: 'B: Rockwool Kamena vuna (160 mm, A1)',
      configB: {
        ...structuredClone(base),
        facadeInsulation: 'rockwool_frontrock',
        facadeInsulationThicknessMm: 160,
        facadeRender: 'silicate_rofix',
      },
    }),
  },
  {
    id: 'porotherm_vs_clt',
    title: 'Porotherm + Vuna vs CLT masivno drvo 160',
    subtitle: 'Usporedba klasične gradnje i masivnog CLT drva (masa, potres, fazni pomak, cijena)',
    buildPair: (base) => ({
      labelA: 'A: Porotherm 25 PROFI + 16 cm Vuna',
      configA: {
        ...structuredClone(base),
        masonry: 'porotherm_25_profi',
        mortar: 'dryfix_thin',
        slabType: 'rc_monolithic',
        facadeInsulation: 'rockwool_frontrock',
        facadeInsulationThicknessMm: 160,
        facadeRender: 'silicate_rofix',
      },
      labelB: 'B: Binderholz CLT 160 mm + 16 cm Vuna',
      configB: {
        ...structuredClone(base),
        masonry: 'clt_160',
        slabType: 'clt_slab',
        facadeInsulation: 'rockwool_frontrock',
        facadeInsulationThicknessMm: 160,
        facadeRender: 'silicate_rofix',
      },
    }),
  },
  {
    id: 'hvac_roi',
    title: 'Plinski bojler vs Dizalica topline + PV + Rekuperacija',
    subtitle: 'Povrat investicije (ROI), godišnji račun grijanja i nZEB uvjet (≥30% OIE)',
    buildPair: (base) => ({
      labelA: 'A: Plinski kondenzacijski bojler',
      configA: {
        ...structuredClone(base),
        hvacSystem: 'gas_condensing',
      },
      labelB: 'B: Dizalica topline + 8 kWp PV + Rekuperacija',
      configB: {
        ...structuredClone(base),
        hvacSystem: 'heat_pump_pv_hrv',
      },
    }),
  },
];
