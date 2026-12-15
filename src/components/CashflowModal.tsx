import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Landmark,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import {
  computeProjectCashflow,
  exportCashflowPdfReport,
  exportCashflowToCsv,
  type CashflowAssumptions,
} from '../engine/cashflow';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

interface CashflowModalProps {
  config: BuildingConfig;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  assumptions: CashflowAssumptions;
  onChangeAssumptions: (next: CashflowAssumptions) => void;
  onOpenFinancing?: () => void;
  onOpenCostInflation?: () => void;
  onClose: () => void;
}

const MONTHS_HR = [
  'Siječanj',
  'Veljača',
  'Ožujak',
  'Travanj',
  'Svibanj',
  'Lipanj',
  'Srpanj',
  'Kolovoz',
  'Rujan',
  'Listopad',
  'Studeni',
  'Prosinac',
];

function formatCompactEur(val: number): string {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)} M€`;
  if (abs >= 1000) return `${sign}${Math.round(abs / 1000)} k€`;
  return `${sign}${Math.round(abs)} €`;
}

export const CashflowModal: React.FC<CashflowModalProps> = ({
  config,
  bom,
  investor,
  zadarZone,
  assumptions,
  onChangeAssumptions,
  onOpenFinancing,
  onOpenCostInflation,
  onClose,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [showLedger, setShowLedger] = useState<boolean>(true);

  const report = useMemo(
    () => computeProjectCashflow(config, bom, investor, assumptions),
    [config, bom, investor, assumptions],
  );

  const patch = (p: Partial<CashflowAssumptions>) =>
    onChangeAssumptions({ ...assumptions, ...p });

  const trancheHandoverPct = Math.max(
    0,
    100 - assumptions.trancheRohBauPct - assumptions.trancheLockupPct,
  );

  // SVG Cash-Flow Chart Geometry
  const chartW = 860;
  const chartH = 260;
  const padL = 68;
  const padR = 20;
  const padT = 22;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const allSeriesVals = [
    0,
    -assumptions.investorEquityEur,
    ...report.months.flatMap((m) => [
      m.cumulativeCashflowEur,
      m.cumulativeWithoutPresaleEur,
      m.totalInflowEur,
      -m.totalOutflowEur,
    ]),
  ];
  const minVal = Math.min(...allSeriesVals) * 1.1;
  const maxVal = Math.max(50000, Math.max(...allSeriesVals) * 1.12);
  const valSpan = Math.max(1, maxVal - minVal);

  const yOf = (val: number) => padT + ((maxVal - val) / valSpan) * innerH;
  const xOf = (idxZero: number) =>
    report.months.length <= 1
      ? padL + innerW / 2
      : padL + (idxZero / (report.months.length - 1)) * innerW;

  const zeroY = yOf(0);
  const equityLineY = yOf(-assumptions.investorEquityEur);

  const cumLinePoints = report.months
    .map((m, i) => `${xOf(i).toFixed(1)},${yOf(m.cumulativeCashflowEur).toFixed(1)}`)
    .join(' ');
  const noPresaleLinePoints = report.months
    .map((m, i) => `${xOf(i).toFixed(1)},${yOf(m.cumulativeWithoutPresaleEur).toFixed(1)}`)
    .join(' ');

  const barW = Math.max(6, Math.min(22, (innerW / Math.max(1, report.months.length)) * 0.42));

  const inspectedRow =
    hoveredMonth !== null
      ? report.months.find((m) => m.monthIndex === hoveredMonth) ?? null
      : report.months[report.peakCapitalMonthIndex - 1] ?? null;

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1240px] h-[92vh] max-h-[880px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Gantogram gradnje i mjesečni Cash-Flow — {config.projectName}
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {ZADAR_ZONES[zadarZone].name} · Dinamika izvođenja po fazama (F0 → Uporabna) s pretprodajom stanova i kreditnom linijom
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenCostInflation && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCostInflation();
                }}
                className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/18 text-[#141413] text-xs font-medium transition cursor-pointer"
                title="Testiraj utjecaj inflacije materijala (-10% do +25%) na Cash-Flow i Break-Even"
              >
                <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
                <span>Inflacija &amp; Alarmi</span>
              </button>
            )}
            {onOpenFinancing && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFinancing();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#D4522E]/40 bg-[#D4522E]/10 hover:bg-[#D4522E]/18 text-[#141413] text-xs font-medium transition cursor-pointer"
                title="Usporedi Gotovinu vs. Stambeni vs. Projektni kredit banke"
              >
                <Landmark className="w-3.5 h-3.5 text-[#D4522E]" />
                <span className="hidden lg:inline">Usporedi kredite</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => exportCashflowToCsv(report, config.projectName)}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/40 bg-[#FCFBF8] text-xs font-medium transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B6B40]" />
              CSV (Excel)
            </button>
            <button
              type="button"
              onClick={() => exportCashflowPdfReport(config, report, zadarZone)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
              <span className="hidden sm:inline">Bankovni PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer"
              title="Zatvori"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. CONTROLS BAR: START MONTH, ZADAR SUMMER BAN, PRESALE TRANCHES & EQUITY */}
          <div className="p-3.5 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
            {/* Start & Zadar Summer Ban */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Početak &amp; sezona (Zadar)
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={assumptions.startMonth}
                  onChange={(e) => patch({ startMonth: Number(e.target.value) })}
                  className="flex-1 h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs cursor-pointer"
                >
                  {MONTHS_HR.map((lbl, idx) => (
                    <option key={lbl} value={idx + 1}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={2025}
                  max={2035}
                  value={assumptions.startYear}
                  onChange={(e) => patch({ startYear: Number(e.target.value) || 2026 })}
                  className="w-20 h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#53524D]">
                <input
                  type="checkbox"
                  checked={assumptions.respectZadarSummerBan}
                  onChange={(e) => patch({ respectZadarSummerBan: e.target.checked })}
                  className="accent-[#B8502A]"
                />
                <Sun className="w-3.5 h-3.5 text-[#D9825B] shrink-0" />
                <span>Ljetna zabrana radova ZD (Srp–Kol)</span>
              </label>
            </div>

            {/* Pre-sales share */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                <span>Pretprodaja u izgradnji</span>
                <span className="text-[#B8502A] text-xs">{assumptions.presaleSharePct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={assumptions.presaleSharePct}
                onChange={(e) => patch({ presaleSharePct: Number(e.target.value) })}
                className="w-full accent-[#B8502A] cursor-pointer"
              />
              <div className="text-[10.5px] text-[#53524D]">
                Pretprodano:{' '}
                <strong className="font-mono text-[#141413]">
                  {formatCompactEur(
                    Math.round((investor.totalRevenueEur * assumptions.presaleSharePct) / 100),
                  )}
                </strong>{' '}
                od {formatCompactEur(investor.totalRevenueEur)}
              </div>
            </div>

            {/* Tranche milestones */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Tranše kupaca (Roh-bau / Stol. / Upor.)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <span className="text-[9.5px] text-[#7A7972] block">Roh-bau %</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={5}
                    value={assumptions.trancheRohBauPct}
                    onChange={(e) =>
                      patch({
                        trancheRohBauPct: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                  />
                </div>
                <div>
                  <span className="text-[9.5px] text-[#7A7972] block">Stolarija %</span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    step={5}
                    value={assumptions.trancheLockupPct}
                    onChange={(e) =>
                      patch({
                        trancheLockupPct: Math.max(
                          0,
                          Math.min(100 - assumptions.trancheRohBauPct, Number(e.target.value) || 0),
                        ),
                      })
                    }
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                  />
                </div>
                <div>
                  <span className="text-[9.5px] text-[#7A7972] block">Uporabna</span>
                  <div className="h-7 px-2 rounded-[4px] bg-[#EFECE6] border border-[#141413]/10 font-mono text-xs flex items-center text-[#53524D]">
                    {trancheHandoverPct}%
                  </div>
                </div>
              </div>
            </div>

            {/* Own Equity & Credit Interest */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                Vlastiti kapital &amp; Banka
              </div>
              <div className="grid grid-cols-[1fr_76px] gap-2">
                <div>
                  <span className="text-[9.5px] text-[#7A7972] block">Vlastiti ulog (€)</span>
                  <input
                    type="number"
                    min={0}
                    max={5000000}
                    step={20000}
                    value={assumptions.investorEquityEur}
                    onChange={(e) =>
                      patch({ investorEquityEur: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                  />
                </div>
                <div>
                  <span className="text-[9.5px] text-[#7A7972] block">Kamata %</span>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    step={0.2}
                    value={assumptions.creditInterestRatePct}
                    onChange={(e) =>
                      patch({ creditInterestRatePct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full h-7 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. EXECUTIVE KPI STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#B42318]/25">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                Maks. potrebni kapital (vrh)
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#B42318] tabular-nums">
                -{report.peakCapitalRequiredEur.toLocaleString('hr-HR')} €
              </div>
              <div className="mt-0.5 text-[11px] text-[#53524D]">
                Kritični mjesec:{' '}
                <strong className="font-mono text-[#141413]">
                  Mj. {report.peakCapitalMonthIndex} ({report.peakCapitalMonthLabel})
                </strong>
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#1B6B40]/25">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                Ušteda kapitala pretprodajom
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#1B6B40] tabular-nums">
                +{report.capitalSavedByPresaleEur.toLocaleString('hr-HR')} €
              </div>
              <div className="mt-0.5 text-[11px] text-[#53524D]">
                Bez pretprodaje vrh bi bio{' '}
                <span className="font-mono">
                  -{report.peakCapitalWithoutPresaleEur.toLocaleString('hr-HR')} €
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/12">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] flex items-center gap-1">
                <Landmark className="w-3 h-3 text-[#B8502A]" />
                Potrebna kreditna linija
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#141413] tabular-nums">
                {report.peakBankLoanDrawnEur.toLocaleString('hr-HR')} €
              </div>
              <div className="mt-0.5 text-[11px] text-[#53524D]">
                Kamata na povučeni dio:{' '}
                <strong className="font-mono text-[#141413]">
                  {report.estimatedBankInterestEur.toLocaleString('hr-HR')} €
                </strong>
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/12">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] flex items-center gap-1">
                <TrendingUp className="w-3 h-3 text-[#1B6B40]" />
                Trajanje &amp; Povrat novca
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#141413] tabular-nums">
                {report.totalMonths} mj.{' '}
                <span className="text-xs font-normal text-[#53524D]">
                  (gradnja {report.constructionMonths} mj.)
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#53524D]">
                Pozitivan saldo od:{' '}
                <strong className="font-mono text-[#1B6B40]">{report.paybackMonthLabel}</strong>
              </div>
            </div>
          </div>

          {/* 3. INTERACTIVE VISUAL GANTT CHART */}
          <section className="rounded-[5px] border border-[#141413]/12 bg-[#FCFBF8] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-[0.09em] font-semibold text-[#141413]">
                1. Gantogram izvođenja po fazama ({report.months[0]?.label} →{' '}
                {report.months[report.months.length - 1]?.label})
              </span>
              <div className="flex items-center gap-3 text-[10.5px] text-[#53524D]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#B8502A]" />
                  Aktivni radovi
                </span>
                {assumptions.respectZadarSummerBan && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-[#FDE68A] border border-[#D97706]/40" />
                    Ljetna zabrana ZD ({report.summerBanMonthsCount} mj.)
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#141413]/10">
                    <th className="text-left px-3 py-2 font-medium text-[#53524D] min-w-[235px]">
                      Faza gradnje
                    </th>
                    <th className="text-right px-2.5 py-2 font-mono font-medium text-[#53524D] min-w-[84px]">
                      Budžet
                    </th>
                    {report.months.map((m) => (
                      <th
                        key={m.monthIndex}
                        onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                        className={`px-1 py-1.5 text-center font-mono text-[9.5px] min-w-[36px] cursor-pointer transition ${
                          hoveredMonth === m.monthIndex
                            ? 'bg-[#B8502A]/15 text-[#B8502A] font-bold'
                            : m.isSummerBan
                              ? 'bg-[#FEF3C7]/70 text-[#92400E]'
                              : 'text-[#7A7972]'
                        }`}
                      >
                        <div>{m.label.split(' ')[0]}</div>
                        <div className="text-[8.5px] opacity-70">M{m.monthIndex}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141413]/8">
                  {report.ganttTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F6F5F1]/60">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-[#141413] flex items-center gap-1.5">
                          <span
                            className="font-mono text-[9.5px] px-1.5 py-0.5 rounded text-white"
                            style={{ backgroundColor: t.colorHex }}
                          >
                            {t.code}
                          </span>
                          <span className="truncate">{t.label}</span>
                        </div>
                        <div className="text-[10px] text-[#7A7972] truncate mt-0.5">{t.subtitle}</div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-[11px] font-medium text-[#141413] whitespace-nowrap">
                        {formatCompactEur(t.costEur)}
                      </td>
                      {report.months.map((m) => {
                        const isActive = t.activeMonths.includes(m.monthIndex);
                        const isPaused = t.pausedSummerMonths.includes(m.monthIndex);
                        return (
                          <td
                            key={m.monthIndex}
                            onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                            className={`px-0.5 py-2 border-l border-[#141413]/5 ${
                              m.isSummerBan && !isActive ? 'bg-[#FEF3C7]/35' : ''
                            }`}
                          >
                            {isActive && (
                              <div
                                className="h-4 rounded-[2px] w-full"
                                style={{ backgroundColor: t.colorHex }}
                                title={`${t.label} · ${m.label}`}
                              />
                            )}
                            {isPaused && (
                              <div
                                className="h-4 rounded-[2px] w-full bg-[#FDE68A] border border-[#D97706]/40 flex items-center justify-center text-[8px] font-mono text-[#92400E]"
                                title={`Zadar ljetna zabrana vanjskih radova (${m.label})`}
                              >
                                Z
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. INTERACTIVE SVG MONTHLY CASH-FLOW & CUMULATIVE CURVE */}
          <section className="rounded-[5px] border border-[#141413]/12 bg-[#FCFBF8] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-[0.09em] font-semibold text-[#141413]">
                2. Mjesečni Cash-Flow graf (Odljevi vs. Kapare kupaca &amp; Kumulativni saldo)
              </span>
              {inspectedRow && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                  <span className="font-sans font-semibold text-[#141413]">
                    Mj. {inspectedRow.monthIndex} ({inspectedRow.label})
                    {inspectedRow.milestoneLabel ? ` · ${inspectedRow.milestoneLabel}` : ''}
                  </span>
                  <span className="text-[#B42318]">
                    Odljev: -{inspectedRow.totalOutflowEur.toLocaleString('hr-HR')} €
                  </span>
                  <span className="text-[#1B6B40]">
                    Priljev: +{inspectedRow.totalInflowEur.toLocaleString('hr-HR')} €
                  </span>
                  <span className="font-semibold text-[#141413]">
                    Saldo: {inspectedRow.cumulativeCashflowEur.toLocaleString('hr-HR')} €
                  </span>
                </div>
              )}
            </div>

            <div className="p-3 overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[680px] h-auto select-none"
              >
                {/* Horizontal gridlines */}
                {[maxVal, maxVal * 0.5, 0, minVal * 0.5, minVal].map((gv, i) => {
                  const gy = yOf(gv);
                  return (
                    <g key={i}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={gy}
                        y2={gy}
                        stroke={gv === 0 ? '#141413' : '#141413'}
                        strokeOpacity={gv === 0 ? 0.35 : 0.08}
                        strokeWidth={gv === 0 ? 1.2 : 1}
                      />
                      <text
                        x={padL - 8}
                        y={gy + 3.5}
                        textAnchor="end"
                        fill="#7A7972"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {formatCompactEur(gv)}
                      </text>
                    </g>
                  );
                })}

                {/* Investor Own Equity Threshold Line */}
                {assumptions.investorEquityEur > 0 && equityLineY > padT && equityLineY < chartH - padB && (
                  <g>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={equityLineY}
                      y2={equityLineY}
                      stroke="#B8502A"
                      strokeWidth={1}
                      strokeDasharray="4 4"
                      strokeOpacity={0.65}
                    />
                    <text
                      x={chartW - padR - 4}
                      y={equityLineY - 4}
                      textAnchor="end"
                      fill="#B8502A"
                      fontSize="9.5"
                      fontFamily="monospace"
                    >
                      Granica vlastitog kapitala (-{formatCompactEur(assumptions.investorEquityEur)})
                    </text>
                  </g>
                )}

                {/* Monthly Outflow & Inflow Bars */}
                {report.months.map((m, i) => {
                  const cx = xOf(i);
                  const outY = yOf(-m.totalOutflowEur);
                  const outH = Math.max(0, outY - zeroY);
                  const inY = yOf(m.totalInflowEur);
                  const inH = Math.max(0, zeroY - inY);
                  const isHov = hoveredMonth === m.monthIndex;

                  return (
                    <g
                      key={m.monthIndex}
                      onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                      className="cursor-pointer"
                    >
                      {isHov && (
                        <rect
                          x={cx - barW}
                          y={padT}
                          width={barW * 2}
                          height={innerH}
                          fill="#141413"
                          fillOpacity={0.04}
                        />
                      )}
                      {outH > 0.5 && (
                        <rect
                          x={cx - barW / 2}
                          y={zeroY}
                          width={barW}
                          height={outH}
                          fill="#B42318"
                          fillOpacity={isHov ? 0.52 : 0.28}
                          rx={1.5}
                        />
                      )}
                      {inH > 0.5 && (
                        <rect
                          x={cx - barW / 2}
                          y={inY}
                          width={barW}
                          height={inH}
                          fill="#1B6B40"
                          fillOpacity={isHov ? 0.62 : 0.36}
                          rx={1.5}
                        />
                      )}
                      <text
                        x={cx}
                        y={chartH - 12}
                        textAnchor="middle"
                        fill={isHov ? '#B8502A' : '#7A7972'}
                        fontWeight={isHov ? '700' : '400'}
                        fontSize="9.5"
                        fontFamily="monospace"
                      >
                        M{m.monthIndex}
                      </text>
                    </g>
                  );
                })}

                {/* Counterfactual: Cumulative Curve WITHOUT Pre-sales (dashed) */}
                {assumptions.presaleSharePct > 0 && (
                  <polyline
                    fill="none"
                    stroke="#7A7972"
                    strokeWidth={1.6}
                    strokeDasharray="4 4"
                    points={noPresaleLinePoints}
                  />
                )}

                {/* Main Cumulative Cash-Flow Curve */}
                <polyline
                  fill="none"
                  stroke="#141413"
                  strokeWidth={2.4}
                  points={cumLinePoints}
                />

                {/* Peak Capital Point Marker */}
                {(() => {
                  const pIdx = report.peakCapitalMonthIndex - 1;
                  const pRow = report.months[pIdx];
                  if (!pRow) return null;
                  const px = xOf(pIdx);
                  const py = yOf(pRow.cumulativeCashflowEur);
                  return (
                    <g>
                      <circle cx={px} cy={py} r={5} fill="#B42318" stroke="#FCFBF8" strokeWidth={2} />
                      <text
                        x={Math.min(chartW - 95, Math.max(padL + 60, px))}
                        y={Math.min(chartH - padB - 6, py + 15)}
                        textAnchor="middle"
                        fill="#B42318"
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        VRH {formatCompactEur(pRow.cumulativeCashflowEur)}
                      </text>
                    </g>
                  );
                })()}
              </svg>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-center gap-5 pt-2 text-[10.5px] text-[#53524D]">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-[#141413]" />
                  Kumulativni Cash-Flow (s pretprodajom {assumptions.presaleSharePct}%)
                </span>
                {assumptions.presaleSharePct > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-4 border-b border-dashed border-[#7A7972]" />
                    Bez pretprodaje (0%)
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1B6B40]/50" />
                  Mjesečni priljevi (prodaja)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#B42318]/45" />
                  Mjesečni odljevi (gradnja)
                </span>
              </div>
            </div>
          </section>

          {/* 5. EXPANDABLE MONTHLY LEDGER TABLE */}
          <section className="rounded-[5px] border border-[#141413]/12 bg-[#FCFBF8] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowLedger((v) => !v)}
              className="w-full px-4 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex items-center justify-between cursor-pointer"
            >
              <span className="text-[10.5px] font-mono uppercase tracking-[0.09em] font-semibold text-[#141413]">
                3. Mjesečna tablica novčanog toka ({report.months.length} mjeseci)
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#53524D] transition-transform ${showLedger ? 'rotate-180' : ''}`}
              />
            </button>

            {showLedger && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#FAF9F6] border-b border-[#141413]/10 text-[#53524D]">
                      <th className="text-left px-3 py-2 font-medium">Mjesec</th>
                      <th className="text-left px-3 py-2 font-medium">Prekretnica / Status</th>
                      <th className="text-right px-3 py-2 font-mono font-medium">Odljev</th>
                      <th className="text-right px-3 py-2 font-mono font-medium">Priljev</th>
                      <th className="text-right px-3 py-2 font-mono font-medium">Mjesečni neto</th>
                      <th className="text-right px-3 py-2 font-mono font-medium">Kumulativno</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#141413]/8">
                    {report.months.map((m) => {
                      const isPeak = m.monthIndex === report.peakCapitalMonthIndex;
                      return (
                        <tr
                          key={m.monthIndex}
                          onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                          className={`${
                            isPeak
                              ? 'bg-[#B42318]/[0.06]'
                              : m.totalInflowEur > 0
                                ? 'bg-[#1B6B40]/[0.05]'
                                : 'hover:bg-[#F6F5F1]'
                          }`}
                        >
                          <td className="px-3 py-1.5 font-mono font-medium whitespace-nowrap">
                            Mj. {m.monthIndex} · {m.label}
                          </td>
                          <td className="px-3 py-1.5 text-[#53524D]">
                            {m.milestoneLabel ? (
                              <span className="font-medium text-[#141413]">{m.milestoneLabel}</span>
                            ) : m.isSummerBan ? (
                              <span className="text-[#92400E]">Ljetna stanka vanjskih radova (ZD)</span>
                            ) : (
                              'Izvođenje radova'
                            )}
                            {isPeak && (
                              <span className="ml-2 text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-[#B42318]/15 text-[#B42318] font-semibold">
                                VRH KAPITALA
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[#B42318]">
                            {m.totalOutflowEur > 0
                              ? `-${m.totalOutflowEur.toLocaleString('hr-HR')} €`
                              : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[#1B6B40] font-medium">
                            {m.totalInflowEur > 0
                              ? `+${m.totalInflowEur.toLocaleString('hr-HR')} €`
                              : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-[#53524D]">
                            {m.netCashflowEur >= 0 ? '+' : ''}
                            {m.netCashflowEur.toLocaleString('hr-HR')} €
                          </td>
                          <td
                            className={`px-3 py-1.5 text-right font-mono font-semibold ${
                              m.cumulativeCashflowEur >= 0 ? 'text-[#1B6B40]' : 'text-[#141413]'
                            }`}
                          >
                            {m.cumulativeCashflowEur.toLocaleString('hr-HR')} €
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
