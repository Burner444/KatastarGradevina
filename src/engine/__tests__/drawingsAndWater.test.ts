import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import { evaluateBuildingPhysics } from '../buildingPhysics';
import { evaluateDalmatianWater } from '../dalmatianWater';
import { evaluateStructure } from '../structural';
import {
  buildTechnicalDrawingPackage,
  generateTechnicalDxf,
} from '../technicalDrawings';

describe('2D Technical Drawings (SVG / AutoCAD DXF / A3 1:100) & Dalmatian Water Module', () => {
  it('generates complete 1:100 floorplans, 4 elevations, and section A-A SVGs', () => {
    const config = structuredClone(BUILDING_PRESETS.villa.config);
    const structural = evaluateStructure(config);
    const physics = evaluateBuildingPhysics(config);
    const bom = computeBom(config, structural);

    const pkg = buildTechnicalDrawingPackage(config, structural, bom, physics);

    expect(pkg.floorplanSvgs).toHaveLength(config.floors);
    expect(pkg.floorplanSvgs[0].svg).toContain('<svg');
    expect(pkg.floorplanSvgs[0].svg).toContain('TLOCRT PRIZEMLJA');
    expect(pkg.floorplanSvgs[0].svg).toContain('M 1:100');
    expect(pkg.elevationsSvg).toContain('JUŽNO PROČELJE');
    expect(pkg.elevationsSvg).toContain('SJEVERNO PROČELJE');
    expect(pkg.elevationsSvg).toContain('ISTOČNO PROČELJE');
    expect(pkg.elevationsSvg).toContain('ZAPADNO PROČELJE');
    expect(pkg.sectionSvg).toContain('PRESJEK A–A');
    expect(pkg.sectionSvg).toContain('±0.00');
    expect(pkg.elevationLevelsM.length).toBeGreaterThanOrEqual(3);
  });

  it('exports valid ASCII AutoCAD DXF with WALLS, ROOF, DIMS, and TEXT layers', () => {
    const config = structuredClone(BUILDING_PRESETS.house.config);
    const dxf = generateTechnicalDxf(config);

    expect(dxf).toContain('SECTION\n2\nHEADER');
    expect(dxf).toContain('SECTION\n2\nENTITIES');
    expect(dxf).toContain('WALLS');
    expect(dxf).toContain('ROOF');
    expect(dxf).toContain('DIMS');
    expect(dxf).toContain('TLOCRT PRIZEMLJA');
    expect(dxf.trim().endsWith('EOF')).toBe(true);
  });

  it('calculates Zadar rainfall yield, summer irrigation autonomy & karst rock excavation cost', () => {
    const baseCfg = structuredClone(BUILDING_PRESETS.villa.config);
    const baseStruct = evaluateStructure(baseCfg);
    const baseBom = computeBom(baseCfg, baseStruct);

    const karstCfg = structuredClone(baseCfg);
    karstCfg.dalmatianWater = {
      enabled: true,
      rainwaterCisternEnabled: true,
      cisternVolumeM3: 20,
      wastewaterSystem: 'bio_purifier',
      bioPurifierCapacityEs: 6,
      soakawayPitEnabled: true,
      oilSeparatorEnabled: true,
      karstRockExcavation: true,
    };

    const report = evaluateDalmatianWater(karstCfg);
    expect(report.catchmentAreaM2).toBeGreaterThan(80);
    expect(report.annualRainYieldM3).toBeGreaterThan(50);
    expect(report.peakStormLitersPerMin).toBeGreaterThan(60);
    expect(report.summerIrrigationDays).toBeGreaterThan(15);
    expect(report.excavationRateEurM3).toBe(115);
    expect(report.totalExclVatEur).toBeGreaterThan(10_000);

    // Enabling Dalmatian water module must increase real BOM turnkey cost!
    const karstBom = computeBom(karstCfg, evaluateStructure(karstCfg));
    expect(karstBom.turnkeyWithVatEur).toBeGreaterThan(baseBom.turnkeyWithVatEur + 10_000);
    expect(karstBom.items.some((it) => it.code === '1.07')).toBe(true);
    expect(karstBom.items.some((it) => it.code === '2.04')).toBe(true);
    expect(karstBom.items.some((it) => it.code === '8.16')).toBe(true);
  });

  it('reduces excavation cost when switching from karst rock (115 €/m³) to soil (32 €/m³)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    cfg.dalmatianWater = {
      enabled: true,
      rainwaterCisternEnabled: true,
      cisternVolumeM3: 15,
      wastewaterSystem: 'bio_purifier',
      bioPurifierCapacityEs: 6,
      soakawayPitEnabled: true,
      oilSeparatorEnabled: false,
      karstRockExcavation: true,
    };
    const rockRep = evaluateDalmatianWater(cfg);

    cfg.dalmatianWater.karstRockExcavation = false;
    const soilRep = evaluateDalmatianWater(cfg);

    expect(rockRep.excavationCostEur).toBeGreaterThan(soilRep.excavationCostEur * 3);
  });
});
