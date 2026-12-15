import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { evaluateBuildingPhysics } from '../buildingPhysics';
import { computeMaxClearSpanM, evaluateStructure } from '../structural';
import type { BuildingTypeId } from '../../types/building';

const ALL_PRESET_IDS: BuildingTypeId[] = [
  'house',
  'villa',
  'apartment',
  'apartment_6f',
  'bungalow',
  'clt_house',
  'steel_hall',
];

describe('Eurokod statika (EC1 / EC2 / EC6 / EC7 / EC8)', () => {
  it('svi ugrađeni predlošci zgrada daju valjane pozitivne statičke veličine bez NaN', () => {
    for (const id of ALL_PRESET_IDS) {
      const cfg = structuredClone(BUILDING_PRESETS[id].config);
      const report = evaluateStructure(cfg);

      expect(report.totalDeadLoadKn).toBeGreaterThan(200);
      expect(report.totalBuildingMassTons).toBeGreaterThan(20);
      expect(report.seismicBaseShearKn).toBeGreaterThan(0);
      expect(report.seismicShearCapacityKn).toBeGreaterThan(0);
      expect(report.foundationContactStressKpa).toBeGreaterThan(0);
      expect(report.soilAllowableStressKpa).toBeGreaterThan(0);
      expect(report.maxClearSpanM).toBeGreaterThan(1.5);
      expect(Number.isFinite(report.estimatedInterStoreyDriftPct)).toBe(true);
      expect(report.checks.length).toBeGreaterThan(2);
    }
  });

  it('Zadarska / Dalmatinska potresna zona ima veće potresno opterećenje od Slavonije', () => {
    const baseZadar = structuredClone(BUILDING_PRESETS.villa.config);
    baseZadar.seismicZone = 'dalmatia';
    const baseSlavonia = structuredClone(BUILDING_PRESETS.villa.config);
    baseSlavonia.seismicZone = 'slavonia';

    const repZadar = evaluateStructure(baseZadar);
    const repSlavonia = evaluateStructure(baseSlavonia);

    expect(repZadar.seismicBaseShearKn).toBeGreaterThan(repSlavonia.seismicBaseShearKn * 1.6);
  });

  it('izbacuje tvrdu Eurokod 8 grešku ako nedostaju vertikalni AB serklaži kod zidane kuće u Dalmaciji', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    cfg.seismicZone = 'dalmatia';
    cfg.tieColumnRebar = 'none';

    const report = evaluateStructure(cfg);
    const tieCheck = report.checks.find((c) => c.id === 'tie-columns-missing');

    expect(tieCheck).toBeDefined();
    expect(tieCheck?.status).toBe('error');
  });

  it('prijavljuje statičku grešku / upozorenje kod pretankog nosivog zida (11.5 cm pregradna cigla kao nosiva)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    cfg.masonry = 'porotherm_115_trap';

    const report = evaluateStructure(cfg);
    const wallCheck = report.checks.find((c) => c.id === 'masonry-min-thickness');

    expect(wallCheck).toBeDefined();
    expect(wallCheck?.status).toBe('error');
  });

  it('prepoznaje preveliko naprezanje tla ili potrebu za dubljim temeljenjem na mekom tlu klase D za 6-etažnu zgradu', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment_6f.config);
    cfg.soilClass = 'D';
    cfg.foundationType = 'strip';
    cfg.stripWidthMm = 500;

    const report = evaluateStructure(cfg);
    expect(report.foundationContactStressKpa).toBeGreaterThan(report.soilAllowableStressKpa);
    const soilErr = report.checks.some(
      (c) => (c.id === 'soil-bearing' || c.id === 'foundation-type') && c.status === 'error',
    );
    expect(soilErr).toBe(true);
  });

  it('prepoznaje preveliki raspon / pretanku AB ploču prema Eurokodu 2 (l/d progib)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    cfg.widthM = 14;
    cfg.lengthM = 12;
    cfg.floorplan.internalWalls = [];
    cfg.floorplan.columns = [];
    cfg.slabThicknessMm = 140;

    const span = computeMaxClearSpanM(cfg);
    expect(span).toBeGreaterThan(8);

    const report = evaluateStructure(cfg);
    const slabCheck = report.checks.find((c) => c.id === 'slab-span-deflection');
    expect(slabCheck).toBeDefined();
    expect(['error', 'warning']).toContain(slabCheck?.status);
  });

  it('CLT drvena kuća ima osjetno manju masu od klasične AB/zidane kuće istih dimenzija', () => {
    const clt = structuredClone(BUILDING_PRESETS.clt_house.config);
    const brick = structuredClone(BUILDING_PRESETS.clt_house.config);
    brick.masonry = 'ab_zid_250';
    brick.slabType = 'rc_monolithic';

    const repClt = evaluateStructure(clt);
    const repBrick = evaluateStructure(brick);

    expect(repClt.totalBuildingMassTons).toBeLessThan(repBrick.totalBuildingMassTons);
  });

  it('planinska klimatska zona povećava opterećenje snijegom na krovu u odnosu na priobalni Zadar', () => {
    const coastal = structuredClone(BUILDING_PRESETS.house.config);
    coastal.climateZone = 'coastal';
    const mountain = structuredClone(BUILDING_PRESETS.house.config);
    mountain.climateZone = 'mountain';

    expect(evaluateStructure(mountain).snowLoadKnM2).toBeGreaterThan(
      evaluateStructure(coastal).snowLoadKnM2 * 2,
    );
  });
});

describe('Građevinska fizika, nZEB A+ i Glaser kondenzacija', () => {
  it('Zadarska luksuzna vila s ETICS izolacijom i troslojnim staklom zadovoljava stroge nZEB granice', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    cfg.climateZone = 'coastal';
    cfg.facadeInsulation = 'rockwool_frontrock';
    cfg.facadeInsulationThicknessMm = 160;
    cfg.glazing = 'triple_lowe_44';

    const phys = evaluateBuildingPhysics(cfg);

    expect(phys.uWall).toBeLessThanOrEqual(phys.uWallLimit);
    expect(phys.uRoof).toBeLessThanOrEqual(phys.uRoofLimit);
    expect(phys.uWindow).toBeLessThanOrEqual(phys.uWindowLimit);
    expect(phys.nzebPass).toBe(true);
    expect(['A+', 'A']).toContain(phys.energyClass);
    expect(phys.condensationRisk).toBe('none');
  });

  it('uklanjanje fasadne toplinske izolacije drastično pogoršava U-vrijednost zida i godišnji trošak grijanja', () => {
    const insulated = structuredClone(BUILDING_PRESETS.house.config);
    insulated.facadeInsulation = 'rockwool_frontrock';
    insulated.facadeInsulationThicknessMm = 160;

    const bare = structuredClone(BUILDING_PRESETS.house.config);
    bare.facadeInsulation = 'none';
    bare.facadeInsulationThicknessMm = 0;

    const pIns = evaluateBuildingPhysics(insulated);
    const pBare = evaluateBuildingPhysics(bare);

    expect(pBare.uWall).toBeGreaterThan(pIns.uWall * 2.2);
    expect(pBare.annualHeatingCostEur).toBeGreaterThan(pIns.annualHeatingCostEur * 1.4);
  });

  it('troslojno akustično staklo poboljšava zvučnu izolaciju fasade (Rw dB) u odnosu na dvoslojno', () => {
    const dbl = structuredClone(BUILDING_PRESETS.villa.config);
    dbl.glazing = 'double_lowe';
    const acoustic = structuredClone(BUILDING_PRESETS.villa.config);
    acoustic.glazing = 'triple_acoustic_45db';

    const pDbl = evaluateBuildingPhysics(dbl);
    const pAc = evaluateBuildingPhysics(acoustic);

    expect(pAc.windowRwDb).toBeGreaterThan(pDbl.windowRwDb);
    expect(pAc.facadeRwDb).toBeGreaterThanOrEqual(pDbl.facadeRwDb);
  });

  it('Glaser slojevi zida imaju smislen pad temperature od interijera prema eksterijeru', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const phys = evaluateBuildingPhysics(cfg);

    expect(phys.wallLayers.length).toBeGreaterThanOrEqual(3);
    const first = phys.wallLayers[0];
    const last = phys.wallLayers[phys.wallLayers.length - 1];
    expect(first.tempStartC).toBeGreaterThan(last.tempEndC);
    expect(phys.phaseShiftHours).toBeGreaterThan(4);
  });

  it('dizalica topline (Daikin) daje niži godišnji trošak grijanja od plinskog kondenzacijskog kotla', () => {
    const hp = structuredClone(BUILDING_PRESETS.house.config);
    hp.hvacSystem = 'heat_pump_daikin';
    const gas = structuredClone(BUILDING_PRESETS.house.config);
    gas.hvacSystem = 'gas_condensing';

    const pHp = evaluateBuildingPhysics(hp);
    const pGas = evaluateBuildingPhysics(gas);

    expect(pHp.annualHeatingCostEur).toBeLessThan(pGas.annualHeatingCostEur);
  });
});
