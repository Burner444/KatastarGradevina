import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type JoineryGlbKind = 'pvc' | 'alu';

export interface CachedJoineryGlb {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  nominalW: number;
  nominalH: number;
}

const GLB_SPECS: Record<JoineryGlbKind, { url: string; nominalW: number; nominalH: number }> = {
  pvc: {
    url: '/models/pvc_prozor_deceuninck.glb',
    nominalW: 1.2,
    nominalH: 1.4,
  },
  alu: {
    url: '/models/feal_termo85_balkonska.glb',
    nominalW: 1.0,
    nominalH: 2.3,
  },
};

const cache: Partial<Record<JoineryGlbKind, CachedJoineryGlb>> = {};
let preloadPromise: Promise<boolean> | null = null;

function loadOne(loader: GLTFLoader, kind: JoineryGlbKind): Promise<void> {
  const spec = GLB_SPECS[kind];
  return new Promise((resolve) => {
    loader.load(
      spec.url,
      (gltf: GLTF) => {
        cache[kind] = {
          scene: gltf.scene,
          animations: gltf.animations ?? [],
          nominalW: spec.nominalW,
          nominalH: spec.nominalH,
        };
        resolve();
      },
      undefined,
      (err) => {
        console.warn(`[joineryGlbLoader] Failed to load ${spec.url}:`, err);
        resolve();
      },
    );
  });
}

/** Preload both Blender-exported GLB joinery models (PVC Deceuninck 76 & Feal TERMO 85). */
export function preloadJoineryGlbs(): Promise<boolean> {
  if (preloadPromise) return preloadPromise;
  const loader = new GLTFLoader();
  preloadPromise = Promise.all([loadOne(loader, 'pvc'), loadOne(loader, 'alu')]).then(
    () => Boolean(cache.pvc || cache.alu),
  );
  return preloadPromise;
}

export function getCachedJoineryGlb(kind: JoineryGlbKind): CachedJoineryGlb | undefined {
  return cache[kind];
}

export interface JoineryGlbInstance {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  frameMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export interface JoineryGlbOptions {
  clippingPlanes?: THREE.Plane[];
  isNightLed?: boolean;
  frameColorHex?: string;
  frameMap?: THREE.Texture;
  frameBumpMap?: THREE.Texture;
  frameRoughness?: number;
  frameMetalness?: number;
  glassTintHex?: string;
}

/**
 * Instantiates a cloned, scaled, and animation-ready Blender GLB window/balcony door
 * aligned with buildWindowAssembly's local space (X centered, Y = 0..height, +Z exterior).
 */
export function instantiateJoineryGlb(
  kind: JoineryGlbKind,
  targetWidthM: number,
  targetHeightM: number,
  zPos: number,
  options?: JoineryGlbOptions,
): JoineryGlbInstance | null {
  const entry = cache[kind];
  if (!entry) return null;

  const wrapper = new THREE.Group();
  wrapper.name = kind === 'alu' ? 'Feal_TERMO85_GLB' : 'PVC_Deceuninck_GLB';

  const clonedRoot = entry.scene.clone(true);
  const clonedMaterials: THREE.Material[] = [];
  const frameMaterials: THREE.MeshStandardMaterial[] = [];

  clonedRoot.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const meshName = (child.name || '').toLowerCase();
    // Only main structural frame/sash cast shadows; skip tiny gaskets/hinges/handles/glass for 3x faster shadow pass!
    const isMainFrame =
      meshName.includes('stok') ||
      meshName.includes('krilo') ||
      meshName.includes('prag') ||
      meshName.includes('okapnica');
    child.castShadow = isMainFrame;
    child.receiveShadow = isMainFrame;

    const processMat = (m: THREE.Material): THREE.Material => {
      const mc = m.clone();
      clonedMaterials.push(mc);
      if (options?.clippingPlanes && options.clippingPlanes.length > 0) {
        mc.clippingPlanes = options.clippingPlanes;
      }
      if (mc instanceof THREE.MeshStandardMaterial) {
        const lname = (mc.name || '').toLowerCase();
        const isGlass =
          lname.includes('staklo') || lname.includes('glass') || meshName.includes('staklo');
        const isKeepHardwareOrSeal =
          lname.includes('epdm') ||
          lname.includes('guma') ||
          lname.includes('poliamid') ||
          lname.includes('oznaka') ||
          lname.includes('tinta') ||
          lname.includes('celik') ||
          lname.includes('pocincan') ||
          lname.includes('eloksir') ||
          meshName.includes('brtve') ||
          meshName.includes('distancer') ||
          meshName.includes('okov') ||
          meshName.includes('pant');

        if (isGlass) {
          mc.transparent = true;
          mc.opacity = options?.isNightLed ? 0.62 : 0.34;
          mc.roughness = 0.04;
          mc.metalness = options?.isNightLed ? 0.08 : 0.16;
          mc.depthWrite = false;
          if (options?.isNightLed) {
            mc.color = new THREE.Color('#ffdaa0');
            mc.emissive = new THREE.Color('#ffad47');
            mc.emissiveIntensity = 0.78;
          } else if (options?.glassTintHex) {
            mc.color = new THREE.Color(options.glassTintHex);
          }
        } else if (!isKeepHardwareOrSeal && (options?.frameColorHex || options?.frameMap)) {
          // Recolor ALL frame/sash/glazing-bead/profile materials (PVC_Bijeli, Alu_TERMO_Antracit, etc.)
          if (options.frameMap) {
            mc.map = options.frameMap;
            mc.bumpMap = options.frameBumpMap ?? null;
            mc.bumpScale = options.frameBumpMap ? 0.015 : 0;
            mc.color = new THREE.Color('#ffffff');
          } else {
            mc.map = null;
            mc.bumpMap = null;
            mc.color = new THREE.Color(options.frameColorHex!);
          }
          if (typeof options.frameRoughness === 'number') {
            mc.roughness = options.frameRoughness;
          }
          if (typeof options.frameMetalness === 'number') {
            mc.metalness = options.frameMetalness;
          }
          mc.needsUpdate = true;
          frameMaterials.push(mc);
        }
      }
      return mc;
    };

    if (Array.isArray(child.material)) {
      child.material = child.material.map(processMat);
    } else if (child.material) {
      child.material = processMat(child.material);
    }
  });

  // Scale non-uniformly in X & Y to fit the wall opening cleanly while preserving authentic frame depth in Z
  const sx = Math.max(0.4, targetWidthM / entry.nominalW);
  const sy = Math.max(0.4, targetHeightM / entry.nominalH);
  clonedRoot.scale.set(sx, sy, 1.0);
  clonedRoot.position.set(0, 0, zPos);
  wrapper.add(clonedRoot);

  // Attach Three.js AnimationMixer playing all exported Blender tilt & turn tracks in sync
  const mixer = new THREE.AnimationMixer(clonedRoot);
  for (const clip of entry.animations) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
  }
  mixer.setTime(0);

  return {
    group: wrapper,
    mixer,
    frameMaterials,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedRoot);
      for (const m of clonedMaterials) {
        m.dispose();
      }
    },
  };
}
