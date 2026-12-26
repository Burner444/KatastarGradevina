import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  CloudSnow,
  Columns2,
  Compass,
  Cpu,
  Download,
  Eye,
  FileText,
  Footprints,
  Hammer,
  Home,
  Layers,
  Lock,
  MapPin,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  Smartphone,
  Sofa,
  Sparkles,
  Sun,
  Sunset,
  TrendingUp,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import { PHASES } from '../data/materials';
import { getPhaseCameraPose, getStepBuildMeta } from '../engine/stepByStepBuild';
import { getCompassDirectionHr } from '../engine/geolocation';
import type { InvestorFeasibilityReport } from '../engine/investor';
import { analyzeNeighborShadows, analyzeSeaViewByFloor } from '../engine/neighbors';
import { computeSunHoursHeatmap } from '../engine/sunHoursHeatmap';
import { downloadDataUrlPng, exportBuildingToGlb } from '../engine/exporters';
import { downloadIfc4File } from '../engine/ifcExporter';
import { buildBuildingScene, type BuiltSceneHandles } from '../scene/buildBuilding3D';
import {
  buildTransformGizmo3D,
  type BuiltGizmo3D,
  type GizmoHandleAxis,
} from '../scene/buildTransformGizmo3D';
import { applyLiveVisualPatch, buildSceneStructureKey } from '../scene/liveVisualPatch';
import {
  computeParcelGupCheck,
  computeWindowDragMetrics,
  snapAngleDeg,
  snapTo10cm,
  type ParcelGupLiveCheck,
} from '../engine/dragIn3d';
import {
  FACADE_SIDE_LABELS,
  OPENING_KIND_LABELS,
  updateOpeningById,
} from '../engine/openingEditor';
import { getDefaultInteriorConfig, INTERIOR_STYLES } from '../engine/interiorDesign';
import type { XrayMepMetrics } from '../scene/buildXrayMep3D';
import { preloadJoineryGlbs } from '../scene/joineryGlbLoader';
import { createSkyEnvironmentRig, type SkyEnvironmentRig } from '../scene/skyEnvironment';
import { computeSolarState, formatSolarHour } from '../scene/solar';
import type {
  BomReport,
  BuildingConfig,
  ConstructionMode,
  FloorplanRoom,
  InspectionSettings,
  InteriorStyleId,
  PhysicsReport,
  PickablePartId,
  SimulationType,
  SolarSeason,
  StructuralReport,
  ViewMode,
  XrayLayerVisibility,
} from '../types/building';
import { PartQuickInspector } from './PartQuickInspector';

export type InspectorTabId = 'statics' | 'physics' | 'bom' | 'investor';
export type RenderQualityTier = 'eco' | 'standard' | 'ultra';
export type DollhouseCutMode = 'all' | 'no_roof' | number;

const QUALITY_SPECS: Record<
  RenderQualityTier,
  { label: string; shortLabel: string; maxDpr: number; shadowSize: number; clouds: boolean; desc: string }
> = {
  eco: {
    label: 'Eko (Mobitel)',
    shortLabel: 'Eko',
    maxDpr: 1.0,
    shadowSize: 1024,
    clouds: false,
    desc: '1× DPR · 1024 sjene · maks. baterija',
  },
  standard: {
    label: 'Standard (Hladan & 60 FPS)',
    shortLabel: 'Std',
    maxDpr: 1.25,
    shadowSize: 1536,
    clouds: true,
    desc: '1.25× DPR · 1536 sjene · 60 FPS tihi rad',
  },
  ultra: {
    label: 'Ultra 4K (M4)',
    shortLabel: '4K',
    maxDpr: 2.0,
    shadowSize: 4096,
    clouds: true,
    desc: '2× Retina DPR · 4096 sjene · Studio oštrina',
  },
};

function detectCleanGpuLabel(renderer: THREE.WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return 'WebGL GPU';
    const raw = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    const cleaned = raw
      .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
      .replace(/,\s*OpenGL.*$/i, '')
      .replace(/Direct3D.*$/i, '')
      .replace(/\)$/g, '')
      .trim();
    return cleaned.length > 26 ? `${cleaned.slice(0, 25)}…` : cleaned || 'WebGL GPU';
  } catch {
    return 'WebGL GPU';
  }
}

export interface ViewportExportActions {
  captureRenderPng: (upscale?: number) => string | null;
  exportGlb: () => Promise<void>;
  setDollhouseCut?: (mode: DollhouseCutMode) => void;
  enterRoomWalkthrough?: (room: FloorplanRoom) => void;
  getCameraPose?: () => { pos: [number, number, number]; target: [number, number, number] } | null;
}

interface Viewport3DProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  investor?: InvestorFeasibilityReport;
  visiblePhase: number;
  constructionMode?: ConstructionMode;
  canAdvancePhase?: boolean;
  firstBlockingErrorPhase?: number;
  inspection: InspectionSettings;
  timelapsePlaying: boolean;
  timelapseSpeed: number;
  onUpdateInspection: (patch: Partial<InspectionSettings>) => void;
  onUpdateConfig: (patch: Partial<BuildingConfig>) => void;
  onOpenInspectorTab: (tab: InspectorTabId) => void;
  onJumpToPhase: (phase: number) => void;
  onChangeConstructionMode?: (mode: ConstructionMode) => void;
  onToggleTimelapse: () => void;
  onRestartTimelapse: () => void;
  onChangeTimelapseSpeed: (speed: number) => void;
  onScrubTimelapsePhase: (phase: number) => void;
  onOpenSiteMap?: () => void;
  onOpenParcelAdvisor?: () => void;
  onOpenFieldAr?: () => void;
  onOpenPhotoStudio?: () => void;
  onOpenLayerExplorer?: (assembly?: 'wall' | 'roof') => void;
  onOpenInteriorConfigurator?: () => void;
  onRegisterExportActions?: (actions: ViewportExportActions) => void;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  config,
  structural,
  physics,
  bom,
  investor,
  visiblePhase,
  constructionMode = 'guided_free',
  canAdvancePhase = true,
  firstBlockingErrorPhase = 8,
  inspection,
  timelapsePlaying,
  timelapseSpeed,
  onUpdateInspection,
  onUpdateConfig,
  onOpenInspectorTab,
  onJumpToPhase,
  onChangeConstructionMode,
  onToggleTimelapse,
  onRestartTimelapse,
  onChangeTimelapseSpeed,
  onScrubTimelapsePhase,
  onOpenSiteMap,
  onOpenParcelAdvisor,
  onOpenFieldAr,
  onOpenPhotoStudio,
  onOpenLayerExplorer,
  onOpenInteriorConfigurator,
  onRegisterExportActions,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const gtaoPassRef = useRef<GTAOPass | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const renderQualityRef = useRef<RenderQualityTier>('standard');
  const handlesRef = useRef<BuiltSceneHandles | null>(null);
  const clipPlaneYRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 12));
  const clipPlaneXRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 12));
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const lastDragRef = useRef<{ x: number; y: number } | null>(null);
  const isPointerDownRef = useRef(false);

  // First-Person Walk-Through Camera State Refs (zero React re-renders at 60 FPS!)
  const fpStateRef = useRef({
    yaw: Math.PI, // looking toward +Z (South glass wall & garden!)
    pitch: -0.05,
    pos: new THREE.Vector3(-2.4, 1.68, 0.2),
    savedCamPos: new THREE.Vector3(17.5, 12.5, 19.5),
    savedTarget: new THREE.Vector3(0, 3.0, 0),
    keys: new Set<string>(),
    joyX: 0,
    joyY: 0,
    customEntryPending: false,
  });
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);

  const [openPopover, setOpenPopover] = useState<'none' | 'camera' | 'sun' | 'timelapse' | 'neighbors' | 'quality'>('none');
  const [selectedTarget, setSelectedTarget] = useState<{
    part: PickablePartId;
    targetId?: string;
    instanceKey?: string;
    facadeSide?: 'south' | 'north' | 'east' | 'west';
    clickRatio?: number;
    facadeFloor?: number;
  } | null>(null);
  const [sceneRev, setSceneRev] = useState(0);
  const selectionHighlightRef = useRef<THREE.Group | null>(null);
  const [walkFloor, setWalkFloor] = useState<number>(0);
  const [sunCyclePlaying, setSunCyclePlaying] = useState(false);
  const [rulerActive, setRulerActive] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<[number, number, number][]>([]);
  const [showDimensions, setShowDimensions] = useState(false);
  const showDimensionsRef = useRef(false);
  showDimensionsRef.current = showDimensions;
  const [autoCameraFocus, setAutoCameraFocus] = useState(true);
  const autoCameraFocusRef = useRef(true);
  autoCameraFocusRef.current = autoCameraFocus;
  const prevVisiblePhaseRef = useRef<number | null>(null);
  const phaseAnimRef = useRef<{
    phase: number;
    startMs: number;
    durationMs: number;
  } | null>(null);
  const cameraAnimRef = useRef<{
    startMs: number;
    durationMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null>(null);
  const [buildingGizmoActive, setBuildingGizmoActive] = useState(false);
  const [gizmoHovered, setGizmoHovered] = useState(false);
  const [dragHud, setDragHud] = useState<{
    title: string;
    detail: string;
    ok: boolean;
    warning?: string;
  } | null>(null);
  const gizmoRef = useRef<BuiltGizmo3D | null>(null);
  const activeDragRef = useRef<{
    mode: 'window' | 'pool' | 'garage' | 'building';
    axis: GizmoHandleAxis;
    plane: THREE.Plane;
    startHitWorld: THREE.Vector3;
    // Window drag fields
    openingId?: string;
    wallSpanM?: number;
    wallDirWorld?: THREE.Vector3;
    baseSignedOffsetM?: number;
    latestPositionRatio?: number;
    // Pool / garage / building drag fields
    startOffsetX: number;
    startOffsetZ: number;
    startRotDeg: number;
    startAngleRad: number;
    anchorCenter: THREE.Vector3;
    latestOffsetX: number;
    latestOffsetZ: number;
    latestRotDeg: number;
    hasMoved: boolean;
  } | null>(null);

  const dirtyFramesRef = useRef<number>(6);
  const wakeLoopRef = useRef<(() => void) | null>(null);
  const requestRender = (frames = 3) => {
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, frames);
    wakeLoopRef.current?.();
  };

  // 1. Live FPS & GPU Performance Telemetry + Render Quality Tier (Eko / Standard / Ultra 4K)
  const [renderQuality, setRenderQuality] = useState<RenderQualityTier>(() => {
    try {
      const saved = window.localStorage.getItem('struktura3d.renderQuality');
      if (saved === 'eco' || saved === 'standard' || saved === 'ultra') return saved;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'eco' : 'standard';
  });
  const fpsTextRef = useRef<HTMLSpanElement | null>(null);
  const fpsDotRef = useRef<HTMLSpanElement | null>(null);
  const lastHoverRaycastRef = useRef<number>(0);
  const deferredConfig = useDeferredValue(config);
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const sceneStructureKey = useMemo(
    () => buildSceneStructureKey(deferredConfig),
    [deferredConfig],
  );
  const [gpuLabel, setGpuLabel] = useState<string>('WebGL GPU');
  const [xrayMepMetrics, setXrayMepMetrics] = useState<XrayMepMetrics | null>(null);
  renderQualityRef.current = renderQuality;

  // 2. Interactive 3D Dollhouse Floor / Roof Cut ('all' | 'no_roof' | floorIndex 0..floors-1)
  const [dollhouseCut, setDollhouseCut] = useState<DollhouseCutMode>('all');
  const dollhouseCutRef = useRef<DollhouseCutMode>('all');
  dollhouseCutRef.current = dollhouseCut;
  const [splitState, setSplitState] = useState<{
    preset: 'thermal' | 'xray_rebar' | 'night';
    leftUrl: string;
    rightUrl: string;
    leftLabel: string;
    rightLabel: string;
    ratio: number;
  } | null>(null);
  const splitDraggingRef = useRef(false);
  const rulerGroupRef = useRef<THREE.Group | null>(null);
  const skyRigRef = useRef<SkyEnvironmentRig | null>(null);
  const lastEnvKeyRef = useRef<string>('');

  const seaViewAnalysis = useMemo(
    () => (config.siteLocation ? analyzeSeaViewByFloor(config, config.siteLocation) : []),
    [config],
  );
  const neighborShadows = useMemo(
    () =>
      config.siteLocation
        ? analyzeNeighborShadows(config, config.siteLocation, inspection.sunSeason)
        : null,
    [config, inspection.sunSeason],
  );
  const sunHeatmapReport = useMemo(
    () =>
      inspection.showSunHeatmap
        ? computeSunHoursHeatmap(config, inspection.sunSeason)
        : null,
    [config, inspection.showSunHeatmap, inspection.sunSeason],
  );
  const sunHeatmapDepKey = inspection.showSunHeatmap ? inspection.sunSeason : 'off';

  const solar = useMemo(
    () =>
      computeSolarState(
        inspection.sunHour,
        inspection.sunSeason,
        config.climateZone,
        36,
        config.siteLocation,
      ),
    [inspection.sunHour, inspection.sunSeason, config.climateZone, config.siteLocation],
  );

  const [joineryGlbReady, setJoineryGlbReady] = useState(false);
  const [joineryAnimPlaying, setJoineryAnimPlaying] = useState(false);

  useEffect(() => {
    let active = true;
    preloadJoineryGlbs().then((loaded) => {
      if (active && loaded) setJoineryGlbReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const animStateRef = useRef({
    inspection,
    structural,
    config,
    timelapsePlaying,
    walkFloor,
    joineryAnimPlaying,
    sunCyclePlaying,
  });
  animStateRef.current = {
    inspection,
    structural,
    config,
    timelapsePlaying,
    walkFloor,
    joineryAnimPlaying,
    sunCyclePlaying,
  };

  const isDarkStage =
    inspection.viewMode === 'xray_rebar' ||
    inspection.viewMode === 'thermal' ||
    Boolean(inspection.nightMode) ||
    !solar.isDaylight;

  // Register synchronous HD PNG Render capture & .GLB 3D export actions for App/Dashboard
  useEffect(() => {
    if (!onRegisterExportActions) return;
    onRegisterExportActions({
      captureRenderPng: (upscale = 1.6) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return null;
        const prevRatio = renderer.getPixelRatio();
        try {
          renderer.setPixelRatio(Math.min(3, Math.max(prevRatio, upscale)));
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL('image/png');
        } finally {
          renderer.setPixelRatio(prevRatio);
          renderer.render(scene, camera);
        }
      },
      exportGlb: async () => {
        const h = handlesRef.current;
        if (!h) return;
        await exportBuildingToGlb(h.buildingRig, config.projectName);
      },
      setDollhouseCut: (mode: DollhouseCutMode) => {
        handleSelectDollhouse(mode);
      },
      enterRoomWalkthrough: (room: FloorplanRoom) => {
        teleportIntoFloorplanRoom(room);
      },
      getCameraPose: () => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return null;
        return {
          pos: [cam.position.x, cam.position.y, cam.position.z],
          target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        };
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRegisterExportActions, config.projectName, config.floors, config.floorHeightM, config.slabThicknessMm]);

  // Clamp walkFloor & dollhouseCut if user reduces building floors, and clear stale selection on building type switch
  useEffect(() => {
    setSelectedTarget(null);
    setBuildingGizmoActive(false);
  }, [config.buildingType]);

  useEffect(() => {
    const maxWalkFloor = config.roofShape === 'flat' ? config.floors : config.floors - 1;
    if (walkFloor > maxWalkFloor) {
      setWalkFloor(Math.max(0, maxWalkFloor));
    }
    if (typeof dollhouseCut === 'number' && dollhouseCut >= config.floors) {
      setDollhouseCut(Math.max(0, config.floors - 1));
    }
  }, [config.floors, config.roofShape, walkFloor, dollhouseCut]);

  // Apply Render Quality Tier (pixelRatio, shadow map resolution, clouds) dynamically with zero scene rebuild
  useEffect(() => {
    try {
      window.localStorage.setItem('struktura3d.renderQuality', renderQuality);
    } catch {
      // ignore
    }
    const spec = QUALITY_SPECS[renderQuality];
    const renderer = rendererRef.current;
    const sun = sunLightRef.current;
    const skyRig = skyRigRef.current;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, spec.maxDpr));
    }
    if (sun && sun.shadow.mapSize.width !== spec.shadowSize) {
      sun.shadow.mapSize.width = spec.shadowSize;
      sun.shadow.mapSize.height = spec.shadowSize;
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
      if (renderer) renderer.shadowMap.needsUpdate = true;
    }
    if (skyRig) {
      skyRig.cloudsGroup.visible = spec.clouds && !isDarkStage;
    }
    requestRender(4);
  }, [renderQuality, isDarkStage]);

  // Helper to apply Dollhouse floor/roof visibility instantaneously (<1ms, zero rebuild!)
  const applyDollhouseVisibility = (handles: BuiltSceneHandles | null, mode: DollhouseCutMode) => {
    if (!handles) return;
    const activeMode: DollhouseCutMode = inspection.walkthroughActive ? 'all' : mode;
    const totalFloors = handles.floorGroups.length;
    if (activeMode === 'all') {
      handles.roofGroup.visible = true;
      handles.floorGroups.forEach((fg, idx) => {
        fg.visible = true;
        handles.floorCeilingItems[idx]?.forEach((obj) => {
          obj.visible = true;
        });
      });
    } else if (activeMode === 'no_roof') {
      handles.roofGroup.visible = false;
      handles.floorGroups.forEach((fg, idx) => {
        fg.visible = true;
        const hideCeiling = idx === totalFloors - 1;
        handles.floorCeilingItems[idx]?.forEach((obj) => {
          obj.visible = !hideCeiling;
        });
      });
    } else {
      const targetFloor = Math.max(0, Math.min(totalFloors - 1, activeMode));
      handles.roofGroup.visible = false;
      handles.floorGroups.forEach((fg, idx) => {
        fg.visible = idx <= targetFloor;
        const hideCeiling = idx === targetFloor;
        handles.floorCeilingItems[idx]?.forEach((obj) => {
          obj.visible = !hideCeiling;
        });
      });
    }
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    requestRender(4);
  };

  useEffect(() => {
    applyDollhouseVisibility(handlesRef.current, dollhouseCut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dollhouseCut, inspection.walkthroughActive]);

  // Apply 3D Architectural Dimension Lines (Kote) visibility in 0 ms!
  useEffect(() => {
    if (handlesRef.current?.dimensionsGroup) {
      handlesRef.current.dimensionsGroup.visible = showDimensions;
      requestRender(4);
    }
  }, [showDimensions]);

  const handleSelectDollhouse = (next: DollhouseCutMode) => {
    setDollhouseCut(next);
    if (next !== 'all') {
      setSelectedTarget(null);
      // Exit vertical section / walkthrough if active so Dollhouse opens cleanly in realistic/architectural view
      if (inspection.walkthroughActive || inspection.viewMode === 'section') {
        onUpdateInspection({ walkthroughActive: false, viewMode: 'realistic' });
      }
      // Elevate camera into a crisp architectural Dollhouse overview angle if looking too flat
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (cam && ctrl) {
        const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
        const focusFloor = next === 'no_roof' ? Math.max(0, config.floors - 1) : next;
        const targetY = focusFloor * storyStep + 1.1;
        ctrl.target.set(0, targetY, 0);
        const horizDist = Math.hypot(cam.position.x, cam.position.z);
        const minElevY = targetY + Math.max(11.5, horizDist * 0.78);
        if (cam.position.y < minElevY) {
          const ang = Math.atan2(cam.position.z, cam.position.x);
          const dist = Math.max(15, Math.min(26, horizDist));
          cam.position.set(Math.cos(ang) * dist, minElevY, Math.sin(ang) * dist);
        }
        ctrl.update();
      }
    }
  };

  // Day-cycle animation (06:00 -> 20:30 smooth sweep)
  useEffect(() => {
    if (!sunCyclePlaying) return;
    const id = window.setInterval(() => {
      onUpdateInspection({
        sunHour:
          inspection.sunHour >= 20.3
            ? 6.0
            : Number((inspection.sunHour + 0.12).toFixed(2)),
      });
    }, 85);
    return () => window.clearInterval(id);
  }, [sunCyclePlaying, inspection.sunHour, onUpdateInspection]);

  // Track WASD / Arrow keys when inside First-Person Walk-Through
  useEffect(() => {
    if (!inspection.walkthroughActive) {
      fpStateRef.current.keys.clear();
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        onUpdateInspection({ walkthroughActive: false });
        return;
      }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        fpStateRef.current.keys.add(k);
        requestRender(4);
        if (k.startsWith('arrow')) e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      fpStateRef.current.keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      fpStateRef.current.keys.clear();
    };
  }, [inspection.walkthroughActive, onUpdateInspection]);

  // Close popovers on Esc outside walkthrough
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTarget(null);
        setOpenPopover('none');
        setRulerActive(false);
        setRulerPoints([]);
        setSplitState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Wake the event-driven 0-rAF loop whenever a continuous animation or mode is toggled on
  useEffect(() => {
    requestRender(4);
  }, [
    inspection.viewMode,
    inspection.simulation,
    inspection.enableGtao,
    joineryAnimPlaying,
    sunCyclePlaying,
    timelapsePlaying,
  ]);

  // Open timelapse tray automatically when timelapse begins
  useEffect(() => {
    if (timelapsePlaying) {
      setOpenPopover('timelapse');
      setSelectedTarget(null);
    }
  }, [timelapsePlaying]);

  // Sync smooth auto-orbit during timelapse playback
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.autoRotate = timelapsePlaying && !inspection.walkthroughActive;
    ctrl.autoRotateSpeed = 1.15;
  }, [timelapsePlaying, inspection.walkthroughActive]);

    // Teleport camera directly onto a specific floor's balcony / roof terrace facing the real Adriatic Sea direction!
  const teleportSeaViewFloor = (floorIdx: number, isRoofTerrace?: boolean) => {
    const site = config.siteLocation;
    const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
    const eyeY = isRoofTerrace ? config.floors * storyStep + 1.95 : floorIdx * storyStep + 1.68;
    const fp = fpStateRef.current;

    const zPos = isRoofTerrace
      ? config.lengthM * 0.36
      : config.lengthM / 2 + (config.hasBalcony ? (config.balconyDepthM ?? 1.8) * 0.55 : 0.45);
    fp.pos.set(0, eyeY, zPos);

    // Orient yaw toward real sea direction in building-local space
    // In First-Person camera, forward vector is (-sin(yaw), 0, -cos(yaw))
    // Local sea direction vector is (sin(localAz), 0, -cos(localAz)) -> yaw = -localAz!
    if (site) {
      const localSeaAzRad = ((site.seaBearingDeg - site.buildingRotationDeg) * Math.PI) / 180;
      fp.yaw = -localSeaAzRad;
    } else {
      fp.yaw = Math.PI;
    }
    fp.pitch = -0.05;
    fp.customEntryPending = true;

    setWalkFloor(isRoofTerrace ? config.floors : Math.min(config.floors - 1, floorIdx));
    setOpenPopover('none');
    onUpdateInspection({ walkthroughActive: true, viewMode: 'realistic' });
  };

  const teleportIntoFloorplanRoom = (room: FloorplanRoom) => {
    const floorIdx =
      room.floor === 'upper' && config.floors > 1 ? 1 : 0;
    const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
    const eyeY = floorIdx * storyStep + 1.65;
    const fp = fpStateRef.current;

    const innerW = Math.max(2.4, config.widthM - 0.9);
    const innerL = Math.max(2.4, config.lengthM - 0.9);
    const rx = (room.x - 0.5) * innerW;
    const rz = (room.y - 0.5) * innerL;

    // Stand slightly offset from center facing room furniture & windows
    fp.pos.set(
      Math.max(-innerW * 0.42, Math.min(innerW * 0.42, rx * 0.85)),
      eyeY,
      Math.max(-innerL * 0.42, Math.min(innerL * 0.42, rz + 0.85)),
    );
    fp.yaw = rz > 0 ? 0.12 : Math.PI;
    fp.pitch = -0.1;
    // Only defer entry handling if walkthrough is not already active
    fp.customEntryPending = !inspection.walkthroughActive;

    setWalkFloor(floorIdx);
    setSelectedTarget(null);
    setOpenPopover('none');
    onUpdateInspection({
      walkthroughActive: true,
      viewMode: 'realistic',
      showFurniture: true,
    });
    requestRender(4);
  };

  // Helper to teleport inside a room at eye height (1.68 m)
  const teleportWalkRoom = (
    room: 'living' | 'kitchen' | 'east_room' | 'terrace',
    floorOverride?: number,
  ) => {
    const f = floorOverride ?? walkFloor;
    const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
    const eyeY = f * storyStep + 1.68;
    const fp = fpStateRef.current;

    if (room === 'living') {
      fp.pos.set(-config.widthM * 0.22, eyeY, -config.lengthM * 0.04);
      fp.yaw = Math.PI; // Facing South (+Z) sliding glass wall!
      fp.pitch = -0.04;
    } else if (room === 'kitchen') {
      fp.pos.set(-config.widthM * 0.22, eyeY, -config.lengthM * 0.14);
      fp.yaw = 0.25; // Facing North (-Z) entrance & street
      fp.pitch = -0.06;
    } else if (room === 'east_room') {
      fp.pos.set(config.widthM * 0.14, eyeY, config.lengthM * 0.12);
      fp.yaw = -Math.PI * 0.55; // Facing East (+X) morning sun window
      fp.pitch = -0.04;
    } else {
      // Terrace outdoors looking at South glass facade & garden
      fp.pos.set(0, 1.68, config.lengthM / 2 + 1.6);
      fp.yaw = 0; // Looking North (-Z) back toward the facade
      fp.pitch = 0.06;
      setWalkFloor(0);
    }
  };

  // Enter / Exit First-Person Walk-Through cleanly
  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    if (inspection.walkthroughActive) {
      // Save exterior orbit view
      fpStateRef.current.savedCamPos.copy(cam.position);
      fpStateRef.current.savedTarget.copy(ctrl.target);
      ctrl.enabled = false;
      ctrl.autoRotate = false;
      setSelectedTarget(null);
      setOpenPopover('none');
      cam.fov = 64;
      cam.updateProjectionMatrix();
      if (fpStateRef.current.customEntryPending) {
        fpStateRef.current.customEntryPending = false;
      } else {
        setWalkFloor(0);
        teleportWalkRoom('living', 0);
      }
    } else {
      ctrl.enabled = true;
      cam.fov = 40;
      cam.position.copy(fpStateRef.current.savedCamPos);
      ctrl.target.copy(fpStateRef.current.savedTarget);
      cam.updateProjectionMatrix();
      ctrl.update();
    }
    requestRender(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspection.walkthroughActive]);

  // Initialize Three.js WebGLRenderer, Camera, Controls, Architectural Daylight Studio
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EAE8E2');
    scene.fog = new THREE.Fog('#EAE8E2', 52, 132);
    sceneRef.current = scene;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.12, 360);
    camera.position.set(17.5, 12.5, 19.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
    });
    const initialQuality = QUALITY_SPECS[renderQuality];
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initialQuality.maxDpr));
    setGpuLabel(detectCleanGpuLabel(renderer));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // CRITICAL PERFORMANCE: On-demand shadow baking (re-renders shadows only when sun/scene/section/seismic changes — 3x higher FPS!)
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Physical 3D Sky Dome, Starry Night Dome & PMREM HDRI Reflection Rig
    const skyRig = createSkyEnvironmentRig(scene);
    skyRigRef.current = skyRig;
    skyRig.updateSun([18, 26, 16], 46, false, false);
    scene.environment = skyRig.rebuildEnvironment(renderer, false);
    lastEnvKeyRef.current = 'day_mid';

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.11;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minDistance = 4;
    controls.maxDistance = 125;
    controls.target.set(0, 3.0, 0);
    controls.update();
    controls.addEventListener('change', () => {
      requestRender(3);
    });
    controls.addEventListener('start', () => {
      // Yield camera immediately when user grabs OrbitControls manually
      cameraAnimRef.current = null;
      requestRender(5);
    });
    controlsRef.current = controls;

    // Crisp Mediterranean ArchViz Lighting (Sun + Warm Ground Hemisphere + Sky Fill)
    const hemiLight = new THREE.HemisphereLight('#f2f8ff', '#a99e8b', 0.92);
    hemiLight.position.set(0, 38, 0);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const shadowRes = initialQuality.shadowSize;
    const sunLight = new THREE.DirectionalLight('#fff8eb', 2.25);
    sunLight.position.set(18, 26, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = shadowRes;
    sunLight.shadow.mapSize.height = shadowRes;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 145;
    sunLight.shadow.camera.left = -26;
    sunLight.shadow.camera.right = 26;
    sunLight.shadow.camera.top = 26;
    sunLight.shadow.camera.bottom = -26;
    sunLight.shadow.bias = -0.00025;
    sunLight.shadow.normalBias = 0.032;
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    const fillLight = new THREE.DirectionalLight('#cce2ff', 0.45);
    fillLight.position.set(-18, 14, -16);
    scene.add(fillLight);

    // Lazy ArchViz Post-Processing Composer (GTAO Contact AO + Selective Bloom — allocated ONLY when active!)
    const ensurePostComposer = () => {
      if (composerRef.current && gtaoPassRef.current && bloomPassRef.current) {
        return {
          composer: composerRef.current,
          gtaoPass: gtaoPassRef.current,
          bloomPass: bloomPassRef.current,
        };
      }
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(scene, camera);
      const gtaoPass = new GTAOPass(scene, camera, w, h);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.updateGtaoMaterial({
        radius: 0.42,
        distanceExponent: 1.8,
        thickness: 1.0,
        scale: 1.05,
        samples: 8,
      });
      gtaoPass.enabled = false;
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2))),
        0.32,
        0.5,
        0.86,
      );
      bloomPass.enabled = false;
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(gtaoPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composerRef.current = composer;
      gtaoPassRef.current = gtaoPass;
      bloomPassRef.current = bloomPass;
      return { composer, gtaoPass, bloomPass };
    };

    const disposePostComposer = () => {
      if (gtaoPassRef.current) {
        gtaoPassRef.current.dispose();
        gtaoPassRef.current = null;
      }
      if (composerRef.current) {
        composerRef.current.dispose();
        composerRef.current = null;
        bloomPassRef.current = null;
      }
    };

    let animId = 0;
    const clock = new THREE.Clock();
    const forwardVec = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    let fpsFrames = 0;
    let fpsLastSample = performance.now();
    let lastDrawPerf = 0;

    const scheduleNext = () => {
      if (animId === 0 && !document.hidden) {
        animId = requestAnimationFrame(animate);
      }
    };
    wakeLoopRef.current = scheduleNext;

    const resizeObserver = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
      composerRef.current?.setSize(w, h);
      bloomPassRef.current?.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      requestRender(3);
    });
    resizeObserver.observe(container);

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (animId !== 0) {
          cancelAnimationFrame(animId);
          animId = 0;
        }
      } else {
        clock.getDelta();
        requestRender(2);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const animate = (nowPerf: number) => {
      animId = 0;
      if (document.hidden) {
        clock.getDelta();
        return;
      }

      const { inspection: insp, structural: str, config: cfg, walkFloor: wf } = animStateRef.current;

      // In First-Person Walk-Through, only run continuously while walking (WASD or Touch Joystick) or gliding floor height!
      const storyStepNow = cfg.floorHeightM + cfg.slabThicknessMm / 1000;
      const targetEyeYNow = wf === cfg.floors ? wf * storyStepNow + 1.95 : wf * storyStepNow + 1.68;
      const joyMag = Math.hypot(fpStateRef.current.joyX, fpStateRef.current.joyY);
      const fpActiveMove =
        insp.walkthroughActive &&
        (fpStateRef.current.keys.size > 0 ||
          joyMag > 0.06 ||
          Math.abs(fpStateRef.current.pos.y - targetEyeYNow) > 0.008);

      const h = handlesRef.current;
      const needsSeismicDecay =
        Boolean(h) &&
        (Math.abs(h!.roofGroup.position.x) > 1e-4 || Math.abs(h!.roofGroup.position.z) > 1e-4);

      const needsContinuous =
        fpActiveMove ||
        insp.viewMode === 'simulation' ||
        animStateRef.current.joineryAnimPlaying ||
        animStateRef.current.sunCyclePlaying ||
        Boolean(controls.autoRotate) ||
        needsSeismicDecay ||
        phaseAnimRef.current !== null ||
        cameraAnimRef.current !== null;

      // 60 FPS frame pacer on 120Hz ProMotion MacBooks in Eko/Standard mode -> halves GPU thermals!
      if (
        renderQualityRef.current !== 'ultra' &&
        lastDrawPerf > 0 &&
        nowPerf - lastDrawPerf < 15.5
      ) {
        if (needsContinuous || dirtyFramesRef.current > 0) {
          scheduleNext();
        }
        return;
      }

      // Step OrbitControls damping only while active; once settled, enter TRUE 0-rAF sleep!
      const camMoved = !insp.walkthroughActive && controls.update();
      if (camMoved) {
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 1);
      }

      if (!needsContinuous && dirtyFramesRef.current <= 0) {
        clock.getDelta();
        fpsFrames = 0;
        fpsLastSample = nowPerf;
        if (fpsTextRef.current) fpsTextRef.current.textContent = '0% GPU · Idle';
        if (fpsDotRef.current) fpsDotRef.current.className = 'w-1.5 h-1.5 rounded-full bg-[#1B6B40]';
        // TRUE SLEEP: Do NOT schedule another requestAnimationFrame until user/state wakes it!
        return;
      }

      if (dirtyFramesRef.current > 0) {
        dirtyFramesRef.current--;
      }
      lastDrawPerf = nowPerf;
      fpsFrames++;
      if (nowPerf - fpsLastSample >= 600) {
        const measured = Math.min(
          120,
          Math.max(1, Math.round((fpsFrames * 1000) / (nowPerf - fpsLastSample))),
        );
        if (fpsTextRef.current) {
          fpsTextRef.current.textContent = `${measured} FPS`;
        }
        if (fpsDotRef.current) {
          fpsDotRef.current.className = `w-1.5 h-1.5 rounded-full ${
            measured >= 45 ? 'bg-[#1B6B40]' : measured >= 28 ? 'bg-[#D9825B]' : 'bg-[#B42318]'
          }`;
        }
        fpsFrames = 0;
        fpsLastSample = nowPerf;
      }
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;

      if (insp.walkthroughActive) {
        const fp = fpStateRef.current;
        const speed = (fp.keys.has('shift') ? 5.4 : 3.4) * dt;

        // Horizontal look direction in Three.js (-Z when yaw=0, +Z when yaw=PI)
        forwardVec.set(-Math.sin(fp.yaw), 0, -Math.cos(fp.yaw)).normalize();
        rightVec.set(Math.cos(fp.yaw), 0, -Math.sin(fp.yaw)).normalize();

        if (fp.keys.has('w') || fp.keys.has('arrowup')) {
          fp.pos.addScaledVector(forwardVec, speed);
        }
        if (fp.keys.has('s') || fp.keys.has('arrowdown')) {
          fp.pos.addScaledVector(forwardVec, -speed);
        }
        if (fp.keys.has('d') || fp.keys.has('arrowright')) {
          fp.pos.addScaledVector(rightVec, speed);
        }
        if (fp.keys.has('a') || fp.keys.has('arrowleft')) {
          fp.pos.addScaledVector(rightVec, -speed);
        }
        // Mobile / Tablet Virtual Touch Joystick proportional walking
        if (Math.hypot(fp.joyX, fp.joyY) > 0.06) {
          fp.pos.addScaledVector(forwardVec, -fp.joyY * speed);
          fp.pos.addScaledVector(rightVec, fp.joyX * speed);
        }

        // Keep user comfortably inside interior + balcony + southern terrace bounds
        const maxX = cfg.widthM / 2 - 0.45;
        const minZ = -cfg.lengthM / 2 + 0.55;
        const balconyExt =
          cfg.hasBalcony && (cfg.balconySide ?? 'south') === 'south'
            ? (cfg.balconyDepthM ?? 1.8) - 0.25
            : 0;
        const maxZ =
          wf === 0
            ? cfg.lengthM / 2 + 2.4
            : wf === cfg.floors
              ? cfg.lengthM / 2 - 0.45
              : cfg.lengthM / 2 + Math.max(-0.55, balconyExt);
        fp.pos.x = Math.max(-maxX, Math.min(maxX, fp.pos.x));
        fp.pos.z = Math.max(minZ, Math.min(maxZ, fp.pos.z));

        const storyStep = cfg.floorHeightM + cfg.slabThicknessMm / 1000;
        const targetEyeY = wf === cfg.floors ? wf * storyStep + 1.95 : wf * storyStep + 1.68;
        fp.pos.y += (targetEyeY - fp.pos.y) * 0.18;

        camera.position.copy(fp.pos);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = fp.yaw;
        camera.rotation.x = fp.pitch;
        camera.rotation.z = 0;
      }

      if (h) {
        if (insp.viewMode === 'simulation' && insp.simulation === 'seismic') {
          const driftAmp =
            Math.max(0.08, str.estimatedInterStoreyDriftPct * 0.22) * insp.simulationIntensity;
          const freq = 9.5;
          const wave = Math.sin(t * freq) + 0.35 * Math.sin(t * freq * 1.9);
          const waveZ = Math.cos(t * freq * 0.85) * 0.4;

          h.floorGroups.forEach((fg, idx) => {
            const mult = (idx + 1) / Math.max(1, h.floorGroups.length);
            fg.position.x = wave * driftAmp * mult;
            fg.position.z = waveZ * driftAmp * mult;
          });
          h.roofGroup.position.x = wave * driftAmp * 1.15;
          h.roofGroup.position.z = waveZ * driftAmp * 1.15;

          h.stressPulses.forEach((sp) => {
            const s = 0.85 + 0.38 * Math.abs(Math.sin(t * 7));
            sp.scale.set(s, s, s);
          });
          renderer.shadowMap.needsUpdate = true;
        } else if (Math.abs(h.roofGroup.position.x) > 1e-4 || Math.abs(h.roofGroup.position.z) > 1e-4) {
          for (let i = 0; i < h.floorGroups.length; i++) {
            const fg = h.floorGroups[i];
            fg.position.x *= 0.82;
            fg.position.z *= 0.82;
          }
          h.roofGroup.position.x *= 0.82;
          h.roofGroup.position.z *= 0.82;
          if (Math.abs(h.roofGroup.position.x) <= 1e-4 && Math.abs(h.roofGroup.position.z) <= 1e-4) {
            for (let i = 0; i < h.floorGroups.length; i++) {
              h.floorGroups[i].position.x = 0;
              h.floorGroups[i].position.z = 0;
            }
            h.roofGroup.position.x = 0;
            h.roofGroup.position.z = 0;
          }
        }

        if (insp.viewMode === 'simulation' && insp.simulation === 'wind') {
          const speedScale = Math.max(0.6, (str.windPressureKnM2 / 1.1) * insp.simulationIntensity);
          h.windParticles.forEach((p) => {
            const speed = (p.userData.speed as number) * speedScale;
            p.position.z += speed * dt;
            if (p.position.z > (p.userData.maxZ as number)) {
              p.position.z = p.userData.baseZ as number;
            }
          });
        }

        // Gentle live Mediterranean swimming pool water ripple shimmer
        if (h.waterBumpTextures.length > 0) {
          h.waterBumpTextures.forEach((wt) => {
            wt.offset.x = (wt.offset.x + dt * 0.032) % 1;
            wt.offset.y = (wt.offset.y + dt * 0.021) % 1;
          });
        }

        // Live Blender GLB Joinery Tilt & Turn Animation (Feal TERMO 85 + PVC Deceuninck 76)
        if (animStateRef.current.joineryAnimPlaying && h.joineryMixers.length > 0) {
          for (let i = 0; i < h.joineryMixers.length; i++) {
            h.joineryMixers[i].update(dt);
          }
        }
      }

      // Smooth 3D Phase Layer Assembly Animation (F1 rise, F2/F4/F5/F6 drop, F3 wall grow, F7/F8 rise)
      if (phaseAnimRef.current && h) {
        const pa = phaseAnimRef.current;
        const rawT = Math.min(1, Math.max(0, (nowPerf - pa.startMs) / pa.durationMs));
        const eased = 1 - Math.pow(1 - rawT, 3); // easeOutCubic
        for (let i = 0; i < h.phaseAnimEntries.length; i++) {
          const entry = h.phaseAnimEntries[i];
          if (entry.phase !== pa.phase) continue;
          if (entry.style === 'scaleY') {
            entry.object.scale.y = Math.max(0.03, entry.baseScaleY * eased);
          } else if (entry.style === 'drop') {
            entry.object.position.y = entry.baseY + (1 - eased) * 1.45;
          } else {
            entry.object.position.y = entry.baseY - (1 - eased) * 1.05;
          }
        }
        renderer.shadowMap.needsUpdate = true;
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 1);
        if (rawT >= 1) {
          phaseAnimRef.current = null;
        }
      }

      // Smooth Smart Auto-Focus Camera Glide per Construction Phase (yields immediately on user drag!)
      if (cameraAnimRef.current && !insp.walkthroughActive) {
        const ca = cameraAnimRef.current;
        const rawT = Math.min(1, Math.max(0, (nowPerf - ca.startMs) / ca.durationMs));
        const eased =
          rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2; // easeInOutCubic
        camera.position.lerpVectors(ca.fromPos, ca.toPos, eased);
        controls.target.lerpVectors(ca.fromTarget, ca.toTarget, eased);
        controls.update();
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 1);
        if (rawT >= 1) {
          cameraAnimRef.current = null;
        }
      }

      if (skyRigRef.current) {
        skyRigRef.current.updateClouds(dt);
      }

      const useGtao =
        insp.viewMode === 'realistic' &&
        (Boolean(insp.enableGtao) || renderQualityRef.current === 'ultra') &&
        renderQualityRef.current !== 'eco';

      const useArchVizBloom =
        renderQualityRef.current !== 'eco' &&
        insp.viewMode === 'realistic' &&
        (Boolean(insp.nightMode) ||
          (renderQualityRef.current === 'ultra' && (insp.sunHour >= 17.8 || insp.sunHour <= 7.2)));

      if (useGtao || useArchVizBloom) {
        const { composer, gtaoPass, bloomPass } = ensurePostComposer();
        gtaoPass.enabled = useGtao;
        bloomPass.enabled = useArchVizBloom;
        if (useArchVizBloom) {
          bloomPass.strength = insp.nightMode ? 0.36 : 0.16;
          bloomPass.threshold = insp.nightMode ? 0.82 : 0.92;
        }
        composer.render();
      } else {
        if (composerRef.current) disposePostComposer();
        renderer.render(scene, camera);
      }

      // Schedule next frame ONLY if continuous animation or remaining dirty/damping frames exist!
      if (needsContinuous || dirtyFramesRef.current > 0 || camMoved) {
        scheduleNext();
      } else {
        if (fpsTextRef.current) fpsTextRef.current.textContent = '0% GPU · Idle';
        if (fpsDotRef.current) fpsDotRef.current.className = 'w-1.5 h-1.5 rounded-full bg-[#1B6B40]';
      }
    };
    scheduleNext();

    return () => {
      wakeLoopRef.current = null;
      if (animId !== 0) cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      disposePostComposer();
      if (handlesRef.current) {
        scene.remove(handlesRef.current.root);
        handlesRef.current.dispose();
        handlesRef.current = null;
      }
      if (skyRigRef.current) {
        skyRigRef.current.dispose();
        skyRigRef.current = null;
      }
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update Astronomical Sun Position, 3D Physical Sky Dome, PMREM HDRI & Dynamic Interior Dusk Lamps!
  useEffect(() => {
    const scene = sceneRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    const renderer = rendererRef.current;
    const skyRig = skyRigRef.current;
    if (!scene || !sun || !hemi) return;

    const isDarkTech = inspection.viewMode === 'thermal' || inspection.viewMode === 'xray_rebar';
    const isNight = Boolean(inspection.nightMode) && !isDarkTech;

    const bgHex =
      inspection.viewMode === 'thermal'
        ? '#0B0C12'
        : inspection.viewMode === 'xray_rebar'
          ? '#16181C'
          : isNight
            ? '#0c1528'
            : solar.skyColorHex;

    scene.background = new THREE.Color(bgHex);
    scene.fog = isDarkTech
      ? new THREE.Fog(bgHex, 60, 160)
      : config.siteLocation
        ? new THREE.FogExp2(isNight ? '#0e1930' : solar.skyColorHex, isNight ? 0.0038 : 0.0024)
        : new THREE.FogExp2(isNight ? '#0e1930' : solar.skyColorHex, isNight ? 0.0055 : 0.0036);

    // Dynamically tighten shadow camera bounds for ultra-crisp shadows on house vs full site/complex
    const needsWideShadow = Boolean(
      config.siteLocation?.neighborBuildings?.length ||
        (config.complexBuildings && config.complexBuildings.length > 0),
    );
    const frustum = needsWideShadow ? 52 : 26;
    if (sun.shadow.camera.right !== frustum) {
      sun.shadow.camera.left = -frustum;
      sun.shadow.camera.right = frustum;
      sun.shadow.camera.top = frustum;
      sun.shadow.camera.bottom = -frustum;
      sun.shadow.camera.updateProjectionMatrix();
    }

    if (inspection.viewMode === 'thermal') {
      hemi.intensity = 0.55;
      sun.intensity = 0.9;
      sun.color.set('#ffffff');
    } else if (inspection.viewMode === 'xray_rebar') {
      hemi.intensity = 0.72;
      sun.intensity = 1.25;
      sun.color.set('#ffffff');
    } else if (isNight) {
      hemi.intensity = 0.22;
      sun.intensity = 0.34;
      sun.color.set('#7a9ad1');
    } else {
      hemi.intensity = Math.max(0.55, solar.hemiIntensity * 0.9);
      sun.intensity = solar.sunIntensity * 1.1;
      sun.color.set(solar.sunColorHex);
    }

    if (isNight) {
      sun.position.set(-18, 24, -14);
    } else {
      sun.position.set(...solar.position);
    }

    // Update 3D Physical Sky Dome + rebuild PMREM HDRI reflection map on lighting regime transitions
    if (skyRig) {
      skyRig.updateSun(solar.position, solar.elevationDeg, isNight, isDarkTech);
      if (!QUALITY_SPECS[renderQuality].clouds) {
        skyRig.cloudsGroup.visible = false;
      }
      const envKey = isDarkTech
        ? 'tech'
        : isNight
          ? 'night'
          : solar.elevationDeg < 22
            ? 'day_golden'
            : 'day_mid';
      if (renderer && envKey !== lastEnvKeyRef.current) {
        lastEnvKeyRef.current = envKey;
        if (isDarkTech) {
          scene.environment = null;
        } else {
          scene.environment = skyRig.rebuildEnvironment(renderer, isNight);
        }
      }
    }

    // Dynamically adjust warm interior ceiling lights at dusk/evening & Night LED Mode!
    const handles = handlesRef.current;
    if (handles) {
      handles.interiorLights.forEach((light) => {
        light.intensity =
          inspection.viewMode === 'realistic' || inspection.viewMode === 'section'
            ? (inspection.nightMode ? 2.45 : solar.interiorLampIntensity) *
              (inspection.walkthroughActive ? 1.5 : 1.0)
            : 0;
      });
    }
    if (renderer) {
      renderer.shadowMap.needsUpdate = true;
    }
    requestRender(4);
  }, [
    inspection.viewMode,
    inspection.walkthroughActive,
    inspection.nightMode,
    solar,
    config.siteLocation,
    config.complexBuildings,
  ]);

  // Smooth Clipping Plane Updates
  useEffect(() => {
    const h = handlesRef.current;
    const maxH = h ? h.totalHeightM + 1.2 : 12;
    const minY = config.hasBasement ? -3.2 : -1.2;
    clipPlaneYRef.current.constant = inspection.enableSectionY
      ? minY + inspection.sectionYRatio * (maxH - minY)
      : 999;

    const halfW = config.widthM / 2 + 1.5;
    clipPlaneXRef.current.constant = inspection.enableSectionX
      ? -halfW + inspection.sectionXRatio * (halfW * 2)
      : 999;
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    requestRender(4);
  }, [
    inspection.sectionYRatio,
    inspection.sectionXRatio,
    inspection.enableSectionY,
    inspection.enableSectionX,
    config.widthM,
    config.hasBasement,
  ]);

  // Rebuild 3D Scene ONLY on structural changes (skips rebuild for colors, shading drop, sliding leaf & night LEDs!)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (handlesRef.current) {
      scene.remove(handlesRef.current.root);
      handlesRef.current.dispose();
      handlesRef.current = null;
    }

    const cfgForBuild = latestConfigRef.current;
    const activePlanes = [clipPlaneYRef.current, clipPlaneXRef.current];
    const built = buildBuildingScene(
      cfgForBuild,
      structural,
      physics,
      visiblePhase,
      inspection,
      activePlanes,
    );

    const maxH = built.totalHeightM + 1.2;
    const minY = cfgForBuild.hasBasement ? -3.2 : -1.2;
    clipPlaneYRef.current.constant = inspection.enableSectionY
      ? minY + inspection.sectionYRatio * (maxH - minY)
      : 999;
    const halfW = cfgForBuild.widthM / 2 + 1.5;
    clipPlaneXRef.current.constant = inspection.enableSectionX
      ? -halfW + inspection.sectionXRatio * (halfW * 2)
      : 999;

    // Apply current dusk lamp intensity immediately on newly built lights
    built.interiorLights.forEach((light) => {
      light.intensity =
        inspection.viewMode === 'realistic' || inspection.viewMode === 'section'
          ? solar.interiorLampIntensity * (inspection.walkthroughActive ? 1.5 : 1.0)
          : 0;
    });

    if (built.dimensionsGroup) {
      built.dimensionsGroup.visible = showDimensionsRef.current;
    }

    scene.add(built.root);
    handlesRef.current = built;

    // Trigger animated 3D layer assembly & smart camera focus whenever visiblePhase changes!
    const prevPhase = prevVisiblePhaseRef.current;
    prevVisiblePhaseRef.current = visiblePhase;
    if (prevPhase !== null && prevPhase !== visiblePhase) {
      if (visiblePhase > 0) {
        const matchingEntries = built.phaseAnimEntries.filter((e) => e.phase === visiblePhase);
        if (matchingEntries.length > 0) {
          for (const entry of matchingEntries) {
            if (entry.style === 'scaleY') {
              entry.object.scale.y = 0.03;
            } else if (entry.style === 'drop') {
              entry.object.position.y = entry.baseY + 1.45;
            } else {
              entry.object.position.y = entry.baseY - 1.05;
            }
          }
          phaseAnimRef.current = {
            phase: visiblePhase,
            startMs: performance.now(),
            durationMs: 680,
          };
        }
      } else {
        phaseAnimRef.current = null;
      }

      if (
        autoCameraFocusRef.current &&
        !inspection.walkthroughActive &&
        constructionMode !== 'sandbox' &&
        cameraRef.current &&
        controlsRef.current
      ) {
        const pose = getPhaseCameraPose(visiblePhase, cfgForBuild);
        cameraAnimRef.current = {
          startMs: performance.now(),
          durationMs: 760,
          fromPos: cameraRef.current.position.clone(),
          toPos: new THREE.Vector3(...pose.pos),
          fromTarget: controlsRef.current.target.clone(),
          toTarget: new THREE.Vector3(...pose.target),
        };
      }
    }

    setSceneRev((r) => r + 1);
    setXrayMepMetrics(built.xrayMepMetrics ?? null);
    applyDollhouseVisibility(built, dollhouseCutRef.current);
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    requestRender(6);
  }, [
    sceneStructureKey,
    visiblePhase,
    inspection.viewMode,
    inspection.simulation,
    inspection.simulationIntensity,
    inspection.showTerrain,
    inspection.showEnvironment,
    inspection.showFurniture,
    inspection.showScaleFigures,
    inspection.nightMode,
    sunHeatmapDepKey,
    joineryGlbReady,
  ]);

  // 0.1 ms Live Visual Patch (recolor facade/joinery/interior, drop shutters/Raffstore, glide sliding walls, tune Kelvin LEDs — ZERO scene rebuild!)
  useEffect(() => {
    const handles = handlesRef.current;
    if (!handles) return;
    applyLiveVisualPatch(handles.livePatchTargets, config, {
      isNightLed: Boolean(inspection.nightMode) && inspection.viewMode === 'realistic',
      isThermal: inspection.viewMode === 'thermal',
      isXray: inspection.viewMode === 'xray_rebar',
    });
    if (rendererRef.current) {
      rendererRef.current.shadowMap.needsUpdate = true;
    }
    requestRender(4);
  }, [
    config.facadeColorHex,
    config.windowColor,
    config.interiorWallColorHex,
    config.shadingDropRatio,
    config.nightLighting,
    config.floorplan.openings,
    inspection.nightMode,
    inspection.viewMode,
  ]);

  // Zero-rebuild 0ms toggle of individual 3D X-Ray Structural & MEP layers!
  useEffect(() => {
    const groups = handlesRef.current?.xrayLayerGroups;
    if (!groups) return;
    const isXrayMode = inspection.viewMode === 'xray_rebar';
    const isSecMode = inspection.viewMode === 'section';
    const xl: XrayLayerVisibility = {
      rebar: inspection.xrayLayers?.rebar ?? true,
      heating: inspection.xrayLayers?.heating ?? true,
      water: inspection.xrayLayers?.water ?? true,
      drainage: inspection.xrayLayers?.drainage ?? true,
      solar: inspection.xrayLayers?.solar ?? true,
    };
    if (groups.rebar) groups.rebar.visible = isXrayMode ? xl.rebar : true;
    if (groups.heating) groups.heating.visible = isXrayMode ? xl.heating : isSecMode;
    if (groups.water) groups.water.visible = isXrayMode && xl.water;
    if (groups.drainage) groups.drainage.visible = isXrayMode && xl.drainage;
    if (groups.solar) groups.solar.visible = isXrayMode && xl.solar;
    requestRender(3);
  }, [inspection.viewMode, inspection.xrayLayers]);

  // Render Interactive 3D Ruler Markers & Dimension Line (Point A -> Point B + ΔY height helper)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (rulerGroupRef.current) {
      scene.remove(rulerGroupRef.current);
      rulerGroupRef.current.traverse((obj) => {
        const m = obj as THREE.Mesh | THREE.Line;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
      rulerGroupRef.current = null;
    }
    if (!rulerActive || rulerPoints.length === 0) {
      requestRender(3);
      return;
    }

    const grp = new THREE.Group();
    grp.name = '__ruler_overlay__';
    const ptMat = new THREE.MeshBasicMaterial({ color: '#ff6b2b', depthTest: false });
    const ptGeo = new THREE.SphereGeometry(0.16, 14, 14);

    rulerPoints.forEach(([x, y, z]) => {
      const sph = new THREE.Mesh(ptGeo, ptMat);
      sph.position.set(x, y, z);
      sph.renderOrder = 999;
      grp.add(sph);
    });

    if (rulerPoints.length === 2) {
      const a = new THREE.Vector3(...rulerPoints[0]);
      const b = new THREE.Vector3(...rulerPoints[1]);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const lineMat = new THREE.LineBasicMaterial({ color: '#ff6b2b', depthTest: false });
      const mainLine = new THREE.Line(lineGeo, lineMat);
      mainLine.renderOrder = 998;
      grp.add(mainLine);

      // Subtle vertical ΔY & horizontal ΔXZ guide lines if points differ in height
      if (Math.abs(a.y - b.y) > 0.15) {
        const corner = new THREE.Vector3(b.x, a.y, b.z);
        const guideGeo = new THREE.BufferGeometry().setFromPoints([a, corner, b]);
        const guideMat = new THREE.LineBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: 0.75,
          depthTest: false,
        });
        const guideLine = new THREE.Line(guideGeo, guideMat);
        guideLine.renderOrder = 997;
        grp.add(guideLine);
      }
    }

    scene.add(grp);
    rulerGroupRef.current = grp;
    requestRender(3);
  }, [rulerActive, rulerPoints]);

  // Escape key clears active 3D segment selection
  useEffect(() => {
    if (!selectedTarget) {
      requestRender(3);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedTarget]);

  // Render crisp 3D luminous selection & hover highlight around the exact clicked/hovered segment!
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const clearHighlight = () => {
      if (selectionHighlightRef.current) {
        scene.remove(selectionHighlightRef.current);
        selectionHighlightRef.current.traverse((obj) => {
          const mesh = obj as THREE.Mesh | THREE.LineSegments;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
            else mesh.material.dispose();
          }
        });
        selectionHighlightRef.current = null;
      }
    };

    clearHighlight();

    const handles = handlesRef.current;
    if (!handles || inspection.walkthroughActive) {
      requestRender(3);
      return;
    }

    const findHighlightRoot = (
      target: { part: PickablePartId; targetId?: string; instanceKey?: string } | null,
    ): THREE.Object3D | null => {
      if (!target) return null;
      let fallbackByTarget: THREE.Object3D | null = null;
      let fallbackByPart: THREE.Object3D | null = null;
      for (const obj of handles.pickableMeshes) {
        if (target.instanceKey && obj.userData.pickInstanceKey === target.instanceKey) {
          return (obj.userData.highlightRoot as THREE.Object3D) ?? obj;
        }
        if (!fallbackByTarget && target.targetId && obj.userData.pickTargetId === target.targetId) {
          fallbackByTarget = (obj.userData.highlightRoot as THREE.Object3D) ?? obj;
        }
        if (!fallbackByPart && obj.userData.pickPart === target.part) {
          fallbackByPart = (obj.userData.highlightRoot as THREE.Object3D) ?? obj;
        }
      }
      return fallbackByTarget ?? fallbackByPart;
    };

    const grp = new THREE.Group();
    grp.renderOrder = 998;

    const addBoxHighlight = (
      obj: THREE.Object3D,
      lineHex: string,
      fillOpacity: number,
      lineOpacity: number,
      pad: number,
    ) => {
      handles.root.updateMatrixWorld(true);

      // Compute tight Oriented Bounding Box (OBB) in obj's own local frame
      // so the highlight stays razor-sharp & flush even when the building is rotated on a Zadar parcel!
      const invObjWorld = obj.matrixWorld.clone().invert();
      const localBox = new THREE.Box3();
      const tmpBox = new THREE.Box3();
      const relMat = new THREE.Matrix4();

      obj.traverse((child) => {
        const m = child as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        if (!m.geometry.boundingBox) return;
        relMat.multiplyMatrices(invObjWorld, m.matrixWorld);
        tmpBox.copy(m.geometry.boundingBox).applyMatrix4(relMat);
        localBox.union(tmpBox);
      });

      if (localBox.isEmpty()) return;
      localBox.expandByScalar(pad);
      const size = localBox.getSize(new THREE.Vector3());
      const center = localBox.getCenter(new THREE.Vector3());
      if (size.lengthSq() < 1e-4) return;

      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(obj.matrixWorld);
      holder.renderOrder = 999;

      const boxGeo = new THREE.BoxGeometry(
        Math.max(0.06, size.x),
        Math.max(0.06, size.y),
        Math.max(0.06, size.z),
      );
      const edgesGeo = new THREE.EdgesGeometry(boxGeo);
      const lineMat = new THREE.LineBasicMaterial({
        color: lineHex,
        transparent: true,
        opacity: lineOpacity,
        depthTest: false,
      });
      const edges = new THREE.LineSegments(edgesGeo, lineMat);
      edges.position.copy(center);
      edges.renderOrder = 1000;
      holder.add(edges);

      if (fillOpacity > 0) {
        const fillMat = new THREE.MeshBasicMaterial({
          color: lineHex,
          transparent: true,
          opacity: fillOpacity,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
        });
        const fillMesh = new THREE.Mesh(boxGeo, fillMat);
        fillMesh.position.copy(center);
        fillMesh.renderOrder = 999;
        holder.add(fillMesh);
      } else {
        boxGeo.dispose();
      }

      grp.add(holder);
    };

    const selRoot = findHighlightRoot(selectedTarget);
    if (selRoot) {
      addBoxHighlight(selRoot, '#E05A2B', 0.14, 0.98, 0.045);
    }

    if (grp.children.length > 0) {
      scene.add(grp);
      selectionHighlightRef.current = grp;
    }
    requestRender(3);

    return clearHighlight;
  }, [selectedTarget, sceneRev, inspection.walkthroughActive]);

  // Mount interactive 3D Transform Gizmo (Window slide arrow, Pool X/Z arrows, Garage Z arrow, or Full Building X/Z + 360° GUP ring!)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const clearGizmo = () => {
      if (gizmoRef.current) {
        scene.remove(gizmoRef.current.group);
        gizmoRef.current.dispose();
        gizmoRef.current = null;
      }
    };

    clearGizmo();

    const handles = handlesRef.current;
    if (!handles || inspection.walkthroughActive || rulerActive) {
      requestRender(3);
      return;
    }

    const facadeInsT =
      config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;

    if (buildingGizmoActive) {
      const ox = config.buildingOffsetX ?? 0;
      const oz = config.buildingOffsetZ ?? 0;
      const rotDeg = config.siteLocation
        ? config.siteLocation.buildingRotationDeg
        : (config.buildingRotationOffsetDeg ?? 0);
      const gup = computeParcelGupCheck(config, ox, oz, config.siteLocation ? 0 : rotDeg, facadeInsT);
      const spanR = Math.hypot(config.widthM / 2, config.lengthM / 2);
      const built = buildTransformGizmo3D({
        mode: 'building',
        anchorWorldPos: new THREE.Vector3(ox, 0.35, oz),
        rotationY: 0,
        spanRadius: spanR,
        isGupCompliant: gup.isGupCompliant,
      });
      scene.add(built.group);
      gizmoRef.current = built;
      requestRender(3);
      return clearGizmo;
    }

    if (!selectedTarget) {
      requestRender(3);
      return;
    }

    if (selectedTarget.part === 'window' && selectedTarget.targetId) {
      const entries = handles.livePatchTargets.dragTargets.openingDragEntries.filter(
        (e) => e.openingId === selectedTarget.targetId,
      );
      if (entries.length === 0) return;
      // Pick the exact floor instance if available, otherwise first
      const entry = entries[0];
      handles.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(entry.winAssembly);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const worldQuat = new THREE.Quaternion();
      entry.winAssembly.getWorldQuaternion(worldQuat);
      const normalOut = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat);
      const anchor = center.clone().addScaledVector(normalOut, 0.42);
      const euler = new THREE.Euler().setFromQuaternion(worldQuat, 'YXZ');
      const op = config.floorplan.openings.find((o) => o.id === selectedTarget.targetId);
      const built = buildTransformGizmo3D({
        mode: 'window',
        anchorWorldPos: anchor,
        rotationY: euler.y,
        spanRadius: Math.max(1.0, op?.widthM ?? 1.4),
      });
      scene.add(built.group);
      gizmoRef.current = built;
      requestRender(3);
      return clearGizmo;
    }

    if (selectedTarget.part === 'pool' && handles.livePatchTargets.dragTargets.poolGroup) {
      handles.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(handles.livePatchTargets.dragTargets.poolGroup);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const built = buildTransformGizmo3D({
        mode: 'pool',
        anchorWorldPos: new THREE.Vector3(center.x, box.max.y + 0.55, center.z),
        rotationY: handles.buildingRig.rotation.y,
        spanRadius: Math.max(config.poolLengthM ?? 8.5, config.poolWidthM ?? 4.0) * 0.55,
      });
      scene.add(built.group);
      gizmoRef.current = built;
      requestRender(3);
      return clearGizmo;
    }

    if (selectedTarget.part === 'garage' && handles.livePatchTargets.dragTargets.garageGroup) {
      handles.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(handles.livePatchTargets.dragTargets.garageGroup);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const built = buildTransformGizmo3D({
        mode: 'garage',
        anchorWorldPos: new THREE.Vector3(center.x, box.max.y + 0.55, center.z),
        rotationY: handles.buildingRig.rotation.y,
        spanRadius: Math.max(3.5, config.garageWidthM ?? 4.2),
      });
      scene.add(built.group);
      gizmoRef.current = built;
      requestRender(3);
      return clearGizmo;
    }

    return clearGizmo;
  }, [
    buildingGizmoActive,
    selectedTarget,
    sceneRev,
    rulerActive,
    inspection.walkthroughActive,
    config,
  ]);

  // Raycast helper (respects active section clipping planes + captures exact clicked facade side & ratio!)
  const pickTargetAtPointer = (
    clientX: number,
    clientY: number,
  ): {
    part: PickablePartId;
    targetId?: string;
    instanceKey?: string;
    facadeSide?: 'south' | 'north' | 'east' | 'west';
    clickRatio?: number;
    facadeFloor?: number;
  } | null => {
    const container = mountRef.current;
    const camera = cameraRef.current;
    const handles = handlesRef.current;
    if (!container || !camera || !handles || handles.pickableMeshes.length === 0) return null;

    const rect = container.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    raycasterRef.current.setFromCamera(ndc, camera);
    const hits = raycasterRef.current.intersectObjects(handles.pickableMeshes, false);
    const isSection = inspection.viewMode === 'section';

    for (const hit of hits) {
      // Skip hidden Dollhouse roof/upper-floor meshes so clicking inside an open floor works cleanly
      let curObj: THREE.Object3D | null = hit.object;
      let isHidden = false;
      while (curObj) {
        if (!curObj.visible) {
          isHidden = true;
          break;
        }
        curObj = curObj.parent;
      }
      if (isHidden) continue;

      if (isSection) {
        if (inspection.enableSectionY && clipPlaneYRef.current.distanceToPoint(hit.point) < -0.01) {
          continue;
        }
        if (inspection.enableSectionX && clipPlaneXRef.current.distanceToPoint(hit.point) < -0.01) {
          continue;
        }
      }
      const part = hit.object.userData.pickPart as PickablePartId | undefined;
      if (part) {
        const facadeSide = hit.object.userData.facadeSide as
          | 'south'
          | 'north'
          | 'east'
          | 'west'
          | undefined;
        const facadeSpan = hit.object.userData.facadeSpan as number | undefined;
        const facadeFloor = hit.object.userData.facadeFloor as number | undefined;
        let clickRatio: number | undefined;
        if (facadeSide && facadeSpan && facadeSpan > 0.5) {
          const localPt = hit.object.worldToLocal(hit.point.clone());
          const signedOffset =
            facadeSide === 'north' || facadeSide === 'east' ? -localPt.x : localPt.x;
          clickRatio = Math.min(0.86, Math.max(0.14, 0.5 + signedOffset / facadeSpan));
        }
        return {
          part,
          targetId: hit.object.userData.pickTargetId as string | undefined,
          instanceKey: hit.object.userData.pickInstanceKey as string | undefined,
          facadeSide,
          clickRatio,
          facadeFloor,
        };
      }
    }
    return null;
  };

  /** Porsche-style smooth zoom camera directly onto the selected 3D segment! */
  const focusSelectedInCamera = () => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const handles = handlesRef.current;
    if (!cam || !ctrl || !handles || !selectedTarget) return;

    let targetObj: THREE.Object3D | null = null;
    for (const obj of handles.pickableMeshes) {
      if (selectedTarget.instanceKey && obj.userData.pickInstanceKey === selectedTarget.instanceKey) {
        targetObj = (obj.userData.highlightRoot as THREE.Object3D) ?? obj;
        break;
      }
      if (!targetObj && selectedTarget.targetId && obj.userData.pickTargetId === selectedTarget.targetId) {
        targetObj = (obj.userData.highlightRoot as THREE.Object3D) ?? obj;
      }
    }
    if (!targetObj) {
      const match = handles.pickableMeshes.find((o) => o.userData.pickPart === selectedTarget.part);
      if (match) targetObj = (match.userData.highlightRoot as THREE.Object3D) ?? match;
    }
    if (!targetObj) return;

    handles.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(targetObj);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dist = Math.max(4.4, Math.min(18, sphere.radius * 2.65));

    const viewDir = cam.position.clone().sub(ctrl.target);
    if (viewDir.lengthSq() < 0.01) viewDir.set(1, 0.45, 1);
    viewDir.normalize();
    // Keep camera gently elevated above ground for crisp architectural close-up
    viewDir.y = Math.max(0.18, Math.min(0.65, viewDir.y));
    viewDir.normalize();

    ctrl.target.copy(center);
    cam.position.copy(center).addScaledVector(viewDir, dist);
    ctrl.update();
    requestRender(4);
  };

  /** Raycasts against active 3D Transform Gizmo handles (arrows & rotation ring) */
  const raycastGizmoAtPointer = (
    clientX: number,
    clientY: number,
  ): { axis: GizmoHandleAxis; hitPoint: THREE.Vector3 } | null => {
    const container = mountRef.current;
    const camera = cameraRef.current;
    const gizmo = gizmoRef.current;
    if (!container || !camera || !gizmo || gizmo.hitMeshes.length === 0) return null;
    const rect = container.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycasterRef.current.setFromCamera(ndc, camera);
    const hits = raycasterRef.current.intersectObjects(gizmo.hitMeshes, false);
    if (hits.length === 0) return null;
    const axis = hits[0].object.userData.gizmoAxis as GizmoHandleAxis | undefined;
    if (!axis) return null;
    return { axis, hitPoint: hits[0].point.clone() };
  };

  /** Capture-phase pointerdown intercepts Gizmo grabs BEFORE OrbitControls can rotate the camera! */
  const handleCanvasPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inspection.walkthroughActive || rulerActive || e.button !== 0) return;
    const gHit = raycastGizmoAtPointer(e.clientX, e.clientY);
    if (!gHit) return;

    const handles = handlesRef.current;
    const camera = cameraRef.current;
    const container = mountRef.current;
    if (!handles || !camera || !container || !gizmoRef.current) return;

    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture unavailable
    }
    if (controlsRef.current) {
      controlsRef.current.enabled = false;
    }

    const rect = container.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycasterRef.current.setFromCamera(ndc, camera);

    const anchor = gizmoRef.current.group.position.clone();
    const startHitWorld = new THREE.Vector3();

    if (gHit.axis === 'window-slide' && selectedTarget?.targetId) {
      const op = config.floorplan.openings.find((o) => o.id === selectedTarget.targetId);
      const entry = handles.livePatchTargets.dragTargets.openingDragEntries.find(
        (en) => en.openingId === selectedTarget.targetId,
      );
      if (!op || !entry) return;

      const worldQuat = new THREE.Quaternion();
      entry.winAssembly.getWorldQuaternion(worldQuat);
      const wallNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize();
      const wallDir = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat).normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(wallNormal, anchor);
      if (!raycasterRef.current.ray.intersectPlane(plane, startHitWorld)) {
        startHitWorld.copy(anchor);
      }

      const span = op.side === 'south' || op.side === 'north' ? config.widthM : config.lengthM;
      const baseSignedOffsetM = (op.positionRatio - 0.5) * span;

      activeDragRef.current = {
        mode: 'window',
        axis: 'window-slide',
        plane,
        startHitWorld,
        openingId: op.id,
        wallSpanM: span,
        wallDirWorld: wallDir,
        baseSignedOffsetM,
        latestPositionRatio: op.positionRatio,
        startOffsetX: 0,
        startOffsetZ: 0,
        startRotDeg: 0,
        startAngleRad: 0,
        anchorCenter: anchor,
        latestOffsetX: 0,
        latestOffsetZ: 0,
        latestRotDeg: 0,
        hasMoved: false,
      };
      return;
    }

    // Horizontal ground drag plane for Pool, Garage & Full Building X/Z/Rotate
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -anchor.y);
    if (!raycasterRef.current.ray.intersectPlane(plane, startHitWorld)) {
      startHitWorld.copy(anchor);
    }

    const mode: 'pool' | 'garage' | 'building' = buildingGizmoActive
      ? 'building'
      : selectedTarget?.part === 'pool'
        ? 'pool'
        : 'garage';

    const startOffsetX =
      mode === 'building'
        ? (config.buildingOffsetX ?? 0)
        : mode === 'pool'
          ? (config.poolOffsetX ?? 0)
          : 0;
    const startOffsetZ =
      mode === 'building'
        ? (config.buildingOffsetZ ?? 0)
        : mode === 'pool'
          ? (config.poolOffsetZ ?? 0)
          : (config.garageOffsetZ ?? 0);
    const startRotDeg = config.siteLocation
      ? config.siteLocation.buildingRotationDeg
      : (config.buildingRotationOffsetDeg ?? 0);
    const startAngleRad = Math.atan2(startHitWorld.z - anchor.z, startHitWorld.x - anchor.x);

    activeDragRef.current = {
      mode,
      axis: gHit.axis,
      plane,
      startHitWorld,
      startOffsetX,
      startOffsetZ,
      startRotDeg,
      startAngleRad,
      anchorCenter: anchor,
      latestOffsetX: startOffsetX,
      latestOffsetZ: startOffsetZ,
      latestRotDeg: startRotDeg,
      hasMoved: false,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeDragRef.current) return;
    isPointerDownRef.current = true;
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
    lastDragRef.current = { x: e.clientX, y: e.clientY };
    if (openPopover === 'camera' || openPopover === 'sun') {
      setOpenPopover('none');
    }
    if (controlsRef.current?.autoRotate) {
      controlsRef.current.autoRotate = false;
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // 1. ACTIVE 3D TRANSFORM GIZMO DRAG (0.01 ms live transform, 10 cm snap + live GUP checks!)
    const drag = activeDragRef.current;
    if (drag) {
      const container = mountRef.current;
      const camera = cameraRef.current;
      const handles = handlesRef.current;
      if (!container || !camera || !handles) return;

      const rect = container.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycasterRef.current.setFromCamera(ndc, camera);
      const curHit = new THREE.Vector3();
      if (!raycasterRef.current.ray.intersectPlane(drag.plane, curHit)) return;

      drag.hasMoved = true;

      if (drag.mode === 'window' && drag.openingId && drag.wallDirWorld && drag.wallSpanM) {
        const op = config.floorplan.openings.find((o) => o.id === drag.openingId);
        if (!op) return;
        const deltaVec = curHit.clone().sub(drag.startHitWorld);
        const rawDeltaAlongLocalX = deltaVec.dot(drag.wallDirWorld);
        const signedSign = op.side === 'north' || op.side === 'east' ? -1 : 1;
        const nextSignedOffset = (drag.baseSignedOffsetM ?? 0) + rawDeltaAlongLocalX * signedSign;

        const metrics = computeWindowDragMetrics(
          op,
          drag.wallSpanM,
          nextSignedOffset,
          config.tieColumnSizeMm,
        );
        drag.latestPositionRatio = metrics.positionRatio;

        // Live 0.01 ms slide of window assembly + gizmo handle before wall re-cut on mouseup!
        const newCenterOffset = (metrics.positionRatio - 0.5) * drag.wallSpanM;
        const localCenterX =
          op.side === 'north' || op.side === 'east' ? -newCenterOffset : newCenterOffset;

        const matchingEntries = handles.livePatchTargets.dragTargets.openingDragEntries.filter(
          (en) => en.openingId === drag.openingId,
        );
        for (const en of matchingEntries) {
          en.winAssembly.position.x = localCenterX;
          en.hitBox.position.x = localCenterX;
        }
        if (gizmoRef.current && matchingEntries.length > 0) {
          const deltaX = localCenterX - matchingEntries[0].baseCenterOffset;
          gizmoRef.current.group.position
            .copy(drag.anchorCenter)
            .addScaledVector(drag.wallDirWorld, deltaX);
        }

        setDragHud({
          title: `${OPENING_KIND_LABELS[op.kind]} · ${FACADE_SIDE_LABELS[op.side]} (snap 10 cm)`,
          detail: `Lijevi kut: ${metrics.distLeftM.toFixed(2)} m  ·  Desni kut: ${metrics.distRightM.toFixed(2)} m`,
          ok: !metrics.cornerWarning,
          warning: metrics.cornerWarning ? 'Ulazi u zonu kutnog AB serklaža!' : undefined,
        });
        requestRender(2);
        return;
      }

      if (drag.mode === 'pool' && handles.livePatchTargets.dragTargets.poolGroup) {
        const delta = curHit.clone().sub(drag.startHitWorld);
        const invRot = -handles.buildingRig.rotation.y;
        const localDx = delta.x * Math.cos(invRot) - delta.z * Math.sin(invRot);
        const localDz = delta.x * Math.sin(invRot) + delta.z * Math.cos(invRot);

        const nextOx =
          drag.axis === 'move-x'
            ? Math.max(-14, Math.min(14, snapTo10cm(drag.startOffsetX + localDx)))
            : drag.startOffsetX;
        const nextOz =
          drag.axis === 'move-z'
            ? Math.max(-8, Math.min(14, snapTo10cm(drag.startOffsetZ + localDz)))
            : drag.startOffsetZ;

        drag.latestOffsetX = nextOx;
        drag.latestOffsetZ = nextOz;

        const pg = handles.livePatchTargets.dragTargets.poolGroup;
        pg.position.x = (handles.livePatchTargets.dragTargets.poolBaseX ?? 0) + nextOx;
        pg.position.z = (handles.livePatchTargets.dragTargets.poolBaseZ ?? 0) + nextOz;

        if (gizmoRef.current) {
          handles.root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(pg);
          const c = box.getCenter(new THREE.Vector3());
          gizmoRef.current.group.position.set(c.x, box.max.y + 0.55, c.z);
        }

        setDragHud({
          title: 'Pomak bazena po parceli (snap 10 cm)',
          detail: `Pomak X: ${nextOx >= 0 ? '+' : ''}${nextOx.toFixed(1)} m  ·  Pomak Z: ${nextOz >= 0 ? '+' : ''}${nextOz.toFixed(1)} m`,
          ok: true,
        });
        requestRender(2);
        return;
      }

      if (drag.mode === 'garage' && handles.livePatchTargets.dragTargets.garageGroup) {
        const delta = curHit.clone().sub(drag.startHitWorld);
        const invRot = -handles.buildingRig.rotation.y;
        const localDz = delta.x * Math.sin(invRot) + delta.z * Math.cos(invRot);
        const maxSlide = Math.max(2.5, config.lengthM * 0.55);
        const nextOz = Math.max(-2.0, Math.min(maxSlide, snapTo10cm(drag.startOffsetZ + localDz)));
        drag.latestOffsetZ = nextOz;

        const gg = handles.livePatchTargets.dragTargets.garageGroup;
        gg.position.z = (handles.livePatchTargets.dragTargets.garageBaseZ ?? 0) + nextOz;

        if (gizmoRef.current) {
          handles.root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(gg);
          const c = box.getCenter(new THREE.Vector3());
          gizmoRef.current.group.position.set(c.x, box.max.y + 0.55, c.z);
        }

        setDragHud({
          title: 'Pomak garaže duž fasade (snap 10 cm)',
          detail: `Pomak Z: ${nextOz >= 0 ? '+' : ''}${nextOz.toFixed(1)} m`,
          ok: true,
        });
        requestRender(2);
        return;
      }

      if (drag.mode === 'building') {
        const facadeInsT =
          config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;

        if (drag.axis === 'rotate-y') {
          const curAngle = Math.atan2(
            curHit.z - drag.anchorCenter.z,
            curHit.x - drag.anchorCenter.x,
          );
          const deltaDeg = ((curAngle - drag.startAngleRad) * 180) / Math.PI;
          const nextRot = snapAngleDeg(drag.startRotDeg + deltaDeg, e.shiftKey ? 5 : 1);
          drag.latestRotDeg = nextRot;

          // Live 0.01 ms rotation preview of buildingRig
          const previewDeltaRad = -((nextRot - drag.startRotDeg) * Math.PI) / 180;
          const baseRigRotY = config.siteLocation
            ? 0
            : -((drag.startRotDeg * Math.PI) / 180);
          handles.buildingRig.rotation.y = baseRigRotY + previewDeltaRad;

          const gup = computeParcelGupCheck(
            config,
            drag.latestOffsetX,
            drag.latestOffsetZ,
            config.siteLocation ? nextRot - drag.startRotDeg : nextRot,
            facadeInsT,
          );
          setDragHud({
            title: `Rotacija objekta na čestici · ${nextRot}°`,
            detail: `S: ${gup.northM.toFixed(1)} m · J: ${gup.southM.toFixed(1)} m · I: ${gup.eastM.toFixed(1)} m · Z: ${gup.westM.toFixed(1)} m`,
            ok: gup.isGupCompliant,
            warning: gup.violations[0],
          });
          requestRender(2);
          return;
        }

        const delta = curHit.clone().sub(drag.startHitWorld);
        const nextOx =
          drag.axis === 'move-x'
            ? Math.max(-18, Math.min(18, snapTo10cm(drag.startOffsetX + delta.x)))
            : drag.startOffsetX;
        const nextOz =
          drag.axis === 'move-z'
            ? Math.max(-18, Math.min(18, snapTo10cm(drag.startOffsetZ + delta.z)))
            : drag.startOffsetZ;

        drag.latestOffsetX = nextOx;
        drag.latestOffsetZ = nextOz;

        handles.buildingRig.position.x = nextOx;
        handles.buildingRig.position.z = nextOz;
        if (gizmoRef.current) {
          gizmoRef.current.group.position.x = nextOx;
          gizmoRef.current.group.position.z = nextOz;
        }

        const gup = computeParcelGupCheck(
          config,
          nextOx,
          nextOz,
          config.siteLocation ? 0 : drag.latestRotDeg,
          facadeInsT,
        );
        setDragHud({
          title: `Pomak objekta na čestici (snap 10 cm) · X ${nextOx >= 0 ? '+' : ''}${nextOx.toFixed(1)} m · Z ${nextOz >= 0 ? '+' : ''}${nextOz.toFixed(1)} m`,
          detail: `Sjever ${gup.northM.toFixed(1)} m · Jug ${gup.southM.toFixed(1)} m · Istok ${gup.eastM.toFixed(1)} m · Zapad ${gup.westM.toFixed(1)} m`,
          ok: gup.isGupCompliant,
          warning: gup.violations[0],
        });
        requestRender(2);
        return;
      }
      return;
    }

    // Inside Walk-Through: Drag-to-Look 360!
    if (inspection.walkthroughActive && isPointerDownRef.current && lastDragRef.current) {
      const dx = e.clientX - lastDragRef.current.x;
      const dy = e.clientY - lastDragRef.current.y;
      lastDragRef.current = { x: e.clientX, y: e.clientY };
      fpStateRef.current.yaw -= dx * 0.0042;
      fpStateRef.current.pitch = Math.max(
        -1.08,
        Math.min(1.08, fpStateRef.current.pitch - dy * 0.0038),
      );
      requestRender(2);
      return;
    }

    if (isPointerDownRef.current || inspection.walkthroughActive) return;

    // Only raycast lightweight 3D Gizmo handles on hover (zero scene-wide raycast or React re-render on idle mousemove!)
    if (!gizmoRef.current) {
      if (gizmoHovered) setGizmoHovered(false);
      return;
    }
    const now = performance.now();
    if (now - lastHoverRaycastRef.current < 90) return;
    lastHoverRaycastRef.current = now;

    const gHit = raycastGizmoAtPointer(e.clientX, e.clientY);
    if (Boolean(gHit) !== gizmoHovered) {
      setGizmoHovered(Boolean(gHit));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    // Commit active 3D Gizmo drag cleanly to config & unlock OrbitControls!
    const drag = activeDragRef.current;
    if (drag) {
      activeDragRef.current = null;
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      setDragHud(null);

      if (drag.hasMoved) {
        if (drag.mode === 'window' && drag.openingId && drag.latestPositionRatio !== undefined) {
          onUpdateConfig({
            floorplan: updateOpeningById(config.floorplan, drag.openingId, {
              positionRatio: drag.latestPositionRatio,
            }),
          });
        } else if (drag.mode === 'pool') {
          onUpdateConfig({
            poolOffsetX: drag.latestOffsetX,
            poolOffsetZ: drag.latestOffsetZ,
          });
        } else if (drag.mode === 'garage') {
          onUpdateConfig({
            garageOffsetZ: drag.latestOffsetZ,
          });
        } else if (drag.mode === 'building') {
          if (drag.axis === 'rotate-y') {
            if (config.siteLocation) {
              onUpdateConfig({
                siteLocation: {
                  ...config.siteLocation,
                  buildingRotationDeg: drag.latestRotDeg,
                },
              });
            } else {
              onUpdateConfig({
                buildingRotationOffsetDeg: drag.latestRotDeg,
              });
            }
          } else {
            onUpdateConfig({
              buildingOffsetX: drag.latestOffsetX,
              buildingOffsetZ: drag.latestOffsetZ,
            });
          }
        }
      }
      requestRender(4);
      return;
    }

    isPointerDownRef.current = false;
    lastDragRef.current = null;
    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!down || inspection.walkthroughActive) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 5) {
      if (rulerActive) {
        const container = mountRef.current;
        const camera = cameraRef.current;
        const handles = handlesRef.current;
        if (container && camera && handles) {
          const rect = container.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          );
          raycasterRef.current.setFromCamera(ndc, camera);
          const hits = raycasterRef.current.intersectObjects(handles.root.children, true);
          const firstMeshHit = hits.find((h) => (h.object as THREE.Mesh).isMesh);
          if (firstMeshHit) {
            const p: [number, number, number] = [
              firstMeshHit.point.x,
              firstMeshHit.point.y,
              firstMeshHit.point.z,
            ];
            setRulerPoints((prev) => (prev.length >= 2 ? [p] : [...prev, p]));
          }
        }
        return;
      }
      const picked = pickTargetAtPointer(e.clientX, e.clientY);
      setSelectedTarget(picked);
    }
  };

  const setCameraPreset = (preset: 'iso' | 'south' | 'top' | 'section' | 'foundation') => {
    if (inspection.walkthroughActive) {
      onUpdateInspection({ walkthroughActive: false });
    }
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const span = Math.max(config.widthM, config.lengthM);
    const midY = Math.max(2.2, (config.floors * config.floorHeightM) / 2);

    if (preset === 'iso') {
      cam.position.set(span * 1.48, midY + span * 0.7, span * 1.56);
      ctrl.target.set(0, midY, 0);
    } else if (preset === 'south') {
      cam.position.set(0, midY + 1.4, span * 1.95);
      ctrl.target.set(0, midY, 0);
    } else if (preset === 'top') {
      cam.position.set(0.01, span * 2.15, 0.01);
      ctrl.target.set(0, midY * 0.5, 0);
    } else if (preset === 'section') {
      cam.position.set(span * 1.75, midY + 2.4, 0.4);
      ctrl.target.set(0, midY, 0);
    } else {
      cam.position.set(span * 1.2, -1.2, span * 1.35);
      ctrl.target.set(0, -0.6, 0);
    }
    ctrl.update();
    requestRender(4);
    setOpenPopover('none');
  };

  // Instant 3D Before / After Split-Screen Capture (Realistic Day vs Thermal / X-Ray / Night LED!)
  const captureSplitCompare = (preset: 'thermal' | 'xray_rebar' | 'night') => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    const skyRig = skyRigRef.current;
    const prevHandles = handlesRef.current;
    if (!renderer || !scene || !camera || !sun || !hemi || !prevHandles) return;

    const savedBg = scene.background;
    const savedFog = scene.fog;
    const savedEnv = scene.environment;
    const savedSunPos = sun.position.clone();
    const savedSunColor = sun.color.clone();
    const savedSunInt = sun.intensity;
    const savedHemiInt = hemi.intensity;

    const activePlanes = [clipPlaneYRef.current, clipPlaneXRef.current];
    const renderVariant = (variantInsp: InspectionSettings, modeKey: 'day' | 'thermal' | 'xray_rebar' | 'night'): string => {
      const built = buildBuildingScene(
        config,
        structural,
        physics,
        visiblePhase,
        variantInsp,
        activePlanes,
      );
      scene.add(built.root);

      const isTech = modeKey === 'thermal' || modeKey === 'xray_rebar';
      const isNight = modeKey === 'night';
      const daySolar = computeSolarState(
        modeKey === 'day' && inspection.nightMode ? 13.5 : inspection.sunHour,
        inspection.sunSeason,
        config.climateZone,
        36,
        config.siteLocation,
      );

      if (modeKey === 'thermal') {
        scene.background = new THREE.Color('#0B0C12');
        scene.fog = new THREE.Fog('#0B0C12', 60, 160);
        scene.environment = null;
        hemi.intensity = 0.55;
        sun.intensity = 0.9;
        sun.color.set('#ffffff');
      } else if (modeKey === 'xray_rebar') {
        scene.background = new THREE.Color('#16181C');
        scene.fog = new THREE.Fog('#16181C', 60, 160);
        scene.environment = null;
        hemi.intensity = 0.72;
        sun.intensity = 1.25;
        sun.color.set('#ffffff');
      } else if (isNight) {
        scene.background = new THREE.Color('#0c1528');
        scene.fog = new THREE.FogExp2('#0e1930', 0.0045);
        hemi.intensity = 0.22;
        sun.intensity = 0.34;
        sun.color.set('#7a9ad1');
        sun.position.set(-18, 24, -14);
        if (skyRig) {
          skyRig.updateSun(daySolar.position, daySolar.elevationDeg, true, false);
          scene.environment = skyRig.rebuildEnvironment(renderer, true);
        }
      } else {
        scene.background = new THREE.Color(daySolar.skyColorHex);
        scene.fog = new THREE.FogExp2(daySolar.skyColorHex, config.siteLocation ? 0.0024 : 0.0036);
        hemi.intensity = Math.max(0.55, daySolar.hemiIntensity * 0.9);
        sun.intensity = daySolar.sunIntensity * 1.1;
        sun.color.set(daySolar.sunColorHex);
        sun.position.set(...daySolar.position);
        if (skyRig) {
          skyRig.updateSun(daySolar.position, daySolar.elevationDeg, false, false);
          scene.environment = skyRig.rebuildEnvironment(renderer, false);
        }
      }

      if (skyRig && isTech) {
        skyRig.updateSun(daySolar.position, daySolar.elevationDeg, false, true);
      }

      built.interiorLights.forEach((l) => {
        l.intensity = isTech ? 0 : isNight ? 2.45 : daySolar.interiorLampIntensity;
      });

      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(built.root);
      built.dispose();
      return url;
    };

    // Temporarily detach active scene
    scene.remove(prevHandles.root);

    const leftUrl = renderVariant(
      { ...inspection, viewMode: 'realistic', nightMode: false },
      'day',
    );
    const rightInsp: InspectionSettings =
      preset === 'night'
        ? { ...inspection, viewMode: 'realistic', nightMode: true }
        : { ...inspection, viewMode: preset, nightMode: false };
    const rightUrl = renderVariant(rightInsp, preset);

    // Restore original active scene & lighting cleanly
    scene.add(prevHandles.root);
    scene.background = savedBg;
    scene.fog = savedFog;
    scene.environment = savedEnv;
    sun.position.copy(savedSunPos);
    sun.color.copy(savedSunColor);
    sun.intensity = savedSunInt;
    hemi.intensity = savedHemiInt;
    if (skyRig) {
      const origDarkTech = inspection.viewMode === 'thermal' || inspection.viewMode === 'xray_rebar';
      skyRig.updateSun(solar.position, solar.elevationDeg, Boolean(inspection.nightMode) && !origDarkTech, origDarkTech);
    }
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);

    const rightLabels: Record<'thermal' | 'xray_rebar' | 'night', string> = {
      thermal: 'Termovizija',
      xray_rebar: 'X-Ray Armatura & Instalacije',
      night: 'Noć LED (21:30)',
    };

    setSelectedTarget(null);
    setOpenPopover('none');
    setSplitState((prev) => ({
      preset,
      leftUrl,
      rightUrl,
      leftLabel: preset === 'night' ? 'Dan (Realistično)' : 'Realistično',
      rightLabel: rightLabels[preset],
      ratio: prev?.ratio ?? 0.5,
    }));
  };

  const handleDownloadSplitPng = () => {
    if (!splitState) return;
    const imgL = new Image();
    const imgR = new Image();
    let loaded = 0;
    const finish = () => {
      loaded++;
      if (loaded < 2) return;
      const w = imgL.width;
      const h = imgL.height;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const splitX = Math.round(w * splitState.ratio);
      ctx.drawImage(imgR, 0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(imgL, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = '#FCFBF8';
      ctx.fillRect(splitX - 2, 0, 4, h);
      downloadDataUrlPng(c.toDataURL('image/png'), config.projectName, `split-${splitState.preset}`);
    };
    imgL.onload = finish;
    imgR.onload = finish;
    imgL.src = splitState.leftUrl;
    imgR.src = splitState.rightUrl;
  };

  const viewModes: { id: ViewMode; label: string; keyHint: string }[] = [
    { id: 'realistic', label: 'Realistično', keyHint: '1' },
    { id: 'section', label: 'Presjek', keyHint: '2' },
    { id: 'xray_rebar', label: 'X-Ray MEP', keyHint: '3' },
    { id: 'thermal', label: 'Termovizija', keyHint: '4' },
    { id: 'simulation', label: 'Simulacija', keyHint: '5' },
  ];

  const simModes: { id: SimulationType; label: string; icon: React.ReactNode }[] = [
    { id: 'seismic', label: 'Potres EC8', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'snow', label: 'Snijeg', icon: <CloudSnow className="w-3.5 h-3.5" /> },
    { id: 'wind', label: 'Bura / Vjetar', icon: <Wind className="w-3.5 h-3.5" /> },
  ];

  const seasonOptions: { id: SolarSeason; label: string }[] = [
    { id: 'winter', label: 'Zima (21.12.)' },
    { id: 'equinox', label: 'Proljeće / Jesen' },
    { id: 'summer', label: 'Ljeto (21.6.)' },
  ];

  const allChecks = [...structural.checks, ...physics.checks];
  const errorCount = allChecks.filter((c) => c.status === 'error').length;
  const warningCount = allChecks.filter((c) => c.status === 'warning').length;

  const dockClass = isDarkStage ? 'spatial-dock-dark text-white' : 'spatial-dock text-[#141413]';
  const mutedText = isDarkStage ? 'text-white/65' : 'text-[#53524D]';
  const hairlineSep = isDarkStage ? 'bg-white/15' : 'bg-[#141413]/12';

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* 3D WebGL Canvas */}
      <div
        ref={mountRef}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={() => {
          activeDragRef.current = null;
          setDragHud(null);
          if (controlsRef.current) controlsRef.current.enabled = true;
        }}
        onPointerLeave={() => {
          if (!activeDragRef.current) {
            isPointerDownRef.current = false;
            setGizmoHovered(false);
          }
        }}
        className={`w-full h-full ${
          inspection.walkthroughActive
            ? 'cursor-move'
            : gizmoHovered || dragHud
              ? 'cursor-move'
              : rulerActive
                ? 'cursor-crosshair'
                : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* LIVE DRAG-IN-3D HUD & PARCEL GUP SETBACK BANNER */}
      {(dragHud || buildingGizmoActive) && !inspection.walkthroughActive && (() => {
        const facadeInsT =
          config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;
        const liveGup: ParcelGupLiveCheck | null =
          !dragHud && buildingGizmoActive
            ? computeParcelGupCheck(
                config,
                config.buildingOffsetX ?? 0,
                config.buildingOffsetZ ?? 0,
                config.siteLocation ? 0 : (config.buildingRotationOffsetDeg ?? 0),
                facadeInsT,
              )
            : null;
        const ok = dragHud ? dragHud.ok : (liveGup?.isGupCompliant ?? true);
        const title = dragHud
          ? dragHud.title
          : `3D Gizmo objekta · Povuci strelice (X/Z) ili prsten (rotacija ${
              config.siteLocation
                ? config.siteLocation.buildingRotationDeg
                : (config.buildingRotationOffsetDeg ?? 0)
            }°)`;
        const detail = dragHud
          ? dragHud.detail
          : liveGup
            ? `Sjever ${liveGup.northM.toFixed(1)} m · Jug ${liveGup.southM.toFixed(1)} m · Istok ${liveGup.eastM.toFixed(1)} m · Zapad ${liveGup.westM.toFixed(1)} m`
            : '';
        const warning = dragHud ? dragHud.warning : liveGup?.violations[0];
        return (
          <div
            className={`absolute top-[74px] left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-[8px] border shadow-2xl pointer-events-auto flex items-center gap-3 max-w-[92vw] ${
              ok
                ? 'bg-[#10131A]/94 border-emerald-400/45 text-[#F3F4F6]'
                : 'bg-[#1A1012]/95 border-red-400/60 text-[#F3F4F6]'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                ok ? 'bg-emerald-400' : 'bg-red-400 animate-pulse'
              }`}
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold leading-tight truncate">{title}</div>
              <div className="text-[10.5px] font-mono text-[#CBD5E1] mt-0.5">{detail}</div>
              {warning && (
                <div className="text-[10px] font-medium text-red-300 mt-0.5">⚠ {warning}</div>
              )}
            </div>
            {buildingGizmoActive && !dragHud && (
              <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-white/12">
                {((config.buildingOffsetX ?? 0) !== 0 ||
                  (config.buildingOffsetZ ?? 0) !== 0 ||
                  (config.buildingRotationOffsetDeg ?? 0) !== 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        buildingOffsetX: 0,
                        buildingOffsetZ: 0,
                        buildingRotationOffsetDeg: 0,
                      })
                    }
                    className="px-2 py-1 rounded-[4px] bg-white/10 hover:bg-white/20 text-[10px] font-mono cursor-pointer transition"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBuildingGizmoActive(false)}
                  className="px-2 py-1 rounded-[4px] bg-[#E05A2B] hover:bg-[#c94e23] text-white text-[10px] font-semibold cursor-pointer transition"
                >
                  Gotovo
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* SUBTLE CINEMATIC TOP VIGNETTE SO PORSCHE TITLE OVERLAY POPS OVER BRIGHT SKY */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#0a0f18]/60 via-[#0a0f18]/22 to-transparent z-[5]" />

      {/* TOP-LEFT SIGNATURE PORSCHE HERO MODEL TITLE & PARCEL SUBTITLE */}
      <div className="absolute top-5 left-5 sm:left-6 z-10 pointer-events-none select-none max-w-[68%]">
        <h1 className="font-display text-xl sm:text-2xl xl:text-[28px] font-bold uppercase tracking-[0.04em] text-white leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] truncate">
          {config.projectName}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)] pointer-events-auto">
          <button
            type="button"
            onClick={onOpenSiteMap}
            className="inline-flex items-center gap-1 hover:text-white transition cursor-pointer"
            title="Promijeni stvarnu lokaciju i DGU česticu (M)"
          >
            <MapPin className="w-3 h-3 text-[#D4522E]" />
            <span>
              {config.siteLocation
                ? `${config.siteLocation.name.replace('Zadar — ', '')} · k.č. ${config.siteLocation.parcelNumber}`
                : 'Zadar'}
            </span>
          </button>
          <span className="opacity-45">·</span>
          <span className="font-mono text-[11px]">{bom.grossAreaM2} m² BRP</span>
          <span className="opacity-45">·</span>
          <button
            type="button"
            onClick={() => onOpenInspectorTab('statics')}
            className="inline-flex items-center gap-1 cursor-pointer hover:underline"
            title="Otvori Eurokod statiku (E)"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                errorCount > 0 ? 'bg-red-400' : warningCount > 0 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            <span className="font-mono text-[11px]">
              {errorCount > 0 ? `${errorCount} pad` : warningCount > 0 ? `${warningCount} upoz.` : 'EC8 OK'}
            </span>
          </button>
        </div>
      </div>

      {/* CONTEXTUAL 3D CLICKED ELEMENT QUICK-INSPECTOR */}
      {selectedTarget && !inspection.walkthroughActive && (
        <PartQuickInspector
          part={selectedTarget.part}
          targetId={selectedTarget.targetId}
          facadeSide={selectedTarget.facadeSide}
          clickRatio={selectedTarget.clickRatio}
          facadeFloor={selectedTarget.facadeFloor}
          isNightLed={Boolean(inspection.nightMode)}
          config={config}
          structural={structural}
          physics={physics}
          isDarkStage={isDarkStage}
          onUpdateConfig={onUpdateConfig}
          onToggleNightLed={() => onUpdateInspection({ nightMode: !inspection.nightMode })}
          onSelectOpeningId={(openingId) =>
            setSelectedTarget({ part: 'window', targetId: openingId })
          }
          onFocusElement={focusSelectedInCamera}
          onResetCamera={() => setCameraPreset('iso')}
          onToggleBuildingGizmo={() => {
            setSelectedTarget(null);
            setBuildingGizmoActive(true);
          }}
          onOpenInteriorConfigurator={onOpenInteriorConfigurator}
          onOpenFullPhase={onJumpToPhase}
          onClose={() => setSelectedTarget(null)}
        />
      )}

      {/* TOP-RIGHT COMPACT LIVE FPS & GPU QUALITY PILL (Zero Clutter on 3D Sky!) */}
      <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'quality' ? 'none' : 'quality'))}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-mono transition cursor-pointer ${dockClass}`}
          title={`GPU: ${gpuLabel} · Kvaliteta rendera: ${QUALITY_SPECS[renderQuality].label} (klikni za promjenu)`}
        >
          <span ref={fpsDotRef} className="w-1.5 h-1.5 rounded-full bg-[#1B6B40]" />
          <span ref={fpsTextRef} className="font-semibold tabular-nums">
            60 FPS
          </span>
          <span className={`w-px h-2.5 ${hairlineSep}`} />
          <Cpu className="w-3 h-3 text-[#B8502A]" />
          <span className="font-sans font-semibold text-[10px]">
            {QUALITY_SPECS[renderQuality].shortLabel}
          </span>
        </button>

        {openPopover === 'quality' && (
          <div
            className={`rounded-md p-3 w-[238px] space-y-2.5 text-xs shadow-lg ${dockClass}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] font-semibold flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#B8502A]" />
                Kvaliteta 3D rendera
              </span>
              <button
                type="button"
                onClick={() => setOpenPopover('none')}
                className={`p-0.5 rounded cursor-pointer ${mutedText}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className={`text-[10px] font-mono truncate ${mutedText}`} title={gpuLabel}>
              GPU: {gpuLabel}
            </div>
            <div className="space-y-1">
              {(['eco', 'standard', 'ultra'] as RenderQualityTier[]).map((tier) => {
                const spec = QUALITY_SPECS[tier];
                const active = renderQuality === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setRenderQuality(tier)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-[4px] border transition cursor-pointer ${
                      active
                        ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                        : isDarkStage
                          ? 'bg-white/5 border-white/10 hover:bg-white/10 text-white'
                          : 'bg-[#F6F5F1]/80 border-[#141413]/12 hover:border-[#B8502A] text-[#141413]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>{spec.label}</span>
                      {active && <span className="text-[9.5px] font-mono text-[#D9825B]">AKTIVNO</span>}
                    </div>
                    <div
                      className={`text-[9.5px] font-mono mt-0.5 ${
                        active ? 'text-white/70' : mutedText
                      }`}
                    >
                      {spec.desc}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-current/10 space-y-1.5">
              <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer select-none">
                <span>GTAO Kontaktni AO (3D dubina)</span>
                <input
                  type="checkbox"
                  checked={Boolean(inspection.enableGtao) || renderQuality === 'ultra'}
                  disabled={renderQuality === 'eco'}
                  onChange={(e) => onUpdateInspection({ enableGtao: e.target.checked })}
                  className="accent-[#B8502A]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer select-none">
                <span>3D Ljudske siluete (Mjerilo)</span>
                <input
                  type="checkbox"
                  checked={Boolean(inspection.showScaleFigures)}
                  onChange={(e) => onUpdateInspection({ showScaleFigures: e.target.checked })}
                  className="accent-[#B8502A]"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* MOBILE & TABLET VIRTUAL ANALOG TOUCH JOYSTICK FOR 3D WALK-THROUGH */}
      {inspection.walkthroughActive && (
        <div
          className="absolute bottom-[200px] sm:bottom-[180px] right-4 sm:right-6 z-20 flex flex-col items-center gap-1 select-none"
          title="Analogni joystick za hodanje kroz 3D interijer (mobitel, tablet ili miš)"
        >
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              joyOriginRef.current = {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              };
              const maxR = rect.width * 0.38;
              const dx = e.clientX - joyOriginRef.current.x;
              const dy = e.clientY - joyOriginRef.current.y;
              const dist = Math.hypot(dx, dy);
              const clamped = Math.min(dist, maxR);
              const ang = Math.atan2(dy, dx);
              const nx = dist > 2 ? (Math.cos(ang) * clamped) / maxR : 0;
              const ny = dist > 2 ? (Math.sin(ang) * clamped) / maxR : 0;
              fpStateRef.current.joyX = nx;
              fpStateRef.current.joyY = ny;
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
              }
              requestRender(4);
            }}
            onPointerMove={(e) => {
              if (!joyOriginRef.current) return;
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const maxR = rect.width * 0.38;
              const dx = e.clientX - joyOriginRef.current.x;
              const dy = e.clientY - joyOriginRef.current.y;
              const dist = Math.hypot(dx, dy);
              const clamped = Math.min(dist, maxR);
              const ang = Math.atan2(dy, dx);
              const nx = dist > 2 ? (Math.cos(ang) * clamped) / maxR : 0;
              const ny = dist > 2 ? (Math.sin(ang) * clamped) / maxR : 0;
              fpStateRef.current.joyX = nx;
              fpStateRef.current.joyY = ny;
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
              }
              requestRender(4);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              joyOriginRef.current = null;
              fpStateRef.current.joyX = 0;
              fpStateRef.current.joyY = 0;
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = 'translate(0px, 0px)';
              }
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // ignore
              }
            }}
            onPointerCancel={() => {
              joyOriginRef.current = null;
              fpStateRef.current.joyX = 0;
              fpStateRef.current.joyY = 0;
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = 'translate(0px, 0px)';
              }
            }}
            className="w-24 h-24 rounded-full bg-[#0E1014]/82 border-2 border-white/25 shadow-2xl flex items-center justify-center relative touch-none cursor-grab active:cursor-grabbing"
          >
            <span className="absolute top-1.5 text-[9px] font-mono text-white/45 pointer-events-none">▲</span>
            <span className="absolute bottom-1.5 text-[9px] font-mono text-white/45 pointer-events-none">▼</span>
            <span className="absolute left-2 text-[9px] font-mono text-white/45 pointer-events-none">◀</span>
            <span className="absolute right-2 text-[9px] font-mono text-white/45 pointer-events-none">▶</span>
            <div
              ref={joyKnobRef}
              className="w-10 h-10 rounded-full bg-[#B8502A] border-2 border-white/90 shadow-lg pointer-events-none"
            />
          </div>
          <span className="px-2 py-0.5 rounded bg-[#0E1014]/85 text-[9.5px] font-mono text-white/80">
            HODAJ
          </span>
        </div>
      )}

      {/* INTERACTIVE 3D DOLLHOUSE FLOOR / ROOF CUT SELECTOR (Right Edge Architectural Maketa) */}
      {!inspection.walkthroughActive && visiblePhase >= 4 && (
        <div
          className={`absolute right-3.5 top-1/2 -translate-y-1/2 z-10 flex flex-col items-stretch gap-1 p-1 rounded-md ${dockClass}`}
          title="Interaktivni 3D rez krova i etaža (Dollhouse maketa)"
        >
          <div
            className={`px-1.5 pt-0.5 pb-1 text-[9px] font-mono uppercase tracking-[0.08em] text-center border-b border-current/10 flex items-center justify-center gap-1 ${mutedText}`}
          >
            <Layers className="w-2.5 h-2.5 text-[#B8502A]" />
            <span>Maketa</span>
          </div>
          <button
            type="button"
            onClick={() => handleSelectDollhouse('all')}
            className={`px-2 py-1 rounded-[3px] text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
              dollhouseCut === 'all'
                ? isDarkStage
                  ? 'bg-white text-[#141413] font-semibold'
                  : 'bg-[#141413] text-[#F6F5F1] font-semibold'
                : isDarkStage
                  ? 'text-white/80 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
            title="Prikaži cijelu zgradu s krovom"
          >
            <Home className="w-3 h-3" />
            <span>Sve</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectDollhouse('no_roof')}
            className={`px-2 py-1 rounded-[3px] text-[10.5px] font-medium transition cursor-pointer whitespace-nowrap ${
              dollhouseCut === 'no_roof'
                ? 'bg-[#B8502A] text-white font-semibold'
                : isDarkStage
                  ? 'text-white/80 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
            title="Skini krov i gornju stropnu ploču — pogled odozgo u namješteni zadnji kat"
          >
            Bez krova
          </button>
          <div className="h-px bg-current/10 my-0.5" />
          {Array.from({ length: config.floors }, (_, i) => config.floors - 1 - i).map((fIdx) => {
            const active = dollhouseCut === fIdx;
            const lbl = fIdx === 0 ? 'Prizemlje' : `${fIdx}. kat`;
            return (
              <button
                key={fIdx}
                type="button"
                onClick={() => handleSelectDollhouse(fIdx)}
                className={`px-2 py-1 rounded-[3px] text-[10.5px] font-mono transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#B8502A] text-white font-semibold'
                    : isDarkStage
                      ? 'text-white/80 hover:bg-white/10'
                      : 'text-[#141413] hover:bg-[#141413]/8'
                }`}
                title={`Otvori ${lbl} odozgo (Dollhouse rez)`}
              >
                {lbl}
              </button>
            );
          })}
          {onOpenLayerExplorer && (
            <>
              <div className="h-px bg-current/10 my-0.5" />
              <button
                type="button"
                onClick={() => onOpenLayerExplorer('wall')}
                className={`px-2 py-1 rounded-[3px] text-[10px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
                  isDarkStage
                    ? 'bg-[#B8502A]/25 text-white hover:bg-[#B8502A]/45'
                    : 'bg-[#B8502A]/10 text-[#B8502A] hover:bg-[#B8502A] hover:text-white'
                }`}
                title="Otvori interaktivni 3D presjek zida i krova s klikom na slojeve (tipka K)"
              >
                <Layers className="w-3 h-3" />
                <span>Slojevi 3D</span>
              </button>
            </>
          )}
          {onOpenInteriorConfigurator && (
            <button
              type="button"
              onClick={onOpenInteriorConfigurator}
              className={`px-2 py-1 rounded-[3px] text-[10px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
                isDarkStage
                  ? 'bg-white/12 text-white hover:bg-[#B8502A]'
                  : 'bg-[#141413]/8 text-[#141413] hover:bg-[#141413] hover:text-white'
              }`}
              title="Konfigurator interijera po sobama (stil, kuhinja, kupaonica, stubište i troškovnik)"
            >
              <Sofa className="w-3 h-3" />
              <span>Interijer</span>
            </button>
          )}
        </div>
      )}

      {/* BOTTOM-CENTER SPATIAL FLOATING STACK */}
      {/* COMPACT FLOATING VIEW & ATMOSPHERE DOCK (Tucked cleanly above Porsche Bottom Bar!) */}
      <div className="absolute bottom-3 md:bottom-[78px] left-1/2 -translate-x-1/2 md:left-5 md:translate-x-0 z-10 flex flex-col items-center md:items-start gap-2 max-w-[94%]">
        {/* INTERACTIVE 3D RULER MEASUREMENT HUD */}
        {!inspection.walkthroughActive && rulerActive && (
          <div className={`rounded-md px-4 py-2.5 w-[min(94vw,520px)] flex flex-wrap items-center justify-between gap-2 text-xs ${dockClass}`}>
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#B8502A] shrink-0" />
              {rulerPoints.length === 0 ? (
                <span>
                  <strong>3D Ravnalo:</strong> Klikni 1. točku na kući, bazenu ili terenu
                </span>
              ) : rulerPoints.length === 1 ? (
                <span>
                  <strong>Točka A postavljena</strong> — klikni 2. točku za izračun udaljenosti
                </span>
              ) : (() => {
                const [ax, ay, az] = rulerPoints[0];
                const [bx, by, bz] = rulerPoints[1];
                const dist3d = Math.hypot(bx - ax, by - ay, bz - az);
                const distHoriz = Math.hypot(bx - ax, bz - az);
                const distVert = Math.abs(by - ay);
                return (
                  <div className="flex flex-wrap items-center gap-3 font-mono">
                    <span className="text-sm font-semibold text-[#B8502A]">
                      {dist3d.toFixed(2)} m
                    </span>
                    <span className={`text-[11px] ${mutedText}`}>
                      Horiz: <strong className={isDarkStage ? 'text-white' : 'text-[#141413]'}>{distHoriz.toFixed(2)} m</strong>
                    </span>
                    <span className={`text-[11px] ${mutedText}`}>
                      Visina ΔY: <strong className="text-[#0284c7]">{distVert.toFixed(2)} m</strong>
                    </span>
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center gap-1.5">
              {rulerPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRulerPoints([])}
                  className="px-2 py-0.5 rounded-[3px] border border-current/20 text-[10.5px] cursor-pointer hover:bg-current/10"
                >
                  Očisti
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRulerActive(false);
                  setRulerPoints([]);
                }}
                className="p-1 rounded-[3px] cursor-pointer hover:bg-current/10"
                title="Zatvori 3D ravnalo (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* FIRST-PERSON WALK-THROUGH HUD (Rooms, Floors & Live Sun-Hour Sweep) */}
        {inspection.walkthroughActive && (
          <div className={`rounded-md px-4 py-3 w-[min(94vw,590px)] space-y-2.5 text-xs ${dockClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Footprints className="w-3.5 h-3.5 text-[#B8502A]" />
                <span className="font-semibold">3D Šetnja interijerom</span>
                <span className={`text-[10.5px] hidden sm:inline ${mutedText}`}>
                  WASD / strelice: hodanje · Povuci mišem: pogled
                </span>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[10.5px] font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={inspection.showFurniture !== false}
                    onChange={(e) => onUpdateInspection({ showFurniture: e.target.checked })}
                    className="accent-[#B8502A]"
                  />
                  <span>Namještaj</span>
                </label>
                <label className="flex items-center gap-1.5 text-[10.5px] font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(inspection.showScaleFigures)}
                    onChange={(e) => onUpdateInspection({ showScaleFigures: e.target.checked })}
                    className="accent-[#B8502A]"
                  />
                  <span>Ljudi</span>
                </label>
                <button
                  onClick={() => onUpdateInspection({ walkthroughActive: false })}
                  className={`flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-medium cursor-pointer transition ${
                    isDarkStage ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-[#141413]/8 hover:bg-[#141413]/15 text-[#141413]'
                  }`}
                >
                  <X className="w-3 h-3" /> Izađi
                </button>
              </div>
            </div>

            {/* Floor Selector + Instant Room Teleports */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/10 text-[11px]">
              <div className="flex items-center gap-1">
                {Array.from({ length: config.floors }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setWalkFloor(i);
                      teleportWalkRoom('living', i);
                    }}
                    className={`px-2 py-1 rounded-[3px] font-medium cursor-pointer transition ${
                      walkFloor === i
                        ? isDarkStage
                          ? 'bg-white text-[#141413] font-semibold'
                          : 'bg-[#141413] text-white font-semibold'
                        : isDarkStage
                          ? 'text-white/75 hover:bg-white/10'
                          : 'text-[#53524D] hover:bg-[#141413]/8'
                    }`}
                  >
                    {i === 0 ? 'Prizemlje' : `Kat ${i}`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    ['living', 'Dnevni (Jug)'],
                    ['kitchen', 'Kuhinja (Sjever)'],
                    ['east_room', 'Soba (Istok)'],
                    ['terrace', 'Terasa'],
                  ] as const
                ).map(([rm, lbl]) => (
                  <button
                    key={rm}
                    onClick={() => teleportWalkRoom(rm)}
                    className={`px-2 py-1 rounded-[3px] border cursor-pointer transition ${
                      isDarkStage
                        ? 'border-white/20 text-white/85 hover:bg-white/15'
                        : 'border-[#141413]/15 text-[#141413] hover:bg-[#141413]/8'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Interior Style / Kitchen / Staircase Quick Switcher inside Walk-Through */}
            {(() => {
              const curInt = getDefaultInteriorConfig(config);
              const patchInt = (patch: Partial<typeof curInt>, syncWall?: InteriorStyleId) => {
                onUpdateConfig({
                  interiorDesign: { ...curInt, ...patch },
                  ...(syncWall ? { interiorWallColorHex: INTERIOR_STYLES[syncWall].wallHex } : {}),
                });
              };
              return (
                <div className="pt-2 border-t border-current/10 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        ['mediterranean_minimal', 'Mediteran'],
                        ['japandi', 'Japandi'],
                        ['luxury_stone_walnut', 'Kamen & Orah'],
                      ] as const
                    ).map(([stId, lbl]) => {
                      const active = curInt.style === stId;
                      return (
                        <button
                          key={stId}
                          type="button"
                          onClick={() => patchInt({ style: stId }, stId)}
                          className={`px-2 py-0.5 rounded-[3px] font-medium cursor-pointer transition ${
                            active
                              ? 'bg-[#B8502A] text-white'
                              : isDarkStage
                                ? 'bg-white/10 text-white/80 hover:bg-white/20'
                                : 'bg-[#141413]/8 text-[#141413] hover:bg-[#141413]/15'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        patchInt({
                          kitchenLayout: curInt.kitchenLayout === 'island' ? 'l_shape' : 'island',
                        })
                      }
                      className={`px-2 py-0.5 rounded-[3px] border cursor-pointer transition ${
                        isDarkStage
                          ? 'border-white/20 text-white/85 hover:bg-white/15'
                          : 'border-[#141413]/15 text-[#141413] hover:bg-[#141413]/8'
                      }`}
                      title="Prebaci tip kuhinje: Otok vs. L-kuhinja"
                    >
                      Kuhinja: {curInt.kitchenLayout === 'island' ? 'Otok' : 'L-oblik'}
                    </button>
                    {config.floors >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          patchInt({
                            staircaseStyle:
                              curInt.staircaseStyle === 'floating_oak_glass'
                                ? 'concrete_stone'
                                : 'floating_oak_glass',
                          })
                        }
                        className={`px-2 py-0.5 rounded-[3px] border cursor-pointer transition ${
                          isDarkStage
                            ? 'border-white/20 text-white/85 hover:bg-white/15'
                            : 'border-[#141413]/15 text-[#141413] hover:bg-[#141413]/8'
                        }`}
                        title="Prebaci stubište: Lebdeće drvo + staklo vs. AB + kamen"
                      >
                        Stubište: {curInt.staircaseStyle === 'floating_oak_glass' ? 'Lebdeće' : 'AB+Kamen'}
                      </button>
                    )}
                  </div>
                  {onOpenInteriorConfigurator && (
                    <button
                      type="button"
                      onClick={onOpenInteriorConfigurator}
                      className="px-2.5 py-0.5 rounded-[3px] bg-[#B8502A] hover:bg-[#9E4120] text-white font-semibold flex items-center gap-1 cursor-pointer transition"
                    >
                      <Sofa className="w-3 h-3" />
                      <span>Troškovnik interijera</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Inline Sun-Hour Simulator inside Walk-Through */}
            <div className="pt-2 border-t border-current/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setSunCyclePlaying((v) => !v)}
                    className={`p-1 rounded-full cursor-pointer transition ${
                      sunCyclePlaying
                        ? 'bg-[#B8502A] text-white'
                        : isDarkStage
                          ? 'bg-white/15 text-white'
                          : 'bg-[#141413] text-white'
                    }`}
                    title="Animiraj sunce kroz dan (06:00 → 20:30)"
                  >
                    {sunCyclePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <span className="font-mono font-semibold text-xs">
                    {formatSolarHour(inspection.sunHour)}
                  </span>
                  <span className={`font-mono text-[10.5px] ${mutedText}`}>
                    ({solar.elevationDeg}° {solar.compassLabel})
                  </span>
                </div>

                <div className="flex items-center gap-1 text-[10.5px]">
                  {seasonOptions.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => onUpdateInspection({ sunSeason: s.id })}
                      className={`px-2 py-0.5 rounded-[3px] cursor-pointer transition ${
                        inspection.sunSeason === s.id
                          ? 'bg-[#B8502A] text-white font-semibold'
                          : mutedText
                      }`}
                    >
                      {s.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="range"
                min={6.0}
                max={20.5}
                step={0.1}
                value={inspection.sunHour}
                onChange={(e) => {
                  setSunCyclePlaying(false);
                  onUpdateInspection({ sunHour: Number(e.target.value) });
                }}
                className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
              />
              <div className={`text-[10.5px] ${mutedText}`}>{solar.sunlitRoomsNote}</div>
            </div>
          </div>
        )}

        {/* STEP-BY-STEP CONSTRUCTION PROGRESS BAR (Visible in guided modes when no popover covers dock) */}
        {!inspection.walkthroughActive &&
          openPopover === 'none' &&
          !splitState &&
          constructionMode !== 'sandbox' && (() => {
            const meta = getStepBuildMeta(visiblePhase, config, bom);
            return (
              <div
                className={`rounded-[10px] px-3.5 py-2 w-[min(94vw,620px)] space-y-1.5 text-xs ${dockClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#D4522E] text-white font-mono text-[10px] font-bold tracking-[0.06em] shrink-0">
                      <Hammer className="w-2.5 h-2.5" />
                      <span>
                        {meta.code}/F8
                      </span>
                    </span>
                    <div className="min-w-0 truncate">
                      <span className="font-display font-semibold text-[12px]">
                        {meta.shortTitle}
                      </span>
                      <span className={`hidden sm:inline text-[11px] ml-2 ${mutedText}`}>
                        · {meta.materialHint}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={visiblePhase <= 0}
                      onClick={() => onScrubTimelapsePhase(Math.max(0, visiblePhase - 1))}
                      className={`p-1 rounded-[4px] border border-current/15 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition ${
                        isDarkStage ? 'hover:bg-white/10' : 'hover:bg-[#141413]/8'
                      }`}
                      title="Prethodni korak gradnje"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>

                    {visiblePhase < 8 ? (
                      <button
                        type="button"
                        disabled={!canAdvancePhase}
                        onClick={() => onScrubTimelapsePhase(Math.min(8, visiblePhase + 1))}
                        className={`px-2.5 py-1 rounded-[4px] text-[11px] font-display font-semibold flex items-center gap-1 transition ${
                          canAdvancePhase
                            ? 'bg-[#D4522E] hover:bg-[#B8421E] text-white cursor-pointer'
                            : 'bg-[#B42318]/20 text-[#F87171] border border-[#B42318]/40 cursor-not-allowed'
                        }`}
                        title={
                          canAdvancePhase
                            ? `Izgradi sljedeći korak: F${visiblePhase + 1}`
                            : 'Strogi EC mod: riješi crvenu grešku prije idućeg koraka'
                        }
                      >
                        {canAdvancePhase ? (
                          <>
                            <span>Izgradi F{visiblePhase + 1}</span>
                            <ArrowRight className="w-3 h-3" />
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Blokirano</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="px-2 py-1 rounded-[4px] bg-[#1B6B40]/20 text-emerald-400 text-[10.5px] font-mono font-semibold flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>Gotovo</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoCameraFocus;
                        setAutoCameraFocus(next);
                        if (next && cameraRef.current && controlsRef.current) {
                          const pose = getPhaseCameraPose(visiblePhase, config);
                          cameraAnimRef.current = {
                            startMs: performance.now(),
                            durationMs: 720,
                            fromPos: cameraRef.current.position.clone(),
                            toPos: new THREE.Vector3(...pose.pos),
                            fromTarget: controlsRef.current.target.clone(),
                            toTarget: new THREE.Vector3(...pose.target),
                          };
                          requestRender(6);
                        }
                      }}
                      className={`px-2 py-1 rounded-[4px] border text-[10px] font-mono flex items-center gap-1 cursor-pointer transition ${
                        autoCameraFocus
                          ? 'border-[#D4522E]/60 bg-[#D4522E]/18 text-[#D4522E] font-semibold'
                          : isDarkStage
                            ? 'border-current/15 text-white/65 hover:text-white hover:bg-white/10'
                            : 'border-current/15 text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8'
                      }`}
                      title={`Pametni auto-fokus kamere po fazama (${autoCameraFocus ? 'UKLJUČENO' : 'ISKLJUČENO'}) · Trenutni kadar: ${getPhaseCameraPose(visiblePhase, config).label}`}
                    >
                      <Camera className="w-3 h-3" />
                      <span className="hidden md:inline">Auto-kut</span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleTimelapse}
                      className={`p-1 rounded-[4px] border border-current/15 cursor-pointer transition ${
                        timelapsePlaying
                          ? 'bg-[#D4522E] text-white border-[#D4522E]'
                          : isDarkStage
                            ? 'hover:bg-white/10'
                            : 'hover:bg-[#141413]/8'
                      }`}
                      title={timelapsePlaying ? 'Pauziraj auto-gradnju' : 'Automatski izgradi F0 → F8'}
                    >
                      {timelapsePlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {onChangeConstructionMode && (
                      <button
                        type="button"
                        onClick={() => onChangeConstructionMode('sandbox')}
                        className={`px-2 py-1 rounded-[4px] border border-current/15 text-[10.5px] font-mono cursor-pointer transition ${
                          isDarkStage
                            ? 'text-white/75 hover:text-white hover:bg-white/10'
                            : 'text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8'
                        }`}
                        title="Prikaži cijeli dovršeni objekt (F8) bez sakrivanja faza"
                      >
                        Sve
                      </button>
                    )}
                  </div>
                </div>

                {/* Clickable 9-step F0..F8 Construction Progress Segments */}
                <div className="grid grid-cols-9 gap-1">
                  {PHASES.map((p) => {
                    const locked =
                      constructionMode === 'guided_strict' && p.id > firstBlockingErrorPhase;
                    const active = p.id === visiblePhase;
                    const done = p.id < visiblePhase;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={locked}
                        onClick={() => onScrubTimelapsePhase(p.id)}
                        title={`${p.code}: ${p.title}${locked ? ' (zaključano)' : ''}`}
                        className={`group flex flex-col items-center gap-0.5 py-0.5 ${
                          locked ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <div
                          className={`w-full h-1.5 rounded-full transition-all ${
                            active
                              ? 'bg-[#D4522E]'
                              : done
                                ? 'bg-emerald-500/85'
                                : isDarkStage
                                  ? 'bg-white/18 group-hover:bg-white/40'
                                  : 'bg-[#141413]/15 group-hover:bg-[#141413]/35'
                          }`}
                        />
                        <span
                          className={`font-mono text-[9px] leading-none ${
                            active
                              ? 'text-[#D4522E] font-bold'
                              : done
                                ? isDarkStage
                                  ? 'text-white/75'
                                  : 'text-[#141413]/75'
                                : mutedText
                          }`}
                        >
                          {p.code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

        {/* TIME-LAPSE CONSTRUCTION PLAYER TRAY */}
        {!inspection.walkthroughActive && openPopover === 'timelapse' && (
          <div className={`rounded-md px-4 py-3 w-[min(92vw,520px)] space-y-2.5 text-xs ${dockClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={onToggleTimelapse}
                  className={`p-1.5 rounded-full cursor-pointer transition shrink-0 ${
                    isDarkStage ? 'bg-white text-[#141413]' : 'bg-[#141413] text-white'
                  }`}
                  title={timelapsePlaying ? 'Pauziraj' : 'Pokreni time-lapse'}
                >
                  {timelapsePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  onClick={onRestartTimelapse}
                  className={`p-1.5 rounded-full cursor-pointer transition shrink-0 ${
                    isDarkStage ? 'hover:bg-white/15 text-white/80' : 'hover:bg-[#141413]/8 text-[#53524D]'
                  }`}
                  title="Ponovi od iskopa (F0)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <div className="truncate">
                  <span className="font-mono text-[10.5px] text-[#B8502A] font-semibold mr-1.5">
                    F0{visiblePhase}/08
                  </span>
                  <span className="font-medium">{PHASES[visiblePhase]?.title}</span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 font-mono text-[10.5px]">
                {[0.7, 1, 2].map((sp) => (
                  <button
                    key={sp}
                    onClick={() => onChangeTimelapseSpeed(sp)}
                    className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer transition ${
                      timelapseSpeed === sp
                        ? isDarkStage
                          ? 'bg-white text-[#141413] font-semibold'
                          : 'bg-[#141413] text-white font-semibold'
                        : mutedText
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-9 gap-1">
              {PHASES.map((p) => {
                const done = p.id <= visiblePhase;
                const active = p.id === visiblePhase;
                return (
                  <button
                    key={p.id}
                    onClick={() => onScrubTimelapsePhase(p.id)}
                    title={`Faza ${p.id}: ${p.shortTitle}`}
                    className="group py-1 cursor-pointer"
                  >
                    <div
                      className={`h-1.5 rounded-full transition-all ${
                        active
                          ? 'bg-[#B8502A]'
                          : done
                            ? isDarkStage
                              ? 'bg-white/80'
                              : 'bg-[#141413]'
                            : isDarkStage
                              ? 'bg-white/20 group-hover:bg-white/40'
                              : 'bg-[#141413]/15 group-hover:bg-[#141413]/35'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SEA-VIEW BY FLOOR & OSM NEIGHBOR SHADOW ANALYSIS POPOVER */}
        {!inspection.walkthroughActive && openPopover === 'neighbors' && config.siteLocation && (
          <div className={`rounded-md px-4 py-3.5 w-[min(94vw,470px)] space-y-3 text-xs ${dockClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-3.5 h-3.5 text-[#B8502A] shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    Susjedne zgrade ({config.siteLocation.neighborBuildings?.length ?? 0}) &amp; Pogled na more
                  </div>
                  <div className={`text-[10px] font-mono ${mutedText}`}>
                    {config.siteLocation.neighborSource === 'osm-overpass'
                      ? 'OpenStreetMap 3D uživo'
                      : 'Kontekst naselja ZD'}{' '}
                    · More {config.siteLocation.distanceToSeaKm} km{' '}
                    {getCompassDirectionHr(config.siteLocation.seaBearingDeg)}
                  </div>
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-[10.5px] font-medium cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={config.siteLocation.showNeighborsIn3D !== false}
                  onChange={(e) =>
                    onUpdateConfig({
                      siteLocation: {
                        ...config.siteLocation!,
                        showNeighborsIn3D: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#B8502A]"
                />
                3D makete
              </label>
            </div>

            {/* 3D Terrain Surface Texture Switcher: Real Satellite Orthophoto vs Light Map vs Architectural Grass */}
            <div className="pt-2 border-t border-current/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-[10px] font-mono uppercase tracking-[0.07em] ${mutedText}`}>
                  3D Podloga terena
                </span>
                <div className="flex items-center gap-1 text-[10.5px]">
                  {(
                    [
                      ['orthophoto', 'Ortofoto 3D'],
                      ['map', 'Karta ulica'],
                      ['grass', 'Trava'],
                    ] as const
                  ).map(([tMode, tLbl]) => {
                    const active = (config.siteLocation?.terrainTextureMode ?? 'orthophoto') === tMode;
                    return (
                      <button
                        key={tMode}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            siteLocation: {
                              ...config.siteLocation!,
                              terrainTextureMode: tMode,
                            },
                          })
                        }
                        className={`px-2 py-0.5 rounded-[3px] cursor-pointer transition ${
                          active
                            ? 'bg-[#B8502A] text-white font-semibold'
                            : isDarkStage
                              ? 'text-white/75 hover:bg-white/10'
                              : 'text-[#53524D] hover:bg-[#141413]/8'
                        }`}
                      >
                        {tLbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(config.siteLocation.terrainTextureMode ?? 'orthophoto') !== 'grass' && (
                <div className="flex items-center gap-2 text-[10.5px]">
                  <span className={`shrink-0 ${mutedText}`}>Intenzitet snimke</span>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={config.siteLocation.orthophotoOpacity ?? 0.95}
                    onChange={(e) =>
                      onUpdateConfig({
                        siteLocation: {
                          ...config.siteLocation!,
                          orthophotoOpacity: Number(e.target.value),
                        },
                      })
                    }
                    className={`flex-1 accent-[#B8502A] cursor-pointer ${isDarkStage ? 'slider-dark' : ''}`}
                  />
                  <span className="font-mono font-semibold w-9 text-right">
                    {Math.round((config.siteLocation.orthophotoOpacity ?? 0.95) * 100)}%
                  </span>
                </div>
              )}
            </div>

            {/* Sea-View Visibility By Floor with 1-Click First-Person Balcony Teleport */}
            <div className="space-y-1.5 pt-2 border-t border-current/10">
              <div className={`text-[10px] font-mono uppercase tracking-[0.07em] flex items-center justify-between ${mutedText}`}>
                <span className="flex items-center gap-1">
                  <Waves className="w-3 h-3 text-[#0284c7]" />
                  Pogled na more po etažama (±30° koridor)
                </span>
                <span>Klik za pogled s balkona</span>
              </div>
              <div className="space-y-1.5 max-h-[155px] overflow-y-auto pr-1">
                {seaViewAnalysis.map((fl) => (
                  <div
                    key={fl.floorIndex}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="w-22 font-medium truncate">{fl.floorLabel}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-current/12 overflow-hidden">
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
                        <span className="w-9 text-right font-mono font-semibold">
                          {fl.openSeaViewPct}%
                        </span>
                      </div>
                      <div className={`text-[9.5px] truncate mt-0.5 ${mutedText}`}>
                        {fl.summaryNote}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => teleportSeaViewFloor(fl.floorIndex, fl.isRoofTerrace)}
                      className={`px-2 py-1 rounded-[3px] text-[10px] font-medium shrink-0 cursor-pointer transition ${
                        isDarkStage
                          ? 'bg-white/15 hover:bg-white/25 text-white'
                          : 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
                      }`}
                      title={`Stani na ${fl.floorLabel} i provjeri stvarni pogled prema moru`}
                    >
                      Pogledaj
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Hourly Neighbor Shadow Timeline on Terrace & Pool */}
            {neighborShadows && (
              <div className="space-y-1.5 pt-2 border-t border-current/10">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.07em]">
                  <span className={mutedText}>
                    Sjene susjeda na terasu/bazen ({inspection.sunSeason === 'summer' ? 'Ljeto' : inspection.sunSeason === 'winter' ? 'Zima' : 'Proljeće'})
                  </span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['summer', 'Ljeto'],
                        ['winter', 'Zima'],
                      ] as const
                    ).map(([sid, slbl]) => (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => onUpdateInspection({ sunSeason: sid })}
                        className={`px-1.5 py-0.5 rounded-[3px] text-[9.5px] cursor-pointer ${
                          inspection.sunSeason === sid
                            ? 'bg-[#B8502A] text-white'
                            : mutedText
                        }`}
                      >
                        {slbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-1">
                  {neighborShadows.slots.map((slot) => {
                    const isNight = slot.sunElevationDeg <= 2.5;
                    const isCurrent = Math.round(inspection.sunHour) === slot.hour;
                    return (
                      <button
                        key={slot.hour}
                        type="button"
                        onClick={() => onUpdateInspection({ sunHour: slot.hour })}
                        title={
                          isNight
                            ? `${slot.label} — sumrak/noć`
                            : slot.shadedByNeighbor
                              ? `${slot.label} — SJENA: ${slot.blockerNote}`
                              : `${slot.label} — Čisto sunce (${slot.sunElevationDeg}°)`
                        }
                        className={`py-1 rounded-[3px] text-[9.5px] font-mono text-center cursor-pointer transition border ${
                          isCurrent
                            ? 'border-[#141413] font-bold ring-1 ring-[#B8502A]'
                            : 'border-transparent'
                        } ${
                          isNight
                            ? 'bg-current/10 opacity-45'
                            : slot.shadedByNeighbor
                              ? 'bg-[#B42318]/20 text-[#B42318] font-semibold'
                              : 'bg-[#1B6B40]/15 text-[#1B6B40]'
                        }`}
                      >
                        {slot.hour}h
                      </button>
                    );
                  })}
                </div>
                <div className={`text-[10px] ${mutedText}`}>{neighborShadows.summaryNote}</div>
              </div>
            )}
          </div>
        )}

        {/* CAMERA PRESETS + STUDIO RENDER & 3D .GLB POPOVER */}
        {!inspection.walkthroughActive && openPopover === 'camera' && (
          <div className={`rounded-md px-3 py-2 flex flex-col gap-2 text-xs ${dockClass}`}>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['iso', 'Izometrija'],
                  ['south', 'Južno pročelje'],
                  ['section', 'Bočni'],
                  ['top', 'Tlocrt'],
                  ['foundation', 'Temelji'],
                ] as const
              ).map(([key, lbl]) => (
                <button
                  key={key}
                  onClick={() => setCameraPreset(key)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                    isDarkStage
                      ? 'hover:bg-white/15 text-white/90'
                      : 'hover:bg-[#141413]/8 text-[#141413]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10 text-[11px]">
              <div className="flex items-center gap-1">
                <span className={`text-[10px] font-mono uppercase tracking-[0.07em] mr-1 ${mutedText}`}>
                  Svjetlo:
                </span>
                {(
                  [
                    [8.2, 'Jutro', false],
                    [13.5, 'Podne', false],
                    [18.8, 'Zlatni sat', false],
                    [21.5, 'Noć LED', true],
                  ] as const
                ).map(([hr, lbl, isNight]) => (
                  <button
                    key={lbl}
                    onClick={() =>
                      onUpdateInspection({
                        sunHour: isNight ? 20.5 : hr,
                        sunSeason: 'summer',
                        nightMode: isNight,
                      })
                    }
                    className={`px-2 py-0.5 rounded-[3px] cursor-pointer transition ${
                      Boolean(inspection.nightMode) === isNight && (isNight || Math.abs(inspection.sunHour - hr) < 0.6)
                        ? 'bg-[#B8502A] text-white font-semibold'
                        : isDarkStage
                          ? 'hover:bg-white/15 text-white/85'
                          : 'hover:bg-[#141413]/8 text-[#141413]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    const renderer = rendererRef.current;
                    const scene = sceneRef.current;
                    const camera = cameraRef.current;
                    if (!renderer || !scene || !camera) return;
                    const prev = renderer.getPixelRatio();
                    renderer.setPixelRatio(Math.min(3, Math.max(prev, 2)));
                    renderer.render(scene, camera);
                    const url = renderer.domElement.toDataURL('image/png');
                    renderer.setPixelRatio(prev);
                    renderer.render(scene, camera);
                    downloadDataUrlPng(url, config.projectName, 'studio-hd');
                  }}
                  className="px-2.5 py-1 rounded-[3px] bg-[#141413] text-white font-medium cursor-pointer hover:bg-[#2b2a28] transition"
                >
                  HD PNG Render
                </button>
                <button
                  onClick={() => {
                    if (handlesRef.current) {
                      void exportBuildingToGlb(handlesRef.current.buildingRig, config.projectName);
                    }
                  }}
                  className="px-2 py-1 rounded-[3px] border border-current/20 font-mono text-[10.5px] cursor-pointer hover:bg-current/10 transition"
                  title="Izvezi 3D mrežu (.GLB)"
                >
                  .GLB
                </button>
                <button
                  onClick={() => downloadIfc4File(config, structural, physics, bom)}
                  className="px-2 py-1 rounded-[3px] border border-[#1B6B40]/50 bg-[#1B6B40]/15 text-[#1B6B40] font-mono text-[10.5px] font-semibold cursor-pointer hover:bg-[#1B6B40] hover:text-white transition"
                  title="Izvezi puni BIM model (.IFC 4) za ArchiCAD, Revit i Allplan"
                >
                  .IFC
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ASTRONOMICAL HOURLY SUN, SEASON, TERRAIN & ENVIRONMENT POPOVER */}
        {!inspection.walkthroughActive && openPopover === 'sun' && (
          <div className={`rounded-md px-4 py-3.5 w-[min(92vw,420px)] space-y-3 text-xs ${dockClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSunCyclePlaying((v) => !v)}
                  className={`p-1.5 rounded-full cursor-pointer transition ${
                    sunCyclePlaying
                      ? 'bg-[#B8502A] text-white'
                      : isDarkStage
                        ? 'bg-white text-[#141413]'
                        : 'bg-[#141413] text-white'
                  }`}
                  title="Animiraj sunce kroz dan"
                >
                  {sunCyclePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <div>
                  <div className="font-mono font-semibold text-sm leading-none">
                    {formatSolarHour(inspection.sunHour)}
                  </div>
                  <div className={`text-[10px] font-mono mt-0.5 ${mutedText}`}>
                    Visina {solar.elevationDeg}° · Azimut {solar.azimuthCompassDeg}° ({solar.compassLabel})
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 text-[10.5px]">
                {seasonOptions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onUpdateInspection({ sunSeason: s.id })}
                    className={`px-2 py-1 rounded-[3px] cursor-pointer transition ${
                      inspection.sunSeason === s.id
                        ? 'bg-[#B8502A] text-white font-semibold'
                        : isDarkStage
                          ? 'text-white/70 hover:bg-white/10'
                          : 'text-[#53524D] hover:bg-[#141413]/8'
                    }`}
                  >
                    {s.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <input
                type="range"
                min={6.0}
                max={20.5}
                step={0.1}
                value={inspection.sunHour}
                onChange={(e) => {
                  setSunCyclePlaying(false);
                  onUpdateInspection({ sunHour: Number(e.target.value) });
                }}
                className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
              />
              <div className={`flex justify-between text-[9.5px] font-mono ${mutedText}`}>
                <span>06:00 Istok</span>
                <span>12:30 Jug</span>
                <span>20:30 Zapad</span>
              </div>
            </div>

            <div className={`text-[11px] leading-snug ${mutedText}`}>{solar.sunlitRoomsNote}</div>

            <div className="pt-2.5 border-t border-current/10 space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className={mutedText}>Prikaži 3D teren i geološki presjek</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={inspection.showTerrain}
                  data-checked={inspection.showTerrain}
                  onClick={() => onUpdateInspection({ showTerrain: !inspection.showTerrain })}
                  className={`arch-toggle cursor-pointer ${isDarkStage ? 'arch-toggle-dark' : ''}`}
                >
                  <span className="arch-toggle-thumb" />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className={mutedText}>Okoliš (prilazna cesta, ograda, drveće)</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={inspection.showEnvironment}
                  data-checked={inspection.showEnvironment}
                  onClick={() =>
                    onUpdateInspection({ showEnvironment: !inspection.showEnvironment })
                  }
                  className={`arch-toggle cursor-pointer ${isDarkStage ? 'arch-toggle-dark' : ''}`}
                >
                  <span className="arch-toggle-thumb" />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className={mutedText}>3D interijerni namještaj i stubište</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={inspection.showFurniture !== false}
                  data-checked={inspection.showFurniture !== false}
                  onClick={() =>
                    onUpdateInspection({ showFurniture: inspection.showFurniture === false })
                  }
                  className={`arch-toggle cursor-pointer ${isDarkStage ? 'arch-toggle-dark' : ''}`}
                >
                  <span className="arch-toggle-thumb" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CONTEXTUAL VIEW MODE TRAYS */}
        {!inspection.walkthroughActive && openPopover === 'none' && inspection.viewMode === 'section' && (
          <div className={`rounded-md px-4 py-2.5 w-[min(92vw,470px)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs ${dockClass}`}>
            <label className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={inspection.enableSectionY}
                    onChange={(e) => onUpdateInspection({ enableSectionY: e.target.checked })}
                    className="accent-[#141413]"
                  />
                  Horizontalni rez (Y)
                </span>
                <span className="font-mono">{Math.round(inspection.sectionYRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={inspection.sectionYRatio}
                disabled={!inspection.enableSectionY}
                onChange={(e) => onUpdateInspection({ sectionYRatio: Number(e.target.value) })}
                className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
              />
            </label>
            <label className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={inspection.enableSectionX}
                    onChange={(e) => onUpdateInspection({ enableSectionX: e.target.checked })}
                    className="accent-[#141413]"
                  />
                  Vertikalni presjek (X)
                </span>
                <span className="font-mono">{Math.round(inspection.sectionXRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={1}
                step={0.01}
                value={inspection.sectionXRatio}
                disabled={!inspection.enableSectionX}
                onChange={(e) => onUpdateInspection({ sectionXRatio: Number(e.target.value) })}
                className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
              />
            </label>
          </div>
        )}

        {!inspection.walkthroughActive && openPopover === 'none' && inspection.viewMode === 'thermal' && (
          <div className={`rounded-md px-4 py-2.5 w-[min(92vw,470px)] space-y-2 text-xs ${dockClass}`}>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium tracking-wide uppercase text-[10px] text-white/80">
                FLIR Ironbow — Toplinski gubici (W/m²K)
              </span>
              <span className="font-mono text-white/90">Razred {physics.energyClass}</span>
            </div>
            <div
              className="h-2 w-full rounded-sm"
              style={{
                background:
                  'linear-gradient(90deg, #140f5c 0%, #3d1a94 20%, #9e1c73 40%, #e04219 60%, #fca60d 80%, #fff5a6 100%)',
              }}
            />
            <div className="flex justify-between text-[10px] font-mono text-white/70">
              <span>0.10</span>
              <span>Zid {physics.uWall}</span>
              <span>Krov {physics.uRoof}</span>
              <span>Prozor {physics.uWindow}</span>
              <span>1.45+</span>
            </div>
          </div>
        )}

        {!inspection.walkthroughActive && openPopover === 'none' && inspection.viewMode === 'xray_rebar' && (() => {
          const xl: XrayLayerVisibility = {
            rebar: inspection.xrayLayers?.rebar ?? true,
            heating: inspection.xrayLayers?.heating ?? true,
            water: inspection.xrayLayers?.water ?? true,
            drainage: inspection.xrayLayers?.drainage ?? true,
            solar: inspection.xrayLayers?.solar ?? true,
          };
          const toggleLayer = (key: keyof XrayLayerVisibility) =>
            onUpdateInspection({
              xrayLayers: { ...xl, [key]: !xl[key] },
            });
          const setPreset = (next: XrayLayerVisibility) =>
            onUpdateInspection({ xrayLayers: next });

          const layerItems: {
            key: keyof XrayLayerVisibility;
            label: string;
            color: string;
            meta?: string;
          }[] = [
            {
              key: 'rebar',
              label: 'Armatura B500B',
              color: '#e07838',
            },
            {
              key: 'heating',
              label: 'Podno & DT',
              color: '#ef4444',
              meta: xrayMepMetrics ? `${xrayMepMetrics.totalPexMeters} m · ${xrayMepMetrics.heatPumpKw} kW` : undefined,
            },
            {
              key: 'water',
              label: 'Vodovod',
              color: '#0ea5e9',
              meta: xrayMepMetrics ? `${xrayMepMetrics.waterPipeMeters} m` : undefined,
            },
            {
              key: 'drainage',
              label: 'Odvodnja & Bio-jama',
              color: '#eab308',
              meta: xrayMepMetrics ? `Bio ${xrayMepMetrics.bioTankVolumeM3} m³` : undefined,
            },
            {
              key: 'solar',
              label: 'Solar → Baterija → EV',
              color: '#22c55e',
              meta: xrayMepMetrics
                ? `${xrayMepMetrics.solarKw} kWp · ${xrayMepMetrics.batteryKwh} kWh`
                : undefined,
            },
          ];

          return (
            <div className={`rounded-md px-3.5 py-2.5 w-[min(94vw,680px)] space-y-2 text-[11px] ${dockClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {layerItems.map((item) => {
                    const active = xl[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => toggleLayer(item.key)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border text-[10.5px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-white/14 border-white/25 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                        }`}
                        title={`Uključi / isključi 3D sloj: ${item.label}`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0 transition-opacity"
                          style={{
                            backgroundColor: item.color,
                            opacity: active ? 1 : 0.3,
                          }}
                        />
                        <span>{item.label}</span>
                        {item.meta && active && (
                          <span className="hidden sm:inline font-mono text-[9.5px] text-white/60">
                            ({item.meta})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Quick X-Ray Layer Presets */}
                <div className="flex items-center gap-1 text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() =>
                      setPreset({ rebar: true, heating: true, water: true, drainage: true, solar: true })
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer"
                  >
                    Sve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreset({ rebar: false, heating: true, water: true, drainage: true, solar: true })
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-emerald-300 cursor-pointer"
                    title="Sakrij armaturu i prikaži samo 3D instalacije"
                  >
                    Samo MEP
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreset({ rebar: true, heating: false, water: false, drainage: false, solar: false })
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-amber-300 cursor-pointer"
                    title="Prikaži samo armaturu B500B"
                  >
                    Samo B500B
                  </button>
                </div>
              </div>

              {xrayMepMetrics && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1.5 border-t border-white/10 text-[10px] font-mono text-white/65">
                  <span>
                    PEX-a: <strong className="text-white/90">~{xrayMepMetrics.totalPexMeters} m</strong> ({xrayMepMetrics.heatingLoopsCount} krugova)
                  </span>
                  <span>
                    Dizalica topline: <strong className="text-white/90">{xrayMepMetrics.heatPumpKw} kW</strong> + PTV 200L
                  </span>
                  <span>
                    Bio-jama: <strong className="text-white/90">{xrayMepMetrics.bioTankVolumeM3} m³</strong> (DN110/160)
                  </span>
                  <span>
                    Solar/Bat: <strong className="text-emerald-300">{xrayMepMetrics.solarKw} kWp / {xrayMepMetrics.batteryKwh} kWh</strong>
                    {xrayMepMetrics.hasEvWallbox ? ' + EV 11kW' : ''}
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        {/* 3D SUN-HOURS HEATMAP HUD OVERLAY (POOL & TERRACE SOLAR HOURS — JULY VS DECEMBER) */}
        {!inspection.walkthroughActive &&
          openPopover === 'none' &&
          inspection.viewMode !== 'xray_rebar' &&
          inspection.viewMode !== 'thermal' &&
          inspection.showSunHeatmap &&
          sunHeatmapReport && (
            <div className={`rounded-md px-3.5 py-2.5 w-[min(94vw,640px)] space-y-2 text-[11px] ${dockClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Sun-Hours Heatmap · Bazen &amp; Terasa ({sunHeatmapReport.seasonLabel})</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {(
                    [
                      { id: 'summer', label: 'Srpanj (Ljeto)' },
                      { id: 'winter', label: 'Prosinac (Zima)' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdateInspection({ sunSeason: s.id })}
                      className={`px-2 py-0.5 rounded transition cursor-pointer ${
                        inspection.sunSeason === s.id
                          ? 'bg-[#D4522E] text-white font-semibold'
                          : isDarkStage
                            ? 'bg-white/10 text-white/75 hover:bg-white/20'
                            : 'bg-[#141413]/8 text-[#53524D] hover:bg-[#141413]/15'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onUpdateInspection({ showSunHeatmap: false })}
                    className="ml-1 px-1.5 py-0.5 rounded opacity-65 hover:opacity-100 cursor-pointer"
                    title="Sakrij Sun-Hours Heatmap"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className="opacity-70 shrink-0">0h sjena</span>
                <div
                  className="h-2 flex-1 rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, #1e3a8a 0%, #06b6d4 28%, #eab308 55%, #f97316 80%, #ef4444 100%)',
                  }}
                />
                <span className="opacity-70 shrink-0">{sunHeatmapReport.maxPossibleHours}h sunce</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10.5px] font-mono pt-1 border-t border-current/10">
                <span>
                  Bazen: <strong className="text-amber-400">{sunHeatmapReport.poolAvgHours} h/dan</strong>
                </span>
                <span>
                  Terasa: <strong>{sunHeatmapReport.terraceAvgHours} h/dan</strong>
                </span>
                <span>
                  Osunčano ≥{inspection.sunSeason === 'winter' ? '3h' : '6h'}:{' '}
                  <strong className="text-emerald-400">{sunHeatmapReport.wellSunlitPct}%</strong>
                </span>
                <span>
                  Sjena susjeda: <strong>-{sunHeatmapReport.neighborShadowLossHours} h</strong>
                </span>
              </div>
            </div>
          )}

        {!inspection.walkthroughActive && openPopover === 'none' && inspection.viewMode === 'simulation' && (
          <div className={`rounded-md px-4 py-2.5 w-[min(92vw,520px)] space-y-2 text-xs ${dockClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {simModes.map((sm) => (
                  <button
                    key={sm.id}
                    onClick={() => onUpdateInspection({ simulation: sm.id })}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition ${
                      inspection.simulation === sm.id
                        ? isDarkStage
                          ? 'bg-white text-[#141413]'
                          : 'bg-[#141413] text-white'
                        : isDarkStage
                          ? 'text-white/75 hover:bg-white/10'
                          : 'text-[#53524D] hover:bg-[#141413]/8'
                    }`}
                  >
                    {sm.icon}
                    {sm.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className={mutedText}>Intenzitet</span>
                <input
                  type="range"
                  min={0.4}
                  max={1.6}
                  step={0.1}
                  value={inspection.simulationIntensity}
                  onChange={(e) => onUpdateInspection({ simulationIntensity: Number(e.target.value) })}
                  className={`w-20 ${isDarkStage ? 'slider-dark' : ''}`}
                />
                <span className="font-mono font-medium">
                  {Math.round(inspection.simulationIntensity * 100)}%
                </span>
              </div>
            </div>
            <div className={`flex items-center justify-between text-[11px] font-mono pt-1.5 border-t border-current/10 ${mutedText}`}>
              {inspection.simulation === 'seismic' && (
                <>
                  <span>
                    F_b = <strong>{structural.seismicBaseShearKn} kN</strong> / V_Rd ={' '}
                    <strong>{structural.seismicShearCapacityKn} kN</strong>
                  </span>
                  <span className="text-[#B8502A] font-medium">
                    Pomak {structural.estimatedInterStoreyDriftPct}% h
                  </span>
                </>
              )}
              {inspection.simulation === 'snow' && (
                <>
                  <span>
                    Snijeg s = <strong>{structural.snowLoadKnM2} kN/m²</strong>
                  </span>
                  <span>EC1-1-3 provjera krovišta</span>
                </>
              )}
              {inspection.simulation === 'wind' && (
                <>
                  <span>
                    Vršni tlak q_p = <strong>{structural.windPressureKnM2} kN/m²</strong>
                  </span>
                  <span>EC1-1-4 bura / stolarija</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* MAIN FLOATING SPATIAL DOCK */}
        <div
          className={`rounded-full p-1 flex items-center gap-0.5 max-w-full overflow-x-auto no-scrollbar ${dockClass}`}
        >
          {viewModes.map((vm) => {
            const active = !inspection.walkthroughActive && inspection.viewMode === vm.id;
            return (
              <button
                key={vm.id}
                onClick={() => {
                  setOpenPopover('none');
                  onUpdateInspection({
                    walkthroughActive: false,
                    viewMode: vm.id,
                    simulation:
                      vm.id === 'simulation' && inspection.simulation === 'none'
                        ? 'seismic'
                        : inspection.simulation,
                  });
                }}
                title={`${vm.label} (tipka ${vm.keyHint})`}
                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? isDarkStage
                      ? 'bg-white text-[#141413] font-semibold'
                      : 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] font-semibold'
                    : isDarkStage
                      ? 'text-white/75 hover:text-white hover:bg-white/10'
                      : 'text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/6'
                }`}
              >
                {vm.label}
              </button>
            );
          })}

          <div className={`w-px h-4 mx-0.5 sm:mx-1 shrink-0 ${hairlineSep}`} />

          {/* BLENDER GLB JOINERY TILT & TURN ANIMATION TOGGLE */}
          {joineryGlbReady && (
            <button
              onClick={() => {
                setJoineryAnimPlaying((prev) => {
                  const next = !prev;
                  if (!next && handlesRef.current) {
                    handlesRef.current.joineryMixers.forEach((m) => m.setTime(0));
                  }
                  return next;
                });
              }}
              title="Animiraj Blender GLB stolariju (zaokretno + otklopno otvaranje prozora i Feal vrata)"
              className={`px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                joineryAnimPlaying
                  ? 'bg-[#B8502A] text-white font-semibold'
                  : isDarkStage
                    ? 'text-white/80 hover:bg-white/10'
                    : 'text-[#141413] hover:bg-[#141413]/8'
              }`}
            >
              {joineryAnimPlaying ? <Pause className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
              <span>Stolarija</span>
            </button>
          )}

          {/* FIRST-PERSON WALK-THROUGH BUTTON */}
          <button
            onClick={() => {
              setOpenPopover('none');
              onUpdateInspection({
                walkthroughActive: !inspection.walkthroughActive,
                viewMode: 'realistic',
              });
            }}
            title="3D Šetnja interijerom (WASD + pogled kroz prozore, tipka W)"
            className={`px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
              inspection.walkthroughActive
                ? 'bg-[#B8502A] text-white font-semibold'
                : isDarkStage
                  ? 'text-white/80 hover:bg-white/10'
                  : 'text-[#141413] hover:bg-[#141413]/8'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Šetnja</span>
          </button>

          {/* 3D SUN-HOURS HEATMAP TOGGLE (POOL & TERRACE) */}
          <button
            type="button"
            onClick={() => {
              setOpenPopover('none');
              onUpdateInspection({
                showSunHeatmap: !inspection.showSunHeatmap,
                viewMode:
                  inspection.viewMode === 'xray_rebar' || inspection.viewMode === 'thermal'
                    ? 'realistic'
                    : inspection.viewMode,
              });
            }}
            title="Sun-Hours Heatmap na 3D bazenu i terasi (sati direktnog sunca u srpnju i prosincu)"
            className={`px-2 py-1.5 rounded-full text-[11px] sm:text-xs font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
              inspection.showSunHeatmap
                ? 'bg-amber-500 text-[#141413] font-semibold'
                : isDarkStage
                  ? 'text-white/80 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Sunce</span>
          </button>

          {/* PHOTO STUDIO 4K PATH-TRACING & BLENDER CYCLES BUTTON */}
          {onOpenPhotoStudio && (
            <button
              onClick={() => {
                setOpenPopover('none');
                onOpenPhotoStudio();
              }}
              title="Photo Studio 4K · Path-Tracing & Blender Cycles render za naslovnicu prospekta (tipka Q)"
              className={`px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                isDarkStage
                  ? 'bg-[#D4522E]/30 text-white hover:bg-[#D4522E] border border-[#D4522E]/55'
                  : 'bg-[#D4522E]/12 text-[#B8421E] hover:bg-[#D4522E] hover:text-white border border-[#D4522E]/35'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>4K</span>
            </button>
          )}

          {/* FIELD AR CAMERA MODE BUTTON (Mobile On-Site 1:1 + Upper Floor View) */}
          {onOpenFieldAr && (
            <button
              onClick={() => {
                setOpenPopover('none');
                onOpenFieldAr();
              }}
              title="Terenski AR mod (Kamera uživo na parceli u Zadru + pogled s 1. i 2. kata, tipka A)"
              className={`px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                isDarkStage
                  ? 'bg-[#B8502A]/25 text-white hover:bg-[#B8502A]/45 border border-[#D9825B]/40'
                  : 'bg-[#B8502A]/10 text-[#B8502A] hover:bg-[#B8502A] hover:text-white border border-[#B8502A]/25'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>AR</span>
            </button>
          )}

          <button
            onClick={() => {
              if (inspection.walkthroughActive) {
                onUpdateInspection({ walkthroughActive: false });
              }
              if (openPopover === 'timelapse' && !timelapsePlaying) {
                setOpenPopover('none');
              } else {
                setOpenPopover('timelapse');
                onToggleTimelapse();
              }
            }}
            title="Time-lapse animacija gradnje F0 → F8 (tipka T)"
            className={`p-1.5 rounded-full transition cursor-pointer shrink-0 ${
              timelapsePlaying || openPopover === 'timelapse'
                ? 'bg-[#B8502A] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            {timelapsePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={() => setOpenPopover((p) => (p === 'camera' ? 'none' : 'camera'))}
            title="Kutovi kamere"
            className={`p-1.5 rounded-full transition cursor-pointer shrink-0 ${
              openPopover === 'camera'
                ? isDarkStage
                  ? 'bg-white text-[#141413]'
                  : 'bg-[#141413] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => {
              if (!config.siteLocation) {
                onOpenSiteMap?.();
                return;
              }
              setOpenPopover((p) => (p === 'neighbors' ? 'none' : 'neighbors'));
            }}
            title={
              config.siteLocation
                ? 'Susjedne zgrade (OSM 3D), analiza pogleda na more i sjena'
                : 'Odaberi lokaciju na karti za učitavanje susjednih zgrada (OSM 3D)'
            }
            className={`px-2 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1 transition cursor-pointer shrink-0 ${
              openPopover === 'neighbors'
                ? 'bg-[#B8502A] text-white font-semibold'
                : config.siteLocation
                  ? isDarkStage
                    ? 'text-white/85 hover:bg-white/10'
                    : 'text-[#141413] hover:bg-[#141413]/8'
                  : isDarkStage
                    ? 'text-white/55 hover:bg-white/10'
                    : 'text-[#7A7972] hover:bg-[#141413]/8'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pogled</span>
          </button>

          <button
            onClick={() => {
              setSelectedTarget(null);
              setOpenPopover('none');
              setRulerActive((v) => {
                if (v) setRulerPoints([]);
                return !v;
              });
            }}
            title="Interaktivno 3D ravnalo — klikni 2 točke za mjerenje udaljenosti i visine"
            className={`p-1.5 rounded-full transition cursor-pointer shrink-0 ${
              rulerActive
                ? 'bg-[#B8502A] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
          </button>

          {/* 3D ARCHITECTURAL DIMENSION LINES & PARCEL SETBACKS (KOTE — 0 ms toggle!) */}
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            title="Prikaži 3D kote objekta (širina, duljina, vijenac, sljeme i razmak od međe)"
            className={`px-2 py-1 rounded-full text-[10.5px] font-mono font-semibold transition cursor-pointer shrink-0 ${
              showDimensions
                ? 'bg-[#E05A2B] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            Kote
          </button>

          {/* 3D TRANSFORM GIZMO (Drag & Rotate Building on Parcel with Live GUP Setback Check!) */}
          <button
            type="button"
            onClick={() => {
              setSelectedTarget(null);
              setRulerActive(false);
              setBuildingGizmoActive((v) => !v);
            }}
            title="3D Transform Gizmo — povlači i rotiraj kuću direktno po parceli uz live GUP provjeru međa"
            className={`px-2 py-1 rounded-full text-[10.5px] font-mono font-semibold transition cursor-pointer shrink-0 ${
              buildingGizmoActive
                ? 'bg-[#E05A2B] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            Gizmo
          </button>

          {/* INTERACTIVE 3D BEFORE / AFTER SPLIT-SCREEN COMPARE BUTTON */}
          <button
            onClick={() => {
              if (splitState) {
                setSplitState(null);
              } else {
                captureSplitCompare(
                  inspection.viewMode === 'thermal'
                    ? 'thermal'
                    : inspection.viewMode === 'xray_rebar'
                      ? 'xray_rebar'
                      : 'night',
                );
              }
            }}
            title="Interaktivni 3D Before/After klizač (Realistično vs. Termovizija / Armatura / Noć LED)"
            className={`px-2 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1 transition cursor-pointer shrink-0 ${
              splitState
                ? 'bg-[#B8502A] text-white font-semibold'
                : isDarkStage
                  ? 'text-white/80 hover:bg-white/10'
                  : 'text-[#141413] hover:bg-[#141413]/8'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Split</span>
          </button>

          <div className={`w-px h-4 mx-0.5 shrink-0 ${hairlineSep}`} />

          {/* 1-CLICK ATMOSPHERE SWITCHER: DAN / ZLATNI SAT / NOĆ LED */}
          <div
            className={`flex items-center rounded-full p-0.5 shrink-0 ${
              isDarkStage ? 'bg-white/10' : 'bg-[#141413]/6'
            }`}
          >
            <button
              onClick={() =>
                onUpdateInspection({
                  nightMode: false,
                  sunHour: 13.5,
                  sunSeason: 'summer',
                  viewMode: inspection.viewMode === 'thermal' || inspection.viewMode === 'xray_rebar' ? 'realistic' : inspection.viewMode,
                })
              }
              title="1-klik: Jadranski dan (13:30)"
              className={`px-2 py-1 rounded-full text-[10.5px] font-medium flex items-center gap-1 transition cursor-pointer ${
                !inspection.nightMode && Math.abs(inspection.sunHour - 13.5) < 2.2 && !isDarkStage
                  ? 'bg-[#141413] text-white'
                  : isDarkStage
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#53524D] hover:text-[#141413]'
              }`}
            >
              <Sun className="w-3 h-3" />
              <span className="hidden xl:inline">Dan</span>
            </button>
            <button
              onClick={() =>
                onUpdateInspection({
                  nightMode: false,
                  sunHour: 18.8,
                  sunSeason: 'summer',
                  viewMode: 'realistic',
                })
              }
              title="1-klik: Zlatni sat (18:50)"
              className={`px-2 py-1 rounded-full text-[10.5px] font-medium flex items-center gap-1 transition cursor-pointer ${
                !inspection.nightMode && inspection.sunHour >= 17.5 && !isDarkStage
                  ? 'bg-[#B8502A] text-white'
                  : isDarkStage
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#53524D] hover:text-[#141413]'
              }`}
            >
              <Sunset className="w-3 h-3" />
              <span className="hidden xl:inline">Zlatni sat</span>
            </button>
            <button
              onClick={() =>
                onUpdateInspection({
                  nightMode: true,
                  viewMode: 'realistic',
                })
              }
              title="1-klik: Noć LED (21:30 — fasadna LED rasvjeta i bazensko svjetlo)"
              className={`px-2 py-1 rounded-full text-[10.5px] font-medium flex items-center gap-1 transition cursor-pointer ${
                inspection.nightMode
                  ? 'bg-[#B8502A] text-white'
                  : isDarkStage
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#53524D] hover:text-[#141413]'
              }`}
            >
              <Moon className="w-3 h-3" />
              <span className="hidden xl:inline">Noć</span>
            </button>
          </div>

          <button
            onClick={() => {
              if (inspection.nightMode) onUpdateInspection({ nightMode: false });
              setOpenPopover((p) => (p === 'sun' ? 'none' : 'sun'));
            }}
            title="Detaljna simulacija sunca po satima (06:00 → 20:30), teren, okoliš i namještaj"
            className={`p-1.5 rounded-full transition cursor-pointer shrink-0 ${
              openPopover === 'sun' || sunCyclePlaying
                ? 'bg-[#B8502A] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SIGNATURE PORSCHE FLOATING BOTTOM PRICE, PROFIT, ROI & CTA BAR        */}
      {/* ===================================================================== */}
      {!inspection.walkthroughActive && (
        <div className="hidden md:flex absolute bottom-0 inset-x-0 z-10 bg-[#0E1014]/96 border-t border-white/10 px-5 xl:px-6 py-3 items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-5 xl:gap-7 min-w-0">
            {/* Total Investment / Price */}
            <button
              type="button"
              onClick={() => onOpenInspectorTab('bom')}
              className="text-left group cursor-pointer shrink-0"
              title="Otvori kompletan zadarski troškovnik"
            >
              <div className="font-display text-xl xl:text-[23px] font-bold tracking-tight text-white group-hover:text-[#f29b7e] transition leading-none">
                {bom.grandTotalEur.toLocaleString('hr-HR')} €
              </div>
              <div className="mt-1 text-[9.5px] font-mono uppercase tracking-[0.12em] text-white/50">
                Ukupna investicija · {bom.costPerM2GrossEur} €/m²
              </div>
            </button>

            {investor && (
              <>
                <div className="w-px h-8 bg-white/10 shrink-0" />
                <button
                  type="button"
                  onClick={() => onOpenInspectorTab('investor')}
                  className="text-left group cursor-pointer shrink-0"
                  title="Otvori Investitorski elaborat & profit"
                >
                  <div
                    className={`font-display text-[17px] font-semibold leading-none flex items-center gap-1 ${
                      investor.netProfitEur >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    <span>
                      {investor.netProfitEur >= 0 ? '+' : ''}
                      {Math.round(investor.netProfitEur).toLocaleString('hr-HR')} €
                    </span>
                    <TrendingUp className="w-3.5 h-3.5 opacity-80" />
                  </div>
                  <div className="mt-1 text-[9.5px] font-mono uppercase tracking-[0.1em] text-white/50">
                    Neto dobit
                  </div>
                </button>

                <div className="w-px h-8 bg-white/10 shrink-0 hidden lg:block" />
                <button
                  type="button"
                  onClick={() => onOpenInspectorTab('investor')}
                  className="hidden lg:block text-left cursor-pointer shrink-0"
                  title="Povrat investicije (ROI)"
                >
                  <div className="font-display text-[17px] font-semibold text-white leading-none">
                    {investor.roiPct.toFixed(1)}%
                  </div>
                  <div className="mt-1 text-[9.5px] font-mono uppercase tracking-[0.1em] text-white/50">
                    ROI
                  </div>
                </button>
              </>
            )}

            {/* Energy Class Pill */}
            <button
              type="button"
              onClick={() => onOpenInspectorTab('physics')}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#D4522E]/20 border border-[#D4522E]/40 text-[#f3a68c] font-mono text-[11px] font-semibold hover:bg-[#D4522E]/30 transition cursor-pointer shrink-0"
              title="Energetski razred i nZEB fizika zgrade"
            >
              <span>{physics.energyClass}</span>
              <span>{physics.nzebPass ? 'nZEB' : ''}</span>
            </button>
          </div>

          {/* Right Signature Porsche CTA Button */}
          <div className="flex items-center gap-2 shrink-0">
            {onOpenParcelAdvisor && (
              <button
                type="button"
                onClick={onOpenParcelAdvisor}
                className="px-4 py-2 rounded-[5px] bg-[#D4522E]/20 hover:bg-[#D4522E] border border-[#D4522E] text-white font-display text-xs font-semibold tracking-[0.04em] flex items-center gap-2 transition cursor-pointer shadow-sm"
                title="Automatski elaborat izvodljivosti čestice, radar zamki i 3 gotove 3D varijante (tipka I)"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Izvodljivost &amp; PDF</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* INTERACTIVE 3D BEFORE / AFTER SPLIT-SCREEN OVERLAY */}
      {splitState && (
        <div
          className="absolute inset-0 z-30 select-none overflow-hidden bg-[#141413] cursor-ew-resize"
          onPointerDown={(e) => {
            splitDraggingRef.current = true;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / rect.width));
            setSplitState((prev) => (prev ? { ...prev, ratio } : null));
          }}
          onPointerMove={(e) => {
            if (!splitDraggingRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / rect.width));
            setSplitState((prev) => (prev ? { ...prev, ratio } : null));
          }}
          onPointerUp={() => {
            splitDraggingRef.current = false;
          }}
          onPointerLeave={() => {
            splitDraggingRef.current = false;
          }}
        >
          {/* Right / After Image */}
          <img
            src={splitState.rightUrl}
            alt={splitState.rightLabel}
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />

          {/* Left / Before Image clipped by slider ratio */}
          <div
            className="absolute inset-0 overflow-hidden pointer-events-none"
            style={{ clipPath: `inset(0 ${Math.round((1 - splitState.ratio) * 1000) / 10}% 0 0)` }}
          >
            <img
              src={splitState.leftUrl}
              alt={splitState.leftLabel}
              draggable={false}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Crisp Vertical Divider Line + Drag Knob */}
          <div
            className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.7)] pointer-events-none"
            style={{ left: `${splitState.ratio * 100}%` }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-[#141413]/90 border-2 border-white text-white flex items-center justify-center shadow-xl">
              <Columns2 className="w-4 h-4 text-[#D9825B]" />
            </div>
          </div>

          {/* Left & Right Badges */}
          <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-[#141413]/92 text-white text-[11px] font-mono uppercase tracking-[0.08em] pointer-events-none">
            {splitState.leftLabel}
          </div>
          <div className="absolute top-4 right-4 px-3 py-1 rounded-full bg-[#B8502A]/95 text-white text-[11px] font-mono uppercase tracking-[0.08em] pointer-events-none">
            {splitState.rightLabel}
          </div>

          {/* Bottom Floating Control Bar for Split-Screen */}
          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#141413]/95 border border-white/15 text-white text-xs shadow-2xl cursor-default"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {(
              [
                ['night', 'Dan vs. Noć LED'],
                ['thermal', 'Realistično vs. Termovizija'],
                ['xray_rebar', 'Realistično vs. X-Ray MEP'],
              ] as const
            ).map(([pId, pLbl]) => (
              <button
                key={pId}
                type="button"
                onClick={() => captureSplitCompare(pId)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                  splitState.preset === pId
                    ? 'bg-[#B8502A] text-white font-semibold'
                    : 'text-white/80 hover:bg-white/10'
                }`}
              >
                {pLbl}
              </button>
            ))}
            <span className="w-px h-4 bg-white/20 mx-0.5" />
            <button
              type="button"
              onClick={handleDownloadSplitPng}
              className="px-2.5 py-1 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
              title="Preuzmi sliku usporedbe (PNG)"
            >
              <Download className="w-3.5 h-3.5 text-[#D9825B]" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setSplitState(null)}
              className="px-2.5 py-1 rounded-full bg-white text-[#141413] hover:bg-white/90 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
              <span>Zatvori</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
