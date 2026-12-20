import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Compass,
  Download,
  Eye,
  ImagePlus,
  LocateFixed,
  Moon,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import {
  computeSeaMetrics,
  detectZadarZone,
  getCompassDirectionHr,
} from '../engine/geolocation';
import { buildBuildingScene, type BuiltSceneHandles } from '../scene/buildBuilding3D';
import { createSkyEnvironmentRig } from '../scene/skyEnvironment';
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  StructuralReport,
} from '../types/building';

interface FieldArModalProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  inspection: InspectionSettings;
  onSyncGpsToSite?: (lat: number, lng: number) => void;
  onClose: () => void;
}

type ArSubMode = 'place_on_parcel' | 'floor_view';

interface DeviceOrientationEventWithPermission extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

export const FieldArModal: React.FC<FieldArModalProps> = ({
  config,
  structural,
  physics,
  inspection,
  onSyncGpsToSite,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const handlesRef = useRef<BuiltSceneHandles | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);

  const [arMode, setArMode] = useState<ArSubMode>('place_on_parcel');
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'live' | 'photo' | 'fallback'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);

  // Placement parameters in meters/degrees (real-world 1:1 scale relative to observer eye 1.68m!)
  const [distanceM, setDistanceM] = useState<number>(() =>
    Math.round(Math.max(16, Math.max(config.widthM, config.lengthM) * 1.9)),
  );
  const [rotationDeg, setRotationDeg] = useState<number>(22);
  const [offsetXM, setOffsetXM] = useState<number>(0);
  const [groundLiftM, setGroundLiftM] = useState<number>(-0.4);
  const [modelOpacity, setModelOpacity] = useState<number>(0.96);
  const [arNightMode, setArNightMode] = useState<boolean>(Boolean(inspection.nightMode));
  const [showControls, setShowControls] = useState<boolean>(true);

  // Floor-View AR mode (check real view from Ground / 1st / 2nd / Roof terrace!)
  const [selectedFloor, setSelectedFloor] = useState<number>(Math.min(1, Math.max(0, config.floors - 1)));
  const [isRoofTerrace, setIsRoofTerrace] = useState<boolean>(false);

  // Mobile Gyro / Compass & GPS state
  const [gyroActive, setGyroActive] = useState<boolean>(false);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [gpsState, setGpsState] = useState<{
    lat: number;
    lng: number;
    accM: number;
    municipality: string;
    seaKm: number;
    seaBearingDeg: number;
  } | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [snapshotFlash, setSnapshotFlash] = useState<boolean>(false);

  // Pointer drag state for effortless 1-finger placement over live camera
  const dragRef = useRef<{ active: boolean; x: number; y: number; startOffX: number; startLift: number; startRot: number; mode: 'move' | 'rotate' }>({
    active: false,
    x: 0,
    y: 0,
    startOffX: 0,
    startLift: 0,
    startRot: 0,
    mode: 'move',
  });

  const placementRef = useRef({
    distanceM,
    rotationDeg,
    offsetXM,
    groundLiftM,
    arMode,
    pitchDeg,
    gyroActive,
  });
  placementRef.current = {
    distanceM,
    rotationDeg,
    offsetXM,
    groundLiftM,
    arMode,
    pitchDeg,
    gyroActive,
  };

  // Start rear phone camera (with graceful fallback for desktop / denied permission)
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('fallback');
        setCameraError('Preglednik ne podržava kameru — učitaj fotografiju parcele ili koristi demo pozadinu.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('live');
        setCameraError(null);
      } catch {
        if (!cancelled) {
          setCameraStatus('fallback');
          setCameraError(
            'Kamera nije dostupna ili nije dopuštena. Možeš učitati fotografiju svoje parcele iz galerije!',
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Initialize transparent WebGLRenderer (alpha: true) over the live camera stream
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = null; // 100% transparent over camera video!
    sceneRef.current = scene;

    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);

    // 58° vertical FOV closely matches modern iPhone / Android main rear wide lens
    const camera = new THREE.PerspectiveCamera(58, w / h, 0.15, 220);
    camera.position.set(0, 1.68, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Generate PMREM HDRI reflections for glass & pool without showing opaque sky dome
    const skyRig = createSkyEnvironmentRig(scene);
    skyRig.sky.visible = false;
    skyRig.nightDome.visible = false;
    skyRig.stars.visible = false;
    skyRig.cloudsGroup.visible = false;
    scene.environment = skyRig.rebuildEnvironment(renderer, false);

    const hemi = new THREE.HemisphereLight('#f5f9ff', '#9c927f', 1.0);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sun = new THREE.DirectionalLight('#fff7e8', 2.2);
    sun.position.set(16, 28, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);
    sunLightRef.current = sun;

    // Invisible Shadow-Catcher Ground Plane so the 3D building casts a realistic shadow onto real soil!
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.ShadowMaterial({ opacity: 0.34 }),
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.01;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.name = '__ar_shadow_catcher__';
    scene.add(shadowCatcher);

    const resizeObs = new ResizeObserver(() => {
      if (!host || !rendererRef.current || !cameraRef.current) return;
      const nw = Math.max(1, host.clientWidth);
      const nh = Math.max(1, host.clientHeight);
      cameraRef.current.aspect = nw / nh;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(nw, nh);
    });
    resizeObs.observe(host);

    let animId = 0;
    const clock = new THREE.Clock();
    let lastArDraw = 0;

    const animate = (nowPerf = performance.now()) => {
      animId = requestAnimationFrame(animate);
      if (document.hidden || nowPerf - lastArDraw < 30) return;
      lastArDraw = nowPerf;
      const dt = Math.min(0.05, clock.getDelta());
      const p = placementRef.current;
      const hdl = handlesRef.current;

      if (hdl) {
        hdl.root.visible = p.arMode === 'place_on_parcel';
        shadowCatcher.visible = p.arMode === 'place_on_parcel';

        // Position the 1:1 building in front of the user's real-world camera
        hdl.root.position.set(p.offsetXM, p.groundLiftM, -p.distanceM);
        hdl.root.rotation.y = (p.rotationDeg * Math.PI) / 180;
        shadowCatcher.position.set(p.offsetXM, p.groundLiftM + 0.01, -p.distanceM);

        // Gentle live pool water shimmer
        hdl.waterBumpTextures.forEach((wt) => {
          wt.offset.x = (wt.offset.x + dt * 0.03) % 1;
          wt.offset.y = (wt.offset.y + dt * 0.02) % 1;
        });
      }

      // Tilt AR camera slightly if phone gyroscope pitch is active
      const tiltRad = p.gyroActive ? Math.max(-0.55, Math.min(0.55, (p.pitchDeg * Math.PI) / 180)) : -0.06;
      camera.rotation.order = 'YXZ';
      camera.rotation.x = tiltRad;
      camera.rotation.y = 0;
      camera.rotation.z = 0;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      if (handlesRef.current) {
        scene.remove(handlesRef.current.root);
        handlesRef.current.dispose();
        handlesRef.current = null;
      }
      skyRig.dispose();
      shadowCatcher.geometry.dispose();
      (shadowCatcher.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Build pure architectural 3D building (no synthetic terrain/road so real camera ground shows through!)
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    if (!scene || !renderer) return;

    if (handlesRef.current) {
      scene.remove(handlesRef.current.root);
      handlesRef.current.dispose();
      handlesRef.current = null;
    }

    const arInspection: InspectionSettings = {
      ...inspection,
      viewMode: 'realistic',
      nightMode: arNightMode,
      showTerrain: false,
      showEnvironment: false,
      showFurniture: true,
      enableSectionX: false,
      enableSectionY: false,
    };

    const built = buildBuildingScene(config, structural, physics, 8, arInspection, []);
    built.interiorLights.forEach((l) => {
      l.intensity = arNightMode ? 2.4 : 0.3;
    });

    if (sun && hemi) {
      if (arNightMode) {
        hemi.intensity = 0.3;
        sun.intensity = 0.45;
        sun.color.set('#8ab0e6');
      } else {
        hemi.intensity = 1.0;
        sun.intensity = 2.25;
        sun.color.set('#fff7e8');
      }
    }

    scene.add(built.root);
    handlesRef.current = built;
    renderer.shadowMap.needsUpdate = true;
  }, [config, structural, physics, inspection, arNightMode]);

  // Listen to mobile DeviceOrientation (Compass Heading + Pitch) when user activates Gyro
  useEffect(() => {
    if (!gyroActive) return;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const e = ev as DeviceOrientationEventWithPermission;
      if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
        setHeadingDeg(Math.round(e.webkitCompassHeading));
      } else if (typeof e.alpha === 'number') {
        setHeadingDeg(Math.round((360 - e.alpha) % 360));
      }
      if (typeof e.beta === 'number') {
        // Vertical phone held upright ~ beta = 90° -> pitch = 0°
        setPitchDeg(Math.max(-35, Math.min(35, Math.round((e.beta - 90) * 0.7))));
      }
    };
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => window.removeEventListener('deviceorientation', onOrientation, true);
  }, [gyroActive]);

  const handleToggleGyro = async () => {
    if (gyroActive) {
      setGyroActive(false);
      return;
    }
    try {
      const devOri = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof devOri?.requestPermission === 'function') {
        const res = await devOri.requestPermission();
        if (res !== 'granted') return;
      }
      setGyroActive(true);
    } catch {
      setGyroActive(true);
    }
  };

  const handleReadGps = () => {
    if (!navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const det = detectZadarZone(lat, lng);
        const sea = computeSeaMetrics(lat, lng, 15);
        setGpsState({
          lat,
          lng,
          accM: Math.round(pos.coords.accuracy),
          municipality: det.municipality,
          seaKm: sea.distanceToSeaKm,
          seaBearingDeg: sea.seaBearingDeg,
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  useEffect(() => {
    return () => {
      if (uploadedPhotoUrl) URL.revokeObjectURL(uploadedPhotoUrl);
    };
  }, [uploadedPhotoUrl]);

  const handleUploadParcelPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedPhotoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setCameraStatus('photo');
    setCameraError(null);
  };

  // Floor height math for "Pogled s 1. / 2. / 3. kata" AR Floor-View mode
  const storyStepM = config.floorHeightM + config.slabThicknessMm / 1000;
  const eyeElevationAboveGroundM = useMemo(() => {
    if (isRoofTerrace) return Number((config.floors * storyStepM + 1.85).toFixed(1));
    return Number((selectedFloor * storyStepM + 1.68).toFixed(1));
  }, [isRoofTerrace, selectedFloor, config.floors, storyStepM]);

  const heightGainOverObserverM = Number(Math.max(0, eyeElevationAboveGroundM - 1.68).toFixed(1));
  // Horizon visual shift: higher floors visually clear foreground roofs (approx 3.8% vertical lift per floor)
  const floorHorizonShiftPct = Math.min(26, heightGainOverObserverM * 2.1);

  const seaBearingDeg = gpsState?.seaBearingDeg ?? config.siteLocation?.seaBearingDeg ?? 225;
  const seaDistKm = gpsState?.seaKm ?? config.siteLocation?.distanceToSeaKm ?? 0.6;

  // Capture AR Photo Montage (Real Camera / Parcel Photo + 3D Building + Architectural Watermark!)
  const handleCaptureArPhoto = () => {
    const host = canvasHostRef.current;
    const glCanvas = rendererRef.current?.domElement;
    if (!host || !glCanvas) return;

    const outW = Math.max(1280, host.clientWidth * 2);
    const outH = Math.max(720, host.clientHeight * 2);
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    // 1. Draw real camera frame or uploaded parcel photo (object-cover crop)
    const drawCover = (src: HTMLVideoElement | HTMLImageElement, sw: number, sh: number) => {
      if (!sw || !sh) return;
      const scale = Math.max(outW / sw, outH / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(src, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
    };

    if (cameraStatus === 'photo' && bgImgRef.current) {
      drawCover(bgImgRef.current, bgImgRef.current.naturalWidth, bgImgRef.current.naturalHeight);
    } else if (cameraStatus === 'live' && videoRef.current && videoRef.current.videoWidth > 0) {
      drawCover(videoRef.current, videoRef.current.videoWidth, videoRef.current.videoHeight);
    } else {
      // Fallback Dalmatian sky-to-stone gradient
      const g = ctx.createLinearGradient(0, 0, 0, outH);
      g.addColorStop(0, '#5a8ec9');
      g.addColorStop(0.55, '#d4dfe8');
      g.addColorStop(0.56, '#798566');
      g.addColorStop(1, '#5d654e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, outW, outH);
    }

    // 2. Composite 3D WebGL building layer (or Floor-View balcony railing frame)
    if (arMode === 'place_on_parcel') {
      ctx.save();
      ctx.globalAlpha = modelOpacity;
      ctx.drawImage(glCanvas, 0, 0, outW, outH);
      ctx.restore();
    } else {
      // Subtle translucent balcony glass rail overlay in Floor-View photo
      const railTop = Math.round(outH * 0.72);
      ctx.fillStyle = 'rgba(180, 215, 235, 0.24)';
      ctx.fillRect(0, railTop, outW, outH - railTop);
      ctx.fillStyle = '#20242a';
      ctx.fillRect(0, railTop - 8, outW, 12);
    }

    // 3. Crisp architectural watermark stamp bottom-left
    const pad = 28;
    ctx.fillStyle = 'rgba(20, 20, 19, 0.82)';
    ctx.fillRect(pad, outH - 96, Math.min(outW - pad * 2, 680), 68);
    ctx.fillStyle = '#D9825B';
    ctx.fillRect(pad, outH - 96, 6, 68);
    ctx.fillStyle = '#FCFBF8';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText(`STRUKTURA 3D AR — ${config.projectName}`, pad + 20, outH - 64);
    ctx.fillStyle = '#C9C6BC';
    ctx.font = '400 16px monospace';
    const metaText =
      arMode === 'place_on_parcel'
        ? `${config.widthM.toFixed(1)}×${config.lengthM.toFixed(1)} m · ${config.floors} et. · Udaljenost ${distanceM} m · Zakret ${rotationDeg}°${gpsState ? ` · ${gpsState.lat.toFixed(4)}°N, ${gpsState.lng.toFixed(4)}°E` : ''}`
        : `Pogled: ${isRoofTerrace ? 'Krovna terasa' : selectedFloor === 0 ? 'Prizemlje' : `${selectedFloor}. kat`} (+${eyeElevationAboveGroundM} m n.t.)${headingDeg !== null ? ` · Azimut ${headingDeg}° ${getCompassDirectionHr(headingDeg)}` : ''}`;
    ctx.fillText(metaText, pad + 20, outH - 40);

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `struktura3d-ar-${arMode === 'place_on_parcel' ? 'parcela' : `kat-${selectedFloor}`}.png`;
    a.click();

    setSnapshotFlash(true);
    window.setTimeout(() => setSnapshotFlash(false), 320);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0d1016] text-[#F6F5F1] flex flex-col overflow-hidden select-none">
      {/* FULL-BLEED CAMERA / PHOTO + 3D AR STAGE */}
      <div
        className="relative flex-1 min-h-0 overflow-hidden touch-none"
        onPointerDown={(e) => {
          if (arMode !== 'place_on_parcel') return;
          dragRef.current = {
            active: true,
            x: e.clientX,
            y: e.clientY,
            startOffX: offsetXM,
            startLift: groundLiftM,
            startRot: rotationDeg,
            mode: e.shiftKey ? 'rotate' : 'move',
          };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d.active || arMode !== 'place_on_parcel') return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (d.mode === 'rotate') {
            setRotationDeg(Math.round((d.startRot + dx * 0.5 + 360) % 360));
          } else {
            const sens = Math.max(0.015, distanceM * 0.0014);
            setOffsetXM(Number(Math.max(-18, Math.min(18, d.startOffX + dx * sens)).toFixed(2)));
            setGroundLiftM(Number(Math.max(-6, Math.min(5, d.startLift - dy * sens)).toFixed(2)));
          }
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerLeave={() => {
          dragRef.current.active = false;
        }}
      >
        {/* LAYER 1: Live Rear Camera Feed */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover ${
            cameraStatus === 'live' ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* LAYER 1B: Uploaded Parcel Photo Background */}
        {cameraStatus === 'photo' && uploadedPhotoUrl && (
          <img
            ref={bgImgRef}
            src={uploadedPhotoUrl}
            alt="Fotografija parcele"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* LAYER 1C: Clean Dalmatian Field Fallback when testing on desktop without camera */}
        {cameraStatus === 'fallback' && (
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, #4b82c3 0%, #9dc1e6 42%, #dce5eb 51%, #7b8a64 52%, #5f6c4c 100%)',
            }}
          />
        )}

        {/* LAYER 2: Transparent Three.js 1:1 3D Building Overlay */}
        <div
          ref={canvasHostRef}
          style={{ opacity: arMode === 'place_on_parcel' ? modelOpacity : 0 }}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* LAYER 3: FLOOR-VIEW AR OVERLAY ("Pogled s 1. / 2. / 3. kata" — balcony glass rail + elevated horizon!) */}
        {arMode === 'floor_view' && (
          <div className="absolute inset-0 pointer-events-none flex flex-col justify-between">
            {/* Compass Tape at Top */}
            <div className="mt-16 mx-auto px-4 py-1.5 rounded-full bg-[#141413]/75 backdrop-blur-md border border-white/15 flex items-center gap-4 text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-[#D9825B] font-semibold">
                <Compass className="w-3.5 h-3.5" />
                {headingDeg !== null
                  ? `${headingDeg}° ${getCompassDirectionHr(headingDeg)}`
                  : 'Uključi kompas za azimut'}
              </span>
              <span className="w-px h-3 bg-white/20" />
              <span className="text-[#38bdf8]">
                More: {seaBearingDeg}° {getCompassDirectionHr(seaBearingDeg)} ({seaDistKm} km)
              </span>
            </div>

            {/* Simulated Elevated Horizon Sightline Guide */}
            <div
              className="relative w-full border-t border-dashed border-[#38bdf8]/80 transition-all duration-300"
              style={{ marginTop: `${Math.max(4, 24 - floorHorizonShiftPct)}%` }}
            >
              <div className="absolute left-1/2 -translate-x-1/2 -top-3 px-3 py-0.5 rounded-full bg-[#0284c7]/90 text-white text-[10.5px] font-mono whitespace-nowrap shadow">
                {isRoofTerrace
                  ? `Krovna terasa · Oko na +${eyeElevationAboveGroundM} m`
                  : selectedFloor === 0
                    ? `Prizemlje · Oko na +${eyeElevationAboveGroundM} m`
                    : `${selectedFloor}. kat · Oko na +${eyeElevationAboveGroundM} m (+${heightGainOverObserverM} m iznad tla)`}
              </div>
            </div>

            {/* Foreground Architectural Glass Balcony Balustrade & Handrail */}
            <div className="relative h-[28%] w-full">
              {/* Anthracite top handrail */}
              <div className="h-2.5 w-full bg-gradient-to-b from-[#2f353f] to-[#171a20] shadow-lg" />
              {/* Vertical glass clamps / mullions */}
              <div className="absolute inset-x-0 top-2.5 bottom-0 bg-sky-200/12 backdrop-blur-[0.6px] border-t border-white/25 flex justify-between px-[16%]">
                <div className="w-1.5 h-full bg-[#1f242c]/85" />
                <div className="w-1.5 h-full bg-[#1f242c]/85" />
                <div className="w-1.5 h-full bg-[#1f242c]/85" />
              </div>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#141413]/75 text-[10.5px] text-white/90 text-center max-w-[90%]">
                {heightGainOverObserverM <= 0.1
                  ? 'Stojiš u razini prizemlja — odaberi 1. ili 2. kat za provjeru pogleda preko susjednih krovova.'
                  : `Na visini +${eyeElevationAboveGroundM} m (${isRoofTerrace ? 'krovna terasa' : `${selectedFloor}. kat`}) gledaš +${heightGainOverObserverM} m iznad tla — prebacuješ prepreke do ${Math.round(eyeElevationAboveGroundM + 1.5)} m u daljini!`}
              </div>
            </div>
          </div>
        )}

        {/* Snapshot Camera Flash */}
        {snapshotFlash && <div className="absolute inset-0 bg-white/75 pointer-events-none z-40" />}

        {/* TOP BAR: Mode Switcher + GPS + Upload Photo + Close */}
        <div className="absolute top-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-full bg-[#141413]/82 backdrop-blur-md border border-white/15">
            <button
              type="button"
              onClick={() => setArMode('place_on_parcel')}
              className={`px-3 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition ${
                arMode === 'place_on_parcel'
                  ? 'bg-[#B8502A] text-white font-semibold'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Postavi 3D na parcelu</span>
            </button>
            <button
              type="button"
              onClick={() => setArMode('floor_view')}
              className={`px-3 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition ${
                arMode === 'floor_view'
                  ? 'bg-[#0284c7] text-white font-semibold'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Pogled s 1./2. kata</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadParcelPhoto}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-full bg-[#141413]/82 backdrop-blur-md border border-white/15 hover:bg-[#141413] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition"
              title="Učitaj vlastitu fotografiju prazne parcele iz galerije"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#D9825B]" />
              <span className="hidden sm:inline">Fotka parcele</span>
            </button>

            <button
              type="button"
              onClick={handleReadGps}
              disabled={gpsLoading}
              className={`px-2.5 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition ${
                gpsState
                  ? 'bg-[#1B6B40]/90 border-[#1B6B40] text-white'
                  : 'bg-[#141413]/82 border-white/15 text-white hover:bg-[#141413]'
              }`}
              title="Očitaj trenutni GPS na parceli"
            >
              <LocateFixed className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              <span>{gpsState ? `${gpsState.municipality.replace('k.o. ', '')} ±${gpsState.accM}m` : 'Moj GPS'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleGyro}
              className={`px-2.5 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition ${
                gyroActive
                  ? 'bg-[#B8502A] border-[#B8502A] text-white'
                  : 'bg-[#141413]/82 border-white/15 text-white hover:bg-[#141413]'
              }`}
              title="Uključi kompas i žiroskop mobitela"
            >
              <Compass className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{gyroActive ? 'Kompas ON' : 'Kompas'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-[#141413]/85 backdrop-blur-md border border-white/15 hover:bg-white hover:text-[#141413] cursor-pointer transition"
              title="Zatvori Terenski AR mod (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Camera Fallback Notice + Sync GPS Button */}
        {(cameraError || gpsState) && (
          <div className="absolute top-16 left-3 z-20 flex flex-col gap-1.5 max-w-[340px]">
            {cameraError && (
              <div className="px-3 py-1.5 rounded-[5px] bg-[#141413]/80 backdrop-blur border border-[#D9825B]/40 text-[11px] text-[#F6F5F1]">
                {cameraError}
              </div>
            )}
            {gpsState && onSyncGpsToSite && (
              <button
                type="button"
                onClick={() => {
                  onSyncGpsToSite(gpsState.lat, gpsState.lng);
                }}
                className="px-3 py-1.5 rounded-[5px] bg-[#1B6B40]/92 hover:bg-[#155a35] text-white text-[11px] font-medium text-left cursor-pointer shadow"
              >
                📍 Postavi moju GPS poziciju ({gpsState.lat.toFixed(4)}°N, {gpsState.lng.toFixed(4)}°E) kao lokaciju projekta →
              </button>
            )}
          </div>
        )}

        {/* BOTTOM AR CONTROLS DOCK */}
        <div className="absolute bottom-3 inset-x-3 z-20 flex flex-col items-center gap-2 pointer-events-none">
          {showControls && (
            <div className="pointer-events-auto w-full max-w-[640px] rounded-[8px] bg-[#141413]/84 backdrop-blur-md border border-white/15 px-4 py-3 space-y-2.5 text-xs shadow-2xl">
              {arMode === 'place_on_parcel' ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
                    <span>Povuci prstom/mišem za pomak kuće po parceli</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setArNightMode((v) => !v)}
                        className={`px-2 py-0.5 rounded-[3px] text-[10.5px] flex items-center gap-1 cursor-pointer transition ${
                          arNightMode ? 'bg-[#B8502A] text-white' : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {arNightMode ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
                        {arNightMode ? 'Noć LED' : 'Dan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOffsetXM(0);
                          setGroundLiftM(-0.4);
                          setRotationDeg(22);
                          setDistanceM(Math.round(Math.max(16, Math.max(config.widthM, config.lengthM) * 1.9)));
                        }}
                        className="px-2 py-0.5 rounded-[3px] bg-white/12 hover:bg-white/20 text-[10.5px] flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-white/75 mb-1">
                        <span>Udaljenost</span>
                        <span className="text-white font-semibold">{distanceM} m</span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={48}
                        step={0.5}
                        value={distanceM}
                        onChange={(e) => setDistanceM(Number(e.target.value))}
                        className="w-full slider-dark"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-white/75 mb-1">
                        <span className="flex items-center gap-1">
                          <RotateCw className="w-2.5 h-2.5" /> Zakret
                        </span>
                        <span className="text-white font-semibold">{rotationDeg}°</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={359}
                        step={1}
                        value={rotationDeg}
                        onChange={(e) => setRotationDeg(Number(e.target.value))}
                        className="w-full slider-dark"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-white/75 mb-1">
                        <span>Visina tla</span>
                        <span className="text-white font-semibold">{groundLiftM.toFixed(1)} m</span>
                      </div>
                      <input
                        type="range"
                        min={-5}
                        max={4}
                        step={0.1}
                        value={groundLiftM}
                        onChange={(e) => setGroundLiftM(Number(e.target.value))}
                        className="w-full slider-dark"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-white/75 mb-1">
                        <span>Prozirnost</span>
                        <span className="text-white font-semibold">{Math.round(modelOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={1}
                        step={0.05}
                        value={modelOpacity}
                        onChange={(e) => setModelOpacity(Number(e.target.value))}
                        className="w-full slider-dark"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] text-white/80">
                    Odaberi etažu za provjeru stvarnog pogleda preko okolnih krovova i prema moru:
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from({ length: config.floors }, (_, i) => {
                      const active = !isRoofTerrace && selectedFloor === i;
                      const hM = (i * storyStepM + 1.68).toFixed(1);
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setIsRoofTerrace(false);
                            setSelectedFloor(i);
                          }}
                          className={`px-3 py-1.5 rounded-[4px] text-[11px] font-medium cursor-pointer transition ${
                            active
                              ? 'bg-[#0284c7] text-white font-semibold'
                              : 'bg-white/12 text-white/85 hover:bg-white/20'
                          }`}
                        >
                          {i === 0 ? 'Prizemlje' : `${i}. kat`}{' '}
                          <span className="font-mono opacity-80">(+{hM}m)</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setIsRoofTerrace(true)}
                      className={`px-3 py-1.5 rounded-[4px] text-[11px] font-medium cursor-pointer transition ${
                        isRoofTerrace
                          ? 'bg-[#B8502A] text-white font-semibold'
                          : 'bg-white/12 text-white/85 hover:bg-white/20'
                      }`}
                    >
                      Krovna terasa{' '}
                      <span className="font-mono opacity-80">
                        (+{(config.floors * storyStepM + 1.85).toFixed(1)}m)
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Primary Action Pill: Capture AR Photo + Toggle Sliders */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className="px-3 py-2 rounded-full bg-[#141413]/85 backdrop-blur-md border border-white/15 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showControls ? 'Sakrij klizače' : 'Prikaži klizače'}</span>
            </button>
            <button
              type="button"
              onClick={handleCaptureArPhoto}
              className="px-4 py-2 rounded-full bg-[#FCFBF8] hover:bg-white text-[#141413] text-xs font-semibold flex items-center gap-2 shadow-xl cursor-pointer transition"
            >
              <Camera className="w-4 h-4 text-[#B8502A]" />
              <span>Snimi AR fotku (PNG)</span>
              <Download className="w-3.5 h-3.5 opacity-70" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
