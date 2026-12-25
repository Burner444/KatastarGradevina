import type {
  BuildingConfig,
  DalmatianWastewaterId,
  DalmatianWaterConfig,
} from '../types/building';

export interface DalmatianWaterReport {
  config: DalmatianWaterConfig;
  /** Total roof + paved catchment area in m² */
  catchmentAreaM2: number;
  /** Zadar average annual rainfall yield collected from roof (m³/year) */
  annualRainYieldM3: number;
  /** Peak 15-min Zadar heavy storm inflow (L/min) used to size soakaway pit */
  peakStormLitersPerMin: number;
  /** Summer autonomous garden/olive/pool top-up irrigation days from full cistern */
  summerIrrigationDays: number;
  /** Estimated annual water bill savings (Vodovod Zadar ~2.95 €/m³) */
  annualWaterSavingsEur: number;
  /** Recommended SBR biological purifier size in ES (population equivalents) */
  recommendedEs: number;
  /** Total underground excavation volume in m³ */
  excavationVolumeM3: number;
  /** Unit excavation rate (€/m³: 115 € karst limestone hammer vs 32 € soil) */
  excavationRateEurM3: number;
  excavationCostEur: number;
  cisternCostEur: number;
  wastewaterCostEur: number;
  soakawayCostEur: number;
  oilSeparatorCostEur: number;
  pipingCostEur: number;
  totalExclVatEur: number;
  totalInclVatEur: number;
  notes: string[];
  warnings: string[];
}

export const WASTEWATER_META: Record<
  DalmatianWastewaterId,
  { labelHr: string; shortHr: string; descHr: string }
> = {
  bio_purifier: {
    labelHr: 'Biološki pročistač SBR (3. stupanj)',
    shortHr: 'Bio-pročistač SBR',
    descHr: 'Pročišćena tehnička voda za upojni rov/navodnjavanje (standard za zadarsko zaleđe i otoke bez kanalizacije).',
  },
  septic_tank: {
    labelHr: 'Vodonepropusna AB sabirna jama',
    shortHr: 'Sabirna jama (AB)',
    descHr: 'Zatvorena atestirana sabirna jama s redovitim pražnjenjem cisternom komunalnog poduzeća.',
  },
  public_sewer: {
    labelHr: 'Priključak na javnu kanalizaciju',
    shortHr: 'Javna kanalizacija',
    descHr: 'Izravno spajanje na gradsku fekalnu mrežu Odvodnje Zadar (revizijsko okno na međi).',
  },
};

export function computeRecommendedEs(config: BuildingConfig): number {
  if (config.multiUnit?.enabled) {
    const units = Math.max(2, config.multiUnit.unitsPerFloor * config.floors);
    return Math.min(24, Math.max(8, units * 3));
  }
  const gross = config.widthM * config.lengthM * config.floors;
  if (gross >= 240) return 8;
  if (gross >= 145) return 6;
  return 4;
}

export function getDefaultDalmatianWaterConfig(
  config: BuildingConfig,
): DalmatianWaterConfig {
  const existing = config.dalmatianWater;
  const recommendedEs = computeRecommendedEs(config);
  const isCoastal = config.climateZone === 'coastal';
  const isMulti = Boolean(config.multiUnit?.enabled);

  return {
    enabled: existing?.enabled ?? false,
    rainwaterCisternEnabled: existing?.rainwaterCisternEnabled ?? true,
    cisternVolumeM3: existing?.cisternVolumeM3 ?? (isMulti ? 25 : config.hasPool ? 20 : 15),
    wastewaterSystem: existing?.wastewaterSystem ?? 'bio_purifier',
    bioPurifierCapacityEs: existing?.bioPurifierCapacityEs ?? recommendedEs,
    soakawayPitEnabled: existing?.soakawayPitEnabled ?? true,
    oilSeparatorEnabled: existing?.oilSeparatorEnabled ?? (isMulti || Boolean(config.hasGarage)),
    karstRockExcavation: existing?.karstRockExcavation ?? (isCoastal || config.soilClass === 'A'),
  };
}

/**
 * Computes Zadar County rainwater harvesting yield, peak storm inflow, karst rock excavation
 * volumes, equipment pricing, and regulatory notes (HRN EN 858 / ZOP 100 m / Vodovod Zadar).
 */
export function evaluateDalmatianWater(config: BuildingConfig): DalmatianWaterReport {
  const cfg = getDefaultDalmatianWaterConfig(config);
  const recommendedEs = computeRecommendedEs(config);

  const roofOverhang = config.roofShape === 'flat' ? 0.25 : 0.7;
  const mainRoofM2 = (config.widthM + roofOverhang * 2) * (config.lengthM + roofOverhang * 2);
  const garageRoofM2 = config.hasGarage
    ? (config.garageWidthM ?? 4.2) * Math.min(config.lengthM, 6.2)
    : 0;
  const lWingRoofM2 = config.hasLWing
    ? (config.lWingWidthM ?? 4.8) * (config.lWingLengthM ?? 4.5)
    : 0;
  const catchmentAreaM2 = Math.round(mainRoofM2 + garageRoofM2 + lWingRoofM2);

  // Zadar County annual rainfall ~915 mm/year; runoff coefficient psi = 0.85 pitched / 0.75 flat
  const runoffPsi = config.roofShape === 'flat' ? 0.75 : 0.85;
  const annualRainYieldM3 = Math.round(catchmentAreaM2 * 0.915 * runoffPsi * 10) / 10;

  // Peak 15-minute Zadar autumn downpour intensity ~180 L/(s·ha) = 0.018 L/(s·m²) -> 1.08 L/(min·m²)
  const peakStormLitersPerMin = Math.round(catchmentAreaM2 * 1.08 * runoffPsi);

  // Summer irrigation demand: ~350 L/day for Mediterranean olives/lavender + pool evaporation top-up
  const dailySummerDemandLiters = config.hasPool ? 520 : 320;
  const effectiveCisternLiters = cfg.rainwaterCisternEnabled ? cfg.cisternVolumeM3 * 1000 * 0.88 : 0;
  const summerIrrigationDays = Math.round(effectiveCisternLiters / dailySummerDemandLiters);

  // Vodovod Zadar combined drinking water + wastewater tariff (~2.95 €/m³)
  const usableHarvestM3 = cfg.rainwaterCisternEnabled
    ? Math.min(annualRainYieldM3, cfg.cisternVolumeM3 * 3.2)
    : 0;
  const annualWaterSavingsEur = Math.round(usableHarvestM3 * 2.95);

  // Underground excavation volumes (gross pit including 40 cm working collar + bedding)
  const cisternExcavM3 = cfg.rainwaterCisternEnabled ? cfg.cisternVolumeM3 * 1.48 : 0;
  const wastewaterExcavM3 =
    cfg.wastewaterSystem === 'bio_purifier'
      ? 6.5 + cfg.bioPurifierCapacityEs * 0.85
      : cfg.wastewaterSystem === 'septic_tank'
        ? 14 + cfg.bioPurifierCapacityEs * 1.4
        : 3.5; // revision shaft + street trench
  const soakawayExcavM3 = cfg.soakawayPitEnabled
    ? Math.max(8, Math.round((catchmentAreaM2 / 24) * 10) / 10)
    : 0;
  const oilSepExcavM3 = cfg.oilSeparatorEnabled ? 5.2 : 0;
  const trenchExcavM3 = 4.5 + (cfg.rainwaterCisternEnabled ? 3.5 : 0) + (cfg.soakawayPitEnabled ? 2.5 : 0);

  const excavationVolumeM3 =
    Math.round(
      (cisternExcavM3 + wastewaterExcavM3 + soakawayExcavM3 + oilSepExcavM3 + trenchExcavM3) * 10,
    ) / 10;

  // Zadar karst limestone hammer excavation vs. clay/loam soil
  const excavationRateEurM3 = cfg.karstRockExcavation ? 115 : 32;
  const excavationCostEur = Math.round(excavationVolumeM3 * excavationRateEurM3);

  // Equipment & installation costs (2025/2026 Zadar County market, excl. VAT)
  const cisternCostEur = cfg.rainwaterCisternEnabled
    ? Math.round(2150 + cfg.cisternVolumeM3 * 295) // AB/PEHD tank + Grundfos pump + leaf filter + cast-iron lid
    : 0;

  const wastewaterCostEur =
    cfg.wastewaterSystem === 'bio_purifier'
      ? Math.round(2950 + cfg.bioPurifierCapacityEs * 245) // SBR certified bio-purifier + blower + infiltration tunnel
      : cfg.wastewaterSystem === 'septic_tank'
        ? Math.round(2400 + cfg.bioPurifierCapacityEs * 210) // watertight RC tank + pressure test certificate
        : 1650; // inspection manhole + connection to Odvodnja Zadar network

  const soakawayCostEur = cfg.soakawayPitEnabled
    ? Math.round(1150 + soakawayExcavM3 * 95) // drainage gravel, geotextile, Stormbox/cassette + shaft
    : 0;

  const oilSeparatorCostEur = cfg.oilSeparatorEnabled
    ? 2850 // HRN EN 858 Class I coalescing oil/grease separator NS 3 + linear parking drain
    : 0;

  const pipingCostEur = Math.round(
    980 +
      (cfg.rainwaterCisternEnabled ? 620 : 0) +
      (cfg.soakawayPitEnabled ? 420 : 0) +
      (cfg.oilSeparatorEnabled ? 480 : 0),
  );

  const totalExclVatEur =
    excavationCostEur +
    cisternCostEur +
    wastewaterCostEur +
    soakawayCostEur +
    oilSeparatorCostEur +
    pipingCostEur;
  const totalInclVatEur = Math.round(totalExclVatEur * 1.25);

  const notes: string[] = [
    `Krovni sliv (${catchmentAreaM2} m²) prikuplja ~${annualRainYieldM3} m³ kišnice godišnje (Zadar 915 mm/god.).`,
    `Vršni 15-min pljusak iznosi ${peakStormLitersPerMin} L/min — upojna jama dimenzionirana za zadarske jesenske bujice.`,
  ];
  if (cfg.rainwaterCisternEnabled) {
    notes.push(
      `Puna cisterna (${cfg.cisternVolumeM3} m³) pokriva ~${summerIrrigationDays} ljetnih dana navodnjavanja maslina/vrta${config.hasPool ? ' i dopune bazena' : ''}.`,
    );
  }

  const warnings: string[] = [];
  if (cfg.wastewaterSystem === 'bio_purifier' && cfg.bioPurifierCapacityEs < recommendedEs) {
    warnings.push(
      `Kapacitet bio-pročistača (${cfg.bioPurifierCapacityEs} ES) je manji od preporučenog za ovaj objekt (${recommendedEs} ES).`,
    );
  }
  if (
    config.siteLocation &&
    config.siteLocation.distanceToSeaKm <= 0.1 &&
    cfg.wastewaterSystem === 'septic_tank'
  ) {
    warnings.push(
      'Parcela je u ZOP pojasu (< 100 m od mora): preporuča se priključak na javnu kanalizaciju ili atestirani SBR pročistač 3. stupnja.',
    );
  }
  if (config.multiUnit?.enabled && !cfg.oilSeparatorEnabled) {
    warnings.push(
      'Višestambena zgrada s više parkirnih mjesta u pravilu zahtijeva separator ulja i lakih tekućina (HRN EN 858).',
    );
  }

  return {
    config: cfg,
    catchmentAreaM2,
    annualRainYieldM3,
    peakStormLitersPerMin,
    summerIrrigationDays,
    annualWaterSavingsEur,
    recommendedEs,
    excavationVolumeM3,
    excavationRateEurM3,
    excavationCostEur,
    cisternCostEur,
    wastewaterCostEur,
    soakawayCostEur,
    oilSeparatorCostEur,
    pipingCostEur,
    totalExclVatEur,
    totalInclVatEur,
    notes,
    warnings,
  };
}
