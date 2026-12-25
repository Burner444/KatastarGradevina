import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Droplets,
  Hammer,
  Info,
  ShieldCheck,
  Sprout,
  X,
} from 'lucide-react';
import {
  evaluateDalmatianWater,
  getDefaultDalmatianWaterConfig,
  WASTEWATER_META,
} from '../engine/dalmatianWater';
import type {
  BuildingConfig,
  DalmatianWastewaterId,
  DalmatianWaterConfig,
} from '../types/building';

interface DalmatianWaterModalProps {
  config: BuildingConfig;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onClose: () => void;
}

export const DalmatianWaterModal: React.FC<DalmatianWaterModalProps> = ({
  config,
  onUpdateConfig,
  onClose,
}) => {
  const dw = useMemo(() => getDefaultDalmatianWaterConfig(config), [config]);
  const report = useMemo(() => evaluateDalmatianWater(config), [config]);

  const patchWater = (patch: Partial<DalmatianWaterConfig>) => {
    onUpdateConfig({
      dalmatianWater: {
        ...dw,
        enabled: true,
        ...patch,
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[920px] max-h-[92vh] rounded-[10px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#141413]/10 flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#0284c7] font-semibold flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5" />
              <span>Dalmatinski modul odvodnje i vode · Zadarski krš (F1 / F2 / F8)</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#141413] mt-0.5">
              Cisterna za kišnicu, Bio-pročistač SBR, Upojna jama &amp; Separator ulja
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[5px] border border-[#141413]/15 hover:bg-[#EFEDE8] text-[#53524D] cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Master Enable Banner */}
          <div className="p-4 rounded-[8px] bg-[#F6F5F1] border border-[#141413]/12 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-sm font-semibold text-[#141413]">
                Uključi Dalmatinski sustav vode i odvodnje u 3D model i troškovnik
              </div>
              <div className="text-xs text-[#6B6A64] mt-0.5">
                Prikazuje podzemnu cisternu, bio-pročistač, upojnu jamu i separator u 3D-u (otkriveno u F1/F2 i X-Rayu, završni poklopci u F8) te dodaje iskop u kamenu u BOM.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dw.enabled}
              data-checked={dw.enabled}
              onClick={() =>
                onUpdateConfig({
                  dalmatianWater: { ...dw, enabled: !dw.enabled },
                })
              }
              className="arch-toggle cursor-pointer shrink-0"
            >
              <span className="arch-toggle-thumb" />
            </button>
          </div>

          {/* 4 Live Zadar Hydrology & Cost KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-[7px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972] flex items-center gap-1">
                <CloudRain className="w-3 h-3 text-sky-500" />
                <span>Godišnji sliv krova</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[#141413]">
                {report.annualRainYieldM3} m³
              </div>
              <div className="text-[10px] text-[#6B6A64]">
                Krov {report.catchmentAreaM2} m² · Zadar 915 mm
              </div>
            </div>

            <div className="p-3 rounded-[7px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972] flex items-center gap-1">
                <Sprout className="w-3 h-3 text-[#1B6B40]" />
                <span>Ljetno navodnjavanje</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[#1B6B40]">
                {report.summerIrrigationDays} dana
              </div>
              <div className="text-[10px] text-[#6B6A64]">
                Ušteda ~{report.annualWaterSavingsEur} €/god. (Vodovod ZD)
              </div>
            </div>

            <div className="p-3 rounded-[7px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972] flex items-center gap-1">
                <Hammer className="w-3 h-3 text-[#D4522E]" />
                <span>Iskop u kršu / tlu</span>
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[#141413]">
                {report.excavationVolumeM3} m³
              </div>
              <div className="text-[10px] text-[#6B6A64]">
                {report.excavationCostEur.toLocaleString('hr-HR')} € ({report.excavationRateEurM3} €/m³)
              </div>
            </div>

            <div className="p-3 rounded-[7px] bg-[#D4522E]/10 border border-[#D4522E]/35">
              <div className="text-[10px] font-mono uppercase text-[#D4522E] font-semibold">
                Ukupno (s PDV-om)
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[#141413]">
                {report.totalInclVatEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D]">
                Bez PDV: {report.totalExclVatEur.toLocaleString('hr-HR')} €
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left Column: Rainwater Cistern & Soakaway / Oil Separator */}
            <div className="space-y-4">
              <div className="p-4 rounded-[8px] border border-[#141413]/12 bg-[#FCFBF8] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-xs font-bold uppercase tracking-[0.06em] text-[#141413]">
                      1. Podzemna cisterna za kišnicu
                    </div>
                    <div className="text-[11px] text-[#6B6A64]">
                      AB vodonepropusna / PEHD + filter lišća + Grundfos hidrofor
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={dw.rainwaterCisternEnabled}
                    onChange={(e) => patchWater({ rainwaterCisternEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#D4522E] cursor-pointer"
                  />
                </div>

                {dw.rainwaterCisternEnabled && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#53524D]">Volumen cisterne</span>
                      <span className="font-mono font-bold text-[#141413]">
                        {dw.cisternVolumeM3} m³ ({(dw.cisternVolumeM3 * 1000).toLocaleString('hr-HR')} L)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={45}
                      step={1}
                      value={dw.cisternVolumeM3}
                      onChange={(e) => patchWater({ cisternVolumeM3: Number(e.target.value) })}
                      className="w-full"
                    />
                    <div className="flex justify-between text-[10px] font-mono text-[#7A7972]">
                      <span>8 m³ (vrt)</span>
                      <span>20 m³ (vila + masline)</span>
                      <span>45 m³ (kompleks)</span>
                    </div>
                    <div className="text-[11px] font-mono text-[#1B6B40] font-semibold">
                      Oprema i ugradnja: {report.cisternCostEur.toLocaleString('hr-HR')} € (bez PDV)
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-[8px] border border-[#141413]/12 bg-[#FCFBF8] space-y-3">
                <div className="font-display text-xs font-bold uppercase tracking-[0.06em] text-[#141413]">
                  2. Oborinske vode, parking i vrsta iskopa
                </div>

                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      Upojna jama u zadarskom kršu ({report.peakStormLitersPerMin} L/min)
                    </div>
                    <div className="text-[11px] text-[#6B6A64]">
                      Upija preljeve cisterne i jake jesenske pljuskove (batuda + geotekstil + okno) · {report.soakawayCostEur.toLocaleString('hr-HR')} €
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={dw.soakawayPitEnabled}
                    onChange={(e) => patchWater({ soakawayPitEnabled: e.target.checked })}
                    className="w-4 h-4 mt-0.5 accent-[#D4522E]"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-[#141413]/8">
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      Separator ulja i lakih tekućina (HRN EN 858)
                    </div>
                    <div className="text-[11px] text-[#6B6A64]">
                      Linijska rešetka na sjevernom parkingu + koalescentni separator NS 3 · {report.oilSeparatorCostEur.toLocaleString('hr-HR')} €
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={dw.oilSeparatorEnabled}
                    onChange={(e) => patchWater({ oilSeparatorEnabled: e.target.checked })}
                    className="w-4 h-4 mt-0.5 accent-[#D4522E]"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 cursor-pointer pt-2 border-t border-[#141413]/8">
                  <div>
                    <div className="text-xs font-semibold text-[#141413]">
                      Iskop u zadarskom vapnenačkom kršu (pikamer 115 €/m³)
                    </div>
                    <div className="text-[11px] text-[#6B6A64]">
                      Isključi za zemljano tlo bez stijene (32 €/m³)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={dw.karstRockExcavation}
                    onChange={(e) => patchWater({ karstRockExcavation: e.target.checked })}
                    className="w-4 h-4 mt-0.5 accent-[#D4522E]"
                  />
                </label>
              </div>
            </div>

            {/* Right Column: Wastewater System (Bio-Purifier / Septic / Public Sewer) & Engineering Notes */}
            <div className="space-y-4">
              <div className="p-4 rounded-[8px] border border-[#141413]/12 bg-[#FCFBF8] space-y-2.5">
                <div className="font-display text-xs font-bold uppercase tracking-[0.06em] text-[#141413]">
                  3. Fekalna odvodnja (Bez ili s javnom mrežom)
                </div>

                {(['bio_purifier', 'septic_tank', 'public_sewer'] as DalmatianWastewaterId[]).map(
                  (sysId) => {
                    const meta = WASTEWATER_META[sysId];
                    const active = dw.wastewaterSystem === sysId;
                    return (
                      <button
                        key={sysId}
                        type="button"
                        onClick={() => patchWater({ wastewaterSystem: sysId })}
                        className={`w-full text-left p-2.5 rounded-[6px] border transition cursor-pointer ${
                          active
                            ? 'border-[#D4522E] bg-[#D4522E]/10 ring-1 ring-[#D4522E]/35'
                            : 'border-[#141413]/12 hover:border-[#141413]/35 bg-[#F6F5F1]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">
                            {meta.labelHr}
                          </span>
                          {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#D4522E] shrink-0" />}
                        </div>
                        <p className="text-[10.5px] text-[#6B6A64] mt-0.5 leading-snug">
                          {meta.descHr}
                        </p>
                      </button>
                    );
                  },
                )}

                {dw.wastewaterSystem !== 'public_sewer' && (
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#53524D]">
                        Kapacitet ({dw.wastewaterSystem === 'bio_purifier' ? 'ES' : 'ekv. osoba'})
                      </span>
                      <span className="font-mono font-semibold text-[#1B6B40]">
                        Preporuka: {report.recommendedEs} ES
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[4, 6, 8, 12].map((es) => (
                        <button
                          key={es}
                          type="button"
                          onClick={() => patchWater({ bioPurifierCapacityEs: es })}
                          className={`py-1.5 rounded-[4px] font-mono text-xs font-semibold border transition cursor-pointer ${
                            dw.bioPurifierCapacityEs === es
                              ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413]'
                              : 'border-[#141413]/15 text-[#141413] hover:border-[#D4522E]'
                          }`}
                        >
                          {es} ES
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Warnings & Hydrological Notes */}
              <div className="p-4 rounded-[8px] bg-[#F6F5F1] border border-[#141413]/10 space-y-2">
                <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#53524D] font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B40]" />
                  <span>Hidrološke i zakonske napomene (Zadarska županija)</span>
                </div>
                {report.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="p-2 rounded-[5px] bg-amber-500/10 border border-amber-500/35 text-[11px] text-[#9A5807] flex items-start gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
                {report.notes.map((n, idx) => (
                  <div key={idx} className="text-[11px] text-[#53524D] flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                    <span>{n}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#141413]/10 bg-[#FCFBF8] flex items-center justify-between gap-3">
          <div className="text-xs text-[#53524D]">
            Status u 3D i troškovniku:{' '}
            <strong className={dw.enabled ? 'text-[#1B6B40]' : 'text-[#7A7972]'}>
              {dw.enabled
                ? `Aktivno (+${report.totalInclVatEur.toLocaleString('hr-HR')} € s PDV)`
                : 'Isključeno'}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            {!dw.enabled && (
              <button
                type="button"
                onClick={() => patchWater({ enabled: true })}
                className="px-4 py-2 rounded-[6px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-display font-semibold transition cursor-pointer"
              >
                Aktiviraj u 3D &amp; Troškovniku
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[6px] porsche-primary-btn bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-display font-semibold transition cursor-pointer"
            >
              Gotovo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
