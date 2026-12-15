import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  FileText,
  Landmark,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import { computeProjectCashflow, type CashflowAssumptions } from '../engine/cashflow';
import {
  buildDefaultFinancingInputs,
  computeFinancingComparison,
  openFinancingComparePdf,
  type FinancingCompareInputs,
  type FinancingExitStrategy,
  type FinancingScenarioResult,
} from '../engine/financingCompare';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

interface FinancingCompareModalProps {
  config: BuildingConfig;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  cashflowAssumptions: CashflowAssumptions;
  onOpenCashflow?: () => void;
  onOpenBankDossier?: () => void;
  onClose: () => void;
}

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('hr-HR')} €`;
}

function fmtCompact(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)} M€`;
  if (abs >= 1000) return `${sign}${Math.round(abs / 1000)} k€`;
  return `${sign}${Math.round(abs)} €`;
}

export const FinancingCompareModal: React.FC<FinancingCompareModalProps> = ({
  config,
  bom,
  investor,
  zadarZone,
  cashflowAssumptions,
  onOpenCashflow,
  onOpenBankDossier,
  onClose,
}) => {
  const cashflowReport = useMemo(
    () => computeProjectCashflow(config, bom, investor, cashflowAssumptions),
    [config, bom, investor, cashflowAssumptions],
  );

  const defaultInputs = useMemo(
    () => buildDefaultFinancingInputs(config, bom, investor, cashflowReport, zadarZone),
    [config, bom, investor, cashflowReport, zadarZone],
  );

  const [inputs, setInputs] = useState<FinancingCompareInputs>(defaultInputs);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const patch = (p: Partial<FinancingCompareInputs>) =>
    setInputs((prev) => ({ ...prev, ...p }));

  const report = useMemo(
    () => computeFinancingComparison(inputs, cashflowReport),
    [inputs, cashflowReport],
  );

  const isSellMode = inputs.exitStrategy === 'sell_on_completion';

  // Monthly drawdown SVG chart geometry
  const chartW = 860;
  const chartH = 210;
  const padL = 62;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const series = report.monthlySeries;
  const maxChartVal = Math.max(
    100_000,
    ...series.flatMap((m) => [
      m.cumulativeCostEur,
      m.housingLoanBalanceEur,
      m.projectLoanBalanceEur,
    ]),
  ) * 1.08;

  const xOf = (idx: number) =>
    series.length <= 1 ? padL + innerW / 2 : padL + (idx / (series.length - 1)) * innerW;
  const yOf = (val: number) => padT + ((maxChartVal - Math.max(0, val)) / maxChartVal) * innerH;

  const costPoints = series
    .map((m, i) => `${xOf(i).toFixed(1)},${yOf(m.cumulativeCostEur).toFixed(1)}`)
    .join(' ');
  const housingPoints = series
    .map((m, i) => `${xOf(i).toFixed(1)},${yOf(m.housingLoanBalanceEur).toFixed(1)}`)
    .join(' ');
  const projectPoints = series
    .map((m, i) => `${xOf(i).toFixed(1)},${yOf(m.projectLoanBalanceEur).toFixed(1)}`)
    .join(' ');

  const projectAreaPath =
    series.length > 1
      ? `M ${xOf(0).toFixed(1)},${yOf(0).toFixed(1)} ` +
        series.map((m, i) => `L ${xOf(i).toFixed(1)},${yOf(m.projectLoanBalanceEur).toFixed(1)}`).join(' ') +
        ` L ${xOf(series.length - 1).toFixed(1)},${yOf(0).toFixed(1)} Z`
      : '';

  const inspectedMonth =
    hoveredMonthIdx !== null
      ? series[hoveredMonthIdx] ?? null
      : series[Math.max(0, series.length - 2)] ?? null;

  const renderScenarioCard = (sc: FinancingScenarioResult) => {
    const isBestCoc = report.bestCashOnCashId === sc.id;
    const isLowestCost = sc.id === 'cash';
    const totalCap = Math.max(1, sc.equityRequiredEur + sc.loanAmountEur);
    const landBarPct = Math.min(100, (sc.landEquityUsedEur / totalCap) * 100);
    const cashBarPct = Math.min(100 - landBarPct, (sc.freshCashEquityEur / totalCap) * 100);
    const loanBarPct = Math.max(0, 100 - landBarPct - cashBarPct);

    const icon =
      sc.id === 'cash' ? (
        <Wallet className="w-4 h-4 text-[#1B6B40]" />
      ) : sc.id === 'housing_loan' ? (
        <Banknote className="w-4 h-4 text-[#2563EB]" />
      ) : (
        <Landmark className="w-4 h-4 text-[#D4522E]" />
      );

    return (
      <div
        key={sc.id}
        className={`rounded-[6px] border p-4 flex flex-col justify-between transition ${
          isBestCoc
            ? 'border-[#D4522E]/60 bg-[#FCFBF8] shadow-[0_12px_32px_rgba(212,82,46,0.10)]'
            : 'border-[#141413]/12 bg-[#FCFBF8]'
        }`}
      >
        <div className="space-y-3.5">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 flex items-center justify-center shrink-0">
                {icon}
              </div>
              <div className="min-w-0">
                <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#141413] leading-snug">
                  {sc.name}
                </h3>
                <p className="text-[10.5px] text-[#7A7972] truncate">{sc.targetProfile}</p>
              </div>
            </div>
            {isBestCoc ? (
              <span className="shrink-0 px-2 py-0.5 rounded-[3px] bg-[#D4522E] text-white text-[9.5px] font-mono uppercase tracking-[0.06em] font-semibold">
                Top ROI
              </span>
            ) : isLowestCost ? (
              <span className="shrink-0 px-2 py-0.5 rounded-[3px] bg-[#1B6B40]/12 text-[#1B6B40] text-[9.5px] font-mono uppercase tracking-[0.06em] font-semibold">
                0 € kamata
              </span>
            ) : (
              <span className="shrink-0 px-2 py-0.5 rounded-[3px] bg-[#141413]/6 text-[#53524D] text-[9.5px] font-mono">
                {sc.effectiveInterestRatePct.toFixed(2)}%
              </span>
            )}
          </div>

          {/* Primary KPI Block: Cash-on-Cash ROI */}
          <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/8">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                {isSellMode ? 'Cash-on-Cash ROI (vlastiti kapital)' : 'Godišnji Cash-on-Cash prinos'}
              </span>
              {sc.id !== 'cash' && (
                <span className="text-[10.5px] font-mono font-semibold text-[#D4522E]">
                  {sc.leverageMultiplier.toFixed(2)}× poluga
                </span>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span
                className={`font-display text-2xl font-bold tracking-[-0.02em] tabular-nums ${
                  sc.cashOnCashRoiPct >= 25
                    ? 'text-[#1B6B40]'
                    : sc.cashOnCashRoiPct >= 0
                      ? 'text-[#141413]'
                      : 'text-[#C83E2B]'
                }`}
              >
                {sc.cashOnCashRoiPct >= 0 ? '+' : ''}
                {sc.cashOnCashRoiPct.toFixed(1)}%
              </span>
              <span className="text-[11px] font-mono text-[#53524D] tabular-nums">
                {sc.annualizedCashOnCashRoiPct >= 0 ? '+' : ''}
                {sc.annualizedCashOnCashRoiPct.toFixed(1)}% / god.
              </span>
            </div>
          </div>

          {/* Capital Structure Stacked Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7972]">
              <span>Struktura kapitala</span>
              <span>
                Učešće {Math.round((sc.equityRequiredEur / totalCap) * 100)}% · Kredit{' '}
                {Math.round(loanBarPct)}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#141413]/8 flex">
              {landBarPct > 0.5 && (
                <div
                  className="h-full bg-[#1B6B40]"
                  style={{ width: `${landBarPct}%` }}
                  title={`Zemljište: ${fmtEur(sc.landEquityUsedEur)}`}
                />
              )}
              {cashBarPct > 0.5 && (
                <div
                  className="h-full bg-[#E08A45]"
                  style={{ width: `${cashBarPct}%` }}
                  title={`Svježa gotovina: ${fmtEur(sc.freshCashEquityEur)}`}
                />
              )}
              {loanBarPct > 0.5 && (
                <div
                  className="h-full bg-[#2563EB]"
                  style={{ width: `${loanBarPct}%` }}
                  title={`Kredit banke: ${fmtEur(sc.loanAmountEur)}`}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#7A7972]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#1B6B40]" /> Zemljište:{' '}
                <strong className="text-[#141413] font-mono">{fmtCompact(sc.landEquityUsedEur)}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#E08A45]" /> Gotovina:{' '}
                <strong className="text-[#141413] font-mono">{fmtCompact(sc.freshCashEquityEur)}</strong>
              </span>
              {sc.loanAmountEur > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> Kredit:{' '}
                  <strong className="text-[#141413] font-mono">{fmtCompact(sc.loanAmountEur)}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Core Numerical Breakdown */}
          <div className="divide-y divide-[#141413]/8 text-[11.5px]">
            <div className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[#53524D]">Vlastiti kapital (ukupno)</span>
              <span className="font-mono font-semibold text-[#141413] tabular-nums">
                {fmtEur(sc.equityRequiredEur)}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[#53524D]">Iznos kredita (LTC / LTV)</span>
              <span className="font-mono font-semibold text-[#141413] tabular-nums">
                {sc.loanAmountEur > 0
                  ? `${fmtEur(sc.loanAmountEur)} (${sc.ltcPct}% / ${sc.ltvPct}%)`
                  : '0 €'}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[#53524D]">
                {sc.id === 'housing_loan'
                  ? `Mjesečni anuitet (${inputs.housingTermYears} g.)`
                  : sc.id === 'project_loan' && isSellMode
                    ? 'Prosj. mj. kamata (u gradnji)'
                    : sc.id === 'project_loan'
                      ? 'Anuitet nakon refi. (15 g.)'
                      : 'Mjesečni anuitet'}
              </span>
              <span className="font-mono font-semibold text-[#141413] tabular-nums">
                {sc.monthlyAnnuityEur > 0 ? `${fmtEur(sc.monthlyAnnuityEur)} / mj.` : '0 € / mj.'}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[#53524D]">Kamata u gradnji + naknade</span>
              <span className="font-mono text-[#141413] tabular-nums">
                {fmtEur(sc.constructionInterestEur)} + {fmtEur(sc.bankFeesEur)}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <span className="text-[#53524D] font-medium">Ukupni trošak kredita</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  sc.totalFinancingCostEur === 0 ? 'text-[#1B6B40]' : 'text-[#C83E2B]'
                }`}
              >
                {sc.totalFinancingCostEur === 0 ? '0 €' : `-${fmtEur(sc.totalFinancingCostEur)}`}
              </span>
            </div>
            {sc.id === 'housing_loan' && isSellMode && sc.fullTermMortgageInterestEur > 0 && (
              <div className="py-1.5 flex items-center justify-between gap-2 text-[10.5px] text-[#7A7972]">
                <span>Ako se otplaćuje punih {inputs.housingTermYears} god.</span>
                <span className="font-mono tabular-nums">
                  kamata {fmtCompact(sc.fullTermMortgageInterestEur)}
                </span>
              </div>
            )}
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="font-semibold text-[#141413]">
                {isSellMode ? 'Neto dobit nakon kredita' : 'Godišnji neto cash-flow (najam)'}
              </span>
              <span
                className={`font-display text-[14px] font-bold tabular-nums ${
                  (isSellMode ? sc.netProfitEur : sc.annualNetCashflowHoldEur) >= 0
                    ? 'text-[#1B6B40]'
                    : 'text-[#C83E2B]'
                }`}
              >
                {(isSellMode ? sc.netProfitEur : sc.annualNetCashflowHoldEur) >= 0 ? '+' : ''}
                {fmtEur(isSellMode ? sc.netProfitEur : sc.annualNetCashflowHoldEur)}
              </span>
            </div>
            {!isSellMode && sc.dscr !== null && (
              <div className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#53524D]">DSCR pokriće rate (banka traži ≥ 1.20×)</span>
                <span
                  className={`font-mono font-semibold ${
                    sc.dscr >= 1.2 ? 'text-[#1B6B40]' : 'text-[#C83E2B]'
                  }`}
                >
                  {sc.dscr.toFixed(2)}×
                </span>
              </div>
            )}
            {sc.freedCapitalVsCashEur > 0 && (
              <div className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#53524D]">Oslobođeni kapital vs. Gotovina</span>
                <span className="font-mono font-semibold text-[#1B6B40] tabular-nums">
                  +{fmtEur(sc.freedCapitalVsCashEur)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Pros / Cons & Bank Checklist */}
        <div className="mt-3.5 pt-3 border-t border-[#141413]/10 space-y-2 text-[10.5px]">
          <div className="space-y-1">
            {sc.pros.slice(0, 2).map((p, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[#53524D]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40] shrink-0 mt-0.5" />
                <span>{p}</span>
              </div>
            ))}
            {sc.cons.slice(0, 1).map((c, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[#7A7972]">
                <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                <span>{c}</span>
              </div>
            ))}
          </div>
          <div className="p-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
            <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#7A7972] font-semibold mb-1">
              Uvjeti banaka (RH)
            </div>
            <ul className="space-y-0.5 text-[10px] text-[#53524D] list-disc pl-3.5">
              {sc.bankRequirements.map((req, idx) => (
                <li key={idx}>{req}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-5">
      <div className="w-full max-w-[1260px] h-[93vh] max-h-[900px] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-[0_28px_80px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4 text-[#D4522E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold tracking-[-0.015em] truncate">
                Usporedba financiranja: Gotovina vs. Stambeni vs. Projektni kredit
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {config.projectName} · {ZADAR_ZONES[zadarZone].name} · Sinkronizirano s Troškovnikom ({fmtCompact(inputs.totalInvestmentEur)}) i Cash-Flowom ({report.effectiveConstructionMonths} mj. gradnje)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Exit Strategy Switcher */}
            <div className="hidden md:flex items-center p-0.5 rounded-[4px] bg-[#141413]/8 border border-[#141413]/10 text-[11px]">
              {(
                [
                  { id: 'sell_on_completion', label: 'Prodaja po završetku' },
                  { id: 'hold_and_rent', label: 'Zadrži & Najam' },
                ] as { id: FinancingExitStrategy; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ exitStrategy: opt.id })}
                  className={`px-2.5 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                    inputs.exitStrategy === opt.id
                      ? 'bg-[#141413] text-[#F6F5F1]'
                      : 'text-[#53524D] hover:text-[#141413]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => openFinancingComparePdf(report, config.projectName, zadarZone)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-medium transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PDF Usporedba</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 transition cursor-pointer"
              title="Zatvori (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Mobile Exit Strategy Switch */}
          <div className="flex md:hidden items-center p-0.5 rounded-[4px] bg-[#141413]/8 border border-[#141413]/10 text-[11px]">
            {(
              [
                { id: 'sell_on_completion', label: 'Prodaja po završetku' },
                { id: 'hold_and_rent', label: 'Zadrži & Najam' },
              ] as { id: FinancingExitStrategy; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patch({ exitStrategy: opt.id })}
                className={`flex-1 py-1.5 rounded-[3px] font-medium transition cursor-pointer ${
                  inputs.exitStrategy === opt.id
                    ? 'bg-[#141413] text-[#F6F5F1]'
                    : 'text-[#53524D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 1. HERO VERDICT + STRESS TEST TOGGLE */}
          <div className="p-3.5 rounded-[6px] bg-[#F6F5F1] border border-[#D4522E]/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-[5px] bg-[#D4522E]/12 text-[#D4522E] flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#D4522E] font-semibold">
                  Preporuka financijske poluge
                </div>
                <h3 className="font-display text-[14.5px] font-bold text-[#141413] leading-snug">
                  {report.verdictHeadline}
                </h3>
                <p className="text-[11.5px] text-[#53524D] mt-0.5">{report.verdictDetail}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => patch({ stressTestActive: !inputs.stressTestActive })}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-[4px] border text-xs font-medium transition cursor-pointer ${
                  inputs.stressTestActive
                    ? 'bg-[#C83E2B] text-white border-[#C83E2B]'
                    : 'bg-[#FCFBF8] text-[#141413] border-[#141413]/15 hover:border-[#C83E2B]/50'
                }`}
                title="Simulira skok kamata +1.5% i kašnjenje gradnje +4 mjeseca"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  Stres-test (+{inputs.stressInterestDeltaPct}% · +{inputs.stressDelayMonths} mj.)
                  {inputs.stressTestActive ? ': UKLJUČEN' : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setInputs(defaultInputs)}
                className="p-2 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#141413]/40 text-[#53524D] hover:text-[#141413] transition cursor-pointer"
                title="Vrati na stvarne iznose iz Troškovnika i Cash-Flowa"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 2. INTERACTIVE ASSUMPTIONS BAR */}
          <div className="p-3.5 rounded-[6px] bg-[#F6F5F1] border border-[#141413]/10 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
            {/* Column 1: Vlastito učešće & pravila banke */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  Vlastito učešće (Equity)
                </span>
                <span className="font-mono font-bold text-[#D4522E]">{inputs.equitySharePct}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={50}
                step={5}
                value={inputs.equitySharePct}
                onChange={(e) => patch({ equitySharePct: Number(e.target.value) })}
                className="w-full accent-[#D4522E] cursor-pointer"
              />
              <label className="flex items-center gap-2 text-[11px] text-[#53524D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.landCountsAsEquity}
                  onChange={(e) => patch({ landCountsAsEquity: e.target.checked })}
                  className="accent-[#D4522E]"
                />
                <span>Zemljište ({fmtCompact(inputs.landCostEur)}) ulazi u učešće</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-[#53524D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.usePresalesInProjectLoan}
                  onChange={(e) => patch({ usePresalesInProjectLoan: e.target.checked })}
                  className="accent-[#D4522E]"
                />
                <span>
                  Kapare kupaca smanjuju kredit
                  {cashflowReport.capitalSavedByPresaleEur > 0
                    ? ` (${fmtCompact(cashflowReport.capitalSavedByPresaleEur)})`
                    : ''}
                </span>
              </label>
            </div>

            {/* Column 2: Stambeni kredit parametri */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Stambeni kredit (RH 2025/26)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">Kamata (% god.)</span>
                  <input
                    type="number"
                    min={1.5}
                    max={9}
                    step={0.1}
                    value={inputs.housingInterestRatePct}
                    onChange={(e) =>
                      patch({ housingInterestRatePct: Math.max(0.5, Number(e.target.value) || 0) })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">Rok otplate (god.)</span>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    step={1}
                    value={inputs.housingTermYears}
                    onChange={(e) =>
                      patch({
                        housingTermYears: Math.min(30, Math.max(5, Number(e.target.value) || 20)),
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
              </div>
              <div className="text-[10.5px] text-[#7A7972]">
                Procjena + solemnizacija: <strong className="font-mono text-[#141413]">{fmtEur(inputs.housingFeesEur)}</strong>
              </div>
            </div>

            {/* Column 3: Projektni kredit parametri */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Projektni kredit (d.o.o.)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">Kamata (% god.)</span>
                  <input
                    type="number"
                    min={2.5}
                    max={12}
                    step={0.1}
                    value={inputs.projectInterestRatePct}
                    onChange={(e) =>
                      patch({ projectInterestRatePct: Math.max(0.5, Number(e.target.value) || 0) })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">Naknada obrade (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    step={0.25}
                    value={inputs.projectOriginationFeePct}
                    onChange={(e) =>
                      patch({ projectOriginationFeePct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
              </div>
              <div className="text-[10.5px] text-[#7A7972]">
                Neiskorišteni okvir: <strong className="font-mono text-[#141413]">{inputs.projectCommitmentFeePct}%</strong> · Nadzor: <strong className="font-mono text-[#141413]">{fmtEur(inputs.projectSupervisionAndLegalEur)}</strong>
              </div>
            </div>

            {/* Column 4: Projektne brojke (sinkronizirane) */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Osnovica iz projekta
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">Uk. investicija (€)</span>
                  <input
                    type="number"
                    step={10000}
                    value={inputs.totalInvestmentEur}
                    onChange={(e) =>
                      patch({ totalInvestmentEur: Math.max(50000, Number(e.target.value) || 0) })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-[#7A7972]">
                    {isSellMode ? 'Prodajna vr. (€)' : 'Neto najam (€/god.)'}
                  </span>
                  <input
                    type="number"
                    step={isSellMode ? 10000 : 1000}
                    value={isSellMode ? inputs.grossSaleValueEur : inputs.annualNetRentalIncomeEur}
                    onChange={(e) =>
                      isSellMode
                        ? patch({ grossSaleValueEur: Math.max(50000, Number(e.target.value) || 0) })
                        : patch({
                            annualNetRentalIncomeEur: Math.max(0, Number(e.target.value) || 0),
                          })
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                  />
                </label>
              </div>
              <div className="text-[10.5px] text-[#7A7972]">
                Bruto marža bez kredita:{' '}
                <strong className="font-mono text-[#1B6B40]">
                  {fmtEur(inputs.grossSaleValueEur - inputs.totalInvestmentEur)}
                </strong>
              </div>
            </div>
          </div>

          {/* 3. THREE SIDE-BY-SIDE COMPARISON CARDS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {report.scenarios.map(renderScenarioCard)}
          </div>

          {/* 4. MONTHLY BANK DRAWDOWN & INTEREST CURVE (SYNCED TO CASH-FLOW) */}
          <div className="p-4 rounded-[6px] bg-[#FCFBF8] border border-[#141413]/12 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  Dinamika povlačenja tranši kredita po mjesecima (F0 → F8)
                </div>
                <p className="text-[11px] text-[#53524D]">
                  Prvo se troši vlastito učešće ({inputs.equitySharePct}%), zatim banka isplaćuje situacije do vrhunca zaduženja prije prodaje.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[10.5px] font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#7A7972] inline-block" /> Kumulativni trošak
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#2563EB] inline-block" /> Stambeni kredit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#D4522E] inline-block" /> Projektni kredit
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[540px] h-auto select-none"
              >
                {/* Horizontal grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = maxChartVal * frac;
                  const y = yOf(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="currentColor"
                        strokeOpacity={0.1}
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="9.5"
                        fill="currentColor"
                        opacity={0.55}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {fmtCompact(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Project loan filled area */}
                {projectAreaPath && (
                  <path d={projectAreaPath} fill="#D4522E" fillOpacity={0.12} />
                )}

                {/* Cumulative Cost Line */}
                <polyline
                  fill="none"
                  stroke="#7A7972"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                  points={costPoints}
                />

                {/* Housing Loan Line */}
                <polyline
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  points={housingPoints}
                />

                {/* Project Loan Line */}
                <polyline
                  fill="none"
                  stroke="#D4522E"
                  strokeWidth={2.5}
                  points={projectPoints}
                />

                {/* Interactive hover zones & X labels */}
                {series.map((m, i) => {
                  const x = xOf(i);
                  const stepW = series.length > 1 ? innerW / (series.length - 1) : innerW;
                  const showLabel =
                    series.length <= 16 || i % 2 === 0 || i === series.length - 1;
                  const isHovered = hoveredMonthIdx === i;
                  return (
                    <g key={m.monthIndex}>
                      {isHovered && (
                        <line
                          x1={x}
                          y1={padT}
                          x2={x}
                          y2={chartH - padB}
                          stroke="#D4522E"
                          strokeOpacity={0.45}
                          strokeWidth={1}
                        />
                      )}
                      <circle
                        cx={x}
                        cy={yOf(m.projectLoanBalanceEur)}
                        r={isHovered ? 4.5 : 2.5}
                        fill="#D4522E"
                      />
                      <circle
                        cx={x}
                        cy={yOf(m.housingLoanBalanceEur)}
                        r={isHovered ? 4 : 2}
                        fill="#2563EB"
                      />
                      {showLabel && (
                        <text
                          x={x}
                          y={chartH - 10}
                          textAnchor="middle"
                          fontSize="9"
                          fill="currentColor"
                          opacity={isHovered ? 1 : 0.6}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {m.label}
                        </text>
                      )}
                      <rect
                        x={x - stepW / 2}
                        y={padT}
                        width={Math.max(12, stepW)}
                        height={innerH}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredMonthIdx(i)}
                        onMouseLeave={() => setHoveredMonthIdx(null)}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Inspected Month Telemetry Strip */}
            {inspectedMonth && (
              <div className="px-3 py-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#141413]">
                    Mjesec {inspectedMonth.monthIndex} ({inspectedMonth.label})
                  </span>
                  {inspectedMonth.milestoneLabel && (
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-[#D4522E]/12 text-[#D4522E] text-[10px]">
                      {inspectedMonth.milestoneLabel}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[#53524D]">
                  <span>
                    Kum. trošak:{' '}
                    <strong className="text-[#141413]">{fmtEur(inspectedMonth.cumulativeCostEur)}</strong>
                  </span>
                  <span>
                    Stambeni dug:{' '}
                    <strong className="text-[#2563EB]">{fmtEur(inspectedMonth.housingLoanBalanceEur)}</strong>{' '}
                    ({fmtEur(inspectedMonth.housingMonthlyInterestEur)}/mj.)
                  </span>
                  <span>
                    Projektni dug:{' '}
                    <strong className="text-[#D4522E]">{fmtEur(inspectedMonth.projectLoanBalanceEur)}</strong>{' '}
                    ({fmtEur(inspectedMonth.projectMonthlyInterestEur)}/mj.)
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#7A7972]">
            Stres-test rizik (+{inputs.stressInterestDeltaPct}% · +{inputs.stressDelayMonths} mj.): Stambeni{' '}
            <strong className="font-mono text-[#141413]">+{fmtEur(report.stressCostImpactHousingEur)}</strong> · Projektni{' '}
            <strong className="font-mono text-[#141413]">+{fmtEur(report.stressCostImpactProjectEur)}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenCashflow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCashflow();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#141413]/40 text-xs font-medium transition cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-[#D4522E]" />
                Gantogram & Cash-Flow
              </button>
            )}
            {onOpenBankDossier && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBankDossier();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#141413]/40 text-xs font-medium transition cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                Dossier za banku
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium transition cursor-pointer"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
