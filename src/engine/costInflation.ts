import type { BomItem, BomReport } from '../types/building';
import type { ProjectCashflowReport } from './cashflow';
import type { InvestorFeasibilityReport } from './investor';

export type InflationBucketId =
  | 'concrete_rebar'
  | 'masonry_roof_facade'
  | 'windows_glazing'
  | 'labor_hvac_finishes';

export interface CostInflationAssumptions {
  /** Global construction inflation delta (-10..+25%) applied on top of category adjustments */
  globalDeltaPct: number;
  concreteRebarDeltaPct: number;
  masonryRoofFacadeDeltaPct: number;
  windowsDeltaPct: number;
  laborHvacDeltaPct: number;
}

export interface InflationBucketSummary {
  id: InflationBucketId;
  label: string;
  subtitle: string;
  baseExclVatEur: number;
  effectiveDeltaPct: number;
  adjustedExclVatEur: number;
  deltaInclVatEur: number;
  sharePct: number;
}

export interface InflationSensitivityPoint {
  inflationPct: number;
  constructionGrandTotalEur: number;
  netProfitEur: number;
  roiPct: number;
  peakCapitalEur: number;
}

export type CostAlarmSeverity = 'safe' | 'warning' | 'danger';

export interface CostInflationReport {
  assumptions: CostInflationAssumptions;
  buckets: InflationBucketSummary[];
  baseConstructionGrandTotalEur: number;
  adjustedConstructionGrandTotalEur: number;
  costDeltaEur: number;
  effectiveConstructionDeltaPct: number;
  baseCostPerM2Eur: number;
  adjustedCostPerM2Eur: number;

  // Investor & Cash-Flow Live Impact
  baseNetProfitEur: number;
  adjustedNetProfitEur: number;
  baseRoiPct: number;
  adjustedRoiPct: number;
  basePeakCapitalEur: number;
  adjustedPeakCapitalEur: number;
  extraLiquidityNeededEur: number;

  // Break-Even & Safety Buffer
  /** Exact % construction inflation where project Net Profit hits 0 € */
  breakEvenInflationPct: number;
  /** Exact % construction inflation where ROI drops below 15% bankable floor */
  roi15ThresholdPct: number;
  /** Remaining safety buffer above current simulated inflation (%) */
  safetyBufferPct: number;

  alarmSeverity: CostAlarmSeverity;
  alarmTitle: string;
  alarmMessage: string;
  curve: InflationSensitivityPoint[];
}

export const DEFAULT_INFLATION_ASSUMPTIONS: CostInflationAssumptions = {
  globalDeltaPct: 0,
  concreteRebarDeltaPct: 0,
  masonryRoofFacadeDeltaPct: 0,
  windowsDeltaPct: 0,
  laborHvacDeltaPct: 0,
};

export function classifyBomItemBucket(item: BomItem): InflationBucketId | 'permits' {
  if (item.phase === 0 || item.vatExempt) return 'permits';
  if (item.phase === 1 || item.phase === 4) return 'concrete_rebar';
  if (item.phase === 6) return 'windows_glazing';
  if (item.phase === 8) return 'labor_hvac_finishes';
  if (
    item.phase === 3 &&
    (item.name.toLowerCase().includes('armatur') ||
      item.name.toLowerCase().includes('serklaž') ||
      item.name.toLowerCase().includes('beton'))
  ) {
    return 'concrete_rebar';
  }
  return 'masonry_roof_facade';
}

export function getEffectiveBucketDeltaPct(
  bucket: InflationBucketId,
  a: CostInflationAssumptions,
): number {
  const specific =
    bucket === 'concrete_rebar'
      ? a.concreteRebarDeltaPct
      : bucket === 'masonry_roof_facade'
        ? a.masonryRoofFacadeDeltaPct
        : bucket === 'windows_glazing'
          ? a.windowsDeltaPct
          : a.laborHvacDeltaPct;
  return Math.max(-30, Math.min(60, a.globalDeltaPct + specific));
}

export function computeCostInflationReport(
  bom: BomReport,
  investor: InvestorFeasibilityReport,
  cashflow: ProjectCashflowReport,
  assumptions: CostInflationAssumptions,
): CostInflationReport {
  const bucketTotals: Record<InflationBucketId, number> = {
    concrete_rebar: 0,
    masonry_roof_facade: 0,
    windows_glazing: 0,
    labor_hvac_finishes: 0,
  };

  for (const item of bom.items) {
    const b = classifyBomItemBucket(item);
    if (b !== 'permits') {
      bucketTotals[b] += item.totalEur;
    }
  }

  const totalTaxableConstructionBase = Math.max(
    1,
    bucketTotals.concrete_rebar +
      bucketTotals.masonry_roof_facade +
      bucketTotals.windows_glazing +
      bucketTotals.labor_hvac_finishes,
  );

  const bucketMeta: { id: InflationBucketId; label: string; subtitle: string }[] = [
    {
      id: 'concrete_rebar',
      label: 'Beton & Armatura B500B',
      subtitle: 'Temelji, piloti, potporni zidovi, AB ploče i serklaži (F1, F3, F4)',
    },
    {
      id: 'masonry_roof_facade',
      label: 'Zidanje, Krov & ETICS Fasada',
      subtitle: 'Porotherm/Ytong, hidroizolacija, krovište, kamena vuna i kamen (F2, F3, F5, F7)',
    },
    {
      id: 'windows_glazing',
      label: 'Stolarija PVC/ALU & Stakla',
      subtitle: 'Schüco/Rehau profili, troslojna IZO stakla, RAL montaža i sjenila (F6)',
    },
    {
      id: 'labor_hvac_finishes',
      label: 'Ruke, Instalacije, DT & Okućnica',
      subtitle: 'Žbuke, estrih, podno grijanje, dizalica topline, bazen i zadarski majstori (F8)',
    },
  ];

  let totalDeltaExclVat = 0;
  const buckets: InflationBucketSummary[] = bucketMeta.map((m) => {
    const baseExcl = Math.round(bucketTotals[m.id]);
    const effPct = getEffectiveBucketDeltaPct(m.id, assumptions);
    const deltaExcl = baseExcl * (effPct / 100);
    totalDeltaExclVat += deltaExcl;
    return {
      id: m.id,
      label: m.label,
      subtitle: m.subtitle,
      baseExclVatEur: baseExcl,
      effectiveDeltaPct: Number(effPct.toFixed(1)),
      adjustedExclVatEur: Math.round(baseExcl + deltaExcl),
      deltaInclVatEur: Math.round(deltaExcl * 1.25),
      sharePct: Math.round((baseExcl / Math.max(1, totalTaxableConstructionBase)) * 100),
    };
  });

  const costDeltaEur = Math.round(totalDeltaExclVat * 1.25);
  const baseConstructionGrandTotalEur = Math.round(bom.grandTotalEur);
  const adjustedConstructionGrandTotalEur = Math.max(
    0,
    baseConstructionGrandTotalEur + costDeltaEur,
  );
  const effectiveConstructionDeltaPct = Number(
    ((totalDeltaExclVat / Math.max(1, totalTaxableConstructionBase)) * 100).toFixed(1),
  );

  const grossArea = Math.max(1, bom.grossAreaM2);
  const baseCostPerM2Eur = Math.round(baseConstructionGrandTotalEur / grossArea);
  const adjustedCostPerM2Eur = Math.round(adjustedConstructionGrandTotalEur / grossArea);

  // Live Investor P&L & Cash-Flow impact
  const baseInvTotal = Math.max(1, investor.totalInvestmentEur);
  const baseRev = investor.totalRevenueEur;
  const basePreTaxProfit = baseRev - baseInvTotal;
  const effectiveTaxRate =
    basePreTaxProfit > 0 && investor.corporateTaxEur > 0
      ? investor.corporateTaxEur / basePreTaxProfit
      : 0.1;

  const evalAtCostDelta = (deltaInclVatEur: number) => {
    const newInv = Math.max(1, baseInvTotal + deltaInclVatEur);
    const preTax = baseRev - newInv;
    const tax = preTax > 0 ? preTax * effectiveTaxRate : 0;
    const netProfit = Math.round(preTax - tax);
    const roiPct = Number(((netProfit / newInv) * 100).toFixed(1));
    const peakCapital = Math.max(
      0,
      Math.round(cashflow.peakCapitalRequiredEur + deltaInclVatEur * 0.88),
    );
    return { netProfit, roiPct, peakCapital };
  };

  const curr = evalAtCostDelta(costDeltaEur);
  const constructionBaseInclVat = totalTaxableConstructionBase * 1.25;

  // Exact Break-Even construction inflation % where Pre-Tax & Net Profit = 0 €
  const rawBreakEvenPct =
    constructionBaseInclVat > 1
      ? ((baseRev - baseInvTotal) / constructionBaseInclVat) * 100
      : 0;
  const breakEvenInflationPct = Number(Math.max(-50, Math.min(150, rawBreakEvenPct)).toFixed(1));

  // Exact inflation % where ROI drops to 15%
  // netProfit / newInv = 0.15 => (baseRev - (baseInv + d)) * (1 - t) = 0.15 * (baseInv + d)
  // => (baseRev * (1 - t)) / (0.15 + (1 - t)) - baseInv = d
  const targetInvAt15 = (baseRev * (1 - effectiveTaxRate)) / (0.15 + (1 - effectiveTaxRate));
  const deltaAt15 = targetInvAt15 - baseInvTotal;
  const roi15ThresholdPct = Number(
    Math.max(-50, Math.min(150, (deltaAt15 / Math.max(1, constructionBaseInclVat)) * 100)).toFixed(
      1,
    ),
  );

  const safetyBufferPct = Number((breakEvenInflationPct - effectiveConstructionDeltaPct).toFixed(1));

  let alarmSeverity: CostAlarmSeverity = 'safe';
  let alarmTitle = 'Marža stabilna — sigurna zona gradnje';
  let alarmMessage = `Projekt podnosi do +${breakEvenInflationPct.toFixed(1)}% rasta cijena materijala i rada prije ulaska u gubitak (preostala rezerva: +${safetyBufferPct.toFixed(1)}%).`;

  if (curr.netProfit <= 0 || safetyBufferPct <= 0) {
    alarmSeverity = 'danger';
    alarmTitle = 'CJENOVNI ALARM — Probijena točka pucanja profita!';
    alarmMessage = `Pri inflaciji od ${effectiveConstructionDeltaPct >= 0 ? '+' : ''}${effectiveConstructionDeltaPct.toFixed(1)}% trošak gradnje raste za +${Math.abs(costDeltaEur).toLocaleString('hr-HR')} € i projekt ulazi u gubitak (${curr.netProfit.toLocaleString('hr-HR')} €).`;
  } else if (curr.roiPct < 15 || safetyBufferPct < 8) {
    alarmSeverity = 'warning';
    alarmTitle = 'UPOZORENJE — Smanjena sigurnosna margina (< 15% ROI)';
    alarmMessage = `ROI pada na ${curr.roiPct.toFixed(1)}% (ispod bankarskog praga od 15%). Još samo +${safetyBufferPct.toFixed(1)}% poskupljenja materijala briše cijelu dobit.`;
  }

  // Sensitivity curve from -10% to +25% (step 2.5%)
  const curve: InflationSensitivityPoint[] = [];
  for (let p = -10; p <= 25.01; p += 2.5) {
    const dEur = Math.round(constructionBaseInclVat * (p / 100));
    const ev = evalAtCostDelta(dEur);
    curve.push({
      inflationPct: Number(p.toFixed(1)),
      constructionGrandTotalEur: Math.max(0, baseConstructionGrandTotalEur + dEur),
      netProfitEur: ev.netProfit,
      roiPct: ev.roiPct,
      peakCapitalEur: ev.peakCapital,
    });
  }

  return {
    assumptions,
    buckets,
    baseConstructionGrandTotalEur,
    adjustedConstructionGrandTotalEur,
    costDeltaEur,
    effectiveConstructionDeltaPct,
    baseCostPerM2Eur,
    adjustedCostPerM2Eur,
    baseNetProfitEur: Math.round(investor.netProfitEur),
    adjustedNetProfitEur: curr.netProfit,
    baseRoiPct: Number(investor.roiPct.toFixed(1)),
    adjustedRoiPct: curr.roiPct,
    basePeakCapitalEur: Math.round(cashflow.peakCapitalRequiredEur),
    adjustedPeakCapitalEur: curr.peakCapital,
    extraLiquidityNeededEur: Math.round(curr.peakCapital - cashflow.peakCapitalRequiredEur),
    breakEvenInflationPct,
    roi15ThresholdPct,
    safetyBufferPct,
    alarmSeverity,
    alarmTitle,
    alarmMessage,
    curve,
  };
}

/** Builds a priceOverrides map applying the simulated inflation to every BOM item */
export function buildPriceOverridesFromInflation(
  bom: BomReport,
  assumptions: CostInflationAssumptions,
): Record<string, number> {
  const overrides: Record<string, number> = {};
  for (const item of bom.items) {
    const b = classifyBomItemBucket(item);
    if (b === 'permits') continue;
    const pct = getEffectiveBucketDeltaPct(b, assumptions);
    if (Math.abs(pct) > 0.01) {
      overrides[item.code] = Math.max(1, Math.round(item.defaultUnitPriceEur * (1 + pct / 100)));
    }
  }
  return overrides;
}
