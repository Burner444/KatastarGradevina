import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Building2,
  Check,
  Compass,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  Navigation,
  PenTool,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import { ZADAR_ZONES } from '../engine/bom';
import {
  computeDemolitionAndReconstructionAnalysis,
  DGU_BUILDINGS_WMS_URL,
  fetchDguParcelAtPoint,
  searchDguParcelByNumber,
  ZADAR_KATASTARSKE_OPCINE,
  type DguImportedParcel,
} from '../engine/dguCadastre';
import {
  buildFallbackElevationGrid,
  computeGupAutoFit,
  computeGupParcelMetrics,
  computePolygonPerimeterM,
  computeSeaMetrics,
  detectZadarZone,
  fetchRealTerrainAtCoordinate,
  getCompassDirectionHr,
  getCompassFullHr,
  insetPolygonM,
  searchZadarLocation,
  ZADAR_SITE_PRESETS,
  type AddressSearchResult,
  type GupAutoFitProposal,
  type ZadarSitePreset,
} from '../engine/geolocation';
import {
  analyzeSeaViewByFloor,
  fetchOsmNeighborBuildings,
} from '../engine/neighbors';
import {
  buildPpuZoningInfo,
  detectZadarPpuZoneAt,
  ISPU_ZADAR_WMS_URL,
  PPU_ZONE_RULES,
  resolveIspuMunicipality,
} from '../engine/ppuZadar';
import type { BuildingConfig, PpuZoneCode, SiteLocationConfig, ZadarZoneId } from '../types/building';

interface SiteLocationModalProps {
  config: BuildingConfig;
  currentZadarZone: ZadarZoneId;
  onApplySite: (
    site: SiteLocationConfig,
    options: {
      syncSlope: boolean;
      syncZoneAndClimate: boolean;
      autoFitBuilding?: { widthM: number; lengthM: number; floors: number; unitsPerFloor?: number };
    },
  ) => void;
  onClearSite: () => void;
  onOpenParcelAdvisor?: (
    site: SiteLocationConfig,
    options: { syncSlope: boolean; syncZoneAndClimate: boolean },
  ) => void;
  onOpenSubdivision?: (site: SiteLocationConfig) => void;
  onClose: () => void;
}

type BaseMapStyle = 'satellite' | 'dof' | 'light' | 'osm';

/** Computes the exact buildingRotationDeg (0..359) that aligns the building parallel to polygon edge [i -> i+1]. */
function computeEdgeAlignedRotationDeg(poly: [number, number][], edgeIndex: number): number {
  if (poly.length < 2) return 0;
  const idx = ((edgeIndex % poly.length) + poly.length) % poly.length;
  const p0 = poly[idx];
  const p1 = poly[(idx + 1) % poly.length];
  const dx = p1[0] - p0[0]; // world East
  const dz = p1[1] - p0[1]; // world South
  if (Math.hypot(dx, dz) < 0.01) return 0;
  // Local +X axis maps to (cos(rot), sin(rot)) in (worldE, worldS)
  let deg = Math.round((Math.atan2(dz, dx) * 180) / Math.PI);
  // Pick orientation where main South facade (+Z) points roughly toward the parcel interior / sea
  const midE = (p0[0] + p1[0]) / 2;
  const midS = (p0[1] + p1[1]) / 2;
  const rad = (deg * Math.PI) / 180;
  const localPlusZ_E = -Math.sin(rad);
  const localPlusZ_S = Math.cos(rad);
  // Vector from edge midpoint toward parcel center (0, 0) is (-midE, -midS)
  const dotIntoParcel = localPlusZ_E * -midE + localPlusZ_S * -midS;
  if (dotIntoParcel < 0) deg += 180;
  return ((deg % 360) + 360) % 360;
}

/** Converts local (x=East, z=South) meters rotated by rotDeg clockwise into WGS84 [lat, lng] */
function localMetersToLatLng(
  centerLat: number,
  centerLng: number,
  localX: number,
  localZ: number,
  rotDeg: number,
): [number, number] {
  const rad = (rotDeg * Math.PI) / 180;
  const worldE = localX * Math.cos(rad) - localZ * Math.sin(rad);
  const worldS = localX * Math.sin(rad) + localZ * Math.cos(rad);
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((centerLat * Math.PI) / 180);
  return [centerLat - worldS / mPerDegLat, centerLng + worldE / mPerDegLng];
}

function buildInitialSite(config: BuildingConfig): SiteLocationConfig {
  if (config.siteLocation) {
    return structuredClone(config.siteLocation);
  }
  const p = ZADAR_SITE_PRESETS[0]; // Default: Zadar — Diklo
  const sea = computeSeaMetrics(p.lat, p.lng, p.fallbackElevationM);
  return {
    name: p.name,
    cadastralMunicipality: p.cadastralMunicipality,
    parcelNumber: p.parcelNumber,
    lat: p.lat,
    lng: p.lng,
    elevationM: p.fallbackElevationM,
    realSlopeDeg: p.fallbackSlopeDeg,
    slopeAspectDeg: p.fallbackAspectDeg,
    buildingRotationDeg: p.defaultRotationDeg,
    parcelWidthM: p.defaultParcelW,
    parcelDepthM: p.defaultParcelD,
    setbackM: 3.0,
    seaBearingDeg: sea.seaBearingDeg,
    distanceToSeaKm: sea.distanceToSeaKm,
    hasSeaView: sea.hasSeaView,
    detectedZadarZone: p.zone,
    elevationGrid: buildFallbackElevationGrid(p.fallbackSlopeDeg, p.fallbackAspectDeg),
    neighborBuildings: [],
    neighborSource: 'osm-overpass',
    showNeighborsIn3D: true,
    terrainTextureMode: 'orthophoto',
    orthophotoOpacity: 0.95,
  };
}

export const SiteLocationModal: React.FC<SiteLocationModalProps> = ({
  config,
  onApplySite,
  onClearSite,
  onOpenParcelAdvisor,
  onOpenSubdivision,
  onClose,
}) => {
  const [draft, setDraft] = useState<SiteLocationConfig>(() => buildInitialSite(config));
  const [baseStyle, setBaseStyle] = useState<BaseMapStyle>('satellite');
  const [showCadastreWms, setShowCadastreWms] = useState<boolean>(true);
  const [showPpuWms, setShowPpuWms] = useState<boolean>(true);
  const [ppuOpacity, setPpuOpacity] = useState<number>(0.52);
  const [loadingTerrain, setLoadingTerrain] = useState<boolean>(false);
  const [syncSlope, setSyncSlope] = useState<boolean>(true);
  const [syncZoneAndClimate, setSyncZoneAndClimate] = useState<boolean>(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AddressSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  // 1-Click Official DGU Katastar RH Auto-Import state
  const [autoImportDguOnClick, setAutoImportDguOnClick] = useState<boolean>(true);
  const autoImportDguRef = useRef<boolean>(true);
  autoImportDguRef.current = autoImportDguOnClick;
  const [importingDgu, setImportingDgu] = useState<boolean>(false);
  const [dguKoCode, setDguKoCode] = useState<string>('auto');
  const [dguParcelQuery, setDguParcelQuery] = useState<string>('');
  const [dguNotice, setDguNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Irregular cadastral polygon drawing mode state
  const [drawMode, setDrawMode] = useState(false);
  const [drawingLatLngs, setDrawingLatLngs] = useState<[number, number][]>([]);
  const drawModeRef = useRef(false);
  drawModeRef.current = drawMode;

  const [pendingAutoFit, setPendingAutoFit] = useState<GupAutoFitProposal | null>(null);
  const draftRef = useRef<SiteLocationConfig>(draft);
  draftRef.current = draft;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const ppuLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const cadastreLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const dguBuildingsLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  const previewConfig = useMemo<BuildingConfig>(
    () =>
      pendingAutoFit
        ? {
            ...config,
            widthM: pendingAutoFit.widthM,
            lengthM: pendingAutoFit.lengthM,
            floors: pendingAutoFit.floors,
          }
        : config,
    [config, pendingAutoFit],
  );

  const gup = useMemo(() => computeGupParcelMetrics(previewConfig, draft), [previewConfig, draft]);
  const autoFitPreview = useMemo(() => computeGupAutoFit(config, draft), [config, draft]);
  const seaViewsByFloor = useMemo(() => analyzeSeaViewByFloor(previewConfig, draft), [previewConfig, draft]);

  // Fetch real DEM elevation & real OpenStreetMap surrounding buildings in parallel
  const loadCoordinateTerrain = useCallback(
    async (
      lat: number,
      lng: number,
      meta?: Partial<SiteLocationConfig>,
      fallbackElev = 18,
      fallbackSlope = 5.5,
      fallbackAspect = 225,
      autoRunGupFit = false,
    ) => {
      setLoadingTerrain(true);
      const detected = detectZadarZone(lat, lng);
      const excludeR = Math.max(7.5, Math.hypot(config.widthM, config.lengthM) * 0.52);

      const [terrain, osmNeighbors] = await Promise.all([
        fetchRealTerrainAtCoordinate(lat, lng, fallbackElev, fallbackSlope, fallbackAspect),
        fetchOsmNeighborBuildings(lat, lng, 110, excludeR),
      ]);
      const sea = computeSeaMetrics(lat, lng, terrain.elevationM);
      const ppuZoning = await detectZadarPpuZoneAt(
        lat,
        lng,
        sea.distanceToSeaKm,
        osmNeighbors.buildings.length,
      );

      const prevSnap = draftRef.current;
      const mergedBase: SiteLocationConfig = {
        ...prevSnap,
        ...meta,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        cadastralMunicipality: meta?.cadastralMunicipality ?? detected.municipality,
        detectedZadarZone: meta?.detectedZadarZone ?? detected.zone,
        elevationM: terrain.elevationM,
        realSlopeDeg: terrain.realSlopeDeg,
        slopeAspectDeg: terrain.slopeAspectDeg,
        seaBearingDeg: sea.seaBearingDeg,
        distanceToSeaKm: sea.distanceToSeaKm,
        hasSeaView: sea.hasSeaView,
        elevationGrid: terrain.elevationGrid,
        neighborBuildings: osmNeighbors.buildings,
        neighborSource: osmNeighbors.source,
        showNeighborsIn3D: prevSnap.showNeighborsIn3D ?? true,
        terrainTextureMode: prevSnap.terrainTextureMode ?? 'orthophoto',
        orthophotoOpacity: prevSnap.orthophotoOpacity ?? 0.95,
        ppuZoning,
        setbackM: meta?.setbackM ?? ppuZoning.minSetbackM,
        roadSetbackM: meta?.roadSetbackM ?? ppuZoning.minRoadSetbackM,
      };

      const computedFit =
        autoRunGupFit && ppuZoning.isBuildable ? computeGupAutoFit(config, mergedBase) : null;
      if (computedFit) {
        mergedBase.buildingRotationDeg = computedFit.buildingRotationDeg;
      }

      setDraft(mergedBase);
      if (autoRunGupFit) {
        setPendingAutoFit(computedFit);
      }
      setLoadingTerrain(false);
    },
    [config],
  );

  // Applies an official imported DGU parcel polygon, centers inside setbacks, aligns rotation & runs GUP Auto-Fit
  const applyImportedDguParcel = useCallback(
    async (imported: DguImportedParcel, flyMap: boolean) => {
      const pts = imported.polygonLatLng;
      if (pts.length < 3) return;

      const rawCenterLat = imported.centroidLat;
      const rawCenterLng = imported.centroidLng;
      const mPerDegLat = 111320;
      const mPerDegLng = 111320 * Math.cos((rawCenterLat * Math.PI) / 180);

      const rawPts: [number, number][] = pts.map(([plat, plng]) => [
        (plng - rawCenterLng) * mPerDegLng,
        -(plat - rawCenterLat) * mPerDegLat,
      ]);

      const roadEdge = imported.primaryEdgeIndex % rawPts.length;
      const roadSetback = draft.roadSetbackM ?? 5.0;
      const insetPts = insetPolygonM(rawPts, draft.setbackM, roadEdge, roadSetback);
      const anchorPts = insetPts.length >= 3 ? insetPts : rawPts;
      const shiftE = anchorPts.reduce((s, p) => s + p[0], 0) / anchorPts.length;
      const shiftS = anchorPts.reduce((s, p) => s + p[1], 0) / anchorPts.length;

      const cLat = rawCenterLat - shiftS / mPerDegLat;
      const cLng = rawCenterLng + shiftE / mPerDegLng;

      const worldPts: [number, number][] = rawPts.map(([we, ws]) => [
        Number((we - shiftE).toFixed(2)),
        Number((ws - shiftS).toFixed(2)),
      ]);

      const alignedRotDeg = computeEdgeAlignedRotationDeg(worldPts, roadEdge);
      const xs = worldPts.map((p) => p[0]);
      const zs = worldPts.map((p) => p[1]);
      const bbW = Math.max(8, Math.round(Math.max(...xs) - Math.min(...xs)));
      const bbD = Math.max(8, Math.round(Math.max(...zs) - Math.min(...zs)));

      // Update search inputs & fly map cleanly to the real DGU parcel bounds
      setDguParcelQuery(imported.parcelNumber);
      if (ZADAR_KATASTARSKE_OPCINE.some((m) => m.regNum === imported.maticniBrojKo)) {
        setDguKoCode(imported.maticniBrojKo);
      }

      if (flyMap && mapRef.current) {
        mapRef.current.fitBounds(L.latLngBounds(pts), {
          maxZoom: 19,
          padding: [64, 64],
          animate: true,
        });
      }

      const detected = detectZadarZone(cLat, cLng);
      const muniClean = imported.cadastralMunicipality.replace(/^k\.o\.\s*/i, '');
      const existingDguBuildings = (imported.existingBuildings ?? []).map((b) => ({
        id: b.id,
        buildingNature: b.buildingNature,
        footprintAreaM2: b.footprintAreaM2,
        centroidLat: b.centroidLat,
        centroidLng: b.centroidLng,
        footprintWorldM: b.polygonLatLng.map<[number, number]>(([blat, blng]) => [
          Number(((blng - cLng) * mPerDegLng).toFixed(2)),
          Number((-(blat - cLat) * mPerDegLat).toFixed(2)),
        ]),
      }));
      const existingSummary =
        existingDguBuildings.length > 0
          ? ` · DKP zgrade: ${existingDguBuildings.length} (${existingDguBuildings.reduce((s, b) => s + b.footprintAreaM2, 0)} m²)`
          : ' · čista čestica (0 zgrada)';

      const immediateMeta: Partial<SiteLocationConfig> = {
        name: `k.č. ${imported.parcelNumber} (${muniClean})`,
        cadastralMunicipality: imported.cadastralMunicipality,
        parcelNumber: imported.parcelNumber,
        detectedZadarZone: detected.zone,
        parcelWidthM: bbW,
        parcelDepthM: bbD,
        parcelPolygonWorldM: worldPts,
        buildingRotationDeg: alignedRotDeg,
        roadEdgeIndex: roadEdge,
        roadSetbackM: roadSetback,
        existingDguBuildings,
        existingBuildingsChecked: true,
      };

      // Immediately reflect exact DGU polygon on the map before DEM/OSM/ISPU finish loading
      setDraft((prev) => ({
        ...prev,
        ...immediateMeta,
        lat: Number(cLat.toFixed(6)),
        lng: Number(cLng.toFixed(6)),
      }));

      setDguNotice({
        type: 'success',
        text: `DGU Katastar RH: k.č. ${imported.parcelNumber} (${imported.cadastralMunicipality} · ${imported.areaM2} m²${existingSummary}) + GUP Auto-Fit.`,
      });

      await loadCoordinateTerrain(cLat, cLng, immediateMeta, draft.elevationM, draft.realSlopeDeg, draft.slopeAspectDeg, true);
    },
    [draft.elevationM, draft.realSlopeDeg, draft.roadSetbackM, draft.setbackM, draft.slopeAspectDeg, loadCoordinateTerrain],
  );

  // 1-Click DGU Auto-Import at any map coordinate
  const handleAutoImportAtPoint = useCallback(
    async (lat: number, lng: number, flyMap = false) => {
      setImportingDgu(true);
      setDguNotice(null);
      const result = await fetchDguParcelAtPoint(lat, lng);
      setImportingDgu(false);

      if (result.parcel) {
        await applyImportedDguParcel(result.parcel, flyMap);
        return;
      }

      // Graceful fallback: no synthetic parcel fabricated — keep standard coordinate selection
      setDguNotice({
        type: 'error',
        text: result.error ?? 'Čestica nije pronađena na ovoj točki.',
      });
      const detected = detectZadarZone(lat, lng);
      setPendingAutoFit(null);
      void loadCoordinateTerrain(lat, lng, {
        name: `Odabrana parcela (${detected.municipality.replace('k.o. ', '')})`,
        cadastralMunicipality: detected.municipality,
        detectedZadarZone: detected.zone,
        parcelPolygonWorldM: undefined,
      });
    },
    [applyImportedDguParcel, loadCoordinateTerrain],
  );

  const handleAutoImportAtPointRef = useRef(handleAutoImportAtPoint);
  handleAutoImportAtPointRef.current = handleAutoImportAtPoint;

  // Search official DGU parcel by k.č. + k.o.
  const handleSearchDguParcel = async (
    e?: React.FormEvent,
    overrideParcelNum?: string,
    overrideKo?: string,
  ) => {
    if (e) e.preventDefault();
    const queryNum = (overrideParcelNum ?? dguParcelQuery).trim();
    if (!queryNum) {
      setDguNotice({
        type: 'error',
        text: 'Upišite broj čestice k.č. (npr. 1775 ili 337/2).',
      });
      return;
    }

    setImportingDgu(true);
    setDguNotice(null);
    const center = mapRef.current?.getCenter();
    const res = await searchDguParcelByNumber(
      queryNum,
      overrideKo ?? dguKoCode,
      center ? { lat: center.lat, lng: center.lng } : { lat: draft.lat, lng: draft.lng },
    );
    setImportingDgu(false);

    if (res.parcel) {
      await applyImportedDguParcel(res.parcel, true);
    } else {
      setDguNotice({
        type: 'error',
        text: res.error ?? 'Katastarska čestica nije pronađena u DGU sustavu.',
      });
    }
  };

  // Trigger initial live DEM + OSM neighbor fetch once on mount if not yet fetched live
  const initialFetchDone = useRef(false);
  useEffect(() => {
    if (initialFetchDone.current) return;
    initialFetchDone.current = true;
    if (
      !config.siteLocation ||
      config.siteLocation.elevationGrid?.source !== 'open-meteo-dem' ||
      config.siteLocation.neighborSource !== 'osm-overpass'
    ) {
      void loadCoordinateTerrain(
        draft.lat,
        draft.lng,
        {
          name: draft.name,
          cadastralMunicipality: draft.cadastralMunicipality,
          parcelNumber: draft.parcelNumber,
          detectedZadarZone: draft.detectedZadarZone,
        },
        draft.elevationM,
        draft.realSlopeDeg,
        draft.slopeAspectDeg,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [draft.lat, draft.lng],
      zoom: 17,
      zoomControl: false,
      maxZoom: 21,
      minZoom: 9,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);

    const overlayGroup = L.layerGroup().addTo(map);
    overlayGroupRef.current = overlayGroup;
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (drawModeRef.current) {
        setDrawingLatLngs((prev) => [...prev, [lat, lng]]);
        return;
      }
      if (autoImportDguRef.current) {
        void handleAutoImportAtPointRef.current(lat, lng, false);
        return;
      }
      const detected = detectZadarZone(lat, lng);
      setPendingAutoFit(null);
      void loadCoordinateTerrain(lat, lng, {
        name: `Odabrana parcela (${detected.municipality.replace('k.o. ', '')})`,
        cadastralMunicipality: detected.municipality,
        detectedZadarZone: detected.zone,
        parcelPolygonWorldM: undefined,
      });
    });

    // Ensure crisp layout after modal animates in
    const timer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      ppuLayerRef.current = null;
      cadastreLayerRef.current = null;
      dguBuildingsLayerRef.current = null;
      overlayGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update base map tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }

    let layer: L.TileLayer;
    if (baseStyle === 'dof') {
      // Official Croatian DGU High-Res Orthophoto WMS (crisp down to 1:500 across Zadar County!)
      layer = L.tileLayer.wms(
        'https://geoportal.dgu.hr/services/inspire/orthophoto_2022/wms',
        {
          layers: 'OI.OrthoimageCoverage',
          format: 'image/jpeg',
          transparent: false,
          maxZoom: 21,
          attribution: 'DGU DOF RH (INSPIRE)',
        },
      );
    } else if (baseStyle === 'satellite') {
      // CRITICAL: maxNativeZoom: 18 prevents Esri grey "Map data not yet available" tiles at zoom 19-21!
      layer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 21, maxNativeZoom: 18, attribution: 'Esri World Imagery' },
      );
    } else if (baseStyle === 'light') {
      layer = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 21,
        maxNativeZoom: 18,
        attribution: '© OpenStreetMap, © CARTO',
      });
    } else {
      layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 21,
        maxNativeZoom: 18,
        attribution: '© OpenStreetMap',
      });
    }
    layer.addTo(map);
    layer.bringToBack();
    baseLayerRef.current = layer;
  }, [baseStyle]);

  // Toggle Official Croatian ISPU Spatial Planning GIS WMS Layer (PPUG Zadar / County PPUO KN_1_1)
  const activeIspuLayerName =
    draft.ppuZoning?.wmsLayerName ?? resolveIspuMunicipality(draft.lat, draft.lng).wmsLayerName;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (ppuLayerRef.current) {
      map.removeLayer(ppuLayerRef.current);
      ppuLayerRef.current = null;
    }

    if (showPpuWms) {
      const wms = L.tileLayer.wms(ISPU_ZADAR_WMS_URL, {
        layers: activeIspuLayerName,
        format: 'image/png',
        transparent: true,
        opacity: ppuOpacity,
        maxZoom: 21,
        zIndex: 220,
        attribution: 'ISPU / MPGI Prostorni planovi ZŽ',
      });
      wms.addTo(map);
      ppuLayerRef.current = wms;
    }
  }, [showPpuWms, activeIspuLayerName, ppuOpacity]);

  // Toggle Croatian DGU Cadastral Parcels WMS overlay (Katastar RH)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (cadastreLayerRef.current) {
      map.removeLayer(cadastreLayerRef.current);
      cadastreLayerRef.current = null;
    }
    if (dguBuildingsLayerRef.current) {
      map.removeLayer(dguBuildingsLayerRef.current);
      dguBuildingsLayerRef.current = null;
    }

    if (showCadastreWms) {
      const wms = L.tileLayer.wms(
        'https://api.uredjenazemlja.hr/services/inspire/cp_wms/wms',
        {
          layers: 'CP.CadastralParcel',
          format: 'image/png',
          transparent: true,
          opacity: 0.85,
          maxZoom: 21,
          zIndex: 280,
          attribution: 'DGU Katastar RH (INSPIRE)',
        },
      );
      wms.addTo(map);
      cadastreLayerRef.current = wms;

      const buWms = L.tileLayer.wms(DGU_BUILDINGS_WMS_URL, {
        layers: 'BU.Building',
        format: 'image/png',
        transparent: true,
        opacity: 0.72,
        maxZoom: 21,
        zIndex: 285,
        attribution: 'DGU DKP Zgrade (INSPIRE)',
      });
      buWms.addTo(map);
      dguBuildingsLayerRef.current = buWms;
    }
  }, [showCadastreWms]);

  // Redraw parcel polygon, setback line, building footprint, front-facade arrow & sea bearing ray
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const { lat, lng, parcelWidthM, parcelDepthM, setbackM, buildingRotationDeg } = draft;
    const halfPW = parcelWidthM / 2;
    const halfPD = parcelDepthM / 2;

    // 0. Draw ONLY real OpenStreetMap surrounding buildings on the 2D cadastral map (never synthetic fallback boxes over real DGU parcels!)
    if (
      draft.showNeighborsIn3D !== false &&
      draft.neighborSource === 'osm-overpass' &&
      draft.neighborBuildings?.length
    ) {
      const mPerDegLat = 111320;
      const mPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);
      const groundBlockers = new Set(seaViewsByFloor[0]?.blockingNeighborIds ?? []);
      for (const nb of draft.neighborBuildings) {
        const polyCoords: [number, number][] = nb.footprintWorldM.map(([we, ws]) => [
          lat - ws / mPerDegLat,
          lng + we / mPerDegLng,
        ]);
        const isBlocker = groundBlockers.has(nb.id);
        L.polygon(polyCoords, {
          color: isBlocker ? '#B8502A' : '#3f3e3a',
          weight: isBlocker ? 1.5 : 1,
          fillColor: isBlocker ? '#D9825B' : '#FCFBF8',
          fillOpacity: isBlocker ? 0.42 : 0.28,
        }).addTo(group);
      }
    }

    // 1. Cadastral parcel outer boundary (Irregular Polygon OR Rectangle)
    const mPerDegLatDraw = 111320;
    const mPerDegLngDraw = 111320 * Math.cos((lat * Math.PI) / 180);
    const worldToLatLng = (we: number, ws: number): [number, number] => [
      lat - ws / mPerDegLatDraw,
      lng + we / mPerDegLngDraw,
    ];

    const hasCustomPoly = Boolean(draft.parcelPolygonWorldM && draft.parcelPolygonWorldM.length >= 3);
    const parcelCorners: [number, number][] = hasCustomPoly
      ? draft.parcelPolygonWorldM!.map(([we, ws]) => worldToLatLng(we, ws))
      : [
          localMetersToLatLng(lat, lng, -halfPW, -halfPD, buildingRotationDeg),
          localMetersToLatLng(lat, lng, halfPW, -halfPD, buildingRotationDeg),
          localMetersToLatLng(lat, lng, halfPW, halfPD, buildingRotationDeg),
          localMetersToLatLng(lat, lng, -halfPW, halfPD, buildingRotationDeg),
        ];
    L.polygon(parcelCorners, {
      color: '#D9825B',
      weight: 2.4,
      dashArray: hasCustomPoly ? undefined : '6 4',
      fillColor: '#D9825B',
      fillOpacity: 0.11,
    }).addTo(group);

    // Highlight street frontage edge (5m setback) when irregular polygon is active
    if (hasCustomPoly && parcelCorners.length >= 3) {
      const rIdx = (draft.roadEdgeIndex ?? 0) % parcelCorners.length;
      const pA = parcelCorners[rIdx];
      const pB = parcelCorners[(rIdx + 1) % parcelCorners.length];
      L.polyline([pA, pB], { color: '#0284c7', weight: 4, opacity: 0.9 }).addTo(group);
    }

    // 1b. Official DGU Existing Buildings detected inside this parcel (BU.Building / DKP_ZGRADE)
    if (draft.existingDguBuildings?.length) {
      for (const eb of draft.existingDguBuildings) {
        if (eb.footprintWorldM.length < 3) continue;
        const ebCoords = eb.footprintWorldM.map(([we, ws]) => worldToLatLng(we, ws));
        L.polygon(ebCoords, {
          color: '#B42318',
          weight: 2,
          dashArray: '4 3',
          fillColor: '#DC2626',
          fillOpacity: 0.24,
        })
          .bindTooltip(`${eb.buildingNature} · ${eb.footprintAreaM2} m² (DGU DKP)`, {
            sticky: true,
            direction: 'top',
          })
          .addTo(group);
      }
    }

    // 2. GUP setback inner polygon (3m neighbor / 5m road frontage)
    const setbackCorners: [number, number][] = hasCustomPoly
      ? insetPolygonM(
          draft.parcelPolygonWorldM!,
          setbackM,
          draft.roadEdgeIndex ?? 0,
          draft.roadSetbackM ?? 5.0,
        ).map(([we, ws]) => worldToLatLng(we, ws))
      : (() => {
          const sbW = Math.max(2, halfPW - setbackM);
          const sbD = Math.max(2, halfPD - setbackM);
          return [
            localMetersToLatLng(lat, lng, -sbW, -sbD, buildingRotationDeg),
            localMetersToLatLng(lat, lng, sbW, -sbD, buildingRotationDeg),
            localMetersToLatLng(lat, lng, sbW, sbD, buildingRotationDeg),
            localMetersToLatLng(lat, lng, -sbW, sbD, buildingRotationDeg),
          ];
        })();
    if (setbackCorners.length >= 3) {
      L.polygon(setbackCorners, {
        color: gup.setbackPass ? '#1B6B40' : '#B42318',
        weight: 1.6,
        dashArray: '3 4',
        fill: false,
      }).addTo(group);
    }

    // Live in-progress polygon drawing preview
    if (drawMode && drawingLatLngs.length > 0) {
      if (drawingLatLngs.length >= 2) {
        L.polyline(drawingLatLngs, { color: '#B8502A', weight: 2.5, dashArray: '5 4' }).addTo(group);
      }
      if (drawingLatLngs.length >= 3) {
        L.polygon(drawingLatLngs, {
          color: '#B8502A',
          weight: 2,
          fillColor: '#B8502A',
          fillOpacity: 0.16,
        }).addTo(group);
      }
      drawingLatLngs.forEach(([plat, plng]) => {
        L.circleMarker([plat, plng], {
          radius: 5,
          color: '#141413',
          weight: 1.5,
          fillColor: '#FCFBF8',
          fillOpacity: 1,
        }).addTo(group);
      });
    }

    // 3. Building footprint (exact W x L in meters — reflects pending Auto-Fit immediately!)
    const halfBW = previewConfig.widthM / 2;
    const halfBL = previewConfig.lengthM / 2;
    const buildingCorners: [number, number][] = [
      localMetersToLatLng(lat, lng, -halfBW, -halfBL, buildingRotationDeg),
      localMetersToLatLng(lat, lng, halfBW, -halfBL, buildingRotationDeg),
      localMetersToLatLng(lat, lng, halfBW, halfBL, buildingRotationDeg),
      localMetersToLatLng(lat, lng, -halfBW, halfBL, buildingRotationDeg),
    ];
    L.polygon(buildingCorners, {
      color: '#141413',
      weight: 2,
      fillColor: '#FCFBF8',
      fillOpacity: 0.85,
    }).addTo(group);

    // Optional attached garage footprint
    if (config.hasGarage) {
      const gw = config.garageWidthM ?? 4.2;
      const gl = Math.min(config.lengthM, 6.2);
      const sign = config.garageSide === 'west' ? -1 : 1;
      const gx0 = sign > 0 ? halfBW : -halfBW - gw;
      const gx1 = gx0 + gw;
      const gz0 = -halfBL;
      const gz1 = gz0 + gl;
      L.polygon(
        [
          localMetersToLatLng(lat, lng, gx0, gz0, buildingRotationDeg),
          localMetersToLatLng(lat, lng, gx1, gz0, buildingRotationDeg),
          localMetersToLatLng(lat, lng, gx1, gz1, buildingRotationDeg),
          localMetersToLatLng(lat, lng, gx0, gz1, buildingRotationDeg),
        ],
        { color: '#141413', weight: 1.4, fillColor: '#E8E5DD', fillOpacity: 0.8 },
      ).addTo(group);
    }

    // Optional swimming pool footprint (tightly placed behind south terrace so it respects parcel setbacks!)
    if (config.hasPool) {
      const pl = config.poolLengthM ?? 8.0;
      const pw = config.poolWidthM ?? 3.6;
      const pz0 = halfBL + 1.85;
      const pz1 = pz0 + pw;
      L.polygon(
        [
          localMetersToLatLng(lat, lng, -pl / 2, pz0, buildingRotationDeg),
          localMetersToLatLng(lat, lng, pl / 2, pz0, buildingRotationDeg),
          localMetersToLatLng(lat, lng, pl / 2, pz1, buildingRotationDeg),
          localMetersToLatLng(lat, lng, -pl / 2, pz1, buildingRotationDeg),
        ],
        {
          color: gup.setbackPass ? '#0e7490' : '#B42318',
          weight: 1.5,
          fillColor: '#38bdf8',
          fillOpacity: 0.74,
        },
      ).addTo(group);
    }

    // 3b. Companion buildings in a multi-building complex (2-4 villas/apartments on the same parcel!)
    if (config.complexBuildings?.length) {
      for (const comp of config.complexBuildings) {
        const hw = comp.widthM / 2;
        const hl = comp.lengthM / 2;
        const cRad = (comp.rotationDeg * Math.PI) / 180;
        const rotPt = (px: number, pz: number): [number, number] => [
          comp.offsetX + px * Math.cos(cRad) - pz * Math.sin(cRad),
          comp.offsetZ + px * Math.sin(cRad) + pz * Math.cos(cRad),
        ];
        const corners = (
          [
            [-hw, -hl],
            [hw, -hl],
            [hw, hl],
            [-hw, hl],
          ] as [number, number][]
        ).map(([px, pz]) => {
          const [lx, lz] = rotPt(px, pz);
          return localMetersToLatLng(lat, lng, lx, lz, buildingRotationDeg);
        });
        L.polygon(corners, {
          color: '#141413',
          weight: 1.8,
          fillColor: '#EFECE6',
          fillOpacity: 0.82,
        }).addTo(group);
      }
    }

    // 4. Main glazing/terrace facade highlight line (+Z front)
    const frontLeft = localMetersToLatLng(lat, lng, -halfBW, halfBL, buildingRotationDeg);
    const frontRight = localMetersToLatLng(lat, lng, halfBW, halfBL, buildingRotationDeg);
    L.polyline([frontLeft, frontRight], {
      color: '#B8502A',
      weight: 4.5,
    }).addTo(group);

    // 5. Sea direction bearing ray (shows true direction to Adriatic Sea / Zadarski kanal)
    const seaRad = (draft.seaBearingDeg * Math.PI) / 180;
    const rayLenM = Math.max(parcelDepthM, parcelWidthM) * 0.95;
    const seaEndLat = lat + (Math.cos(seaRad) * rayLenM) / 111320;
    const seaEndLng =
      lng + (Math.sin(seaRad) * rayLenM) / (111320 * Math.cos((lat * Math.PI) / 180));
    L.polyline(
      [
        [lat, lng],
        [seaEndLat, seaEndLng],
      ],
      {
        color: '#0284c7',
        weight: 2,
        dashArray: '4 5',
        opacity: 0.9,
      },
    ).addTo(group);

    // Center marker dot
    L.circleMarker([lat, lng], {
      radius: 5,
      color: '#141413',
      weight: 2,
      fillColor: '#B8502A',
      fillOpacity: 1,
    }).addTo(group);
  }, [draft, config, previewConfig, gup.setbackPass, seaViewsByFloor, drawMode, drawingLatLngs]);

  const handleFinishPolygon = () => {
    if (drawingLatLngs.length < 3) return;
    const rawCenterLat = drawingLatLngs.reduce((s, p) => s + p[0], 0) / drawingLatLngs.length;
    const rawCenterLng = drawingLatLngs.reduce((s, p) => s + p[1], 0) / drawingLatLngs.length;
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos((rawCenterLat * Math.PI) / 180);

    // 1. Convert vertices to local meters around raw mean
    const rawPts: [number, number][] = drawingLatLngs.map(([plat, plng]) => [
      (plng - rawCenterLng) * mPerDegLng,
      -(plat - rawCenterLat) * mPerDegLat,
    ]);

    // 2. Compute true buildable inset polygon & shift building anchor directly to its centroid!
    const roadSetback = draft.roadSetbackM ?? 5.0;
    const insetPts = insetPolygonM(rawPts, draft.setbackM, 0, roadSetback);
    const anchorPts = insetPts.length >= 3 ? insetPts : rawPts;
    const shiftE = anchorPts.reduce((s, p) => s + p[0], 0) / anchorPts.length;
    const shiftS = anchorPts.reduce((s, p) => s + p[1], 0) / anchorPts.length;

    const cLat = rawCenterLat - shiftS / mPerDegLat;
    const cLng = rawCenterLng + shiftE / mPerDegLng;

    const worldPts: [number, number][] = rawPts.map(([we, ws]) => [
      Number((we - shiftE).toFixed(2)),
      Number((ws - shiftS).toFixed(2)),
    ]);

    // 3. Automatically align building rotation EXACTLY parallel to the parcel's street frontage edge!
    const alignedRotDeg = computeEdgeAlignedRotationDeg(worldPts, 0);

    const xs = worldPts.map((p) => p[0]);
    const zs = worldPts.map((p) => p[1]);
    const bbW = Math.max(10, Math.round(Math.max(...xs) - Math.min(...xs)));
    const bbD = Math.max(10, Math.round(Math.max(...zs) - Math.min(...zs)));

    setDrawMode(false);
    setDrawingLatLngs([]);

    // 4. Immediately compute GUP Auto-Fit so the building fits cleanly inside the real drawn parcel!
    const nextDraftForFit: SiteLocationConfig = {
      ...draft,
      lat: Number(cLat.toFixed(6)),
      lng: Number(cLng.toFixed(6)),
      parcelWidthM: bbW,
      parcelDepthM: bbD,
      parcelPolygonWorldM: worldPts,
      buildingRotationDeg: alignedRotDeg,
      roadSetbackM: roadSetback,
      roadEdgeIndex: 0,
    };
    const fit = computeGupAutoFit(config, nextDraftForFit);
    setPendingAutoFit(fit);

    const detected = detectZadarZone(cLat, cLng);
    void loadCoordinateTerrain(cLat, cLng, {
      cadastralMunicipality: detected.municipality,
      detectedZadarZone: detected.zone,
      parcelWidthM: bbW,
      parcelDepthM: bbD,
      parcelPolygonWorldM: worldPts,
      buildingRotationDeg: alignedRotDeg,
      roadSetbackM: roadSetback,
      roadEdgeIndex: 0,
    });
  };

  const handleSelectPreset = (preset: ZadarSitePreset) => {
    const map = mapRef.current;
    if (map) {
      map.flyTo([preset.lat, preset.lng], 17, { duration: 0.7 });
    }
    void loadCoordinateTerrain(
      preset.lat,
      preset.lng,
      {
        name: preset.name,
        cadastralMunicipality: preset.cadastralMunicipality,
        parcelNumber: preset.parcelNumber,
        parcelWidthM: preset.defaultParcelW,
        parcelDepthM: preset.defaultParcelD,
        buildingRotationDeg: preset.defaultRotationDeg,
        detectedZadarZone: preset.zone,
      },
      preset.fallbackElevationM,
      preset.fallbackSlopeDeg,
      preset.fallbackAspectDeg,
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    const res = await searchZadarLocation(searchQuery);
    setSearchResults(res);
    setSearching(false);
  };

  const handlePickSearchResult = (item: AddressSearchResult) => {
    setSearchResults([]);
    const shortName = item.displayName.split(',').slice(0, 2).join(', ');
    mapRef.current?.flyTo([item.lat, item.lng], 17, { duration: 0.7 });
    void loadCoordinateTerrain(item.lat, item.lng, { name: shortName });
  };

  const mainFacadeAzimuthDeg = (180 + draft.buildingRotationDeg + 360) % 360;

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1220px] h-[90vh] max-h-[820px] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* MODAL HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex items-center justify-between gap-4 bg-[#F6F5F1]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#141413] truncate">
                Stvarna lokacija i katastarska čestica — Zadar i Zadarska županija
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Kliknite na bilo koju česticu na karti ili upišite broj k.č. za automatski 1-klik DGU uvoz granica i GUP Auto-Fit
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/5 transition cursor-pointer shrink-0"
            title="Zatvori"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* MAIN SPLIT BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_390px] overflow-hidden">
          {/* LEFT: INTERACTIVE MAP CANVAS */}
          <div className="relative flex flex-col min-h-[300px] border-b lg:border-b-0 lg:border-r border-[#141413]/10 bg-[#EAE8E2]">
            {/* Top floating search + Zadar presets bar */}
            <div className="z-[450] p-3 bg-[#FCFBF8]/95 backdrop-blur-md border-b border-[#141413]/10 space-y-2">
              <div className="flex items-center gap-2">
                <form onSubmit={handleSearch} className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#7A7972] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Pretraži ulicu ili mjesto u Zadarskoj županiji (npr. Diklo, Sukošan, Ulica...)"
                    className="w-full h-8 pl-8 pr-20 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs text-[#141413] placeholder:text-[#7A7972] focus:outline-none focus:border-[#B8502A]"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    className="absolute right-1 top-1 h-6 px-2.5 rounded-[3px] bg-[#141413] text-[#F6F5F1] text-[10px] font-medium hover:bg-[#2b2a28] transition cursor-pointer disabled:opacity-50"
                  >
                    {searching ? '...' : 'Traži'}
                  </button>

                  {searchResults.length > 0 && (
                    <div className="absolute left-0 right-0 top-9 bg-[#FCFBF8] border border-[#141413]/15 rounded-[4px] shadow-lg overflow-hidden z-50">
                      {searchResults.map((r, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handlePickSearchResult(r)}
                          className="w-full text-left px-3 py-2 text-[11px] hover:bg-[#F6F5F1] border-b last:border-b-0 border-[#141413]/8 cursor-pointer flex items-center gap-2"
                        >
                          <MapPin className="w-3 h-3 text-[#B8502A] shrink-0" />
                          <span className="truncate">{r.displayName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {/* Base map style switcher */}
                <div className="hidden sm:flex items-center p-0.5 rounded-[4px] bg-[#EFECE6] border border-[#141413]/10 text-[10px]">
                  {(
                    [
                      ['satellite', 'Satelit'],
                      ['dof', 'DOF RH'],
                      ['light', 'Karta'],
                      ['osm', 'OSM'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setBaseStyle(id)}
                      className={`px-2 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                        baseStyle === id
                          ? 'bg-[#FCFBF8] text-[#141413] shadow-xs'
                          : 'text-[#53524D] hover:text-[#141413]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Irregular Polygon Draw Mode Button */}
                <button
                  type="button"
                  onClick={() => {
                    setDrawMode((v) => {
                      if (v) setDrawingLatLngs([]);
                      return !v;
                    });
                  }}
                  className={`h-8 px-2.5 rounded-[4px] border text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                    drawMode
                      ? 'bg-[#141413] text-[#FCFBF8] border-[#141413]'
                      : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15 hover:border-[#B8502A]'
                  }`}
                  title="Nacrtaj stvarni nepravilni oblik katastarske čestice klikanjem kuteva preko DGU linija"
                >
                  <PenTool className="w-3.5 h-3.5 text-[#B8502A]" />
                  <span className="hidden md:inline">
                    {drawMode ? 'Crtanje...' : 'Nacrtaj česticu'}
                  </span>
                </button>

                {/* Official ISPU PPU/GUP Spatial Plan GIS Layer Toggle */}
                <button
                  type="button"
                  onClick={() => setShowPpuWms((v) => !v)}
                  className={`h-8 px-2.5 rounded-[4px] border text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                    showPpuWms
                      ? 'bg-[#1B6B40] text-[#FCFBF8] border-[#1B6B40]'
                      : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15 hover:bg-[#EFECE6]'
                  }`}
                  title="Prikaži službeni ISPU prostorni plan namjene površina (PPUG Zadar / općine Zadarske županije)"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">PPU/GUP</span>
                </button>

                {/* DGU Katastar RH WMS Toggle */}
                <button
                  type="button"
                  onClick={() => setShowCadastreWms((v) => !v)}
                  className={`h-8 px-2.5 rounded-[4px] border text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                    showCadastreWms
                      ? 'bg-[#B8502A] text-[#FCFBF8] border-[#B8502A]'
                      : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/15 hover:bg-[#EFECE6]'
                  }`}
                  title="Prikaži službeni sloj granica katastarskih čestica (DGU INSPIRE WMS)"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Katastar RH</span>
                </button>
              </div>

              {/* 1-Klik DGU Katastar Auto-Import Bar (Search by k.č. + k.o. & Click-to-Import toggle) */}
              <form
                onSubmit={(e) => void handleSearchDguParcel(e)}
                className="flex flex-wrap items-center gap-1.5 pt-0.5"
              >
                <div className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.06em] text-[#B8502A] font-semibold shrink-0">
                  <Wand2 className="w-3 h-3" />
                  <span>DGU 1-Klik:</span>
                </div>
                <select
                  value={dguKoCode}
                  onChange={(e) => setDguKoCode(e.target.value)}
                  className="h-7 px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[11px] text-[#141413] focus:outline-none focus:border-[#B8502A] max-w-[195px]"
                  title="Odaberi katastarsku općinu (k.o.) za pretragu po broju čestice"
                >
                  <option value="auto">Auto (k.o. na karti)</option>
                  {ZADAR_KATASTARSKE_OPCINE.map((ko) => (
                    <option key={ko.regNum} value={ko.regNum}>
                      {ko.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={dguParcelQuery}
                  onChange={(e) => setDguParcelQuery(e.target.value)}
                  placeholder="Broj k.č. (npr. 1775 ili 337/2)"
                  className="h-7 w-[165px] sm:w-[185px] px-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[11px] font-mono text-[#141413] placeholder:text-[#7A7972] focus:outline-none focus:border-[#B8502A]"
                />
                <button
                  type="submit"
                  disabled={importingDgu}
                  className="h-7 px-2.5 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4221] text-white text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 shrink-0"
                  title="Pronađi česticu u službenom DGU Katastru RH, iscrta granice i pokrene GUP Auto-Fit"
                >
                  {importingDgu ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>{importingDgu ? 'Učitavam...' : 'Uvezi k.č.'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAutoImportDguOnClick((v) => !v)}
                  className={`h-7 px-2 rounded-[4px] border text-[10.5px] font-medium flex items-center gap-1 transition cursor-pointer ml-auto shrink-0 ${
                    autoImportDguOnClick
                      ? 'bg-[#1B6B40]/12 text-[#1B6B40] border-[#1B6B40]/35'
                      : 'bg-[#F6F5F1] text-[#7A7972] border-[#141413]/15 hover:text-[#141413]'
                  }`}
                  title="Kada je uključeno, klik na bilo koju česticu na karti automatski učitava službene DGU granice"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      autoImportDguOnClick ? 'bg-[#1B6B40]' : 'bg-[#7A7972]'
                    }`}
                  />
                  <span>Klik = DGU auto-uvoz</span>
                </button>
              </form>

              {dguNotice && (
                <div
                  className={`px-2.5 py-1.5 rounded-[4px] text-[10.5px] flex items-center justify-between gap-2 border ${
                    dguNotice.type === 'success'
                      ? 'bg-[#1B6B40]/10 border-[#1B6B40]/25 text-[#14532d]'
                      : 'bg-[#B42318]/8 border-[#B42318]/25 text-[#991b1b]'
                  }`}
                >
                  <span className="truncate">{dguNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setDguNotice(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Quick Zadar County presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#7A7972] shrink-0">
                  Brzi odabir:
                </span>
                {ZADAR_SITE_PRESETS.map((p) => {
                  const active = draft.name === p.name;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPreset(p)}
                      className={`px-2 py-0.5 rounded-[3px] text-[10.5px] font-medium border whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                          : 'bg-[#F6F5F1] text-[#53524D] border-[#141413]/12 hover:border-[#141413]/35 hover:text-[#141413]'
                      }`}
                    >
                      {p.name.replace('Zadar — ', '')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Leaflet Map Mount */}
            <div className="relative flex-1 min-h-0">
              <div ref={mapContainerRef} className="w-full h-full" />

              {/* Map Legend Overlay */}
              <div className="pointer-events-none absolute top-3 left-3 z-[400] bg-[#FCFBF8]/92 backdrop-blur-md border border-[#141413]/15 rounded-[4px] px-2.5 py-2 text-[10px] space-y-1 shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#D9825B] border-b border-dashed border-[#D9825B]" />
                  <span>Međa čestice ({draft.parcelWidthM}×{draft.parcelDepthM} m)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-1 bg-[#B8502A] rounded-[1px]" />
                  <span>Glavno pročelje ({mainFacadeAzimuthDeg}° {getCompassDirectionHr(mainFacadeAzimuthDeg)})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#0284c7]" />
                  <span>Smjer mora ({draft.seaBearingDeg}° · {draft.distanceToSeaKm} km)</span>
                </div>
                {showPpuWms && (
                  <div className="pt-1.5 mt-1 border-t border-[#141413]/12 pointer-events-auto space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono text-[#53524D]">
                      <span>ISPU PPU sloj</span>
                      <span>{Math.round(ppuOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={0.85}
                      step={0.05}
                      value={ppuOpacity}
                      onChange={(e) => setPpuOpacity(Number(e.target.value))}
                      className="w-full accent-[#1B6B40] cursor-pointer"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 text-[9px] text-[#53524D]">
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#F3D24F]" />S</span>
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#E88B48]" />M1</span>
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#DC4C64]" />T1</span>
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#8E6AB8]" />K</span>
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#C5D88A]" />P2</span>
                      <span className="flex items-center gap-0.5"><i className="w-2 h-2 rounded-[1px] inline-block bg-[#4DA663]" />Z/Š</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Guided Prompt Banner when using generic rectangle instead of real parcel corners */}
              {!drawMode && !(draft.parcelPolygonWorldM && draft.parcelPolygonWorldM.length >= 3) && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[450] bg-[#FCFBF8]/95 backdrop-blur-md border border-[#141413]/18 text-[#141413] px-3.5 py-2 rounded-[5px] shadow-lg flex flex-wrap items-center gap-2 text-[11px] max-w-[94%]">
                  <span className="text-[#53524D]">
                    Klikni na bilo koju česticu na karti za 1-klik DGU auto-uvoz:
                  </span>
                  <button
                    type="button"
                    disabled={importingDgu}
                    onClick={() => void handleAutoImportAtPoint(draft.lat, draft.lng, true)}
                    className="px-2.5 py-1 rounded-[3px] bg-[#1B6B40] hover:bg-[#155a35] text-white font-semibold flex items-center gap-1.5 cursor-pointer transition shrink-0 disabled:opacity-60"
                  >
                    {importingDgu ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Wand2 className="w-3 h-3" />
                    )}
                    Učitaj DGU česticu ovdje
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawingLatLngs([]);
                      setDrawMode(true);
                    }}
                    className="px-2.5 py-1 rounded-[3px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/20 text-[#141413] font-medium flex items-center gap-1.5 cursor-pointer transition shrink-0"
                  >
                    <PenTool className="w-3 h-3 text-[#B8502A]" />
                    Nacrtaj ručno
                  </button>
                </div>
              )}

              {/* Quick Align-to-Edge action bar once real polygon is loaded or drawn */}
              {!drawMode && draft.parcelPolygonWorldM && draft.parcelPolygonWorldM.length >= 3 && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[450] bg-[#FCFBF8]/95 backdrop-blur-md border border-[#141413]/18 text-[#141413] px-3 py-1.5 rounded-[5px] shadow-lg flex flex-wrap items-center gap-2 text-[11px] max-w-[94%]">
                  <span className="text-[#1B6B40] font-semibold">
                    k.č. {draft.parcelNumber} ({draft.parcelPolygonWorldM.length} kuteva · {gup.parcelAreaM2} m²)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => {
                        const len = Math.max(1, p.parcelPolygonWorldM?.length ?? 1);
                        const nextEdge = ((p.roadEdgeIndex ?? 0) + 1) % len;
                        return {
                          ...p,
                          roadEdgeIndex: nextEdge,
                          buildingRotationDeg: computeEdgeAlignedRotationDeg(
                            p.parcelPolygonWorldM ?? [],
                            nextEdge,
                          ),
                        };
                      })
                    }
                    className="px-2 py-0.5 rounded-[3px] bg-[#141413] text-[#F6F5F1] hover:bg-[#2b2a28] font-medium cursor-pointer transition"
                    title="Okreni kuću paralelno sa sljedećom međom čestice"
                  >
                    Poravnaj uz rub #{(draft.roadEdgeIndex ?? 0) + 1} ↻
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawingLatLngs([]);
                      setDrawMode(true);
                    }}
                    className="px-2 py-0.5 rounded-[3px] border border-[#141413]/20 hover:border-[#B8502A] text-[#53524D] hover:text-[#141413] cursor-pointer transition"
                  >
                    Nacrtaj ručno
                  </button>
                </div>
              )}

              {/* Interactive Polygon Drawing Floating Action Bar */}
              {drawMode && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[450] bg-[#141413] text-[#FCFBF8] px-3.5 py-2 rounded-[5px] shadow-lg flex flex-wrap items-center gap-2.5 text-[11px] max-w-[92%]">
                  <span className="flex items-center gap-1.5">
                    <PenTool className="w-3.5 h-3.5 text-[#D9825B]" />
                    <span>
                      Klikni kuteve čestice ({drawingLatLngs.length} toč.)
                    </span>
                  </span>
                  {drawingLatLngs.length >= 3 && (
                    <button
                      type="button"
                      onClick={handleFinishPolygon}
                      className="px-2.5 py-1 rounded-[3px] bg-[#1B6B40] hover:bg-[#155a35] text-white font-semibold cursor-pointer transition"
                    >
                      Završi i poravnaj kuću ✓
                    </button>
                  )}
                  {drawingLatLngs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDrawingLatLngs((p) => p.slice(0, -1))}
                      className="px-2 py-1 rounded-[3px] bg-white/15 hover:bg-white/25 cursor-pointer"
                    >
                      Natrag
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawMode(false);
                      setDrawingLatLngs([]);
                    }}
                    className="px-2 py-1 rounded-[3px] text-white/75 hover:text-white cursor-pointer"
                  >
                    Odustani
                  </button>
                </div>
              )}

              {/* Loading DGU / DEM + OSM spinner badge */}
              {(importingDgu || loadingTerrain) && (
                <div className="absolute top-3 right-3 z-[400] bg-[#141413] text-[#F6F5F1] px-2.5 py-1.5 rounded-[4px] text-[11px] flex items-center gap-1.5 shadow">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D9825B]" />
                  {importingDgu
                    ? 'Učitavam službene DGU granice čestice...'
                    : 'Učitavam DEM reljef, OSM i PPU zonu...'}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: CADASTRAL, ORIENTATION, TERRAIN & GUP INSPECTOR */}
          <div className="overflow-y-auto px-5 py-4 space-y-5 bg-[#FCFBF8]">
            {/* 1. Cadastral Metadata */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                  Katastarska čestica
                </span>
                <a
                  href={`https://oss.uredjenazemlja.hr/map?lat=${draft.lat}&lng=${draft.lng}&zoom=18`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10.5px] font-medium text-[#B8502A] hover:underline flex items-center gap-1"
                >
                  Uređena zemlja
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div>
                <label className="block text-[10.5px] text-[#53524D] mb-1">Naziv lokacije</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs focus:outline-none focus:border-[#B8502A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">
                    Katastarska općina
                  </label>
                  <input
                    type="text"
                    value={draft.cadastralMunicipality}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, cadastralMunicipality: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs focus:outline-none focus:border-[#B8502A]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#53524D] mb-1">Broj čestice (k.č.)</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={draft.parcelNumber}
                      onChange={(e) => setDraft((p) => ({ ...p, parcelNumber: e.target.value }))}
                      className="w-full h-8 px-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs font-mono focus:outline-none focus:border-[#B8502A]"
                    />
                    <button
                      type="button"
                      disabled={importingDgu}
                      onClick={() =>
                        void handleSearchDguParcel(
                          undefined,
                          draft.parcelNumber,
                          draft.cadastralMunicipality || 'auto',
                        )
                      }
                      className="h-8 px-2 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4221] text-white text-[10px] font-semibold shrink-0 cursor-pointer transition disabled:opacity-60 flex items-center gap-1"
                      title="Automatski učitaj granice ove čestice iz DGU Katastra RH"
                    >
                      {importingDgu ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Wand2 className="w-3 h-3" />
                      )}
                      <span>DGU</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10.5px] font-mono text-[#7A7972] bg-[#F6F5F1] px-2.5 py-1.5 rounded-[4px] border border-[#141413]/8">
                <span>
                  {draft.lat.toFixed(5)}° N, {draft.lng.toFixed(5)}° E
                </span>
                <span className="text-[#B8502A] font-semibold">
                  {ZADAR_ZONES[draft.detectedZadarZone].name.split('(')[0].trim()}
                </span>
              </div>

              {onOpenParcelAdvisor && (
                <button
                  type="button"
                  onClick={() => onOpenParcelAdvisor(draft, { syncSlope, syncZoneAndClimate })}
                  className="w-full py-2 px-3 rounded-[5px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-semibold flex items-center justify-between gap-2 transition cursor-pointer shadow-xs"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#D9825B] shrink-0" />
                    <span>Automatski Elaborat izvodljivosti + 3 gotove 3D varijante</span>
                  </span>
                  <span className="font-mono text-[9.5px] px-1.5 py-0.5 rounded-[3px] bg-[#B8502A] text-white shrink-0">
                    1-KLIK
                  </span>
                </button>
              )}

              {onOpenSubdivision && (
                <button
                  type="button"
                  onClick={() => onOpenSubdivision(draft)}
                  className="w-full py-1.5 px-3 rounded-[5px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/18 hover:border-[#B8502A] text-[#141413] text-[11px] font-medium flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-[#B8502A] shrink-0" />
                    <span>Parcelacija (2–4 vile) ili Okrupnjavanje 2 čestice</span>
                  </span>
                  <span className="font-mono text-[9.5px] text-[#7A7972] shrink-0">U</span>
                </button>
              )}
            </section>

            {/* 1b. OFFICIAL PPU / GUP ZADAR & COUNTY SPATIAL PLANNING GIS ZONE */}
            {(() => {
              const activeZone =
                draft.ppuZoning ??
                buildPpuZoningInfo(
                  'S',
                  resolveIspuMunicipality(draft.lat, draft.lng),
                  draft.distanceToSeaKm,
                  'zadar-gis-model',
                  'Očitavam službeni ISPU prostorni plan...',
                );
              const rule = PPU_ZONE_RULES[activeZone.zoneCode];
              const handleSelectManualZone = (code: PpuZoneCode) => {
                const muni = resolveIspuMunicipality(draft.lat, draft.lng);
                const next = buildPpuZoningInfo(
                  code,
                  muni,
                  draft.distanceToSeaKm,
                  'manual-override',
                  `Ručno potvrđena zona ${PPU_ZONE_RULES[code].shortLabel} prema službenom planu ${muni.planTitle}.`,
                  activeZone.sampledRgb,
                );
                setPendingAutoFit(null);
                setDraft((p) => ({
                  ...p,
                  ppuZoning: next,
                  setbackM: next.minSetbackM,
                  roadSetbackM: next.minRoadSetbackM,
                }));
              };

              return (
                <section className="space-y-2.5 pt-3 border-t border-[#141413]/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#1B6B40]" />
                      PPU / GUP Prostorni plan (GIS)
                    </span>
                    <a
                      href="https://ispu.mgipu.hr/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-medium text-[#1B6B40] hover:underline flex items-center gap-1"
                    >
                      ISPU RH
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>

                  {/* Active Zone Verdict Banner */}
                  <div
                    className={`p-2.5 rounded-[4px] border space-y-1.5 ${
                      activeZone.isBuildable
                        ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/25'
                        : 'bg-[#B42318]/[0.08] border-[#B42318]/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="px-2 py-0.5 rounded-[3px] font-mono text-xs font-bold shrink-0 border border-black/15"
                          style={{
                            backgroundColor: rule.colorHex,
                            color: rule.textColorHex,
                          }}
                        >
                          {rule.shortLabel}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#141413] truncate">
                            {rule.fullName}
                          </div>
                          <div className="text-[10px] text-[#53524D] truncate">
                            {activeZone.planTitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded-[3px] text-[9.5px] font-mono font-semibold shrink-0 ${
                          activeZone.isBuildable
                            ? 'bg-[#1B6B40] text-white'
                            : 'bg-[#B42318] text-white'
                        }`}
                      >
                        {activeZone.isBuildable ? 'GRAĐEVINSKO' : 'ZABRANA'}
                      </span>
                    </div>

                    <p className="text-[10.5px] text-[#53524D] leading-snug">
                      {rule.legalNote}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[9.5px] font-mono">
                      <span className="px-1.5 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/12 text-[#53524D]">
                        Vijenac ≤ {activeZone.maxEaveHeightM} m · Max {activeZone.maxFloors} et.
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/12 text-[#53524D]">
                        Zelenilo ≥ {activeZone.minGreenPct}%
                      </span>
                      {activeZone.isProtectedCoastalBeltZop && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0284c7]/15 text-[#0369a1] font-semibold">
                          ZOP 100 m (obalni pojas)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 1-Click Zone Selector / Override synced to official ISPU color legend */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[9.5px] text-[#7A7972]">
                      <span>Potvrdi ili usporedi zonu s ISPU karte:</span>
                      <span className="font-mono">
                        {activeZone.detectionSource === 'ispu-wms+osm'
                          ? 'ISPU + OSM'
                          : activeZone.detectionSource === 'ispu-wms'
                            ? 'ISPU WMS'
                            : activeZone.detectionSource === 'manual-override'
                              ? 'Ručno'
                              : 'GIS model'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        ['S', 'M1', 'M2', 'T1', 'T2', 'K', 'Z', 'P2', 'S_SUMA'] as PpuZoneCode[]
                      ).map((code) => {
                        const r = PPU_ZONE_RULES[code];
                        const isSel = activeZone.zoneCode === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleSelectManualZone(code)}
                            title={r.fullName}
                            className={`px-1.5 py-1 rounded-[3px] text-[10px] font-mono font-semibold flex items-center justify-center gap-1 border transition cursor-pointer ${
                              isSel
                                ? 'border-[#141413] bg-[#141413] text-[#F6F5F1]'
                                : 'border-[#141413]/12 bg-[#F6F5F1] text-[#141413] hover:border-[#141413]/40'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-[1px] shrink-0 border border-black/20"
                              style={{ backgroundColor: r.colorHex }}
                            />
                            <span>{r.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* 1c. OFFICIAL DGU EXISTING BUILDINGS ON PARCEL (DKP_ZGRADE — Demolition / Reconstruction / Legalization) */}
            {draft.existingBuildingsChecked && (() => {
              const existing = draft.existingDguBuildings ?? [];
              const demo = computeDemolitionAndReconstructionAnalysis(
                existing,
                gup.parcelAreaM2,
                ZADAR_ZONES[draft.detectedZadarZone].municipalFeeEurM3,
              );
              return (
                <section className="space-y-2 pt-3 border-t border-[#141413]/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#B42318]" />
                      Postojeće zgrade na čestici (DGU DKP)
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-[3px] text-[9.5px] font-mono font-semibold ${
                        demo.buildingCount === 0
                          ? 'bg-[#1B6B40]/15 text-[#1B6B40]'
                          : 'bg-[#B42318]/15 text-[#B42318]'
                      }`}
                    >
                      {demo.buildingCount === 0
                        ? 'ČISTA PARCELA (0)'
                        : `${demo.buildingCount} OBJ. · ${demo.totalFootprintM2} m²`}
                    </span>
                  </div>

                  {demo.buildingCount === 0 ? (
                    <div className="p-2.5 rounded-[4px] bg-[#1B6B40]/[0.06] border border-[#1B6B40]/25 text-[11px] text-[#14532d]">
                      {demo.summaryText}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-[4px] bg-[#B42318]/[0.05] border border-[#B42318]/25 space-y-2 text-[11px]">
                      <div className="space-y-1">
                        {existing.map((b, i) => (
                          <div
                            key={b.id || i}
                            className="flex items-center justify-between gap-2 bg-[#FCFBF8] px-2 py-1 rounded-[3px] border border-[#141413]/10"
                          >
                            <span className="font-medium text-[#141413] truncate">
                              {b.buildingNature}
                            </span>
                            <span className="font-mono font-semibold text-[#B42318] shrink-0">
                              {b.footprintAreaM2} m²
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                        <div className="p-2 rounded-[3px] bg-[#FCFBF8] border border-[#141413]/10">
                          <div className="text-[9.5px] text-[#7A7972]">Rušenje + odvoz šute</div>
                          <div className="font-mono font-bold text-[#B42318] mt-0.5">
                            ~{demo.demolitionAndDisposalEur.toLocaleString('hr-HR')} €
                          </div>
                          <div className="text-[9px] text-[#53524D]">
                            ~{demo.estimatedDemolitionVolumeM3} m³ + projekt uklanjanja
                          </div>
                        </div>
                        <div className="p-2 rounded-[3px] bg-[#FCFBF8] border border-[#141413]/10">
                          <div className="text-[9.5px] text-[#7A7972]">Kredit za komunalni</div>
                          <div className="font-mono font-bold text-[#1B6B40] mt-0.5">
                            −{demo.municipalContributionCreditEur.toLocaleString('hr-HR')} €
                          </div>
                          <div className="text-[9px] text-[#53524D]">
                            Odbitak legalnog volumena!
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-[#B42318]/15 text-[10.5px] font-mono">
                        <span className="text-[#53524D]">
                          Postojeći k_ig = <strong>{demo.existingKig}</strong>
                        </span>
                        <span
                          className={
                            demo.netBudgetImpactEur <= 0
                              ? 'text-[#1B6B40] font-semibold'
                              : 'text-[#B42318] font-semibold'
                          }
                        >
                          Neto: {demo.netBudgetImpactEur > 0 ? '+' : ''}
                          {demo.netBudgetImpactEur.toLocaleString('hr-HR')} €
                        </span>
                      </div>
                    </div>
                  )}
                </section>
              );
            })()}

            {/* 2. Real Terrain & Sea View Readout */}
            <section className="space-y-2 pt-3 border-t border-[#141413]/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Mountain className="w-3.5 h-3.5 text-[#B8502A]" />
                  Učitani reljef i pogled na more
                </span>
                <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-[#F6F5F1] border border-[#141413]/10 text-[#53524D]">
                  {draft.elevationGrid?.source === 'open-meteo-dem'
                    ? 'Copernicus DEM'
                    : 'ZD Reljef'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                  <div className="text-[10px] text-[#7A7972]">Nadmorska visina</div>
                  <div className="text-sm font-mono font-semibold tabular-nums mt-0.5">
                    {draft.elevationM} m n.v.
                  </div>
                </div>
                <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8">
                  <div className="text-[10px] text-[#7A7972]">Stvarni nagib terena</div>
                  <div className="text-sm font-mono font-semibold tabular-nums mt-0.5">
                    {draft.realSlopeDeg}°{' '}
                    <span className="text-[10.5px] font-normal text-[#53524D]">
                      (pad → {getCompassDirectionHr(draft.slopeAspectDeg)})
                    </span>
                  </div>
                </div>
                <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/8 col-span-2 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-[#7A7972] flex items-center gap-1">
                      <Waves className="w-3 h-3 text-[#0284c7]" />
                      Jadransko more / Zadarski kanal
                    </div>
                    <div className="text-xs font-medium mt-0.5">
                      Udaljenost{' '}
                      <span className="font-mono font-semibold">{draft.distanceToSeaKm} km</span> ·
                      smjer{' '}
                      <span className="font-mono font-semibold">
                        {draft.seaBearingDeg}° {getCompassDirectionHr(draft.seaBearingDeg)}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-[3px] font-semibold ${
                      draft.hasSeaView
                        ? 'bg-[#0284c7]/12 text-[#0369a1]'
                        : 'bg-[#141413]/6 text-[#53524D]'
                    }`}
                  >
                    {draft.hasSeaView ? 'Pogled more' : 'Zaleđe'}
                  </span>
                </div>
              </div>

              {/* Real OSM Neighbor Context + Sea View by Floor Preview */}
              <div className="p-2.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-[#141413]">
                    <input
                      type="checkbox"
                      checked={draft.showNeighborsIn3D !== false}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, showNeighborsIn3D: e.target.checked }))
                      }
                      className="accent-[#B8502A]"
                    />
                    <Building2 className="w-3.5 h-3.5 text-[#B8502A]" />
                    <span>
                      Susjedne zgrade u 3D ({draft.neighborBuildings?.length ?? 0})
                    </span>
                  </label>
                  <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-[#FCFBF8] border border-[#141413]/10 text-[#53524D]">
                    {draft.neighborSource === 'osm-overpass' ? 'OSM uživo' : 'Kontekst ZD'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#141413]/8">
                  <span className="text-[10.5px] text-[#53524D]">3D podloga terena:</span>
                  <div className="flex items-center gap-1 text-[10px]">
                    {(
                      [
                        ['orthophoto', 'Ortofoto'],
                        ['map', 'Karta'],
                        ['grass', 'Trava'],
                      ] as const
                    ).map(([mId, mLbl]) => (
                      <button
                        key={mId}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, terrainTextureMode: mId }))}
                        className={`px-2 py-0.5 rounded-[3px] font-medium cursor-pointer transition ${
                          (draft.terrainTextureMode ?? 'orthophoto') === mId
                            ? 'bg-[#141413] text-[#F6F5F1]'
                            : 'bg-[#FCFBF8] text-[#53524D] border border-[#141413]/12 hover:text-[#141413]'
                        }`}
                      >
                        {mLbl}
                      </button>
                    ))}
                  </div>
                </div>

                {seaViewsByFloor.length > 0 && (
                  <div className="space-y-1 pt-1.5 border-t border-[#141413]/8">
                    <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#7A7972]">
                      Pogled na more po etažama (preko susjeda)
                    </div>
                    {seaViewsByFloor.slice(0, 4).map((fl) => (
                      <div key={fl.floorIndex} className="flex items-center gap-2 text-[10.5px]">
                        <span className="w-20 text-[#53524D] truncate">{fl.floorLabel}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-[#141413]/10 overflow-hidden">
                          <div
                            className={`h-full ${
                              fl.status === 'panoramic'
                                ? 'bg-[#0284c7]'
                                : fl.status === 'partial'
                                  ? 'bg-[#D9825B]'
                                  : 'bg-[#B42318]'
                            }`}
                            style={{ width: `${fl.openSeaViewPct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono font-semibold text-[#141413]">
                          {fl.openSeaViewPct}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 3. Building Orientation Relative to North & Sea */}
            <section className="space-y-2.5 pt-3 border-t border-[#141413]/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#B8502A]" />
                  Orijentacija objekta (Sjever / More)
                </span>
                <span className="text-xs font-mono font-semibold tabular-nums text-[#B8502A]">
                  {draft.buildingRotationDeg}°
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={355}
                step={5}
                value={draft.buildingRotationDeg}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, buildingRotationDeg: Number(e.target.value) }))
                }
                className="w-full accent-[#B8502A] cursor-pointer"
              />

              <div className="text-[11px] text-[#53524D] flex items-center justify-between">
                <span>Glavno stakleno pročelje gleda na:</span>
                <strong className="font-mono text-[#141413]">
                  {mainFacadeAzimuthDeg}° · {getCompassFullHr(mainFacadeAzimuthDeg)}
                </strong>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      buildingRotationDeg: Math.round(((p.seaBearingDeg - 180 + 360) % 360) / 5) * 5,
                    }))
                  }
                  className="py-1.5 px-2 rounded-[4px] bg-[#0284c7]/10 hover:bg-[#0284c7]/18 text-[#0369a1] text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Waves className="w-3 h-3" />
                  Prema moru
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, buildingRotationDeg: 0 }))}
                  className="py-1.5 px-2 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/12 text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Navigation className="w-3 h-3" />
                  Čisti jug
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      buildingRotationDeg:
                        Math.round(((p.slopeAspectDeg - 180 + 360) % 360) / 5) * 5,
                    }))
                  }
                  className="py-1.5 px-2 rounded-[4px] bg-[#F6F5F1] hover:bg-[#EFECE6] border border-[#141413]/12 text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Mountain className="w-3 h-3" />
                  Niz padinu
                </button>
              </div>
            </section>

            {/* 4. Parcel Dimensions, Irregular Polygon & GUP Zadar Auto-Fit */}
            <section className="space-y-2.5 pt-3 border-t border-[#141413]/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                  {draft.parcelPolygonWorldM
                    ? `Poligon čestice (${draft.parcelPolygonWorldM.length} kuteva)`
                    : 'Dimenzije čestice & GUP Zadar'}
                </span>
                <span className="text-xs font-mono font-semibold">{gup.parcelAreaM2} m²</span>
              </div>

              {draft.parcelPolygonWorldM && draft.parcelPolygonWorldM.length >= 3 ? (
                <div className="p-2.5 rounded-[4px] bg-[#B8502A]/[0.06] border border-[#B8502A]/25 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span>
                      Opseg:{' '}
                      <strong className="font-mono">
                        {computePolygonPerimeterM(draft.parcelPolygonWorldM)} m
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, parcelPolygonWorldM: undefined }))
                      }
                      className="text-[10.5px] text-[#53524D] hover:text-[#B42318] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Vrati pravokutnik
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span className="text-[9.5px] text-[#53524D] block">Međa susj.</span>
                      <input
                        type="number"
                        min={2}
                        max={6}
                        step={0.5}
                        value={draft.setbackM}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, setbackM: Number(e.target.value) || 3 }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <span className="text-[9.5px] text-[#0369a1] block">Ulica (plavo)</span>
                      <input
                        type="number"
                        min={3}
                        max={10}
                        step={0.5}
                        value={draft.roadSetbackM ?? 5}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, roadSetbackM: Number(e.target.value) || 5 }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#FCFBF8] border border-[#141413]/15 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <span className="text-[9.5px] text-[#53524D] block">Ulična strana</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            roadEdgeIndex:
                              ((p.roadEdgeIndex ?? 0) + 1) %
                              Math.max(1, p.parcelPolygonWorldM?.length ?? 1),
                          }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#141413]/15 font-mono text-[10.5px] cursor-pointer"
                      >
                        Rub #{(draft.roadEdgeIndex ?? 0) + 1} ↻
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-[#53524D] mb-0.5">
                      <span>Širina</span>
                      <span className="font-mono font-semibold">{draft.parcelWidthM}m</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={50}
                      step={1}
                      value={draft.parcelWidthM}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, parcelWidthM: Number(e.target.value) }))
                      }
                      className="w-full accent-[#141413] cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-[#53524D] mb-0.5">
                      <span>Duljina</span>
                      <span className="font-mono font-semibold">{draft.parcelDepthM}m</span>
                    </div>
                    <input
                      type="range"
                      min={16}
                      max={60}
                      step={1}
                      value={draft.parcelDepthM}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, parcelDepthM: Number(e.target.value) }))
                      }
                      className="w-full accent-[#141413] cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-[#53524D] mb-0.5">
                      <span>Međa</span>
                      <span className="font-mono font-semibold">{draft.setbackM}m</span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={6}
                      step={0.5}
                      value={draft.setbackM}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, setbackM: Number(e.target.value) }))
                      }
                      className="w-full accent-[#141413] cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {/* 1-Click GUP Zadar Auto-Fit Optimizer */}
              <button
                type="button"
                disabled={!gup.isBuildable}
                onClick={() => {
                  setPendingAutoFit(autoFitPreview);
                  setDraft((p) => ({
                    ...p,
                    buildingRotationDeg: autoFitPreview.buildingRotationDeg,
                  }));
                }}
                className={`w-full py-2 px-3 rounded-[4px] border text-[11px] font-medium flex items-center justify-between transition ${
                  !gup.isBuildable
                    ? 'bg-[#B42318]/10 text-[#B42318] border-[#B42318]/30 cursor-not-allowed'
                    : pendingAutoFit
                      ? 'bg-[#1B6B40] text-white border-[#1B6B40] cursor-pointer'
                      : 'bg-[#F6F5F1] hover:bg-[#EFECE6] border-[#B8502A]/40 text-[#141413] cursor-pointer'
                }`}
                title="Automatski izračunava najveću dopuštenu zgradu prema aktivnoj PPU/GUP zoni"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles
                    className={`w-3.5 h-3.5 ${!gup.isBuildable ? 'text-[#B42318]' : pendingAutoFit ? 'text-white' : 'text-[#B8502A]'}`}
                  />
                  {!gup.isBuildable
                    ? 'Izvan građevinskog — Auto-Fit blokiran'
                    : pendingAutoFit
                      ? `GUP Auto-Fit aktivan (${pendingAutoFit.widthM}×${pendingAutoFit.lengthM} m · ${pendingAutoFit.floors} et.)`
                      : `GUP Auto-Fit (${draft.ppuZoning?.zoneCode ?? 'S'}): Maks. zgrada`}
                </span>
                {gup.isBuildable && (
                  <span className="font-mono text-[10px] opacity-85">
                    {autoFitPreview.grossAreaM2} m² BGP
                  </span>
                )}
              </button>

              <div className="grid grid-cols-5 gap-1 text-center">
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    gup.kigPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px] font-mono">k_ig</div>
                  <div className="text-[11px] font-mono font-semibold">{gup.kig}</div>
                  <div className="text-[8.5px] opacity-80">≤ {gup.kigLimit}</div>
                </div>
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    gup.kisPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px] font-mono">k_is</div>
                  <div className="text-[11px] font-mono font-semibold">{gup.kis}</div>
                  <div className="text-[8.5px] opacity-80">≤ {gup.kisLimit}</div>
                </div>
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    gup.eavePass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px] font-mono">Vijenac</div>
                  <div className="text-[11px] font-mono font-semibold">{gup.eaveHeightM}m</div>
                  <div className="text-[8.5px] opacity-80">≤ {gup.eaveHeightLimitM}m</div>
                </div>
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    gup.setbackPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#B42318]/[0.06] border-[#B42318]/25 text-[#B42318]'
                  }`}
                >
                  <div className="text-[9px] font-mono">Međa</div>
                  <div className="text-[11px] font-mono font-semibold">{gup.minSetbackActualM}m</div>
                  <div className="text-[8.5px] opacity-80">≥ {draft.setbackM}m</div>
                </div>
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    gup.greenPass
                      ? 'bg-[#1B6B40]/[0.06] border-[#1B6B40]/20 text-[#1B6B40]'
                      : 'bg-[#9A5807]/[0.06] border-[#9A5807]/25 text-[#9A5807]'
                  }`}
                >
                  <div className="text-[9px] font-mono">Zelenilo</div>
                  <div className="text-[11px] font-mono font-semibold">{gup.greenSharePct}%</div>
                  <div className="text-[8.5px] opacity-80">≥ {gup.greenLimitPct}%</div>
                </div>
              </div>
            </section>

            {/* 5. Sync options */}
            <section className="space-y-2 pt-3 border-t border-[#141413]/10 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncSlope}
                  onChange={(e) => setSyncSlope(e.target.checked)}
                  className="mt-0.5 accent-[#B8502A]"
                />
                <span className="text-[11px] text-[#53524D] leading-snug">
                  Uskladi nagib terena (<strong className="text-[#141413]">{draft.realSlopeDeg}°</strong>) u statičkom proračunu i 3D modelu
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncZoneAndClimate}
                  onChange={(e) => setSyncZoneAndClimate(e.target.checked)}
                  className="mt-0.5 accent-[#B8502A]"
                />
                <span className="text-[11px] text-[#53524D] leading-snug">
                  Automatski postavi Zadar zonu komunalnog doprinosa (
                  <strong className="text-[#141413]">
                    {ZADAR_ZONES[draft.detectedZadarZone].municipalFeeEurM3.toFixed(2)} €/m³
                  </strong>
                  ), obalnu klimu i seizmiku Dalmacije
                </span>
              </label>
            </section>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {config.siteLocation && (
              <button
                type="button"
                onClick={() => {
                  onClearSite();
                  onClose();
                }}
                className="text-xs text-[#7A7972] hover:text-[#B42318] transition cursor-pointer"
              >
                Ukloni stvarnu lokaciju
              </button>
            )}
            <span className="text-[11px] text-[#7A7972] hidden sm:inline">
              Simulacija sunca koristit će točnu geografsku širinu ({draft.lat.toFixed(3)}° N) i zakret ({draft.buildingRotationDeg}°)
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[#141413]/15 text-xs font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#EFECE6] transition cursor-pointer"
            >
              Odustani
            </button>
            {onOpenParcelAdvisor && (
              <button
                type="button"
                onClick={() => {
                  onOpenParcelAdvisor(draft, { syncSlope, syncZoneAndClimate });
                }}
                className="px-3.5 py-2 rounded-[4px] bg-[#B8502A] hover:bg-[#9c4120] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                title="Generiraj automatski elaborat izvodljivosti, radar skrivenih zamki i 3 gotove 3D varijante za ovu česticu"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Elaborat &amp; 3 varijante</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onApplySite(draft, {
                  syncSlope,
                  syncZoneAndClimate,
                  autoFitBuilding: pendingAutoFit
                    ? {
                        widthM: pendingAutoFit.widthM,
                        lengthM: pendingAutoFit.lengthM,
                        floors: pendingAutoFit.floors,
                        unitsPerFloor: pendingAutoFit.suggestedUnitsPerFloor,
                      }
                    : undefined,
                });
                onClose();
              }}
              className="px-4 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 text-[#D9825B]" />
              {pendingAutoFit
                ? 'Primijeni česticu + GUP Auto-Fit na 3D'
                : 'Primijeni lokaciju na 3D teren i sunce'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
