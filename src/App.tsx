import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BookmarkPlus,
  Box,
  Calculator,
  Calendar,
  ChevronDown,
  Compass,
  FileText,
  FolderOpen,
  Grid,
  Landmark,
  Layers,
  MapPin,
  Moon,
  Mountain,
  PanelLeft,
  Redo2,
  Scale,
  Scissors,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { BankDossierModal } from './components/BankDossierModal';
import { CashflowModal } from './components/CashflowModal';
import { CompareVariantsModal } from './components/CompareVariantsModal';
import { ComplexStudioModal } from './components/ComplexStudioModal';
import { CroatianTaxModal } from './components/CroatianTaxModal';
import { CutAndFillModal } from './components/CutAndFillModal';
import { EngineeringDashboard } from './components/EngineeringDashboard';
import { FieldArModal } from './components/FieldArModal';
import { FloorplanEditorModal } from './components/FloorplanEditorModal';
import { LandScoutModal } from './components/LandScoutModal';
import { LayerExplorerModal } from './components/LayerExplorerModal';
import { OptimizerModal } from './components/OptimizerModal';
import { ParcelAdvisorModal } from './components/ParcelAdvisorModal';
import { ParcelSubdivisionModal } from './components/ParcelSubdivisionModal';
import { PhaseConfigurator } from './components/PhaseConfigurator';
import { ProjectsModal } from './components/ProjectsModal';
import { ShareProjectModal } from './components/ShareProjectModal';
import { SiteLocationModal } from './components/SiteLocationModal';
import { SolarRoiModal } from './components/SolarRoiModal';
import { TenderModal } from './components/TenderModal';
import { Viewport3D, type InspectorTabId, type ViewportExportActions } from './components/Viewport3D';
import { ZadarPermitsModal } from './components/ZadarPermitsModal';
import { PHASES } from './data/materials';
import { BUILDING_PRESETS } from './data/presets';
import { computeBom } from './engine/bom';
import { evaluateBuildingPhysics } from './engine/buildingPhysics';
import { getDefaultCashflowAssumptions, type CashflowAssumptions } from './engine/cashflow';
import { computeSeaMetrics, detectZadarZone, fetchRealTerrainAtCoordinate } from './engine/geolocation';
import { computeInvestorFeasibility, getDefaultMultiUnitConfig } from './engine/investor';
import { createDefaultLandScoutCandidates, type LandScoutCandidate } from './engine/landScout';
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
      : structuredClone(BUILDING_PRESETS.house.config),
  );
  const [mode, setMode] = useState<ConstructionMode>('guided_free');
  const [currentPhase, setCurrentPhase] = useState<number>(() =>
    typeof initialAutoSave?.currentPhase === 'number'
      ? Math.max(0, Math.min(8, initialAutoSave.currentPhase))
      : 8,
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
  const [showOptimizer, setShowOptimizer] = useState(false);
  const [showSolarRoi, setShowSolarRoi] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showFieldAr, setShowFieldAr] = useState(false);
  const [showZadarPermits, setShowZadarPermits] = useState(false);
  const [showBankDossier, setShowBankDossier] = useState(false);
  const [showCutAndFill, setShowCutAndFill] = useState(false);
  const [showParcelAdvisor, setShowParcelAdvisor] = useState(false);
  const [showTaxCalc, setShowTaxCalc] = useState(false);
  const [showSubdivision, setShowSubdivision] = useState(false);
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
  const [sharedBanner, setSharedBanner] = useState<{
    projectName: string;
    senderNote?: string;
    presentationMode: boolean;
    saved?: boolean;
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
  const [autoSaveTick, setAutoSaveTick] = useState<number>(() => initialAutoSave?.savedAt ?? 0);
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

  // Debounced Auto-Save to localStorage (restores seamlessly on refresh/tab reopen)
  useEffect(() => {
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
        };
        window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
        setAutoSaveTick(payload.savedAt);
      } catch {
        // ignore storage quota errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [config, zadarZone, includePermits, priceOverrides, currentPhase]);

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

  const visiblePhase = mode === 'sandbox' && !timelapsePlaying ? 8 : currentPhase;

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
      if (mode === 'sandbox') setMode('guided_free');
      setTimelapsePlaying(false);
      setCurrentPhase(phase);
    },
    [mode],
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

  const handleStartFromScratch = () => {
    setMode('guided_strict');
    setCurrentPhase(0);
    setConfiguratorOpen(true);
    setInspection((prev) => ({ ...prev, viewMode: 'realistic' }));
  };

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
        if (toolsMenuOpen) {
          setToolsMenuOpen(false);
          return;
        }
        if (showCompare) setShowCompare(false);
        else if (showSubdivision) setShowSubdivision(false);
        else if (showTaxCalc) setShowTaxCalc(false);
        else if (showParcelAdvisor) setShowParcelAdvisor(false);
        else if (showCutAndFill) setShowCutAndFill(false);
        else if (showBankDossier) setShowBankDossier(false);
        else if (layerExplorerState.open) setLayerExplorerState((s) => ({ ...s, open: false }));
        else if (showZadarPermits) setShowZadarPermits(false);
        else if (showFieldAr) setShowFieldAr(false);
        else if (showShareModal) setShowShareModal(false);
        else if (showSolarRoi) setShowSolarRoi(false);
        else if (showLandScout) setShowLandScout(false);
        else if (showOptimizer) setShowOptimizer(false);
        else if (showComplex) setShowComplex(false);
        else if (showTender) setShowTender(false);
        else if (showCashflow) setShowCashflow(false);
        else if (showProjects) setShowProjects(false);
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
    toolsMenuOpen,
    showCompare,
    showSubdivision,
    showTaxCalc,
    showParcelAdvisor,
    showCutAndFill,
    showBankDossier,
    layerExplorerState.open,
    showZadarPermits,
    showFieldAr,
    showShareModal,
    showSolarRoi,
    showLandScout,
    showOptimizer,
    showComplex,
    showTender,
    showCashflow,
    showProjects,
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
      {/* TOP PORSCHE CONFIGURATOR HEADER (56px — Obsidian Precision Chrome)    */}
      {/* ===================================================================== */}
      <header className="h-14 shrink-0 px-3.5 sm:px-5 flex items-center justify-between gap-3 bg-[#FCFBF8] border-b border-[#141413]/10 z-30 relative">
        {/* Left: Sidebar Toggle, Porsche Crest Brand, Model Selector, Projects & Undo/Redo */}
        <div className="flex items-center gap-2.5 min-w-0 overflow-hidden">
          <button
            onClick={() => setConfiguratorOpen((v) => !v)}
            className={`hidden md:flex p-1.5 rounded-[5px] transition cursor-pointer shrink-0 ${
              configuratorOpen
                ? 'bg-[#EFEDE8] text-[#141413]'
                : 'text-[#53524D] hover:bg-[#EFEDE8] hover:text-[#141413]'
            }`}
            title={configuratorOpen ? 'Sakrij panel konfiguratora' : 'Prikaži panel konfiguratora'}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <svg width="20" height="20" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M2 15.5V6.2L9 2L16 6.2V15.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M2 15.5H16" stroke="currentColor" strokeWidth="1.5" />
              <path d="M9 2V15.5" stroke="#D4522E" strokeWidth="1.5" />
            </svg>
            <span className="hidden sm:inline font-display text-[13px] font-semibold tracking-[0.24em] uppercase text-[#141413]">
              STRUKTURA
            </span>
          </div>

          <div className="w-px h-4 bg-[#141413]/12 hidden sm:block shrink-0" />

          <select
            aria-label="Predložak građevine"
            value={config.buildingType}
            onChange={(e) => handleSelectPreset(e.target.value as BuildingTypeId)}
            className="font-display text-xs font-semibold uppercase tracking-[0.04em] text-[#141413] bg-[#F6F5F1] hover:bg-[#EFEDE8] border border-[#141413]/12 px-2.5 py-1.5 rounded-[5px] cursor-pointer truncate min-w-0 max-w-[140px] sm:max-w-[205px] transition"
          >
            {Object.values(BUILDING_PRESETS).map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setShowProjects(true)}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] transition cursor-pointer shrink-0"
            title="Spremi / učitaj projekte (tipka S)"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Projekti</span>
            {savedProjects.length > 0 && (
              <span className="font-mono text-[10px] text-[#87857E]">{savedProjects.length}</span>
            )}
          </button>

          {/* Compact Undo / Redo + Auto-Save Dot */}
          <div className="hidden lg:flex items-center gap-0.5 pl-2 border-l border-[#141413]/10 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyCounts.undo === 0}
              className="p-1.5 rounded-[5px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title={`Poništi promjenu (⌘Z / Ctrl+Z)${historyCounts.undo > 0 ? ` · ${historyCounts.undo} koraka` : ''}`}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyCounts.redo === 0}
              className="p-1.5 rounded-[5px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="Ponovi promjenu (⌘⇧Z / Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            {autoSaveTick > 0 && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-emerald-400 ml-1 shrink-0"
                title="Automatsko čuvanje zadnjeg rada je aktivno"
              />
            )}
          </div>
        </div>

        {/* Right: Primary Porsche Actions + Clean Organized "Alati" Studio Dropdown */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setShowSiteMap(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border text-xs font-medium transition cursor-pointer ${
              config.siteLocation
                ? 'border-[#D4522E]/60 bg-[#D4522E]/12 text-[#141413] hover:border-[#D4522E]'
                : 'border-[#141413]/15 hover:border-[#141413]/40 text-[#141413]'
            }`}
            title="Stvarna lokacija, DGU katastarska čestica i 3D teren (tipka M)"
          >
            <MapPin className="w-3.5 h-3.5 text-[#D4522E]" />
            <span className="hidden md:inline max-w-[115px] truncate">
              {config.siteLocation
                ? config.siteLocation.name.replace('Zadar — ', '')
                : 'Lokacija'}
            </span>
          </button>

          <button
            onClick={() => setShowParcelAdvisor(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] bg-[#D4522E] hover:bg-[#E5633E] text-xs font-semibold text-white transition cursor-pointer shadow-xs"
            title="Automatski elaborat izvodljivosti čestice, radar zamki i 3 gotove 3D varijante (tipka I)"
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Izvodljivost</span>
          </button>

          <button
            onClick={() => setShowFloorplan(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-[#141413]/15 hover:border-[#141413]/40 text-xs font-medium text-[#141413] transition cursor-pointer"
            title="Interaktivni 2D/3D tlocrt (tipka F)"
          >
            <Grid className="w-3.5 h-3.5 text-[#53524D]" />
            <span className="hidden xl:inline">2D Tlocrt</span>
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
                        label: 'Gantogram & Cash-Flow',
                        key: 'G',
                        icon: <Calendar className="w-3.5 h-3.5 text-[#B8502A]" />,
                        onClick: () => setShowCashflow(true),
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
            onClick={() => setShowShareModal(true)}
            className="porsche-primary-btn flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] border border-[#141413]/20 bg-[#141413] hover:bg-[#2b2a28] text-xs font-semibold text-[#F6F5F1] transition cursor-pointer"
            title="Podijeli projekt javnim linkom ili QR kodom (tipka P)"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Podijeli</span>
          </button>

          <button
            onClick={() => setInspectorOpen((v) => !v)}
            className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-xs font-semibold transition cursor-pointer border ${
              inspectorOpen
                ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-transparent'
                : 'bg-[#F6F5F1] hover:bg-[#EFEDE8] text-[#141413] border-[#141413]/15'
            }`}
            title="Inženjerski elaborat i troškovnik (tipka E)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Elaborat</span>
            {errorCount > 0 && (
              <span
                className={`font-mono text-[10px] px-1.5 rounded-full font-semibold ${
                  inspectorOpen
                    ? 'bg-[#B42318] text-white'
                    : 'bg-[#B42318]/15 text-[#B42318]'
                }`}
              >
                {errorCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* SHARED PUBLIC LINK RECEIVER BANNER (Buyers / Field Mobile View) */}
      {sharedBanner && (
        <div className="shrink-0 px-3 sm:px-5 py-2 bg-[#141413] text-[#F6F5F1] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs z-25">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#B8502A] text-white font-mono text-[10px] uppercase tracking-[0.08em] shrink-0">
              Dijeljeni link
            </span>
            <span className="font-semibold truncate">{sharedBanner.projectName}</span>
            {sharedBanner.senderNote && (
              <span className="text-white/75 truncate hidden md:inline">
                — {sharedBanner.senderNote}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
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
            {!configuratorOpen && (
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

      {/* PORSCHE-STYLE HORIZONTAL PHASE CONFIGURATOR BAR (All Screens, Zero Clutter) */}
      <div className="shrink-0 flex items-center gap-1 px-3.5 sm:px-5 bg-[#FCFBF8] border-b border-[#141413]/10 overflow-x-auto no-scrollbar">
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
              className={`relative px-3 py-2.5 text-[11px] font-display uppercase tracking-[0.08em] whitespace-nowrap flex items-center gap-1.5 transition border-b-2 ${
                locked
                  ? 'border-transparent text-[#7A7972]/40 cursor-not-allowed'
                  : active
                    ? 'border-[#D4522E] text-[#141413] font-semibold cursor-pointer'
                    : 'border-transparent text-[#53524D] hover:text-[#141413] cursor-pointer'
              }`}
            >
              <span
                className={`font-mono text-[10px] ${
                  active ? 'text-[#D4522E] font-bold' : 'opacity-65'
                }`}
              >
                0{p.id}
              </span>
              <span>{p.shortTitle}</span>
              {status === 'error' && !locked && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#B42318]" />
              )}
              {status === 'warning' && !locked && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#9A5807]" />
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* DESKTOP & TABLET SPATIAL WORKSPACE (md+)                              */}
      {/* ===================================================================== */}
      <main className="hidden md:flex flex-1 min-h-0 relative overflow-hidden">
        {/* LEFT PHASE CONFIGURATOR: Docked on lg+, Slide-Over on md tablet */}
        {configuratorOpen && (
          <aside className="w-[360px] xl:w-[376px] shrink-0 h-full border-r border-[#141413]/10 z-20 lg:relative absolute inset-y-0 left-0 shadow-xl lg:shadow-none">
            <PhaseConfigurator
              config={config}
              activePhase={currentPhase}
              mode={mode}
              allChecks={allChecks}
              onChangePhase={setCurrentPhase}
              onUpdateConfig={handleUpdateConfig}
              onOpenFloorplan={() => setShowFloorplan(true)}
              onOpenSiteMap={() => setShowSiteMap(true)}
              onOpenLandScout={() => setShowLandScout(true)}
              onOpenComplex={() => setShowComplex(true)}
              onOpenInvestor={() => handleOpenInspectorTab('investor')}
              onOpenSolarRoi={() => setShowSolarRoi(true)}
              onOpenCutAndFill={() => setShowCutAndFill(true)}
            />
          </aside>
        )}

        {/* HERO FULL-BLEED 3D ARCHITECTURAL STAGE */}
        <section className="flex-1 min-w-0 h-full relative">
          <Viewport3D
            config={config}
            structural={structural}
            physics={physics}
            bom={bom}
            investor={investor}
            visiblePhase={visiblePhase}
            inspection={inspection}
            timelapsePlaying={timelapsePlaying}
            timelapseSpeed={timelapseSpeed}
            onUpdateInspection={handleUpdateInspection}
            onUpdateConfig={handleUpdateConfig}
            onOpenInspectorTab={handleOpenInspectorTab}
            onJumpToPhase={(p) => {
              setTimelapsePlaying(false);
              setCurrentPhase(p);
              setConfiguratorOpen(true);
            }}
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
            onRegisterExportActions={handleRegisterViewportActions}
          />
        </section>

        {/* RIGHT SLIDE-OVER ENGINEERING INSPECTOR DRAWER */}
        {inspectorOpen && (
          <aside className="w-[420px] xl:w-[448px] h-full absolute inset-y-0 right-0 z-25 border-l border-[#141413]/12 shadow-2xl">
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
              onOpenOptimizer={() => setShowOptimizer(true)}
              onOpenSolarRoi={() => setShowSolarRoi(true)}
              onOpenZadarPermits={() => setShowZadarPermits(true)}
              onOpenLayerExplorer={(assembly = 'wall') =>
                setLayerExplorerState({ open: true, initialAssembly: assembly })
              }
              onOpenBankDossier={() => setShowBankDossier(true)}
              onOpenCutAndFill={() => setShowCutAndFill(true)}
              onOpenParcelAdvisor={() => setShowParcelAdvisor(true)}
              onOpenTaxCalculator={() => setShowTaxCalc(true)}
              onOpenSubdivision={() => setShowSubdivision(true)}
              onChangeTab={setInspectorTab}
              onJumpToPhase={(p) => {
                setCurrentPhase(p);
                setConfiguratorOpen(true);
              }}
              onCaptureRenderPng={(upscale) =>
                viewportActionsRef.current?.captureRenderPng(upscale) ?? null
              }
              onExportGlb={() => viewportActionsRef.current?.exportGlb() ?? Promise.resolve()}
              onClose={() => setInspectorOpen(false)}
            />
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
              inspection={inspection}
              timelapsePlaying={timelapsePlaying}
              timelapseSpeed={timelapseSpeed}
              onUpdateInspection={handleUpdateInspection}
              onUpdateConfig={handleUpdateConfig}
              onOpenInspectorTab={handleOpenInspectorTab}
              onJumpToPhase={(p) => {
                setTimelapsePlaying(false);
                setCurrentPhase(p);
                setMobilePane('materials');
              }}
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
                onChangePhase={setCurrentPhase}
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
              />
            </div>
          )}

          {mobilePane === 'engineering' && (
            <div className="w-full h-full">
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
                onOpenOptimizer={() => setShowOptimizer(true)}
                onOpenSolarRoi={() => setShowSolarRoi(true)}
                onOpenZadarPermits={() => setShowZadarPermits(true)}
                onOpenLayerExplorer={(assembly = 'wall') =>
                  setLayerExplorerState({ open: true, initialAssembly: assembly })
                }
                onOpenBankDossier={() => setShowBankDossier(true)}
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
                  viewportActionsRef.current?.captureRenderPng(upscale) ?? null
                }
                onExportGlb={() => viewportActionsRef.current?.exportGlb() ?? Promise.resolve()}
              />
            </div>
          )}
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

      {/* SWISS ARCHITECTURAL 2D FLOORPLAN MODAL */}
      {showFloorplan && (
        <FloorplanEditorModal
          config={config}
          maxClearSpanM={structural.maxClearSpanM}
          onUpdateFloorplan={(layout) => handleUpdateConfig({ floorplan: layout })}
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
            viewportActionsRef.current?.captureRenderPng(upscale) ?? null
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
          onClose={() => setShowCashflow(false)}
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
            viewportActionsRef.current?.captureRenderPng(upscale) ?? null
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
          onClose={() => setShowZadarPermits(false)}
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
            viewportActionsRef.current?.captureRenderPng(upscale) ?? null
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

      {/* PROJECTS ARCHIVE & JSON IMPORT MODAL */}
      {showProjects && (
        <ProjectsModal
          currentConfig={config}
          activeSavedId={activeSavedId}
          savedProjects={savedProjects}
          onSaveProject={handleSaveProject}
          onLoadProject={handleLoadSavedProject}
          onImportProject={handleImportProject}
          onDeleteProject={handleDeleteSavedProject}
          onDuplicateProject={handleDuplicateSavedProject}
          onCompareWithProject={handleCompareWithSavedProject}
          onClose={() => setShowProjects(false)}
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
    </div>
  );
}

export default App;
