import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Car,
  Check,
  Leaf,
  Sun,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { computeSolarRoi, getDefaultSolarEvConfig } from '../engine/solarRoi';
import type { BuildingConfig, SolarEvConfig } from '../types/building';

interface SolarRoiModalProps {
  config: BuildingConfig;
  onApplySolarEv: (solarEv: SolarEvConfig) => void;
  onClose: () => void;
}

export const SolarRoiModal: React.FC<SolarRoiModalProps> = ({
  config,
  onApplySolarEv,
  onClose,
}) => {
  const [draft, setDraft] = useState<SolarEvConfig>(() => ({
    ...getDefaultSolarEvConfig(config),
    enabled: true,
  }));
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const report = useMemo(() => computeSolarRoi(config, draft), [config, draft]);
  const patch = (p: Partial<SolarEvConfig>) => setDraft((prev) => ({ ...prev, ...p }));

  // 12-Month SVG Bar Chart geometry
  const chartW = 760;
  const chartH = 220;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const maxVal = Math.max(
    300,
    ...report.monthly.flatMap((m) => [m.productionKwh, m.consumptionKwh]),
  ) * 1.15;

  const yOf = (v: number) => padT + innerH - (v / maxVal) * innerH;
  const slotW = innerW / 12;
  const barW = Math.min(28, slotW * 0.52);

  const loadLinePts = report.monthly
    .map((m, i) => `${(padL + i * slotW + slotW / 2).toFixed(1)},${yOf(m.consumptionKwh).toFixed(1)}`)
    .join(' ');

  const hoveredData =
    hoveredMonth !== null
      ? report.monthly.find((m) => m.monthIndex === hoveredMonth) ?? null
      : report.monthly[6]; // Default July peak

  const exceedsRoof = draft.pvKwp > report.maxRoofKwp;

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1120px] h-[90vh] max-h-[840px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Sun className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Fotonaponska elektrana + Baterija + EV punjač — Solar ROI Zadar
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Proračun prema zadarskoj insolaciji ({report.specificYieldKwhPerKwp} kWh/kWp/god · 0% PDV na kućne FNE u RH) i stvarnoj površini tvog krova
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. CONFIGURATION CONTROLS */}
          <div className="p-4 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
            {/* PV Array Sizing */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-[#B8502A]" />
                  Snaga FNE na krovu
                </span>
                <span className="font-mono text-sm font-semibold text-[#B8502A]">
                  {draft.pvKwp.toFixed(1)} kWp
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={20}
                step={0.5}
                value={draft.pvKwp}
                onChange={(e) => patch({ pvKwp: Number(e.target.value) })}
                className="w-full accent-[#B8502A] cursor-pointer"
              />
              <div className="flex justify-between text-[10.5px] text-[#53524D]">
                <span>
                  <strong className="font-mono text-[#141413]">{report.panelCount}</strong> panela × 450 Wp ({report.roofAreaUsedM2} m²)
                </span>
                <span className={exceedsRoof ? 'text-[#B42318] font-semibold' : 'text-[#1B6B40]'}>
                  Krov max: {report.maxRoofKwp} kWp
                </span>
              </div>

              <div className="pt-1">
                <span className="text-[10px] text-[#53524D] block mb-1">
                  Godišnja potrošnja objekta (kWh/god)
                </span>
                <input
                  type="number"
                  min={2000}
                  max={45000}
                  step={500}
                  value={draft.annualConsumptionKwh}
                  onChange={(e) =>
                    patch({ annualConsumptionKwh: Math.max(1500, Number(e.target.value) || 0) })
                  }
                  className="w-full h-8 px-2.5 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                />
              </div>
            </div>

            {/* Battery Storage */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold flex items-center gap-1">
                  <BatteryCharging className="w-3.5 h-3.5 text-[#1B6B40]" />
                  Baterijski spremnik
                </span>
                <span className="font-mono text-xs font-semibold text-[#141413]">
                  {draft.batteryKwh > 0 ? `${draft.batteryKwh} kWh` : 'Bez baterije'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[0, 5, 10, 15, 20].map((kwh) => (
                  <button
                    key={kwh}
                    type="button"
                    onClick={() => patch({ batteryKwh: kwh })}
                    className={`py-1.5 rounded-[4px] border font-mono text-[11px] cursor-pointer transition ${
                      draft.batteryKwh === kwh
                        ? 'bg-[#141413] text-[#FCFBF8] border-[#141413] font-semibold'
                        : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15 hover:border-[#141413]/40'
                    }`}
                  >
                    {kwh === 0 ? '0' : `${kwh}`}
                  </button>
                ))}
              </div>
              <div className="text-[10.5px] text-[#53524D]">
                Samopotrošnja energije:{' '}
                <strong className="font-mono text-[#1B6B40]">{report.selfConsumptionPct}%</strong>{' '}
                (višak u HEP: {report.gridExportedKwh.toLocaleString('hr-HR')} kWh)
              </div>

              <label className="flex items-start gap-2 pt-1.5 cursor-pointer text-[11px] text-[#141413]">
                <input
                  type="checkbox"
                  checked={draft.includeFzoeuSubsidy}
                  onChange={(e) => patch({ includeFzoeuSubsidy: e.target.checked })}
                  className="mt-0.5 accent-[#1B6B40]"
                />
                <span>
                  Uključi <strong>FZOEU poticaj</strong> (50% do 6.000 € za obiteljske kuće)
                </span>
              </label>
            </div>

            {/* EV Wallbox Charger */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hasEvCharger}
                    onChange={(e) => patch({ hasEvCharger: e.target.checked })}
                    className="accent-[#1B6B40]"
                  />
                  <Car className="w-3.5 h-3.5 text-[#0284c7]" />
                  EV Wallbox punjač (3D)
                </label>
                {draft.hasEvCharger && (
                  <div className="flex items-center gap-1">
                    {([11, 22] as const).map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => patch({ evChargerKw: kw })}
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                          draft.evChargerKw === kw
                            ? 'bg-[#141413] text-white'
                            : 'bg-[#FCFBF8] border border-[#141413]/15 text-[#53524D]'
                        }`}
                      >
                        {kw} kW
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {draft.hasEvCharger ? (
                <>
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D] mb-0.5">
                      <span>Godišnja vožnja EV-om</span>
                      <strong className="font-mono text-[#141413]">
                        {draft.evAnnualKm.toLocaleString('hr-HR')} km/god
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={5000}
                      max={40000}
                      step={1000}
                      value={draft.evAnnualKm}
                      onChange={(e) => patch({ evAnnualKm: Number(e.target.value) })}
                      className="w-full accent-[#0284c7] cursor-pointer"
                    />
                  </div>
                  <div className="text-[10.5px] text-[#1B6B40] font-medium">
                    Ušteda goriva vs benzin/dizel:{' '}
                    <strong className="font-mono">
                      +{report.annualEvFuelSavingsEur.toLocaleString('hr-HR')} €/god
                    </strong>
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-[#7A7972]">
                  Uključi EV punjač na garaži/ulazu za izračun uštede na gorivu i 3D prikaz Wallboxa.
                </div>
              )}
            </div>
          </div>

          {/* 2. EXECUTIVE KPI STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/12">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                Godišnja proizvodnja (Zadar)
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#141413]">
                {report.annualProductionKwh.toLocaleString('hr-HR')} kWh
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#53524D]">
                Učinkovitost krova {report.orientationEfficiencyPct}% · {report.specificYieldKwhPerKwp} kWh/kWp
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#1B6B40]/[0.06] border border-[#1B6B40]/25">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#1B6B40] font-semibold">
                Ukupna godišnja ušteda
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#1B6B40]">
                +{report.totalAnnualSavingsEur.toLocaleString('hr-HR')} €/god
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#53524D]">
                Struja {report.annualElectricityBillSavingsEur + report.annualGridExportIncomeEur} €
                {draft.hasEvCharger ? ` + EV ${report.annualEvFuelSavingsEur} €` : ''}
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#B8502A]/30">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                Neto investicija &amp; Povrat
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#B8502A]">
                {report.paybackYears} god.
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#53524D]">
                Neto{' '}
                <strong className="font-mono text-[#141413]">
                  {report.netInvestmentEur.toLocaleString('hr-HR')} €
                </strong>
                {report.fzoeuSubsidyEur > 0 && ` (-${report.fzoeuSubsidyEur.toLocaleString('hr-HR')} € FZOEU)`}
              </div>
            </div>

            <div className="p-3.5 rounded-[5px] bg-[#FCFBF8] border border-[#141413]/12">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] flex items-center gap-1">
                <TrendingUp className="w-3 h-3 text-[#1B6B40]" />
                25-godišnja neto dobit
              </div>
              <div className="mt-1 text-xl font-mono font-semibold text-[#1B6B40]">
                +{report.net25YearProfitEur.toLocaleString('hr-HR')} €
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#53524D] flex items-center gap-1">
                <Leaf className="w-3 h-3 text-[#1B6B40]" />
                -{(report.annualCo2SavedKg / 1000).toFixed(1)} t CO₂ / godišnje
              </div>
            </div>
          </div>

          {/* 3. 12-MONTH ZADAR PRODUCTION VS CONSUMPTION SVG CHART */}
          <section className="rounded-[5px] border border-[#141413]/12 bg-[#FCFBF8] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F6F5F1] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-[0.09em] font-semibold text-[#141413]">
                Mjesečna proizvodnja FNE u Zadru vs. Potrošnja objekta (kWh)
              </span>
              {hoveredData && (
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <strong className="font-sans text-[#141413]">{hoveredData.label}</strong>
                  <span className="text-[#B8502A]">
                    Proizv: {hoveredData.productionKwh} kWh
                  </span>
                  <span className="text-[#141413]">
                    Potroš: {hoveredData.consumptionKwh} kWh
                  </span>
                  <span className="text-[#1B6B40]">
                    Višak HEP: {hoveredData.exportedKwh} kWh
                  </span>
                </div>
              )}
            </div>

            <div className="p-3 overflow-x-auto">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[600px] h-auto select-none">
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = Math.round(maxVal * frac);
                  const gy = yOf(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={gy}
                        y2={gy}
                        stroke="#141413"
                        strokeOpacity={frac === 0 ? 0.28 : 0.08}
                      />
                      <text
                        x={padL - 8}
                        y={gy + 3.5}
                        textAnchor="end"
                        fill="#7A7972"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {report.monthly.map((m, i) => {
                  const cx = padL + i * slotW + slotW / 2;
                  const selfY = yOf(m.selfConsumedKwh);
                  const selfH = Math.max(0, yOf(0) - selfY);
                  const totY = yOf(m.productionKwh);
                  const expH = Math.max(0, selfY - totY);
                  const isHov = hoveredMonth === m.monthIndex;

                  return (
                    <g
                      key={m.monthIndex}
                      onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                      className="cursor-pointer"
                    >
                      {selfH > 0 && (
                        <rect
                          x={cx - barW / 2}
                          y={selfY}
                          width={barW}
                          height={selfH}
                          fill="#B8502A"
                          fillOpacity={isHov ? 0.95 : 0.78}
                          rx={1.5}
                        />
                      )}
                      {expH > 0 && (
                        <rect
                          x={cx - barW / 2}
                          y={totY}
                          width={barW}
                          height={expH}
                          fill="#1B6B40"
                          fillOpacity={isHov ? 0.85 : 0.55}
                          rx={1.5}
                        />
                      )}
                      <text
                        x={cx}
                        y={chartH - 10}
                        textAnchor="middle"
                        fill={isHov ? '#B8502A' : '#53524D'}
                        fontWeight={isHov ? '700' : '400'}
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {m.label}
                      </text>
                    </g>
                  );
                })}

                {/* Building + EV Monthly Consumption Curve */}
                <polyline
                  fill="none"
                  stroke="#141413"
                  strokeWidth={2.2}
                  strokeDasharray="4 3"
                  points={loadLinePts}
                />
              </svg>

              <div className="flex flex-wrap items-center justify-center gap-5 pt-2 text-[10.5px] text-[#53524D]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#B8502A]" />
                  Samopotrošnja iz FNE &amp; baterije
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1B6B40]/70" />
                  Višak predan u HEP mrežu
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 border-b-2 border-dashed border-[#141413]" />
                  Mjesečna potrošnja objekta + EV (kWh)
                </span>
              </div>
            </div>
          </section>

          {/* 4. COST BREAKDOWN STRIP */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 flex justify-between">
              <span className="text-[#53524D]">FNE ({draft.pvKwp} kWp · 0% PDV)</span>
              <strong className="font-mono">{report.pvEquipmentCostEur.toLocaleString('hr-HR')} €</strong>
            </div>
            <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 flex justify-between">
              <span className="text-[#53524D]">Baterija ({draft.batteryKwh} kWh)</span>
              <strong className="font-mono">{report.batteryCostEur.toLocaleString('hr-HR')} €</strong>
            </div>
            <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 flex justify-between">
              <span className="text-[#53524D]">EV Wallbox ({draft.hasEvCharger ? `${draft.evChargerKw} kW` : 'ne'})</span>
              <strong className="font-mono">{report.evChargerCostEur.toLocaleString('hr-HR')} €</strong>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[#7A7972]">
            Primjenom se automatski prikazuju solarni paneli na 3D krovu i 3D EV Wallbox punjač na fasadi/garaži.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:bg-[#EFECE6] cursor-pointer"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={() => {
                onApplySolarEv({ ...draft, enabled: true });
                onClose();
              }}
              className="px-4 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
            >
              <Check className="w-3.5 h-3.5 text-[#D9825B]" />
              Primijeni FNE ({draft.pvKwp} kWp) + EV na 3D
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
