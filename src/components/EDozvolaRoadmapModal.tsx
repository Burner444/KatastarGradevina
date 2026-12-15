import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  FileText,
  Landmark,
  Lightbulb,
  Send,
  X,
} from 'lucide-react';
import {
  buildEDozvolaRoadmap,
  exportEDozvolaCsv,
  formatHrDate,
  openEDozvolaPdf,
  ROADMAP_STAGE_META,
  type RoadmapStageId,
  type RoadmapStepStatus,
} from '../engine/eDozvolaRoadmap';
import type { BuildingConfig, ZadarZoneId } from '../types/building';

interface EDozvolaRoadmapModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  onOpenZadarPermits?: () => void;
  onClose: () => void;
}

const STATUS_CYCLE: RoadmapStepStatus[] = ['pending', 'in_progress', 'submitted', 'done'];

const STATUS_META: Record<
  RoadmapStepStatus,
  { label: string; pillClass: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Čeka',
    pillClass: 'bg-[#141413]/6 text-[#53524D] border-[#141413]/15',
    icon: <Circle className="w-3.5 h-3.5" />,
  },
  in_progress: {
    label: 'U izradi',
    pillClass: 'bg-amber-500/15 text-amber-700 border-amber-500/35',
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  submitted: {
    label: 'Predano',
    pillClass: 'bg-blue-500/15 text-blue-700 border-blue-500/35',
    icon: <Send className="w-3.5 h-3.5" />,
  },
  done: {
    label: 'Gotovo ✓',
    pillClass: 'bg-[#1B6B40]/15 text-[#1B6B40] border-[#1B6B40]/35',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
};

export const EDozvolaRoadmapModal: React.FC<EDozvolaRoadmapModalProps> = ({
  config,
  zadarZone,
  onOpenZadarPermits,
  onClose,
}) => {
  const storageKey = useMemo(() => {
    const keyPart = config.siteLocation
      ? `${config.siteLocation.cadastralMunicipality}-${config.siteLocation.parcelNumber}`
      : config.projectName || 'default';
    return `struktura3d.edozvola.${keyPart.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  }, [config.siteLocation, config.projectName]);

  const [startDateIso, setStartDateIso] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [hasPublicSewer, setHasPublicSewer] = useState<boolean>(
    zadarZone === 'zadar_1' || zadarZone === 'zadar_2',
  );
  const [needsSubdivision, setNeedsSubdivision] = useState<boolean>(false);
  const [stageFilter, setStageFilter] = useState<RoadmapStageId | 'all'>('all');

  const [statuses, setStatuses] = useState<Record<string, RoadmapStepStatus>>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as Record<string, RoadmapStepStatus>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(statuses));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, statuses]);

  const report = useMemo(
    () =>
      buildEDozvolaRoadmap(config, zadarZone, startDateIso, {
        hasPublicSewer,
        needsSubdivision,
      }),
    [config, zadarZone, startDateIso, hasPublicSewer, needsSubdivision],
  );

  const cycleStatus = (stepId: string) => {
    setStatuses((prev) => {
      const curr = prev[stepId] ?? 'pending';
      const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(curr) + 1) % STATUS_CYCLE.length];
      return { ...prev, [stepId]: next };
    });
  };

  const setStepStatus = (stepId: string, next: RoadmapStepStatus) => {
    setStatuses((prev) => ({ ...prev, [stepId]: next }));
  };

  const doneCount = report.steps.filter((s) => (statuses[s.id] ?? 'pending') === 'done').length;
  const activeCount = report.steps.filter((s) => {
    const st = statuses[s.id] ?? 'pending';
    return st === 'in_progress' || st === 'submitted';
  }).length;
  const progressPct = Math.round((doneCount / Math.max(1, report.steps.length)) * 100);

  const visibleSteps =
    stageFilter === 'all'
      ? report.steps
      : report.steps.filter((s) => s.stageId === stageFilter);

  const maxWeeks = Math.max(1, report.totalWeeksToExcavation);

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-5">
      <div className="w-full max-w-[1220px] h-[93vh] max-h-[890px] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-[0_28px_80px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4 text-[#D4522E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold tracking-[-0.015em] truncate">
                eDozvola Roadmap — Lista dokumenata i rokova do građevinske dozvole
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {config.projectName} · {report.parcelLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportEDozvolaCsv(report, statuses, config.projectName)}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/40 bg-[#FCFBF8] text-xs font-medium transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B6B40]" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => openEDozvolaPdf(report, statuses, config.projectName)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-medium transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PDF Checklist</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 transition cursor-pointer"
              title="Zatvori (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. TOP SUMMARY KPIS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Pravomoćna građ. dozvola</div>
              <div className="font-display text-lg font-bold mt-0.5 text-[#D4522E]">
                {report.totalWeeksToPermit} tjedana
              </div>
              <div className="text-[11px] font-mono text-[#53524D]">
                Cilj: <strong>{formatHrDate(report.estimatedPermitDateIso)}</strong>
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Početak iskopa (prijava + 8d)</div>
              <div className="font-display text-lg font-bold mt-0.5">
                {report.totalWeeksToExcavation} tjedana
              </div>
              <div className="text-[11px] font-mono text-[#53524D]">
                Datum: <strong>{formatHrDate(report.estimatedExcavationStartIso)}</strong>
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase text-[#7A7972]">Priprema, projekt &amp; doprinosi</div>
              <div className="font-display text-lg font-bold mt-0.5 tabular-nums">
                {report.estimatedPreparationCostEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[11px] text-[#7A7972]">
                Geodet + projekt + HEP + komunalni
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#7A7972]">
                <span>Napredak pripreme</span>
                <span className="font-bold text-[#1B6B40]">{progressPct}%</span>
              </div>
              <div className="font-display text-lg font-bold mt-0.5">
                {doneCount} / {report.steps.length} gotovo
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#141413]/10 overflow-hidden">
                <div
                  className="h-full bg-[#1B6B40] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* 2. SUMMER BAN ALERT & AUTO-DETECTED PARCEL FLAGS */}
          {report.summerBanWarning && (
            <div className="p-3 rounded-[5px] bg-[#C83E2B]/10 border border-[#C83E2B]/40 flex items-start gap-2.5 text-xs">
              <AlertTriangle className="w-4.5 h-4.5 text-[#C83E2B] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[#C83E2B]">
                  Upozorenje: Zadarska ljetna zabrana radova (15.06. – 15.09.)
                </div>
                <p className="text-[#53524D] mt-0.5">{report.summerBanWarning}</p>
              </div>
            </div>
          )}

          {/* 3. CONTROLS BAR: START DATE, SEWER, SUBDIVISION & TRIGGERED BADGES */}
          <div className="p-3.5 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-[#D4522E]" />
                <span className="text-[#53524D] font-medium">Početak pripreme:</span>
                <input
                  type="date"
                  value={startDateIso}
                  onChange={(e) => setStartDateIso(e.target.value)}
                  className="px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-xs"
                />
              </label>

              <label className="flex items-center gap-1.5 text-[#53524D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasPublicSewer}
                  onChange={(e) => setHasPublicSewer(e.target.checked)}
                  className="accent-[#D4522E]"
                />
                <span>Javna kanalizacija uz parcelu</span>
              </label>

              <label className="flex items-center gap-1.5 text-[#53524D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={needsSubdivision}
                  onChange={(e) => setNeedsSubdivision(e.target.checked)}
                  className="accent-[#D4522E]"
                />
                <span>Uključi elaborat parcelacije</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
              {report.flags.isZopUnder100m && (
                <span className="px-2 py-0.5 rounded bg-[#C83E2B]/15 text-[#C83E2B] font-semibold">
                  ZOP &lt; 100 m
                </span>
              )}
              {report.flags.needsGeotechReport && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 font-semibold">
                  Geotehnika obvezna
                </span>
              )}
              {report.flags.hasExistingDguBuilding && (
                <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-700 font-semibold">
                  Uklanjanje DGU objekta
                </span>
              )}
              {report.flags.needsBioPurifierConditions && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 font-semibold">
                  Bio-pročišćivač
                </span>
              )}
              {report.flags.isMultiUnitFireSafety && (
                <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 font-semibold">
                  MUP Požar
                </span>
              )}
            </div>
          </div>

          {/* 4. STAGE FILTER PILLS */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStageFilter('all')}
              className={`px-2.5 py-1 rounded-[4px] border font-medium transition cursor-pointer ${
                stageFilter === 'all'
                  ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                  : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15 hover:border-[#141413]/40'
              }`}
            >
              Sve faze ({report.steps.length})
            </button>
            {(Object.keys(ROADMAP_STAGE_META) as RoadmapStageId[]).map((sid) => {
              const meta = ROADMAP_STAGE_META[sid];
              const cnt = report.steps.filter((s) => s.stageId === sid).length;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => setStageFilter(sid)}
                  className={`px-2.5 py-1 rounded-[4px] border font-medium flex items-center gap-1.5 transition cursor-pointer ${
                    stageFilter === sid
                      ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                      : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15 hover:border-[#141413]/40'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: meta.colorHex }}
                  />
                  <span>
                    {meta.shortLabel} ({cnt})
                  </span>
                </button>
              );
            })}
          </div>

          {/* 5. INTERACTIVE CHECKLIST + GANTT TIMELINE ROWS */}
          <div className="space-y-2">
            {visibleSteps.map((step) => {
              const st = statuses[step.id] ?? 'pending';
              const stMeta = STATUS_META[st];
              const stageColor = ROADMAP_STAGE_META[step.stageId].colorHex;
              const leftPct = (step.startWeek / maxWeeks) * 100;
              const widthPct = Math.max(4, (step.durationWeeks / maxWeeks) * 100);

              return (
                <div
                  key={step.id}
                  className={`p-3 rounded-[5px] border transition ${
                    st === 'done'
                      ? 'bg-[#1B6B40]/[0.04] border-[#1B6B40]/25'
                      : 'bg-[#FCFBF8] border-[#141413]/12 hover:border-[#141413]/30'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Left: Code, Title, Authority & Parcel Trigger */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => cycleStatus(step.id)}
                        className={`mt-0.5 px-2 py-1 rounded-[4px] border text-[10.5px] font-semibold flex items-center gap-1 shrink-0 transition cursor-pointer ${stMeta.pillClass}`}
                        title="Klikni za promjenu statusa (Čeka → U izradi → Predano → Gotovo)"
                      >
                        {stMeta.icon}
                        <span>{stMeta.label}</span>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded text-white"
                            style={{ backgroundColor: stageColor }}
                          >
                            {step.code}
                          </span>
                          <h4
                            className={`text-[12.5px] font-semibold leading-snug ${
                              st === 'done' ? 'line-through opacity-65' : 'text-[#141413]'
                            }`}
                          >
                            {step.title}
                          </h4>
                          {step.parcelTriggerReason && (
                            <span className="px-1.5 py-0.5 rounded bg-[#D4522E]/12 text-[#D4522E] text-[9.5px] font-mono font-semibold">
                              ★ {step.parcelTriggerReason}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-[#53524D] mt-1">{step.description}</p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-[#7A7972]">
                          <span>
                            Tijelo: <strong className="text-[#141413]">{step.authority}</strong>
                          </span>
                          <span className="font-mono">Portal: {step.portalHint}</span>
                          {step.estimatedCostEur > 0 && (
                            <span className="font-mono text-[#141413] font-semibold">
                              ~{step.estimatedCostEur.toLocaleString('hr-HR')} €
                            </span>
                          )}
                        </div>

                        {step.zadarTip && (
                          <div className="mt-1.5 flex items-start gap-1.5 text-[10.5px] text-[#53524D] bg-[#F6F5F1] px-2.5 py-1.5 rounded-[4px] border border-[#141413]/8">
                            <Lightbulb className="w-3.5 h-3.5 text-[#D4522E] shrink-0 mt-0.5" />
                            <span>{step.zadarTip}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Visual Mini Gantt Bar + Quick Status Select */}
                    <div className="lg:w-[240px] shrink-0 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7972]">
                        <span>
                          Tj. {step.startWeek + 1}–{Math.ceil(step.endWeek)}
                        </span>
                        <span className="font-semibold text-[#141413]">
                          {step.durationWeeks} tj.
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#141413]/8 relative overflow-hidden">
                        <div
                          className="absolute top-0 bottom-0 rounded-full transition-all"
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            backgroundColor: st === 'done' ? '#1B6B40' : stageColor,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        {STATUS_CYCLE.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setStepStatus(step.id, opt)}
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono transition cursor-pointer ${
                              st === opt
                                ? 'bg-[#141413] text-[#F6F5F1]'
                                : 'text-[#7A7972] hover:bg-[#141413]/8'
                            }`}
                          >
                            {opt === 'pending'
                              ? 'Čeka'
                              : opt === 'in_progress'
                                ? 'Radi se'
                                : opt === 'submitted'
                                  ? 'Predano'
                                  : '✓'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#7A7972]">
            Aktivno u radu/predano: <strong className="font-mono text-[#141413]">{activeCount}</strong> · Statusi se automatski spremaju lokalno za ovu česticu.
          </div>
          <div className="flex items-center gap-2">
            {onOpenZadarPermits && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenZadarPermits();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#D4522E] text-xs font-medium transition cursor-pointer"
              >
                <Landmark className="w-3.5 h-3.5 text-[#D4522E]" />
                Kalkulator doprinosa &amp; priključaka
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium transition cursor-pointer"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
