import React from 'react';
import { ArrowUpRight, X } from 'lucide-react';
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
import type {
  BuildingConfig,
  ConcreteClassId,
  FacadeInsulationId,
  FoundationTypeId,
  GlazingId,
  HvacSystemId,
  MasonryId,
  PhysicsReport,
  PickablePartId,
  RoofCoveringId,
  RoofInsulationId,
  RoofShapeId,
  SlabTypeId,
  StructuralReport,
  WaterproofingId,
  WindowColorId,
  WindowProfileId,
} from '../types/building';

interface PartQuickInspectorProps {
  part: PickablePartId;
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
  window: { title: 'Vanjska stolarija i stakla', phase: 6 },
  facade: { title: 'Fasada i toplinska izolacija', phase: 7 },
  hvac: { title: 'Dizalica topline i OIE', phase: 8 },
};

export const PartQuickInspector: React.FC<PartQuickInspectorProps> = ({
  part,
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
        return `U_w = ${physics.uWindow.toFixed(2)} W/m²K · Zvuk ${physics.windowRwDb} dB`;
      case 'facade':
        return `U_zid = ${physics.uWall.toFixed(2)} W/m²K · Fasada R'_w ${physics.facadeRwDb} dB`;
      case 'hvac':
        return `Razred ${physics.energyClass} · Grijanje ~${physics.annualHeatingCostEur} €/god`;
    }
  })();

  return (
    <div
      className={`absolute top-14 left-4 z-20 w-[min(88vw,310px)] rounded-[6px] p-4 space-y-3 ${dockClass}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-current/10">
        <div>
          <div className="text-[9.5px] font-mono uppercase tracking-[0.11em] text-[#B8502A] font-semibold">
            3D Odabir · Faza 0{meta.phase}
          </div>
          <div className="text-[13.5px] font-semibold leading-snug mt-0.5">{meta.title}</div>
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
            <div className="flex items-center gap-1.5 pt-0.5">
              {Object.values(WINDOW_COLORS).map((wc) => (
                <button
                  key={wc.id}
                  title={wc.name}
                  onClick={() => onUpdateConfig({ windowColor: wc.id as WindowColorId })}
                  className={`w-6 h-6 rounded-[3px] border cursor-pointer transition ${
                    config.windowColor === wc.id
                      ? 'ring-2 ring-[#B8502A] border-transparent'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: wc.hex }}
                />
              ))}
            </div>
          </>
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
                  title={sw.name}
                  onClick={() => onUpdateConfig({ facadeColorHex: sw.hex })}
                  className={`w-6 h-6 rounded-[3px] border cursor-pointer transition ${
                    config.facadeColorHex.toLowerCase() === sw.hex.toLowerCase()
                      ? 'ring-2 ring-[#B8502A] border-transparent'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
            </div>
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
