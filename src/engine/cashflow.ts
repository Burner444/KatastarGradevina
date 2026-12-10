import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';
import { ZADAR_ZONES } from './bom';
import type { InvestorFeasibilityReport } from './investor';

export interface CashflowAssumptions {
  /** Calendar start month 1..12 (default 10 = Listopad, right after Zadar tourist season) */
  startMonth: number;
  startYear: number;
  /** Respect Zadar coastal municipal construction ban on heavy exterior works (15.06. - 15.09.) */
  respectZadarSummerBan: boolean;
  /** Share of apartments/units sold in pre-construction (0..100%) */
  presaleSharePct: number;
  /** Tranche 1: Paid upon Roh-bau (F5) completion (%) */
  trancheRohBauPct: number;
  /** Tranche 2: Paid upon Windows & Facade (F6-F7) lock-up (%) */
  trancheLockupPct: number;
  /** Investor's own equity cash contribution (% of peak capital) */
  investorEquityEur: number;
  /** Bank construction credit line annual interest rate (%) */
  creditInterestRatePct: number;
}

export interface GanttTask {
  id: string;
  code: string;
  label: string;
  subtitle: string;
  phaseIds: number[];
  /** 1-based month indices */
  startMonth: number;
  endMonth: number;
  activeMonths: number[];
  pausedSummerMonths: number[];
  costEur: number;
  colorHex: string;
  isCriticalPath: boolean;
}

export interface MonthlyCashflowRow {
  monthIndex: number; // 1..N
  calendarMonth: number; // 1..12
  calendarYear: number;
  label: string; // e.g. "Lis 26"
  isSummerBan: boolean;
  landOutflowEur: number;
  permitsOutflowEur: number;
  constructionOutflowEur: number;
  softOutflowEur: number;
  totalOutflowEur: number;
  presaleInflowEur: number;
  finalSalesInflowEur: number;
  totalInflowEur: number;
  netCashflowEur: number;
  cumulativeCashflowEur: number;
  cumulativeWithoutPresaleEur: number;
  milestoneLabel?: string;
}

export interface ProjectCashflowReport {
  assumptions: CashflowAssumptions;
  ganttTasks: GanttTask[];
  months: MonthlyCashflowRow[];
  totalMonths: number;
  constructionMonths: number;
  summerBanMonthsCount: number;
  /** Maximum negative cumulative cash balance (positive EUR number showing required funding!) */
  peakCapitalRequiredEur: number;
  peakCapitalMonthIndex: number;
  peakCapitalMonthLabel: string;
  /** Peak capital if 0% pre-sales occurred */
  peakCapitalWithoutPresaleEur: number;
  capitalSavedByPresaleEur: number;
  /** Exact month cumulative cash-flow crosses back >= 0 */
  paybackMonthIndex: number | null;
  paybackMonthLabel: string;
  /** Drawn bank credit line peak (above investorEquityEur) */
  peakBankLoanDrawnEur: number;
  /** Realistic monthly-compounded interest on drawn bank credit line */
  estimatedBankInterestEur: number;
  totalOutflowsEur: number;
  totalInflowsEur: number;
  endingNetCashEur: number;
}

const HR_MONTH_SHORT = [
  'Sij',
  'Velj',
  'Ožu',
  'Tra',
  'Svi',
  'Lip',
  'Srp',
  'Kol',
  'Ruj',
  'Lis',
  'Stu',
  'Pro',
];

export function getDefaultCashflowAssumptions(
  config: BuildingConfig,
  investor: InvestorFeasibilityReport,
): CashflowAssumptions {
  const isMulti = Boolean(config.multiUnit?.enabled);
  const estEquity = Math.round(investor.landCostEur + investor.totalInvestmentEur * 0.12);
  return {
    startMonth: 10, // Listopad — optimal start in Zadar after summer construction ban!
    startYear: 2026,
    respectZadarSummerBan: config.climateZone === 'coastal',
    presaleSharePct: isMulti ? 65 : 0,
    trancheRohBauPct: 20,
    trancheLockupPct: 30,
    investorEquityEur: Math.max(80000, Math.round(estEquity / 10000) * 10000),
    creditInterestRatePct: 5.4,
  };
}

function monthMeta(startMonth: number, startYear: number, offsetZeroBased: number) {
  const total = startMonth - 1 + offsetZeroBased;
  const calYear = startYear + Math.floor(total / 12);
  const calMonth = (total % 12) + 1; // 1..12
  const shortYear = String(calYear).slice(-2);
  return {
    calendarMonth: calMonth,
    calendarYear: calYear,
    label: `${HR_MONTH_SHORT[calMonth - 1]} ${shortYear}`,
    // Zadar coastal ban on heavy structural/earthworks: July & August (15.06.-15.09. -> 2 full summer months)
    isSummerBan: calMonth === 7 || calMonth === 8,
  };
}

/**
 * Allocates `workMonths` active months starting at `startIdx` (1-based),
 * skipping July & August if `pauseOnSummerBan` is true.
 */
function scheduleWorkMonths(
  startIdx: number,
  workMonths: number,
  pauseOnSummerBan: boolean,
  startMonth: number,
  startYear: number,
): { activeMonths: number[]; pausedSummerMonths: number[]; endMonth: number } {
  const activeMonths: number[] = [];
  const pausedSummerMonths: number[] = [];
  let cursor = startIdx;

  while (activeMonths.length < workMonths) {
    const meta = monthMeta(startMonth, startYear, cursor - 1);
    if (pauseOnSummerBan && meta.isSummerBan) {
      pausedSummerMonths.push(cursor);
    } else {
      activeMonths.push(cursor);
    }
    cursor++;
    if (cursor > 72) break;
  }

  return {
    activeMonths,
    pausedSummerMonths,
    endMonth: activeMonths[activeMonths.length - 1] ?? startIdx,
  };
}

/**
 * Builds a dynamic Croatian Gantt construction schedule (F0 -> F8 + Handover)
 * and full monthly investor Cash-Flow model with pre-sale tranches and Zadar summer ban awareness.
 */
export function computeProjectCashflow(
  config: BuildingConfig,
  bom: BomReport,
  investor: InvestorFeasibilityReport,
  assumptions: CashflowAssumptions,
): ProjectCashflowReport {
  const isMulti = Boolean(config.multiUnit?.enabled);
  const hasUnderground = Boolean(config.multiUnit?.enabled && config.multiUnit.hasUndergroundGarage);
  const isFastPrefab =
    config.masonry.startsWith('clt_') ||
    config.masonry === 'timber_frame_210' ||
    config.masonry.startsWith('steel_pir_');

  const gross = Math.max(80, bom.grossAreaM2);
  const floors = config.floors;

  // Phase costs including VAT where applicable (Phases 1..8 have 25% VAT in turnkey)
  const phaseCostWithVat = (phaseIds: number[]) => {
    const base = bom.items
      .filter((it) => phaseIds.includes(it.phase))
      .reduce((s, it) => s + (it.vatExempt ? it.totalEur : Math.round(it.totalEur * 1.25)), 0);
    return base;
  };

  // Realistic Croatian / Zadar task durations (months)
  const permitWorkM = isMulti ? 4 : 3;
  const excavationWorkM = hasUnderground ? 3 : config.hasBasement ? 2 : 1;
  const rawRohBauM = Math.max(
    2,
    Math.round((floors * 0.95 + gross / 420) * (isFastPrefab ? 0.65 : 1.0)),
  );
  const rohBauWorkM = Math.min(8, rawRohBauM);
  const facadeWindowWorkM = Math.max(2, Math.min(4, Math.round(1.5 + gross / 550)));
  const interiorWorkM = Math.max(3, Math.min(6, Math.round(2.4 + floors * 0.45 + gross / 650)));
  const handoverWorkM = isMulti ? 2 : 1;

  const ban = assumptions.respectZadarSummerBan;

  // Task 0: Land Purchase + Permits & Zadar Contributions (not blocked by summer ban!)
  const t0Sched = scheduleWorkMonths(1, permitWorkM, false, assumptions.startMonth, assumptions.startYear);

  // Task 1: Karst Excavation, Foundations & Underground Garage (blocked by Zadar summer ban!)
  const t1Start = t0Sched.endMonth + 1;
  const t1Sched = scheduleWorkMonths(t1Start, excavationWorkM, ban, assumptions.startMonth, assumptions.startYear);

  // Task 2: Structure, Slabs, Core & Roof — Roh-bau (blocked by Zadar summer ban!)
  const t2Start = t1Sched.endMonth + 1;
  const t2Sched = scheduleWorkMonths(t2Start, rohBauWorkM, ban, assumptions.startMonth, assumptions.startYear);

  // Task 3: Windows & Facade — Visoki Roh-bau (starts cleanly right after Roh-bau; exterior scaffolding paused in summer ban if coastal)
  const t3Start = t2Sched.endMonth + 1;
  const t3Sched = scheduleWorkMonths(t3Start, facadeWindowWorkM, ban, assumptions.startMonth, assumptions.startYear);

  // Task 4: MEP, Interior Finishes, Lift & Landscaping (overlaps final month of Facade; interior work permitted during summer!)
  const t4Start = Math.max(t2Sched.endMonth + 1, t3Sched.endMonth - (facadeWindowWorkM >= 3 ? 1 : 0));
  const t4Sched = scheduleWorkMonths(t4Start, interiorWorkM, false, assumptions.startMonth, assumptions.startYear);

  // Task 5: Technical Inspection, Uporabna dozvola & Handover
  const t5Start = Math.max(t3Sched.endMonth, t4Sched.endMonth) + 1;
  const t5Sched = scheduleWorkMonths(t5Start, handoverWorkM, false, assumptions.startMonth, assumptions.startYear);

  const ganttTasks: GanttTask[] = [
    {
      id: 't-permits',
      code: 'F0',
      label: 'Zemljište, projekt & dozvole ZD',
      subtitle: 'Glavni projekt, komunalni/vodni doprinos, HEP',
      phaseIds: [0],
      startMonth: 1,
      endMonth: t0Sched.endMonth,
      activeMonths: t0Sched.activeMonths,
      pausedSummerMonths: [],
      costEur: investor.landCostEur + bom.permitsAndUtilitiesEur,
      colorHex: '#53524D',
      isCriticalPath: true,
    },
    {
      id: 't-excavation',
      code: 'F1–F2',
      label: hasUnderground ? 'Iskop krša & Podzemna garaža' : 'Iskop, temelji & hidroizolacija',
      subtitle: hasUnderground
        ? `AB garaža (${config.multiUnit?.garageSpaces} GPM) + bijela kada`
        : 'Temelji, armatura B500B, XPS',
      phaseIds: [1, 2],
      startMonth: t1Start,
      endMonth: t1Sched.endMonth,
      activeMonths: t1Sched.activeMonths,
      pausedSummerMonths: t1Sched.pausedSummerMonths,
      costEur: phaseCostWithVat([1, 2]),
      colorHex: '#8C6239',
      isCriticalPath: true,
    },
    {
      id: 't-rohbau',
      code: 'F3–F5',
      label: 'Nosiva konstrukcija & krov (Roh-bau)',
      subtitle: `${floors} etaže${isMulti ? ' + stubišne jezgre' : ''}${isFastPrefab ? ' (brza montaža)' : ''}`,
      phaseIds: [3, 4, 5],
      startMonth: t2Start,
      endMonth: t2Sched.endMonth,
      activeMonths: t2Sched.activeMonths,
      pausedSummerMonths: t2Sched.pausedSummerMonths,
      costEur: phaseCostWithVat([3, 4, 5]),
      colorHex: '#B8502A',
      isCriticalPath: true,
    },
    {
      id: 't-lockup',
      code: 'F6–F7',
      label: 'Stolarija & ETICS fasada (Visoki roh-bau)',
      subtitle: 'Zatvaranje objekta, sjenila, fasadna skela',
      phaseIds: [6, 7],
      startMonth: t3Start,
      endMonth: t3Sched.endMonth,
      activeMonths: t3Sched.activeMonths,
      pausedSummerMonths: t3Sched.pausedSummerMonths,
      costEur: phaseCostWithVat([6, 7]),
      colorHex: '#3B6E8C',
      isCriticalPath: true,
    },
    {
      id: 't-interior',
      code: 'F8',
      label: 'Instalacije, interijer & okoliš (Ključ u ruke)',
      subtitle: `Žbuka, estrih, keramika, HVAC${config.multiUnit?.hasElevator ? ', lift' : ''}${config.hasPool ? ', bazen' : ''}`,
      phaseIds: [8],
      startMonth: t4Start,
      endMonth: t4Sched.endMonth,
      activeMonths: t4Sched.activeMonths,
      pausedSummerMonths: [],
      costEur: phaseCostWithVat([8]),
      colorHex: '#1B6B40',
      isCriticalPath: true,
    },
    {
      id: 't-handover',
      code: 'UPOR.',
      label: 'Tehnički pregled, Uporabna & primopredaja',
      subtitle: 'Etažiranje, uknjižba, završna naplata kupaca',
      phaseIds: [],
      startMonth: t5Start,
      endMonth: t5Sched.endMonth,
      activeMonths: t5Sched.activeMonths,
      pausedSummerMonths: [],
      costEur: investor.marketingAndSalesEur,
      colorHex: '#141413',
      isCriticalPath: true,
    },
  ];

  // Add 1 trailing collection month for remaining non-presold units (if presale < 100%)
  const trailingSalesMonth = assumptions.presaleSharePct < 100 ? 1 : 0;
  const totalMonths = t5Sched.endMonth + trailingSalesMonth;

  // Build monthly arrays
  const rows: MonthlyCashflowRow[] = [];
  for (let m = 1; m <= totalMonths; m++) {
    const meta = monthMeta(assumptions.startMonth, assumptions.startYear, m - 1);
    rows.push({
      monthIndex: m,
      calendarMonth: meta.calendarMonth,
      calendarYear: meta.calendarYear,
      label: meta.label,
      isSummerBan: ban && meta.isSummerBan,
      landOutflowEur: 0,
      permitsOutflowEur: 0,
      constructionOutflowEur: 0,
      softOutflowEur: 0,
      totalOutflowEur: 0,
      presaleInflowEur: 0,
      finalSalesInflowEur: 0,
      totalInflowEur: 0,
      netCashflowEur: 0,
      cumulativeCashflowEur: 0,
      cumulativeWithoutPresaleEur: 0,
    });
  }

  // 1. Outflows: Land purchased in Month 1
  if (rows[0]) {
    rows[0].landOutflowEur = investor.landCostEur;
    rows[0].milestoneLabel = 'Kupnja zemljišta';
  }

  // Permits & Zadar municipal contributions: 35% spread over F0, 65% in final F0 month (building permit issuance!)
  const permitTotal = bom.permitsAndUtilitiesEur;
  if (permitTotal > 0 && t0Sched.activeMonths.length > 0) {
    const spreadPart = Math.round(permitTotal * 0.35);
    const permitFinalPart = permitTotal - spreadPart;
    const perM = Math.round(spreadPart / t0Sched.activeMonths.length);
    t0Sched.activeMonths.forEach((mIdx) => {
      rows[mIdx - 1].permitsOutflowEur += perM;
    });
    rows[t0Sched.endMonth - 1].permitsOutflowEur += permitFinalPart;
    rows[t0Sched.endMonth - 1].milestoneLabel = 'Građevinska dozvola';
  }

  // Construction phases (Tasks 1..4) distributed evenly across their active work months
  for (const task of [ganttTasks[1], ganttTasks[2], ganttTasks[3], ganttTasks[4]]) {
    const count = Math.max(1, task.activeMonths.length);
    const perM = Math.round(task.costEur / count);
    let distributed = 0;
    task.activeMonths.forEach((mIdx, idx) => {
      const amt = idx === count - 1 ? task.costEur - distributed : perM;
      distributed += amt;
      rows[mIdx - 1].constructionOutflowEur += amt;
    });
  }

  // Soft costs: financing/contingency spread across construction months; marketing spread across sales milestones
  const activeConstrMonths = Array.from(
    new Set([
      ...t1Sched.activeMonths,
      ...t2Sched.activeMonths,
      ...t3Sched.activeMonths,
      ...t4Sched.activeMonths,
    ]),
  ).sort((a, b) => a - b);

  if (investor.financingAndContingencyEur > 0 && activeConstrMonths.length > 0) {
    const perM = Math.round(investor.financingAndContingencyEur / activeConstrMonths.length);
    activeConstrMonths.forEach((mIdx) => {
      rows[mIdx - 1].softOutflowEur += perM;
    });
  }
  if (investor.marketingAndSalesEur > 0) {
    const halfMkt = Math.round(investor.marketingAndSalesEur * 0.4);
    const restMkt = investor.marketingAndSalesEur - halfMkt;
    rows[Math.min(rows.length - 1, t2Sched.endMonth - 1)].softOutflowEur += halfMkt;
    rows[t5Sched.endMonth - 1].softOutflowEur += restMkt;
  }

  // 2. Inflows: Pre-sale tranches & Final Handover sales!
  const presaleRatio = Math.max(0, Math.min(1, assumptions.presaleSharePct / 100));
  const presoldRevenue = Math.round(investor.totalRevenueEur * presaleRatio);
  const postCompletionRevenue = investor.totalRevenueEur - presoldRevenue;

  const t1Pct = Math.max(0, Math.min(60, assumptions.trancheRohBauPct));
  const t2Pct = Math.max(0, Math.min(100 - t1Pct, assumptions.trancheLockupPct));
  const t3Pct = Math.max(0, 100 - t1Pct - t2Pct);

  const tranche1Eur = Math.round((presoldRevenue * t1Pct) / 100);
  const tranche2Eur = Math.round((presoldRevenue * t2Pct) / 100);
  const tranche3Eur = presoldRevenue - tranche1Eur - tranche2Eur;

  // Tranche 1 arrives at Roh-bau completion (F5 endMonth)
  if (tranche1Eur > 0) {
    const r = rows[t2Sched.endMonth - 1];
    r.presaleInflowEur += tranche1Eur;
    r.milestoneLabel = `Roh-bau · Kapara ${t1Pct}%`;
  } else {
    rows[t2Sched.endMonth - 1].milestoneLabel = 'Završen Roh-bau';
  }

  // Tranche 2 arrives at Windows/Facade completion (F6-F7 endMonth)
  if (tranche2Eur > 0) {
    const r = rows[t3Sched.endMonth - 1];
    r.presaleInflowEur += tranche2Eur;
    r.milestoneLabel = `Visoki roh-bau · ${t2Pct}%`;
  }

  // Tranche 3 (final handover of pre-sold units) + 55% of remaining unsold units at Uporabna dozvola
  const handoverImmediateUnsold =
    trailingSalesMonth > 0 ? Math.round(postCompletionRevenue * 0.55) : postCompletionRevenue;
  const handoverRemainingUnsold = postCompletionRevenue - handoverImmediateUnsold;

  rows[t5Sched.endMonth - 1].presaleInflowEur += tranche3Eur;
  rows[t5Sched.endMonth - 1].finalSalesInflowEur += handoverImmediateUnsold;
  rows[t5Sched.endMonth - 1].milestoneLabel =
    presoldRevenue > 0 ? `Uporabna · Isplata ${t3Pct}%` : 'Uporabna & prodaja';

  if (trailingSalesMonth > 0 && rows[totalMonths - 1]) {
    rows[totalMonths - 1].finalSalesInflowEur += handoverRemainingUnsold;
    rows[totalMonths - 1].milestoneLabel = 'Završna naplata';
  }

  // 3. Running Cumulative Balances, Peak Capital, Bank Credit Line Interest & Payback Month
  let cumWithPresale = 0;
  let cumNoPresale = 0;
  let peakNegWithPresale = 0;
  let peakMonthIdx = 1;
  let peakNegNoPresale = 0;
  let paybackMonthIndex: number | null = null;
  let peakBankLoanDrawnEur = 0;
  let totalInterestAccrued = 0;

  const monthlyRate = Math.max(0, assumptions.creditInterestRatePct) / 100 / 12;

  for (const r of rows) {
    r.totalOutflowEur =
      r.landOutflowEur + r.permitsOutflowEur + r.constructionOutflowEur + r.softOutflowEur;
    r.totalInflowEur = r.presaleInflowEur + r.finalSalesInflowEur;
    r.netCashflowEur = r.totalInflowEur - r.totalOutflowEur;

    cumWithPresale += r.netCashflowEur;
    r.cumulativeCashflowEur = cumWithPresale;

    // Counterfactual: no pre-sale inflows until handover (all revenue arrives at handover/final month)
    const noPresaleInflow =
      r.monthIndex === t5Sched.endMonth
        ? Math.round(investor.totalRevenueEur * (trailingSalesMonth > 0 ? 0.6 : 1))
        : r.monthIndex === totalMonths && trailingSalesMonth > 0
          ? investor.totalRevenueEur - Math.round(investor.totalRevenueEur * 0.6)
          : 0;
    cumNoPresale += noPresaleInflow - r.totalOutflowEur;
    r.cumulativeWithoutPresaleEur = cumNoPresale;

    if (cumWithPresale < peakNegWithPresale) {
      peakNegWithPresale = cumWithPresale;
      peakMonthIdx = r.monthIndex;
    }
    if (cumNoPresale < peakNegNoPresale) {
      peakNegNoPresale = cumNoPresale;
    }

    // Track drawn bank credit facility (anything needed beyond investor's own equity)
    const totalNeededNow = Math.max(0, -cumWithPresale);
    const loanDrawnNow = Math.max(0, totalNeededNow - assumptions.investorEquityEur);
    if (loanDrawnNow > peakBankLoanDrawnEur) peakBankLoanDrawnEur = loanDrawnNow;
    totalInterestAccrued += loanDrawnNow * monthlyRate;

    if (paybackMonthIndex === null && r.monthIndex > 1 && cumWithPresale >= 0) {
      paybackMonthIndex = r.monthIndex;
    }
  }

  const peakCapitalRequiredEur = Math.abs(peakNegWithPresale);
  const peakCapitalWithoutPresaleEur = Math.abs(peakNegNoPresale);
  const capitalSavedByPresaleEur = Math.max(
    0,
    peakCapitalWithoutPresaleEur - peakCapitalRequiredEur,
  );
  const totalOutflowsEur = rows.reduce((s, r) => s + r.totalOutflowEur, 0);
  const totalInflowsEur = rows.reduce((s, r) => s + r.totalInflowEur, 0);

  const summerSet = new Set<number>();
  ganttTasks.forEach((t) => t.pausedSummerMonths.forEach((m) => summerSet.add(m)));

  return {
    assumptions,
    ganttTasks,
    months: rows,
    totalMonths,
    constructionMonths: t4Sched.endMonth - t1Start + 1,
    summerBanMonthsCount: summerSet.size,
    peakCapitalRequiredEur,
    peakCapitalMonthIndex: peakMonthIdx,
    peakCapitalMonthLabel: rows[peakMonthIdx - 1]?.label ?? `Mj. ${peakMonthIdx}`,
    peakCapitalWithoutPresaleEur,
    capitalSavedByPresaleEur,
    paybackMonthIndex,
    paybackMonthLabel:
      paybackMonthIndex !== null
        ? `Mj. ${paybackMonthIndex} (${rows[paybackMonthIndex - 1]?.label})`
        : 'Nakon prodaje',
    peakBankLoanDrawnEur: Math.round(peakBankLoanDrawnEur),
    estimatedBankInterestEur: Math.round(totalInterestAccrued),
    totalOutflowsEur,
    totalInflowsEur,
    endingNetCashEur: totalInflowsEur - totalOutflowsEur,
  };
}

export function exportCashflowToCsv(
  report: ProjectCashflowReport,
  projectName: string,
): void {
  const headers = [
    'Mjesec #',
    'Razdoblje',
    'Ljetna zabrana ZD',
    'Zemljište (EUR)',
    'Dozvole/Doprinosi (EUR)',
    'Gradnja s PDV (EUR)',
    'Ostalo/Financiranje (EUR)',
    'Ukupni odljev (EUR)',
    'Pretprodaja kapare (EUR)',
    'Završna naplata (EUR)',
    'Ukupni priljev (EUR)',
    'Mjesečni neto (EUR)',
    'Kumulativni Cash-Flow (EUR)',
    'Kumulativno bez pretprodaje (EUR)',
    'Prekretnica',
  ];

  const lines = report.months.map((m) =>
    [
      m.monthIndex,
      `"${m.label}"`,
      m.isSummerBan ? 'DA' : 'NE',
      m.landOutflowEur,
      m.permitsOutflowEur,
      m.constructionOutflowEur,
      m.softOutflowEur,
      m.totalOutflowEur,
      m.presaleInflowEur,
      m.finalSalesInflowEur,
      m.totalInflowEur,
      m.netCashflowEur,
      m.cumulativeCashflowEur,
      m.cumulativeWithoutPresaleEur,
      `"${m.milestoneLabel ?? ''}"`,
    ].join(';'),
  );

  const csv = '\uFEFF' + [headers.join(';'), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projekt';
  a.href = url;
  a.download = `${slug}-cashflow-gantogram.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportCashflowPdfReport(
  config: BuildingConfig,
  report: ProjectCashflowReport,
  zadarZone: ZadarZoneId,
): void {
  const win = window.open('', '_blank', 'width=1120,height=840');
  if (!win) return;

  const zoneInfo = ZADAR_ZONES[zadarZone];
  const ganttRows = report.ganttTasks
    .map((t) => {
      const cells = report.months
        .map((m) => {
          const active = t.activeMonths.includes(m.monthIndex);
          const paused = t.pausedSummerMonths.includes(m.monthIndex);
          if (active) {
            return `<td style="background:${t.colorHex};border:1px solid #fff"></td>`;
          }
          if (paused) {
            return `<td style="background:#fde68a;border:1px solid #fff;text-align:center;font-size:8px;color:#92400e">Z</td>`;
          }
          return `<td style="background:#f8f7f3;border:1px solid #eceae3"></td>`;
        })
        .join('');
      return `<tr>
        <td style="white-space:nowrap"><strong>${t.code}</strong> ${t.label}</td>
        <td style="text-align:right;white-space:nowrap">${t.costEur.toLocaleString('hr-HR')} €</td>
        ${cells}
      </tr>`;
    })
    .join('');

  const monthHeaders = report.months
    .map((m) => `<th style="font-size:9px;text-align:center;padding:3px 2px">${m.label.split(' ')[0]}</th>`)
    .join('');

  const ledgerRows = report.months
    .map(
      (m) => `<tr>
        <td>Mj. ${m.monthIndex} (${m.label})</td>
        <td>${m.milestoneLabel ?? (m.isSummerBan ? 'Ljetna stanka ZD' : '—')}</td>
        <td style="text-align:right;color:#b42318">${m.totalOutflowEur > 0 ? '-' + m.totalOutflowEur.toLocaleString('hr-HR') + ' €' : '—'}</td>
        <td style="text-align:right;color:#15803d">${m.totalInflowEur > 0 ? '+' + m.totalInflowEur.toLocaleString('hr-HR') + ' €' : '—'}</td>
        <td style="text-align:right;font-weight:600;color:${m.cumulativeCashflowEur >= 0 ? '#15803d' : '#141413'}">${m.cumulativeCashflowEur.toLocaleString('hr-HR')} €</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Gantogram i Cash-Flow — ${config.projectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 28px; line-height: 1.4; }
      h1 { font-size: 20px; margin: 0 0 4px; }
      h2 { font-size: 13px; border-bottom: 2px solid #141413; padding-bottom: 4px; margin-top: 22px; text-transform: uppercase; letter-spacing: 0.05em; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
      .card { border: 1px solid #d6d3cb; border-radius: 5px; padding: 9px 11px; background: #faf9f6; }
      .card label { font-size: 9.5px; color: #53524d; display: block; text-transform: uppercase; }
      .card strong { font-size: 16px; display: block; margin-top: 2px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
      th, td { border-bottom: 1px solid #e5e2da; padding: 5px 6px; text-align: left; }
      th { background: #f3f1eb; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>GANTOGRAM GRADNJE I MJESEČNI CASH-FLOW — ${config.projectName}</h1>
        <div style="color:#53524d;font-size:12px">
          ${zoneInfo.name} • Ukupno trajanje: <strong>${report.totalMonths} mjeseci</strong> •
          Pretprodaja: <strong>${report.assumptions.presaleSharePct}%</strong> (${report.assumptions.trancheRohBauPct}% / ${report.assumptions.trancheLockupPct}% / ${100 - report.assumptions.trancheRohBauPct - report.assumptions.trancheLockupPct}%)
          ${report.assumptions.respectZadarSummerBan ? ' • Uključena zadarska ljetna zabrana (Srp–Kol)' : ''}
        </div>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    <div class="grid">
      <div class="card"><label>Maks. potrebni kapital (vrh)</label><strong style="color:#b42318">-${report.peakCapitalRequiredEur.toLocaleString('hr-HR')} €</strong><small>Kritični mjesec: Mj. ${report.peakCapitalMonthIndex} (${report.peakCapitalMonthLabel})</small></div>
      <div class="card"><label>Ušteda pretprodajom</label><strong style="color:#15803d">+${report.capitalSavedByPresaleEur.toLocaleString('hr-HR')} €</strong><small>Bez pretprodaje: -${report.peakCapitalWithoutPresaleEur.toLocaleString('hr-HR')} €</small></div>
      <div class="card"><label>Kreditna linija (vrh / kamata)</label><strong>${report.peakBankLoanDrawnEur.toLocaleString('hr-HR')} €</strong><small>Procjena kamate (${report.assumptions.creditInterestRatePct}%): ${report.estimatedBankInterestEur.toLocaleString('hr-HR')} €</small></div>
      <div class="card"><label>Povrat uloženog / Krajnji višak</label><strong style="color:#15803d">+${report.endingNetCashEur.toLocaleString('hr-HR')} €</strong><small>Pozitivno od: ${report.paybackMonthLabel}</small></div>
    </div>

    <h2>1. Dinamički plan gradnje (Gantogram po mjesecima)</h2>
    <table>
      <thead><tr><th>Faza gradnje</th><th style="text-align:right">Budžet</th>${monthHeaders}</tr></thead>
      <tbody>${ganttRows}</tbody>
    </table>

    <h2>2. Mjesečni novčani tok (Cash-Flow za banku i investitora)</h2>
    <table>
      <thead><tr><th>Mjesec</th><th>Prekretnica</th><th style="text-align:right">Odljevi</th><th style="text-align:right">Priljevi (prodaja)</th><th style="text-align:right">Kumulativni saldo</th></tr></thead>
      <tbody>${ledgerRows}</tbody>
    </table>
  </body>
  </html>`);
  win.document.close();
}
