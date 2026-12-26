import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import { evaluateBuildingPhysics } from '../buildingPhysics';
import {
  computeUnderlayCalibration,
  extractEmbeddedJpegFromPdfBytes,
} from '../floorplanUnderlay';
import { generateIfc4Model } from '../ifcExporter';
import { getQuickMaterialPaletteForPart } from '../materialPicker3d';
import { evaluateStructure } from '../structural';

describe('Architectural WOW Suite: 3D Material Picker (#1), Floorplan Underlay (#9), and IFC 4 BIM Export (#12)', () => {
  it('#1 generates live BOM price-delta swatches for every major 3D building layer', () => {
    const config = structuredClone(BUILDING_PRESETS.villa.config);

    for (const part of [
      'foundation',
      'waterproofing',
      'wall',
      'slab',
      'roof',
      'window',
      'facade',
      'hvac',
    ] as const) {
      const palette = getQuickMaterialPaletteForPart(config, part);
      expect(palette).not.toBeNull();
      expect(palette!.swatches.length).toBeGreaterThanOrEqual(4);
      expect(palette!.swatches.some((s) => s.selected)).toBe(true);
      expect(palette!.swatches.every((s) => Number.isFinite(s.priceDeltaEur))).toBe(true);
    }
  });

  it('#9 calibrates 2-point underlay wall measurement into exact scale & 3D dimensions', () => {
    // User clicked an 8.0 m segment on screen, real wall is 10.0 m -> 1.25x ratio
    const cal = computeUnderlayCalibration(
      { x: 1.0, y: 2.0 },
      { x: 9.0, y: 2.0 },
      10.0,
      1.0,
      12.0,
      10.0,
    );
    expect(cal).not.toBeNull();
    expect(cal!.measuredDrawingM).toBe(8.0);
    expect(cal!.scaleCorrectionRatio).toBe(1.25);
    expect(cal!.recommendedScaleFactor).toBe(1.25);
    expect(cal!.recommendedWidthM).toBe(15.0);
    expect(cal!.recommendedLengthM).toBe(12.5);
  });

  it('#9 extracts embedded JPEG streams from scanned PDF bytes safely', () => {
    const fakePdf = new Uint8Array(4096);
    fakePdf.set([0x25, 0x50, 0x44, 0x46], 0); // %PDF
    fakePdf.set([0xff, 0xd8, 0xff, 0xe0], 200); // JPEG SOI
    fakePdf.set([0xff, 0xd9], 3500); // JPEG EOI

    const jpg = extractEmbeddedJpegFromPdfBytes(fakePdf);
    expect(jpg).not.toBeNull();
    expect(jpg!.length).toBe(3502 - 200);
    expect(jpg![0]).toBe(0xff);
    expect(jpg![1]).toBe(0xd8);
    expect(jpg![jpg!.length - 2]).toBe(0xff);
    expect(jpg![jpg!.length - 1]).toBe(0xd9);
  });

  it('#12 generates a valid ISO-10303-21 IFC4 BIM model with hierarchy, openings, spaces & Psets', () => {
    const config = structuredClone(BUILDING_PRESETS.villa.config);
    const structural = evaluateStructure(config);
    const physics = evaluateBuildingPhysics(config);
    const bom = computeBom(config, structural);

    const res = generateIfc4Model(config, structural, physics, bom);

    expect(res.filename.endsWith('.ifc')).toBe(true);
    expect(res.content.startsWith('ISO-10303-21;')).toBe(true);
    expect(res.content).toContain("FILE_SCHEMA(('IFC4'));");
    expect(res.content).toContain('IFCPROJECT(');
    expect(res.content).toContain('IFCSITE(');
    expect(res.content).toContain('IFCBUILDING(');
    expect(res.content).toContain('IFCBUILDINGSTOREY(');
    expect(res.content).toContain('IFCFOOTING(');
    expect(res.content).toContain('IFCWALLSTANDARDCASE(');
    expect(res.content).toContain('IFCOPENINGELEMENT(');
    expect(res.content).toContain('IFCRELVOIDSELEMENT(');
    expect(res.content).toContain('IFCRELFILLSELEMENT(');
    expect(res.content).toContain('IFCWINDOW(');
    expect(res.content).toContain('IFCSLAB(');
    expect(res.content).toContain('IFCROOF(');
    expect(res.content).toContain('IFCSPACE(');
    expect(res.content).toContain('IFCMATERIALLAYERSET(');
    expect(res.content).toContain('Pset_WallCommon');
    expect(res.content).toContain('Pset_Struktura3D_Zadar');
    expect(res.content.trim().endsWith('END-ISO-10303-21;')).toBe(true);

    expect(res.stats.storeys).toBeGreaterThanOrEqual(config.floors + 1);
    expect(res.stats.walls).toBeGreaterThanOrEqual(config.floors * 4);
    expect(res.stats.windows + res.stats.doors).toBeGreaterThan(0);
    expect(res.stats.slabs).toBeGreaterThanOrEqual(config.floors);
    expect(res.stats.roofs).toBe(1);
    expect(res.stats.spaces).toBeGreaterThan(0);
  });
});
