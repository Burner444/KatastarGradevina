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
} from '../data/materials';
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  PickablePartId,
  StructuralReport,
} from '../types/building';
import { computeCutAndFillReport } from '../engine/cutAndFill';
import { buildDimensionLines3D } from './buildDimensionLines3D';
import { buildXrayMepSystems, type XrayMepMetrics } from './buildXrayMep3D';
import type { LiveVisualPatchTargets } from './liveVisualPatch';
import { buildFloorsAndFacade, buildGarageWingAndChimney } from './builders/facadeBuilder';
import { buildGardenAndExterior } from './builders/gardenBuilder';
import { buildComplexCompanions, buildMultiUnitArchitecture } from './builders/multiUnitBuilder';
import {
  terrainElevationAt,
  type MakeMatOptions,
  type PhaseAnimEntry,
  type PhaseAnimStyle,
  type RebarTransformEntry,
  type SceneBuildContext,
} from './builders/sceneContext';
import {
  buildFoundationsAndWaterproofing,
  buildInstancedRebarAndSimulations,
  buildRoofSection,
} from './builders/structureBuilder';
import { buildTerrainSection } from './builders/terrainBuilder';
import {
  getClayBrickTexture,
  getCltTimberTexture,
  getConcreteBlockTexture,
  getConcreteTexture,
  getDryStoneWallTexture,
  getFacadeBumpTexture,
  getFacadeRenderTexture,
  getInsulationTexture,
  getRoofBumpTexture,
  getRoofCoveringTexture,
  getSteelSandwichTexture,
  getTimberFrameTexture,
  getTimberTexture,
  getWoodJoineryBumpTexture,
  getWoodJoineryTexture,
  getYtongTexture,
} from './textures';
import { uValueToThermalColor } from './thermalColors';

export { terrainElevationAt };

export interface BuiltSceneHandles {
  root: THREE.Group;
  buildingRig: THREE.Group;
  floorGroups: THREE.Group[]; // index 0..floors-1 for seismic drift & dollhouse cut!
  floorCeilingItems: THREE.Object3D[][]; // slab + interior ceiling + fixtures per floor for Dollhouse cut
  roofGroup: THREE.Group;
  simulationGroup: THREE.Group;
  pickableMeshes: THREE.Object3D[];
  interiorLights: THREE.PointLight[];
  windParticles: THREE.Mesh[];
  stressPulses: THREE.Mesh[];
  waterBumpTextures: THREE.CanvasTexture[];
  joineryMixers: THREE.AnimationMixer[];
  xrayLayerGroups?: {
    rebar?: THREE.Object3D;
    heating?: THREE.Object3D;
    water?: THREE.Object3D;
    drainage?: THREE.Object3D;
    solar?: THREE.Object3D;
  };
  xrayMepMetrics?: XrayMepMetrics;
  totalHeightM: number;
  /** Live 0.1 ms visual/transform patch targets (recolor, shading drop, sliding leaf, night LED without scene rebuild!) */
  livePatchTargets: LiveVisualPatchTargets;
  /** Live 3D architectural dimension lines group (toggled in 0 ms via Kote switch!) */
  dimensionsGroup?: THREE.Group;
  /** Per-phase 3D object registry for smooth step-by-step rise/drop/grow animations */
  phaseAnimEntries: PhaseAnimEntry[];
  dispose: () => void;
}

/**
 * Modular 3D Architectural & Engineering Scene Orchestrator.
 * Composes terrain, foundations/structure/roof, facade/openings/interiors,
 * Mediterranean garden/exterior, multi-unit/complex architecture, and 3D X-Ray MEP.
 */
export function buildBuildingScene(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  visiblePhase: number, // 0..8
  inspection: InspectionSettings,
  clippingPlanes: THREE.Plane[],
): BuiltSceneHandles {
  const root = new THREE.Group();
  const buildingRig = new THREE.Group();
  buildingRig.position.set(config.buildingOffsetX ?? 0, 0, config.buildingOffsetZ ?? 0);
  if (!config.siteLocation && config.buildingRotationOffsetDeg) {
    buildingRig.rotation.y = -(config.buildingRotationOffsetDeg * Math.PI) / 180;
  }
  root.add(buildingRig);

  const floorGroups: THREE.Group[] = [];
  const floorCeilingItems: THREE.Object3D[][] = [];
  const roofGroup = new THREE.Group();
  const simulationGroup = new THREE.Group();
  const pickableMeshes: THREE.Object3D[] = [];
  const interiorLights: THREE.PointLight[] = [];
  const windParticles: THREE.Mesh[] = [];
  const stressPulses: THREE.Mesh[] = [];
  const waterBumpTextures: THREE.CanvasTexture[] = [];
  const staticDisposableTextures: THREE.Texture[] = [];
  const joineryMixers: THREE.AnimationMixer[] = [];
  const joineryDisposers: Array<() => void> = [];
  const companionDisposers: Array<() => void> = [];
  const rebarTransforms: RebarTransformEntry[] = [];
  const phaseAnimEntries: PhaseAnimEntry[] = [];
  const registerPhaseAnim = (
    phase: number,
    object: THREE.Object3D,
    style: PhaseAnimStyle = 'rise',
  ) => {
    phaseAnimEntries.push({
      phase,
      object,
      style,
      baseY: object.position.y,
      baseScaleY: object.scale.y,
    });
  };
  const livePatchTargets: LiveVisualPatchTargets = {
    facadeFinishMat: null as unknown as THREE.MeshStandardMaterial,
    windowFrameMat: null as unknown as THREE.MeshStandardMaterial,
    glbFrameMaterials: [],
    interiorWallMaterials: [],
    slidingSashes: [],
    shadingTargets: [],
    nightLedRig: {
      facadeWarmMats: [],
      facadeLights: [],
    },
    dragTargets: {
      openingDragEntries: [],
    },
  };

  const tagPickable = (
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
  ) => {
    const highlightRoot = meta?.highlightRoot ?? obj;
    const instanceKey = meta?.instanceKey ?? meta?.targetId ?? part;
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        if (meta?.preserveExisting && child.userData.pickPart) return;
        child.userData.pickPart = part;
        if (meta?.targetId !== undefined) {
          child.userData.pickTargetId = meta.targetId;
        }
        if (meta?.facadeSide !== undefined) {
          child.userData.facadeSide = meta.facadeSide;
        }
        if (meta?.facadeSpan !== undefined) {
          child.userData.facadeSpan = meta.facadeSpan;
        }
        if (meta?.facadeFloor !== undefined) {
          child.userData.facadeFloor = meta.facadeFloor;
        }
        child.userData.pickInstanceKey = instanceKey;
        child.userData.highlightRoot = highlightRoot;
        if (!pickableMeshes.includes(child)) {
          pickableMeshes.push(child);
        }
      }
    });
  };

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const addRebarRod = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    rebarTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      scale: new THREE.Vector3(sx, sy, sz),
    });
  };

  const isXray = inspection.viewMode === 'xray_rebar';
  const isThermal = inspection.viewMode === 'thermal';
  const isNightLed = Boolean(inspection.nightMode) && !isXray && !isThermal;
  const activeClips = inspection.viewMode === 'section' ? clippingPlanes : [];

  const soil = SOIL_CLASSES[config.soilClass];
  const masonry = MASONRY_CATALOG[config.masonry];
  const roofCover = ROOF_COVERINGS[config.roofCovering];
  const winProfile = WINDOW_PROFILES[config.windowProfile];
  const glazing = GLAZINGS[config.glazing];
  const winColor = WINDOW_COLORS[config.windowColor];
  const hvac = HVAC_SYSTEMS[config.hvacSystem];
  const showSolarPv = hvac.hasSolarPv || Boolean(config.solarEv?.enabled);
  const rebarMeshSpec = REBAR_MESHES[config.foundationRebarMesh];

  const W = config.widthM;
  const L = config.lengthM;
  const wallT = masonry.thicknessMm / 1000;
  const slabT = config.slabThicknessMm / 1000;
  const floorH = config.floorHeightM;
  const storyStep = floorH + slabT;
  const basementH = config.hasBasement ? 2.65 : 0;
  const raftT = config.foundationType === 'strip' ? 0.25 : config.raftThicknessMm / 1000;
  const xpsT = config.foundationXpsThicknessMm / 1000;
  const facadeInsT =
    visiblePhase >= 7 && config.facadeInsulation !== 'none'
      ? config.facadeInsulationThicknessMm / 1000
      : 0;
  const eaveY = config.floors * storyStep;
  const pitchRad = ((config.roofShape === 'flat' ? 2 : config.roofPitchDeg) * Math.PI) / 180;
  const overhang = 0.6;
  const lwW = config.hasLWing ? Math.min(W * 0.55, config.lWingWidthM ?? 4.8) : 0;
  const lwL = config.hasLWing ? config.lWingLengthM ?? 4.5 : 0;
  const lwSide = config.lWingSide ?? 'east';
  const hasComplexCompanions = Boolean(config.complexBuildings && config.complexBuildings.length > 0);
  const complexMaxExtent = hasComplexCompanions
    ? Math.max(
        ...config.complexBuildings!.map((c) =>
          Math.max(Math.abs(c.offsetX) + c.widthM / 2 + 12, Math.abs(c.offsetZ) + c.lengthM / 2 + 15),
        ),
      )
    : 0;
  const cutFill = computeCutAndFillReport(config);

  // Material factory respecting X-Ray, Thermal & Section Clipping
  const makeMat = (opts: MakeMatOptions): THREE.MeshStandardMaterial => {
    const matOpts: THREE.MeshStandardMaterialParameters = {
      roughness: opts.roughness ?? 0.85,
      metalness: opts.metalness ?? 0.04,
      side: opts.side ?? THREE.DoubleSide,
      clippingPlanes: activeClips,
      clipShadows: true,
    };

    if (isThermal && opts.thermalU !== undefined) {
      matOpts.color = uValueToThermalColor(opts.thermalU);
      matOpts.emissive = uValueToThermalColor(opts.thermalU);
      matOpts.emissiveIntensity = 0.22;
      matOpts.roughness = 0.65;
    } else if (isXray && opts.xrayGhost) {
      matOpts.color = new THREE.Color('#64748b');
      matOpts.transparent = true;
      matOpts.opacity = 0.16;
      matOpts.depthWrite = false;
      matOpts.roughness = 0.3;
    } else {
      matOpts.color = new THREE.Color(opts.color ?? '#cccccc');
      if (opts.map) matOpts.map = opts.map;
      if (opts.bumpMap) {
        matOpts.bumpMap = opts.bumpMap;
        matOpts.bumpScale = opts.bumpScale ?? 0.03;
      }
      if (opts.envMapIntensity !== undefined) {
        matOpts.envMapIntensity = opts.envMapIntensity;
      }
      if (opts.transparent) {
        matOpts.transparent = true;
        matOpts.opacity = opts.opacity ?? 0.5;
      }
      if (opts.emissive !== undefined) {
        matOpts.emissive = new THREE.Color(opts.emissive);
        matOpts.emissiveIntensity = opts.emissiveIntensity ?? 0.3;
      }
    }

    return trackMat(new THREE.MeshStandardMaterial(matOpts));
  };

  // Shared PBR architectural materials
  const matConcrete = makeMat({
    map: getConcreteTexture('#9ca2a9', 2, 2),
    color: '#c2c7cd',
    roughness: 0.9,
    thermalU: isThermal ? Math.min(1.4, physics.uWall * 2.4) : undefined,
    xrayGhost: true,
  });

  const matBlinding = makeMat({
    color: '#7e8388',
    roughness: 0.95,
    thermalU: physics.uFloor,
    xrayGhost: true,
  });

  const matGravel = makeMat({
    color: '#7c786e',
    roughness: 1.0,
    thermalU: 0.2,
    xrayGhost: true,
  });

  const matRebar = trackMat(
    new THREE.MeshStandardMaterial({
      color: isXray ? '#e07838' : '#4a4e54',
      emissive: isXray ? '#b8502a' : '#000000',
      emissiveIntensity: isXray ? 0.55 : 0,
      metalness: 0.82,
      roughness: 0.28,
      clippingPlanes: activeClips,
    }),
  );

  const matWaterproof = makeMat({
    color: config.waterproofing === 'sika_fpo' ? '#d4b44a' : '#1b1d20',
    roughness: 0.35,
    metalness: 0.1,
    thermalU: physics.uFloor,
    xrayGhost: true,
  });

  const matXps = makeMat({
    map: getInsulationTexture('xps', 3, 2),
    color: '#ffffff',
    roughness: 0.72,
    thermalU: physics.uFloor,
    xrayGhost: true,
  });

  const masonryTex =
    masonry.category === 'clay_brick'
      ? getClayBrickTexture(masonry.colorHex, 1.3, 1.3)
      : masonry.category === 'aac_ytong'
        ? getYtongTexture(1.1, 1.1)
        : masonry.category === 'concrete_block'
          ? getConcreteBlockTexture(1.3, 1.3)
          : masonry.category === 'clt_timber'
            ? getCltTimberTexture(1.3, 1.3)
            : masonry.category === 'timber_frame'
              ? getTimberFrameTexture(1.3, 1.3)
              : masonry.category === 'steel_pir'
                ? getSteelSandwichTexture(1.6, 1.6)
                : getConcreteTexture(masonry.colorHex, 1.2, 1.2);

  const matMasonry = makeMat({
    map: masonryTex,
    color: '#ffffff',
    roughness: masonry.category === 'steel_pir' ? 0.42 : 0.92,
    metalness: masonry.category === 'steel_pir' ? 0.48 : 0.04,
    thermalU: physics.uWall,
    xrayGhost: true,
  });

  const matPartition = makeMat({
    color: config.partitionWall === 'knauf_w112' ? '#e2e6eb' : '#d8c5b6',
    roughness: 0.85,
    thermalU: 0.22,
    xrayGhost: true,
  });

  const matTimber = makeMat({
    map: getTimberTexture(1, 3),
    color: '#e6c59c',
    roughness: 0.82,
    thermalU: physics.uRoof,
    xrayGhost: true,
  });

  const matRoofIns = makeMat({
    map: getInsulationTexture(config.roofInsulation === 'bachl_pir' ? 'xps' : 'rockwool', 3, 3),
    color: config.roofInsulation === 'knauf_glass_wool' ? '#c8a86b' : '#ffffff',
    roughness: 0.92,
    thermalU: physics.uRoof,
    xrayGhost: true,
  });

  const matRoofCover = makeMat({
    map: getRoofCoveringTexture(roofCover.pattern, roofCover.colorHex, 5, 4),
    bumpMap: getRoofBumpTexture(roofCover.pattern, 5, 4),
    bumpScale: roofCover.pattern === 'standing_seam' ? 0.045 : 0.07,
    color: '#ffffff',
    roughness: roofCover.pattern === 'standing_seam' ? 0.32 : 0.72,
    metalness: roofCover.pattern === 'standing_seam' ? 0.65 : 0.06,
    envMapIntensity: roofCover.pattern === 'standing_seam' ? 1.35 : 0.85,
    thermalU: physics.uRoof,
    xrayGhost: true,
  });

  const facadeInsTex =
    config.facadeInsulation === 'rockwool_frontrock' || config.facadeInsulation === 'ventilated_hpl'
      ? getInsulationTexture('rockwool', 1.4, 1.4)
      : config.facadeInsulation === 'eps_graphite_031' ||
          config.facadeInsulation === 'baumit_open_reflect'
        ? getInsulationTexture('eps_graphite', 1.4, 1.4)
        : getInsulationTexture('eps_white', 1.4, 1.4);

  const matFacadeIns = makeMat({
    map: facadeInsTex,
    color: '#ffffff',
    roughness: 0.9,
    thermalU: physics.uWall,
    xrayGhost: true,
  });

  const matFacadeFinish = makeMat({
    map: getFacadeRenderTexture(
      config.facadeColorHex,
      config.facadeInsulation === 'ventilated_hpl',
      1.6,
      1.6,
    ),
    bumpMap: getFacadeBumpTexture(config.facadeInsulation === 'ventilated_hpl', 1.6, 1.6),
    bumpScale: config.facadeInsulation === 'ventilated_hpl' ? 0.035 : 0.018,
    color: '#ffffff',
    roughness: config.facadeInsulation === 'ventilated_hpl' ? 0.42 : 0.84,
    envMapIntensity: config.facadeInsulation === 'ventilated_hpl' ? 1.1 : 0.65,
    thermalU: physics.uWall,
    xrayGhost: true,
  });

  const matPlinth = makeMat({
    map: getDryStoneWallTexture(2.5, 1),
    color: '#d4cfc5',
    roughness: 0.88,
    thermalU: Math.min(1.2, physics.uWall * 1.45),
    xrayGhost: true,
  });

  const stoneAccentTex = getDryStoneWallTexture(2.4, 1.8);
  const matStoneFacade = makeMat({
    map: stoneAccentTex,
    bumpMap: stoneAccentTex,
    bumpScale: 0.042,
    color: '#ebe3d5',
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.72,
    thermalU: physics.uWall,
    xrayGhost: true,
  });

  const isWoodWindowColor =
    config.windowColor === 'golden_oak' || config.windowColor === 'dark_walnut';
  const woodJoineryMap = isWoodWindowColor
    ? getWoodJoineryTexture(
        winColor.hex,
        config.windowColor === 'golden_oak' ? '#5c3614' : '#26160c',
      )
    : undefined;
  const woodJoineryBump = isWoodWindowColor ? getWoodJoineryBumpTexture() : undefined;

  const matWindowFrame = makeMat({
    color: isWoodWindowColor ? '#ffffff' : winColor.hex,
    map: woodJoineryMap,
    bumpMap: woodJoineryBump,
    bumpScale: isWoodWindowColor ? 0.015 : 0,
    roughness: isWoodWindowColor ? 0.52 : winProfile.material === 'ALU' ? 0.24 : 0.44,
    metalness: isWoodWindowColor ? 0.06 : winProfile.material === 'ALU' ? 0.82 : 0.16,
    envMapIntensity: isWoodWindowColor ? 0.85 : winProfile.material === 'ALU' ? 1.65 : 1.0,
    thermalU: Math.min(1.45, physics.uWindow * 1.15),
    xrayGhost: true,
  });

  const matGlass = isThermal
    ? makeMat({
        thermalU: physics.uWindow,
        transparent: false,
      })
    : trackMat(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(isNightLed ? '#ffdaa0' : glazing.tintHex),
          emissive: new THREE.Color(isNightLed ? '#ffad47' : '#000000'),
          emissiveIntensity: isNightLed ? 0.82 : 0,
          transparent: true,
          opacity: isXray ? 0.12 : isNightLed ? 0.8 : 0.36,
          roughness: 0.05,
          metalness: isNightLed ? 0.08 : 0.22,
          envMapIntensity: isNightLed ? 1.1 : 2.15,
          side: THREE.DoubleSide,
          clippingPlanes: activeClips,
        }),
      );

  livePatchTargets.facadeFinishMat = matFacadeFinish;
  livePatchTargets.windowFrameMat = matWindowFrame;

  const ctx: SceneBuildContext = {
    config,
    structural,
    physics,
    visiblePhase,
    inspection,
    clippingPlanes,
    root,
    buildingRig,
    floorGroups,
    floorCeilingItems,
    roofGroup,
    simulationGroup,
    pickableMeshes,
    interiorLights,
    windParticles,
    stressPulses,
    waterBumpTextures,
    staticDisposableTextures,
    joineryMixers,
    joineryDisposers,
    companionDisposers,
    rebarTransforms,
    phaseAnimEntries,
    livePatchTargets,
    isXray,
    isThermal,
    isNightLed,
    activeClips,
    soil,
    masonry,
    roofCover,
    winProfile,
    glazing,
    winColor,
    hvac,
    showSolarPv,
    rebarMeshSpec,
    W,
    L,
    wallT,
    slabT,
    floorH,
    storyStep,
    basementH,
    raftT,
    xpsT,
    facadeInsT,
    eaveY,
    pitchRad,
    overhang,
    roofRidgeRise: 0.45,
    lwW,
    lwL,
    lwSide,
    hasComplexCompanions,
    complexMaxExtent,
    cutFill,
    matConcrete,
    matBlinding,
    matGravel,
    matRebar,
    matWaterproof,
    matXps,
    matMasonry,
    matPartition,
    matTimber,
    matRoofIns,
    matRoofCover,
    matFacadeIns,
    matFacadeFinish,
    matPlinth,
    matStoneFacade,
    matWindowFrame,
    matGlass,
    trackGeom,
    trackMat,
    makeMat,
    tagPickable,
    addRebarRod,
    registerPhaseAnim,
  };

  // 1. Terrain, excavation pit, satellite orthophoto, Adriatic Sea & OSM/DGU neighbors
  buildTerrainSection(ctx);

  // 2. Foundations, piles, retaining walls, waterproofing & XPS
  buildFoundationsAndWaterproofing(ctx);

  // 3. Floor-by-floor masonry/structure, slabs, openings/GLB joinery, ETICS facade & interior furniture
  buildFloorsAndFacade(ctx);

  // 4. Complete 3D roof system (gable/hip/mono/flat + Velux + Solar PV)
  buildRoofSection(ctx);

  // 5. Attached garage, L-shape architectural wing, Benkovac stone accents & chimney/fireplace
  buildGarageWingAndChimney(ctx);

  // 6. Outdoor heat pump, patio, pool, pergola, turnkey Mediterranean garden & site road/fence/trees
  buildGardenAndExterior(ctx);

  // 7. Multi-unit staircase cores, elevator shaft, garage ramp & multi-building complex companions
  buildMultiUnitArchitecture(ctx);
  buildComplexCompanions(ctx, buildBuildingScene);

  // 8. Instanced B500B rebar & live 3D snow/wind simulations
  const rebarMeshObj = buildInstancedRebarAndSimulations(ctx);

  // 9. 3D X-Ray MEP installations (underfloor heating, heat pump, water, drainage/bio-tank, solar/battery/EV)
  let xrayLayerGroups: BuiltSceneHandles['xrayLayerGroups'];
  let xrayMepMetrics: XrayMepMetrics | undefined;
  if (isXray || inspection.viewMode === 'section') {
    const mep = buildXrayMepSystems({
      config,
      W,
      L,
      wallT,
      slabT,
      floorH,
      storyStep,
      raftT,
      basementH,
      facadeInsT,
      eaveY,
      ridgeY: eaveY + ctx.roofRidgeRise,
      visiblePhase,
      isXray,
      isSection: inspection.viewMode === 'section',
      xrayLayers: inspection.xrayLayers,
      activeClips,
      terrainYAt: (x, z) =>
        terrainElevationAt(x, z, config.terrainSlopeDeg, config.slopeDirection, config.siteLocation),
      trackGeom,
      trackMat,
    });
    buildingRig.add(mep.heatingGroup);
    buildingRig.add(mep.waterGroup);
    buildingRig.add(mep.drainageGroup);
    buildingRig.add(mep.solarGroup);
    xrayMepMetrics = mep.metrics;
    xrayLayerGroups = {
      rebar: rebarMeshObj,
      heating: mep.heatingGroup,
      water: mep.waterGroup,
      drainage: mep.drainageGroup,
      solar: mep.solarGroup,
    };
  } else if (rebarMeshObj) {
    xrayLayerGroups = { rebar: rebarMeshObj };
  }

  const totalHeightM = eaveY + ctx.roofRidgeRise;

  // 10. Live 3D Architectural Dimension & Parcel Setback Lines (toggled in 0 ms via "Kote" button!)
  const dimensionsGroup = buildDimensionLines3D({
    config,
    eaveY,
    ridgeY: totalHeightM,
    facadeInsT,
    trackGeom,
    trackMat,
    disposableTextures: staticDisposableTextures,
  });
  buildingRig.add(dimensionsGroup);

  return {
    root,
    buildingRig,
    floorGroups,
    floorCeilingItems,
    roofGroup,
    simulationGroup,
    pickableMeshes,
    interiorLights,
    windParticles,
    stressPulses,
    waterBumpTextures,
    joineryMixers,
    xrayLayerGroups,
    xrayMepMetrics,
    totalHeightM,
    livePatchTargets,
    dimensionsGroup,
    phaseAnimEntries,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of waterBumpTextures) t.dispose();
      for (const t of staticDisposableTextures) t.dispose();
      for (const fn of joineryDisposers) fn();
      for (const fn of companionDisposers) fn();
    },
  };
}
