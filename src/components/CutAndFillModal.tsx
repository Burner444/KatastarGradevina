import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Hammer,
  Layers,
  Mountain,
  Truck,
  X,
} from 'lucide-react';
import { SOIL_CLASSES } from '../data/materials';
import {
  computeCutAndFillReport,
  exportCutAndFillCsv,
  type CutFillHeatmapCell,
} from '../engine/cutAndFill';
import type { BuildingConfig, SoilClassId, ZadarZoneId } from '../types/building';

interface CutAndFillModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onViewExcavationPhase3D: () => void;
  onClose: () => void;
}

export const CutAndFillModal: React.FC<CutAndFillModalProps> = ({
  config,
  zadarZone,
  onUpdateConfig,
  onViewExcavationPhase3D,
  onClose,
}) => {
  const [reuseStone, setReuseStone] = useState<boolean>(true);
  const [customRate, setCustomRate] = useState<number | undefined>(undefined);
  const [hoveredCell, setHoveredCell] = useState<CutFillHeatmapCell | null>(null);

  const soilSpec = SOIL_CLASSES[config.soilClass];
  const effectiveRate = customRate ?? soilSpec.excavationEurM3;

  const report = useMemo(
    () =>
      computeCutAndFillReport(config, {
        zadarZone,
        reuseCrushedStoneOnSite: reuseStone,
        customKarstRateEurM3: customRate,
      }),
    [config, zadarZone, reuseStone, customRate],
  );

  // 2D Heatmap SVG coordinate transform
  const mapSvgSize = 360;
  const mapPad = 24;
  const plotSize = mapSvgSize - mapPad * 2;
  const bounds = report.plateauBounds;
  const gridMinX = bounds.minX - 3.2;
  const gridMinZ = bounds.minZ - 3.2;
  const scaleX = plotSize / Math.max(1, report.heatmapSpanX);
  const scaleZ = plotSize / Math.max(1, report.heatmapSpanZ);
  const toSvgX = (x: number) => mapPad + (x - gridMinX) * scaleX;
  const toSvgY = (z: number) => mapPad + (z - gridMinZ) * scaleZ;
  const cellSvgW = plotSize / report.heatmapCols;
  const cellSvgH = plotSize / report.heatmapRows;

  // Slope cross-section SVG coordinates
  const profW = 460;
  const profH = 128;
  const pPadL = 34;
  const pPadR = 14;
  const pPadT = 14;
  const pPadB = 22;
  const pPlotW = profW - pPadL - pPadR;
  const pPlotH = profH - pPadT - pPadB;

  const { minProfY, maxProfY, maxDist } = useMemo(() => {
    const ys = report.profileSamples.flatMap((s) => [s.origY, s.carvedY]);
    const mn = Math.min(-1.5, ...ys) - 0.5;
    const mx = Math.max(1.5, ...ys) + 0.5;
    const md = Math.max(1, report.profileSamples[report.profileSamples.length - 1]?.distM ?? 20);
    return { minProfY: mn, maxProfY: mx, maxDist: md };
  }, [report.profileSamples]);

  const profX = (d: number) => pPadL + (d / maxDist) * pPlotW;
  const profY = (y: number) =>
    pPadT + ((maxProfY - y) / Math.max(0.5, maxProfY - minProfY)) * pPlotH;

  const origPolyPts = report.profileSamples
    .map((s) => `${profX(s.distM).toFixed(1)},${profY(s.origY).toFixed(1)}`)
    .join(' ');
  const carvedPolyPts = report.profileSamples
    .map((s) => `${profX(s.distM).toFixed(1)},${profY(s.carvedY).toFixed(1)}`)
    .join(' ');

  const cellColor = (cell: CutFillHeatmapCell): string => {
    if (cell.zone === 'natural') return 'rgba(20,20,19,0.03)';
    if (cell.deltaM > 0.05) {
      // Cut (excavation in karst rock -> terracotta to deep crimson)
      const t = Math.min(1, cell.deltaM / Math.max(2.2, report.maxCutDepthM));
      return `rgba(184, 62, 32, ${(0.18 + t * 0.72).toFixed(2)})`;
    }
    if (cell.deltaM < -0.05) {
      // Fill (tampon embankment -> cool sky blue)
      const t = Math.min(1, -cell.deltaM / Math.max(1.6, report.maxFillDepthM));
      return `rgba(2, 132, 199, ${(0.18 + t * 0.68).toFixed(2)})`;
    }
    return 'rgba(27, 107, 64, 0.14)';
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1140px] max-h-[90vh] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-3 bg-[#F6F5F1]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Mountain className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#141413] truncate">
                Cut &amp; Fill kalkulator iskopa u zadarskom kršu i AB potpornih zidova
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                3D urez temelja, podruma i bazena u stvarni nagib terena ({config.siteLocation ? `${config.siteLocation.name} · DEM ${config.siteLocation.realSlopeDeg}°` : `nagib ${config.terrainSlopeDeg}°`})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewExcavationPhase3D();
              }}
              className="px-2.5 py-1.5 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4221] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
              title="Prikaži fazu F1 iskopa i AB potpornih zidova izravno na 3D terenu"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Prikaži iskop (F1) u 3D</span>
            </button>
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
          {/* 1. TOP KPI STRIP */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-[5px] bg-[#141413] text-[#F6F5F1]">
              <div className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#D9825B]">
                UKUPNO ZEMLJANI + ZIDOVI
              </div>
              <div className="text-lg font-mono font-bold mt-1 tabular-nums">
                {report.totalInclVatEur.toLocaleString('hr-HR')} €
              </div>
              <div className="text-[10px] font-mono text-white/70 mt-0.5">
                {report.totalExclVatEur.toLocaleString('hr-HR')} € bez PDV-a
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#B42318]/[0.06] border border-[#B42318]/25">
              <div className="text-[10px] text-[#7A7972] flex items-center gap-1">
                <Hammer className="w-3 h-3 text-[#B8502A]" />
                Ukupni iskop (Cut)
              </div>
              <div className="text-lg font-mono font-bold text-[#B8502A] mt-1 tabular-nums">
                {report.totalCutM3} m³
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                Maks. dubina {report.maxCutDepthM} m
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#0284c7]/[0.06] border border-[#0284c7]/25">
              <div className="text-[10px] text-[#7A7972]">Nasip / Tampon (Fill)</div>
              <div className="text-lg font-mono font-bold text-[#0369a1] mt-1 tabular-nums">
                {report.totalFillM3} m³
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                Uvoz tampona: {report.importTamponM3} m³
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/12">
              <div className="text-[10px] text-[#7A7972] flex items-center gap-1">
                <Truck className="w-3 h-3 text-[#53524D]" />
                Odvoz viška (kiperi)
              </div>
              <div className="text-lg font-mono font-bold text-[#141413] mt-1 tabular-nums">
                {report.dumpTruckTrips12m3} kipera
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                {report.exportLooseM3} m³ rastresito
              </div>
            </div>

            <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/12">
              <div className="text-[10px] text-[#7A7972] flex items-center gap-1">
                <Layers className="w-3 h-3 text-[#1B6B40]" />
                AB Potporni zidovi
              </div>
              <div className="text-lg font-mono font-bold text-[#141413] mt-1 tabular-nums">
                {report.totalRetainingWallLengthM} m
              </div>
              <div className="text-[10px] font-mono text-[#53524D] mt-0.5">
                {report.totalRetainingConcreteM3} m³ bet. · {report.totalRetainingRebarKg} kg B500B
              </div>
            </div>
          </section>

          {/* 2. MAIN SPLIT: LEFT VISUAL HEATMAP + PROFILE / RIGHT CONTROLS & SCHEDULE */}
          <div className="grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-5">
            {/* LEFT: 2D CUT & FILL HEATMAP + CROSS-SECTION */}
            <div className="space-y-4">
              <div className="rounded-[5px] border border-[#141413]/12 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-mono uppercase tracking-[0.07em] text-[#7A7972] font-semibold">
                    2D Mapa iskopa (Cut) &amp; nasipa (Fill)
                  </span>
                  <div className="flex items-center gap-2.5 text-[10px] font-mono">
                    <span className="flex items-center gap-1 text-[#B8502A]">
                      <i className="w-2.5 h-2.5 rounded-[1px] bg-[#B83E20]/75 inline-block" /> Cut
                    </span>
                    <span className="flex items-center gap-1 text-[#0284c7]">
                      <i className="w-2.5 h-2.5 rounded-[1px] bg-[#0284c7]/70 inline-block" /> Fill
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${mapSvgSize} ${mapSvgSize}`}
                  className="w-full h-auto rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 select-none"
                  onMouseLeave={() => setHoveredCell(null)}
                >
                  {/* Heatmap cells */}
                  {report.heatmapCells.map((c) => (
                    <rect
                      key={`${c.row}-${c.col}`}
                      x={mapPad + c.col * cellSvgW}
                      y={mapPad + c.row * cellSvgH}
                      width={cellSvgW + 0.35}
                      height={cellSvgH + 0.35}
                      fill={cellColor(c)}
                      onMouseEnter={() => setHoveredCell(c)}
                    />
                  ))}

                  {/* Building Footprint Outline */}
                  <rect
                    x={toSvgX(-config.widthM / 2)}
                    y={toSvgY(-config.lengthM / 2)}
                    width={config.widthM * scaleX}
                    height={config.lengthM * scaleZ}
                    fill="none"
                    stroke="#141413"
                    strokeWidth={1.8}
                    strokeDasharray="4 2"
                    pointerEvents="none"
                  />
                  <text
                    x={toSvgX(0)}
                    y={toSvgY(0) + 3}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#141413"
                    fontFamily="monospace"
                    pointerEvents="none"
                  >
                    OBJEKT {config.hasBasement ? '(PODRUM)' : ''}
                  </text>

                  {/* Swimming Pool Footprint */}
                  {config.hasPool && (() => {
                    const pl = config.poolLengthM ?? 8.0;
                    const pw = config.poolWidthM ?? 3.6;
                    const pz0 = config.lengthM / 2 + 1.85;
                    return (
                      <g pointerEvents="none">
                        <rect
                          x={toSvgX(-pl / 2)}
                          y={toSvgY(pz0)}
                          width={pl * scaleX}
                          height={pw * scaleZ}
                          fill="rgba(56,189,248,0.22)"
                          stroke="#0369a1"
                          strokeWidth={1.5}
                        />
                        <text
                          x={toSvgX(0)}
                          y={toSvgY(pz0 + pw / 2) + 3}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fill="#0369a1"
                          fontFamily="monospace"
                        >
                          BAZEN (-1.7m)
                        </text>
                      </g>
                    );
                  })()}

                  {/* Perimeter AB Retaining Wall Lines */}
                  {report.retainingWalls.map((rw) => {
                    const x1 = toSvgX(rw.x1);
                    const y1 = toSvgY(rw.z1);
                    const x2 = toSvgX(rw.x2);
                    const y2 = toSvgY(rw.z2);
                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2;
                    const col = rw.role === 'uphill_cut' ? '#B42318' : '#0284c7';
                    return (
                      <g key={rw.id} pointerEvents="none">
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={4} />
                        <rect
                          x={mx - 24}
                          y={my - 8}
                          width={48}
                          height={14}
                          rx={2}
                          fill={col}
                        />
                        <text
                          x={mx}
                          y={my + 2}
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="700"
                          fill="#ffffff"
                          fontFamily="monospace"
                        >
                          H={rw.maxHeightM}m
                        </text>
                      </g>
                    );
                  })}

                  {/* Cardinal markers */}
                  <text x={mapSvgSize / 2} y={14} textAnchor="middle" fontSize="9" fill="#53524D" fontFamily="monospace">
                    SJEVER (N)
                  </text>
                  <text x={mapSvgSize / 2} y={mapSvgSize - 7} textAnchor="middle" fontSize="9" fill="#B8502A" fontFamily="monospace">
                    JUG (S / TERASA)
                  </text>
                </svg>

                <div className="h-5 flex items-center justify-between text-[10.5px] font-mono text-[#53524D]">
                  {hoveredCell ? (
                    <>
                      <span>
                        Točka ({hoveredCell.x}m, {hoveredCell.z}m) · Teren {hoveredCell.origY}m →{' '}
                        {hoveredCell.targetY}m
                      </span>
                      <strong
                        className={
                          hoveredCell.deltaM > 0.05
                            ? 'text-[#B8502A]'
                            : hoveredCell.deltaM < -0.05
                              ? 'text-[#0284c7]'
                              : 'text-[#1B6B40]'
                        }
                      >
                        {hoveredCell.deltaM > 0.05
                          ? `Iskop −${hoveredCell.deltaM} m`
                          : hoveredCell.deltaM < -0.05
                            ? `Nasip +${Math.abs(hoveredCell.deltaM)} m`
                            : 'Nulta kota'}
                      </strong>
                    </>
                  ) : (
                    <span>Pređi mišem preko mape za očitanje dubine iskopa / nasipa u metrima.</span>
                  )}
                </div>
              </div>

              {/* SLOPE CROSS-SECTION PROFILE */}
              <div className="rounded-[5px] border border-[#141413]/12 bg-white p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7A7972]">
                  <span className="uppercase font-semibold">{report.profileAxisLabel}</span>
                  <span>Isprekidano: izvorni teren · Puno: iskop</span>
                </div>
                <svg viewBox={`0 0 ${profW} ${profH}`} className="w-full h-[116px]">
                  {/* Zero level dashed reference */}
                  <line
                    x1={pPadL}
                    x2={profW - pPadR}
                    y1={profY(0)}
                    y2={profY(0)}
                    stroke="#141413"
                    strokeOpacity={0.18}
                    strokeDasharray="2 3"
                  />
                  <text
                    x={pPadL - 5}
                    y={profY(0) + 3}
                    textAnchor="end"
                    fontSize="8.5"
                    fill="#53524D"
                    fontFamily="monospace"
                  >
                    0.0m
                  </text>
                  <text
                    x={pPadL - 5}
                    y={profY(maxProfY - 0.3) + 3}
                    textAnchor="end"
                    fontSize="8"
                    fill="#7A7972"
                    fontFamily="monospace"
                  >
                    +{(maxProfY - 0.3).toFixed(1)}
                  </text>
                  <text
                    x={pPadL - 5}
                    y={profY(minProfY + 0.3) + 3}
                    textAnchor="end"
                    fontSize="8"
                    fill="#7A7972"
                    fontFamily="monospace"
                  >
                    {(minProfY + 0.3).toFixed(1)}
                  </text>

                  {/* Natural terrain line */}
                  <polyline
                    fill="none"
                    stroke="#7A7972"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    points={origPolyPts}
                  />
                  {/* Carved excavation / pad line */}
                  <polyline
                    fill="none"
                    stroke="#B8502A"
                    strokeWidth="2.4"
                    points={carvedPolyPts}
                  />
                </svg>
              </div>
            </div>

            {/* RIGHT: INTERACTIVE CONTROLS + KARST BREAKDOWN + RETAINING WALL SCHEDULE */}
            <div className="space-y-4">
              {/* Interactive Site & Karst Controls */}
              <div className="p-3.5 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] mb-1">
                      Geotehnička kategorija tla (Zadar)
                    </label>
                    <select
                      value={config.soilClass}
                      onChange={(e) => {
                        setCustomRate(undefined);
                        onUpdateConfig({ soilClass: e.target.value as SoilClassId });
                      }}
                      className="w-full h-8 px-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/15 text-xs"
                    >
                      {Object.values(SOIL_CLASSES).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] font-mono uppercase text-[#7A7972] mb-1">
                      <span>Cijena iskopa pikamerom</span>
                      <span className="font-bold text-[#B8502A]">{effectiveRate} €/m³</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={95}
                      step={2}
                      value={effectiveRate}
                      onChange={(e) => setCustomRate(Number(e.target.value))}
                      className="w-full accent-[#B8502A] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#141413]/8 items-center">
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D] mb-0.5">
                      <span>Nagib terena</span>
                      <strong className="font-mono">{config.terrainSlopeDeg}°</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={22}
                      step={1}
                      value={config.terrainSlopeDeg}
                      onChange={(e) =>
                        onUpdateConfig({ terrainSlopeDeg: Number(e.target.value) })
                      }
                      className="w-full accent-[#141413] cursor-pointer"
                    />
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-[11.5px]">
                    <input
                      type="checkbox"
                      checked={config.hasBasement}
                      onChange={(e) => onUpdateConfig({ hasBasement: e.target.checked })}
                      className="accent-[#B8502A]"
                    />
                    <span>Podrum (−2.65 m)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-[11.5px]">
                    <input
                      type="checkbox"
                      checked={reuseStone}
                      onChange={(e) => setReuseStone(e.target.checked)}
                      className="accent-[#1B6B40]"
                    />
                    <span>Recikliraj kamen na parceli</span>
                  </label>
                </div>
              </div>

              {/* Karst Excavation Strata & Cost Breakdown */}
              <div className="rounded-[5px] border border-[#141413]/12 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F6F5F1] border-b border-[#141413]/8 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Hammer className="w-3.5 h-3.5 text-[#B8502A]" />
                    Struktura iskopa u kršu i bilanca materijala
                  </span>
                  <span className="font-mono text-[#B8502A]">
                    {(
                      Math.round((report.excavationCostExclVatEur + report.haulageAndTamponExclVatEur) * 1.25)
                    ).toLocaleString('hr-HR')}{' '}
                    € s PDV
                  </span>
                </div>
                <div className="p-3.5 space-y-2 text-xs">
                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                    <div className="p-2 rounded bg-[#F6F5F1] border border-[#141413]/8">
                      <div className="text-[9.5px] text-[#7A7972] font-sans">Bager (humus/zemlja)</div>
                      <div className="font-bold text-[#141413] mt-0.5">{report.topsoilM3} m³</div>
                    </div>
                    <div className="p-2 rounded bg-[#B8502A]/[0.07] border border-[#B8502A]/20">
                      <div className="text-[9.5px] text-[#7A7972] font-sans">Pikamer (vapnenac)</div>
                      <div className="font-bold text-[#B8502A] mt-0.5">{report.karstHammerM3} m³</div>
                    </div>
                    <div className="p-2 rounded bg-[#B42318]/[0.07] border border-[#B42318]/20">
                      <div className="text-[9.5px] text-[#7A7972] font-sans">Duboki krš (&gt;2.2m)</div>
                      <div className="font-bold text-[#B42318] mt-0.5">{report.deepRockBlastM3} m³</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#141413]/8 text-[11px] text-[#53524D]">
                    <span>
                      Objekt/podrum: <strong className="font-mono text-[#141413]">{report.cutBuildingM3} m³</strong> ·
                      Bazen: <strong className="font-mono text-[#0369a1]">{report.cutPoolM3} m³</strong> ·
                      Okućnica: <strong className="font-mono text-[#141413]">{report.cutYardM3} m³</strong>
                    </span>
                    <span className="font-mono text-[#1B6B40]">
                      Ugrađeno iz iskopa: {report.reusedOnSiteM3} m³
                    </span>
                  </div>
                </div>
              </div>

              {/* Retaining Walls Schedule */}
              <div className="rounded-[5px] border border-[#141413]/12 bg-white overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F6F5F1] border-b border-[#141413]/8 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#141413]" />
                    Automatski AB potporni zidovi ({report.retainingWalls.length} strane)
                  </span>
                  <span className="font-mono text-[#141413]">
                    {Math.round(
                      (report.retainingWallsExclVatEur + report.drainageAndGeotextileExclVatEur) * 1.25,
                    ).toLocaleString('hr-HR')}{' '}
                    € s PDV
                  </span>
                </div>

                {report.retainingWalls.length === 0 ? (
                  <div className="p-3.5 text-xs text-[#1B6B40] bg-[#1B6B40]/[0.05]">
                    Teren je dovoljno ravan (razlika &lt; 0.5 m) — nisu potrebni vanjski AB potporni zidovi oko okućnice.
                  </div>
                ) : (
                  <div className="divide-y divide-[#141413]/8">
                    {report.retainingWalls.map((rw) => (
                      <div
                        key={rw.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono font-bold text-white ${
                                rw.role === 'uphill_cut' ? 'bg-[#B42318]' : 'bg-[#0284c7]'
                              }`}
                            >
                              {rw.sideLabelHr}
                            </span>
                            <span className="font-semibold text-[#141413] truncate">
                              {rw.roleLabelHr}
                            </span>
                          </div>
                          <div className="text-[10.5px] font-mono text-[#53524D] mt-1">
                            L = <strong>{rw.lengthM} m</strong> · Visina{' '}
                            <strong>
                              {rw.minHeightM}–{rw.maxHeightM} m
                            </strong>{' '}
                            · d={rw.thicknessMm} mm · Beton {rw.concreteM3} m³ · Čelik {rw.rebarKg} kg
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="font-bold text-[#141413]">
                            {rw.costEurInclVat.toLocaleString('hr-HR')} €
                          </div>
                          <div className="text-[9.5px] text-[#7A7972]">s PDV-om</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[#7A7972]">
            Cijene su kalibrirane za Zadarsku županiju (pikamer 25–30t, odvoz kiperom na reciklažu, C25/30 + B500B potporni zidovi s drenažom).
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => exportCutAndFillCsv(report, config.projectName)}
              className="px-3.5 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:bg-[#EFECE6] text-xs font-medium text-[#141413] flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5 text-[#B8502A]" />
              Izvezi Cut &amp; Fill CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium cursor-pointer transition"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
