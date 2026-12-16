import { GLAZINGS, WINDOW_PROFILES } from '../data/materials';
import type {
  BuildingConfig,
  FacadeSide,
  FloorplanLayout,
  FloorplanOpening,
  OpeningKind,
} from '../types/building';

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

export const OPPOSITE_SIDE: Record<FacadeSide, FacadeSide> = {
  south: 'north',
  north: 'south',
  east: 'west',
  west: 'east',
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
        slideOpenRatio: 0,
      };
    }

    if (nextKind === 'entrance_door') {
      return {
        ...op,
        kind: nextKind,
        widthM: Number(Math.min(maxWidth, 1.1).toFixed(2)),
        heightM: Number(Math.min(maxHeight, 2.15).toFixed(2)),
        sillHeightM: 0,
        floors: 'ground' as const,
        slideOpenRatio: 0,
      };
    }

    // Standard window ('window')
    return {
      ...op,
      kind: nextKind,
      widthM: Number(Math.min(maxWidth, op.widthM > 2.4 ? 1.5 : Math.max(op.widthM, 1.0)).toFixed(2)),
      heightM: Number(Math.min(maxHeight, op.heightM > 1.7 ? 1.3 : Math.max(op.heightM, 0.9)).toFixed(2)),
      sillHeightM: op.sillHeightM < 0.2 ? 0.9 : op.sillHeightM,
      slideOpenRatio: 0,
    };
  });

  return { ...floorplan, openings };
}

/** Adds a new opening directly at the clicked position on any exterior facade wall! */
export function addOpeningOnFacade(
  floorplan: FloorplanLayout,
  side: FacadeSide,
  kind: OpeningKind,
  positionRatio: number,
  wallSpanM: number,
  floorHeightM: number,
  floorScope: FloorplanOpening['floors'] = 'all',
): { floorplan: FloorplanLayout; createdId: string } {
  const maxWidth = Math.max(1.1, Math.min(5.2, wallSpanM - 1.0));
  const maxHeight = Math.max(1.4, floorHeightM - 0.35);
  const clampedPos = Number(Math.min(0.86, Math.max(0.14, positionRatio)).toFixed(2));
  const createdId = `op_${side}_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;

  const widthM =
    kind === 'sliding_wall'
      ? Number(Math.min(maxWidth, 3.2).toFixed(2))
      : kind === 'balcony_door'
        ? 1.2
        : kind === 'entrance_door'
          ? 1.1
          : 1.4;
  const heightM =
    kind === 'sliding_wall'
      ? Number(Math.min(maxHeight, 2.3).toFixed(2))
      : kind === 'balcony_door'
        ? Number(Math.min(maxHeight, 2.2).toFixed(2))
        : kind === 'entrance_door'
          ? Number(Math.min(maxHeight, 2.15).toFixed(2))
          : 1.3;
  const sillHeightM = kind === 'window' ? 0.9 : 0;

  const newOp: FloorplanOpening = {
    id: createdId,
    side,
    positionRatio: clampedPos,
    widthM,
    heightM,
    sillHeightM,
    kind,
    floors: kind === 'entrance_door' ? 'ground' : floorScope,
  };

  return {
    createdId,
    floorplan: {
      ...floorplan,
      openings: [...floorplan.openings, newOp],
    },
  };
}

/** Duplicates a clicked opening side-by-side on the same facade */
export function duplicateOpeningAdjacent(
  floorplan: FloorplanLayout,
  openingId: string,
  wallSpanM: number,
): { floorplan: FloorplanLayout; createdId: string | null } {
  const src = floorplan.openings.find((o) => o.id === openingId);
  if (!src) return { floorplan, createdId: null };

  const stepRatio = Math.max(0.16, (src.widthM + 0.55) / Math.max(4, wallSpanM));
  const nextRatio =
    src.positionRatio + stepRatio <= 0.86
      ? src.positionRatio + stepRatio
      : Math.max(0.14, src.positionRatio - stepRatio);

  const createdId = `op_dup_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
  const copy: FloorplanOpening = {
    ...src,
    id: createdId,
    positionRatio: Number(nextRatio.toFixed(2)),
  };

  return {
    createdId,
    floorplan: {
      ...floorplan,
      openings: [...floorplan.openings, copy],
    },
  };
}

/** Mirrors a clicked opening onto the opposite facade (e.g. South -> North, East -> West) */
export function mirrorOpeningOpposite(
  floorplan: FloorplanLayout,
  openingId: string,
): { floorplan: FloorplanLayout; createdId: string | null } {
  const src = floorplan.openings.find((o) => o.id === openingId);
  if (!src) return { floorplan, createdId: null };

  const createdId = `op_mir_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
  const mirrored: FloorplanOpening = {
    ...src,
    id: createdId,
    side: OPPOSITE_SIDE[src.side],
  };

  return {
    createdId,
    floorplan: {
      ...floorplan,
      openings: [...floorplan.openings, mirrored],
    },
  };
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

export interface OpeningSolarInsight {
  areaM2: number;
  floorCount: number;
  totalAreaM2: number;
  peakSummerSolarWM2: number;
  summerRisk: 'low' | 'medium' | 'high';
  estimatedCostEur: number;
  recommendation: string;
}

/** Computes Zadar summer solar gain, area, and approximate unit cost for a single clicked opening */
export function analyzeOpeningSolarLoad(
  opening: FloorplanOpening,
  config: BuildingConfig,
): OpeningSolarInsight {
  const areaM2 = Number((opening.widthM * opening.heightM).toFixed(2));
  const floorCount =
    opening.floors === 'all'
      ? Math.max(1, config.floors)
      : opening.floors === 'upper'
        ? Math.max(1, config.floors - 1)
        : 1;
  const totalAreaM2 = Number((areaM2 * floorCount).toFixed(2));

  // Peak Zadar July clear-sky incident vertical irradiance by orientation (W/m²)
  const baseIrradianceBySide: Record<FacadeSide, number> = {
    south: 560,
    west: 690, // Low afternoon sun off Zadar channel -> highest overheating risk!
    east: 610,
    north: 165,
  };

  const glazing = GLAZINGS[config.glazing];
  const gFactor = glazing.gFactor ?? 0.52;
  const shadingFactor =
    config.shading === 'raffstore' ? 0.25 : config.shading === 'alu_shutters' ? 0.18 : 1.0;

  const peakSummerSolarWM2 = Math.round(
    baseIrradianceBySide[opening.side] * gFactor * shadingFactor,
  );

  const summerRisk: 'low' | 'medium' | 'high' =
    peakSummerSolarWM2 >= 260 ? 'high' : peakSummerSolarWM2 >= 150 ? 'medium' : 'low';

  const profile = WINDOW_PROFILES[config.windowProfile];
  const baseRate = profile.priceEurM2Frame + glazing.priceEurM2Addon;
  const kindMult =
    opening.kind === 'sliding_wall'
      ? 1.55
      : opening.kind === 'entrance_door'
        ? 1.85
        : opening.kind === 'balcony_door'
          ? 1.12
          : 1.0;
  const estimatedCostEur = Math.round(totalAreaM2 * baseRate * kindMult * 1.25); // incl. PDV

  let recommendation = 'Dobra toplinska ravnoteža za zadarsku klimu.';
  if (summerRisk === 'high') {
    recommendation =
      opening.side === 'west'
        ? 'Zapadno popodnevno sunce u Zadru — preporučen Raffstore ili Solar staklo.'
        : 'Veliki ljetni dobitak topline — preporučena vanjska sjenila (Raffstore).';
  } else if (opening.widthM >= 3.4) {
    recommendation = 'Raspon ≥ 3.4 m zahtijeva pojačani AB nadvoj (automatski u statičkom modelu).';
  } else if (opening.side === 'north') {
    recommendation = 'Sjeverna strana — troslojno IZO staklo smanjuje gubitke po buri.';
  }

  return {
    areaM2,
    floorCount,
    totalAreaM2,
    peakSummerSolarWM2,
    summerRisk,
    estimatedCostEur,
    recommendation,
  };
}
