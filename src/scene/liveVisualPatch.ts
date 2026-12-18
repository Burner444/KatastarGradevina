import * as THREE from 'three';
import { WINDOW_COLORS, WINDOW_PROFILES } from '../data/materials';
import type { BuildingConfig, FacadeSide } from '../types/building';
import {
  getFacadeRenderTexture,
  getWoodJoineryBumpTexture,
  getWoodJoineryTexture,
} from './textures';

export interface LiveSlidingSashTarget {
  openingId: string;
  sashGroup: THREE.Group;
  maxTravel: number;
}

export interface LiveShadingTarget {
  kind: 'alu_shutters' | 'raffstore';
  /** For alu_shutters: single curtain group scaled in Y from topY downward; for raffstore: group whose children are slats */
  group: THREE.Group;
  maxDropH: number;
  topY: number;
}

export interface LiveNightLedRig {
  facadeGroup?: THREE.Group;
  facadeWarmMats: THREE.MeshStandardMaterial[];
  facadeBeamMat?: THREE.MeshBasicMaterial;
  facadeLights: THREE.PointLight[];
  poolWaterMat?: THREE.MeshPhysicalMaterial;
  poolLight?: THREE.PointLight;
  gardenGlowMat?: THREE.MeshStandardMaterial;
}

export interface LiveOpeningDragEntry {
  openingId: string;
  winAssembly: THREE.Object3D;
  hitBox: THREE.Object3D;
  side: FacadeSide;
  wallSpanM: number;
  baseCenterOffset: number;
  rotY: number;
}

export interface LiveDragTargets {
  poolGroup?: THREE.Group;
  poolBaseX?: number;
  poolBaseZ?: number;
  garageGroup?: THREE.Group;
  garageBaseZ?: number;
  openingDragEntries: LiveOpeningDragEntry[];
}

export interface LiveVisualPatchTargets {
  facadeFinishMat: THREE.MeshStandardMaterial;
  windowFrameMat: THREE.MeshStandardMaterial;
  glbFrameMaterials: THREE.MeshStandardMaterial[];
  interiorWallMaterials: THREE.MeshStandardMaterial[];
  slidingSashes: LiveSlidingSashTarget[];
  shadingTargets: LiveShadingTarget[];
  nightLedRig: LiveNightLedRig;
  dragTargets: LiveDragTargets;
}

/**
 * Produces a deterministic structural fingerprint of BuildingConfig that EXCLUDES
 * fast visual-only properties (facade color, window color, interior wall paint,
 * shading drop %, sliding-wall open %, night LED Kelvin/zones).
 *
 * Whenever ONLY those visual properties change, this key stays identical so
 * Viewport3D skips full buildBuildingScene() and runs applyLiveVisualPatch() in ~0.1 ms!
 */
export function buildSceneStructureKey(config: BuildingConfig): string {
  const normalizedOpenings = config.floorplan.openings.map((op) => ({
    id: op.id,
    side: op.side,
    positionRatio: op.positionRatio,
    widthM: op.widthM,
    heightM: op.heightM,
    sillHeightM: op.sillHeightM,
    kind: op.kind,
    floors: op.floors,
    // slideOpenRatio intentionally excluded -> handled in 0.1 ms live patch!
  }));

  const stripped = {
    ...config,
    facadeColorHex: '__live__',
    windowColor: '__live__',
    interiorWallColorHex: '__live__',
    shadingDropRatio: 0,
    nightLighting: undefined,
    floorplan: {
      ...config.floorplan,
      openings: normalizedOpenings,
    },
  };
  return JSON.stringify(stripped);
}

/**
 * Resolves architectural Kelvin light palette for Night LED mode.
 */
export function getNightKelvinPalette(kelvin: 2700 | 3000 | 4000 = 2700) {
  if (kelvin === 4000) {
    return {
      lens: '#eef6ff',
      emissive: '#cde6ff',
      beam: '#d8ecff',
      point: '#dff0ff',
      gardenLens: '#f0f7ff',
      gardenEmissive: '#cfe7ff',
    };
  }
  if (kelvin === 3000) {
    return {
      lens: '#ffefd0',
      emissive: '#ffc470',
      beam: '#ffd494',
      point: '#ffc87a',
      gardenLens: '#fff4d6',
      gardenEmissive: '#ffc875',
    };
  }
  return {
    lens: '#ffe4b5',
    emissive: '#ff9d3b',
    beam: '#ffb354',
    point: '#ffa84a',
    gardenLens: '#fff4d6',
    gardenEmissive: '#ffae42',
  };
}

/**
 * Applies fast 0.1 ms visual/transform patches directly onto the live Three.js scene
 * with ZERO geometry rebuild or disposal!
 */
export function applyLiveVisualPatch(
  targets: LiveVisualPatchTargets,
  config: BuildingConfig,
  opts: { isNightLed: boolean; isThermal: boolean; isXray: boolean },
): void {
  const { isNightLed, isThermal, isXray } = opts;

  // 1. Facade Render Color (0.1 ms texture swap!)
  if (!isThermal && !isXray) {
    const nextTex = getFacadeRenderTexture(
      config.facadeColorHex,
      config.facadeInsulation === 'ventilated_hpl',
      1.6,
      1.6,
    );
    if (targets.facadeFinishMat.map !== nextTex) {
      targets.facadeFinishMat.map = nextTex;
      targets.facadeFinishMat.needsUpdate = true;
    }
  }

  // 2. Joinery Frame Color & Wood PBR Finish (both procedural frames & ALL Blender GLB frames!)
  if (!isThermal && !isXray) {
    const winColor = WINDOW_COLORS[config.windowColor];
    const winProfile = WINDOW_PROFILES[config.windowProfile];
    const isWood = config.windowColor === 'golden_oak' || config.windowColor === 'dark_walnut';
    const woodMap = isWood
      ? getWoodJoineryTexture(
          winColor.hex,
          config.windowColor === 'golden_oak' ? '#5c3614' : '#26160c',
        )
      : null;
    const woodBump = isWood ? getWoodJoineryBumpTexture() : null;
    const roughness = isWood ? 0.52 : winProfile.material === 'ALU' ? 0.24 : 0.44;
    const metalness = isWood ? 0.06 : winProfile.material === 'ALU' ? 0.82 : 0.16;

    const patchFrameMat = (m: THREE.MeshStandardMaterial) => {
      if (woodMap) {
        m.map = woodMap;
        m.bumpMap = woodBump;
        m.bumpScale = 0.015;
        m.color.set('#ffffff');
      } else {
        m.map = null;
        m.bumpMap = null;
        m.bumpScale = 0;
        m.color.set(winColor.hex);
      }
      m.roughness = roughness;
      m.metalness = metalness;
      m.needsUpdate = true;
    };

    patchFrameMat(targets.windowFrameMat);
    for (let i = 0; i < targets.glbFrameMaterials.length; i++) {
      patchFrameMat(targets.glbFrameMaterials[i]);
    }
  }

  // 3. Interior Plaster Wall Paint Color
  if (!isThermal && !isXray) {
    const intHex = config.interiorWallColorHex ?? '#f3f1eb';
    for (let i = 0; i < targets.interiorWallMaterials.length; i++) {
      targets.interiorWallMaterials[i].color.set(intHex);
    }
  }

  // 4. Live Sliding Glass Wall Leaf Position (0..100% glide along track!)
  if (targets.slidingSashes.length > 0) {
    const ratioById = new Map<string, number>();
    for (const op of config.floorplan.openings) {
      ratioById.set(op.id, Math.min(1, Math.max(0, op.slideOpenRatio ?? 0)));
    }
    for (let i = 0; i < targets.slidingSashes.length; i++) {
      const s = targets.slidingSashes[i];
      const r = ratioById.get(s.openingId) ?? 0;
      s.sashGroup.position.x = -s.maxTravel * r;
    }
  }

  // 5. Live External Shading Drop (ALU Shutters & Raffstore 0..100%)
  const dropRatio = Math.min(1, Math.max(0, config.shadingDropRatio ?? 0.22));
  for (let i = 0; i < targets.shadingTargets.length; i++) {
    const st = targets.shadingTargets[i];
    if (st.kind === 'alu_shutters') {
      const show = dropRatio > 0.02;
      st.group.visible = show;
      if (show) {
        st.group.scale.y = dropRatio;
        st.group.position.y = st.topY;
      }
    } else {
      // Raffstore: toggle pre-built horizontal louvre slats & tilt angle in 0.01 ms!
      const total = st.group.children.length;
      const visibleCount = dropRatio <= 0.02 ? 0 : Math.max(1, Math.round(total * dropRatio));
      const tilt = 0.35 + dropRatio * 0.45;
      for (let c = 0; c < total; c++) {
        const slat = st.group.children[c];
        slat.visible = c < visibleCount;
        slat.rotation.x = tilt;
      }
    }
  }

  // 6. Night LED Lighting Zones & Kelvin Color Temperature (2700K / 3000K / 4000K)
  const nl = targets.nightLedRig;
  const kelvin = config.nightLighting?.kelvin ?? 2700;
  const palette = getNightKelvinPalette(kelvin);
  const facadeOn = isNightLed && (config.nightLighting?.facadeLed ?? true);
  const poolOn = isNightLed && (config.nightLighting?.poolLed ?? true);
  const gardenOn = isNightLed && (config.nightLighting?.gardenBollards ?? true);

  if (nl.facadeGroup) {
    nl.facadeGroup.visible = facadeOn;
  }
  for (let i = 0; i < nl.facadeWarmMats.length; i++) {
    nl.facadeWarmMats[i].color.set(palette.lens);
    nl.facadeWarmMats[i].emissive.set(palette.emissive);
  }
  if (nl.facadeBeamMat) {
    nl.facadeBeamMat.color.set(palette.beam);
  }
  for (let i = 0; i < nl.facadeLights.length; i++) {
    nl.facadeLights[i].color.set(palette.point);
    nl.facadeLights[i].visible = facadeOn;
  }
  if (nl.poolWaterMat) {
    nl.poolWaterMat.color.set(poolOn ? '#22e4f0' : '#1fa3c7');
    nl.poolWaterMat.emissive.set(poolOn ? '#0ea5c6' : '#000000');
    nl.poolWaterMat.emissiveIntensity = poolOn ? 1.2 : 0;
    nl.poolWaterMat.opacity = poolOn ? 0.86 : 0.66;
    nl.poolWaterMat.envMapIntensity = poolOn ? 1.2 : 2.25;
  }
  if (nl.poolLight) {
    nl.poolLight.visible = poolOn;
  }
  if (nl.gardenGlowMat) {
    nl.gardenGlowMat.color.set(palette.gardenLens);
    nl.gardenGlowMat.emissive.set(palette.gardenEmissive);
    nl.gardenGlowMat.emissiveIntensity = gardenOn ? 2.6 : 0.2;
  }
}
