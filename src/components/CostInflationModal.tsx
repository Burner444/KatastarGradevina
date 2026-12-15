import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Flame,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import { computeProjectCashflow, type CashflowAssumptions } from '../engine/cashflow';
import {
  buildPriceOverridesFromInflation,
  computeCostInflationReport,
  DEFAULT_INFLATION_ASSUMPTIONS,
  type CostInflationAssumptions,
} from '../engine/costInflation';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

interface CostInflationModalProps {
  config: BuildingConfig;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  cashflowAssumptions: CashflowAssumptions;
  onApplyInflationToBom?: (overrides: Record<string, number>) => void;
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

export const CostInflationModal: React.FC<CostInflationModalProps> = ({
  config,
  bom,
  investor,
  zadarZone,
  cashflowAssumptions,
  onApplyInflationToBom,
  onClose,
}) => {
  const [assumptions, setAssumptions] = useState<CostInflationAssumptions>(
    DEFAULT_INFLATION_ASSUMPTIONS,
  );
  const [appliedToast, setAppliedToast] = useState(false);

  const cashflowReport = useMemo(
    () => computeProjectCashflow(config, bom, investor, cashflowAssumptions),
    [config, bom, investor, cashflowAssumptions],
  );

  const report = useMemo(
    () => computeCostInflationReport(bom, investor, cashflowReport, assumptions),
    [bom, investor, cashflowReport, assumptions],
  );

  const patch = (p: Partial<CostInflationAssumptions>) =>
    setAssumptions((prev) => ({ ...prev, ...p }));

  // SVG Sensitivity Chart (-10% .. +25%)
  const chartW = 820;
  const chartH = 215;
  const padL = 66;
  const padR = 22;
  const padT = 18;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const profits = report.curve.map((p) => p.netProfitEur);
  const minP = Math.min(-25_000, ...profits) * 1.12;
  const maxP = Math.max(40_000, ...profits) * 1.12;
  const spanP = Math.max(1, maxP - minP);

  const xOfPct = (pct: number) => padL + ((pct + 10) / 35) * innerW;
  const yOfEur = (eur: number) => padT + ((maxP - eur) / spanP) * innerH;
  const zeroY = yOfEur(0);

  const profitPoly = report.curve
    .map((pt) => `${xOfPct(pt.inflationPct).toFixed(1)},${yOfEur(pt.netProfitEur).toFixed(1)}`)
    .join(' ');

  const currentX = xOfPct(Math.max(-10, Math.min(25, report.effectiveConstructionDeltaPct)));
  const currentY = yOfEur(report.adjustedNetProfitEur);
  const breakEvenInRange =
    report.breakEvenInflationPct >= -10 && report.breakEvenInflationPct <= 25;
  const breakEvenX = xOfPct(report.breakEvenInflationPct);

  const alarmColors =
    report.alarmSeverity === 'danger'
      ? 'bg-[#C83E2B]/12 border-[#C83E2B]/45 text-[#C83E2B]'
      : report.alarmSeverity === 'warning'
        ? 'bg-[#D97706]/12 border-[#D97706]/45 text-[#B45309]'
        : 'bg-[#1B6B40]/10 border-[#1B6B40]/35 text-[#1B6B40]';

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-5">
      <div className="w-full max-w-[1160px] h-[92vh] max-h-[860px] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-[0_28px_80px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4 text-[#D4522E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold tracking-[-0.015em] truncate">
                Cjenovni alarmi &amp; Indeks inflacije materijala (Zadar)
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {config.projectName} · {ZADAR_ZONES[zadarZone].name} · Test osjetljivosti (-10% do +25%) i točka pucanja profita (Break-Even)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAssumptions(DEFAULT_INFLATION_ASSUMPTIONS)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#141413]/40 text-xs font-medium transition cursor-pointer"
              title="Vrati sve klizače na 0%"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset 0%</span>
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
          {/* 1. LIVE ALARM BANNER */}
          <div className={`p-3.5 rounded-[6px] border flex flex-col md:flex-row md:items-center justify-between gap-3 ${alarmColors}`}>
            <div className="flex items-start gap-2.5">
              {report.alarmSeverity === 'danger' ? (
                <AlertOctagon className="w-5 h-5 shrink-0 mt-0.5" />
              ) : report.alarmSeverity === 'warning' ? (
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-display text-sm font-bold text-[#141413]">
                  {report.alarmTitle}
                </div>
                <p className="text-[11.5px] text-[#53524D] mt-0.5">{report.alarmMessage}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
              <div className="px-3 py-1.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/12 text-center">
                <div className="text-[9px] uppercase text-[#7A7972]">Točka pucanja</div>
                <div className="text-sm font-bold text-[#C83E2B]">
                  {report.breakEvenInflationPct >= 0 ? '+' : ''}
                  {report.breakEvenInflationPct.toFixed(1)}%
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/12 text-center">
                <div className="text-[9px] uppercase text-[#7A7972]">Prag 15% ROI</div>
                <div className="text-sm font-bold text-[#D97706]">
                  {report.roi15ThresholdPct >= 0 ? '+' : ''}
                  {report.roi15ThresholdPct.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>

          {/* 2. TOP 4 LIVE IMPACT KPI CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Novi troškovnik (s PDV)</div>
              <div className="font-display text-lg font-bold mt-0.5 tabular-nums">
                {fmtEur(report.adjustedConstructionGrandTotalEur)}
              </div>
              <div
                className={`text-[11px] font-mono font-semibold ${
                  report.costDeltaEur > 0 ? 'text-[#C83E2B]' : report.costDeltaEur < 0 ? 'text-[#1B6B40]' : 'text-[#7A7972]'
                }`}
              >
                {report.costDeltaEur >= 0 ? '+' : ''}
                {fmtEur(report.costDeltaEur)} ({report.effectiveConstructionDeltaPct >= 0 ? '+' : ''}
                {report.effectiveConstructionDeltaPct}%)
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Novi neto profit</div>
              <div
                className={`font-display text-lg font-bold mt-0.5 tabular-nums ${
                  report.adjustedNetProfitEur > 0 ? 'text-[#1B6B40]' : 'text-[#C83E2B]'
                }`}
              >
                {report.adjustedNetProfitEur >= 0 ? '+' : ''}
                {fmtEur(report.adjustedNetProfitEur)}
              </div>
              <div className="text-[11px] font-mono text-[#7A7972]">
                Osnovni: {fmtCompact(report.baseNetProfitEur)}
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Novi ROI investicije</div>
              <div
                className={`font-display text-lg font-bold mt-0.5 tabular-nums ${
                  report.adjustedRoiPct >= 15
                    ? 'text-[#1B6B40]'
                    : report.adjustedRoiPct > 0
                      ? 'text-[#D97706]'
                      : 'text-[#C83E2B]'
                }`}
              >
                {report.adjustedRoiPct.toFixed(1)}%
              </div>
              <div className="text-[11px] font-mono text-[#7A7972]">
                Osnovni: {report.baseRoiPct.toFixed(1)}%
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Cash-Flow vršni kapital</div>
              <div className="font-display text-lg font-bold mt-0.5 tabular-nums">
                {fmtEur(report.adjustedPeakCapitalEur)}
              </div>
              <div
                className={`text-[11px] font-mono font-semibold ${
                  report.extraLiquidityNeededEur > 0 ? 'text-[#C83E2B]' : 'text-[#1B6B40]'
                }`}
              >
                {report.extraLiquidityNeededEur >= 0 ? '+' : ''}
                {fmtEur(report.extraLiquidityNeededEur)} likvidnosti
              </div>
            </div>
          </div>

          {/* 3. MASTER & CATEGORY SLIDERS + QUICK ZADAR MARKET SCENARIOS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 p-4 rounded-[6px] bg-[#F6F5F1] border border-[#141413]/10 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  Globalni indeks inflacije gradnje
                </span>
                <span className="font-mono text-sm font-bold text-[#D4522E]">
                  {assumptions.globalDeltaPct >= 0 ? '+' : ''}
                  {assumptions.globalDeltaPct}%
                </span>
              </div>
              <input
                type="range"
                min={-10}
                max={25}
                step={1}
                value={assumptions.globalDeltaPct}
                onChange={(e) => patch({ globalDeltaPct: Number(e.target.value) })}
                className="w-full accent-[#D4522E] cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono">
                {[
                  { label: 'Povoljna zima (-8%)', patchObj: { globalDeltaPct: -8, concreteRebarDeltaPct: 0, masonryRoofFacadeDeltaPct: 0, windowsDeltaPct: 0, laborHvacDeltaPct: 0 } },
                  { label: 'Baza (0%)', patchObj: DEFAULT_INFLATION_ASSUMPTIONS },
                  { label: 'Sezonski skok (+10%)', patchObj: { globalDeltaPct: 6, concreteRebarDeltaPct: 4, masonryRoofFacadeDeltaPct: 2, windowsDeltaPct: 3, laborHvacDeltaPct: 6 } },
                  { label: 'Šok čelika & ruku (+18%)', patchObj: { globalDeltaPct: 12, concreteRebarDeltaPct: 10, masonryRoofFacadeDeltaPct: 4, windowsDeltaPct: 6, laborHvacDeltaPct: 8 } },
                ].map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    onClick={() => setAssumptions(sc.patchObj)}
                    className="px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#D4522E] transition cursor-pointer"
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              {/* 4 Granular Zadar Material & Labor Sliders */}
              <div className="pt-2 border-t border-[#141413]/10 space-y-2.5 text-xs">
                {(
                  [
                    { key: 'concreteRebarDeltaPct', bucketIdx: 0 },
                    { key: 'masonryRoofFacadeDeltaPct', bucketIdx: 1 },
                    { key: 'windowsDeltaPct', bucketIdx: 2 },
                    { key: 'laborHvacDeltaPct', bucketIdx: 3 },
                  ] as const
                ).map(({ key, bucketIdx }) => {
                  const b = report.buckets[bucketIdx];
                  const val = assumptions[key];
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#141413] truncate">
                          {b.label}{' '}
                          <span className="text-[10px] font-mono text-[#7A7972]">({b.sharePct}%)</span>
                        </span>
                        <span className="font-mono text-[11px] shrink-0">
                          <strong className={b.deltaInclVatEur > 0 ? 'text-[#C83E2B]' : b.deltaInclVatEur < 0 ? 'text-[#1B6B40]' : 'text-[#53524D]'}>
                            {b.effectiveDeltaPct >= 0 ? '+' : ''}
                            {b.effectiveDeltaPct}% ({b.deltaInclVatEur >= 0 ? '+' : ''}
                            {fmtCompact(b.deltaInclVatEur)})
                          </strong>
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-10}
                        max={20}
                        step={1}
                        value={val}
                        onChange={(e) => patch({ [key]: Number(e.target.value) })}
                        className="w-full accent-[#D4522E] cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: BREAK-EVEN SENSITIVITY SVG CHART */}
            <div className="lg:col-span-7 p-4 rounded-[6px] bg-[#FCFBF8] border border-[#141413]/12 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-[#D4522E]" />
                    Krivulja neto profita &amp; Točka pucanja (-10% → +25%)
                  </div>
                  <span className="text-[10.5px] font-mono text-[#53524D]">
                    Cijena/m²: <strong>{report.adjustedCostPerM2Eur.toLocaleString('hr-HR')} €/m²</strong>
                  </span>
                </div>
                <p className="text-[11px] text-[#7A7972] mt-0.5">
                  Crvena vodoravna linija označava 0 € profita (Break-Even). Pomicanjem klizača odmah vidiš pomak točke rizika.
                </p>
              </div>

              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[460px] h-auto">
                  {/* Zero Profit Line */}
                  <line
                    x1={padL}
                    y1={zeroY}
                    x2={chartW - padR}
                    y2={zeroY}
                    stroke="#C83E2B"
                    strokeWidth={1.3}
                    strokeDasharray="5 4"
                  />
                  <text
                    x={padL - 8}
                    y={zeroY + 3}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="#C83E2B"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    0 €
                  </text>

                  {/* Top & Bottom Y Labels */}
                  <text
                    x={padL - 8}
                    y={padT + 8}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="currentColor"
                    opacity={0.55}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {fmtCompact(maxP)}
                  </text>
                  <text
                    x={padL - 8}
                    y={chartH - padB}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="currentColor"
                    opacity={0.55}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {fmtCompact(minP)}
                  </text>

                  {/* X-Axis Grid & Labels */}
                  {[-10, -5, 0, 5, 10, 15, 20, 25].map((pct) => {
                    const x = xOfPct(pct);
                    return (
                      <g key={pct}>
                        <line
                          x1={x}
                          y1={padT}
                          x2={x}
                          y2={chartH - padB}
                          stroke="currentColor"
                          strokeOpacity={pct === 0 ? 0.25 : 0.08}
                        />
                        <text
                          x={x}
                          y={chartH - 10}
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="currentColor"
                          opacity={0.65}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {pct > 0 ? `+${pct}%` : `${pct}%`}
                        </text>
                      </g>
                    );
                  })}

                  {/* Profit Curve */}
                  <polyline
                    fill="none"
                    stroke="#D4522E"
                    strokeWidth={2.6}
                    points={profitPoly}
                  />

                  {/* Break-Even Marker */}
                  {breakEvenInRange && (
                    <g>
                      <line
                        x1={breakEvenX}
                        y1={padT}
                        x2={breakEvenX}
                        y2={chartH - padB}
                        stroke="#C83E2B"
                        strokeOpacity={0.55}
                        strokeDasharray="3 3"
                      />
                      <circle cx={breakEvenX} cy={zeroY} r={5} fill="#C83E2B" />
                      <text
                        x={Math.min(chartW - 90, breakEvenX + 7)}
                        y={zeroY - 8}
                        fontSize="10"
                        fill="#C83E2B"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        Break-Even +{report.breakEvenInflationPct}%
                      </text>
                    </g>
                  )}

                  {/* Active Simulated Scenario Dot */}
                  <circle
                    cx={currentX}
                    cy={currentY}
                    r={6}
                    fill={report.adjustedNetProfitEur > 0 ? '#1B6B40' : '#C83E2B'}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                </svg>
              </div>

              <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#53524D] flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-[#D4522E]" />
                  <span>
                    Preostala sigurnosna rezerva do gubitka:{' '}
                    <strong className="font-mono text-[#141413]">
                      {report.safetyBufferPct >= 0 ? '+' : ''}
                      {report.safetyBufferPct.toFixed(1)}%
                    </strong>
                  </span>
                </span>
                {onApplyInflationToBom && (
                  <button
                    type="button"
                    onClick={() => {
                      const overrides = buildPriceOverridesFromInflation(bom, assumptions);
                      onApplyInflationToBom(overrides);
                      setAppliedToast(true);
                      window.setTimeout(() => setAppliedToast(false), 3000);
                    }}
                    className="px-3 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-semibold transition cursor-pointer"
                  >
                    {appliedToast
                      ? 'Primijenjeno na troškovnik!'
                      : 'Primijeni ovaj indeks u Troškovnik'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#7A7972]">
            Komunalni i vodni doprinosi (F0) ostaju fiksni — inflacija se primjenjuje na materijal, rad i PDV 25%.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium transition cursor-pointer"
          >
            Zatvori
          </button>
        </div>
      </div>
    </div>
  );
};
