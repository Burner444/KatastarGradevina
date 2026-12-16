import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Box,
  Compass,
  Crosshair,
  FileSpreadsheet,
  Filter,
  Layers,
  MapPin,
  Radar,
  Square,
  TrendingUp,
  Waves,
  X,
} from 'lucide-react';
import { DGU_BUILDINGS_WMS_URL, DGU_CADASTRE_WMS_URL } from '../engine/dguCadastre';
import {
  DEFAULT_LAND_SCANNER_FILTERS,
  exportLandScannerCsv,
  filterAndRankParcels,
  scanDguZoneForParcels,
  ZADAR_SCAN_HOT_ZONES,
  type LandScannerFilters,
  type LandScanProgress,
  type ScanBoundingBox,
  type ScannedParcelCandidate,
} from '../engine/landScanner';
import { ISPU_ZADAR_WMS_URL, resolveIspuMunicipality } from '../engine/ppuZadar';
import type { BuildingConfig, PpuZoneCode, ZadarZoneId } from '../types/building';

interface LandScannerModalProps {
  onLoadParcelTo3D: (cfg: BuildingConfig, zone: ZadarZoneId, openAdvisor?: boolean) => void;
  onClose: () => void;
}

function fmtCompact(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)} M€`;
  if (abs >= 1000) return `${sign}${Math.round(abs / 1000)} k€`;
  return `${sign}${Math.round(abs)} €`;
}

export const LandScannerModal: React.FC<LandScannerModalProps> = ({
  onLoadParcelTo3D,
  onClose,
}) => {
  const [activeHotZoneId, setActiveHotZoneId] = useState<string>(ZADAR_SCAN_HOT_ZONES[0].id);
  const [scanBounds, setScanBounds] = useState<ScanBoundingBox>(ZADAR_SCAN_HOT_ZONES[0].bounds);
  const [gridSize, setGridSize] = useState<3 | 4 | 5>(4);
  const [showIspuLayer, setShowIspuLayer] = useState<boolean>(false);
  const [drawMode, setDrawMode] = useState<boolean>(false);
  const [drawCornerA, setDrawCornerA] = useState<[number, number] | null>(null);

  const [filters, setFilters] = useState<LandScannerFilters>(DEFAULT_LAND_SCANNER_FILTERS);
  const [rawCandidates, setRawCandidates] = useState<ScannedParcelCandidate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [progress, setProgress] = useState<LandScanProgress | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const ispuLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const boundsRectRef = useRef<L.Rectangle | null>(null);
  const parcelsLayerRef = useRef<L.LayerGroup | null>(null);
  const drawModeRef = useRef(false);
  const drawCornerARef = useRef<[number, number] | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  drawModeRef.current = drawMode;
  drawCornerARef.current = drawCornerA;

  const ranked = useMemo(
    () => filterAndRankParcels(rawCandidates, filters),
    [rawCandidates, filters],
  );
  const matchingCount = useMemo(() => ranked.filter((c) => c.matchesFilters).length, [ranked]);

  const activeHotZone = useMemo(
    () => ZADAR_SCAN_HOT_ZONES.find((z) => z.id === activeHotZoneId) ?? ZADAR_SCAN_HOT_ZONES[0],
    [activeHotZoneId],
  );

  // Initialize Leaflet Map with Esri Satellite + Official DGU Katastar RH WMS + BU.Building
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: ZADAR_SCAN_HOT_ZONES[0].center,
      zoom: 16,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Esri Satellite' },
    ).addTo(map);

    // Official DGU Cadastral Parcels Overlay
    L.tileLayer
      .wms(DGU_CADASTRE_WMS_URL, {
        layers: 'CP.CadastralParcel',
        format: 'image/png',
        transparent: true,
        opacity: 0.9,
        maxZoom: 20,
      })
      .addTo(map);

    // Official DGU Existing Buildings Overlay (instant visual check of vacant lots!)
    L.tileLayer
      .wms(DGU_BUILDINGS_WMS_URL, {
        layers: 'BU.Building',
        format: 'image/png',
        transparent: true,
        opacity: 0.65,
        maxZoom: 20,
      })
      .addTo(map);

    parcelsLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!drawModeRef.current) return;
      const pt: [number, number] = [e.latlng.lat, e.latlng.lng];
      if (!drawCornerARef.current) {
        setDrawCornerA(pt);
      } else {
        const [lat1, lng1] = drawCornerARef.current;
        const [lat2, lng2] = pt;
        setScanBounds({
          south: Math.min(lat1, lat2),
          west: Math.min(lng1, lng2),
          north: Math.max(lat1, lat2),
          east: Math.max(lng1, lng2),
        });
        setDrawCornerA(null);
        setDrawMode(false);
      }
    });

    window.setTimeout(() => map.invalidateSize(), 180);

    return () => {
      abortRef.current?.abort();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Toggle optional ISPU PPU/GUP Zadar spatial plan WMS overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (ispuLayerRef.current) {
      map.removeLayer(ispuLayerRef.current);
      ispuLayerRef.current = null;
    }
    if (showIspuLayer) {
      const cLat = (scanBounds.south + scanBounds.north) / 2;
      const cLng = (scanBounds.west + scanBounds.east) / 2;
      const muni = resolveIspuMunicipality(cLat, cLng);
      ispuLayerRef.current = L.tileLayer
        .wms(ISPU_ZADAR_WMS_URL, {
          layers: muni.wmsLayerName,
          format: 'image/png',
          transparent: true,
          opacity: 0.45,
          maxZoom: 20,
        })
        .addTo(map);
    }
  }, [showIspuLayer, scanBounds]);

  // Draw active scan bounding rectangle on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (boundsRectRef.current) {
      map.removeLayer(boundsRectRef.current);
      boundsRectRef.current = null;
    }
    const rect = L.rectangle(
      [
        [scanBounds.south, scanBounds.west],
        [scanBounds.north, scanBounds.east],
      ],
      {
        color: '#D4522E',
        weight: 2,
        dashArray: '6 5',
        fillColor: '#D4522E',
        fillOpacity: 0.08,
      },
    ).addTo(map);
    boundsRectRef.current = rect;
  }, [scanBounds]);

  // Render scanned parcel polygons + #1/#2/#3 badges on the live map
  useEffect(() => {
    const grp = parcelsLayerRef.current;
    if (!grp) return;
    grp.clearLayers();

    let matchRank = 0;
    for (const c of ranked) {
      if (c.matchesFilters) matchRank += 1;
      const isSelected = c.id === selectedId;
      const color = c.matchesFilters
        ? matchRank <= 3
          ? '#10B981'
          : '#38BDF8'
        : c.isVacant
          ? '#F59E0B'
          : '#94A3B8';

      const poly = L.polygon(c.polygonLatLng, {
        color: isSelected ? '#FFFFFF' : color,
        weight: isSelected ? 3.5 : c.matchesFilters ? 2.4 : 1.2,
        fillColor: color,
        fillOpacity: isSelected ? 0.52 : c.matchesFilters ? 0.36 : 0.14,
      });

      poly.on('click', () => setSelectedId(c.id));
      poly.bindTooltip(
        `<strong>k.č. ${c.parcelNumber}</strong> (${c.areaM2} m² · ${c.ppuZoning.zoneCode})<br/>` +
          `${c.isVacant ? 'Neizgrađena' : `Izgrađena (${c.existingBuildingsCount})`} · ` +
          `Dobit: <strong>${fmtCompact(c.estimatedNetProfitEur)}</strong> (${c.estimatedRoiPct}% ROI)`,
        { sticky: true },
      );
      poly.addTo(grp);

      if (c.matchesFilters && matchRank <= 8) {
        const badge = L.divIcon({
          className: 'scanner-rank-badge',
          html: `<div style="background:${matchRank <= 3 ? '#D4522E' : '#141413'};color:#fff;font-family:monospace;font-size:10px;font-weight:700;padding:2px 5px;border-radius:4px;border:1.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.45);white-space:nowrap;">#${matchRank} · ${c.estimatedRoiPct.toFixed(0)}%</div>`,
          iconSize: [54, 20],
          iconAnchor: [27, 10],
        });
        const m = L.marker([c.lat, c.lng], { icon: badge });
        m.on('click', () => setSelectedId(c.id));
        m.addTo(grp);
      }
    }
  }, [ranked, selectedId]);

  const handleSelectHotZone = (zoneId: string) => {
    const z = ZADAR_SCAN_HOT_ZONES.find((hz) => hz.id === zoneId);
    if (!z) return;
    setActiveHotZoneId(z.id);
    setScanBounds(z.bounds);
    setDrawMode(false);
    setDrawCornerA(null);
    mapRef.current?.fitBounds(
      [
        [z.bounds.south, z.bounds.west],
        [z.bounds.north, z.bounds.east],
      ],
      { padding: [36, 36] },
    );
  };

  const handleUseViewportBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    // Inset slightly so scan rectangle is clearly visible inside map viewport
    const latPad = (b.getNorth() - b.getSouth()) * 0.12;
    const lngPad = (b.getEast() - b.getWest()) * 0.12;
    setScanBounds({
      south: b.getSouth() + latPad,
      west: b.getWest() + lngPad,
      north: b.getNorth() - latPad,
      east: b.getEast() - lngPad,
    });
  };

  const handleRunScan = async () => {
    if (isScanning) {
      abortRef.current?.abort();
      return;
    }
    setScanError(null);
    setIsScanning(true);
    setProgress({
      completedProbes: 0,
      totalProbes: gridSize * gridSize,
      uniqueParcelsFound: 0,
      vacantBuildableFound: 0,
      statusLabel: 'Spajam se na službeni DGU Katastar RH...',
    });

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const found = await scanDguZoneForParcels(
        scanBounds,
        filters,
        gridSize,
        (p) => setProgress(p),
        ctrl.signal,
      );
      setRawCandidates(found);
      if (found.length === 0) {
        setScanError(
          'U označenoj zoni DGU servis nije vratio čestice (zumiraj bliže građevinskom području ili provjeri internetsku vezu).',
        );
      } else {
        setSelectedId(found[0].id);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Skeniranje DGU katastra nije uspjelo.');
    } finally {
      setIsScanning(false);
      abortRef.current = null;
    }
  };

  const toggleAllowedZone = (zc: PpuZoneCode) => {
    setFilters((prev) => {
      const exists = prev.allowedZones.includes(zc);
      const next = exists
        ? prev.allowedZones.filter((x) => x !== zc)
        : [...prev.allowedZones, zc];
      return { ...prev, allowedZones: next.length > 0 ? next : [zc] };
    });
  };

  const scanPct =
    progress && progress.totalProbes > 0
      ? Math.round((progress.completedProbes / progress.totalProbes) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#07080B]/70 backdrop-blur-[3px] flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-[1380px] h-[94vh] max-h-[920px] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-[0_32px_90px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Radar className="w-4 h-4 text-[#D4522E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold tracking-[-0.015em] truncate">
                Zadar / HR Land Scanner — Automatski lovac na najisplativije parcele
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Skenira stvarni DGU Katastar RH + ISPU PPU/GUP zone + DEM nagib i rangira neizgrađene čestice po Neto dobiti i ROI-u
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {ranked.length > 0 && (
              <button
                type="button"
                onClick={() => exportLandScannerCsv(ranked, activeHotZone.name)}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/40 bg-[#FCFBF8] text-xs font-medium transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B6B40]" />
                CSV ({ranked.length})
              </button>
            )}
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

        {/* BODY SPLIT: LEFT MAP / RIGHT FILTERS & LEADERBOARD */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT: LIVE DGU KATASTAR MAP & ZONE SELECTOR */}
          <div className="lg:w-[56%] min-h-[300px] flex flex-col border-b lg:border-b-0 lg:border-r border-[#141413]/12 relative">
            {/* Hot-Zone Presets Strip */}
            <div className="px-3 py-2 bg-[#F6F5F1] border-b border-[#141413]/10 flex items-center gap-1.5 overflow-x-auto text-[11px]">
              <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#7A7972] shrink-0 mr-1">
                Hot-zone:
              </span>
              {ZADAR_SCAN_HOT_ZONES.map((hz) => (
                <button
                  key={hz.id}
                  type="button"
                  onClick={() => handleSelectHotZone(hz.id)}
                  className={`px-2.5 py-1 rounded-[4px] border whitespace-nowrap transition cursor-pointer ${
                    activeHotZoneId === hz.id
                      ? 'bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                      : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15 hover:border-[#D4522E]'
                  }`}
                >
                  {hz.name}
                </button>
              ))}
            </div>

            {/* Map Controls Overlay Bar */}
            <div className="px-3 py-2 bg-[#FAF9F6] border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDrawMode((v) => !v);
                    setDrawCornerA(null);
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-[4px] border font-medium transition cursor-pointer ${
                    drawMode
                      ? 'bg-[#D4522E] text-white border-[#D4522E]'
                      : 'bg-[#FCFBF8] text-[#141413] border-[#141413]/15 hover:border-[#D4522E]'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {drawMode
                    ? drawCornerA
                      ? 'Klikni 2. kut pravokutnika...'
                      : 'Klikni 1. kut zone na karti...'
                    : 'Označi zonu (2 klika)'}
                </button>

                <button
                  type="button"
                  onClick={handleUseViewportBounds}
                  className="px-2.5 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] hover:border-[#141413]/40 text-[#53524D] transition cursor-pointer"
                  title="Postavi pravokutnik skeniranja na trenutno vidljivi dio karte"
                >
                  Trenutni kadar
                </button>

                <button
                  type="button"
                  onClick={() => setShowIspuLayer((v) => !v)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-[4px] border transition cursor-pointer ${
                    showIspuLayer
                      ? 'bg-emerald-600/15 border-emerald-600/40 text-emerald-700 font-medium'
                      : 'bg-[#FCFBF8] border-[#141413]/15 text-[#53524D]'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  ISPU GUP
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={gridSize}
                  onChange={(e) => setGridSize(Number(e.target.value) as 3 | 4 | 5)}
                  className="px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[10.5px]"
                  title="Broj katastarskih sondi unutar označene zone"
                >
                  <option value={3}>Brzi sken (9 sondi)</option>
                  <option value={4}>Standardni (16 sondi)</option>
                  <option value={5}>Duboki sken (25 sondi)</option>
                </select>

                <button
                  type="button"
                  onClick={() => void handleRunScan()}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] font-display text-xs font-bold transition cursor-pointer shadow-sm ${
                    isScanning
                      ? 'bg-[#C83E2B] text-white'
                      : 'bg-[#D4522E] hover:bg-[#B8421E] text-white'
                  }`}
                >
                  {isScanning ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      Zaustavi ({scanPct}%)
                    </>
                  ) : (
                    <>
                      <Radar className="w-3.5 h-3.5" />
                      Skeniraj zonu
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Leaflet Map */}
            <div className="flex-1 relative min-h-[240px]">
              <div ref={mapContainerRef} className="w-full h-full z-0" />

              {/* Scanning Progress HUD */}
              {isScanning && progress && (
                <div className="absolute bottom-3 left-3 right-3 z-[400] max-w-md mx-auto rounded-[6px] bg-[#0E1015]/92 backdrop-blur-md border border-[#D4522E]/45 px-4 py-3 text-white shadow-2xl space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#D4522E] animate-ping" />
                      {progress.statusLabel}
                    </span>
                    <span className="font-bold text-[#D4522E]">{scanPct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-[#D4522E] transition-all duration-150"
                      style={{ width: `${Math.max(6, scanPct)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Map Legend */}
              <div className="absolute bottom-3 left-3 z-[390] px-2.5 py-1.5 rounded-[4px] bg-[#0E1015]/82 text-white text-[10px] font-mono flex items-center gap-3 pointer-events-none">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Top prilike
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400" /> Neizgrađena (van filtera)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-400" /> Izgrađena
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT: FILTERS + RANKED OPPORTUNITY LEADERBOARD */}
          <div className="lg:w-[44%] flex flex-col min-h-0 overflow-hidden bg-[#FAF9F6]">
            {/* Filter Panel */}
            <div className="p-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Filter className="w-3 h-3 text-[#D4522E]" />
                  Kriteriji lovca na parcele
                </span>
                <select
                  value={filters.sortBy}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      sortBy: e.target.value as LandScannerFilters['sortBy'],
                    }))
                  }
                  className="px-2 py-0.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] text-[10.5px] font-mono"
                >
                  <option value="netProfit">Rangiraj: Najveća dobit (€)</option>
                  <option value="roi">Rangiraj: Najviši ROI (%)</option>
                  <option value="score">Rangiraj: Scanner Score</option>
                  <option value="seaDistance">Rangiraj: Najbliže moru</option>
                </select>
              </div>

              {/* Area & Slope Inputs */}
              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-[9.5px] text-[#7A7972]">Min. m²</span>
                  <input
                    type="number"
                    step={50}
                    min={200}
                    max={3000}
                    value={filters.minAreaM2}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, minAreaM2: Math.max(100, Number(e.target.value) || 0) }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[11px]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9.5px] text-[#7A7972]">Max. m²</span>
                  <input
                    type="number"
                    step={100}
                    min={400}
                    max={10000}
                    value={filters.maxAreaM2}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, maxAreaM2: Math.max(400, Number(e.target.value) || 1500) }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[11px]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9.5px] text-[#7A7972]">Max. nagib (°)</span>
                  <input
                    type="number"
                    step={1}
                    min={2}
                    max={25}
                    value={filters.maxSlopeDeg}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, maxSlopeDeg: Math.max(1, Number(e.target.value) || 8) }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[11px]"
                  />
                </label>
              </div>

              {/* Zone Pills + Boolean Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  <span className="text-[#7A7972] mr-0.5">Zone:</span>
                  {(['S', 'M1', 'M2', 'T1'] as PpuZoneCode[]).map((zc) => {
                    const active = filters.allowedZones.includes(zc);
                    return (
                      <button
                        key={zc}
                        type="button"
                        onClick={() => toggleAllowedZone(zc)}
                        className={`px-2 py-0.5 rounded-[3px] border cursor-pointer transition ${
                          active
                            ? 'bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                            : 'bg-[#FCFBF8] text-[#7A7972] border-[#141413]/15'
                        }`}
                      >
                        {zc}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#53524D]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.onlyVacant}
                    onChange={(e) => setFilters((f) => ({ ...f, onlyVacant: e.target.checked }))}
                    className="accent-[#D4522E]"
                  />
                  <span>Samo neizgrađene (0 DGU)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.onlySeaView}
                    onChange={(e) => setFilters((f) => ({ ...f, onlySeaView: e.target.checked }))}
                    className="accent-[#D4522E]"
                  />
                  <span>Pogled na more</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.excludeZopUnder100m}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, excludeZopUnder100m: e.target.checked }))
                    }
                    className="accent-[#D4522E]"
                  />
                  <span>Izvan ZOP (&gt; 100 m)</span>
                </label>
              </div>
            </div>

            {/* Results Header */}
            <div className="px-4 py-2 border-b border-[#141413]/10 bg-[#FAF9F6] flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#141413] flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[#D4522E]" />
                Rang lista prilika ({matchingCount} top / {ranked.length} skeniranih)
              </span>
              {rawCandidates.length > 0 && (
                <span className="font-mono text-[10px] text-[#7A7972]">
                  Klikni česticu za let na karti
                </span>
              )}
            </div>

            {/* Scrollable Leaderboard */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {scanError && (
                <div className="p-3 rounded-[5px] bg-[#C83E2B]/10 border border-[#C83E2B]/35 text-[#C83E2B] text-xs">
                  {scanError}
                </div>
              )}

              {ranked.length === 0 && !isScanning && (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-[#D4522E]/12 text-[#D4522E] flex items-center justify-center">
                    <Radar className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-[#141413]">
                    Spreman za skeniranje zone: {activeHotZone.name}
                  </h3>
                  <p className="text-xs text-[#53524D] max-w-xs leading-relaxed">
                    Klikni <strong>„Skeniraj zonu”</strong> iznad karte ili označi vlastiti pravokutnik bilo gdje u Zadarskoj županiji — sustav će uživo povući stvarne katastarske čestice iz DGU-a i rangirati najisplativije!
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleRunScan()}
                    className="px-4 py-2 rounded-[5px] bg-[#D4522E] hover:bg-[#B8421E] text-white font-display text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Radar className="w-3.5 h-3.5" />
                    Pokreni DGU Sken ({gridSize * gridSize} sondi)
                  </button>
                </div>
              )}

              {ranked.map((c, idx) => {
                const isSelected = c.id === selectedId;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedId(c.id);
                      mapRef.current?.flyTo([c.lat, c.lng], 18, { duration: 0.5 });
                    }}
                    className={`p-3 rounded-[6px] border transition cursor-pointer ${
                      isSelected
                        ? 'border-[#D4522E] bg-[#D4522E]/[0.06] shadow-md'
                        : c.matchesFilters
                          ? 'border-[#1B6B40]/30 bg-[#FCFBF8] hover:border-[#D4522E]/60'
                          : 'border-[#141413]/10 bg-[#FCFBF8] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-[4px] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                            c.matchesFilters && idx < 3
                              ? 'bg-[#D4522E] text-white'
                              : c.matchesFilters
                                ? 'bg-[#1B6B40] text-white'
                                : 'bg-[#141413]/15 text-[#53524D]'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#141413] truncate flex items-center gap-1.5">
                            <span>k.č. {c.parcelNumber}</span>
                            <span className="font-normal text-[#7A7972]">· {c.cadastralMunicipality}</span>
                          </div>
                          <div className="text-[10.5px] text-[#53524D] flex flex-wrap items-center gap-x-2">
                            <strong className="font-mono text-[#141413]">{c.areaM2} m²</strong>
                            <span className="px-1 rounded bg-[#141413]/8 font-mono text-[9.5px]">
                              Zona {c.ppuZoning.zoneCode}
                            </span>
                            <span className={c.isVacant ? 'text-[#1B6B40] font-medium' : 'text-[#C83E2B]'}>
                              {c.isVacant ? 'Neizgrađena' : `Izgrađena (${c.existingBuildingsCount})`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-display text-sm font-bold tabular-nums ${
                            c.estimatedNetProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#C83E2B]'
                          }`}
                        >
                          {c.estimatedNetProfitEur >= 0 ? '+' : ''}
                          {fmtCompact(c.estimatedNetProfitEur)}
                        </div>
                        <div className="font-mono text-[10px] text-[#53524D]">
                          <strong>{c.estimatedRoiPct.toFixed(1)}% ROI</strong> · {c.scannerScore}/100
                        </div>
                      </div>
                    </div>

                    {/* Quick Technical Telemetry Row */}
                    <div className="mt-2 pt-2 border-t border-[#141413]/8 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#53524D]">
                      <span>{c.recommendedTypology} ({c.saleableNkpM2} m² NKP)</span>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-0.5">
                          <Waves className="w-3 h-3 text-sky-500" />
                          {c.distanceToSeaKm < 1
                            ? `${Math.round(c.distanceToSeaKm * 1000)} m`
                            : `${c.distanceToSeaKm} km`}
                          {c.hasSeaView ? ' (Pogled)' : ''}
                        </span>
                        <span>Nagib {c.slopeDeg}°</span>
                      </div>
                    </div>

                    {!c.matchesFilters && c.filterFailReasons.length > 0 && (
                      <div className="mt-1.5 text-[10px] text-[#C83E2B] font-mono">
                        Izvan filtera: {c.filterFailReasons.join(' · ')}
                      </div>
                    )}

                    {/* 1-Click Actions */}
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onLoadParcelTo3D(c.recommendedConfig, c.zadarZone, false);
                        }}
                        className="flex-1 py-1.5 px-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[10.5px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <Box className="w-3 h-3 text-[#D4522E]" />
                        Učitaj u 3D
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onLoadParcelTo3D(c.recommendedConfig, c.zadarZone, true);
                        }}
                        className="flex-1 py-1.5 px-2 rounded-[4px] border border-[#D4522E]/45 bg-[#D4522E]/10 hover:bg-[#D4522E] hover:text-white text-[#D4522E] text-[10.5px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <Compass className="w-3 h-3" />
                        Elaborat čestice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 border-t border-[#141413]/10 bg-[#F6F5F1] flex items-center justify-between text-[10.5px] text-[#7A7972]">
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#D4522E]" />
                Službeni DGU Katastar RH (bez izmišljenih čestica)
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 rounded-[4px] bg-[#141413] text-[#F6F5F1] text-[11px] font-medium cursor-pointer"
              >
                Zatvori
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
