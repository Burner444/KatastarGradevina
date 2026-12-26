import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bath,
  BedDouble,
  Columns3,
  DoorOpen,
  Download,
  ImagePlus,
  Layers,
  Move,
  Plus,
  RotateCw,
  Ruler,
  Sparkles,
  SquareSplitHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { MASONRY_CATALOG, PARTITION_WALLS } from '../data/materials';
import { exportFloorplanToDxf, exportFloorplanToSvg } from '../engine/exporters';
import {
  computeUnderlayCalibration,
  loadFloorplanUnderlayFile,
  type FloorplanUnderlayState,
} from '../engine/floorplanUnderlay';
import {
  applyFloorplanRoomTemplate,
  computeRoomEnclosingBox,
  inferRoomKind,
  recalculateRoomsFromWalls,
  ROOM_KIND_META,
  type FloorplanTemplateId,
} from '../engine/floorplanRooms';
import type {
  BuildingConfig,
  FacadeSide,
  FloorplanLayout,
  FloorplanOpening,
  FloorplanRoom,
  InternalWall,
  OpeningKind,
  RoomKind,
} from '../types/building';

interface FloorplanEditorModalProps {
  config: BuildingConfig;
  maxClearSpanM: number;
  onUpdateFloorplan: (layout: FloorplanLayout) => void;
  onUpdateDimensions?: (widthM: number, lengthM: number) => void;
  onOpenDollhouseView?: () => void;
  onClose: () => void;
}

type EditorTool =
  | 'select'
  | 'add_opening'
  | 'add_wall_bearing'
  | 'add_wall_partition'
  | 'add_column'
  | 'add_room'
  | 'calibrate_underlay';

export const FloorplanEditorModal: React.FC<FloorplanEditorModalProps> = ({
  config,
  maxClearSpanM,
  onUpdateFloorplan,
  onUpdateDimensions,
  onOpenDollhouseView,
  onClose,
}) => {
  const [tool, setTool] = useState<EditorTool>('select');
  const [activeFloorFilter, setActiveFloorFilter] = useState<'all' | 'ground' | 'upper'>('ground');
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);
  const [wallStart, setWallStart] = useState<{ x: number; y: number } | null>(null);
  const [newOpeningKind, setNewOpeningKind] = useState<OpeningKind>('window');

  // #9: Imported Floorplan Image / PDF Tracing Underlay & 2-Point Scale Calibration
  const underlayInputRef = useRef<HTMLInputElement | null>(null);
  const [underlay, setUnderlay] = useState<FloorplanUnderlayState | null>(null);
  const [underlayNotice, setUnderlayNotice] = useState<string | null>(null);
  const [underlayError, setUnderlayError] = useState<string | null>(null);
  const [calPt1, setCalPt1] = useState<{ x: number; y: number } | null>(null);
  const [calPt2, setCalPt2] = useState<{ x: number; y: number } | null>(null);
  const [calKnownM, setCalKnownM] = useState<number>(10.0);

  const importUnderlayFile = async (file: File) => {
    setUnderlayError(null);
    setUnderlayNotice(null);
    try {
      const loaded = await loadFloorplanUnderlayFile(file);
      setUnderlay({
        dataUrl: loaded.dataUrl,
        fileName: file.name || 'zalijepljeni-tlocrt.png',
        naturalWidthPx: loaded.width,
        naturalHeightPx: loaded.height,
        opacity: 0.48,
        scaleFactor: 1.0,
        offsetXNorm: 0,
        offsetYNorm: 0,
        rotationDeg: 0,
      });
      setCalPt1(null);
      setCalPt2(null);
      setUnderlayNotice(
        loaded.note ??
          'Podloga tlocrta učitana! Klikni "Kalibriraj 2 točke" za točno mjerilo ili odmah crtaj zidove preko slike.',
      );
    } catch (err) {
      setUnderlayError(err instanceof Error ? err.message : 'Greška pri učitavanju tlocrta.');
    }
  };

  // Support instant ⌘V / Ctrl+V paste of screenshots or copied PDF floorplan pages!
  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            void importUnderlayFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // Pointer Drag & Drop state (rooms, sliding partition walls, or dragging wall endpoints!)
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<
    | null
    | { type: 'room'; id: string }
    | { type: 'wall_body'; id: string; startNormX: number; startNormY: number; orig: InternalWall }
    | { type: 'wall_end'; id: string; end: 'p1' | 'p2' }
  >(null);
  const [isDragging, setIsDragging] = useState(false);

  const W = config.widthM;
  const L = config.lengthM;
  const masonry = MASONRY_CATALOG[config.masonry];
  const partitionSpec = PARTITION_WALLS[config.partitionWall];
  const wallThickM = masonry.thicknessMm / 1000;

  const rooms = config.floorplan.rooms ?? [];
  const visibleRooms = useMemo(
    () =>
      rooms.filter((r) => {
        const rf = r.floor ?? 'all';
        if (activeFloorFilter === 'all') return true;
        return rf === 'all' || rf === activeFloorFilter;
      }),
    [rooms, activeFloorFilter],
  );
  const visibleWalls = useMemo(
    () =>
      config.floorplan.internalWalls.filter((w) => {
        const wf = w.floor ?? 'all';
        if (activeFloorFilter === 'all') return true;
        return wf === 'all' || wf === activeFloorFilter;
      }),
    [config.floorplan.internalWalls, activeFloorFilter],
  );

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;
  const selectedWall =
    config.floorplan.internalWalls.find((w) => w.id === selectedWallId) ?? null;
  const totalLabeledAreaM2 = Number(visibleRooms.reduce((s, r) => s + r.areaM2, 0).toFixed(1));

  // Live BOM impact calculation for internal walls across all floors
  const wallBomStats = useMemo(() => {
    let bearingM = 0;
    let partitionM = 0;
    for (const w of config.floorplan.internalWalls) {
      const segM = Math.hypot((w.x2 - w.x1) * W, (w.y2 - w.y1) * L);
      const wf = w.floor ?? 'all';
      const mult =
        wf === 'ground' ? 1 : wf === 'upper' ? Math.max(0, config.floors - 1) : config.floors;
      if (w.loadBearing) bearingM += segM * mult;
      else partitionM += segM * mult;
    }
    const totalM = bearingM + partitionM;
    const totalM2 = totalM * config.floorHeightM;
    const estCostEurInclVat = Math.round(
      (bearingM * config.floorHeightM * (masonry.priceEurM2 + 32) +
        partitionM * config.floorHeightM * (partitionSpec.priceEurM2 + 26)) *
        1.25,
    );
    return {
      totalM: Number(totalM.toFixed(1)),
      totalM2: Math.round(totalM2),
      estCostEurInclVat,
    };
  }, [
    config.floorplan.internalWalls,
    config.floors,
    config.floorHeightM,
    W,
    L,
    masonry.priceEurM2,
    partitionSpec.priceEurM2,
  ]);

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
      x: Math.round(nx * 40) / 40, // crisp 2.5% grid snap (~25-30 cm)
      y: Math.round(ny * 40) / 40,
    };
  };

  // Commits updated internal walls AND immediately recalculates every room's exact m²!
  const commitWallsAndRecalcRooms = (nextWalls: InternalWall[], baseRooms = rooms) => {
    const recalcRooms = recalculateRoomsFromWalls(baseRooms, nextWalls, W, L, wallThickM);
    onUpdateFloorplan({
      ...config.floorplan,
      internalWalls: nextWalls,
      rooms: recalcRooms,
    });
  };

  const handlePointerMoveSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || !svgRef.current) return;
    const pt = toNorm(e.clientX, e.clientY, svgRef.current);

    if (drag.type === 'room') {
      const clampedX = Math.max(0.08, Math.min(0.92, pt.x));
      const clampedY = Math.max(0.08, Math.min(0.92, pt.y));
      const nextRooms = rooms.map((r) =>
        r.id === drag.id ? { ...r, x: clampedX, y: clampedY } : r,
      );
      const recalc = recalculateRoomsFromWalls(
        nextRooms,
        config.floorplan.internalWalls,
        W,
        L,
        wallThickM,
      );
      onUpdateFloorplan({ ...config.floorplan, rooms: recalc });
      return;
    }

    if (drag.type === 'wall_body') {
      const dx = pt.x - drag.startNormX;
      const dy = pt.y - drag.startNormY;
      const isVertical = Math.abs(drag.orig.y2 - drag.orig.y1) >= Math.abs(drag.orig.x2 - drag.orig.x1);
      const nextWalls = config.floorplan.internalWalls.map((w) => {
        if (w.id !== drag.id) return w;
        if (isVertical) {
          // Slide vertical wall cleanly East-West!
          const shiftX = Math.max(
            0.12 - Math.min(drag.orig.x1, drag.orig.x2),
            Math.min(0.88 - Math.max(drag.orig.x1, drag.orig.x2), dx),
          );
          return {
            ...w,
            x1: Number((drag.orig.x1 + shiftX).toFixed(3)),
            x2: Number((drag.orig.x2 + shiftX).toFixed(3)),
          };
        }
        // Slide horizontal wall cleanly North-South!
        const shiftY = Math.max(
          0.12 - Math.min(drag.orig.y1, drag.orig.y2),
          Math.min(0.88 - Math.max(drag.orig.y1, drag.orig.y2), dy),
        );
        return {
          ...w,
          y1: Number((drag.orig.y1 + shiftY).toFixed(3)),
          y2: Number((drag.orig.y2 + shiftY).toFixed(3)),
        };
      });
      commitWallsAndRecalcRooms(nextWalls);
      return;
    }

    if (drag.type === 'wall_end') {
      const nextWalls = config.floorplan.internalWalls.map((w) => {
        if (w.id !== drag.id) return w;
        let nx = pt.x;
        let ny = pt.y;
        const otherX = drag.end === 'p1' ? w.x2 : w.x1;
        const otherY = drag.end === 'p1' ? w.y2 : w.y1;
        // Snap cleanly to orthogonal H/V
        if (Math.abs(nx - otherX) < 0.06) nx = otherX;
        if (Math.abs(ny - otherY) < 0.06) ny = otherY;
        // Snap cleanly to perimeter walls (0 or 1)
        if (nx < 0.04) nx = 0;
        if (nx > 0.96) nx = 1;
        if (ny < 0.04) ny = 0;
        if (ny > 0.96) ny = 1;
        return drag.end === 'p1' ? { ...w, x1: nx, y1: ny } : { ...w, x2: nx, y2: ny };
      });
      commitWallsAndRecalcRooms(nextWalls);
    }
  };

  const handlePointerUpSvg = () => {
    if (dragRef.current) {
      dragRef.current = null;
      window.setTimeout(() => setIsDragging(false), 30);
    }
  };

  // 1-Click Quick Add Bathroom (enclosing L-partition walls with doorway + bathroom furniture room!)
  const handleQuickAddBathroom = () => {
    const fl = activeFloorFilter === 'all' ? 'ground' : activeFloorFilter;
    const stamp = Date.now();
    const newWalls: InternalWall[] = [
      ...config.floorplan.internalWalls,
      {
        id: `iw-bath-v-${stamp}`,
        x1: 0.72,
        y1: 0,
        x2: 0.72,
        y2: 0.38,
        loadBearing: false,
        floor: fl,
        hasDoor: true,
        label: 'Pregrada kupaonice',
      },
      {
        id: `iw-bath-h-${stamp}`,
        x1: 0.72,
        y1: 0.38,
        x2: 1,
        y2: 0.38,
        loadBearing: false,
        floor: fl,
        hasDoor: false,
        label: 'Pregrada kupaonice',
      },
    ];
    const newRoom: FloorplanRoom = {
      id: `rm-bath-${stamp}`,
      name: fl === 'upper' ? 'Kupaonica kat' : 'Kupaonica / WC',
      kind: 'bathroom',
      floor: fl,
      x: 0.86,
      y: 0.19,
      areaM2: 7.5,
    };
    commitWallsAndRecalcRooms(newWalls, [...rooms, newRoom]);
    setSelectedRoomId(newRoom.id);
    setSelectedWallId(null);
    setSelectedOpeningId(null);
    setTool('select');
  };

  // 1-Click Quick Add Bedroom (partition wall + bedroom room with 3D double bed!)
  const handleQuickAddBedroom = () => {
    const fl = activeFloorFilter === 'all' ? 'upper' : activeFloorFilter;
    const stamp = Date.now();
    const newWalls: InternalWall[] = [
      ...config.floorplan.internalWalls,
      {
        id: `iw-bed-${stamp}`,
        x1: 0,
        y1: 0.45,
        x2: 0.48,
        y2: 0.45,
        loadBearing: false,
        floor: fl,
        hasDoor: true,
        label: 'Pregrada spavaće',
      },
    ];
    const newRoom: FloorplanRoom = {
      id: `rm-bed-${stamp}`,
      name: `Spavaća soba ${rooms.filter((r) => inferRoomKind(r) === 'bedroom').length + 1}`,
      kind: 'bedroom',
      floor: fl,
      x: 0.24,
      y: 0.23,
      areaM2: 14.5,
    };
    commitWallsAndRecalcRooms(newWalls, [...rooms, newRoom]);
    setSelectedRoomId(newRoom.id);
    setSelectedWallId(null);
    setSelectedOpeningId(null);
    setTool('select');
  };

  const handleApplyTemplate = (tplId: FloorplanTemplateId) => {
    const next = applyFloorplanRoomTemplate(config.floorplan, tplId, W, L, wallThickM);
    onUpdateFloorplan(next);
    setSelectedRoomId(null);
    setSelectedWallId(null);
    setSelectedOpeningId(null);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isDragging) return;
    const pt = toNorm(e.clientX, e.clientY, e.currentTarget);

    if (tool === 'calibrate_underlay') {
      const mPt = { x: pt.x * W, y: pt.y * L };
      if (!calPt1 || (calPt1 && calPt2)) {
        setCalPt1(mPt);
        setCalPt2(null);
      } else {
        setCalPt2(mPt);
      }
      return;
    }

    if (tool === 'add_room') {
      const clampedX = Math.max(0.1, Math.min(0.9, pt.x));
      const clampedY = Math.max(0.1, Math.min(0.9, pt.y));
      const newRoom: FloorplanRoom = {
        id: `room-${Date.now()}`,
        name: `Prostorija ${rooms.length + 1}`,
        kind: activeFloorFilter === 'upper' ? 'bedroom' : 'living',
        floor: activeFloorFilter,
        x: clampedX,
        y: clampedY,
        areaM2: 16.0,
      };
      const recalc = recalculateRoomsFromWalls(
        [...rooms, newRoom],
        config.floorplan.internalWalls,
        W,
        L,
        wallThickM,
      );
      onUpdateFloorplan({
        ...config.floorplan,
        rooms: recalc,
      });
      setSelectedRoomId(newRoom.id);
      setSelectedWallId(null);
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
        if (Math.hypot(x2 - wallStart.x, y2 - wallStart.y) > 0.08) {
          const newWall: InternalWall = {
            id: `iw-${Date.now()}`,
            x1: wallStart.x,
            y1: wallStart.y,
            x2,
            y2,
            loadBearing: tool === 'add_wall_bearing',
            floor: activeFloorFilter,
            hasDoor: tool !== 'add_wall_bearing',
            label: tool === 'add_wall_bearing' ? 'Nosivi zid' : 'Pregrada',
          };
          commitWallsAndRecalcRooms([...config.floorplan.internalWalls, newWall]);
          setSelectedWallId(newWall.id);
          setSelectedRoomId(null);
          setSelectedOpeningId(null);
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

  const updateInternalWall = (id: string, patch: Partial<InternalWall>) => {
    const nextWalls = config.floorplan.internalWalls.map((w) =>
      w.id === id ? { ...w, ...patch } : w,
    );
    commitWallsAndRecalcRooms(nextWalls);
  };

  const deleteInternalWall = (id: string) => {
    const nextWalls = config.floorplan.internalWalls.filter((w) => w.id !== id);
    commitWallsAndRecalcRooms(nextWalls);
    if (selectedWallId === id) setSelectedWallId(null);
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
            {/* Live BOM Internal Walls Cost Readout */}
            <div className="hidden md:block text-right font-mono pr-3 border-r border-[#141413]/12">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#87857E]">
                Unutarnji zidovi (BOM)
              </div>
              <div className="text-xs font-semibold text-[#B8502A]">
                {wallBomStats.totalM} m · {wallBomStats.totalM2} m² · ~
                {wallBomStats.estCostEurInclVat.toLocaleString('hr-HR')} €
              </div>
            </div>

            {onOpenDollhouseView && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDollhouseView();
                }}
                className="px-2.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition"
                title="Zatvori 2D i odmah otvori namještenu 3D Maketu (Dollhouse) odozgo"
              >
                <Layers className="w-3.5 h-3.5 text-[#D9825B]" />
                <span className="hidden sm:inline">3D Maketa</span>
              </button>
            )}

            <input
              ref={underlayInputRef}
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                if (f) void importUnderlayFile(f);
                ev.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => underlayInputRef.current?.click()}
              className={`px-2.5 py-1.5 rounded-[4px] border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                underlay
                  ? 'border-[#D4522E] bg-[#D4522E]/12 text-[#D4522E]'
                  : 'border-[#141413]/20 hover:border-[#D4522E] text-[#141413]'
              }`}
              title="Uvezi postojeći JPG/PNG/PDF tlocrt kao podlogu za precrtavanje (ili zalijepi s ⌘V)"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">
                {underlay ? 'Zamijeni skicu' : 'Uvezi JPG/PDF'}
              </span>
            </button>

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

        {/* ARCHITECTURAL TOOL STRIP + FLOOR TABS + 1-CLICK ROOM PRESETS */}
        <div className="px-6 py-2.5 border-b border-[#141413]/10 bg-[#F6F5F1] text-xs space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Floor Filter Tabs */}
            <div className="flex items-center p-0.5 rounded-[4px] bg-[#EAE7E0] border border-[#141413]/10 text-[11px] mr-1">
              {(
                [
                  ['ground', 'Prizemlje'],
                  ['upper', 'Katovi'],
                  ['all', 'Sve etaže'],
                ] as const
              ).map(([fid, flbl]) => (
                <button
                  key={fid}
                  type="button"
                  onClick={() => setActiveFloorFilter(fid)}
                  className={`px-2 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                    activeFloorFilter === fid
                      ? 'bg-[#141413] text-[#F6F5F1]'
                      : 'text-[#53524D] hover:text-[#141413]'
                  }`}
                >
                  {flbl}
                </button>
              ))}
            </div>

            <ToolButton
              active={tool === 'select'}
              onClick={() => {
                setTool('select');
                setWallStart(null);
              }}
            >
              <Move className="w-3.5 h-3.5" /> Pomakni / Odaberi
            </ToolButton>

            <ToolButton
              active={tool === 'add_wall_partition'}
              onClick={() => {
                setTool('add_wall_partition');
                setWallStart(null);
              }}
            >
              <Plus className="w-3.5 h-3.5" /> Pregrada
            </ToolButton>

            <ToolButton
              active={tool === 'add_wall_bearing'}
              onClick={() => {
                setTool('add_wall_bearing');
                setWallStart(null);
              }}
            >
              <SquareSplitHorizontal className="w-3.5 h-3.5" /> Nosivi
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
              active={tool === 'add_column'}
              onClick={() => {
                setTool('add_column');
                setWallStart(null);
              }}
            >
              <Columns3 className="w-3.5 h-3.5" /> Stup
            </ToolButton>

            <ToolButton
              active={tool === 'add_room'}
              onClick={() => {
                setTool('add_room');
                setWallStart(null);
              }}
            >
              <Tag className="w-3.5 h-3.5" /> Soba
            </ToolButton>
          </div>

          {/* 1-Click Quick Actions & Architectural Room Presets */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#141413]/8 text-[11px]">
            <button
              type="button"
              onClick={handleQuickAddBathroom}
              className="px-2 py-1 rounded-[4px] bg-[#0284c7]/10 hover:bg-[#0284c7]/20 border border-[#0284c7]/30 text-[#0369a1] font-semibold flex items-center gap-1 cursor-pointer transition"
              title="Dodaje ograđenu kupaonicu s pregradnim zidovima i 3D kadom/umivaonikom"
            >
              <Bath className="w-3 h-3" /> + Kupaonica
            </button>
            <button
              type="button"
              onClick={handleQuickAddBedroom}
              className="px-2 py-1 rounded-[4px] bg-[#1B6B40]/10 hover:bg-[#1B6B40]/20 border border-[#1B6B40]/30 text-[#14532d] font-semibold flex items-center gap-1 cursor-pointer transition"
              title="Dodaje spavaću sobu s pregradnim zidom i 3D bračnim krevetom"
            >
              <BedDouble className="w-3 h-3" /> + Spavaća
            </button>

            <span className="w-px h-3.5 bg-[#141413]/15 mx-1" />
            <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#B8502A]" /> Rasporedi:
            </span>
            {(
              [
                ['open_villa', 'Open-Space Vila'],
                ['family_3bed', 'Obiteljska 3-sobna'],
                ['two_apartments', '2 Apartmana / kat'],
              ] as const
            ).map(([tplId, tplLabel]) => (
              <button
                key={tplId}
                type="button"
                onClick={() => handleApplyTemplate(tplId)}
                className="px-2 py-0.5 rounded-[3px] bg-white hover:bg-[#EFECE6] border border-[#141413]/15 text-[#141413] font-medium cursor-pointer transition"
              >
                {tplLabel}
              </button>
            ))}

            <span className="ml-auto text-[10.5px] text-[#6B6A64] hidden xl:inline">
              {tool === 'select'
                ? 'Povuci zid ili sobu mišem — m², 3D namještaj i troškovnik se preračunavaju uživo!'
                : 'Klikni na mrežu za postavljanje elementa.'}
            </span>
          </div>
        </div>

        {/* IMPORTED FLOORPLAN UNDERLAY & 2-POINT SCALE CALIBRATION BAR */}
        {(underlay || underlayError) && (
          <div className="px-6 py-2 border-b border-[#141413]/10 bg-[#FCFBF8] text-[11px] flex flex-wrap items-center justify-between gap-2">
            {underlayError ? (
              <div className="text-[#B42318] font-medium flex items-center gap-2">
                <span>⚠ {underlayError}</span>
                <button
                  type="button"
                  onClick={() => setUnderlayError(null)}
                  className="underline cursor-pointer"
                >
                  Zatvori
                </button>
              </div>
            ) : underlay ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-semibold text-[#D4522E] truncate max-w-[160px]">
                    Podloga: {underlay.fileName}
                  </span>
                  <label className="flex items-center gap-1.5 text-[#53524D]">
                    <span>Prozirnost</span>
                    <input
                      type="range"
                      min={0.12}
                      max={0.9}
                      step={0.05}
                      value={underlay.opacity}
                      onChange={(e) =>
                        setUnderlay((u) => (u ? { ...u, opacity: Number(e.target.value) } : null))
                      }
                      className="w-16"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[#53524D]">
                    <span>Mjerilo</span>
                    <input
                      type="range"
                      min={0.45}
                      max={2.2}
                      step={0.02}
                      value={underlay.scaleFactor}
                      onChange={(e) =>
                        setUnderlay((u) =>
                          u ? { ...u, scaleFactor: Number(e.target.value) } : null,
                        )
                      }
                      className="w-16"
                    />
                    <span className="font-mono">{Math.round(underlay.scaleFactor * 100)}%</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setUnderlay((u) =>
                        u ? { ...u, rotationDeg: (((u.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270) } : null,
                      )
                    }
                    className="px-2 py-1 rounded-[4px] border border-[#141413]/15 hover:border-[#D4522E] flex items-center gap-1 cursor-pointer"
                    title="Zarotiraj podlogu za 90°"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>{underlay.rotationDeg}°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool((t) => (t === 'calibrate_underlay' ? 'select' : 'calibrate_underlay'));
                      setCalPt1(null);
                      setCalPt2(null);
                    }}
                    className={`px-2.5 py-1 rounded-[4px] border font-semibold flex items-center gap-1 cursor-pointer transition ${
                      tool === 'calibrate_underlay'
                        ? 'bg-[#D4522E] text-white border-[#D4522E]'
                        : 'border-[#D4522E]/40 bg-[#D4522E]/10 text-[#D4522E] hover:bg-[#D4522E]/20'
                    }`}
                  >
                    <Ruler className="w-3 h-3" />
                    <span>
                      {tool === 'calibrate_underlay'
                        ? calPt1 && !calPt2
                          ? 'Klikni 2. točku zida'
                          : 'Klikni 1. točku zida'
                        : 'Kalibriraj 2 točke'}
                    </span>
                  </button>
                </div>

                {calPt1 && calPt2 && (() => {
                  const cal = computeUnderlayCalibration(
                    calPt1,
                    calPt2,
                    calKnownM,
                    underlay.scaleFactor,
                    W,
                    L,
                  );
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 bg-[#D4522E]/10 px-2.5 py-1 rounded-[5px] border border-[#D4522E]/35">
                      <span className="font-mono text-[#141413]">Stvarna duljina:</span>
                      <input
                        type="number"
                        min={0.5}
                        max={60}
                        step={0.1}
                        value={calKnownM}
                        onChange={(e) => setCalKnownM(Number(e.target.value) || 1)}
                        className="w-16 px-1.5 py-0.5 rounded border border-[#141413]/20 bg-white font-mono text-xs text-[#141413]"
                      />
                      <span className="font-mono">m</span>
                      {cal && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setUnderlay((u) =>
                                u ? { ...u, scaleFactor: cal.recommendedScaleFactor } : null,
                              );
                              setCalPt1(null);
                              setCalPt2(null);
                              setTool('select');
                              setUnderlayNotice(
                                `Podloga kalibrirana (${cal.measuredDrawingM} m → ${calKnownM.toFixed(1)} m).`,
                              );
                            }}
                            className="px-2 py-0.5 rounded bg-[#141413] text-white font-semibold cursor-pointer"
                          >
                            Prilagodi podlogu
                          </button>
                          {onUpdateDimensions && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateDimensions(cal.recommendedWidthM, cal.recommendedLengthM);
                                setCalPt1(null);
                                setCalPt2(null);
                                setTool('select');
                                setUnderlayNotice(
                                  `3D gabariti prilagođeni na ${cal.recommendedWidthM} × ${cal.recommendedLengthM} m!`,
                                );
                              }}
                              className="px-2 py-0.5 rounded bg-[#1B6B40] text-white font-semibold cursor-pointer"
                            >
                              Prilagodi 3D ({cal.recommendedWidthM}×{cal.recommendedLengthM}m)
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2">
                  {underlayNotice && !calPt2 && (
                    <span className="text-[10.5px] text-[#1B6B40] font-medium hidden xl:inline">
                      {underlayNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUnderlay(null);
                      setCalPt1(null);
                      setCalPt2(null);
                      if (tool === 'calibrate_underlay') setTool('select');
                    }}
                    className="p-1 rounded text-[#B42318] hover:bg-[#B42318]/10 cursor-pointer"
                    title="Ukloni podlogu tlocrta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* DRAFTING CANVAS + PROPERTY INSPECTOR */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Swiss Architectural Paper Drafting Canvas */}
          <div className="lg:col-span-8 flex items-center justify-center p-5 bg-[#F4F2EC] overflow-auto">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              className={`w-full max-w-[610px] h-auto select-none touch-none ${
                tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
              }`}
              onClick={handleSvgClick}
              onPointerMove={handlePointerMoveSvg}
              onPointerUp={handlePointerUpSvg}
              onPointerLeave={handlePointerUpSvg}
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
              {underlay && (() => {
                const imgW = bW * underlay.scaleFactor;
                const imgH = bL * underlay.scaleFactor;
                const cx = pad + bW / 2 + underlay.offsetXNorm * bW;
                const cy = pad + bL / 2 + underlay.offsetYNorm * bL;
                return (
                  <g
                    opacity={underlay.opacity}
                    transform={`rotate(${underlay.rotationDeg} ${cx} ${cy})`}
                    pointerEvents="none"
                  >
                    <image
                      href={underlay.dataUrl}
                      x={cx - imgW / 2}
                      y={cy - imgH / 2}
                      width={imgW}
                      height={imgH}
                      preserveAspectRatio="xMidYMid meet"
                    />
                  </g>
                );
              })()}
              <rect x={pad} y={pad} width={bW} height={bL} fill="url(#swissGrid)" />

              {/* 2-Point Underlay Scale Calibration Line */}
              {calPt1 && (
                <g pointerEvents="none">
                  <circle
                    cx={pad + (calPt1.x / W) * bW}
                    cy={pad + (calPt1.y / L) * bL}
                    r={5}
                    fill="#D4522E"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  {calPt2 && (
                    <>
                      <line
                        x1={pad + (calPt1.x / W) * bW}
                        y1={pad + (calPt1.y / L) * bL}
                        x2={pad + (calPt2.x / W) * bW}
                        y2={pad + (calPt2.y / L) * bL}
                        stroke="#D4522E"
                        strokeWidth="2.4"
                        strokeDasharray="5 3"
                      />
                      <circle
                        cx={pad + (calPt2.x / W) * bW}
                        cy={pad + (calPt2.y / L) * bL}
                        r={5}
                        fill="#D4522E"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    </>
                  )}
                </g>
              )}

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

              {/* Interactive Draggable Architectural Room Zones & Auto-Calculated m² */}
              {visibleRooms.map((rm) => {
                const box = computeRoomEnclosingBox(
                  rm,
                  config.floorplan.internalWalls,
                  W,
                  L,
                  wallThickM,
                );
                const kind = inferRoomKind(rm);
                const meta = ROOM_KIND_META[kind];
                const rx = pad + rm.x * bW;
                const ry = pad + rm.y * bL;
                const zx = pad + box.minX * bW + 3;
                const zy = pad + box.minY * bL + 3;
                const zw = Math.max(24, (box.maxX - box.minX) * bW - 6);
                const zh = Math.max(24, (box.maxY - box.minY) * bL - 6);
                const isSel = rm.id === selectedRoomId;
                return (
                  <g
                    key={rm.id}
                    className={tool === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
                    onPointerDown={(ev) => {
                      if (tool !== 'select') return;
                      ev.stopPropagation();
                      dragRef.current = { type: 'room', id: rm.id };
                      setIsDragging(true);
                      setSelectedRoomId(rm.id);
                      setSelectedWallId(null);
                      setSelectedOpeningId(null);
                    }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedRoomId(rm.id);
                      setSelectedWallId(null);
                      setSelectedOpeningId(null);
                    }}
                  >
                    <rect
                      x={zx}
                      y={zy}
                      width={zw}
                      height={zh}
                      rx={3}
                      fill={meta.fillHex}
                      stroke={isSel ? meta.strokeHex : 'transparent'}
                      strokeWidth={isSel ? 1.5 : 0}
                      strokeDasharray={isSel ? '4 2' : undefined}
                    />
                    <rect
                      x={rx - 52}
                      y={ry - 16}
                      width={104}
                      height={31}
                      rx={4}
                      fill="#FCFBF8"
                      fillOpacity={0.92}
                      stroke={isSel ? meta.strokeHex : 'rgba(20,20,19,0.16)'}
                      strokeWidth={isSel ? 1.6 : 0.9}
                    />
                    <text
                      x={rx}
                      y={ry - 3}
                      textAnchor="middle"
                      fill={isSel ? meta.strokeHex : '#141413'}
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="Inter, sans-serif"
                    >
                      {rm.name.length > 16 ? `${rm.name.slice(0, 15)}…` : rm.name.toUpperCase()}
                    </text>
                    <text
                      x={rx}
                      y={ry + 9}
                      textAnchor="middle"
                      fill="#53524D"
                      fontSize="8.8"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {rm.areaM2.toFixed(1)} m²
                    </text>
                  </g>
                );
              })}

              {/* Interactive Draggable Internal Partition & Load-Bearing Walls */}
              {visibleWalls.map((iw) => {
                const x1 = pad + iw.x1 * bW;
                const y1 = pad + iw.y1 * bL;
                const x2 = pad + iw.x2 * bW;
                const y2 = pad + iw.y2 * bL;
                const isSel = iw.id === selectedWallId;
                const isVertical = Math.abs(iw.y2 - iw.y1) >= Math.abs(iw.x2 - iw.x1);
                const wallLenM = Math.hypot((iw.x2 - iw.x1) * W, (iw.y2 - iw.y1) * L);
                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2;
                return (
                  <g key={iw.id}>
                    {/* Generous transparent hit area for effortless Drag & Drop sliding */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={18}
                      className={
                        tool === 'select'
                          ? isVertical
                            ? 'cursor-ew-resize'
                            : 'cursor-ns-resize'
                          : 'cursor-pointer'
                      }
                      onPointerDown={(ev) => {
                        if (tool !== 'select' || !svgRef.current) return;
                        ev.stopPropagation();
                        const pt = toNorm(ev.clientX, ev.clientY, svgRef.current);
                        dragRef.current = {
                          type: 'wall_body',
                          id: iw.id,
                          startNormX: pt.x,
                          startNormY: pt.y,
                          orig: { ...iw },
                        };
                        setIsDragging(true);
                        setSelectedWallId(iw.id);
                        setSelectedRoomId(null);
                        setSelectedOpeningId(null);
                      }}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setSelectedWallId(iw.id);
                        setSelectedRoomId(null);
                        setSelectedOpeningId(null);
                      }}
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      pointerEvents="none"
                      stroke={isSel ? '#0284c7' : iw.loadBearing ? '#B8502A' : '#53524D'}
                      strokeWidth={iw.loadBearing ? 7 : isSel ? 4.5 : 3.5}
                      strokeDasharray={iw.loadBearing ? undefined : '6 3'}
                    />
                    {/* Subtle doorway gap indicator in 2D */}
                    {iw.hasDoor !== false && wallLenM >= 2.0 && (
                      <circle
                        cx={midX}
                        cy={midY}
                        r={4.5}
                        fill="#FCFBF8"
                        stroke={isSel ? '#0284c7' : '#B8502A'}
                        strokeWidth={1.3}
                        pointerEvents="none"
                      />
                    )}
                    {/* Live length badge + draggable endpoint handles when selected */}
                    {isSel && (
                      <>
                        <rect
                          x={midX - 20}
                          y={midY - 18}
                          width={40}
                          height={14}
                          rx={3}
                          fill="#141413"
                          pointerEvents="none"
                        />
                        <text
                          x={midX}
                          y={midY - 8}
                          textAnchor="middle"
                          fill="#FCFBF8"
                          fontSize="8.5"
                          fontFamily="JetBrains Mono, monospace"
                          pointerEvents="none"
                        >
                          {wallLenM.toFixed(1)}m
                        </text>
                        {(['p1', 'p2'] as const).map((endKey) => {
                          const hx = endKey === 'p1' ? x1 : x2;
                          const hy = endKey === 'p1' ? y1 : y2;
                          return (
                            <circle
                              key={endKey}
                              cx={hx}
                              cy={hy}
                              r={6.5}
                              fill="#FCFBF8"
                              stroke="#0284c7"
                              strokeWidth={2}
                              className="cursor-move"
                              onPointerDown={(ev) => {
                                ev.stopPropagation();
                                dragRef.current = { type: 'wall_end', id: iw.id, end: endKey };
                                setIsDragging(true);
                              }}
                            />
                          );
                        })}
                      </>
                    )}
                    <title>
                      {iw.loadBearing ? 'Nosivi zid' : 'Pregradni zid'} ({wallLenM.toFixed(1)} m) — povuci za pomicanje!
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
            {selectedWall ? (
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#0284c7] mb-2.5">
                  Odabrani unutarnji zid (povuci na tlocrtu za pomak)
                </div>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[#141413]/10">
                    <span className="font-semibold text-[#141413]">
                      {selectedWall.loadBearing ? 'Nosivi zid' : 'Pregradni zid'} ·{' '}
                      {Math.hypot(
                        (selectedWall.x2 - selectedWall.x1) * W,
                        (selectedWall.y2 - selectedWall.y1) * L,
                      ).toFixed(2)}{' '}
                      m
                    </span>
                    <button
                      onClick={() => deleteInternalWall(selectedWall.id)}
                      className="text-[#B42318] hover:underline flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Ukloni zid
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Tip zida
                      </span>
                      <select
                        value={selectedWall.loadBearing ? 'bearing' : 'partition'}
                        onChange={(e) =>
                          updateInternalWall(selectedWall.id, {
                            loadBearing: e.target.value === 'bearing',
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                      >
                        <option value="partition">Pregradni zid (12.5 cm)</option>
                        <option value="bearing">Nosivi zid ({masonry.thicknessMm} mm)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Etaže
                      </span>
                      <select
                        value={selectedWall.floor ?? 'all'}
                        onChange={(e) =>
                          updateInternalWall(selectedWall.id, {
                            floor: e.target.value as 'all' | 'ground' | 'upper',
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

                  <label className="flex items-center gap-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={selectedWall.hasDoor !== false}
                      onChange={(e) =>
                        updateInternalWall(selectedWall.id, { hasDoor: e.target.checked })
                      }
                      className="accent-[#B8502A]"
                    />
                    <span>Ureži 3D otvor za sobna vrata (90×205 cm)</span>
                  </label>
                </div>
              </div>
            ) : selectedRoom ? (
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#B8502A] mb-2.5">
                  Uredi prostoriju &amp; 3D namještaj (ukupno {totalLabeledAreaM2} m²)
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
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Tip (3D namještaj)
                      </span>
                      <select
                        value={inferRoomKind(selectedRoom)}
                        onChange={(e) => {
                          const k = e.target.value as RoomKind;
                          updateRoom(selectedRoom.id, {
                            kind: k,
                            name: ROOM_KIND_META[k].labelHr,
                          });
                        }}
                        className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                      >
                        {Object.values(ROOM_KIND_META).map((rm) => (
                          <option key={rm.kind} value={rm.kind}>
                            {rm.labelHr}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.07em] text-[#87857E]">
                        Etaža
                      </span>
                      <select
                        value={selectedRoom.floor ?? 'all'}
                        onChange={(e) =>
                          updateRoom(selectedRoom.id, {
                            floor: e.target.value as 'all' | 'ground' | 'upper',
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[#141413]"
                      >
                        <option value="ground">Prizemlje</option>
                        <option value="upper">Katovi</option>
                        <option value="all">Sve etaže</option>
                      </select>
                    </label>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 text-[10.5px] text-[#53524D]">
                    3D Maketa namještaj:{' '}
                    <strong className="text-[#141413]">
                      {ROOM_KIND_META[inferRoomKind(selectedRoom)].furnitureSummary}
                    </strong>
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
