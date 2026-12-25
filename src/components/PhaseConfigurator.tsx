import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  Droplets,
  Grid,
  Hammer,
  Layers,
  Lock,
  MapPin,
  Mountain,
  RotateCcw,
  Ruler,
  Scale,
  Sun,
} from 'lucide-react';
import { MaterialCompareCard } from './MaterialCompareCard';
import { MaterialSwatchThumb, type SwatchVisualKind } from './MaterialSwatchThumb';
import { computeGupParcelMetrics, getCompassDirectionHr } from '../engine/geolocation';
import { getDefaultMultiUnitConfig } from '../engine/investor';
import {
  canAdvanceConstructionPhase,
  getPhaseStepStatus,
  getStepBuildMeta,
} from '../engine/stepByStepBuild';
import {
  CLIMATE_ZONES,
  CONCRETE_CLASSES,
  FACADE_COLOR_SWATCHES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  FLOOR_SCREEDS,
  FOUNDATION_TYPES,
  FOUNDATION_XPS,
  GLAZINGS,
  HVAC_SYSTEMS,
  INTERIOR_PLASTERS,
  MASONRY_CATALOG,
  MORTARS,
  PARTITION_WALLS,
  PHASES,
  REBAR_BAR_CONFIGS,
  REBAR_MESHES,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  ROOF_SHAPES,
  ROOF_STRUCTURES,
  SEISMIC_ZONES,
  SHADING_OPTIONS,
  SLAB_TYPES,
  SOIL_CLASSES,
  TIE_COLUMN_REBARS,
  WATERPROOFINGS,
  WINDOW_COLORS,
  WINDOW_INSTALLS,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BalconyRailingId,
  BalconySide,
  BomReport,
  BuildingConfig,
  ClimateZoneId,
  ConcreteClassId,
  ConstructionMode,
  EngineeringCheck,
  FacadeInsulationId,
  FacadeRenderId,
  FloorScreedId,
  FoundationTypeId,
  FoundationXpsId,
  GlazingId,
  GroundwaterLevel,
  HvacSystemId,
  InteriorPlasterId,
  MasonryId,
  MediterraneanFenceStyle,
  MediterraneanGardenConfig,
  MortarId,
  PartitionWallId,
  RebarBarConfigId,
  RebarMeshId,
  RoofCoveringId,
  RoofInsulationId,
  RoofShapeId,
  RoofStructureId,
  SeismicZoneId,
  ShadingId,
  SideAttachment,
  SlabTypeId,
  SlopeDirection,
  SoilClassId,
  TieColumnRebarId,
  WaterproofingId,
  WindowColorId,
  WindowInstallId,
  WindowProfileId,
} from '../types/building';

interface PhaseConfiguratorProps {
  config: BuildingConfig;
  activePhase: number;
  mode: ConstructionMode;
  allChecks: EngineeringCheck[];
  bom: BomReport;
  firstBlockingErrorPhase: number;
  onChangePhase: (phase: number) => void;
  onChangeMode: (mode: ConstructionMode) => void;
  onStartFromGround: () => void;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onOpenFloorplan: () => void;
  onOpenSiteMap: () => void;
  onOpenLandScout?: () => void;
  onOpenComplex?: () => void;
  onOpenInvestor?: () => void;
  onOpenSolarRoi?: () => void;
  onOpenCutAndFill?: () => void;
  onOpenTechnicalDrawings?: () => void;
  onOpenDalmatianWater?: () => void;
}

export const PhaseConfigurator: React.FC<PhaseConfiguratorProps> = ({
  config,
  activePhase,
  mode,
  allChecks,
  bom,
  firstBlockingErrorPhase,
  onChangePhase,
  onChangeMode,
  onStartFromGround,
  onUpdateConfig,
  onOpenFloorplan,
  onOpenSiteMap,
  onOpenLandScout,
  onOpenComplex,
  onOpenInvestor,
  onOpenSolarRoi,
  onOpenCutAndFill,
  onOpenTechnicalDrawings,
  onOpenDalmatianWater,
}) => {
  const currentPhaseInfo = PHASES[activePhase];
  const phaseChecks = allChecks.filter((c) => c.phase === activePhase);
  const currentPhaseErrors = phaseChecks.filter((c) => c.status === 'error');
  const currentPhaseIssues = phaseChecks.filter((c) => c.status !== 'pass');
  const stepMeta = getStepBuildMeta(activePhase, config, bom);

  const canAdvance = canAdvanceConstructionPhase(activePhase, mode, allChecks);
  const isStepByStep = mode !== 'sandbox';

  return (
    <div className="flex flex-col h-full bg-[#FCFBF8] text-[#141413]">
      {/* PORSCHE RIGHT-HAND STEP-BY-STEP CONSTRUCTION HEADER + F0..F8 STEPPER */}
      <div className="px-5 pt-3.5 pb-3.5 border-b border-[#141413]/10">
        {/* Top Row: Step-by-Step Build Mode Toggle + Restart from F0 */}
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#141413]/8">
          <div className="flex items-center p-0.5 rounded-[5px] bg-[#EFEDE8] border border-[#141413]/8 text-[10.5px]">
            {(
              [
                ['guided_free', 'Korak po korak'],
                ['guided_strict', 'Strogi EC'],
                ['sandbox', 'Gotovo'],
              ] as [ConstructionMode, string][]
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                type="button"
                onClick={() => onChangeMode(mId)}
                className={`px-2 py-1 rounded-[3px] font-medium transition cursor-pointer whitespace-nowrap ${
                  mode === mId
                    ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] font-semibold shadow-xs'
                    : 'text-[#53524D] hover:text-[#141413]'
                }`}
                title={
                  mId === 'guided_free'
                    ? 'Gradnja korak po korak F0→F8: 3D objekt se gradi uživo dok biraš materijale'
                    : mId === 'guided_strict'
                      ? 'Strogi Eurokod mod: blokira iduću fazu dok ne ispraviš crvene statičke/fizikalne greške'
                      : 'Prikaži dovršeni objekt (F8) dok slobodno mijenjaš sve faze'
                }
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onStartFromGround}
            className="flex items-center gap-1 px-2 py-1 rounded-[4px] border border-[#141413]/15 hover:border-[#D4522E] text-[10.5px] font-mono font-semibold text-[#53524D] hover:text-[#D4522E] transition cursor-pointer shrink-0"
            title="Započni gradnju od nule (F0 iskolčenje parcele)"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Od F0</span>
          </button>
        </div>

        {/* 9-Step Interactive Construction Progress Stepper (F0 .. F8) */}
        <div className="grid grid-cols-9 gap-1 mb-3">
          {PHASES.map((ph) => {
            const status = getPhaseStepStatus(ph.id, activePhase, mode, firstBlockingErrorPhase);
            const phHasError = allChecks.some((c) => c.phase === ph.id && c.status === 'error');
            const phHasWarn = allChecks.some((c) => c.phase === ph.id && c.status === 'warning');
            const isLocked = status === 'locked';
            const isDone = status === 'completed';
            const isActive = status === 'active';

            return (
              <button
                key={ph.id}
                type="button"
                disabled={isLocked}
                onClick={() => onChangePhase(ph.id)}
                title={`${ph.code}: ${ph.title}${isLocked ? ' (zaključano — riješi grešku u prethodnoj fazi)' : ''}`}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-[5px] border transition ${
                  isLocked
                    ? 'border-[#141413]/8 bg-[#EFEDE8]/40 text-[#87857E] opacity-45 cursor-not-allowed'
                    : isActive
                      ? 'border-[#D4522E] bg-[#D4522E]/16 text-[#141413] font-bold ring-1 ring-[#D4522E]/40 cursor-pointer'
                      : isDone
                        ? 'border-[#1B6B40]/35 bg-[#1B6B40]/10 text-[#141413] hover:border-[#D4522E] cursor-pointer'
                        : 'border-[#141413]/12 text-[#53524D] hover:border-[#141413]/35 cursor-pointer'
                }`}
              >
                <span className="font-mono text-[10px] leading-none flex items-center gap-0.5">
                  {isLocked ? (
                    <Lock className="w-2.5 h-2.5" />
                  ) : isDone && isStepByStep ? (
                    <Check className="w-2.5 h-2.5 text-[#1B6B40] stroke-[3]" />
                  ) : null}
                  <span>{ph.code}</span>
                </span>
                {(phHasError || phHasWarn) && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full ${
                      phHasError ? 'bg-[#B42318]' : 'bg-[#D97706]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Step Title + Eurocode Badge */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#D4522E] font-semibold flex items-center gap-1.5">
            <Hammer className="w-3 h-3" />
            <span>
              {isStepByStep
                ? `Korak 0${currentPhaseInfo.id} / 08 · Gradnja uživo`
                : `Faza 0${currentPhaseInfo.id} / 08 · Gotov pregled`}
            </span>
          </span>
          {currentPhaseIssues.length === 0 ? (
            <span className="px-2 py-0.5 rounded-[3px] bg-[#1B6B40]/15 text-[10px] font-mono uppercase tracking-[0.08em] text-[#1B6B40] font-semibold">
              Norma OK
            </span>
          ) : (
            <span
              className={`px-2 py-0.5 rounded-[3px] text-[10px] font-mono uppercase tracking-[0.08em] font-semibold ${
                currentPhaseErrors.length > 0
                  ? 'bg-[#B42318]/15 text-[#B42318]'
                  : 'bg-[#9A5807]/15 text-[#9A5807]'
              }`}
            >
              {currentPhaseErrors.length > 0
                ? `${currentPhaseErrors.length} ${pluralError(currentPhaseErrors.length)}`
                : `${currentPhaseIssues.length} upozorenje`}
            </span>
          )}
        </div>

        <h2 className="mt-1 font-display text-[17px] font-semibold tracking-[0.01em] text-[#141413] leading-snug">
          {currentPhaseInfo.title}
        </h2>
        <p className="mt-0.5 text-[11px] text-[#6B6A64] leading-snug">{stepMeta.whatIsBuilt}</p>

        {/* Live Step Cost & Built Progress Strip */}
        <div className="mt-2.5 px-3 py-2 rounded-[6px] bg-[#F6F5F1] border border-[#141413]/10 flex items-center justify-between gap-2">
          <div>
            <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
              Trošak faze {stepMeta.code} ({stepMeta.costSharePct}%)
            </div>
            <div className="font-mono text-[13px] font-bold text-[#141413]">
              {stepMeta.phaseCostEur.toLocaleString('hr-HR')} €
            </div>
          </div>
          <div className="text-right">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
              Izgrađeno F0–{stepMeta.code}
            </div>
            <div className="font-mono text-[12px] font-semibold text-[#D4522E]">
              {stepMeta.cumulativeCostEur.toLocaleString('hr-HR')} €
            </div>
          </div>
        </div>

        {/* Fast A vs. B Material Comparison Card on Active Step (F1..F8) */}
        <MaterialCompareCard
          config={config}
          activePhase={activePhase}
          onApplyPatch={onUpdateConfig}
        />

        {/* Contextual Validation Strip — ONLY rendered when an actual issue exists */}
        {currentPhaseIssues.length > 0 && (
          <div className="mt-3.5 space-y-2">
            {currentPhaseIssues.map((ch) => (
              <div
                key={ch.id}
                className={`pl-3 py-1.5 pr-2 border-l-2 text-xs ${
                  ch.status === 'error'
                    ? 'border-[#B42318] bg-[#B42318]/[0.05]'
                    : 'border-[#9A5807] bg-[#9A5807]/[0.05]'
                }`}
              >
                <div
                  className={`font-semibold leading-snug ${
                    ch.status === 'error' ? 'text-[#B42318]' : 'text-[#9A5807]'
                  }`}
                >
                  {ch.title}
                </div>
                <p className="mt-0.5 text-[11px] text-[#53524D] leading-snug">{ch.explanation}</p>
                {ch.recommendation && (
                  <p className="mt-1 text-[11px] font-medium text-[#141413]">
                    Preporuka: {ch.recommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SCROLLABLE SPEC WORKSPACE */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        {/* ================= PHASE 0: SITE, DIMENSIONS & FLOORPLAN ================= */}
        {activePhase === 0 && (
          <>
            <div className="space-y-2">
              <button
                onClick={onOpenSiteMap}
                className="w-full py-2.5 px-4 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#B8502A] shrink-0" />
                  <span className="truncate">
                    {config.siteLocation
                      ? `${config.siteLocation.name} (k.č. ${config.siteLocation.parcelNumber})`
                      : 'Odaberi lokaciju i katastarsku česticu (Karta)'}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-[#7A7972] shrink-0 ml-2">M</span>
              </button>

              {config.siteLocation && (() => {
                const site = config.siteLocation;
                const gup = computeGupParcelMetrics(config, site);
                const frontAz = (180 + site.buildingRotationDeg) % 360;
                return (
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#141413]">{site.cadastralMunicipality}</span>
                      <span className="font-mono text-[10px] text-[#53524D]">
                        {site.elevationM} m n.v. · nagib {site.realSlopeDeg}°
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-[#53524D]">
                      <span>
                        Pročelje: <strong className="font-mono text-[#141413]">{frontAz}° {getCompassDirectionHr(frontAz)}</strong>
                      </span>
                      <span>
                        More: <strong className="font-mono text-[#0369a1]">{site.distanceToSeaKm} km {getCompassDirectionHr(site.seaBearingDeg)}</strong>
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#141413]/8 font-mono text-[10px]">
                      <span className={gup.kigPass ? 'text-[#1B6B40]' : 'text-[#B42318]'}>
                        k_ig {gup.kig}
                      </span>
                      <span className={gup.kisPass ? 'text-[#1B6B40]' : 'text-[#B42318]'}>
                        k_is {gup.kis}
                      </span>
                      <span className={gup.setbackPass ? 'text-[#1B6B40]' : 'text-[#B42318]'}>
                        međa {gup.minSetbackActualM}m
                      </span>
                      <span className="text-[#53524D]">{gup.parcelAreaM2} m²</span>
                    </div>
                  </div>
                );
              })()}

              <button
                onClick={onOpenFloorplan}
                className="w-full py-2.5 px-4 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center justify-between transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Grid className="w-3.5 h-3.5 text-[#D9825B]" />
                  Uredi 2D tlocrt (zidovi, stupovi, otvori)
                </span>
                <span className="font-mono text-[10px] opacity-60">F</span>
              </button>

              {onOpenLandScout && (
                <button
                  onClick={onOpenLandScout}
                  className="w-full py-2 px-4 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Scale className="w-3.5 h-3.5 text-[#B8502A]" />
                    Land Scout — Usporedi 3 parcele prije kupnje
                  </span>
                  <span className="font-mono text-[10px] text-[#7A7972]">L</span>
                </button>
              )}

              {onOpenComplex && (
                <button
                  onClick={onOpenComplex}
                  className={`w-full py-2.5 px-4 rounded-[4px] border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                    (config.complexBuildings?.length ?? 0) > 0
                      ? 'bg-[#B8502A]/[0.08] border-[#B8502A]/45 text-[#141413] hover:border-[#B8502A]'
                      : 'bg-[#F6F5F1] hover:bg-[#EFECE6] border-[#141413]/15 hover:border-[#B8502A] text-[#141413]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-[#B8502A]" />
                    {(config.complexBuildings?.length ?? 0) > 0
                      ? `Urbano naselje (${1 + (config.complexBuildings?.length ?? 0)} objekta na parceli)`
                      : 'Više zgrada na parceli (2–4 vile / naselje)'}
                  </span>
                  <span className="font-mono text-[10px] text-[#7A7972]">N</span>
                </button>
              )}
            </div>

            <SpecGroup title="Gabariti građevine" defaultOpen>
              <div className="grid grid-cols-2 gap-x-5 gap-y-4 pt-2">
                <SliderField
                  label="Širina (X)"
                  value={config.widthM}
                  min={6}
                  max={28}
                  step={0.5}
                  unit="m"
                  onChange={(v) => onUpdateConfig({ widthM: v })}
                />
                <SliderField
                  label="Duljina (Z)"
                  value={config.lengthM}
                  min={6}
                  max={18}
                  step={0.5}
                  unit="m"
                  onChange={(v) => onUpdateConfig({ lengthM: v })}
                />
                <SliderField
                  label="Nadzemne etaže"
                  value={config.floors}
                  min={1}
                  max={6}
                  step={1}
                  unit="et."
                  onChange={(v) => onUpdateConfig({ floors: v })}
                />
                <SliderField
                  label="Svijetla visina"
                  value={config.floorHeightM}
                  min={2.6}
                  max={5.5}
                  step={0.1}
                  unit="m"
                  onChange={(v) => onUpdateConfig({ floorHeightM: v })}
                />
              </div>

              <div className="pt-4 mt-4 border-t border-[#141413]/8">
                <ToggleRow
                  label="Podrum / Suteren"
                  description="Ukopana AB etaža — preporučeno na padini > 12°"
                  checked={config.hasBasement}
                  onChange={(v) => onUpdateConfig({ hasBasement: v })}
                />
              </div>
            </SpecGroup>

            {(() => {
              const mu = getDefaultMultiUnitConfig(config);
              const patchMu = (patch: Partial<typeof mu>) =>
                onUpdateConfig({ multiUnit: { ...mu, ...patch } });
              const totalUnits = mu.enabled ? mu.unitsPerFloor * config.floors : 0;
              const reqPm = Math.ceil(totalUnits * 1.5);
              const actPm = (mu.hasUndergroundGarage ? mu.garageSpaces : 0) + mu.outdoorParkingSpaces;

              return (
                <SpecGroup
                  title="Višestambena zgrada / Apartmani (do 6 etaža)"
                  summary={
                    mu.enabled
                      ? `${totalUnits} stanova · ${mu.hasElevator ? 'Lift' : 'Bez lifta'}${mu.hasUndergroundGarage ? ` · ${mu.garageSpaces} GPM` : ''}`
                      : 'Obiteljska'
                  }
                  defaultOpen={mu.enabled}
                >
                  <div className="space-y-4 pt-2">
                    <ToggleRow
                      label="Višestambeni / apartmanski objekt"
                      description="Dodaje stanove po etažama, stubišnu jezgru, lift, podzemnu garažu i investitorski elaborat"
                      checked={mu.enabled}
                      onChange={(enabled) => {
                        patchMu({ enabled });
                        if (enabled && config.floors >= 4 && !mu.hasElevator) {
                          patchMu({ enabled, hasElevator: true });
                        }
                      }}
                    />

                    {mu.enabled && (
                      <>
                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#141413]/8">
                          <SliderField
                            label="Stanova po etaži"
                            value={mu.unitsPerFloor}
                            min={1}
                            max={6}
                            step={1}
                            unit="kom"
                            onChange={(v) => patchMu({ unitsPerFloor: v })}
                          />
                          <div>
                            <span className="text-[11px] font-medium text-[#53524D] block mb-1.5">
                              Stubišne jezgre
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {([1, 2] as const).map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => patchMu({ staircaseCores: n })}
                                  className={`py-1.5 rounded-[4px] border text-xs font-mono font-medium cursor-pointer transition ${
                                    mu.staircaseCores === n
                                      ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                                      : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/15 hover:border-[#141413]/40'
                                  }`}
                                >
                                  {n} {n === 1 ? 'jezgra' : 'jezgre'}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <ToggleRow
                          label="Osobno dizalo (Lift — 630 kg)"
                          description="AB okno lifta + krovna nadgradnja (obvezno u RH za ≥ 4 etaže)"
                          checked={mu.hasElevator}
                          onChange={(v) => patchMu({ hasElevator: v })}
                        />

                        <ToggleRow
                          label="Podzemna AB garaža s rampom"
                          description="Ukopana garaža s 3D silaznom rampom, ventilacijom i sekcijskim vratima"
                          checked={mu.hasUndergroundGarage}
                          onChange={(v) => {
                            patchMu({ hasUndergroundGarage: v });
                            if (v && !config.hasBasement) {
                              onUpdateConfig({ hasBasement: true, multiUnit: { ...mu, hasUndergroundGarage: v } });
                            }
                          }}
                        />

                        <div className="grid grid-cols-2 gap-4">
                          {mu.hasUndergroundGarage && (
                            <SliderField
                              label="Garažna PM (GPM)"
                              value={mu.garageSpaces}
                              min={4}
                              max={48}
                              step={1}
                              unit="PM"
                              onChange={(v) => patchMu({ garageSpaces: v })}
                            />
                          )}
                          <SliderField
                            label="Vanjska PM (VPM)"
                            value={mu.outdoorParkingSpaces}
                            min={0}
                            max={24}
                            step={1}
                            unit="PM"
                            onChange={(v) => patchMu({ outdoorParkingSpaces: v })}
                          />
                        </div>

                        <ToggleRow
                          label="Penthouse krovna terasa"
                          description="Staklena ograda i lounge terasa na vrhu zgrade (+12% cijena)"
                          checked={mu.hasPenthouseTerrace}
                          onChange={(v) => patchMu({ hasPenthouseTerrace: v })}
                        />

                        <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 flex items-center justify-between text-[11px]">
                          <div>
                            <div className="font-semibold text-[#141413]">
                              Ukupno {totalUnits} stanova ({config.floors} etaža)
                            </div>
                            <div
                              className={`text-[10.5px] font-mono ${
                                actPm >= reqPm ? 'text-[#1B6B40]' : 'text-[#9A5807]'
                              }`}
                            >
                              Parking: {actPm} / {reqPm} PM (GUP Zadar 1.5/stan)
                            </div>
                          </div>
                          {onOpenInvestor && (
                            <button
                              type="button"
                              onClick={onOpenInvestor}
                              className="px-2.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition shrink-0"
                            >
                              <Building2 className="w-3 h-3 text-[#D9825B]" />
                              Investitor
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </SpecGroup>
              );
            })()}

            <SpecGroup
              title="Arhitektonski dodaci (L-oblik, Balkon, Garaža, Bazen)"
              summary={
                [
                  config.hasLWing ? 'L-oblik' : null,
                  config.hasBalcony && config.floors >= 2 ? 'Balkon' : null,
                  config.hasGarage ? 'Garaža' : null,
                  config.hasPool ? 'Bazen' : null,
                  config.hasPergola ? 'Pergola' : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Osnovni oblik'
              }
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <ToggleRow
                  label="L-oblik kuće (južno dvorišno krilo)"
                  description="Proširenje u L-tlocrt sa staklenim stijenama prema vrtu"
                  checked={Boolean(config.hasLWing)}
                  onChange={(v) => onUpdateConfig({ hasLWing: v })}
                />
                {config.hasLWing && (
                  <div className="pl-3 border-l-2 border-[#141413]/20 space-y-3">
                    <SegmentedControl
                      label="Strana L-krila"
                      options={[
                        { value: 'east', label: 'Istočno krilo' },
                        { value: 'west', label: 'Zapadno krilo' },
                      ]}
                      value={config.lWingSide ?? 'east'}
                      onChange={(v) => onUpdateConfig({ lWingSide: v as SideAttachment })}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <SliderField
                        label="Širina krila"
                        value={config.lWingWidthM ?? 4.8}
                        min={4.0}
                        max={7.0}
                        step={0.2}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ lWingWidthM: v })}
                      />
                      <SliderField
                        label="Duljina krila"
                        value={config.lWingLengthM ?? 4.5}
                        min={3.5}
                        max={7.0}
                        step={0.2}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ lWingLengthM: v })}
                      />
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-[#141413]/8 space-y-3">
                  <ToggleRow
                    label="Balkon na katu (Isokorb + ograda)"
                    description={
                      config.floors < 2
                        ? 'Dostupno za građevine s ≥ 2 nadzemne etaže'
                        : 'Konzolna ploča sa staklenom ili antracit ALU ogradom'
                    }
                    checked={Boolean(config.hasBalcony)}
                    onChange={(v) => onUpdateConfig({ hasBalcony: v })}
                  />
                  {config.hasBalcony && config.floors >= 2 && (
                    <div className="pl-3 border-l-2 border-[#141413]/20 space-y-3">
                      <SegmentedControl
                        label="Strana balkona"
                        options={[
                          { value: 'south', label: 'Jug' },
                          { value: 'east', label: 'Istok' },
                          { value: 'west', label: 'Zapad' },
                        ]}
                        value={config.balconySide ?? 'south'}
                        onChange={(v) => onUpdateConfig({ balconySide: v as BalconySide })}
                      />
                      <SegmentedControl
                        label="Tip balkonske ograde"
                        options={[
                          { value: 'glass', label: 'Staklo' },
                          { value: 'alu_slats', label: 'ALU' },
                          { value: 'solid_wall', label: 'Zid' },
                          { value: 'steel_bars', label: 'Rešetka' },
                        ]}
                        value={config.balconyRailing ?? 'glass'}
                        onChange={(v) => onUpdateConfig({ balconyRailing: v as BalconyRailingId })}
                      />
                      <SliderField
                        label="Dubina balkona"
                        value={config.balconyDepthM ?? 1.7}
                        min={1.4}
                        max={2.4}
                        step={0.1}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ balconyDepthM: v })}
                      />
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#141413]/8 space-y-3">
                  <ToggleRow
                    label="Pripojena garaža (Hörmann rolo vrata)"
                    description="Ravni krov, temeljna ploča i motorizirana sekcijska vrata"
                    checked={Boolean(config.hasGarage)}
                    onChange={(v) => onUpdateConfig({ hasGarage: v })}
                  />
                  {config.hasGarage && (
                    <div className="pl-3 border-l-2 border-[#141413]/20 space-y-3">
                      <SegmentedControl
                        label="Pozicija garaže"
                        options={[
                          { value: 'west', label: 'Zapadna strana' },
                          { value: 'east', label: 'Istočna strana' },
                        ]}
                        value={config.garageSide ?? 'west'}
                        onChange={(v) => onUpdateConfig({ garageSide: v as SideAttachment })}
                      />
                      <SliderField
                        label={`Širina garaže (${(config.garageWidthM ?? 4.2) >= 5.2 ? '2 auta' : '1 auto'})`}
                        value={config.garageWidthM ?? 4.2}
                        min={3.5}
                        max={6.5}
                        step={0.1}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ garageWidthM: v })}
                      />
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#141413]/8 space-y-3">
                  <ToggleRow
                    label="Bazen sa sunčalištem i ležaljkama"
                    description="AB školjka, Sika hidroizolacija i kameno sunčalište na jugu"
                    checked={Boolean(config.hasPool)}
                    onChange={(v) => onUpdateConfig({ hasPool: v })}
                  />
                  {config.hasPool && (
                    <div className="pl-3 border-l-2 border-[#141413]/20 grid grid-cols-2 gap-3">
                      <SliderField
                        label="Duljina bazena"
                        value={config.poolLengthM ?? 8.5}
                        min={6.0}
                        max={11.0}
                        step={0.5}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ poolLengthM: v })}
                      />
                      <SliderField
                        label="Širina bazena"
                        value={config.poolWidthM ?? 4.0}
                        min={3.0}
                        max={5.0}
                        step={0.2}
                        unit="m"
                        onChange={(v) => onUpdateConfig({ poolWidthM: v })}
                      />
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#141413]/8 space-y-3">
                  <ToggleRow
                    label="Bioklimatska ALU pergola (nad terasom)"
                    description="Antracit motorne lamele za ljetnu zaštitu od sunca"
                    checked={Boolean(config.hasPergola)}
                    onChange={(v) => onUpdateConfig({ hasPergola: v })}
                  />
                  <ToggleRow
                    label="Schiedel dimnjak & kamin u dnevnom"
                    description="Izolirani dimnjak kroz krov + ugradbeni kamin (vidljiv i u šetnji)"
                    checked={Boolean(config.hasChimney)}
                    onChange={(v) => onUpdateConfig({ hasChimney: v })}
                  />
                </div>
              </div>
            </SpecGroup>

            {(() => {
              const mg: MediterraneanGardenConfig = config.mediterraneanGarden ?? {
                enabled: config.climateZone === 'coastal',
                fenceStyle: 'dry_stone_alu',
                hasSlidingGate: true,
                gateOpen: true,
                hasOlivesAndLavender: true,
                hasOutdoorShower: true,
                hasSunLoungers: true,
                hasSummerKitchen: true,
              };
              const patchMg = (p: Partial<MediterraneanGardenConfig>) =>
                onUpdateConfig({ mediterraneanGarden: { ...mg, ...p } });
              const fenceLabel =
                mg.fenceStyle === 'dry_stone'
                  ? 'Suhozid'
                  : mg.fenceStyle === 'dry_stone_alu'
                    ? 'Suhozid + ALU'
                    : 'ALU';

              return (
                <SpecGroup
                  title="Mediteranska 3D okućnica „ključ u ruke”"
                  summary={mg.enabled ? `${fenceLabel} · Kapija · Masline` : 'Isključeno'}
                  defaultOpen={mg.enabled}
                >
                  <div className="space-y-3 pt-2">
                    <ToggleRow
                      label="Mediteransko uređenje dvorišta (Zadar)"
                      description="Zadarski suhozid, klizna kapija, masline, lavanda, vanjski tuš, ležaljke i kameni komin (uključeno u 3D + troškovnik)"
                      checked={mg.enabled}
                      onChange={(enabled) => patchMg({ enabled })}
                    />

                    {mg.enabled && (
                      <div className="pl-3 border-l-2 border-[#B8502A]/40 space-y-3 pt-1">
                        <SegmentedControl
                          label="Ograda parcele (Zadarski stil)"
                          options={[
                            { value: 'dry_stone', label: 'Puni suhozid' },
                            { value: 'dry_stone_alu', label: 'Suhozid + ALU' },
                            { value: 'modern_alu', label: 'Moderna ALU' },
                          ]}
                          value={mg.fenceStyle}
                          onChange={(v) => patchMg({ fenceStyle: v as MediterraneanFenceStyle })}
                        />

                        <ToggleRow
                          label="Klizna kapija na daljinski + pješačka vrata"
                          description="Antracit klizna kapija, kameni stupovi s rasvjetom, portafon i LED staza"
                          checked={mg.hasSlidingGate}
                          onChange={(hasSlidingGate) => patchMg({ hasSlidingGate })}
                        />

                        {mg.hasSlidingGate && (
                          <SegmentedControl
                            label="Položaj klizne kapije u 3D-u"
                            options={[
                              { value: 'open', label: 'Otvorena (30%)' },
                              { value: 'closed', label: 'Zatvorena' },
                            ]}
                            value={mg.gateOpen !== false ? 'open' : 'closed'}
                            onChange={(v) => patchMg({ gateOpen: v === 'open' })}
                          />
                        )}

                        <ToggleRow
                          label="Stare masline u kamenim žardinjerama & lavanda"
                          description="Benkovačke žardinjere s bijelim oblutkom, rascvjetana lavanda i ružmarin"
                          checked={mg.hasOlivesAndLavender}
                          onChange={(hasOlivesAndLavender) => patchMg({ hasOlivesAndLavender })}
                        />

                        <ToggleRow
                          label="Dalmatinski kameni komin / ljetna kuhinja"
                          description="Benkovački kamen, granitna ploča, roštilj, sudoper i barske stolice"
                          checked={mg.hasSummerKitchen}
                          onChange={(hasSummerKitchen) => patchMg({ hasSummerKitchen })}
                        />

                        <ToggleRow
                          label="Vanjski solarni tuš uz bazen"
                          description="Inox kišni tuš na tikovini i bijelom oblutku"
                          checked={mg.hasOutdoorShower}
                          onChange={(hasOutdoorShower) => patchMg({ hasOutdoorShower })}
                        />

                        <ToggleRow
                          label="Ležaljke, stolići i konzolni suncobrani"
                          description="Resort sunčalište uz bazen (2–4 ležaljke + 1–2 suncobrana)"
                          checked={mg.hasSunLoungers}
                          onChange={(hasSunLoungers) => patchMg({ hasSunLoungers })}
                        />
                      </div>
                    )}
                  </div>
                </SpecGroup>
              );
            })()}

            <SpecGroup
              title="Teren i geotehnika (EC7)"
              summary={`${config.terrainSlopeDeg}° · Tlo ${config.soilClass}`}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <SliderField
                  label="Nagib terena parcele"
                  value={config.terrainSlopeDeg}
                  min={0}
                  max={28}
                  step={1}
                  unit="°"
                  onChange={(v) => onUpdateConfig({ terrainSlopeDeg: v })}
                />

                <SegmentedControl
                  label="Smjer pada terena"
                  options={[
                    { value: 'north_south', label: 'Sjever → Jug' },
                    { value: 'east_west', label: 'Zapad → Istok' },
                  ]}
                  value={config.slopeDirection}
                  onChange={(v) => onUpdateConfig({ slopeDirection: v as SlopeDirection })}
                />

                <SegmentedControl
                  label="Podzemna voda"
                  options={[
                    { value: 'deep', label: 'Duboko (>4 m)' },
                    { value: 'medium', label: 'Srednje (2–4 m)' },
                    { value: 'high', label: 'Visoko (<2 m)' },
                  ]}
                  value={config.groundwaterLevel}
                  onChange={(v) => onUpdateConfig({ groundwaterLevel: v as GroundwaterLevel })}
                />

                <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                  {Object.values(SOIL_CLASSES).map((s) => (
                    <SpecOptionRow
                      key={s.id}
                      selected={config.soilClass === s.id}
                      swatchHex={s.colorHex}
                      title={s.name}
                      subtitle={s.description}
                      rightPrimary={`${s.allowableStressKpa} kPa`}
                      rightSecondary={`S = ${s.soilFactorS}`}
                      onClick={() => onUpdateConfig({ soilClass: s.id as SoilClassId })}
                    />
                  ))}
                </div>
              </div>
            </SpecGroup>

            <SpecGroup
              title="Seizmička i klimatska zona (RH)"
              summary={`${SEISMIC_ZONES[config.seismicZone].agG}g · ${CLIMATE_ZONES[config.climateZone].name.split(' ')[0]}`}
              defaultOpen={false}
            >
              <div className="space-y-4 pt-2">
                <div>
                  <SubLabel>Potresna zona (HRN EN 1998-1)</SubLabel>
                  <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                    {Object.values(SEISMIC_ZONES).map((sz) => (
                      <SpecOptionRow
                        key={sz.id}
                        selected={config.seismicZone === sz.id}
                        title={sz.name}
                        subtitle={sz.regionExample}
                        rightPrimary={`${sz.agG}g`}
                        onClick={() => onUpdateConfig({ seismicZone: sz.id as SeismicZoneId })}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <SubLabel>Klimatska zona (nZEB / Snijeg / Bura)</SubLabel>
                  <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                    {Object.values(CLIMATE_ZONES).map((cz) => (
                      <SpecOptionRow
                        key={cz.id}
                        selected={config.climateZone === cz.id}
                        title={cz.name}
                        subtitle={cz.regionExample}
                        rightPrimary={`${cz.snowLoadSkKnM2} kN/m²`}
                        rightSecondary={`${cz.windBaseSpeedMs} m/s`}
                        onClick={() => onUpdateConfig({ climateZone: cz.id as ClimateZoneId })}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 1: FOUNDATIONS & REBAR ================= */}
        {activePhase === 1 && (
          <>
            {onOpenCutAndFill && (
              <button
                type="button"
                onClick={onOpenCutAndFill}
                className="w-full py-2.5 px-3 rounded-[4px] bg-[#B8502A]/[0.08] hover:bg-[#B8502A]/[0.15] border border-[#B8502A]/35 text-[#141413] text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition"
                title="Otvori 2D/3D Cut & Fill kalkulator iskopa u zadarskom kršu i AB potpornih zidova (tipka X)"
              >
                <span className="flex items-center gap-2">
                  <Mountain className="w-4 h-4 text-[#B8502A]" />
                  <span>Cut &amp; Fill iskop u kršu &amp; Potporni zidovi</span>
                </span>
                <span className="font-mono text-[10px] text-[#B8502A]">m³ / € →</span>
              </button>
            )}

            <SpecGroup title="Tip temeljenja" defaultOpen>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(FOUNDATION_TYPES).map((ft) => (
                  <PorscheSwatchCard
                    key={ft.id}
                    selected={config.foundationType === ft.id}
                    visual={ft.id === 'piles_raft' ? 'steel_hall' : 'foundation'}
                    title={ft.name.split(' (')[0]}
                    priceLabel={ft.id === 'strip' ? 'Standard' : ft.id === 'raft' ? 'AB Ploča' : 'AB Piloti'}
                    metaLabel={ft.description}
                    onClick={() => onUpdateConfig({ foundationType: ft.id as FoundationTypeId })}
                  />
                ))}
              </div>

              <div className="pt-4">
                {config.foundationType === 'strip' ? (
                  <div className="grid grid-cols-2 gap-4">
                    <SliderField
                      label="Širina trake"
                      value={config.stripWidthMm}
                      min={500}
                      max={1000}
                      step={100}
                      unit="mm"
                      onChange={(v) => onUpdateConfig({ stripWidthMm: v })}
                    />
                    <SliderField
                      label="Dubina temelja"
                      value={config.foundationDepthMm}
                      min={600}
                      max={1400}
                      step={100}
                      unit="mm"
                      onChange={(v) => onUpdateConfig({ foundationDepthMm: v })}
                    />
                  </div>
                ) : (
                  <SliderField
                    label="Debljina AB temeljne ploče"
                    value={config.raftThicknessMm}
                    min={250}
                    max={550}
                    step={50}
                    unit="mm"
                    onChange={(v) => onUpdateConfig({ raftThicknessMm: v })}
                  />
                )}
              </div>
            </SpecGroup>

            <SpecGroup
              title="Klasa betona (HRN EN 206)"
              summary={CONCRETE_CLASSES[config.concreteClass].name.split(' ')[1]}
              defaultOpen
            >
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(CONCRETE_CLASSES).map((cc) => (
                  <SpecOptionRow
                    key={cc.id}
                    selected={config.concreteClass === cc.id}
                    swatchHex="#9ca2a9"
                    title={cc.name}
                    subtitle={`${cc.brand} · ${cc.exposureClasses}`}
                    rightPrimary={`${cc.fckMpa} MPa`}
                    rightSecondary={`${cc.priceEurM3} €/m³`}
                    onClick={() => onUpdateConfig({ concreteClass: cc.id as ConcreteClassId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup
              title="Armatura temelja (Čelik B500B)"
              summary={`${config.foundationRebarMesh} · ${config.foundationRebarBars}`}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <NumericSegmented
                  label="Armaturne mreže (donja + gornja zona)"
                  options={Object.values(REBAR_MESHES).map((r) => ({
                    value: r.id,
                    label: r.id,
                    sub: `Ø${r.barDiameterMm}/${r.spacingMm}`,
                  }))}
                  value={config.foundationRebarMesh}
                  onChange={(v) => onUpdateConfig({ foundationRebarMesh: v as RebarMeshId })}
                />

                <div>
                  <SubLabel>Uzdužne šipke i vilice</SubLabel>
                  <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                    {Object.values(REBAR_BAR_CONFIGS).map((rb) => (
                      <SpecOptionRow
                        key={rb.id}
                        selected={config.foundationRebarBars === rb.id}
                        title={rb.name}
                        rightPrimary={`${rb.areaCm2} cm²`}
                        rightSecondary={`${rb.kgPerM} kg/m'`}
                        onClick={() => onUpdateConfig({ foundationRebarBars: rb.id as RebarBarConfigId })}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-1">
                  <SliderField
                    label="Zaštitni sloj c_nom"
                    value={config.concreteCoverMm}
                    min={25}
                    max={60}
                    step={5}
                    unit="mm"
                    onChange={(v) => onUpdateConfig({ concreteCoverMm: v })}
                  />
                  <SliderField
                    label="Potporni / podrum AB"
                    value={config.retainingWallThicknessMm}
                    min={200}
                    max={350}
                    step={50}
                    unit="mm"
                    onChange={(v) => onUpdateConfig({ retainingWallThicknessMm: v })}
                  />
                </div>
              </div>
            </SpecGroup>

            {onOpenDalmatianWater && (
              <div className="p-3.5 rounded-[6px] bg-[#F6F5F1] border border-[#0284c7]/30 space-y-2">
                <div className="flex items-start gap-2">
                  <Droplets className="w-4 h-4 text-[#0284c7] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      Dalmatinska voda &amp; odvodnja u kršu
                    </div>
                    <div className="text-[10.5px] text-[#53524D]">
                      {config.dalmatianWater?.enabled
                        ? `Aktivno: ${config.dalmatianWater.rainwaterCisternEnabled ? `Cisterna ${config.dalmatianWater.cisternVolumeM3} m³ · ` : ''}${config.dalmatianWater.wastewaterSystem === 'bio_purifier' ? `Bio-pročistač ${config.dalmatianWater.bioPurifierCapacityEs} ES` : config.dalmatianWater.wastewaterSystem === 'septic_tank' ? 'AB sabirna jama' : 'Javna mreža'}`
                        : 'Cisterna za kišnicu, bio-pročistač SBR, upojna jama & iskop u kamenu'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenDalmatianWater}
                  className="w-full py-1.5 px-3 rounded-[4px] bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Droplets className="w-3.5 h-3.5" />
                  <span>
                    {config.dalmatianWater?.enabled
                      ? 'Uredi cisternu i odvodnju (8)'
                      : 'Konfiguriraj cisternu i odvodnju (8)'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        {/* ================= PHASE 2: WATERPROOFING & XPS ================= */}
        {activePhase === 2 && (
          <>
            <SpecGroup title="Hidroizolacija temelja i podruma" defaultOpen>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(WATERPROOFINGS).map((wp) => (
                  <PorscheSwatchCard
                    key={wp.id}
                    selected={config.waterproofing === wp.id}
                    visual={wp.id === 'sika_fpo' ? 'insulation_rockwool' : 'roof_tile_dark'}
                    title={wp.name.split(' (')[0]}
                    priceLabel={`${wp.priceEurM2} €/m²`}
                    metaLabel={`sd ${wp.sdM} m · ${wp.brand}`}
                    onClick={() => onUpdateConfig({ waterproofing: wp.id as WaterproofingId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup
              title="Termoizolacija poda / temelja (XPS)"
              summary={`${config.foundationXpsThicknessMm} mm`}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                  {Object.values(FOUNDATION_XPS).map((x) => (
                    <SpecOptionRow
                      key={x.id}
                      selected={config.foundationXpsGrade === x.id}
                      swatchHex="#3da5bd"
                      title={x.name}
                      subtitle={x.brand}
                      rightPrimary={`${x.compressiveKpa} kPa`}
                      rightSecondary={`λ ${x.lambda}`}
                      onClick={() => onUpdateConfig({ foundationXpsGrade: x.id as FoundationXpsId })}
                    />
                  ))}
                </div>

                <ThicknessStrip
                  label="Debljina XPS ploča"
                  options={[0, 60, 80, 100, 120, 160, 200]}
                  value={config.foundationXpsThicknessMm}
                  unit="mm"
                  onChange={(v) => onUpdateConfig({ foundationXpsThicknessMm: v })}
                />
              </div>
            </SpecGroup>

            {onOpenDalmatianWater && (
              <button
                type="button"
                onClick={onOpenDalmatianWater}
                className="w-full py-2 px-3 rounded-[5px] border border-[#0284c7]/35 bg-[#0284c7]/10 hover:bg-[#0284c7]/18 text-[#141413] text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <span className="flex items-center gap-2">
                  <Droplets className="w-3.5 h-3.5 text-[#0284c7]" />
                  <span>Cisterna za kišnicu, Bio-pročistač &amp; Upojna jama</span>
                </span>
                <span className="font-mono text-[10px] text-[#0284c7]">
                  {config.dalmatianWater?.enabled ? 'AKTIVNO' : 'OTVORI'}
                </span>
              </button>
            )}
          </>
        )}

        {/* ================= PHASE 3: MASONRY, MORTAR, TIE COLUMNS ================= */}
        {activePhase === 3 && (
          <>
            <SpecGroup
              title="Nosivi zidovi (stvarne debljine)"
              summary={`${MASONRY_CATALOG[config.masonry].thicknessMm} mm`}
              defaultOpen
            >
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(MASONRY_CATALOG).map((m) => {
                  const visual: SwatchVisualKind =
                    m.category === 'clay_brick'
                      ? 'brick_porotherm'
                      : m.category === 'aac_ytong'
                        ? 'ytong'
                        : m.category === 'clt_timber'
                          ? 'clt_wood'
                          : m.category === 'timber_frame'
                            ? 'timber_frame'
                            : m.category === 'steel_pir'
                              ? 'steel_hall'
                              : 'concrete_ab';
                  return (
                    <PorscheSwatchCard
                      key={m.id}
                      selected={config.masonry === m.id}
                      danger={!m.isLoadBearingApproved}
                      visual={visual}
                      title={m.name.split(' (')[0]}
                      priceLabel={`${m.priceEurM2} €/m²`}
                      metaLabel={`${m.thicknessMm} mm · λ ${m.lambda}`}
                      onClick={() => {
                        const patch: Partial<BuildingConfig> = { masonry: m.id as MasonryId };
                        if (m.requiresPrecisionMortar && config.mortar === 'cement_m5') {
                          patch.mortar = 'dryfix_thin';
                        } else if (!m.requiresPrecisionMortar && config.mortar === 'dryfix_thin') {
                          patch.mortar = 'cement_m5';
                        }
                        onUpdateConfig(patch);
                      }}
                    />
                  );
                })}
              </div>
            </SpecGroup>

            {['clay_brick', 'aac_ytong', 'concrete_block'].includes(
              MASONRY_CATALOG[config.masonry].category,
            ) ? (
              <>
                <SpecGroup
                  title="Vezivo / Mort za zidanje"
                  summary={MORTARS[config.mortar].name.split(' ')[0]}
                  defaultOpen={false}
                >
                  <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                    {Object.values(MORTARS).map((mt) => (
                      <SpecOptionRow
                        key={mt.id}
                        selected={config.mortar === mt.id}
                        title={mt.name}
                        subtitle={mt.brand}
                        rightPrimary={`${mt.priceEurM2} €/m²`}
                        onClick={() => onUpdateConfig({ mortar: mt.id as MortarId })}
                      />
                    ))}
                  </div>
                </SpecGroup>

                <SpecGroup
                  title="Vertikalni AB serklaži (EC8)"
                  summary={config.tieColumnRebar === 'none' ? 'ISKLJUČENO' : `${config.tieColumnRebar} · ${config.tieColumnSizeMm} mm`}
                  defaultOpen
                >
                  <div className="space-y-4 pt-2">
                    <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                      {Object.values(TIE_COLUMN_REBARS).map((tc) => (
                        <SpecOptionRow
                          key={tc.id}
                          selected={config.tieColumnRebar === tc.id}
                          danger={tc.id === 'none'}
                          title={tc.name}
                          subtitle={tc.id === 'none' ? 'Krši Eurokod 8 u potresnim zonama' : `Čelik B500B · ${tc.kgPerM} kg/m'`}
                          onClick={() => onUpdateConfig({ tieColumnRebar: tc.id as TieColumnRebarId })}
                        />
                      ))}
                    </div>
                    {config.tieColumnRebar !== 'none' && (
                      <ThicknessStrip
                        label="Dimenzija presjeka serklaža"
                        options={[200, 250, 300]}
                        value={config.tieColumnSizeMm}
                        unit="mm"
                        onChange={(v) => onUpdateConfig({ tieColumnSizeMm: v })}
                      />
                    )}
                  </div>
                </SpecGroup>
              </>
            ) : (
              <div className="pl-3 py-1.5 border-l-2 border-[#1B6B40] text-[11px] text-[#53524D]">
                {MASONRY_CATALOG[config.masonry].category === 'steel_pir'
                  ? 'Čelični portalni sustav (Eurokod 3): nosivi okvir HEA/IPE S355 s vijčanim spojevima — ne zahtijeva zidarske serklaže.'
                  : MASONRY_CATALOG[config.masonry].category === 'clt_timber' ||
                      MASONRY_CATALOG[config.masonry].category === 'timber_frame'
                    ? 'Drvena konstrukcija (Eurokod 5): sidrenje čeličnim kutnicima, vijcima i hold-down zategama — bez betonskih serklaža.'
                    : 'Monolitna AB konstrukcija (Eurokod 2/8): kontinuirano armirana mreža Q335 u zidovima.'}
              </div>
            )}

            <SpecGroup
              title="Unutarnji pregradni zidovi"
              summary={`${PARTITION_WALLS[config.partitionWall].rwDb} dB`}
              defaultOpen={false}
            >
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(PARTITION_WALLS).map((pw) => (
                  <SpecOptionRow
                    key={pw.id}
                    selected={config.partitionWall === pw.id}
                    title={pw.name}
                    subtitle={`${pw.brand} · Masa ${pw.weightKgM2} kg/m²`}
                    rightPrimary={`${pw.rwDb} dB`}
                    rightSecondary={`${pw.priceEurM2} €/m²`}
                    onClick={() => onUpdateConfig({ partitionWall: pw.id as PartitionWallId })}
                  />
                ))}
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 4: SLABS ================= */}
        {activePhase === 4 && (
          <>
            <SpecGroup title="Tip međukatne konstrukcije" defaultOpen>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(SLAB_TYPES).map((st) => (
                  <PorscheSwatchCard
                    key={st.id}
                    selected={config.slabType === st.id}
                    visual={
                      st.id.includes('clt') || st.id.includes('timber')
                        ? 'clt_wood'
                        : st.id.includes('fert')
                          ? 'brick_porotherm'
                          : 'concrete_ab'
                    }
                    title={st.name.split(' (')[0]}
                    priceLabel={`${st.rwDbBase} dB`}
                    metaLabel={st.brand}
                    onClick={() => onUpdateConfig({ slabType: st.id as SlabTypeId })}
                  />
                ))}
              </div>

              <div className="pt-4">
                <ThicknessStrip
                  label="Debljina ploče"
                  options={[160, 180, 200, 220, 240, 260]}
                  value={config.slabThicknessMm}
                  unit="mm"
                  onChange={(v) => onUpdateConfig({ slabThicknessMm: v })}
                />
              </div>
            </SpecGroup>

            <SpecGroup
              title="Beton i armatura ploče"
              summary={`${config.slabConcreteClass.replace('_', '/')} · ${config.slabRebarMesh}`}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <NumericSegmented
                  label="Klasa betona ploče"
                  options={Object.values(CONCRETE_CLASSES).map((cc) => ({
                    value: cc.id,
                    label: cc.id.replace('_', '/'),
                    sub: `${cc.fckMpa} MPa`,
                  }))}
                  value={config.slabConcreteClass}
                  onChange={(v) => onUpdateConfig({ slabConcreteClass: v as ConcreteClassId })}
                />

                <NumericSegmented
                  label="Armaturna mreža ploče (B500B)"
                  options={Object.values(REBAR_MESHES).map((r) => ({
                    value: r.id,
                    label: r.id,
                    sub: `${r.areaCm2PerM} cm²/m`,
                  }))}
                  value={config.slabRebarMesh}
                  onChange={(v) => onUpdateConfig({ slabRebarMesh: v as RebarMeshId })}
                />
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 5: ROOF ================= */}
        {activePhase === 5 && (
          <>
            <SpecGroup title="Geometrija i nagib krova" defaultOpen>
              <div className="space-y-4 pt-2">
                <NumericSegmented
                  label="Oblik krova"
                  options={Object.values(ROOF_SHAPES).map((rs) => ({
                    value: rs.id,
                    label: rs.name.replace(' krov (nagib 2%)', '').replace(' krov', ''),
                    sub: `${rs.minPitchDeg}°–${rs.maxPitchDeg}°`,
                  }))}
                  value={config.roofShape}
                  onChange={(v) => {
                    const rs = ROOF_SHAPES[v as RoofShapeId];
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
                />

                {config.roofShape !== 'flat' && (
                  <SliderField
                    label="Nagib krova"
                    value={config.roofPitchDeg}
                    min={7}
                    max={45}
                    step={1}
                    unit="°"
                    onChange={(v) => onUpdateConfig({ roofPitchDeg: v })}
                  />
                )}
              </div>
            </SpecGroup>

            <SpecGroup title="Nosiva krovna konstrukcija" defaultOpen>
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(ROOF_STRUCTURES).map((st) => (
                  <SpecOptionRow
                    key={st.id}
                    selected={config.roofStructure === st.id}
                    swatchHex={st.id.startsWith('rc_') ? '#9ca2a9' : '#c4935a'}
                    title={st.name}
                    subtitle={`${st.brand} · ${st.weightKgM2} kg/m²`}
                    rightPrimary={`${st.priceEurM2} €/m²`}
                    onClick={() => onUpdateConfig({ roofStructure: st.id as RoofStructureId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup title="Krovni pokrov" defaultOpen>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(ROOF_COVERINGS).map((rc) => {
                  const visual: SwatchVisualKind = rc.id.includes('green')
                    ? 'roof_green'
                    : rc.id.includes('flat')
                      ? 'roof_flat'
                      : rc.id.includes('lindab') || rc.id.includes('metal') || rc.id.includes('pir')
                        ? 'roof_metal'
                        : rc.colorHex.toLowerCase().includes('2') || rc.colorHex.toLowerCase().includes('3')
                          ? 'roof_tile_dark'
                          : 'roof_tile_red';
                  return (
                    <PorscheSwatchCard
                      key={rc.id}
                      selected={config.roofCovering === rc.id}
                      visual={visual}
                      colorHex={rc.colorHex}
                      title={rc.name.split(' (')[0]}
                      priceLabel={`${rc.priceEurM2} €/m²`}
                      metaLabel={`≥${rc.minPitchDeg}° · ${rc.weightKgM2} kg/m²`}
                      onClick={() => onUpdateConfig({ roofCovering: rc.id as RoofCoveringId })}
                    />
                  );
                })}
              </div>
            </SpecGroup>

            <SpecGroup
              title="Termoizolacija krova, parna brana & VELUX"
              summary={`${config.roofInsulationThicknessMm} mm`}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                  {Object.values(ROOF_INSULATIONS).map((ri) => (
                    <SpecOptionRow
                      key={ri.id}
                      selected={config.roofInsulation === ri.id}
                      title={ri.name}
                      subtitle={ri.brand}
                      rightPrimary={`λ ${ri.lambda}`}
                      rightSecondary={`${ri.priceEurM2Per100mm} €/m²`}
                      onClick={() => onUpdateConfig({ roofInsulation: ri.id as RoofInsulationId })}
                    />
                  ))}
                </div>

                <ThicknessStrip
                  label="Debljina krovne izolacije"
                  options={[100, 140, 160, 200, 240, 280, 320]}
                  value={config.roofInsulationThicknessMm}
                  unit="mm"
                  onChange={(v) => onUpdateConfig({ roofInsulationThicknessMm: v })}
                />

                <ToggleRow
                  label="Parna brana + krovna folija (Knauf LDS / Siga)"
                  description="Sprječava kondenzaciju i truljenje drvenog krovišta"
                  checked={config.hasVaporBarrier}
                  onChange={(v) => onUpdateConfig({ hasVaporBarrier: v })}
                />

                {config.roofShape !== 'flat' && (
                  <SliderField
                    label="VELUX krovni prozori"
                    value={config.veluxCount}
                    min={0}
                    max={6}
                    step={1}
                    unit="kom"
                    onChange={(v) => onUpdateConfig({ veluxCount: v })}
                  />
                )}
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 6: WINDOWS & GLAZING ================= */}
        {activePhase === 6 && (
          <>
            <SpecGroup
              title="Profili stolarije (PVC / ALU / Drvo)"
              summary={WINDOW_PROFILES[config.windowProfile].material}
              defaultOpen
            >
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {Object.values(WINDOW_PROFILES).map((wp) => {
                  const visual: SwatchVisualKind =
                    wp.material === 'ALU'
                      ? 'window_alu'
                      : wp.material.includes('Drvo')
                        ? 'window_wood_alu'
                        : 'window_pvc';
                  return (
                    <PorscheSwatchCard
                      key={wp.id}
                      selected={config.windowProfile === wp.id}
                      visual={visual}
                      title={wp.name.split(' (')[0]}
                      priceLabel={`${wp.priceEurM2Frame} €/m²`}
                      metaLabel={`${wp.material} · U_f ${wp.uf}`}
                      onClick={() => onUpdateConfig({ windowProfile: wp.id as WindowProfileId })}
                    />
                  );
                })}
              </div>
            </SpecGroup>

            <SpecGroup
              title="IZO Staklo"
              summary={`U_g ${GLAZINGS[config.glazing].ug} · ${GLAZINGS[config.glazing].rwDb} dB`}
              defaultOpen
            >
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(GLAZINGS).map((gl) => (
                  <SpecOptionRow
                    key={gl.id}
                    selected={config.glazing === gl.id}
                    swatchHex={gl.tintHex}
                    title={gl.name}
                    subtitle={`${gl.brand} · g=${gl.gFactor} · Zvuk ${gl.rwDb} dB`}
                    rightPrimary={`U_g ${gl.ug}`}
                    rightSecondary={`${gl.thicknessMm} mm`}
                    onClick={() => onUpdateConfig({ glazing: gl.id as GlazingId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup
              title="Boja okvira, montaža i sjenila"
              summary={WINDOW_COLORS[config.windowColor].name.split(' ')[0]}
              defaultOpen
            >
              <div className="space-y-4 pt-2">
                <div>
                  <SubLabel>Završna obrada okvira</SubLabel>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {Object.values(WINDOW_COLORS).map((wc) => {
                      const active = config.windowColor === wc.id;
                      return (
                        <button
                          key={wc.id}
                          onClick={() => onUpdateConfig({ windowColor: wc.id as WindowColorId })}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-xs transition cursor-pointer border ${
                            active
                              ? 'border-[#141413] bg-[#EFEDE8] font-medium text-[#141413]'
                              : 'border-[#141413]/12 text-[#53524D] hover:border-[#141413]/30'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-[2px] border border-black/15"
                            style={{ backgroundColor: wc.hex }}
                          />
                          <span>{wc.name.split(' (')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <SubLabel>Ugradnja i brtvljenje</SubLabel>
                  <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8">
                    {Object.values(WINDOW_INSTALLS).map((wi) => (
                      <SpecOptionRow
                        key={wi.id}
                        selected={config.windowInstall === wi.id}
                        title={wi.name}
                        subtitle={wi.description}
                        rightPrimary={`${wi.priceEurPerMPerimeter} €/m'`}
                        onClick={() => onUpdateConfig({ windowInstall: wi.id as WindowInstallId })}
                      />
                    ))}
                  </div>
                </div>

                <SegmentedControl
                  label="Vanjska zaštita od sunca"
                  options={Object.values(SHADING_OPTIONS).map((sh) => ({
                    value: sh.id,
                    label: sh.id === 'none' ? 'Bez sjenila' : sh.id === 'alu_shutters' ? 'ALU Rolete' : 'Raffstore',
                  }))}
                  value={config.shading}
                  onChange={(v) => onUpdateConfig({ shading: v as ShadingId })}
                />
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 7: FACADE & SIGNATURE PORSCHE 2x2 MATERIALS ================= */}
        {activePhase === 7 && (
          <>
            {/* HERO PORSCHE 2x2 VISUAL QUICK-CONFIG CARDS */}
            <SpecGroup title="Fasada & Materijali" defaultOpen>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <PorscheSwatchCard
                  selected={config.masonry === 'porotherm_25_profi'}
                  visual="brick_porotherm"
                  title="Porotherm 25"
                  priceLabel="Standard"
                  metaLabel="Wienerberger · 0 €"
                  onClick={() =>
                    onUpdateConfig({
                      masonry: 'porotherm_25_profi',
                      mortar: 'dryfix_thin',
                    })
                  }
                />
                <PorscheSwatchCard
                  selected={Boolean(config.hasStoneFacadeAccent)}
                  visual="stone_benkovac"
                  title="Benkovački kamen"
                  priceLabel="+12.400 €"
                  metaLabel="Kamena obloga fasade vile"
                  onClick={() =>
                    onUpdateConfig({
                      hasStoneFacadeAccent: !config.hasStoneFacadeAccent,
                    })
                  }
                />
                <PorscheSwatchCard
                  selected={
                    config.windowProfile === 'schuco_aws75' ||
                    config.windowProfile === 'schuco_aws90'
                  }
                  visual="window_alu"
                  title="Schüco ALU 75"
                  priceLabel="+18.900 €"
                  metaLabel="Troslojno IZO · RAL 7016"
                  onClick={() =>
                    onUpdateConfig({
                      windowProfile:
                        config.windowProfile === 'schuco_aws75'
                          ? 'rehau_synego'
                          : 'schuco_aws75',
                      glazing: 'triple_solar_control',
                      windowColor: 'anthracite_7016',
                    })
                  }
                />
                <PorscheSwatchCard
                  selected={Boolean(config.hasPool && config.hasPergola)}
                  visual="pool_pergola"
                  title="Bazen & Pergola"
                  priceLabel="+34.500 €"
                  metaLabel="AB bazen + ALU lamele"
                  onClick={() => {
                    const nextOn = !(config.hasPool && config.hasPergola);
                    onUpdateConfig({ hasPool: nextOn, hasPergola: nextOn });
                  }}
                />
              </div>

              {/* Signature Porsche Quick Toggle Rows right below 2x2 Grid */}
              <div className="mt-4 pt-3 border-t border-[#141413]/10 space-y-3">
                <ToggleRow
                  label={`Toplinska izolacija (${config.facadeInsulation === 'none' ? '0' : Math.round(config.facadeInsulationThicknessMm / 10)} cm)`}
                  description="Kamena vuna / grafitni EPS za A+ nZEB certifikat"
                  checked={config.facadeInsulation !== 'none'}
                  onChange={(on) =>
                    onUpdateConfig({
                      facadeInsulation: on ? 'rockwool_frontrock' : 'none',
                      facadeInsulationThicknessMm: on ? 160 : 0,
                    })
                  }
                />
                <ToggleRow
                  label="Ventilirana HPL fasada"
                  description="Arhitektonske fasadne ploče na ALU potkonstrukciji"
                  checked={config.facadeInsulation === 'ventilated_hpl'}
                  onChange={(on) =>
                    onUpdateConfig({
                      facadeInsulation: on ? 'ventilated_hpl' : 'rockwool_frontrock',
                    })
                  }
                />
              </div>
            </SpecGroup>

            <SpecGroup
              title="Sustav toplinske ovojnice"
              summary={
                config.facadeInsulation === 'none'
                  ? 'Bez izolacije'
                  : `${config.facadeInsulationThicknessMm} mm · ${FACADE_INSULATIONS[config.facadeInsulation].fireClass}`
              }
              defaultOpen={false}
            >
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-2.5">
                  {Object.values(FACADE_INSULATIONS).map((fi) => {
                    const visual: SwatchVisualKind =
                      fi.id === 'ventilated_hpl'
                        ? 'facade_hpl'
                        : fi.id === 'rockwool_frontrock'
                          ? 'insulation_rockwool'
                          : fi.id === 'eps_graphite_031' || fi.id === 'baumit_open_reflect'
                            ? 'insulation_graphite'
                            : fi.id === 'eps_white_70'
                              ? 'insulation_eps'
                              : 'facade_render';
                    return (
                      <PorscheSwatchCard
                        key={fi.id}
                        selected={config.facadeInsulation === fi.id}
                        visual={visual}
                        colorHex={fi.colorHex}
                        title={fi.name.split(' (')[0]}
                        priceLabel={`${fi.priceEurM2Base} €/m²`}
                        metaLabel={`λ ${fi.lambda} · ${fi.fireClass}`}
                        onClick={() => onUpdateConfig({ facadeInsulation: fi.id as FacadeInsulationId })}
                      />
                    );
                  })}
                </div>

                {config.facadeInsulation !== 'none' && (
                  <ThicknessStrip
                    label="Debljina fasadne izolacije"
                    options={[50, 80, 100, 120, 140, 150, 160, 180, 200, 240]}
                    value={config.facadeInsulationThicknessMm}
                    unit="mm"
                    onChange={(v) => onUpdateConfig({ facadeInsulationThicknessMm: v })}
                  />
                )}
              </div>
            </SpecGroup>

            {config.facadeInsulation !== 'ventilated_hpl' && (
              <SpecGroup title="Završna fasadna žbuka" defaultOpen>
                <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                  {Object.values(FACADE_RENDERS).map((fr) => (
                    <SpecOptionRow
                      key={fr.id}
                      selected={config.facadeRender === fr.id}
                      title={fr.name}
                      subtitle={`${fr.brand} — ${fr.note}`}
                      rightPrimary={`μ = ${fr.mu}`}
                      onClick={() => onUpdateConfig({ facadeRender: fr.id as FacadeRenderId })}
                    />
                  ))}
                </div>
              </SpecGroup>
            )}

            <SpecGroup title="Arhitektonska nijansa fasade (HBW)" defaultOpen>
              <div className="flex flex-wrap gap-2 pt-2">
                {FACADE_COLOR_SWATCHES.map((sw) => {
                  const active = config.facadeColorHex.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      onClick={() => onUpdateConfig({ facadeColorHex: sw.hex })}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-xs transition cursor-pointer border ${
                        active
                          ? 'border-[#141413] bg-[#EFEDE8] font-medium text-[#141413]'
                          : 'border-[#141413]/12 text-[#53524D] hover:border-[#141413]/30'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-[2px] border border-black/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span>{sw.name}</span>
                    </button>
                  );
                })}
              </div>
            </SpecGroup>
          </>
        )}

        {/* ================= PHASE 8: MEDITERRANEAN EXTERIOR, POOL, SOLAR & INTERIOR ================= */}
        {activePhase === 8 && (
          <>
            <SpecGroup title="Mediteranska okućnica & Bazen (2×2)" defaultOpen>
              {(() => {
                const mg: MediterraneanGardenConfig = config.mediterraneanGarden ?? {
                  enabled: true,
                  fenceStyle: 'dry_stone_alu',
                  hasSlidingGate: true,
                  gateOpen: true,
                  hasOlivesAndLavender: true,
                  hasOutdoorShower: true,
                  hasSunLoungers: true,
                  hasSummerKitchen: true,
                };
                const patchMg = (p: Partial<MediterraneanGardenConfig>) =>
                  onUpdateConfig({ mediterraneanGarden: { ...mg, enabled: true, ...p } });
                return (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <PorscheSwatchCard
                      selected={Boolean(config.hasPool)}
                      visual="pool_pergola"
                      title="Bazen & Sunčalište"
                      priceLabel="+32.000 €"
                      metaLabel={`${config.poolLengthM ?? 8.5}×${config.poolWidthM ?? 4.0} m · Mozaik`}
                      onClick={() => onUpdateConfig({ hasPool: !config.hasPool })}
                    />
                    <PorscheSwatchCard
                      selected={mg.enabled && mg.fenceStyle === 'dry_stone'}
                      visual="garden_suhozid"
                      title="Zadarski suhozid"
                      priceLabel="245 €/m'"
                      metaLabel="Benkovački kamen 1.35m"
                      onClick={() =>
                        patchMg({
                          fenceStyle: mg.fenceStyle === 'dry_stone' ? 'dry_stone_alu' : 'dry_stone',
                        })
                      }
                    />
                    <PorscheSwatchCard
                      selected={mg.enabled && mg.hasSlidingGate}
                      visual="sliding_gate"
                      title="Klizna kapija"
                      priceLabel="+5.600 €"
                      metaLabel="Motor + portafon + LED"
                      onClick={() => patchMg({ hasSlidingGate: !mg.hasSlidingGate })}
                    />
                    <PorscheSwatchCard
                      selected={mg.enabled && mg.hasSummerKitchen}
                      visual="komin_bbq"
                      title="Dalmatinski komin"
                      priceLabel="+7.800 €"
                      metaLabel="Ljetna kuhinja & roštilj"
                      onClick={() => patchMg({ hasSummerKitchen: !mg.hasSummerKitchen })}
                    />
                  </div>
                );
              })()}
            </SpecGroup>

            <SpecGroup title="Unutarnje žbukanje zidova" defaultOpen={false}>
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(INTERIOR_PLASTERS).map((ip) => (
                  <SpecOptionRow
                    key={ip.id}
                    selected={config.interiorPlaster === ip.id}
                    title={ip.name}
                    subtitle={ip.brand}
                    rightPrimary={`λ ${ip.lambda}`}
                    rightSecondary={`${ip.priceEurM2} €/m²`}
                    onClick={() => onUpdateConfig({ interiorPlaster: ip.id as InteriorPlasterId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup title="Plivajući pod i estrih (udarni zvuk)" defaultOpen>
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(FLOOR_SCREEDS).map((fs) => (
                  <SpecOptionRow
                    key={fs.id}
                    selected={config.floorScreed === fs.id}
                    title={fs.name}
                    subtitle={`${fs.brand} — ${fs.description}`}
                    rightPrimary={`${fs.impactSoundLnwDb} dB`}
                    onClick={() => onUpdateConfig({ floorScreed: fs.id as FloorScreedId })}
                  />
                ))}
              </div>
            </SpecGroup>

            <SpecGroup title="Grijanje, hlađenje i OIE (nZEB ≥ 30%)" defaultOpen>
              <div className="divide-y divide-[#141413]/8 border-t border-b border-[#141413]/8 mt-2">
                {Object.values(HVAC_SYSTEMS).map((hv) => (
                  <SpecOptionRow
                    key={hv.id}
                    selected={config.hvacSystem === hv.id}
                    danger={hv.renewableSharePct < 30}
                    title={hv.name}
                    subtitle={`${hv.brand} · SCOP ${hv.scop}${hv.hasSolarPv ? ' · PV paneli na krovu' : ''}`}
                    rightPrimary={`OIE ${hv.renewableSharePct}%`}
                    rightSecondary={`f_p ${hv.primaryEnergyFactor}`}
                    onClick={() => onUpdateConfig({ hvacSystem: hv.id as HvacSystemId })}
                  />
                ))}
              </div>
            </SpecGroup>

            {onOpenSolarRoi && (
              <div className="p-3.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/12 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sun className="w-4 h-4 text-[#B8502A] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-[#141413]">
                        FNE + Baterija + EV punjač (Zadar)
                      </div>
                      <div className="text-[10.5px] text-[#53524D]">
                        {config.solarEv?.enabled
                          ? `${config.solarEv.pvKwp.toFixed(1)} kWp${
                              config.solarEv.batteryKwh > 0
                                ? ` · ${config.solarEv.batteryKwh} kWh baterija`
                                : ''
                            }${
                              config.solarEv.hasEvCharger
                                ? ` · EV ${config.solarEv.evChargerKw} kW`
                                : ''
                            }`
                          : 'Dimenzioniranje kW na krovu (~1.450 kWh/kWp) i godina povrata'}
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenSolarRoi}
                  className="w-full py-2 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Sun className="w-3.5 h-3.5 text-[#D9825B]" />
                  <span>
                    {config.solarEv?.enabled
                      ? 'Uredi Solar ROI & EV sustav (V)'
                      : 'Otvori Solar ROI Zadar kalkulator (V)'}
                  </span>
                </button>
              </div>
            )}

            {onOpenDalmatianWater && (
              <div className="p-3.5 rounded-[6px] bg-[#F6F5F1] border border-[#0284c7]/30 space-y-2">
                <div className="flex items-start gap-2">
                  <Droplets className="w-4 h-4 text-[#0284c7] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      Dalmatinski modul vode i odvodnje
                    </div>
                    <div className="text-[10.5px] text-[#53524D]">
                      {config.dalmatianWater?.enabled
                        ? `Aktivno u 3D & BOM · ${config.dalmatianWater.cisternVolumeM3} m³ cisterna · ${config.dalmatianWater.bioPurifierCapacityEs} ES`
                        : 'Cisterna za navodnjavanje maslina, bio-pročistač SBR, upojna jama i separator'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenDalmatianWater}
                  className="w-full py-2 px-3 rounded-[4px] bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Droplets className="w-3.5 h-3.5" />
                  <span>Otvori Dalmatinsku odvodnju i cisternu (8)</span>
                </button>
              </div>
            )}

            {onOpenTechnicalDrawings && (
              <button
                type="button"
                onClick={onOpenTechnicalDrawings}
                className="w-full py-2.5 px-3 rounded-[5px] border border-[#D4522E]/40 bg-[#D4522E]/10 hover:bg-[#D4522E]/18 text-[#141413] text-xs font-display font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Ruler className="w-4 h-4 text-[#D4522E]" />
                <span>2D Tehnički nacrti 1:100 (PDF / DXF / SVG)</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* STICKY PORSCHE STEP-BY-STEP CONSTRUCTION FOOTER */}
      <div className="px-5 py-3.5 border-t border-[#141413]/10 bg-[#FCFBF8] flex items-center justify-between gap-2.5">
        <button
          disabled={activePhase === 0}
          onClick={() => onChangePhase(activePhase - 1)}
          className="flex items-center gap-1.5 text-xs font-medium text-[#53524D] hover:text-[#141413] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{activePhase > 0 ? `F${activePhase - 1}` : 'Prethodna'}</span>
        </button>

        {activePhase < 8 ? (
          <button
            disabled={!canAdvance}
            onClick={() => onChangePhase(activePhase + 1)}
            className={`px-3.5 py-2 rounded-[6px] text-[11.5px] font-display font-semibold tracking-[0.02em] flex items-center gap-1.5 transition truncate ${
              canAdvance
                ? isStepByStep
                  ? 'bg-[#D4522E] hover:bg-[#B8421E] text-white cursor-pointer shadow-sm'
                  : 'porsche-primary-btn bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] cursor-pointer'
                : 'bg-[#B42318]/10 text-[#B42318] border border-[#B42318]/30 cursor-not-allowed'
            }`}
          >
            {canAdvance ? (
              <>
                <span className="truncate">
                  {isStepByStep ? stepMeta.nextActionLabel : `Nastavi na F${activePhase + 1}`}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Riješi {currentPhaseErrors.length} {pluralError(currentPhaseErrors.length)} u F{activePhase}
                </span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenInvestor}
            className="px-3.5 py-2 rounded-[6px] bg-[#1B6B40] hover:bg-[#155733] text-white text-[11.5px] font-display font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.6]" />
            <span>Objekt gotov · Elaborat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

/* ---------- Atelier Monograph UI Primitives ---------- */

function pluralError(n: number): string {
  if (n === 1) return 'grešku';
  if (n >= 2 && n <= 4) return 'greške';
  return 'grešaka';
}

const SubLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-[10px] uppercase tracking-[0.09em] text-[#87857E] font-medium mb-1.5">
    {children}
  </div>
);

const SpecGroup: React.FC<{
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, summary, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between py-1.5 text-left cursor-pointer group border-b border-[#141413]/8 mb-2"
      >
        <span className="font-display text-[11.5px] uppercase tracking-[0.11em] font-semibold text-[#141413]">
          {title}
        </span>
        <span className="flex items-center gap-2">
          {summary && (
            <span className="text-[11px] font-mono text-[#87857E] group-hover:text-[#141413] transition">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#87857E] transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>
      {open && <div>{children}</div>}
    </section>
  );
};

/* ---------- Porsche Configurator 2×2 Visual Swatch Card ---------- */
const PorscheSwatchCard: React.FC<{
  selected: boolean;
  visual: SwatchVisualKind;
  colorHex?: string;
  title: string;
  priceLabel?: string;
  metaLabel?: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ selected, visual, colorHex, title, priceLabel, metaLabel, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`porsche-swatch group relative flex flex-col overflow-hidden rounded-[7px] text-left border transition cursor-pointer ${
      selected
        ? danger
          ? 'border-[#B42318] bg-[#B42318]/10 ring-1 ring-[#B42318]/40'
          : 'border-[#D4522E] bg-[#F6F5F1] ring-1 ring-[#D4522E]/40 shadow-md'
        : 'border-[#141413]/12 bg-[#F6F5F1] hover:border-[#141413]/35'
    }`}
  >
    {/* Top Visual Material Thumbnail */}
    <div className="relative w-full h-[84px] overflow-hidden border-b border-[#141413]/10">
      <MaterialSwatchThumb
        kind={visual}
        colorHex={colorHex}
        className="w-full h-full group-hover:scale-105 transition-transform duration-300"
      />
      {selected && (
        <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#D4522E] text-white flex items-center justify-center shadow-md">
          <Check className="w-3 h-3 stroke-[3]" />
        </span>
      )}
    </div>

    {/* Bottom Precision Spec Caption */}
    <div className="p-2.5 space-y-0.5">
      <div
        className={`font-display text-[12px] font-semibold leading-tight truncate ${
          danger ? 'text-[#B42318]' : 'text-[#141413]'
        }`}
      >
        {title}
      </div>
      {priceLabel && (
        <div className="font-mono text-[10.5px] font-semibold text-[#53524D] leading-tight">
          {priceLabel}
        </div>
      )}
      {metaLabel && (
        <div className="text-[9.5px] text-[#7A7972] truncate leading-tight">{metaLabel}</div>
      )}
    </div>
  </button>
);

const SpecOptionRow: React.FC<{
  selected: boolean;
  title: string;
  subtitle?: string;
  rightPrimary?: string;
  rightSecondary?: string;
  swatchHex?: string;
  danger?: boolean;
  onClick: () => void;
}> = ({
  selected,
  title,
  subtitle,
  rightPrimary,
  rightSecondary,
  swatchHex,
  danger,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`porsche-swatch w-full text-left py-2.5 px-3 mb-1.5 rounded-[6px] cursor-pointer flex items-start justify-between gap-3 border ${
      selected
        ? danger
          ? 'border-[#B42318] bg-[#B42318]/[0.08] ring-1 ring-[#B42318]/40'
          : 'border-[#D4522E] bg-[#F6F5F1] ring-1 ring-[#D4522E]/35 shadow-sm'
        : 'border-[#141413]/10 bg-transparent hover:bg-[#F6F5F1] hover:border-[#141413]/25'
    }`}
  >
    <div className="flex items-start gap-2.5 min-w-0">
      {swatchHex && (
        <span
          className="w-5 h-5 mt-0.5 rounded-[4px] border border-white/20 shadow-inner shrink-0"
          style={{ backgroundColor: swatchHex }}
        />
      )}
      <div className="min-w-0">
        <div
          className={`font-display text-[13px] leading-snug flex items-center gap-1.5 ${
            selected ? 'font-semibold text-[#141413]' : 'font-medium text-[#2A2927]'
          } ${danger ? 'text-[#B42318]' : ''}`}
        >
          {selected && !danger && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4522E] shrink-0" />
          )}
          <span>{title}</span>
        </div>
        {subtitle && (
          <div className="text-[11px] text-[#6B6A64] mt-0.5 leading-snug">{subtitle}</div>
        )}
      </div>
    </div>
    {(rightPrimary || rightSecondary) && (
      <div className="text-right shrink-0 font-mono leading-tight">
        {rightPrimary && (
          <div className={`text-[11px] font-semibold ${selected ? 'text-[#141413]' : 'text-[#53524D]'}`}>
            {rightPrimary}
          </div>
        )}
        {rightSecondary && (
          <div className="text-[10px] text-[#87857E] mt-0.5">{rightSecondary}</div>
        )}
      </div>
    )}
  </button>
);

const SliderField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit, onChange }) => (
  <label className="block space-y-2">
    <div className="flex items-baseline justify-between text-xs">
      <span className="text-[#53524D]">{label}</span>
      <span className="font-mono font-semibold text-[#141413]">
        {value} <span className="text-[10px] font-normal text-[#87857E]">{unit}</span>
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full"
    />
  </label>
);

const ThicknessStrip: React.FC<{
  label: string;
  options: number[];
  value: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, options, value, unit, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-baseline justify-between">
      <SubLabel>{label}</SubLabel>
      <span className="font-mono text-xs font-semibold text-[#141413]">
        {value} {unit}
      </span>
    </div>
    <div className="flex flex-wrap gap-1">
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`px-2.5 py-1.5 rounded-[4px] text-[11px] font-mono transition cursor-pointer border ${
              active
                ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                : 'bg-transparent text-[#53524D] border-[#141413]/12 hover:border-[#141413]/40'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  </div>
);

const SegmentedControl: React.FC<{
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div>
    <SubLabel>{label}</SubLabel>
    <div className="flex p-0.5 rounded-[4px] bg-[#EFEDE8] border border-[#141413]/8">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`flex-1 py-1.5 px-2 rounded-[3px] text-[11px] font-medium transition cursor-pointer ${
              active
                ? 'bg-[#FFFFFF] text-[#141413] shadow-xs font-semibold'
                : 'text-[#53524D] hover:text-[#141413]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);

const NumericSegmented: React.FC<{
  label: string;
  options: { value: string; label: string; sub?: string }[];
  value: string;
  onChange: (v: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div>
    <SubLabel>{label}</SubLabel>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`py-1.5 px-2 rounded-[4px] text-center transition cursor-pointer border ${
              active
                ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413]'
                : 'bg-transparent text-[#141413] border-[#141413]/12 hover:border-[#141413]/35'
            }`}
          >
            <div className="text-[11px] font-mono font-semibold leading-tight">{opt.label}</div>
            {opt.sub && (
              <div className={`text-[9.5px] mt-0.5 ${active ? 'text-white/70' : 'text-[#87857E]'}`}>
                {opt.sub}
              </div>
            )}
          </button>
        );
      })}
    </div>
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div
    onClick={() => onChange(!checked)}
    className="flex items-center justify-between gap-3 cursor-pointer"
  >
    <div>
      <div className="text-xs font-medium text-[#141413]">{label}</div>
      <div className="text-[11px] text-[#6B6A64]">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-checked={checked}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className="arch-toggle cursor-pointer"
    >
      <span className="arch-toggle-thumb" />
    </button>
  </div>
);
