import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Euro,
  Layers,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  Thermometer,
  X,
} from 'lucide-react';
import {
  buildLayerExplorerAssemblies,
  type ExplodedLayerDatum,
  type LayerAssemblyType,
  type LayerTextureKind,
} from '../engine/layerExplorer';
import {
  getClayBrickTexture,
  getCltTimberTexture,
  getConcreteTexture,
  getFacadeRenderTexture,
  getInsulationTexture,
  getRoofCoveringTexture,
  getSteelSandwichTexture,
  getTerrainGrassTexture,
  getTimberFrameTexture,
  getTimberTexture,
  getYtongTexture,
} from '../scene/textures';
import type { BuildingConfig, ZadarZoneId } from '../types/building';

interface LayerExplorerModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  initialAssembly?: LayerAssemblyType;
  onJumpToPhase?: (phase: number) => void;
  onClose: () => void;
}

function getTextureForKind(
  kind: LayerTextureKind,
  config: BuildingConfig,
  colorHex: string,
): THREE.Texture | undefined {
  switch (kind) {
    case 'brick':
      return getClayBrickTexture();
    case 'ytong':
      return getYtongTexture();
    case 'concrete':
      return getConcreteTexture();
    case 'clt':
      return getCltTimberTexture();
    case 'timber_frame':
      return getTimberFrameTexture();
    case 'timber':
      return getTimberTexture();
    case 'pir':
      return getSteelSandwichTexture(1.6, 1.6);
    case 'insulation_wool':
      return getInsulationTexture('rockwool');
    case 'insulation_eps':
      return getInsulationTexture(
        config.facadeInsulation === 'eps_graphite_031' ? 'eps_graphite' : 'eps_white',
      );
    case 'facade_render':
      return getFacadeRenderTexture(colorHex);
    case 'roof_tile':
      return getRoofCoveringTexture(
        config.roofCovering === 'bramac_tegalit' ? 'concrete_tile' : 'clay_tile',
        colorHex,
      );
    case 'metal_roof':
      return getRoofCoveringTexture('standing_seam', colorHex);
    case 'gravel':
      return getRoofCoveringTexture('gravel_flat', colorHex);
    case 'green_roof':
      return getTerrainGrassTexture('#5e7c44');
    default:
      return undefined;
  }
}

function phaseForLayer(assembly: LayerAssemblyType, layerId: string): number {
  if (assembly === 'roof') return 5;
  if (layerId === 'int_plaster') return 8;
  if (layerId === 'load_bearing') return 3;
  return 7;
}

export const LayerExplorerModal: React.FC<LayerExplorerModalProps> = ({
  config,
  zadarZone,
  initialAssembly = 'wall',
  onJumpToPhase,
  onClose,
}) => {
  const assemblies = useMemo(
    () => buildLayerExplorerAssemblies(config, zadarZone),
    [config, zadarZone],
  );

  const [assemblyType, setAssemblyType] = useState<LayerAssemblyType>(initialAssembly);
  const [explodeRatio, setExplodeRatio] = useState<number>(0.68);
  const [selectedIdx, setSelectedIdx] = useState<number>(1);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeAssembly = assemblies[assemblyType];

  useEffect(() => {
    // Select the main insulation or load-bearing layer cleanly on assembly switch
    const insIdx = activeAssembly.layers.findIndex((l) => l.id.includes('insulation'));
    setSelectedIdx(insIdx >= 0 ? insIdx : Math.min(1, activeAssembly.layers.length - 1));
    setHoveredIdx(null);
  }, [assemblyType, activeAssembly.layers]);

  const selectedLayer: ExplodedLayerDatum =
    activeAssembly.layers[selectedIdx] ?? activeAssembly.layers[0];

  // Three.js Refs for interactive 3D exploded architectural specimen
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const specimenGroupRef = useRef<THREE.Group | null>(null);
  const layerMeshesRef = useRef<THREE.Mesh[]>([]);
  const layerOutlineRef = useRef<THREE.LineSegments[]>([]);
  const baseOffsetsRef = useRef<number[]>([]);
  const explodeRef = useRef<number>(explodeRatio);
  const selectedIdxRef = useRef<number>(selectedIdx);
  const hoveredIdxRef = useRef<number | null>(hoveredIdx);
  const assemblyTypeRef = useRef<LayerAssemblyType>(assemblyType);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const downPtRef = useRef<{ x: number; y: number } | null>(null);

  explodeRef.current = explodeRatio;
  selectedIdxRef.current = selectedIdx;
  hoveredIdxRef.current = hoveredIdx;
  assemblyTypeRef.current = assemblyType;

  // Initialize Three.js Studio Scene once
  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F2F0EA');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, w / h, 0.05, 80);
    camera.position.set(2.55, 1.55, 2.75);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.6;
    controls.maxDistance = 7.5;
    controls.target.set(0, 0, 0);
    controls.update();
    controlsRef.current = controls;

    // Soft Architectural Studio 3-Point Lighting
    const hemi = new THREE.HemisphereLight('#ffffff', '#cfc7b8', 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8ed', 1.85);
    keyLight.position.set(4.5, 6.2, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.2;
    keyLight.shadow.camera.right = 3.2;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#cfe4ff', 0.65);
    rimLight.position.set(-4.2, 2.5, -3.5);
    scene.add(rimLight);

    // Subtle studio pedestal shadow catcher plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.14 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.25;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(6.5, 16, '#c7c2b8', '#dcd8cf');
    grid.position.y = -1.248;
    scene.add(grid);

    const specGroup = new THREE.Group();
    scene.add(specGroup);
    specimenGroupRef.current = specGroup;

    const ro = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const nw = Math.max(1, container.clientWidth);
      const nh = Math.max(1, container.clientHeight);
      cameraRef.current.aspect = nw / nh;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(nw, nh);
    });
    ro.observe(container);

    let animId = 0;
    let lastDraw = 0;
    const animate = (now = performance.now()) => {
      animId = requestAnimationFrame(animate);
      if (document.hidden || now - lastDraw < 16) return;
      lastDraw = now;
      const moved = controls.update();

      // Smoothly interpolate exploded separation & active-layer pop-out
      const meshes = layerMeshesRef.current;
      const outlines = layerOutlineRef.current;
      const bases = baseOffsetsRef.current;
      const exp = explodeRef.current;
      const sel = selectedIdxRef.current;
      const hov = hoveredIdxRef.current;
      const isRoof = assemblyTypeRef.current === 'roof';
      const n = meshes.length;
      const gapStep = isRoof ? 0.24 : 0.28;
      let anyMeshMoved = false;

      for (let i = 0; i < n; i++) {
        const mesh = meshes[i];
        const outline = outlines[i];
        if (!mesh) continue;
        const centerShift = (i - (n - 1) / 2) * gapStep * exp;
        const targetAxis = (bases[i] ?? 0) + centerShift;
        const isSel = i === sel;
        const isHov = i === hov;
        const popLateral = isSel ? 0.14 : isHov ? 0.05 : 0;

        if (isRoof) {
          const dy = (targetAxis - mesh.position.y) * 0.16;
          const dx = (popLateral - mesh.position.x) * 0.16;
          if (Math.abs(dy) > 1e-4 || Math.abs(dx) > 1e-4) anyMeshMoved = true;
          mesh.position.y += dy;
          mesh.position.x += dx;
          mesh.position.z *= 0.84;
        } else {
          const dz = (targetAxis - mesh.position.z) * 0.16;
          const dy = (popLateral - mesh.position.y) * 0.16;
          if (Math.abs(dz) > 1e-4 || Math.abs(dy) > 1e-4) anyMeshMoved = true;
          mesh.position.z += dz;
          mesh.position.y += dy;
          mesh.position.x *= 0.84;
        }

        if (outline) {
          outline.position.copy(mesh.position);
          outline.visible = isSel || isHov;
          const lMat = outline.material as THREE.LineBasicMaterial;
          lMat.color.set(isSel ? '#B8502A' : '#141413');
        }
      }

      if (anyMeshMoved) {
        renderer.shadowMap.needsUpdate = true;
      }
      if (moved || anyMeshMoved || lastDraw < 1000) {
        renderer.render(scene, camera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D Layer Meshes when active assembly changes
  useEffect(() => {
    const group = specimenGroupRef.current;
    if (!group) return;

    // Clean previous meshes
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      const m = child as THREE.Mesh | THREE.LineSegments;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    }

    const meshes: THREE.Mesh[] = [];
    const outlines: THREE.LineSegments[] = [];
    const bases: number[] = [];

    const isRoof = assemblyType === 'roof';
    const slabSpan = 1.45;
    const slabHeight = 1.45;
    // Scale mm -> 3D thickness (keeping thin foils/renders clearly clickable at >= 0.032 units)
    const thicks = activeAssembly.layers.map((l) =>
      Math.max(0.032, Math.min(0.42, (l.thicknessMm / 1000) * 1.45)),
    );
    const totalCompact = thicks.reduce((s, t) => s + t, 0);
    let cursor = -totalCompact / 2;

    activeAssembly.layers.forEach((layer, idx) => {
      const t = thicks[idx];
      const mid = cursor + t / 2;
      cursor += t;
      bases.push(mid);

      // Architectural stepped bevel silhouette so compact view still shows layered edges cleanly
      const inset = 0;
      const geo = isRoof
        ? new THREE.BoxGeometry(slabSpan - inset, t, slabSpan - inset)
        : new THREE.BoxGeometry(slabSpan - inset, slabHeight - inset, t);

      const tex = getTextureForKind(layer.textureKind, config, layer.colorHex);
      const mat = new THREE.MeshStandardMaterial({
        color: tex ? '#ffffff' : layer.colorHex,
        map: tex ?? null,
        roughness:
          layer.textureKind === 'vapor_barrier' || layer.textureKind === 'metal_roof'
            ? 0.35
            : layer.textureKind === 'membrane'
              ? 0.55
              : 0.82,
        metalness: layer.textureKind === 'metal_roof' ? 0.55 : 0.05,
        emissive: layer.hasCondensationRisk ? new THREE.Color('#B42318') : new THREE.Color('#000000'),
        emissiveIntensity: layer.hasCondensationRisk ? 0.18 : 0,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.layerIndex = idx;
      if (isRoof) mesh.position.set(0, mid, 0);
      else mesh.position.set(0, 0, mid);
      group.add(mesh);
      meshes.push(mesh);

      const edges = new THREE.EdgesGeometry(geo);
      const lineMat = new THREE.LineBasicMaterial({ color: '#B8502A', linewidth: 2 });
      const outline = new THREE.LineSegments(edges, lineMat);
      outline.scale.setScalar(1.008);
      outline.position.copy(mesh.position);
      outline.visible = idx === selectedIdxRef.current;
      group.add(outline);
      outlines.push(outline);
    });

    layerMeshesRef.current = meshes;
    layerOutlineRef.current = outlines;
    baseOffsetsRef.current = bases;

    // Reset camera cleanly for Wall vs Roof specimen orientation
    if (cameraRef.current && controlsRef.current) {
      if (isRoof) {
        cameraRef.current.position.set(2.45, 2.05, 2.55);
      } else {
        cameraRef.current.position.set(2.55, 1.35, 2.75);
      }
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [activeAssembly, assemblyType, config]);

  const pickLayerAt = (clientX: number, clientY: number): number | null => {
    const el = canvasHostRef.current;
    const cam = cameraRef.current;
    if (!el || !cam || layerMeshesRef.current.length === 0) return null;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycasterRef.current.setFromCamera(ndc, cam);
    const hits = raycasterRef.current.intersectObjects(layerMeshesRef.current, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.layerIndex;
      if (typeof idx === 'number') return idx;
    }
    return null;
  };

  // Glaser SVG Temperature & Dew-Point Profile Calculations
  const svgW = 540;
  const svgH = 128;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const tMin = Math.min(-12, activeAssembly.outdoorTempC - 4);
  const tMax = 24;
  const yForTemp = (t: number) =>
    padT + ((tMax - Math.max(tMin, Math.min(tMax, t))) / (tMax - tMin)) * plotH;

  // Give each layer a visually legible horizontal band width (min 10% so thin foils are visible on chart!)
  const chartBands = useMemo(() => {
    const rawWeights = activeAssembly.layers.map((l) => Math.max(32, l.thicknessMm));
    const sumW = rawWeights.reduce((s, w) => s + w, 0);
    let x = padL;
    return activeAssembly.layers.map((l, idx) => {
      const bw = (rawWeights[idx] / sumW) * plotW;
      const band = { x0: x, x1: x + bw, layer: l, idx };
      x += bw;
      return band;
    });
  }, [activeAssembly.layers, plotW]);

  const tempPolylinePoints = useMemo(() => {
    if (chartBands.length === 0) return '';
    const pts: string[] = [
      `${chartBands[0].x0.toFixed(1)},${yForTemp(chartBands[0].layer.tempStartC).toFixed(1)}`,
    ];
    chartBands.forEach((b) => {
      pts.push(`${b.x1.toFixed(1)},${yForTemp(b.layer.tempEndC).toFixed(1)}`);
    });
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartBands, tMin]);

  const dewPolylinePoints = useMemo(() => {
    if (chartBands.length === 0) return '';
    const pts: string[] = [
      `${chartBands[0].x0.toFixed(1)},${yForTemp(chartBands[0].layer.dewPointStartC).toFixed(1)}`,
    ];
    chartBands.forEach((b) => {
      pts.push(`${b.x1.toFixed(1)},${yForTemp(b.layer.dewPointEndC).toFixed(1)}`);
    });
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartBands, tMin]);

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1120px] max-h-[90vh] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-[0_24px_70px_rgba(20,20,19,0.22)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-3 bg-[#F6F5F1]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#141413] truncate">
                3D Layer Explorer — Interaktivni presjek zida i krova
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                Kliknite na bilo koji 3D sloj za pregled debljine, U-vrijednosti, točke rosišta (Glaser) i cijene u Zadru (€/m²)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Wall vs Roof Switcher */}
            <div className="flex items-center p-0.5 rounded-[4px] bg-[#EAE7E0] border border-[#141413]/10 text-xs">
              <button
                type="button"
                onClick={() => setAssemblyType('wall')}
                className={`px-3 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                  assemblyType === 'wall'
                    ? 'bg-[#141413] text-[#F6F5F1]'
                    : 'text-[#53524D] hover:text-[#141413]'
                }`}
              >
                Vanjski zid ({assemblies.wall.totalThicknessMm} mm)
              </button>
              <button
                type="button"
                onClick={() => setAssemblyType('roof')}
                className={`px-3 py-1 rounded-[3px] font-medium transition cursor-pointer ${
                  assemblyType === 'roof'
                    ? 'bg-[#141413] text-[#F6F5F1]'
                    : 'text-[#53524D] hover:text-[#141413]'
                }`}
              >
                Krov ({assemblies.roof.totalThicknessMm} mm)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/5 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MAIN SPLIT BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_390px] overflow-hidden">
          {/* LEFT: 3D EXPLODED SPECIMEN + GLASER TEMPERATURE CURVE */}
          <div className="flex flex-col min-h-[340px] border-b lg:border-b-0 lg:border-r border-[#141413]/10 bg-[#F2F0EA]">
            <div className="relative flex-1 min-h-[260px]">
              <div
                ref={canvasHostRef}
                onPointerDown={(e) => {
                  downPtRef.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  const hit = pickLayerAt(e.clientX, e.clientY);
                  setHoveredIdx(hit);
                }}
                onPointerUp={(e) => {
                  if (!downPtRef.current) return;
                  const dist = Math.hypot(
                    e.clientX - downPtRef.current.x,
                    e.clientY - downPtRef.current.y,
                  );
                  downPtRef.current = null;
                  if (dist < 6) {
                    const hit = pickLayerAt(e.clientX, e.clientY);
                    if (hit !== null) setSelectedIdx(hit);
                  }
                }}
                onPointerLeave={() => setHoveredIdx(null)}
                className={`w-full h-full ${hoveredIdx !== null ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
              />

              {/* Top-left Assembly Telemetry Pill */}
              <div className="pointer-events-none absolute top-3 left-3 bg-[#FCFBF8]/92 backdrop-blur-md border border-[#141413]/15 rounded-[4px] px-3 py-1.5 text-[11px] flex items-center gap-3 shadow-xs">
                <div>
                  <span className="text-[9.5px] font-mono uppercase text-[#7A7972] block">
                    U-vrijednost sklopa
                  </span>
                  <span className="font-mono font-bold text-[#141413]">
                    {activeAssembly.uValue} W/m²K{' '}
                    <span
                      className={`text-[10px] font-semibold ${
                        activeAssembly.nzebPass ? 'text-[#1B6B40]' : 'text-[#B42318]'
                      }`}
                    >
                      (≤ {activeAssembly.uLimit} {activeAssembly.nzebPass ? 'nZEB OK' : 'PREKORAČ.'})
                    </span>
                  </span>
                </div>
                <div className="w-px h-6 bg-[#141413]/12" />
                <div>
                  <span className="text-[9.5px] font-mono uppercase text-[#7A7972] block">
                    Cijena sklopa (Zadar)
                  </span>
                  <span className="font-mono font-bold text-[#B8502A]">
                    {activeAssembly.totalCostEurM2InclVat} €/m²{' '}
                    <span className="text-[10px] font-normal text-[#7A7972]">s PDV</span>
                  </span>
                </div>
              </div>

              {/* Hover Hint Chip */}
              {hoveredIdx !== null && activeAssembly.layers[hoveredIdx] && (
                <div className="pointer-events-none absolute top-3 right-3 bg-[#141413] text-[#F6F5F1] px-2.5 py-1 rounded-[4px] text-[10.5px] font-medium shadow">
                  Klikni: {activeAssembly.layers[hoveredIdx].shortRole} (
                  {activeAssembly.layers[hoveredIdx].thicknessMm} mm)
                </div>
              )}

              {/* Bottom Explode Slider Control Bar */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#FCFBF8]/95 backdrop-blur-md border border-[#141413]/15 rounded-full px-3.5 py-1.5 flex items-center gap-3 shadow-sm text-[11px] max-w-[92%]">
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#53524D] flex items-center gap-1 shrink-0">
                  <Maximize2 className="w-3 h-3 text-[#B8502A]" />
                  Eksplodiraj
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeRatio}
                  onChange={(e) => setExplodeRatio(Number(e.target.value))}
                  className="w-28 sm:w-36 accent-[#B8502A] cursor-pointer"
                />
                <span className="font-mono text-[10.5px] font-semibold w-8 text-right">
                  {Math.round(explodeRatio * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setExplodeRatio(0.68);
                    if (cameraRef.current && controlsRef.current) {
                      cameraRef.current.position.set(
                        assemblyType === 'roof' ? 2.45 : 2.55,
                        assemblyType === 'roof' ? 2.05 : 1.35,
                        assemblyType === 'roof' ? 2.55 : 2.75,
                      );
                      controlsRef.current.target.set(0, 0, 0);
                      controlsRef.current.update();
                    }
                  }}
                  className="p-1 rounded-full hover:bg-[#141413]/8 text-[#53524D] hover:text-[#141413] cursor-pointer"
                  title="Resetiraj kameru i eksploziju"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* GLASER TEMPERATURE & DEW-POINT PROFILE CHART */}
            <div className="bg-[#FCFBF8] border-t border-[#141413]/10 px-4 py-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                <span className="font-mono uppercase tracking-[0.06em] text-[#7A7972] font-semibold flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-[#B8502A]" />
                  Profil temperature T (°C) vs. Točka rosišta T_dp (Glaser ISO 13788)
                </span>
                <div className="flex items-center gap-3 text-[10px] font-mono">
                  <span className="flex items-center gap-1 text-[#B8502A]">
                    <i className="w-3 h-0.5 bg-[#B8502A] inline-block" /> T (°C)
                  </span>
                  <span className="flex items-center gap-1 text-[#0284c7]">
                    <i className="w-3 h-0.5 border-b border-dashed border-[#0284c7] inline-block" /> T_dp rosište
                  </span>
                </div>
              </div>

              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-[118px] select-none overflow-visible"
              >
                {/* Horizontal temp gridlines */}
                {[20, 10, 0, -10].map((temp) => {
                  const y = yForTemp(temp);
                  return (
                    <g key={temp}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={y}
                        y2={y}
                        stroke={temp === 0 ? '#0284c7' : '#141413'}
                        strokeOpacity={temp === 0 ? 0.3 : 0.08}
                        strokeDasharray={temp === 0 ? '3 3' : undefined}
                      />
                      <text
                        x={padL - 5}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="9"
                        fill="#7A7972"
                        fontFamily="monospace"
                      >
                        {temp}°
                      </text>
                    </g>
                  );
                })}

                {/* Clickable layer bands */}
                {chartBands.map((b) => {
                  const isSel = b.idx === selectedIdx;
                  return (
                    <g
                      key={b.layer.id}
                      onClick={() => setSelectedIdx(b.idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={b.x0}
                        y={padT}
                        width={b.x1 - b.x0}
                        height={plotH}
                        fill={b.layer.colorHex}
                        fillOpacity={isSel ? 0.34 : 0.14}
                        stroke={isSel ? '#B8502A' : '#141413'}
                        strokeOpacity={isSel ? 0.85 : 0.14}
                        strokeWidth={isSel ? 1.5 : 0.7}
                      />
                      <text
                        x={(b.x0 + b.x1) / 2}
                        y={svgH - 6}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight={isSel ? '700' : '500'}
                        fill={isSel ? '#B8502A' : '#53524D'}
                        fontFamily="monospace"
                      >
                        {b.layer.thicknessMm}mm
                      </text>
                    </g>
                  );
                })}

                {/* Dew point curve (dashed blue) */}
                <polyline
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.8"
                  strokeDasharray="4 3"
                  points={dewPolylinePoints}
                />

                {/* Temperature curve (solid terracotta) */}
                <polyline
                  fill="none"
                  stroke="#B8502A"
                  strokeWidth="2.3"
                  points={tempPolylinePoints}
                />

                {/* Nodes on temperature curve */}
                {chartBands.map((b) => (
                  <circle
                    key={`pt-${b.layer.id}`}
                    cx={b.x1}
                    cy={yForTemp(b.layer.tempEndC)}
                    r={b.idx === selectedIdx ? 3.8 : 2.4}
                    fill={b.layer.hasCondensationRisk ? '#B42318' : '#B8502A'}
                    stroke="#FCFBF8"
                    strokeWidth="1.2"
                  />
                ))}
              </svg>
            </div>
          </div>

          {/* RIGHT: SELECTED LAYER TELEMETRY + CLICKABLE LAYER LIST */}
          <div className="overflow-y-auto p-4 space-y-4 bg-[#FCFBF8]">
            {/* Selected Layer Spotlight Card */}
            {selectedLayer && (
              <div className="p-3.5 rounded-[5px] bg-[#F6F5F1] border border-[#B8502A]/35 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-[3px] border border-black/20 shrink-0"
                      style={{ backgroundColor: selectedLayer.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono uppercase tracking-[0.07em] text-[#B8502A] font-semibold">
                        Sloj #{selectedLayer.index + 1} · {selectedLayer.shortRole}
                      </div>
                      <div className="text-xs font-semibold text-[#141413] leading-snug">
                        {selectedLayer.name}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#141413] text-[#F6F5F1] shrink-0">
                    {selectedLayer.thicknessMm} mm
                  </span>
                </div>

                {/* 4 Engineering Metrics for Clicked Layer */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/10">
                    <div className="text-[9.5px] text-[#7A7972]">Toplinski otpor R / λ</div>
                    <div className="text-xs font-mono font-bold text-[#141413] mt-0.5">
                      R = {selectedLayer.rValue} m²K/W
                    </div>
                    <div className="text-[10px] font-mono text-[#53524D]">
                      λ {selectedLayer.lambda} · <strong>{selectedLayer.rSharePct}%</strong> izolacije
                    </div>
                  </div>

                  <div className="p-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/10">
                    <div className="text-[9.5px] text-[#7A7972] flex items-center gap-1">
                      <Euro className="w-2.5 h-2.5 text-[#B8502A]" />
                      Cijena sloja (Zadar)
                    </div>
                    <div className="text-xs font-mono font-bold text-[#B8502A] mt-0.5">
                      {selectedLayer.costEurM2InclVat} €/m² s PDV
                    </div>
                    <div className="text-[10px] font-mono text-[#53524D]">
                      {selectedLayer.costEurM2Net} €/m² neto ugradnja
                    </div>
                  </div>

                  <div className="p-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/10">
                    <div className="text-[9.5px] text-[#7A7972] flex items-center gap-1">
                      <Thermometer className="w-2.5 h-2.5 text-[#B8502A]" />
                      Temperatura sloja
                    </div>
                    <div className="text-xs font-mono font-bold text-[#141413] mt-0.5">
                      {selectedLayer.tempStartC}°C → {selectedLayer.tempEndC}°C
                    </div>
                    <div className="text-[10px] font-mono text-[#53524D]">
                      Pad ΔT = {Math.abs(selectedLayer.tempStartC - selectedLayer.tempEndC).toFixed(1)}°C
                    </div>
                  </div>

                  <div className="p-2 rounded-[4px] bg-[#FCFBF8] border border-[#141413]/10">
                    <div className="text-[9.5px] text-[#7A7972] flex items-center gap-1">
                      <Droplets className="w-2.5 h-2.5 text-[#0284c7]" />
                      Točka rosišta T_dp
                    </div>
                    <div
                      className={`text-xs font-mono font-bold mt-0.5 ${
                        selectedLayer.hasCondensationRisk ? 'text-[#B42318]' : 'text-[#1B6B40]'
                      }`}
                    >
                      {selectedLayer.dewPointStartC}°C → {selectedLayer.dewPointEndC}°C
                    </div>
                    <div className="text-[10px] font-mono text-[#53524D]">
                      μ={selectedLayer.mu} · s_d={selectedLayer.sdM} m
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-[#53524D] leading-snug">
                  {selectedLayer.engineeringNote}
                </p>

                {onJumpToPhase && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToPhase(phaseForLayer(assemblyType, selectedLayer.id));
                      onClose();
                    }}
                    className="w-full py-1.5 px-2.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <SlidersHorizontal className="w-3 h-3 text-[#D9825B]" />
                    Promijeni materijal / debljinu ovog sloja
                  </button>
                )}
              </div>
            )}

            {/* Condensation Overall Verdict */}
            <div
              className={`p-2.5 rounded-[4px] border text-[11px] flex items-start gap-2 ${
                activeAssembly.hasAnyCondensationRisk
                  ? 'bg-[#B42318]/[0.07] border-[#B42318]/30 text-[#991b1b]'
                  : 'bg-[#1B6B40]/[0.07] border-[#1B6B40]/25 text-[#14532d]'
              }`}
            >
              {activeAssembly.hasAnyCondensationRisk ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{activeAssembly.condensationVerdict}</span>
            </div>

            {/* Interactive Layer Stack List (Inside -> Outside) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972]">
                <span>Slojevi (Iznutra → Vani)</span>
                <span>Ukupno {activeAssembly.totalThicknessMm} mm</span>
              </div>
              {activeAssembly.layers.map((layer) => {
                const active = layer.index === selectedIdx;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setSelectedIdx(layer.index)}
                    onMouseEnter={() => setHoveredIdx(layer.index)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`w-full text-left px-2.5 py-2 rounded-[4px] border transition cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                        : 'bg-[#F6F5F1] text-[#141413] border-[#141413]/10 hover:border-[#B8502A]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-[2px] border border-black/20 shrink-0"
                        style={{ backgroundColor: layer.colorHex }}
                      />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold truncate">
                          {layer.shortRole}
                        </div>
                        <div
                          className={`text-[10px] font-mono truncate ${
                            active ? 'text-white/70' : 'text-[#7A7972]'
                          }`}
                        >
                          {layer.thicknessMm} mm · R={layer.rValue} · {layer.tempEndC}°C
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div
                        className={`text-[11px] font-semibold ${
                          active ? 'text-[#D9825B]' : 'text-[#141413]'
                        }`}
                      >
                        {layer.costEurM2InclVat} €/m²
                      </div>
                      <div
                        className={`text-[9.5px] ${
                          active ? 'text-white/65' : 'text-[#7A7972]'
                        }`}
                      >
                        {layer.rSharePct}% R
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
