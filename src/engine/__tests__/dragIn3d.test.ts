import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import {
  computeParcelGupCheck,
  computeWindowDragMetrics,
  snapAngleDeg,
  snapTo10cm,
} from '../dragIn3d';
import type { BuildingConfig } from '../../types/building';

describe('Drag-in-3D Transform Gizmo math & Live GUP Parcel Setback checks', () => {
  it('snaps meter offsets cleanly to 10 cm increments and normalizes angles', () => {
    expect(snapTo10cm(1.24)).toBe(1.2);
    expect(snapTo10cm(-2.36)).toBe(-2.4);
    expect(snapAngleDeg(-15)).toBe(345);
    expect(snapAngleDeg(372.4, 5)).toBe(10);
  });

  it('computes 10 cm snapped window position and exact left/right corner distances', () => {
    const opening = {
      id: 'w1',
      side: 'south' as const,
      positionRatio: 0.5,
      widthM: 1.4,
      heightM: 1.3,
      sillHeightM: 0.9,
      kind: 'window' as const,
      floors: 'all' as const,
    };
    // Wall 12.0 m, dragged 2.0 m left of center -> center at 4.0 m -> left jamb at 3.3 m, right jamb at 7.3 m
    const m = computeWindowDragMetrics(opening, 12.0, -2.0, 250);
    expect(m.distLeftM).toBeCloseTo(3.3, 2);
    expect(m.distRightM).toBeCloseTo(7.3, 2);
    expect(m.cornerWarning).toBe(false);

    // Dragged hard against left corner -> triggers corner tie-column warning!
    const edge = computeWindowDragMetrics(opening, 12.0, -5.8, 250);
    expect(edge.cornerWarning).toBe(true);
    expect(edge.distLeftM).toBeGreaterThanOrEqual(0.24);
  });

  it('evaluates live GUP setback compliance when dragging or rotating the building on a parcel', () => {
    const base: BuildingConfig = structuredClone(BUILDING_PRESETS.villa.config);
    const cfg: BuildingConfig = {
      ...base,
      widthM: 10,
      lengthM: 10,
      siteLocation: {
        name: 'Zadar — Kožino',
        cadastralMunicipality: 'k.o. Kožino',
        parcelNumber: '412/1',
        lat: 44.16,
        lng: 15.19,
        elevationM: 22,
        realSlopeDeg: 3,
        slopeAspectDeg: 210,
        buildingRotationDeg: 0,
        parcelWidthM: 20,
        parcelDepthM: 22,
        setbackM: 3.0,
        roadSetbackM: 5.0,
        seaBearingDeg: 220,
        distanceToSeaKm: 0.35,
        hasSeaView: true,
        detectedZadarZone: 'zadar_1',
      },
    };

    // Centered: east/west = ~4.84 m >= 3 m, north/south = ~5.84 m >= 5 m -> GUP OK!
    const centered = computeParcelGupCheck(cfg, 0, 0, 0, 0.16);
    expect(centered.isGupCompliant).toBe(true);
    expect(centered.violations.length).toBe(0);

    // Dragged +3.0 m East -> east setback drops below 3.0 m -> GUP violation!
    const pushedEast = computeParcelGupCheck(cfg, 3.0, 0, 0, 0.16);
    expect(pushedEast.isGupCompliant).toBe(false);
    expect(pushedEast.eastM).toBeLessThan(3.0);
    expect(pushedEast.violations.some((v) => v.includes('Istočna'))).toBe(true);

    // Rotated 45° expands diagonal footprint -> shrinks setbacks accurately!
    const rotated = computeParcelGupCheck(cfg, 0, 0, 45, 0.16);
    expect(rotated.eastM).toBeLessThan(centered.eastM);
    expect(rotated.northM).toBeLessThan(centered.northM);
  });
});
