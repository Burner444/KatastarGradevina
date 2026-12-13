import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  Home,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Route,
  Scissors,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  DGU_CADASTRE_WMS_URL,
  fetchDguParcelAtPoint,
} from '../engine/dguCadastre';
import {
  computeParcelSubdivisionReport,
  downloadSubdivisionGeoJson,
  localMToLatLng,
  ZADAR_SUBDIVISION_PRESETS,
  type SourceParcelPiece,
  type StrategyFinancialSummary,
  type SubdivisionConfig,
  type SubdivisionDirection,
  type SubdivisionRoadPlacement,
} from '../engine/parcelSubdivision';
import type { BuildingConfig, ZadarZoneId } from '../types/building';

interface ParcelSubdivisionModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  onApplyStrategyTo3D: (nextConfig: BuildingConfig, zone: ZadarZoneId) => void;
  onClose: () => void;
}

type MapClickTool = 'import_replace' | 'import_merge' | 'draw_cut_line';

function buildInitialParcels(config: BuildingConfig): SourceParcelPiece[] {
  const site = config.siteLocation;
  if (site && site.parcelPolygonWorldM && site.parcelPolygonWorldM.length >= 3) {
    const polyLatLng = site.parcelPolygonWorldM.map(([x, z]) =>
      localMToLatLng(x, z, site.lat, site.lng),
    );
    const estArea = Math.round(site.parcelWidthM * site.parcelDepthM);
    if (estArea >= 700) {
      return [
        {
          id: 'active-site-parcel',
          parcelNumber: site.parcelNumber || 'Aktivna',
          cadastralMunicipality: site.cadastralMunicipality || 'k.o. Zadar',
          areaM2: estArea,
          centroidLat: site.lat,
          centroidLng: site.lng,
          polygonLatLng: polyLatLng,
        },
      ];
    }
  }
  return structuredClone(ZADAR_SUBDIVISION_PRESETS[0].parcels);
}

const fmtEur = (n: number) => `${Math.round(n).toLocaleString('hr-HR')} €`;

export const ParcelSubdivisionModal: React.FC<ParcelSubdivisionModalProps> = ({
  config,
  zadarZone,
  onApplyStrategyTo3D,
  onClose,
}) => {
  const [sourceParcels, setSourceParcels] = useState<SourceParcelPiece[]>(() =>
    buildInitialParcels(config),
  );
  const [activeZone, setActiveZone] = useState<ZadarZoneId>(
    config.siteLocation?.detectedZadarZone ?? zadarZone,
  );
  const [subCfg, setSubCfg] = useState<SubdivisionConfig>(() => {
    const p0 = ZADAR_SUBDIVISION_PRESETS[0];
    return {
      lotCount: 3,
      roadWidthM: 4.5,
      roadPlacement: 'west',
      direction: 'along_depth',
      landPriceEurM2: p0.landPriceEurM2,
      villaSalePriceEurM2: p0.villaSalePriceEurM2,
      apartmentSalePriceEurM2: p0.apartmentSalePriceEurM2,
    };
  });

  const [mapTool, setMapTool] = useState<MapClickTool>('import_merge');
  const mapToolRef = useRef<MapClickTool>('import_merge');
  mapToolRef.current = mapTool;

  const [cutStartPt, setCutStartPt] = useState<[number, number] | null>(null);
  const cutStartRef = useRef<[number, number] | null>(null);
  cutStartRef.current = cutStartPt;

  const [importingDgu, setImportingDgu] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string>(
    'Klikni na DGU kartu za spajanje susjedne čestice (Okrupnjavanje) ili odaberi ✂️ Liniju podjele.',
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);

  const patchCfg = (p: Partial<SubdivisionConfig>) =>
    setSubCfg((prev) => ({ ...prev, ...p }));

  const report = useMemo(
    () => computeParcelSubdivisionReport(sourceParcels, subCfg, config, activeZone),
    [sourceParcels, subCfg, config, activeZone],
  );

  // Handle interactive map clicks: DGU 1-click import (replace or merge) OR 2-point custom cut line!
  const handleMapClick = useCallback(async (lat: number, lng: number) => {
    const tool = mapToolRef.current;

    if (tool === 'draw_cut_line') {
      const start = cutStartRef.current;
      if (!start) {
        setCutStartPt([lat, lng]);
        setStatusNotice('Početna točka linije podjele postavljena — kliknite 2. točku s druge strane čestice!');
      } else {
        setSubCfg((prev) => ({
          ...prev,
          direction: 'custom_line',
          customCutLineLatLng: [start, [lat, lng]],
        }));
        setCutStartPt(null);
        setStatusNotice('Linija podjele je primijenjena — čestica je podijeljena točno po vašoj liniji!');
      }
      return;
    }

    setImportingDgu(true);
    setStatusNotice('Učitavam službenu česticu iz DGU Katastra RH...');
    try {
      const res = await fetchDguParcelAtPoint(lat, lng);
      if (!res.parcel) {
        setStatusNotice(res.error ?? 'Na kliknutoj točki nije pronađena DGU čestica — zumirajte bliže.');
        return;
      }
      const p = res.parcel;
      const piece: SourceParcelPiece = {
        id: `${p.maticniBrojKo}-${p.parcelNumber}-${Date.now()}`,
        parcelNumber: p.parcelNumber,
        cadastralMunicipality: p.cadastralMunicipality,
        areaM2: p.areaM2,
        polygonLatLng: p.polygonLatLng,
        centroidLat: p.centroidLat,
        centroidLng: p.centroidLng,
      };
      if (tool === 'import_replace') {
        setSourceParcels([piece]);
        setSubCfg((prev) => ({ ...prev, customCutLineLatLng: undefined }));
        setStatusNotice(`Učitana DGU čestica k.č. ${p.parcelNumber} (${p.cadastralMunicipality}, ${p.areaM2} m²).`);
      } else {
        setSourceParcels((prev) => {
          const exists = prev.some(
            (item) =>
              item.parcelNumber === piece.parcelNumber &&
              item.cadastralMunicipality === piece.cadastralMunicipality,
          );
          if (exists) {
            setStatusNotice(`Čestica k.č. ${p.parcelNumber} je već dodana u okrupnjavanje.`);
            return prev;
          }
          const next = [...prev.slice(-2), piece];
          const sumArea = next.reduce((s, x) => s + x.areaM2, 0);
          setStatusNotice(
            `Okrupnjeno ${next.length} čestice (${next.map((x) => `k.č. ${x.parcelNumber}`).join(' + ')}) = ${sumArea} m²!`,
          );
          return next;
        });
      }
    } finally {
      setImportingDgu(false);
    }
  }, []);

  // Initialize Leaflet map with Satellite + Official DGU Katastar RH WMS!
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [report.originLat, report.originLng],
      zoom: 18,
      maxZoom: 21,
      zoomControl: true,
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 21,
        maxNativeZoom: 19,
        attribution: 'Esri Satellite',
      },
    ).addTo(map);

    // Official Croatian DGU INSPIRE Cadastral Parcels WMS overlay
    L.tileLayer.wms(DGU_CADASTRE_WMS_URL, {
      layers: 'CP.CadastralParcel',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      maxZoom: 21,
      opacity: 0.9,
    }).addTo(map);

    const overlays = L.layerGroup().addTo(map);
    overlayLayerRef.current = overlays;
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      void handleMapClick(e.latlng.lat, e.latlng.lng);
    });

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 160);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-draw polygons (source parcels, unified boundary, reserved access road, subdivided lots, villas & custom cut line)
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    // 1. Unified / Merged outer parcel dashed border
    if (report.unifiedPolygonLatLng.length >= 3) {
      L.polygon(report.unifiedPolygonLatLng, {
        color: '#141413',
        weight: 2.5,
        dashArray: '6,5',
        fillOpacity: 0.04,
      }).addTo(group);
    }

    // 2. Original source parcel outlines when merging (shows the 2+ individual k.č. inside!)
    if (report.isMerged) {
      report.sourceParcels.forEach((sp) => {
        L.polygon(sp.polygonLatLng, {
          color: '#f59e0b',
          weight: 1.5,
          dashArray: '3,4',
          fillOpacity: 0,
        }).addTo(group);
      });
    }

    // 3. Reserved Access Road Corridor (3.5..5.5 m)
    if (report.roadPolygonLatLng.length >= 3) {
      const roadPoly = L.polygon(report.roadPolygonLatLng, {
        color: '#334155',
        weight: 2,
        fillColor: '#475569',
        fillOpacity: 0.58,
      }).addTo(group);
      const rBounds = roadPoly.getBounds();
      L.marker(rBounds.getCenter(), {
        interactive: false,
        icon: L.divIcon({
          className: 'subdiv-road-badge',
          html: `<div style="background:#1e293b;color:#f8fafc;padding:2px 6px;border-radius:3px;font-family:monospace;font-size:10px;font-weight:700;white-space:nowrap;border:1px solid rgba(255,255,255,.35);box-shadow:0 2px 6px rgba(0,0,0,.35);">PUT ${subCfg.roadWidthM.toFixed(1)} m (${report.roadAreaM2} m²)</div>`,
          iconSize: [110, 20],
          iconAnchor: [55, 10],
        }),
      }).addTo(group);
    }

    // 4. Each Subdivided Buildable Lot + Proposed Villa Footprint + Legal Badge
    report.lots.forEach((lot) => {
      L.polygon(lot.polygonLatLng, {
        color: lot.meetsMinParcelArea ? lot.colorHex : '#B42318',
        weight: 2.5,
        fillColor: lot.meetsMinParcelArea ? lot.colorHex : '#B42318',
        fillOpacity: 0.28,
      }).addTo(group);

      // Visual proposed villa footprint rectangle inside the lot
      const hw = lot.villaWidthM / 2;
      const hl = lot.villaLengthM / 2;
      const [cx, cz] = lot.centroidLocalM;
      const villaPoly: [number, number][] = [
        localMToLatLng(cx - hw, cz - hl, report.originLat, report.originLng),
        localMToLatLng(cx + hw, cz - hl, report.originLat, report.originLng),
        localMToLatLng(cx + hw, cz + hl, report.originLat, report.originLng),
        localMToLatLng(cx - hw, cz + hl, report.originLat, report.originLng),
      ];
      L.polygon(villaPoly, {
        color: '#ffffff',
        weight: 1.8,
        fillColor: '#141413',
        fillOpacity: 0.48,
      }).addTo(group);

      // Lot label badge
      const statusIcon = lot.meetsMinParcelArea ? '✓' : '✗';
      const badgeBg = lot.meetsMinParcelArea ? lot.colorHex : '#B42318';
      L.marker(lot.centroidLatLng, {
        interactive: false,
        icon: L.divIcon({
          className: 'subdiv-lot-badge',
          html: `<div style="background:${badgeBg};color:#fff;padding:2px 6px;border-radius:3px;font-family:monospace;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.5);">${lot.label} · ${lot.areaM2} m² ${statusIcon}</div>`,
          iconSize: [130, 20],
          iconAnchor: [65, 10],
        }),
      }).addTo(group);
    });

    // 5. User-drawn custom dividing line (if active)
    if (subCfg.direction === 'custom_line' && subCfg.customCutLineLatLng) {
      L.polyline(subCfg.customCutLineLatLng, {
        color: '#f97316',
        weight: 3.5,
        dashArray: '8,5',
      }).addTo(group);
    }

    // In-progress first point of custom cut line
    if (cutStartPt) {
      L.circleMarker(cutStartPt, {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#f97316',
        fillOpacity: 1,
      }).addTo(group);
    }
  }, [report, subCfg.roadWidthM, subCfg.direction, subCfg.customCutLineLatLng, cutStartPt]);

  // Fit map bounds cleanly whenever sourceParcels change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || report.unifiedPolygonLatLng.length < 3) return;
    const bounds = L.latLngBounds(report.unifiedPolygonLatLng);
    map.fitBounds(bounds.pad(0.45), { maxZoom: 19, animate: true });
  }, [sourceParcels, report.unifiedPolygonLatLng]);

  const handleLoadPreset = (presetId: string) => {
    const preset = ZADAR_SUBDIVISION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSourceParcels(structuredClone(preset.parcels));
    setActiveZone(preset.zadarZone);
    setSubCfg((prev) => ({
      ...prev,
      direction: 'along_width',
      customCutLineLatLng: undefined,
      landPriceEurM2: preset.landPriceEurM2,
      villaSalePriceEurM2: preset.villaSalePriceEurM2,
      apartmentSalePriceEurM2: preset.apartmentSalePriceEurM2,
    }));
    setStatusNotice(`Učitan predložak: ${preset.label}`);
  };

  const renderStrategyCard = (
    st: StrategyFinancialSummary,
    isWinner: boolean,
    kind: 'villas' | 'apartment',
  ) => (
    <div
      className={`rounded-[6px] border p-3.5 flex flex-col justify-between gap-3 bg-white ${
        isWinner
          ? 'border-[#1B6B40] ring-1 ring-[#1B6B40]/25 shadow-sm'
          : 'border-[#141413]/14'
      }`}
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 rounded-[4px] flex items-center justify-center shrink-0 ${
                kind === 'villas'
                  ? 'bg-[#B8502A]/12 text-[#B8502A]'
                  : 'bg-[#141413] text-[#D9825B]'
              }`}
            >
              {kind === 'villas' ? <Home className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h5 className="text-xs font-bold text-[#141413]">{st.title}</h5>
                {isWinner && (
                  <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1B6B40] text-white text-[9px] font-mono font-bold">
                    ★ VEĆI PROFIT
                  </span>
                )}
              </div>
              <div className="text-[10.5px] text-[#53524D] truncate">{st.subtitle}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
            <div className="text-[9px] font-mono text-[#7A7972]">Ukupno NKP</div>
            <div className="text-[11px] font-mono font-bold text-[#141413]">{st.totalNkpM2} m²</div>
          </div>
          <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
            <div className="text-[9px] font-mono text-[#7A7972]">Rok gradnje</div>
            <div className="text-[11px] font-mono font-bold text-[#141413]">{st.estimatedMonths} mj.</div>
          </div>
          <div className="p-1.5 rounded-[4px] bg-[#F6F5F1]">
            <div className="text-[9px] font-mono text-[#7A7972]">Dobit / m² zem.</div>
            <div className="text-[11px] font-mono font-bold text-[#1B6B40]">
              {st.profitPerLandM2Eur} €/m²
            </div>
          </div>
        </div>

        <div className="rounded-[4px] bg-[#FAF9F6] border border-[#141413]/10 p-2.5 space-y-1 text-[11px]">
          <div className="flex justify-between text-[#53524D]">
            <span>Zemljište ({report.totalParcelAreaM2} m²)</span>
            <span className="font-mono">{fmtEur(st.landCostEur)}</span>
          </div>
          <div className="flex justify-between text-[#53524D]">
            <span>Put, infrastruktura &amp; geodet</span>
            <span className="font-mono">{fmtEur(st.roadAndGeodesyCostEur)}</span>
          </div>
          <div className="flex justify-between text-[#53524D]">
            <span>Gradnja + dozvole (ključ u ruke)</span>
            <span className="font-mono">{fmtEur(st.constructionCostEur + st.permitsCostEur)}</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-[#141413]/10 text-[#141413] font-medium">
            <span>Ukupna investicija</span>
            <span className="font-mono">{fmtEur(st.totalInvestmentEur)}</span>
          </div>
          <div className="flex justify-between text-[#53524D]">
            <span>Prodajni prihod</span>
            <span className="font-mono font-semibold text-[#141413]">{fmtEur(st.grossRevenueEur)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-[#141413]/15">
            <div>
              <div className="text-[9px] font-mono uppercase text-[#7A7972]">Neto dobit</div>
              <div
                className={`text-sm font-mono font-bold ${
                  st.netProfitEur >= 0 ? 'text-[#1B6B40]' : 'text-[#B42318]'
                }`}
              >
                {st.netProfitEur >= 0 ? '+' : ''}
                {fmtEur(st.netProfitEur)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] font-mono uppercase text-[#7A7972]">ROI</div>
              <div className="text-sm font-mono font-bold text-[#141413]">{st.roiPct}%</div>
            </div>
          </div>
        </div>

        <div className="space-y-1 text-[10.5px]">
          {st.legalNotes.map((n, i) => (
            <div
              key={i}
              className={`flex items-start gap-1.5 ${
                n.startsWith('OPREZ') ? 'text-[#9A5807]' : 'text-[#53524D]'
              }`}
            >
              {n.startsWith('OPREZ') ? (
                <AlertTriangle className="w-3.5 h-3.5 text-[#9A5807] shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1B6B40] shrink-0 mt-0.5" />
              )}
              <span>{n}</span>
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onApplyStrategyTo3D(st.configToLoad, activeZone)}
        className={`w-full py-2 px-3 rounded-[4px] text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
          isWinner
            ? 'bg-[#B8502A] hover:bg-[#9c4120] text-white'
            : 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
        }`}
      >
        <span>
          {kind === 'villas'
            ? `Učitaj ${report.lots.length} vile u 3D kompleks`
            : 'Učitaj 1 zgradu u 3D model'}
        </span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1320px] h-[93vh] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* TOP HEADER */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[5px] bg-[#141413] text-[#D9825B] flex items-center justify-center shrink-0">
              <Scissors className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-[#141413]">
                  Parcelacija &amp; Okrupnjavanje čestica na DGU karti
                </h2>
                <span className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-bold bg-[#B8502A]/12 text-[#B8502A]">
                  {report.totalParcelAreaM2} m² · Zona {report.zoneCode}
                </span>
                {report.isMerged && (
                  <span className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono font-bold bg-[#1B6B40]/12 text-[#1B6B40]">
                    OKRUPNJENO ({report.sourceParcels.length} k.č.)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#53524D] truncate">
                Podijeli veliku česticu na 2–4 gradilišta s pristupnim putem (3.5–5.5 m) ili spoji susjedne DGU čestice i usporedi profit: Vile vs. 1 Zgrada
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => downloadSubdivisionGeoJson(report)}
              className="px-3 py-1.5 rounded-[4px] border border-[#141413]/20 bg-white hover:bg-[#EFECE6] text-xs font-medium text-[#141413] flex items-center gap-1.5 cursor-pointer"
              title="Izvezi granice novih gradilišta i pristupnog puta u WGS84 GeoJSON za geodeta / QGIS"
            >
              <Download className="w-3.5 h-3.5 text-[#B8502A]" />
              <span className="hidden sm:inline">Geodet (.GeoJSON)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* MAIN 2-PANE STUDIO: LEFT INTERACTIVE DGU MAP | RIGHT CONTROLS & PROFIT COMPARISON */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT: INTERACTIVE DGU KATASTAR MAP */}
          <div className="lg:col-span-6 relative flex flex-col border-b lg:border-b-0 lg:border-r border-[#141413]/12 min-h-[340px]">
            {/* Map Tool Strip */}
            <div className="px-3 py-2 bg-white border-b border-[#141413]/10 flex flex-wrap items-center gap-1.5 z-10">
              <button
                type="button"
                onClick={() => {
                  setMapTool('import_merge');
                  setCutStartPt(null);
                }}
                className={`px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                  mapTool === 'import_merge'
                    ? 'bg-[#1B6B40] text-white border-[#1B6B40]'
                    : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15 hover:border-[#1B6B40]'
                }`}
                title="Klikni na susjednu česticu na DGU karti da je spojiš (okrupniš) s postojećom"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Okrupni (dodaj DGU k.č.)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMapTool('draw_cut_line');
                  setCutStartPt(null);
                  setStatusNotice('Kliknite 2 točke preko čestice na karti kako biste povukli liniju podjele!');
                }}
                className={`px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                  mapTool === 'draw_cut_line'
                    ? 'bg-[#B8502A] text-white border-[#B8502A]'
                    : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15 hover:border-[#B8502A]'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Povuči liniju podjele</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMapTool('import_replace');
                  setCutStartPt(null);
                }}
                className={`px-2.5 py-1.5 rounded-[4px] text-[11px] font-medium flex items-center gap-1 border transition cursor-pointer ${
                  mapTool === 'import_replace'
                    ? 'bg-[#141413] text-white border-[#141413]'
                    : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/15'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>Odaberi novu k.č.</span>
              </button>

              {importingDgu && (
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-mono text-[#B8502A]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  DGU...
                </span>
              )}
            </div>

            {/* Active Parcels Chips + Zadar Quick Presets */}
            <div className="px-3 py-2 bg-[#FAF9F6] border-b border-[#141413]/10 flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="font-mono uppercase text-[#7A7972] text-[9.5px] font-semibold">
                Aktivne k.č.:
              </span>
              {sourceParcels.map((sp) => (
                <span
                  key={sp.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-white border border-[#141413]/15 font-mono text-[#141413]"
                >
                  <span>
                    k.č. {sp.parcelNumber} ({sp.areaM2} m²)
                  </span>
                  {sourceParcels.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSourceParcels((prev) => prev.filter((x) => x.id !== sp.id))
                      }
                      className="text-[#7A7972] hover:text-[#B42318] cursor-pointer"
                      title="Ukloni ovu česticu iz okrupnjavanja"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
              <select
                aria-label="Brzi zadarski primjeri parcelacije"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) handleLoadPreset(e.target.value);
                  e.target.value = '';
                }}
                className="ml-auto h-6 px-2 rounded-[3px] bg-white border border-[#141413]/20 text-[10.5px] text-[#141413] cursor-pointer"
              >
                <option value="" disabled>
                  Primjeri (Kožino / Sukošan / Diklo)...
                </option>
                {ZADAR_SUBDIVISION_PRESETS.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Leaflet Map Container */}
            <div ref={mapContainerRef} className="flex-1 w-full min-h-[260px]" />

            {/* Bottom Map Status Bar */}
            <div className="px-3 py-1.5 bg-[#141413] text-[#F6F5F1] text-[11px] flex items-center justify-between gap-2">
              <span className="truncate">{statusNotice}</span>
              <span className="font-mono text-[10px] text-[#D9825B] shrink-0">
                DGU Katastar WMS uživo
              </span>
            </div>
          </div>

          {/* RIGHT: SUBDIVISION CONTROLS + ACCESS ROAD + VILLAS vs. 1 BUILDING PROFIT COMPARISON */}
          <div className="lg:col-span-6 overflow-y-auto p-4 space-y-4">
            {/* WINNER VERDICT BANNER */}
            <div className="rounded-[6px] bg-[#141413] text-[#F6F5F1] p-3.5 space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#D9825B] font-semibold flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                Usporedba profita: Parcelacija ({report.lots.length} vile) vs. 1 Zgrada
              </div>
              <h3 className="text-sm sm:text-[15px] font-semibold text-white leading-snug">
                {report.verdictHeadline}
              </h3>
              <p className="text-[11px] text-white/75 leading-relaxed">
                {report.verdictExplanation}
              </p>
            </div>

            {/* SUBDIVISION & ACCESS ROAD CONTROLS */}
            <div className="rounded-[6px] border border-[#141413]/12 bg-white p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-mono uppercase tracking-[0.08em] font-bold text-[#141413] flex items-center gap-1.5">
                  <Route className="w-3.5 h-3.5 text-[#B8502A]" />
                  Parametri podjele &amp; pristupnog puta
                </span>
                <span className="text-[10.5px] font-mono text-[#53524D]">
                  Put: <strong>{report.roadAreaM2} m²</strong> ({report.roadSharePct}%)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {/* Lot Count */}
                <div>
                  <label className="block text-[10px] text-[#53524D] mb-1">Broj gradilišta</label>
                  <div className="grid grid-cols-3 gap-1">
                    {([2, 3, 4] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => patchCfg({ lotCount: n })}
                        className={`py-1.5 rounded-[4px] font-mono text-xs font-semibold border cursor-pointer transition ${
                          subCfg.lotCount === n
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Split Direction */}
                <div>
                  <label className="block text-[10px] text-[#53524D] mb-1">Smjer podjele</label>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ['along_width', 'Po širini'],
                        ['along_depth', 'Po dubini'],
                      ] as [SubdivisionDirection, string][]
                    ).map(([dir, lbl]) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => patchCfg({ direction: dir })}
                        className={`py-1.5 rounded-[4px] text-[11px] font-medium border cursor-pointer transition ${
                          subCfg.direction === dir
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/15'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Access Road Width 3.5..5.5 m */}
                <div>
                  <div className="flex justify-between text-[10px] text-[#53524D] mb-1">
                    <span>Širina puta</span>
                    <span className="font-mono font-bold text-[#B8502A]">
                      {subCfg.roadWidthM.toFixed(1)} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3.5}
                    max={5.5}
                    step={0.5}
                    value={subCfg.roadWidthM}
                    onChange={(e) => patchCfg({ roadWidthM: Number(e.target.value) })}
                    className="w-full accent-[#B8502A] mt-1"
                  />
                </div>
              </div>

              {/* Road Placement */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#141413]/8">
                <span className="text-[10px] text-[#53524D] mr-1">Pozicija pristupnog puta:</span>
                {(
                  [
                    ['west', 'Zapadni rub'],
                    ['east', 'Istočni rub'],
                    ['north', 'Sjeverni rub'],
                    ['center', 'Kroz sredinu'],
                    ['none', 'Postojeći javni put (0 m²)'],
                  ] as [SubdivisionRoadPlacement, string][]
                ).map(([pos, lbl]) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => patchCfg({ roadPlacement: pos })}
                    className={`px-2 py-1 rounded-[3px] text-[10.5px] font-medium border cursor-pointer transition ${
                      subCfg.roadPlacement === pos
                        ? 'bg-[#B8502A] text-white border-[#B8502A]'
                        : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/15'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Price assumptions */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#141413]/8 text-xs">
                <div>
                  <label className="block text-[9.5px] text-[#7A7972] mb-0.5">Zemljište (€/m²)</label>
                  <input
                    type="number"
                    step={10}
                    min={40}
                    value={subCfg.landPriceEurM2}
                    onChange={(e) => patchCfg({ landPriceEurM2: Math.max(40, Number(e.target.value) || 0) })}
                    className="w-full h-7 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] text-[#7A7972] mb-0.5">Prodaja vila (€/m²)</label>
                  <input
                    type="number"
                    step={50}
                    min={1500}
                    value={subCfg.villaSalePriceEurM2}
                    onChange={(e) => patchCfg({ villaSalePriceEurM2: Math.max(1500, Number(e.target.value) || 0) })}
                    className="w-full h-7 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] text-[#7A7972] mb-0.5">Prodaja stanova (€/m²)</label>
                  <input
                    type="number"
                    step={50}
                    min={1500}
                    value={subCfg.apartmentSalePriceEurM2}
                    onChange={(e) => patchCfg({ apartmentSalePriceEurM2: Math.max(1500, Number(e.target.value) || 0) })}
                    className="w-full h-7 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 font-mono text-xs font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* SUBDIVIDED LOTS BREAKDOWN */}
            <div className="rounded-[6px] border border-[#141413]/12 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span className="uppercase font-bold text-[#141413] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#B8502A]" />
                  Nova gradilišta (Min. {report.minParcelAreaRequiredM2} m² · k_ig ≤ {report.maxKig})
                </span>
                <span className={report.allLotsLegal ? 'text-[#1B6B40] font-bold' : 'text-[#B42318] font-bold'}>
                  {report.allLotsLegal ? '✓ SVA GRADILIŠTA ZAKONITA' : '✗ PREMALENA ČESTICA'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {report.lots.map((lot) => (
                  <div
                    key={lot.index}
                    className={`p-2 rounded-[4px] border text-[10.5px] ${
                      lot.meetsMinParcelArea
                        ? 'bg-[#FAF9F6] border-[#141413]/12'
                        : 'bg-[#B42318]/[0.06] border-[#B42318]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[#141413] flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: lot.colorHex }}
                        />
                        {lot.label}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          lot.meetsMinParcelArea ? 'text-[#1B6B40]' : 'text-[#B42318]'
                        }`}
                      >
                        {lot.areaM2} m²
                      </span>
                    </div>
                    <div className="text-[9.5px] font-mono text-[#7A7972] mt-0.5">
                      ~{lot.widthM}×{lot.depthM} m · Vila {lot.villaBgpM2}m²
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 2-COLUMN STRATEGY COMPARISON: N VILLAS vs. 1 APARTMENT BUILDING */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {renderStrategyCard(report.villasStrategy, report.winner === 'villas', 'villas')}
              {renderStrategyCard(
                report.apartmentStrategy,
                report.winner === 'apartment',
                'apartment',
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
