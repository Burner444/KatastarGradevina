import * as THREE from 'three';
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  StructuralReport,
} from '../types/building';
import { buildBuildingScene } from './buildBuilding3D';
import { createSkyEnvironmentRig } from './skyEnvironment';
import { computeSolarState } from './solar';

export type VideoTourModeId = 'turntable_360' | 'day_to_night_led' | 'drone_reveal';
export type VideoAspectId = 'landscape_16_9' | 'reels_9_16';

export interface VideoTourConfig {
  mode: VideoTourModeId;
  aspect: VideoAspectId;
  durationSec: 8 | 10 | 12;
  fps: 30;
  includeWatermark: boolean;
}

export interface VideoTourProgress {
  frame: number;
  totalFrames: number;
  elapsedSec: number;
  durationSec: number;
  pct: number;
  phaseLabel: string;
}

export interface VideoTourResult {
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  durationSec: number;
  sizeBytes: number;
  mode: VideoTourModeId;
  aspect: VideoAspectId;
}

export const VIDEO_TOUR_MODES: { id: VideoTourModeId; label: string; desc: string }[] = [
  {
    id: 'turntable_360',
    label: '360° Orbitalni obilazak',
    desc: 'Glatki puni krug oko vile i bazena — idealno za Njuškalo i investitore',
  },
  {
    id: 'day_to_night_led',
    label: 'Dan → Zlatni sat → Noć LED',
    desc: 'Filmski prijelaz sunca i paljenje bazenske i fasadne LED rasvjete',
  },
  {
    id: 'drone_reveal',
    label: 'Dron prelet (Bazen → Panorama)',
    desc: 'Niski filmski početak uz bazen uz podizanje u ptičju perspektivu',
  },
];

export function resolveVideoDimensions(aspect: VideoAspectId): { width: number; height: number } {
  return aspect === 'reels_9_16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

export function pickSupportedVideoMime(): { mimeType: string; extension: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm' };
  }
  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, extension: c.ext };
      }
    } catch {
      // continue
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

/**
 * Computes smooth cinematic camera pose along normalized progress t in [0..1]
 */
export function evaluateTourCameraFrame(
  t: number,
  mode: VideoTourModeId,
  config: BuildingConfig,
  totalHeightM: number,
): { pos: [number, number, number]; target: [number, number, number]; sunHour: number; nightBlend: number } {
  const maxSpan = Math.max(config.widthM, config.lengthM, totalHeightM * 1.4);
  const midY = Math.max(2.1, totalHeightM * 0.4);
  const poolOff = config.hasPool ? (config.poolWidthM ?? 4.0) * 0.35 : 0;
  // Smooth ease-in-out
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  if (mode === 'day_to_night_led') {
    const startAngle = 0.55;
    const endAngle = startAngle + Math.PI * 0.92;
    const ang = startAngle + (endAngle - startAngle) * ease;
    const radius = maxSpan * 1.48;
    const camY = Math.max(4.0, totalHeightM * 0.62) + Math.sin(t * Math.PI) * 1.4;
    const sunHour = 12.2 + t * 9.3; // 12:12 -> 21:30!
    const nightBlend = Math.max(0, Math.min(1, (t - 0.64) / 0.16));
    return {
      pos: [Math.sin(ang) * radius, camY, Math.cos(ang) * radius + poolOff],
      target: [0, midY * 0.88, poolOff * 0.4],
      sunHour,
      nightBlend,
    };
  }

  if (mode === 'drone_reveal') {
    const ang = -0.35 + ease * 1.15;
    const radius = maxSpan * (1.05 + ease * 0.92);
    const camY = 2.0 + ease * Math.max(10.5, totalHeightM * 1.65);
    return {
      pos: [Math.sin(ang) * radius, camY, Math.cos(ang) * radius + poolOff + 1.8],
      target: [0, midY * (0.95 - ease * 0.3), poolOff * 0.35],
      sunHour: 18.6, // Golden Hour!
      nightBlend: 0,
    };
  }

  // Default: smooth 360° Turntable orbit
  const ang = 0.58 + t * Math.PI * 2;
  const radius = maxSpan * 1.54;
  const camY = Math.max(4.4, totalHeightM * 0.68);
  return {
    pos: [Math.sin(ang) * radius, camY, Math.cos(ang) * radius + poolOff * 0.3],
    target: [0, midY * 0.85, poolOff * 0.2],
    sunHour: 17.8,
    nightBlend: 0,
  };
}

/**
 * Records a smooth 3D architectural turntable / day-to-night LED video directly in the browser
 * (0 server cost, native MP4 on Safari/macOS or VP9 WEBM on Chrome/Firefox).
 */
export async function record3DVideoTour(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  baseInspection: InspectionSettings,
  tourCfg: VideoTourConfig,
  onProgress?: (p: VideoTourProgress) => void,
  signal?: AbortSignal,
): Promise<VideoTourResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Preglednik ne podržava MediaRecorder snimanje videa.');
  }

  const { width, height } = resolveVideoDimensions(tourCfg.aspect);
  const { mimeType, extension } = pickSupportedVideoMime();

  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d')!;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#c6d9ea', 0.0014);

  const dayInspection: InspectionSettings = {
    ...baseInspection,
    viewMode: 'realistic',
    nightMode: false,
    walkthroughActive: false,
    showTerrain: true,
    showEnvironment: true,
    showFurniture: true,
    showSunHeatmap: false,
  };

  let activeBuilt = buildBuildingScene(config, structural, physics, 8, dayInspection, []);
  scene.add(activeBuilt.root);
  let swappedToNight = false;

  const skyRig = createSkyEnvironmentRig(scene);
  const initSolar = computeSolarState(17.8, 'summer', config.climateZone, 46, config.siteLocation);
  skyRig.updateSun(initSolar.position, initSolar.elevationDeg, false, false);
  scene.environment = skyRig.rebuildEnvironment(renderer, false);

  const hemi = new THREE.HemisphereLight('#d6e8ff', '#807464', 0.8);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffe4c2', 2.4);
  sun.position.set(...initSolar.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shadowSpan = Math.max(24, Math.max(config.widthM, config.lengthM) * 2.1);
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(
    tourCfg.aspect === 'reels_9_16' ? 48 : 38,
    width / height,
    0.25,
    800,
  );

  // Start MediaRecorder on composited 2D canvas stream
  const stream = outCanvas.captureStream(tourCfg.fps);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: tourCfg.aspect === 'reels_9_16' ? 6_500_000 : 8_000_000,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Greška u MediaRecorder snimanju.'));
  });

  const totalFrames = tourCfg.durationSec * tourCfg.fps;
  const frameIntervalMs = 1000 / tourCfg.fps;
  const grossAreaM2 = Math.round(config.widthM * config.lengthM * config.floors);
  const locLabel = config.siteLocation?.name ?? 'Zadar · Dalmacija';

  recorder.start(250);

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        recorder.stop();
        throw new Error('Snimanje videa je prekinuto.');
      }

      const t0Frame = performance.now();
      const t = f / Math.max(1, totalFrames - 1);
      const pose = evaluateTourCameraFrame(t, tourCfg.mode, config, activeBuilt.totalHeightM);

      // Swap scene to full Night LED mode seamlessly during Day -> Night LED tour!
      if (tourCfg.mode === 'day_to_night_led' && pose.nightBlend > 0.35 && !swappedToNight) {
        swappedToNight = true;
        scene.remove(activeBuilt.root);
        activeBuilt.dispose();
        activeBuilt = buildBuildingScene(
          config,
          structural,
          physics,
          8,
          { ...dayInspection, nightMode: true, sunHour: 21.3 },
          [],
        );
        scene.add(activeBuilt.root);
        scene.environment = skyRig.rebuildEnvironment(renderer, true);
        scene.fog = new THREE.FogExp2('#0b1324', 0.0022);
      }

      // Update Sun, Sky & Water ripple
      const sState = computeSolarState(
        pose.sunHour,
        'summer',
        config.climateZone,
        46,
        config.siteLocation,
      );
      const isNight = swappedToNight;
      skyRig.updateSun(sState.position, sState.elevationDeg, isNight, false);
      skyRig.updateClouds(1 / tourCfg.fps);

      const sunPos: [number, number, number] = isNight ? [-32, 28, -24] : sState.position;
      sun.position.set(sunPos[0], sunPos[1], sunPos[2]);
      sun.color.set(isNight ? '#7da5e0' : sState.sunColorHex);
      sun.intensity = isNight ? 0.65 : Math.max(1.2, sState.sunIntensity * 1.12);
      hemi.intensity = isNight ? 0.55 : sState.hemiIntensity;

      activeBuilt.interiorLights.forEach((l) => {
        l.intensity = isNight ? 2.4 : sState.interiorLampIntensity * 1.25;
      });
      activeBuilt.waterBumpTextures.forEach((tex) => {
        tex.offset.x = (tex.offset.x + 0.003) % 1;
        tex.offset.y = (tex.offset.y + 0.002) % 1;
      });

      camera.position.set(...pose.pos);
      camera.lookAt(...pose.target);

      renderer.render(scene, camera);

      // Composite 3D frame + sleek Porsche Architectural Cinema Watermark onto stream canvas
      outCtx.drawImage(glCanvas, 0, 0, width, height);
      if (tourCfg.includeWatermark) {
        // Subtle bottom gradient scrim
        const grad = outCtx.createLinearGradient(0, height - 115, 0, height);
        grad.addColorStop(0, 'rgba(10,12,16,0)');
        grad.addColorStop(1, 'rgba(10,12,16,0.72)');
        outCtx.fillStyle = grad;
        outCtx.fillRect(0, height - 115, width, 115);

        // Top-left brand badge
        outCtx.fillStyle = 'rgba(14,16,20,0.68)';
        outCtx.fillRect(24, 22, 166, 30);
        outCtx.fillStyle = '#D4522E';
        outCtx.fillRect(24, 22, 4, 30);
        outCtx.fillStyle = '#FFFFFF';
        outCtx.font = '700 13px -apple-system, BlinkMacSystemFont, sans-serif';
        outCtx.fillText('STRUKTURA 3D', 38, 41);

        // Bottom-left project title & specs
        outCtx.fillStyle = '#FFFFFF';
        outCtx.font = '700 24px -apple-system, BlinkMacSystemFont, sans-serif';
        outCtx.fillText((config.projectName || 'Moderna Vila').toUpperCase(), 28, height - 46);
        outCtx.fillStyle = 'rgba(255,255,255,0.78)';
        outCtx.font = '500 13px monospace';
        outCtx.fillText(`${locLabel} · ${grossAreaM2} m² BGP · ${config.floors} etaže`, 28, height - 22);
      }

      if (f % 5 === 0 || f === totalFrames - 1) {
        onProgress?.({
          frame: f + 1,
          totalFrames,
          elapsedSec: Number(((f + 1) / tourCfg.fps).toFixed(1)),
          durationSec: tourCfg.durationSec,
          pct: Math.round(((f + 1) / totalFrames) * 100),
          phaseLabel:
            isNight
              ? 'Snimam noćnu LED rasvjetu i tirkizni bazen...'
              : tourCfg.mode === 'day_to_night_led'
                ? 'Snimam prijelaz Dan → Zlatni sat...'
                : 'Snimam glatki 3D video obilazak...',
        });
      }

      // Pace stream cleanly near real-time 30 FPS so video playback speed matches durationSec!
      const elapsedFrame = performance.now() - t0Frame;
      const waitMs = Math.max(4, frameIntervalMs - elapsedFrame);
      await new Promise((r) => window.setTimeout(r, waitMs));
    }

    recorder.stop();
    const blob = await stoppedPromise;
    const objectUrl = URL.createObjectURL(blob);

    return {
      blob,
      objectUrl,
      mimeType,
      extension,
      width,
      height,
      durationSec: tourCfg.durationSec,
      sizeBytes: blob.size,
      mode: tourCfg.mode,
      aspect: tourCfg.aspect,
    };
  } finally {
    stream.getTracks().forEach((tr) => tr.stop());
    skyRig.dispose();
    activeBuilt.dispose();
    renderer.dispose();
  }
}
