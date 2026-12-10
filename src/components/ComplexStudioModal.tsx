import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  FileText,
  Layers,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { FACADE_COLOR_SWATCHES } from '../data/materials';
import { ZADAR_ZONES } from '../engine/bom';
import {
  evaluateComplexMasterplan,
  exportComplexMasterplanPdf,
  ZADAR_COMPLEX_PRESETS,
  type ZadarComplexPreset,
} from '../engine/complex';
import type { InvestorFeasibilityReport } from '../engine/investor';
import type {
  BomReport,
  BuildingConfig,
  ComplexBuildingInstance,
  ZadarZoneId,
} from '../types/building';

interface ComplexStudioModalProps {
  config: BuildingConfig;
  bom: BomReport;
  investor: InvestorFeasibilityReport;
  zadarZone: ZadarZoneId;
  onApplyComplex: (
    companions: ComplexBuildingInstance[],
    parcelPatch?: { parcelWidthM: number; parcelDepthM: number; landCostEur?: number },
  ) => void;
  onCaptureRenderPng?: (upscale?: number) => string | null;
  onClose: () => void;
}

const NEXT_LETTERS = ['B', 'C', 'D'];

export const ComplexStudioModal: React.FC<ComplexStudioModalProps> = ({
  config,
  bom,
  investor,
  zadarZone,
  onApplyComplex,
  onCaptureRenderPng,
  onClose,
}) => {
  const [companions, setCompanions] = useState<ComplexBuildingInstance[]>(() =>
    structuredClone(config.complexBuildings ?? []),
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    config.complexBuildings?.[0]?.id ?? null,
  );
  const [parcelW, setParcelW] = useState<number>(
    Math.max(config.siteLocation?.parcelWidthM ?? 50, 44),
  );
  const [parcelD, setParcelD] = useState<number>(
    Math.max(config.siteLocation?.parcelDepthM ?? 42, 38),
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origZ: number;
  } | null>(null);

  const draftConfig = useMemo<BuildingConfig>(
    () => ({
      ...config,
      complexBuildings: companions,
      siteLocation: config.siteLocation
        ? { ...config.siteLocation, parcelWidthM: parcelW, parcelDepthM: parcelD }
        : undefined,
    }),
    [config, companions, parcelW, parcelD],
  );

  const rollup = useMemo(
    () => evaluateComplexMasterplan(draftConfig, bom, investor),
    [draftConfig, bom, investor],
  );

  // Compute dynamic world bounds for clean 2D masterplan framing
  const viewHalfM = useMemo(() => {
    const maxCoord = Math.max(
      parcelW * 0.55,
      parcelD * 0.55,
      ...rollup.buildings.map((b) =>
        Math.max(Math.abs(b.offsetX) + b.widthM * 0.7, Math.abs(b.offsetZ) + b.lengthM * 0.7),
      ),
      26,
    );
    return Math.ceil(maxCoord + 8);
  }, [parcelW, parcelD, rollup.buildings]);

  const svgSize = 620;
  const pxPerM = svgSize / (viewHalfM * 2);
  const toSvgX = (xM: number) => svgSize / 2 + xM * pxPerM;
  const toSvgY = (zM: number) => svgSize / 2 + zM * pxPerM;

  const selectedComp = companions.find((c) => c.id === selectedId) ?? null;

  const handleAddBuilding = () => {
    if (companions.length >= 3) return;
    const idx = companions.length;
    const letter = NEXT_LETTERS[idx] ?? `${idx + 2}`;
    const isMulti = Boolean(config.multiUnit?.enabled);
    const defaultOffsets: [number, number][] = [
      [Math.round(config.widthM + 8), 0],
      [-Math.round(config.widthM + 8), 0],
      [Math.round(config.widthM + 8), Math.round(config.lengthM + 10)],
    ];
    const [ox, oz] = defaultOffsets[idx] ?? [16, 12];
    const newComp: ComplexBuildingInstance = {
      id: `comp-${Date.now().toString(36)}`,
      name: `${isMulti ? 'Zgrada' : 'Vila'} ${letter}`,
      offsetX: ox,
      offsetZ: oz,
      rotationDeg: 0,
      widthM: config.widthM,
      lengthM: config.lengthM,
      floors: config.floors,
      hasPool: Boolean(config.hasPool),
      facadeColorHex: FACADE_COLOR_SWATCHES[(idx + 2) % FACADE_COLOR_SWATCHES.length].hex,
      unitsPerFloor: config.multiUnit?.unitsPerFloor,
    };
    setCompanions((prev) => [...prev, newComp]);
    setSelectedId(newComp.id);
  };

  const handleApplyPreset = (preset: ZadarComplexPreset) => {
    const next = preset.companions(config);
    setCompanions(next);
    setSelectedId(next[0]?.id ?? null);
    setParcelW(preset.parcelWidthM);
    setParcelD(preset.parcelDepthM);
  };

  const patchSelected = (patch: Partial<ComplexBuildingInstance>) => {
    if (!selectedId) return;
    setCompanions((prev) => prev.map((c) => (c.id === selectedId ? { ...c, ...patch } : c)));
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    setCompanions((prev) => {
      const filtered = prev.filter((c) => c.id !== selectedId);
      setSelectedId(filtered[0]?.id ?? null);
      return filtered;
    });
  };

  const handlePointerDownBuilding = (e: React.PointerEvent, comp: ComplexBuildingInstance) => {
    e.stopPropagation();
    setSelectedId(comp.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    draggingRef.current = {
      id: comp.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: comp.offsetX,
      origZ: comp.offsetZ,
    };
  };

  const handlePointerMoveSvg = (e: React.PointerEvent) => {
    const drag = draggingRef.current;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = svgSize / Math.max(1, rect.width);
    const scaleY = svgSize / Math.max(1, rect.height);
    const dxM = ((e.clientX - drag.startClientX) * scaleX) / pxPerM;
    const dzM = ((e.clientY - drag.startClientY) * scaleY) / pxPerM;
    const snapX = Math.round((drag.origX + dxM) * 2) / 2;
    const snapZ = Math.round((drag.origZ + dzM) * 2) / 2;
    setCompanions((prev) =>
      prev.map((c) =>
        c.id === drag.id
          ? {
              ...c,
              offsetX: Math.max(-42, Math.min(42, snapX)),
              offsetZ: Math.max(-36, Math.min(36, snapZ)),
            }
          : c,
      ),
    );
  };

  const handlePointerUpSvg = () => {
    draggingRef.current = null;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1240px] h-[92vh] max-h-[860px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] truncate">
                Urbano naselje — Više zgrada na jednoj parceli (2–4 vile / zgrade)
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Povuci objekte po parceli · Automatska provjera zakonskog razmaka (H/2), međusobnih sjena i zbirnog profita kompleksa
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* MAIN SPLIT BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_410px] overflow-hidden">
          {/* LEFT: INTERACTIVE 2D DRAG-AND-DROP MASTERPLAN */}
          <div className="flex flex-col min-h-[340px] bg-[#F2F0EA] border-b lg:border-b-0 lg:border-r border-[#141413]/10 overflow-hidden">
            {/* Zadar Complex Presets + Add Button */}
            <div className="px-4 py-2.5 bg-[#FCFBF8] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972]">
                  Zadarski predlošci:
                </span>
                {ZADAR_COMPLEX_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => handleApplyPreset(pr)}
                    className="px-2 py-1 rounded-[3px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/14 text-[10.5px] font-medium text-[#141413] transition cursor-pointer"
                    title={pr.subtitle}
                  >
                    {pr.name.split('(')[0].trim()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={companions.length >= 3}
                onClick={handleAddBuilding}
                className="px-2.5 py-1 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] disabled:opacity-40 text-[#F6F5F1] text-[11px] font-medium flex items-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#D9825B]" />
                Dodaj objekt ({rollup.buildingCount}/4)
              </button>
            </div>

            {/* Interactive SVG Masterplan Canvas */}
            <div className="flex-1 min-h-0 flex items-center justify-center p-3 relative overflow-hidden">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${svgSize} ${svgSize}`}
                onPointerMove={handlePointerMoveSvg}
                onPointerUp={handlePointerUpSvg}
                onPointerLeave={handlePointerUpSvg}
                className="w-full h-full max-w-[610px] max-h-[610px] bg-[#FCFBF8] border border-[#141413]/12 rounded-[4px] shadow-xs select-none touch-none"
              >
                {/* 5m architectural drafting grid */}
                <defs>
                  <pattern
                    id="mp-grid"
                    width={pxPerM * 5}
                    height={pxPerM * 5}
                    patternUnits="userSpaceOnUse"
                    x={svgSize / 2}
                    y={svgSize / 2}
                  >
                    <path
                      d={`M ${pxPerM * 5} 0 L 0 0 0 ${pxPerM * 5}`}
                      fill="none"
                      stroke="#141413"
                      strokeOpacity="0.06"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width={svgSize} height={svgSize} fill="url(#mp-grid)" />

                {/* Parcel outer boundary */}
                <rect
                  x={toSvgX(-parcelW / 2)}
                  y={toSvgY(-parcelD / 2)}
                  width={parcelW * pxPerM}
                  height={parcelD * pxPerM}
                  fill="#E9EFE4"
                  fillOpacity={0.35}
                  stroke="#B8502A"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />

                {/* 3m GUP Setback box */}
                <rect
                  x={toSvgX(-(parcelW / 2 - 3))}
                  y={toSvgY(-(parcelD / 2 - 3))}
                  width={(parcelW - 6) * pxPerM}
                  height={(parcelD - 6) * pxPerM}
                  fill="none"
                  stroke="#1B6B40"
                  strokeOpacity={0.55}
                  strokeWidth={1.2}
                  strokeDasharray="3 4"
                />

                {/* Parcel dimensions label */}
                <text
                  x={svgSize / 2}
                  y={Math.max(18, toSvgY(-parcelD / 2) - 8)}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontFamily="monospace"
                  fill="#53524D"
                >
                  PARCELA {parcelW} × {parcelD} m ({rollup.parcelAreaM2} m²) · SJEVER ↑
                </text>

                {/* Pairwise H/2 legal clearance lines */}
                {rollup.spacingChecks.map((sc) => {
                  const x1 = toSvgX(sc.ax);
                  const y1 = toSvgY(sc.az);
                  const x2 = toSvgX(sc.bx);
                  const y2 = toSvgY(sc.bz);
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2;
                  const stroke =
                    sc.status === 'pass'
                      ? '#1B6B40'
                      : sc.status === 'warning'
                        ? '#9A5807'
                        : '#B42318';
                  return (
                    <g key={sc.id}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={stroke}
                        strokeWidth={1.8}
                        strokeDasharray="4 3"
                      />
                      <rect
                        x={mx - 28}
                        y={my - 9}
                        width={56}
                        height={18}
                        rx={3}
                        fill="#FCFBF8"
                        stroke={stroke}
                        strokeWidth={1.2}
                      />
                      <text
                        x={mx}
                        y={my + 3.5}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="monospace"
                        fontWeight="700"
                        fill={stroke}
                      >
                        {sc.clearGapM}m {sc.status === 'pass' ? '✓' : '✗'}
                      </text>
                    </g>
                  );
                })}

                {/* Render Primary & Companion Buildings */}
                {rollup.buildings.map((b) => {
                  const bx = toSvgX(b.offsetX);
                  const by = toSvgY(b.offsetZ);
                  const bw = b.widthM * pxPerM;
                  const bl = b.lengthM * pxPerM;
                  const isSel = !b.isPrimary && selectedId === b.id;
                  const compObj = companions.find((c) => c.id === b.id);

                  return (
                    <g
                      key={b.id}
                      transform={`translate(${bx}, ${by}) rotate(${b.rotationDeg})`}
                      onPointerDown={
                        compObj ? (e) => handlePointerDownBuilding(e, compObj) : undefined
                      }
                      className={b.isPrimary ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}
                    >
                      {/* Optional Pool south of building */}
                      {b.hasPool && (
                        <rect
                          x={-Math.min(bw * 0.4, 4.2 * pxPerM)}
                          y={bl / 2 + 2.8 * pxPerM}
                          width={Math.min(bw * 0.8, 8.4 * pxPerM)}
                          height={3.6 * pxPerM}
                          rx={2}
                          fill="#bae6fd"
                          stroke="#0284c7"
                          strokeWidth={1.2}
                        />
                      )}

                      {/* Building Footprint */}
                      <rect
                        x={-bw / 2}
                        y={-bl / 2}
                        width={bw}
                        height={bl}
                        rx={2}
                        fill={b.isPrimary ? '#141413' : isSel ? '#FCFBF8' : '#EFECE6'}
                        stroke={isSel ? '#B8502A' : '#141413'}
                        strokeWidth={isSel ? 2.6 : 1.8}
                      />

                      {/* South Main Glazed Facade Copper Indicator */}
                      <line
                        x1={-bw / 2 + 2}
                        y1={bl / 2}
                        x2={bw / 2 - 2}
                        y2={bl / 2}
                        stroke="#B8502A"
                        strokeWidth={3.5}
                      />

                      <text
                        x={0}
                        y={-3}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="700"
                        fill={b.isPrimary ? '#FCFBF8' : '#141413'}
                      >
                        {b.name}
                      </text>
                      <text
                        x={0}
                        y={11}
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="monospace"
                        fill={b.isPrimary ? '#D9825B' : '#53524D'}
                      >
                        {b.widthM}×{b.lengthM}m · {b.floors}et
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating drag hint */}
              <div className="pointer-events-none absolute bottom-5 left-5 bg-[#FCFBF8]/92 backdrop-blur-sm border border-[#141413]/12 px-2.5 py-1 rounded-[4px] text-[10.5px] text-[#53524D]">
                Povuci objekte B/C/D mišem · Glavni objekt A je u ishodištu (0, 0)
              </div>
            </div>
          </div>

          {/* RIGHT: INSPECTOR, H/2 SPACING, SHADOWS & AGGREGATE COMPLEX PROFIT */}
          <div className="overflow-y-auto px-5 py-4 space-y-5 bg-[#FCFBF8] text-xs">
            {/* 1. Aggregate Complex Financial Rollup */}
            <section className="space-y-2.5 pb-4 border-b border-[#141413]/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                  Zbirni profit kompleksa ({rollup.buildingCount} obj. · {rollup.totalUnits} jed.)
                </span>
                <span className="text-[10px] font-mono text-[#1B6B40] font-semibold">
                  ROI {rollup.roiPct}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10">
                  <div className="text-[10px] text-[#7A7972]">Ukupni prihod</div>
                  <div className="text-sm font-mono font-semibold text-[#141413] mt-0.5">
                    {rollup.totalRevenueEur.toLocaleString('hr-HR')} €
                  </div>
                  <div className="text-[10px] font-mono text-[#53524D]">
                    {rollup.totalSaleableNkpM2} m² NKP
                  </div>
                </div>
                <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10">
                  <div className="text-[10px] text-[#7A7972]">Bruto / Neto dobit</div>
                  <div
                    className={`text-sm font-mono font-semibold mt-0.5 ${
                      rollup.grossProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                    }`}
                  >
                    {rollup.grossProfitEur >= 0 ? '+' : ''}
                    {rollup.grossProfitEur.toLocaleString('hr-HR')} €
                  </div>
                  <div className="text-[10px] font-mono text-[#53524D]">
                    Neto: {rollup.netProfitEur.toLocaleString('hr-HR')} €
                  </div>
                </div>
              </div>

              {/* Combined Parcel GUP strip */}
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10.5px]">
                <div className="p-1.5 rounded bg-[#F6F5F1] border border-[#141413]/8">
                  <div className="text-[9px] text-[#7A7972]">PARCELA</div>
                  <strong>{rollup.parcelAreaM2} m²</strong>
                </div>
                <div
                  className={`p-1.5 rounded border ${
                    rollup.kigPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px]">k_ig (≤ {rollup.kigLimit})</div>
                  <strong>{rollup.kig}</strong>
                </div>
                <div
                  className={`p-1.5 rounded border ${
                    rollup.kisPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px]">k_is (≤ {rollup.kisLimit})</div>
                  <strong>{rollup.kis}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <div className="flex justify-between text-[10px] text-[#53524D]">
                    <span>Širina parcele</span>
                    <span className="font-mono font-semibold">{parcelW} m</span>
                  </div>
                  <input
                    type="range"
                    min={26}
                    max={85}
                    step={2}
                    value={parcelW}
                    onChange={(e) => setParcelW(Number(e.target.value))}
                    className="w-full accent-[#141413] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-[#53524D]">
                    <span>Duljina parcele</span>
                    <span className="font-mono font-semibold">{parcelD} m</span>
                  </div>
                  <input
                    type="range"
                    min={24}
                    max={80}
                    step={2}
                    value={parcelD}
                    onChange={(e) => setParcelD(Number(e.target.value))}
                    className="w-full accent-[#141413] cursor-pointer"
                  />
                </div>
              </div>
            </section>

            {/* 2. Selected Companion Building Editor */}
            {selectedComp ? (
              <section className="space-y-3 pb-4 border-b border-[#141413]/10">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#B8502A] font-semibold flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    Uređivanje: {selectedComp.name}
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="text-[11px] text-[#B42318] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Ukloni
                  </button>
                </div>

                <input
                  type="text"
                  value={selectedComp.name}
                  onChange={(e) => patchSelected({ name: e.target.value })}
                  className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs font-medium"
                />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D]">
                      <span>Širina</span>
                      <span className="font-mono font-semibold">{selectedComp.widthM} m</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={24}
                      step={0.5}
                      value={selectedComp.widthM}
                      onChange={(e) => patchSelected({ widthM: Number(e.target.value) })}
                      className="w-full accent-[#141413]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D]">
                      <span>Duljina</span>
                      <span className="font-mono font-semibold">{selectedComp.lengthM} m</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={18}
                      step={0.5}
                      value={selectedComp.lengthM}
                      onChange={(e) => patchSelected({ lengthM: Number(e.target.value) })}
                      className="w-full accent-[#141413]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D]">
                      <span>Etaže</span>
                      <span className="font-mono font-semibold">{selectedComp.floors} et.</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      step={1}
                      value={selectedComp.floors}
                      onChange={(e) => patchSelected({ floors: Number(e.target.value) })}
                      className="w-full accent-[#141413]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10.5px] text-[#53524D]">
                      <span>Zakret objekta</span>
                      <span className="font-mono font-semibold">{selectedComp.rotationDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      step={5}
                      value={selectedComp.rotationDeg}
                      onChange={(e) => patchSelected({ rotationDeg: Number(e.target.value) })}
                      className="w-full accent-[#B8502A]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedComp.hasPool)}
                      onChange={(e) => patchSelected({ hasPool: e.target.checked })}
                      className="accent-[#0284c7]"
                    />
                    Bazen sa sunčalištem
                  </label>

                  <div className="flex items-center gap-1">
                    {FACADE_COLOR_SWATCHES.slice(0, 5).map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => patchSelected({ facadeColorHex: sw.hex })}
                        style={{ backgroundColor: sw.hex }}
                        title={sw.name}
                        className={`w-4 h-4 rounded-full border cursor-pointer ${
                          selectedComp.facadeColorHex === sw.hex
                            ? 'border-[#B8502A] ring-2 ring-[#B8502A]/40'
                            : 'border-[#141413]/25'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </section>
            ) : (
              <div className="p-3 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 text-[11px] text-[#53524D]">
                Trenutno je na parceli samo glavni objekt A. Klikni <strong>Dodaj objekt</strong> ili odaberi jedan od zadarskih predložaka iznad za 2–4 vile/zgrade!
              </div>
            )}

            {/* 3. Legal H/2 Mutual Spacing Checks */}
            {rollup.spacingChecks.length > 0 && (
              <section className="space-y-1.5 pb-4 border-b border-[#141413]/10">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                  Zakonski razmaci između zgrada (GUP H/2)
                </div>
                {rollup.spacingChecks.map((sc) => (
                  <div
                    key={sc.id}
                    className={`px-2.5 py-1.5 rounded-[4px] border text-[11px] flex items-center justify-between gap-2 ${
                      sc.status === 'pass'
                        ? 'bg-[#1B6B40]/[0.05] border-[#1B6B40]/20 text-[#1B6B40]'
                        : sc.status === 'warning'
                          ? 'bg-[#9A5807]/[0.06] border-[#9A5807]/25 text-[#9A5807]'
                          : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                    }`}
                  >
                    <span className="truncate font-medium">
                      {sc.buildingAName.split(' ')[0]} {sc.buildingAName.split(' ')[1]} ↔{' '}
                      {sc.buildingBName.split(' ')[0]} {sc.buildingBName.split(' ')[1]}
                    </span>
                    <span className="font-mono font-semibold shrink-0">
                      {sc.clearGapM} m / ≥ {sc.requiredGapM} m
                    </span>
                  </div>
                ))}
              </section>
            )}

            {/* 4. Mutual Shadow Check */}
            {rollup.buildingCount > 1 && (
              <section className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-[#D9825B]" />
                  Međusobne sjene u naselju
                </div>
                {rollup.mutualShadows.length === 0 ? (
                  <div className="p-2.5 rounded-[4px] bg-[#1B6B40]/[0.06] border border-[#1B6B40]/20 text-[11px] text-[#1B6B40]">
                    Odlično! Objekti ne bacaju međusobnu sjenu na terase/bazene u ključnim satima.
                  </div>
                ) : (
                  rollup.mutualShadows.map((sh, i) => (
                    <div
                      key={i}
                      className="p-2 rounded-[4px] bg-[#9A5807]/[0.06] border border-[#9A5807]/20 text-[11px] text-[#53524D] flex items-start gap-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-[#9A5807] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-[#141413]">{sh.casterName}</strong> baca sjenu na{' '}
                        <strong className="text-[#141413]">{sh.receiverName}</strong> ({sh.seasonLabel}:{' '}
                        <span className="font-mono">{sh.hoursText}</span>).
                      </span>
                    </div>
                  ))
                )}
              </section>
            )}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {companions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCompanions([]);
                  setSelectedId(null);
                }}
                className="text-xs text-[#7A7972] hover:text-[#B42318] cursor-pointer transition"
              >
                Vrati na 1 objekt
              </button>
            )}
            <span className="text-[11px] text-[#7A7972] hidden sm:inline">
              {ZADAR_ZONES[zadarZone].name.split('(')[0].trim()} · Svi objekti se prikazuju u 3D-u sa stvarnim sjenama
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {rollup.buildingCount > 1 && (
              <button
                type="button"
                onClick={() => {
                  const img = onCaptureRenderPng ? onCaptureRenderPng(1.6) : null;
                  exportComplexMasterplanPdf(draftConfig, rollup, zadarZone, img);
                }}
                className="px-3 py-2 rounded-[4px] border border-[#141413]/20 hover:border-[#141413]/45 bg-[#FCFBF8] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
              >
                <FileText className="w-3.5 h-3.5 text-[#53524D]" />
                PDF Elaborat naselja
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:bg-[#EFECE6] cursor-pointer transition"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyComplex(companions, { parcelWidthM: parcelW, parcelDepthM: parcelD });
                onClose();
              }}
              className="px-4 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
            >
              <Check className="w-3.5 h-3.5 text-[#D9825B]" />
              Primijeni naselje na 3D ({rollup.buildingCount}{' '}
              {rollup.buildingCount === 1 ? 'objekt' : 'objekta'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
