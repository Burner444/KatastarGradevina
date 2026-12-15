import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Compass,
  Download,
  Droplets,
  FileText,
  Landmark,
  MapPin,
  X,
  Zap,
} from 'lucide-react';
import {
  computeZadarPermitsReport,
  detectPermitMunicipality,
  exportZadarPermitsCsv,
  HEP_RATE_EUR_PER_KW_INCL_VAT,
  recommendHepKwPerUnit,
  ZADAR_PERMIT_MUNICIPALITIES,
  type PermitPurpose,
  type ZadarPermitMunicipalityId,
  type ZadarPermitsInput,
} from '../engine/zadarPermits';
import type { BuildingConfig, ZadarZoneId } from '../types/building';

interface ZadarPermitsModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  onSyncBomZone: (zone: ZadarZoneId) => void;
  onOpenEDozvolaRoadmap?: () => void;
  onClose: () => void;
}

const HEP_POWER_STEPS = [
  { kw: 7.36, label: '7.36 kW (1-fazni)' },
  { kw: 11.04, label: '11.04 kW (3-fazni std.)' },
  { kw: 13.8, label: '13.80 kW (3-f + TP/EV)' },
  { kw: 17.25, label: '17.25 kW (Vila + Bazen)' },
  { kw: 20.7, label: '20.70 kW (Lux / 2× EV)' },
];

export const ZadarPermitsModal: React.FC<ZadarPermitsModalProps> = ({
  config,
  zadarZone,
  onSyncBomZone,
  onOpenEDozvolaRoadmap,
  onClose,
}) => {
  const initialMuniId = useMemo(
    () => detectPermitMunicipality(config, zadarZone),
    [config, zadarZone],
  );
  const initialMuniSpec = useMemo(
    () =>
      ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === initialMuniId) ??
      ZADAR_PERMIT_MUNICIPALITIES[1],
    [initialMuniId],
  );

  const [input, setInput] = useState<ZadarPermitsInput>(() => ({
    municipalityId: initialMuniId,
    purpose: config.buildingType === 'villa' ? 'tourist_villa' : 'residential',
    lumpSumDiscount: true,
    hepPowerKwPerUnit: recommendHepKwPerUnit(config),
    hasPublicSewer: initialMuniSpec.publicSewerDefault,
    includeExecutionDesign: config.buildingType === 'villa' || Boolean(config.multiUnit?.enabled),
    includeSupervision: true,
  }));

  const [syncedNotice, setSyncedNotice] = useState(false);

  const report = useMemo(() => computeZadarPermitsReport(config, input), [config, input]);

  const handleSelectMunicipality = (id: ZadarPermitMunicipalityId) => {
    const spec = ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === id);
    setSyncedNotice(false);
    setInput((prev) => ({
      ...prev,
      municipalityId: id,
      hasPublicSewer: spec ? spec.publicSewerDefault : prev.hasPublicSewer,
    }));
  };

  const maxCompareTotal = Math.max(
    1,
    ...report.municipalityComparison.map((c) => c.totalEur),
  );

  const categoryMeta: Array<{
    id: 'doprinosi' | 'prikljucci' | 'geodet' | 'projekt';
    title: string;
    icon: React.ReactNode;
    accent: string;
  }> = [
    {
      id: 'doprinosi',
      title: 'Komunalni & vodni doprinos + dozvole',
      icon: <Landmark className="w-3.5 h-3.5 text-[#B8502A]" />,
      accent: 'text-[#B8502A]',
    },
    {
      id: 'prikljucci',
      title: 'Priključci (HEP ODS, Vodovod, Odvodnja)',
      icon: <Zap className="w-3.5 h-3.5 text-[#0284c7]" />,
      accent: 'text-[#0284c7]',
    },
    {
      id: 'geodet',
      title: 'Geodetski elaborati (Geodet)',
      icon: <Compass className="w-3.5 h-3.5 text-[#1B6B40]" />,
      accent: 'text-[#1B6B40]',
    },
    {
      id: 'projekt',
      title: 'Projektna dokumentacija & Nadzor',
      icon: <FileText className="w-3.5 h-3.5 text-[#53524D]" />,
      accent: 'text-[#141413]',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1140px] max-h-[90vh] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex items-center justify-between gap-4 bg-[#F6F5F1]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#141413] truncate">
                Kalkulator dozvola, doprinosa i priključaka — Zadarska županija (2025/2026)
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Izračun na stvarni obujam vašeg objekta ({report.grossVolumeM3} m³ · {report.grossAreaM2} m² BGP ·{' '}
                {report.unitCount} {report.unitCount === 1 ? 'jedinica' : 'jedinice/stanova'})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenEDozvolaRoadmap && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenEDozvolaRoadmap();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#D4522E]/40 bg-[#D4522E]/10 hover:bg-[#D4522E]/18 text-[#141413] text-xs font-medium transition cursor-pointer"
                title="Otvori korak-po-korak eDozvola Roadmap checklist i rokove u tjednima"
              >
                <FileText className="w-3.5 h-3.5 text-[#D4522E]" />
                <span className="hidden sm:inline">eDozvola Roadmap</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/5 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {/* 1. MUNICIPALITY QUICK SELECTOR */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#B8502A]" />
                Odaberi grad / općinu u Zadarskoj županiji
              </span>
              <span className="text-[11px] text-[#53524D]">
                Komunalni: <strong className="font-mono text-[#B8502A]">{report.municipality.komunalniEurM3.toFixed(2)} €/m³</strong> · Vodni:{' '}
                <strong className="font-mono">{report.municipality.vodniResidentialEurM3.toFixed(2)} €/m³</strong>
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ZADAR_PERMIT_MUNICIPALITIES.map((m) => {
                const active = m.id === input.municipalityId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMunicipality(m.id)}
                    className={`px-2.5 py-1.5 rounded-[4px] text-[11px] font-medium border transition cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                        : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/12 hover:border-[#B8502A]'
                    }`}
                  >
                    <span>{m.shortName}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        active ? 'text-[#D9825B]' : 'text-[#7A7972]'
                      }`}
                    >
                      {m.komunalniEurM3.toFixed(1)}€
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="px-3 py-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 text-[11px] text-[#53524D] flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-[#141413]">{report.municipality.name}</strong> —{' '}
                <span>{report.municipality.areaCoverage}.</span>{' '}
                <span className="text-[#7A7972]">{report.municipality.note}</span>
              </div>
            </div>
          </section>

          {/* 2. INTERACTIVE UTILITY & DESIGN CONTROLS */}
          <section className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#F6F5F1] p-3.5 rounded-[5px] border border-[#141413]/10">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                HEP ODS snaga / jedinici
              </label>
              <select
                value={input.hepPowerKwPerUnit}
                onChange={(e) =>
                  setInput((p) => ({ ...p, hepPowerKwPerUnit: Number(e.target.value) }))
                }
                className="w-full h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs font-mono"
              >
                {HEP_POWER_STEPS.map((st) => (
                  <option key={st.kw} value={st.kw}>
                    {st.label}
                  </option>
                ))}
              </select>
              <div className="text-[10px] text-[#7A7972] mt-1 font-mono">
                Ukupno {report.totalHepKw} kW × {HEP_RATE_EUR_PER_KW_INCL_VAT} €
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                Namjena građevine
              </label>
              <select
                value={input.purpose}
                onChange={(e) =>
                  setInput((p) => ({ ...p, purpose: e.target.value as PermitPurpose }))
                }
                className="w-full h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs"
              >
                <option value="residential">Stambena (kuća / stanovi)</option>
                <option value="tourist_villa">Turistička vila s bazenom</option>
                <option value="commercial_mixed">Poslovno-stambena</option>
              </select>
              <label className="flex items-center gap-1.5 mt-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.lumpSumDiscount}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, lumpSumDiscount: e.target.checked }))
                  }
                  className="accent-[#B8502A]"
                />
                <span>Jednokratno plaćanje (−{report.municipality.lumpSumDiscountPct}%)</span>
              </label>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1 flex items-center gap-1">
                <Droplets className="w-3 h-3 text-[#0284c7]" />
                Odvodnja / kanalizacija
              </label>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, hasPublicSewer: true }))}
                  className={`h-8 rounded-[4px] text-[11px] font-medium border cursor-pointer transition ${
                    input.hasPublicSewer
                      ? 'bg-[#141413] text-white border-[#141413]'
                      : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15'
                  }`}
                >
                  Javna mreža
                </button>
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, hasPublicSewer: false }))}
                  className={`h-8 rounded-[4px] text-[11px] font-medium border cursor-pointer transition ${
                    !input.hasPublicSewer
                      ? 'bg-[#B8502A] text-white border-[#B8502A]'
                      : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15'
                  }`}
                >
                  Bio-pročistač
                </button>
              </div>
              <div className="text-[10px] text-[#7A7972] mt-1 truncate">
                {report.municipality.waterUtilityName}
              </div>
            </div>

            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.includeExecutionDesign}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, includeExecutionDesign: e.target.checked }))
                  }
                  className="accent-[#B8502A]"
                />
                <span>Izvedbeni projekt (+16 €/m²)</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.includeSupervision}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, includeSupervision: e.target.checked }))
                  }
                  className="accent-[#B8502A]"
                />
                <span>Stručni nadzor & ZNR koordinator</span>
              </label>
            </div>
          </section>

          {/* 3. TOP SUMMARY KPI CARDS */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-[5px] bg-[#141413] text-[#F6F5F1]">
              <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#D9825B]">
                UKUPNO DOZVOLE + PRIKLJUČCI
              </div>
              <div className="text-xl font-mono font-bold mt-1 tabular-nums">
                {report.grandTotalEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10.5px] font-mono text-white/70 mt-0.5">
                {report.eurPerM2Bgp} €/m² BGP · {report.eurPerM3} €/m³
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Doprinosi & dozvole</div>
              <div className="text-base font-mono font-semibold text-[#B8502A] mt-1">
                {report.categoryTotals.doprinosi.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D] mt-0.5">Komunalni + Vodni</div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Priključci (HEP, Voda)</div>
              <div className="text-base font-mono font-semibold text-[#0284c7] mt-1">
                {report.categoryTotals.prikljucci.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D] mt-0.5">
                {report.totalHepKw} kW + voda/odvodnja
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Geodet (3 elaborata)</div>
              <div className="text-base font-mono font-semibold text-[#1B6B40] mt-1">
                {report.categoryTotals.geodet.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D] mt-0.5">Situacija, iskolčenje, upis</div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] text-[#7A7972]">Projekt & Nadzor</div>
              <div className="text-base font-mono font-semibold text-[#141413] mt-1">
                {report.categoryTotals.projekt.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] text-[#53524D] mt-0.5">Glavni + nadzor + certifikat</div>
            </div>
          </section>

          {/* 4. SPLIT: DETAILED ITEMIZED BREAKDOWN + CROSS-MUNICIPALITY COMPARISON */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
            {/* Left: Itemized schedule */}
            <div className="space-y-3">
              {categoryMeta.map((cat) => {
                const catItems = report.items.filter((i) => i.category === cat.id);
                return (
                  <div
                    key={cat.id}
                    className="rounded-[5px] border border-[#141413]/10 overflow-hidden bg-white"
                  >
                    <div className="px-3.5 py-2 bg-[#F6F5F1] border-b border-[#141413]/8 flex items-center justify-between">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        {cat.icon}
                        <span>{cat.title}</span>
                      </span>
                      <span className={`font-mono text-xs font-bold ${cat.accent}`}>
                        {report.categoryTotals[cat.id].toLocaleString('hr-HR')} €
                      </span>
                    </div>
                    <div className="divide-y divide-[#141413]/6">
                      {catItems.map((item) => (
                        <div
                          key={item.id}
                          className="px-3.5 py-2 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[#141413]">{item.title}</div>
                            <div className="text-[10.5px] font-mono text-[#7A7972] mt-0.5">
                              {item.formula}
                            </div>
                            {item.note && (
                              <div className="text-[10px] text-[#53524D] mt-0.5">{item.note}</div>
                            )}
                          </div>
                          <div className="font-mono font-semibold text-[#141413] shrink-0 tabular-nums">
                            {item.totalEur.toLocaleString('hr-HR')} €
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right: Cross-Municipality Comparison for THIS Building */}
            <div className="rounded-[5px] border border-[#141413]/12 bg-[#F6F5F1] p-3.5 space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#B8502A]" />
                  Usporedba po općinama (isti objekt)
                </span>
              </div>
              <p className="text-[11px] text-[#53524D] leading-snug">
                Klikni bilo koju općinu da usporediš kolika je ušteda na komunalnom doprinosu i priključcima za vaš objekt od{' '}
                <strong className="font-mono">{report.grossVolumeM3} m³</strong>:
              </p>

              <div className="space-y-2">
                {report.municipalityComparison.map((row) => {
                  const isCurrent = row.id === input.municipalityId;
                  const pct = Math.max(12, Math.round((row.totalEur / maxCompareTotal) * 100));
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => handleSelectMunicipality(row.id)}
                      className={`w-full text-left p-2 rounded-[4px] border transition cursor-pointer ${
                        isCurrent
                          ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                          : 'bg-[#FCFBF8] text-[#141413] border-[#141413]/10 hover:border-[#B8502A]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold flex items-center gap-1.5">
                          <span>{row.shortName}</span>
                          <span
                            className={`text-[9.5px] font-mono ${
                              isCurrent ? 'text-[#D9825B]' : 'text-[#7A7972]'
                            }`}
                          >
                            {row.komunalniEurM3.toFixed(1)} €/m³
                          </span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {row.totalEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div
                          className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                            isCurrent ? 'bg-white/15' : 'bg-[#141413]/10'
                          }`}
                        >
                          <div
                            className={`h-full rounded-full ${
                              isCurrent ? 'bg-[#D9825B]' : 'bg-[#B8502A]/75'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {!isCurrent && row.deltaVsCurrentEur !== 0 && (
                          <span
                            className={`text-[10px] font-mono font-semibold w-16 text-right ${
                              row.deltaVsCurrentEur < 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                            }`}
                          >
                            {row.deltaVsCurrentEur > 0 ? '+' : ''}
                            {row.deltaVsCurrentEur.toLocaleString('hr-HR')}€
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[#7A7972]">
            Informativni obračun prema važećim odlukama JLS Zadarske županije, Hrvatskih voda i HEP ODS tarifa (s PDV-om).
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => exportZadarPermitsCsv(report, config.projectName)}
              className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:bg-[#EFECE6] text-xs font-medium text-[#141413] flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5 text-[#B8502A]" />
              Izvezi CSV
            </button>
            <button
              type="button"
              onClick={() => {
                onSyncBomZone(report.municipality.mappedBomZone);
                setSyncedNotice(true);
              }}
              className="px-3.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
            >
              <Check className="w-3.5 h-3.5 text-[#D9825B]" />
              {syncedNotice
                ? 'Zona primijenjena na troškovnik!'
                : 'Primijeni zonu na troškovnik'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
