import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  FACADE_INSULATIONS,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  ROOF_INSULATIONS,
  WINDOW_PROFILES,
} from '../data/materials';
import {
  COMPARISON_SCENARIOS,
  compareVariants,
} from '../engine/compare';
import type {
  BuildingConfig,
  FacadeInsulationId,
  GlazingId,
  HvacSystemId,
  MasonryId,
  RoofInsulationId,
  WindowProfileId,
} from '../types/building';
import type { SavedProject } from '../utils/projectStorage';

interface CompareVariantsModalProps {
  currentConfig: BuildingConfig;
  initialVariantB?: { label: string; config: BuildingConfig } | null;
  savedProjects: SavedProject[];
  onApplyToScene: (config: BuildingConfig) => void;
  onSaveVariant: (name: string, config: BuildingConfig) => void;
  onClose: () => void;
}

export const CompareVariantsModal: React.FC<CompareVariantsModalProps> = ({
  currentConfig,
  initialVariantB,
  savedProjects,
  onApplyToScene,
  onSaveVariant,
  onClose,
}) => {
  const [labelA, setLabelA] = useState<string>(
    `A: ${currentConfig.projectName || 'Trenutačni 3D projekt'}`,
  );
  const [configA, setConfigA] = useState<BuildingConfig>(() =>
    structuredClone(currentConfig),
  );

  // Default Variant B: if user clicked "A/B" on a saved project, use that;
  // otherwise initialize a clean Ytong 400 vs current building comparison so deltas are immediately meaningful!
  const [labelB, setLabelB] = useState<string>(() => {
    if (initialVariantB) return `B: ${initialVariantB.label}`;
    return 'B: Ytong 400 monolit + Schüco ALU';
  });
  const [configB, setConfigB] = useState<BuildingConfig>(() => {
    if (initialVariantB) return structuredClone(initialVariantB.config);
    return {
      ...structuredClone(currentConfig),
      masonry: currentConfig.masonry === 'ytong_400' ? 'porotherm_25_profi' : 'ytong_400',
      mortar: 'dryfix_thin',
      facadeInsulation: currentConfig.masonry === 'ytong_400' ? 'rockwool_frontrock' : 'none',
      facadeInsulationThicknessMm: currentConfig.masonry === 'ytong_400' ? 160 : 0,
      windowProfile: currentConfig.windowProfile === 'schuco_aws75' ? 'rehau_synego' : 'schuco_aws75',
    };
  });

  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const report = useMemo(
    () => compareVariants(configA, labelA, configB, labelB),
    [configA, labelA, configB, labelB],
  );

  const applyScenario = (scenarioId: string) => {
    const sc = COMPARISON_SCENARIOS.find((s) => s.id === scenarioId);
    if (!sc) return;
    const pair = sc.buildPair(currentConfig);
    setLabelA(pair.labelA);
    setConfigA(pair.configA);
    setLabelB(pair.labelB);
    setConfigB(pair.configB);
    setActiveScenarioId(scenarioId);
  };

  const handleSwap = () => {
    const tmpC = configA;
    const tmpL = labelA;
    setConfigA(configB);
    setLabelA(labelB);
    setConfigB(tmpC);
    setLabelB(tmpL);
    setActiveScenarioId(null);
  };

  const handleResetToCurrent = () => {
    setLabelA(`A: ${currentConfig.projectName}`);
    setConfigA(structuredClone(currentConfig));
    setLabelB('B: Kopija za izmjene');
    setConfigB(structuredClone(currentConfig));
    setActiveScenarioId(null);
  };

  const handleLoadSource = (side: 'A' | 'B', sourceValue: string) => {
    setActiveScenarioId(null);
    if (sourceValue === '__current__') {
      if (side === 'A') {
        setLabelA(`A: ${currentConfig.projectName}`);
        setConfigA(structuredClone(currentConfig));
      } else {
        setLabelB(`B: ${currentConfig.projectName}`);
        setConfigB(structuredClone(currentConfig));
      }
      return;
    }
    const found = savedProjects.find((p) => p.id === sourceValue);
    if (!found) return;
    if (side === 'A') {
      setLabelA(`A: ${found.name}`);
      setConfigA(structuredClone(found.config));
    } else {
      setLabelB(`B: ${found.name}`);
      setConfigB(structuredClone(found.config));
    }
  };

  const updateSide = (side: 'A' | 'B', patch: Partial<BuildingConfig>) => {
    setActiveScenarioId(null);
    if (side === 'A') {
      setConfigA((prev) => applySafePatch(prev, patch));
    } else {
      setConfigB((prev) => applySafePatch(prev, patch));
    }
  };

  const handleSaveSide = (label: string, cfg: BuildingConfig) => {
    const cleanName = label.replace(/^[AB]:\s*/, '').trim() || 'Varijanta';
    onSaveVariant(cleanName, cfg);
    setSavedToast(`Spremljeno u projekte: "${cleanName}"`);
    setTimeout(() => setSavedToast(null), 2600);
  };

  const fmtSignedEur = (v: number) =>
    `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('hr-HR')} €`;

  const fmtSignedNum = (v: number, unit: string, digits = 1) =>
    `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)} ${unit}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 backdrop-blur-xs p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[93vh] flex flex-col rounded-[6px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl overflow-hidden"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[#141413]/10">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
              Inženjerska komparativna analiza · Investicija, fizika &amp; ROI
            </div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413] mt-0.5">
              Usporedba varijanti — Varijanta A vs Varijanta B
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="hidden md:inline text-xs font-medium text-[#1B6B40] mr-2">
                {savedToast}
              </span>
            )}
            <button
              onClick={handleSwap}
              className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/45 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
              title="Zamijeni Varijantu A i Varijantu B"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Zamijeni A ↔ B</span>
            </button>
            <button
              onClick={handleResetToCurrent}
              className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/45 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
              title="Kreni od trenutačnog 3D modela na obje strane"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              onClick={onClose}
              title="Zatvori (Esc)"
              className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ONE-CLICK CROATIAN ENGINEERING SCENARIOS */}
        <div className="px-6 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E] mr-1 shrink-0">
            Brzi scenariji:
          </span>
          {COMPARISON_SCENARIOS.map((sc) => {
            const active = activeScenarioId === sc.id;
            return (
              <button
                key={sc.id}
                onClick={() => applyScenario(sc.id)}
                title={sc.subtitle}
                className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium whitespace-nowrap transition cursor-pointer border ${
                  active
                    ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                    : 'bg-white text-[#2A2927] border-[#141413]/12 hover:border-[#141413]/40'
                }`}
              >
                {sc.title}
              </button>
            );
          })}
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* LEVEL 1: EXECUTIVE ROI & DELTA VERDICT STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-5 border-b border-[#141413]/10">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                Razlika investicije (B − A)
              </div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tracking-[-0.02em] ${
                  report.deltaInvestmentEur < 0
                    ? 'text-[#1B6B40]'
                    : report.deltaInvestmentEur > 0
                      ? 'text-[#B8502A]'
                      : 'text-[#141413]'
                }`}
              >
                {fmtSignedEur(report.deltaInvestmentEur)}
              </div>
              <div className="text-[11px] font-mono text-[#6B6A64] mt-0.5">
                {fmtSignedEur(report.deltaCostPerM2Eur)}/m² bruto (s PDV)
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                Godišnji račun grijanja
              </div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tracking-[-0.02em] ${
                  report.deltaAnnualHeatingEur < 0
                    ? 'text-[#1B6B40]'
                    : report.deltaAnnualHeatingEur > 0
                      ? 'text-[#B42318]'
                      : 'text-[#141413]'
                }`}
              >
                {fmtSignedEur(report.deltaAnnualHeatingEur)}/god
              </div>
              <div className="text-[11px] font-mono text-[#6B6A64] mt-0.5">
                25-god TCO: {fmtSignedEur(report.deltaTco25YearsEur)}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                Rok povrata investicije (ROI)
              </div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tracking-[-0.02em] ${
                  report.paybackStatus === 'immediate_win' ||
                  (report.paybackStatus === 'payback_calculated' &&
                    (report.paybackYears ?? 99) <= 15)
                    ? 'text-[#1B6B40]'
                    : report.paybackStatus === 'no_payback'
                      ? 'text-[#B42318]'
                      : 'text-[#141413]'
                }`}
              >
                {report.paybackHeadline}
              </div>
              <div className="text-[11px] text-[#53524D] mt-0.5 leading-snug">
                {report.paybackDetail}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                Zvučna izolacija &amp; Energija
              </div>
              <div
                className={`mt-1 text-xl font-semibold font-mono tracking-[-0.02em] ${
                  report.deltaFacadeRwDb > 0.2
                    ? 'text-[#1B6B40]'
                    : report.deltaFacadeRwDb < -0.2
                      ? 'text-[#B42318]'
                      : 'text-[#141413]'
                }`}
              >
                {fmtSignedNum(report.deltaFacadeRwDb, 'dB')}
              </div>
              <div className="text-[11px] font-mono text-[#6B6A64] mt-0.5">
                Razred {report.a.physics.energyClass} → {report.b.physics.energyClass} · ΔU_zid{' '}
                {fmtSignedNum(report.deltaUWall, '', 2)}
              </div>
            </div>
          </div>

          {/* SIDE-BY-SIDE INTERACTIVE CONFIGURATORS FOR VARIANT A & VARIANT B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-5 border-b border-[#141413]/10">
            <VariantColumnEditor
              side="A"
              label={labelA}
              config={configA}
              savedProjects={savedProjects}
              onChangeLabel={setLabelA}
              onLoadSource={(src) => handleLoadSource('A', src)}
              onPatch={(p) => updateSide('A', p)}
              onApplyToScene={() => {
                onApplyToScene({ ...structuredClone(configA), projectName: labelA.replace(/^A:\s*/, '') });
                onClose();
              }}
              onSave={() => handleSaveSide(labelA, configA)}
            />

            <VariantColumnEditor
              side="B"
              label={labelB}
              config={configB}
              savedProjects={savedProjects}
              onChangeLabel={setLabelB}
              onLoadSource={(src) => handleLoadSource('B', src)}
              onPatch={(p) => updateSide('B', p)}
              onApplyToScene={() => {
                onApplyToScene({ ...structuredClone(configB), projectName: labelB.replace(/^B:\s*/, '') });
                onClose();
              }}
              onSave={() => handleSaveSide(labelB, configB)}
            />
          </div>

          {/* DETAILED SWISS ENGINEERING COMPARISON TABLE */}
          <div className="space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
              Detaljna tehnička i financijska usporedba
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#141413]/20 text-[10px] font-mono uppercase tracking-[0.08em] text-[#87857E]">
                    <th className="text-left py-2 pr-3 font-medium">Parametar</th>
                    <th className="text-right py-2 px-3 font-medium text-[#141413]">Varijanta A</th>
                    <th className="text-right py-2 px-3 font-medium text-[#B8502A]">Varijanta B</th>
                    <th className="text-right py-2 pl-3 font-medium">Razlika (B − A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141413]/8 font-mono">
                  <CompareRow
                    label="Ukupna cijena gradnje (s PDV 25%)"
                    valA={`${report.a.bom.grandTotalEur.toLocaleString('hr-HR')} €`}
                    valB={`${report.b.bom.grandTotalEur.toLocaleString('hr-HR')} €`}
                    delta={fmtSignedEur(report.deltaInvestmentEur)}
                    deltaTone={
                      report.deltaInvestmentEur < 0
                        ? 'good'
                        : report.deltaInvestmentEur > 0
                          ? 'bad'
                          : 'neutral'
                    }
                    bold
                  />
                  <CompareRow
                    label="Cijena po m² bruto"
                    valA={`${report.a.bom.costPerM2GrossEur.toLocaleString('hr-HR')} €/m²`}
                    valB={`${report.b.bom.costPerM2GrossEur.toLocaleString('hr-HR')} €/m²`}
                    delta={`${fmtSignedEur(report.deltaCostPerM2Eur)}/m²`}
                    deltaTone={
                      report.deltaCostPerM2Eur < 0
                        ? 'good'
                        : report.deltaCostPerM2Eur > 0
                          ? 'bad'
                          : 'neutral'
                    }
                  />
                  <CompareRow
                    label="Godišnji trošak grijanja"
                    valA={`${report.a.physics.annualHeatingCostEur.toLocaleString('hr-HR')} €/god`}
                    valB={`${report.b.physics.annualHeatingCostEur.toLocaleString('hr-HR')} €/god`}
                    delta={`${fmtSignedEur(report.deltaAnnualHeatingEur)}/god`}
                    deltaTone={
                      report.deltaAnnualHeatingEur < 0
                        ? 'good'
                        : report.deltaAnnualHeatingEur > 0
                          ? 'bad'
                          : 'neutral'
                    }
                  />
                  <CompareRow
                    label="25-godišnji ukupni trošak (Gradnja + Grijanje)"
                    valA={`${report.a.tco25YearsEur.toLocaleString('hr-HR')} €`}
                    valB={`${report.b.tco25YearsEur.toLocaleString('hr-HR')} €`}
                    delta={fmtSignedEur(report.deltaTco25YearsEur)}
                    deltaTone={
                      report.deltaTco25YearsEur < 0
                        ? 'good'
                        : report.deltaTco25YearsEur > 0
                          ? 'bad'
                          : 'neutral'
                    }
                    bold
                  />
                  <CompareRow
                    label="Energetski razred & nZEB (HR)"
                    valA={`${report.a.physics.energyClass} (${report.a.physics.nzebPass ? 'nZEB OK' : 'NE'})`}
                    valB={`${report.b.physics.energyClass} (${report.b.physics.nzebPass ? 'nZEB OK' : 'NE'})`}
                    delta={
                      report.b.physics.nzebPass && !report.a.physics.nzebPass
                        ? 'B zadovoljava'
                        : !report.b.physics.nzebPass && report.a.physics.nzebPass
                          ? 'B ne prolazi'
                          : '—'
                    }
                    deltaTone={
                      report.b.physics.nzebPass && !report.a.physics.nzebPass
                        ? 'good'
                        : !report.b.physics.nzebPass && report.a.physics.nzebPass
                          ? 'bad'
                          : 'neutral'
                    }
                  />
                  <CompareRow
                    label="Potrebna toplina Q''_H,nd"
                    valA={`${report.a.physics.qHndKwhM2a} kWh/m²a`}
                    valB={`${report.b.physics.qHndKwhM2a} kWh/m²a`}
                    delta={fmtSignedNum(report.deltaQHnd, 'kWh/m²a')}
                    deltaTone={report.deltaQHnd < 0 ? 'good' : report.deltaQHnd > 0 ? 'bad' : 'neutral'}
                  />
                  <CompareRow
                    label="Toplinska prolaznost zida U_zid"
                    valA={`${report.a.physics.uWall.toFixed(3)} W/m²K`}
                    valB={`${report.b.physics.uWall.toFixed(3)} W/m²K`}
                    delta={fmtSignedNum(report.deltaUWall, 'W/m²K', 3)}
                    deltaTone={report.deltaUWall < 0 ? 'good' : report.deltaUWall > 0 ? 'bad' : 'neutral'}
                  />
                  <CompareRow
                    label="Toplinska prolaznost stolarije U_w"
                    valA={`${report.a.physics.uWindow.toFixed(2)} W/m²K`}
                    valB={`${report.b.physics.uWindow.toFixed(2)} W/m²K`}
                    delta={fmtSignedNum(report.deltaUWindow, 'W/m²K', 2)}
                    deltaTone={report.deltaUWindow < 0 ? 'good' : report.deltaUWindow > 0 ? 'bad' : 'neutral'}
                  />
                  <CompareRow
                    label="Zvučna izolacija fasade R'_w"
                    valA={`${report.a.physics.facadeRwDb} dB`}
                    valB={`${report.b.physics.facadeRwDb} dB`}
                    delta={fmtSignedNum(report.deltaFacadeRwDb, 'dB')}
                    deltaTone={
                      report.deltaFacadeRwDb > 0 ? 'good' : report.deltaFacadeRwDb < 0 ? 'bad' : 'neutral'
                    }
                  />
                  <CompareRow
                    label="Ljetni fazni pomak / Kondenzacija"
                    valA={`${report.a.physics.phaseShiftHours} h · ${condLabel(report.a.physics.condensationRisk)}`}
                    valB={`${report.b.physics.phaseShiftHours} h · ${condLabel(report.b.physics.condensationRisk)}`}
                    delta={fmtSignedNum(
                      report.b.physics.phaseShiftHours - report.a.physics.phaseShiftHours,
                      'h',
                    )}
                    deltaTone={
                      report.b.physics.phaseShiftHours > report.a.physics.phaseShiftHours
                        ? 'good'
                        : 'neutral'
                    }
                  />
                  <CompareRow
                    label="Statika, seizmika & propisi (EC2/6/7/8)"
                    valA={
                      report.a.errorCount > 0
                        ? `${report.a.errorCount} PAD (${report.a.structural.totalBuildingMassTons} t)`
                        : `OK (${report.a.structural.totalBuildingMassTons} t)`
                    }
                    valB={
                      report.b.errorCount > 0
                        ? `${report.b.errorCount} PAD (${report.b.structural.totalBuildingMassTons} t)`
                        : `OK (${report.b.structural.totalBuildingMassTons} t)`
                    }
                    delta={`${report.b.structural.totalBuildingMassTons - report.a.structural.totalBuildingMassTons >= 0 ? '+' : '−'}${Math.abs(report.b.structural.totalBuildingMassTons - report.a.structural.totalBuildingMassTons)} t`}
                    deltaTone={
                      report.b.errorCount < report.a.errorCount
                        ? 'good'
                        : report.b.errorCount > report.a.errorCount
                          ? 'bad'
                          : 'neutral'
                    }
                  />
                  <CompareRow
                    label="Beton / Armatura B500B"
                    valA={`${report.a.bom.totalConcreteM3} m³ · ${(report.a.bom.totalRebarKg / 1000).toFixed(2)} t`}
                    valB={`${report.b.bom.totalConcreteM3} m³ · ${(report.b.bom.totalRebarKg / 1000).toFixed(2)} t`}
                    delta={`${fmtSignedNum(report.b.bom.totalConcreteM3 - report.a.bom.totalConcreteM3, 'm³')}`}
                    deltaTone="neutral"
                  />
                </tbody>
              </table>
            </div>
          </div>

          {/* EXACT DETECTED SPECIFICATION DIFFS */}
          {report.diffs.length > 0 && (
            <div className="pt-2 border-t border-[#141413]/10 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                Detektirane razlike u materijalima ({report.diffs.length})
              </div>
              <div className="divide-y divide-[#141413]/8 text-[11.5px]">
                {report.diffs.map((d) => (
                  <div
                    key={d.category}
                    className="py-1.5 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-3"
                  >
                    <span className="sm:col-span-3 font-medium text-[#53524D]">{d.category}</span>
                    <span className="sm:col-span-4 text-[#141413]">{d.valueA}</span>
                    <span className="sm:col-span-5 text-[#B8502A] font-medium">→ {d.valueB}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------- Subcomponents ---------- */

function condLabel(risk: 'none' | 'moderate' | 'high'): string {
  if (risk === 'none') return 'OK';
  if (risk === 'moderate') return 'Oprez';
  return 'Rizik!';
}

function applySafePatch(prev: BuildingConfig, patch: Partial<BuildingConfig>): BuildingConfig {
  const next = { ...prev, ...patch };
  if (patch.masonry) {
    const m = MASONRY_CATALOG[patch.masonry];
    if (m.requiresPrecisionMortar && next.mortar === 'cement_m5') {
      next.mortar = 'dryfix_thin';
    } else if (!m.requiresPrecisionMortar && next.mortar === 'dryfix_thin') {
      next.mortar = 'cement_m5';
    }
  }
  if (patch.facadeInsulation === 'none') {
    next.facadeInsulationThicknessMm = 0;
  } else if (patch.facadeInsulation && prev.facadeInsulationThicknessMm === 0) {
    next.facadeInsulationThicknessMm = 160;
  }
  if (patch.facadeInsulation === 'rockwool_frontrock' && next.facadeRender === 'acrylic_basic') {
    next.facadeRender = 'silicate_rofix';
  }
  return next;
}

const VariantColumnEditor: React.FC<{
  side: 'A' | 'B';
  label: string;
  config: BuildingConfig;
  savedProjects: SavedProject[];
  onChangeLabel: (v: string) => void;
  onLoadSource: (sourceId: string) => void;
  onPatch: (patch: Partial<BuildingConfig>) => void;
  onApplyToScene: () => void;
  onSave: () => void;
}> = ({
  side,
  label,
  config,
  savedProjects,
  onChangeLabel,
  onLoadSource,
  onPatch,
  onApplyToScene,
  onSave,
}) => {
  const accent = side === 'A' ? 'border-l-[#141413]' : 'border-l-[#B8502A]';
  return (
    <div className={`pl-4 border-l-2 ${accent} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          value={label}
          onChange={(e) => onChangeLabel(e.target.value)}
          className="text-xs font-semibold text-[#141413] bg-transparent border-b border-transparent focus:border-[#141413]/40 py-0.5 flex-1 min-w-0"
        />
        <select
          aria-label={`Učitaj izvor za Varijantu ${side}`}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) onLoadSource(e.target.value);
            e.target.value = '';
          }}
          className="text-[11px] bg-[#EFEDE8] text-[#141413] px-2 py-1 rounded-[3px] cursor-pointer max-w-[140px]"
        >
          <option value="">Učitaj iz...</option>
          <option value="__current__">Trenutačni 3D</option>
          {savedProjects.map((sp) => (
            <option key={sp.id} value={sp.id}>
              {sp.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
        <CompactSelect
          label="Nosivi zidovi"
          value={config.masonry}
          onChange={(v) => onPatch({ masonry: v as MasonryId })}
          options={Object.values(MASONRY_CATALOG).map((m) => ({
            value: m.id,
            label: `${m.name}`,
          }))}
        />

        <CompactSelect
          label="Fasada (ETICS)"
          value={config.facadeInsulation}
          onChange={(v) => onPatch({ facadeInsulation: v as FacadeInsulationId })}
          options={Object.values(FACADE_INSULATIONS).map((fi) => ({
            value: fi.id,
            label: fi.name,
          }))}
        />

        {config.facadeInsulation !== 'none' && (
          <CompactSelect
            label="Debljina fasade"
            value={String(config.facadeInsulationThicknessMm)}
            onChange={(v) => onPatch({ facadeInsulationThicknessMm: Number(v) })}
            options={[50, 80, 100, 120, 140, 160, 180, 200, 240].map((mm) => ({
              value: String(mm),
              label: `${mm} mm`,
            }))}
          />
        )}

        <CompactSelect
          label="Profil stolarije"
          value={config.windowProfile}
          onChange={(v) => onPatch({ windowProfile: v as WindowProfileId })}
          options={Object.values(WINDOW_PROFILES).map((wp) => ({
            value: wp.id,
            label: wp.name,
          }))}
        />

        <CompactSelect
          label="IZO Staklo"
          value={config.glazing}
          onChange={(v) => onPatch({ glazing: v as GlazingId })}
          options={Object.values(GLAZINGS).map((gl) => ({
            value: gl.id,
            label: `${gl.name.split(' (')[0]} (${gl.rwDb} dB)`,
          }))}
        />

        <CompactSelect
          label="Izolacija krova"
          value={config.roofInsulation}
          onChange={(v) => onPatch({ roofInsulation: v as RoofInsulationId })}
          options={Object.values(ROOF_INSULATIONS).map((ri) => ({
            value: ri.id,
            label: `${ri.name.split(' (')[0]} (${config.roofInsulationThicknessMm} mm)`,
          }))}
        />

        <CompactSelect
          label="Grijanje & OIE"
          value={config.hvacSystem}
          onChange={(v) => onPatch({ hvacSystem: v as HvacSystemId })}
          options={Object.values(HVAC_SYSTEMS).map((hv) => ({
            value: hv.id,
            label: hv.name,
          }))}
        />
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={onApplyToScene}
          className="px-3 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition"
        >
          <Check className="w-3 h-3" /> Primijeni {side} u 3D
        </button>
        <button
          onClick={onSave}
          className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413] text-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
        >
          <Save className="w-3 h-3" /> Spremi {side}
        </button>
      </div>
    </div>
  );
};

const CompactSelect: React.FC<{
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}> = ({ label, value, options, onChange }) => (
  <label className="block space-y-1">
    <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E] block">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/14 text-[11px] text-[#141413] truncate cursor-pointer"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

const CompareRow: React.FC<{
  label: string;
  valA: string;
  valB: string;
  delta: string;
  deltaTone: 'good' | 'bad' | 'neutral';
  bold?: boolean;
}> = ({ label, valA, valB, delta, deltaTone, bold }) => {
  const toneClass =
    deltaTone === 'good'
      ? 'text-[#1B6B40] font-semibold'
      : deltaTone === 'bad'
        ? 'text-[#B42318] font-semibold'
        : 'text-[#6B6A64]';

  return (
    <tr className="hover:bg-[#EFEDE8]/45 transition-colors">
      <td className={`py-2 pr-3 font-sans ${bold ? 'font-semibold text-[#141413]' : 'text-[#2A2927]'}`}>
        {label}
      </td>
      <td className={`py-2 px-3 text-right ${bold ? 'font-semibold text-[#141413]' : 'text-[#53524D]'}`}>
        {valA}
      </td>
      <td className={`py-2 px-3 text-right ${bold ? 'font-semibold text-[#141413]' : 'text-[#141413]'}`}>
        {valB}
      </td>
      <td className={`py-2 pl-3 text-right ${toneClass}`}>{delta}</td>
    </tr>
  );
};
