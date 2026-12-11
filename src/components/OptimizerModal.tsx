import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Clock,
  Leaf,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import {
  OPTIMIZATION_GOALS,
  runSmartOptimization,
  type EvaluatedCandidate,
  type OptimizationGoalId,
} from '../engine/optimizer';
import type { BuildingConfig, ZadarZoneId } from '../types/building';

interface OptimizerModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  onApplyConfig: (next: BuildingConfig) => void;
  onCompareProposal: (label: string, proposalCfg: BuildingConfig) => void;
  onClose: () => void;
}

const GOAL_ICONS: Record<OptimizationGoalId, React.ReactNode> = {
  cut_cost_nzeb: <TrendingDown className="w-3.5 h-3.5" />,
  max_roi: <TrendingUp className="w-3.5 h-3.5" />,
  zadar_bura_seismic: <ShieldCheck className="w-3.5 h-3.5" />,
  ultra_nzeb: <Leaf className="w-3.5 h-3.5" />,
  fast_build: <Clock className="w-3.5 h-3.5" />,
};

export const OptimizerModal: React.FC<OptimizerModalProps> = ({
  config,
  zadarZone,
  includePermits,
  onApplyConfig,
  onCompareProposal,
  onClose,
}) => {
  const [goal, setGoal] = useState<OptimizationGoalId>('cut_cost_nzeb');
  const [targetCostCutPct, setTargetCostCutPct] = useState<number>(15);
  const [targetRoiPct, setTargetRoiPct] = useState<number>(22);

  const result = useMemo(
    () =>
      runSmartOptimization(config, zadarZone, includePermits, goal, {
        targetCostCutPct,
        targetRoiPct,
      }),
    [config, zadarZone, includePermits, goal, targetCostCutPct, targetRoiPct],
  );

  const activeGoalMeta = OPTIMIZATION_GOALS.find((g) => g.id === goal)!;

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1160px] h-[90vh] max-h-[840px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Pametni optimizator troškova, statike i ROI-a — {config.projectName}
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {ZADAR_ZONES[zadarZone].name} · Automatski testira kombinacije zidova, fasade, stolarije, HVAC-a i katnosti kroz Eurokod i nZEB proračun
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer shrink-0"
            title="Zatvori"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. 1-CLICK SCENARIO SELECTOR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {OPTIMIZATION_GOALS.map((g) => {
              const active = g.id === goal;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGoal(g.id)}
                  className={`p-3 rounded-[5px] border text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#141413] text-[#FCFBF8] border-[#141413] shadow-sm'
                      : 'bg-[#F6F5F1] hover:bg-[#EFECE6] text-[#141413] border-[#141413]/12'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={active ? 'text-[#D9825B]' : 'text-[#B8502A]'}>
                      {GOAL_ICONS[g.id]}
                    </span>
                    <span
                      className={`text-[9.5px] font-mono ${
                        active ? 'text-white/70' : 'text-[#7A7972]'
                      }`}
                    >
                      1-klik
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold leading-snug">{g.shortTitle}</div>
                  <div
                    className={`mt-0.5 text-[10px] leading-snug ${
                      active ? 'text-white/75' : 'text-[#53524D]'
                    }`}
                  >
                    {g.badgeText}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2. SCENARIO BRIEF + TARGET SLIDER + BASELINE STRIP */}
          <div className="p-3.5 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 max-w-[540px]">
              <div className="text-xs font-semibold text-[#141413]">{activeGoalMeta.title}</div>
              <div className="text-[11px] text-[#53524D]">{activeGoalMeta.tagline}</div>
              <div className="text-[10.5px] font-mono text-[#7A7972] pt-0.5">
                Testirano <strong className="text-[#141413]">{result.testedCount}</strong> kombinacija ·{' '}
                <strong className="text-[#1B6B40]">{result.validCount}</strong> zadovoljava Eurokod 8 i nZEB propise
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              {goal === 'cut_cost_nzeb' && (
                <div className="min-w-[165px]">
                  <div className="flex justify-between text-[10.5px] text-[#53524D]">
                    <span>Ciljana ušteda</span>
                    <strong className="font-mono text-[#B8502A]">-{targetCostCutPct}%</strong>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={25}
                    step={1}
                    value={targetCostCutPct}
                    onChange={(e) => setTargetCostCutPct(Number(e.target.value))}
                    className="w-full accent-[#B8502A] cursor-pointer"
                  />
                </div>
              )}

              {goal === 'max_roi' && (
                <div className="min-w-[165px]">
                  <div className="flex justify-between text-[10.5px] text-[#53524D]">
                    <span>Ciljani ROI</span>
                    <strong className="font-mono text-[#1B6B40]">&gt; {targetRoiPct}%</strong>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={35}
                    step={1}
                    value={targetRoiPct}
                    onChange={(e) => setTargetRoiPct(Number(e.target.value))}
                    className="w-full accent-[#1B6B40] cursor-pointer"
                  />
                </div>
              )}

              {/* Current Baseline Readout */}
              <div className="px-3 py-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/12 flex items-center gap-4 text-[11px] font-mono">
                <div>
                  <span className="block text-[9px] text-[#7A7972] font-sans uppercase">
                    Trenutni projekt
                  </span>
                  <strong>{result.baseline.bom.grandTotalEur.toLocaleString('hr-HR')} €</strong>
                </div>
                <div className="w-px h-6 bg-[#141413]/10" />
                <div>
                  <span className="block text-[9px] text-[#7A7972] font-sans uppercase">Razred</span>
                  <strong>{result.baseline.physics.energyClass}</strong>
                </div>
                <div className="w-px h-6 bg-[#141413]/10" />
                <div>
                  <span className="block text-[9px] text-[#7A7972] font-sans uppercase">ROI</span>
                  <strong>{result.baseline.investor.roiPct}%</strong>
                </div>
              </div>
            </div>
          </div>

          {/* 3. TOP 3 RANKED OPTIMIZATION PROPOSALS */}
          {result.proposals.length === 0 ? (
            <div className="p-6 rounded-[5px] border border-[#141413]/12 bg-[#F6F5F1] text-center space-y-2">
              <div className="text-sm font-semibold text-[#141413]">
                Tvoj trenutni projekt je već vrhunski optimiziran za ovaj cilj!
              </div>
              <p className="text-xs text-[#53524D] max-w-md mx-auto">
                Nismo pronašli kombinaciju koja značajno nadmašuje trenutnu bez kršenja Eurokod 8 statike ili nZEB normi. Isprobaj drugi scenarij iznad (npr. <strong>ROI &gt; 22%</strong> ili <strong>Pasivna A+</strong>).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {result.proposals.map((prop: EvaluatedCandidate, idx: number) => (
                <div
                  key={prop.id}
                  className={`rounded-[5px] border flex flex-col overflow-hidden ${
                    idx === 0
                      ? 'border-[#B8502A]/50 bg-[#FCFBF8] shadow-[0_8px_28px_rgba(184,80,42,0.09)]'
                      : 'border-[#141413]/12 bg-[#FCFBF8]'
                  }`}
                >
                  {/* Card Top Header */}
                  <div
                    className={`px-4 py-3 border-b ${
                      idx === 0
                        ? 'bg-[#B8502A]/[0.06] border-[#B8502A]/20'
                        : 'bg-[#F6F5F1] border-[#141413]/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-mono uppercase tracking-[0.08em] font-semibold ${
                          idx === 0 ? 'text-[#B8502A]' : 'text-[#7A7972]'
                        }`}
                      >
                        {idx === 0
                          ? '#1 Najbolja preporuka'
                          : idx === 1
                            ? '#2 Uravnotežena opcija'
                            : '#3 Alternativa'}
                      </span>
                      {prop.meetsGoalTarget && (
                        <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-[#1B6B40]/12 text-[#1B6B40] font-semibold">
                          Cilj postignut ✓
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-xs font-semibold text-[#141413] leading-snug">
                      {prop.title}
                    </h3>
                    <p className="text-[10.5px] text-[#53524D] mt-0.5">{prop.subtitle}</p>
                  </div>

                  {/* Key Delta Metrics */}
                  <div className="px-4 py-3 grid grid-cols-2 gap-2.5 border-b border-[#141413]/8 bg-[#FAF9F6] text-xs">
                    <div>
                      <div className="text-[9.5px] text-[#7A7972] uppercase">Ukupna gradnja</div>
                      <div className="font-mono font-semibold text-[#141413]">
                        {prop.bom.grandTotalEur.toLocaleString('hr-HR')} €
                      </div>
                      <div
                        className={`text-[10.5px] font-mono font-semibold ${
                          prop.costDeltaEur <= 0 ? 'text-[#1B6B40]' : 'text-[#9A5807]'
                        }`}
                      >
                        {prop.costDeltaEur <= 0 ? '' : '+'}
                        {prop.costDeltaEur.toLocaleString('hr-HR')} € ({prop.costDeltaPct >= 0 ? '+' : ''}
                        {prop.costDeltaPct}%)
                      </div>
                    </div>

                    <div>
                      <div className="text-[9.5px] text-[#7A7972] uppercase">Investitor ROI</div>
                      <div className="font-mono font-semibold text-[#141413]">
                        {prop.investor.roiPct}%{' '}
                        <span
                          className={`text-[10px] ${
                            prop.roiDeltaPct >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                          }`}
                        >
                          ({prop.roiDeltaPct >= 0 ? '+' : ''}
                          {prop.roiDeltaPct}%)
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[#53524D]">
                        Neto: {prop.investor.netProfitEur.toLocaleString('hr-HR')} €
                      </div>
                    </div>

                    <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#141413]/8 font-mono text-[10px]">
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          prop.physics.nzebPass
                            ? 'bg-[#1B6B40]/10 text-[#1B6B40]'
                            : 'bg-[#B42318]/10 text-[#B42318]'
                        }`}
                      >
                        {prop.physics.energyClass} {prop.physics.nzebPass ? 'nZEB' : ''}
                      </span>
                      <span className="text-[#53524D]">U={prop.physics.uWall}</span>
                      <span className="text-[#53524D]">{prop.physics.facadeRwDb} dB</span>
                      <span className="text-[#53524D]">
                        {prop.physics.annualHeatingCostEur} €/g
                      </span>
                      <span
                        className={
                          prop.durationDeltaMonths < 0
                            ? 'text-[#1B6B40] font-semibold'
                            : 'text-[#53524D]'
                        }
                      >
                        {prop.durationMonths} mj.
                      </span>
                    </div>
                  </div>

                  {/* Exact Material / Parameter Changes Diff */}
                  <div className="px-4 py-3 flex-1 space-y-1.5 text-[11px]">
                    <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                      Što se mijenja ({prop.diffs.length})
                    </div>
                    <div className="space-y-1 max-h-[160px] overflow-y-auto pr-1">
                      {prop.diffs.map((d, di) => (
                        <div key={di} className="leading-snug">
                          <span className="text-[#7A7972]">{d.label}: </span>
                          <span className="line-through text-[#87857E]">{d.from}</span>
                          <ArrowRight className="inline w-2.5 h-2.5 mx-1 text-[#B8502A]" />
                          <strong className="text-[#141413] font-medium">{d.to}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="px-4 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyConfig(prop.config);
                        onClose();
                      }}
                      className={`w-full py-2 px-3 rounded-[4px] text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        idx === 0
                          ? 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
                          : 'bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#141413]/20 text-[#141413]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 text-[#D9825B]" />
                      Primijeni na 3D i projekt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onCompareProposal(`Optimizirano: ${prop.title}`, prop.config);
                        onClose();
                      }}
                      className="w-full py-1.5 px-3 rounded-[4px] text-[11px] font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3 text-[#B8502A]" />
                      Usporedi s trenutnim u A / B modu
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
