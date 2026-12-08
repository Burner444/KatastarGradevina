import React, { useState } from 'react';
import {
  Columns3,
  DoorOpen,
  Download,
  Plus,
  SquareSplitHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { MASONRY_CATALOG } from '../data/materials';
import { exportFloorplanToDxf, exportFloorplanToSvg } from '../engine/exporters';
import type {
  BuildingConfig,
  FacadeSide,
  FloorplanLayout,
  FloorplanOpening,
  FloorplanRoom,
  OpeningKind,
} from '../types/building';

interface FloorplanEditorModalProps {
  config: BuildingConfig;
  maxClearSpanM: number;
  onUpdateFloorplan: (layout: FloorplanLayout) => void;
  onClose: () => void;
}

type EditorTool =
  | 'select'
  | 'add_opening'
  | 'add_wall_bearing'
  | 'add_wall_partition'
  | 'add_column'
  | 'add_room';

export const FloorplanEditorModal: React.FC<FloorplanEditorModalProps> = ({
  config,
  maxClearSpanM,
  onUpdateFloorplan,
  onClose,
}) => {
  const [tool, setTool] = useState<EditorTool>('select');
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(
    config.floorplan.openings[0]?.id ?? null,
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [wallStart, setWallStart] = useState<{ x: number; y: number } | null>(null);
  const [newOpeningKind, setNewOpeningKind] = useState<OpeningKind>('window');

  const rooms = config.floorplan.rooms ?? [];
  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;
  const totalLabeledAreaM2 = Number(rooms.reduce((s, r) => s + r.areaM2, 0).toFixed(1));

  const W = config.widthM;
  const L = config.lengthM;
  const masonry = MASONRY_CATALOG[config.masonry];

  const pad = 58;
  const scale = Math.min(480 / W, 350 / L);
  const bW = W * scale;
  const bL = L * scale;
  const svgW = bW + pad * 2;
  const svgH = bL + pad * 2;

  const toNorm = (clientX: number, clientY: number, svgEl: SVGSVGElement) => {
    const rect = svgEl.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * svgW;
    const sy = ((clientY - rect.top) / rect.height) * svgH;
    const nx = Math.max(0, Math.min(1, (sx - pad) / bW));
    const ny = Math.max(0, Math.min(1, (sy - pad) / bL));
    return {
      x: Math.round(nx * 20) / 20,
      y: Math.round(ny * 20) / 20,
    };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = toNorm(e.clientX, e.clientY, e.currentTarget);

    if (tool === 'add_room') {
      const clampedX = Math.max(0.12, Math.min(0.88, pt.x));
      const clampedY = Math.max(0.12, Math.min(0.88, pt.y));
      const newRoom: FloorplanRoom = {
        id: `room-${Date.now()}`,
        name: `Prostorija ${rooms.length + 1}`,
        x: clampedX,
        y: clampedY,
        areaM2: 16.0,
      };
      onUpdateFloorplan({
        ...config.floorplan,
        rooms: [...rooms, newRoom],
      });
      setSelectedRoomId(newRoom.id);
      setSelectedOpeningId(null);
      setTool('select');
      return;
    }

    if (tool === 'add_column') {
      const clampedX = Math.max(0.12, Math.min(0.88, pt.x));
      const clampedY = Math.max(0.12, Math.min(0.88, pt.y));
      onUpdateFloorplan({
        ...config.floorplan,
        columns: [
          ...config.floorplan.columns,
          { id: `col-${Date.now()}`, x: clampedX, y: clampedY, sizeMm: 300 },
        ],
      });
      return;
    }

    if (tool === 'add_wall_bearing' || tool === 'add_wall_partition') {
      if (!wallStart) {
        setWallStart(pt);
      } else {
        let x2 = pt.x;
        let y2 = pt.y;
        if (Math.abs(x2 - wallStart.x) < 0.08) x2 = wallStart.x;
        if (Math.abs(y2 - wallStart.y) < 0.08) y2 = wallStart.y;
        if (Math.hypot(x2 - wallStart.x, y2 - wallStart.y) > 0.1) {
          onUpdateFloorplan({
            ...config.floorplan,
            internalWalls: [
              ...config.floorplan.internalWalls,
              {
                id: `iw-${Date.now()}`,
                x1: wallStart.x,
                y1: wallStart.y,
                x2,
                y2,
                loadBearing: tool === 'add_wall_bearing',
                label: tool === 'add_wall_bearing' ? 'Nosivi zid' : 'Pregrada',
              },
            ],
          });
        }
        setWallStart(null);
      }
      return;
    }

    if (tool === 'add_opening') {
      const dNorth = pt.y;
      const dSouth = 1 - pt.y;
      const dWest = pt.x;
      const dEast = 1 - pt.x;
      const minD = Math.min(dNorth, dSouth, dWest, dEast);
      let side: FacadeSide = 'south';
      let posRatio = pt.x;
      if (minD === dNorth) {
        side = 'north';
        posRatio = pt.x;
      } else if (minD === dSouth) {
        side = 'south';
        posRatio = pt.x;
      } else if (minD === dWest) {
        side = 'west';
        posRatio = pt.y;
      } else {
        side = 'east';
        posRatio = pt.y;
      }
      posRatio = Math.max(0.12, Math.min(0.88, posRatio));

      const defaults: Record<
        OpeningKind,
        { w: number; h: number; sill: number; fl: 'all' | 'ground' }
      > = {
        window: { w: 1.5, h: 1.4, sill: 0.9, fl: 'all' },
        balcony_door: { w: 1.6, h: 2.2, sill: 0.0, fl: 'all' },
        sliding_wall: { w: 3.0, h: 2.3, sill: 0.0, fl: 'ground' },
        entrance_door: { w: 1.15, h: 2.2, sill: 0.0, fl: 'ground' },
      };
      const d = defaults[newOpeningKind];
      const newOp: FloorplanOpening = {
        id: `op-${Date.now()}`,
        side,
        positionRatio: Number(posRatio.toFixed(2)),
        widthM: d.w,
        heightM: d.h,
        sillHeightM: d.sill,
        kind: newOpeningKind,
        floors: d.fl,
      };
      onUpdateFloorplan({
        ...config.floorplan,
        openings: [...config.floorplan.openings, newOp],
      });
      setSelectedOpeningId(newOp.id);
      setTool('select');
    }
  };

  const selectedOpening =
    config.floorplan.openings.find((o) => o.id === selectedOpeningId) ?? null;

  const updateOpening = (id: string, patch: Partial<FloorplanOpening>) => {
    onUpdateFloorplan({
      ...config.floorplan,
      openings: config.floorplan.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    });
  };

  const deleteOpening = (id: string) => {
    onUpdateFloorplan({
      ...config.floorplan,
      openings: config.floorplan.openings.filter((o) => o.id !== id),
    });
    if (selectedOpeningId === id) setSelectedOpeningId(null);
  };

  const deleteInternalWall = (id: string) => {
    onUpdateFloorplan({
      ...config.floorplan,
      internalWalls: config.floorplan.internalWalls.filter((w) => w.id !== id),
    });
  };

  const deleteColumn = (id: string) => {
    onUpdateFloorplan({
      ...config.floorplan,
      columns: config.floorplan.columns.filter((c) => c.id !== id),
    });
  };

  const updateRoom = (id: string, patch: Partial<FloorplanRoom>) => {
    onUpdateFloorplan({
      ...config.floorplan,
      rooms: rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const deleteRoom = (id: string) => {
    onUpdateFloorplan({
      ...config.floorplan,
      rooms: rooms.filter((r) => r.id !== id),
    });
    if (selectedRoomId === id) setSelectedRoomId(null);
  };

  const kindLabel: Record<OpeningKind, string> = {
    window: 'Prozor',
    balcony_door: 'Balkonska vrata',
    sliding_wall: 'Klizna stijena',
    entrance_door: 'Ulazna vrata',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-[6px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl overflow-hidden"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#141413]/10">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
              CAD Nacrt · M 1:100
            </div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413] mt-0.5">
              Interaktivni 2D tlocrt građevine
            </h2>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4">
            <div className="hidden sm:flex items-center gap-1.5 font-mono text-[11px]">
              <button
                onClick={() => exportFloorplanToDxf(config)}
                className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413] text-[#141413] font-medium flex items-center gap-1 cursor-pointer transition"
                title="Izvezi 2D nacrt za AutoCAD / ArchiCAD (.DXF)"
              >
                <Download className="w-3 h-3" /> .DXF
              </button>
              <button
                onClick={() => exportFloorplanToSvg(config)}
                className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413] text-[#141413] font-medium flex items-center gap-1 cursor-pointer transition"
                title="Izvezi vektorski 2D nacrt (.SVG)"
              >
                <Download className="w-3 h-3" /> .SVG
              </button>
            </div>
            <div className="text-right font-mono">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#87857E]">
                Maks. raspon ploče
              </div>
              <div
                className={`text-sm font-semibold ${
                  maxClearSpanM > 6.5 ? 'text-[#B42318]' : 'text-[#1B6B40]'
                }`}
              >
                L_max = {maxClearSpanM.toFixed(2)} m
              </div>
            </div>
            <button
              onClick={onClose}
              title="Zatvori (Esc)"
              className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ARCHITECTURAL TOOL STRIP */}
        <div className="flex flex-wrap items-center gap-1.5 px-6 py-2.5 border-b border-[#141413]/10 bg-[#F6F5F1] text-xs">
          <ToolButton
            active={tool === 'select'}
            onClick={() => {
              setTool('select');
              setWallStart(null);
            }}
          >
            Odabir
          </ToolButton>

          <ToolButton
            active={tool === 'add_opening'}
            onClick={() => {
              setTool('add_opening');
              setWallStart(null);
            }}
          >
            <DoorOpen className="w-3.5 h-3.5" /> Otvor
          </ToolButton>

          {tool === 'add_opening' && (
            <select
              value={newOpeningKind}
              onChange={(e) => setNewOpeningKind(e.target.value as OpeningKind)}
              className="px-2 py-1 rounded-[4px] bg-white border border-[#141413]/25 text-xs text-[#141413]"
            >
              <option value="window">Prozor (1.5 × 1.4 m)</option>
              <option value="balcony_door">Balkonska vrata (1.6 × 2.2 m)</option>
              <option value="sliding_wall">Klizna stijena (3.0 × 2.3 m)</option>
              <option value="entrance_door">Ulazna vrata (1.15 × 2.2 m)</option>
            </select>
          )}

          <ToolButton
            active={tool === 'add_wall_bearing'}
            onClick={() => {
              setTool('add_wall_bearing');
              setWallStart(null);
            }}
          >
            <SquareSplitHorizontal className="w-3.5 h-3.5" /> Nosivi zid
          </ToolButton>

          <ToolButton
            active={tool === 'add_wall_partition'}
            onClick={() => {
              setTool('add_wall_partition');
              setWallStart(null);
            }}
          >
            <Plus className="w-3.5 h-3.5" /> Pregradni zid
          </ToolButton>

          <ToolButton
            active={tool === 'add_column'}
            onClick={() => {
              setTool('add_column');
              setWallStart(null);
            }}
          >
            <Columns3 className="w-3.5 h-3.5" /> AB Stup 30×30
          </ToolButton>

          <ToolButton
            active={tool === 'add_room'}
            onClick={() => {
              setTool('add_room');
              setWallStart(null);
            }}
          >
            <Tag className="w-3.5 h-3.5" /> Prostorija (m²)
          </ToolButton>

          <span className="ml-auto text-[11px] text-[#6B6A64] hidden md:inline">
            {tool === 'add_opening' && 'Klikni uz vanjski zid za postavljanje otvora.'}
            {(tool === 'add_wall_bearing' || tool === 'add_wall_partition') &&
              (wallStart ? 'Klikni završnu točku zida.' : 'Klikni početnu točku zida na mreži.')}
            {tool === 'add_column' && 'Klikni unutar tlocrta za postavljanje AB stupa.'}
            {tool === 'add_room' && 'Klikni unutar sobe za dodavanje naziva i površine (m²).'}
            {tool === 'select' && 'Klikni otvor ili prostoriju za izmjenu, ili zid/stup za uklanjanje.'}
          </span>
        </div>

        {/* DRAFTING CANVAS + PROPERTY INSPECTOR */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Swiss Architectural Paper Drafting Canvas */}
          <div className="lg:col-span-8 flex items-center justify-center p-5 bg-[#F4F2EC] overflow-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full max-w-[610px] h-auto select-none cursor-crosshair"
              onClick={handleSvgClick}
            >
              <defs>
                <pattern
                  id="swissGrid"
                  width={scale}
                  height={scale}
                  patternUnits="userSpaceOnUse"
                  x={pad}
                  y={pad}
                >
                  <path
                    d={`M ${scale} 0 L 0 0 0 ${scale}`}
                    fill="none"
                    stroke="rgba(20,20,19,0.09)"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>

              <rect x={pad} y={pad} width={bW} height={bL} fill="#FCFBF8" />
              <rect x={pad} y={pad} width={bW} height={bL} fill="url(#swissGrid)" />

              {/* Dimension Lines & Cardinal Annotations */}
              <text
                x={pad + bW / 2}
                y={26}
                textAnchor="middle"
                fill="#53524D"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                SJEVER (N) · {W.toFixed(1)} m
              </text>
              <text
                x={pad + bW / 2}
                y={svgH - 18}
                textAnchor="middle"
                fill="#B8502A"
                fontSize="10.5"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                JUG (S / Sunčana strana) · {W.toFixed(1)} m
              </text>
              <text
                x={20}
                y={pad + bL / 2}
                textAnchor="middle"
                fill="#53524D"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                transform={`rotate(-90 20 ${pad + bL / 2})`}
              >
                ZAPAD (W) · {L.toFixed(1)} m
              </text>
              <text
                x={svgW - 18}
                y={pad + bL / 2}
                textAnchor="middle"
                fill="#53524D"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                transform={`rotate(90 ${svgW - 18} ${pad + bL / 2})`}
              >
                ISTOK (E) · {L.toFixed(1)} m
              </text>

              {/* Exterior Load-Bearing Perimeter Wall */}
              <rect
                x={pad}
                y={pad}
                width={bW}
                height={bL}
                fill="none"
                stroke="#141413"
                strokeWidth={Math.max(8, (masonry.thicknessMm / 1000) * scale)}
              />

              {/* Architectural Balcony Footprint Cue (when enabled on upper floors) */}
              {config.hasBalcony && config.floors >= 2 && (
                <g pointerEvents="none">
                  {(() => {
                    const bSide = config.balconySide ?? 'south';
                    const bDepthPx = (config.balconyDepthM ?? 1.7) * scale;
                    if (bSide === 'south') {
                      const bw = bW * 0.62;
                      return (
                        <>
                          <rect
                            x={pad + (bW - bw) / 2}
                            y={pad + bL + 4}
                            width={bw}
                            height={Math.min(34, bDepthPx)}
                            fill="rgba(74,137,170,0.08)"
                            stroke="#4A89AA"
                            strokeWidth="1.2"
                            strokeDasharray="4 2"
                          />
                          <text
                            x={pad + bW / 2}
                            y={pad + bL + 20}
                            textAnchor="middle"
                            fill="#4A89AA"
                            fontSize="8.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            BALKON ({(config.balconyDepthM ?? 1.7).toFixed(1)} m)
                          </text>
                        </>
                      );
                    }
                    const bh = bL * 0.62;
                    const bx = bSide === 'east' ? pad + bW + 4 : pad - Math.min(34, bDepthPx) - 4;
                    return (
                      <rect
                        x={bx}
                        y={pad + (bL - bh) / 2}
                        width={Math.min(34, bDepthPx)}
                        height={bh}
                        fill="rgba(74,137,170,0.08)"
                        stroke="#4A89AA"
                        strokeWidth="1.2"
                        strokeDasharray="4 2"
                      />
                    );
                  })()}
                </g>
              )}

              {/* Attached Garage Footprint Cue */}
              {config.hasGarage && (
                <g pointerEvents="none">
                  {(() => {
                    const gSide = config.garageSide ?? 'west';
                    const gW = config.garageWidthM ?? 4.2;
                    const gL = Math.min(L, 6.4);
                    const gwPx = Math.min(44, gW * scale * 0.45);
                    const glPx = (gL / L) * bL;
                    const gx = gSide === 'west' ? pad - gwPx - 4 : pad + bW + 4;
                    return (
                      <>
                        <rect
                          x={gx}
                          y={pad}
                          width={gwPx}
                          height={glPx}
                          fill="rgba(20,20,19,0.05)"
                          stroke="#53524D"
                          strokeWidth="1.4"
                          strokeDasharray="4 2"
                        />
                        <text
                          x={gx + gwPx / 2}
                          y={pad + glPx / 2}
                          textAnchor="middle"
                          fill="#53524D"
                          fontSize="8"
                          fontFamily="JetBrains Mono, monospace"
                          transform={`rotate(-90 ${gx + gwPx / 2} ${pad + glPx / 2})`}
                        >
                          GARAŽA {(gW * gL).toFixed(0)} m²
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}

              {/* Architectural Room Labels & m² Areas */}
              {rooms.map((rm) => {
                const rx = pad + rm.x * bW;
                const ry = pad + rm.y * bL;
                const isSel = rm.id === selectedRoomId;
                return (
                  <g
                    key={rm.id}
                    className="cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedRoomId(rm.id);
                      setSelectedOpeningId(null);
                    }}
                  >
                    {isSel && (
                      <rect
                        x={rx - 52}
                        y={ry - 16}
                        width={104}
                        height={30}
                        rx={3}
                        fill="rgba(184,80,42,0.10)"
                        stroke="#B8502A"
                        strokeWidth="1.2"
                      />
                    )}
                    <text
                      x={rx}
                      y={ry - 2}
                      textAnchor="middle"
                      fill={isSel ? '#B8502A' : '#141413'}
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="Inter, sans-serif"
                    >
                      {rm.name.toUpperCase()}
                    </text>
                    <text
                      x={rx}
                      y={ry + 10}
                      textAnchor="middle"
                      fill="#6B6A64"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {rm.areaM2.toFixed(1)} m²
                    </text>
                  </g>
                );
              })}

              {/* Internal Walls */}
              {config.floorplan.internalWalls.map((iw) => {
                const x1 = pad + iw.x1 * bW;
                const y1 = pad + iw.y1 * bL;
                const x2 = pad + iw.x2 * bW;
                const y2 = pad + iw.y2 * bL;
                return (
                  <g
                    key={iw.id}
                    className="cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (tool === 'select') deleteInternalWall(iw.id);
                    }}
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={iw.loadBearing ? '#B8502A' : '#87857E'}
                      strokeWidth={iw.loadBearing ? 7 : 3}
                      strokeDasharray={iw.loadBearing ? undefined : '5 3'}
                    />
                    <title>
                      {iw.loadBearing
                        ? 'Nosivi zid (klikni za brisanje)'
                        : 'Pregradni zid (klikni za brisanje)'}
                    </title>
                  </g>
                );
              })}

              {wallStart && (
                <circle
                  cx={pad + wallStart.x * bW}
                  cy={pad + wallStart.y * bL}
                  r={5.5}
                  fill="#B8502A"
                />
              )}

              {/* Internal RC Columns */}
              {config.floorplan.columns.map((col) => {
                const cx = pad + col.x * bW;
                const cy = pad + col.y * bL;
                const s = Math.max(11, (col.sizeMm / 1000) * scale);
                return (
                  <g
                    key={col.id}
                    className="cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (tool === 'select') deleteColumn(col.id);
                    }}
                  >
                    <rect
                      x={cx - s / 2}
                      y={cy - s / 2}
                      width={s}
                      height={s}
                      fill="#1B6B40"
                      stroke="#FCFBF8"
                      strokeWidth={1.5}
                    />
                    <title>AB Stup {col.sizeMm}×{col.sizeMm} mm (klikni za brisanje)</title>
                  </g>
                );
              })}

              {/* Openings */}
              {config.floorplan.openings.map((op) => {
                const isSelected = op.id === selectedOpeningId;
                const fill =
                  op.kind === 'entrance_door'
                    ? '#B8502A'
                    : op.kind === 'sliding_wall'
                      ? '#2A6F8E'
                      : '#4A89AA';

                let x = 0;
                let y = 0;
                let rw = 0;
                let rh = 0;
                if (op.side === 'north' || op.side === 'south') {
                  rw = op.widthM * scale;
                  rh = 11;
                  x = pad + op.positionRatio * bW - rw / 2;
                  y = (op.side === 'north' ? pad : pad + bL) - rh / 2;
                } else {
                  rw = 11;
                  rh = op.widthM * scale;
                  x = (op.side === 'west' ? pad : pad + bW) - rw / 2;
                  y = pad + op.positionRatio * bL - rh / 2;
                }

                return (
                  <g
                    key={op.id}
                    className="cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedOpeningId(op.id);
                      setSelectedRoomId(null);
                    }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={rw}
                      height={rh}
                      rx={1}
                      fill={fill}
                      stroke={isSelected ? '#141413' : '#FCFBF8'}
                      strokeWidth={isSelected ? 2.2 : 1}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right Drafting Inspector */}
          <div className="lg:col-span-4 border-l border-[#141413]/10 p-5 overflow-y-auto space-y-5 bg-[#FCFBF8]">
            {selectedRoom ? (
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#B8502A] mb-2.5">
                  Uredi prostoriju (ukupno označeno {totalLabeledAreaM2} m²)
                </div>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[#141413]/10">
                    <span className="font-semibold text-[#141413]">{selectedRoom.name}</span>
                    <button
                      onClick={() => deleteRoom(selectedRoom.id)}
                      className="text-[#B42318] hover:underline flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Ukloni
                    </button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                      Naziv prostorije
                    </span>
                    <input
                      type="text"
                      value={selectedRoom.name}
                      onChange={(e) => updateRoom(selectedRoom.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                    />
                  </label>
                  <CadSlider
                    label="Površina prostorije"
                    value={selectedRoom.areaM2}
                    min={3}
                    max={220}
                    step={0.5}
                    unit="m²"
                    onChange={(v) => updateRoom(selectedRoom.id, { areaM2: v })}
                  />
                  <CadSlider
                    label="Pozicija X (Zapad → Istok)"
                    value={Math.round(selectedRoom.x * 100)}
                    min={10}
                    max={90}
                    step={2}
                    unit="%"
                    onChange={(v) => updateRoom(selectedRoom.id, { x: v / 100 })}
                  />
                  <CadSlider
                    label="Pozicija Y (Sjever → Jug)"
                    value={Math.round(selectedRoom.y * 100)}
                    min={10}
                    max={90}
                    step={2}
                    unit="%"
                    onChange={(v) => updateRoom(selectedRoom.id, { y: v / 100 })}
                  />
                </div>
              </div>
            ) : (
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] mb-2.5">
                Odabrani otvor ({config.floorplan.openings.length} ukupno)
              </div>

              {selectedOpening ? (
                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[#141413]/10">
                    <span className="font-semibold text-[#141413]">
                      {kindLabel[selectedOpening.kind]} · {selectedOpening.side.toUpperCase()}
                    </span>
                    <button
                      onClick={() => deleteOpening(selectedOpening.id)}
                      className="text-[#B42318] hover:underline flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Ukloni
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Tip otvora
                      </span>
                      <select
                        value={selectedOpening.kind}
                        onChange={(e) =>
                          updateOpening(selectedOpening.id, { kind: e.target.value as OpeningKind })
                        }
                        className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                      >
                        <option value="window">Prozor</option>
                        <option value="balcony_door">Balkonska vrata</option>
                        <option value="sliding_wall">Klizna stijena</option>
                        <option value="entrance_door">Ulazna vrata</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Etaže
                      </span>
                      <select
                        value={selectedOpening.floors}
                        onChange={(e) =>
                          updateOpening(selectedOpening.id, {
                            floors: e.target.value as 'all' | 'ground' | 'upper',
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                      >
                        <option value="all">Sve etaže</option>
                        <option value="ground">Samo prizemlje</option>
                        <option value="upper">Samo katovi</option>
                      </select>
                    </label>
                  </div>

                  <CadSlider
                    label="Širina otvora"
                    value={selectedOpening.widthM}
                    min={0.6}
                    max={5.0}
                    step={0.1}
                    unit="m"
                    onChange={(v) => updateOpening(selectedOpening.id, { widthM: v })}
                  />
                  <CadSlider
                    label="Visina otvora"
                    value={selectedOpening.heightM}
                    min={0.6}
                    max={Math.max(2.2, config.floorHeightM - 0.25)}
                    step={0.05}
                    unit="m"
                    onChange={(v) => updateOpening(selectedOpening.id, { heightM: v })}
                  />
                  <CadSlider
                    label="Parapet (od poda)"
                    value={selectedOpening.sillHeightM}
                    min={0}
                    max={1.6}
                    step={0.1}
                    unit="m"
                    onChange={(v) => updateOpening(selectedOpening.id, { sillHeightM: v })}
                  />
                  <CadSlider
                    label="Pozicija uz zid"
                    value={Math.round(selectedOpening.positionRatio * 100)}
                    min={12}
                    max={88}
                    step={2}
                    unit="%"
                    onChange={(v) => updateOpening(selectedOpening.id, { positionRatio: v / 100 })}
                  />
                </div>
              ) : (
                <p className="text-xs text-[#6B6A64]">
                  Klikni bilo koji otvor ili prostoriju na nacrtu za izmjenu naziva, površine ili dimenzija.
                </p>
              )}
            </div>
            )}

            {/* Rooms Directory */}
            <div className="pt-4 border-t border-[#141413]/10">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] mb-2">
                <span>Prostorije ({rooms.length})</span>
                <span className="text-[#141413] font-semibold">{totalLabeledAreaM2} m²</span>
              </div>
              <div className="divide-y divide-[#141413]/8 text-xs">
                {rooms.map((rm) => (
                  <div
                    key={rm.id}
                    onClick={() => {
                      setSelectedRoomId(rm.id);
                      setSelectedOpeningId(null);
                    }}
                    className={`flex items-center justify-between py-1.5 cursor-pointer hover:bg-[#EFEDE8]/60 px-1 rounded-[2px] ${
                      rm.id === selectedRoomId ? 'bg-[#EFEDE8] font-semibold' : ''
                    }`}
                  >
                    <span className="truncate text-[#141413]">{rm.name}</span>
                    <span className="font-mono text-[11px] text-[#53524D] shrink-0">
                      {rm.areaM2.toFixed(1)} m²
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-[#141413]/10">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] mb-2">
                Unutarnji elementi ({config.floorplan.internalWalls.length} zida ·{' '}
                {config.floorplan.columns.length} stupa)
              </div>
              <div className="divide-y divide-[#141413]/8 text-xs">
                {config.floorplan.internalWalls.map((iw) => (
                  <div key={iw.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2 text-[#2A2927]">
                      <span
                        className={`w-2.5 h-2.5 rounded-[2px] ${
                          iw.loadBearing ? 'bg-[#B8502A]' : 'bg-[#87857E]'
                        }`}
                      />
                      {iw.loadBearing ? 'Nosivi zid' : 'Pregradni zid'}
                    </span>
                    <button
                      onClick={() => deleteInternalWall(iw.id)}
                      className="text-[#87857E] hover:text-[#B42318] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {config.floorplan.columns.map((c, idx) => (
                  <div key={c.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2 text-[#2A2927]">
                      <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1B6B40]" />
                      AB Stup #{idx + 1} ({c.sizeMm}×{c.sizeMm} mm)
                    </span>
                    <button
                      onClick={() => deleteColumn(c.id)}
                      className="text-[#87857E] hover:text-[#B42318] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const ToolButton: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] font-medium transition cursor-pointer ${
      active
        ? 'bg-[#141413] text-[#F6F5F1]'
        : 'text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6'
    }`}
  >
    {children}
  </button>
);

const CadSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit, onChange }) => (
  <label className="block space-y-1.5">
    <div className="flex justify-between text-xs">
      <span className="text-[#53524D]">{label}</span>
      <span className="font-mono font-semibold text-[#141413]">
        {value} {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full"
    />
  </label>
);
