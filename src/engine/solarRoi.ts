import type { BuildingConfig, SolarEvConfig } from '../types/building';

export interface MonthlySolarPoint {
  monthIndex: number; // 1..12
  label: string;
  productionKwh: number;
  consumptionKwh: number;
  selfConsumedKwh: number;
  exportedKwh: number;
}

export interface SolarRoiReport {
  spec: SolarEvConfig;
  /** Specific annual yield for Zadar adjusted for roof pitch & orientation (kWh/kWp/yr) */
  specificYieldKwhPerKwp: number;
  orientationEfficiencyPct: number;
  panelCount: number; // 450 Wp panels
  maxRoofPanels: number;
  maxRoofKwp: number;
  roofAreaUsedM2: number;
  annualProductionKwh: number;
  selfConsumptionPct: number;
  selfConsumedKwh: number;
  gridExportedKwh: number;
  gridImportedKwh: number;
  // Financial Breakdown (Zadar / Croatia 2025/2026 incl. VAT!)
  pvEquipmentCostEur: number;
  batteryCostEur: number;
  evChargerCostEur: number;
  grossInvestmentEur: number;
  fzoeuSubsidyEur: number;
  netInvestmentEur: number;
  // Annual Savings (EUR/yr)
  annualElectricityBillSavingsEur: number;
  annualGridExportIncomeEur: number;
  annualEvFuelSavingsEur: number;
  totalAnnualSavingsEur: number;
  paybackYears: number;
  net25YearProfitEur: number;
  annualCo2SavedKg: number;
  monthly: MonthlySolarPoint[];
}

/**
 * Zadar County monthly solar irradiation share (PVGIS Zadar 44.12°N — ~1,450 kWh/kWp/yr total)
 * Sums exactly to 1.000
 */
const ZADAR_MONTHLY_SOLAR_WEIGHTS = [
  0.041, // Sij
  0.054, // Velj
  0.082, // Ožu
  0.098, // Tra
  0.118, // Svi
  0.131, // Lip
  0.141, // Srp
  0.126, // Kol
  0.094, // Ruj
  0.064, // Lis
  0.031, // Stu
  0.020, // Pro
];

/** Typical Dalmatian coastal consumption profile (higher in Jul/Aug AC + Jan/Feb heat pump) */
const ZADAR_MONTHLY_LOAD_WEIGHTS = [
  0.105, // Sij
  0.095, // Velj
  0.080, // Ožu
  0.068, // Tra
  0.066, // Svi
  0.084, // Lip
  0.106, // Srp
  0.104, // Kol
  0.074, // Ruj
  0.066, // Lis
  0.072, // Stu
  0.080, // Pro
];

const MONTHS_SHORT = [
  'Sij',
  'Velj',
  'Ožu',
  'Tra',
  'Svi',
  'Lip',
  'Srp',
  'Kol',
  'Ruj',
  'Lis',
  'Stu',
  'Pro',
];

export function getDefaultSolarEvConfig(config: BuildingConfig): SolarEvConfig {
  if (config.solarEv) return config.solarEv;
  const gross = config.widthM * config.lengthM * config.floors;
  const isMulti = Boolean(config.multiUnit?.enabled);
  const estConsumption = Math.round(
    Math.max(4800, gross * (config.hasPool ? 46 : 36) * (isMulti ? 0.85 : 1)),
  );
  const recKwp = Math.min(20, Math.max(4.5, Math.round((estConsumption / 1380) * 2) / 2));

  return {
    enabled: config.hvacSystem === 'heat_pump_pv' || config.hvacSystem === 'heat_pump_pv_hrv',
    pvKwp: recKwp,
    batteryKwh: 10,
    hasEvCharger: true,
    evChargerKw: 11,
    evAnnualKm: 16000,
    annualConsumptionKwh: estConsumption,
    includeFzoeuSubsidy: !isMulti,
  };
}

/**
 * Computes physically and financially realistic Solar PV + Battery + EV Wallbox ROI
 * calibrated specifically for Zadar & Zadarska županija (~1,450 kWh/kWp/yr, HEP tariffs 2025/2026).
 */
export function computeSolarRoi(
  config: BuildingConfig,
  specInput?: SolarEvConfig,
): SolarRoiReport {
  const spec = specInput ?? getDefaultSolarEvConfig(config);

  // Available usable roof area (accounting for setbacks, parapet/chimney, shading)
  const usableRoofFactor = config.roofShape === 'flat' ? 0.56 : 0.44;
  const usableRoofM2 = Math.max(18, config.widthM * config.lengthM * usableRoofFactor);
  const panelAreaM2 = 1.96; // Modern 450 Wp N-type bifacial panel (~1.72 x 1.14 m)
  const maxRoofPanels = Math.max(6, Math.floor(usableRoofM2 / panelAreaM2));
  const maxRoofKwp = Number((maxRoofPanels * 0.45).toFixed(1));

  const effectiveKwp = Math.max(1.5, Math.min(30, spec.pvKwp));
  const panelCount = Math.max(4, Math.round(effectiveKwp / 0.45));
  const roofAreaUsedM2 = Number((panelCount * panelAreaM2).toFixed(1));

  // Base irradiation yield by Croatian climate zone (Zadar coastal = 1,450 kWh/kWp!)
  const baseYield =
    config.climateZone === 'coastal'
      ? 1450
      : config.climateZone === 'mountain'
        ? 1190
        : 1210;

  // Pitch & azimuth efficiency adjustment
  const effPitch = config.roofShape === 'flat' ? 15 : config.roofPitchDeg;
  const pitchFactor = 1 - Math.abs(effPitch - 32) * 0.0028;

  // Main South roof slope faces (180 + buildingRotationDeg) % 360
  const rotDeg = config.siteLocation?.buildingRotationDeg ?? 0;
  const azDeltaFromSouth = Math.min(Math.abs(((rotDeg + 180) % 360) - 180), 180);
  const azFactor =
    config.roofShape === 'flat'
      ? 0.99 // Flat roof ballasted racks always face true South!
      : Math.max(0.76, 1 - (azDeltaFromSouth / 180) * 0.16);

  const orientationEfficiencyPct = Math.round(pitchFactor * azFactor * 100);
  const specificYieldKwhPerKwp = Math.round(baseYield * pitchFactor * azFactor);
  const annualProductionKwh = Math.round(effectiveKwp * specificYieldKwhPerKwp);

  // EV charging electricity demand (17.5 kWh / 100 km avg modern EV)
  const evDemandKwh = spec.hasEvCharger ? Math.round((spec.evAnnualKm / 100) * 17.5) : 0;
  const totalAnnualLoadKwh = spec.annualConsumptionKwh + evDemandKwh;

  // Self-consumption share rises significantly with battery storage & daytime EV charging
  const baseSelfPct = 0.44 + (spec.hasEvCharger ? 0.08 : 0);
  const batteryBoost =
    spec.batteryKwh > 0
      ? Math.min(0.36, (spec.batteryKwh / Math.max(4, effectiveKwp * 1.4)) * 0.34)
      : 0;
  const targetSelfRatio = Math.min(0.88, baseSelfPct + batteryBoost);

  // Monthly simulation
  let selfConsumedKwh = 0;
  let gridExportedKwh = 0;
  let gridImportedKwh = 0;

  const monthly: MonthlySolarPoint[] = MONTHS_SHORT.map((label, idx) => {
    const prod = Math.round(annualProductionKwh * ZADAR_MONTHLY_SOLAR_WEIGHTS[idx]);
    const load = Math.round(totalAnnualLoadKwh * ZADAR_MONTHLY_LOAD_WEIGHTS[idx]);
    const selfUse = Math.min(load, Math.round(prod * targetSelfRatio));
    const exported = Math.max(0, prod - selfUse);
    const imported = Math.max(0, load - selfUse);

    selfConsumedKwh += selfUse;
    gridExportedKwh += exported;
    gridImportedKwh += imported;

    return {
      monthIndex: idx + 1,
      label,
      productionKwh: prod,
      consumptionKwh: load,
      selfConsumedKwh: selfUse,
      exportedKwh: exported,
    };
  });

  const selfConsumptionPct =
    annualProductionKwh > 0 ? Math.round((selfConsumedKwh / annualProductionKwh) * 100) : 0;

  // Real 2025/2026 Croatian / Zadar turnkey installed prices (0% VAT on residential PV in Croatia!! + 25% on EV)
  // Note: Croatia has 0% PDV on residential solar panel turnkey installations!
  const pvEurPerKwp = effectiveKwp >= 10 ? 1120 : 1240;
  const pvEquipmentCostEur = Math.round(effectiveKwp * pvEurPerKwp + 1150); // inverter, mounting, HEP approval
  const batteryCostEur = spec.batteryKwh > 0 ? Math.round(spec.batteryKwh * 540 + 450) : 0;
  const evChargerCostEur = spec.hasEvCharger ? (spec.evChargerKw === 22 ? 1850 : 1350) : 0;

  const grossInvestmentEur = pvEquipmentCostEur + batteryCostEur + evChargerCostEur;
  // Croatian FZOEU co-financing (50% up to 6,000 EUR for family homes)
  const fzoeuSubsidyEur = spec.includeFzoeuSubsidy
    ? Math.min(6000, Math.round((pvEquipmentCostEur + batteryCostEur) * 0.5))
    : 0;
  const netInvestmentEur = Math.max(0, grossInvestmentEur - fzoeuSubsidyEur);

  // Annual Savings (Croatian HEP tariff ~0.168 €/kWh avg VT/NT + export credit ~0.072 €/kWh)
  const hepBuyTariff = 0.168;
  const hepSellTariff = 0.072;
  const houseSelfKwh = Math.min(spec.annualConsumptionKwh, selfConsumedKwh);
  const annualElectricityBillSavingsEur = Math.round(houseSelfKwh * hepBuyTariff);
  const annualGridExportIncomeEur = Math.round(gridExportedKwh * hepSellTariff);

  // EV Fuel Savings vs 7.0 L/100km petrol/diesel at 1.52 €/L (= 10.64 €/100km) minus any non-solar EV grid cost
  const petrolCostEur = spec.hasEvCharger ? Math.round((spec.evAnnualKm / 100) * 10.64) : 0;
  const evSolarCoveredKwh = Math.max(0, selfConsumedKwh - houseSelfKwh);
  const evGridBoughtKwh = Math.max(0, evDemandKwh - evSolarCoveredKwh);
  const evGridCostEur = Math.round(evGridBoughtKwh * hepBuyTariff);
  const annualEvFuelSavingsEur = spec.hasEvCharger ? Math.max(0, petrolCostEur - evGridCostEur) : 0;

  const totalAnnualSavingsEur =
    annualElectricityBillSavingsEur + annualGridExportIncomeEur + annualEvFuelSavingsEur;

  const paybackYears =
    totalAnnualSavingsEur > 0
      ? Number((netInvestmentEur / totalAnnualSavingsEur).toFixed(1))
      : 99;

  // 25-year cumulative savings (accounting for 0.4%/yr panel degradation + 2.5%/yr electricity inflation -> ~1.18 net factor)
  const net25YearProfitEur = Math.round(totalAnnualSavingsEur * 25 * 1.12 - netInvestmentEur);
  const annualCo2SavedKg = Math.round(annualProductionKwh * 0.24 + (spec.hasEvCharger ? spec.evAnnualKm * 0.14 : 0));

  return {
    spec,
    specificYieldKwhPerKwp,
    orientationEfficiencyPct,
    panelCount,
    maxRoofPanels,
    maxRoofKwp,
    roofAreaUsedM2,
    annualProductionKwh,
    selfConsumptionPct,
    selfConsumedKwh,
    gridExportedKwh,
    gridImportedKwh,
    pvEquipmentCostEur,
    batteryCostEur,
    evChargerCostEur,
    grossInvestmentEur,
    fzoeuSubsidyEur,
    netInvestmentEur,
    annualElectricityBillSavingsEur,
    annualGridExportIncomeEur,
    annualEvFuelSavingsEur,
    totalAnnualSavingsEur,
    paybackYears,
    net25YearProfitEur,
    annualCo2SavedKg,
    monthly,
  };
}
