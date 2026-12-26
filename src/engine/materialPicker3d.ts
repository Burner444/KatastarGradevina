import {
  CONCRETE_CLASSES,
  FACADE_INSULATIONS,
  FOUNDATION_TYPES,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_COVERINGS,
  SLAB_TYPES,
  WATERPROOFINGS,
  WINDOW_PROFILES,
} from '../data/materials';
import { computeConfigPriceDeltaEur, formatPriceDeltaEur } from './partPriceDelta';
import { evaluateStructure } from './structural';
import type { BuildingConfig, PickablePartId, StructuralReport } from '../types/building';

export interface QuickMaterialSwatch {
  id: string;
  label: string;
  spec: string;
  swatchHex: string;
  selected: boolean;
  priceDeltaEur: number;
  priceDeltaLabel: string;
  patch: Partial<BuildingConfig>;
}

export interface QuickMaterialPalette {
  heading: string;
  phaseLabel: string;
  swatches: QuickMaterialSwatch[];
}

function buildSwatches(
  config: BuildingConfig,
  structural: StructuralReport,
  items: Array<{
    id: string;
    label: string;
    spec: string;
    swatchHex: string;
    selected: boolean;
    patch: Partial<BuildingConfig>;
  }>,
): QuickMaterialSwatch[] {
  return items.map((item) => {
    const delta = item.selected ? 0 : computeConfigPriceDeltaEur(config, structural, item.patch);
    return {
      ...item,
      priceDeltaEur: delta,
      priceDeltaLabel: item.selected ? 'Aktivno' : formatPriceDeltaEur(delta),
    };
  });
}

/**
 * Produces a curated tactile 3D Material Picker palette with live Zadar BOM price deltas
 * for whichever structural/architectural layer the user clicked directly in the 3D scene.
 */
export function getQuickMaterialPaletteForPart(
  config: BuildingConfig,
  part: PickablePartId,
  baseStructural?: StructuralReport,
): QuickMaterialPalette | null {
  const structural = baseStructural ?? evaluateStructure(config);
  if (part === 'foundation') {
    const fTypes = Object.values(FOUNDATION_TYPES);
    const concretes = (['C25_30', 'C30_37', 'C35_45'] as const)
      .map((id) => CONCRETE_CLASSES[id])
      .filter(Boolean);
    return {
      heading: 'Brza paleta temelja i betona',
      phaseLabel: 'F1 · Temelji & B500B',
      swatches: buildSwatches(config, structural, [
        ...fTypes.map((f) => ({
          id: `ft-${f.id}`,
          label: f.name.split(' (')[0],
          spec: f.id === 'raft' ? 'Najbolje za potres EC8' : f.id === 'strip' ? 'Klasično na kršu' : 'Duboko temeljenje',
          swatchHex: f.id === 'raft' ? '#7b8087' : f.id === 'strip' ? '#95999f' : '#5f6670',
          selected: config.foundationType === f.id,
          patch: { foundationType: f.id },
        })),
        ...concretes.map((cc) => ({
          id: `cc-${cc.id}`,
          label: `Beton ${cc.name.split(' ')[0]}`,
          spec: `f_ck ${cc.fckMpa} MPa · ${cc.priceEurM3} €/m³`,
          swatchHex: cc.fckMpa >= 35 ? '#525861' : cc.fckMpa >= 30 ? '#6f757e' : '#8d929a',
          selected: config.concreteClass === cc.id,
          patch: { concreteClass: cc.id },
        })),
      ]),
    };
  }

  if (part === 'waterproofing') {
    const wps = Object.values(WATERPROOFINGS);
    return {
      heading: 'Brza paleta hidroizolacije & XPS-a',
      phaseLabel: 'F2 · Hidro & XPS',
      swatches: buildSwatches(config, structural, [
        ...wps.map((w) => ({
          id: `wp-${w.id}`,
          label: w.name.split(' (')[0],
          spec: `sd ${w.sdM} m · ${w.priceEurM2} €/m²`,
          swatchHex: w.id === 'sika_fpo' ? '#0ea5e9' : w.id === 'white_tank' ? '#94a3b8' : '#262626',
          selected: config.waterproofing === w.id,
          patch: { waterproofing: w.id },
        })),
        ...[80, 140].map((mm) => ({
          id: `xps-${mm}`,
          label: `XPS ${mm} mm`,
          spec: mm >= 140 ? 'Pasivni / nZEB+' : 'Standard Zadar',
          swatchHex: '#38bdf8',
          selected: config.foundationXpsThicknessMm === mm,
          patch: { foundationXpsThicknessMm: mm },
        })),
      ]),
    };
  }

  if (part === 'wall') {
    const ids = [
      'porotherm_25_profi',
      'porotherm_30_profi',
      'ytong_300',
      'nexe_30',
      'ab_zid_200',
      'clt_160',
    ] as const;
    return {
      heading: 'Brza paleta nosivih zidova (3D tekstura uživo)',
      phaseLabel: 'F3 · Zidanje & Serklaži',
      swatches: buildSwatches(
        config,
        structural,
        ids
          .map((id) => MASONRY_CATALOG[id])
          .filter(Boolean)
          .map((m) => ({
            id: m.id,
            label: m.name.replace('Wienerberger ', '').replace(' (suha gradnja)', ''),
            spec: `${m.thicknessMm} mm · λ=${m.lambda} · ${m.priceEurM2} €/m²`,
            swatchHex: m.colorHex,
            selected: config.masonry === m.id,
            patch: { masonry: m.id },
          })),
      ),
    };
  }

  if (part === 'slab') {
    return {
      heading: 'Brza paleta međukatnih ploča',
      phaseLabel: 'F4 · Ploče & Stropovi',
      swatches: buildSwatches(
        config,
        structural,
        Object.values(SLAB_TYPES).map((s) => ({
          id: s.id,
          label: s.name.split(' (')[0],
          spec: `Rw ${s.rwDbBase} dB · ${s.priceEurM2Base} €/m²`,
          swatchHex: s.id === 'clt_slab' ? '#c89e68' : s.id === 'semi_prefab_porotherm' ? '#b85c3a' : '#8b9097',
          selected: config.slabType === s.id,
          patch: { slabType: s.id },
        })),
      ),
    };
  }

  if (part === 'roof') {
    return {
      heading: 'Brza paleta krovnog pokrova',
      phaseLabel: 'F5 · Krov & Pokrov',
      swatches: buildSwatches(
        config,
        structural,
        Object.values(ROOF_COVERINGS).map((rc) => ({
          id: rc.id,
          label: rc.name.split(' (')[0],
          spec: `${rc.weightKgM2} kg/m² · ${rc.priceEurM2} €/m²`,
          swatchHex: rc.colorHex,
          selected: config.roofCovering === rc.id,
          patch: { roofCovering: rc.id },
        })),
      ),
    };
  }

  if (part === 'window') {
    const ids = [
      'gealan_s8000',
      'rehau_synego',
      'salamander_bluevo92',
      'feal_termo85',
      'schuco_aws75',
      'internorm_wood_alu',
    ] as const;
    return {
      heading: 'Brza paleta profila stolarije (PVC / ALU / Drvo-ALU)',
      phaseLabel: 'F6 · Stolarija & Stakla',
      swatches: buildSwatches(
        config,
        structural,
        ids
          .map((id) => WINDOW_PROFILES[id])
          .filter(Boolean)
          .map((wp) => ({
            id: wp.id,
            label: wp.name.split(' (')[0],
            spec: `${wp.material} · Uf=${wp.uf}`,
            swatchHex:
              wp.material === 'ALU'
                ? '#2f3540'
                : wp.material === 'Drvo-ALU' || wp.material === 'Drvo'
                  ? '#8c5a32'
                  : '#e5e7eb',
            selected: config.windowProfile === wp.id,
            patch: { windowProfile: wp.id },
          })),
      ),
    };
  }

  if (part === 'facade') {
    const insIds = [
      'eps_white_70',
      'eps_graphite_031',
      'rockwool_frontrock',
      'ventilated_hpl',
    ] as const;
    return {
      heading: 'Brza paleta ETICS fasade i kamena',
      phaseLabel: 'F7 · Fasada & Stil',
      swatches: buildSwatches(config, structural, [
        ...insIds
          .map((id) => FACADE_INSULATIONS[id])
          .filter(Boolean)
          .map((fi) => ({
            id: fi.id,
            label: fi.name.split(' (')[0],
            spec: `λ=${fi.lambda} · klasa ${fi.fireClass}`,
            swatchHex:
              fi.id === 'eps_graphite_031'
                ? '#525866'
                : fi.id === 'rockwool_frontrock'
                  ? '#c4a45a'
                  : fi.id === 'ventilated_hpl'
                    ? '#8e8477'
                    : '#f1f3f5',
            selected: config.facadeInsulation === fi.id,
            patch: { facadeInsulation: fi.id },
          })),
        {
          id: 'stone-accent-toggle',
          label: config.hasStoneFacadeAccent ? 'Ukloni Benkovački kamen' : '+ Benkovački kamen',
          spec: 'Dalmatinski kameni akcent',
          swatchHex: '#d5c9b6',
          selected: Boolean(config.hasStoneFacadeAccent),
          patch: { hasStoneFacadeAccent: !config.hasStoneFacadeAccent },
        },
      ]),
    };
  }

  if (part === 'hvac') {
    return {
      heading: 'Brza paleta grijanja, hlađenja i OIE',
      phaseLabel: 'F8 · HVAC & OIE',
      swatches: buildSwatches(
        config,
        structural,
        Object.values(HVAC_SYSTEMS).map((hv) => ({
          id: hv.id,
          label: hv.name.split(' (')[0],
          spec: `SCOP ${hv.scop} · OIE ${hv.renewableSharePct}%`,
          swatchHex: hv.hasSolarPv ? '#16a34a' : hv.renewableSharePct >= 30 ? '#0284c7' : '#d97706',
          selected: config.hvacSystem === hv.id,
          patch: { hvacSystem: hv.id },
        })),
      ),
    };
  }

  return null;
}
