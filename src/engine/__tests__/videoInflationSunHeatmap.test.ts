import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import {
  evaluateTourCameraFrame,
  resolveVideoDimensions,
  VIDEO_TOUR_MODES,
} from '../../scene/videoTourRecorder';
import { computeBom } from '../bom';
import { computeProjectCashflow, getDefaultCashflowAssumptions } from '../cashflow';
import {
  buildPriceOverridesFromInflation,
  computeCostInflationReport,
  DEFAULT_INFLATION_ASSUMPTIONS,
} from '../costInflation';
import { computeInvestorFeasibility } from '../investor';
import { evaluateStructure } from '../structural';
import { computeSunHoursHeatmap } from '../sunHoursHeatmap';

describe('Cjenovni alarmi & Indeks inflacije materijala (Break-Even)', () => {
  it('pri 0% inflacije daje točno 0 € odstupanja i osnovnu neto dobit iz elaborata', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), { zadarZone: 'zadar_1' });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');
    const cf = computeProjectCashflow(cfg, bom, inv, getDefaultCashflowAssumptions(cfg, inv));

    const rep = computeCostInflationReport(bom, inv, cf, DEFAULT_INFLATION_ASSUMPTIONS);

    expect(rep.costDeltaEur).toBe(0);
    expect(rep.effectiveConstructionDeltaPct).toBe(0);
    expect(rep.adjustedConstructionGrandTotalEur).toBe(Math.round(bom.grandTotalEur));
    expect(rep.curve.length).toBe(15); // -10% to +25% step 2.5%
    expect(rep.buckets.length).toBe(4);
  });

  it('poskupljenje od +15% podiže troškovnik, smanjuje profit/ROI i diže Cash-Flow vršni kapital', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), { zadarZone: 'zadar_2' });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_2');
    const cf = computeProjectCashflow(cfg, bom, inv, getDefaultCashflowAssumptions(cfg, inv));

    const rep0 = computeCostInflationReport(bom, inv, cf, DEFAULT_INFLATION_ASSUMPTIONS);
    const rep15 = computeCostInflationReport(bom, inv, cf, {
      ...DEFAULT_INFLATION_ASSUMPTIONS,
      globalDeltaPct: 15,
    });

    expect(rep15.costDeltaEur).toBeGreaterThan(30_000);
    expect(rep15.adjustedNetProfitEur).toBeLessThan(rep0.adjustedNetProfitEur);
    expect(rep15.adjustedRoiPct).toBeLessThan(rep0.adjustedRoiPct);
    expect(rep15.adjustedPeakCapitalEur).toBeGreaterThan(rep0.adjustedPeakCapitalEur);
  });

  it('probijanje točke pucanja (Break-Even) aktivira CRVENI cjenovni alarm (danger)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), { zadarZone: 'zadar_1' });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');
    const cf = computeProjectCashflow(cfg, bom, inv, getDefaultCashflowAssumptions(cfg, inv));

    // Push inflation well beyond break-even point
    const rep0 = computeCostInflationReport(bom, inv, cf, DEFAULT_INFLATION_ASSUMPTIONS);
    const shockPct = Math.ceil(rep0.breakEvenInflationPct + 12);

    const repShock = computeCostInflationReport(bom, inv, cf, {
      ...DEFAULT_INFLATION_ASSUMPTIONS,
      globalDeltaPct: Math.min(50, Math.max(25, shockPct)),
    });

    expect(repShock.adjustedNetProfitEur).toBeLessThanOrEqual(0);
    expect(repShock.alarmSeverity).toBe('danger');
  });

  it('buildPriceOverridesFromInflation generira nove jedinične cijene bez diranja F0 komunalnih doprinosa', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), {
      zadarZone: 'zadar_2',
      includePermitsAndUtilities: true,
    });

    const overrides = buildPriceOverridesFromInflation(bom, {
      ...DEFAULT_INFLATION_ASSUMPTIONS,
      globalDeltaPct: 10,
    });

    expect(Object.keys(overrides).length).toBeGreaterThan(15);
    expect(overrides['0.02']).toBeUndefined(); // Komunalni doprinos nije diran!
    expect(overrides['0.03']).toBeUndefined(); // Vodni doprinos nije diran!
  });
});

describe('3D Sun-Hours Heatmap (Bazen & Terasa — Srpanj vs. Prosinac + OSM susjedi)', () => {
  it('ljetni (Srpanj) Sun-Hours na bazenu u Zadru znatno je veći od zimskog (Prosinac)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    cfg.hasPool = true;
    cfg.climateZone = 'coastal';

    const summer = computeSunHoursHeatmap(cfg, 'summer');
    const winter = computeSunHoursHeatmap(cfg, 'winter');

    expect(summer.cells.length).toBeGreaterThan(100);
    expect(summer.poolAvgHours).toBeGreaterThan(winter.poolAvgHours * 1.4);
    expect(summer.poolAvgHours).toBeGreaterThan(6.5);
    expect(summer.wellSunlitPct).toBeGreaterThan(50);
  });

  it('visoka južna susjedna zgrada iz OSM-a mjerljivo smanjuje sate direktnog sunca na bazenu', () => {
    const clean = structuredClone(BUILDING_PRESETS.villa.config);
    clean.hasPool = true;
    clean.siteLocation = undefined;

    const shadowed = structuredClone(clean);
    shadowed.siteLocation = {
      name: 'Zadar — Test sjene',
      cadastralMunicipality: 'k.o. Diklo',
      parcelNumber: '100/1',
      lat: 44.145,
      lng: 15.207,
      elevationM: 12,
      realSlopeDeg: 0,
      slopeAspectDeg: 180,
      buildingRotationDeg: 0,
      parcelWidthM: 25,
      parcelDepthM: 30,
      setbackM: 3,
      seaBearingDeg: 230,
      distanceToSeaKm: 0.4,
      hasSeaView: true,
      detectedZadarZone: 'zadar_1',
      showNeighborsIn3D: true,
      neighborBuildings: [
        {
          id: 'tall_south_neighbor',
          // Large 18m tall building immediately South (+Z) of the pool
          footprintWorldM: [
            [-12, 16],
            [12, 16],
            [12, 26],
            [-12, 26],
          ],
          heightM: 18,
          distanceM: 21,
          bearingDeg: 180,
        },
      ],
    };

    const rClean = computeSunHoursHeatmap(clean, 'winter');
    const rShadow = computeSunHoursHeatmap(shadowed, 'winter');

    expect(rShadow.neighborShadowLossHours).toBeGreaterThan(rClean.neighborShadowLossHours);
    expect(rShadow.poolAvgHours).toBeLessThan(rClean.poolAvgHours);
  });
});

describe('Automatski 3D Video Obilazak (360° Turntable / Dan→Noć Reels)', () => {
  it('resolveVideoDimensions vraća točne dimenzije za 16:9 Njuškalo i 9:16 Instagram Reels', () => {
    expect(resolveVideoDimensions('landscape_16_9')).toEqual({ width: 1280, height: 720 });
    expect(resolveVideoDimensions('reels_9_16')).toEqual({ width: 720, height: 1280 });
    expect(VIDEO_TOUR_MODES.length).toBe(3);
  });

  it('day_to_night_led glatko pomiče sat sunca od podneva do noći i pali nightBlend u zadnjoj trećini', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const start = evaluateTourCameraFrame(0, 'day_to_night_led', cfg, 8.2);
    const mid = evaluateTourCameraFrame(0.5, 'day_to_night_led', cfg, 8.2);
    const end = evaluateTourCameraFrame(1.0, 'day_to_night_led', cfg, 8.2);

    expect(start.sunHour).toBeLessThan(13);
    expect(start.nightBlend).toBe(0);
    expect(mid.sunHour).toBeGreaterThan(16);
    expect(end.sunHour).toBeGreaterThan(20.5);
    expect(end.nightBlend).toBe(1);
  });

  it('drone_reveal započinje nisko uz bazen (~2 m) i diže se u ptičju perspektivu (> 10 m)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const f0 = evaluateTourCameraFrame(0, 'drone_reveal', cfg, 8.0);
    const f1 = evaluateTourCameraFrame(1, 'drone_reveal', cfg, 8.0);

    expect(f0.pos[1]).toBeLessThan(3);
    expect(f1.pos[1]).toBeGreaterThan(11);
  });
});
