import type { FloorplanLayout, FloorplanOpening, OpeningKind } from '../types/building';

export const OPENING_KIND_LABELS: Record<OpeningKind, string> = {
  window: 'Prozor',
  balcony_door: 'Balkonska vrata',
  sliding_wall: 'Klizna stijena',
  entrance_door: 'Ulazna vrata',
};

export const FACADE_SIDE_LABELS: Record<FloorplanOpening['side'], string> = {
  south: 'Južna fasada',
  north: 'Sjeverna fasada',
  east: 'Istočna fasada',
  west: 'Zapadna fasada',
};

/**
 * Converts a single clicked opening in-place to a new architectural opening kind
 * (e.g. standard window -> panoramic sliding glass wall or balcony door),
 * intelligently adapting width, height, and sill height while clamping safely to wall bounds.
 */
export function convertOpeningKind(
  floorplan: FloorplanLayout,
  openingId: string,
  nextKind: OpeningKind,
  wallSpanM: number,
  floorHeightM: number,
): FloorplanLayout {
  const maxWidth = Math.max(1.2, Math.min(5.4, wallSpanM - 1.0));
  const maxHeight = Math.max(1.4, floorHeightM - 0.35);

  const openings = floorplan.openings.map((op) => {
    if (op.id !== openingId) return op;

    if (nextKind === 'sliding_wall') {
      return {
        ...op,
        kind: nextKind,
        widthM: Number(Math.min(maxWidth, Math.max(op.widthM, 3.0)).toFixed(2)),
        heightM: Number(Math.min(maxHeight, Math.max(op.heightM, 2.25)).toFixed(2)),
        sillHeightM: 0,
      };
    }

    if (nextKind === 'balcony_door') {
      return {
        ...op,
        kind: nextKind,
        widthM: Number(Math.min(maxWidth, Math.min(Math.max(op.widthM, 1.0), 1.8)).toFixed(2)),
        heightM: Number(Math.min(maxHeight, 2.2).toFixed(2)),
        sillHeightM: 0,
      };
    }

    if (nextKind === 'entrance_door') {
      return {
        ...op,
        kind: nextKind,
        widthM: Number(Math.min(maxWidth, 1.1).toFixed(2)),
        heightM: Number(Math.min(maxHeight, 2.15)).toFixed(2) ? Number(Math.min(maxHeight, 2.15).toFixed(2)) : 2.15,
        sillHeightM: 0,
        floors: 'ground' as const,
      };
    }

    // Standard window ('window')
    return {
      ...op,
      kind: nextKind,
      widthM: Number(Math.min(maxWidth, op.widthM > 2.4 ? 1.5 : Math.max(op.widthM, 1.0)).toFixed(2)),
      heightM: Number(Math.min(maxHeight, op.heightM > 1.7 ? 1.3 : Math.max(op.heightM, 0.9)).toFixed(2)),
      sillHeightM: op.sillHeightM < 0.2 ? 0.9 : op.sillHeightM,
    };
  });

  return { ...floorplan, openings };
}

/** Updates arbitrary fields on a single opening while preserving all other openings cleanly. */
export function updateOpeningById(
  floorplan: FloorplanLayout,
  openingId: string,
  patch: Partial<FloorplanOpening>,
): FloorplanLayout {
  return {
    ...floorplan,
    openings: floorplan.openings.map((op) =>
      op.id === openingId ? { ...op, ...patch } : op,
    ),
  };
}

/** Closes / deletes a specific opening completely so the facade becomes solid wall. */
export function closeOpeningById(
  floorplan: FloorplanLayout,
  openingId: string,
): FloorplanLayout {
  return {
    ...floorplan,
    openings: floorplan.openings.filter((op) => op.id !== openingId),
  };
}
