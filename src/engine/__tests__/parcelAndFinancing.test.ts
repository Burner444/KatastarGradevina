import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import { computeProjectCashflow, getDefaultCashflowAssumptions } from '../cashflow';
import { computeCutAndFillReport } from '../cutAndFill';
import {
  buildDefaultFinancingInputs,
  computeFinancingComparison,
  computeMonthlyAnnuity,
} from '../financingCompare';
import { computeGupParcelMetrics, insetPolygonM } from '../geolocation';
import { computeInvestorFeasibility } from '../investor';
import {
  computeParcelSubdivisionReport,
  computePolyAreaM2,
  computePolyCentroid,
  latLngToLocalM,
  localMToLatLng,
  ZADAR_SUBDIVISION_PRESETS,
} from '../parcelSubdivision';
import { evaluateStructure } from '../structural';

describe('Parcelacija, okrupnjavanje i GUP geometrija (Zadar / DGU)', () => {
  it('Shoelace formula točno računa površinu pravokutne i L-oblik čestice (m²)', () => {
    const rect: [number, number][] = [
      [0, 0],
      [30, 0],
      [30, 20],
      [0, 20],
    ];
    expect(computePolyAreaM2(rect)).toBeCloseTo(600, 1);

    const centroid = computePolyCentroid(rect);
    expect(centroid[0]).toBeCloseTo(15, 1);
    expect(centroid[1]).toBeCloseTo(10, 1);

    // L-shape = 30x20 (600) minus 10x10 (100) = 500 m²
    const lShape: [number, number][] = [
      [0, 0],
      [30, 0],
      [30, 10],
      [20, 10],
      [20, 20],
      [0, 20],
    ];
    expect(computePolyAreaM2(lShape)).toBeCloseTo(500, 1);
  });

  it('latLngToLocalM i localMToLatLng čine točnu povratnu geodetsku transformaciju na koordinatama Zadra', () => {
    const originLat = 44.1465;
    const originLng = 15.2068;
    const [dx, dz] = latLngToLocalM(44.1475, 15.2080, originLat, originLng);
    const [latBack, lngBack] = localMToLatLng(dx, dz, originLat, originLng);

    expect(latBack).toBeCloseTo(44.1475, 5);
    expect(lngBack).toBeCloseTo(15.2080, 5);
    expect(Math.hypot(dx, dz)).toBeGreaterThan(100);
    expect(Math.hypot(dx, dz)).toBeLessThan(200);
  });

  it('insetPolygonM ispravno uvlači granice čestice prema unutra za 3m / 5m GUP odmaka', () => {
    const parcel: [number, number][] = [
      [-15, -15],
      [15, -15],
      [15, 15],
      [-15, 15],
    ]; // 30m x 30m = 900 m²
    const buildable = insetPolygonM(parcel, 3, 0, 5);
    const area = computePolyAreaM2(buildable);
    // Width = 30 - 3 - 3 = 24m; Depth = 30 - 5 - 3 = 22m -> 528 m²
    expect(area).toBeCloseTo(528, 0);
  });

  it('computeGupParcelMetrics prepoznaje prekoračenje k_ig kada je zgrada prevelika za malu parcelu', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    cfg.widthM = 16;
    cfg.lengthM = 14; // 224 m² footprint
    cfg.siteLocation = {
      name: 'Zadar — Diklo mala parcela',
      cadastralMunicipality: 'k.o. Diklo',
      parcelNumber: '999/1',
      lat: 44.146,
      lng: 15.206,
      elevationM: 12,
      realSlopeDeg: 2,
      slopeAspectDeg: 225,
      buildingRotationDeg: 0,
      parcelWidthM: 20,
      parcelDepthM: 22, // 440 m² -> k_ig = 224/440 = 0.51 > 0.30!
      setbackM: 3,
      roadSetbackM: 5,
      seaBearingDeg: 230,
      distanceToSeaKm: 0.4,
      hasSeaView: true,
      detectedZadarZone: 'zadar_1',
    };

    const gup = computeGupParcelMetrics(cfg, cfg.siteLocation);
    expect(gup.kig).toBeGreaterThan(0.45);
    expect(gup.kigPass).toBe(false);
  });

  it('parcelacija 1.800 m² u Kožinu na 3 vile čuva površinu (3 gradilišta + pristupni put ≈ ukupna parcela)', () => {
    const preset = ZADAR_SUBDIVISION_PRESETS[0];
    const report = computeParcelSubdivisionReport(
      preset.parcels,
      {
        lotCount: 3,
        roadWidthM: 4.5,
        roadPlacement: 'west',
        direction: 'along_depth',
        landPriceEurM2: preset.landPriceEurM2,
        villaSalePriceEurM2: preset.villaSalePriceEurM2,
        apartmentSalePriceEurM2: preset.apartmentSalePriceEurM2,
      },
      BUILDING_PRESETS.villa.config,
      preset.zadarZone,
    );

    expect(report.lots.length).toBe(3);
    expect(report.roadAreaM2).toBeGreaterThanOrEqual(50);
    const sumLots = report.lots.reduce((s, l) => s + l.areaM2, 0);
    expect(sumLots + report.roadAreaM2).toBeCloseTo(report.totalParcelAreaM2, -1);
    expect(report.villasStrategy.totalNkpM2).toBeGreaterThan(300);
    expect(report.apartmentStrategy.totalNkpM2).toBeGreaterThan(300);
    expect(['villas', 'apartment']).toContain(report.winner);
  });

  it('okrupnjavanje 2 susjedne čestice označava isMerged = true i zbraja obje površine', () => {
    const mergePreset = ZADAR_SUBDIVISION_PRESETS.find((p) => p.parcels.length >= 2)!;
    expect(mergePreset).toBeDefined();

    const report = computeParcelSubdivisionReport(
      mergePreset.parcels,
      {
        lotCount: 2,
        roadWidthM: 4.0,
        roadPlacement: 'north',
        direction: 'along_width',
        landPriceEurM2: mergePreset.landPriceEurM2,
        villaSalePriceEurM2: mergePreset.villaSalePriceEurM2,
        apartmentSalePriceEurM2: mergePreset.apartmentSalePriceEurM2,
      },
      BUILDING_PRESETS.villa.config,
      mergePreset.zadarZone,
    );

    expect(report.isMerged).toBe(true);
    const rawSum = mergePreset.parcels.reduce((s, p) => s + p.areaM2, 0);
    expect(report.totalParcelAreaM2).toBeGreaterThan(rawSum * 0.85);
    expect(report.apartmentStrategy.configToLoad.multiUnit?.enabled).toBe(true);
  });

  it('preuska parcelacija na 4 gradilišta na maloj parceli uredno označava allLotsLegal = false', () => {
    const preset = ZADAR_SUBDIVISION_PRESETS[0];
    // Shrink polygon to ~1000 m² so 4 lots + road fall under 400 m² minimum!
    const tinyParcel = {
      ...preset.parcels[0],
      areaM2: 1000,
      polygonLatLng: [
        [44.1550, 15.1900],
        [44.1550, 15.1904],
        [44.1553, 15.1904],
        [44.1553, 15.1900],
      ] as [number, number][],
    };

    const report = computeParcelSubdivisionReport(
      [tinyParcel],
      {
        lotCount: 4,
        roadWidthM: 4.5,
        roadPlacement: 'west',
        direction: 'along_depth',
        landPriceEurM2: 220,
        villaSalePriceEurM2: 4200,
        apartmentSalePriceEurM2: 3600,
      },
      BUILDING_PRESETS.villa.config,
      'zadar_3',
    );

    expect(report.allLotsLegal).toBe(false);
    expect(report.villasStrategy.legalPass).toBe(false);
  });
});

describe('Cut & Fill (Iskop u zadarskom kršu & AB potporni zidovi)', () => {
  it('nagib terena 12° stvara znatno veći volumen iskopa kamena i AB potpornih zidova nego ravna parcela 0°', () => {
    const flat = structuredClone(BUILDING_PRESETS.house.config);
    flat.hasBasement = false;
    flat.terrainSlopeDeg = 0;
    flat.siteLocation = undefined;

    const sloped = structuredClone(flat);
    sloped.terrainSlopeDeg = 12;

    const rFlat = computeCutAndFillReport(flat);
    const rSloped = computeCutAndFillReport(sloped);

    expect(rSloped.totalCutM3).toBeGreaterThan(rFlat.totalCutM3 * 1.25);
    expect(rSloped.totalFillM3).toBeGreaterThan(rFlat.totalFillM3);
    expect(rSloped.retainingWalls.length).toBeGreaterThan(0);
    expect(rSloped.totalInclVatEur).toBeGreaterThan(rFlat.totalInclVatEur);
  });
});

describe('Usporedba financiranja (Gotovina vs. Stambeni vs. Projektni kredit) & Cash-Flow', () => {
  it('PMT formula za mjesečni anuitet je matematički točna (200.000 € @ 3.6% na 20 god. ≈ 1.170 €/mj.)', () => {
    const pmt = computeMonthlyAnnuity(200_000, 3.6, 20);
    expect(pmt).toBeGreaterThan(1168);
    expect(pmt).toBeLessThan(1172);

    // 0% kamata = točno glavnica / broj mjeseci
    expect(computeMonthlyAnnuity(120_000, 0, 10)).toBeCloseTo(1000, 2);
  });

  it('Gotovina ima 0 € troška financiranja, dok Stambeni i Projektni kredit povećavaju Cash-on-Cash ROI polugom', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_1', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');
    const cfAssump = getDefaultCashflowAssumptions(cfg, inv);
    const cfReport = computeProjectCashflow(cfg, bom, inv, cfAssump);

    const inputs = buildDefaultFinancingInputs(cfg, bom, inv, cfReport, 'zadar_1');
    inputs.grossSaleValueEur = Math.round(inputs.totalInvestmentEur * 1.38); // zdrava zadarska marža 38%
    inputs.equitySharePct = 25;

    const report = computeFinancingComparison(inputs, cfReport);
    const [cash, housing, project] = report.scenarios;

    expect(cash.totalFinancingCostEur).toBe(0);
    expect(cash.loanAmountEur).toBe(0);
    expect(housing.loanAmountEur).toBeGreaterThan(0);
    expect(project.loanAmountEur).toBeGreaterThan(0);

    // Poluga: Cash-on-Cash ROI kod kredita mora biti osjetno veći od 100% Gotovine!
    expect(housing.cashOnCashRoiPct).toBeGreaterThan(cash.cashOnCashRoiPct);
    expect(project.cashOnCashRoiPct).toBeGreaterThan(cash.cashOnCashRoiPct);
    expect(housing.leverageMultiplier).toBeGreaterThan(1.3);
    expect(project.leverageMultiplier).toBeGreaterThan(1.3);

    // Apsolutna neto dobit u € je najveća kod Gotovine (jer nema kamata)
    expect(cash.netProfitEur).toBeGreaterThan(housing.netProfitEur);
    expect(cash.netProfitEur).toBeGreaterThan(project.netProfitEur);
  });

  it('Stres-test (+1.5% kamate i +4 mj. kašnjenja) povećava kamatni trošak oba kredita, a Gotovinu ostavlja na 0 €', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_2', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_2');
    const cfAssump = getDefaultCashflowAssumptions(cfg, inv);
    const cfReport = computeProjectCashflow(cfg, bom, inv, cfAssump);

    const baseInputs = buildDefaultFinancingInputs(cfg, bom, inv, cfReport, 'zadar_2');
    baseInputs.stressTestActive = false;

    const stressInputs = { ...baseInputs, stressTestActive: true };

    const repBase = computeFinancingComparison(baseInputs, cfReport);
    const repStress = computeFinancingComparison(stressInputs, cfReport);

    expect(repStress.scenarios[0].totalFinancingCostEur).toBe(0);
    expect(repStress.scenarios[1].constructionInterestEur).toBeGreaterThan(
      repBase.scenarios[1].constructionInterestEur,
    );
    expect(repStress.scenarios[2].constructionInterestEur).toBeGreaterThan(
      repBase.scenarios[2].constructionInterestEur,
    );
    expect(repStress.effectiveProjectMonths).toBeGreaterThan(repBase.effectiveProjectMonths);
  });

  it('kapare kupaca u pretprodaji (presale) smanjuju potrebni projektni kredit i trošak kamata', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_2', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_2');
    const cfAssump = { ...getDefaultCashflowAssumptions(cfg, inv), presaleSharePct: 70 };
    const cfReport = computeProjectCashflow(cfg, bom, inv, cfAssump);

    const noPresale = buildDefaultFinancingInputs(cfg, bom, inv, cfReport, 'zadar_2');
    noPresale.usePresalesInProjectLoan = false;
    const withPresale = { ...noPresale, usePresalesInProjectLoan: true };

    const rNo = computeFinancingComparison(noPresale, cfReport);
    const rYes = computeFinancingComparison(withPresale, cfReport);

    expect(rYes.scenarios[2].loanAmountEur).toBeLessThan(rNo.scenarios[2].loanAmountEur);
    expect(rYes.scenarios[2].constructionInterestEur).toBeLessThan(
      rNo.scenarios[2].constructionInterestEur,
    );
  });

  it('Hold & Rent način računa DSCR pokriće rate i godišnji neto cash-flow iz najma', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_1', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');
    const cfReport = computeProjectCashflow(cfg, bom, inv, getDefaultCashflowAssumptions(cfg, inv));

    const inputs = buildDefaultFinancingInputs(cfg, bom, inv, cfReport, 'zadar_1');
    inputs.exitStrategy = 'hold_and_rent';
    inputs.annualNetRentalIncomeEur = 72_000;

    const rep = computeFinancingComparison(inputs, cfReport);
    expect(rep.scenarios[1].dscr).not.toBeNull();
    expect(rep.scenarios[1].dscr!).toBeGreaterThan(1.0);
    expect(rep.scenarios[0].annualNetCashflowHoldEur).toBe(72_000);
  });

  it('Gantogram gradnje u priobalnom Zadru poštuje ljetnu zabranu radova (15.06. – 15.09.)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    cfg.climateZone = 'coastal';
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_1' });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');

    const withBan = computeProjectCashflow(cfg, bom, inv, {
      ...getDefaultCashflowAssumptions(cfg, inv),
      respectZadarSummerBan: true,
    });
    const noBan = computeProjectCashflow(cfg, bom, inv, {
      ...getDefaultCashflowAssumptions(cfg, inv),
      respectZadarSummerBan: false,
    });

    expect(withBan.summerBanMonthsCount).toBeGreaterThan(0);
    expect(noBan.summerBanMonthsCount).toBe(0);
    expect(withBan.totalMonths).toBeGreaterThanOrEqual(noBan.totalMonths);
  });
});
