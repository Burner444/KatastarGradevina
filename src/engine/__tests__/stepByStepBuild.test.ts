import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import { evaluateStructure } from '../structural';
import {
  canAdvanceConstructionPhase,
  getPhaseStepStatus,
  getStepBuildMeta,
  parseSavedConstructionMode,
  resolveVisiblePhase,
} from '../stepByStepBuild';
import type { EngineeringCheck } from '../../types/building';

describe('Step-by-Step Construction (F0 → F8) Engine', () => {
  it('defaults to guided_free when saved mode is missing or invalid', () => {
    expect(parseSavedConstructionMode(undefined)).toBe('guided_free');
    expect(parseSavedConstructionMode('unknown')).toBe('guided_free');
    expect(parseSavedConstructionMode('sandbox')).toBe('sandbox');
    expect(parseSavedConstructionMode('guided_strict')).toBe('guided_strict');
  });

  it('resolves visiblePhase to active phase in step-by-step modes and 8 in sandbox', () => {
    expect(resolveVisiblePhase('guided_free', 0, false)).toBe(0);
    expect(resolveVisiblePhase('guided_free', 3, false)).toBe(3);
    expect(resolveVisiblePhase('guided_strict', 5, false)).toBe(5);
    expect(resolveVisiblePhase('sandbox', 2, false)).toBe(8);
    expect(resolveVisiblePhase('sandbox', 2, true)).toBe(2);
    expect(resolveVisiblePhase('guided_free', 99, false)).toBe(8);
    expect(resolveVisiblePhase('guided_free', -4, false)).toBe(0);
  });

  it('blocks advancing in guided_strict only when active phase has an error', () => {
    const checks: EngineeringCheck[] = [
      {
        id: 'ec2-found',
        phase: 1,
        codeRef: 'HRN EN 1992-1-1',
        title: 'Nedovoljna klasa betona',
        status: 'error',
        actualValue: 'C16/20',
        limitValue: '≥ C25/30',
        explanation: 'Test greška',
      },
      {
        id: 'ec8-warn',
        phase: 3,
        codeRef: 'HRN EN 1998-1',
        title: 'Upozorenje',
        status: 'warning',
        actualValue: '0.28',
        limitValue: '≤ 0.30',
        explanation: 'Test upozorenje',
      },
    ];

    expect(canAdvanceConstructionPhase(1, 'guided_strict', checks)).toBe(false);
    expect(canAdvanceConstructionPhase(1, 'guided_free', checks)).toBe(true);
    expect(canAdvanceConstructionPhase(3, 'guided_strict', checks)).toBe(true);
    expect(canAdvanceConstructionPhase(8, 'guided_free', checks)).toBe(false);
  });

  it('computes accurate phase status (completed, active, upcoming, locked)', () => {
    expect(getPhaseStepStatus(0, 3, 'guided_free', 8)).toBe('completed');
    expect(getPhaseStepStatus(3, 3, 'guided_free', 8)).toBe('active');
    expect(getPhaseStepStatus(5, 3, 'guided_free', 8)).toBe('upcoming');
    expect(getPhaseStepStatus(4, 2, 'guided_strict', 2)).toBe('locked');
    expect(getPhaseStepStatus(2, 2, 'guided_strict', 2)).toBe('active');
  });

  it('computes monotonically increasing cumulative phase costs from F0 to F8', () => {
    const config = structuredClone(BUILDING_PRESETS.villa.config);
    const structural = evaluateStructure(config);
    const bom = computeBom(config, structural);

    let prevCumulative = 0;
    for (let p = 0; p <= 8; p++) {
      const meta = getStepBuildMeta(p, config, bom);
      expect(meta.phaseId).toBe(p);
      expect(meta.code).toBe(`F${p}`);
      expect(meta.whatIsBuilt.length).toBeGreaterThan(10);
      expect(meta.cumulativeCostEur).toBeGreaterThanOrEqual(prevCumulative);
      prevCumulative = meta.cumulativeCostEur;
    }

    const f8 = getStepBuildMeta(8, config, bom);
    expect(f8.nextPhaseId).toBeNull();
    expect(f8.progressPct).toBe(100);
    expect(f8.cumulativeCostEur).toBeGreaterThan(50_000);
  });
});
