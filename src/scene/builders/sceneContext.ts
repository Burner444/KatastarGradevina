import * as THREE from 'three';
import {
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  REBAR_MESHES,
  ROOF_COVERINGS,
  SOIL_CLASSES,
  WINDOW_COLORS,
  WINDOW_PROFILES,
} from '../../data/materials';
import type { CutAndFillReport } from '../../engine/cutAndFill';
import { sampleSiteElevationAtLocal } from '../../engine/geolocation';
import type { LiveVisualPatchTargets } from '../liveVisualPatch';
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  PickablePartId,
  SiteLocationConfig,
  StructuralReport,
} from '../../types/building';

export interface MakeMatOptions {
  color?: string | number;
  map?: THREE.Texture;
  bumpMap?: THREE.Texture;
  bumpScale?: number;
  envMapIntensity?: number;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  thermalU?: number;
  xrayGhost?: boolean;
  side?: THREE.Side;
  emissive?: number | string;
  emissiveIntensity?: number;
}

export interface RebarTransformEntry {
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  rot?: THREE.Euler;
}

export type PhaseAnimStyle = 'rise' | 'drop' | 'scaleY';

export interface PhaseAnimEntry {
  phase: number;
  object: THREE.Object3D;
  style: PhaseAnimStyle;
  baseY: number;
  baseScaleY: number;
}

export interface SceneBuildContext {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  visiblePhase: number;
  inspection: InspectionSettings;
  clippingPlanes: THREE.Plane[];

  // Scene hierarchy & collections
  root: THREE.Group;
  buildingRig: THREE.Group;
  floorGroups: THREE.Group[];
  floorCeilingItems: THREE.Object3D[][];
  roofGroup: THREE.Group;
  simulationGroup: THREE.Group;
  pickableMeshes: THREE.Object3D[];
  interiorLights: THREE.PointLight[];
  windParticles: THREE.Mesh[];
  stressPulses: THREE.Mesh[];
  waterBumpTextures: THREE.CanvasTexture[];
  staticDisposableTextures: THREE.Texture[];
  joineryMixers: THREE.AnimationMixer[];
  joineryDisposers: Array<() => void>;
  companionDisposers: Array<() => void>;
  rebarTransforms: RebarTransformEntry[];
  phaseAnimEntries: PhaseAnimEntry[];
  livePatchTargets: LiveVisualPatchTargets;

  // Mode flags
  isXray: boolean;
  isThermal: boolean;
  isNightLed: boolean;
  activeClips: THREE.Plane[];

  // Catalog specs
  soil: (typeof SOIL_CLASSES)[BuildingConfig['soilClass']];
  masonry: (typeof MASONRY_CATALOG)[BuildingConfig['masonry']];
  roofCover: (typeof ROOF_COVERINGS)[BuildingConfig['roofCovering']];
  winProfile: (typeof WINDOW_PROFILES)[BuildingConfig['windowProfile']];
  glazing: (typeof GLAZINGS)[BuildingConfig['glazing']];
  winColor: (typeof WINDOW_COLORS)[BuildingConfig['windowColor']];
  hvac: (typeof HVAC_SYSTEMS)[BuildingConfig['hvacSystem']];
  showSolarPv: boolean;
  rebarMeshSpec: (typeof REBAR_MESHES)[BuildingConfig['foundationRebarMesh']];

  // Dimensions & derived metrics
  W: number;
  L: number;
  wallT: number;
  slabT: number;
  floorH: number;
  storyStep: number;
  basementH: number;
  raftT: number;
  xpsT: number;
  facadeInsT: number;
  eaveY: number;
  pitchRad: number;
  overhang: number;
  roofRidgeRise: number;
  lwW: number;
  lwL: number;
  lwSide: 'east' | 'west';
  hasComplexCompanions: boolean;
  complexMaxExtent: number;
  cutFill: CutAndFillReport;

  // Shared materials
  matConcrete: THREE.MeshStandardMaterial;
  matBlinding: THREE.MeshStandardMaterial;
  matGravel: THREE.MeshStandardMaterial;
  matRebar: THREE.MeshStandardMaterial;
  matWaterproof: THREE.MeshStandardMaterial;
  matXps: THREE.MeshStandardMaterial;
  matMasonry: THREE.MeshStandardMaterial;
  matPartition: THREE.MeshStandardMaterial;
  matTimber: THREE.MeshStandardMaterial;
  matRoofIns: THREE.MeshStandardMaterial;
  matRoofCover: THREE.MeshStandardMaterial;
  matFacadeIns: THREE.MeshStandardMaterial;
  matFacadeFinish: THREE.MeshStandardMaterial;
  matPlinth: THREE.MeshStandardMaterial;
  matStoneFacade: THREE.MeshStandardMaterial;
  matWindowFrame: THREE.MeshStandardMaterial;
  matGlass: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

  // Helpers
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  makeMat: (opts: MakeMatOptions) => THREE.MeshStandardMaterial;
  tagPickable: (
    obj: THREE.Object3D,
    part: PickablePartId,
    meta?: {
      targetId?: string;
      instanceKey?: string;
      highlightRoot?: THREE.Object3D;
      facadeSide?: 'south' | 'north' | 'east' | 'west';
      facadeSpan?: number;
      facadeFloor?: number;
      preserveExisting?: boolean;
    },
  ) => void;
  addRebarRod: (x: number, y: number, z: number, sx: number, sy: number, sz: number) => void;
  registerPhaseAnim: (phase: number, object: THREE.Object3D, style?: PhaseAnimStyle) => void;
}

/** Computes terrain surface elevation Y(x, z) — uses real DEM heightmap when siteLocation is set */
export function terrainElevationAt(
  x: number,
  z: number,
  slopeDeg: number,
  dir: 'north_south' | 'east_west',
  siteLocation?: SiteLocationConfig,
): number {
  if (siteLocation) {
    return sampleSiteElevationAtLocal(x, z, siteLocation);
  }
  const rad = (slopeDeg * Math.PI) / 180;
  // North is -Z, South is +Z. Uphill at -Z (North) or -X (West)
  const axisCoord = dir === 'north_south' ? -z : -x;
  return Math.tan(rad) * axisCoord;
}
