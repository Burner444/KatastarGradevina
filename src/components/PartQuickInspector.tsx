import React from 'react';
import { ArrowUpRight, Trash2, X } from 'lucide-react';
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
  closeOpeningById,
  convertOpeningKind,
  FACADE_SIDE_LABELS,
  OPENING_KIND_LABELS,
  updateOpeningById,
} from '../engine/openingEditor';
import type {
  BalconyRailingId,
  BalconySide,
  BuildingConfig,
  ConcreteClassId,
  FacadeInsulationId,
  FoundationTypeId,
  GlazingId,
  HvacSystemId,
  MasonryId,
  OpeningKind,
  PhysicsReport,
  PickablePartId,
  RoofCoveringId,
  RoofInsulationId,
  RoofShapeId,
  ShadingId,
  SideAttachment,
  SlabTypeId,
  StructuralReport,
  WaterproofingId,
  WindowColorId,
  WindowProfileId,
} from '../types/building';

interface PartQuickInspectorProps {
  part: PickablePartId;
  targetId?: string;
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  isDarkStage: boolean;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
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
};

const RAILING_OPTIONS: Array<{ id: BalconyRailingId; label: string; desc: string }> = [
  { id: 'glass', label: 'Staklena VSG', desc: 'Kaljeno laminirano staklo 8+8 mm' },
  { id: 'alu_slats', label: 'ALU letvice', desc: 'Horizontalne antracit lamele' },
  { id: 'solid_wall', label: 'Puni zid / AB', desc: 'Ožbukani parapet + kamena kapa' },
  { id: 'steel_bars', label: 'Čelična rešetka', desc: 'Vertikalne crne šipke RAL 9005' },
];

export const PartQuickInspector: React.FC<PartQuickInspectorProps> = ({
  part,
  targetId,
  config,
  structural,
  physics,
  isDarkStage,
  onUpdateConfig,
  onOpenFullPhase,
  onClose,
}) => {
  const meta = PART_META[part];
  const dockClass = isDarkStage ? 'spatial-dock-dark text-white' : 'spatial-dock text-[#141413]';
  const subText = isDarkStage ? 'text-white/60' : 'text-[#6B6A64]';
  const selectClass = isDarkStage
    ? 'w-full px-2.5 py-1.5 rounded-[4px] bg-white/10 border border-white/15 text-xs text-white cursor-pointer'
    : 'w-full px-2.5 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs text-[#141413] cursor-pointer';

  const selectedOpening =
    part === 'window' && targetId
      ? config.floorplan.openings.find((o) => o.id === targetId)
      : undefined;

  const openingWallSpanM = selectedOpening
    ? selectedOpening.side === 'south' || selectedOpening.side === 'north'
      ? config.widthM
      : config.lengthM
    : config.widthM;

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
        return `U_zid = ${physics.uWall.toFixed(2)} W/m²K · Fasada R'_w ${physics.facadeRwDb} dB`;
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
    }
  })();

  const headerTitle =
    part === 'window' && selectedOpening
      ? `${OPENING_KIND_LABELS[selectedOpening.kind]} (${FACADE_SIDE_LABELS[selectedOpening.side]})`
      : meta.title;

  return (
    <div
      className={`absolute top-14 left-4 z-20 w-[min(90vw,330px)] max-h-[calc(100vh-120px)] overflow-y-auto rounded-[6px] p-4 space-y-3 ${dockClass}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-current/10">
        <div>
          <div className="text-[9.5px] font-mono uppercase tracking-[0.11em] text-[#E05A2B] font-semibold">
            3D Odabir · Faza 0{meta.phase}
          </div>
          <div className="text-[13.5px] font-semibold leading-snug mt-0.5">{headerTitle}</div>
          <div className={`text-[10.5px] font-mono mt-0.5 ${subText}`}>{metricSummary}</div>
        </div>
        <button
          onClick={onClose}
          title="Zatvori (Esc)"
          className={`p-1 rounded-[4px] cursor-pointer transition ${
            isDarkStage ? 'hover:bg-white/10 text-white/70' : 'hover:bg-[#141413]/8 text-[#53524D]'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Contextual Instant Controls */}
      <div className="space-y-2.5 text-xs">
        {part === 'foundation' && (
          <>
            <FieldLabel text="Tip temeljenja" subText={subText}>
              <select
                value={config.foundationType}
                onChange={(e) => onUpdateConfig({ foundationType: e.target.value as FoundationTypeId })}
                className={selectClass}
              >
                {Object.values(FOUNDATION_TYPES).map((f) => (
                  <option key={f.id} value={f.id} className="text-[#141413] bg-white">
                    {f.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Klasa betona" subText={subText}>
              <select
                value={config.concreteClass}
                onChange={(e) => onUpdateConfig({ concreteClass: e.target.value as ConcreteClassId })}
                className={selectClass}
              >
                {Object.values(CONCRETE_CLASSES).map((c) => (
                  <option key={c.id} value={c.id} className="text-[#141413] bg-white">
                    {c.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </>
        )}

        {part === 'waterproofing' && (
          <>
            <FieldLabel text="Hidroizolacija" subText={subText}>
              <select
                value={config.waterproofing}
                onChange={(e) => onUpdateConfig({ waterproofing: e.target.value as WaterproofingId })}
                className={selectClass}
              >
                {Object.values(WATERPROOFINGS).map((w) => (
                  <option key={w.id} value={w.id} className="text-[#141413] bg-white">
                    {w.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina XPS (mm)"
              options={[0, 80, 100, 120, 160, 200]}
              value={config.foundationXpsThicknessMm}
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ foundationXpsThicknessMm: v })}
            />
          </>
        )}

        {part === 'wall' && (
          <FieldLabel text="Nosivi zid (stvarna debljina)" subText={subText}>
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
              className={selectClass}
            >
              {Object.values(MASONRY_CATALOG).map((m) => (
                <option key={m.id} value={m.id} className="text-[#141413] bg-white">
                  {m.name} ({m.brand})
                </option>
              ))}
            </select>
          </FieldLabel>
        )}

        {part === 'slab' && (
          <>
            <FieldLabel text="Međukatna konstrukcija" subText={subText}>
              <select
                value={config.slabType}
                onChange={(e) => onUpdateConfig({ slabType: e.target.value as SlabTypeId })}
                className={selectClass}
              >
                {Object.values(SLAB_TYPES).map((s) => (
                  <option key={s.id} value={s.id} className="text-[#141413] bg-white">
                    {s.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina ploče (mm)"
              options={[160, 180, 200, 220, 240, 260]}
              value={config.slabThicknessMm}
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ slabThicknessMm: v })}
            />
          </>
        )}

        {part === 'roof' && (
          <>
            <FieldLabel text="Oblik krova" subText={subText}>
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
                className={selectClass}
              >
                {Object.values(ROOF_SHAPES).map((r) => (
                  <option key={r.id} value={r.id} className="text-[#141413] bg-white">
                    {r.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Krovni pokrov" subText={subText}>
              <select
                value={config.roofCovering}
                onChange={(e) => onUpdateConfig({ roofCovering: e.target.value as RoofCoveringId })}
                className={selectClass}
              >
                {Object.values(ROOF_COVERINGS).map((rc) => (
                  <option key={rc.id} value={rc.id} className="text-[#141413] bg-white">
                    {rc.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Krovna izolacija" subText={subText}>
              <select
                value={config.roofInsulation}
                onChange={(e) => onUpdateConfig({ roofInsulation: e.target.value as RoofInsulationId })}
                className={selectClass}
              >
                {Object.values(ROOF_INSULATIONS).map((ri) => (
                  <option key={ri.id} value={ri.id} className="text-[#141413] bg-white">
                    {ri.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <QuickPills
              label="Debljina krovne izolacije (mm)"
              options={[140, 160, 200, 240, 280, 320]}
              value={config.roofInsulationThicknessMm}
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ roofInsulationThicknessMm: v })}
            />
          </>
        )}

        {part === 'window' && (
          <>
            {selectedOpening && (
              <div
                className={`p-2.5 rounded-[5px] border space-y-2.5 ${
                  isDarkStage
                    ? 'bg-white/[0.04] border-[#E05A2B]/40'
                    : 'bg-[#FAF8F4] border-[#B8502A]/35'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#E05A2B] font-semibold">
                    Zamijeni ovaj otvor
                  </span>
                  <span className={`text-[10px] font-mono ${subText}`}>
                    ID #{selectedOpening.id.slice(0, 6)}
                  </span>
                </div>

                {/* 1-click conversion between Window / Balcony Door / Sliding Wall / Entrance Door */}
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
                        className={`px-2 py-1.5 rounded-[4px] text-[11px] font-medium transition cursor-pointer border text-left ${
                          active
                            ? 'bg-[#E05A2B] text-white border-[#E05A2B] font-semibold'
                            : isDarkStage
                              ? 'border-white/15 text-white/80 hover:border-white/40 bg-white/[0.03]'
                              : 'border-[#141413]/15 text-[#2E2D2A] hover:border-[#141413]/40 bg-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Live per-opening geometry sliders */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <RangeSlider
                    label="Širina"
                    value={selectedOpening.widthM}
                    min={0.6}
                    max={Math.max(2.0, Math.min(5.2, Number((openingWallSpanM - 1.0).toFixed(1))))}
                    step={0.1}
                    unit="m"
                    isDark={isDarkStage}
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
                    isDark={isDarkStage}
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
                    isDark={isDarkStage}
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
                    isDark={isDarkStage}
                    onChange={(v) =>
                      onUpdateConfig({
                        floorplan: updateOpeningById(config.floorplan, selectedOpening.id, {
                          positionRatio: v / 100,
                        }),
                      })
                    }
                  />
                </div>

                {/* Floor scope selector for this opening */}
                <div className="flex items-center gap-1">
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
                        className={`flex-1 py-1 rounded-[3px] text-[10px] font-medium transition cursor-pointer border ${
                          active
                            ? isDarkStage
                              ? 'bg-white text-[#141413] border-white font-semibold'
                              : 'bg-[#141413] text-white border-[#141413] font-semibold'
                            : isDarkStage
                              ? 'border-white/15 text-white/70 hover:border-white/40'
                              : 'border-[#141413]/15 text-[#53524D] hover:border-[#141413]/40'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>

                {/* Close opening completely -> solid wall! */}
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      floorplan: closeOpeningById(config.floorplan, selectedOpening.id),
                    });
                    onClose();
                  }}
                  className="w-full py-1.5 px-2.5 rounded-[4px] border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Zatvori otvor (Puni zid)</span>
                </button>
              </div>
            )}

            {/* Global Joinery Color, Profile, Glazing & Shading */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] uppercase tracking-[0.07em] ${subText}`}>
                  Boja profila stolarije
                </span>
                <span className="text-[10.5px] font-medium">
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
                        ? 'ring-2 ring-[#E05A2B] ring-offset-1 ring-offset-transparent border-transparent scale-105'
                        : 'border-black/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: wc.hex }}
                  />
                ))}
              </div>
            </div>

            <FieldLabel text="Profil stolarije" subText={subText}>
              <select
                value={config.windowProfile}
                onChange={(e) => onUpdateConfig({ windowProfile: e.target.value as WindowProfileId })}
                className={selectClass}
              >
                {Object.values(WINDOW_PROFILES).map((wp) => (
                  <option key={wp.id} value={wp.id} className="text-[#141413] bg-white">
                    {wp.name} ({wp.material})
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="IZO Staklo" subText={subText}>
              <select
                value={config.glazing}
                onChange={(e) => onUpdateConfig({ glazing: e.target.value as GlazingId })}
                className={selectClass}
              >
                {Object.values(GLAZINGS).map((g) => (
                  <option key={g.id} value={g.id} className="text-[#141413] bg-white">
                    {g.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel text="Vanjska sjenila" subText={subText}>
              <select
                value={config.shading}
                onChange={(e) => onUpdateConfig({ shading: e.target.value as ShadingId })}
                className={selectClass}
              >
                <option value="none" className="text-[#141413] bg-white">
                  Bez sjenila
                </option>
                <option value="alu_shutters" className="text-[#141413] bg-white">
                  ALU rolete u kutiji
                </option>
                <option value="raffstore" className="text-[#141413] bg-white">
                  Raffstore vanjske žaluzine
                </option>
              </select>
            </FieldLabel>
          </>
        )}

        {part === 'railing' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${subText}`}>
                Tip balkonske ograde
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {RAILING_OPTIONS.map((opt) => {
                  const active = (config.balconyRailing ?? 'glass') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ balconyRailing: opt.id })}
                      className={`p-2 rounded-[4px] border text-left transition cursor-pointer ${
                        active
                          ? 'bg-[#E05A2B] text-white border-[#E05A2B]'
                          : isDarkStage
                            ? 'border-white/15 bg-white/[0.03] text-white/85 hover:border-white/40'
                            : 'border-[#141413]/15 bg-[#F6F5F1] text-[#141413] hover:border-[#141413]/40'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                      <div
                        className={`text-[9.5px] leading-snug mt-0.5 ${
                          active ? 'text-white/85' : subText
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${subText}`}>
                Strana balkona
              </div>
              <div className="flex gap-1">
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
                      className={`flex-1 py-1.5 rounded-[3px] text-[11px] font-medium border cursor-pointer transition ${
                        active
                          ? isDarkStage
                            ? 'bg-white text-[#141413] border-white font-semibold'
                            : 'bg-[#141413] text-white border-[#141413] font-semibold'
                          : isDarkStage
                            ? 'border-white/20 text-white/75 hover:border-white/45'
                            : 'border-[#141413]/15 text-[#53524D] hover:border-[#141413]/45'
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
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ balconyDepthM: v })}
            />

            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasBalcony: false });
                onClose();
              }}
              className="w-full py-1.5 px-2.5 rounded-[4px] border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni balkon s objekta</span>
            </button>
          </div>
        )}

        {part === 'pool' && (
          <div className="space-y-3">
            <RangeSlider
              label="Duljina bazena"
              value={config.poolLengthM ?? 8.5}
              min={5.0}
              max={14.0}
              step={0.5}
              unit="m"
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ poolLengthM: v })}
            />
            <RangeSlider
              label="Širina bazena"
              value={config.poolWidthM ?? 4.0}
              min={2.8}
              max={6.0}
              step={0.2}
              unit="m"
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ poolWidthM: v })}
            />
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasPool: false });
                onClose();
              }}
              className="w-full py-1.5 px-2.5 rounded-[4px] border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni bazen</span>
            </button>
          </div>
        )}

        {part === 'pergola' && (
          <div className="space-y-2.5">
            <p className={`text-[11px] leading-relaxed ${subText}`}>
              Bioklimatska aluminijska pergola nad južnom terasom s rotirajućim lamelama za zaštitu od ljetnog sunca u Zadru.
            </p>
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasPergola: false });
                onClose();
              }}
              className="w-full py-1.5 px-2.5 rounded-[4px] border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni pergolu</span>
            </button>
          </div>
        )}

        {part === 'garage' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <div className={`text-[10px] uppercase tracking-[0.07em] ${subText}`}>
                Strana garaže
              </div>
              <div className="flex gap-1">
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
                      className={`flex-1 py-1.5 rounded-[3px] text-[11px] font-medium border cursor-pointer transition ${
                        active
                          ? isDarkStage
                            ? 'bg-white text-[#141413] border-white font-semibold'
                            : 'bg-[#141413] text-white border-[#141413] font-semibold'
                          : isDarkStage
                            ? 'border-white/20 text-white/75 hover:border-white/45'
                            : 'border-[#141413]/15 text-[#53524D] hover:border-[#141413]/45'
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
              isDark={isDarkStage}
              onChange={(v) => onUpdateConfig({ garageWidthM: v })}
            />
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({ hasGarage: false });
                onClose();
              }}
              className="w-full py-1.5 px-2.5 rounded-[4px] border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Ukloni garažu</span>
            </button>
          </div>
        )}

        {part === 'facade' && (
          <>
            <FieldLabel text="Fasadna izolacija (ETICS)" subText={subText}>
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
                className={selectClass}
              >
                {Object.values(FACADE_INSULATIONS).map((fi) => (
                  <option key={fi.id} value={fi.id} className="text-[#141413] bg-white">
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
                isDark={isDarkStage}
                onChange={(v) => onUpdateConfig({ facadeInsulationThicknessMm: v })}
              />
            )}
            <div className="flex items-center gap-1.5 pt-0.5">
              {FACADE_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  onClick={() => onUpdateConfig({ facadeColorHex: sw.hex })}
                  className={`w-6 h-6 rounded-[3px] border cursor-pointer transition ${
                    config.facadeColorHex.toLowerCase() === sw.hex.toLowerCase()
                      ? 'ring-2 ring-[#E05A2B] border-transparent'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ hasStoneFacadeAccent: !config.hasStoneFacadeAccent })
              }
              className={`w-full py-1.5 px-2.5 rounded-[4px] border text-[11px] font-medium cursor-pointer transition flex items-center justify-between ${
                config.hasStoneFacadeAccent
                  ? 'bg-[#E05A2B]/15 border-[#E05A2B] text-[#E05A2B]'
                  : isDarkStage
                    ? 'border-white/15 text-white/80 hover:border-white/35'
                    : 'border-[#141413]/15 text-[#3F3E3A] hover:border-[#141413]/40'
              }`}
            >
              <span>Benkovački kamen (akcent)</span>
              <span className="font-mono text-[10px]">
                {config.hasStoneFacadeAccent ? 'UKLJUČENO' : 'ISKLJUČENO'}
              </span>
            </button>
          </>
        )}

        {part === 'hvac' && (
          <FieldLabel text="Sustav grijanja i OIE" subText={subText}>
            <select
              value={config.hvacSystem}
              onChange={(e) => onUpdateConfig({ hvacSystem: e.target.value as HvacSystemId })}
              className={selectClass}
            >
              {Object.values(HVAC_SYSTEMS).map((hv) => (
                <option key={hv.id} value={hv.id} className="text-[#141413] bg-white">
                  {hv.name}
                </option>
              ))}
            </select>
          </FieldLabel>
        )}
      </div>

      {/* Footer jump to full phase */}
      <button
        onClick={() => {
          onOpenFullPhase(meta.phase);
          onClose();
        }}
        className={`w-full pt-2.5 border-t border-current/10 flex items-center justify-between text-[11px] font-medium cursor-pointer transition ${
          isDarkStage ? 'text-white/80 hover:text-white' : 'text-[#53524D] hover:text-[#141413]'
        }`}
      >
        <span>Otvori sve opcije Faze 0{meta.phase}</span>
        <ArrowUpRight className="w-3.5 h-3.5 text-[#B8502A]" />
      </button>
    </div>
  );
};

const FieldLabel: React.FC<{
  text: string;
  subText: string;
  children: React.ReactNode;
}> = ({ text, subText, children }) => (
  <label className="block space-y-1">
    <span className={`text-[10px] uppercase tracking-[0.07em] block ${subText}`}>{text}</span>
    {children}
  </label>
);

const QuickPills: React.FC<{
  label: string;
  options: number[];
  value: number;
  isDark: boolean;
  onChange: (v: number) => void;
}> = ({ label, options, value, isDark, onChange }) => (
  <div className="space-y-1">
    <div className={`text-[10px] uppercase tracking-[0.07em] ${isDark ? 'text-white/60' : 'text-[#6B6A64]'}`}>
      {label}
    </div>
    <div className="flex flex-wrap gap-1">
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`px-2 py-1 rounded-[3px] text-[10.5px] font-mono transition cursor-pointer border ${
              active
                ? isDark
                  ? 'bg-white text-[#141413] border-white font-semibold'
                  : 'bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                : isDark
                  ? 'border-white/20 text-white/80 hover:border-white/50'
                  : 'border-[#141413]/15 text-[#53524D] hover:border-[#141413]/45'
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
  isDark: boolean;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit, isDark, onChange }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[10px]">
      <span className={`uppercase tracking-[0.06em] ${isDark ? 'text-white/60' : 'text-[#6B6A64]'}`}>
        {label}
      </span>
      <span className="font-mono font-semibold">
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
      className="w-full accent-[#E05A2B] h-1.5 cursor-pointer"
    />
  </label>
);
