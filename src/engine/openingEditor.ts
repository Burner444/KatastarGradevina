import { GLAZINGS, WINDOW_PROFILES } from '../data/materials';
import type {
  BuildingConfig,
  FacadeSide,
  FloorplanLayout,
  FloorplanOpening,
  OpeningKind,
  RoomFloorFinishId,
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

export interface OpeningStructuralCheck {
  hasCollision: boolean;
  hasCornerEncroachment: boolean;
  warnings: string[];
  lintelHeightCm: number;
  lintelSpec: string;
  needsReinforcedBeam: boolean;
  /** Suggested safe positionRatio if a collision or corner clash is detected */
  autoFixPositionRatio?: number;
}

/**
 * Checks whether a clicked opening clashes with corner RC tie-columns (kutni serklaži)
 * or overlaps/crowds an adjacent opening on the same facade & floor,
 * and computes the required Eurocode 2 RC lintel (AB nadvoj) cross-section & rebar.
 */
export function analyzeOpeningStructuralFit(
  opening: FloorplanOpening,
  allOpenings: FloorplanOpening[],
  wallSpanM: number,
  tieColumnSizeMm: number,
): OpeningStructuralCheck {
  const tieM = Math.max(0.2, tieColumnSizeMm / 1000);
  const minEdgeClearance = tieM + 0.14;
  const centerX = opening.positionRatio * wallSpanM;
  const leftEdge = centerX - opening.widthM / 2;
  const rightEdge = centerX + opening.widthM / 2;

  const warnings: string[] = [];
  let hasCornerEncroachment = false;
  let hasCollision = false;

  if (leftEdge < minEdgeClearance || rightEdge > wallSpanM - minEdgeClearance) {
    hasCornerEncroachment = true;
    warnings.push(
      `Otvor ulazi u zonu kutnog AB serklaža (min. ${Math.round(minEdgeClearance * 100)} cm od ruba zida).`,
    );
  }

  const floorsOverlap = (a: FloorplanOpening['floors'], b: FloorplanOpening['floors']) =>
    a === 'all' || b === 'all' || a === b;

  const siblings = allOpenings.filter(
    (other) =>
      other.id !== opening.id &&
      other.side === opening.side &&
      floorsOverlap(opening.floors, other.floors),
  );

  for (const sib of siblings) {
    const sCenter = sib.positionRatio * wallSpanM;
    const sLeft = sCenter - sib.widthM / 2;
    const sRight = sCenter + sib.widthM / 2;
    const pierGap = Math.max(sLeft - rightEdge, leftEdge - sRight);
    if (pierGap < 0.35) {
      hasCollision = true;
      warnings.push(
        pierGap <= 0
          ? `Preklapanje sa susjednim otvorom (${OPENING_KIND_LABELS[sib.kind]}) na istoj fasadi!`
          : `Zidani stupić između otvora je samo ${Math.round(pierGap * 100)} cm (EC8 min. 35 cm).`,
      );
      break;
    }
  }

  // Compute safe auto-fix positionRatio if any clash exists
  let autoFixPositionRatio: number | undefined;
  if (hasCornerEncroachment || hasCollision) {
    const minRatio = Math.min(0.5, (minEdgeClearance + opening.widthM / 2 + 0.05) / wallSpanM);
    const maxRatio = Math.max(0.5, 1 - minRatio);
    // Search candidate ratios along facade for the closest collision-free slot
    let bestRatio = Math.min(maxRatio, Math.max(minRatio, opening.positionRatio));
    let bestScore = Infinity;
    for (let step = 0; step <= 40; step++) {
      const cand = minRatio + ((maxRatio - minRatio) * step) / 40;
      const cX = cand * wallSpanM;
      const cL = cX - opening.widthM / 2;
      const cR = cX + opening.widthM / 2;
      let clashes = false;
      for (const sib of siblings) {
        const sCenter = sib.positionRatio * wallSpanM;
        const gap = Math.max(sCenter - sib.widthM / 2 - cR, cL - (sCenter + sib.widthM / 2));
        if (gap < 0.36) {
          clashes = true;
          break;
        }
      }
      if (!clashes) {
        const dist = Math.abs(cand - opening.positionRatio);
        if (dist < bestScore) {
          bestScore = dist;
          bestRatio = cand;
        }
      }
    }
    autoFixPositionRatio = Number(bestRatio.toFixed(2));
  }

  // Eurocode 2 RC Lintel sizing based on clear opening span
  let lintelHeightCm = 20;
  let lintelSpec = 'Montažni nadvoj (Porotherm / AB 20 cm)';
  let needsReinforcedBeam = false;
  if (opening.widthM >= 4.0) {
    lintelHeightCm = 45;
    lintelSpec = 'Pojačana AB greda-nadvoj 25×45 cm · 4Ø16 + vilice Ø8/12';
    needsReinforcedBeam = true;
  } else if (opening.widthM >= 2.8) {
    lintelHeightCm = 35;
    lintelSpec = 'Pojačani AB nadvoj 25×35 cm · 4Ø14 + vilice Ø8/15';
    needsReinforcedBeam = true;
  } else if (opening.widthM >= 1.8) {
    lintelHeightCm = 25;
    lintelSpec = 'AB nadvoj 25×25 cm · 4Ø12 + vilice Ø8/20';
    needsReinforcedBeam = false;
  }

  return {
    hasCollision,
    hasCornerEncroachment,
    warnings,
    lintelHeightCm,
    lintelSpec,
    needsReinforcedBeam,
    autoFixPositionRatio,
  };
}

/** Updates the interactive 3D floor finish material on a specific room in the floorplan */
export function updateRoomFloorFinish(
  floorplan: FloorplanLayout,
  roomId: string,
  floorFinish: RoomFloorFinishId,
): FloorplanLayout {
  return {
    ...floorplan,
    rooms: (floorplan.rooms ?? []).map((rm) =>
      rm.id === roomId ? { ...rm, floorFinish } : rm,
    ),
  };
}
