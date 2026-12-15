import type { BuildingConfig, ZadarZoneId } from '../types/building';
import {
  computeZadarPermitsReport,
  detectPermitMunicipality,
  recommendHepKwPerUnit,
} from './zadarPermits';

export type RoadmapStepStatus = 'pending' | 'in_progress' | 'submitted' | 'done';

export type RoadmapStageId =
  | 'stage_1_prep'
  | 'stage_2_conditions'
  | 'stage_3_main_design'
  | 'stage_4_permit'
  | 'stage_5_site_start';

export interface EDozvolaStep {
  id: string;
  code: string;
  stageId: RoadmapStageId;
  stageLabel: string;
  title: string;
  authority: string;
  description: string;
  /** Realistic duration in weeks for Zadar / Zadar County */
  durationWeeks: number;
  /** Start week offset from Day 0 (allows realistic parallel tracks!) */
  startWeek: number;
  /** End week offset (startWeek + durationWeeks) */
  endWeek: number;
  /** Estimated fee / professional cost (EUR) */
  estimatedCostEur: number;
  /** True if step is legally mandatory for this specific parcel/building */
  mandatory: boolean;
  /** Highlight badge explaining WHY this step was auto-triggered for this parcel */
  parcelTriggerReason?: string;
  /** Practical insider tip for shortening timelines in Zadar */
  zadarTip?: string;
  /** Official portal / platform name */
  portalHint: string;
}

export interface EDozvolaRoadmapReport {
  municipalityId: string;
  municipalityName: string;
  parcelLabel: string;
  startDateIso: string;
  estimatedPermitDateIso: string;
  estimatedExcavationStartIso: string;
  totalWeeksToPermit: number;
  totalWeeksToExcavation: number;
  estimatedPreparationCostEur: number;
  /** True if target excavation start falls inside Zadar coastal summer ban (15 Jun - 15 Sep) */
  hitsZadarSummerBan: boolean;
  summerBanWarning: string | null;
  /** Dynamic flags detected from this exact parcel */
  flags: {
    isZopUnder100m: boolean;
    needsGeotechReport: boolean;
    hasExistingDguBuilding: boolean;
    isMultiUnitFireSafety: boolean;
    needsBioPurifierConditions: boolean;
    hasSolarPvDesign: boolean;
  };
  steps: EDozvolaStep[];
}

export const ROADMAP_STAGE_META: Record<
  RoadmapStageId,
  { title: string; shortLabel: string; colorHex: string }
> = {
  stage_1_prep: {
    title: '1. Imovinsko-pravna priprema & Geodezija',
    shortLabel: 'Priprema & Geodet',
    colorHex: '#2563EB',
  },
  stage_2_conditions: {
    title: '2. Idejno rješenje & Posebni uvjeti (eKonferencija)',
    shortLabel: 'Posebni uvjeti',
    colorHex: '#D97706',
  },
  stage_3_main_design: {
    title: '3. Glavni projekt (5 mapa) & Potvrde',
    shortLabel: 'Glavni projekt',
    colorHex: '#7C3AED',
  },
  stage_4_permit: {
    title: '4. eDozvola, Pravomoćnost & Doprinosi',
    shortLabel: 'Građ. dozvola',
    colorHex: '#D4522E',
  },
  stage_5_site_start: {
    title: '5. Iskolčenje & Prijava gradilišta (8 dana prije)',
    shortLabel: 'Prijava gradilišta',
    colorHex: '#1B6B40',
  },
};

function addWeeksToIso(startIso: string, weeks: number): string {
  const base = new Date(`${startIso}T09:00:00Z`);
  if (Number.isNaN(base.getTime())) return startIso;
  base.setUTCDate(base.getUTCDate() + Math.round(weeks * 7));
  return base.toISOString().slice(0, 10);
}

export function formatHrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}.`;
}

/** Checks if a calendar date falls inside the Zadar coastal summer construction ban (15.06. – 15.09.) */
export function isDateInZadarSummerBan(isoDate: string): boolean {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
  const [, month, day] = parts;
  if (month === 7 || month === 8) return true;
  if (month === 6 && day >= 15) return true;
  if (month === 9 && day <= 15) return true;
  return false;
}

/**
 * Generates a parcel-specific Croatian eDozvola Roadmap (Zakon o gradnji + ISPU eKonferencija)
 * with realistic Zadar / Zadar County timelines in weeks and exact triggered requirements.
 */
export function buildEDozvolaRoadmap(
  config: BuildingConfig,
  zadarZone: ZadarZoneId,
  startDateIso = new Date().toISOString().slice(0, 10),
  options?: {
    hasPublicSewer?: boolean;
    needsSubdivision?: boolean;
  },
): EDozvolaRoadmapReport {
  const municipalityId = detectPermitMunicipality(config, zadarZone);
  const hasPublicSewer = options?.hasPublicSewer ?? (zadarZone === 'zadar_1' || zadarZone === 'zadar_2');
  const permits = computeZadarPermitsReport(config, {
    municipalityId,
    purpose: config.buildingType === 'villa' ? 'tourist_villa' : 'residential',
    lumpSumDiscount: true,
    hepPowerKwPerUnit: recommendHepKwPerUnit(config),
    hasPublicSewer,
    includeExecutionDesign: false,
    includeSupervision: true,
  });

  const site = config.siteLocation;
  const grossAreaM2 = Math.round(config.widthM * config.lengthM * config.floors);
  const isZopUnder100m = Boolean(
    site?.ppuZoning?.isProtectedCoastalBeltZop || (site && site.distanceToSeaKm <= 0.1),
  );
  const needsGeotechReport = Boolean(
    config.hasBasement ||
      config.floors >= 3 ||
      config.terrainSlopeDeg >= 8 ||
      config.soilClass === 'D',
  );
  const hasExistingDguBuilding = Boolean(
    site?.existingDguBuildings && site.existingDguBuildings.length > 0,
  );
  const isMultiUnitFireSafety = Boolean(
    config.multiUnit?.enabled || config.floors >= 3 || grossAreaM2 > 400,
  );
  const needsBioPurifierConditions = !hasPublicSewer;
  const hasSolarPvDesign = Boolean(
    config.solarEv?.enabled ||
      config.hvacSystem === 'heat_pump_pv' ||
      config.hvacSystem === 'heat_pump_pv_hrv',
  );
  const needsSubdivision = Boolean(
    options?.needsSubdivision ||
      (site && site.parcelWidthM * site.parcelDepthM > 1400 && !config.multiUnit?.enabled),
  );

  // Zadar urban center vs county timing factor
  const isCityZadar = municipalityId.startsWith('zadar');
  const permitOfficeWeeks = isCityZadar ? 7 : 6;
  const zopExtraWeeks = isZopUnder100m ? 4 : 0;

  const steps: EDozvolaStep[] = [];

  // =========================================================================
  // STAGE 1: IMOVINSKO-PRAVNA PRIPREMA & GEODEZIJA
  // =========================================================================
  steps.push({
    id: 'zk_ownership',
    code: '1.1',
    stageId: 'stage_1_prep',
    stageLabel: ROADMAP_STAGE_META.stage_1_prep.title,
    title: 'ZK izvadak (vlasništvo 1/1), Kopija katastarskog plana & Pristupni put',
    authority: 'Općinski sud Zadar (Zemljišnoknjižni odjel) / OSS e-Građani',
    description:
      'Provjera čistog vlasništva bez tereta/plombi te zakonskog pristupa čestici na javnu prometnicu (min. 3.5–5.5 m po PPU/GUP-u).',
    durationWeeks: 1,
    startWeek: 0,
    endWeek: 1,
    estimatedCostEur: 30,
    mandatory: true,
    zadarTip: 'Preko OSS Uređena zemlja izvadak je gotov za 5 minuta i besplatan za uvid.',
    portalHint: 'oss.uredjenazemlja.hr',
  });

  steps.push({
    id: 'location_info',
    code: '1.2',
    stageId: 'stage_1_prep',
    stageLabel: ROADMAP_STAGE_META.stage_1_prep.title,
    title: 'Lokacijska informacija (službena potvrda PPU/GUP uvjeta)',
    authority: isCityZadar
      ? 'Grad Zadar — Upravni odjel za prostorno uređenje i graditeljstvo'
      : 'Zadarska županija — Upravni odjel za prostorno uređenje i graditeljstvo',
    description:
      'Pisana potvrda prostornog plana za tvoju k.č. (namjena zone, max k_ig, max k_is, katnost, obveza urbanističkog plana UPU).',
    durationWeeks: 2,
    startWeek: 0,
    endWeek: 2,
    estimatedCostEur: 15,
    mandatory: false,
    zadarTip: 'Nije zakonski obvezna za predaju eDozvole, ali sprječava skupa iznenađenja prije kupnje ili projektiranja.',
    portalHint: 'eDozvola (dozvola.mgipu.hr)',
  });

  steps.push({
    id: 'geodetic_survey',
    code: '1.3',
    stageId: 'stage_1_prep',
    stageLabel: ROADMAP_STAGE_META.stage_1_prep.title,
    title: 'Geodetska situacija stvarnog stanja (HTRS96/TM podloga)',
    authority: 'Ovlašteni inženjer geodezije (Zadar)',
    description:
      'Snimanje stvarnih međa, visinskih kota krša, susjednih objekata, prometnice i infrastrukturnih vodova kao podloga za Glavni projekt.',
    durationWeeks: 3,
    startWeek: 1,
    endWeek: 4,
    estimatedCostEur: 1150,
    mandatory: true,
    zadarTip: 'Naruči geodetsku podlogu odmah s usklađenjem međa ako postoje odstupanja katastra i stvarnog zida.',
    portalHint: 'Ovlašteni geodetski ured',
  });

  let stage1End = 4;

  if (needsSubdivision) {
    steps.push({
      id: 'subdivision_elaborate',
      code: '1.4',
      stageId: 'stage_1_prep',
      stageLabel: ROADMAP_STAGE_META.stage_1_prep.title,
      title: 'Geodetski elaborat parcelacije / formiranja građevne čestice',
      authority: 'Ovlašteni geodet + Područni ured za katastar Zadar',
      description:
        'Usklađenje katastarske i zemljišnoknjižne čestice ili formiranje više građevnih čestica s pristupnim putem.',
      durationWeeks: 5,
      startWeek: 2,
      endWeek: 7,
      estimatedCostEur: 1950,
      mandatory: true,
      parcelTriggerReason: 'Velika čestica (> 1.400 m²) / planirana parcelacija',
      zadarTip: 'Katastar u Zadru najčešće provodi elaborat u 3–5 tjedana ako su svi susjedi suglasni na zapisniku.',
      portalHint: 'DGU Katastar Zadar / OSS',
    });
    stage1End = Math.max(stage1End, 7);
  }

  if (needsGeotechReport) {
    steps.push({
      id: 'geotech_report',
      code: '1.5',
      stageId: 'stage_1_prep',
      stageLabel: ROADMAP_STAGE_META.stage_1_prep.title,
      title: 'Geotehnički elaborat (ispitivanje zadarskog krša / nosivosti tla)',
      authority: 'Ovlašteni inženjer geotehnike',
      description:
        'Terensko istraživanje nosivosti tla, dubine vapnenačke stijene, razine podzemne vode i uputa za osiguranje građevne jame.',
      durationWeeks: 3,
      startWeek: 2,
      endWeek: 5,
      estimatedCostEur: config.floors >= 4 ? 3200 : 1850,
      mandatory: true,
      parcelTriggerReason: config.hasBasement
        ? 'Podrum / duboki iskop'
        : config.terrainSlopeDeg >= 8
          ? `Strmi nagib terena (${config.terrainSlopeDeg}°)`
          : config.soilClass === 'D'
            ? 'Tlo klase D (slaba nosivost)'
            : `Zgrada ${config.floors} etaže`,
      zadarTip: 'Neophodan za točan proračun pilota, potpornih zidova i hidroizolacije podruma po Eurokodu 7.',
      portalHint: 'Ovlašteni geotehnički laboratorij',
    });
    stage1End = Math.max(stage1End, 5);
  }

  // =========================================================================
  // STAGE 2: IDEJNO RJEŠENJE & POSEBNI UVJETI (eKONFERENCIJA)
  // =========================================================================
  const s2Start = Math.max(3, stage1End - 1);
  steps.push({
    id: 'conceptual_design',
    code: '2.1',
    stageId: 'stage_2_conditions',
    stageLabel: ROADMAP_STAGE_META.stage_2_conditions.title,
    title: 'Idejno rješenje (Opis i prikaz građevine za eKonferenciju)',
    authority: 'Ovlašteni arhitekt (HKA)',
    description:
      'Definiranje tlocrta, visina, gabarita, smještaja bazena/parkinga i tražene snage priključaka (HEP kW, voda, odvodnja).',
    durationWeeks: 3,
    startWeek: s2Start,
    endWeek: s2Start + 3,
    estimatedCostEur: 0, // Included in main project fee
    mandatory: true,
    zadarTip: 'Naš izvezeni 2D DXF tlocrt + 3D GLB model štede arhitektu 1–2 tjedna početnog usklađivanja!',
    portalHint: 'Arhitektonski ured',
  });

  const condStart = s2Start + 3;
  steps.push({
    id: 'special_conditions_utilities',
    code: '2.2',
    stageId: 'stage_2_conditions',
    stageLabel: ROADMAP_STAGE_META.stage_2_conditions.title,
    title: 'Posebni uvjeti priključenja: HEP ODS, Vodovod, Odvodnja & Hrvatske vode',
    authority: 'HEP Elektra Zadar · Vodovod Zadar · Odvodnja / Hrvatske vode · Ceste',
    description: needsBioPurifierConditions
      ? 'Elektronička eKonferencija (zakonski rok 15 dana) za struju, pitku vodu, priključak na cestu i uvjete za 3-komorni biološki pročišćivač / bio-jamu.'
      : 'Elektronička eKonferencija (zakonski rok 15 dana) za elektroenergetsku suglasnost (HEP), priključak vode, javnu kanalizaciju i prometni priključak.',
    durationWeeks: 3,
    startWeek: condStart,
    endWeek: condStart + 3,
    estimatedCostEur: 120,
    mandatory: true,
    parcelTriggerReason: needsBioPurifierConditions
      ? 'Nema javne kanalizacije → uvjeti za Bio-pročišćivač'
      : 'Priključak na gradsku infrastrukturu',
    zadarTip: 'Ako javnopravno tijelo ne odgovori u 15 dana preko eKonferencije, po zakonu se smatra da nema posebnih uvjeta.',
    portalHint: 'eDozvola — eKonferencija',
  });

  let stage2End = condStart + 3;

  if (isMultiUnitFireSafety) {
    steps.push({
      id: 'mup_fire_conditions',
      code: '2.3',
      stageId: 'stage_2_conditions',
      stageLabel: ROADMAP_STAGE_META.stage_2_conditions.title,
      title: 'Posebni uvjeti zaštite od požara (MUP — Inspektorat civilne zaštite)',
      authority: 'MUP RH — Služba civilne zaštite Zadar',
      description:
        'Uvjeti za požarne sektore, evakuacijsko stubište, pristup vatrogasnog vozila i hidrantsku mrežu (obvezno za višestambene zgrade i objekte > 400 m²).',
      durationWeeks: 3,
      startWeek: condStart,
      endWeek: condStart + 3,
      estimatedCostEur: 650,
      mandatory: true,
      parcelTriggerReason: config.multiUnit?.enabled
        ? 'Višestambena zgrada (Elaborat zaštite od požara)'
        : `Objekt ${grossAreaM2} m² / ${config.floors} etaže`,
      zadarTip: 'Uključi ovlaštenog inženjera zaštite od požara već u fazi idejnog rješenja radi širine stubišta.',
      portalHint: 'eDozvola — eKonferencija (MUP)',
    });
  }

  if (isZopUnder100m) {
    steps.push({
      id: 'zop_coastal_consent',
      code: '2.4',
      stageId: 'stage_2_conditions',
      stageLabel: ROADMAP_STAGE_META.stage_2_conditions.title,
      title: 'ZOP suglasnost & provjera obalne linije (< 100 m od mora)',
      authority: 'Upravni odjel za prostorno uređenje ZŽ · Konzervatorski odjel Zadar (po potrebi)',
      description:
        'Strogi režim Zaštićenog obalnog pojasa mora (ZOP 100 m): provjera granice pomorskog dobra, obveznog UPU-a, autohtonih materijala i katnosti.',
      durationWeeks: 5,
      startWeek: condStart,
      endWeek: condStart + 5,
      estimatedCostEur: 450,
      mandatory: true,
      parcelTriggerReason: `Parcela unutar ZOP pojasa (${Math.round((site?.distanceToSeaKm ?? 0.08) * 1000)} m od mora!)`,
      zadarTip: 'Kod parcela < 100 m od mora provjeri postoji li doneseni UPU — bez njega dozvola može biti blokirana.',
      portalHint: 'ISPU / Konzervatorski odjel Zadar',
    });
    stage2End = Math.max(stage2End, condStart + 5);
  }

  if (hasExistingDguBuilding) {
    const existArea = Math.round(
      site!.existingDguBuildings!.reduce((s, b) => s + b.footprintAreaM2, 0),
    );
    steps.push({
      id: 'demolition_project',
      code: '2.5',
      stageId: 'stage_2_conditions',
      stageLabel: ROADMAP_STAGE_META.stage_2_conditions.title,
      title: 'Projekt uklanjanja postojeće građevine (DGU evidencija)',
      authority: 'Ovlašteni projektant + Prijava uklanjanja u eDozvoli',
      description: `DGU Katastar bilježi postojeći objekt (${existArea} m² tlocrtno) na čestici — potreban je projekt uklanjanja ili dokaz legalnosti za rekonstrukciju.`,
      durationWeeks: 3,
      startWeek: condStart,
      endWeek: condStart + 3,
      estimatedCostEur: 1200,
      mandatory: true,
      parcelTriggerReason: `Postojeća DGU građevina (${existArea} m²) na čestici`,
      zadarTip: 'Ako je stari objekt legalan (prije 1968. ili s dozvolom), njegov volumen umanjuje novi komunalni i vodni doprinos!',
      portalHint: 'eDozvola — Projekt uklanjanja',
    });
  }

  // =========================================================================
  // STAGE 3: GLAVNI PROJEKT (5 MAPA) & POTVRDE
  // =========================================================================
  const s3Start = stage2End;
  const designWeeks = config.multiUnit?.enabled ? 8 : 6;
  const mainDesignCost = permits.categoryTotals.projekt;

  steps.push({
    id: 'main_project_arch',
    code: '3.1',
    stageId: 'stage_3_main_design',
    stageLabel: ROADMAP_STAGE_META.stage_3_main_design.title,
    title: 'Glavni projekt: Arhitektura + Fizika zgrade (nZEB A+ iskaznica)',
    authority: 'Ovlašteni arhitekt (Glavni projektant)',
    description:
      'Kompletna arhitektonska mapa s tlocrtima, presjecima, pročeljima, iskazom površina, proračunom toplinske zaštite (nZEB) i zvučne izolacije.',
    durationWeeks: designWeeks,
    startWeek: s3Start,
    endWeek: s3Start + designWeeks,
    estimatedCostEur: mainDesignCost,
    mandatory: true,
    zadarTip: 'Traži od projektanta da odmah ubaci bazen, pergolu i pomoćne objekte kako kasnije ne bi radio izmjenu dozvole.',
    portalHint: 'Arhitektonski ured · ePotpis',
  });

  steps.push({
    id: 'main_project_struct_mep',
    code: '3.2',
    stageId: 'stage_3_main_design',
    stageLabel: ROADMAP_STAGE_META.stage_3_main_design.title,
    title: hasSolarPvDesign
      ? 'Glavni projekti: Statika (EC8) + Voda/Odvodnja + Strojarstvo (DT) + Elektro & Solar PV'
      : 'Glavni projekti: Statika (EC8) + Voda/Odvodnja + Strojarstvo (DT) + Elektrotehnika',
    authority: 'Ovlašteni inženjeri građevinarstva, strojarstva i elektrotehnike',
    description:
      'Izrada statičkog proračuna za potresnu zonu Zadar (0.25g), sheme vodovoda/bio-jame, podnog grijanja s dizalicom topline i elektro-projekta.',
    durationWeeks: Math.max(4, designWeeks - 1),
    startWeek: s3Start + 1,
    endWeek: s3Start + designWeeks,
    estimatedCostEur: 0, // Included in mainDesignCost bundle
    mandatory: true,
    parcelTriggerReason: hasSolarPvDesign
      ? 'Uključen projekt fotonaponske elektrane (HEP suglasnost)'
      : undefined,
    zadarTip: 'Sve 4 inženjerske mape rade se paralelno s arhitekturom i potpisuju kvalificiranim elektroničkim potpisom.',
    portalHint: 'HKIG / HKIS / HKIE',
  });

  const confirmStart = s3Start + designWeeks;
  steps.push({
    id: 'main_project_confirmations',
    code: '3.3',
    stageId: 'stage_3_main_design',
    stageLabel: ROADMAP_STAGE_META.stage_3_main_design.title,
    title: 'Potvrde glavnog projekta (usklađenost s posebnim uvjetima)',
    authority: 'HEP · Vodovod · Odvodnja · Hrvatske vode · MUP (eKonferencija)',
    description:
      'Elektronička provjera svih javnopravnih tijela da je Glavni projekt u potpunosti poštovao njihove posebne uvjete (zakonski rok 15 dana).',
    durationWeeks: 3,
    startWeek: confirmStart,
    endWeek: confirmStart + 3,
    estimatedCostEur: 150,
    mandatory: true,
    zadarTip: 'Glavni projektant jednim klikom šalje svih 5 mapa svim tijelima istovremeno kroz sustav eDozvola.',
    portalHint: 'eDozvola — Potvrda glavnog projekta',
  });

  // =========================================================================
  // STAGE 4: ISHOĐENJE GRAĐEVINSKE DOZVOLE (eDOZVOLA) & DOPRINOSI
  // =========================================================================
  const s4Start = confirmStart + 3;
  steps.push({
    id: 'edozvola_submission',
    code: '4.1',
    stageId: 'stage_4_permit',
    stageLabel: ROADMAP_STAGE_META.stage_4_permit.title,
    title: 'Predaja zahtjeva za Građevinsku dozvolu + Uvid susjeda (međaša)',
    authority: isCityZadar
      ? 'Grad Zadar — Upravni odjel za prostorno uređenje'
      : 'Zadarska županija — Upravni odjel za graditeljstvo',
    description:
      'Referent provjerava projekt, poziva neposredne susjede na uvid u spis predmeta (8 dana) i donosi Rješenje o građevinskoj dozvoli.',
    durationWeeks: permitOfficeWeeks + zopExtraWeeks,
    startWeek: s4Start,
    endWeek: s4Start + permitOfficeWeeks + zopExtraWeeks,
    estimatedCostEur: 260,
    mandatory: true,
    zadarTip: 'Realno vrijeme obrade u Zadru je 5–8 tjedana; najčešće zastoje stvaraju adrese susjeda u inozemstvu kod dostave poziva.',
    portalHint: 'dozvola.mgipu.hr (eDozvola)',
  });

  const finalStart = s4Start + permitOfficeWeeks + zopExtraWeeks;
  steps.push({
    id: 'permit_finality',
    code: '4.2',
    stageId: 'stage_4_permit',
    stageLabel: ROADMAP_STAGE_META.stage_4_permit.title,
    title: 'Pravomoćnost građevinske dozvole (klauzula pravomoćnosti)',
    authority: isCityZadar ? 'Grad Zadar' : 'Zadarska županija',
    description:
      'Istek žalbenog roka od 15 dana od zaprimanja dozvole od strane investitora i svih susjeda — tek tada dozvola postaje izvršna/pravomoćna.',
    durationWeeks: 3,
    startWeek: finalStart,
    endWeek: finalStart + 3,
    estimatedCostEur: 0,
    mandatory: true,
    zadarTip: 'Možeš skratiti na 2 dana ako svi susjedi koji su se odazvali uvidu potpišu Izjavu o odricanju prava na žalbu!',
    portalHint: 'eDozvola — Klauzula pravomoćnosti',
  });

  steps.push({
    id: 'contributions_and_hep',
    code: '4.3',
    stageId: 'stage_4_permit',
    stageLabel: ROADMAP_STAGE_META.stage_4_permit.title,
    title: `Komunalni & Vodni doprinos + Ugovor o priključenju HEP (${permits.municipality.shortName})`,
    authority: `${permits.municipality.shortName} · Hrvatske vode · HEP ODS Zadar`,
    description:
      'Upravni odjel po službenoj dužnosti šalje pravomoćnu dozvolu na obračun komunalnog i vodnog doprinosa; paralelno potpisuješ ugovor za struju i gradilišni priključak.',
    durationWeeks: 2,
    startWeek: finalStart + 1,
    endWeek: finalStart + 3,
    estimatedCostEur: permits.categoryTotals.doprinosi + permits.categoryTotals.prikljucci,
    mandatory: true,
    zadarTip: 'Jednokratna uplata komunalnog doprinosa u većini općina Zadarske županije donosi 10–20% popusta!',
    portalHint: 'Općina / Grad + HEP ODS',
  });

  // =========================================================================
  // STAGE 5: ISKOLČENJE & PRIJAVA POČETKA GRAĐENJA
  // =========================================================================
  const s5Start = finalStart + 3;
  steps.push({
    id: 'supervision_and_stakeout',
    code: '5.1',
    stageId: 'stage_5_site_start',
    stageLabel: ROADMAP_STAGE_META.stage_5_site_start.title,
    title: 'Ugovor sa stručnim nadzorom, glavnim izvođačem & Geodetsko iskolčenje',
    authority: 'Ovlašteni nadzorni inženjer · Glavni izvođač · Ovlašteni geodet',
    description:
      'Potpis ugovora o građenju i stručnom nadzoru (obvezno po Zakonu o gradnji) te fizičko iskolčenje osi objekta na parceli + Elaborat iskolčenja.',
    durationWeeks: 1,
    startWeek: s5Start,
    endWeek: s5Start + 1,
    estimatedCostEur: 850,
    mandatory: true,
    zadarTip: 'Elaborat iskolčenja geodet podiže u sustav prije same prijave početka građenja.',
    portalHint: 'Gradilište / Geodet',
  });

  steps.push({
    id: 'construction_start_notice',
    code: '5.2',
    stageId: 'stage_5_site_start',
    stageLabel: ROADMAP_STAGE_META.stage_5_site_start.title,
    title: 'Prijava početka građenja (min. 8 dana prije iskopa) + Ploča gradilišta',
    authority: 'eDozvola · Građevinska inspekcija · Inspektorat rada',
    description:
      'Elektronička prijava početka građenja s podacima izvođača, nadzora i brojem građevinske dozvole najmanje 8 dana prije ulaska bagera na parcelu.',
    durationWeeks: 1.5,
    startWeek: s5Start + 1,
    endWeek: s5Start + 2.5,
    estimatedCostEur: 180,
    mandatory: true,
    zadarTip: 'Obvezno postavi propisanu ploču gradilišta na vidljivo mjesto uz cestu prvog dana radova!',
    portalHint: 'eDozvola — Prijava gradilišta',
  });

  const totalWeeksToPermit = Math.ceil(finalStart + 3);
  const totalWeeksToExcavation = Math.ceil(s5Start + 2.5);
  const estimatedPermitDateIso = addWeeksToIso(startDateIso, totalWeeksToPermit);
  const estimatedExcavationStartIso = addWeeksToIso(startDateIso, totalWeeksToExcavation);

  const hitsZadarSummerBan =
    config.climateZone === 'coastal' && isDateInZadarSummerBan(estimatedExcavationStartIso);

  const summerBanWarning = hitsZadarSummerBan
    ? `Ciljani početak iskopa (${formatHrDate(estimatedExcavationStartIso)}) pada usred zadarske ljetne zabrane građevinskih radova (15.06. – 15.09.)! Bageri i pikameri u priobalnim zonama moraju čekati 16.09. — pokreni geodeta i projektante barem 4–6 tjedana ranije.`
    : null;

  const estimatedPreparationCostEur = Math.round(
    steps.reduce((sum, s) => sum + s.estimatedCostEur, 0),
  );

  const parcelLabel = site
    ? `${site.name} (${site.cadastralMunicipality}, k.č. ${site.parcelNumber})`
    : `${permits.municipality.name} (opći model)`;

  return {
    municipalityId,
    municipalityName: permits.municipality.name,
    parcelLabel,
    startDateIso,
    estimatedPermitDateIso,
    estimatedExcavationStartIso,
    totalWeeksToPermit,
    totalWeeksToExcavation,
    estimatedPreparationCostEur,
    hitsZadarSummerBan,
    summerBanWarning,
    flags: {
      isZopUnder100m,
      needsGeotechReport,
      hasExistingDguBuilding,
      isMultiUnitFireSafety,
      needsBioPurifierConditions,
      hasSolarPvDesign,
    },
    steps,
  };
}

export function exportEDozvolaCsv(
  report: EDozvolaRoadmapReport,
  statuses: Record<string, RoadmapStepStatus>,
  projectName: string,
): void {
  const statusHr: Record<RoadmapStepStatus, string> = {
    pending: 'Nije započeto',
    in_progress: 'U izradi',
    submitted: 'Predano u eDozvolu',
    done: 'Gotovo',
  };
  const header = 'Šifra;Faza;Dokument / Korak;Nadležno tijelo;Početak (tj.);Trajanje (tj.);Trošak (€);Status;Portal';
  const rows = report.steps.map((s) => {
    const st = statusHr[statuses[s.id] ?? 'pending'];
    return [
      s.code,
      s.stageLabel,
      s.title.replace(/;/g, ','),
      s.authority.replace(/;/g, ','),
      s.startWeek,
      s.durationWeeks,
      s.estimatedCostEur,
      st,
      s.portalHint,
    ].join(';');
  });
  const csv = '\uFEFF' + [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(projectName || 'projekt').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-edozvola-roadmap.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openEDozvolaPdf(
  report: EDozvolaRoadmapReport,
  statuses: Record<string, RoadmapStepStatus>,
  projectName: string,
): void {
  const statusLabel: Record<RoadmapStepStatus, string> = {
    pending: 'Čeka',
    in_progress: 'U izradi',
    submitted: 'Predano',
    done: '✓ Gotovo',
  };
  const doneCount = report.steps.filter((s) => (statuses[s.id] ?? 'pending') === 'done').length;

  const rowsHtml = report.steps
    .map((s) => {
      const st = statuses[s.id] ?? 'pending';
      return `<tr>
        <td style="font-weight:700;">${s.code}</td>
        <td><strong>${s.title}</strong>${s.parcelTriggerReason ? `<div style="color:#B8421E;font-size:9px;margin-top:2px;">★ ${s.parcelTriggerReason}</div>` : ''}<div style="color:#555;font-size:9.5px;margin-top:2px;">${s.authority}</div></td>
        <td style="text-align:center;">Tj. ${s.startWeek + 1}–${Math.ceil(s.endWeek)}<br/><span style="color:#666;font-size:9px;">(${s.durationWeeks} tj.)</span></td>
        <td style="text-align:right;">${s.estimatedCostEur > 0 ? `${s.estimatedCostEur.toLocaleString('hr-HR')} €` : 'u proj.'}</td>
        <td style="text-align:center;font-weight:600;color:${st === 'done' ? '#1B6B40' : '#444'};">${statusLabel[st]}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="hr">
<head>
<meta charset="utf-8" />
<title>eDozvola Roadmap — ${projectName}</title>
<style>
  @page { size: A4; margin: 13mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; font-size: 10.5px; margin: 0; line-height: 1.4; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #141413; padding-bottom: 8px; margin-bottom: 12px; }
  .brand { font-size: 9.5px; letter-spacing: 0.14em; text-transform: uppercase; color: #B8421E; font-weight: 700; }
  h1 { font-size: 17px; margin: 2px 0; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
  .box { border: 1px solid #DDD; border-radius: 4px; padding: 7px 9px; }
  .lbl { font-size: 8.5px; text-transform: uppercase; color: #666; }
  .val { font-size: 13px; font-weight: 700; margin-top: 2px; }
  .warn { background: #FFF5F2; border-left: 4px solid #C83E2B; padding: 8px 10px; margin-bottom: 12px; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #DDD; padding: 5px 7px; vertical-align: top; }
  thead th { background: #141413; color: #FFF; font-size: 9.5px; text-transform: uppercase; }
  .foot { margin-top: 10px; font-size: 8.5px; color: #777; display: flex; justify-content: space-between; border-top: 1px solid #DDD; padding-top: 6px; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div class="brand">STRUKTURA 3D · eDOZVOLA ROADMAP (HR / ZADAR)</div>
      <h1>Lista dokumenata i rokova do građevinske dozvole</h1>
      <div>Projekt: <strong>${projectName}</strong> · ${report.parcelLabel}</div>
    </div>
    <div style="text-align:right;font-size:9.5px;color:#555;">
      Početak pripreme: ${formatHrDate(report.startDateIso)}<br/>
      Status: ${doneCount} / ${report.steps.length} koraka završeno
    </div>
  </div>
  <div class="grid">
    <div class="box"><div class="lbl">Rok do pravomoćne dozvole</div><div class="val">${report.totalWeeksToPermit} tj. (${formatHrDate(report.estimatedPermitDateIso)})</div></div>
    <div class="box"><div class="lbl">Ciljani početak iskopa</div><div class="val">${report.totalWeeksToExcavation} tj. (${formatHrDate(report.estimatedExcavationStartIso)})</div></div>
    <div class="box"><div class="lbl">Procijenjeni troškovi pripreme</div><div class="val">${report.estimatedPreparationCostEur.toLocaleString('hr-HR')} €</div></div>
    <div class="box"><div class="lbl">ZOP / Geotehnika / Postojeće</div><div class="val">${report.flags.isZopUnder100m ? 'ZOP <100m · ' : ''}${report.flags.needsGeotechReport ? 'Geoteh. · ' : ''}${report.flags.hasExistingDguBuilding ? 'Uklanjanje' : 'Čista č.'}</div></div>
  </div>
  ${report.summerBanWarning ? `<div class="warn"><strong>UPOZORENJE (Zadarska ljetna zabrana):</strong> ${report.summerBanWarning}</div>` : ''}
  <table>
    <thead>
      <tr>
        <th style="width:36px;">Br.</th>
        <th>Dokument / Korak &amp; Nadležno tijelo</th>
        <th style="width:76px;">Rok</th>
        <th style="width:74px;">Trošak</th>
        <th style="width:68px;">Status</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="foot">
    <span>STRUKTURA 3D · Informativni hodogram prema Zakonu o gradnji RH i praksi Grada Zadra / Zadarske županije</span>
    <span>katastargradevina.antic-mate.workers.dev</span>
  </div>
  <script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=980,height=780');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
