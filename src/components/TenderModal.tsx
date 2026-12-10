import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import {
  createInitialContractorBids,
  evaluateContractorBids,
  exportBidComparisonPdf,
  exportBlankTenderCsv,
  exportBlankTenderPdf,
  type ContractorBid,
} from '../engine/tenderAndBrochure';
import type { BomReport, BuildingConfig, ZadarZoneId } from '../types/building';

interface TenderModalProps {
  config: BuildingConfig;
  bom: BomReport;
  zadarZone: ZadarZoneId;
  bids: ContractorBid[];
  onChangeBids: (next: ContractorBid[]) => void;
  onClose: () => void;
}

export const TenderModal: React.FC<TenderModalProps> = ({
  config,
  bom,
  zadarZone,
  bids,
  onChangeBids,
  onClose,
}) => {
  const summary = useMemo(() => evaluateContractorBids(bom, bids), [bom, bids]);

  const updateBidMeta = (bidId: string, patch: Partial<ContractorBid>) => {
    onChangeBids(bids.map((b) => (b.id === bidId ? { ...b, ...patch } : b)));
  };

  const updatePhaseAmount = (bidId: string, phase: number, amount: number) => {
    onChangeBids(
      bids.map((b) =>
        b.id === bidId
          ? { ...b, phaseBidsEur: { ...b.phaseBidsEur, [phase]: Math.max(0, amount) } }
          : b,
      ),
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1220px] h-[92vh] max-h-[860px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Tender za izvođače &amp; Usporedba ponuda — {config.projectName}
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {ZADAR_ZONES[zadarZone].name} · Preuzmi prazan troškovnik za slanje građevinarima i usporedi 3 pristigle ponude
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer shrink-0"
            title="Zatvori"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. BLANK TENDER EXPORT BAR (POZIV NA DOSTAVU PONUDE) */}
          <section className="p-4 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/12 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-[540px]">
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#B8502A] font-semibold">
                1. Korak · Poziv na dostavu ponude (bez cijena)
              </div>
              <div className="text-xs font-semibold text-[#141413]">
                Pošalji prazan troškovnik s tvojim količinama (F1–F8) na 3–5 građevinskih firmi u Zadru
              </div>
              <div className="text-[11px] text-[#53524D]">
                Sadrži sve stavke, marke materijala i točne količine iz 3D modela — bez tvojih internih procjena cijena.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportBlankTenderCsv(bom, config, zadarZone)}
                className="px-3 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#D9825B]" />
                Prazan Tender (Excel CSV)
              </button>
              <button
                type="button"
                onClick={() => exportBlankTenderPdf(bom, config, zadarZone)}
                className="px-3 py-2 rounded-[4px] border border-[#141413]/20 hover:border-[#141413]/45 bg-[#FCFBF8] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#53524D]" />
                Prazan Tender (PDF)
              </button>
            </div>
          </section>

          {/* 2. BID COMPARISON TOOLBAR & SUMMARY CARDS */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#7A7972] font-semibold">
                2. Korak · Usporedba pristiglih ponuda (EUR bez PDV-a)
              </div>
              <div className="text-[11px] text-[#53524D]">
                Zeleno = najpovoljnija faza · Crveno = &gt;15% skuplje od ZD prosjeka · Narančasto = &lt;-18% oprez na damping / naknadne VTR radove
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeBids(createInitialContractorBids(bom, true))}
                className="px-2.5 py-1.5 rounded-[4px] bg-[#B8502A]/10 hover:bg-[#B8502A]/18 text-[#B8502A] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Učitaj ogledne ZD ponude
              </button>
              <button
                type="button"
                onClick={() => onChangeBids(createInitialContractorBids(bom, false))}
                className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:bg-[#EFECE6] text-[#53524D] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
              >
                <Trash2 className="w-3 h-3" />
                Očisti
              </button>
              <button
                type="button"
                onClick={() => exportBidComparisonPdf(config, summary, zadarZone)}
                className="px-2.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition"
              >
                <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
                Zapisnik usporedbe (PDF)
              </button>
            </div>
          </div>

          {/* SUMMARY CALLOUTS WHEN BIDS ARE ENTERED */}
          {summary.bestOverallId && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(() => {
                const best = summary.evaluated.find((e) => e.bid.id === summary.bestOverallId)!;
                return (
                  <div className="p-3 rounded-[5px] bg-[#1B6B40]/[0.06] border border-[#1B6B40]/25">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#1B6B40] font-semibold flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" />
                      Najpovoljniji ključ u ruke
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#141413]">{best.bid.name}</div>
                    <div className="text-xs font-mono font-semibold text-[#1B6B40] mt-0.5">
                      {best.totalExclVatEur.toLocaleString('hr-HR')} € bez PDV ({best.deltaVsZadarAvgPct >= 0 ? '+' : ''}
                      {best.deltaVsZadarAvgPct}% vs ZD)
                    </div>
                  </div>
                );
              })()}

              <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/12">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  Zadarski tržišni prosjek (referenca)
                </div>
                <div className="mt-1 text-sm font-mono font-semibold text-[#141413]">
                  {summary.zadarTotalExclVatEur.toLocaleString('hr-HR')} € bez PDV
                </div>
                <div className="text-[11px] text-[#53524D] mt-0.5">
                  {Math.round(summary.zadarTotalExclVatEur / Math.max(1, bom.grossAreaM2))} €/m² BGP · s PDV:{' '}
                  {Math.round(summary.zadarTotalExclVatEur * 1.25).toLocaleString('hr-HR')} €
                </div>
              </div>

              <div className="p-3 rounded-[5px] bg-[#B8502A]/[0.06] border border-[#B8502A]/25">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#B8502A] font-semibold">
                  Optimalni miks (podugovaranje po fazama)
                </div>
                <div className="mt-1 text-sm font-mono font-semibold text-[#141413]">
                  {summary.optimalSplitExclVatEur.toLocaleString('hr-HR')} € bez PDV
                </div>
                <div className="text-[11px] text-[#53524D] mt-0.5">
                  Dodatna ušteda:{' '}
                  <strong className="font-mono text-[#1B6B40]">
                    +{summary.savingsVsBestOverallEur.toLocaleString('hr-HR')} €
                  </strong>{' '}
                  vs najpovoljnija cjelovita ponuda
                </div>
              </div>
            </div>
          )}

          {/* 3. INTERACTIVE PHASE-BY-PHASE COMPARISON TABLE */}
          <div className="rounded-[5px] border border-[#141413]/12 overflow-x-auto bg-[#FCFBF8]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6F5F1] border-b border-[#141413]/12 align-top">
                  <th className="text-left px-3 py-3 min-w-[200px] font-medium text-[#53524D]">
                    Faza gradnje (F1–F8)
                  </th>
                  <th className="text-right px-3 py-3 min-w-[120px] font-mono font-semibold text-[#141413]">
                    ZD Prosjek
                    <span className="block text-[10px] font-normal text-[#7A7972]">EUR bez PDV</span>
                  </th>
                  {summary.evaluated.map((ev) => {
                    const isBest = summary.bestOverallId === ev.bid.id;
                    return (
                      <th
                        key={ev.bid.id}
                        className={`px-3 py-2.5 min-w-[205px] border-l border-[#141413]/10 text-left ${
                          isBest ? 'bg-[#1B6B40]/[0.06]' : ''
                        }`}
                      >
                        <input
                          type="text"
                          value={ev.bid.name}
                          onChange={(e) => updateBidMeta(ev.bid.id, { name: e.target.value })}
                          className="w-full font-semibold text-xs bg-transparent border-b border-transparent hover:border-[#141413]/25 focus:border-[#B8502A] focus:outline-none pb-0.5 text-[#141413]"
                        />
                        <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-normal text-[#53524D]">
                          <span>Rok:</span>
                          <input
                            type="number"
                            min={3}
                            max={36}
                            value={ev.bid.durationMonths}
                            onChange={(e) =>
                              updateBidMeta(ev.bid.id, {
                                durationMonths: Number(e.target.value) || 12,
                              })
                            }
                            className="w-11 px-1 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/15 font-mono text-[10px]"
                          />
                          <span>mj. · Jamstvo:</span>
                          <input
                            type="number"
                            min={1}
                            max={15}
                            value={ev.bid.warrantyYears}
                            onChange={(e) =>
                              updateBidMeta(ev.bid.id, {
                                warrantyYears: Number(e.target.value) || 2,
                              })
                            }
                            className="w-10 px-1 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/15 font-mono text-[10px]"
                          />
                          <span>g.</span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#141413]/8">
                {summary.benchmarks.map((b) => {
                  const bestPhase = summary.optimalSplitByPhase[b.phase];
                  return (
                    <tr key={b.phase} className="hover:bg-[#F6F5F1]/60">
                      <td className="px-3 py-2 font-medium text-[#141413]">{b.phaseName}</td>
                      <td className="px-3 py-2 text-right font-mono text-[#53524D]">
                        {b.zadarAvgEur.toLocaleString('hr-HR')} €
                      </td>
                      {bids.map((bid) => {
                        const val = bid.phaseBidsEur[b.phase] ?? 0;
                        const deltaPct =
                          val > 0 && b.zadarAvgEur > 0
                            ? Math.round(((val - b.zadarAvgEur) / b.zadarAvgEur) * 100)
                            : null;
                        const isBestCell = val > 0 && bestPhase?.bidderId === bid.id;
                        const isOverpriced = deltaPct !== null && deltaPct > 15;
                        const isDumping = deltaPct !== null && deltaPct < -18;

                        return (
                          <td
                            key={bid.id}
                            className={`px-3 py-1.5 border-l border-[#141413]/10 ${
                              isBestCell
                                ? 'bg-[#1B6B40]/[0.06]'
                                : isOverpriced
                                  ? 'bg-[#B42318]/[0.05]'
                                  : isDumping
                                    ? 'bg-[#9A5807]/[0.06]'
                                    : ''
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                step={500}
                                placeholder="Upiši €..."
                                value={val === 0 ? '' : val}
                                onChange={(e) =>
                                  updatePhaseAmount(bid.id, b.phase, Number(e.target.value) || 0)
                                }
                                className="w-full h-7 px-2 rounded-[3px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs text-right focus:outline-none focus:border-[#B8502A]"
                              />
                              {deltaPct !== null && (
                                <span
                                  className={`w-11 text-right font-mono text-[10px] font-semibold shrink-0 ${
                                    isOverpriced
                                      ? 'text-[#B42318]'
                                      : isDumping
                                        ? 'text-[#9A5807]'
                                        : isBestCell
                                          ? 'text-[#1B6B40]'
                                          : 'text-[#53524D]'
                                  }`}
                                  title={
                                    isDumping
                                      ? 'Oprez: cijena >18% ispod zadarskog prosjeka — provjeri opseg i VTR!'
                                      : isOverpriced
                                        ? 'Visoka cijena (>15% iznad ZD prosjeka)'
                                        : 'Odstupanje u odnosu na zadarski prosjek'
                                  }
                                >
                                  {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                                </span>
                              )}
                            </div>
                            {isDumping && (
                              <div className="text-[9.5px] text-[#9A5807] flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                Oprez damping / VTR
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                {/* TOTALS FOOTER */}
                <tr className="bg-[#F6F5F1] font-semibold border-t-2 border-[#141413]/20">
                  <td className="px-3 py-2.5">UKUPNO BEZ PDV-a</td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {summary.zadarTotalExclVatEur.toLocaleString('hr-HR')} €
                  </td>
                  {summary.evaluated.map((ev) => (
                    <td
                      key={ev.bid.id}
                      className="px-3 py-2.5 text-right font-mono border-l border-[#141413]/10"
                    >
                      {ev.totalExclVatEur > 0 ? (
                        <div>
                          <div className="text-sm text-[#141413]">
                            {ev.totalExclVatEur.toLocaleString('hr-HR')} €
                          </div>
                          <div className="text-[10px] font-normal text-[#53524D]">
                            {ev.eurPerM2ExclVat} €/m² ·{' '}
                            <span
                              className={
                                ev.deltaVsZadarAvgPct <= 0
                                  ? 'text-[#1B6B40] font-semibold'
                                  : 'text-[#B42318] font-semibold'
                              }
                            >
                              {ev.deltaVsZadarAvgPct >= 0 ? '+' : ''}
                              {ev.deltaVsZadarAvgPct}%
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#87857E] font-normal">Nije uneseno</span>
                      )}
                    </td>
                  ))}
                </tr>

                <tr className="bg-[#FAF9F6]">
                  <td className="px-3 py-2 text-[#53524D]">SVEUKUPNO S PDV-om (25%)</td>
                  <td className="px-3 py-2 text-right font-mono text-[#53524D]">
                    {Math.round(summary.zadarTotalExclVatEur * 1.25).toLocaleString('hr-HR')} €
                  </td>
                  {summary.evaluated.map((ev) => (
                    <td
                      key={ev.bid.id}
                      className="px-3 py-2 text-right font-mono font-semibold border-l border-[#141413]/10 text-[#141413]"
                    >
                      {ev.totalWithVatEur > 0
                        ? `${ev.totalWithVatEur.toLocaleString('hr-HR')} €`
                        : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
