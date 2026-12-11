import React, { useMemo } from 'react';
import {
  Award,
  Check,
  Compass,
  FileText,
  MapPin,
  Mountain,
  Scale,
  Waves,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import { ZADAR_SITE_PRESETS } from '../engine/geolocation';
import { ZADAR_SALE_PRICE_BENCHMARKS } from '../engine/investor';
import {
  buildSiteConfigFromLandCandidate,
  createCandidateFromActiveSite,
  evaluateLandCandidate,
  exportLandScoutPdf,
  type EvaluatedLandCandidate,
  type LandScoutCandidate,
  type SeaViewTier,
} from '../engine/landScout';
import type {
  BuildingConfig,
  SiteLocationConfig,
  SoilClassId,
  ZadarZoneId,
} from '../types/building';

interface LandScoutModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  candidates: LandScoutCandidate[];
  onChangeCandidates: (next: LandScoutCandidate[]) => void;
  onActivateParcel: (
    site: SiteLocationConfig,
    landCostEur: number,
    expectedSalePriceEurM2: number,
    floors: number,
    soilClass: SoilClassId,
    zone: ZadarZoneId,
  ) => void;
  onClose: () => void;
}

export const LandScoutModal: React.FC<LandScoutModalProps> = ({
  config,
  zadarZone,
  candidates,
  onChangeCandidates,
  onActivateParcel,
  onClose,
}) => {
  const evaluated = useMemo(
    () => candidates.map((c) => evaluateLandCandidate(c)),
    [candidates],
  );

  const winner = useMemo(() => {
    const sorted = [...evaluated].sort((a, b) => b.score - a.score);
    return sorted[0] ?? null;
  }, [evaluated]);

  const updateCand = (id: string, patch: Partial<LandScoutCandidate>) => {
    onChangeCandidates(candidates.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const applyZadarPresetToSlot = (slotId: string, presetId: string) => {
    const p = ZADAR_SITE_PRESETS.find((z) => z.id === presetId);
    if (!p) return;
    const bench = ZADAR_SALE_PRICE_BENCHMARKS[p.zone];
    const defaultAsk =
      p.zone === 'zadar_1' ? 350 : p.zone === 'zadar_2' ? 220 : p.zone === 'zadar_3' ? 185 : 170;
    updateCand(slotId, {
      name: p.name,
      cadastralMunicipality: p.cadastralMunicipality,
      parcelNumber: p.parcelNumber,
      lat: p.lat,
      lng: p.lng,
      zadarZone: p.zone,
      parcelAreaM2: p.defaultParcelW * p.defaultParcelD,
      askingPriceEurM2: defaultAsk,
      slopeDeg: p.fallbackSlopeDeg,
      elevationM: p.fallbackElevationM,
      expectedSalePriceEurM2: bench.avgEurM2,
      seaViewTier: p.fallbackElevationM >= 15 ? 'panoramic' : 'partial',
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1240px] h-[92vh] max-h-[880px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Land Scout — „Koje zemljište kupiti?” (Usporedba 3 stvarne parcele u Zadru)
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Usporedi maksimalni GUP NKP, komunalni doprinos, iskop u kršu, pogled na more, neto dobit i maksimalnu isplativu cijenu zemljišta (22% ROI)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportLandScoutPdf(evaluated)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
              <span className="hidden sm:inline">PDF Usporedba parcela</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* WINNER BANNER */}
          {winner && (
            <div className="p-3.5 rounded-[5px] bg-[#1B6B40]/[0.07] border border-[#1B6B40]/25 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#1B6B40] text-white flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#1B6B40] font-semibold">
                    Preporučena parcela za kupnju · Skor {winner.score}/100
                  </div>
                  <div className="text-sm font-semibold text-[#141413]">
                    {winner.candidate.name} ({winner.candidate.parcelAreaM2} m² ·{' '}
                    {winner.candidate.askingPriceEurM2} €/m²) — Neto dobit{' '}
                    <span className="font-mono text-[#1B6B40]">
                      +{winner.netProfitEur.toLocaleString('hr-HR')} €
                    </span>{' '}
                    (ROI {winner.roiPct}%)
                  </div>
                  <div className="text-[11px] text-[#53524D]">{winner.verdictNote}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const site = buildSiteConfigFromLandCandidate(winner.candidate);
                  onActivateParcel(
                    site,
                    winner.askingTotalEur,
                    winner.candidate.expectedSalePriceEurM2,
                    winner.candidate.targetFloors,
                    winner.candidate.soilClass,
                    winner.candidate.zadarZone,
                  );
                  onClose();
                }}
                className="px-3.5 py-2 rounded-[4px] bg-[#1B6B40] hover:bg-[#155a35] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Aktiviraj pobjednika u 3D
              </button>
            </div>
          )}

          {/* 3-COLUMN PARCEL COMPARISON CARDS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {evaluated.map((ev: EvaluatedLandCandidate, idx: number) => {
              const c = ev.candidate;
              const isWinner = winner?.candidate.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`rounded-[5px] border flex flex-col overflow-hidden ${
                    isWinner
                      ? 'border-[#1B6B40]/50 bg-[#FCFBF8] shadow-[0_8px_28px_rgba(27,107,64,0.08)]'
                      : 'border-[#141413]/14 bg-[#FCFBF8]'
                  }`}
                >
                  {/* Card Header + Quick Preset / Import Active Site */}
                  <div
                    className={`px-4 py-3 border-b space-y-2 ${
                      isWinner
                        ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20'
                        : 'bg-[#F6F5F1] border-[#141413]/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold text-[#B8502A]">
                        Parcela #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {config.siteLocation && (
                          <button
                            type="button"
                            onClick={() => {
                              const fromActive = createCandidateFromActiveSite(
                                c.id,
                                config,
                                zadarZone,
                              );
                              updateCand(c.id, fromActive);
                            }}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/15 hover:border-[#B8502A] text-[#53524D] cursor-pointer"
                            title="Uvezi trenutno aktivnu parcelu s karte u ovaj stupac"
                          >
                            Uvezi aktivnu
                          </button>
                        )}
                        <span
                          className={`font-mono text-[10.5px] font-bold px-2 py-0.5 rounded ${
                            isWinner
                              ? 'bg-[#1B6B40] text-white'
                              : 'bg-[#141413]/10 text-[#141413]'
                          }`}
                        >
                          {ev.score}/100
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={c.name}
                        onChange={(e) => updateCand(c.id, { name: e.target.value })}
                        className="flex-1 h-7 px-2 rounded bg-[#FCFBF8] border border-[#141413]/15 text-xs font-semibold"
                      />
                      <select
                        value=""
                        onChange={(e) => applyZadarPresetToSlot(c.id, e.target.value)}
                        className="h-7 px-1.5 rounded bg-[#FCFBF8] border border-[#141413]/15 text-[10px] text-[#53524D] cursor-pointer max-w-[92px]"
                        title="Učitaj zadarski predložak"
                      >
                        <option value="">Predložak…</option>
                        {ZADAR_SITE_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name.replace('Zadar — ', '')}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Editable Parcel Parameters */}
                  <div className="px-4 py-3 space-y-2.5 text-[11px] border-b border-[#141413]/10">
                    <select
                      value={c.zadarZone}
                      onChange={(e) => {
                        const z = e.target.value as ZadarZoneId;
                        updateCand(c.id, {
                          zadarZone: z,
                          expectedSalePriceEurM2: ZADAR_SALE_PRICE_BENCHMARKS[z].avgEurM2,
                        });
                      }}
                      className="w-full h-7 px-2 rounded bg-[#F6F5F1] border border-[#141413]/15 text-[11px] cursor-pointer"
                    >
                      {Object.values(ZADAR_ZONES).map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name} ({z.municipalFeeEurM3} €/m³)
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Površina (m²)</span>
                        <input
                          type="number"
                          min={300}
                          max={6000}
                          step={20}
                          value={c.parcelAreaM2}
                          onChange={(e) =>
                            updateCand(c.id, { parcelAreaM2: Math.max(250, Number(e.target.value) || 0) })
                          }
                          className="w-full h-7 px-2 rounded bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Cijena zemljišta (€/m²)</span>
                        <input
                          type="number"
                          min={40}
                          max={1200}
                          step={10}
                          value={c.askingPriceEurM2}
                          onChange={(e) =>
                            updateCand(c.id, { askingPriceEurM2: Math.max(20, Number(e.target.value) || 0) })
                          }
                          className="w-full h-7 px-2 rounded bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold text-[#B8502A]"
                        />
                      </div>
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Prodaja stanova (€/m²)</span>
                        <input
                          type="number"
                          min={2000}
                          max={7500}
                          step={50}
                          value={c.expectedSalePriceEurM2}
                          onChange={(e) =>
                            updateCand(c.id, {
                              expectedSalePriceEurM2: Math.max(1500, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full h-7 px-2 rounded bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Planirane etaže</span>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          step={1}
                          value={c.targetFloors}
                          onChange={(e) =>
                            updateCand(c.id, {
                              targetFloors: Math.max(1, Math.min(6, Number(e.target.value) || 2)),
                            })
                          }
                          className="w-full h-7 px-2 rounded bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Tlo / Iskop krša</span>
                        <select
                          value={c.soilClass}
                          onChange={(e) =>
                            updateCand(c.id, { soilClass: e.target.value as SoilClassId })
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#F6F5F1] border border-[#141413]/15 text-[10.5px]"
                        >
                          <option value="A">Klasa A — Krš (52 €/m³)</option>
                          <option value="B">Klasa B — Šljunak (28 €)</option>
                          <option value="C">Klasa C — Zemlja (22 €)</option>
                        </select>
                      </div>
                      <div>
                        <span className="text-[9.5px] text-[#7A7972] block">Pogled na more</span>
                        <select
                          value={c.seaViewTier}
                          onChange={(e) =>
                            updateCand(c.id, { seaViewTier: e.target.value as SeaViewTier })
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#F6F5F1] border border-[#141413]/15 text-[10.5px]"
                        >
                          <option value="panoramic">Panoramski more</option>
                          <option value="partial">Djelomičan</option>
                          <option value="none">Zaleđe</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* LIVE CALCULATED FEASIBILITY METRICS */}
                  <div className="px-4 py-3 flex-1 space-y-2 text-[11.5px]">
                    <div className="flex justify-between">
                      <span className="text-[#53524D]">Ukupna cijena zemljišta</span>
                      <strong className="font-mono">{ev.askingTotalEur.toLocaleString('hr-HR')} €</strong>
                    </div>

                    {/* Residual Land Value Callout */}
                    <div
                      className={`p-2 rounded-[4px] border text-[10.5px] ${
                        ev.landDealDeltaEurM2 >= 0
                          ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                          : 'bg-[#B42318]/[0.06] border-[#B42318]/20 text-[#B42318]'
                      }`}
                    >
                      <div className="flex justify-between font-mono font-semibold">
                        <span>Max. fer cijena (22% ROI):</span>
                        <span>{ev.maxJustifiedLandEurM2} €/m²</span>
                      </div>
                      <div className="mt-0.5 text-[10px] opacity-90">{ev.verdictNote}</div>
                    </div>

                    <div className="divide-y divide-[#141413]/8 pt-1">
                      <div className="py-1 flex justify-between">
                        <span className="text-[#53524D]">Max GUP BGP / NKP</span>
                        <span className="font-mono font-semibold">
                          {ev.maxGrossBgpM2} / {ev.saleableNkpM2} m² ({ev.estimatedUnits} st.)
                        </span>
                      </div>
                      <div className="py-1 flex justify-between">
                        <span className="text-[#53524D]">Komunalni + vodni ZD</span>
                        <span className="font-mono">
                          {ev.municipalAndWaterFeesEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                      <div className="py-1 flex justify-between">
                        <span className="text-[#53524D] flex items-center gap-1">
                          <Mountain className="w-3 h-3 text-[#7A7972]" />
                          Iskop krša ({c.slopeDeg}°)
                        </span>
                        <span className="font-mono">
                          {ev.excavationAndSitePrepEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                      <div className="py-1 flex justify-between">
                        <span className="text-[#53524D] flex items-center gap-1">
                          <Waves className="w-3 h-3 text-[#0284c7]" />
                          More / Prihod
                        </span>
                        <span className="font-mono">
                          {c.distanceToSeaKm} km · {(ev.apartmentsAndParkingRevenueEur / 1_000_000).toFixed(2)} M€
                        </span>
                      </div>
                      <div className="py-1.5 flex justify-between font-semibold">
                        <span>NETO DOBIT / ROI</span>
                        <span
                          className={`font-mono ${
                            ev.netProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                          }`}
                        >
                          {ev.netProfitEur >= 0 ? '+' : ''}
                          {ev.netProfitEur.toLocaleString('hr-HR')} € ({ev.roiPct}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Activate Button */}
                  <div className="px-4 py-2.5 bg-[#F6F5F1] border-t border-[#141413]/10">
                    <button
                      type="button"
                      onClick={() => {
                        const site = buildSiteConfigFromLandCandidate(c);
                        onActivateParcel(
                          site,
                          ev.askingTotalEur,
                          c.expectedSalePriceEurM2,
                          c.targetFloors,
                          c.soilClass,
                          c.zadarZone,
                        );
                        onClose();
                      }}
                      className={`w-full py-2 px-3 rounded-[4px] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        isWinner
                          ? 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
                          : 'bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#141413]/20 text-[#141413]'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#D9825B]" />
                      Aktiviraj ovu parcelu u 3D
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-2.5 border-t border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between text-[11px] text-[#7A7972]">
          <span className="flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#B8502A]" />
            Proračun koristi GUP Zadar (k_ig ≤ 0.35, k_is ≤ 1.20), stvarne zadarske komunalne zone i cijene iskopa u kršu (2025./2026.).
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:bg-[#EFECE6] cursor-pointer"
          >
            Zatvori
          </button>
        </div>
      </div>
    </div>
  );
};
