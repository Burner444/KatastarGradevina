import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import {
  buildDefaultCroatianTaxInputs,
  computeCroatianTaxReport,
  type CroatianTaxInputs,
} from '../croatianTax';
import { computeInvestorFeasibility } from '../investor';
import { evaluateStructure } from '../structural';

function makeBaseTaxInputs(overrides: Partial<CroatianTaxInputs> = {}): CroatianTaxInputs {
  return {
    landPurchaseEur: 180_000,
    landSellerIsVatPayer: false,
    constructionNetEur: 320_000,
    municipalAndWaterFeesEur: 18_000,
    designAndUtilitiesNetEur: 22_000,
    marketingAndFinancingNetEur: 20_000,
    grossSalePriceEur: 850_000,
    unitsSoldCount: 1,
    holdingYearsBeforeSale: 0,
    privatePrimaryResidenceExempt: false,
    payoutDividendToOwner: true,
    b2bReverseChargeSale: false,
    ...overrides,
  };
}

describe('Hrvatski porezni kalkulator (d.o.o. vs. Fizička osoba)', () => {
  it('primjenjuje točnu stopu poreza na dobit od 10% za neto prihode ≤ 1.000.000 €', () => {
    const rep = computeCroatianTaxReport(makeBaseTaxInputs({ grossSalePriceEur: 900_000 }));
    expect(rep.doo.incomeOrCorporateTaxRatePct).toBe(10);
  });

  it('automatski podiže porez na dobit na 18% čim neto prihod d.o.o. prijeđe 1.000.000 €', () => {
    const rep = computeCroatianTaxReport(
      makeBaseTaxInputs({
        landPurchaseEur: 350_000,
        constructionNetEur: 750_000,
        grossSalePriceEur: 1_900_000,
        unitsSoldCount: 4,
      }),
    );
    expect(rep.doo.incomeOrCorporateTaxRatePct).toBe(18);
  });

  it('primjenjuje 12% poreza na dividendu pri isplati vlasniku i 0% pri reinvestiranju u d.o.o.', () => {
    const withPayout = computeCroatianTaxReport(makeBaseTaxInputs({ payoutDividendToOwner: true }));
    const reinvested = computeCroatianTaxReport(makeBaseTaxInputs({ payoutDividendToOwner: false }));

    expect(withPayout.doo.dividendTaxRatePct).toBe(12);
    expect(withPayout.doo.dividendTaxEur).toBeGreaterThan(0);

    expect(reinvested.doo.dividendTaxRatePct).toBe(0);
    expect(reinvested.doo.dividendTaxEur).toBe(0);
    expect(reinvested.doo.netCashToInvestorEur).toBeGreaterThan(withPayout.doo.netCashToInvestorEur);
  });

  it('fizička osoba plaća 3% PPN na privatno zemljište i gubi 25% PDV-a na gradnju, dok d.o.o. koristi PPO (0% PDV na gradnju) + odbitak pretporeza', () => {
    const rep = computeCroatianTaxReport(makeBaseTaxInputs({ landSellerIsVatPayer: false }));

    expect(rep.privatePerson.landTaxCostEur).toBeCloseTo(180_000 * 0.03, 0);
    expect(rep.privatePerson.vatPaidToContractorsUnrecoverableEur).toBeGreaterThan(80_000);
    expect(rep.doo.ppoCashflowAdvantageEur).toBeCloseTo(320_000 * 0.25, -1);
    expect(rep.doo.recoverableInputVatEur).toBeCloseTo((22_000 + 20_000) * 0.25, 0);
  });

  it('kada se zemljište kupuje od firme u sustavu PDV-a (25%), d.o.o. odbija 45.000 € pretporeza na zemljište dok fizička osoba gubi 25%', () => {
    const rep = computeCroatianTaxReport(makeBaseTaxInputs({ landSellerIsVatPayer: true }));

    expect(rep.privatePerson.landTaxCostEur).toBeCloseTo(180_000 * 0.25, 0);
    expect(rep.doo.landTaxCostEur).toBe(0); // PDV odbijen kao pretporez
    expect(rep.doo.recoverableInputVatEur).toBeCloseTo((180_000 + 22_000 + 20_000) * 0.25, 0);
  });

  it('fizička osoba plaća 24% poreza na dohodak od otuđenja unutar 2 godine, a 0% nakon 2+ godine držanja', () => {
    const immediate = computeCroatianTaxReport(
      makeBaseTaxInputs({ holdingYearsBeforeSale: 0, privatePrimaryResidenceExempt: false }),
    );
    const held3Years = computeCroatianTaxReport(
      makeBaseTaxInputs({ holdingYearsBeforeSale: 3, privatePrimaryResidenceExempt: false }),
    );

    expect(immediate.privatePerson.incomeOrCorporateTaxRatePct).toBe(24);
    expect(immediate.privatePerson.incomeOrCorporateTaxEur).toBeGreaterThan(0);

    expect(held3Years.privatePerson.incomeOrCorporateTaxRatePct).toBe(0);
    expect(held3Years.privatePerson.incomeOrCorporateTaxEur).toBe(0);
    expect(held3Years.privatePerson.netCashToInvestorEur).toBeGreaterThan(
      immediate.privatePerson.netCashToInvestorEur,
    );
  });

  it('oslobađa fizičku osobu poreza na otuđenje za 1 nekretninu koja je služila za stanovanje', () => {
    const rep = computeCroatianTaxReport(
      makeBaseTaxInputs({
        unitsSoldCount: 1,
        holdingYearsBeforeSale: 0,
        privatePrimaryResidenceExempt: true,
      }),
    );

    expect(rep.privatePerson.incomeOrCorporateTaxEur).toBe(0);
  });

  it('kod prodaje ≥ 4 stana upozorava fizičku osobu na rizik samostalne djelatnosti i PDV praga', () => {
    const rep = computeCroatianTaxReport(
      makeBaseTaxInputs({
        unitsSoldCount: 6,
        holdingYearsBeforeSale: 3,
        grossSalePriceEur: 1_800_000,
        constructionNetEur: 850_000,
      }),
    );

    expect(rep.privatePerson.warnings.length).toBeGreaterThan(0);
    expect(rep.privatePerson.warnings.some((w) => w.toLowerCase().includes('pdv') || w.toLowerCase().includes('3 nekretnine'))).toBe(true);
  });

  it('B2B prodaja (prijenos porezne obveze) smanjuje izlazni PDV na 0 € za d.o.o.', () => {
    const b2c = computeCroatianTaxReport(makeBaseTaxInputs({ b2bReverseChargeSale: false }));
    const b2b = computeCroatianTaxReport(makeBaseTaxInputs({ b2bReverseChargeSale: true }));

    expect(b2c.doo.outputVatDueEur).toBeGreaterThan(100_000);
    expect(b2b.doo.outputVatDueEur).toBe(0);
    expect(b2b.doo.netCashToInvestorEur).toBeGreaterThan(b2c.doo.netCashToInvestorEur);
  });

  it('računa PPO cash-flow prednost (čl. 75. st. 3. Zakona o PDV-u) za d.o.o. iznad 0 €', () => {
    const rep = computeCroatianTaxReport(makeBaseTaxInputs());
    expect(rep.doo.ppoCashflowAdvantageEur).toBeCloseTo(320_000 * 0.25, -1);
  });

  it('buildDefaultCroatianTaxInputs ispravno sinkronizira iznose iz BOM-a i Investitorskog elaborata', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const struct = evaluateStructure(cfg);
    const bom = computeBom(cfg, struct, { zadarZone: 'zadar_1', includePermitsAndUtilities: true });
    const inv = computeInvestorFeasibility(cfg, bom, 'zadar_1');

    const defaults = buildDefaultCroatianTaxInputs(cfg, bom, inv, 'zadar_1');
    const rep = computeCroatianTaxReport(defaults);

    expect(defaults.landPurchaseEur).toBeGreaterThan(0);
    expect(defaults.constructionNetEur).toBeGreaterThan(100_000);
    expect(defaults.grossSalePriceEur).toBeGreaterThan(defaults.constructionNetEur);
    expect(['doo', 'private', 'tie']).toContain(rep.winner);
    expect(rep.verdictHeadline.length).toBeGreaterThan(10);
  });

  it('dosljednost pobjednika: dooAdvantageEur ima isti predznak kao razlika neto gotovine d.o.o. minus FO', () => {
    const rep = computeCroatianTaxReport(makeBaseTaxInputs());
    expect(rep.dooAdvantageEur).toBeCloseTo(
      rep.doo.netCashToInvestorEur - rep.privatePerson.netCashToInvestorEur,
      0,
    );
    if (rep.dooAdvantageEur > 1000) expect(rep.winner).toBe('doo');
    else if (rep.dooAdvantageEur < -1000) expect(rep.winner).toBe('private');
  });
});
