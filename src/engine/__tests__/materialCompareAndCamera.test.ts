import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import {
  comparePhaseMaterials,
  getCompareCategoriesForPhase,
} from '../materialCompare';
import { getPhaseCameraPose } from '../stepByStepBuild';

describe('Phase Camera Framing (F0 → F8) & A vs. B Material Comparison Engine', () => {
  it('computes distinct tailored camera poses for all 9 construction phases', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const poses = Array.from({ length: 9 }, (_, p) => getPhaseCameraPose(p, cfg));

    expect(poses).toHaveLength(9);
    // F1 foundation angle should be much lower in Y than F5 roof bird's-eye angle
    expect(poses[1].pos[1]).toBeLessThan(poses[5].pos[1]);
    // F8 hero view should pull further out than F2 plinth close-up
    const distF2 = Math.hypot(poses[2].pos[0], poses[2].pos[2]);
    const distF8 = Math.hypot(poses[8].pos[0], poses[8].pos[2]);
    expect(distF8).toBeGreaterThan(distF2);
    for (const pose of poses) {
      expect(pose.label.length).toBeGreaterThan(5);
      expect(Number.isFinite(pose.pos[0])).toBe(true);
      expect(Number.isFinite(pose.target[1])).toBe(true);
    }
  });

  it('provides material comparison categories for every construction phase F1..F8', () => {
    for (let phase = 1; phase <= 8; phase++) {
      const cats = getCompareCategoriesForPhase(phase);
      expect(cats.length).toBeGreaterThanOrEqual(1);
      for (const cat of cats) {
        expect(cat.options.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('compares Porotherm 30 vs Ytong 30 accurately using live BOM, physics & speed', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const res = comparePhaseMaterials(
      cfg,
      'masonry',
      'porotherm_30_profi',
      'ytong_300',
    );
    expect(res).not.toBeNull();
    expect(res!.sideA.turnkeyEur).toBeGreaterThan(100_000);
    expect(res!.sideB.turnkeyEur).toBeGreaterThan(100_000);
    // Ytong builds faster than classical brick
    expect(res!.daysSaved).toBeGreaterThan(0);
    expect(res!.verdict.length).toBeGreaterThan(15);
  });

  it('computes positive net floor area gain when comparing thicker wall vs thinner wall', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const res = comparePhaseMaterials(
      cfg,
      'masonry',
      'porotherm_38_izo',
      'porotherm_25_profi',
    );
    expect(res).not.toBeNull();
    // 38 cm vs 25 cm = 13 cm thinner wall -> positive usable interior m² gain
    expect(res!.netAreaGainM2).toBeGreaterThan(5);
    expect(res!.netAreaValueEur).toBeGreaterThan(15_000);
  });

  it('compares PVC vs Schüco ALU joinery on phase F6 with real price & U_w delta', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const res = comparePhaseMaterials(
      cfg,
      'window_profile',
      'rehau_synego',
      'schuco_aws75',
    );
    expect(res).not.toBeNull();
    expect(res!.priceDiffEur).toBeGreaterThan(0);
    expect(res!.sideA.primaryMetricValue).toContain('W/m²K');
    expect(res!.sideB.primaryMetricValue).toContain('W/m²K');
  });
});
