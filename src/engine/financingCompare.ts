import { ZADAR_ZONES } from './bom';
import type { ProjectCashflowReport } from './cashflow';
import type { InvestorFeasibilityReport } from './investor';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

export type FinancingScenarioId = 'cash' | 'housing_loan' | 'project_loan';
export type FinancingExitStrategy = 'sell_on_completion' | 'hold_and_rent';

export interface FinancingCompareInputs {
  /** Total project cost before financing (land + construction + permits + soft costs) */
  totalInvestmentEur: number;
  /** Land value included in totalInvestmentEur */
  landCostEur: number;
  /** Construction + permits + marketing cost (totalInvestmentEur - landCostEur) */
  constructionAndSoftEur: number;
  /** Estimated market / gross sales revenue on completion */
  grossSaleValueEur: number;
  /** Construction duration in months (synced from Gantt / Cash-Flow) */
  constructionMonths: number;
  /** Total project duration until sale/handover in months */
  totalProjectMonths: number;
  /** Exit strategy: sell after completion vs. hold for Adriatic rental / living */
  exitStrategy: FinancingExitStrategy;
  /** Investor equity share for loan scenarios (15..50%, default 25%) */
  equitySharePct: number;
  /** Count owned land value toward required bank equity (standard HR bank practice) */
  landCountsAsEquity: boolean;
  /** Allow pre-sale buyer deposits from Cash-Flow to reduce bank project loan drawdown */
  usePresalesInProjectLoan: boolean;

  // Scenario 2: Stambeni / investicijski kredit (fizička osoba)
  housingInterestRatePct: number;
  housingTermYears: number;
  housingFeesEur: number;

  // Scenario 3: Projektni kredit banke (d.o.o. / investitor)
  projectInterestRatePct: number;
  projectOriginationFeePct: number;
  projectCommitmentFeePct: number;
  projectSupervisionAndLegalEur: number;

  // Hold & Rent assumptions (used when exitStrategy === 'hold_and_rent')
  annualNetRentalIncomeEur: number;

  // Interactive Stress-Test (rate shock + delay)
  stressTestActive: boolean;
  stressInterestDeltaPct: number;
  stressDelayMonths: number;
}

export interface MonthlyFinancingPoint {
  monthIndex: number;
  label: string;
  cumulativeCostEur: number;
  cashEquityOutEur: number;
  housingLoanBalanceEur: number;
  projectLoanBalanceEur: number;
  projectMonthlyInterestEur: number;
  housingMonthlyInterestEur: number;
  milestoneLabel?: string;
}

export interface FinancingScenarioResult {
  id: FinancingScenarioId;
  name: string;
  shortName: string;
  badge: string;
  targetProfile: string;
  /** Total investor equity locked in the deal (land + fresh cash) */
  equityRequiredEur: number;
  /** Portion of equity covered by already-owned land */
  landEquityUsedEur: number;
  /** Fresh cash investor needs on bank account */
  freshCashEquityEur: number;
  /** Maximum bank loan approved / drawn */
  loanAmountEur: number;
  /** Loan-to-Cost (%) */
  ltcPct: number;
  /** Loan-to-Value against finished market value (%) */
  ltvPct: number;
  /** Effective annual interest rate applied (includes stress test if active) */
  effectiveInterestRatePct: number;
  /** Monthly annuity (PMT for housing loan; avg construction interest for project loan; 0 for cash) */
  monthlyAnnuityEur: number;
  /** Peak monthly interest payment during construction */
  peakMonthlyInterestEur: number;
  /** Total intercalary interest paid during construction / until exit */
  constructionInterestEur: number;
  /** Bank processing, commitment, appraisal, notary & supervision fees */
  bankFeesEur: number;
  /** Total financing cost (interest + fees) in the selected exit strategy */
  totalFinancingCostEur: number;
  /** Full-term mortgage interest over housingTermYears (reference metric for hold) */
  fullTermMortgageInterestEur: number;
  /** Full-term total amount repaid to bank (principal + full-term interest + fees) */
  fullTermTotalRepaidEur: number;
  /** Net profit after construction, land, marketing & bank financing costs (sell mode) */
  netProfitEur: number;
  /** Annual net cash-flow after mortgage payments (hold & rent mode) */
  annualNetCashflowHoldEur: number;
  /** Debt Service Coverage Ratio in hold mode (annualNetRental / annualDebtService) */
  dscr: number | null;
  /** Cash-on-Cash ROI (%) on investor's own equity */
  cashOnCashRoiPct: number;
  /** Annualized Cash-on-Cash ROI (%) accounting for project duration */
  annualizedCashOnCashRoiPct: number;
  /** Multiplier vs. 100% cash Cash-on-Cash ROI (e.g., 2.7x) */
  leverageMultiplier: number;
  /** Equity freed up compared to 100% Cash scenario */
  freedCapitalVsCashEur: number;
  pros: string[];
  cons: string[];
  bankRequirements: string[];
}

export interface FinancingCompareReport {
  inputs: FinancingCompareInputs;
  scenarios: [FinancingScenarioResult, FinancingScenarioResult, FinancingScenarioResult];
  monthlySeries: MonthlyFinancingPoint[];
  bestCashOnCashId: FinancingScenarioId;
  lowestCostId: FinancingScenarioId;
  highestNetProfitId: FinancingScenarioId;
  effectiveProjectMonths: number;
  effectiveConstructionMonths: number;
  stressCostImpactProjectEur: number;
  stressCostImpactHousingEur: number;
  presaleCapitalReliefEur: number;
  verdictHeadline: string;
  verdictDetail: string;
}

/** Standard annuity PMT formula: monthly payment for principal P, annual rate %, term in years */
export function computeMonthlyAnnuity(
  principalEur: number,
  annualRatePct: number,
  termYears: number,
): number {
  if (principalEur <= 0 || termYears <= 0) return 0;
  const n = Math.round(termYears * 12);
  const r = annualRatePct / 100 / 12;
  if (r <= 1e-9) return principalEur / n;
  const factor = Math.pow(1 + r, n);
  return (principalEur * r * factor) / (factor - 1);
}

export function buildDefaultFinancingInputs(
  config: BuildingConfig,
  bom: BomReport,
  investor: InvestorFeasibilityReport,
  cashflow: ProjectCashflowReport,
  zadarZone: ZadarZoneId,
): FinancingCompareInputs {
  const landCostEur = Math.max(0, Math.round(investor.landCostEur));
  // Strip investor's rough placeholder financing/contingency line so we don't double-count bank interest!
  const baseInvestmentExFinancing = Math.max(
    120_000,
    Math.round(
      investor.landCostEur +
        investor.constructionAndPermitsEur +
        investor.marketingAndSalesEur,
    ),
  );
  const totalInvestmentEur =
    baseInvestmentExFinancing > 0
      ? baseInvestmentExFinancing
      : Math.round(bom.grandTotalEur + landCostEur);

  const constructionAndSoftEur = Math.max(0, totalInvestmentEur - landCostEur);
  const grossSaleValueEur = Math.max(
    Math.round(totalInvestmentEur * 1.15),
    Math.round(investor.totalRevenueEur),
  );

  // Realistic Zadar net annual rental yield estimate (short-term villa/apartment tourism net of 25% opex)
  const netYieldFactor =
    zadarZone === 'zadar_1'
      ? 0.064
      : zadarZone === 'zadar_2'
        ? 0.056
        : zadarZone === 'zadar_3'
          ? 0.058
          : 0.061;
  const annualNetRentalIncomeEur = Math.round((grossSaleValueEur * netYieldFactor) / 500) * 500;

  return {
    totalInvestmentEur,
    landCostEur,
    constructionAndSoftEur,
    grossSaleValueEur,
    constructionMonths: Math.max(6, cashflow.constructionMonths || 14),
    totalProjectMonths: Math.max(10, cashflow.totalMonths || 18),
    exitStrategy: config.multiUnit?.enabled ? 'sell_on_completion' : 'sell_on_completion',
    equitySharePct: 25,
    landCountsAsEquity: true,
    usePresalesInProjectLoan: Boolean(config.multiUnit?.enabled && cashflow.capitalSavedByPresaleEur > 0),
    housingInterestRatePct: 3.65,
    housingTermYears: 20,
    housingFeesEur: 2200,
    projectInterestRatePct: 5.6,
    projectOriginationFeePct: 1.0,
    projectCommitmentFeePct: 0.5,
    projectSupervisionAndLegalEur: 3500,
    annualNetRentalIncomeEur,
    stressTestActive: false,
    stressInterestDeltaPct: 1.5,
    stressDelayMonths: 4,
  };
}

function simulateScenarios(
  inputs: FinancingCompareInputs,
  cashflow: ProjectCashflowReport,
  applyStress: boolean,
): {
  scenarios: [FinancingScenarioResult, FinancingScenarioResult, FinancingScenarioResult];
  monthlySeries: MonthlyFinancingPoint[];
  effectiveProjectMonths: number;
  effectiveConstructionMonths: number;
  presaleCapitalReliefEur: number;
} {
  const rateDelta = applyStress ? inputs.stressInterestDeltaPct : 0;
  const delayMonths = applyStress ? inputs.stressDelayMonths : 0;

  const effectiveConstructionMonths = Math.max(6, inputs.constructionMonths + delayMonths);
  const effectiveProjectMonths = Math.max(
    effectiveConstructionMonths + 2,
    inputs.totalProjectMonths + delayMonths,
  );
  const projectYears = Math.max(0.5, effectiveProjectMonths / 12);

  const totalCost = Math.max(1, inputs.totalInvestmentEur);
  const grossRevenue = Math.max(0, inputs.grossSaleValueEur);
  const baseGrossProfit = grossRevenue - totalCost;
  const equityPct = Math.min(70, Math.max(10, inputs.equitySharePct)) / 100;

  // Build normalized monthly cost & presale curve from Cash-Flow report (scaled to totalCost so slider overrides stay consistent)
  const rawMonths = cashflow.months;
  const rawTotalOutflow = rawMonths.reduce((s, m) => s + m.totalOutflowEur, 0);
  const scaleFactor = rawTotalOutflow > 1000 ? totalCost / rawTotalOutflow : 1;

  // Build effective timeline array (append extra holding months at end before final sale if stress delay is active)
  interface SimMonth {
    monthIndex: number;
    label: string;
    outflowEur: number;
    presaleInflowEur: number;
    milestoneLabel?: string;
  }

  const simMonths: SimMonth[] = [];
  if (rawMonths.length >= 6) {
    // Separate final sale month(s) so delay pushes handover out while holding loan balance
    const lastIdx = rawMonths.length - 1;
    for (let i = 0; i < rawMonths.length; i++) {
      const m = rawMonths[i];
      simMonths.push({
        monthIndex: i + 1,
        label: m.label,
        outflowEur: m.totalOutflowEur * scaleFactor,
        presaleInflowEur: inputs.usePresalesInProjectLoan ? m.presaleInflowEur : 0,
        milestoneLabel: m.milestoneLabel,
      });
      // Inject delay months right before final handover/sale
      if (i === lastIdx - 1 && delayMonths > 0) {
        for (let d = 1; d <= delayMonths; d++) {
          simMonths.push({
            monthIndex: simMonths.length + 1,
            label: `+${d} mj.`,
            outflowEur: 0,
            presaleInflowEur: 0,
            milestoneLabel: d === 1 ? 'Kašnjenje / produljenje' : undefined,
          });
        }
      }
    }
  } else {
    // Fallback smooth S-curve if cashflow has few rows
    for (let i = 0; i < effectiveProjectMonths; i++) {
      const outflow =
        i === 0
          ? inputs.landCostEur
          : i < effectiveConstructionMonths
            ? inputs.constructionAndSoftEur / Math.max(1, effectiveConstructionMonths - 1)
            : 0;
      simMonths.push({
        monthIndex: i + 1,
        label: `M${i + 1}`,
        outflowEur: outflow,
        presaleInflowEur: 0,
      });
    }
  }

  // Ensure month indices are sequential 1..N
  simMonths.forEach((m, idx) => {
    m.monthIndex = idx + 1;
  });

  // =========================================================================
  // SCENARIO 1: 100% VLASTITI KAPITAL (GOTOVINA)
  // =========================================================================
  const presaleTotalAvailable = simMonths.reduce((s, m) => s + m.presaleInflowEur, 0);
  // Even in cash mode, if presales are active for multi-unit, peak equity is reduced by early tranches
  let cashCumOut = 0;
  let cashCumPresale = 0;
  let cashPeakEquity = 0;
  for (const m of simMonths) {
    cashCumOut += m.outflowEur;
    cashCumPresale += m.presaleInflowEur;
    const netOut = Math.max(0, cashCumOut - cashCumPresale);
    if (netOut > cashPeakEquity) cashPeakEquity = netOut;
  }
  const cashEquityRequiredEur = Math.max(
    inputs.landCostEur,
    Math.round(inputs.usePresalesInProjectLoan ? cashPeakEquity : totalCost),
  );
  const cashLandEquity = Math.min(inputs.landCostEur, cashEquityRequiredEur);
  const cashFreshEquity = Math.max(0, cashEquityRequiredEur - cashLandEquity);
  const cashNetProfitSell = Math.round(baseGrossProfit);
  const cashAnnualHoldCashflow = Math.round(inputs.annualNetRentalIncomeEur);
  const cashCocRoiPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? (cashNetProfitSell / Math.max(1, cashEquityRequiredEur)) * 100
      : (cashAnnualHoldCashflow / Math.max(1, cashEquityRequiredEur)) * 100;
  const cashAnnualizedCocPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? cashCocRoiPct / projectYears
      : cashCocRoiPct;

  // =========================================================================
  // SCENARIO 2: STAMBENI / INVESTICIJSKI KREDIT (FIZIČKA OSOBA)
  // =========================================================================
  const housingEffectiveRate = Math.max(0.5, inputs.housingInterestRatePct + rateDelta);
  const targetHousingEquity = Math.round(totalCost * equityPct);
  const housingLandEquity = inputs.landCountsAsEquity
    ? Math.min(inputs.landCostEur, targetHousingEquity)
    : 0;
  // Note: if land exceeds targetEquity and landCountsAsEquity is true, investor only needs loan for remaining construction!
  const effectiveHousingEquityBase = inputs.landCountsAsEquity
    ? Math.max(targetHousingEquity, inputs.landCostEur)
    : targetHousingEquity;
  // Cap loan at 85% of total cost (HR HNB LTV/LTC cap)
  const maxHousingLoan = Math.round(totalCost * (1 - equityPct));
  const housingLoanAmount = Math.max(
    0,
    Math.min(maxHousingLoan, Math.round(totalCost - effectiveHousingEquityBase)),
  );
  const housingEquityRequired = Math.max(
    1,
    Math.round(totalCost - housingLoanAmount),
  );
  const housingFreshCash = Math.max(
    0,
    housingEquityRequired - (inputs.landCountsAsEquity ? inputs.landCostEur : 0),
  );

  // Progressive drawdown during construction (equity spent first, then bank tranches up to housingLoanAmount)
  let housingDrawn = 0;
  let housingConstructionInterest = 0;
  let housingPeakMonthlyInt = 0;
  const housingMonthlyBalances: number[] = [];
  const housingMonthlyInts: number[] = [];
  let runningCost = 0;

  for (const m of simMonths) {
    runningCost += m.outflowEur;
    const neededFromBank = Math.max(0, Math.min(housingLoanAmount, runningCost - housingEquityRequired));
    const avgBalance = (housingDrawn + neededFromBank) / 2;
    const monthInt = avgBalance * (housingEffectiveRate / 100 / 12);
    housingConstructionInterest += monthInt;
    if (monthInt > housingPeakMonthlyInt) housingPeakMonthlyInt = monthInt;
    housingDrawn = neededFromBank;
    housingMonthlyBalances.push(Math.round(housingDrawn));
    housingMonthlyInts.push(Math.round(monthInt));
  }

  const housingAnnuity = computeMonthlyAnnuity(
    housingLoanAmount,
    housingEffectiveRate,
    inputs.housingTermYears,
  );
  const fullTermTotalPayments = housingAnnuity * inputs.housingTermYears * 12;
  const fullTermMortgageInterest = Math.max(0, Math.round(fullTermTotalPayments - housingLoanAmount));
  const housingFees = Math.round(inputs.housingFeesEur);
  const housingSellFinancingCost = Math.round(housingConstructionInterest + housingFees);
  const housingTotalFinancingCost =
    inputs.exitStrategy === 'sell_on_completion'
      ? housingSellFinancingCost
      : Math.round(housingConstructionInterest + fullTermMortgageInterest + housingFees);

  // Add intercalary interest + fees to cash equity needed during construction
  const housingTotalEquityLocked = Math.round(housingEquityRequired + housingSellFinancingCost);
  const housingNetProfitSell = Math.round(baseGrossProfit - housingSellFinancingCost);
  const housingAnnualDebtService = housingAnnuity * 12;
  const housingAnnualHoldCashflow = Math.round(
    inputs.annualNetRentalIncomeEur - housingAnnualDebtService,
  );
  const housingDscr =
    housingAnnualDebtService > 0
      ? Number((inputs.annualNetRentalIncomeEur / housingAnnualDebtService).toFixed(2))
      : null;

  const housingCocRoiPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? (housingNetProfitSell / Math.max(1, housingTotalEquityLocked)) * 100
      : (housingAnnualHoldCashflow / Math.max(1, housingTotalEquityLocked)) * 100;
  const housingAnnualizedCocPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? housingCocRoiPct / projectYears
      : housingCocRoiPct;

  // =========================================================================
  // SCENARIO 3: PROJEKTNI KREDIT BANKE (D.O.O. / INVESTITOR)
  // =========================================================================
  const projectEffectiveRate = Math.max(0.5, inputs.projectInterestRatePct + rateDelta);
  const targetProjectEquity = Math.round(totalCost * equityPct);
  const projectBaseEquity = inputs.landCountsAsEquity
    ? Math.max(targetProjectEquity, inputs.landCostEur)
    : targetProjectEquity;

  // Bank approves a revolving construction facility covering remaining cost after investor equity
  const projectFacilityLimit = Math.max(0, Math.round(totalCost - projectBaseEquity));

  // Simulate month-by-month drawdown along the Gantt Cash-Flow (with optional presales reducing bank draw!)
  let projectDrawn = 0;
  let projectPeakDrawn = 0;
  let projectConstructionInterest = 0;
  let projectCommitmentFees = 0;
  let projectPeakMonthlyInt = 0;
  let cumProjectOut = 0;
  let cumProjectPresale = 0;
  const projectMonthlyBalances: number[] = [];
  const projectMonthlyInts: number[] = [];

  for (const m of simMonths) {
    cumProjectOut += m.outflowEur;
    cumProjectPresale += m.presaleInflowEur;
    // Net capital required after investor equity & buyer presale tranches
    const netNeedAfterEquityAndPresale = Math.max(
      0,
      cumProjectOut - projectBaseEquity - cumProjectPresale,
    );
    const nextDrawn = Math.min(projectFacilityLimit, netNeedAfterEquityAndPresale);
    const avgBalance = (projectDrawn + nextDrawn) / 2;
    const unusedFacility = Math.max(0, projectFacilityLimit - avgBalance);

    const monthInt = avgBalance * (projectEffectiveRate / 100 / 12);
    const monthCommitment =
      unusedFacility * (Math.max(0, inputs.projectCommitmentFeePct) / 100 / 12);

    projectConstructionInterest += monthInt;
    projectCommitmentFees += monthCommitment;
    if (monthInt > projectPeakMonthlyInt) projectPeakMonthlyInt = monthInt;
    if (nextDrawn > projectPeakDrawn) projectPeakDrawn = nextDrawn;
    projectDrawn = nextDrawn;
    projectMonthlyBalances.push(Math.round(projectDrawn));
    projectMonthlyInts.push(Math.round(monthInt));
  }

  const projectOriginationFee = Math.round(
    projectFacilityLimit * (Math.max(0, inputs.projectOriginationFeePct) / 100),
  );
  const projectBankFees = Math.round(
    projectOriginationFee + projectCommitmentFees + inputs.projectSupervisionAndLegalEur,
  );
  const projectSellFinancingCost = Math.round(projectConstructionInterest + projectBankFees);

  // If held long-term, project loan is refinanced into a 15-year commercial investment loan at projectEffectiveRate - 0.5%
  const projectRefiRate = Math.max(3.5, projectEffectiveRate - 0.6);
  const projectRefiTermYears = 15;
  const projectRefiAnnuity = computeMonthlyAnnuity(
    projectPeakDrawn,
    projectRefiRate,
    projectRefiTermYears,
  );
  const projectRefiFullInterest = Math.max(
    0,
    Math.round(projectRefiAnnuity * projectRefiTermYears * 12 - projectPeakDrawn),
  );

  const projectTotalFinancingCost =
    inputs.exitStrategy === 'sell_on_completion'
      ? projectSellFinancingCost
      : Math.round(projectSellFinancingCost + projectRefiFullInterest);

  const projectTotalEquityLocked = Math.round(projectBaseEquity + projectSellFinancingCost);
  const projectLandEquity = inputs.landCountsAsEquity
    ? Math.min(inputs.landCostEur, projectBaseEquity)
    : 0;
  const projectFreshCash = Math.max(0, projectTotalEquityLocked - projectLandEquity);
  const projectNetProfitSell = Math.round(baseGrossProfit - projectSellFinancingCost);

  const projectAnnualDebtService = projectRefiAnnuity * 12;
  const projectAnnualHoldCashflow = Math.round(
    inputs.annualNetRentalIncomeEur - projectAnnualDebtService,
  );
  const projectDscr =
    projectAnnualDebtService > 0
      ? Number((inputs.annualNetRentalIncomeEur / projectAnnualDebtService).toFixed(2))
      : null;

  const projectCocRoiPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? (projectNetProfitSell / Math.max(1, projectTotalEquityLocked)) * 100
      : (projectAnnualHoldCashflow / Math.max(1, projectTotalEquityLocked)) * 100;
  const projectAnnualizedCocPct =
    inputs.exitStrategy === 'sell_on_completion'
      ? projectCocRoiPct / projectYears
      : projectCocRoiPct;

  const avgProjectMonthlyInterest =
    simMonths.length > 0 ? projectConstructionInterest / simMonths.length : 0;

  // Build unified monthly series for visualization
  let cumRunningCost = 0;
  let cumRunningPresale = 0;
  const monthlySeries: MonthlyFinancingPoint[] = simMonths.map((m, i) => {
    cumRunningCost += m.outflowEur;
    cumRunningPresale += m.presaleInflowEur;
    return {
      monthIndex: m.monthIndex,
      label: m.label,
      cumulativeCostEur: Math.round(cumRunningCost),
      cashEquityOutEur: Math.round(
        Math.max(0, cumRunningCost - (inputs.usePresalesInProjectLoan ? cumRunningPresale : 0)),
      ),
      housingLoanBalanceEur: housingMonthlyBalances[i] ?? 0,
      projectLoanBalanceEur: projectMonthlyBalances[i] ?? 0,
      projectMonthlyInterestEur: projectMonthlyInts[i] ?? 0,
      housingMonthlyInterestEur: housingMonthlyInts[i] ?? 0,
      milestoneLabel: m.milestoneLabel,
    };
  });

  const safeDiv = (a: number, b: number) =>
    Math.abs(b) > 0.05 ? Number((a / b).toFixed(2)) : 1;

  const cashResult: FinancingScenarioResult = {
    id: 'cash',
    name: '100% Vlastiti kapital (Gotovina)',
    shortName: 'Gotovina',
    badge: '0% kamata · Bez hipoteke',
    targetProfile: 'Privatni investitor s punom likvidnošću',
    equityRequiredEur: cashEquityRequiredEur,
    landEquityUsedEur: cashLandEquity,
    freshCashEquityEur: cashFreshEquity,
    loanAmountEur: 0,
    ltcPct: 0,
    ltvPct: 0,
    effectiveInterestRatePct: 0,
    monthlyAnnuityEur: 0,
    peakMonthlyInterestEur: 0,
    constructionInterestEur: 0,
    bankFeesEur: 0,
    totalFinancingCostEur: 0,
    fullTermMortgageInterestEur: 0,
    fullTermTotalRepaidEur: 0,
    netProfitEur: cashNetProfitSell,
    annualNetCashflowHoldEur: cashAnnualHoldCashflow,
    dscr: null,
    cashOnCashRoiPct: Number(cashCocRoiPct.toFixed(1)),
    annualizedCashOnCashRoiPct: Number(cashAnnualizedCocPct.toFixed(1)),
    leverageMultiplier: 1.0,
    freedCapitalVsCashEur: 0,
    pros: [
      '0 € troška kamata, procjena, solemnizacije i nadzora banke — maksimalna apsolutna neto dobit u €',
      'Brži početak gradnje bez čekanja odobrenja kredita i ovjere mjesečnih situacija (2–3 mj. uštede)',
      'Bez kamatnog rizika i bez založnog prava (hipoteke) na zemljištu u Zadru',
    ],
    cons: [
      'Zaključava 100% kapitala u jedan projekt — najniži povrat na vlastiti uloženi novac (Cash-on-Cash ROI)',
      'Onemogućuje paralelno ulaganje u drugu česticu ili fazno širenje portfelja',
    ],
    bankRequirements: [
      'Nema bankovnih uvjeta — jedino dokaz porijekla sredstava kod javnog bilježnika (SPNFT)',
    ],
  };

  const housingResult: FinancingScenarioResult = {
    id: 'housing_loan',
    name: 'Stambeni / Investicijski kredit',
    shortName: 'Stambeni kredit',
    badge: `Najniža kamata (${housingEffectiveRate.toFixed(2)}%)`,
    targetProfile: 'Fizička osoba · Obiteljska kuća ili luksuzna vila',
    equityRequiredEur: housingTotalEquityLocked,
    landEquityUsedEur: housingLandEquity,
    freshCashEquityEur: Math.max(0, housingFreshCash + housingSellFinancingCost),
    loanAmountEur: housingLoanAmount,
    ltcPct: Number(((housingLoanAmount / totalCost) * 100).toFixed(1)),
    ltvPct: Number(((housingLoanAmount / Math.max(1, grossRevenue)) * 100).toFixed(1)),
    effectiveInterestRatePct: Number(housingEffectiveRate.toFixed(2)),
    monthlyAnnuityEur: Math.round(housingAnnuity),
    peakMonthlyInterestEur: Math.round(housingPeakMonthlyInt),
    constructionInterestEur: Math.round(housingConstructionInterest),
    bankFeesEur: housingFees,
    totalFinancingCostEur: housingTotalFinancingCost,
    fullTermMortgageInterestEur: fullTermMortgageInterest,
    fullTermTotalRepaidEur: Math.round(housingLoanAmount + fullTermMortgageInterest + housingFees),
    netProfitEur: housingNetProfitSell,
    annualNetCashflowHoldEur: housingAnnualHoldCashflow,
    dscr: housingDscr,
    cashOnCashRoiPct: Number(housingCocRoiPct.toFixed(1)),
    annualizedCashOnCashRoiPct: Number(housingAnnualizedCocPct.toFixed(1)),
    leverageMultiplier: safeDiv(housingCocRoiPct, cashCocRoiPct),
    freedCapitalVsCashEur: Math.max(0, cashEquityRequiredEur - housingTotalEquityLocked),
    pros: [
      `Najpovoljnija kamata na RH tržištu (${housingEffectiveRate.toFixed(2)}%) i fiksni rok do ${inputs.housingTermYears} god.`,
      `Zemljište (${inputs.landCostEur.toLocaleString('hr-HR')} €) ulazi u vlastito učešće i pokriva velik dio zahtjeva banke`,
      `Oslobađa ${Math.max(0, cashEquityRequiredEur - housingTotalEquityLocked).toLocaleString('hr-HR')} € vlastitog kapitala uz znatno veći Cash-on-Cash ROI`,
    ],
    cons: [
      'Ograničeno kreditnom sposobnošću fizičke osobe (HNB pravilo: anuitet ≤ 40–45% neto primanja)',
      'Za gradnju banka traži pravomoćnu građevinsku dozvolu, troškovnik i isplatu u 3 tranše po izvedenosti',
    ],
    bankRequirements: [
      `Vlastito učešće min. ${inputs.equitySharePct}% (zemljište + gotovina) · LTV ${((housingLoanAmount / Math.max(1, grossRevenue)) * 100).toFixed(0)}%`,
      'Pravomoćna građevinska dozvola + ovjereni troškovnik ovlaštenog inženjera',
      'Hipoteka 1:1 na buduću vrijednost nekretnine + polica osiguranja nekretnine',
    ],
  };

  const projectResult: FinancingScenarioResult = {
    id: 'project_loan',
    name: 'Projektni kredit banke (d.o.o.)',
    shortName: 'Projektni kredit',
    badge: `Investitorska poluga · ${projectEffectiveRate.toFixed(2)}%`,
    targetProfile: 'd.o.o. / SPV · Višestambena zgrada ili vile za prodaju',
    equityRequiredEur: projectTotalEquityLocked,
    landEquityUsedEur: projectLandEquity,
    freshCashEquityEur: projectFreshCash,
    loanAmountEur: projectPeakDrawn,
    ltcPct: Number(((projectPeakDrawn / totalCost) * 100).toFixed(1)),
    ltvPct: Number(((projectPeakDrawn / Math.max(1, grossRevenue)) * 100).toFixed(1)),
    effectiveInterestRatePct: Number(projectEffectiveRate.toFixed(2)),
    monthlyAnnuityEur:
      inputs.exitStrategy === 'sell_on_completion'
        ? Math.round(avgProjectMonthlyInterest)
        : Math.round(projectRefiAnnuity),
    peakMonthlyInterestEur: Math.round(projectPeakMonthlyInt),
    constructionInterestEur: Math.round(projectConstructionInterest),
    bankFeesEur: projectBankFees,
    totalFinancingCostEur: projectTotalFinancingCost,
    fullTermMortgageInterestEur: projectRefiFullInterest,
    fullTermTotalRepaidEur: Math.round(
      projectPeakDrawn + projectRefiFullInterest + projectBankFees + projectConstructionInterest,
    ),
    netProfitEur: projectNetProfitSell,
    annualNetCashflowHoldEur: projectAnnualHoldCashflow,
    dscr: projectDscr,
    cashOnCashRoiPct: Number(projectCocRoiPct.toFixed(1)),
    annualizedCashOnCashRoiPct: Number(projectAnnualizedCocPct.toFixed(1)),
    leverageMultiplier: safeDiv(projectCocRoiPct, cashCocRoiPct),
    freedCapitalVsCashEur: Math.max(0, cashEquityRequiredEur - projectTotalEquityLocked),
    pros: [
      'Ne ovisi o osobnoj plaći investitora — kreditna sposobnost procjenjuje se po isplativosti samog projekta',
      'Kamata se plaća isključivo na stvarno povučeni iznos mjesečnih situacija (F0 → F8), a kapare kupaca dodatno spuštaju dug!',
      `Najviša investitorska poluga: oslobađa ${Math.max(0, cashEquityRequiredEur - projectTotalEquityLocked).toLocaleString('hr-HR')} € vlastitog kapitala za paralelne projekte`,
    ],
    cons: [
      `Viša kamatna stopa (${projectEffectiveRate.toFixed(2)}%) + naknade obrade (${inputs.projectOriginationFeePct}%) i neiskorištenih sredstava (${inputs.projectCommitmentFeePct}%)`,
      'Obvezan neovisni nadzorni inženjer banke i strogo zatvaranje kredita iz prvih ugovora o kupoprodaji (escrow / brisovno očitovanje)',
    ],
    bankRequirements: [
      `Vlastito učešće min. ${inputs.equitySharePct}% (zemljište se priznaje) · LTC ${((projectPeakDrawn / totalCost) * 100).toFixed(0)}%`,
      'Investicijska studija + Gantogram & Cash-Flow (dostupno u našem Bankovnom Dossieru)',
      inputs.usePresalesInProjectLoan
        ? `Predprodaja / kapare kupaca smanjuju potreban kredit za ~${Math.round(presaleTotalAvailable).toLocaleString('hr-HR')} €`
        : 'Banka često traži 25–35% predugovora prije povlačenja zadnjih tranši',
    ],
  };

  return {
    scenarios: [cashResult, housingResult, projectResult],
    monthlySeries,
    effectiveProjectMonths,
    effectiveConstructionMonths,
    presaleCapitalReliefEur: Math.round(presaleTotalAvailable),
  };
}

export function computeFinancingComparison(
  inputs: FinancingCompareInputs,
  cashflow: ProjectCashflowReport,
): FinancingCompareReport {
  const activeRun = simulateScenarios(inputs, cashflow, inputs.stressTestActive);

  // Also calculate baseline vs stress delta for transparency
  const baseRun = inputs.stressTestActive
    ? simulateScenarios(inputs, cashflow, false)
    : activeRun;
  const stressRun = inputs.stressTestActive
    ? activeRun
    : simulateScenarios(inputs, cashflow, true);

  const stressCostImpactHousingEur = Math.max(
    0,
    stressRun.scenarios[1].constructionInterestEur -
      baseRun.scenarios[1].constructionInterestEur,
  );
  const stressCostImpactProjectEur = Math.max(
    0,
    stressRun.scenarios[2].constructionInterestEur -
      baseRun.scenarios[2].constructionInterestEur,
  );

  const [cash, housing] = activeRun.scenarios;

  const sortedByCoc = [...activeRun.scenarios].sort(
    (a, b) => b.cashOnCashRoiPct - a.cashOnCashRoiPct,
  );
  const bestCashOnCash = sortedByCoc[0];
  const sortedByProfit = [...activeRun.scenarios].sort(
    (a, b) => b.netProfitEur - a.netProfitEur,
  );

  const bestLeverage = bestCashOnCash.leverageMultiplier;
  const freed = bestCashOnCash.freedCapitalVsCashEur;

  const verdictHeadline =
    inputs.exitStrategy === 'sell_on_completion'
      ? bestCashOnCash.id === 'cash'
        ? 'Gotovina daje najstabilniji povrat uz trenutne kamate i maržu'
        : `${bestCashOnCash.shortName} donosi najveći Cash-on-Cash ROI (${bestCashOnCash.cashOnCashRoiPct.toFixed(1)}%) — ${bestLeverage.toFixed(1)}× više od gotovine!`
      : bestCashOnCash.id === 'cash'
        ? `Za dugoročno držanje i najam Gotovina daje najbolji godišnji prinos (${cash.cashOnCashRoiPct.toFixed(1)}%) bez tereta anuiteta`
        : `${bestCashOnCash.shortName} maksimizira godišnji povrat na vlastiti kapital (${bestCashOnCash.cashOnCashRoiPct.toFixed(1)}%) uz DSCR ${bestCashOnCash.dscr ?? '—'}×`;

  const verdictDetail =
    inputs.exitStrategy === 'sell_on_completion'
      ? `U odnosu na 100% gotovinu (${cash.cashOnCashRoiPct.toFixed(1)}% ROI), ${bestCashOnCash.shortName.toLowerCase()} smanjuje potrebni vlastiti kapital za ${freed.toLocaleString('hr-HR')} € uz ukupni trošak kamata i naknada od ${bestCashOnCash.totalFinancingCostEur.toLocaleString('hr-HR')} € (${((bestCashOnCash.totalFinancingCostEur / Math.max(1, inputs.totalInvestmentEur)) * 100).toFixed(1)}% investicije).`
      : `Kod dugoročnog najma u Zadru (${inputs.annualNetRentalIncomeEur.toLocaleString('hr-HR')} €/god. neto), mjesečni anuitet stambenog kredita iznosi ${housing.monthlyAnnuityEur.toLocaleString('hr-HR')} €/mj., dok projektni kredit zahtijeva refinanciranje nakon gradnje.`;

  return {
    inputs,
    scenarios: activeRun.scenarios,
    monthlySeries: activeRun.monthlySeries,
    bestCashOnCashId: bestCashOnCash.id,
    lowestCostId: 'cash',
    highestNetProfitId: sortedByProfit[0].id,
    effectiveProjectMonths: activeRun.effectiveProjectMonths,
    effectiveConstructionMonths: activeRun.effectiveConstructionMonths,
    stressCostImpactHousingEur,
    stressCostImpactProjectEur,
    presaleCapitalReliefEur: activeRun.presaleCapitalReliefEur,
    verdictHeadline,
    verdictDetail,
  };
}

export function openFinancingComparePdf(
  report: FinancingCompareReport,
  projectName: string,
  zadarZone: ZadarZoneId,
): void {
  const fmt = (n: number) => `${Math.round(n).toLocaleString('hr-HR')} €`;
  const [cash, housing, project] = report.scenarios;
  const zoneName = ZADAR_ZONES[zadarZone]?.name ?? 'Zadar';
  const modeLabel =
    report.inputs.exitStrategy === 'sell_on_completion'
      ? 'Prodaja objekta / stanova po završetku gradnje'
      : 'Dugoročno držanje & turistički najam';
  const today = new Date().toLocaleDateString('hr-HR');

  const html = `<!doctype html>
<html lang="hr">
<head>
<meta charset="utf-8" />
<title>Usporedba financiranja — ${projectName}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 0; font-size: 11px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #141413; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: #B8421E; font-weight: 700; }
  h1 { font-size: 18px; margin: 3px 0 0; }
  .meta { text-align: right; font-size: 10px; color: #555; }
  .verdict { background: #FAF6F2; border-left: 4px solid #C84B2A; padding: 10px 12px; margin-bottom: 14px; }
  .verdict h2 { font-size: 13px; margin: 0 0 4px; color: #141413; }
  .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
  .kpi { border: 1px solid #DDD; padding: 8px 10px; border-radius: 4px; }
  .kpi-lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; color: #666; }
  .kpi-val { font-size: 14px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th, td { border: 1px solid #DDD; padding: 6px 8px; text-align: right; font-variant-numeric: tabular-nums; }
  th:first-child, td:first-child { text-align: left; }
  thead th { background: #141413; color: #FFF; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
  .highlight { background: #F0FAF4; font-weight: 700; color: #136138; }
  .stress { background: #FFF5F2; border: 1px solid #E5B4A3; padding: 8px 10px; border-radius: 4px; margin-bottom: 12px; }
  .footer { font-size: 9px; color: #777; border-top: 1px solid #DDD; padding-top: 8px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">STRUKTURA 3D · FINANCIJSKA ANALIZA & POLUGA</div>
      <h1>Usporedba financiranja: Gotovina vs. Stambeni vs. Projektni kredit</h1>
      <div style="font-size:11px;color:#444;margin-top:2px;">Projekt: <strong>${projectName}</strong> · ${zoneName} · Strategija: ${modeLabel}</div>
    </div>
    <div class="meta">
      Datum: ${today}<br/>
      Trajanje gradnje: ${report.effectiveConstructionMonths} mj. (ukupno ${report.effectiveProjectMonths} mj.)<br/>
      Vlastito učešće: ${report.inputs.equitySharePct}% ${report.inputs.landCountsAsEquity ? '(zemljište uključeno)' : '(samo gotovina)'}
    </div>
  </div>

  <div class="verdict">
    <h2>${report.verdictHeadline}</h2>
    <div>${report.verdictDetail}</div>
  </div>

  <div class="summary-grid">
    <div class="kpi"><div class="kpi-lbl">Ukupna investicija</div><div class="kpi-val">${fmt(report.inputs.totalInvestmentEur)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Vrijednost zemljišta</div><div class="kpi-val">${fmt(report.inputs.landCostEur)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Tržišna / prodajna vr.</div><div class="kpi-val">${fmt(report.inputs.grossSaleValueEur)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Bruto profit (bez kamata)</div><div class="kpi-val">${fmt(report.inputs.grossSaleValueEur - report.inputs.totalInvestmentEur)}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Pokazatelj financiranja</th>
        <th>1. Gotovina (100%)</th>
        <th>2. Stambeni kredit (${housing.effectiveInterestRatePct}%)</th>
        <th>3. Projektni kredit (${project.effectiveInterestRatePct}%)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Potreban vlastiti kapital (ukupno)</td><td>${fmt(cash.equityRequiredEur)}</td><td>${fmt(housing.equityRequiredEur)}</td><td>${fmt(project.equityRequiredEur)}</td></tr>
      <tr><td>— od toga priznato zemljište</td><td>${fmt(cash.landEquityUsedEur)}</td><td>${fmt(housing.landEquityUsedEur)}</td><td>${fmt(project.landEquityUsedEur)}</td></tr>
      <tr><td>— od toga svježa gotovina</td><td>${fmt(cash.freshCashEquityEur)}</td><td>${fmt(housing.freshCashEquityEur)}</td><td>${fmt(project.freshCashEquityEur)}</td></tr>
      <tr><td>Iznos kredita (vrh zaduženja)</td><td>0 €</td><td>${fmt(housing.loanAmountEur)}</td><td>${fmt(project.loanAmountEur)}</td></tr>
      <tr><td>Omjer kredita i troška / vrijednosti (LTC / LTV)</td><td>0% / 0%</td><td>${housing.ltcPct}% / ${housing.ltvPct}%</td><td>${project.ltcPct}% / ${project.ltvPct}%</td></tr>
      <tr><td>Mjesečni anuitet / prosj. kamata u gradnji</td><td>0 €/mj.</td><td>${fmt(housing.monthlyAnnuityEur)}/mj. (${report.inputs.housingTermYears} g.)</td><td>${fmt(project.monthlyAnnuityEur)}/mj. (u gradnji)</td></tr>
      <tr><td>Interkalarna kamata za vrijeme gradnje</td><td>0 €</td><td>${fmt(housing.constructionInterestEur)}</td><td>${fmt(project.constructionInterestEur)}</td></tr>
      <tr><td>Naknade banke, procjena i solemnizacija</td><td>0 €</td><td>${fmt(housing.bankFeesEur)}</td><td>${fmt(project.bankFeesEur)}</td></tr>
      <tr><td><strong>Ukupni trošak financiranja (u odabranoj strategiji)</strong></td><td><strong>0 €</strong></td><td><strong>${fmt(housing.totalFinancingCostEur)}</strong></td><td><strong>${fmt(project.totalFinancingCostEur)}</strong></td></tr>
      <tr><td><strong>Neto dobit nakon troška kredita (prodaja)</strong></td><td><strong>${fmt(cash.netProfitEur)}</strong></td><td><strong>${fmt(housing.netProfitEur)}</strong></td><td><strong>${fmt(project.netProfitEur)}</strong></td></tr>
      <tr class="highlight"><td><strong>Cash-on-Cash ROI (na vlastiti kapital)</strong></td><td>${cash.cashOnCashRoiPct.toFixed(1)}%</td><td>${housing.cashOnCashRoiPct.toFixed(1)}% (${housing.leverageMultiplier.toFixed(2)}×)</td><td>${project.cashOnCashRoiPct.toFixed(1)}% (${project.leverageMultiplier.toFixed(2)}×)</td></tr>
      <tr><td>Godišnji povrat na vlastiti kapital (APR)</td><td>${cash.annualizedCashOnCashRoiPct.toFixed(1)}%/god.</td><td>${housing.annualizedCashOnCashRoiPct.toFixed(1)}%/god.</td><td>${project.annualizedCashOnCashRoiPct.toFixed(1)}%/god.</td></tr>
      <tr><td>Oslobođeni kapital u odnosu na Gotovinu</td><td>0 €</td><td>${fmt(housing.freedCapitalVsCashEur)}</td><td>${fmt(project.freedCapitalVsCashEur)}</td></tr>
    </tbody>
  </table>

  <div class="stress">
    <strong>Stres-test osjetljivosti (+${report.inputs.stressInterestDeltaPct.toFixed(1)}% kamate i +${report.inputs.stressDelayMonths} mj. kašnjenja):</strong>
    ${report.inputs.stressTestActive ? 'Trenutno UKLJUČEN u tablicu iznad.' : 'Informativni izračun rizika:'}
    Dodatni trošak kamata kod stambenog kredita iznosi <strong>+${fmt(report.stressCostImpactHousingEur)}</strong>, a kod projektnog kredita <strong>+${fmt(report.stressCostImpactProjectEur)}</strong>.
    ${report.presaleCapitalReliefEur > 0 ? ` Pretprodaja/kapare iz Cash-Flowa smanjuju potreban projektni kredit za <strong>${fmt(report.presaleCapitalReliefEur)}</strong>.` : ''}
  </div>

  <div class="footer">
    <span>STRUKTURA 3D · Informativni izračun na temelju tržišnih uvjeta banaka u RH (2025/2026)</span>
    <span>katastargradevina.antic-mate.workers.dev</span>
  </div>
  <script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=980,height=780');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
