import React, { useMemo } from 'react';
import {
  Bath,
  Check,
  Download,
  Footprints,
  Lamp,
  Layers,
  Sofa,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  BATHROOM_STYLE_META,
  calculateInteriorTurnkeyBom,
  exportInteriorBomToCsv,
  FURNITURE_TIER_META,
  getDefaultInteriorConfig,
  getDisplayInteriorRooms,
  INTERIOR_LIGHTING_META,
  INTERIOR_STYLES,
  KITCHEN_LAYOUT_META,
  STAIRCASE_STYLE_META,
} from '../engine/interiorDesign';
import type {
  BathroomStyleId,
  BuildingConfig,
  FloorplanRoom,
  FurnitureTierId,
  InteriorDesignConfig,
  InteriorLightingId,
  InteriorStyleId,
  KitchenLayoutId,
  RoomFloorFinishId,
  StaircaseStyleId,
} from '../types/building';

interface InteriorConfiguratorModalProps {
  config: BuildingConfig;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onEnterRoomWalkthrough: (room: FloorplanRoom) => void;
  onClose: () => void;
}

const FLOOR_FINISH_CHOICES: Array<{ id: RoomFloorFinishId; label: string; swatch: string }> = [
  { id: 'oak_parquet', label: 'Hrast parket', swatch: '#b88e5c' },
  { id: 'travertine', label: 'Travertin', swatch: '#e5dac6' },
  { id: 'microcement', label: 'Mikrocement', swatch: '#b9b6ae' },
  { id: 'ceramic_tile', label: 'Keramika', swatch: '#dfe6ec' },
];

export const InteriorConfiguratorModal: React.FC<InteriorConfiguratorModalProps> = ({
  config,
  onUpdateConfig,
  onEnterRoomWalkthrough,
  onClose,
}) => {
  const interior = useMemo(() => getDefaultInteriorConfig(config), [config]);
  const displayRooms = useMemo(() => getDisplayInteriorRooms(config), [config]);
  const report = useMemo(() => calculateInteriorTurnkeyBom(config), [config]);

  const updateInterior = (patch: Partial<InteriorDesignConfig>, syncWallColor = false) => {
    const next: InteriorDesignConfig = { ...interior, ...patch };
    const cfgPatch: Partial<BuildingConfig> = { interiorDesign: next };
    if (syncWallColor && patch.style) {
      cfgPatch.interiorWallColorHex = INTERIOR_STYLES[patch.style].wallHex;
    }
    onUpdateConfig(cfgPatch);
  };

  const updateRoomField = (
    roomId: string,
    patch: Partial<Pick<FloorplanRoom, 'floorFinish' | 'interiorStyle' | 'lightingType'>>,
  ) => {
    const baseRooms =
      (config.floorplan.rooms?.length ?? 0) > 0
        ? config.floorplan.rooms!
        : displayRooms;
    const nextRooms = baseRooms.map((rm) => (rm.id === roomId ? { ...rm, ...patch } : rm));
    onUpdateConfig({
      floorplan: {
        ...config.floorplan,
        rooms: nextRooms,
      },
    });
  };

  const styleList = Object.values(INTERIOR_STYLES);
  const kitchenList = Object.values(KITCHEN_LAYOUT_META);
  const stairList = Object.values(STAIRCASE_STYLE_META);
  const bathList = Object.values(BATHROOM_STYLE_META);
  const lightList = Object.values(INTERIOR_LIGHTING_META);
  const tierList = Object.values(FURNITURE_TIER_META);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/60 backdrop-blur-[3px] flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1140px] max-h-[92vh] rounded-[6px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* HEADER */}
        <div className="px-6 py-4 bg-[#F6F5F1] border-b border-[#141413]/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Sofa className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
                Konfigurator interijera po sobama · 3D Dollhouse & Šetnja
              </div>
              <h2 className="text-base font-semibold tracking-[-0.02em] truncate">
                Stil interijera, kuhinja, kupaonica, stubište i troškovnik (Ključ u ruke + Namještaj)
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 cursor-pointer transition"
            title="Zatvori (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY: 2-COLUMN STUDIO LAYOUT */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_340px]">
          {/* LEFT: GLOBAL STYLE + KITCHEN / STAIRCASE / BATH / LIGHTING + PER-ROOM LIST */}
          <div className="p-5 sm:p-6 space-y-6 border-b lg:border-b-0 lg:border-r border-[#141413]/10">
            {/* 1. GLOBAL INTERIOR DESIGN STYLE */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#B8502A]" />
                  <span>1. Glavni stil interijera (primjenjuje se u 3D sceni odmah)</span>
                </div>
                <span className="text-[10px] font-mono text-[#6B6A64]">
                  Može se prilagoditi zasebno po sobi dolje
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {styleList.map((st) => {
                  const active = interior.style === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => updateInterior({ style: st.id as InteriorStyleId }, true)}
                      className={`p-3 rounded-[5px] border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
                        active
                          ? 'border-[#B8502A] bg-[#B8502A]/8 ring-1 ring-[#B8502A]'
                          : 'border-[#141413]/12 bg-[#F6F5F1] hover:border-[#141413]/30'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">{st.nameHr}</span>
                          {active && (
                            <span className="w-4 h-4 rounded-full bg-[#B8502A] text-white flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <p className="text-[10.5px] text-[#53524D] mt-1 leading-snug">
                          {st.taglineHr}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1">
                          {st.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-4 h-4 rounded-[2px] border border-[#141413]/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="text-[10px] font-mono text-[#6B6A64]">
                          ×{st.costMultiplier.toFixed(2)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. KITCHEN, STAIRCASE, BATHROOM & LIGHTING */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* KITCHEN LAYOUT */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                  <UtensilsCrossed className="w-3.5 h-3.5 text-[#B8502A]" />
                  <span>2. Tip 3D kuhinje</span>
                </div>
                <div className="space-y-1.5">
                  {kitchenList.map((k) => {
                    const active = interior.kitchenLayout === k.id;
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => updateInterior({ kitchenLayout: k.id as KitchenLayoutId })}
                        className={`w-full p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                          active
                            ? 'border-[#B8502A] bg-[#B8502A]/8'
                            : 'border-[#141413]/12 bg-[#F6F5F1] hover:border-[#141413]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">{k.labelHr}</span>
                          <span className="text-[11px] font-mono font-semibold text-[#B8502A]">
                            ~{k.baseEur.toLocaleString('hr-HR')} €
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#53524D] mt-0.5 leading-snug">{k.descHr}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STAIRCASE STYLE */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#B8502A]" />
                  <span>3. Unutarnje 3D stubište</span>
                </div>
                <div className="space-y-1.5">
                  {stairList.map((s) => {
                    const active = interior.staircaseStyle === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => updateInterior({ staircaseStyle: s.id as StaircaseStyleId })}
                        className={`w-full p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                          active
                            ? 'border-[#B8502A] bg-[#B8502A]/8'
                            : 'border-[#141413]/12 bg-[#F6F5F1] hover:border-[#141413]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">{s.labelHr}</span>
                          <span className="text-[11px] font-mono font-semibold text-[#B8502A]">
                            {s.pricePerFlightEur.toLocaleString('hr-HR')} €/krak
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#53524D] mt-0.5 leading-snug">{s.descHr}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* BATHROOM STYLE */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                  <Bath className="w-3.5 h-3.5 text-[#B8502A]" />
                  <span>4. Stil kupaonice (3D)</span>
                </div>
                <div className="space-y-1.5">
                  {bathList.map((b) => {
                    const active = interior.bathroomStyle === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updateInterior({ bathroomStyle: b.id as BathroomStyleId })}
                        className={`w-full p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                          active
                            ? 'border-[#B8502A] bg-[#B8502A]/8'
                            : 'border-[#141413]/12 bg-[#F6F5F1] hover:border-[#141413]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">{b.labelHr}</span>
                          <span className="text-[11px] font-mono font-semibold text-[#B8502A]">
                            ~{b.baseEur.toLocaleString('hr-HR')} €
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#53524D] mt-0.5 leading-snug">{b.descHr}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* LIGHTING & FURNITURE TIER */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                    <Lamp className="w-3.5 h-3.5 text-[#B8502A]" />
                    <span>5. Arhitektonska rasvjeta (zadano)</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {lightList.map((l) => {
                      const active = interior.lightingType === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => updateInterior({ lightingType: l.id as InteriorLightingId })}
                          className={`p-2 rounded-[4px] border text-left transition cursor-pointer ${
                            active
                              ? 'border-[#B8502A] bg-[#B8502A]/10 text-[#141413]'
                              : 'border-[#141413]/12 bg-[#F6F5F1] text-[#53524D]'
                          }`}
                        >
                          <div className="text-[10.5px] font-semibold leading-tight">{l.labelHr}</div>
                          <div className="text-[9.5px] font-mono text-[#87857E] mt-1">
                            {l.eurPerM2} €/m²
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                    6. Klasa namještaja & stolarije (Zadar)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {tierList.map((t) => {
                      const active = interior.furnitureTier === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => updateInterior({ furnitureTier: t.id as FurnitureTierId })}
                          className={`p-2 rounded-[4px] border text-left transition cursor-pointer ${
                            active
                              ? 'border-[#B8502A] bg-[#B8502A]/10 text-[#141413]'
                              : 'border-[#141413]/12 bg-[#F6F5F1] text-[#53524D]'
                          }`}
                        >
                          <div className="text-[10.5px] font-semibold leading-tight">
                            {t.id === 'standard'
                              ? 'Standard'
                              : t.id === 'custom_carpentry'
                                ? 'Po mjeri'
                                : 'Dizajnerski'}
                          </div>
                          <div className="text-[9.5px] font-mono text-[#87857E] mt-0.5">
                            ×{t.multiplier.toFixed(2)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* 3. PER-ROOM INTERACTIVE CONFIGURATOR + 3D WALKTHROUGH TELEPORT */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                  Konfiguracija po prostorijama ({report.rooms.length} soba · {report.totalAreaM2} m²)
                </div>
                <span className="text-[10.5px] text-[#6B6A64]">
                  Klikni „3D Šetnja” za ulazak kamerom direktno u sobu
                </span>
              </div>

              <div className="space-y-2">
                {report.rooms.map((rmCost) => {
                  const rmObj = displayRooms.find((r) => r.id === rmCost.roomId);
                  if (!rmObj) return null;
                  return (
                    <div
                      key={rmCost.roomId}
                      className="p-3 rounded-[5px] border border-[#141413]/12 bg-[#F6F5F1] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-[#141413] truncate">
                            {rmCost.roomName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-[#141413]/8 font-mono text-[10px] text-[#53524D]">
                            {rmCost.floorLabel} · {rmCost.areaM2} m²
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono font-semibold text-[#141413]">
                            {rmCost.totalNetEur.toLocaleString('hr-HR')} €
                          </span>
                          <button
                            type="button"
                            onClick={() => onEnterRoomWalkthrough(rmObj)}
                            className="px-2.5 py-1 rounded-[4px] bg-[#141413] hover:bg-[#B8502A] text-[#F6F5F1] text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition"
                          >
                            <Footprints className="w-3 h-3" />
                            <span>3D Šetnja</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          aria-label={`Stil sobe ${rmCost.roomName}`}
                          value={rmObj.interiorStyle ?? ''}
                          onChange={(e) =>
                            updateRoomField(rmObj.id, {
                              interiorStyle: (e.target.value || undefined) as InteriorStyleId | undefined,
                            })
                          }
                          className="px-2 py-1.5 rounded-[4px] bg-white border border-[#141413]/15 text-[11px] text-[#141413]"
                        >
                          <option value="">
                            Stil: Naslijedi ({INTERIOR_STYLES[interior.style].nameHr})
                          </option>
                          {styleList.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nameHr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Pod sobe ${rmCost.roomName}`}
                          value={rmCost.floorFinish}
                          onChange={(e) =>
                            updateRoomField(rmObj.id, {
                              floorFinish: e.target.value as RoomFloorFinishId,
                            })
                          }
                          className="px-2 py-1.5 rounded-[4px] bg-white border border-[#141413]/15 text-[11px] text-[#141413]"
                        >
                          {FLOOR_FINISH_CHOICES.map((f) => (
                            <option key={f.id} value={f.id}>
                              Pod: {f.label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Rasvjeta sobe ${rmCost.roomName}`}
                          value={rmObj.lightingType ?? ''}
                          onChange={(e) =>
                            updateRoomField(rmObj.id, {
                              lightingType: (e.target.value || undefined) as InteriorLightingId | undefined,
                            })
                          }
                          className="px-2 py-1.5 rounded-[4px] bg-white border border-[#141413]/15 text-[11px] text-[#141413]"
                        >
                          <option value="">
                            Svjetlo: Naslijedi ({INTERIOR_LIGHTING_META[interior.lightingType].labelHr})
                          </option>
                          {lightList.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.labelHr}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="text-[10.5px] text-[#6B6A64] flex flex-wrap items-center justify-between gap-2">
                        <span>{rmCost.furnitureDescHr}</span>
                        <span className="font-mono text-[10px]">
                          Pod {rmCost.floorFinishEur.toLocaleString('hr-HR')} € · Svjetlo{' '}
                          {rmCost.lightingEur.toLocaleString('hr-HR')} € · Oprema{' '}
                          {rmCost.furnitureAndEquipEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RIGHT: AUTOMATIC TURNKEY INTERIOR + FURNITURE BOM SUMMARY */}
          <div className="p-5 sm:p-6 bg-[#F6F5F1] flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
                  Troškovnik interijera (Zadar 2026)
                </div>
                <div className="text-2xl font-mono font-bold tracking-[-0.03em] text-[#141413] mt-1">
                  {report.totalGrossEur.toLocaleString('hr-HR')} €
                </div>
                <div className="text-[11px] font-mono text-[#53524D] mt-0.5">
                  Ključ u ruke + Namještaj (s 25% PDV) ·{' '}
                  <strong>{report.eurPerM2Gross.toLocaleString('hr-HR')} €/m²</strong>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#141413]/10 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#53524D]">Podovi, zidovi, vrata & LED rasvjeta</span>
                  <span className="font-mono font-semibold text-[#141413]">
                    {report.finishesAndLightingNetEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#53524D]">
                    {KITCHEN_LAYOUT_META[interior.kitchenLayout].labelHr} & Kupaonice
                  </span>
                  <span className="font-mono font-semibold text-[#141413]">
                    {report.kitchenAndBathNetEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#53524D]">Namještaj, kreveti & ormari po mjeri</span>
                  <span className="font-mono font-semibold text-[#141413]">
                    {report.furnitureAndJoineryNetEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                {report.staircaseFlights > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#53524D]">
                      Stubište ({report.staircaseLabelHr})
                    </span>
                    <span className="font-mono font-semibold text-[#141413]">
                      {report.staircaseNetEur.toLocaleString('hr-HR')} €
                    </span>
                  </div>
                )}

                <div className="pt-2 mt-2 border-t border-[#141413]/10 flex items-center justify-between text-[11.5px]">
                  <span className="text-[#53524D]">Neto (bez PDV-a)</span>
                  <span className="font-mono text-[#141413]">
                    {report.totalNetEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[#53524D]">PDV 25%</span>
                  <span className="font-mono text-[#141413]">
                    {report.vat25Eur.toLocaleString('hr-HR')} €
                  </span>
                </div>
              </div>

              {/* INCLUDE IN MAIN PROJECT BOM TOGGLE */}
              <label className="flex items-start justify-between gap-3 p-3 rounded-[5px] border border-[#B8502A]/30 bg-[#FCFBF8] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#141413]">
                    Uključi interijer i namještaj u ukupnu cijenu projekta
                  </div>
                  <div className="text-[10.5px] text-[#53524D] mt-0.5 leading-snug">
                    Dodaje stavke interijera (Faza 8) u glavni troškovnik, investitorski ROI i
                    bankarski elaborat.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={interior.includeTurnkeyFurnitureInBom}
                  onChange={(e) =>
                    updateInterior({ includeTurnkeyFurnitureInBom: e.target.checked })
                  }
                  className="accent-[#B8502A] mt-1 shrink-0"
                />
              </label>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#141413]/10">
              <button
                type="button"
                onClick={() => exportInteriorBomToCsv(config.projectName, report)}
                className="w-full py-2.5 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5 text-[#D9825B]" />
                <span>Izvezi troškovnik interijera (.CSV)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 px-3 rounded-[4px] border border-[#141413]/20 hover:border-[#141413] text-xs font-medium text-[#141413] cursor-pointer transition"
              >
                Primijeni i pogledaj u 3D-u
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
