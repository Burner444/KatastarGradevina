import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  BookmarkPlus,
  Box,
  Calculator,
  Calendar,
  Camera,
  ChevronDown,
  ClipboardCheck,
  Droplets,
  FileText,
  Film,
  FolderOpen,
  Grid,
  Landmark,
  Layers,
  MapPin,
  Moon,
  Mountain,
  PanelLeft,
  Radar,
  Redo2,
  Ruler,
  Scale,
  Scissors,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Sofa,
  Sparkles,
  Sun,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { PhaseConfigurator } from './components/PhaseConfigurator';
import { Viewport3D, type InspectorTabId, type ViewportExportActions } from './components/Viewport3D';

// Code-split all 19 studio modals + EngineeringDashboard so initial 3D Porsche load is blazing fast!
const BankDossierModal = lazy(() =>
  import('./components/BankDossierModal').then((m) => ({ default: m.BankDossierModal })),
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })),
);
const CashflowModal = lazy(() =>
  import('./components/CashflowModal').then((m) => ({ default: m.CashflowModal })),
);
const CompareVariantsModal = lazy(() =>
  import('./components/CompareVariantsModal').then((m) => ({ default: m.CompareVariantsModal })),
);
const ComplexStudioModal = lazy(() =>
  import('./components/ComplexStudioModal').then((m) => ({ default: m.ComplexStudioModal })),
);
const CostInflationModal = lazy(() =>
  import('./components/CostInflationModal').then((m) => ({ default: m.CostInflationModal })),
);
const CroatianTaxModal = lazy(() =>
  import('./components/CroatianTaxModal').then((m) => ({ default: m.CroatianTaxModal })),
);
const CutAndFillModal = lazy(() =>
  import('./components/CutAndFillModal').then((m) => ({ default: m.CutAndFillModal })),
);
const EDozvolaRoadmapModal = lazy(() =>
  import('./components/EDozvolaRoadmapModal').then((m) => ({ default: m.EDozvolaRoadmapModal })),
);
const EngineeringDashboard = lazy(() =>
  import('./components/EngineeringDashboard').then((m) => ({ default: m.EngineeringDashboard })),
);
const FieldArModal = lazy(() =>
  import('./components/FieldArModal').then((m) => ({ default: m.FieldArModal })),
);
const FinancingCompareModal = lazy(() =>
  import('./components/FinancingCompareModal').then((m) => ({
    default: m.FinancingCompareModal,
  })),
);
const FloorplanEditorModal = lazy(() =>
  import('./components/FloorplanEditorModal').then((m) => ({ default: m.FloorplanEditorModal })),
);
const InteriorConfiguratorModal = lazy(() =>
  import('./components/InteriorConfiguratorModal').then((m) => ({
    default: m.InteriorConfiguratorModal,
  })),
);
const LandScoutModal = lazy(() =>
  import('./components/LandScoutModal').then((m) => ({ default: m.LandScoutModal })),
);
const LandScannerModal = lazy(() =>
  import('./components/LandScannerModal').then((m) => ({ default: m.LandScannerModal })),
);
const LayerExplorerModal = lazy(() =>
  import('./components/LayerExplorerModal').then((m) => ({ default: m.LayerExplorerModal })),
);
const OptimizerModal = lazy(() =>
  import('./components/OptimizerModal').then((m) => ({ default: m.OptimizerModal })),
);
const ParcelAdvisorModal = lazy(() =>
  import('./components/ParcelAdvisorModal').then((m) => ({ default: m.ParcelAdvisorModal })),
);
const ParcelSubdivisionModal = lazy(() =>
  import('./components/ParcelSubdivisionModal').then((m) => ({ default: m.ParcelSubdivisionModal })),
);
const PhotoStudio4KModal = lazy(() =>
  import('./components/PhotoStudio4KModal').then((m) => ({ default: m.PhotoStudio4KModal })),
);
const ProjectsModal = lazy(() =>
  import('./components/ProjectsModal').then((m) => ({ default: m.ProjectsModal })),
);
const ShareProjectModal = lazy(() =>
  import('./components/ShareProjectModal').then((m) => ({ default: m.ShareProjectModal })),
);
const SiteLocationModal = lazy(() =>
  import('./components/SiteLocationModal').then((m) => ({ default: m.SiteLocationModal })),
);
const SolarRoiModal = lazy(() =>
  import('./components/SolarRoiModal').then((m) => ({ default: m.SolarRoiModal })),
);
const DalmatianWaterModal = lazy(() =>
  import('./components/DalmatianWaterModal').then((m) => ({ default: m.DalmatianWaterModal })),
);
const TechnicalDrawingsModal = lazy(() =>
  import('./components/TechnicalDrawingsModal').then((m) => ({
    default: m.TechnicalDrawingsModal,
  })),
);
const TenderModal = lazy(() =>
  import('./components/TenderModal').then((m) => ({ default: m.TenderModal })),
);
const ZadarPermitsModal = lazy(() =>
  import('./components/ZadarPermitsModal').then((m) => ({ default: m.ZadarPermitsModal })),
);
import { PHASES } from './data/materials';
import { BUILDING_PRESETS } from './data/presets';
import { computeBom } from './engine/bom';
import { downloadIfc4File } from './engine/ifcExporter';
import { evaluateBuildingPhysics } from './engine/buildingPhysics';
import { getDefaultCashflowAssumptions, type CashflowAssumptions } from './engine/cashflow';
import { computeSeaMetrics, detectZadarZone, fetchRealTerrainAtCoordinate } from './engine/geolocation';
import { computeInvestorFeasibility, getDefaultMultiUnitConfig } from './engine/investor';
import { createDefaultLandScoutCandidates, type LandScoutCandidate } from './engine/landScout';
import {
  canAdvanceConstructionPhase,
  parseSavedConstructionMode,
  resolveVisiblePhase,
} from './engine/stepByStepBuild';
import type { LayerAssemblyType } from './engine/layerExplorer';
import { fetchOsmNeighborBuildings } from './engine/neighbors';
import { detectZadarPpuZoneAt } from './engine/ppuZadar';
import { evaluateStructure } from './engine/structural';
import { createInitialContractorBids, type ContractorBid } from './engine/tenderAndBrochure';
import type {
  BuildingConfig,
  BuildingTypeId,
  ConstructionMode,
  InspectionSettings,
  SiteLocationConfig,
  ViewMode,
  ZadarZoneId,
} from './types/building';
import {
  clearShareTokenFromUrl,
  decodeSharedProjectFromCurrentUrl,
  type SharedProjectPayload,
} from './utils/shareLink';
import {
  extractShortLinkSlugFromPath,
  fetchCloudProjectBySlug,
  loadCloudAccount,
  type CloudProjectFull,
} from './utils/cloudProjects';
import {
  deleteSavedProject,
  duplicateSavedProject,
  loadSavedProjects,
  upsertSavedProject,
  type SavedProject,
} from './utils/projectStorage';

type MobilePane = 'viewport' | 'materials' | 'engineering';

const AUTOSAVE_STORAGE_KEY = 'struktura3d.autosave.v1';

interface AutoSavePayload {
  version: 1;
  savedAt: number;
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverrides: Record<string, number>;
  currentPhase: number;
  mode?: ConstructionMode;
}

function loadAutoSavedSession(): AutoSavePayload | null {
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AutoSavePayload>;
    if (
      parsed &&
      parsed.version === 1 &&
      parsed.config &&
      typeof parsed.config.widthM === 'number' &&
      typeof parsed.config.lengthM === 'number' &&
      typeof parsed.config.buildingType === 'string'
    ) {
      return parsed as AutoSavePayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function App() {
  const initialAutoSave = useMemo(() => loadAutoSavedSession(), []);
  const [config, setConfig] = useState<BuildingConfig>(() =>
    initialAutoSave
      ? structuredClone(initialAutoSave.config)
      : structuredClone(BUILDING_PRESETS.villa.config),
  );
  const [mode, setMode] = useState<ConstructionMode>(() =>
    parseSavedConstructionMode(initialAutoSave?.mode),
  );
  const [currentPhase, setCurrentPhase] = useState<number>(() =>
    typeof initialAutoSave?.currentPhase === 'number'
      ? Math.max(0, Math.min(8, initialAutoSave.currentPhase))
      : 0,
  );

  // Desktop & Tablet drawer states (3D stage is hero by default; Inspector opens cleanly on demand)
  const [configuratorOpen, setConfiguratorOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('statics');
  const [showFloorplan, setShowFloorplan] = useState(false);
  const [showSiteMap, setShowSiteMap] = useState(false);
  const [showCashflow, setShowCashflow] = useState(false);
  const [showTender, setShowTender] = useState(false);
  const [showComplex, setShowComplex] = useState(false);
  const [showLandScout, setShowLandScout] = useState(false);
  const [showLandScanner, setShowLandScanner] = useState(false);
  const [showOptimizer, setShowOptimizer] = useState(false);
  const [showSolarRoi, setShowSolarRoi] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showFieldAr, setShowFieldAr] = useState(false);
  const [showZadarPermits, setShowZadarPermits] = useState(false);
  const [showEDozvolaRoadmap, setShowEDozvolaRoadmap] = useState(false);
  const [showBankDossier, setShowBankDossier] = useState(false);
  const [showFinancing, setShowFinancing] = useState(false);
  const [showCostInflation, setShowCostInflation] = useState(false);
  const [showCutAndFill, setShowCutAndFill] = useState(false);
  const [showParcelAdvisor, setShowParcelAdvisor] = useState(false);
  const [showTaxCalc, setShowTaxCalc] = useState(false);
  const [showSubdivision, setShowSubdivision] = useState(false);
  const [showPhotoStudio, setShowPhotoStudio] = useState(false);
  const [photoStudioTab, setPhotoStudioTab] = useState<'gpu_pathtracer' | 'video_tour' | 'blender_cycles'>('gpu_pathtracer');
  const [studioCoverPng, setStudioCoverPng] = useState<string | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);

  // Close header Alati popover on outside click
  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [toolsMenuOpen]);
  const [layerExplorerState, setLayerExplorerState] = useState<{
    open: boolean;
    initialAssembly: LayerAssemblyType;
  }>({ open: false, initialAssembly: 'wall' });
  const [showProjects, setShowProjects] = useState(false);
  const [showInteriorConfig, setShowInteriorConfig] = useState(false);
  const [showTechnicalDrawings, setShowTechnicalDrawings] = useState(false);
  const [showDalmatianWater, setShowDalmatianWater] = useState(false);
  const [sharedBanner, setSharedBanner] = useState<{
    projectName: string;
    senderNote?: string;
    presentationMode: boolean;
    saved?: boolean;
    slug?: string;
    views?: number;
    error?: string;
  } | null>(null);
  const [cashflowOverride, setCashflowOverride] = useState<CashflowAssumptions | null>(null);
  const [contractorBidsOverride, setContractorBidsOverride] = useState<ContractorBid[] | null>(null);
  const [landScoutCandidates, setLandScoutCandidates] = useState<LandScoutCandidate[]>(() =>
    createDefaultLandScoutCandidates(),
  );
  const [showCompare, setShowCompare] = useState(false);
  const [compareInitialB, setCompareInitialB] = useState<{
    label: string;
    config: BuildingConfig;
  } | null>(null);

  // Saved projects persistence
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>(() => loadSavedProjects());
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const viewportActionsRef = useRef<ViewportExportActions | null>(null);
  const handleRegisterViewportActions = useCallback((actions: ViewportExportActions) => {
    viewportActionsRef.current = actions;
  }, []);

  // Zadar County regional BOM pricing state & custom contractor unit-price overrides
  const [zadarZone, setZadarZone] = useState<ZadarZoneId>(
    () => initialAutoSave?.zadarZone ?? 'zadar_2',
  );
  const [includePermits, setIncludePermits] = useState<boolean>(
    () => initialAutoSave?.includePermits ?? true,
  );
  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>(
    () => initialAutoSave?.priceOverrides ?? {},
  );

  // Auto-Save status & Undo / Redo History Stack (⌘Z / ⌘⇧Z, Ctrl+Z / Ctrl+Y)
  const [, setAutoSaveTick] = useState<number>(() => initialAutoSave?.savedAt ?? 0);
  const undoStackRef = useRef<BuildingConfig[]>([]);
  const redoStackRef = useRef<BuildingConfig[]>([]);
  const prevConfigSnapRef = useRef<{ cfg: BuildingConfig; json: string }>({
    cfg: structuredClone(config),
    json: JSON.stringify(config),
  });
  const lastHistoryPushAtRef = useRef<number>(0);
  const isHistoryJumpRef = useRef<boolean>(false);
  const [historyCounts, setHistoryCounts] = useState<{ undo: number; redo: number }>({
    undo: 0,
    redo: 0,
  });

  // Track BuildingConfig changes into Undo/Redo stack with smart rapid-drag coalescing
  useEffect(() => {
    const nextJson = JSON.stringify(config);
    if (isHistoryJumpRef.current) {
      isHistoryJumpRef.current = false;
      prevConfigSnapRef.current = { cfg: structuredClone(config), json: nextJson };
      return;
    }
    if (nextJson === prevConfigSnapRef.current.json) return;

    const now = Date.now();
    const shouldCoalesce =
      now - lastHistoryPushAtRef.current < 550 && undoStackRef.current.length > 0;
    if (!shouldCoalesce) {
      undoStackRef.current.push(prevConfigSnapRef.current.cfg);
      if (undoStackRef.current.length > 40) {
        undoStackRef.current.shift();
      }
      lastHistoryPushAtRef.current = now;
    }
    redoStackRef.current = [];
    prevConfigSnapRef.current = { cfg: structuredClone(config), json: nextJson };
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: 0,
    });
  }, [config]);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevCfg = undoStackRef.current.pop()!;
    redoStackRef.current.push(structuredClone(prevConfigSnapRef.current.cfg));
    isHistoryJumpRef.current = true;
    setConfig(prevCfg);
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextCfg = redoStackRef.current.pop()!;
    undoStackRef.current.push(structuredClone(prevConfigSnapRef.current.cfg));
    isHistoryJumpRef.current = true;
    setConfig(nextCfg);
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
  }, []);

  // Debounced Auto-Save to localStorage (restores seamlessly on refresh/tab reopen;
  // paused while viewing someone else's shared public link so we never clobber the user's own work!)
  useEffect(() => {
    if (sharedBanner && !sharedBanner.error) return;
    const timer = window.setTimeout(() => {
      try {
        const payload: AutoSavePayload = {
          version: 1,
          savedAt: Date.now(),
          config,
          zadarZone,
          includePermits,
          priceOverrides,
          currentPhase,
          mode,
        };
        window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
        setAutoSaveTick(payload.savedAt);
      } catch {
        // ignore storage quota errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [config, zadarZone, includePermits, priceOverrides, currentPhase, mode, sharedBanner]);

  // Time-lapse construction animation (F0 -> F8)
  const [timelapsePlaying, setTimelapsePlaying] = useState(false);
  const [timelapseSpeed, setTimelapseSpeed] = useState(1);

  // Dedicated mobile workspace navigation
  const [mobilePane, setMobilePane] = useState<MobilePane>('viewport');

  // Porsche Obsidian Dark / Showroom Light UI Theme (defaults to Porsche Obsidian Dark!)
  const [uiTheme, setUiTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('struktura3d.uiTheme.v2');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = uiTheme;
    try {
      window.localStorage.setItem('struktura3d.uiTheme.v2', uiTheme);
    } catch {
      // ignore
    }
  }, [uiTheme]);

  const [inspection, setInspection] = useState<InspectionSettings>({
    viewMode: 'realistic',
    sectionYRatio: 0.55,
    sectionXRatio: 0.55,
    enableSectionY: true,
    enableSectionX: false,
    sunAzimuthDeg: 38,
    sunElevationDeg: 46,
    sunHour: 13.5,
    sunSeason: 'equinox',
    walkthroughActive: false,
    simulation: 'seismic',
    simulationIntensity: 1.0,
    showDimensions: true,
    showTerrain: true,
    showEnvironment: true,
    showFurniture: true,
    xrayLayers: {
      rebar: true,
      heating: true,
      water: true,
      drainage: true,
      solar: true,
    },
  });

  const structural = useMemo(() => evaluateStructure(config), [config]);
  const physics = useMemo(() => evaluateBuildingPhysics(config), [config]);
  const bom = useMemo(
    () =>
      computeBom(config, structural, {
        zadarZone,
        includePermitsAndUtilities: includePermits,
        priceOverrides,
      }),
    [config, structural, zadarZone, includePermits, priceOverrides],
  );
  const investor = useMemo(
    () => computeInvestorFeasibility(config, bom, zadarZone),
    [config, bom, zadarZone],
  );
  const cashflowAssumptions = useMemo(
    () => cashflowOverride ?? getDefaultCashflowAssumptions(config, investor),
    [cashflowOverride, config, investor],
  );
  const contractorBids = useMemo(
    () => contractorBidsOverride ?? createInitialContractorBids(bom, false),
    [contractorBidsOverride, bom],
  );
  const allChecks = useMemo(
    () => [...structural.checks, ...physics.checks],
    [structural.checks, physics.checks],
  );

  const errorCount = useMemo(
    () => allChecks.filter((c) => c.status === 'error').length,
    [allChecks],
  );

  const getPhaseStatus = useCallback(
    (phaseId: number): 'error' | 'warning' | 'pass' => {
      const ch = allChecks.filter((c) => c.phase === phaseId);
      if (ch.some((c) => c.status === 'error')) return 'error';
      if (ch.some((c) => c.status === 'warning')) return 'warning';
      return 'pass';
    },
    [allChecks],
  );

  const firstBlockingErrorPhase = useMemo(() => {
    for (let p = 0; p <= 8; p++) {
      if (getPhaseStatus(p) === 'error') return p;
    }
    return 99;
  }, [getPhaseStatus]);

  const canEnterPhase = useCallback(
    (phaseId: number) => {
      if (mode !== 'guided_strict') return true;
      return phaseId <= firstBlockingErrorPhase;
    },
    [mode, firstBlockingErrorPhase],
  );

  const visiblePhase = resolveVisiblePhase(mode, currentPhase, timelapsePlaying);
  const canAdvanceCurrentPhase = useMemo(
    () => canAdvanceConstructionPhase(currentPhase, mode, allChecks),
    [currentPhase, mode, allChecks],
  );

  // Time-lapse phase progression timer (F0 -> F8)
  useEffect(() => {
    if (!timelapsePlaying) return;
    const stepMs = Math.round(1600 / timelapseSpeed);
    const id = window.setInterval(() => {
      setCurrentPhase((prev) => {
        if (prev >= 8) {
          setTimelapsePlaying(false);
          return 8;
        }
        return prev + 1;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [timelapsePlaying, timelapseSpeed]);

  const handleToggleTimelapse = useCallback(() => {
    setTimelapsePlaying((playing) => {
      if (!playing) {
        if (mode === 'sandbox') setMode('guided_free');
        setCurrentPhase((p) => (p >= 8 ? 0 : p));
        return true;
      }
      return false;
    });
  }, [mode]);

  const handleRestartTimelapse = useCallback(() => {
    if (mode === 'sandbox') setMode('guided_free');
    setCurrentPhase(0);
    setTimelapsePlaying(true);
  }, [mode]);

  const handleScrubTimelapsePhase = useCallback(
    (phase: number) => {
      if (!canEnterPhase(phase)) return;
      if (mode === 'sandbox') setMode('guided_free');
      setTimelapsePlaying(false);
      setCurrentPhase(phase);
    },
    [mode, canEnterPhase],
  );

  const handleUpdateConfig = useCallback((patch: Partial<BuildingConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectPreset = (typeId: BuildingTypeId) => {
    setConfig((prev) => {
      const next = structuredClone(BUILDING_PRESETS[typeId].config);
      // Always preserve the user's selected cadastral parcel, drawn polygon, PPU/GUP zone,
      // DEM terrain & orientation when switching between House / Villa / Apartment / Hall!
      if (prev.siteLocation) {
        next.siteLocation = structuredClone(prev.siteLocation);
        next.terrainSlopeDeg = Math.round(prev.siteLocation.realSlopeDeg);
        next.climateZone = prev.climateZone;
        next.seismicZone = prev.seismicZone;
      }
      return next;
    });
    setActiveSavedId(null);
    setCashflowOverride(null);
    setContractorBidsOverride(null);
    if (mode === 'guided_strict') {
      setCurrentPhase(0);
    }
  };

  const handleSaveProject = (name: string, overwriteId?: string) => {
    const { projects, saved } = upsertSavedProject(name, config, overwriteId);
    setSavedProjects(projects);
    setActiveSavedId(saved.id);
    setConfig((prev) => ({ ...prev, projectName: saved.name }));
  };

  const handleSaveVariantFromCompare = (name: string, variantConfig: BuildingConfig) => {
    const { projects } = upsertSavedProject(name, variantConfig);
    setSavedProjects(projects);
  };

  const handleLoadSavedProject = (project: SavedProject) => {
    setConfig(structuredClone(project.config));
    setActiveSavedId(project.id);
    setShowProjects(false);
  };

  const handleLoadCloudProject = (cloudProject: CloudProjectFull) => {
    const p = cloudProject.payload;
    setConfig(structuredClone(p.config));
    setActiveSavedId(null);
    setCashflowOverride(null);
    setContractorBidsOverride(null);
    setCurrentPhase(8);
    if (p.zadarZone) setZadarZone(p.zadarZone);
    if (typeof p.includePermits === 'boolean') setIncludePermits(p.includePermits);
    if (p.priceOverrides) setPriceOverrides(p.priceOverrides);
    if (p.inspection) {
      setInspection((prev) => ({
        ...prev,
        viewMode: p.inspection?.viewMode ?? prev.viewMode,
        sunHour: p.inspection?.sunHour ?? prev.sunHour,
        sunSeason: p.inspection?.sunSeason ?? prev.sunSeason,
        nightMode: p.inspection?.nightMode ?? prev.nightMode,
        showTerrain: p.inspection?.showTerrain ?? prev.showTerrain,
        showEnvironment: p.inspection?.showEnvironment ?? prev.showEnvironment,
      }));
    }
    setShowProjects(false);
  };

  const handleImportProject = (name: string, importedConfig: BuildingConfig) => {
    const { projects, saved } = upsertSavedProject(name, importedConfig);
    setSavedProjects(projects);
    setActiveSavedId(saved.id);
    setConfig(structuredClone(saved.config));
  };

  const handleDeleteSavedProject = (id: string) => {
    setSavedProjects(deleteSavedProject(id));
    if (activeSavedId === id) setActiveSavedId(null);
  };

  const handleDuplicateSavedProject = (id: string) => {
    setSavedProjects(duplicateSavedProject(id));
  };

  const handleCompareWithSavedProject = (project: SavedProject) => {
    setCompareInitialB({ label: project.name, config: project.config });
    setShowProjects(false);
    setShowCompare(true);
  };

  const handleStartFromScratch = useCallback(() => {
    setTimelapsePlaying(false);
    setMode('guided_free');
    setCurrentPhase(0);
    setInspectorOpen(false);
    setConfiguratorOpen(true);
    setInspection((prev) => ({
      ...prev,
      walkthroughActive: false,
      viewMode: 'realistic',
    }));
  }, []);

  const handleUpdateInspection = useCallback((patch: Partial<InspectionSettings>) => {
    if (patch.walkthroughActive) {
      setTimelapsePlaying(false);
      setCurrentPhase((p) => (p < 8 ? 8 : p));
    }
    setInspection((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleOpenInspectorTab = useCallback((tab: InspectorTabId) => {
    setInspectorTab(tab);
    setInspectorOpen(true);
    setMobilePane('engineering');
  }, []);

  // Automatically load shared public project links (#p=... or ?p=...) on boot & hashchange
  useEffect(() => {
    let active = true;
    const applySharedPayload = (payload: SharedProjectPayload) => {
      setConfig(structuredClone(payload.c));
      setActiveSavedId(null);
      setCashflowOverride(null);
      setContractorBidsOverride(null);
      setMode('sandbox');
      setCurrentPhase(8);
      if (payload.z) setZadarZone(payload.z);
      if (typeof payload.p === 'boolean') setIncludePermits(payload.p);
      if (payload.o) setPriceOverrides(payload.o);
      if (payload.vw) {
        setInspection((prev) => ({
          ...prev,
          sunHour: payload.vw?.sunHour ?? prev.sunHour,
          sunSeason: payload.vw?.sunSeason ?? prev.sunSeason,
          nightMode: payload.vw?.nightMode ?? prev.nightMode,
          viewMode: payload.vw?.viewMode ?? prev.viewMode,
          showFurniture: payload.vw?.showFurniture ?? prev.showFurniture,
        }));
      }
      if (payload.pm) {
        setConfiguratorOpen(false);
        setInspectorOpen(false);
        setMobilePane('viewport');
      }
      setSharedBanner({
        projectName: payload.c.projectName || 'Dijeljeni projekt',
        senderNote: payload.sn,
        presentationMode: Boolean(payload.pm),
      });
    };

    const loadFromUrl = async () => {
      // 1. Check Cloudflare D1 short public link first (/p/<slug>)
      const shortSlug = extractShortLinkSlugFromPath(window.location.pathname);
      if (shortSlug) {
        try {
          const account = loadCloudAccount();
          const cloudProject = await fetchCloudProjectBySlug(shortSlug, account?.ownerHash);
          if (!active) return;
          const p = cloudProject.payload;
          setConfig(structuredClone(p.config));
          setActiveSavedId(null);
          setCashflowOverride(null);
          setContractorBidsOverride(null);
          setMode('sandbox');
          setCurrentPhase(8);
          if (p.zadarZone) setZadarZone(p.zadarZone);
          if (typeof p.includePermits === 'boolean') setIncludePermits(p.includePermits);
          if (p.priceOverrides) setPriceOverrides(p.priceOverrides);
          if (p.inspection) {
            setInspection((prev) => ({
              ...prev,
              viewMode: p.inspection?.viewMode ?? prev.viewMode,
              sunHour: p.inspection?.sunHour ?? prev.sunHour,
              sunSeason: p.inspection?.sunSeason ?? prev.sunSeason,
              nightMode: p.inspection?.nightMode ?? prev.nightMode,
              showTerrain: p.inspection?.showTerrain ?? prev.showTerrain,
              showEnvironment: p.inspection?.showEnvironment ?? prev.showEnvironment,
            }));
          }
          const pm = Boolean(cloudProject.presentationMode ?? p.presentationMode);
          if (pm) {
            setConfiguratorOpen(false);
            setInspectorOpen(false);
            setMobilePane('viewport');
          }
          setSharedBanner({
            projectName: cloudProject.title || p.config.projectName || 'Cloud projekt',
            senderNote: cloudProject.senderNote || p.senderNote,
            presentationMode: pm,
            slug: cloudProject.slug,
            views: cloudProject.views,
          });
        } catch (err) {
          if (!active) return;
          setSharedBanner({
            projectName: `/p/${shortSlug}`,
            presentationMode: false,
            error:
              err instanceof Error
                ? err.message
                : `Kratki link "/p/${shortSlug}" nije pronađen ili je privatan.`,
          });
        }
        return;
      }

      // 2. Fallback: offline compressed URL token (#p=... or ?p=...)
      const decoded = await decodeSharedProjectFromCurrentUrl();
      if (active && decoded) {
        applySharedPayload(decoded);
      }
    };

    void loadFromUrl();
    const onHashChange = () => {
      void loadFromUrl();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Keyboard accessibility & pro workflow shortcuts (disabled for WASD when walking inside!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // ⌘K / Ctrl+K Spotlight Porsche Command Palette (always reachable!)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      // Global Undo / Redo shortcuts (⌘Z / ⌘⇧Z on Mac, Ctrl+Z / Ctrl+Y on Windows)
      if (e.metaKey || e.ctrlKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
          return;
        }
        if (lower === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
        return; // Don't let ⌘C, ⌘S, ⌘P, etc. accidentally trigger single-letter shortcuts
      }
      if (e.altKey) return;

      if (e.key === 'Escape') {
        if (inspection.walkthroughActive) {
          handleUpdateInspection({ walkthroughActive: false });
          return;
        }
        if (showCommandPalette) {
          setShowCommandPalette(false);
          return;
        }
        if (toolsMenuOpen) {
          setToolsMenuOpen(false);
          return;
        }
        if (showCompare) setShowCompare(false);
        else if (showSubdivision) setShowSubdivision(false);
        else if (showPhotoStudio) setShowPhotoStudio(false);
        else if (showTaxCalc) setShowTaxCalc(false);
        else if (showParcelAdvisor) setShowParcelAdvisor(false);
        else if (showCutAndFill) setShowCutAndFill(false);
        else if (showFinancing) setShowFinancing(false);
        else if (showCostInflation) setShowCostInflation(false);
        else if (showBankDossier) setShowBankDossier(false);
        else if (layerExplorerState.open) setLayerExplorerState((s) => ({ ...s, open: false }));
        else if (showZadarPermits) setShowZadarPermits(false);
        else if (showEDozvolaRoadmap) setShowEDozvolaRoadmap(false);
        else if (showFieldAr) setShowFieldAr(false);
        else if (showShareModal) setShowShareModal(false);
        else if (showSolarRoi) setShowSolarRoi(false);
        else if (showLandScout) setShowLandScout(false);
        else if (showLandScanner) setShowLandScanner(false);
        else if (showOptimizer) setShowOptimizer(false);
        else if (showComplex) setShowComplex(false);
        else if (showTender) setShowTender(false);
        else if (showCashflow) setShowCashflow(false);
        else if (showProjects) setShowProjects(false);
        else if (showInteriorConfig) setShowInteriorConfig(false);
        else if (showTechnicalDrawings) setShowTechnicalDrawings(false);
        else if (showDalmatianWater) setShowDalmatianWater(false);
        else if (showSiteMap) setShowSiteMap(false);
        else if (showFloorplan) setShowFloorplan(false);
        else if (inspectorOpen) setInspectorOpen(false);
        return;
      }

      // While inside First-Person walkthrough, let WASD belong strictly to walking!
      if (inspection.walkthroughActive) return;

      const modeMap: Record<string, ViewMode> = {
        '1': 'realistic',
        '2': 'section',
        '3': 'xray_rebar',
        '4': 'thermal',
        '5': 'simulation',
      };
      if (modeMap[e.key]) {
        handleUpdateInspection({
          viewMode: modeMap[e.key],
          simulation: modeMap[e.key] === 'simulation' ? 'seismic' : inspection.simulation,
        });
        return;
      }

      if (e.key === '6') {
        setShowInteriorConfig((v) => !v);
        return;
      }
      if (e.key === '7') {
        setShowTechnicalDrawings((v) => !v);
        return;
      }
      if (e.key === '8') {
        setShowDalmatianWater((v) => !v);
        return;
      }
      if (e.key === '9') {
        downloadIfc4File(config, structural, physics, bom);
        return;
      }

      if (e.key.toLowerCase() === 'f') {
        setShowFloorplan((v) => !v);
      } else if (e.key.toLowerCase() === 'm') {
        setShowSiteMap((v) => !v);
      } else if (e.key.toLowerCase() === 'g') {
        setShowCashflow((v) => !v);
      } else if (e.key.toLowerCase() === 'n') {
        setShowComplex((v) => !v);
      } else if (e.key.toLowerCase() === 'o') {
        setShowOptimizer((v) => !v);
      } else if (e.key.toLowerCase() === 'l') {
        setShowLandScout((v) => !v);
      } else if (e.key.toLowerCase() === 'v') {
        setShowSolarRoi((v) => !v);
      } else if (e.key.toLowerCase() === 'p') {
        setShowShareModal((v) => !v);
      } else if (e.key.toLowerCase() === 'a') {
        setShowFieldAr((v) => !v);
      } else if (e.key.toLowerCase() === 'd') {
        setShowZadarPermits((v) => !v);
      } else if (e.key.toLowerCase() === 'b') {
        setShowBankDossier((v) => !v);
      } else if (e.key.toLowerCase() === 'h') {
        setShowFinancing((v) => !v);
      } else if (e.key.toLowerCase() === 'q') {
        setPhotoStudioTab('gpu_pathtracer');
        setShowPhotoStudio((v) => !v);
      } else if (e.key.toLowerCase() === 'y') {
        setShowCostInflation((v) => !v);
      } else if (e.key.toLowerCase() === 'j') {
        setShowEDozvolaRoadmap((v) => !v);
      } else if (e.key.toLowerCase() === 'z') {
        setShowLandScanner((v) => !v);
      } else if (e.key.toLowerCase() === 'k') {
        setLayerExplorerState((s) => ({ ...s, open: !s.open }));
      } else if (e.key.toLowerCase() === 'x') {
        setShowCutAndFill((v) => !v);
      } else if (e.key.toLowerCase() === 'i') {
        setShowParcelAdvisor((v) => !v);
      } else if (e.key.toLowerCase() === 'r') {
        setShowTaxCalc((v) => !v);
      } else if (e.key.toLowerCase() === 'u') {
        setShowSubdivision((v) => !v);
      } else if (e.key.toLowerCase() === 'e') {
        setInspectorOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'c') {
        setCompareInitialB(null);
        setShowCompare((v) => !v);
      } else if (e.key.toLowerCase() === 's') {
        setShowProjects((v) => !v);
      } else if (e.key.toLowerCase() === 't') {
        handleToggleTimelapse();
      } else if (e.key.toLowerCase() === 'w') {
        setTimelapsePlaying(false);
        setCurrentPhase(8);
        handleUpdateInspection({ walkthroughActive: true, viewMode: 'realistic' });
      } else if (e.key === '[') {
        setCurrentPhase((p) => Math.max(0, p - 1));
      } else if (e.key === ']') {
        setCurrentPhase((p) => {
          const next = Math.min(8, p + 1);
          return canEnterPhase(next) ? next : p;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showCommandPalette,
    toolsMenuOpen,
    showCompare,
    showSubdivision,
    showPhotoStudio,
    showTaxCalc,
    showParcelAdvisor,
    showCutAndFill,
    showFinancing,
    showCostInflation,
    showBankDossier,
    layerExplorerState.open,
    showZadarPermits,
    showEDozvolaRoadmap,
    showFieldAr,
    showShareModal,
    showSolarRoi,
    showLandScout,
    showLandScanner,
    showOptimizer,
    showComplex,
    showTender,
    showCashflow,
    showProjects,
    showInteriorConfig,
    showSiteMap,
    showFloorplan,
    inspectorOpen,
    canEnterPhase,
    handleUndo,
    handleRedo,
    handleUpdateInspection,
    handleToggleTimelapse,
    inspection.simulation,
    inspection.walkthroughActive,
  ]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#EAE8E2] text-[#141413]">
      {/* ===================================================================== */}
      {/* SINGLE 56px PORSCHE CONFIGURATOR TOP BAR (Zero Stacked Sub-Bars!)     */}
      {/* ===================================================================== */}
      <header className="h-14 shrink-0 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[#FCFBF8] border-b border-[#141413]/10 z-30 relative">
        {/* Left: Porsche-style STRUKTURA [3D] Crest & Compact Model Picker */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-display text-[15px] font-bold tracking-[0.2em] uppercase text-[#141413]">
              STRUKTURA
            </span>
            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#D4522E] text-white font-mono text-[10px] font-bold tracking-wider">
              3D
            </span>
          </div>

          <div className="w-px h-4 bg-[#141413]/12 hidden xl:block shrink-0" />

          <select
            aria-label="Predložak građevine"
            value={config.buildingType}
            onChange={(e) => handleSelectPreset(e.target.value as BuildingTypeId)}
            className="hidden xl:block text-[11.5px] font-medium text-[#53524D] hover:text-[#141413] bg-transparent hover:bg-[#EFEDE8] px-2 py-1 rounded-[4px] cursor-pointer truncate max-w-[175px] transition"
          >
            {Object.values(BUILDING_PRESETS).map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.name}
              </option>
            ))}
          </select>

          {/* Subtle Undo / Redo */}
          <div className="hidden 2xl:flex items-center gap-0.5 pl-1 border-l border-[#141413]/10 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyCounts.undo === 0}
              className="p-1 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] disabled:opacity-25 transition cursor-pointer disabled:cursor-not-allowed"
              title={`Poništi (⌘Z)${historyCounts.undo > 0 ? ` · ${historyCounts.undo}` : ''}`}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyCounts.redo === 0}
              className="p-1 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] disabled:opacity-25 transition cursor-pointer disabled:cursor-not-allowed"
              title="Ponovi (⌘⇧Z)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center: Signature Porsche 5-Category Configurator Navigation (01 Parcela .. 05 Investicija) */}
        <nav
          aria-label="Konfigurator kategorije"
          className="hidden lg:flex items-center h-full gap-1 xl:gap-2 shrink-0"
        >
          {(
            [
              {
                num: '01',
                label: 'Parcela',
                active: !inspectorOpen && currentPhase === 0,
                onClick: () => {
                  setInspectorOpen(false);
                  setConfiguratorOpen(true);
                  setCurrentPhase(0);
                },
              },
              {
                num: '02',
                label: 'Konstrukcija',
                active: !inspectorOpen && currentPhase >= 1 && currentPhase <= 4,
                onClick: () => {
                  const target =
                    currentPhase >= 1 && currentPhase <= 4
                      ? currentPhase
                      : mode === 'sandbox'
                        ? 3
                        : 1;
                  if (!canEnterPhase(target)) return;
                  setInspectorOpen(false);
                  setConfiguratorOpen(true);
                  setCurrentPhase(target);
                },
              },
              {
                num: '03',
                label: 'Fasada',
                active: !inspectorOpen && currentPhase >= 5 && currentPhase <= 7,
                onClick: () => {
                  const target =
                    currentPhase >= 5 && currentPhase <= 7
                      ? currentPhase
                      : mode === 'sandbox'
                        ? 7
                        : 5;
                  if (!canEnterPhase(target)) return;
                  setInspectorOpen(false);
                  setConfiguratorOpen(true);
                  setCurrentPhase(target);
                },
              },
              {
                num: '04',
                label: 'Okućnica',
                active: !inspectorOpen && currentPhase === 8,
                onClick: () => {
                  if (!canEnterPhase(8)) return;
                  setInspectorOpen(false);
                  setConfiguratorOpen(true);
                  setCurrentPhase(8);
                },
              },
              {
                num: '05',
                label: 'Investicija',
                active: inspectorOpen,
                onClick: () => {
                  setInspectorTab('investor');
                  setInspectorOpen(true);
                },
              },
            ] as const
          ).map((nav) => (
            <button
              key={nav.num}
              type="button"
              onClick={nav.onClick}
              className={`h-full px-2.5 xl:px-3.5 flex items-center gap-1.5 text-[12px] font-display tracking-[0.02em] border-b-2 transition cursor-pointer whitespace-nowrap ${
                nav.active
                  ? 'border-[#D4522E] text-[#141413] font-semibold'
                  : 'border-transparent text-[#53524D] hover:text-[#141413]'
              }`}
            >
              <span
                className={`font-mono text-[10.5px] ${
                  nav.active ? 'text-[#D4522E] font-semibold' : 'opacity-65'
                }`}
              >
                {nav.num}
              </span>
              <span>{nav.label}</span>
            </button>
          ))}
        </nav>

        {/* Right: Ultra-Clean Porsche Minimal Action Strip (⌘K · Karta · Alati · Elaborat · Tema · Panel) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-[#141413]/15 bg-[#F6F5F1] hover:border-[#D4522E] text-[11px] font-mono text-[#53524D] hover:text-[#141413] transition cursor-pointer"
            title="Brza pretraga svih alata, poreza, katastra i predložaka (⌘K / Ctrl+K)"
          >
            <Search className="w-3 h-3 text-[#D4522E]" />
            <span>⌘K</span>
          </button>

          <button
            onClick={() => setShowSiteMap(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium transition cursor-pointer ${
              config.siteLocation
                ? 'text-[#141413] bg-[#D4522E]/15 border border-[#D4522E]/45'
                : 'text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8]'
            }`}
            title="DGU Katastarska čestica i 3D teren (tipka M)"
          >
            <MapPin className="w-3.5 h-3.5 text-[#D4522E]" />
            <span className="hidden xl:inline max-w-[100px] truncate">
              {config.siteLocation
                ? config.siteLocation.name.replace('Zadar — ', '')
                : 'Karta'}
            </span>
          </button>

          <button
            onClick={() => setShowFloorplan(true)}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] transition cursor-pointer"
            title="Interaktivni 2D/3D tlocrt (tipka F)"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">Tlocrt</span>
          </button>

          {/* STUDIO TOOLS DROPDOWN ("Alati") — Keeps Header Spacious & Zero-Overlap on Every Screen! */}
          <div ref={toolsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setToolsMenuOpen((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border text-xs font-medium transition cursor-pointer ${
                toolsMenuOpen
                  ? 'border-[#B8502A] bg-[#B8502A]/10 text-[#141413]'
                  : 'border-[#141413]/15 hover:border-[#141413]/40 text-[#141413]'
              }`}
              title="Svi inženjerski, katastarski i investitorski alati"
            >
              <Wrench className="w-3.5 h-3.5 text-[#B8502A]" />
              <span className="hidden sm:inline">Alati</span>
              <ChevronDown
                className={`w-3 h-3 text-[#7A7972] transition-transform ${
                  toolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {toolsMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] w-[310px] sm:w-[450px] rounded-[6px] bg-[#FCFBF8] border border-[#141413]/15 shadow-2xl p-3 z-50 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Column 1: Katastar, Porezi & Investicija */}
                  <div className="space-y-1">
                    <div className="px-2 pb-1 text-[9.5px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                      Katastar, Porezi &amp; Investicija
                    </div>
                    {[
                      {
                        label: 'Zadar Land Scanner (Lovac)',
                        key: 'Z',
                        icon: <Radar className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => setShowLandScanner(true),
                      },
                      {
                        label: 'Parcelacija & Okrupnjavanje',
                        key: 'U',
                        icon: <Scissors className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowSubdivision(true),
                      },
                      {
                        label: 'Porezni kalkulator (d.o.o. / FO)',
                        key: 'R',
                        icon: <Calculator className="w-3.5 h-3.5 text-[#1B6B40]" />,
                        onClick: () => setShowTaxCalc(true),
                      },
                      {
                        label: 'Dozvole & priključci Zadar',
                        key: 'D',
                        icon: <Landmark className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowZadarPermits(true),
                      },
                      {
                        label: 'eDozvola Roadmap (Dokumenti)',
                        key: 'J',
                        icon: <ClipboardCheck className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => setShowEDozvolaRoadmap(true),
                      },
                      {
                        label: 'Gantogram & Cash-Flow',
                        key: 'G',
                        icon: <Calendar className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowCashflow(true),
                      },
                      {
                        label: 'Financiranje: Gotovina vs. Krediti',
                        key: 'H',
                        icon: <Banknote className="w-3.5 h-3.5 text-[#1B6B40]" />,
                        onClick: () => setShowFinancing(true),
                      },
                      {
                        label: 'Cjenovni alarmi & Inflacija',
                        key: 'Y',
                        icon: <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />,
                        onClick: () => setShowCostInflation(true),
                      },
                      {
                        label: 'Dossier za banku (2-str. PDF)',
                        key: 'B',
                        icon: <FileText className="w-3.5 h-3.5 text-[#1B6B40]" />,
                        onClick: () => setShowBankDossier(true),
                      },
                      {
                        label: 'Land Scout (usporedi 3 parcele)',
                        key: 'L',
                        icon: <Scale className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowLandScout(true),
                      },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          item.onClick();
                        }}
                        className="w-full px-2 py-1.5 rounded-[4px] hover:bg-[#EFEDE8] text-left text-xs text-[#141413] flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#7A7972] shrink-0">
                          {item.key}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Column 2: Inženjering, 3D & Projekti */}
                  <div className="space-y-1">
                    <div className="px-2 pb-1 text-[9.5px] font-mono uppercase tracking-[0.1em] text-[#7A7972] font-semibold">
                      Inženjering, 3D &amp; Varijante
                    </div>
                    {[
                      {
                        label: 'Photo Studio 4K (Path-Tracing)',
                        key: 'Q',
                        icon: <Camera className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => {
                          setPhotoStudioTab('gpu_pathtracer');
                          setShowPhotoStudio(true);
                        },
                      },
                      {
                        label: '3D Video Obilazak (Reels / MP4)',
                        key: '360°',
                        icon: <Film className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => {
                          setPhotoStudioTab('video_tour');
                          setShowPhotoStudio(true);
                        },
                      },
                      {
                        label: 'Pametni Optimizator (-15% / ROI)',
                        key: 'O',
                        icon: <Sparkles className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowOptimizer(true),
                      },
                      {
                        label: 'Usporedba Varijante A / B',
                        key: 'C',
                        icon: <ArrowLeftRight className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => {
                          setCompareInitialB(null);
                          setShowCompare(true);
                        },
                      },
                      {
                        label: 'Cut & Fill (Iskop krša & zidovi)',
                        key: 'X',
                        icon: <Mountain className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowCutAndFill(true),
                      },
                      {
                        label: 'Konfigurator interijera & Namještaj',
                        key: '6',
                        icon: <Sofa className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => setShowInteriorConfig(true),
                      },
                      {
                        label: '2D Tehnički nacrti (PDF / DXF / SVG)',
                        key: '7',
                        icon: <Ruler className="w-3.5 h-3.5 text-[#D4522E]" />,
                        onClick: () => setShowTechnicalDrawings(true),
                      },
                      {
                        label: 'BIM Izvoz .IFC 4 (ArchiCAD / Revit)',
                        key: '9',
                        icon: <Box className="w-3.5 h-3.5 text-[#1B6B40]" />,
                        onClick: () => downloadIfc4File(config, structural, physics, bom),
                      },
                      {
                        label: 'Dalmatinska voda, Cisterna & Bio-jama',
                        key: '8',
                        icon: <Droplets className="w-3.5 h-3.5 text-[#0284c7]" />,
                        onClick: () => setShowDalmatianWater(true),
                      },
                      {
                        label: '3D Presjek slojeva (Layer Exp.)',
                        key: 'K',
                        icon: <Layers className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setLayerExplorerState({ open: true, initialAssembly: 'wall' }),
                      },
                      {
                        label: 'Spremljeni projekti & JSON',
                        key: 'S',
                        icon: <FolderOpen className="w-3.5 h-3.5 text-[#53524D]" />,
                        onClick: () => setShowProjects(true),
                      },
                      {
                        label: 'Gradnja od temelja (F0 → F8)',
                        key: 'F0',
                        icon: <Box className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: handleStartFromScratch,
                      },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          item.onClick();
                        }}
                        className="w-full px-2 py-1.5 rounded-[4px] hover:bg-[#EFEDE8] text-left text-xs text-[#141413] flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#7A7972] shrink-0">
                          {item.key}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Construction Mode Switch cleanly inside menu */}
                <div className="pt-2.5 border-t border-[#141413]/10 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-[#53524D] font-medium">Način gradnje:</span>
                  <div className="flex items-center p-0.5 rounded-[4px] bg-[#EFEDE8] text-[11px]">
                    {(
                      [
                        ['guided_strict', 'Strogi'],
                        ['guided_free', 'Faze'],
                        ['sandbox', 'Sve'],
                      ] as [ConstructionMode, string][]
                    ).map(([mId, lbl]) => (
                      <button
                        key={mId}
                        type="button"
                        onClick={() => setMode(mId)}
                        className={`px-2.5 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                          mode === mId
                            ? 'bg-white text-[#141413] shadow-xs font-semibold'
                            : 'text-[#53524D] hover:text-[#141413]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setUiTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413]/40 text-[#53524D] hover:text-[#141413] transition cursor-pointer"
            title={
              uiTheme === 'dark'
                ? 'Prebaci na svijetli Atelier mod sučelja'
                : 'Prebaci na tamni Architectural Studio mod sučelja'
            }
          >
            {uiTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[#D9825B]" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            onClick={() => setInspectorOpen((v) => !v)}
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium transition cursor-pointer ${
              inspectorOpen
                ? 'bg-[#D4522E]/15 text-[#141413] border border-[#D4522E]/50'
                : 'text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8]'
            }`}
            title="Inženjerski elaborat, statika i troškovnik (tipka E)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Elaborat</span>
            {errorCount > 0 && (
              <span className="font-mono text-[10px] px-1.5 rounded-full font-semibold bg-[#B42318] text-white">
                {errorCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setShowShareModal(true)}
            className="p-1.5 rounded-[5px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] transition cursor-pointer"
            title="Podijeli projekt javnim linkom ili QR kodom (tipka P)"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setConfiguratorOpen((v) => !v)}
            className={`hidden md:flex p-1.5 rounded-[5px] transition cursor-pointer ${
              configuratorOpen && !inspectorOpen
                ? 'bg-[#EFEDE8] text-[#141413]'
                : 'text-[#53524D] hover:bg-[#EFEDE8] hover:text-[#141413]'
            }`}
            title={configuratorOpen ? 'Sakrij desni panel konfiguratora' : 'Prikaži desni panel konfiguratora'}
          >
            <PanelLeft className="w-3.5 h-3.5 rotate-180" />
          </button>
        </div>
      </header>

      {/* SHARED PUBLIC LINK RECEIVER BANNER (Buyers / Field Mobile View / Cloud /p/:slug) */}
      {sharedBanner && (
        <div className="shrink-0 px-3 sm:px-5 py-2 bg-[#141413] text-[#F6F5F1] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs z-25">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`px-1.5 py-0.5 rounded-[3px] text-white font-mono text-[10px] uppercase tracking-[0.08em] shrink-0 ${
                sharedBanner.error ? 'bg-[#B42318]' : 'bg-[#B8502A]'
              }`}
            >
              {sharedBanner.error
                ? 'Greška linka'
                : sharedBanner.slug
                  ? `/p/${sharedBanner.slug}`
                  : 'Dijeljeni link'}
            </span>
            <span className="font-semibold truncate">
              {sharedBanner.error ? sharedBanner.error : sharedBanner.projectName}
            </span>
            {!sharedBanner.error && sharedBanner.senderNote && (
              <span className="text-white/75 truncate hidden md:inline">
                — {sharedBanner.senderNote}
              </span>
            )}
            {!sharedBanner.error && typeof sharedBanner.views === 'number' && (
              <span className="text-white/55 font-mono text-[10px] hidden sm:inline shrink-0">
                · {sharedBanner.views} pregleda
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!sharedBanner.error && (
              <button
                type="button"
                onClick={() => {
                  handleSaveProject(sharedBanner.projectName);
                  setSharedBanner((prev) => (prev ? { ...prev, saved: true } : null));
                }}
                className="px-2.5 py-1 rounded-[3px] bg-white/12 hover:bg-white/20 text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#D9825B]" />
                <span>{sharedBanner.saved ? 'Spremljeno!' : 'Spremi u projekte'}</span>
              </button>
            )}
            {!configuratorOpen && !sharedBanner.error && (
              <button
                type="button"
                onClick={() => setConfiguratorOpen(true)}
                className="hidden md:inline-flex items-center px-2.5 py-1 rounded-[3px] border border-white/20 hover:bg-white/10 text-white text-[11px] font-medium cursor-pointer transition"
              >
                Uredi projekt
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearShareTokenFromUrl();
                if (window.location.pathname.startsWith('/p/')) {
                  window.history.replaceState(null, '', '/');
                }
                setSharedBanner(null);
              }}
              className="p-1 rounded-[3px] text-white/70 hover:text-white hover:bg-white/10 cursor-pointer transition"
              title="Zatvori traku dijeljenog projekta"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* MOBILE-ONLY PHASE RAIL (< md) — Desktop uses the clean single 56px Porsche header! */}
      <div className="flex md:hidden shrink-0 items-center gap-1 px-3 bg-[#FCFBF8] border-b border-[#141413]/10 overflow-x-auto no-scrollbar">
        {PHASES.map((p) => {
          const status = getPhaseStatus(p.id);
          const locked = !canEnterPhase(p.id);
          const active = p.id === currentPhase;
          return (
            <button
              key={p.id}
              disabled={locked}
              onClick={() => {
                setCurrentPhase(p.id);
                setConfiguratorOpen(true);
                if (mobilePane === 'engineering') setMobilePane('materials');
              }}
              className={`relative px-2.5 py-2 text-[11px] font-display uppercase tracking-[0.06em] whitespace-nowrap flex items-center gap-1 transition border-b-2 ${
                locked
                  ? 'border-transparent text-[#7A7972]/40 cursor-not-allowed'
                  : active
                    ? 'border-[#D4522E] text-[#141413] font-semibold cursor-pointer'
                    : 'border-transparent text-[#53524D] cursor-pointer'
              }`}
            >
              <span className="font-mono text-[10px]">0{p.id}</span>
              <span>{p.shortTitle}</span>
              {status === 'error' && !locked && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#B42318]" />
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* DESKTOP PORSCHE CONFIGURATOR WORKSPACE: 3D STAGE LEFT + DRAWER RIGHT  */}
      {/* ===================================================================== */}
      <main className="hidden md:flex flex-1 min-h-0 relative overflow-hidden">
        {/* HERO FULL-BLEED 3D ARCHITECTURAL STAGE (LEFT — 75% OF VIEWPORT!) */}
        <section className="flex-1 min-w-0 h-full relative">
          <Viewport3D
            config={config}
            structural={structural}
            physics={physics}
            bom={bom}
            investor={investor}
            visiblePhase={visiblePhase}
            constructionMode={mode}
            canAdvancePhase={canAdvanceCurrentPhase}
            firstBlockingErrorPhase={firstBlockingErrorPhase}
            inspection={inspection}
            timelapsePlaying={timelapsePlaying}
            timelapseSpeed={timelapseSpeed}
            onUpdateInspection={handleUpdateInspection}
            onUpdateConfig={handleUpdateConfig}
            onOpenInspectorTab={handleOpenInspectorTab}
            onJumpToPhase={(p) => {
              if (!canEnterPhase(p)) return;
              setTimelapsePlaying(false);
              setInspectorOpen(false);
              setCurrentPhase(p);
              setConfiguratorOpen(true);
            }}
            onChangeConstructionMode={setMode}
            onToggleTimelapse={handleToggleTimelapse}
            onRestartTimelapse={handleRestartTimelapse}
            onChangeTimelapseSpeed={setTimelapseSpeed}
            onScrubTimelapsePhase={handleScrubTimelapsePhase}
            onOpenSiteMap={() => setShowSiteMap(true)}
            onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
            onOpenFieldAr={() => setShowFieldAr(true)}
            onOpenPhotoStudio={() => setShowPhotoStudio(true)}
            onOpenLayerExplorer={(assembly = 'wall') =>
              setLayerExplorerState({ open: true, initialAssembly: assembly })
            }
            onOpenInteriorConfigurator={() => setShowInteriorConfig(true)}
            onRegisterExportActions={handleRegisterViewportActions}
          />
        </section>

        {/* PORSCHE RIGHT-HAND CONFIGURATOR / INSPECTOR STUDIO DRAWER */}
        {(configuratorOpen || inspectorOpen) && (
          <aside className="w-[376px] xl:w-[404px] shrink-0 h-full border-l border-[#141413]/12 z-20 flex flex-col bg-[#FCFBF8]">
            {inspectorOpen ? (
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center text-xs font-mono text-[#7A7972]">
                    Učitavam elaborat...
                  </div>
                }
              >
                <EngineeringDashboard
                config={config}
                structural={structural}
                physics={physics}
                bom={bom}
                activeTab={inspectorTab}
                zadarZone={zadarZone}
                includePermits={includePermits}
                priceOverridesCount={Object.keys(priceOverrides).length}
                onChangeZadarZone={setZadarZone}
                onToggleIncludePermits={setIncludePermits}
                onUpdateUnitPrice={(code, val) =>
                  setPriceOverrides((prev) => ({ ...prev, [code]: val }))
                }
                onResetUnitPrices={() => setPriceOverrides({})}
                onImportUnitPrices={(overrides, zone) => {
                  setPriceOverrides(overrides);
                  if (zone) setZadarZone(zone);
                }}
                onUpdateConfig={handleUpdateConfig}
                cashflowAssumptions={cashflowAssumptions}
                onOpenCashflow={() => setShowCashflow(true)}
                onOpenTender={() => setShowTender(true)}
                onOpenComplex={() => setShowComplex(true)}
                onOpenLandScout={() => setShowLandScout(true)}
                onOpenLandScanner={() => setShowLandScanner(true)}
                onOpenOptimizer={() => setShowOptimizer(true)}
                onOpenSolarRoi={() => setShowSolarRoi(true)}
                onOpenZadarPermits={() => setShowZadarPermits(true)}
                onOpenEDozvolaRoadmap={() => setShowEDozvolaRoadmap(true)}
                onOpenLayerExplorer={(assembly = 'wall') =>
                  setLayerExplorerState({ open: true, initialAssembly: assembly })
                }
                onOpenBankDossier={() => setShowBankDossier(true)}
                onOpenFinancing={() => setShowFinancing(true)}
                onOpenCostInflation={() => setShowCostInflation(true)}
                onOpenCutAndFill={() => setShowCutAndFill(true)}
                onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
                onOpenTaxCalculator={() => setShowTaxCalc(true)}
                onOpenSubdivision={() => setShowSubdivision(true)}
                onChangeTab={setInspectorTab}
                onJumpToPhase={(p) => {
                  setInspectorOpen(false);
                  setCurrentPhase(p);
                  setConfiguratorOpen(true);
                }}
                onCaptureRenderPng={(upscale) =>
                  studioCoverPng ?? viewportActionsRef.current?.captureRenderPng(upscale) ?? null
                }
                onExportGlb={() => viewportActionsRef.current?.exportGlb() ?? Promise.resolve()}
                onClose={() => setInspectorOpen(false)}
              />
              </Suspense>
            ) : (
              <PhaseConfigurator
                config={config}
                activePhase={currentPhase}
                mode={mode}
                allChecks={allChecks}
                bom={bom}
                firstBlockingErrorPhase={firstBlockingErrorPhase}
                onChangePhase={(p) => {
                  if (!canEnterPhase(p)) return;
                  setTimelapsePlaying(false);
                  setCurrentPhase(p);
                }}
                onChangeMode={setMode}
                onStartFromGround={handleStartFromScratch}
                onUpdateConfig={handleUpdateConfig}
                onOpenFloorplan={() => setShowFloorplan(true)}
                onOpenSiteMap={() => setShowSiteMap(true)}
                onOpenLandScout={() => setShowLandScout(true)}
                onOpenComplex={() => setShowComplex(true)}
                onOpenInvestor={() => handleOpenInspectorTab('investor')}
                onOpenSolarRoi={() => setShowSolarRoi(true)}
                onOpenCutAndFill={() => setShowCutAndFill(true)}
                onOpenTechnicalDrawings={() => setShowTechnicalDrawings(true)}
                onOpenDalmatianWater={() => setShowDalmatianWater(true)}
              />
            )}
          </aside>
        )}
      </main>

      {/* ===================================================================== */}
      {/* INTENTIONAL MOBILE WORKSPACE (< md: 3 dedicated full-height panes)    */}
      {/* ===================================================================== */}
      <main className="flex md:hidden flex-1 min-h-0 flex-col overflow-hidden">
        <div className="flex-1 min-h-0 relative overflow-hidden">
          {/* Keep 3D viewport mounted when active */}
          <div className={mobilePane === 'viewport' ? 'w-full h-full' : 'hidden'}>
            <Viewport3D
              config={config}
              structural={structural}
              physics={physics}
              bom={bom}
              investor={investor}
              visiblePhase={visiblePhase}
              constructionMode={mode}
              canAdvancePhase={canAdvanceCurrentPhase}
              firstBlockingErrorPhase={firstBlockingErrorPhase}
              inspection={inspection}
              timelapsePlaying={timelapsePlaying}
              timelapseSpeed={timelapseSpeed}
              onUpdateInspection={handleUpdateInspection}
              onUpdateConfig={handleUpdateConfig}
              onOpenInspectorTab={handleOpenInspectorTab}
              onJumpToPhase={(p) => {
                if (!canEnterPhase(p)) return;
                setTimelapsePlaying(false);
                setCurrentPhase(p);
                setMobilePane('materials');
              }}
              onChangeConstructionMode={setMode}
              onToggleTimelapse={handleToggleTimelapse}
              onRestartTimelapse={handleRestartTimelapse}
              onChangeTimelapseSpeed={setTimelapseSpeed}
              onScrubTimelapsePhase={handleScrubTimelapsePhase}
              onOpenSiteMap={() => setShowSiteMap(true)}
              onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
              onOpenFieldAr={() => setShowFieldAr(true)}
              onOpenLayerExplorer={(assembly = 'wall') =>
                setLayerExplorerState({ open: true, initialAssembly: assembly })
              }
              onOpenInteriorConfigurator={() => setShowInteriorConfig(true)}
              onRegisterExportActions={handleRegisterViewportActions}
            />
          </div>

          {mobilePane === 'materials' && (
            <div className="w-full h-full">
              <PhaseConfigurator
                config={config}
                activePhase={currentPhase}
                mode={mode}
                allChecks={allChecks}
                bom={bom}
                firstBlockingErrorPhase={firstBlockingErrorPhase}
                onChangePhase={(p) => {
                  if (!canEnterPhase(p)) return;
                  setTimelapsePlaying(false);
                  setCurrentPhase(p);
                }}
                onChangeMode={setMode}
                onStartFromGround={handleStartFromScratch}
                onUpdateConfig={handleUpdateConfig}
                onOpenFloorplan={() => setShowFloorplan(true)}
                onOpenSiteMap={() => setShowSiteMap(true)}
                onOpenLandScout={() => setShowLandScout(true)}
                onOpenComplex={() => setShowComplex(true)}
                onOpenInvestor={() => {
                  setInspectorTab('investor');
                  setMobilePane('engineering');
                }}
                onOpenSolarRoi={() => setShowSolarRoi(true)}
                onOpenCutAndFill={() => setShowCutAndFill(true)}
                onOpenTechnicalDrawings={() => setShowTechnicalDrawings(true)}
                onOpenDalmatianWater={() => setShowDalmatianWater(true)}
              />
            </div>
          )}

          {mobilePane === 'engineering' && (
            <div className="w-full h-full">
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center text-xs font-mono text-[#7A7972]">
                    Učitavam inženjerski elaborat...
                  </div>
                }
              >
                <EngineeringDashboard
                config={config}
                structural={structural}
                physics={physics}
                bom={bom}
                activeTab={inspectorTab}
                zadarZone={zadarZone}
                includePermits={includePermits}
                priceOverridesCount={Object.keys(priceOverrides).length}
                onChangeZadarZone={setZadarZone}
                onToggleIncludePermits={setIncludePermits}
                onUpdateUnitPrice={(code, val) =>
                  setPriceOverrides((prev) => ({ ...prev, [code]: val }))
                }
                onResetUnitPrices={() => setPriceOverrides({})}
                onImportUnitPrices={(overrides, zone) => {
                  setPriceOverrides(overrides);
                  if (zone) setZadarZone(zone);
                }}
                onUpdateConfig={handleUpdateConfig}
                cashflowAssumptions={cashflowAssumptions}
                onOpenCashflow={() => setShowCashflow(true)}
                onOpenTender={() => setShowTender(true)}
                onOpenComplex={() => setShowComplex(true)}
                onOpenLandScout={() => setShowLandScout(true)}
                onOpenLandScanner={() => setShowLandScanner(true)}
                onOpenOptimizer={() => setShowOptimizer(true)}
                onOpenSolarRoi={() => setShowSolarRoi(true)}
                onOpenZadarPermits={() => setShowZadarPermits(true)}
                onOpenEDozvolaRoadmap={() => setShowEDozvolaRoadmap(true)}
                onOpenLayerExplorer={(assembly = 'wall') =>
                  setLayerExplorerState({ open: true, initialAssembly: assembly })
                }
                onOpenBankDossier={() => setShowBankDossier(true)}
                onOpenFinancing={() => setShowFinancing(true)}
                onOpenCostInflation={() => setShowCostInflation(true)}
                onOpenCutAndFill={() => setShowCutAndFill(true)}
                onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
                onOpenTaxCalculator={() => setShowTaxCalc(true)}
                onOpenSubdivision={() => setShowSubdivision(true)}
                onChangeTab={setInspectorTab}
                onJumpToPhase={(p) => {
                  setCurrentPhase(p);
                  setMobilePane('materials');
                }}
                onCaptureRenderPng={(upscale) =>
                  studioCoverPng ?? viewportActionsRef.current?.captureRenderPng(upscale) ?? null
                }
                onExportGlb={() => viewportActionsRef.current?.exportGlb() ?? Promise.resolve()}
              />
              </Suspense>
            </div>
          )}
        </div>

        {/* MOBILE PORSCHE LIVE PRICE, ROI & IZVODLJIVOST BAR */}
        <div className="shrink-0 px-3 py-2 bg-[#0E1014] border-t border-white/10 flex items-center justify-between gap-2 text-white">
          <button
            type="button"
            onClick={() => {
              setInspectorTab('bom');
              setMobilePane('engineering');
            }}
            className="text-left min-w-0 cursor-pointer"
          >
            <div className="font-display text-sm font-bold leading-none">
              {bom.grandTotalEur.toLocaleString('hr-HR')} €
            </div>
            <div className="text-[9.5px] font-mono text-white/60 mt-0.5 flex items-center gap-1.5">
              <span className={investor.netProfitEur >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {investor.netProfitEur >= 0 ? '+' : ''}
                {Math.round(investor.netProfitEur / 1000)}k € ({investor.roiPct.toFixed(0)}% ROI)
              </span>
              <span>· {physics.energyClass}</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setShowParcelAdvisor(true)}
            className="px-3 py-1.5 rounded-[4px] bg-[#D4522E] text-white font-display text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Izvodljivost
          </button>
        </div>

        {/* Dedicated Mobile Bottom Tab Bar */}
        <nav className="h-13 shrink-0 grid grid-cols-3 bg-[#FCFBF8] border-t border-[#141413]/10 text-[11px] font-medium">
          <button
            onClick={() => setMobilePane('viewport')}
            className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobilePane === 'viewport' ? 'text-[#141413] font-semibold' : 'text-[#87857E]'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>3D Model</span>
          </button>
          <button
            onClick={() => setMobilePane('materials')}
            className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobilePane === 'materials' ? 'text-[#141413] font-semibold' : 'text-[#87857E]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Materijali (F{currentPhase})</span>
          </button>
          <button
            onClick={() => setMobilePane('engineering')}
            className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer relative ${
              mobilePane === 'engineering' ? 'text-[#141413] font-semibold' : 'text-[#87857E]'
            }`}
          >
            <div className="relative">
              <Activity className="w-4 h-4" />
              {errorCount > 0 && (
                <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-[#B42318]" />
              )}
            </div>
            <span>Inženjering</span>
          </button>
        </nav>
      </main>

      {/* LAZY-LOADED STUDIO MODALS (Fast Code-Split Chunks) */}
      <Suspense
        fallback={
          <div className="fixed inset-0 z-50 bg-[#0B0C10]/65 backdrop-blur-xs flex items-center justify-center">
            <div className="px-4 py-2.5 rounded-[6px] bg-[#12151B] border border-white/15 text-xs font-mono text-white/85 shadow-2xl">
              Učitavam alat...
            </div>
          </div>
        }
      >
      {/* PORSCHE SPOTLIGHT COMMAND PALETTE (⌘K / Ctrl+K) */}
      {showCommandPalette && (
        <CommandPaletteModal
          onOpenSiteMap={() => setShowSiteMap(true)}
          onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
          onOpenSubdivision={() => setShowSubdivision(true)}
          onOpenTaxCalculator={() => setShowTaxCalc(true)}
          onOpenZadarPermits={() => setShowZadarPermits(true)}
          onOpenEDozvolaRoadmap={() => setShowEDozvolaRoadmap(true)}
          onOpenCashflow={() => setShowCashflow(true)}
          onOpenFinancing={() => setShowFinancing(true)}
          onOpenCostInflation={() => setShowCostInflation(true)}
          onOpenBankDossier={() => setShowBankDossier(true)}
          onOpenLandScout={() => setShowLandScout(true)}
          onOpenLandScanner={() => setShowLandScanner(true)}
          onOpenOptimizer={() => setShowOptimizer(true)}
          onOpenCompare={() => {
            setCompareInitialB(null);
            setShowCompare(true);
          }}
          onOpenCutAndFill={() => setShowCutAndFill(true)}
          onOpenLayerExplorer={() => setLayerExplorerState({ open: true, initialAssembly: 'wall' })}
          onOpenInteriorConfigurator={() => setShowInteriorConfig(true)}
          onOpenFloorplan={() => setShowFloorplan(true)}
          onOpenFieldAr={() => setShowFieldAr(true)}
          onOpenSolarRoi={() => setShowSolarRoi(true)}
          onOpenProjects={() => setShowProjects(true)}
          onOpenShare={() => setShowShareModal(true)}
          onOpenInspector={() => setInspectorOpen(true)}
          onOpenXrayMep={() => {
            setCurrentPhase(8);
            handleUpdateInspection({
              viewMode: 'xray_rebar',
              xrayLayers: {
                rebar: true,
                heating: true,
                water: true,
                drainage: true,
                solar: true,
              },
            });
            setMobilePane('viewport');
          }}
          onOpenPhotoStudio={() => {
            setPhotoStudioTab('gpu_pathtracer');
            setShowPhotoStudio(true);
          }}
          onOpenVideoTour={() => {
            setPhotoStudioTab('video_tour');
            setShowPhotoStudio(true);
          }}
          onToggleSunHeatmap={() => {
            setCurrentPhase(8);
            handleUpdateInspection({
              showSunHeatmap: !inspection.showSunHeatmap,
              viewMode: 'realistic',
            });
            setMobilePane('viewport');
          }}
          onSelectPreset={handleSelectPreset}
          onSetAtmosphere={(atmo) => {
            if (atmo === 'night') {
              handleUpdateInspection({ nightMode: true, viewMode: 'realistic' });
            } else if (atmo === 'golden') {
              handleUpdateInspection({
                nightMode: false,
                sunHour: 18.8,
                sunSeason: 'summer',
                viewMode: 'realistic',
              });
            } else {
              handleUpdateInspection({
                nightMode: false,
                sunHour: 13.5,
                sunSeason: 'summer',
                viewMode: 'realistic',
              });
            }
          }}
          onStartWalkthrough={() => {
            setTimelapsePlaying(false);
            setCurrentPhase(8);
            handleUpdateInspection({ walkthroughActive: true, viewMode: 'realistic' });
          }}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {/* SWISS ARCHITECTURAL 2D FLOORPLAN MODAL */}
      {showFloorplan && (
        <FloorplanEditorModal
          config={config}
          maxClearSpanM={structural.maxClearSpanM}
          onUpdateFloorplan={(layout) => handleUpdateConfig({ floorplan: layout })}
          onUpdateDimensions={(widthM, lengthM) => handleUpdateConfig({ widthM, lengthM })}
          onOpenDollhouseView={() => {
            setCurrentPhase(8);
            setMobilePane('viewport');
            viewportActionsRef.current?.setDollhouseCut?.(0);
          }}
          onClose={() => setShowFloorplan(false)}
        />
      )}

      {/* REAL ZADAR LOCATION, CADASTRAL PARCEL & 3D TERRAIN MODAL */}
      {showSiteMap && (
        <SiteLocationModal
          config={config}
          currentZadarZone={zadarZone}
          onApplySite={(site: SiteLocationConfig, opts) => {
            const patch: Partial<BuildingConfig> = {
              siteLocation: site,
            };
            if (opts.syncSlope) {
              patch.terrainSlopeDeg = Math.round(site.realSlopeDeg);
            }
            if (opts.syncZoneAndClimate) {
              patch.climateZone = 'coastal';
              patch.seismicZone = 'dalmatia';
              setZadarZone(site.detectedZadarZone);
            }
            if (opts.autoFitBuilding) {
              patch.widthM = opts.autoFitBuilding.widthM;
              patch.lengthM = opts.autoFitBuilding.lengthM;
              patch.floors = opts.autoFitBuilding.floors;
              if (config.multiUnit?.enabled && opts.autoFitBuilding.unitsPerFloor) {
                patch.multiUnit = {
                  ...config.multiUnit,
                  unitsPerFloor: opts.autoFitBuilding.unitsPerFloor,
                  hasElevator:
                    opts.autoFitBuilding.floors >= 4 ? true : config.multiUnit.hasElevator,
                };
              }
            }
            handleUpdateConfig(patch);
          }}
          onClearSite={() => handleUpdateConfig({ siteLocation: undefined })}
          onOpenParcelAdvisor={(site: SiteLocationConfig, opts) => {
            const patch: Partial<BuildingConfig> = {
              siteLocation: site,
            };
            if (opts.syncSlope) {
              patch.terrainSlopeDeg = Math.round(site.realSlopeDeg);
            }
            if (opts.syncZoneAndClimate) {
              patch.climateZone = 'coastal';
              patch.seismicZone = 'dalmatia';
              setZadarZone(site.detectedZadarZone);
            }
            handleUpdateConfig(patch);
            setShowSiteMap(false);
            setShowParcelAdvisor(true);
          }}
          onOpenSubdivision={(site: SiteLocationConfig) => {
            handleUpdateConfig({ siteLocation: site });
            setShowSiteMap(false);
            setShowSubdivision(true);
          }}
          onClose={() => setShowSiteMap(false)}
        />
      )}

      {/* PARCEL SUBDIVISION (PARCELACIJA) & MERGING (OKRUPNJAVANJE) ON DGU MAP */}
      {showSubdivision && (
        <ParcelSubdivisionModal
          config={config}
          zadarZone={zadarZone}
          onApplyStrategyTo3D={(nextCfg, zone) => {
            setZadarZone(zone);
            setConfig(structuredClone(nextCfg));
            setActiveSavedId(null);
            setCurrentPhase(8);
            setShowSubdivision(false);
            setMobilePane('viewport');
          }}
          onClose={() => setShowSubdivision(false)}
        />
      )}

      {/* AUTOMATIC PARCEL FEASIBILITY ADVISOR & 3 READY-TO-LOAD 3D VARIANTS */}
      {showParcelAdvisor && (
        <ParcelAdvisorModal
          config={config}
          zadarZone={zadarZone}
          onApplyVariant={(variantCfg, zone) => {
            setZadarZone(zone);
            setConfig(structuredClone(variantCfg));
            setActiveSavedId(null);
            setCurrentPhase(8);
            setShowParcelAdvisor(false);
            setMobilePane('viewport');
          }}
          onCompareVariant={(label, variantCfg) => {
            setCompareInitialB({ label, config: structuredClone(variantCfg) });
            setShowParcelAdvisor(false);
            setShowCompare(true);
          }}
          onOpenSiteMap={() => setShowSiteMap(true)}
          onOpenTaxCalculator={() => setShowTaxCalc(true)}
          onCaptureRenderPng={(upscale) =>
            studioCoverPng ?? viewportActionsRef.current?.captureRenderPng(upscale) ?? null
          }
          onClose={() => setShowParcelAdvisor(false)}
        />
      )}

      {/* CROATIAN REAL ESTATE TAX CALCULATOR (d.o.o. vs. Fizička osoba) */}
      {showTaxCalc && (
        <CroatianTaxModal
          config={config}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          onClose={() => setShowTaxCalc(false)}
        />
      )}

      {/* GANTT CONSTRUCTION SCHEDULE & MONTHLY CASH-FLOW MODAL */}
      {showCashflow && (
        <CashflowModal
          config={config}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          assumptions={cashflowAssumptions}
          onChangeAssumptions={setCashflowOverride}
          onOpenFinancing={() => setShowFinancing(true)}
          onOpenCostInflation={() => setShowCostInflation(true)}
          onClose={() => setShowCashflow(false)}
        />
      )}

      {/* COST INFLATION & BREAK-EVEN PRICE ALARMS MODAL */}
      {showCostInflation && (
        <CostInflationModal
          config={config}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          cashflowAssumptions={cashflowAssumptions}
          onApplyInflationToBom={(overrides) => setPriceOverrides(overrides)}
          onClose={() => setShowCostInflation(false)}
        />
      )}

      {/* FINANCING COMPARISON: CASH vs. HOUSING LOAN vs. BANK PROJECT LOAN */}
      {showFinancing && (
        <FinancingCompareModal
          config={config}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          cashflowAssumptions={cashflowAssumptions}
          onOpenCashflow={() => setShowCashflow(true)}
          onOpenBankDossier={() => setShowBankDossier(true)}
          onClose={() => setShowFinancing(false)}
        />
      )}

      {/* 3D TERRAIN CUT & FILL KARST EXCAVATION & RETAINING WALLS CALCULATOR */}
      {showCutAndFill && (
        <CutAndFillModal
          config={config}
          zadarZone={zadarZone}
          onUpdateConfig={handleUpdateConfig}
          onViewExcavationPhase3D={() => {
            if (mode === 'sandbox') setMode('guided_free');
            setTimelapsePlaying(false);
            setCurrentPhase(1);
            setMobilePane('viewport');
          }}
          onClose={() => setShowCutAndFill(false)}
        />
      )}

      {/* INTERACTIVE 3D WALL & ROOF LAYER EXPLORER (Exploded Specimen + Glaser Dew Point) */}
      {layerExplorerState.open && (
        <LayerExplorerModal
          config={config}
          zadarZone={zadarZone}
          initialAssembly={layerExplorerState.initialAssembly}
          onJumpToPhase={(p) => {
            setCurrentPhase(p);
            setConfiguratorOpen(true);
            setMobilePane('materials');
          }}
          onClose={() => setLayerExplorerState((s) => ({ ...s, open: false }))}
        />
      )}

      {/* AUTOMATIC 2-PAGE BANK CREDIT DOSSIER MODAL & PDF GENERATOR */}
      {showBankDossier && (
        <BankDossierModal
          config={config}
          structural={structural}
          physics={physics}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          onCaptureRenderPng={(upscale) =>
            studioCoverPng ?? viewportActionsRef.current?.captureRenderPng(upscale) ?? null
          }
          onClose={() => setShowBankDossier(false)}
        />
      )}

      {/* ZADAR COUNTY PERMITS, MUNICIPAL CONTRIBUTIONS & UTILITIES CALCULATOR */}
      {showZadarPermits && (
        <ZadarPermitsModal
          config={config}
          zadarZone={zadarZone}
          onSyncBomZone={(zone) => setZadarZone(zone)}
          onOpenEDozvolaRoadmap={() => setShowEDozvolaRoadmap(true)}
          onClose={() => setShowZadarPermits(false)}
        />
      )}

      {/* eDOZVOLA ROADMAP — PARCEL-SPECIFIC PERMIT DOCUMENTS & TIMELINE CHECKLIST */}
      {showEDozvolaRoadmap && (
        <EDozvolaRoadmapModal
          config={config}
          zadarZone={zadarZone}
          onOpenZadarPermits={() => setShowZadarPermits(true)}
          onClose={() => setShowEDozvolaRoadmap(false)}
        />
      )}

      {/* PHOTO STUDIO 4K — PROGRESSIVE GPU PATH-TRACING, 3D VIDEO & BLENDER CYCLES */}
      {showPhotoStudio && (
        <PhotoStudio4KModal
          config={config}
          structural={structural}
          physics={physics}
          inspection={inspection}
          initialTab={photoStudioTab}
          currentCameraPose={viewportActionsRef.current?.getCameraPose?.() ?? null}
          activeCoverPng={studioCoverPng}
          onSetPdfCoverPng={setStudioCoverPng}
          onClose={() => setShowPhotoStudio(false)}
        />
      )}

      {/* FIELD AR CAMERA MODAL (Mobile On-Site 1:1 + Upper-Floor View) */}
      {showFieldAr && (
        <FieldArModal
          config={config}
          structural={structural}
          physics={physics}
          inspection={inspection}
          onSyncGpsToSite={async (lat, lng) => {
            const det = detectZadarZone(lat, lng);
            const [terrain, osm] = await Promise.all([
              fetchRealTerrainAtCoordinate(lat, lng, 16, 4, 225),
              fetchOsmNeighborBuildings(lat, lng, 110, 9),
            ]);
            const sea = computeSeaMetrics(lat, lng, terrain.elevationM);
            const ppuZoning = await detectZadarPpuZoneAt(
              lat,
              lng,
              sea.distanceToSeaKm,
              osm.buildings.length,
            );
            setZadarZone(det.zone);
            handleUpdateConfig({
              terrainSlopeDeg: Math.round(terrain.realSlopeDeg),
              climateZone: 'coastal',
              seismicZone: 'dalmatia',
              siteLocation: {
                name: `GPS Parcela (${det.municipality.replace('k.o. ', '')})`,
                cadastralMunicipality: det.municipality,
                parcelNumber: 'GPS',
                lat,
                lng,
                elevationM: terrain.elevationM,
                realSlopeDeg: terrain.realSlopeDeg,
                slopeAspectDeg: terrain.slopeAspectDeg,
                buildingRotationDeg: config.siteLocation?.buildingRotationDeg ?? 0,
                parcelWidthM: config.siteLocation?.parcelWidthM ?? 24,
                parcelDepthM: config.siteLocation?.parcelDepthM ?? 28,
                setbackM: ppuZoning.minSetbackM,
                roadSetbackM: ppuZoning.minRoadSetbackM,
                seaBearingDeg: sea.seaBearingDeg,
                distanceToSeaKm: sea.distanceToSeaKm,
                hasSeaView: sea.hasSeaView,
                detectedZadarZone: det.zone,
                elevationGrid: terrain.elevationGrid,
                neighborBuildings: osm.buildings,
                neighborSource: osm.source,
                showNeighborsIn3D: true,
                terrainTextureMode: 'orthophoto',
                orthophotoOpacity: 0.95,
                ppuZoning,
              },
            });
            setShowFieldAr(false);
          }}
          onClose={() => setShowFieldAr(false)}
        />
      )}

      {/* SHARE PROJECT PUBLIC LINK & QR CODE MODAL */}
      {showShareModal && (
        <ShareProjectModal
          config={config}
          zadarZone={zadarZone}
          includePermits={includePermits}
          priceOverrides={priceOverrides}
          inspection={inspection}
          bom={bom}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* SOLAR PV + BATTERY + EV CHARGER (SOLAR ROI ZADAR) MODAL */}
      {showSolarRoi && (
        <SolarRoiModal
          config={config}
          onApplySolarEv={(solarEv) => handleUpdateConfig({ solarEv })}
          onClose={() => setShowSolarRoi(false)}
        />
      )}

      {/* ZADAR / HR LAND SCANNER — AUTOMATIC VACANT PARCEL HUNTER & ROI RANKER */}
      {showLandScanner && (
        <LandScannerModal
          onLoadParcelTo3D={(nextCfg, zone, openAdvisor) => {
            setZadarZone(zone);
            setConfig(structuredClone(nextCfg));
            setActiveSavedId(null);
            setCurrentPhase(8);
            setShowLandScanner(false);
            setMobilePane('viewport');
            if (openAdvisor) {
              setShowParcelAdvisor(true);
            }
          }}
          onClose={() => setShowLandScanner(false)}
        />
      )}

      {/* LAND SCOUT — COMPARE 3 REAL ZADAR PARCELS BEFORE BUYING */}
      {showLandScout && (
        <LandScoutModal
          config={config}
          zadarZone={zadarZone}
          candidates={landScoutCandidates}
          onChangeCandidates={setLandScoutCandidates}
          onActivateParcel={(site, landCostEur, expectedSalePriceEurM2, floors, soilClass, zone) => {
            const baseMu = getDefaultMultiUnitConfig(config, zone);
            setZadarZone(zone);
            handleUpdateConfig({
              siteLocation: site,
              terrainSlopeDeg: Math.round(site.realSlopeDeg),
              soilClass,
              climateZone: 'coastal',
              seismicZone: 'dalmatia',
              floors,
              multiUnit: {
                ...baseMu,
                landCostEur,
                targetSalePriceEurM2: expectedSalePriceEurM2,
                hasElevator: floors >= 4 ? true : baseMu.hasElevator,
              },
            });
          }}
          onClose={() => setShowLandScout(false)}
        />
      )}

      {/* SMART 1-CLICK COST, STATICS & ROI OPTIMIZER MODAL */}
      {showOptimizer && (
        <OptimizerModal
          config={config}
          zadarZone={zadarZone}
          includePermits={includePermits}
          onApplyConfig={(nextCfg) => {
            setConfig(structuredClone(nextCfg));
            setActiveSavedId(null);
          }}
          onCompareProposal={(label, proposalCfg) => {
            setCompareInitialB({ label, config: structuredClone(proposalCfg) });
            setShowCompare(true);
          }}
          onClose={() => setShowOptimizer(false)}
        />
      )}

      {/* MULTI-BUILDING COMPLEX / URBAN SETTLEMENT MASTERPLAN MODAL */}
      {showComplex && (
        <ComplexStudioModal
          config={config}
          bom={bom}
          investor={investor}
          zadarZone={zadarZone}
          onApplyComplex={(companions, parcelPatch) => {
            const patch: Partial<BuildingConfig> = {
              complexBuildings: companions.length > 0 ? companions : undefined,
            };
            if (parcelPatch && config.siteLocation) {
              patch.siteLocation = {
                ...config.siteLocation,
                parcelWidthM: parcelPatch.parcelWidthM,
                parcelDepthM: parcelPatch.parcelDepthM,
              };
            }
            handleUpdateConfig(patch);
          }}
          onCaptureRenderPng={(upscale) =>
            studioCoverPng ?? viewportActionsRef.current?.captureRenderPng(upscale) ?? null
          }
          onClose={() => setShowComplex(false)}
        />
      )}

      {/* CONTRACTOR TENDER & BID COMPARISON MODAL */}
      {showTender && (
        <TenderModal
          config={config}
          bom={bom}
          zadarZone={zadarZone}
          bids={contractorBids}
          onChangeBids={setContractorBidsOverride}
          onClose={() => setShowTender(false)}
        />
      )}

      {/* 1-CLICK 2D TECHNICAL ARCHITECTURAL DRAWINGS (1:100 FLOORPLANS, 4 ELEVATIONS, SECTION A-A -> PDF / DXF / SVG) */}
      {showTechnicalDrawings && (
        <TechnicalDrawingsModal
          config={config}
          structural={structural}
          bom={bom}
          physics={physics}
          onClose={() => setShowTechnicalDrawings(false)}
        />
      )}

      {/* DALMATIAN KARST WATER & DRAINAGE MODULE (RAINWATER CISTERN, SBR BIO-PURIFIER, SOAKAWAY PIT, OIL SEPARATOR) */}
      {showDalmatianWater && (
        <DalmatianWaterModal
          config={config}
          onUpdateConfig={handleUpdateConfig}
          onClose={() => setShowDalmatianWater(false)}
        />
      )}

      {/* PROJECTS ARCHIVE & CLOUD SYNC MODAL */}
      {showProjects && (
        <ProjectsModal
          currentConfig={config}
          activeSavedId={activeSavedId}
          savedProjects={savedProjects}
          zadarZone={zadarZone}
          includePermits={includePermits}
          priceOverrides={priceOverrides}
          inspection={inspection}
          bom={bom}
          onSaveProject={handleSaveProject}
          onLoadProject={handleLoadSavedProject}
          onLoadCloudProject={handleLoadCloudProject}
          onImportProject={handleImportProject}
          onDeleteProject={handleDeleteSavedProject}
          onDuplicateProject={handleDuplicateSavedProject}
          onCompareWithProject={handleCompareWithSavedProject}
          onClose={() => setShowProjects(false)}
        />
      )}

      {/* ROOM-BY-ROOM 3D INTERIOR CONFIGURATOR & TURNKEY FURNITURE BOM MODAL */}
      {showInteriorConfig && (
        <InteriorConfiguratorModal
          config={config}
          onUpdateConfig={handleUpdateConfig}
          onEnterRoomWalkthrough={(room) => {
            setShowInteriorConfig(false);
            setCurrentPhase(8);
            setMobilePane('viewport');
            viewportActionsRef.current?.enterRoomWalkthrough?.(room);
          }}
          onClose={() => setShowInteriorConfig(false)}
        />
      )}

      {/* VARIANT A vs VARIANT B ENGINEERING COMPARISON WORKSPACE */}
      {showCompare && (
        <CompareVariantsModal
          currentConfig={config}
          initialVariantB={compareInitialB}
          savedProjects={savedProjects}
          onApplyToScene={(nextCfg) => {
            setConfig(structuredClone(nextCfg));
            setActiveSavedId(null);
          }}
          onSaveVariant={handleSaveVariantFromCompare}
          onClose={() => setShowCompare(false)}
        />
      )}
      </Suspense>
    </div>
  );
}

export default App;
