import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeDimensionMetrics } from '../../scene/buildDimensionLines3D';
import { buildSceneStructureKey, getNightKelvinPalette } from '../../scene/liveVisualPatch';
import type { BuildingConfig } from '../../types/building';

describe('0.1 ms Live Visual Patch & 3D Architectural Dimensions', () => {
  it('keeps sceneStructureKey identical when only live-patch visual fields change', () => {
    const base: BuildingConfig = structuredClone(BUILDING_PRESETS.villa.config);
    const baseKey = buildSceneStructureKey(base);

    const visualOnlyEdit: BuildingConfig = {
      ...base,
      facadeColorHex: '#d9c6b0',
      windowColor: 'golden_oak',
      interiorWallColorHex: '#ebe3d5',
      shadingDropRatio: 0.85,
      nightLighting: {
        kelvin: 4000,
        facadeLed: false,
        poolLed: true,
        gardenBollards: false,
      },
      floorplan: {
        ...base.floorplan,
        openings: base.floorplan.openings.map((o, idx) =>
          idx === 0 ? { ...o, slideOpenRatio: 0.9 } : o,
        ),
      },
    };

    expect(buildSceneStructureKey(visualOnlyEdit)).toBe(baseKey);
  });

  it('invalidates sceneStructureKey immediately when structural geometry changes', () => {
    const base: BuildingConfig = structuredClone(BUILDING_PRESETS.villa.config);
    const baseKey = buildSceneStructureKey(base);

    expect(buildSceneStructureKey({ ...base, widthM: base.widthM + 1 })).not.toBe(baseKey);
    expect(buildSceneStructureKey({ ...base, hasPool: !base.hasPool })).not.toBe(baseKey);
    expect(buildSceneStructureKey({ ...base, balconyRailing: 'steel_bars' })).not.toBe(baseKey);
  });

  it('resolves distinct 2700K / 3000K / 4000K Night LED palettes', () => {
    const k2700 = getNightKelvinPalette(2700);
    const k3000 = getNightKelvinPalette(3000);
    const k4000 = getNightKelvinPalette(4000);
    expect(k2700.emissive).not.toBe(k4000.emissive);
    expect(k3000.point).not.toBe(k4000.point);
  });

  it('computes accurate 3D outer dimensions and parcel setbacks from DGU custom polygons', () => {
    const base: BuildingConfig = structuredClone(BUILDING_PRESETS.villa.config);
    const customCfg: BuildingConfig = {
      ...base,
      widthM: 12,
      lengthM: 10,
      siteLocation: {
        name: 'Zadar — Diklo',
        cadastralMunicipality: 'k.o. Diklo',
        parcelNumber: '1248/3',
        lat: 44.135,
        lng: 15.205,
        elevationM: 18,
        realSlopeDeg: 4,
        slopeAspectDeg: 215,
        buildingRotationDeg: 0,
        parcelWidthM: 22,
        parcelDepthM: 26,
        setbackM: 3.0,
        roadSetbackM: 5.0,
        seaBearingDeg: 220,
        distanceToSeaKm: 0.4,
        hasSeaView: true,
        detectedZadarZone: 'zadar_1',
        parcelPolygonWorldM: [
          [-10, -13],
          [10, -13],
          [10, 13],
          [-10, 13],
        ],
      },
    };

    const dims = computeDimensionMetrics(customCfg, 6.2, 8.6, 0.16);
    expect(dims.widthM).toBeCloseTo(12.32, 2);
    expect(dims.lengthM).toBeCloseTo(10.32, 2);
    expect(dims.eaveHeightM).toBe(6.2);
    expect(dims.ridgeHeightM).toBe(8.6);
    expect(dims.setbacksM.east).toBeCloseTo((20 - 12.32) / 2, 1);
    expect(dims.setbacksM.north).toBeCloseTo((26 - 10.32) / 2, 1);
  });
});
