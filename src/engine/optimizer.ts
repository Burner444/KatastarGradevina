import {
  CONCRETE_CLASSES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  FOUNDATION_TYPES,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  SHADING_OPTIONS,
  SLAB_TYPES,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
  ZadarZoneId,
} from '../types/building';
import { computeBom } from './bom';
import { evaluateBuildingPhysics } from './buildingPhysics';
import { computeProjectCashflow, getDefaultCashflowAssumptions } from './cashflow';
import {
  computeInvestorFeasibility,
  getDefaultMultiUnitConfig,
  type InvestorFeasibilityReport,
} from './investor';
import { evaluateStructure } from './structural';

export type OptimizationGoalId =
  | 'cut_cost_nzeb'
  | 'max_roi'
  | 'zadar_bura_seismic'
  | 'ultra_nzeb'
  | 'fast_build';

export interface OptimizationGoalMeta {
  id: OptimizationGoalId;
  title: string;
  shortTitle: string;
  tagline: string;
  badgeText: string;
}

export const OPTIMIZATION_GOALS: OptimizationGoalMeta[] = [
  {
    id: 'cut_cost_nzeb',
    title: 'Smanji trošak gradnje (uz A/A+ nZEB)',
    shortTitle: 'Smanji trošak -15%',
    tagline: 'Testira kombinacije zidova, fasade, stolarije, krova i temelja za maksimalnu uštedu bez pada ispod nZEB razreda.',
    badgeText: 'Cilj: -10% do -22% budžet',
  },
  {
    id: 'max_roi',
    title: 'Povećaj ROI iznad 22% (Investitorski maksimum)',
    shortTitle: 'ROI > 22%',
    tagline: 'Optimira katnost, broj stanova po etaži, krovne penthouse terase i omjer troška gradnje prema NKP prihodu.',
    badgeText: 'Cilj: Maks. ROI & neto dobit',
  },
  {
    id: 'zadar_bura_seismic',
    title: 'Optimiziraj za zadarsku buru, potres i ljetnu žegu',
    shortTitle: 'Bura & Seizmika ZD',
    tagline: 'Podiže seizmičku rezervu (EC8 Dalmacija), otpornost krova/stolarije na buru i ljetnu zaštitu od sunca.',
    badgeText: 'EC8 Dalmacija + Bura OK',
  },
  {
    id: 'ultra_nzeb',
    title: 'Pasivni standard (najniži godišnji računi)',
    shortTitle: 'Pasivna A+',
    tagline: 'Minimizira toplinske gubitke (U-vrijednosti) i primarnu energiju uz toplinsku pumpu, PV solar i rekuperaciju.',
    badgeText: 'A+ · Min. trošak grijanja',
  },
  {
    id: 'fast_build',
    title: 'Najbrža gradnja (izbjegni ljetnu zabranu ZD)',
    shortTitle: 'Najbrža gradnja',
    tagline: 'Testira brze montažne/CLT i Profi Dryfix sustave koji skraćuju rok gradnje i čuvaju budžet.',
    badgeText: 'Kraći Gantogram',
  },
];

export interface ConfigDiffItem {
  label: string;
  from: string;
  to: string;
}

export interface EvaluatedCandidate {
  id: string;
  title: string;
  subtitle: string;
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  durationMonths: number;
  score: number;
  diffs: ConfigDiffItem[];
  // Deltas relative to baseline
  costDeltaEur: number;
  costDeltaPct: number;
  roiDeltaPct: number;
  netProfitDeltaEur: number;
  annualEnergyDeltaEur: number;
  durationDeltaMonths: number;
  meetsGoalTarget: boolean;
}

export interface OptimizationRunResult {
  goal: OptimizationGoalId;
  baseline: {
    structural: StructuralReport;
    physics: PhysicsReport;
    bom: BomReport;
    investor: InvestorFeasibilityReport;
    durationMonths: number;
  };
  testedCount: number;
  validCount: number;
  proposals: EvaluatedCandidate[];
}

function describeDiffs(base: BuildingConfig, next: BuildingConfig): ConfigDiffItem[] {
  const diffs: ConfigDiffItem[] = [];
  if (base.floors !== next.floors) {
    diffs.push({ label: 'Etaže', from: `${base.floors} et.`, to: `${next.floors} et.` });
  }
  if (base.foundationType !== next.foundationType) {
    diffs.push({
      label: 'Temelji',
      from: FOUNDATION_TYPES[base.foundationType].name,
      to: FOUNDATION_TYPES[next.foundationType].name,
    });
  }
  if (base.concreteClass !== next.concreteClass) {
    diffs.push({
      label: 'Klasa betona',
      from: CONCRETE_CLASSES[base.concreteClass].name,
      to: CONCRETE_CLASSES[next.concreteClass].name,
    });
  }
  if (base.masonry !== next.masonry) {
    diffs.push({
      label: 'Nosivi zidovi',
      from: MASONRY_CATALOG[base.masonry].name,
      to: MASONRY_CATALOG[next.masonry].name,
    });
  }
  if (base.slabType !== next.slabType) {
    diffs.push({
      label: 'Međukatna ploča',
      from: SLAB_TYPES[base.slabType].name,
      to: SLAB_TYPES[next.slabType].name,
    });
  }
  if (base.roofCovering !== next.roofCovering) {
    diffs.push({
      label: 'Pokrov krova',
      from: ROOF_COVERINGS[base.roofCovering].name,
      to: ROOF_COVERINGS[next.roofCovering].name,
    });
  }
  if (
    base.roofInsulation !== next.roofInsulation ||
    base.roofInsulationThicknessMm !== next.roofInsulationThicknessMm
  ) {
    diffs.push({
      label: 'Izolacija krova',
      from: `${ROOF_INSULATIONS[base.roofInsulation].name} ${base.roofInsulationThicknessMm}mm`,
      to: `${ROOF_INSULATIONS[next.roofInsulation].name} ${next.roofInsulationThicknessMm}mm`,
    });
  }
  if (base.windowProfile !== next.windowProfile) {
    diffs.push({
      label: 'Profil stolarije',
      from: WINDOW_PROFILES[base.windowProfile].name,
      to: WINDOW_PROFILES[next.windowProfile].name,
    });
  }
  if (base.glazing !== next.glazing) {
    diffs.push({
      label: 'Staklo',
      from: GLAZINGS[base.glazing].name,
      to: GLAZINGS[next.glazing].name,
    });
  }
  if (base.shading !== next.shading) {
    diffs.push({
      label: 'Sjenila',
      from: SHADING_OPTIONS[base.shading].name,
      to: SHADING_OPTIONS[next.shading].name,
    });
  }
  if (
    base.facadeInsulation !== next.facadeInsulation ||
    base.facadeInsulationThicknessMm !== next.facadeInsulationThicknessMm
  ) {
    diffs.push({
      label: 'Fasadna izolacija',
      from: `${FACADE_INSULATIONS[base.facadeInsulation].name} ${base.facadeInsulationThicknessMm}mm`,
      to: `${FACADE_INSULATIONS[next.facadeInsulation].name} ${next.facadeInsulationThicknessMm}mm`,
    });
  }
  if (base.facadeRender !== next.facadeRender) {
    diffs.push({
      label: 'Završna žbuka',
      from: FACADE_RENDERS[base.facadeRender].name,
      to: FACADE_RENDERS[next.facadeRender].name,
    });
  }
  if (base.hvacSystem !== next.hvacSystem) {
    diffs.push({
      label: 'Grijanje / OIE',
      from: HVAC_SYSTEMS[base.hvacSystem].name,
      to: HVAC_SYSTEMS[next.hvacSystem].name,
    });
  }
  if (Boolean(base.hasBalcony) !== Boolean(next.hasBalcony)) {
    diffs.push({
      label: 'Balkon / Loggia',
      from: base.hasBalcony ? 'Da' : 'Ne',
      to: next.hasBalcony ? 'Da' : 'Ne',
    });
  }
  if (
    (base.multiUnit?.unitsPerFloor ?? 1) !== (next.multiUnit?.unitsPerFloor ?? 1) ||
    Boolean(base.multiUnit?.enabled) !== Boolean(next.multiUnit?.enabled)
  ) {
    diffs.push({
      label: 'Stanovi / etaža',
      from: base.multiUnit?.enabled ? `${base.multiUnit.unitsPerFloor} st./et.` : '1 objekt',
      to: next.multiUnit?.enabled ? `${next.multiUnit.unitsPerFloor} st./et.` : '1 objekt',
    });
  }
  if (Boolean(base.multiUnit?.hasPenthouseTerrace) !== Boolean(next.multiUnit?.hasPenthouseTerrace)) {
    diffs.push({
      label: 'Penthouse terasa',
      from: base.multiUnit?.hasPenthouseTerrace ? 'Da' : 'Ne',
      to: next.multiUnit?.hasPenthouseTerrace ? 'Da (+12% vrh)' : 'Ne',
    });
  }
  return diffs;
}

function clonePatch(base: BuildingConfig, patch: Partial<BuildingConfig>): BuildingConfig {
  return {
    ...structuredClone(base),
    ...patch,
  };
}

/**
 * Runs a real multi-objective engineering & Zadar financial optimization search across
 * dozens of valid material, envelope, HVAC, floor-count & unit-density combinations!
 */
export function runSmartOptimization(
  baseConfig: BuildingConfig,
  zadarZone: ZadarZoneId,
  includePermits: boolean,
  goal: OptimizationGoalId,
  options?: { targetCostCutPct?: number; targetRoiPct?: number },
): OptimizationRunResult {
  const targetCostCutPct = options?.targetCostCutPct ?? 15;
  const targetRoiPct = options?.targetRoiPct ?? 22;

  const evalFull = (cfg: BuildingConfig) => {
    const structural = evaluateStructure(cfg);
    const physics = evaluateBuildingPhysics(cfg);
    const bom = computeBom(cfg, structural, {
      zadarZone,
      includePermitsAndUtilities: includePermits,
    });
    const investor = computeInvestorFeasibility(cfg, bom, zadarZone);
    const cf = computeProjectCashflow(
      cfg,
      bom,
      investor,
      getDefaultCashflowAssumptions(cfg, investor),
    );
    return { structural, physics, bom, investor, durationMonths: cf.totalMonths };
  };

  const baseline = evalFull(baseConfig);
  const estHeight = baseline.structural.buildingHeightM;
  const requiresFireA1 = estHeight > 11.0;

  // Build rich domain-specific candidate pool for the chosen goal
  const candidates: Array<{ title: string; subtitle: string; cfg: BuildingConfig }> = [];

  if (goal === 'cut_cost_nzeb') {
    const masonryOpts: BuildingConfig['masonry'][] =
      baseConfig.floors >= 5
        ? ['ab_zid_200', 'ab_zid_250']
        : baseConfig.floors >= 3
          ? ['porotherm_25_s', 'nexe_25', 'porotherm_25_profi', 'ab_zid_200']
          : ['porotherm_25_s', 'nexe_25', 'ytong_300', 'timber_frame_210'];

    const facadeOpts: Array<{
      ins: BuildingConfig['facadeInsulation'];
      thick: number;
      render: BuildingConfig['facadeRender'];
    }> = requiresFireA1
      ? [
          { ins: 'rockwool_frontrock', thick: 120, render: 'silicate_rofix' },
          { ins: 'rockwool_frontrock', thick: 140, render: 'silicone_baumit' },
        ]
      : [
          { ins: 'eps_graphite_031', thick: 120, render: 'silicone_baumit' },
          { ins: 'eps_graphite_031', thick: 140, render: 'silicone_baumit' },
          { ins: 'eps_white_70', thick: 140, render: 'acrylic_basic' },
          { ins: 'eps_white_70', thick: 160, render: 'silicone_baumit' },
        ];

    const windowOpts: Array<{
      prof: BuildingConfig['windowProfile'];
      glaz: BuildingConfig['glazing'];
      shad: BuildingConfig['shading'];
    }> = [
      { prof: 'gealan_s8000', glaz: 'double_lowe', shad: 'alu_shutters' },
      { prof: 'rehau_synego', glaz: 'triple_lowe_44', shad: 'alu_shutters' },
      { prof: 'rehau_synego', glaz: 'triple_lowe_44', shad: 'none' },
      { prof: 'feal_termo85', glaz: 'triple_lowe_44', shad: 'alu_shutters' },
    ];

    const hvacOpts: BuildingConfig['hvacSystem'][] = ['heat_pump_daikin', 'heat_pump_pv'];

    for (const m of masonryOpts) {
      for (const f of facadeOpts) {
        for (const w of windowOpts) {
          for (const h of hvacOpts) {
            const canStrip =
              baseConfig.floors <= 2 &&
              !baseConfig.hasBasement &&
              baseConfig.terrainSlopeDeg <= 10 &&
              baseConfig.soilClass !== 'D';
            const next = clonePatch(baseConfig, {
              masonry: m,
              mortar: m.includes('profi') || m.startsWith('ytong') ? 'dryfix_thin' : 'cement_m5',
              facadeInsulation: f.ins,
              facadeInsulationThicknessMm: f.thick,
              facadeRender: f.render,
              windowProfile: w.prof,
              glazing: w.glaz,
              shading: w.shad,
              hvacSystem: h,
              foundationType: canStrip ? 'strip' : baseConfig.foundationType,
              concreteClass: baseConfig.floors <= 2 ? 'C25_30' : baseConfig.concreteClass,
              roofInsulation:
                baseConfig.roofShape === 'flat' ? 'bachl_pir' : 'knauf_glass_wool',
              roofInsulationThicknessMm: baseConfig.roofShape === 'flat' ? 140 : 200,
              floorScreed: 'eps_t_cement',
              interiorPlaster: 'lime_cement_vc40',
            });
            candidates.push({
              title: `${MASONRY_CATALOG[m].name.split('(')[0].trim()} + ${FACADE_INSULATIONS[f.ins].name.split(' ')[0]} ${f.thick}mm`,
              subtitle: `${WINDOW_PROFILES[w.prof].name} · ${HVAC_SYSTEMS[h].name}`,
              cfg: next,
            });
          }
        }
      }
    }
  } else if (goal === 'max_roi') {
    const baseMu = getDefaultMultiUnitConfig(baseConfig, zadarZone);
    const floorChoices = Array.from(
      new Set([
        baseConfig.floors,
        Math.min(6, baseConfig.floors + 1),
        Math.min(6, baseConfig.floors + 2),
      ]),
    );
    const unitChoices = baseMu.enabled
      ? Array.from(new Set([baseMu.unitsPerFloor, Math.min(5, baseMu.unitsPerFloor + 1), Math.max(2, baseMu.unitsPerFloor - 1)]))
      : [2, 3];

    const envelopeTiers: Array<{
      name: string;
      patch: (fl: number) => Partial<BuildingConfig>;
    }> = [
      {
        name: 'Lean nZEB (optimiziran trošak)',
        patch: (fl) => ({
          masonry: fl >= 5 ? 'ab_zid_200' : 'porotherm_25_profi',
          mortar: fl >= 5 ? 'cement_m5' : 'dryfix_thin',
          facadeInsulation: fl >= 4 ? 'rockwool_frontrock' : 'eps_graphite_031',
          facadeInsulationThicknessMm: 140,
          facadeRender: 'silicone_baumit',
          windowProfile: 'rehau_synego',
          glazing: 'triple_lowe_44',
          shading: 'alu_shutters',
          hvacSystem: 'heat_pump_daikin',
          floorScreed: 'eps_t_cement',
        }),
      },
      {
        name: 'Zadar Premium (viša prodajna vrijednost)',
        patch: (fl) => ({
          masonry: fl >= 4 ? 'ab_zid_250' : 'porotherm_30_profi',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 140,
          facadeRender: 'lotusan_sto',
          windowProfile: 'feal_termo85',
          glazing: 'triple_solar_control',
          shading: 'raffstore',
          hvacSystem: 'heat_pump_pv',
        }),
      },
    ];

    for (const fl of floorChoices) {
      for (const upf of unitChoices) {
        for (const tier of envelopeTiers) {
          for (const penthouse of [true, false]) {
            const totalU = fl * upf;
            const reqPm = Math.ceil(totalU * 1.5);
            const needGarage = fl >= 3 || reqPm > 8;
            const gSpaces = needGarage ? Math.max(baseMu.garageSpaces, Math.ceil(reqPm * 0.85)) : 0;
            const oSpaces = Math.max(2, reqPm - gSpaces);

            const next = clonePatch(baseConfig, {
              ...tier.patch(fl),
              floors: fl,
              roofShape: penthouse ? 'flat' : baseConfig.roofShape,
              roofStructure: penthouse ? 'rc_flat_220' : baseConfig.roofStructure,
              roofCovering: penthouse ? 'sika_flat_gravel' : baseConfig.roofCovering,
              hasBalcony: true,
              balconyRailing: 'glass',
              hasBasement: needGarage ? true : baseConfig.hasBasement,
              foundationType: fl >= 4 ? 'raft' : baseConfig.foundationType,
              concreteClass: fl >= 5 ? 'C35_45' : fl >= 3 ? 'C30_37' : baseConfig.concreteClass,
              raftThicknessMm: fl >= 5 ? 500 : fl >= 4 ? 450 : baseConfig.raftThicknessMm,
              multiUnit: {
                ...baseMu,
                enabled: true,
                unitsPerFloor: upf,
                hasElevator: fl >= 4 ? true : baseMu.hasElevator,
                hasUndergroundGarage: needGarage,
                garageSpaces: gSpaces,
                outdoorParkingSpaces: oSpaces,
                hasPenthouseTerrace: penthouse,
              },
            });

            candidates.push({
              title: `${fl} etaže · ${totalU} stanova (${tier.name.split(' ')[0]})`,
              subtitle: `${upf} st./et.${penthouse ? ' + Penthouse terasa' : ''}${needGarage ? ` · ${gSpaces} GPM` : ''}`,
              cfg: next,
            });
          }
        }
      }
    }
  } else if (goal === 'zadar_bura_seismic') {
    const combos: Array<{ title: string; subtitle: string; patch: Partial<BuildingConfig> }> = [
      {
        title: 'AB Seizmička tvrđava + Schüco Solar + Mediteran',
        subtitle: 'Maksimalna otpornost na potres (EC8 Dalmacija) i udare bure >45 m/s',
        patch: {
          seismicZone: 'dalmatia',
          climateZone: 'coastal',
          foundationType: 'raft',
          concreteClass: 'C30_37',
          raftThicknessMm: Math.max(350, baseConfig.raftThicknessMm),
          foundationRebarMesh: 'Q503',
          masonry: baseConfig.floors >= 4 ? 'ab_zid_250' : 'ab_zid_200',
          tieColumnRebar: '4x16',
          tieColumnSizeMm: 300,
          slabType: 'rc_monolithic',
          slabConcreteClass: 'C30_37',
          roofCovering: baseConfig.roofShape === 'flat' ? 'sika_flat_gravel' : 'tondach_mediteran',
          windowProfile: 'schuco_aws75',
          glazing: 'triple_solar_control',
          windowInstall: 'ral_tape',
          shading: 'raffstore',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 140,
          facadeRender: 'lotusan_sto',
        },
      },
      {
        title: 'Porotherm 30 Profi + Ojačani AB serklaži + Feal ALU',
        subtitle: 'Uravnotežena zadarska bura/potres specifikacija s nižim troškom od punog AB-a',
        patch: {
          seismicZone: 'dalmatia',
          climateZone: 'coastal',
          foundationType: baseConfig.floors >= 3 ? 'raft' : baseConfig.foundationType,
          concreteClass: 'C30_37',
          masonry: baseConfig.floors >= 5 ? 'ab_zid_250' : 'porotherm_30_profi',
          mortar: baseConfig.floors >= 5 ? 'cement_m5' : 'dryfix_thin',
          tieColumnRebar: '4x16',
          tieColumnSizeMm: 250,
          roofCovering: baseConfig.roofShape === 'flat' ? 'sika_flat_gravel' : 'tondach_mediteran',
          windowProfile: 'feal_termo85',
          glazing: 'triple_solar_control',
          windowInstall: 'ral_tape',
          shading: 'alu_shutters',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 140,
          facadeRender: 'silicate_rofix',
        },
      },
      {
        title: 'Akustični & Anti-Bura Paket (Rehau Geneo + 45 dB)',
        subtitle: 'Vrhunska zvučna izolacija uz jadransku magistralu i otpornost na olujni vjetar',
        patch: {
          seismicZone: 'dalmatia',
          climateZone: 'coastal',
          concreteClass: 'C30_37',
          masonry: baseConfig.floors >= 4 ? 'ab_zid_250' : 'porotherm_30_s',
          tieColumnRebar: '4x16',
          roofCovering: baseConfig.roofShape === 'flat' ? 'bauder_green_roof' : 'bramac_tegalit',
          windowProfile: 'rehau_geneo',
          glazing: 'triple_acoustic_45db',
          windowInstall: 'ral_tape',
          shading: 'raffstore',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 160,
          facadeRender: 'silicone_baumit',
        },
      },
    ];
    combos.forEach((c) => candidates.push({ title: c.title, subtitle: c.subtitle, cfg: clonePatch(baseConfig, c.patch) }));
  } else if (goal === 'ultra_nzeb') {
    const combos: Array<{ title: string; subtitle: string; patch: Partial<BuildingConfig> }> = [
      {
        title: 'Pasivna A+ (PV Solar + Rekuperacija + 20 cm izolacija)',
        subtitle: 'Najniži mogući računi za grijanje i hlađenje u Zadru (gotovo 0 €/god neto)',
        patch: {
          masonry: baseConfig.floors >= 5 ? 'ab_zid_250' : 'porotherm_30_profi',
          mortar: baseConfig.floors >= 5 ? 'cement_m5' : 'dryfix_thin',
          facadeInsulation: requiresFireA1 ? 'rockwool_frontrock' : 'eps_graphite_031',
          facadeInsulationThicknessMm: 200,
          facadeRender: 'lotusan_sto',
          roofInsulation: 'bachl_pir',
          roofInsulationThicknessMm: 220,
          foundationXpsThicknessMm: 160,
          windowProfile: 'schuco_aws90',
          glazing: 'triple_passive_48',
          windowInstall: 'ral_tape',
          shading: 'raffstore',
          hvacSystem: 'heat_pump_pv_hrv',
        },
      },
      {
        title: 'Ytong 400 + Grafitni EPS 16 cm + Dizalica & PV',
        subtitle: 'Minimalni toplinski mostovi i najbrži povrat energetske investicije',
        patch: {
          masonry: baseConfig.floors >= 4 ? 'ab_zid_200' : 'ytong_400',
          mortar: baseConfig.floors >= 4 ? 'cement_m5' : 'dryfix_thin',
          facadeInsulation: requiresFireA1 ? 'rockwool_frontrock' : 'eps_graphite_031',
          facadeInsulationThicknessMm: 160,
          roofInsulation: 'rockwool_roof',
          roofInsulationThicknessMm: 260,
          foundationXpsThicknessMm: 140,
          windowProfile: 'rehau_geneo',
          glazing: 'triple_passive_48',
          windowInstall: 'ral_tape',
          shading: 'raffstore',
          hvacSystem: 'heat_pump_pv',
        },
      },
      {
        title: 'Ekološka Pasivna (Kamena vuna 18 cm + Drvo-ALU Internorm)',
        subtitle: 'Paropropusni zdravi zidovi, A1 negoriva fasada i vrhunska zvučna izolacija',
        patch: {
          masonry: baseConfig.floors >= 4 ? 'ab_zid_200' : 'porotherm_38_izo',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 180,
          facadeRender: 'silicate_rofix',
          roofInsulation: 'steico_wood_fiber',
          roofInsulationThicknessMm: 260,
          windowProfile: 'internorm_wood_alu',
          glazing: 'triple_passive_48',
          windowInstall: 'ral_tape',
          shading: 'raffstore',
          hvacSystem: 'heat_pump_pv_hrv',
        },
      },
    ];
    combos.forEach((c) => candidates.push({ title: c.title, subtitle: c.subtitle, cfg: clonePatch(baseConfig, c.patch) }));
  } else {
    // fast_build
    const combos: Array<{ title: string; subtitle: string; patch: Partial<BuildingConfig> }> = [
      {
        title: 'Montažna drvena gradnja (Domprojekt / Marles — suha gradnja)',
        subtitle: 'Skraćuje Roh-bau za ~35% — završetak prije zadarske ljetne zabrane radova!',
        patch: {
          masonry: baseConfig.floors >= 3 ? 'clt_160' : 'timber_frame_210',
          slabType: 'clt_slab',
          facadeInsulation: requiresFireA1 ? 'rockwool_frontrock' : 'eps_graphite_031',
          facadeInsulationThicknessMm: 140,
          windowProfile: 'rehau_synego',
          glazing: 'triple_lowe_44',
          hvacSystem: 'heat_pump_daikin',
          interiorPlaster: 'gypsum_knauf_mp75',
        },
      },
      {
        title: 'CLT Masivna drvena konstrukcija (Binderholz / KLH)',
        subtitle: 'CNC predgotovljeni paneli — montaža cijele konstrukcije u 2–3 tjedna',
        patch: {
          masonry: 'clt_160',
          slabType: 'clt_slab',
          facadeInsulation: 'rockwool_frontrock',
          facadeInsulationThicknessMm: 140,
          windowProfile: 'feal_termo85',
          glazing: 'triple_lowe_44',
          hvacSystem: 'heat_pump_pv',
        },
      },
      {
        title: 'Brza opeka Porotherm 30 Profi Dryfix (bez mokrog morta)',
        subtitle: 'Klasična čvrsta opeka s 50% bržim zidanjem i trenutnim sušenjem',
        patch: {
          masonry: baseConfig.floors >= 5 ? 'ab_zid_200' : 'porotherm_30_profi',
          mortar: baseConfig.floors >= 5 ? 'cement_m5' : 'dryfix_thin',
          slabType: baseConfig.floors >= 4 ? 'rc_monolithic' : 'semi_prefab_porotherm',
          facadeInsulation: requiresFireA1 ? 'rockwool_frontrock' : 'eps_graphite_031',
          facadeInsulationThicknessMm: 140,
          windowProfile: 'rehau_synego',
          glazing: 'triple_lowe_44',
          hvacSystem: 'heat_pump_daikin',
        },
      },
    ];
    combos.forEach((c) => candidates.push({ title: c.title, subtitle: c.subtitle, cfg: clonePatch(baseConfig, c.patch) }));
  }

  // Evaluate every candidate with our REAL statics, physics, Zadar BOM & Investor engines!
  const evaluatedList: EvaluatedCandidate[] = [];
  const seenFingerprints = new Set<string>();

  candidates.forEach((cand, idx) => {
    const diffs = describeDiffs(baseConfig, cand.cfg);
    if (diffs.length === 0) return;

    const ev = evalFull(cand.cfg);
    // Reject structurally unsafe candidates (Eurocode error)
    if (ev.structural.overallStatus === 'error') return;

    // Enforce nZEB pass for cost-cut & passive goals
    if ((goal === 'cut_cost_nzeb' || goal === 'ultra_nzeb') && !ev.physics.nzebPass) return;

    const costDeltaEur = ev.bom.grandTotalEur - baseline.bom.grandTotalEur;
    const costDeltaPct = Number(
      ((costDeltaEur / Math.max(1, baseline.bom.grandTotalEur)) * 100).toFixed(1),
    );
    const roiDeltaPct = Number((ev.investor.roiPct - baseline.investor.roiPct).toFixed(1));
    const netProfitDeltaEur = ev.investor.netProfitEur - baseline.investor.netProfitEur;
    const annualEnergyDeltaEur =
      ev.physics.annualHeatingCostEur - baseline.physics.annualHeatingCostEur;
    const durationDeltaMonths = ev.durationMonths - baseline.durationMonths;

    // Score by chosen objective
    let score = 0;
    let meetsGoalTarget = false;

    if (goal === 'cut_cost_nzeb') {
      const energyClassBonus = ev.physics.energyClass === 'A+' ? 12 : ev.physics.energyClass === 'A' ? 6 : 0;
      score = -costDeltaPct * 4 + energyClassBonus - Math.max(0, annualEnergyDeltaEur) * 0.02;
      meetsGoalTarget = -costDeltaPct >= targetCostCutPct * 0.75 && ev.physics.nzebPass;
    } else if (goal === 'max_roi') {
      const parkingBonus = ev.investor.parkingCompliant ? 15 : -25;
      score = ev.investor.roiPct * 3.5 + ev.investor.netProfitEur / 40000 + parkingBonus;
      meetsGoalTarget = ev.investor.roiPct >= targetRoiPct;
    } else if (goal === 'zadar_bura_seismic') {
      const warnPenalty = ev.structural.checks.filter((c) => c.status === 'warning').length * 15;
      const seismicRatio =
        ev.structural.seismicShearCapacityKn / Math.max(1, ev.structural.seismicBaseShearKn);
      score =
        seismicRatio * 35 +
        ev.physics.facadeRwDb * 1.6 -
        warnPenalty -
        Math.max(0, costDeltaPct) * 0.6;
      meetsGoalTarget = ev.structural.overallStatus === 'pass';
    } else if (goal === 'ultra_nzeb') {
      score =
        -ev.physics.annualHeatingCostEur * 0.15 -
        ev.physics.ePrimKwhM2a * 1.4 -
        ev.physics.uWall * 80 +
        (ev.physics.energyClass === 'A+' ? 35 : 0);
      meetsGoalTarget = ev.physics.energyClass === 'A+' && ev.physics.nzebPass;
    } else {
      // fast_build
      score = -durationDeltaMonths * 28 - costDeltaPct * 1.5 + (ev.physics.nzebPass ? 10 : -15);
      meetsGoalTarget = durationDeltaMonths < 0 && ev.physics.nzebPass;
    }

    const fingerprint = `${cand.cfg.masonry}|${cand.cfg.facadeInsulation}|${cand.cfg.floors}|${cand.cfg.windowProfile}|${cand.cfg.hvacSystem}|${cand.cfg.multiUnit?.unitsPerFloor ?? 0}`;
    if (seenFingerprints.has(fingerprint)) return;
    seenFingerprints.add(fingerprint);

    evaluatedList.push({
      id: `opt-${goal}-${idx}`,
      title: cand.title,
      subtitle: cand.subtitle,
      config: cand.cfg,
      structural: ev.structural,
      physics: ev.physics,
      bom: ev.bom,
      investor: ev.investor,
      durationMonths: ev.durationMonths,
      score,
      diffs,
      costDeltaEur,
      costDeltaPct,
      roiDeltaPct,
      netProfitDeltaEur,
      annualEnergyDeltaEur,
      durationDeltaMonths,
      meetsGoalTarget,
    });
  });

  evaluatedList.sort((a, b) => b.score - a.score);

  // Pick top 3 genuinely distinct proposals (avoid 3 near-identical variants!)
  const topProposals: EvaluatedCandidate[] = [];
  for (const item of evaluatedList) {
    if (topProposals.length === 0) {
      topProposals.push(item);
      continue;
    }
    const tooSimilar = topProposals.some(
      (p) =>
        p.config.masonry === item.config.masonry &&
        p.config.floors === item.config.floors &&
        p.config.facadeInsulation === item.config.facadeInsulation &&
        Math.abs(p.bom.grandTotalEur - item.bom.grandTotalEur) < 3500,
    );
    if (!tooSimilar) {
      topProposals.push(item);
    }
    if (topProposals.length >= 3) break;
  }

  return {
    goal,
    baseline,
    testedCount: candidates.length,
    validCount: evaluatedList.length,
    proposals: topProposals,
  };
}
