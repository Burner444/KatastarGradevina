import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Landmark,
  Leaf,
  Printer,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  computeBankDossierReport,
  getDefaultBankDossierInput,
  openBankDossierPdf,
  type BankDossierInput,
  type BankLoanType,
} from '../engine/bankDossier';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
  ZadarZoneId,
} from '../types/building';

interface BankDossierModalProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  onCaptureRenderPng?: (upscale?: number) => string | null;
  onClose: () => void;
}

export const BankDossierModal: React.FC<BankDossierModalProps> = ({
  config,
  structural,
  physics,
  bom,
  investor,
  zadarZone,
  onCaptureRenderPng,
  onClose,
}) => {
  const [input, setInput] = useState<BankDossierInput>(() =>
    getDefaultBankDossierInput(config, bom, investor, zadarZone),
  );

  const report = useMemo(
    () => computeBankDossierReport(bom, physics, input),
    [bom, physics, input],
  );

  const handleSwitchLoanType = (loanType: BankLoanType) => {
    setInput((prev) => ({
      ...prev,
      loanType,
      equityPct: loanType === 'housing' ? 20 : 30,
      interestRatePct: loanType === 'housing' ? 3.6 : 5.2,
      termYears: loanType === 'housing' ? 25 : 2,
    }));
  };

  const handleExportPdf = () => {
    const png = onCaptureRenderPng?.(1.9) ?? null;
    openBankDossierPdf(config, structural, physics, bom, report, zadarZone, png);
  };

  const isHousing = input.loanType === 'housing';

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1060px] max-h-[90vh] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-3 bg-[#F6F5F1]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#141413] truncate">
                Automatski „Dossier za banku” — 2-stranični PDF kreditni sažetak
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Vrijednost zemljišta, ukupna investicija, rok gradnje, isplata tranši po situacijama i procjena tržišne vrijednosti (LTV)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-0.5 rounded-[4px] bg-[#EAE7E0] border border-[#141413]/10 text-xs">
              <button
                type="button"
                onClick={() => handleSwitchLoanType('housing')}
                className={`px-2.5 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                  isHousing
                    ? 'bg-[#141413] text-[#F6F5F1]'
                    : 'text-[#53524D] hover:text-[#141413]'
                }`}
              >
                Stambeni kredit
              </button>
              <button
                type="button"
                onClick={() => handleSwitchLoanType('project_dev')}
                className={`px-2.5 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                  !isHousing
                    ? 'bg-[#141413] text-[#F6F5F1]'
                    : 'text-[#53524D] hover:text-[#141413]'
                }`}
              >
                Projektni kredit
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/5 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {/* 1. CREDIT & VALUATION INPUTS */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F6F5F1] p-3.5 rounded-[5px] border border-[#141413]/10">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Vrijednost zemljišta (€)
              </label>
              <input
                type="number"
                min={0}
                step={5000}
                value={input.landValueEur}
                onChange={(e) =>
                  setInput((p) => ({ ...p, landValueEur: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full h-8 px-2.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono font-semibold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Tržišna vrijednost nakon gradnje (€)
              </label>
              <input
                type="number"
                min={50000}
                step={10000}
                value={input.estimatedMarketValueEur}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    estimatedMarketValueEur: Math.max(10000, Number(e.target.value) || 0),
                  }))
                }
                className="w-full h-8 px-2.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono font-semibold text-[#1B6B40]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Vlastito učešće (%) · Rezerva (%)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={85}
                  step={5}
                  value={input.equityPct}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, equityPct: Math.min(85, Math.max(0, Number(e.target.value) || 0)) }))
                  }
                  className="w-full h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
                  title="Vlastito učešće investitora (%)"
                />
                <input
                  type="number"
                  min={0}
                  max={20}
                  step={1}
                  value={input.contingencyPct}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, contingencyPct: Math.min(20, Math.max(0, Number(e.target.value) || 0)) }))
                  }
                  className="w-full h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
                  title="Sigurnosna rezerva na gradnju (%)"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Kamata (%) · Rok ({isHousing ? 'god.' : 'god.'}) · Gradnja (mj.)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={0.1}
                  value={input.interestRatePct}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, interestRatePct: Number(e.target.value) || 3.6 }))
                  }
                  className="w-full h-8 px-1.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
                />
                <input
                  type="number"
                  min={1}
                  max={30}
                  step={1}
                  value={input.termYears}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, termYears: Math.max(1, Number(e.target.value) || 20) }))
                  }
                  className="w-full h-8 px-1.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
                />
                <input
                  type="number"
                  min={6}
                  max={36}
                  step={1}
                  value={input.constructionMonths}
                  onChange={(e) =>
                    setInput((p) => ({
                      ...p,
                      constructionMonths: Math.max(6, Number(e.target.value) || 12),
                    }))
                  }
                  className="w-full h-8 px-1.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Podnositelj zahtjeva / Investitor
              </label>
              <input
                type="text"
                value={input.applicantName}
                onChange={(e) => setInput((p) => ({ ...p, applicantName: e.target.value }))}
                className="w-full h-8 px-2.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Ciljana banka (za zaglavlje elaborata)
              </label>
              <input
                type="text"
                value={input.bankTargetName}
                onChange={(e) => setInput((p) => ({ ...p, bankTargetName: e.target.value }))}
                className="w-full h-8 px-2.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs"
              />
            </div>
          </section>

          {/* 2. PRIMARY BANKING KPI CARDS */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-[5px] bg-[#141413] text-[#F6F5F1]">
              <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#D9825B]">
                UKUPNA INVESTICIJA
              </div>
              <div className="text-lg font-mono font-bold mt-1 tabular-nums">
                {report.totalInvestmentEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] font-mono text-white/70 mt-0.5">
                Gradnja {report.constructionTotalInclVatEur.toLocaleString('hr-HR')} €
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Iznos kredita</div>
              <div className="text-lg font-mono font-bold text-[#B8502A] mt-1 tabular-nums">
                {report.loanAmountEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D] mt-0.5">
                Učešće {report.equityEur.toLocaleString('hr-HR')} € ({input.equityPct}%)
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Vrijednost po dovršetku</div>
              <div className="text-lg font-mono font-bold text-[#1B6B40] mt-1 tabular-nums">
                {report.estimatedMarketValueEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] font-mono text-[#1B6B40] mt-0.5 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" />
                {report.valueGainEur >= 0 ? '+' : ''}
                {report.valueGainEur.toLocaleString('hr-HR')} € ({report.valueGainPct}%)
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Omjer LTV (Kolateral)</div>
              <div
                className={`text-lg font-mono font-bold mt-1 tabular-nums ${
                  report.ltvStatus === 'excellent'
                    ? 'text-[#1B6B40]'
                    : report.ltvStatus === 'acceptable'
                      ? 'text-[#9A5807]'
                      : 'text-[#B42318]'
                }`}
              >
                {report.ltvPct}%
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                LTC {report.ltcPct}% troška
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">
                {isHousing ? 'Mjesečni anuitet' : 'Kamata u gradnji'}
              </div>
              <div className="text-lg font-mono font-bold text-[#141413] mt-1 tabular-nums">
                {isHousing
                  ? `${report.monthlyAnnuityEur.toLocaleString('hr-HR')} €`
                  : `${report.projectFinancingInterestEur.toLocaleString('hr-HR')} €`}
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                {isHousing ? `${input.interestRatePct}% · ${input.termYears} god.` : `${input.constructionMonths} mj. financiranja`}
              </div>
            </div>
          </section>

          {/* 3. LTV COLLATERAL STATUS + GREEN LOAN ELIGIBILITY */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div
              className={`p-3 rounded-[5px] border flex items-start gap-2.5 text-xs ${
                report.ltvStatus === 'excellent'
                  ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/25 text-[#14532d]'
                  : report.ltvStatus === 'acceptable'
                    ? 'bg-[#9A5807]/[0.06] border-[#9A5807]/25 text-[#78350f]'
                    : 'bg-[#B42318]/[0.07] border-[#B42318]/30 text-[#991b1b]'
              }`}
            >
              {report.ltvStatus === 'tight' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold">Procjena kolaterala banke</div>
                <div className="text-[11px] mt-0.5 opacity-90">{report.ltvVerdict}</div>
              </div>
            </div>

            <div
              className={`p-3 rounded-[5px] border flex items-start gap-2.5 text-xs ${
                report.greenLoanEligible
                  ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/25 text-[#14532d]'
                  : 'bg-[#F6F5F1] border-[#141413]/12 text-[#53524D]'
              }`}
            >
              {report.greenLoanEligible ? (
                <Leaf className="w-4 h-4 shrink-0 mt-0.5 text-[#1B6B40]" />
              ) : (
                <Building2 className="w-4 h-4 shrink-0 mt-0.5 text-[#7A7972]" />
              )}
              <div>
                <div className="font-semibold">
                  {report.greenLoanEligible
                    ? `Zeleni kredit pogodan (nZEB razred ${physics.energyClass})`
                    : `Energetski razred ${physics.energyClass}`}
                </div>
                <div className="text-[11px] mt-0.5 opacity-90">
                  {report.greenLoanEligible
                    ? 'Većina banaka u RH odobrava 0.20–0.40 p.b. nižu kamatnu stopu za nZEB A+/A novogradnju.'
                    : 'Unaprijedite izolaciju na A/A+ razred za povlaštene zelene stambene kredite.'}
                </div>
              </div>
            </div>
          </section>

          {/* 4. CONSTRUCTION TRANCHE DISBURSEMENT TABLE (4 SITUATIONS) */}
          <section className="rounded-[5px] border border-[#141413]/12 overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#B8502A]" />
                Dinamika isplate tranši kredita po situacijama ({input.constructionMonths} mjeseci)
              </span>
              <span className="text-[10.5px] font-mono text-[#7A7972]">
                4 građevinske situacije · nadzorni inženjer
              </span>
            </div>
            <div className="divide-y divide-[#141413]/8">
              {report.tranches.map((tr) => (
                <div
                  key={tr.trancheNo}
                  className="px-4 py-2.5 grid grid-cols-1 md:grid-cols-[95px_1fr_115px_125px] items-center gap-2 text-xs"
                >
                  <div>
                    <span className="px-2 py-0.5 rounded bg-[#141413] text-[#F6F5F1] font-mono text-[10.5px] font-semibold">
                      Tranša {tr.trancheNo}
                    </span>
                    <div className="text-[10px] font-mono text-[#7A7972] mt-1">{tr.monthRange}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#141413]">
                      {tr.title}{' '}
                      <span className="font-mono text-[10px] text-[#B8502A]">({tr.phasesLabel})</span>
                    </div>
                    <div className="text-[10.5px] text-[#53524D] mt-0.5">{tr.bankCondition}</div>
                  </div>
                  <div className="md:text-right font-mono">
                    <div className="text-[10px] text-[#7A7972]">Radovi s PDV</div>
                    <div className="font-medium text-[#141413]">
                      {tr.constructionCostEur.toLocaleString('hr-HR')} €
                    </div>
                  </div>
                  <div className="md:text-right font-mono">
                    <div className="text-[10px] text-[#7A7972]">Isplata kredita ({tr.sharePct}%)</div>
                    <div className="font-bold text-[#B8502A]">
                      {tr.loanDisbursementEur.toLocaleString('hr-HR')} €
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[#53524D]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40]" />
            <span>
              PDF automatski ubacuje HD 3D render naslovnice, DGU podatke čestice, rekapitulaciju F0–F8 i plan tranši na točno 2 A4 stranice.
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#EFECE6] transition cursor-pointer"
            >
              Zatvori
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-4 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#D9825B]" />
              Generiraj 2-stranični PDF Dossier za banku
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
