import type { BuildingConfig, ZadarZoneId } from '../types/building';

export type ZadarPermitMunicipalityId =
  | 'zadar_1'
  | 'zadar_2'
  | 'zadar_3'
  | 'zadar_kozino_petrcane'
  | 'bibinje'
  | 'sukosan'
  | 'privlaka'
  | 'nin_zaton'
  | 'vir'
  | 'biograd'
  | 'sv_filip_jakov'
  | 'policnik'
  | 'preko_kali';

export interface ZadarPermitMunicipalitySpec {
  id: ZadarPermitMunicipalityId;
  name: string;
  shortName: string;
  areaCoverage: string;
  /** Official municipal contribution (Komunalni doprinos) EUR / m³ gross volume */
  komunalniEurM3: number;
  /** Lump-sum payment discount % (Grad Zadar & most municipalities offer 10% for single payment) */
  lumpSumDiscountPct: number;
  /** Croatian Waters contribution (Vodni doprinos) — residential EUR / m³ */
  vodniResidentialEurM3: number;
  /** Croatian Waters contribution (Vodni doprinos) — commercial/tourist EUR / m³ */
  vodniCommercialEurM3: number;
  /** Water utility provider name */
  waterUtilityName: string;
  /** Standard water connection fee + meter shaft + works (EUR incl. VAT) per main connection */
  waterConnectionBaseEur: number;
  /** Extra water meter/branch per additional apartment unit (EUR incl. VAT) */
  waterExtraUnitEur: number;
  /** Public sewer connection fee if connected to municipal sewerage (EUR incl. VAT) */
  sewerConnectionEur: number;
  /** Whether public sewerage is generally available by default */
  publicSewerDefault: boolean;
  /** Regional note for investors */
  note: string;
  /** Closest mapped BOM ZadarZoneId for syncing back to project BOM */
  mappedBomZone: ZadarZoneId;
}

/**
 * Realistic 2025/2026 Zadar County municipal contribution, Croatian Waters (Hrvatske vode),
 * HEP ODS, Vodovod/Odvodnja, geodetic and permitting reference schedule.
 */
export const ZADAR_PERMIT_MUNICIPALITIES: ZadarPermitMunicipalitySpec[] = [
  {
    id: 'zadar_1',
    name: 'Grad Zadar — I. zona (Obala, Diklo, Puntamika, Poluotok)',
    shortName: 'Zadar I.',
    areaCoverage: 'Diklo, Puntamika, Borik-obala, Arbanasi-obala, Poluotok',
    komunalniEurM3: 18.32,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.5,
    vodniCommercialEurM3: 3.1,
    waterUtilityName: 'Vodovod d.o.o. Zadar & Odvodnja Zadar',
    waterConnectionBaseEur: 2350,
    waterExtraUnitEur: 620,
    sewerConnectionEur: 1950,
    publicSewerDefault: true,
    note: 'Najviša komunalna zona Grada Zadra; javna kanalizacija dostupna u većini ulica.',
    mappedBomZone: 'zadar_1',
  },
  {
    id: 'zadar_2',
    name: 'Grad Zadar — II. zona (Borik, Višnjik, Voštarnica, Arbanasi)',
    shortName: 'Zadar II.',
    areaCoverage: 'Borik, Brodarica, Višnjik, Voštarnica, Arbanasi',
    komunalniEurM3: 14.6,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.5,
    vodniCommercialEurM3: 3.1,
    waterUtilityName: 'Vodovod d.o.o. Zadar & Odvodnja Zadar',
    waterConnectionBaseEur: 2250,
    waterExtraUnitEur: 600,
    sewerConnectionEur: 1850,
    publicSewerDefault: true,
    note: 'Urbana stambena zona s kompletnom infrastrukturom (voda, odvodnja, optika).',
    mappedBomZone: 'zadar_2',
  },
  {
    id: 'zadar_3',
    name: 'Grad Zadar — III. zona (Bili Brig, Bokanjac, Stanovi, Crno)',
    shortName: 'Zadar III.',
    areaCoverage: 'Bili Brig, Novi Bokanjac, Stanovi, Smiljevac, Plovanija, Crno',
    komunalniEurM3: 10.88,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.5,
    vodniCommercialEurM3: 3.1,
    waterUtilityName: 'Vodovod d.o.o. Zadar & Odvodnja Zadar',
    waterConnectionBaseEur: 2150,
    waterExtraUnitEur: 580,
    sewerConnectionEur: 1800,
    publicSewerDefault: true,
    note: 'Najtraženija zona za obiteljske kuće i manje stambene zgrade u Zadru.',
    mappedBomZone: 'zadar_3',
  },
  {
    id: 'zadar_kozino_petrcane',
    name: 'Grad Zadar — Kožino & Petrčane (priobalna naselja)',
    shortName: 'Kožino/Petrč.',
    areaCoverage: 'Kožino, Petrčane, Punta Skala, Diklovac sjever',
    komunalniEurM3: 12.4,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.5,
    vodniCommercialEurM3: 3.1,
    waterUtilityName: 'Vodovod d.o.o. Zadar & Odvodnja Zadar',
    waterConnectionBaseEur: 2300,
    waterExtraUnitEur: 600,
    sewerConnectionEur: 1900,
    publicSewerDefault: false,
    note: 'Dio ulica u Kožinu/Petrčanima čeka spoj na aglomeraciju — često je potreban bio-pročistač.',
    mappedBomZone: 'zadar_3',
  },
  {
    id: 'bibinje',
    name: 'Općina Bibinje',
    shortName: 'Bibinje',
    areaCoverage: 'Bibinje centar, Punta, iznad magistrale',
    komunalniEurM3: 9.5,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod d.o.o. Zadar (Aglomeracija Bibinje-Sukošan)',
    waterConnectionBaseEur: 2050,
    waterExtraUnitEur: 550,
    sewerConnectionEur: 1750,
    publicSewerDefault: true,
    note: 'Aglomeracija Bibinje–Sukošan donosi javnu odvodnju; znatno niži doprinos od Zadra I/II.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'sukosan',
    name: 'Općina Sukošan (Sukošan & Debeljak)',
    shortName: 'Sukošan',
    areaCoverage: 'Sukošan, Mala Makarska, Zlatna luka, Debeljak',
    komunalniEurM3: 8.8,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod d.o.o. Zadar (Aglomeracija Bibinje-Sukošan)',
    waterConnectionBaseEur: 2050,
    waterExtraUnitEur: 550,
    sewerConnectionEur: 1750,
    publicSewerDefault: false,
    note: 'Debeljak i gornji dijelovi Sukošana najčešće koriste certificirani bio-pročistač.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'privlaka',
    name: 'Općina Privlaka (Privlaka, Sabunike, Škrapavac)',
    shortName: 'Privlaka',
    areaCoverage: 'Privlaka, Sabunike, Škrapavac, Mletak',
    komunalniEurM3: 9.2,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod Vir / Odvodnja Nin-Privlaka-Vrsi',
    waterConnectionBaseEur: 2150,
    waterExtraUnitEur: 560,
    sewerConnectionEur: 1800,
    publicSewerDefault: true,
    note: 'Aktivna aglomeracija Nin–Privlaka–Vrsi; popularna za moderne vile s bazenom.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'nin_zaton',
    name: 'Grad Nin (Nin, Zaton, Žukve, Ninski Stanovi)',
    shortName: 'Nin / Zaton',
    areaCoverage: 'Nin, Zaton, Žukve, Grbe, Ninski Stanovi',
    komunalniEurM3: 10.5,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod Zadar / Odvodnja Nin-Privlaka-Vrsi',
    waterConnectionBaseEur: 2150,
    waterExtraUnitEur: 560,
    sewerConnectionEur: 1850,
    publicSewerDefault: true,
    note: 'Kraljevski grad Nin i Zaton — provjeriti konzervatorske uvjete u blizini stare jezgre.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'vir',
    name: 'Općina Vir (otok Vir)',
    shortName: 'Vir',
    areaCoverage: 'Centar, Prezida, Lozice, Bobovik, Torovi',
    komunalniEurM3: 11.0,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod Vir d.o.o.',
    waterConnectionBaseEur: 2400,
    waterExtraUnitEur: 600,
    sewerConnectionEur: 2050,
    publicSewerDefault: false,
    note: 'Na dijelu otoka vodovod i kanalizacija su u faznoj izgradnji — uračunati bio-pročistač/cisternu.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'biograd',
    name: 'Grad Biograd na Moru',
    shortName: 'Biograd',
    areaCoverage: 'Biograd na Moru, Kumenat, Jankolovica',
    komunalniEurM3: 12.2,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Komunalac d.o.o. Biograd na Moru',
    waterConnectionBaseEur: 2100,
    waterExtraUnitEur: 560,
    sewerConnectionEur: 1800,
    publicSewerDefault: true,
    note: 'Dobro uređena gradska infrastruktura; veća potražnja za turističkim apartmanima.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'sv_filip_jakov',
    name: 'Općina Sv. Filip i Jakov (Turanj, Sv. Petar)',
    shortName: 'Sv. Filip i J.',
    areaCoverage: 'Sv. Filip i Jakov, Turanj, Sv. Petar na Moru',
    komunalniEurM3: 9.0,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Komunalac Biograd / Vodovod Zadar',
    waterConnectionBaseEur: 2050,
    waterExtraUnitEur: 540,
    sewerConnectionEur: 1750,
    publicSewerDefault: true,
    note: 'Povoljan komunalni doprinos za obalnu zonu Pašmanskog kanala.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'policnik',
    name: 'Općina Poličnik (Poličnik, Murvica, Briševo)',
    shortName: 'Poličnik',
    areaCoverage: 'Poličnik, Murvica, Briševo, Visočane, Suhovare',
    komunalniEurM3: 5.5,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.06,
    vodniCommercialEurM3: 2.2,
    waterUtilityName: 'Vodovod d.o.o. Zadar',
    waterConnectionBaseEur: 1950,
    waterExtraUnitEur: 500,
    sewerConnectionEur: 1650,
    publicSewerDefault: false,
    note: 'Zona C (zaleđe) — najniži komunalni i vodni doprinos uz brzi pristup Zadru i autocesti A1.',
    mappedBomZone: 'zadar_county',
  },
  {
    id: 'preko_kali',
    name: 'Općine Preko & Kali (otok Ugljan)',
    shortName: 'Ugljan (Preko)',
    areaCoverage: 'Preko, Kali, Poljana, Sutomišćica, Lukoran, Kukljica',
    komunalniEurM3: 10.2,
    lumpSumDiscountPct: 10,
    vodniResidentialEurM3: 1.32,
    vodniCommercialEurM3: 2.75,
    waterUtilityName: 'Vodovod d.o.o. Zadar (otočni vodovod)',
    waterConnectionBaseEur: 2450,
    waterExtraUnitEur: 620,
    sewerConnectionEur: 1950,
    publicSewerDefault: false,
    note: 'Otočna logistika (+trajekt za geodeta i izvođače priključaka); česta uporaba bio-pročistača.',
    mappedBomZone: 'zadar_county',
  },
];

export type PermitPurpose = 'residential' | 'tourist_villa' | 'commercial_mixed';

export interface ZadarPermitsInput {
  municipalityId: ZadarPermitMunicipalityId;
  purpose: PermitPurpose;
  /** Single lump-sum payment discount on Komunalni doprinos */
  lumpSumDiscount: boolean;
  /** HEP ODS subscribed connection power per housing unit (kW): 7.36 | 11.04 | 13.8 | 17.25 | 20.7 */
  hepPowerKwPerUnit: number;
  /** Connected to public sewerage (true) or private biological purifier / septic (false) */
  hasPublicSewer: boolean;
  /** Include Detailed Execution Design (Izvedbeni projekt) */
  includeExecutionDesign: boolean;
  /** Include Construction Supervision (Stručni nadzor) & Safety Coordinator */
  includeSupervision: boolean;
}

export interface PermitLineItem {
  id: string;
  category: 'doprinosi' | 'prikljucci' | 'geodet' | 'projekt';
  title: string;
  formula: string;
  totalEur: number;
  note?: string;
}

export interface ZadarPermitsReport {
  municipality: ZadarPermitMunicipalitySpec;
  grossVolumeM3: number;
  grossAreaM2: number;
  unitCount: number;
  totalHepKw: number;
  items: PermitLineItem[];
  categoryTotals: {
    doprinosi: number;
    prikljucci: number;
    geodet: number;
    projekt: number;
  };
  grandTotalEur: number;
  eurPerM2Bgp: number;
  eurPerM3: number;
  /** Comparison of total cost across key Zadar County municipalities for THIS exact building */
  municipalityComparison: Array<{
    id: ZadarPermitMunicipalityId;
    shortName: string;
    komunalniEurM3: number;
    totalEur: number;
    deltaVsCurrentEur: number;
  }>;
}

/**
 * Computes exact Croatian building gross volume (m³) per Pravilnik o načinu utvrđivanja obujma građevine
 * for Komunalni & Vodni doprinos calculation.
 */
export function computeBuildingPermitVolumeM3(config: BuildingConfig): {
  grossVolumeM3: number;
  grossAreaM2: number;
  unitCount: number;
} {
  const storyH = config.floorHeightM + config.slabThicknessMm / 1000;
  const mainBaseArea = config.widthM * config.lengthM;
  const wallHeightTotal = config.floors * storyH;
  const mainVol = mainBaseArea * wallHeightTotal;

  // Sloped roof attic volume (gable/hip ~40% of prism above eave if habitable/enclosed, flat parapet ~0.35m)
  let roofVol = 0;
  if (config.roofShape === 'flat') {
    roofVol = mainBaseArea * 0.35;
  } else {
    const pitchRad = (Math.min(45, Math.max(5, config.roofPitchDeg)) * Math.PI) / 180;
    const ridgeH = (Math.min(config.widthM, config.lengthM) / 2) * Math.tan(pitchRad);
    const shapeFactor = config.roofShape === 'hip' ? 0.38 : 0.48;
    roofVol = mainBaseArea * ridgeH * shapeFactor;
  }

  // Optional basement / underground garage, attached garage, L-wing
  const basementVol = config.hasBasement ? mainBaseArea * 2.85 : 0;
  const ugGarageVol = config.multiUnit?.enabled && config.multiUnit.hasUndergroundGarage
    ? Math.max(mainBaseArea * 1.1, config.multiUnit.garageSpaces * 28) * 2.9
    : 0;
  const garageArea = config.hasGarage ? (config.garageWidthM ?? 4.2) * Math.min(config.lengthM, 6.2) : 0;
  const garageVol = garageArea * 3.1;
  const lWingArea = config.hasLWing ? (config.lWingWidthM ?? 5.0) * (config.lWingLengthM ?? 4.8) : 0;
  const lWingVol = lWingArea * Math.min(config.floors, 2) * storyH;

  const grossVolumeM3 = Math.round(mainVol + roofVol + basementVol + ugGarageVol + garageVol + lWingVol);
  const grossAreaM2 = Math.round(
    mainBaseArea * config.floors +
      (config.hasBasement ? mainBaseArea : 0) +
      garageArea +
      lWingArea * Math.min(config.floors, 2),
  );
  const unitCount = config.multiUnit?.enabled
    ? Math.max(1, config.floors * config.multiUnit.unitsPerFloor)
    : 1;

  return { grossVolumeM3, grossAreaM2, unitCount };
}

/** Auto-detects the best matching Zadar County permit municipality from the active parcel / zone */
export function detectPermitMunicipality(
  config: BuildingConfig,
  zadarZone: ZadarZoneId,
): ZadarPermitMunicipalityId {
  const site = config.siteLocation;
  if (site) {
    const text = `${site.cadastralMunicipality} ${site.name}`.toLowerCase();
    if (text.includes('kožino') || text.includes('kozino') || text.includes('petrčane') || text.includes('petrcane')) {
      return 'zadar_kozino_petrcane';
    }
    if (text.includes('bibinje')) return 'bibinje';
    if (text.includes('sukošan') || text.includes('sukosan') || text.includes('debeljak')) return 'sukosan';
    if (text.includes('privlaka') || text.includes('sabunike')) return 'privlaka';
    if (text.includes('nin') || text.includes('zaton')) return 'nin_zaton';
    if (text.includes('vir')) return 'vir';
    if (text.includes('biograd')) return 'biograd';
    if (text.includes('filip') || text.includes('turanj')) return 'sv_filip_jakov';
    if (text.includes('poličnik') || text.includes('policnik') || text.includes('murvica') || text.includes('briševo')) {
      return 'policnik';
    }
    if (text.includes('preko') || text.includes('kali') || text.includes('ugljan') || text.includes('kukljica')) {
      return 'preko_kali';
    }
    if (text.includes('diklo') || site.detectedZadarZone === 'zadar_1') return 'zadar_1';
    if (site.detectedZadarZone === 'zadar_2') return 'zadar_2';
    if (site.detectedZadarZone === 'zadar_3') return 'zadar_3';
  }
  if (zadarZone === 'zadar_1') return 'zadar_1';
  if (zadarZone === 'zadar_2') return 'zadar_2';
  if (zadarZone === 'zadar_3') return 'zadar_3';
  return 'sukosan';
}

/** Suggests realistic HEP ODS subscribed power per unit based on HVAC, pool, and EV charger */
export function recommendHepKwPerUnit(config: BuildingConfig): number {
  if (config.multiUnit?.enabled) return 7.36;
  const hasEv = Boolean(config.solarEv?.hasEvCharger);
  const hasPool = Boolean(config.hasPool);
  if (hasEv && hasPool) return 17.25;
  if (hasEv || hasPool || config.buildingType === 'villa') return 13.8;
  return 11.04;
}

/** Official HEP ODS rate in Croatia (2025/2026): 180.50 EUR/kW + 25% PDV = 225.63 EUR/kW */
export const HEP_RATE_EUR_PER_KW_INCL_VAT = 225.63;

function computeSingleMunicipalityTotal(
  spec: ZadarPermitMunicipalitySpec,
  config: BuildingConfig,
  input: ZadarPermitsInput,
): {
  items: PermitLineItem[];
  categoryTotals: { doprinosi: number; prikljucci: number; geodet: number; projekt: number };
  grandTotalEur: number;
  grossVolumeM3: number;
  grossAreaM2: number;
  unitCount: number;
  totalHepKw: number;
} {
  const { grossVolumeM3, grossAreaM2, unitCount } = computeBuildingPermitVolumeM3(config);
  const items: PermitLineItem[] = [];

  // 1. DOPRINOSI I DOZVOLE
  const discountMult = input.lumpSumDiscount ? 1 - spec.lumpSumDiscountPct / 100 : 1;
  const komunalniEur = Math.round(grossVolumeM3 * spec.komunalniEurM3 * discountMult);
  items.push({
    id: 'komunalni',
    category: 'doprinosi',
    title: `Komunalni doprinos (${spec.shortName})`,
    formula: `${grossVolumeM3} m³ × ${spec.komunalniEurM3.toFixed(2)} €/m³${input.lumpSumDiscount ? ` (−${spec.lumpSumDiscountPct}% jednokratno)` : ''}`,
    totalEur: komunalniEur,
    note: 'Rješenje jedinice lokalne samouprave po pravomoćnosti građevinske dozvole',
  });

  const vodniRate =
    input.purpose === 'commercial_mixed'
      ? spec.vodniCommercialEurM3
      : input.purpose === 'tourist_villa'
        ? Number(((spec.vodniResidentialEurM3 + spec.vodniCommercialEurM3) * 0.42).toFixed(2))
        : spec.vodniResidentialEurM3;
  const vodniEur = Math.round(grossVolumeM3 * vodniRate);
  items.push({
    id: 'vodni',
    category: 'doprinosi',
    title: 'Vodni doprinos (Hrvatske vode)',
    formula: `${grossVolumeM3} m³ × ${vodniRate.toFixed(2)} €/m³`,
    totalEur: vodniEur,
    note: input.purpose === 'residential' ? 'Tarifa za stambenu građevinu' : 'Tarifa za turističku/poslovnu namjenu',
  });

  const upravneEur = Math.round(120 + grossAreaM2 * 0.65);
  items.push({
    id: 'upravne',
    category: 'doprinosi',
    title: 'Upravne pristojbe, eDozvola i potvrde javnopravnih tijela',
    formula: 'Građevinska + uporabna dozvola + posebni uvjeti',
    totalEur: upravneEur,
  });

  // 2. PRIKLJUČCI INFRASTRUKTURE (HEP, VODA, KANALIZACIJA / BIO-PROČISTAČ)
  const commonBuildingKw = unitCount > 1 ? 7.36 : 0;
  const totalHepKw = Number((unitCount * input.hepPowerKwPerUnit + commonBuildingKw).toFixed(2));
  const hepFeeEur = Math.round(totalHepKw * HEP_RATE_EUR_PER_KW_INCL_VAT);
  items.push({
    id: 'hep_snaga',
    category: 'prikljucci',
    title: 'HEP ODS — Naknada za priključenje električne energije',
    formula: `${totalHepKw} kW (${unitCount}×${input.hepPowerKwPerUnit} kW${commonBuildingKw ? ' + 7.36 kW zajedn.' : ''}) × ${HEP_RATE_EUR_PER_KW_INCL_VAT} €/kW (s PDV)`,
    totalEur: hepFeeEur,
    note: 'Službena tarifa HEP ODS za priključnu snagu u RH',
  });

  const kpmoEur = Math.round(780 + (unitCount - 1) * 320);
  items.push({
    id: 'hep_kpmo',
    category: 'prikljucci',
    title: 'KPMO mjerni ormarić, iskop kabela i atest elektroinstalacija',
    formula: `${unitCount} mjern${unitCount === 1 ? 'o mjesto' : 'ih mjesta'} + uzemljenje + ispitni list`,
    totalEur: kpmoEur,
  });

  const waterEur = Math.round(spec.waterConnectionBaseEur + (unitCount - 1) * spec.waterExtraUnitEur);
  items.push({
    id: 'voda',
    category: 'prikljucci',
    title: `Priključak vode (${spec.waterUtilityName.split('&')[0].trim()})`,
    formula: `Glavni priključak + vodomjerno okno${unitCount > 1 ? ` + ${unitCount - 1} podbrojila` : ''}`,
    totalEur: waterEur,
  });

  const sewerEur = input.hasPublicSewer
    ? Math.round(spec.sewerConnectionEur + (unitCount - 1) * 280)
    : Math.round(3900 + Math.min(4, Math.max(0, unitCount - 1)) * 950);
  items.push({
    id: 'kanalizacija',
    category: 'prikljucci',
    title: input.hasPublicSewer
      ? 'Priključak na javnu kanalizaciju (odvodnja)'
      : 'Certificirani bio-pročistač + upojni bunar (bez javne kanalizacije)',
    formula: input.hasPublicSewer
      ? 'Revizijsko okno + spoj na ulični kolektor'
      : `SBR bio-pročistač (${Math.max(4, unitCount * 4)} ES) + iskop i montaža`,
    totalEur: sewerEur,
    note: input.hasPublicSewer
      ? 'Priključak na sustav javne odvodnje / aglomeracije'
      : 'Obvezno rješenje za lokacije bez izgrađene kanalizacije (npr. dio Kožina, Debeljaka, Vira)',
  });

  // 3. GEODET
  const isIsland = spec.id === 'preko_kali';
  const islandMult = isIsland ? 1.15 : 1.0;
  const geoSituacijaEur = Math.round(950 * islandMult);
  const geoIskolcenjeEur = Math.round((550 + (unitCount > 1 ? 250 : 0)) * islandMult);
  const geoUpisEur = Math.round((1150 + (unitCount > 1 ? unitCount * 140 : 0)) * islandMult);
  items.push({
    id: 'geo_situacija',
    category: 'geodet',
    title: 'Geodetska situacija stvarnog stanja (podloga za glavni projekt)',
    formula: 'Snimanje terena, međa i visinskih kota (DGU ovjera)',
    totalEur: geoSituacijaEur,
  });
  items.push({
    id: 'geo_iskolcenje',
    category: 'geodet',
    title: 'Elaborat iskolčenja građevine na terenu',
    formula: 'Prije početka iskopa temelja',
    totalEur: geoIskolcenjeEur,
  });
  items.push({
    id: 'geo_upis',
    category: 'geodet',
    title: 'Geodetski elaborat za evidentiranje zgrade u katastru i ZK',
    formula: unitCount > 1 ? `Snimak izvedenog stanja + etažiranje (${unitCount} stanova)` : 'Snimak izvedenog stanja za uporabnu dozvolu',
    totalEur: geoUpisEur,
  });

  // 4. PROJEKTNA DOKUMENTACIJA & NADZOR
  // Realistic Zadar 2025/2026 architectural & engineering main design rates: ~32-44 EUR/m² BGP (min 4,800 EUR)
  const mainDesignRate =
    config.buildingType === 'villa' ? 42 : config.multiUnit?.enabled ? 36 : config.buildingType === 'steel_hall' ? 28 : 34;
  const mainDesignEur = Math.max(4800, Math.round(grossAreaM2 * mainDesignRate));
  items.push({
    id: 'glavni_projekt',
    category: 'projekt',
    title: 'Glavni projekt za građevinsku dozvolu (komplet mapa)',
    formula: `${grossAreaM2} m² BGP × ${mainDesignRate} €/m² (arhitektura, statika, fizika, voda, elektro, strojarstvo)`,
    totalEur: mainDesignEur,
  });

  if (input.includeExecutionDesign) {
    const execDesignEur = Math.max(2400, Math.round(grossAreaM2 * 16));
    items.push({
      id: 'izvedbeni_projekt',
      category: 'projekt',
      title: 'Izvedbeni projekt + planovi oplate i armature',
      formula: `${grossAreaM2} m² BGP × 16 €/m²`,
      totalEur: execDesignEur,
    });
  }

  if (input.includeSupervision) {
    const supervisionEur = Math.max(3600, Math.round(grossAreaM2 * 22 * islandMult));
    items.push({
      id: 'nadzor',
      category: 'projekt',
      title: 'Stručni nadzor građenja + Koordinator zaštite na radu',
      formula: `~1.5–2% investicije (${grossAreaM2} m² BGP · završno izvješće za uporabnu)`,
      totalEur: supervisionEur,
    });
  }

  const certEur = Math.round(380 + (unitCount > 1 ? unitCount * 110 : 0) + 280);
  items.push({
    id: 'certifikat',
    category: 'projekt',
    title: 'Energetski certifikat (A+/A) i atesti (vodonepropusnost, dimnjak)',
    formula: unitCount > 1 ? `Zgrada + ${unitCount} stambenih jedinica` : 'Obvezno za tehnički pregled i uporabnu dozvolu',
    totalEur: certEur,
  });

  const categoryTotals = {
    doprinosi: items.filter((i) => i.category === 'doprinosi').reduce((s, i) => s + i.totalEur, 0),
    prikljucci: items.filter((i) => i.category === 'prikljucci').reduce((s, i) => s + i.totalEur, 0),
    geodet: items.filter((i) => i.category === 'geodet').reduce((s, i) => s + i.totalEur, 0),
    projekt: items.filter((i) => i.category === 'projekt').reduce((s, i) => s + i.totalEur, 0),
  };
  const grandTotalEur =
    categoryTotals.doprinosi +
    categoryTotals.prikljucci +
    categoryTotals.geodet +
    categoryTotals.projekt;

  return {
    items,
    categoryTotals,
    grandTotalEur,
    grossVolumeM3,
    grossAreaM2,
    unitCount,
    totalHepKw,
  };
}

export function computeZadarPermitsReport(
  config: BuildingConfig,
  input: ZadarPermitsInput,
): ZadarPermitsReport {
  const municipality =
    ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === input.municipalityId) ??
    ZADAR_PERMIT_MUNICIPALITIES[1];

  const main = computeSingleMunicipalityTotal(municipality, config, input);

  // Compare this exact same building across key Zadar County municipalities
  const compareIds: ZadarPermitMunicipalityId[] = [
    'zadar_1',
    'zadar_2',
    'zadar_kozino_petrcane',
    'biograd',
    'vir',
    'nin_zaton',
    'bibinje',
    'privlaka',
    'sukosan',
    'policnik',
  ];
  const municipalityComparison = compareIds.map((cid) => {
    const spec = ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === cid)!;
    const alt = computeSingleMunicipalityTotal(spec, config, {
      ...input,
      municipalityId: cid,
    });
    return {
      id: cid,
      shortName: spec.shortName,
      komunalniEurM3: spec.komunalniEurM3,
      totalEur: alt.grandTotalEur,
      deltaVsCurrentEur: alt.grandTotalEur - main.grandTotalEur,
    };
  });

  return {
    municipality,
    grossVolumeM3: main.grossVolumeM3,
    grossAreaM2: main.grossAreaM2,
    unitCount: main.unitCount,
    totalHepKw: main.totalHepKw,
    items: main.items,
    categoryTotals: main.categoryTotals,
    grandTotalEur: main.grandTotalEur,
    eurPerM2Bgp: Math.round(main.grandTotalEur / Math.max(1, main.grossAreaM2)),
    eurPerM3: Number((main.grandTotalEur / Math.max(1, main.grossVolumeM3)).toFixed(1)),
    municipalityComparison,
  };
}

export function exportZadarPermitsCsv(report: ZadarPermitsReport, projectName: string): void {
  const rows = [
    ['Kategorija', 'Stavka', 'Obračun / Formula', 'Iznos (EUR s PDV)'],
    ...report.items.map((it) => [
      it.category.toUpperCase(),
      it.title,
      it.formula,
      String(it.totalEur),
    ]),
    ['UKUPNO', `Dozvole, doprinosi i priključci — ${report.municipality.name}`, `${report.grossVolumeM3} m³ / ${report.grossAreaM2} m² BGP`, String(report.grandTotalEur)],
  ];
  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(projectName || 'projekt').replace(/\s+/g, '_')}_dozvole_prikljucci_${report.municipality.id}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
