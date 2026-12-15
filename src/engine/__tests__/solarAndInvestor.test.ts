import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import { computeInvestorFeasibility } from '../investor';
import { buildLayerExplorerAssemblies } from '../layerExplorer';
import { runSmartOptimization } from '../optimizer';
import { computeSolarRoi, getDefaultSolarEvConfig } from '../solarRoi';
import { evaluateStructure } from '../structural';

describe('Solar ROI Zadar (PV + Baterija + EV punjač)', () => {
  it('računa zadarsku godišnju proizvodnju (~1.300–1.500 kWh/kWp) i 12 mjesečnih točaka', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const solarCfg = { ...getDefaultSolarEvConfig(cfg), enabled: true, pvKwp: 10, batteryKwh: 10 };

    const rep = computeSolarRoi(cfg, solarCfg);

    expect(rep.specificYieldKwhPerKwp).toBeGreaterThan(1200);
    expect(rep.specificYieldKwhPerKwp).toBeLessThan(1600);
    expect(rep.annualProductionKwh).toBeCloseTo(rep.specificYieldKwhPerKwp * 10, -2);
    expect(rep.monthly.length).toBe(12);
    expect(rep.paybackYears).toBeGreaterThan(2);
    expect(rep.paybackYears).toBeLessThan(15);
    expect(rep.net25YearProfitEur).toBeGreaterThan(20_000);
  });

  it('dodavanje baterije (10 kWh) povećava vlastitu potrošnju (selfConsumptionPct)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const noBat = { ...getDefaultSolarEvConfig(cfg), enabled: true, pvKwp: 8, batteryKwh: 0 };
    const withBat = { ...noBat, batteryKwh: 10 };

    const r0 = computeSolarRoi(cfg, noBat);
    const r10 = computeSolarRoi(cfg, withBat);

    expect(r10.selfConsumptionPct).toBeGreaterThan(r0.selfConsumptionPct);
    expect(r10.batteryCostEur).toBeGreaterThan(0);
    expect(r0.batteryCostEur).toBe(0);
  });

  it('dodavanje EV punjača stvara značajnu godišnju uštedu goriva (annualEvFuelSavingsEur)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const noEv = { ...getDefaultSolarEvConfig(cfg), enabled: true, hasEvCharger: false };
    const withEv = { ...noEv, hasEvCharger: true, evAnnualKm: 18000 };

    const rNo = computeSolarRoi(cfg, noEv);
    const rEv = computeSolarRoi(cfg, withEv);

    expect(rNo.annualEvFuelSavingsEur).toBe(0);
    expect(rEv.annualEvFuelSavingsEur).toBeGreaterThan(1000);
    expect(rEv.totalAnnualSavingsEur).toBeGreaterThan(rNo.totalAnnualSavingsEur);
  });
});

describe('Investitorski elaborat, Multi-Unit parkiranje i Pametni Optimizator', () => {
  it('6-etažna višestambena zgrada generira stanove S1..Sn, NKP učinkovitost i GUP Zadar parkirna mjesta', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment_6f.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_2', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_2');

    expect(inv.isMultiUnit).toBe(true);
    expect(inv.totalUnits).toBeGreaterThanOrEqual(6);
    expect(inv.units.length).toBe(inv.totalUnits);
    expect(inv.totalSaleableNkpM2).toBeGreaterThan(400);
    expect(inv.efficiencyRatioPct).toBeGreaterThan(60);
    expect(inv.efficiencyRatioPct).toBeLessThan(98);
    expect(inv.requiredParkingSpaces).toBeGreaterThanOrEqual(Math.ceil(inv.totalUnits * 1.5));
    expect(inv.totalRevenueEur).toBeGreaterThan(inv.totalInvestmentEur);
  });

  it('break-even cijena prodaje po m² je strogo manja od prosječne prodajne cijene kada je projekt profitabilan', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), { zadarZone: 'zadar_2' });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_2');

    if (inv.netProfitEur > 0) {
      expect(inv.breakEvenPriceEurM2).toBeLessThan(inv.avgSalePricePerM2Eur);
    }
    expect(inv.breakEvenPriceEurM2).toBeGreaterThan(1200);
  });

  it('Pametni optimizator (cut_cost_nzeb) pronalazi barem jedan valjan prijedlog koji štedi trošak uz očuvan nZEB', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const res = runSmartOptimization(cfg, 'zadar_1', true, 'cut_cost_nzeb', {
      targetCostCutPct: 12,
    });

    expect(res.testedCount).toBeGreaterThan(5);
    expect(res.proposals.length).toBeGreaterThan(0);
    const best = res.proposals[0];
    expect(best.bom.grandTotalEur).toBeLessThanOrEqual(res.baseline.bom.grandTotalEur);
  });

  it('Pametni optimizator (max_roi) pronalazi prijedloge za povećanje ROI-a investicije', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const res = runSmartOptimization(cfg, 'zadar_2', true, 'max_roi', { targetRoiPct: 22 });

    expect(res.testedCount).toBeGreaterThan(5);
    expect(res.proposals.length).toBeGreaterThan(0);
    expect(res.proposals[0].investor.roiPct).toBeGreaterThanOrEqual(res.baseline.investor.roiPct - 1);
  });
});

describe('3D Layer Explorer (Presjek zida i krova + Glaser točka rosišta)', () => {
  it('generira sve slojeve vanjskog zida i krova s realnim debljinama, U-vrijednostima i zadarskom cijenom €/m²', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const assemblies = buildLayerExplorerAssemblies(cfg, 'zadar_1');

    expect(assemblies.wall.layers.length).toBeGreaterThanOrEqual(4);
    expect(assemblies.roof.layers.length).toBeGreaterThanOrEqual(4);
    expect(assemblies.wall.totalThicknessMm).toBeGreaterThan(300);
    expect(assemblies.wall.uValue).toBeGreaterThan(0.08);
    expect(assemblies.wall.uValue).toBeLessThan(0.5);
    expect(assemblies.wall.totalCostEurM2InclVat).toBeGreaterThan(80);
    expect(assemblies.roof.totalCostEurM2InclVat).toBeGreaterThan(80);
  });

  it('povećanje debljine kamene vune smanjuje U-vrijednost vanjskog zida u Layer Exploreru', () => {
    const thin = structuredClone(BUILDING_PRESETS.house.config);
    thin.facadeInsulation = 'rockwool_frontrock';
    thin.facadeInsulationThicknessMm = 80;

    const thick = structuredClone(thin);
    thick.facadeInsulationThicknessMm = 200;

    const aThin = buildLayerExplorerAssemblies(thin, 'zadar_2');
    const aThick = buildLayerExplorerAssemblies(thick, 'zadar_2');

    expect(aThick.wall.uValue).toBeLessThan(aThin.wall.uValue);
    expect(aThick.wall.totalThicknessMm).toBeGreaterThan(aThin.wall.totalThicknessMm);
  });
});
