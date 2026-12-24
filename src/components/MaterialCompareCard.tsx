import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Flame,
  Maximize2,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  comparePhaseMaterials,
  getCompareCategoriesForPhase,
  type MaterialCompareCategoryId,
} from '../engine/materialCompare';
import type { BuildingConfig } from '../types/building';

interface MaterialCompareCardProps {
  config: BuildingConfig;
  activePhase: number;
  onApplyPatch: (patch: Partial<BuildingConfig>) => void;
}

export const MaterialCompareCard: React.FC<MaterialCompareCardProps> = ({
  config,
  activePhase,
  onApplyPatch,
}) => {
  const categories = useMemo(() => getCompareCategoriesForPhase(activePhase), [activePhase]);
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<MaterialCompareCategoryId | null>(null);
  const [optionAId, setOptionAId] = useState<string>('');
  const [optionBId, setOptionBId] = useState<string>('');

  const activeCategory = useMemo(() => {
    if (categories.length === 0) return null;
    return categories.find((c) => c.id === categoryId) ?? categories[0];
  }, [categories, categoryId]);

  // Reset selected category & smart default A vs. B pair whenever phase or category changes
  useEffect(() => {
    if (!activeCategory) return;
    const cur = activeCategory.currentOptionId(config);
    const validCur = activeCategory.options.some((o) => o.id === cur)
      ? cur
      : activeCategory.options[0].id;
    const challenger = activeCategory.defaultChallengerId(validCur);
    const validChallenger =
      activeCategory.options.some((o) => o.id === challenger && o.id !== validCur)
        ? challenger
        : (activeCategory.options.find((o) => o.id !== validCur)?.id ?? validCur);

    setCategoryId(activeCategory.id);
    setOptionAId(validCur);
    setOptionBId(validChallenger);
  }, [activePhase, activeCategory?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = useMemo(() => {
    if (!open || !activeCategory || !optionAId || !optionBId) return null;
    return comparePhaseMaterials(config, activeCategory.id, optionAId, optionBId);
  }, [open, activeCategory, config, optionAId, optionBId]);

  if (!activeCategory) return null;

  const currentLiveId = activeCategory.currentOptionId(config);
  const previewChallenger = activeCategory.options.find(
    (o) => o.id === activeCategory.defaultChallengerId(currentLiveId),
  );
  const previewCurrent = activeCategory.options.find((o) => o.id === currentLiveId);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2.5 w-full px-3 py-2 rounded-[6px] border border-[#D4522E]/35 bg-[#D4522E]/[0.07] hover:bg-[#D4522E]/[0.13] text-left flex items-center justify-between gap-2 transition cursor-pointer group"
        title="Usporedi 2 materijala na ovom koraku (cijena, energija, m² stana i brzina izvedbe)"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4522E] shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-display font-semibold text-[#141413] leading-tight">
              Usporedi 2 materijala (A vs. B)
            </div>
            <div className="text-[10px] text-[#6B6A64] truncate mt-0.5">
              {previewCurrent?.label.split(' ')[0]} vs. {previewChallenger?.label.split(' ')[0]} · €, energija, m², dani
            </div>
          </div>
        </div>
        <span className="px-1.5 py-0.5 rounded-[3px] bg-[#D4522E] text-white font-mono text-[9.5px] font-semibold shrink-0">
          A / B
        </span>
      </button>
    );
  }

  return (
    <div className="mt-2.5 rounded-[8px] border border-[#D4522E]/45 bg-[#F6F5F1] p-3 space-y-2.5 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4522E] shrink-0" />
          <span className="font-display text-[11.5px] font-semibold text-[#141413] truncate">
            Usporedba A vs. B · F{activePhase}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded-[4px] text-[#6B6A64] hover:text-[#141413] hover:bg-[#141413]/8 transition cursor-pointer"
          title="Zatvori usporedbu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Category Switcher when phase has 2 comparable dimensions (e.g., F6 Profile vs Glazing) */}
      {categories.length > 1 && (
        <div className="flex p-0.5 rounded-[5px] bg-[#EFEDE8] border border-[#141413]/8 gap-0.5">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryId(cat.id)}
              className={`flex-1 py-1 px-2 rounded-[3px] text-[10.5px] font-medium transition cursor-pointer truncate ${
                cat.id === activeCategory.id
                  ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] font-semibold'
                  : 'text-[#53524D] hover:text-[#141413]'
              }`}
            >
              {cat.label.split(' (')[0]}
            </button>
          ))}
        </div>
      )}

      {/* A vs B Selectors */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
            <span>Opcija A</span>
            {optionAId === currentLiveId && (
              <span className="text-[#1B6B40] font-semibold">Aktivno</span>
            )}
          </div>
          <select
            value={optionAId}
            onChange={(e) => setOptionAId(e.target.value)}
            className="w-full px-2 py-1.5 rounded-[5px] border border-[#141413]/15 bg-[#FCFBF8] text-[11px] font-medium text-[#141413] cursor-pointer"
          >
            {activeCategory.options.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#D4522E] font-semibold">
            <span>Opcija B</span>
            {optionBId === currentLiveId && (
              <span className="text-[#1B6B40] font-semibold">Aktivno</span>
            )}
          </div>
          <select
            value={optionBId}
            onChange={(e) => setOptionBId(e.target.value)}
            className="w-full px-2 py-1.5 rounded-[5px] border border-[#D4522E]/40 bg-[#FCFBF8] text-[11px] font-medium text-[#141413] cursor-pointer"
          >
            {activeCategory.options.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Crisp Delta KPI Tiles (Price, Energy, Net m², Build Speed) */}
      {result && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            {/* 1. Price Delta */}
            <div className="p-2 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/10">
              <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-[#7A7972]">
                <Wallet className="w-3 h-3 text-[#D4522E]" />
                <span>Cijena (B vs A)</span>
              </div>
              <div
                className={`mt-0.5 font-mono text-[12.5px] font-bold ${
                  result.priceDiffEur < 0
                    ? 'text-[#1B6B40]'
                    : result.priceDiffEur > 0
                      ? 'text-[#D4522E]'
                      : 'text-[#141413]'
                }`}
              >
                {result.priceDiffEur > 0 ? '+' : ''}
                {result.priceDiffEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[9.5px] font-mono text-[#7A7972]">
                {result.sideB.costPerM2Eur.toLocaleString('hr-HR')} €/m² (s PDV)
              </div>
            </div>

            {/* 2. Annual Energy Savings */}
            <div className="p-2 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/10">
              <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-[#7A7972]">
                <Flame className="w-3 h-3 text-amber-500" />
                <span>Grijanje / hlad.</span>
              </div>
              <div
                className={`mt-0.5 font-mono text-[12.5px] font-bold ${
                  result.annualEnergySavingsEur > 0
                    ? 'text-[#1B6B40]'
                    : result.annualEnergySavingsEur < 0
                      ? 'text-[#B42318]'
                      : 'text-[#141413]'
                }`}
              >
                {result.annualEnergySavingsEur > 0
                  ? `-${result.annualEnergySavingsEur} €/god`
                  : result.annualEnergySavingsEur < 0
                    ? `+${Math.abs(result.annualEnergySavingsEur)} €/god`
                    : '0 €/god'}
              </div>
              <div className="text-[9.5px] font-mono text-[#7A7972]">
                {result.paybackYears
                  ? `Povrat ~${result.paybackYears} god.`
                  : `Razred ${result.sideA.energyClass} → ${result.sideB.energyClass}`}
              </div>
            </div>

            {/* 3. Usable Net Area Gain */}
            <div className="p-2 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/10">
              <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-[#7A7972]">
                <Maximize2 className="w-3 h-3 text-sky-500" />
                <span>Neto prostor</span>
              </div>
              <div
                className={`mt-0.5 font-mono text-[12.5px] font-bold ${
                  result.netAreaGainM2 > 0
                    ? 'text-[#1B6B40]'
                    : result.netAreaGainM2 < 0
                      ? 'text-[#9A5807]'
                      : 'text-[#141413]'
                }`}
              >
                {result.netAreaGainM2 > 0 ? '+' : ''}
                {result.netAreaGainM2.toFixed(1)} m²
              </div>
              <div className="text-[9.5px] font-mono text-[#7A7972]">
                {Math.abs(result.netAreaGainM2) >= 0.3
                  ? `${result.netAreaValueEur > 0 ? '+' : ''}${result.netAreaValueEur.toLocaleString('hr-HR')} € vr.`
                  : 'Ista debljina zida'}
              </div>
            </div>

            {/* 4. Build Speed */}
            <div className="p-2 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/10">
              <div className="flex items-center gap-1 text-[9.5px] font-mono uppercase text-[#7A7972]">
                <Clock className="w-3 h-3 text-emerald-500" />
                <span>Brzina izvedbe</span>
              </div>
              <div
                className={`mt-0.5 font-mono text-[12.5px] font-bold ${
                  result.daysSaved > 0
                    ? 'text-[#1B6B40]'
                    : result.daysSaved < 0
                      ? 'text-[#9A5807]'
                      : 'text-[#141413]'
                }`}
              >
                {result.daysSaved > 0
                  ? `Brže ${result.daysSaved} d`
                  : result.daysSaved < 0
                    ? `Sporije ${Math.abs(result.daysSaved)} d`
                    : 'Jednako'}
              </div>
              <div className="text-[9.5px] font-mono text-[#7A7972]">
                A: {result.sideA.buildDays} d · B: {result.sideB.buildDays} d
              </div>
            </div>
          </div>

          {/* Side-by-side Engineering Metric Row */}
          <div className="px-2.5 py-1.5 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/8 text-[10.5px] flex items-center justify-between gap-2">
            <span className="text-[#6B6A64]">{result.category.metricLabel}:</span>
            <span className="font-mono font-semibold text-[#141413]">
              A: {result.sideA.primaryMetricValue} <span className="text-[#87857E] mx-1">vs.</span>{' '}
              <span className="text-[#D4522E]">B: {result.sideB.primaryMetricValue}</span>
            </span>
          </div>

          {/* Smart Verdict */}
          <div className="px-2.5 py-1.5 rounded-[5px] bg-[#D4522E]/[0.07] border-l-2 border-[#D4522E] text-[10.5px] text-[#2A2927] leading-snug flex items-start gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#D4522E] shrink-0 mt-0.5" />
            <span>{result.verdict}</span>
          </div>

          {/* 1-Click Apply A / Apply B Buttons */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onApplyPatch(result.sideA.patch)}
              className={`py-1.5 px-2 rounded-[5px] text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer border ${
                optionAId === currentLiveId
                  ? 'border-[#1B6B40] bg-[#1B6B40]/15 text-[#1B6B40]'
                  : 'border-[#141413]/20 bg-[#FCFBF8] hover:border-[#141413]/45 text-[#141413]'
              }`}
            >
              {optionAId === currentLiveId && <Check className="w-3 h-3 stroke-[3]" />}
              <span>{optionAId === currentLiveId ? 'A je aktivno' : 'Primijeni A'}</span>
            </button>

            <button
              type="button"
              onClick={() => onApplyPatch(result.sideB.patch)}
              className={`py-1.5 px-2 rounded-[5px] text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer border ${
                optionBId === currentLiveId
                  ? 'border-[#1B6B40] bg-[#1B6B40]/15 text-[#1B6B40]'
                  : 'border-[#D4522E] bg-[#D4522E] hover:bg-[#B8421E] text-white'
              }`}
            >
              {optionBId === currentLiveId && <Check className="w-3 h-3 stroke-[3]" />}
              <span>{optionBId === currentLiveId ? 'B je aktivno' : 'Primijeni B'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
