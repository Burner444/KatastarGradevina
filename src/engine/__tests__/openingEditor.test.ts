import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import {
  addOpeningOnFacade,
  analyzeOpeningSolarLoad,
  analyzeOpeningStructuralFit,
  closeOpeningById,
  convertOpeningKind,
  duplicateOpeningAdjacent,
  mirrorOpeningOpposite,
  updateOpeningById,
  updateRoomFloorFinish,
} from '../openingEditor';
import { computeConfigPriceDeltaEur, formatPriceDeltaEur } from '../partPriceDelta';
import { evaluateStructure } from '../structural';
import type { BalconyRailingId, BuildingConfig } from '../../types/building';

function getBaseConfig(): BuildingConfig {
  return structuredClone(BUILDING_PRESETS.villa.config);
}

describe('Per-opening 3D editor, click-to-add, Porsche price deltas & railing BOM', () => {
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

  it('adds a new opening at exact clicked facade position, duplicates adjacent, and mirrors opposite', () => {
    const cfg = getBaseConfig();
    const startCount = cfg.floorplan.openings.length;

    const added = addOpeningOnFacade(
      cfg.floorplan,
      'east',
      'sliding_wall',
      0.62,
      cfg.lengthM,
      cfg.floorHeightM,
      'ground',
    );
    expect(added.floorplan.openings.length).toBe(startCount + 1);
    const created = added.floorplan.openings.find((o) => o.id === added.createdId)!;
    expect(created.side).toBe('east');
    expect(created.kind).toBe('sliding_wall');
    expect(created.positionRatio).toBeCloseTo(0.62, 2);

    const dup = duplicateOpeningAdjacent(added.floorplan, created.id, cfg.lengthM);
    expect(dup.createdId).toBeTruthy();
    expect(dup.floorplan.openings.length).toBe(startCount + 2);

    const mir = mirrorOpeningOpposite(dup.floorplan, created.id);
    expect(mir.createdId).toBeTruthy();
    const mirrored = mir.floorplan.openings.find((o) => o.id === mir.createdId)!;
    expect(mirrored.side).toBe('west');
  });

  it('closes a clicked opening completely without disturbing sibling openings', () => {
    const cfg = getBaseConfig();
    const initialCount = cfg.floorplan.openings.length;
    const targetId = cfg.floorplan.openings[0].id;
    const next = closeOpeningById(cfg.floorplan, targetId);
    expect(next.openings.length).toBe(initialCount - 1);
    expect(next.openings.some((o) => o.id === targetId)).toBe(false);
  });

  it('updates dimensions, slideOpenRatio and floor scope on a single targeted opening', () => {
    const cfg = getBaseConfig();
    const targetId = cfg.floorplan.openings[0].id;
    const next = updateOpeningById(cfg.floorplan, targetId, {
      widthM: 2.6,
      positionRatio: 0.35,
      floors: 'upper',
      slideOpenRatio: 0.75,
    });
    const updated = next.openings.find((o) => o.id === targetId)!;
    expect(updated.widthM).toBe(2.6);
    expect(updated.positionRatio).toBe(0.35);
    expect(updated.floors).toBe('upper');
    expect(updated.slideOpenRatio).toBe(0.75);
  });

  it('analyzes Zadar summer solar load higher on unshaded west facade than north facade', () => {
    const cfg: BuildingConfig = { ...getBaseConfig(), shading: 'none' };
    const westInsight = analyzeOpeningSolarLoad(
      {
        id: 'w1',
        side: 'west',
        positionRatio: 0.5,
        widthM: 3.2,
        heightM: 2.3,
        sillHeightM: 0,
        kind: 'sliding_wall',
        floors: 'ground',
      },
      cfg,
    );
    const northInsight = analyzeOpeningSolarLoad(
      {
        id: 'n1',
        side: 'north',
        positionRatio: 0.5,
        widthM: 3.2,
        heightM: 2.3,
        sillHeightM: 0,
        kind: 'sliding_wall',
        floors: 'ground',
      },
      cfg,
    );
    expect(westInsight.peakSummerSolarWM2).toBeGreaterThan(northInsight.peakSummerSolarWM2 * 2);
    expect(westInsight.estimatedCostEur).toBeGreaterThan(1000);
  });

  it('computes accurate Porsche-style price deltas (+€ / -€) for railing and opening upgrades', () => {
    const cfg: BuildingConfig = {
      ...getBaseConfig(),
      floors: 2,
      hasBalcony: true,
      balconyDepthM: 1.8,
      balconyRailing: 'glass',
    };
    const structural = evaluateStructure(cfg);
    const deltaToSolid = computeConfigPriceDeltaEur(cfg, structural, {
      balconyRailing: 'solid_wall',
    });
    expect(deltaToSolid).toBeLessThan(0);
    expect(formatPriceDeltaEur(deltaToSolid)).toContain('−');
    expect(formatPriceDeltaEur(0)).toBe('0 €');
    expect(formatPriceDeltaEur(2450)).toContain('+');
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

  it('detects opening collisions, corner tie-column clashes, reinforced AB lintels & auto-fix slots', () => {
    const ops = [
      {
        id: 'opA',
        side: 'south' as const,
        positionRatio: 0.5,
        widthM: 3.4,
        heightM: 2.3,
        sillHeightM: 0,
        kind: 'sliding_wall' as const,
        floors: 'ground' as const,
      },
      {
        id: 'opB',
        side: 'south' as const,
        positionRatio: 0.62,
        widthM: 1.4,
        heightM: 1.3,
        sillHeightM: 0.9,
        kind: 'window' as const,
        floors: 'all' as const,
      },
    ];
    const check = analyzeOpeningStructuralFit(ops[0], ops, 12, 250);
    expect(check.hasCollision).toBe(true);
    expect(check.needsReinforcedBeam).toBe(true);
    expect(check.lintelHeightCm).toBeGreaterThanOrEqual(35);
    expect(check.autoFixPositionRatio).toBeDefined();

    // Corner encroachment check near wall edge
    const edgeOp = { ...ops[1], id: 'opEdge', positionRatio: 0.05 };
    const edgeCheck = analyzeOpeningStructuralFit(edgeOp, [edgeOp], 10, 250);
    expect(edgeCheck.hasCornerEncroachment).toBe(true);
    expect(edgeCheck.autoFixPositionRatio).toBeGreaterThan(0.1);
  });

  it('updates individual room floor finish cleanly for 3D Dollhouse editing', () => {
    const cfg = getBaseConfig();
    const rooms = cfg.floorplan.rooms ?? [];
    expect(rooms.length).toBeGreaterThan(0);
    const targetRoomId = rooms[0].id;
    const nextFp = updateRoomFloorFinish(cfg.floorplan, targetRoomId, 'travertine');
    const updated = (nextFp.rooms ?? []).find((r) => r.id === targetRoomId)!;
    expect(updated.floorFinish).toBe('travertine');
  });
});
