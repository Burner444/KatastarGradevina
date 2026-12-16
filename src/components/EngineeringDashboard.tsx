import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Banknote,
  Box,
  Building2,
  Calculator,
  Calendar,
  Camera,
  ChevronDown,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  Mountain,
  Radar,
  Scale,
  Scissors,
  ShieldAlert,
  Sparkles,
  Sun,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  exportBomToCsv,
  exportEngineeringPdfReport,
  exportProjectToJson,
  ZADAR_ZONES,
} from '../engine/bom';
import {
  computeProjectCashflow,
  getDefaultCashflowAssumptions,
  type CashflowAssumptions,
} from '../engine/cashflow';
import {
  downloadDataUrlPng,
  exportFloorplanToDxf,
  exportFloorplanToSvg,
} from '../engine/exporters';
import {
  computeInvestorFeasibility,
  exportInvestorFeasibilityPdf,
  getDefaultMultiUnitConfig,
  ZADAR_SALE_PRICE_BENCHMARKS,
} from '../engine/investor';
import { computeSolarRoi } from '../engine/solarRoi';
import {
  exportApartmentBrochurePdf,
  exportBlankTenderCsv,
  exportCustomPriceListJson,
  parseImportedPriceListJson,
  type BrochureLang,
} from '../engine/tenderAndBrochure';
import type {
  BomReport,
  BuildingConfig,
  EnergyClass,
  EngineeringCheck,
  PhysicsReport,
  StructuralReport,
  ZadarZoneId,
} from '../types/building';
import type { InspectorTabId } from './Viewport3D';

interface EngineeringDashboardProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  activeTab: InspectorTabId;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverridesCount: number;
  onChangeZadarZone: (zone: ZadarZoneId) => void;
  onToggleIncludePermits: (v: boolean) => void;
  onUpdateUnitPrice: (code: string, newPrice: number) => void;
  onResetUnitPrices: () => void;
  onImportUnitPrices?: (overrides: Record<string, number>, zone?: ZadarZoneId) => void;
  onUpdateConfig?: (patch: Partial<BuildingConfig>) => void;
  cashflowAssumptions?: CashflowAssumptions;
  onOpenCashflow?: () => void;
  onOpenTender?: () => void;
  onOpenComplex?: () => void;
  onOpenLandScout?: () => void;
  onOpenLandScanner?: () => void;
  onOpenOptimizer?: () => void;
  onOpenSolarRoi?: () => void;
  onOpenZadarPermits?: () => void;
  onOpenEDozvolaRoadmap?: () => void;
  onOpenLayerExplorer?: (assembly?: 'wall' | 'roof') => void;
  onOpenBankDossier?: () => void;
  onOpenFinancing?: () => void;
  onOpenCostInflation?: () => void;
  onOpenCutAndFill?: () => void;
  onOpenParcelAdvisor?: () => void;
  onOpenTaxCalculator?: () => void;
  onOpenSubdivision?: () => void;
  onChangeTab: (tab: InspectorTabId) => void;
  onJumpToPhase: (phase: number) => void;
  onCaptureRenderPng?: (upscale?: number) => string | null;
  onExportGlb?: () => Promise<void>;
  onClose?: () => void;
}

const ENERGY_ACCENT: Record<EnergyClass, string> = {
  'A+': 'text-[#1B6B40]',
  A: 'text-[#1B6B40]',
  B: 'text-[#4D7C0F]',
  C: 'text-[#9A5807]',
  D: 'text-[#B8502A]',
  E: 'text-[#C2410C]',
  F: 'text-[#B42318]',
  G: 'text-[#991B1B]',
};

export const EngineeringDashboard: React.FC<EngineeringDashboardProps> = ({
  config,
  structural,
  physics,
  bom,
  activeTab,
  zadarZone,
  includePermits,
  priceOverridesCount,
  onChangeZadarZone,
  onToggleIncludePermits,
  onUpdateUnitPrice,
  onResetUnitPrices,
  onImportUnitPrices,
  onUpdateConfig,
  cashflowAssumptions,
  onOpenCashflow,
  onOpenTender,
  onOpenComplex,
  onOpenLandScout,
  onOpenLandScanner,
  onOpenOptimizer,
  onOpenSolarRoi,
  onOpenZadarPermits,
  onOpenEDozvolaRoadmap,
  onOpenLayerExplorer,
  onOpenBankDossier,
  onOpenFinancing,
  onOpenCostInflation,
  onOpenCutAndFill,
  onOpenParcelAdvisor,
  onOpenTaxCalculator,
  onOpenSubdivision,
  onChangeTab,
  onJumpToPhase,
  onCaptureRenderPng,
  onExportGlb,
  onClose,
}) => {
  const [showPassingChecks, setShowPassingChecks] = useState(false);
  const [showAllBomLines, setShowAllBomLines] = useState(true);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState<string>('');
  const [showAllUnits, setShowAllUnits] = useState<boolean>(true);
  const [brochureLang, setBrochureLang] = useState<BrochureLang>('hr');
  const [priceImportStatus, setPriceImportStatus] = useState<string | null>(null);
  const priceFileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePriceListFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportUnitPrices) return;
    try {
      const text = await file.text();
      const parsed = parseImportedPriceListJson(text);
      if (parsed.count === 0) {
        setPriceImportStatus('Datoteka ne sadrži valjane cijene stavki.');
        return;
      }
      onImportUnitPrices(parsed.overrides, parsed.zadarZone);
      setPriceImportStatus(`Uvezen vlastiti cjenik (${parsed.count} stavki).`);
      window.setTimeout(() => setPriceImportStatus(null), 4500);
    } catch {
      setPriceImportStatus('Greška pri čitanju JSON cjenika.');
    }
  };

  const investorReport = useMemo(
    () => computeInvestorFeasibility(config, bom, zadarZone),
    [config, bom, zadarZone],
  );
  const cashflowPreview = useMemo(() => {
    const assump = cashflowAssumptions ?? getDefaultCashflowAssumptions(config, investorReport);
    return computeProjectCashflow(config, bom, investorReport, assump);
  }, [config, bom, investorReport, cashflowAssumptions]);
  const muConfig = useMemo(
    () => getDefaultMultiUnitConfig(config, zadarZone),
    [config, zadarZone],
  );
  const solarPreview = useMemo(() => computeSolarRoi(config), [config]);
  const patchMultiUnit = (patch: Partial<typeof muConfig>) => {
    if (!onUpdateConfig) return;
    onUpdateConfig({ multiUnit: { ...muConfig, ...patch } });
  };

  const structuralIssues = structural.checks.filter((c) => c.status !== 'pass');
  const structuralPassing = structural.checks.filter((c) => c.status === 'pass');
  const physicsIssues = physics.checks.filter((c) => c.status !== 'pass');
  const totalWallThickMm = physics.wallLayers.reduce((s, l) => s + l.thicknessMm, 0);

  return (
    <div className="flex flex-col h-full bg-[#FCFBF8] text-[#141413]">
      {/* PORSCHE PRECISION DRAWER HEADER */}
      <div className="px-6 pt-5 pb-0 border-b border-[#141413]/10">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#D4522E] font-semibold">
              Inženjerski elaborat uživo
            </div>
            <h2 className="font-display text-[17px] uppercase tracking-[0.03em] font-semibold text-[#141413] mt-0.5">
              Tehnički nadzor &amp; troškovnik
            </h2>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              title="Zatvori inspektor (Esc)"
              className="p-1.5 -mr-1.5 rounded-[5px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* CLEAN UNDERLINED PORSCHE TABS */}
        <div className="flex items-center gap-4 mt-4 -mb-px text-[11px] font-display uppercase tracking-[0.08em] overflow-x-auto no-scrollbar">
          {(
            [
              ['statics', 'Statika', structuralIssues.filter((c) => c.status === 'error').length],
              ['physics', 'Fizika', physicsIssues.filter((c) => c.status === 'error').length],
              ['bom', 'Troškovnik', 0],
              ['investor', 'Investitor', 0],
            ] as [InspectorTabId, string, number][]
          ).map(([id, label, errs]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onChangeTab(id)}
                className={`pb-2.5 border-b-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'border-[#D4522E] text-[#141413] font-semibold'
                    : 'border-transparent text-[#6B6A64] hover:text-[#141413] font-medium'
                }`}
              >
                <span>{label}</span>
                {errs > 0 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-[#B42318]/12 text-[#B42318] font-semibold leading-none">
                    {errs}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB CONTENT */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-xs">
        {/* ================= TAB 1: STATIKA & SEIZMIKA ================= */}
        {activeTab === 'statics' && (
          <>
            {/* LEVEL 1: PRIMARY STRUCTURAL VERDICT */}
            <div className="pb-5 border-b border-[#141413]/10">
              <div className="flex items-baseline justify-between">
                <span
                  className={`text-lg font-semibold tracking-[-0.02em] ${
                    structural.overallStatus === 'error'
                      ? 'text-[#B42318]'
                      : structural.overallStatus === 'warning'
                        ? 'text-[#9A5807]'
                        : 'text-[#1B6B40]'
                  }`}
                >
                  {structural.overallStatus === 'error'
                    ? 'Konstrukcija ne prolazi'
                    : structural.overallStatus === 'warning'
                      ? 'Zadovoljava uz upozorenja'
                      : 'Konstrukcija zadovoljava'}
                </span>
                <span className="font-mono text-xs text-[#53524D]">
                  Masa <strong className="text-[#141413]">{structural.totalBuildingMassTons} t</strong>
                </span>
              </div>

              {/* LEVEL 2: KEY STRUCTURAL FIGURES (Hairline 2x2 Matrix — Zero Card Boxes) */}
              <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 mt-4 pt-4 border-t border-[#141413]/8">
                <Datum
                  label="Naprezanje tla (EC7)"
                  value={`${structural.foundationContactStressKpa} kPa`}
                  sub={`Limit ≤ ${structural.soilAllowableStressKpa} kPa`}
                  danger={structural.foundationContactStressKpa > structural.soilAllowableStressKpa}
                />
                <Datum
                  label="Potresna sila (EC8)"
                  value={`${structural.seismicBaseShearKn} kN`}
                  sub={`Nosivost ${structural.seismicShearCapacityKn} kN · ${structural.estimatedInterStoreyDriftPct}% h`}
                  danger={structural.seismicBaseShearKn > structural.seismicShearCapacityKn}
                />
                <Datum
                  label="Maks. raspon ploče"
                  value={`${structural.maxClearSpanM} m`}
                  sub={`Iskop jame ~${structural.excavationVolumeM3} m³`}
                />
                <Datum
                  label="Snijeg / Vjetar (EC1)"
                  value={`${structural.snowLoadKnM2} / ${structural.windPressureKnM2}`}
                  sub="kN/m² projektni"
                />
              </div>
            </div>

            {/* PRIORITY ISSUES (Errors & Warnings first!) */}
            {structuralIssues.length > 0 ? (
              <div className="space-y-3">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] font-medium">
                  Zahtijeva pažnju ({structuralIssues.length})
                </div>
                <div className="space-y-3">
                  {structuralIssues.map((ch) => (
                    <CheckRow key={ch.id} check={ch} onJump={() => onJumpToPhase(ch.phase)} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="pl-3 py-1.5 border-l-2 border-[#1B6B40] text-[11px] text-[#53524D]">
                Sve provjere nosivosti tla, zidova, potresne otpornosti, ploča i krovišta u potpunosti zadovoljavaju Eurokod 2, 6, 7 i 8.
              </div>
            )}

            {/* LEVEL 3: PROGRESSIVE DISCLOSURE FOR PASSING CHECKS */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPassingChecks((v) => !v)}
                className="w-full flex items-center justify-between py-2 border-t border-b border-[#141413]/10 text-[11px] font-medium text-[#53524D] hover:text-[#141413] cursor-pointer transition"
              >
                <span>Zadovoljene provjere Eurokoda ({structuralPassing.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showPassingChecks ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showPassingChecks && (
                <div className="divide-y divide-[#141413]/8">
                  {structuralPassing.map((ch) => (
                    <CheckRow key={ch.id} check={ch} compact onJump={() => onJumpToPhase(ch.phase)} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ================= TAB 2: FIZIKA ZGRADE ================= */}
        {activeTab === 'physics' && (
          <>
            {/* LEVEL 1: ENERGY VERDICT */}
            <div className="pb-5 border-b border-[#141413]/10 flex items-end justify-between gap-4">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                  Energetski razred RH
                </div>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className={`text-3xl font-light tracking-[-0.04em] font-mono ${ENERGY_ACCENT[physics.energyClass]}`}>
                    {physics.energyClass}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      physics.nzebPass ? 'text-[#1B6B40]' : 'text-[#B42318]'
                    }`}
                  >
                    {physics.nzebPass ? 'nZEB standard ispunjen' : 'Ne ispunjava nZEB'}
                  </span>
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm font-semibold text-[#141413]">
                  ~{physics.annualHeatingCostEur} €/god
                </div>
                <div className="text-[10px] text-[#87857E]">
                  Q&apos;&apos; {physics.qHndKwhM2a} · E_prim {physics.ePrimKwhM2a}
                </div>
              </div>
            </div>

            {/* U-VALUE COMPARISON BARS (Minimal Swiss Metric Tracks) */}
            <div className="space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                Toplinska prolaznost ovojnice (W/m²K vs nZEB limit)
              </div>
              <UValueTrack label="Vanjski zid (U_zid)" value={physics.uWall} limit={physics.uWallLimit} />
              <UValueTrack label="Krov (U_krov)" value={physics.uRoof} limit={physics.uRoofLimit} />
              <UValueTrack label="Pod na tlu (U_pod)" value={physics.uFloor} limit={physics.uFloorLimit} />
              <UValueTrack label="Stolarija (U_w)" value={physics.uWindow} limit={physics.uWindowLimit} />
            </div>

            {/* ARCHITECTURAL 2D WALL SECTION + INTERACTIVE 3D LAYER EXPLORER */}
            <div className="pt-4 border-t border-[#141413]/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                  Presjek vanjskog zida · {totalWallThickMm} mm
                </span>
                {onOpenLayerExplorer ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenLayerExplorer('wall')}
                      className="px-2 py-0.5 rounded-[3px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[10px] font-medium flex items-center gap-1 cursor-pointer transition"
                      title="Otvori 3D eksplodirani presjek zida s točkom rosišta i cijenom slojeva (tipka K)"
                    >
                      <Layers className="w-3 h-3 text-[#D9825B]" />
                      3D Zid
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLayerExplorer('roof')}
                      className="px-2 py-0.5 rounded-[3px] border border-[#141413]/20 hover:border-[#B8502A] text-[#141413] text-[10px] font-medium cursor-pointer transition"
                      title="Otvori 3D eksplodirani presjek krova"
                    >
                      3D Krov
                    </button>
                  </div>
                ) : (
                  <span className="text-[10px] font-mono text-[#53524D]">
                    +20°C → {physics.wallLayers[physics.wallLayers.length - 1]?.tempEndC}°C
                  </span>
                )}
              </div>

              <div className="flex h-10 w-full rounded-[2px] overflow-hidden border border-[#141413]/20">
                {physics.wallLayers.map((layer, idx) => {
                  const pct = Math.max(4, (layer.thicknessMm / Math.max(1, totalWallThickMm)) * 100);
                  return (
                    <div
                      key={idx}
                      style={{ width: `${pct}%`, backgroundColor: layer.colorHex }}
                      className="h-full border-r border-[#141413]/25 last:border-r-0 flex items-center justify-center"
                      title={`${layer.name}: ${layer.thicknessMm} mm (λ=${layer.lambda}, T: ${layer.tempStartC}°C → ${layer.tempEndC}°C)`}
                    >
                      {pct >= 15 && (
                        <span className="text-[9px] font-mono font-semibold text-[#141413] bg-white/80 px-1 rounded-[2px]">
                          {layer.thicknessMm}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="divide-y divide-[#141413]/8">
                {physics.wallLayers.map((l, idx) => (
                  <div key={idx} className="flex items-center justify-between py-1.5 text-[11px] gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] border border-black/15 shrink-0"
                        style={{ backgroundColor: l.colorHex }}
                      />
                      <span className="truncate text-[#2A2927]">{l.name}</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-[#53524D] shrink-0">
                      {l.thicknessMm} mm · λ {l.lambda} · <strong className="text-[#141413]">{l.tempEndC}°C</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* GLASER CONDENSATION & ACOUSTICS */}
            <div className="pt-4 border-t border-[#141413]/10 space-y-4">
              <div
                className={`pl-3 py-1 border-l-2 ${
                  physics.condensationRisk === 'high'
                    ? 'border-[#B42318]'
                    : physics.condensationRisk === 'moderate'
                      ? 'border-[#9A5807]'
                      : 'border-[#1B6B40]'
                }`}
              >
                <div className="text-[11px] font-semibold text-[#141413]">
                  Paropropusnost &amp; kondenzacija (Glaser ISO 13788) —{' '}
                  <span
                    className={
                      physics.condensationRisk === 'high'
                        ? 'text-[#B42318]'
                        : physics.condensationRisk === 'moderate'
                          ? 'text-[#9A5807]'
                          : 'text-[#1B6B40]'
                    }
                  >
                    {physics.condensationRisk === 'none'
                      ? 'Sigurno'
                      : physics.condensationRisk === 'moderate'
                        ? 'Oprez'
                        : 'Kritično'}
                  </span>
                </div>
                <p className="text-[11px] text-[#53524D] mt-0.5 leading-relaxed">
                  {physics.condensationNote}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-3 pt-2 border-t border-[#141413]/8">
                <Datum
                  label="Zvučna izolacija fasade"
                  value={`R'_w ${physics.facadeRwDb} dB`}
                  sub={`Zid ${physics.wallRwDb} dB · Prozor ${physics.windowRwDb} dB`}
                />
                <Datum
                  label="Udarni zvuk & ljetni pomak"
                  value={`L'_n ${physics.impactSoundLnwDb} dB`}
                  sub={`Fazni pomak ${physics.phaseShiftHours} h · Staklo ${physics.glazingRatioPct}%`}
                />
              </div>
            </div>

            {/* SOLAR PV + BATTERY + EV WALLBOX STUDIO (ZADAR INSOLATION ROI) */}
            {onOpenSolarRoi && (
              <div className="pt-4 border-t border-[#141413]/10">
                <div className="p-3.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/12 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sun className="w-4 h-4 text-[#B8502A] shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-[#141413]">
                          Fotonaponska elektrana + Baterija + EV
                        </div>
                        <div className="text-[10.5px] text-[#53524D]">
                          Zadar insolacija ~{solarPreview.specificYieldKwhPerKwp} kWh/kWp · 0% PDV + FZOEU
                        </div>
                      </div>
                    </div>
                    {config.solarEv?.enabled && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1B6B40]/12 text-[#1B6B40] font-mono text-[10px] font-semibold shrink-0">
                        {solarPreview.spec.pvKwp.toFixed(1)} kWp
                      </span>
                    )}
                  </div>

                  {config.solarEv?.enabled && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#141413]/8 font-mono text-[10.5px]">
                      <div>
                        <div className="text-[9.5px] text-[#87857E] uppercase">Proizvodnja</div>
                        <div className="font-semibold text-[#141413]">
                          {solarPreview.annualProductionKwh.toLocaleString('hr-HR')} kWh
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] text-[#87857E] uppercase">Ušteda/god</div>
                        <div className="font-semibold text-[#1B6B40]">
                          {solarPreview.totalAnnualSavingsEur.toLocaleString('hr-HR')} €
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] text-[#87857E] uppercase">Povrat</div>
                        <div className="font-semibold text-[#B8502A]">
                          {solarPreview.paybackYears} god.
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onOpenSolarRoi}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center justify-between cursor-pointer transition"
                  >
                    <span>
                      {config.solarEv?.enabled
                        ? 'Uredi FNE, bateriju i EV punjač (V)'
                        : 'Dimenzioniraj Solar ROI Zadar (V)'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#D9825B]" />
                  </button>
                </div>
              </div>
            )}

            {/* Physics Issues if any */}
            {physicsIssues.length > 0 && (
              <div className="pt-4 border-t border-[#141413]/10 space-y-2.5">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                  Odstupanja fizike zgrade ({physicsIssues.length})
                </div>
                {physicsIssues.map((ch) => (
                  <CheckRow key={ch.id} check={ch} onJump={() => onJumpToPhase(ch.phase)} />
                ))}
              </div>
            )}
          </>
        )}

        {/* ================= TAB 3: TROŠKOVNIK (ZADAR & ZADARSKA ŽUPANIJA) ================= */}
        {activeTab === 'bom' && (
          <>
            {/* ZADAR COUNTY REGIONAL PRICING & ZONE CONTROLS */}
            <div className="pb-4 border-b border-[#141413]/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#B8502A] font-semibold">
                  Cjenik: Zadar &amp; Zadarska županija (2025./2026.)
                </span>
                {priceOverridesCount > 0 && (
                  <button
                    onClick={onResetUnitPrices}
                    className="text-[10.5px] font-medium text-[#B8502A] hover:underline cursor-pointer"
                  >
                    Vrati ZD prosjek ({priceOverridesCount})
                  </button>
                )}
              </div>

              <select
                aria-label="Zona komunalnog doprinosa Zadarska županija"
                value={zadarZone}
                onChange={(e) => onChangeZadarZone(e.target.value as ZadarZoneId)}
                className="w-full px-2.5 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[11.5px] text-[#141413] cursor-pointer"
              >
                {Object.values(ZADAR_ZONES).map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.municipalFeeEurM3} €/m³)
                  </option>
                ))}
              </select>

              <label className="flex items-center justify-between text-[11px] text-[#53524D] cursor-pointer">
                <span>Uključi projekt, doprinose ZD, HEP/Vodovod i nadzor</span>
                <input
                  type="checkbox"
                  checked={includePermits}
                  onChange={(e) => onToggleIncludePermits(e.target.checked)}
                  className="accent-[#141413]"
                />
              </label>

              {/* Custom Contractor Price List JSON Export / Import */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => exportCustomPriceListJson(bom, zadarZone, config.projectName)}
                  className="flex-1 py-1.5 px-2 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/12 text-[10.5px] font-medium text-[#141413] flex items-center justify-center gap-1 cursor-pointer transition"
                  title="Spremi trenutne jedinične cijene kao vlastiti JSON predložak cjenika"
                >
                  <Download className="w-3 h-3 text-[#53524D]" />
                  Izvezi cjenik (.JSON)
                </button>
                {onImportUnitPrices && (
                  <>
                    <input
                      ref={priceFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handlePriceListFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => priceFileInputRef.current?.click()}
                      className="flex-1 py-1.5 px-2 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/12 text-[10.5px] font-medium text-[#141413] flex items-center justify-center gap-1 cursor-pointer transition"
                      title="Učitaj prethodno spremljeni cjenik lokalnog izvođača (.JSON)"
                    >
                      <Upload className="w-3 h-3 text-[#B8502A]" />
                      Uvezi cjenik (.JSON)
                    </button>
                  </>
                )}
              </div>
              {priceImportStatus && (
                <div className="text-[10.5px] font-medium text-[#1B6B40] bg-[#1B6B40]/[0.07] px-2.5 py-1 rounded-[3px]">
                  {priceImportStatus}
                </div>
              )}
            </div>

            {/* LEVEL 1: MONUMENTAL TOTAL + ZADAR STAGE TIERS (ROH-BAU / VISOKI / KLJUČ U RUKE) */}
            <div className="pb-5 border-b border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                {includePermits
                  ? 'Sveukupno (Ključ u ruke s PDV + dozvole i priključci ZD)'
                  : 'Ključ u ruke (gradnja s PDV 25%)'}
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-semibold font-mono tracking-[-0.03em] text-[#141413]">
                  {bom.grandTotalEur.toLocaleString('hr-HR')} €
                </span>
                <span className="font-mono text-xs text-[#53524D]">
                  {bom.costPerM2GrossEur.toLocaleString('hr-HR')} €/m²
                </span>
              </div>
              <div className="mt-1 text-[10.5px] font-mono text-[#87857E]">
                Gradnja bez PDV {bom.subtotalMaterialAndWorkEur.toLocaleString('hr-HR')} € · PDV{' '}
                {bom.vat25Eur.toLocaleString('hr-HR')} €
                {includePermits &&
                  ` · Dozvole ZD ${bom.permitsAndUtilitiesEur.toLocaleString('hr-HR')} €`}
              </div>

              {/* Real Zadar Contracting Tiers */}
              <div className="grid grid-cols-3 gap-3 mt-4 pt-3.5 border-t border-[#141413]/8">
                <Datum
                  label="Roh-bau (bez PDV)"
                  value={`${bom.rohBauPerM2Eur} €/m²`}
                  sub={`${(bom.rohBauExclVatEur / 1000).toFixed(1)}k €`}
                />
                <Datum
                  label="Visoki roh-bau"
                  value={`${bom.highRohBauPerM2Eur} €/m²`}
                  sub={`${(bom.highRohBauExclVatEur / 1000).toFixed(1)}k €`}
                />
                <Datum
                  label="Ključ u ruke (PDV)"
                  value={`${bom.turnkeyPerM2GrossEur} €/m²`}
                  sub={`${(bom.turnkeyWithVatEur / 1000).toFixed(1)}k €`}
                />
              </div>

              {/* Clean Export Actions: PDF (with live 3D Studio Cover Render!) + CSV + JSON + CAD/3D */}
              <div className="space-y-2 mt-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const coverPng = onCaptureRenderPng?.(1.6) ?? null;
                      exportEngineeringPdfReport(config, structural, physics, bom, coverPng);
                    }}
                    className="flex-1 py-2 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Uključuje 3D Studio Render na naslovnici PDF elaborata"
                  >
                    <FileText className="w-3.5 h-3.5" /> PDF Elaborat (s 3D slikom)
                  </button>
                  <button
                    onClick={() => exportBomToCsv(bom, config.projectName)}
                    className="py-2 px-2.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413]/45 text-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    onClick={() => exportProjectToJson(config, structural, physics, bom)}
                    className="py-2 px-2.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413]/45 text-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                  >
                    <Download className="w-3.5 h-3.5" /> JSON
                  </button>
                </div>

                {/* Professional CAD, 3D Model & HD Studio Render Export Strip */}
                <div className="grid grid-cols-4 gap-1.5 text-[10.5px] font-mono">
                  <button
                    onClick={() => onExportGlb && void onExportGlb()}
                    className="py-1.5 px-2 rounded-[4px] bg-[#EFEDE8] hover:bg-[#E4E1D9] text-[#141413] font-medium flex items-center justify-center gap-1 cursor-pointer transition"
                    title="Izvezi 3D model u .GLB (Blender / ArchiCAD / SketchUp)"
                  >
                    <Box className="w-3 h-3 text-[#B8502A]" /> .GLB
                  </button>
                  <button
                    onClick={() => exportFloorplanToDxf(config)}
                    className="py-1.5 px-2 rounded-[4px] bg-[#EFEDE8] hover:bg-[#E4E1D9] text-[#141413] font-medium cursor-pointer transition"
                    title="Izvezi 2D CAD nacrt za AutoCAD / ArchiCAD (.DXF)"
                  >
                    CAD .DXF
                  </button>
                  <button
                    onClick={() => exportFloorplanToSvg(config)}
                    className="py-1.5 px-2 rounded-[4px] bg-[#EFEDE8] hover:bg-[#E4E1D9] text-[#141413] font-medium cursor-pointer transition"
                    title="Izvezi vektorski 2D nacrt (.SVG)"
                  >
                    2D .SVG
                  </button>
                  <button
                    onClick={() => {
                      const png = onCaptureRenderPng?.(2.0);
                      if (png) downloadDataUrlPng(png, config.projectName, 'studio-hd');
                    }}
                    className="py-1.5 px-2 rounded-[4px] bg-[#EFEDE8] hover:bg-[#E4E1D9] text-[#141413] font-medium flex items-center justify-center gap-1 cursor-pointer transition"
                    title="Spremi čisti HD PNG render bez sučelja"
                  >
                    <Camera className="w-3 h-3 text-[#53524D]" /> PNG
                  </button>
                </div>

                {/* Contractor Tender & Bid Comparison Strip */}
                <div className="grid grid-cols-[1fr_auto] gap-1.5 pt-1">
                  {onOpenTender && (
                    <button
                      type="button"
                      onClick={onOpenTender}
                      className="py-2 px-2.5 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                      title="Otvori Tender za izvođače i usporedbu 2–3 pristigle ponude"
                    >
                      <ClipboardList className="w-3.5 h-3.5 text-[#B8502A]" />
                      Tender &amp; Usporedba ponuda izvođača
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => exportBlankTenderCsv(bom, config, zadarZone)}
                    className="py-2 px-2.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/40 text-[#53524D] hover:text-[#141413] text-[10.5px] font-mono cursor-pointer transition"
                    title="Brzo preuzmi prazan troškovnik bez cijena (Excel CSV) za slanje izvođačima"
                  >
                    Prazan CSV
                  </button>
                </div>

                {onOpenZadarPermits && (
                  <button
                    type="button"
                    onClick={onOpenZadarPermits}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#B8502A]/[0.07] hover:bg-[#B8502A]/[0.14] border border-[#B8502A]/30 text-[#141413] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Detaljan kalkulator komunalnog doprinosa, HEP kW, vode, geodeta i projekta po općinama Zadarske županije"
                  >
                    <Landmark className="w-3.5 h-3.5 text-[#B8502A]" />
                    Kalkulator dozvola &amp; priključaka (Zadar i općine ZŽ)
                  </button>
                )}

                {onOpenEDozvolaRoadmap && (
                  <button
                    type="button"
                    onClick={onOpenEDozvolaRoadmap}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#D4522E] text-[#141413] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Interaktivni korak-po-korak eDozvola checklist s rokovima u tjednima za tvoju parcelu"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-[#D4522E]" />
                    eDozvola Roadmap · Lista dokumenata i rokova [J]
                  </button>
                )}

                {onOpenFinancing && (
                  <button
                    type="button"
                    onClick={onOpenFinancing}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#D4522E]/[0.09] hover:bg-[#D4522E]/[0.16] border border-[#D4522E]/35 text-[#141413] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Usporedba financiranja: Gotovina vs. Stambeni kredit vs. Projektni kredit (Cash-on-Cash ROI)"
                  >
                    <Banknote className="w-3.5 h-3.5 text-[#D4522E]" />
                    Financiranje: Gotovina vs. Stambeni vs. Projektni kredit
                  </button>
                )}

                {onOpenCostInflation && (
                  <button
                    type="button"
                    onClick={onOpenCostInflation}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-amber-500/[0.10] hover:bg-amber-500/[0.18] border border-amber-500/35 text-[#141413] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Cjenovni alarmi i indeks inflacije materijala (-10% do +25%) s točkom pucanja profita"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    Cjenovni alarmi &amp; Inflacija materijala (Break-Even)
                  </button>
                )}

                {onOpenBankDossier && (
                  <button
                    type="button"
                    onClick={onOpenBankDossier}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#1B6B40]/[0.08] hover:bg-[#1B6B40]/[0.15] border border-[#1B6B40]/30 text-[#14532d] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Generiraj 2-stranični PDF Dossier za stambeni ili projektni kredit (tipka B)"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#1B6B40]" />
                    Dossier za banku (2-stranični PDF za kredit)
                  </button>
                )}

                {onOpenTaxCalculator && (
                  <button
                    type="button"
                    onClick={onOpenTaxCalculator}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Usporedi neto novac koji ostaje investitoru u RH: d.o.o. u PDV-u vs. fizička osoba (tipka R)"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#D9825B]" />
                    Porezni kalkulator RH (d.o.o. vs. Fizička osoba)
                  </button>
                )}

                {onOpenCutAndFill && (
                  <button
                    type="button"
                    onClick={onOpenCutAndFill}
                    className="w-full py-2 px-2.5 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                    title="Cut & Fill kalkulator kubika iskopa u zadarskom kršu, nasipa i AB potpornih zidova (tipka X)"
                  >
                    <Mountain className="w-3.5 h-3.5 text-[#B8502A]" />
                    Cut &amp; Fill kalkulator (Iskop u kršu &amp; Potporni zidovi)
                  </button>
                )}
              </div>
            </div>

            {/* LEVEL 2: KEY MATERIAL QUANTITIES (Clean Typographic Matrix) */}
            <div className="grid grid-cols-3 gap-x-4 gap-y-3.5 pb-5 border-b border-[#141413]/10">
              <Datum label="Beton" value={`${bom.totalConcreteM3} m³`} />
              <Datum label="Čelik B500B" value={`${(bom.totalRebarKg / 1000).toFixed(2)} t`} />
              <Datum
                label="Blokovi"
                value={
                  bom.totalMasonryUnits > 0
                    ? `${bom.totalMasonryUnits.toLocaleString('hr-HR')} kom`
                    : 'AB zid'
                }
              />
              <Datum label="Izolacija" value={`${bom.totalInsulationM2} m²`} />
              <Datum label="Stolarija" value={`${bom.totalGlazingM2} m²`} />
              <Datum
                label="Bruto / Neto"
                value={`${Math.round(bom.grossAreaM2)} / ${Math.round(bom.netAreaM2)} m²`}
              />
            </div>

            {/* PHASE COST DISTRIBUTION */}
            <div className="space-y-2 pb-4 border-b border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                Raspodjela po fazama (bez PDV-a)
              </div>
              {bom.byPhase.map((bp) => (
                <div key={bp.phase} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#2A2927]">
                      <span className="font-mono text-[#87857E] mr-1.5">F{bp.phase}</span>
                      {bp.phaseName}
                    </span>
                    <span className="font-mono text-[#141413]">
                      {bp.totalEur.toLocaleString('hr-HR')} €{' '}
                      <span className="text-[#87857E]">({bp.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-[3px] bg-[#141413]/8 overflow-hidden">
                    <div className="h-full bg-[#141413]" style={{ width: `${bp.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            {/* LEVEL 3: ITEMIZED BOM LINES */}
            <div>
              <button
                type="button"
                onClick={() => setShowAllBomLines((v) => !v)}
                className="w-full flex items-center justify-between py-1.5 text-[10px] font-mono uppercase tracking-[0.1em] text-[#53524D] hover:text-[#141413] cursor-pointer"
              >
                <span>Detaljne stavke troškovnika ({bom.items.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showAllBomLines ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showAllBomLines && (
                <div className="divide-y divide-[#141413]/8 mt-1">
                  {bom.items.map((it) => {
                    const isEditing = editingCode === it.code;
                    return (
                      <div key={it.code} className="py-2 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-[#141413] leading-snug">
                            <span className="font-mono text-[10px] text-[#B8502A] mr-1.5">
                              {it.code}
                            </span>
                            {it.name}
                          </div>
                          <div className="text-[10.5px] text-[#6B6A64] mt-0.5 flex flex-wrap items-center gap-1">
                            <span className="truncate max-w-[165px]">{it.brand}</span>
                            <span>·</span>
                            <span className="font-mono">
                              {it.quantity} {it.unit} ×
                            </span>
                            {isEditing ? (
                              <input
                                type="number"
                                step="0.5"
                                autoFocus
                                value={editingVal}
                                onChange={(e) => setEditingVal(e.target.value)}
                                onBlur={() => {
                                  const num = Number(editingVal);
                                  if (!Number.isNaN(num) && num >= 0) {
                                    onUpdateUnitPrice(it.code, num);
                                  }
                                  setEditingCode(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const num = Number(editingVal);
                                    if (!Number.isNaN(num) && num >= 0) {
                                      onUpdateUnitPrice(it.code, num);
                                    }
                                    setEditingCode(null);
                                  } else if (e.key === 'Escape') {
                                    setEditingCode(null);
                                  }
                                }}
                                className="w-16 px-1 py-0.5 font-mono text-[10.5px] bg-white border border-[#141413] rounded-[2px] text-[#141413]"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCode(it.code);
                                  setEditingVal(String(it.unitPriceEur));
                                }}
                                title="Klikni za upis vlastite jedinične cijene iz ponude"
                                className={`font-mono underline decoration-dotted cursor-pointer hover:text-[#141413] ${
                                  it.isCustomPrice ? 'text-[#B8502A] font-semibold' : ''
                                }`}
                              >
                                {it.unitPriceEur.toLocaleString('hr-HR', {
                                  maximumFractionDigits: 2,
                                })}{' '}
                                €
                              </button>
                            )}
                            {it.vatExempt && (
                              <span className="text-[9.5px] font-mono text-[#87857E]">(bez PDV)</span>
                            )}
                          </div>
                        </div>
                        <div className="font-mono text-[11.5px] font-semibold text-[#141413] shrink-0">
                          {it.totalEur.toLocaleString('hr-HR')} €
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* ================= TAB 4: INVESTITORSKI ELABORAT (ROI & PRODAJA €/m²) ================= */}
        {activeTab === 'investor' && (
          <>
            {/* HERO FINANCIAL VERDICT */}
            <div className="pb-5 border-b border-[#141413]/10 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] flex items-center gap-1.5">
                    <TrendingUp className="w-3 h-3 text-[#B8502A]" />
                    Investitorski elaborat · {ZADAR_ZONES[zadarZone].name.split('(')[0].trim()}
                  </div>
                  <div
                    className={`mt-1 text-2xl font-mono font-semibold tracking-tight ${
                      investorReport.grossProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                    }`}
                  >
                    {investorReport.grossProfitEur >= 0 ? '+' : ''}
                    {investorReport.grossProfitEur.toLocaleString('hr-HR')} €
                  </div>
                  <div className="text-[11px] text-[#53524D] mt-0.5">
                    Bruto dobit projekta · Neto (nakon poreza):{' '}
                    <strong className="font-mono text-[#141413]">
                      {investorReport.netProfitEur.toLocaleString('hr-HR')} €
                    </strong>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-mono text-lg font-semibold ${
                      investorReport.roiPct >= 18
                        ? 'text-[#1B6B40]'
                        : investorReport.roiPct >= 8
                          ? 'text-[#9A5807]'
                          : 'text-[#B42318]'
                    }`}
                  >
                    ROI {investorReport.roiPct}%
                  </div>
                  <div className="text-[10.5px] font-mono text-[#53524D]">
                    Marža {investorReport.profitMarginPct}%
                  </div>
                </div>
              </div>

              {/* Selling Price vs Cost per NKP m² Comparison Bar */}
              <div className="p-3 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#53524D]">Trošak investicije / m² NKP</span>
                  <span className="font-mono font-semibold text-[#141413]">
                    {investorReport.costPerSaleableM2Eur.toLocaleString('hr-HR')} €/m²
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#53524D]">Prosječna prodajna cijena / m² NKP</span>
                  <span className="font-mono font-semibold text-[#B8502A]">
                    {investorReport.avgSalePricePerM2Eur.toLocaleString('hr-HR')} €/m²
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#141413]/10 overflow-hidden flex">
                  <div
                    className="h-full bg-[#141413]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (investorReport.costPerSaleableM2Eur /
                            Math.max(1, investorReport.avgSalePricePerM2Eur)) *
                            100,
                        ),
                      )}%`,
                    }}
                  />
                  <div className="h-full bg-[#1B6B40] flex-1" />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7972]">
                  <span>
                    Točka pokrića (break-even):{' '}
                    <strong className="text-[#141413]">
                      {investorReport.breakEvenPriceEurM2.toLocaleString('hr-HR')} €/m²
                    </strong>
                  </span>
                  <span>
                    NKP {investorReport.totalSaleableNkpM2} m² ({investorReport.efficiencyRatioPct}%)
                  </span>
                </div>
              </div>

                {/* Action buttons: Smart Optimizer + Gantt & Cash-Flow Studio + Complex + PDF Investor Feasibility */}
              <div className="space-y-2">
                {onOpenParcelAdvisor && (
                  <button
                    type="button"
                    onClick={onOpenParcelAdvisor}
                    className="w-full py-2.5 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-semibold flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#D9825B]" />
                      Elaborat čestice + 3 gotove 3D varijante
                    </span>
                    <span className="font-mono text-[10px] text-[#D9825B]">I</span>
                  </button>
                )}

                {onOpenTaxCalculator && (
                  <button
                    type="button"
                    onClick={onOpenTaxCalculator}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#1B6B40]/[0.08] hover:bg-[#1B6B40]/[0.15] border border-[#1B6B40]/30 text-[#14532d] text-xs font-semibold flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Calculator className="w-3.5 h-3.5 text-[#1B6B40]" />
                      Porezni kalkulator RH (d.o.o. vs. Fizička osoba)
                    </span>
                    <span className="font-mono text-[10px] text-[#1B6B40]">R</span>
                  </button>
                )}

                {onOpenSubdivision && (
                  <button
                    type="button"
                    onClick={onOpenSubdivision}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-[#B8502A]" />
                      Parcelacija &amp; Okrupnjavanje (3 vile vs. 1 zgrada)
                    </span>
                    <span className="font-mono text-[10px] text-[#7A7972]">U</span>
                  </button>
                )}

                {onOpenOptimizer && (
                  <button
                    type="button"
                    onClick={onOpenOptimizer}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#B8502A]/[0.09] hover:bg-[#B8502A]/[0.15] border border-[#B8502A]/35 text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#B8502A]" />
                      Pametni optimizator (-15% / ROI &gt; 22%)
                    </span>
                    <span className="font-mono text-[10px] text-[#B8502A]">O</span>
                  </button>
                )}

                {onOpenFinancing && (
                  <button
                    type="button"
                    onClick={onOpenFinancing}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#D4522E]/[0.10] hover:bg-[#D4522E]/[0.18] border border-[#D4522E]/40 text-[#141413] text-xs font-semibold flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Banknote className="w-3.5 h-3.5 text-[#D4522E]" />
                      Gotovina vs. Stambeni vs. Projektni kredit (ROI)
                    </span>
                    <span className="font-mono text-[10px] text-[#D4522E]">H</span>
                  </button>
                )}

                {onOpenCashflow && (
                  <button
                    type="button"
                    onClick={onOpenCashflow}
                    className="w-full p-2.5 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-left transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                        <Calendar className="w-3.5 h-3.5 text-[#B8502A]" />
                        Gantogram &amp; Mjesečni Cash-Flow
                      </span>
                      <span className="font-mono text-[10px] text-[#7A7972]">G</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-mono">
                      <span className="text-[#53524D]">
                        Trajanje: <strong className="text-[#141413]">{cashflowPreview.totalMonths} mj.</strong>
                      </span>
                      <span className="text-[#B42318] font-semibold">
                        Vrh: -{Math.round(cashflowPreview.peakCapitalRequiredEur / 1000)} k€ (Mj.{cashflowPreview.peakCapitalMonthIndex})
                      </span>
                    </div>
                  </button>
                )}

                {onOpenLandScanner && (
                  <button
                    type="button"
                    onClick={onOpenLandScanner}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#D4522E]/[0.11] hover:bg-[#D4522E]/[0.18] border border-[#D4522E]/40 text-[#141413] text-xs font-semibold flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Radar className="w-3.5 h-3.5 text-[#D4522E]" />
                      Zadar / HR Land Scanner (Lovac na parcele)
                    </span>
                    <span className="font-mono text-[10px] text-[#D4522E]">Z</span>
                  </button>
                )}

                {onOpenLandScout && (
                  <button
                    type="button"
                    onClick={onOpenLandScout}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-[#B8502A]" />
                      Land Scout: Usporedi 3 parcele (Diklo/Bili Brig/Sukošan)
                    </span>
                    <span className="font-mono text-[10px] text-[#7A7972]">L</span>
                  </button>
                )}

                {onOpenComplex && (
                  <button
                    type="button"
                    onClick={onOpenComplex}
                    className="w-full py-2 px-3 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/15 hover:border-[#B8502A] text-[#141413] text-xs font-medium flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#B8502A]" />
                      {(config.complexBuildings?.length ?? 0) > 0
                        ? `Masterplan naselja (${1 + (config.complexBuildings?.length ?? 0)} objekta · H/2 & ROI)`
                        : 'Dodaj 2–4 vile / zgrade na istu parcelu'}
                    </span>
                    <span className="font-mono text-[10px] text-[#7A7972]">N</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const renderImg = onCaptureRenderPng ? onCaptureRenderPng(1.6) : null;
                    exportInvestorFeasibilityPdf(config, bom, investorReport, zadarZone, renderImg);
                  }}
                  className="w-full py-2.5 px-3 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
                  Preuzmi Investitorski elaborat (PDF + Etažni cjenik)
                </button>
              </div>
            </div>

            {/* MULTI-UNIT QUICK ACTIVATION BANNER IF STILL SINGLE HOUSE */}
            {!muConfig.enabled && (
              <div className="p-3 rounded-[4px] bg-[#B8502A]/[0.07] border border-[#B8502A]/25 flex items-center justify-between gap-2">
                <div className="text-[11px] text-[#141413]">
                  <strong className="block">Trenutno gledate izračun za 1 objekt.</strong>
                  <span className="text-[#53524D]">
                    Uključite višestambeni mod za stanove po etažama, lift i garažu.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => patchMultiUnit({ enabled: true })}
                  className="px-2.5 py-1.5 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4120] text-[#FCFBF8] text-[10.5px] font-medium shrink-0 cursor-pointer transition"
                >
                  Uključi stanove
                </button>
              </div>
            )}

            {/* ZADAR MARKET INPUT PARAMETERS */}
            <div className="space-y-3 pb-5 border-b border-[#141413]/10">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#87857E]">
                  Tržišne pretpostavke (Zadar 2025./2026.)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    patchMultiUnit({
                      targetSalePriceEurM2: ZADAR_SALE_PRICE_BENCHMARKS[zadarZone].avgEurM2,
                    })
                  }
                  className="text-[10px] font-mono text-[#B8502A] hover:underline cursor-pointer"
                >
                  ZD prosjek ({ZADAR_SALE_PRICE_BENCHMARKS[zadarZone].avgEurM2} €/m²)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">
                    Prodajna cijena (€/m² NKP)
                  </label>
                  <input
                    type="number"
                    min={1500}
                    max={9000}
                    step={50}
                    value={muConfig.targetSalePriceEurM2}
                    onChange={(e) =>
                      patchMultiUnit({ targetSalePriceEurM2: Math.max(1000, Number(e.target.value) || 0) })
                    }
                    className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold focus:outline-none focus:border-[#B8502A]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">
                    Kupnja zemljišta (€)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000000}
                    step={10000}
                    value={muConfig.landCostEur}
                    onChange={(e) =>
                      patchMultiUnit({ landCostEur: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold focus:outline-none focus:border-[#B8502A]"
                  />
                </div>
                {muConfig.enabled && (
                  <>
                    <div>
                      <label className="block text-[10.5px] text-[#53524D] mb-1">
                        Garažno mjesto GPM (€)
                      </label>
                      <input
                        type="number"
                        min={5000}
                        max={60000}
                        step={1000}
                        value={muConfig.garageSpotPriceEur}
                        onChange={(e) =>
                          patchMultiUnit({ garageSpotPriceEur: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#53524D] mb-1">
                        Vanjsko mjesto VPM (€)
                      </label>
                      <input
                        type="number"
                        min={2000}
                        max={30000}
                        step={1000}
                        value={muConfig.outdoorSpotPriceEur}
                        onChange={(e) =>
                          patchMultiUnit({ outdoorSpotPriceEur: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">
                    Financiranje &amp; rezerva (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    step={0.5}
                    value={muConfig.financingAndContingencyPct}
                    onChange={(e) =>
                      patchMultiUnit({
                        financingAndContingencyPct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">
                    Marketing &amp; agencija (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={muConfig.marketingFeePct}
                    onChange={(e) =>
                      patchMultiUnit({ marketingFeePct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                  />
                </div>
              </div>
            </div>

            {/* P&L SUMMARY TABLE */}
            <div className="space-y-2 pb-5 border-b border-[#141413]/10">
              <h3 className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#87857E]">
                Rekapitulacija troškova i prihoda
              </h3>
              <div className="divide-y divide-[#141413]/8 text-[11.5px]">
                <div className="py-1.5 flex justify-between">
                  <span className="text-[#53524D]">Zemljište</span>
                  <span className="font-mono">{investorReport.landCostEur.toLocaleString('hr-HR')} €</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[#53524D]">Gradnja s PDV + dozvole ZD</span>
                  <span className="font-mono">
                    {investorReport.constructionAndPermitsEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[#53524D]">Financiranje &amp; rezerva</span>
                  <span className="font-mono">
                    {investorReport.financingAndContingencyEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[#53524D]">Marketing &amp; prodaja</span>
                  <span className="font-mono">
                    {investorReport.marketingAndSalesEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="py-2 flex justify-between font-semibold text-[#141413]">
                  <span>UKUPNA INVESTICIJA</span>
                  <span className="font-mono">
                    {investorReport.totalInvestmentEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                <div className="py-1.5 flex justify-between text-[#1B6B40]">
                  <span>Prodaja stanova ({investorReport.totalUnits} kom)</span>
                  <span className="font-mono font-medium">
                    +{investorReport.apartmentsRevenueEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
                {investorReport.parkingRevenueEur > 0 && (
                  <div className="py-1.5 flex justify-between text-[#1B6B40]">
                    <span>Prodaja parkinga ({investorReport.actualParkingSpaces} PM)</span>
                    <span className="font-mono font-medium">
                      +{investorReport.parkingRevenueEur.toLocaleString('hr-HR')} €
                    </span>
                  </div>
                )}
                <div className="py-2 flex justify-between font-semibold text-[#141413]">
                  <span>UKUPNI PRIHOD</span>
                  <span className="font-mono">
                    {investorReport.totalRevenueEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
              </div>
            </div>

            {/* UNIT-BY-UNIT APARTMENT SCHEDULE (ETAŽNI POPIS STANOVA + HR / EN / DE BROCHURE) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllUnits((v) => !v)}
                  className="flex items-center gap-1.5 text-left cursor-pointer"
                >
                  <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#87857E] flex items-center gap-1.5">
                    <Building2 className="w-3 h-3 text-[#B8502A]" />
                    Etažni popis stanova ({investorReport.units.length})
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#87857E] transition-transform ${
                      showAllUnits ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* HR / EN / DE Sales Brochure Language Switcher */}
                <div
                  className="flex items-center p-0.5 rounded-[3px] bg-[#EFEDE8] text-[9.5px] font-mono"
                  title="Jezik PDF prodajnog prospekta stana (HR / EN / DE)"
                >
                  {(['hr', 'en', 'de'] as BrochureLang[]).map((lng) => (
                    <button
                      key={lng}
                      type="button"
                      onClick={() => setBrochureLang(lng)}
                      className={`px-1.5 py-0.5 rounded-[2px] uppercase cursor-pointer transition ${
                        brochureLang === lng
                          ? 'bg-[#141413] text-[#FCFBF8] font-semibold'
                          : 'text-[#53524D] hover:text-[#141413]'
                      }`}
                    >
                      {lng}
                    </button>
                  ))}
                </div>
              </div>

              {showAllUnits && (
                <div className="divide-y divide-[#141413]/8 border-t border-[#141413]/8">
                  {investorReport.units.map((u) => (
                    <div key={u.code} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11.5px] font-semibold text-[#141413] flex items-center gap-1.5">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#EFEDE8] text-[#B8502A]">
                            {u.code}
                          </span>
                          <span className="truncate">{u.typology}</span>
                        </div>
                        <div className="text-[10.5px] text-[#6B6A64] mt-0.5">
                          {u.floorLabel} · Neto {u.interiorNetM2} m² + ter. {u.balconyOrTerraceNkpM2} m² ·{' '}
                          <span className="font-mono">{u.totalNkpM2} m² NKP</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-[11.5px] font-semibold text-[#141413]">
                          {u.unitPriceEur.toLocaleString('hr-HR')} €
                        </div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] text-[#7A7972]">
                            {u.pricePerM2Eur.toLocaleString('hr-HR')} €/m²
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const renderImg = onCaptureRenderPng ? onCaptureRenderPng(1.6) : null;
                              exportApartmentBrochurePdf(
                                u,
                                config,
                                physics,
                                zadarZone,
                                renderImg,
                                brochureLang,
                              );
                            }}
                            title={`Generiraj prodajni prospekt (${brochureLang.toUpperCase()} PDF) za ${u.code}`}
                            className="px-1.5 py-0.5 rounded-[3px] bg-[#141413] hover:bg-[#B8502A] text-[#FCFBF8] text-[9.5px] font-medium cursor-pointer transition"
                          >
                            Prospekt {brochureLang.toUpperCase()}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ---------- Editorial Data Primitives ---------- */

const Datum: React.FC<{
  label: string;
  value: string;
  sub?: string;
  danger?: boolean;
}> = ({ label, value, sub, danger }) => (
  <div>
    <div className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">{label}</div>
    <div
      className={`font-mono text-[13px] font-semibold mt-0.5 ${
        danger ? 'text-[#B42318]' : 'text-[#141413]'
      }`}
    >
      {value}
    </div>
    {sub && <div className="text-[10.5px] text-[#6B6A64] mt-0.5 leading-snug">{sub}</div>}
  </div>
);

const UValueTrack: React.FC<{ label: string; value: number; limit: number }> = ({
  label,
  value,
  limit,
}) => {
  const pass = value <= limit;
  const maxRef = limit * 1.45;
  const pct = Math.min(100, (value / maxRef) * 100);
  const limitPct = Math.min(95, (limit / maxRef) * 100);

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px]">
        <span className="text-[#2A2927]">{label}</span>
        <span className={`font-mono font-semibold ${pass ? 'text-[#1B6B40]' : 'text-[#B42318]'}`}>
          {value.toFixed(2)}{' '}
          <span className="text-[#87857E] font-normal">/ ≤ {limit.toFixed(2)}</span>
        </span>
      </div>
      <div className="relative h-[4px] bg-[#141413]/10">
        <div
          className={`h-full transition-all duration-300 ${pass ? 'bg-[#141413]' : 'bg-[#B42318]'}`}
          style={{ width: `${pct}%` }}
        />
        <div
          className="absolute -top-1 -bottom-1 w-[1.5px] bg-[#B8502A]"
          style={{ left: `${limitPct}%` }}
          title={`nZEB granica: ${limit}`}
        />
      </div>
    </div>
  );
};

const CheckRow: React.FC<{
  check: EngineeringCheck;
  compact?: boolean;
  onJump: () => void;
}> = ({ check, compact, onJump }) => {
  const accentBorder =
    check.status === 'error'
      ? 'border-l-[#B42318]'
      : check.status === 'warning'
        ? 'border-l-[#9A5807]'
        : 'border-l-[#1B6B40]';

  return (
    <div
      onClick={onJump}
      className={`group cursor-pointer transition ${
        compact
          ? 'py-2.5 flex items-start justify-between gap-2 hover:bg-[#EFEDE8]/50 px-1'
          : `pl-3 pr-2 py-2 border-l-2 ${accentBorder} bg-[#EFEDE8]/45 hover:bg-[#EFEDE8]/85`
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="font-semibold text-[12px] text-[#141413] leading-snug flex items-center gap-1">
            <span>{check.title}</span>
            <ArrowUpRight className="w-3 h-3 text-[#87857E] opacity-0 group-hover:opacity-100 transition shrink-0" />
          </div>
          {check.utilizationPct !== undefined && (
            <span
              className={`font-mono text-[10.5px] font-semibold shrink-0 ${
                check.utilizationPct > 100
                  ? 'text-[#B42318]'
                  : check.utilizationPct > 84
                    ? 'text-[#9A5807]'
                    : 'text-[#1B6B40]'
              }`}
            >
              {check.utilizationPct}%
            </span>
          )}
        </div>
        <div className="text-[10px] font-mono text-[#87857E] mt-0.5">
          {check.codeRef} · Faza {check.phase} · {check.actualValue}
        </div>
        {!compact && (
          <>
            <p className="text-[11px] text-[#53524D] mt-1 leading-relaxed">{check.explanation}</p>
            {check.recommendation && (
              <p className="text-[11px] font-medium text-[#141413] mt-1">
                → {check.recommendation}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};
