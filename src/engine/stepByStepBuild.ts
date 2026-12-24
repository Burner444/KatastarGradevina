import { PHASES } from '../data/materials';
import type {
  BomReport,
  BuildingConfig,
  ConstructionMode,
  EngineeringCheck,
} from '../types/building';

export interface StepBuildMeta {
  phaseId: number;
  code: string;
  title: string;
  shortTitle: string;
  whatIsBuilt: string;
  materialHint: string;
  phaseCostEur: number;
  cumulativeCostEur: number;
  costSharePct: number;
  progressPct: number;
  nextPhaseId: number | null;
  nextActionLabel: string;
}

export type PhaseStepVisualStatus = 'completed' | 'active' | 'upcoming' | 'locked';

const STEP_COPY: Record<number, { whatIsBuilt: string; materialHint: string }> = {
  0: {
    whatIsBuilt: 'Geodetsko iskolčenje tlocrta i priprema parcele na 3D terenu',
    materialHint: 'Odaberi česticu, vrstu tla, gabarite i broj etaža',
  },
  1: {
    whatIsBuilt: 'Iskop, šljunčani nasip, podložni beton, temelji i B500B armatura',
    materialHint: 'Odaberi tip temelja, klasu betona (C25/30–C35/45) i armaturu',
  },
  2: {
    whatIsBuilt: 'Hidroizolacija temelja i podna/sokl XPS termoizolacija',
    materialHint: 'Odaberi hidroizolaciju (bitumen, Sika FPO, bijela kada) i XPS',
  },
  3: {
    whatIsBuilt: 'Nosivi zidovi (cigla/Ytong/AB/CLT), EC8 serklaži i pregrade',
    materialHint: 'Odaberi blok/zid, mort ili ljepilo, serklaže i pregrade',
  },
  4: {
    whatIsBuilt: 'Međukatne AB ploče, balkonske konzole i nosive stepenice',
    materialHint: 'Odaberi tip ploče (monolitna AB / fert / CLT) i armaturne mreže',
  },
  5: {
    whatIsBuilt: 'Krovna konstrukcija, termoizolacija krova, pokrov, dimnjak i solar',
    materialHint: 'Odaberi oblik krova, građu, izolaciju i crijep/lim/šljunak',
  },
  6: {
    whatIsBuilt: 'Vanjska stolarija (prozori, klizne stijene, ograde i sjenila)',
    materialHint: 'Odaberi PVC/ALU/Drvo-ALU profil, IZO staklo, boju i rolete',
  },
  7: {
    whatIsBuilt: 'ETICS toplinska ovojnica, završna fasadna žbuka i kameni akcenti',
    materialHint: 'Odaberi EPS/kamenu vunu, debljinu, boju fasade i Benkovački kamen',
  },
  8: {
    whatIsBuilt: 'Interijer, namještaj, HVAC, bazen, pergola, ograda i mediteranska okućnica',
    materialHint: 'Odaberi unutarnju žbuku, podove, dizalicu topline, bazen i vrt',
  },
};

export function parseSavedConstructionMode(raw: unknown): ConstructionMode {
  if (raw === 'guided_free' || raw === 'guided_strict' || raw === 'sandbox') {
    return raw;
  }
  return 'guided_free';
}

/**
 * Determines which construction phase (0..8) is rendered in the 3D scene.
 * In step-by-step modes ('guided_free' & 'guided_strict'), the 3D building
 * always matches the active phase so the user builds the house layer by layer.
 */
export function resolveVisiblePhase(
  mode: ConstructionMode,
  currentPhase: number,
  timelapsePlaying: boolean,
): number {
  const clamped = Math.max(0, Math.min(8, Math.round(currentPhase)));
  if (mode === 'sandbox' && !timelapsePlaying) {
    return 8;
  }
  return clamped;
}

/**
 * Computes whether the user can advance from `phaseId` to `phaseId + 1`.
 */
export function canAdvanceConstructionPhase(
  phaseId: number,
  mode: ConstructionMode,
  allChecks: EngineeringCheck[],
): boolean {
  if (phaseId >= 8) return false;
  if (mode !== 'guided_strict') return true;
  return !allChecks.some((c) => c.phase === phaseId && c.status === 'error');
}

/**
 * Computes the visual state of each step pill in the F0..F8 stepper.
 */
export function getPhaseStepStatus(
  phaseId: number,
  activePhase: number,
  mode: ConstructionMode,
  firstBlockingErrorPhase: number,
): PhaseStepVisualStatus {
  if (phaseId === activePhase) return 'active';
  if (mode === 'guided_strict' && phaseId > firstBlockingErrorPhase) {
    return 'locked';
  }
  if (phaseId < activePhase) return 'completed';
  return 'upcoming';
}

/**
 * Returns localized Croatian step metadata, live phase cost, cumulative built
 * cost up to the active phase, and the next build CTA label.
 */
export function getStepBuildMeta(
  phaseId: number,
  _config: BuildingConfig,
  bom: BomReport,
): StepBuildMeta {
  const id = Math.max(0, Math.min(8, Math.round(phaseId)));
  const info = PHASES[id] ?? PHASES[0];
  const copy = STEP_COPY[id] ?? STEP_COPY[0];

  const phaseEntry = bom.byPhase.find((entry) => entry.phase === id);
  const phaseCostEur = Math.round(phaseEntry?.totalEur ?? 0);
  const cumulativeCostEur = Math.round(
    bom.byPhase
      .filter((entry) => entry.phase <= id)
      .reduce((acc, entry) => acc + entry.totalEur, 0),
  );
  const totalBase = Math.max(1, bom.subtotalMaterialAndWorkEur);
  const costSharePct =
    phaseEntry && Number.isFinite(phaseEntry.pct)
      ? Math.round(phaseEntry.pct)
      : Math.min(100, Math.round((phaseCostEur / totalBase) * 100));
  const progressPct = Math.round(((id + 1) / PHASES.length) * 100);

  const nextPhase = id < 8 ? PHASES[id + 1] : null;
  const nextActionLabel = nextPhase
    ? `Izgradi ${nextPhase.code}: ${nextPhase.shortTitle}`
    : 'Otvori Elaborat & Troškovnik';

  return {
    phaseId: id,
    code: info.code,
    title: info.title,
    shortTitle: info.shortTitle,
    whatIsBuilt: copy.whatIsBuilt,
    materialHint: copy.materialHint,
    phaseCostEur,
    cumulativeCostEur,
    costSharePct,
    progressPct,
    nextPhaseId: nextPhase ? nextPhase.id : null,
    nextActionLabel,
  };
}

export interface PhaseCameraPose {
  pos: [number, number, number];
  target: [number, number, number];
  label: string;
}

/**
 * Computes an architectural camera framing tailored to each construction phase F0..F8:
 * - F0: high overview of the staked parcel & footprint
 * - F1/F2: low dramatic angle close to ground showing foundations, B500B rebar, waterproofing & XPS
 * - F3/F4: crisp 3/4 structural angle showing walls, tie-columns & slabs
 * - F5: elevated bird's-eye angle showing roof rafters, covering, Velux & solar PV
 * - F6: closer South-East elevation framing windows, sliding glass walls & shutters
 * - F7: hero architectural 3/4 view showcasing ETICS facade render & Benkovac stone
 * - F8: wide Porsche hero showcase framing the finished villa, pool, pergola, SUV & garden
 */
export function getPhaseCameraPose(
  phaseId: number,
  config: BuildingConfig,
): PhaseCameraPose {
  const id = Math.max(0, Math.min(8, Math.round(phaseId)));
  const span = Math.max(10, config.widthM, config.lengthM);
  const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
  const totalH = config.floors * storyStep + (config.roofShape === 'flat' ? 0.6 : 2.6);
  const ox = config.buildingOffsetX ?? 0;
  const oz = config.buildingOffsetZ ?? 0;

  switch (id) {
    case 0:
      return {
        pos: [ox + span * 1.45, span * 1.32, oz + span * 1.42],
        target: [ox, 0.3, oz],
        label: 'Pregled parcele i iskolčenja',
      };
    case 1:
      return {
        pos: [ox + span * 1.15, Math.max(4.4, span * 0.42), oz + span * 1.25],
        target: [ox, config.hasBasement ? -0.6 : 0.25, oz],
        label: 'Niski kut · Temelji i B500B armatura',
      };
    case 2:
      return {
        pos: [ox + span * 1.05, Math.max(4.2, span * 0.38), oz + span * 1.15],
        target: [ox, 0.35, oz],
        label: 'Sokl · Hidroizolacija i XPS',
      };
    case 3:
      return {
        pos: [ox + span * 1.38, totalH * 0.85 + 3.2, oz + span * 1.42],
        target: [ox, totalH * 0.38, oz],
        label: 'Konstrukcija · Zidanje i serklaži',
      };
    case 4:
      return {
        pos: [ox + span * 1.42, totalH * 1.12 + 3.6, oz + span * 1.38],
        target: [ox, totalH * 0.48, oz],
        label: 'Međukatne ploče i balkoni',
      };
    case 5:
      return {
        pos: [ox + span * 1.36, totalH + span * 0.96, oz + span * 1.3],
        target: [ox, totalH * 0.72, oz],
        label: 'Ptičji kut · Krovna građa, pokrov i solar',
      };
    case 6:
      return {
        pos: [ox + span * 0.92, totalH * 0.68 + 2.4, oz + span * 1.56],
        target: [ox, totalH * 0.44, oz + config.lengthM * 0.25],
        label: 'Južno pročelje · Stolarija i staklene stijene',
      };
    case 7:
      return {
        pos: [ox + span * 1.48, totalH * 0.92 + 3.4, oz + span * 1.55],
        target: [ox, totalH * 0.44, oz],
        label: 'Hero 3/4 · ETICS fasada i kamen',
      };
    default:
      return {
        pos: [
          ox + span * (config.hasPool ? 1.72 : 1.58),
          totalH * 0.96 + 4.4,
          oz + span * (config.hasPool ? 1.88 : 1.68),
        ],
        target: [ox, totalH * 0.36, oz + (config.hasPool ? 1.6 : 0.4)],
        label: 'Završni hero kadar · Vila, bazen i okućnica',
      };
  }
}
