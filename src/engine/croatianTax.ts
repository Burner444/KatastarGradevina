import type {
  BomReport,
  BuildingConfig,
  ZadarZoneId,
} from '../types/building';
import { ZADAR_ZONES } from './bom';
import type { InvestorFeasibilityReport } from './investor';

export interface CroatianTaxInputs {
  /** Agreed land purchase price (EUR — net if VAT payer seller, gross if private seller) */
  landPurchaseEur: number;
  /** True if land is bought from a VAT-registered company (25% VAT); false if bought from a private individual (3% PPN) */
  landSellerIsVatPayer: boolean;
  /** Net construction cost excluding 25% VAT (Phases 1..8, incl. garden/pool/karst) */
  constructionNetEur: number;
  /** Municipal & water contributions (exempt from VAT) */
  municipalAndWaterFeesEur: number;
  /** Design, architect, geodesy, supervision & HEP connections (net, subject to 25% VAT) */
  designAndUtilitiesNetEur: number;
  /** Brokerage, marketing & bank financing fees (net, subject to 25% VAT) */
  marketingAndFinancingNetEur: number;
  /** Final gross selling price paid by buyer(s) in EUR (incl. VAT if sold by d.o.o.) */
  grossSalePriceEur: number;
  /** Number of residential units/villas being sold */
  unitsSoldCount: number;
  /** Years held after completion before sale (0 = immediate sale upon uporabna dozvola) */
  holdingYearsBeforeSale: number;
  /** For private individual (1 unit only): lived in property as primary residence -> exempt from 24% capital gains */
  privatePrimaryResidenceExempt: boolean;
  /** For d.o.o.: true = pay out net profit to owner's private account (12% dividend tax); false = retain in d.o.o. for reinvestment (0%) */
  payoutDividendToOwner: boolean;
  /** For d.o.o.: true = buyer is a VAT company (tuzemni prijenos porezne obveze / B2B), false = end consumer (25% VAT included in price) */
  b2bReverseChargeSale: boolean;
}

export interface TaxScenarioBreakdown {
  id: 'doo' | 'private';
  title: string;
  subtitle: string;
  // Cash & tax flows
  landTotalCostEur: number;
  landTaxTypeLabel: string;
  landTaxCostEur: number;
  constructionEffectiveCostEur: number;
  vatPaidToContractorsUnrecoverableEur: number;
  permitsAndOtherEffectiveCostEur: number;
  totalEffectiveCostEur: number;
  grossRevenueEur: number;
  outputVatDueEur: number;
  recoverableInputVatEur: number;
  netVatPayableToStateEur: number;
  preTaxProfitEur: number;
  incomeOrCorporateTaxRatePct: number;
  incomeOrCorporateTaxEur: number;
  profitInsideEntityEur: number;
  dividendTaxRatePct: number;
  dividendTaxEur: number;
  /** Final clean cash on investor's personal account (or retained in d.o.o. if payoutDividendToOwner is false) */
  netCashToInvestorEur: number;
  /** Always-computed personal pocket cash AFTER 12% dividend (for apples-to-apples comparison) */
  netPersonalCashEur: number;
  totalTaxesToStateEur: number;
  effectiveTaxBurdenPct: number;
  netRoiPct: number;
  /** Cash-flow savings from tuzemni prijenos porezne obveze (PPO čl. 75. st. 3. Zakona o PDV-u) */
  ppoCashflowAdvantageEur: number;
  buyerAdditionalPpnEur: number;
  warnings: string[];
  advantages: string[];
}

export interface CroatianTaxReport {
  inputs: CroatianTaxInputs;
  doo: TaxScenarioBreakdown;
  privatePerson: TaxScenarioBreakdown;
  winner: 'doo' | 'private' | 'tie';
  /** Positive = d.o.o. leaves more net cash (EUR) */
  dooAdvantageEur: number;
  /** Comparison if d.o.o. keeps profit in company for next Zadar project (0% dividend tax) */
  dooReinvestAdvantageEur: number;
  verdictHeadline: string;
  verdictExplanation: string;
}

export function buildDefaultCroatianTaxInputs(
  config: BuildingConfig,
  bom: BomReport,
  investor: InvestorFeasibilityReport,
  zadarZone: ZadarZoneId,
): CroatianTaxInputs {
  const phase0Items = bom.items.filter((i) => i.phase === 0);
  const municipalItems = phase0Items.filter(
    (i) => i.code === '0.02' || i.code === '0.03',
  );
  const municipalAndWaterFeesEur = Math.round(
    municipalItems.reduce((s, i) => s + i.totalEur, 0),
  );
  const designAndUtilitiesNetEur = Math.round(
    phase0Items
      .filter((i) => i.code !== '0.02' && i.code !== '0.03')
      .reduce((s, i) => s + i.totalEur, 0),
  );

  // Fallback municipal/design split when includePermits is off in BOM
  const fallbackPermits =
    municipalAndWaterFeesEur + designAndUtilitiesNetEur > 0
      ? { mun: municipalAndWaterFeesEur, des: designAndUtilitiesNetEur }
      : {
          mun: Math.round(bom.grossAreaM2 * 3.0 * ZADAR_ZONES[zadarZone].municipalFeeEurM3),
          des: Math.max(8500, Math.round(bom.grossAreaM2 * 52)),
        };

  const landPurchaseEur =
    investor.landCostEur > 0
      ? Math.round(investor.landCostEur)
      : Math.round(
          (config.siteLocation
            ? config.siteLocation.parcelWidthM * config.siteLocation.parcelDepthM
            : 580) * (zadarZone === 'zadar_1' ? 350 : zadarZone === 'zadar_2' ? 245 : 175),
        );

  const constructionNetEur = Math.round(bom.subtotalMaterialAndWorkEur);
  const marketingAndFinancingNetEur = Math.round(
    investor.marketingAndSalesEur + investor.financingAndContingencyEur,
  );
  const grossSalePriceEur = Math.round(
    investor.totalRevenueEur > 0
      ? investor.totalRevenueEur
      : (landPurchaseEur + bom.turnkeyWithVatEur) * 1.28,
  );

  return {
    landPurchaseEur,
    landSellerIsVatPayer: false,
    constructionNetEur,
    municipalAndWaterFeesEur: fallbackPermits.mun,
    designAndUtilitiesNetEur: fallbackPermits.des,
    marketingAndFinancingNetEur,
    grossSalePriceEur,
    unitsSoldCount: Math.max(1, investor.totalUnits),
    holdingYearsBeforeSale: 0,
    privatePrimaryResidenceExempt: false,
    payoutDividendToOwner: true,
    b2bReverseChargeSale: false,
  };
}

/**
 * Computes exact side-by-side Croatian Real Estate Development Tax Report (2025/2026 rules):
 * - PDV 25% (threshold 60,000 EUR as of 01.01.2025, PPO reverse charge on construction services)
 * - PPN 3% (Porez na promet nekretnina)
 * - Porez na dobit 10% (revenue <= 1,000,000 EUR) / 18% (> 1,000,000 EUR)
 * - Porez na dohodak od kapitala (dividenda) 12% (0% prirez in Zadar & all of Croatia since 2024)
 * - Porez na dohodak od otuđenja nekretnine 24% (< 2 years holding or >= 3 properties in 5 years)
 */
export function computeCroatianTaxReport(inputs: CroatianTaxInputs): CroatianTaxReport {
  const VAT_RATE = 0.25;
  const PPN_RATE = 0.03;
  const DIVIDEND_RATE = 0.12;
  const ALIENATION_INCOME_TAX_RATE = 0.24;
  const SMALL_CORP_REVENUE_LIMIT = 1_000_000;

  // =========================================================================
  // SCENARIO A: d.o.o. U SUSTAVU PDV-a
  // =========================================================================
  const dooLandPpn = inputs.landSellerIsVatPayer ? 0 : Math.round(inputs.landPurchaseEur * PPN_RATE);
  const dooLandInputVat = inputs.landSellerIsVatPayer ? Math.round(inputs.landPurchaseEur * VAT_RATE) : 0;
  // For d.o.o. in VAT, input VAT on land/construction/design/marketing is fully recoverable (0 net cost!)
  const dooLandEffectiveCost = inputs.landPurchaseEur + dooLandPpn;
  const dooConstructionEffectiveCost = inputs.constructionNetEur;
  const dooPermitsAndOtherEffectiveCost =
    inputs.municipalAndWaterFeesEur +
    inputs.designAndUtilitiesNetEur +
    inputs.marketingAndFinancingNetEur;

  const dooTotalEffectiveCost =
    dooLandEffectiveCost + dooConstructionEffectiveCost + dooPermitsAndOtherEffectiveCost;

  // Revenue & Output VAT on newly built real estate (first occupation / within 2 years)
  const dooNetRevenue = inputs.b2bReverseChargeSale
    ? inputs.grossSalePriceEur
    : Math.round(inputs.grossSalePriceEur / (1 + VAT_RATE));
  const dooOutputVat = inputs.b2bReverseChargeSale
    ? 0
    : inputs.grossSalePriceEur - dooNetRevenue;

  // Input VAT on design & marketing (construction uses PPO reverse charge between Croatian VAT entities!)
  const dooRecoverableInputVat =
    dooLandInputVat +
    Math.round((inputs.designAndUtilitiesNetEur + inputs.marketingAndFinancingNetEur) * VAT_RATE);
  const dooNetVatPayable = dooOutputVat - dooRecoverableInputVat;
  const dooPpoCashflowAdvantage = Math.round(inputs.constructionNetEur * VAT_RATE);

  const dooPreTaxProfit = dooNetRevenue - dooTotalEffectiveCost;
  const corpTaxRate = dooNetRevenue <= SMALL_CORP_REVENUE_LIMIT ? 0.1 : 0.18;
  const dooCorpTax = dooPreTaxProfit > 0 ? Math.round(dooPreTaxProfit * corpTaxRate) : 0;
  const dooProfitInsideCompany = dooPreTaxProfit - dooCorpTax;

  const dooFullDividendTax =
    dooProfitInsideCompany > 0 ? Math.round(dooProfitInsideCompany * DIVIDEND_RATE) : 0;
  const dooDividendTaxApplied = inputs.payoutDividendToOwner ? dooFullDividendTax : 0;
  const dooNetPersonalCash = dooProfitInsideCompany - dooFullDividendTax;
  const dooNetCashToInvestor = inputs.payoutDividendToOwner
    ? dooNetPersonalCash
    : dooProfitInsideCompany;

  // Total taxes paid directly to the Croatian state (net VAT + land PPN + corp tax + dividend tax)
  const dooTotalTaxesToState =
    Math.max(0, dooNetVatPayable) + dooLandPpn + dooCorpTax + dooDividendTaxApplied;
  const dooEffectiveBurdenPct =
    inputs.grossSalePriceEur > 0
      ? Number(((dooTotalTaxesToState / inputs.grossSalePriceEur) * 100).toFixed(1))
      : 0;
  const dooNetRoiPct =
    dooTotalEffectiveCost > 0
      ? Number(((dooNetCashToInvestor / dooTotalEffectiveCost) * 100).toFixed(1))
      : 0;

  const dooWarnings: string[] = [];
  const dooAdvantages: string[] = [
    `Tuzemni prijenos porezne obveze (PPO čl. 75. st. 3.): ne predujmljujete ~${dooPpoCashflowAdvantage.toLocaleString('hr-HR')} € PDV-a izvođačima tijekom gradnje!`,
    `Kupac novogradnje od d.o.o. u PDV-u NE plaća 3% PPN-a (štedi kupcu ${Math.round(inputs.grossSalePriceEur * PPN_RATE).toLocaleString('hr-HR')} €).`,
  ];
  if (inputs.landSellerIsVatPayer) {
    dooAdvantages.push(
      `PDV na zemljište (${dooLandInputVat.toLocaleString('hr-HR')} €) odbijate kao pretporez — 0 € poreznog troška na kupnju parcele.`,
    );
  }
  if (!inputs.payoutDividendToOwner) {
    dooAdvantages.push(
      `Reinvesticija bez isplate dobiti štedi ${dooFullDividendTax.toLocaleString('hr-HR')} € (12% poreza na kapital).`,
    );
  }
  if (dooNetRevenue > SMALL_CORP_REVENUE_LIMIT) {
    dooWarnings.push(
      `Neto prihod prelazi 1.000.000 € → porez na dobit skače s 10% na 18% (razmotrite faznu prodaju po godinama ili SPV društvo).`,
    );
  }
  dooWarnings.push(
    'Obvezno vođenje dvojnog knjigovodstva (~250–450 €/mj.) i usklađenost s ugovorima o gradnji.',
  );

  const doo: TaxScenarioBreakdown = {
    id: 'doo',
    title: 'd.o.o. u sustavu PDV-a',
    subtitle: inputs.payoutDividendToOwner
      ? `Porez na dobit ${Math.round(corpTaxRate * 100)}% + isplata dobiti 12% (Zadar 0% prireza)`
      : `Porez na dobit ${Math.round(corpTaxRate * 100)}% · dobit ostaje u firmi za reinvesticiju`,
    landTotalCostEur: dooLandEffectiveCost,
    landTaxTypeLabel: inputs.landSellerIsVatPayer ? 'PDV 25% (pretporez = 0 €)' : 'PPN 3% (fizički prodavatelj)',
    landTaxCostEur: dooLandPpn,
    constructionEffectiveCostEur: dooConstructionEffectiveCost,
    vatPaidToContractorsUnrecoverableEur: 0,
    permitsAndOtherEffectiveCostEur: dooPermitsAndOtherEffectiveCost,
    totalEffectiveCostEur: dooTotalEffectiveCost,
    grossRevenueEur: dooNetRevenue,
    outputVatDueEur: dooOutputVat,
    recoverableInputVatEur: dooRecoverableInputVat,
    netVatPayableToStateEur: dooNetVatPayable,
    preTaxProfitEur: dooPreTaxProfit,
    incomeOrCorporateTaxRatePct: Math.round(corpTaxRate * 100),
    incomeOrCorporateTaxEur: dooCorpTax,
    profitInsideEntityEur: dooProfitInsideCompany,
    dividendTaxRatePct: inputs.payoutDividendToOwner ? 12 : 0,
    dividendTaxEur: dooDividendTaxApplied,
    netCashToInvestorEur: dooNetCashToInvestor,
    netPersonalCashEur: dooNetPersonalCash,
    totalTaxesToStateEur: dooTotalTaxesToState,
    effectiveTaxBurdenPct: dooEffectiveBurdenPct,
    netRoiPct: dooNetRoiPct,
    ppoCashflowAdvantageEur: dooPpoCashflowAdvantage,
    buyerAdditionalPpnEur: 0,
    warnings: dooWarnings,
    advantages: dooAdvantages,
  };

  // =========================================================================
  // SCENARIO B: FIZIČKA OSOBA (GRAĐANIN)
  // =========================================================================
  const privLandTax = inputs.landSellerIsVatPayer
    ? Math.round(inputs.landPurchaseEur * VAT_RATE)
    : Math.round(inputs.landPurchaseEur * PPN_RATE);
  const privLandEffectiveCost = inputs.landPurchaseEur + privLandTax;

  // Private individual CANNOT recover 25% VAT on construction, design or marketing!
  const privConstructionVat = Math.round(inputs.constructionNetEur * VAT_RATE);
  const privDesignMarketingVat = Math.round(
    (inputs.designAndUtilitiesNetEur + inputs.marketingAndFinancingNetEur) * VAT_RATE,
  );
  const privTotalUnrecoverableVat = privConstructionVat + privDesignMarketingVat + (inputs.landSellerIsVatPayer ? privLandTax : 0);

  const privConstructionEffectiveCost = inputs.constructionNetEur + privConstructionVat;
  const privPermitsAndOtherEffectiveCost =
    inputs.municipalAndWaterFeesEur +
    inputs.designAndUtilitiesNetEur +
    inputs.marketingAndFinancingNetEur +
    privDesignMarketingVat;

  const privTotalEffectiveCost =
    privLandEffectiveCost + privConstructionEffectiveCost + privPermitsAndOtherEffectiveCost;

  // Private individual sells without charging VAT (buyer pays 3% PPN separately)
  const privGrossRevenue = inputs.grossSalePriceEur;
  const privPreTaxProfit = privGrossRevenue - privTotalEffectiveCost;

  // Croatian Income Tax Act Art. 58 (Otuđenje nekretnina):
  // - Selling >= 3 properties/apartments within 5 years triggers 24% income tax (and risk of mandatory VAT/business reclassification!)
  // - Selling within < 2 years without primary residence exemption triggers 24% alienation income tax
  const triggersThreePropertyRule = inputs.unitsSoldCount >= 3;
  const exemptFromAlienationTax =
    !triggersThreePropertyRule &&
    (inputs.holdingYearsBeforeSale >= 2 ||
      (inputs.unitsSoldCount === 1 && inputs.privatePrimaryResidenceExempt));

  const privIncomeTaxRate = exemptFromAlienationTax ? 0 : ALIENATION_INCOME_TAX_RATE;
  const privIncomeTax =
    privPreTaxProfit > 0 ? Math.round(privPreTaxProfit * privIncomeTaxRate) : 0;

  const privNetCash = privPreTaxProfit - privIncomeTax;
  const privBuyerPpn = Math.round(inputs.grossSalePriceEur * PPN_RATE);

  const privTotalTaxesToState =
    privTotalUnrecoverableVat +
    (inputs.landSellerIsVatPayer ? 0 : privLandTax) +
    privIncomeTax;
  const privEffectiveBurdenPct =
    inputs.grossSalePriceEur > 0
      ? Number(((privTotalTaxesToState / inputs.grossSalePriceEur) * 100).toFixed(1))
      : 0;
  const privNetRoiPct =
    privTotalEffectiveCost > 0
      ? Number(((privNetCash / privTotalEffectiveCost) * 100).toFixed(1))
      : 0;

  const privWarnings: string[] = [];
  const privAdvantages: string[] = [];

  if (triggersThreePropertyRule) {
    privWarnings.push(
      `KRITIČNA ZAMKA (Čl. 58. Zakona o porezu na dohodak): Prodaja ${inputs.unitsSoldCount} stanova u 5 godina smatra se gospodarskim otuđenjem (>3 nekretnine) — obvezan 24% porez na dohodak i visok rizik prisilnog ulaska u PDV (prag 60.000 € od 2025.)!`,
    );
  } else if (!exemptFromAlienationTax) {
    privWarnings.push(
      `Prodaja unutar 2 godine bez stanovanja podliježe 24% porezu na dohodak od otuđenja (${privIncomeTax.toLocaleString('hr-HR')} €). Čekanjem > 2 godine porez pada na 0 €!`,
    );
  }
  privWarnings.push(
    `Nepovratni PDV 25% na gradnju i usluge iznosi ${privTotalUnrecoverableVat.toLocaleString('hr-HR')} € — ne možete ga odbiti kao građanin.`,
  );
  privWarnings.push(
    `Kupac povrh vaše cijene plaća još 3% PPN (${privBuyerPpn.toLocaleString('hr-HR')} €), što često umanjuje prodajnu cijenu u pregovorima.`,
  );

  if (exemptFromAlienationTax) {
    privAdvantages.push(
      inputs.holdingYearsBeforeSale >= 2
        ? 'Držanje ≥ 2 godine (do 2 nekretnine): 0% poreza na dohodak od otuđenja i bez 12% poreza na dividendu!'
        : 'Izuzeće za stanovanje (1 objekt): 0% poreza na dohodak od otuđenja — sva dobit ide direktno na osobni račun.',
    );
  }
  privAdvantages.push('Bez troška vođenja knjigovodstva d.o.o. i bez ograničenja raspolaganja gotovinom.');

  const privatePerson: TaxScenarioBreakdown = {
    id: 'private',
    title: 'Fizička osoba (građanin)',
    subtitle: triggersThreePropertyRule
      ? `Otuđenje ≥ 3 jedinice → 24% porez + rizik ulaska u PDV!`
      : exemptFromAlienationTax
        ? 'Oslobođeno poreza na dohodak (0% — >2 god. ili stanovanje)'
        : 'Prodaja unutar 2 godine → 24% porez na dohodak od otuđenja',
    landTotalCostEur: privLandEffectiveCost,
    landTaxTypeLabel: inputs.landSellerIsVatPayer
      ? 'PDV 25% (NEPOVRATAN!)'
      : 'PPN 3% (fizički prodavatelj)',
    landTaxCostEur: privLandTax,
    constructionEffectiveCostEur: privConstructionEffectiveCost,
    vatPaidToContractorsUnrecoverableEur: privConstructionVat + privDesignMarketingVat,
    permitsAndOtherEffectiveCostEur: privPermitsAndOtherEffectiveCost,
    totalEffectiveCostEur: privTotalEffectiveCost,
    grossRevenueEur: privGrossRevenue,
    outputVatDueEur: 0,
    recoverableInputVatEur: 0,
    netVatPayableToStateEur: privTotalUnrecoverableVat,
    preTaxProfitEur: privPreTaxProfit,
    incomeOrCorporateTaxRatePct: Math.round(privIncomeTaxRate * 100),
    incomeOrCorporateTaxEur: privIncomeTax,
    profitInsideEntityEur: privNetCash,
    dividendTaxRatePct: 0,
    dividendTaxEur: 0,
    netCashToInvestorEur: privNetCash,
    netPersonalCashEur: privNetCash,
    totalTaxesToStateEur: privTotalTaxesToState,
    effectiveTaxBurdenPct: privEffectiveBurdenPct,
    netRoiPct: privNetRoiPct,
    ppoCashflowAdvantageEur: 0,
    buyerAdditionalPpnEur: privBuyerPpn,
    warnings: privWarnings,
    advantages: privAdvantages,
  };

  const dooAdvantageEur = doo.netCashToInvestorEur - privatePerson.netCashToInvestorEur;
  const dooReinvestAdvantageEur =
    doo.profitInsideEntityEur - privatePerson.netCashToInvestorEur;

  let winner: 'doo' | 'private' | 'tie' = 'tie';
  if (triggersThreePropertyRule || dooAdvantageEur > 1500) {
    winner = 'doo';
  } else if (dooAdvantageEur < -1500) {
    winner = 'private';
  }

  let verdictHeadline: string;
  let verdictExplanation: string;

  if (triggersThreePropertyRule) {
    verdictHeadline = `Obvezna preporuka: d.o.o. u sustavu PDV-a (${dooAdvantageEur >= 0 ? `+${dooAdvantageEur.toLocaleString('hr-HR')} €` : `${dooAdvantageEur.toLocaleString('hr-HR')} €`} razlike)`;
    verdictExplanation = `Za prodaju ${inputs.unitsSoldCount} stambenih jedinica gradnja preko fizičke osobe nosi izravan porezni rizik (pravilo >3 nekretnine u 5 god. + prag PDV-a 60.000 €). Kroz d.o.o. koristite PPO bez predujma PDV-a (${dooPpoCashflowAdvantage.toLocaleString('hr-HR')} € manji pritisak na cash-flow) i kupcu ne naplaćujete 3% PPN.`;
  } else if (winner === 'doo') {
    verdictHeadline = `d.o.o. u sustavu PDV-a ostavlja +${dooAdvantageEur.toLocaleString('hr-HR')} € više čistog novca`;
    verdictExplanation = `Zbog odbitka PDV-a na gradnju/usluge${inputs.landSellerIsVatPayer ? ' i zemljište' : ''} te nižeg poreza na dobit (${Math.round(corpTaxRate * 100)}%), d.o.o. ostvaruje ${doo.netRoiPct}% neto ROI (vs. ${privatePerson.netRoiPct}% kao fizička osoba). Ako dobit reinvestirate bez isplate dividende, prednost raste na +${dooReinvestAdvantageEur.toLocaleString('hr-HR')} €!`;
  } else if (winner === 'private') {
    const absAdv = Math.abs(dooAdvantageEur);
    verdictHeadline = `Fizička osoba ostavlja +${absAdv.toLocaleString('hr-HR')} € više u ovom scenariju`;
    verdictExplanation = `Budući da prodajete ${inputs.unitsSoldCount} objekt i ${exemptFromAlienationTax ? 'ostvarujete oslobođenje od 24% poreza (>2 god. držanja ili stanovanje)' : 'kupujete zemljište bez PDV-a'}, ne obračunavate 25% izlaznog PDV-a na prodajnu cijenu ni 12% na dividendu — imajte na umu da kupac dodatno plaća ~${privBuyerPpn.toLocaleString('hr-HR')} € (3% PPN).`;
  } else {
    verdictHeadline = 'Gotovo izjednačen porezni rezultat (d.o.o. vs. fizička osoba)';
    verdictExplanation = `Razlika u neto kešu je manja od 1.500 €. Ako planirate graditi više projekata u Zadru, d.o.o. je bolji zbog PPO cash-flowa (${dooPpoCashflowAdvantage.toLocaleString('hr-HR')} €) i reinvestiranja bez 12% poreza na dividendu.`;
  }

  return {
    inputs,
    doo,
    privatePerson,
    winner,
    dooAdvantageEur,
    dooReinvestAdvantageEur,
    verdictHeadline,
    verdictExplanation,
  };
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Generates a crisp A4 Croatian Tax Comparison PDF ready for an accountant / tax advisor */
export function openCroatianTaxPdf(
  report: CroatianTaxReport,
  projectName: string,
  municipalityLabel: string,
): void {
  const win = window.open('', '_blank', 'width=940,height=860');
  if (!win) return;
  const today = new Date().toLocaleDateString('hr-HR');
  const { doo, privatePerson: priv, inputs } = report;

  const fmt = (n: number) => `${n.toLocaleString('hr-HR')} €`;

  const html = `<!DOCTYPE html><html lang="hr"><head><meta charset="UTF-8"/>
  <title>Porezni kalkulator RH (d.o.o. vs Fizička osoba) — ${esc(projectName)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color:#141413; font-size:11px; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .bar { position:sticky; top:0; background:#141413; color:#fff; padding:8px 16px; display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; }
    .btn { background:#B8502A; color:#fff; border:none; padding:6px 14px; border-radius:4px; font-weight:700; cursor:pointer; }
    @media print { .bar { display:none; } }
    .wrap { max-width:780px; margin:0 auto; }
    .head { display:flex; justify-content:space-between; border-bottom:2px solid #141413; padding-bottom:10px; margin-bottom:12px; }
    .hero { background:#141413; color:#F6F5F1; border-radius:5px; padding:12px 14px; margin-bottom:12px; }
    table { width:100%; border-collapse:collapse; margin-top:8px; font-size:10.5px; }
    th { text-align:left; background:#F6F5F1; padding:7px 8px; border-bottom:1.5px solid #141413; font-size:9.5px; text-transform:uppercase; }
    td { padding:6px 8px; border-bottom:1px solid rgba(20,20,19,.1); }
    .r { text-align:right; font-family:monospace; }
    .tot td { font-weight:700; background:#F6F5F1; border-top:1.5px solid #141413; }
    .note { margin-top:12px; padding:10px; border:1px solid rgba(20,20,19,.15); border-radius:5px; background:#FCFBF8; font-size:10px; color:#53524D; }
  </style></head><body>
  <div class="bar">
    <span><strong>STRUKTURA 3D</strong> — Porezni sažetak za knjigovođu / investitora (RH 2025/2026)</span>
    <button class="btn" onclick="window.print()">Spremi PDF / Ispiši</button>
  </div>
  <div class="wrap">
    <div class="head">
      <div>
        <div style="font-size:9.5px;font-weight:700;letter-spacing:.12em;color:#B8502A;text-transform:uppercase;">STRUKTURA 3D · POREZNA ANALIZA RH (2025./2026.)</div>
        <h1 style="font-size:18px;margin:3px 0;">Usporedba: d.o.o. u PDV-u vs. Fizička osoba</h1>
        <div style="color:#53524D;">Projekt: <strong>${esc(projectName)}</strong> · ${esc(municipalityLabel)} · ${inputs.unitsSoldCount} jed. · Datum: ${today}</div>
      </div>
      <div style="text-align:right;font-family:monospace;">
        <div style="font-size:10px;color:#7A7972;">PRODAJNA CIJENA (BRUTO)</div>
        <div style="font-size:15px;font-weight:700;">${fmt(inputs.grossSalePriceEur)}</div>
      </div>
    </div>

    <div class="hero">
      <div style="font-size:9px;font-family:monospace;color:#D9825B;letter-spacing:.08em;text-transform:uppercase;">PREPORUČENA STRUKTURA</div>
      <div style="font-size:14px;font-weight:700;margin-top:2px;">${esc(report.verdictHeadline)}</div>
      <div style="font-size:10.5px;color:rgba(255,255,255,.78);margin-top:4px;">${esc(report.verdictExplanation)}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Stavka poreznog i novčanog toka</th>
          <th class="r">d.o.o. u sustavu PDV-a</th>
          <th class="r">Fizička osoba (građanin)</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Nabava zemljišta (uklj. ${esc(doo.landTaxTypeLabel)} / ${esc(priv.landTaxTypeLabel)})</td><td class="r">${fmt(doo.landTotalCostEur)}</td><td class="r">${fmt(priv.landTotalCostEur)}</td></tr>
        <tr><td>Gradnja objekta (efektivni trošak za investitora)</td><td class="r">${fmt(doo.constructionEffectiveCostEur)}</td><td class="r">${fmt(priv.constructionEffectiveCostEur)}</td></tr>
        <tr><td>Dozvole, komunalni/vodni doprinos, projekt, marketing</td><td class="r">${fmt(doo.permitsAndOtherEffectiveCostEur)}</td><td class="r">${fmt(priv.permitsAndOtherEffectiveCostEur)}</td></tr>
        <tr><td><strong>Ukupni efektivni troškovi investicije</strong></td><td class="r"><strong>${fmt(doo.totalEffectiveCostEur)}</strong></td><td class="r"><strong>${fmt(priv.totalEffectiveCostEur)}</strong></td></tr>
        <tr><td>Prihod od prodaje (bez PDV-a za d.o.o. / bruto za građanina)</td><td class="r">${fmt(doo.grossRevenueEur)}</td><td class="r">${fmt(priv.grossRevenueEur)}</td></tr>
        <tr><td>Izlazni PDV na prodaju novogradnje (25%)</td><td class="r">${fmt(doo.outputVatDueEur)}</td><td class="r">0 € (kupac plaća 3% PPN: ${fmt(priv.buyerAdditionalPpnEur)})</td></tr>
        <tr><td>Dobit prije oporezivanja</td><td class="r">${fmt(doo.preTaxProfitEur)}</td><td class="r">${fmt(priv.preTaxProfitEur)}</td></tr>
        <tr><td>Porez na dobit (${doo.incomeOrCorporateTaxRatePct}%) / Porez na otuđenje (${priv.incomeOrCorporateTaxRatePct}%)</td><td class="r" style="color:#B42318;">−${fmt(doo.incomeOrCorporateTaxEur)}</td><td class="r" style="color:#B42318;">−${fmt(priv.incomeOrCorporateTaxEur)}</td></tr>
        <tr><td>Porez na isplatu dobiti / dividendu (${doo.dividendTaxRatePct}% · Zadar 0% prireza)</td><td class="r" style="color:#B42318;">−${fmt(doo.dividendTaxEur)}</td><td class="r">0 €</td></tr>
        <tr class="tot">
          <td>ČISTI NETO NOVAC NA RAČUNU INVESTITORA</td>
          <td class="r" style="color:${doo.netCashToInvestorEur >= 0 ? '#1B6B40' : '#B42318'};font-size:12px;">${fmt(doo.netCashToInvestorEur)} (${doo.netRoiPct}% ROI)</td>
          <td class="r" style="color:${priv.netCashToInvestorEur >= 0 ? '#1B6B40' : '#B42318'};font-size:12px;">${fmt(priv.netCashToInvestorEur)} (${priv.netRoiPct}% ROI)</td>
        </tr>
        <tr><td>Ukupno uplaćeno državi (PDV neto + PPN + porezi)</td><td class="r">${fmt(doo.totalTaxesToStateEur)} (${doo.effectiveTaxBurdenPct}%)</td><td class="r">${fmt(priv.totalTaxesToStateEur)} (${priv.effectiveTaxBurdenPct}%)</td></tr>
      </tbody>
    </table>

    <div class="note">
      <strong>Ključne napomene (RH 2025./2026.):</strong> Prag za obvezni ulazak u PDV od 1.1.2025. iznosi 60.000 €. Za građevinske usluge između dva PDV obveznika primjenjuje se tuzemni prijenos porezne obveze (PPO čl. 75. st. 3. Zakona o PDV-u). Prirez u Gradu Zadru i cijeloj RH je ukinut (0%). Ovaj izračun je informativni model za investicijsko planiranje — konačnu strukturu potvrdite s ovlaštenim poreznim savjetnikom.
    </div>
  </div></body></html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
