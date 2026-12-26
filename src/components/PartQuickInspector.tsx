import React, { useDeferredValue, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Copy,
  FlipHorizontal2,
  Focus,
  Lightbulb,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  CONCRETE_CLASSES,
  FACADE_COLOR_SWATCHES,
  FACADE_INSULATIONS,
  FOUNDATION_TYPES,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  ROOF_SHAPES,
  SLAB_TYPES,
  WATERPROOFINGS,
  WINDOW_COLORS,
  WINDOW_PROFILES,
} from '../data/materials';
import {
  addOpeningOnFacade,
  analyzeOpeningSolarLoad,
  analyzeOpeningStructuralFit,
  closeOpeningById,
  convertOpeningKind,
  duplicateOpeningAdjacent,
  FACADE_SIDE_LABELS,
  mirrorOpeningOpposite,
  OPENING_KIND_LABELS,
  updateOpeningById,
} from '../engine/openingEditor';
import { inferRoomKind } from '../engine/floorplanRooms';
import {
  BATHROOM_STYLE_META,
  getDefaultInteriorConfig,
  getDisplayInteriorRooms,
  getEffectiveRoomFloorFinish,
  getEffectiveRoomLighting,
  getEffectiveRoomStyle,
  INTERIOR_LIGHTING_META,
  INTERIOR_STYLES,
  KITCHEN_LAYOUT_META,
  STAIRCASE_STYLE_META,
} from '../engine/interiorDesign';
import { computeConfigPriceDeltaEur, formatPriceDeltaEur } from '../engine/partPriceDelta';
import { getQuickMaterialPaletteForPart } from '../engine/materialPicker3d';
import type {
  BalconyRailingId,
  BalconySide,
  BuildingConfig,
  ChimneyCladdingId,
  ConcreteClassId,
  FacadeInsulationId,
  FacadeSide,
  FoundationTypeId,
  GlazingId,
  HvacSystemId,
  MasonryId,
  MediterraneanFenceStyle,
  MediterraneanGardenConfig,
  NightLightingConfig,
  OpeningKind,
  PhysicsReport,
  PickablePartId,
  RoofCoveringId,
  RoofInsulationId,
  RoofShapeId,
  RoomFloorFinishId,
  ShadingId,
  SideAttachment,
  SlabTypeId,
  SolarEvConfig,
  StructuralReport,
  WaterproofingId,
  WindowColorId,
  WindowProfileId,
} from '../types/building';

interface PartQuickInspectorProps {
  part: PickablePartId;
  targetId?: string;
  facadeSide?: FacadeSide;
  clickRatio?: number;
  facadeFloor?: number;
  isNightLed?: boolean;
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  isDarkStage: boolean;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onToggleNightLed?: () => void;
  onSelectOpeningId?: (openingId: string) => void;
  onFocusElement?: () => void;
  onResetCamera?: () => void;
  onToggleBuildingGizmo?: () => void;
  onOpenInteriorConfigurator?: () => void;
  onOpenFullPhase: (phase: number) => void;
  onClose: () => void;
}

export const PART_META: Record<PickablePartId, { title: string; phase: number }> = {
  foundation: { title: 'Temelji i armatura', phase: 1 },
  waterproofing: { title: 'Hidroizolacija i XPS', phase: 2 },
  wall: { title: 'Nosivi zidovi', phase: 3 },
  slab: { title: 'Međukatna ploča', phase: 4 },
  roof: { title: 'Krov, pokrov i izolacija', phase: 5 },
  window: { title: 'Vanjska stolarija i otvor', phase: 6 },
  facade: { title: 'Fasada i toplinska izolacija', phase: 7 },
  hvac: { title: 'Dizalica topline i OIE', phase: 8 },
  railing: { title: 'Balkon i ograda', phase: 0 },
  pool: { title: 'Bazen i sunčalište', phase: 0 },
  pergola: { title: 'Bioklimatska pergola', phase: 0 },
  garage: { title: 'Pripojena garaža', phase: 0 },
  fence: { title: 'Dvorišna ograda i kapija', phase: 0 },
  solar: { title: 'Fotonaponska elektrana (PV)', phase: 8 },
  kitchen: { title: 'Ljetna kuhinja i komin', phase: 0 },
  room: { title: 'Interijer sobe (Stil, Pod, Rasvjeta)', phase: 8 },
  staircase: { title: 'Unutarnje stubište', phase: 8 },
  velux: { title: 'Krovni prozori (Velux)', phase: 5 },
  chimney: { title: 'Dimnjak i kamin', phase: 5 },
};

const RAILING_OPTIONS: Array<{ id: BalconyRailingId; label: string; desc: string }> = [
  { id: 'glass', label: 'Staklena VSG', desc: 'Kaljeno laminirano staklo 8+8 mm' },
  { id: 'alu_slats', label: 'ALU letvice', desc: 'Horizontalne antracit lamele' },
  { id: 'solid_wall', label: 'Puni zid / AB', desc: 'Ožbukani parapet + kamena kapa' },
  { id: 'steel_bars', label: 'Čelična rešetka', desc: 'Vertikalne crne šipke RAL 9005' },
];

const FENCE_OPTIONS: Array<{ id: MediterraneanFenceStyle; label: string; desc: string }> = [
  { id: 'dry_stone', label: 'Zadarski suhozid', desc: 'Puni benkovački kamen + kapa' },
  { id: 'dry_stone_alu', label: 'Suhozid + ALU', desc: 'Kameni sokl + antracit lamele' },
  { id: 'modern_alu', label: 'Moderna ALU', desc: 'Betonski sokl + antracit letvice' },
];

const ROOM_FLOOR_OPTIONS: Array<{
  id: RoomFloorFinishId;
  label: string;
  desc: string;
  swatch: string;
}> = [
  { id: 'oak_parquet', label: 'Hrastov parket', desc: 'Troslojni četkani hrast', swatch: '#b88e5c' },
  { id: 'travertine', label: 'Travertin kamen', desc: 'Mediteranski brušeni kamen', swatch: '#e5dac6' },
  { id: 'microcement', label: 'Mikrocement', desc: 'Bešavni moderni pod', swatch: '#b9b6ae' },
  { id: 'ceramic_tile', label: 'Keramika', desc: 'Porculanska 60×120 cm', swatch: '#dfe6ec' },
];

const INTERIOR_WALL_SWATCHES = [
  { hex: '#f3f1eb', name: 'Toplo bijela (RAL 9010)' },
  { hex: '#fafafa', name: 'Čisto bijela' },
  { hex: '#ebe3d5', name: 'Pješčani bež' },
  { hex: '#dfe3e6', name: 'Svijetlo siva' },
  { hex: '#d7dcd3', name: 'Maslinasto siva' },
];

const CHIMNEY_CLADDING_OPTIONS: Array<{ id: ChimneyCladdingId; label: string; desc: string }> = [
  { id: 'anthracite', label: 'Antracit lim', desc: 'Tamnosivi aluminijski opšav' },
  { id: 'stone', label: 'Benkovački kamen', desc: 'Klesani dalmatinski kamen' },
  { id: 'plaster', label: 'Fasadna žbuka', desc: 'U boji glavne fasade' },
];

const DEFAULT_MED_GARDEN: MediterraneanGardenConfig = {
  enabled: true,
  fenceStyle: 'dry_stone_alu',
  hasSlidingGate: true,
  gateOpen: false,
  hasOlivesAndLavender: true,
  hasOutdoorShower: true,
  hasSunLoungers: true,
  hasSummerKitchen: true,
};

const DEFAULT_SOLAR_EV: SolarEvConfig = {
  enabled: true,
  pvKwp: 8,
  batteryKwh: 10,
  hasEvCharger: true,
  evChargerKw: 11,
  evAnnualKm: 15000,
  annualConsumptionKwh: 9500,
  includeFzoeuSubsidy: true,
};

const DEFAULT_NIGHT_LIGHTING: NightLightingConfig = {
  kelvin: 2700,
  facadeLed: true,
  poolLed: true,
  gardenBollards: true,
};

// Unified Porsche Obsidian Studio styles — immune to dark/light CSS override clashes!
const PANEL_SHELL =
  'bg-[#10131A]/96 border border-white/15 text-[#F3F4F6] shadow-[0_20px_50px_rgba(0,0,0,0.68)]';
const SECTION_BOX = 'p-2.5 rounded-[6px] bg-[#161A23] border border-white/10 space-y-2.5';
const SUB_TEXT = 'text-[#9CA3AF]';
const SELECT_CLASS =
  'w-full px-2.5 py-1.5 rounded-[5px] bg-[#1B202C] border border-white/14 text-xs text-[#F3F4F6] cursor-pointer focus:outline-none focus:border-[#E05A2B]';
const OPTION_CLASS = 'bg-[#141821] text-[#F3F4F6]';
const BTN_IDLE =
  'bg-[#1D222F] hover:bg-[#262D3D] border-white/12 text-[#F3F4F6] hover:border-white/28';
const BTN_ACTIVE_ACCENT = 'bg-[#E05A2B] border-[#E05A2B] text-white font-semibold';
const BTN_ACTIVE_LIGHT = 'bg-[#F3F4F6] border-[#F3F4F6] text-[#10131A] font-semibold';
const BTN_DANGER =
  'w-full py-1.5 px-2.5 rounded-[5px] border border-red-400/35 bg-red-500/12 hover:bg-red-500/22 text-red-300 text-[11px] font-medium flex items-center justify-between cursor-pointer transition';

export const PartQuickInspector: React.FC<PartQuickInspectorProps> = ({
  part,
  targetId,
  facadeSide,
  clickRatio,
  facadeFloor,
  isNightLed,
  config,
  structural,
  physics,
  onUpdateConfig,
  onToggleNightLed,
  onSelectOpeningId,
  onFocusElement,
  onResetCamera,
  onToggleBuildingGizmo,
  onOpenInteriorConfigurator,
  onOpenFullPhase,
  onClose,
}) => {
  const meta = PART_META[part];
  // Defer heavy multi-BOM price delta comparisons while dragging sliders so 3D & UI stay butter-smooth!
  const deferredCfg = useDeferredValue(config);

  const selectedOpening =
    part === 'window' && targetId
      ? config.floorplan.openings.find((o) => o.id === targetId)
      : undefined;

  const openingWallSpanM = selectedOpening
    ? selectedOpening.side === 'south' || selectedOpening.side === 'north'
      ? config.widthM
      : config.lengthM
    : facadeSide === 'east' || facadeSide === 'west'
      ? config.lengthM
      : config.widthM;

  const openingKindDeltas = useMemo(() => {
    const defOpening =
      part === 'window' && targetId
        ? deferredCfg.floorplan.openings.find((o) => o.id === targetId)
        : undefined;
    if (!defOpening) return null;
    const defSpan =
      defOpening.side === 'south' || defOpening.side === 'north'
        ? deferredCfg.widthM
        : deferredCfg.lengthM;
    const kinds: OpeningKind[] = ['window', 'sliding_wall', 'balcony_door', 'entrance_door'];
    const map: Record<OpeningKind, number> = {
      window: 0,
      sliding_wall: 0,
      balcony_door: 0,
      entrance_door: 0,
    };
    for (const k of kinds) {
      if (k === defOpening.kind) {
        map[k] = 0;
      } else {
        const nextFp = convertOpeningKind(
          deferredCfg.floorplan,
          defOpening.id,
          k,
          defSpan,
          deferredCfg.floorHeightM,
        );
        map[k] = computeConfigPriceDeltaEur(deferredCfg, structural, { floorplan: nextFp });
      }
    }
    const closeDelta = computeConfigPriceDeltaEur(deferredCfg, structural, {
      floorplan: closeOpeningById(deferredCfg.floorplan, defOpening.id),
    });
    return { map, closeDelta };
  }, [part, targetId, deferredCfg, structural]);

  const openingSolarInsight = useMemo(() => {
    if (part !== 'window' || !selectedOpening) return null;
    return analyzeOpeningSolarLoad(selectedOpening, config);
  }, [part, selectedOpening, config]);

  const openingStructFit = useMemo(() => {
    if (part !== 'window' || !selectedOpening) return null;
    return analyzeOpeningStructuralFit(
      selectedOpening,
      config.floorplan.openings,
      openingWallSpanM,
      config.tieColumnSizeMm,
    );
  }, [part, selectedOpening, config.floorplan.openings, openingWallSpanM, config.tieColumnSizeMm]);

  const activeInterior = getDefaultInteriorConfig(config);
  const allInteriorRooms = getDisplayInteriorRooms(config);
  const selectedRoom =
    part === 'room' && targetId
      ? allInteriorRooms.find((r) => r.id === targetId)
      : undefined;

  const patchRoomInterior = (
    roomId: string,
    patch: {
      floorFinish?: RoomFloorFinishId;
      interiorStyle?: keyof typeof INTERIOR_STYLES;
      lightingType?: keyof typeof INTERIOR_LIGHTING_META;
    },
  ) => {
    onUpdateConfig({
      floorplan: {
        ...config.floorplan,
        rooms: allInteriorRooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
      },
    });
  };

  const veluxDeltas = useMemo(() => {
    if (part !== 'velux') return null;
    const out: Record<number, number> = {};
    for (const c of [0, 2, 4, 6]) {
      out[c] =
        c === deferredCfg.veluxCount
          ? 0
          : computeConfigPriceDeltaEur(deferredCfg, structural, { veluxCount: c });
    }
    return out;
  }, [part, deferredCfg, structural]);

  const railingDeltas = useMemo(() => {
    if (part !== 'railing') return null;
    const out: Record<BalconyRailingId, number> = {
      glass: 0,
      alu_slats: 0,
      solid_wall: 0,
      steel_bars: 0,
    };
    const cur = deferredCfg.balconyRailing ?? 'glass';
    for (const opt of RAILING_OPTIONS) {
      out[opt.id] =
        opt.id === cur
          ? 0
          : computeConfigPriceDeltaEur(deferredCfg, structural, { balconyRailing: opt.id });
    }
    return out;
  }, [part, deferredCfg, structural]);

  const stoneAccentDelta = useMemo(() => {
    if (part !== 'facade') return 0;
    return computeConfigPriceDeltaEur(deferredCfg, structural, {
      hasStoneFacadeAccent: !deferredCfg.hasStoneFacadeAccent,
    });
  }, [part, deferredCfg, structural]);

  const metricSummary = (() => {
    switch (part) {
      case 'foundation':
        return `Tlo σ = ${structural.foundationContactStressKpa} / ${structural.soilAllowableStressKpa} kPa`;
      case 'waterproofing':
        return `U_pod = ${physics.uFloor.toFixed(2)} W/m²K · XPS ${config.foundationXpsThicknessMm} mm`;
      case 'wall':
        return `Debljina ${MASONRY_CATALOG[config.masonry].thicknessMm} mm · U_zid ${physics.uWall.toFixed(2)}`;
      case 'slab':
        return `Maks. raspon L_max = ${structural.maxClearSpanM} m · d = ${config.slabThicknessMm} mm`;
      case 'roof':
        return `U_krov = ${physics.uRoof.toFixed(2)} W/m²K · Snijeg ${structural.snowLoadKnM2} kN/m²`;
      case 'window':
        return selectedOpening
          ? `${OPENING_KIND_LABELS[selectedOpening.kind]} · ${selectedOpening.widthM.toFixed(2)}×${selectedOpening.heightM.toFixed(2)} m · ${FACADE_SIDE_LABELS[selectedOpening.side]}`
          : `U_w = ${physics.uWindow.toFixed(2)} W/m²K · Zvuk ${physics.windowRwDb} dB`;
      case 'facade':
        return facadeSide
          ? `${FACADE_SIDE_LABELS[facadeSide]} · U_zid ${physics.uWall.toFixed(2)} W/m²K`
          : `U_zid = ${physics.uWall.toFixed(2)} W/m²K · Fasada R'_w ${physics.facadeRwDb} dB`;
      case 'hvac':
        return `Razred ${physics.energyClass} · Grijanje ~${physics.annualHeatingCostEur} €/god`;
      case 'railing': {
        const curRail = RAILING_OPTIONS.find((r) => r.id === (config.balconyRailing ?? 'glass'));
        return `${curRail?.label ?? 'Staklena VSG'} · dubina ${(config.balconyDepthM ?? 1.7).toFixed(1)} m`;
      }
      case 'pool':
        return `${(config.poolLengthM ?? 8.5).toFixed(1)} × ${(config.poolWidthM ?? 4.0).toFixed(1)} m · ${((config.poolLengthM ?? 8.5) * (config.poolWidthM ?? 4.0)).toFixed(0)} m²`;
      case 'pergola':
        return 'Motorizirane ALU lamele · Južna terasa';
      case 'garage':
        return `Širina ${(config.garageWidthM ?? 4.2).toFixed(1)} m · ${(config.garageSide ?? 'west') === 'west' ? 'Zapad' : 'Istok'}`;
      case 'fence': {
        const st = config.mediterraneanGarden?.fenceStyle ?? 'dry_stone_alu';
        const curFence = FENCE_OPTIONS.find((f) => f.id === st);
        return `${curFence?.label ?? 'Suhozid + ALU'} · Kapija ${config.mediterraneanGarden?.hasSlidingGate ? 'DA' : 'NE'}`;
      }
      case 'solar': {
        const pv = config.solarEv?.pvKwp ?? 8;
        const bat = config.solarEv?.batteryKwh ?? 10;
        return `${pv} kWp (~${Math.round(pv * 1450).toLocaleString('hr-HR')} kWh/god Zadar) · Bat. ${bat} kWh`;
      }
      case 'kitchen':
        return 'Dalmatinski komin, granitna radna ploča i sudoper';
      case 'room':
        return selectedRoom
          ? `${selectedRoom.areaM2} m² · ${INTERIOR_STYLES[getEffectiveRoomStyle(selectedRoom, activeInterior)].nameHr}`
          : 'Interijer po sobama, podovi, rasvjeta i namještaj';
      case 'staircase':
        return STAIRCASE_STYLE_META[activeInterior.staircaseStyle].labelHr;
      case 'velux':
        return `Aktivno ${config.veluxCount} kom · krovni prozori na južnoj plohi`;
      case 'chimney':
        return `Schiedel dimnjak + kamin · ${CHIMNEY_CLADDING_OPTIONS.find((c) => c.id === (config.chimneyCladding ?? 'anthracite'))?.label ?? 'Antracit'}`;
    }
  })();

  const headerTitle =
    part === 'window' && selectedOpening
      ? `${OPENING_KIND_LABELS[selectedOpening.kind]} (${FACADE_SIDE_LABELS[selectedOpening.side]})`
      : part === 'room' && selectedRoom
        ? `${selectedRoom.name} (${selectedRoom.areaM2} m²)`
        : (part === 'facade' || part === 'wall') && facadeSide
          ? `${meta.title} · ${FACADE_SIDE_LABELS[facadeSide]}`
          : meta.title;

  const activeNightLighting: NightLightingConfig = {
    ...DEFAULT_NIGHT_LIGHTING,
    ...(config.nightLighting ?? {}),
  };

  const activeGarden: MediterraneanGardenConfig = {
    ...DEFAULT_MED_GARDEN,
    ...(config.mediterraneanGarden ?? {}),
  };

  const activeSolar: SolarEvConfig = {
    ...DEFAULT_SOLAR_EV,
    ...(config.solarEv ?? {}),
  };

  const handleAddOpeningHere = (kind: OpeningKind) => {
    const side: FacadeSide = facadeSide ?? 'south';
    const ratio = clickRatio ?? 0.5;
    const scope: 'all' | 'ground' | 'upper' =
      kind === 'entrance_door'
        ? 'ground'
        : facadeFloor === 0
          ? 'ground'
          : facadeFloor && facadeFloor > 0
            ? 'upper'
            : 'all';
    const { floorplan, createdId } = addOpeningOnFacade(
      config.floorplan,
      side,
      kind,
      ratio,
      openingWallSpanM,
      config.floorHeightM,
      scope,
    );
    onUpdateConfig({ floorplan });
    onSelectOpeningId?.(createdId);
  };

  const quickPalette = useMemo(
    () => getQuickMaterialPaletteForPart(config, part, structural),
    [config, part, structural],
  );

  return (
    <div
      className={`absolute top-[86px] left-4 z-20 w-[min(92vw,344px)] max-h-[calc(100%-174px)] overflow-y-auto rounded-[8px] p-3.5 space-y-2.5 ${PANEL_SHELL}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header with Camera Focus & Reset */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
        <div className="min-w-0">
          <div className="text-[9.5px] font-mono uppercase tracking-[0.11em] text-[#E8663A] font-semibold">
            3D Odabir · Faza 0{meta.phase}
          </div>
          <div className="text-[13.5px] font-semibold leading-snug mt-0.5 text-[#F3F4F6] truncate">
            {headerTitle}
          </div>
          <div className={`text-[10.5px] font-mono mt-0.5 ${SUB_TEXT}`}>{metricSummary}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onFocusElement && (
            <button
              type="button"
              onClick={onFocusElement}
              title="Približi kameru na odabrani element"
              className="p-1.5 rounded-[5px] cursor-pointer transition text-white/75 hover:text-[#E8663A] hover:bg-white/10"
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          )}
          {onResetCamera && (
            <button
              type="button"
              onClick={onResetCamera}
              title="Vrati puni pogled na objekt"
              className="p-1.5 rounded-[5px] cursor-pointer transition text-white/70 hover:text-white hover:bg-white/10"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Zatvori (Esc)"
            className="p-1.5 rounded-[5px] cursor-pointer transition text-white/70 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* #1: 3D MATERIAL PICKER SWATCH PALETTE WITH LIVE ZADAR BOM PRICE DELTAS */}
      {quickPalette && (
        <div className="rounded-[6px] bg-white/[0.04] border border-white/12 p-2.5 space-y-2">
          <div className="text-[9.5px] font-mono uppercase tracking-[0.09em] text-[#E8663A] font-semibold flex items-center gap-1">
            <Wand2 className="w-3 h-3" />
            <span>{quickPalette.heading}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {quickPalette.swatches.map((sw) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => onUpdateConfig(sw.patch)}
                className={`text-left p-2 rounded-[5px] border transition cursor-pointer flex items-start gap-2 ${
                  sw.selected
                    ? 'border-[#E05A2B] bg-[#E05A2B]/18 ring-1 ring-[#E05A2B]/40'
                    : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/25'
                }`}
              >
                <span
                  className="w-4 h-4 mt-0.5 rounded-[3px] border border-white/30 shrink-0 shadow-inner"
                  style={{ backgroundColor: sw.swatchHex }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-semibold text-white leading-tight truncate">
                    {sw.label}
                  </div>
                  <div className="text-[9px] text-white/55 truncate mt-0.5">{sw.spec}</div>
                  <div
                    className={`mt-0.5 font-mono text-[9.5px] font-bold ${
                      sw.selected
                        ? 'text-[#F6AD8F]'
                        : sw.priceDeltaEur < 0
                          ? 'text-emerald-400'
                          : sw.priceDeltaEur > 0
                            ? 'text-amber-300'
                            : 'text-white/60'
                    }`}
                  >
                    {sw.priceDeltaLabel}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Instant Controls */}
      <div className="space-y-2.5 text-xs">
        {part === 'foundation' && (
          <>
            <FieldLabel text="Tip temeljenja">
              <select
                value={config.foundationType}
                onChange={(e) => onUpdateConfig({ foundationType: e.target.value as FoundationTypeId })}
                className={SELECT_CLASS}
              >
                {Object.values(FOUNDATION_TYPES).map((f) => (
                  <option key={f.id} value={f.id} className={OPTION_CLASS}>
                    {f.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Klasa betona">
              <select
                value={config.concreteClass}
                onChange={(e) => onUpdateConfig({ concreteClass: e.target.value as ConcreteClassId })}
                className={SELECT_CLASS}
              >
                {Object.values(CONCRETE_CLASSES).map((c) => (
                  <option key={c.id} value={c.id} className={OPTION_CLASS}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </>
        )}

        {part === 'waterproofing' && (
          <>
            <FieldLabel text="Hidroizolacija">
              <select
                value={config.waterproofing}
                onChange={(e) => onUpdateConfig({ waterproofing: e.target.value as WaterproofingId })}
                className={SELECT_CLASS}
              >
                {Object.values(WATERPROOFINGS).map((w) => (
                  <option key={w.id} value={w.id} className={OPTION_CLASS}>
                    {w.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina XPS (mm)"
              options={[0, 80, 100, 120, 160, 200]}
              value={config.foundationXpsThicknessMm}
              onChange={(v) => onUpdateConfig({ foundationXpsThicknessMm: v })}
            />
          </>
        )}

        {part === 'wall' && (
          <FieldLabel text="Nosivi zid (stvarna debljina)">
            <select
              value={config.masonry}
              onChange={(e) => {
                const nextId = e.target.value as MasonryId;
                const m = MASONRY_CATALOG[nextId];
                const patch: Partial<BuildingConfig> = { masonry: nextId };
                if (m.requiresPrecisionMortar && config.mortar === 'cement_m5') {
                  patch.mortar = 'dryfix_thin';
                } else if (!m.requiresPrecisionMortar && config.mortar === 'dryfix_thin') {
                  patch.mortar = 'cement_m5';
                }
                onUpdateConfig(patch);
              }}
              className={SELECT_CLASS}
            >
              {Object.values(MASONRY_CATALOG).map((m) => (
                <option key={m.id} value={m.id} className={OPTION_CLASS}>
                  {m.name} ({m.brand})
                </option>
              ))}
            </select>
          </FieldLabel>
        )}

        {part === 'slab' && (
          <>
            <FieldLabel text="Međukatna konstrukcija">
              <select
                value={config.slabType}
                onChange={(e) => onUpdateConfig({ slabType: e.target.value as SlabTypeId })}
                className={SELECT_CLASS}
              >
                {Object.values(SLAB_TYPES).map((s) => (
                  <option key={s.id} value={s.id} className={OPTION_CLASS}>
                    {s.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina ploče (mm)"
              options={[160, 180, 200, 220, 240, 260]}
              value={config.slabThicknessMm}
              onChange={(v) => onUpdateConfig({ slabThicknessMm: v })}
            />
          </>
        )}

        {part === 'roof' && (
          <>
            <FieldLabel text="Oblik krova">
              <select
                value={config.roofShape}
                onChange={(e) => {
                  const rs = ROOF_SHAPES[e.target.value as RoofShapeId];
                  const patch: Partial<BuildingConfig> = {
                    roofShape: rs.id,
                    roofPitchDeg: rs.defaultPitchDeg,
                  };
                  if (rs.id === 'flat') {
                    patch.roofStructure = 'rc_flat_220';
                    patch.roofCovering = 'sika_flat_gravel';
                  } else if (config.roofShape === 'flat') {
                    patch.roofStructure = 'timber_c24_12x18';
                    patch.roofCovering =
                      rs.id === 'mono' ? 'lindab_standing_seam' : 'tondach_kontinental';
                  }
                  onUpdateConfig(patch);
                }}
                className={SELECT_CLASS}
              >
                {Object.values(ROOF_SHAPES).map((r) => (
                  <option key={r.id} value={r.id} className={OPTION_CLASS}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Krovni pokrov">
              <select
                value={config.roofCovering}
                onChange={(e) => onUpdateConfig({ roofCovering: e.target.value as RoofCoveringId })}
                className={SELECT_CLASS}
              >
                {Object.values(ROOF_COVERINGS).map((rc) => (
                  <option key={rc.id} value={rc.id} className={OPTION_CLASS}>
                    {rc.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Krovna izolacija">
              <select
                value={config.roofInsulation}
                onChange={(e) => onUpdateConfig({ roofInsulation: e.target.value as RoofInsulationId })}
                className={SELECT_CLASS}
              >
                {Object.values(ROOF_INSULATIONS).map((ri) => (
                  <option key={ri.id} value={ri.id} className={OPTION_CLASS}>
                    {ri.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina krovne izolacije (mm)"
              options={[140, 160, 200, 240, 280, 320]}
              value={config.roofInsulationThicknessMm}
              onChange={(v) => onUpdateConfig({ roofInsulationThicknessMm: v })}
            />
          </>
        )}

        {part === 'window' && (
          <>
            {selectedOpening && (
              <div className={`${SECTION_BOX} border-[#E05A2B]/35`}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#E8663A] font-semibold">
                    Zamijeni ovaj otvor
                  </span>
                  <span className={`text-[10px] font-mono ${SUB_TEXT}`}>
                    ↔ Povuci 3D strelicu (10 cm)
                  </span>
                </div>

                {/* 1-click conversion with Porsche price deltas */}
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['window', 'Prozor'],
                      ['sliding_wall', 'Klizna stijena'],
                      ['balcony_door', 'Balkonska vrata'],
                      ['entrance_door', 'Ulazna vrata'],
                    ] as Array<[OpeningKind, string]>
                  ).map(([kind, label]) => {
                    const active = selectedOpening.kind === kind;
                    const delta = openingKindDeltas?.map[kind] ?? 0;
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            floorplan: convertOpeningKind(
                              config.floorplan,
                              selectedOpening.id,
                              kind,
                              openingWallSpanM,
                              config.floorHeightM,
                            ),
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer border text-left ${
                          active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                        }`}
                      >
                        <div className="leading-tight">{label}</div>
                        <div
                          className={`text-[9.5px] font-mono mt-0.5 ${
                            active
                              ? 'text-white/90'
                              : delta > 0
                                ? 'text-amber-300'
                                : delta < 0
                                  ? 'text-emerald-400'
                                  : SUB_TEXT
                          }`}
                        >
                          {active ? 'Aktivno' : formatPriceDeltaEur(delta)}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Live Zadar summer solar gain & single-opening cost insight */}
                {openingSolarInsight && (
                  <div
                    className={`px-2.5 py-2 rounded-[5px] border text-[10.5px] space-y-0.5 ${
                      openingSolarInsight.summerRisk === 'high'
                        ? 'border-amber-400/35 bg-amber-500/10'
                        : 'border-white/10 bg-[#11151E]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[#F3F4F6]">
                      <span className="flex items-center gap-1.5">
                        <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          {openingSolarInsight.totalAreaM2} m² · {openingSolarInsight.peakSummerSolarWM2} W/m²
                        </span>
                      </span>
                      <span className="font-semibold text-white">
                        ~{openingSolarInsight.estimatedCostEur.toLocaleString('hr-HR')} €
                      </span>
                    </div>
                    <div className={`text-[10px] leading-snug ${SUB_TEXT}`}>
                      {openingSolarInsight.recommendation}
                    </div>
                  </div>
                )}

                {/* Eurocode 2 AB Lintel spec + Opening Collision & Tie-Column Clash Warning */}
                {openingStructFit && (
                  <div
                    className={`px-2.5 py-2 rounded-[5px] border text-[10px] space-y-1 ${
                      openingStructFit.hasCollision || openingStructFit.hasCornerEncroachment
                        ? 'border-red-400/45 bg-red-500/12'
                        : openingStructFit.needsReinforcedBeam
                          ? 'border-sky-400/35 bg-sky-500/10'
                          : 'border-white/10 bg-[#11151E]'
                    }`}
                  >
                    <div className="font-mono text-[10px] text-[#E5E7EB] leading-snug">
                      {openingStructFit.lintelSpec}
                    </div>
                    {openingStructFit.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-red-300 leading-snug">
                        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-red-400" />
                        <span>{w}</span>
                      </div>
                    ))}
                    {openingStructFit.autoFixPositionRatio !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                              positionRatio: openingStructFit.autoFixPositionRatio!,
                            }),
                          })
                        }
                        className="w-full mt-1 py-1.5 px-2 rounded-[4px] bg-[#E05A2B] hover:bg-[#c94e23] text-white text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>
                          Automatski poravnaj otvor ({Math.round(openingStructFit.autoFixPositionRatio * 100)}%)
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Interactive live sliding-wall leaf opener (0..100%) */}
                {selectedOpening.kind === 'sliding_wall' && (
                  <RangeSlider
                    label="Otvori kliznu stijenu u 3D-u"
                    value={Math.round((selectedOpening.slideOpenRatio ?? 0) * 100)}
                    min={0}
                    max={100}
                    step={5}
                    unit="%"
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          slideOpenRatio: v / 100,
                        }),
                      })
                    }
                  />
                )}

                {/* Live per-opening geometry sliders */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-0.5">
                  <RangeSlider
                    label="Širina"
                    value={selectedOpening.widthM}
                    min={0.6}
                    max={Math.max(2.0, Math.min(5.2, Number((openingWallSpanM - 1.0).toFixed(1))))}
                    step={0.1}
                    unit="m"
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          widthM: v,
                        }),
                      })
                    }
                  />
                  <RangeSlider
                    label="Visina"
                    value={selectedOpening.heightM}
                    min={0.6}
                    max={Math.max(1.8, Number((config.floorHeightM - 0.3).toFixed(1)))}
                    step={0.1}
                    unit="m"
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          heightM: v,
                        }),
                      })
                    }
                  />
                  <RangeSlider
                    label="Parapet"
                    value={selectedOpening.sillHeightM}
                    min={0}
                    max={1.6}
                    step={0.1}
                    unit="m"
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          sillHeightM: v,
                        }),
                      })
                    }
                  />
                  <RangeSlider
                    label="Pozicija"
                    value={Math.round(selectedOpening.positionRatio * 100)}
                    min={12}
                    max={88}
                    step={2}
                    unit="%"
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          positionRatio: v / 100,
                        }),
                      })
                    }
                  />
                </div>

                {/* Floor scope selector */}
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  {(
                    [
                      ['all', 'Sve etaže'],
                      ['ground', 'Prizemlje'],
                      ['upper', 'Katovi'],
                    ] as Array<[typeof selectedOpening.floors, string]>
                  ).map(([fl, lbl]) => {
                    const active = selectedOpening.floors === fl;
                    return (
                      <button
                        key={fl}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                              floors: fl,
                            }),
                          })
                        }
                        className={`py-1.5 rounded-[4px] text-[10.5px] font-medium transition cursor-pointer border ${
                          active ? BTN_ACTIVE_LIGHT : BTN_IDLE
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>

                {/* Duplicate adjacent & Mirror opposite */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const res = duplicateOpeningAdjacent(
                        config.floorplan,
                        selectedOpening.id,
                        openingWallSpanM,
                      );
                      onUpdateConfig({ floorplan: res.floorplan });
                      if (res.createdId) onSelectOpeningId?.(res.createdId);
                    }}
                    className={`py-1.5 px-2 rounded-[5px] border text-[10.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${BTN_IDLE}`}
                  >
                    <Copy className="w-3 h-3 text-[#9CA3AF]" />
                    <span>Dupliciraj pored</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = mirrorOpeningOpposite(config.floorplan, selectedOpening.id);
                      onUpdateConfig({ floorplan: res.floorplan });
                      if (res.createdId) onSelectOpeningId?.(res.createdId);
                    }}
                    className={`py-1.5 px-2 rounded-[5px] border text-[10.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${BTN_IDLE}`}
                  >
                    <FlipHorizontal2 className="w-3 h-3 text-[#9CA3AF]" />
                    <span>Zrcali suprotno</span>
                  </button>
                </div>

                {/* Close opening completely -> solid wall */}
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      floorplan: closeOpeningById(config.floorplan, selectedOpening.id),
                    });
                    onClose();
                  }}
                  className={BTN_DANGER}
                >
                  <span className="flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Zatvori otvor (Puni zid)</span>
                  </span>
                  {openingKindDeltas && (
                    <span className="font-mono text-[10px] text-red-200">
                      {formatPriceDeltaEur(openingKindDeltas.closeDelta)}
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Global Joinery Color, Profile, Glazing & Shading */}
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                  Boja profila stolarije
                </span>
                <span className="text-[10.5px] font-medium text-[#F3F4F6]">
                  {WINDOW_COLORS[config.windowColor].name}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {Object.values(WINDOW_COLORS).map((wc) => (
                  <button
                    key={wc.id}
                    type="button"
                    title={wc.name}
                    onClick={() => onUpdateConfig({ windowColor: wc.id as WindowColorId })}
                    className={`w-7 h-7 rounded-[4px] border cursor-pointer transition ${
                      config.windowColor === wc.id
                        ? 'ring-2 ring-[#E05A2B] ring-offset-1 ring-offset-[#10131A] border-transparent scale-105'
                        : 'border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: wc.hex }}
                  />
                ))}
              </div>
            </div>

            <FieldLabel text="Profil stolarije">
              <select
                value={config.windowProfile}
                onChange={(e) => onUpdateConfig({ windowProfile: e.target.value as WindowProfileId })}
                className={SELECT_CLASS}
              >
                {Object.values(WINDOW_PROFILES).map((wp) => (
                  <option key={wp.id} value={wp.id} className={OPTION_CLASS}>
                    {wp.name} ({wp.material})
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="IZO Staklo">
              <select
                value={config.glazing}
                onChange={(e) => onUpdateConfig({ glazing: e.target.value as GlazingId })}
                className={SELECT_CLASS}
              >
                {Object.values(GLAZINGS).map((g) => (
                  <option key={g.id} value={g.id} className={OPTION_CLASS}>
                    {g.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Vanjska sjenila">
              <select
                value={config.shading}
                onChange={(e) => onUpdateConfig({ shading: e.target.value as ShadingId })}
                className={SELECT_CLASS}
              >
                <option value="none" className={OPTION_CLASS}>
                  Bez sjenila
                </option>
                <option value="alu_shutters" className={OPTION_CLASS}>
                  ALU rolete u kutiji
                </option>
                <option value="raffstore" className={OPTION_CLASS}>
                  Raffstore vanjske žaluzine
                </option>
              </select>
            </FieldLabel>
            {config.shading !== 'none' && (
              <RangeSlider
                label={
                  config.shading === 'raffstore'
                    ? 'Spuštenost Raffstore lamela'
                    : 'Spuštenost ALU roleta'
                }
                value={Math.round((config.shadingDropRatio ?? 0.22) * 100)}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(v) => onUpdateConfig({ shadingDropRatio: v / 100 })}
              />
            )}
          </>
        )}

        {part === 'railing' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Tip balkonske ograde
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {RAILING_OPTIONS.map((opt) => {
                  const active = (config.balconyRailing ?? 'glass') === opt.id;
                  const delta = railingDeltas?.[opt.id] ?? 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ balconyRailing: opt.id })}
                      className={`p-2 rounded-[5px] border text-left transition cursor-pointer ${
                        active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                      <div className={`text-[9.5px] leading-snug mt-0.5 ${active ? 'text-white/85' : SUB_TEXT}`}>
                        {opt.desc}
                      </div>
                      <div
                        className={`text-[9.5px] font-mono mt-1 ${
                          active
                            ? 'text-white/95 font-semibold'
                            : delta > 0
                              ? 'text-amber-300'
                              : delta < 0
                                ? 'text-emerald-400'
                                : SUB_TEXT
                        }`}
                      >
                        {active ? 'Aktivno' : formatPriceDeltaEur(delta)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Strana balkona
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['south', 'Jug'],
                    ['east', 'Istok'],
                    ['west', 'Zapad'],
                  ] as Array<[BalconySide, string]>
                ).map(([s, lbl]) => {
                  const active = (config.balconySide ?? 'south') === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onUpdateConfig({ balconySide: s })}
                      className={`py-1.5 rounded-[4px] text-[11px] font-medium border cursor-pointer transition ${
                        active ? BTN_ACTIVE_LIGHT : BTN_IDLE
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>

            <RangeSlider
              label="Dubina balkona"
              value={config.balconyDepthM ?? 1.7}
              min={1.2}
              max={2.6}
              step={0.1}
              unit="m"
              onChange={(v) => onUpdateConfig({ balconyDepthM: v })}
            />

            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasBalcony: false });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni balkon s objekta</span>
            </button>
          </div>
        )}

        {part === 'pool' && (
          <div className="space-y-3">
            <div className="px-2.5 py-1.5 rounded-[5px] bg-[#161A23] border border-white/10 text-[10px] font-mono text-[#CBD5E1] flex items-center justify-between">
              <span>↔ Povuci 3D X/Z strelice iznad bazena</span>
              {((config.poolOffsetX ?? 0) !== 0 || (config.poolOffsetZ ?? 0) !== 0) && (
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ poolOffsetX: 0, poolOffsetZ: 0 })}
                  className="text-[#E8663A] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <RangeSlider
              label="Duljina bazena"
              value={config.poolLengthM ?? 8.5}
              min={5.0}
              max={14.0}
              step={0.5}
              unit="m"
              onChange={(v) => onUpdateConfig({ poolLengthM: v })}
            />
            <RangeSlider
              label="Širina bazena"
              value={config.poolWidthM ?? 4.0}
              min={2.8}
              max={6.0}
              step={0.2}
              unit="m"
              onChange={(v) => onUpdateConfig({ poolWidthM: v })}
            />
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasPool: false });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni bazen</span>
            </button>
          </div>
        )}

        {part === 'pergola' && (
          <div className="space-y-2.5">
            <p className={`text-[11px] leading-relaxed ${SUB_TEXT}`}>
              Bioklimatska aluminijska pergola nad južnom terasom s rotirajućim lamelama za zaštitu od ljetnog sunca u Zadru.
            </p>
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasPergola: false });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni pergolu</span>
            </button>
          </div>
        )}

        {part === 'garage' && (
          <div className="space-y-3">
            <div className="px-2.5 py-1.5 rounded-[5px] bg-[#161A23] border border-white/10 text-[10px] font-mono text-[#CBD5E1] flex items-center justify-between">
              <span>↔ Povuci plavu 3D strelicu duž zida</span>
              {(config.garageOffsetZ ?? 0) !== 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ garageOffsetZ: 0 })}
                  className="text-[#E8663A] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="space-y-1">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Strana garaže
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['west', 'Zapad'],
                    ['east', 'Istok'],
                  ] as Array<[SideAttachment, string]>
                ).map(([s, lbl]) => {
                  const active = (config.garageSide ?? 'west') === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onUpdateConfig({ garageSide: s })}
                      className={`py-1.5 rounded-[4px] text-[11px] font-medium border cursor-pointer transition ${
                        active ? BTN_ACTIVE_LIGHT : BTN_IDLE
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
            <RangeSlider
              label="Širina garaže"
              value={config.garageWidthM ?? 4.2}
              min={3.5}
              max={6.5}
              step={0.1}
              unit="m"
              onChange={(v) => onUpdateConfig({ garageWidthM: v })}
            />
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasGarage: false });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni garažu</span>
            </button>
          </div>
        )}

        {part === 'facade' && (
          <>
            <FieldLabel text="Fasadna izolacija (ETICS)">
              <select
                value={config.facadeInsulation}
                onChange={(e) => {
                  const next = e.target.value as FacadeInsulationId;
                  onUpdateConfig({
                    facadeInsulation: next,
                    facadeInsulationThicknessMm:
                      next === 'none'
                        ? 0
                        : config.facadeInsulationThicknessMm === 0
                          ? 160
                          : config.facadeInsulationThicknessMm,
                  });
                }}
                className={SELECT_CLASS}
              >
                {Object.values(FACADE_INSULATIONS).map((fi) => (
                  <option key={fi.id} value={fi.id} className={OPTION_CLASS}>
                    {fi.name} (Požar {fi.fireClass})
                  </option>
                ))}
              </select>
            </FieldLabel>
            {config.facadeInsulation !== 'none' && (
              <QuickPills
                label="Debljina fasade (mm)"
                options={[80, 100, 120, 140, 160, 180, 200]}
                value={config.facadeInsulationThicknessMm}
                onChange={(v) => onUpdateConfig({ facadeInsulationThicknessMm: v })}
              />
            )}
            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Boja završne žbuke
              </div>
              <div className="flex items-center gap-1.5">
                {FACADE_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    onClick={() => onUpdateConfig({ facadeColorHex: sw.hex })}
                    className={`w-6 h-6 rounded-[4px] border cursor-pointer transition ${
                      config.facadeColorHex.toLowerCase() === sw.hex.toLowerCase()
                        ? 'ring-2 ring-[#E05A2B] ring-offset-1 ring-offset-[#10131A] border-transparent scale-105'
                        : 'border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ hasStoneFacadeAccent: !config.hasStoneFacadeAccent })
              }
              className={`w-full py-1.5 px-2.5 rounded-[5px] border text-[11px] font-medium cursor-pointer transition flex items-center justify-between ${
                config.hasStoneFacadeAccent
                  ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                  : BTN_IDLE
              }`}
            >
              <span>Benkovački kamen (akcent)</span>
              <span className="font-mono text-[10px]">
                {config.hasStoneFacadeAccent
                  ? `UKLJ. (${formatPriceDeltaEur(stoneAccentDelta)})`
                  : formatPriceDeltaEur(stoneAccentDelta)}
              </span>
            </button>

            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Kamen po pojedinoj fasadi
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['south', 'Jug'],
                    ['north', 'Sjever'],
                    ['east', 'Istok'],
                    ['west', 'Zapad'],
                  ] as Array<[FacadeSide, string]>
                ).map(([s, lbl]) => {
                  const list = config.facadeStoneSides ?? [];
                  const active = list.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        const next = active ? list.filter((x) => x !== s) : [...list, s];
                        onUpdateConfig({ facadeStoneSides: next });
                      }}
                      className={`py-1.5 rounded-[4px] text-[10.5px] font-medium border cursor-pointer transition ${
                        active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Click-to-Add New Opening right at the clicked spot on any exterior facade or wall */}
        {(part === 'facade' || part === 'wall') && facadeSide && (
          <div className={`${SECTION_BOX} border-[#E05A2B]/35`}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-[0.07em] text-[#E8663A] font-semibold flex items-center gap-1">
                <Plus className="w-3 h-3" />
                Dodaj otvor na ovu točku
              </span>
              <span className={`text-[10px] font-mono ${SUB_TEXT}`}>
                {Math.round((clickRatio ?? 0.5) * 100)}%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['window', '+ Prozor'],
                  ['sliding_wall', '+ Stijena'],
                  ['balcony_door', '+ Balkon.'],
                ] as Array<[OpeningKind, string]>
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleAddOpeningHere(k)}
                  className={`py-1.5 px-1.5 rounded-[5px] border text-[10.5px] font-medium cursor-pointer transition ${BTN_IDLE} hover:border-[#E05A2B] hover:text-[#FDBA9E]`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {onToggleBuildingGizmo && (
              <button
                type="button"
                onClick={onToggleBuildingGizmo}
                className="w-full py-1.5 px-2.5 rounded-[5px] border border-[#E05A2B]/45 bg-[#E05A2B]/14 hover:bg-[#E05A2B]/24 text-[#FDBA9E] text-[10.5px] font-semibold cursor-pointer transition"
              >
                ↔ Pomakni / Rotiraj cijelu kuću na parceli (3D Gizmo)
              </button>
            )}
          </div>
        )}

        {part === 'fence' && (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Stil dvorišne ograde
              </div>
              <div className="space-y-1.5">
                {FENCE_OPTIONS.map((opt) => {
                  const active = activeGarden.fenceStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          mediterraneanGarden: {
                            ...activeGarden,
                            enabled: true,
                            fenceStyle: opt.id,
                          },
                        })
                      }
                      className={`w-full p-2 rounded-[5px] border text-left transition cursor-pointer ${
                        active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{opt.label}</div>
                      <div className={`text-[9.5px] ${active ? 'text-white/85' : SUB_TEXT}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    mediterraneanGarden: {
                      ...activeGarden,
                      enabled: true,
                      hasSlidingGate: !activeGarden.hasSlidingGate,
                    },
                  })
                }
                className={`py-1.5 px-2 rounded-[5px] border text-[10.5px] font-medium cursor-pointer transition ${
                  activeGarden.hasSlidingGate
                    ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                    : BTN_IDLE
                }`}
              >
                Klizna kapija: {activeGarden.hasSlidingGate ? 'DA' : 'NE'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    mediterraneanGarden: {
                      ...activeGarden,
                      enabled: true,
                      gateOpen: !activeGarden.gateOpen,
                    },
                  })
                }
                className={`py-1.5 px-2 rounded-[5px] border text-[10.5px] font-medium cursor-pointer transition ${
                  activeGarden.gateOpen
                    ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                    : BTN_IDLE
                }`}
              >
                Kapija: {activeGarden.gateOpen ? 'OTVORENA' : 'ZATVORENA'}
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  mediterraneanGarden: {
                    ...activeGarden,
                    enabled: true,
                    hasOlivesAndLavender: !activeGarden.hasOlivesAndLavender,
                  },
                })
              }
              className={`w-full py-1.5 px-2.5 rounded-[5px] border text-[11px] font-medium cursor-pointer transition flex items-center justify-between ${
                activeGarden.hasOlivesAndLavender
                  ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                  : BTN_IDLE
              }`}
            >
              <span>Masline i lavanda u dvorištu</span>
              <span className="font-mono text-[10px]">
                {activeGarden.hasOlivesAndLavender ? 'UKLJ.' : 'ISKLJ.'}
              </span>
            </button>
          </div>
        )}

        {part === 'solar' && (
          <div className="space-y-3">
            <QuickPills
              label="Snaga elektrane (kWp)"
              options={[5, 8, 10, 12, 15]}
              value={Math.round(activeSolar.pvKwp)}
              onChange={(v) =>
                onUpdateConfig({
                  solarEv: { ...activeSolar, enabled: true, pvKwp: v },
                })
              }
            />
            <QuickPills
              label="Baterijski spremnik (kWh)"
              options={[0, 5, 10, 15, 20]}
              value={activeSolar.batteryKwh}
              onChange={(v) =>
                onUpdateConfig({
                  solarEv: { ...activeSolar, enabled: true, batteryKwh: v },
                })
              }
            />
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  solarEv: {
                    ...activeSolar,
                    enabled: true,
                    hasEvCharger: !activeSolar.hasEvCharger,
                  },
                })
              }
              className={`w-full py-1.5 px-2.5 rounded-[5px] border text-[11px] font-medium cursor-pointer transition flex items-center justify-between ${
                activeSolar.hasEvCharger
                  ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                  : BTN_IDLE
              }`}
            >
              <span>EV Wallbox punjač (11 kW)</span>
              <span className="font-mono text-[10px]">
                {activeSolar.hasEvCharger ? 'UKLJ.' : 'ISKLJ.'}
              </span>
            </button>
          </div>
        )}

        {part === 'kitchen' && (
          <div className="space-y-2.5">
            <p className={`text-[11px] leading-relaxed ${SUB_TEXT}`}>
              Vanjska dalmatinska ljetna kuhinja (benkovački komin, roštilj, granitna ploča i sudoper).
            </p>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  mediterraneanGarden: {
                    ...activeGarden,
                    enabled: true,
                    hasOutdoorShower: !activeGarden.hasOutdoorShower,
                  },
                })
              }
              className={`w-full py-1.5 px-2.5 rounded-[5px] border text-[11px] font-medium cursor-pointer transition flex items-center justify-between ${
                activeGarden.hasOutdoorShower
                  ? 'bg-[#E05A2B]/18 border-[#E05A2B] text-[#FDBA9E]'
                  : BTN_IDLE
              }`}
            >
              <span>Vanjski solarni tuš uz bazen</span>
              <span className="font-mono text-[10px]">
                {activeGarden.hasOutdoorShower ? 'UKLJ.' : 'ISKLJ.'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({
                  mediterraneanGarden: {
                    ...activeGarden,
                    enabled: true,
                    hasSummerKitchen: false,
                  },
                });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni ljetnu kuhinju</span>
            </button>
          </div>
        )}

        {part === 'room' && (
          <div className="space-y-3">
            {selectedRoom && (
              <>
                {/* PER-ROOM INTERIOR STYLE */}
                <div className={SECTION_BOX}>
                  <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                    Stil interijera ({selectedRoom.name})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {Object.values(INTERIOR_STYLES).map((st) => {
                      const active = getEffectiveRoomStyle(selectedRoom, activeInterior) === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => patchRoomInterior(selectedRoom.id, { interiorStyle: st.id })}
                          className={`p-2 rounded-[5px] border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold truncate">{st.nameHr}</div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {st.swatches.map((hex, idx) => (
                              <span
                                key={idx}
                                className="w-3 h-3 rounded-[2px] border border-black/30"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* KITCHEN OR BATHROOM SPECIFIC 3D LAYOUT SWITCH */}
                {inferRoomKind(selectedRoom) === 'kitchen' && (
                  <div className={SECTION_BOX}>
                    <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                      Tip 3D kuhinje
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.values(KITCHEN_LAYOUT_META).map((k) => {
                        const active = activeInterior.kitchenLayout === k.id;
                        return (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() =>
                              onUpdateConfig({
                                interiorDesign: { ...activeInterior, kitchenLayout: k.id },
                              })
                            }
                            className={`p-2 rounded-[5px] border text-left transition cursor-pointer ${
                              active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                            }`}
                          >
                            <div className="text-[11px] font-semibold leading-tight">{k.labelHr}</div>
                            <div className={`text-[9.5px] font-mono mt-0.5 ${active ? 'text-white/85' : SUB_TEXT}`}>
                              ~{k.baseEur.toLocaleString('hr-HR')} €
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {inferRoomKind(selectedRoom) === 'bathroom' && (
                  <div className={SECTION_BOX}>
                    <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                      Stil kupaonice (3D)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.values(BATHROOM_STYLE_META).map((b) => {
                        const active = activeInterior.bathroomStyle === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              onUpdateConfig({
                                interiorDesign: { ...activeInterior, bathroomStyle: b.id },
                              })
                            }
                            className={`p-2 rounded-[5px] border text-left transition cursor-pointer ${
                              active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                            }`}
                          >
                            <div className="text-[11px] font-semibold leading-tight">{b.labelHr}</div>
                            <div className={`text-[9.5px] font-mono mt-0.5 ${active ? 'text-white/85' : SUB_TEXT}`}>
                              ~{b.baseEur.toLocaleString('hr-HR')} €
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* FLOOR FINISH */}
                <div className="space-y-1.5">
                  <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                    Podna obloga sobe ({selectedRoom.name})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOM_FLOOR_OPTIONS.map((opt) => {
                      const active = getEffectiveRoomFloorFinish(selectedRoom, activeInterior) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patchRoomInterior(selectedRoom.id, { floorFinish: opt.id })}
                          className={`p-2 rounded-[5px] border text-left transition cursor-pointer ${
                            active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3 h-3 rounded-[2px] border border-black/25 shrink-0"
                              style={{ backgroundColor: opt.swatch }}
                            />
                            <span className="text-[11px] font-semibold leading-tight">{opt.label}</span>
                          </div>
                          <div className={`text-[9.5px] mt-0.5 ${active ? 'text-white/85' : SUB_TEXT}`}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ROOM ARCHITECTURAL LIGHTING */}
                <div className="space-y-1.5">
                  <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                    Rasvjeta sobe
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {Object.values(INTERIOR_LIGHTING_META).map((l) => {
                      const active = getEffectiveRoomLighting(selectedRoom, activeInterior) === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => patchRoomInterior(selectedRoom.id, { lightingType: l.id })}
                          className={`p-1.5 rounded-[5px] border text-left transition cursor-pointer ${
                            active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                          }`}
                        >
                          <div className="text-[10px] font-semibold leading-tight">{l.labelHr}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Boja unutarnjih zidova (interijer)
              </div>
              <div className="flex items-center gap-1.5">
                {INTERIOR_WALL_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    onClick={() => onUpdateConfig({ interiorWallColorHex: sw.hex })}
                    className={`w-7 h-7 rounded-[4px] border cursor-pointer transition ${
                      (config.interiorWallColorHex ?? '#f3f1eb').toLowerCase() === sw.hex.toLowerCase()
                        ? 'ring-2 ring-[#E05A2B] ring-offset-1 ring-offset-[#10131A] border-transparent scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            {onOpenInteriorConfigurator && (
              <button
                type="button"
                onClick={onOpenInteriorConfigurator}
                className="w-full py-2 px-3 rounded-[5px] bg-[#E05A2B] hover:bg-[#c84d22] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <span>Konfigurator interijera & Troškovnik</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {part === 'staircase' && (
          <div className="space-y-3">
            <div className={SECTION_BOX}>
              <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
                Konstrukcija i stil unutarnjeg stubišta
              </div>
              <div className="space-y-1.5">
                {Object.values(STAIRCASE_STYLE_META).map((s) => {
                  const active = activeInterior.staircaseStyle === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          interiorDesign: { ...activeInterior, staircaseStyle: s.id },
                        })
                      }
                      className={`w-full p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                        active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold">{s.labelHr}</span>
                        <span className="text-[10px] font-mono">
                          {s.pricePerFlightEur.toLocaleString('hr-HR')} €/krak
                        </span>
                      </div>
                      <div className={`text-[9.5px] mt-0.5 ${active ? 'text-white/85' : SUB_TEXT}`}>
                        {s.descHr}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {onOpenInteriorConfigurator && (
              <button
                type="button"
                onClick={onOpenInteriorConfigurator}
                className="w-full py-2 px-3 rounded-[5px] bg-[#E05A2B] hover:bg-[#c84d22] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <span>Konfigurator interijera & Troškovnik</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {part === 'velux' && (
          <div className="space-y-2.5">
            <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
              Broj krovnih prozora (Velux)
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 2, 4, 6].map((cnt) => {
                const active = config.veluxCount === cnt;
                const delta = veluxDeltas?.[cnt] ?? 0;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => {
                      onUpdateConfig({ veluxCount: cnt });
                      if (cnt === 0) onClose();
                    }}
                    className={`py-2 px-1 rounded-[5px] border text-center cursor-pointer transition ${
                      active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                    }`}
                  >
                    <div className="text-xs font-mono">{cnt === 0 ? 'Bez' : `${cnt}×`}</div>
                    <div
                      className={`text-[9px] font-mono mt-0.5 ${
                        active
                          ? 'text-white/90'
                          : delta > 0
                            ? 'text-amber-300'
                            : delta < 0
                              ? 'text-emerald-400'
                              : SUB_TEXT
                      }`}
                    >
                      {active ? 'Akt.' : formatPriceDeltaEur(delta)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {part === 'chimney' && (
          <div className="space-y-2.5">
            <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>
              Obloga dimnjaka iznad krova
            </div>
            <div className="space-y-1.5">
              {CHIMNEY_CLADDING_OPTIONS.map((opt) => {
                const active = (config.chimneyCladding ?? 'anthracite') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ chimneyCladding: opt.id })}
                    className={`w-full p-2 rounded-[5px] border text-left transition cursor-pointer ${
                      active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{opt.label}</div>
                    <div className={`text-[9.5px] ${active ? 'text-white/85' : SUB_TEXT}`}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasChimney: false });
                onClose();
              }}
              className={`${BTN_DANGER} justify-center gap-1.5`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni dimnjak i kamin</span>
            </button>
          </div>
        )}

        {/* Night LED Lighting Zone & Kelvin Controls */}
        {(part === 'facade' || part === 'pool' || part === 'fence') && (
          <div className={SECTION_BOX}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-[0.07em] font-semibold flex items-center gap-1.5 text-amber-300">
                <Lightbulb className="w-3.5 h-3.5" />
                Noćna LED rasvjeta & Kelvin
              </span>
              {onToggleNightLed && (
                <button
                  type="button"
                  onClick={onToggleNightLed}
                  className={`px-2 py-0.5 rounded-[4px] text-[9.5px] font-mono cursor-pointer border transition ${
                    isNightLed
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                      : BTN_IDLE
                  }`}
                >
                  {isNightLed ? 'NOĆ UKLJ.' : 'UPALI NOĆ'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  [2700, '2700K Toplo'],
                  [3000, '3000K Neutral'],
                  [4000, '4000K Hladno'],
                ] as Array<[2700 | 3000 | 4000, string]>
              ).map(([k, lbl]) => {
                const active = activeNightLighting.kelvin === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        nightLighting: { ...activeNightLighting, kelvin: k },
                      })
                    }
                    className={`py-1.5 px-1 rounded-[4px] text-[9.5px] font-medium border cursor-pointer transition ${
                      active ? BTN_ACTIVE_ACCENT : BTN_IDLE
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['facadeLed', 'Fasada'],
                  ['poolLed', 'Bazen'],
                  ['gardenBollards', 'Staza'],
                ] as Array<['facadeLed' | 'poolLed' | 'gardenBollards', string]>
              ).map(([zoneKey, lbl]) => {
                const on = activeNightLighting[zoneKey];
                return (
                  <button
                    key={zoneKey}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        nightLighting: {
                          ...activeNightLighting,
                          [zoneKey]: !on,
                        },
                      })
                    }
                    className={`py-1.5 rounded-[4px] text-[10px] font-medium border cursor-pointer transition ${
                      on
                        ? 'bg-amber-500/18 border-amber-400/60 text-amber-200'
                        : 'bg-[#1A1F2B] border-white/10 text-[#7A8191]'
                    }`}
                  >
                    {lbl}: {on ? 'DA' : 'NE'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {part === 'hvac' && (
          <FieldLabel text="Sustav grijanja i OIE">
            <select
              value={config.hvacSystem}
              onChange={(e) => onUpdateConfig({ hvacSystem: e.target.value as HvacSystemId })}
              className={SELECT_CLASS}
            >
              {Object.values(HVAC_SYSTEMS).map((hv) => (
                <option key={hv.id} value={hv.id} className={OPTION_CLASS}>
                  {hv.name}
                </option>
              ))}
            </select>
          </FieldLabel>
        )}
      </div>

      {/* Footer jump to full phase */}
      <button
        type="button"
        onClick={() => {
          onOpenFullPhase(meta.phase);
          onClose();
        }}
        className="w-full pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] font-medium cursor-pointer transition text-white/80 hover:text-white"
      >
        <span>Otvori sve opcije Faze 0{meta.phase}</span>
        <ArrowUpRight className="w-3.5 h-3.5 text-[#E8663A]" />
      </button>
    </div>
  );
};

const FieldLabel: React.FC<{
  text: string;
  children: React.ReactNode;
}> = ({ text, children }) => (
  <label className="block space-y-1">
    <span className={`text-[10px] uppercase tracking-[0.07em] block ${SUB_TEXT}`}>{text}</span>
    {children}
  </label>
);

const QuickPills: React.FC<{
  label: string;
  options: number[];
  value: number;
  onChange: (v: number) => void;
}> = ({ label, options, value, onChange }) => (
  <div className="space-y-1.5">
    <div className={`text-[10px] uppercase tracking-[0.07em] ${SUB_TEXT}`}>{label}</div>
    <div className="flex flex-wrap gap-1">
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`px-2 py-1 rounded-[4px] text-[10.5px] font-mono transition cursor-pointer border ${
              active ? BTN_ACTIVE_LIGHT : BTN_IDLE
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  </div>
);

const RangeSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit, onChange }) => (
  <label className="block space-y-1.5">
    <div className="flex items-center justify-between text-[10px]">
      <span className={`uppercase tracking-[0.06em] ${SUB_TEXT}`}>{label}</span>
      <span className="font-mono font-semibold text-[#F3F4F6]">
        {step < 1 ? value.toFixed(1) : value} {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={Math.min(max, Math.max(min, value))}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="slider-dark w-full cursor-pointer"
    />
  </label>
);
