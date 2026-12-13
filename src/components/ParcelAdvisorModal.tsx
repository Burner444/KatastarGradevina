import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Compass,
  FileText,
  GitCompare,
  Loader2,
  MapPin,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Waves,
  X,
} from 'lucide-react';
import {
  buildFallbackElevationGrid,
  computeSeaMetrics,
  ZADAR_SITE_PRESETS,
} from '../engine/geolocation';
import {
  computeParcelFeasibilityReport,
  fetchNearbyAccessRoadInfo,
  openParcelFeasibilityPdf,
  type AccessRoadInfo,
  type AdvisorVariant,
  type RiskSeverity,
} from '../engine/parcelAdvisor';
import { buildPpuZoningInfo, resolveIspuMunicipality } from '../engine/ppuZadar';
import type { BuildingConfig, SiteLocationConfig, ZadarZoneId } from '../types/building';

interface ParcelAdvisorModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  onApplyVariant: (variantConfig: BuildingConfig, zone: ZadarZoneId) => void;
  onCompareVariant: (label: string, variantConfig: BuildingConfig) => void;
  onOpenSiteMap: () => void;
  onOpenTaxCalculator?: () => void;
  onCaptureRenderPng?: (upscale?: number) => string | null;
  onClose: () => void;
}

function buildFallbackSite(): SiteLocationConfig {
  const p = ZADAR_SITE_PRESETS[0];
  const sea = computeSeaMetrics(p.lat, p.lng, p.fallbackElevationM);
  const muni = resolveIspuMunicipality(p.lat, p.lng);
  return {
    name: p.name,
    cadastralMunicipality: p.cadastralMunicipality,
    parcelNumber: p.parcelNumber,
    lat: p.lat,
    lng: p.lng,
    elevationM: p.fallbackElevationM,
    realSlopeDeg: p.fallbackSlopeDeg,
    slopeAspectDeg: p.fallbackAspectDeg,
    parcelWidthM: p.defaultParcelW,
    parcelDepthM: p.defaultParcelD,
    buildingRotationDeg: p.defaultRotationDeg,
    setbackM: 3.0,
    roadSetbackM: 5.0,
    detectedZadarZone: p.zone,
    distanceToSeaKm: sea.distanceToSeaKm,
    seaBearingDeg: sea.seaBearingDeg,
    hasSeaView: sea.hasSeaView,
    elevationGrid: buildFallbackElevationGrid(p.fallbackSlopeDeg, p.fallbackAspectDeg),
    neighborBuildings: [],
    neighborSource: 'osm-overpass',
    showNeighborsIn3D: true,
    terrainTextureMode: 'orthophoto',
    orthophotoOpacity: 0.95,
    ppuZoning: buildPpuZoningInfo(
      'M1',
      muni,
      sea.distanceToSeaKm,
      'zadar-gis-model',
      `Ogledna zona M1 (${muni.planTitle}).`,
    ),
  };
}

const RISK_STYLES: Record<
  RiskSeverity,
  { badge: string; border: string; bg: string; label: string; icon: React.ReactNode }
> = {
  critical: {
    badge: 'bg-[#B42318] text-white',
    border: 'border-[#B42318]/30',
    bg: 'bg-[#B42318]/[0.05]',
    label: 'KRITIČNO',
    icon: <ShieldAlert className="w-3.5 h-3.5 text-[#B42318] shrink-0 mt-0.5" />,
  },
  warning: {
    badge: 'bg-[#9A5807] text-white',
    border: 'border-[#9A5807]/25',
    bg: 'bg-[#9A5807]/[0.05]',
    label: 'OPREZ',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-[#9A5807] shrink-0 mt-0.5" />,
  },
  ok: {
    badge: 'bg-[#1B6B40] text-white',
    border: 'border-[#1B6B40]/20',
    bg: 'bg-[#1B6B40]/[0.04]',
    label: 'UREDNO',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40] shrink-0 mt-0.5" />,
  },
};

export const ParcelAdvisorModal: React.FC<ParcelAdvisorModalProps> = ({
  config,
  zadarZone,
  onApplyVariant,
  onCompareVariant,
  onOpenSiteMap,
  onOpenTaxCalculator,
  onCaptureRenderPng,
  onClose,
}) => {
  const hasRealSite = Boolean(config.siteLocation);
  const activeSite = useMemo<SiteLocationConfig>(
    () => config.siteLocation ?? buildFallbackSite(),
    [config.siteLocation],
  );

  const [accessRoad, setAccessRoad] = useState<AccessRoadInfo | null>(null);
  const [checkingRoad, setCheckingRoad] = useState<boolean>(true);
  const [pdfBusy, setPdfBusy] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setCheckingRoad(true);
    setAccessRoad(null);
    fetchNearbyAccessRoadInfo(activeSite.lat, activeSite.lng)
      .then((info) => {
        if (!cancelled) {
          setAccessRoad(info);
          setCheckingRoad(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCheckingRoad(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeSite.lat, activeSite.lng]);

  const effectiveZone: ZadarZoneId = activeSite.detectedZadarZone ?? zadarZone;

  const report = useMemo(
    () => computeParcelFeasibilityReport(config, activeSite, effectiveZone, accessRoad),
    [config, activeSite, effectiveZone, accessRoad],
  );

  const { legal } = report;

  const scoreTone =
    report.feasibilityScore >= 75
      ? 'bg-[#1B6B40] text-white'
      : report.feasibilityScore >= 50
        ? 'bg-[#9A5807] text-white'
        : 'bg-[#B42318] text-white';

  const handleExportPdf = () => {
    setPdfBusy(true);
    try {
      const png = onCaptureRenderPng ? onCaptureRenderPng(1.8) : null;
      openParcelFeasibilityPdf(report, png);
    } finally {
      window.setTimeout(() => setPdfBusy(false), 300);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1220px] max-h-[93vh] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* TOP HEADER */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[5px] bg-[#141413] text-[#D9825B] flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] sm:text-base font-semibold tracking-tight text-[#141413] truncate">
                  Automatski Elaborat Izvodljivosti Čestice
                </h2>
                <span className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-semibold bg-[#B8502A]/12 text-[#B8502A] border border-[#B8502A]/20">
                  ZONA {legal.zoneCode}
                </span>
                <span className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-medium bg-[#141413]/8 text-[#141413]">
                  {activeSite.cadastralMunicipality} · k.č. {activeSite.parcelNumber} · {legal.parcelAreaM2} m²
                </span>
              </div>
              <p className="text-[11px] text-[#53524D] truncate mt-0.5">
                {activeSite.name} · {legal.planTitle} · Nagib {activeSite.realSlopeDeg}° · More {activeSite.distanceToSeaKm} km
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <div className={`px-2.5 py-1 rounded-[4px] font-mono text-xs font-bold flex items-center gap-1.5 ${scoreTone}`}>
              <span>OCJENA</span>
              <span>{report.feasibilityScore}/100</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSiteMap();
              }}
              className="px-3 py-1.5 rounded-[4px] border border-[#141413]/20 bg-white hover:bg-[#EFECE6] text-xs font-medium text-[#141413] flex items-center gap-1.5 transition cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#B8502A]" />
              <span>{hasRealSite ? 'Promijeni k.č.' : 'Odaberi svoju k.č.'}</span>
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
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Notice if default demo parcel is used */}
          {!hasRealSite && (
            <div className="px-3.5 py-2.5 rounded-[5px] bg-[#B8502A]/[0.07] border border-[#B8502A]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#141413]">
                <Compass className="w-4 h-4 text-[#B8502A] shrink-0" />
                <span>
                  Prikazana je ogledna čestica (<strong>Zadar — Diklo</strong>). Kliknite bilo koju stvarnu katastarsku česticu u Zadarskoj županiji za točan DGU/ISPU elaborat.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSiteMap();
                }}
                className="px-2.5 py-1 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4120] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <MapPin className="w-3 h-3" />
                Otvori DGU Kartu Zadra
              </button>
            </div>
          )}

          {/* HERO: RECOMMENDED PROFIT STRATEGY */}
          <div className="rounded-[6px] bg-[#141413] text-[#F6F5F1] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-[#141413]">
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#D9825B] font-semibold flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Preporučena strategija za najveći profit
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-[3px] bg-white/10 text-white/85">
                  {report.feasibilityVerdict}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-semibold leading-snug text-white">
                {report.bestStrategyHeadline}
              </h3>
              <p className="text-xs text-white/75 leading-relaxed">
                {report.bestStrategyExplanation}
              </p>
            </div>

            <div className="flex flex-wrap lg:flex-col gap-2 shrink-0 lg:text-right border-t lg:border-t-0 lg:border-l border-white/15 pt-3 lg:pt-0 lg:pl-5">
              <div>
                <div className="text-[10px] font-mono uppercase text-white/55">Procijenjeno zemljište</div>
                <div className="text-sm font-mono font-semibold text-white">
                  {report.estimatedLandValueEur.toLocaleString('hr-HR')} €
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-white/55">Zadarski benchmark prodaje</div>
                <div className="text-sm font-mono font-semibold text-[#D9825B]">
                  {report.estimatedSalePriceEurM2.toLocaleString('hr-HR')} €/m² NKP
                </div>
              </div>
            </div>
          </div>

          {/* 2-COLUMN GRID: LEGAL ENVELOPE + HIDDEN TRAPS RADAR */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* LEFT: WHAT THE LAW ALLOWS */}
            <section className="lg:col-span-5 rounded-[6px] border border-[#141413]/12 bg-white p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#141413]/10">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#B8502A]" />
                    <h4 className="text-xs font-mono uppercase tracking-[0.08em] font-bold text-[#141413]">
                      Što zakon točno dopušta
                    </h4>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-semibold ${
                      legal.isBuildable
                        ? 'bg-[#1B6B40]/12 text-[#1B6B40]'
                        : 'bg-[#B42318]/12 text-[#B42318]'
                    }`}
                  >
                    {legal.isBuildable ? 'GRAĐEVINSKO' : 'ZABRANA GRADNJE'}
                  </span>
                </div>

                <div className="mt-2.5 text-xs text-[#53524D]">
                  <strong className="text-[#141413]">{legal.zoneCode}</strong> — {legal.zoneFullName}
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Max tlocrtno (k_ig ≤ {legal.maxKig})</div>
                    <div className="text-sm font-mono font-bold text-[#141413] mt-0.5">
                      {legal.maxFootprintM2} m²
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Max BGP (k_is ≤ {legal.maxKis})</div>
                    <div className="text-sm font-mono font-bold text-[#141413] mt-0.5">
                      {legal.maxGrossBgpM2} m²
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Katnost &amp; vijenac</div>
                    <div className="text-sm font-mono font-bold text-[#141413] mt-0.5">
                      do {legal.maxFloors} et. / ≤ {legal.maxEaveHeightM} m
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Optimalno jedinica</div>
                    <div className="text-sm font-mono font-bold text-[#B8502A] mt-0.5">
                      {legal.maxRecommendedUnits === 0
                        ? '0 (zabrana)'
                        : legal.maxRecommendedUnits === 1
                          ? '1 vila / kuća'
                          : `do ${legal.maxRecommendedUnits} stanova`}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Obvezno zelenilo</div>
                    <div className="text-xs font-mono font-semibold text-[#1B6B40] mt-0.5">
                      ≥ {legal.minGreenPct}% ({legal.minGreenAreaM2} m²)
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                    <div className="text-[10px] font-mono text-[#7A7972]">Odmaki &amp; parking</div>
                    <div className="text-xs font-mono font-semibold text-[#141413] mt-0.5">
                      {legal.minSetbackM}m / {legal.minRoadSetbackM}m · {legal.parkingPerUnit} PM/st.
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-[10.5px] text-[#7A7972] pt-2 border-t border-[#141413]/8 flex items-center justify-between">
                <span>Ulična fronta: ~{legal.frontageEdgeM} m</span>
                <span>Min. parcela: {legal.minParcelAreaM2} m²</span>
              </div>
            </section>

            {/* RIGHT: HIDDEN TRAPS RADAR */}
            <section className="lg:col-span-7 rounded-[6px] border border-[#141413]/12 bg-white p-4 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#141413]/10">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#B8502A]" />
                  <h4 className="text-xs font-mono uppercase tracking-[0.08em] font-bold text-[#141413]">
                    Radar skrivenih zamki ({report.risks.length} provjera)
                  </h4>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono">
                  {checkingRoad && (
                    <span className="inline-flex items-center gap-1 text-[#7A7972] mr-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      OSM cesta...
                    </span>
                  )}
                  {report.criticalCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-[#B42318]/12 text-[#B42318] font-bold">
                      {report.criticalCount} KRITIČNO
                    </span>
                  )}
                  {report.warningCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-[#9A5807]/12 text-[#9A5807] font-bold">
                      {report.warningCount} OPREZ
                    </span>
                  )}
                  {report.criticalCount === 0 && report.warningCount === 0 && (
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1B6B40]/12 text-[#1B6B40] font-bold">
                      BEZ KRITIČNIH ZAMKI
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2.5 space-y-2 max-h-[268px] overflow-y-auto pr-1">
                {report.risks.map((risk) => {
                  const st = RISK_STYLES[risk.severity];
                  return (
                    <div
                      key={risk.id}
                      className={`p-2.5 rounded-[4px] border ${st.border} ${st.bg} flex items-start justify-between gap-2.5`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {st.icon}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono font-bold ${st.badge}`}>
                              {st.label}
                            </span>
                            <span className="text-[10px] font-mono uppercase text-[#7A7972]">
                              {risk.category}
                            </span>
                            <span className="text-xs font-semibold text-[#141413]">
                              {risk.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#53524D] leading-snug mt-0.5">
                            {risk.detail}
                          </p>
                        </div>
                      </div>
                      {risk.impactLabel && (
                        <span className="px-2 py-0.5 rounded-[3px] bg-white/80 border border-[#141413]/10 text-[10px] font-mono font-semibold text-[#141413] whitespace-nowrap shrink-0">
                          {risk.impactLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 3 READY-TO-LOAD 3D VARIANTS */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-[0.09em] font-bold text-[#141413]">
                  3 gotove 3D varijante za ovu česticu (1-klik učitavanje)
                </h4>
                <p className="text-[11px] text-[#7A7972]">
                  Svaka varijanta automatski je proračunata kroz Eurocode statiku, fiziku zgrade, zadarski troškovnik, Cut &amp; Fill krš i komunalne doprinose.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {report.variants.map((v: AdvisorVariant) => (
                <div
                  key={v.tier}
                  className={`rounded-[6px] border flex flex-col justify-between transition ${
                    v.recommended
                      ? 'border-[#B8502A] ring-1 ring-[#B8502A]/25 bg-white shadow-md'
                      : 'border-[#141413]/14 bg-white'
                  }`}
                >
                  <div className="p-4 space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-bold uppercase ${
                              v.tier === 'economic'
                                ? 'bg-[#141413]/10 text-[#141413]'
                                : v.tier === 'optimal'
                                  ? 'bg-[#B8502A] text-white'
                                  : 'bg-[#141413] text-[#D9825B]'
                            }`}
                          >
                            {v.badge}
                          </span>
                          {v.recommended && (
                            <span className="px-2 py-0.5 rounded-[3px] text-[9.5px] font-mono font-bold bg-[#1B6B40]/12 text-[#1B6B40] border border-[#1B6B40]/20">
                              ★ NAJVEĆI PROFIT
                            </span>
                          )}
                        </div>
                        <h5 className="text-sm font-semibold text-[#141413] mt-1.5 leading-snug">
                          {v.title}
                        </h5>
                        <div className="text-[10.5px] font-medium text-[#B8502A] mt-0.5">
                          {v.archetypeLabel}
                        </div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1B6B40]/10 text-[#1B6B40] font-mono text-[11px] font-bold shrink-0">
                        {v.energyClass}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#53524D] leading-snug">
                      {v.rationale}
                    </p>

                    {/* Technical Pills */}
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
                        <div className="text-[9px] font-mono text-[#7A7972]">BGP / NKP</div>
                        <div className="text-[11px] font-mono font-semibold text-[#141413]">
                          {v.grossBgpM2}/{v.saleableNkpM2}m²
                        </div>
                      </div>
                      <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
                        <div className="text-[9px] font-mono text-[#7A7972]">k_ig / k_is</div>
                        <div className="text-[11px] font-mono font-semibold text-[#141413]">
                          {v.kig.toFixed(2)} / {v.kis.toFixed(2)}
                        </div>
                      </div>
                      <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
                        <div className="text-[9px] font-mono text-[#7A7972] flex items-center justify-center gap-0.5">
                          <Waves className="w-2.5 h-2.5 text-[#2563EB]" /> More
                        </div>
                        <div className="text-[11px] font-mono font-semibold text-[#141413]">
                          {v.topFloorSeaViewPct > 0 ? `${v.topFloorSeaViewPct}%` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Financial Breakdown */}
                    <div className="rounded-[5px] bg-[#FAF9F6] border border-[#141413]/10 p-2.5 space-y-1 text-[11px]">
                      <div className="flex justify-between text-[#53524D]">
                        <span>Zemljište (procjena)</span>
                        <span className="font-mono">{v.landCostEur.toLocaleString('hr-HR')} €</span>
                      </div>
                      <div className="flex justify-between text-[#53524D]">
                        <span>Gradnja (ključ u ruke)</span>
                        <span className="font-mono">{v.constructionCostEur.toLocaleString('hr-HR')} €</span>
                      </div>
                      <div className="flex justify-between text-[#53524D]">
                        <span>Dozvole, HEP &amp; iskop krša</span>
                        <span className="font-mono">{v.permitsAndCutFillEur.toLocaleString('hr-HR')} €</span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-[#141413]/10 font-medium text-[#141413]">
                        <span>Ukupna investicija</span>
                        <span className="font-mono">{v.totalInvestmentEur.toLocaleString('hr-HR')} €</span>
                      </div>
                      <div className="flex justify-between text-[#53524D]">
                        <span>Tržišna vrijednost</span>
                        <span className="font-mono font-semibold text-[#141413]">
                          {v.estimatedMarketValueEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-[#141413]/15">
                        <div>
                          <div className="text-[9.5px] font-mono uppercase text-[#7A7972]">Neto dobit</div>
                          <div
                            className={`text-sm font-mono font-bold ${
                              v.netProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                            }`}
                          >
                            {v.netProfitEur >= 0 ? '+' : ''}
                            {v.netProfitEur.toLocaleString('hr-HR')} €
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[9.5px] font-mono uppercase text-[#7A7972]">ROI</div>
                          <div
                            className={`text-sm font-mono font-bold ${
                              v.roiPct >= 18
                                ? 'text-[#1B6B40]'
                                : v.roiPct >= 8
                                  ? 'text-[#9A5807]'
                                  : 'text-[#B42318]'
                            }`}
                          >
                            {v.roiPct}%
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Highlights */}
                    <ul className="space-y-1 text-[11px] text-[#53524D]">
                      {v.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40] shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Card Actions */}
                  <div className="p-3 pt-0 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onApplyVariant(v.config, report.zadarZone)}
                      className={`flex-1 py-2 px-3 rounded-[4px] text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        v.recommended
                          ? 'bg-[#B8502A] hover:bg-[#9c4120] text-white'
                          : 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
                      }`}
                    >
                      <span>Učitaj u 3D jednim klikom</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onCompareVariant(`${v.badge} — ${v.title}`, v.config)}
                      className="px-2.5 py-2 rounded-[4px] border border-[#141413]/15 bg-[#F6F5F1] hover:bg-[#EFECE6] text-xs font-medium text-[#141413] flex items-center gap-1 transition cursor-pointer"
                      title="Usporedi s trenutnim projektom (Varijanta A vs B)"
                    >
                      <GitCompare className="w-3.5 h-3.5 text-[#B8502A]" />
                      <span>A/B</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* FOOTER */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[#7A7972]">
            Informativni elaborat temeljen na ISPU PPU/GUP pravilima, DGU katastru, DEM terenu i zadarskim cijenama gradnje 2025/26.
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {onOpenTaxCalculator && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTaxCalculator();
                }}
                className="px-3 py-2 rounded-[4px] border border-[#1B6B40]/35 bg-[#1B6B40]/[0.08] hover:bg-[#1B6B40]/[0.15] text-[#14532d] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-[#1B6B40]" />
                <span>Porez: d.o.o. vs FO</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={pdfBusy}
              className="px-3.5 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-3.5 h-3.5 text-[#D9825B]" />
              <span>{pdfBusy ? 'Priprema PDF-a...' : 'Izvezi PDF Elaborat izvodljivosti'}</span>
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
