import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  FileText,
  Landmark,
  RotateCcw,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  buildDefaultCroatianTaxInputs,
  computeCroatianTaxReport,
  openCroatianTaxPdf,
  type CroatianTaxInputs,
  type TaxScenarioBreakdown,
} from '../engine/croatianTax';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

interface CroatianTaxModalProps {
  config: BuildingConfig;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  onClose: () => void;
}

const fmtEur = (n: number) => `${Math.round(n).toLocaleString('hr-HR')} €`;

export const CroatianTaxModal: React.FC<CroatianTaxModalProps> = ({
  config,
  bom,
  investor,
  zadarZone,
  onClose,
}) => {
  const defaultInputs = useMemo(
    () => buildDefaultCroatianTaxInputs(config, bom, investor, zadarZone),
    [config, bom, investor, zadarZone],
  );
  const [inputs, setInputs] = useState<CroatianTaxInputs>(defaultInputs);

  const patch = (p: Partial<CroatianTaxInputs>) =>
    setInputs((prev) => ({ ...prev, ...p }));

  const report = useMemo(() => computeCroatianTaxReport(inputs), [inputs]);
  const municipalityLabel = config.siteLocation
    ? `${config.siteLocation.cadastralMunicipality}, k.č. ${config.siteLocation.parcelNumber}`
    : 'Zadarska županija';

  const renderScenarioCard = (sc: TaxScenarioBreakdown, isWinner: boolean) => {
    const grossRef = Math.max(1, inputs.grossSalePriceEur);
    const costBarPct = Math.min(100, Math.max(0, (sc.totalEffectiveCostEur / grossRef) * 100));
    const taxBarPct = Math.min(100 - costBarPct, Math.max(0, (sc.totalTaxesToStateEur / grossRef) * 100));
    const profitBarPct = Math.max(0, 100 - costBarPct - taxBarPct);

    return (
      <div
        className={`rounded-[6px] border p-4 flex flex-col justify-between gap-3 bg-white ${
          isWinner
            ? 'border-[#1B6B40] ring-1 ring-[#1B6B40]/25 shadow-sm'
            : 'border-[#141413]/14'
        }`}
      >
        <div className="space-y-3">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#141413]/10">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-[5px] flex items-center justify-center shrink-0 ${
                  sc.id === 'doo'
                    ? 'bg-[#141413] text-[#D9825B]'
                    : 'bg-[#F6F5F1] text-[#141413] border border-[#141413]/15'
                }`}
              >
                {sc.id === 'doo' ? <Building2 className="w-4 h-4" /> : <User className="w-4 h-4" />}
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-sm font-semibold text-[#141413]">{sc.title}</h4>
                  {isWinner && (
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1B6B40] text-white text-[9.5px] font-mono font-bold">
                      ★ ISPLATIVIJE
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#53524D]">{sc.subtitle}</p>
              </div>
            </div>
          </div>

          {/* Highlighted Net Cash Result */}
          <div
            className={`p-3 rounded-[5px] border flex items-center justify-between gap-3 ${
              sc.netCashToInvestorEur >= 0
                ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/25'
                : 'bg-[#B42318]/[0.06] border-[#B42318]/25'
            }`}
          >
            <div>
              <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#53524D]">
                {sc.id === 'doo' && !inputs.payoutDividendToOwner
                  ? 'Čisto na računu firme (d.o.o.)'
                  : 'Čisti keš na računu investitora'}
              </div>
              <div
                className={`text-xl font-mono font-bold mt-0.5 ${
                  sc.netCashToInvestorEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                }`}
              >
                {sc.netCashToInvestorEur >= 0 ? '+' : ''}
                {fmtEur(sc.netCashToInvestorEur)}
              </div>
              {sc.id === 'doo' && !inputs.payoutDividendToOwner && (
                <div className="text-[10px] text-[#53524D] mt-0.5">
                  (Nakon 12% isplate vlasniku: {fmtEur(sc.netPersonalCashEur)})
                </div>
              )}
            </div>
            <div className="text-right shrink-0">
              <div className="text-[9.5px] font-mono uppercase text-[#7A7972]">Neto ROI</div>
              <div className="text-base font-mono font-bold text-[#141413]">{sc.netRoiPct}%</div>
              <div className="text-[10px] font-mono text-[#7A7972]">
                Državi: {sc.effectiveTaxBurdenPct}%
              </div>
            </div>
          </div>

          {/* Stacked visual bar: Cost / State Taxes / Net Profit */}
          <div className="space-y-1">
            <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#EFEDE8] flex">
              <div
                style={{ width: `${costBarPct}%` }}
                className="bg-[#53524D]"
                title={`Troškovi: ${fmtEur(sc.totalEffectiveCostEur)}`}
              />
              <div
                style={{ width: `${taxBarPct}%` }}
                className="bg-[#B42318]"
                title={`Državi (PDV + porezi): ${fmtEur(sc.totalTaxesToStateEur)}`}
              />
              <div
                style={{ width: `${profitBarPct}%` }}
                className="bg-[#1B6B40]"
                title={`Čisto investitoru: ${fmtEur(sc.netCashToInvestorEur)}`}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7972]">
              <span>■ Troškovi</span>
              <span className="text-[#B42318]">■ Državi ({fmtEur(sc.totalTaxesToStateEur)})</span>
              <span className="text-[#1B6B40]">■ Čisto</span>
            </div>
          </div>

          {/* Line-by-line accounting table */}
          <div className="rounded-[5px] bg-[#FAF9F6] border border-[#141413]/10 p-3 space-y-1.5 text-[11.5px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#53524D]">
                Zemljište <span className="text-[10px] text-[#7A7972]">({sc.landTaxTypeLabel})</span>
              </span>
              <span className="font-mono font-medium">{fmtEur(sc.landTotalCostEur)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#53524D]">
                Gradnja{' '}
                <span className="text-[10px] text-[#7A7972]">
                  ({sc.id === 'doo' ? 'neto · PPO/pretporez' : 's 25% PDV-a'})
                </span>
              </span>
              <span className="font-mono font-medium">{fmtEur(sc.constructionEffectiveCostEur)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#53524D]">Dozvole, projekt, marketing</span>
              <span className="font-mono font-medium">{fmtEur(sc.permitsAndOtherEffectiveCostEur)}</span>
            </div>
            <div className="flex justify-between gap-2 pt-1 border-t border-[#141413]/10 font-semibold text-[#141413]">
              <span>Ukupni efektivni trošak</span>
              <span className="font-mono">{fmtEur(sc.totalEffectiveCostEur)}</span>
            </div>

            <div className="flex justify-between gap-2 pt-1.5 border-t border-[#141413]/10">
              <span className="text-[#53524D]">
                {sc.id === 'doo' ? 'Neto prihod (bez 25% PDV)' : 'Bruto prihod od prodaje'}
              </span>
              <span className="font-mono font-semibold text-[#141413]">{fmtEur(sc.grossRevenueEur)}</span>
            </div>

            {sc.id === 'doo' && (
              <div className="flex justify-between gap-2 text-[10.5px] text-[#7A7972]">
                <span>Izlazni PDV (25%) − odbitni pretporez</span>
                <span className="font-mono">
                  {fmtEur(sc.outputVatDueEur)} − {fmtEur(sc.recoverableInputVatEur)} ={' '}
                  <strong className="text-[#141413]">{fmtEur(sc.netVatPayableToStateEur)}</strong>
                </span>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <span className="text-[#53524D]">Dobit prije oporezivanja</span>
              <span className="font-mono font-medium">{fmtEur(sc.preTaxProfitEur)}</span>
            </div>
            <div className="flex justify-between gap-2 text-[#B42318]">
              <span>
                {sc.id === 'doo'
                  ? `Porez na dobit (${sc.incomeOrCorporateTaxRatePct}%)`
                  : `Porez na otuđenje (${sc.incomeOrCorporateTaxRatePct}%)`}
              </span>
              <span className="font-mono font-semibold">−{fmtEur(sc.incomeOrCorporateTaxEur)}</span>
            </div>

            {sc.id === 'doo' && (
              <div className="flex justify-between gap-2 text-[#B42318]">
                <span>Porez na isplatu dobiti / dividendu ({sc.dividendTaxRatePct}%)</span>
                <span className="font-mono font-semibold">−{fmtEur(sc.dividendTaxEur)}</span>
              </div>
            )}

            {sc.id === 'private' && (
              <div className="flex justify-between gap-2 text-[10.5px] text-[#9A5807] pt-1 border-t border-[#141413]/8">
                <span>Kupac dodatno plaća 3% PPN državi</span>
                <span className="font-mono font-semibold">+{fmtEur(sc.buyerAdditionalPpnEur)}</span>
              </div>
            )}
          </div>

          {/* Advantages & Warnings */}
          <div className="space-y-1.5 text-[11px]">
            {sc.advantages.map((adv, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[#14532d]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40] shrink-0 mt-0.5" />
                <span>{adv}</span>
              </div>
            ))}
            {sc.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[#7c2d12]">
                <AlertTriangle className="w-3.5 h-3.5 text-[#B42318] shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1160px] max-h-[93vh] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[5px] bg-[#141413] text-[#D9825B] flex items-center justify-center shrink-0">
              <Calculator className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] sm:text-base font-semibold tracking-tight text-[#141413]">
                  Hrvatski porezni kalkulator: d.o.o. vs. Fizička osoba
                </h2>
                <span className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-semibold bg-[#B8502A]/12 text-[#B8502A]">
                  RH 2025./2026. · Zadar 0% prireza
                </span>
              </div>
              <p className="text-[11px] text-[#53524D] truncate mt-0.5">
                {config.projectName} · {municipalityLabel} · PDV 25%, PPN 3%, Porez na dobit 10/18%, Dividenda 12%, Otuđenje 24%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setInputs(defaultInputs)}
              className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 bg-white hover:bg-[#EFECE6] text-xs font-medium text-[#53524D] hover:text-[#141413] flex items-center gap-1 cursor-pointer"
              title="Vrati vrijednosti iz trenutnog troškovnika i investitorskog elaborata"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sinkroniziraj s projektom</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 transition cursor-pointer"
              title="Zatvori (Esc)"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* VERDICT BANNER */}
          <div className="rounded-[6px] bg-[#141413] text-[#F6F5F1] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#D9825B] font-semibold flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5" />
                Konačni neto novac na računu investitora
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                {report.verdictHeadline}
              </h3>
              <p className="text-xs text-white/75 leading-relaxed">
                {report.verdictExplanation}
              </p>
            </div>
            <div className="shrink-0 flex flex-row lg:flex-col gap-3 lg:text-right border-t lg:border-t-0 lg:border-l border-white/15 pt-2.5 lg:pt-0 lg:pl-4">
              <div>
                <div className="text-[9.5px] font-mono uppercase text-white/55">PPO Cash-Flow ušteda (d.o.o.)</div>
                <div className="text-sm font-mono font-bold text-[#D9825B]">
                  {fmtEur(report.doo.ppoCashflowAdvantageEur)}
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-mono uppercase text-white/55">Ako d.o.o. reinvestira dobit</div>
                <div className="text-sm font-mono font-bold text-[#4ade80]">
                  {report.dooReinvestAdvantageEur >= 0 ? '+' : ''}
                  {fmtEur(report.dooReinvestAdvantageEur)} vs. FO
                </div>
              </div>
            </div>
          </div>

          {/* COMPACT INTERACTIVE ASSUMPTIONS BAR */}
          <div className="rounded-[6px] border border-[#141413]/12 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-[0.09em] font-bold text-[#141413] flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#B8502A]" />
                Ulazni podaci projekta i porezni režim
              </span>
              <span className="text-[10.5px] text-[#7A7972]">
                Automatski povučeno iz tvog zadarskog troškovnika — slobodno prilagodi!
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] text-[#53524D] mb-1">Zemljište (€)</label>
                <input
                  type="number"
                  step={5000}
                  min={0}
                  value={inputs.landPurchaseEur}
                  onChange={(e) => patch({ landPurchaseEur: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full h-8 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold focus:outline-none focus:border-[#B8502A]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#53524D] mb-1">Gradnja neto bez PDV (€)</label>
                <input
                  type="number"
                  step={5000}
                  min={0}
                  value={inputs.constructionNetEur}
                  onChange={(e) => patch({ constructionNetEur: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full h-8 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold focus:outline-none focus:border-[#B8502A]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#53524D] mb-1">Komunalni/Vodni (€)</label>
                <input
                  type="number"
                  step={1000}
                  min={0}
                  value={inputs.municipalAndWaterFeesEur}
                  onChange={(e) => patch({ municipalAndWaterFeesEur: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full h-8 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#53524D] mb-1">Projekt &amp; marketing neto (€)</label>
                <input
                  type="number"
                  step={1000}
                  min={0}
                  value={inputs.designAndUtilitiesNetEur + inputs.marketingAndFinancingNetEur}
                  onChange={(e) =>
                    patch({
                      designAndUtilitiesNetEur: Math.max(0, Number(e.target.value) || 0),
                      marketingAndFinancingNetEur: 0,
                    })
                  }
                  className="w-full h-8 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs focus:outline-none focus:border-[#B8502A]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#B8502A] font-semibold mb-1">Prodajna cijena bruto (€)</label>
                <input
                  type="number"
                  step={10000}
                  min={0}
                  value={inputs.grossSalePriceEur}
                  onChange={(e) => patch({ grossSalePriceEur: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full h-8 px-2 rounded-[4px] bg-[#B8502A]/[0.06] border border-[#B8502A]/40 font-mono text-xs font-bold text-[#141413] focus:outline-none focus:border-[#B8502A]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#53524D] mb-1">Broj jedinica / stanova</label>
                <input
                  type="number"
                  min={1}
                  max={36}
                  value={inputs.unitsSoldCount}
                  onChange={(e) => patch({ unitsSoldCount: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full h-8 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold focus:outline-none focus:border-[#B8502A]"
                />
              </div>
            </div>

            {/* Quick Tax Regime Switches */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#141413]/10 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inputs.landSellerIsVatPayer}
                  onChange={(e) => patch({ landSellerIsVatPayer: e.target.checked })}
                  className="accent-[#B8502A]"
                />
                <span>Zemljište kupujem od firme u PDV-u (25% PDV umjesto 3% PPN)</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inputs.payoutDividendToOwner}
                  onChange={(e) => patch({ payoutDividendToOwner: e.target.checked })}
                  className="accent-[#B8502A]"
                />
                <span>Isplata dobiti na privatni račun (12% porez na dividendu)</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inputs.b2bReverseChargeSale}
                  onChange={(e) => patch({ b2bReverseChargeSale: e.target.checked })}
                  className="accent-[#B8502A]"
                />
                <span>B2B prodaja firmi u PDV-u (PPO bez izlaznog PDV-a)</span>
              </label>

              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-[#53524D]">Držanje (FO):</span>
                {([0, 2] as const).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => patch({ holdingYearsBeforeSale: yr })}
                    className={`px-2 py-0.5 rounded-[3px] font-mono text-[10.5px] border transition cursor-pointer ${
                      inputs.holdingYearsBeforeSale === yr
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/15'
                    }`}
                  >
                    {yr === 0 ? 'Odmah (<2 god.)' : 'Čekam ≥2 god.'}
                  </button>
                ))}
                {inputs.unitsSoldCount === 1 && inputs.holdingYearsBeforeSale < 2 && (
                  <label className="flex items-center gap-1 cursor-pointer ml-1">
                    <input
                      type="checkbox"
                      checked={inputs.privatePrimaryResidenceExempt}
                      onChange={(e) => patch({ privatePrimaryResidenceExempt: e.target.checked })}
                      className="accent-[#1B6B40]"
                    />
                    <span className="text-[10.5px]">Stanovanje (0%)</span>
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* 2-COLUMN SIDE-BY-SIDE COMPARISON */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {renderScenarioCard(report.doo, report.winner === 'doo')}
            {renderScenarioCard(report.privatePerson, report.winner === 'private')}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[#7A7972]">
            Prag PDV-a u RH od 2025.: 60.000 € · Prirez u Zadru: 0% · Informativni izračun za investicijsko planiranje.
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => openCroatianTaxPdf(report, config.projectName, municipalityLabel)}
              className="px-3.5 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
              <span>PDF Porezni sažetak za knjigovođu</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#EFECE6] transition cursor-pointer"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
