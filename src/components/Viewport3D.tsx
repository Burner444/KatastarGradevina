import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Activity,
  Camera,
  CloudSnow,
  Compass,
  Sun,
  Wind,
} from 'lucide-react';
import { buildBuildingScene, type BuiltSceneHandles } from '../scene/buildBuilding3D';
import type {
  BomReport,
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  SimulationType,
  StructuralReport,
  ViewMode,
} from '../types/building';

export type InspectorTabId = 'statics' | 'physics' | 'bom';

interface Viewport3DProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  bom: BomReport;
  visiblePhase: number;
  inspection: InspectionSettings;
  onUpdateInspection: (patch: Partial<InspectionSettings>) => void;
  onOpenInspectorTab: (tab: InspectorTabId) => void;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  config,
  structural,
  physics,
  bom,
  visiblePhase,
  inspection,
  onUpdateInspection,
  onOpenInspectorTab,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const handlesRef = useRef<BuiltSceneHandles | null>(null);
  const clipPlaneYRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 12));
  const clipPlaneXRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 12));

  const [openPopover, setOpenPopover] = useState<'none' | 'camera' | 'sun'>('none');

  const animStateRef = useRef({
    inspection,
    structural,
    config,
  });
  animStateRef.current = { inspection, structural, config };

  const isDarkStage =
    inspection.viewMode === 'xray_rebar' || inspection.viewMode === 'thermal';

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

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 220);
    camera.position.set(17.5, 12.5, 19.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.6;
    controls.minDistance = 4;
    controls.maxDistance = 68;
    controls.target.set(0, 3.0, 0);
    controls.update();
    controlsRef.current = controls;

    // Gallery Daylight Studio Lighting
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#d4d0c5', 1.08);
    hemiLight.position.set(0, 32, 0);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const sunLight = new THREE.DirectionalLight('#fffaf0', 2.05);
    sunLight.position.set(18, 26, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 85;
    sunLight.shadow.camera.left = -24;
    sunLight.shadow.camera.right = 24;
    sunLight.shadow.camera.top = 24;
    sunLight.shadow.camera.bottom = -24;
    sunLight.shadow.bias = -0.0004;
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    const fillLight = new THREE.DirectionalLight('#dce8f5', 0.42);
    fillLight.position.set(-16, 12, -14);
    scene.add(fillLight);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    });
    resizeObserver.observe(container);

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      controls.update();

      const h = handlesRef.current;
      const { inspection: insp, structural: str } = animStateRef.current;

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
        } else {
          h.floorGroups.forEach((fg) => {
            fg.position.x *= 0.82;
            fg.position.z *= 0.82;
          });
          h.roofGroup.position.x *= 0.82;
          h.roofGroup.position.z *= 0.82;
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
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      if (handlesRef.current) {
        scene.remove(handlesRef.current.root);
        handlesRef.current.dispose();
        handlesRef.current = null;
      }
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update Studio Atmosphere & Sun Position
  useEffect(() => {
    const scene = sceneRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    if (!scene || !sun || !hemi) return;

    const bgHex =
      inspection.viewMode === 'thermal'
        ? '#0B0C12'
        : inspection.viewMode === 'xray_rebar'
          ? '#16181C'
          : '#EAE8E2';
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 52, 132);

    hemi.intensity =
      inspection.viewMode === 'thermal'
        ? 0.55
        : inspection.viewMode === 'xray_rebar'
          ? 0.72
          : 1.08;
    sun.intensity =
      inspection.viewMode === 'thermal'
        ? 0.9
        : inspection.viewMode === 'xray_rebar'
          ? 1.25
          : 2.05;

    const az = (inspection.sunAzimuthDeg * Math.PI) / 180;
    const el = (inspection.sunElevationDeg * Math.PI) / 180;
    const dist = 34;
    sun.position.set(
      Math.cos(el) * Math.sin(az) * dist,
      Math.sin(el) * dist,
      Math.cos(el) * Math.cos(az) * dist,
    );
  }, [inspection.viewMode, inspection.sunAzimuthDeg, inspection.sunElevationDeg]);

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
  }, [
    inspection.sectionYRatio,
    inspection.sectionXRatio,
    inspection.enableSectionY,
    inspection.enableSectionX,
    config.widthM,
    config.hasBasement,
  ]);

  // Rebuild 3D Scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (handlesRef.current) {
      scene.remove(handlesRef.current.root);
      handlesRef.current.dispose();
      handlesRef.current = null;
    }

    const activePlanes = [clipPlaneYRef.current, clipPlaneXRef.current];
    const built = buildBuildingScene(
      config,
      structural,
      physics,
      visiblePhase,
      inspection,
      activePlanes,
    );

    const maxH = built.totalHeightM + 1.2;
    const minY = config.hasBasement ? -3.2 : -1.2;
    clipPlaneYRef.current.constant = inspection.enableSectionY
      ? minY + inspection.sectionYRatio * (maxH - minY)
      : 999;
    const halfW = config.widthM / 2 + 1.5;
    clipPlaneXRef.current.constant = inspection.enableSectionX
      ? -halfW + inspection.sectionXRatio * (halfW * 2)
      : 999;

    scene.add(built.root);
    handlesRef.current = built;
  }, [
    config,
    structural,
    physics,
    visiblePhase,
    inspection.viewMode,
    inspection.simulation,
    inspection.simulationIntensity,
    inspection.showTerrain,
  ]);

  const setCameraPreset = (preset: 'iso' | 'south' | 'top' | 'section' | 'foundation') => {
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
    setOpenPopover('none');
  };

  const viewModes: { id: ViewMode; label: string; keyHint: string }[] = [
    { id: 'realistic', label: 'Realistično', keyHint: '1' },
    { id: 'section', label: 'Presjek', keyHint: '2' },
    { id: 'xray_rebar', label: 'Armatura', keyHint: '3' },
    { id: 'thermal', label: 'Termovizija', keyHint: '4' },
    { id: 'simulation', label: 'Simulacija', keyHint: '5' },
  ];

  const simModes: { id: SimulationType; label: string; icon: React.ReactNode }[] = [
    { id: 'seismic', label: 'Potres EC8', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'snow', label: 'Snijeg', icon: <CloudSnow className="w-3.5 h-3.5" /> },
    { id: 'wind', label: 'Bura / Vjetar', icon: <Wind className="w-3.5 h-3.5" /> },
  ];

  const allChecks = [...structural.checks, ...physics.checks];
  const errorCount = allChecks.filter((c) => c.status === 'error').length;
  const warningCount = allChecks.filter((c) => c.status === 'warning').length;

  const dockClass = isDarkStage ? 'spatial-dock-dark text-white' : 'spatial-dock text-[#141413]';
  const mutedText = isDarkStage ? 'text-white/60' : 'text-[#53524D]';
  const hairlineSep = isDarkStage ? 'bg-white/15' : 'bg-[#141413]/12';

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* 3D WebGL Canvas */}
      <div
        ref={mountRef}
        onPointerDown={() => openPopover !== 'none' && setOpenPopover('none')}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* TOP-LEFT ARCHITECTURAL DRAFTING ANNOTATION (Visible xl+ where 3D stage has >= 900px clear width) */}
      <div className="absolute top-4 left-4 z-10 pointer-events-none hidden xl:flex items-center gap-3 text-[11px] font-mono tracking-tight">
        <span
          className={`flex items-center gap-1.5 ${isDarkStage ? 'text-white/70' : 'text-[#53524D]'}`}
        >
          <Compass className="w-3.5 h-3.5 text-[#B8502A]" />
          <span>JUG +Z</span>
        </span>
        <span className={`w-px h-3 ${hairlineSep}`} />
        <span className={isDarkStage ? 'text-white/85' : 'text-[#141413]'}>
          {config.widthM.toFixed(1)} × {config.lengthM.toFixed(1)} m
        </span>
        <span className={`w-px h-3 ${hairlineSep}`} />
        <span className={mutedText}>H {structural.buildingHeightM} m</span>
        <span className={`w-px h-3 ${hairlineSep}`} />
        <span className={mutedText}>Nagib {config.terrainSlopeDeg}°</span>
        <span className={`w-px h-3 ${hairlineSep}`} />
        <span className="text-[#B8502A] font-medium">F{visiblePhase}/F8</span>
      </div>

      {/* TOP-RIGHT LEVEL-1 PRIMARY TELEMETRY STRIP (Porsche Configurator clarity — click any KPI to open Inspector) */}
      <div
        className={`absolute top-3.5 right-3.5 z-10 hidden md:flex items-center rounded-md px-1 py-1 ${dockClass}`}
      >
        <button
          onClick={() => onOpenInspectorTab('statics')}
          className={`px-3 py-1 text-left rounded transition cursor-pointer ${
            isDarkStage ? 'hover:bg-white/10' : 'hover:bg-[#141413]/5'
          }`}
          title="Otvori proračun statike i seizmike (E)"
        >
          <div className={`text-[9px] uppercase tracking-[0.09em] font-medium ${mutedText}`}>
            Statika
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-xs font-semibold tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                errorCount > 0
                  ? 'bg-[#B42318]'
                  : warningCount > 0
                    ? 'bg-[#9A5807]'
                    : 'bg-[#1B6B40]'
              }`}
            />
            <span
              className={
                errorCount > 0
                  ? 'text-[#B42318]'
                  : warningCount > 0
                    ? 'text-[#9A5807]'
                    : isDarkStage
                      ? 'text-emerald-400'
                      : 'text-[#1B6B40]'
              }
            >
              {errorCount > 0
                ? `${errorCount} pad`
                : warningCount > 0
                  ? `${warningCount} upoz.`
                  : 'EC8 OK'}
            </span>
          </div>
        </button>

        <div className={`w-px h-6 ${hairlineSep}`} />

        <button
          onClick={() => onOpenInspectorTab('physics')}
          className={`px-3 py-1 text-left rounded transition cursor-pointer ${
            isDarkStage ? 'hover:bg-white/10' : 'hover:bg-[#141413]/5'
          }`}
          title="Otvori fiziku zgrade i presjek zida"
        >
          <div className={`text-[9px] uppercase tracking-[0.09em] font-medium ${mutedText}`}>
            Energija
          </div>
          <div className="mt-0.5 text-xs font-semibold font-mono flex items-center gap-1.5">
            <span>{physics.energyClass}</span>
            <span className={`text-[10px] font-sans font-medium ${physics.nzebPass ? (isDarkStage ? 'text-emerald-400' : 'text-[#1B6B40]') : 'text-[#B42318]'}`}>
              {physics.nzebPass ? 'nZEB' : 'NE'}
            </span>
          </div>
        </button>

        <div className={`w-px h-6 ${hairlineSep}`} />

        <button
          onClick={() => onOpenInspectorTab('physics')}
          className={`px-3 py-1 text-left rounded transition cursor-pointer ${
            isDarkStage ? 'hover:bg-white/10' : 'hover:bg-[#141413]/5'
          }`}
          title="Zvučna izolacija fasade"
        >
          <div className={`text-[9px] uppercase tracking-[0.09em] font-medium ${mutedText}`}>
            Akustika
          </div>
          <div className="mt-0.5 text-xs font-semibold font-mono">{physics.facadeRwDb} dB</div>
        </button>

        <div className={`w-px h-6 ${hairlineSep}`} />

        <button
          onClick={() => onOpenInspectorTab('bom')}
          className={`px-3 py-1 text-left rounded transition cursor-pointer ${
            isDarkStage ? 'hover:bg-white/10' : 'hover:bg-[#141413]/5'
          }`}
          title="Otvori troškovnik i izvoz"
        >
          <div className={`text-[9px] uppercase tracking-[0.09em] font-medium ${mutedText}`}>
            Procjena (s PDV)
          </div>
          <div className="mt-0.5 text-xs font-semibold font-mono">
            {bom.grandTotalEur.toLocaleString('hr-HR')} €
            <span className={`ml-1.5 text-[10px] font-normal ${mutedText}`}>
              {bom.costPerM2GrossEur} €/m²
            </span>
          </div>
        </button>
      </div>

      {/* BOTTOM-CENTER SPATIAL FLOATING STACK (Contextual Sub-Tray + Unified Main Dock — Zero Overlaps!) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 max-w-[94%]">
        {/* CONTEXTUAL SUB-TRAY (Only visible for active inspection mode OR open camera/sun popover) */}
        {openPopover === 'camera' && (
          <div className={`rounded-md px-2 py-1.5 flex items-center gap-1 text-xs ${dockClass}`}>
            {(
              [
                ['iso', 'Izometrija'],
                ['south', 'Južno pročelje'],
                ['section', 'Bočni'],
                ['top', 'Tlocrt (odozgo)'],
                ['foundation', 'Temelji'],
              ] as const
            ).map(([key, lbl]) => (
              <button
                key={key}
                onClick={() => setCameraPreset(key)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  isDarkStage ? 'hover:bg-white/15 text-white/90' : 'hover:bg-[#141413]/8 text-[#141413]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {openPopover === 'sun' && (
          <div className={`rounded-md px-4 py-3 w-[320px] sm:w-[380px] space-y-2.5 text-xs ${dockClass}`}>
            <div className="grid grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className={mutedText}>Azimut sunca</span>
                  <span className="font-mono font-medium">{inspection.sunAzimuthDeg}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={inspection.sunAzimuthDeg}
                  onChange={(e) => onUpdateInspection({ sunAzimuthDeg: Number(e.target.value) })}
                  className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
                />
              </label>
              <label className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className={mutedText}>Visina sunca</span>
                  <span className="font-mono font-medium">{inspection.sunElevationDeg}°</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={75}
                  step={2}
                  value={inspection.sunElevationDeg}
                  onChange={(e) => onUpdateInspection({ sunElevationDeg: Number(e.target.value) })}
                  className={`w-full ${isDarkStage ? 'slider-dark' : ''}`}
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-current/10 text-[11px]">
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
          </div>
        )}

        {openPopover === 'none' && inspection.viewMode === 'section' && (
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
                className="w-full"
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
                className="w-full"
              />
            </label>
          </div>
        )}

        {openPopover === 'none' && inspection.viewMode === 'thermal' && (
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

        {openPopover === 'none' && inspection.viewMode === 'xray_rebar' && (
          <div className={`rounded-md px-4 py-2 flex items-center gap-4 text-[11px] ${dockClass}`}>
            <span className="flex items-center gap-1.5 text-white/90">
              <span className="w-2 h-2 rounded-full bg-[#e07838]" />
              Armatura B500B (mreže, šipke, serklaži)
            </span>
            <span className="w-px h-3 bg-white/15" />
            <span className="flex items-center gap-1.5 text-white/75">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              Podno grijanje
            </span>
          </div>
        )}

        {openPopover === 'none' && inspection.viewMode === 'simulation' && (
          <div className={`rounded-md px-4 py-2.5 w-[min(92vw,520px)] space-y-2 text-xs ${dockClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {simModes.map((sm) => (
                  <button
                    key={sm.id}
                    onClick={() => onUpdateInspection({ simulation: sm.id })}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition ${
                      inspection.simulation === sm.id
                        ? 'bg-[#141413] text-white'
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
                  className="w-20"
                />
                <span className="font-mono font-medium">
                  {Math.round(inspection.simulationIntensity * 100)}%
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono pt-1.5 border-t border-[#141413]/10 text-[#53524D]">
              {inspection.simulation === 'seismic' && (
                <>
                  <span>
                    F_b = <strong className="text-[#141413]">{structural.seismicBaseShearKn} kN</strong> / V_Rd ={' '}
                    <strong className="text-[#141413]">{structural.seismicShearCapacityKn} kN</strong>
                  </span>
                  <span className="text-[#B8502A] font-medium">
                    Pomak {structural.estimatedInterStoreyDriftPct}% h
                  </span>
                </>
              )}
              {inspection.simulation === 'snow' && (
                <>
                  <span>
                    Snijeg s = <strong className="text-[#141413]">{structural.snowLoadKnM2} kN/m²</strong>
                  </span>
                  <span>EC1-1-3 provjera krovišta</span>
                </>
              )}
              {inspection.simulation === 'wind' && (
                <>
                  <span>
                    Vršni tlak q_p = <strong className="text-[#141413]">{structural.windPressureKnM2} kN/m²</strong>
                  </span>
                  <span>EC1-1-4 bura / stolarija</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* MAIN FLOATING SPATIAL DOCK */}
        <div className={`rounded-full p-1 flex items-center gap-0.5 max-w-full overflow-x-auto no-scrollbar ${dockClass}`}>
          {viewModes.map((vm) => {
            const active = inspection.viewMode === vm.id;
            return (
              <button
                key={vm.id}
                onClick={() => {
                  setOpenPopover('none');
                  onUpdateInspection({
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
                      : 'bg-[#141413] text-[#F6F5F1] font-medium'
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
            onClick={() => setOpenPopover((p) => (p === 'sun' ? 'none' : 'sun'))}
            title="Osvjetljenje, sunce i teren"
            className={`p-1.5 rounded-full transition cursor-pointer shrink-0 ${
              openPopover === 'sun'
                ? isDarkStage
                  ? 'bg-white text-[#141413]'
                  : 'bg-[#141413] text-white'
                : isDarkStage
                  ? 'text-white/75 hover:bg-white/10'
                  : 'text-[#53524D] hover:bg-[#141413]/8'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
