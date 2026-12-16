import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import {
  closeOpeningById,
  convertOpeningKind,
  updateOpeningById,
} from '../openingEditor';
import { evaluateStructure } from '../structural';
import type { BalconyRailingId, BuildingConfig } from '../../types/building';

function getBaseConfig(): BuildingConfig {
  return structuredClone(BUILDING_PRESETS.villa.config);
}

describe('Per-opening 3D editor & balcony railing BOM', () => {
  it('converts a standard window into a panoramic sliding glass wall with zero sill', () => {
    const cfg = getBaseConfig();
    const winOp = cfg.floorplan.openings.find((o) => o.kind === 'window');
    expect(winOp).toBeDefined();

    const next = convertOpeningKind(
      cfg.floorplan,
      winOp!.id,
      'sliding_wall',
      cfg.widthM,
      cfg.floorHeightM,
    );
    const updated = next.openings.find((o) => o.id === winOp!.id)!;
    expect(updated.kind).toBe('sliding_wall');
    expect(updated.sillHeightM).toBe(0);
    expect(updated.widthM).toBeGreaterThanOrEqual(3.0);
    expect(updated.heightM).toBeGreaterThanOrEqual(2.2);
  });

  it('converts a sliding wall back to a standard window with sill restored', () => {
    const cfg = getBaseConfig();
    const winOp = cfg.floorplan.openings.find((o) => o.kind === 'window')!;
    const asSliding = convertOpeningKind(
      cfg.floorplan,
      winOp.id,
      'sliding_wall',
      cfg.widthM,
      cfg.floorHeightM,
    );
    const backToWindow = convertOpeningKind(
      asSliding,
      winOp.id,
      'window',
      cfg.widthM,
      cfg.floorHeightM,
    );
    const updated = backToWindow.openings.find((o) => o.id === winOp.id)!;
    expect(updated.kind).toBe('window');
    expect(updated.sillHeightM).toBeGreaterThanOrEqual(0.8);
    expect(updated.widthM).toBeLessThanOrEqual(2.4);
  });

  it('closes a clicked opening completely without disturbing sibling openings', () => {
    const cfg = getBaseConfig();
    const initialCount = cfg.floorplan.openings.length;
    const targetId = cfg.floorplan.openings[0].id;
    const next = closeOpeningById(cfg.floorplan, targetId);
    expect(next.openings.length).toBe(initialCount - 1);
    expect(next.openings.some((o) => o.id === targetId)).toBe(false);
  });

  it('updates dimensions and floor scope on a single targeted opening', () => {
    const cfg = getBaseConfig();
    const targetId = cfg.floorplan.openings[0].id;
    const next = updateOpeningById(cfg.floorplan, targetId, {
      widthM: 2.6,
      positionRatio: 0.35,
      floors: 'upper',
    });
    const updated = next.openings.find((o) => o.id === targetId)!;
    expect(updated.widthM).toBe(2.6);
    expect(updated.positionRatio).toBe(0.35);
    expect(updated.floors).toBe('upper');
  });

  it('prices all 4 balcony railing styles cleanly in the Zadar BOM', () => {
    const styles: BalconyRailingId[] = ['glass', 'alu_slats', 'solid_wall', 'steel_bars'];
    const descriptions = new Set<string>();

    for (const style of styles) {
      const cfg: BuildingConfig = {
        ...getBaseConfig(),
        floors: 2,
        hasBalcony: true,
        balconyDepthM: 1.8,
        balconyRailing: style,
      };
      const structural = evaluateStructure(cfg);
      const bom = computeBom(cfg, structural);
      const railRow = bom.items.find((it) => it.code === '6.04');
      expect(railRow).toBeDefined();
      expect(railRow!.totalEur).toBeGreaterThan(0);
      descriptions.add(`${railRow!.name}|${railRow!.unitPriceEur}`);
    }

    expect(descriptions.size).toBe(4);
  });
});
