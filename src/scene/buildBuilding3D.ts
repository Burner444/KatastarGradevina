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
import {
  computeCutAndFillReport,
  evaluateCarved3DMeshVertexY,
} from '../engine/cutAndFill';
import { inferRoomKind } from '../engine/floorplanRooms';
import {
  computeGupParcelMetrics,
  insetPolygonM,
  sampleSiteElevationAtLocal,
} from '../engine/geolocation';
import { analyzeSeaViewByFloor, worldToLocalPoint } from '../engine/neighbors';
import { getOrLoadOrthophotoTexture } from './orthophoto';
import type {
  BuildingConfig,
  FacadeSide,
  FloorplanOpening,
  InspectionSettings,
  PhysicsReport,
  PickablePartId,
  SiteLocationConfig,
  StructuralReport,
} from '../types/building';
import {
  createWaterRippleBumpTexture,
  getAsphaltTexture,
  getClayBrickTexture,
  getCltTimberTexture,
  getConcreteBlockTexture,
  getConcreteTexture,
  getCompassRoseTexture,
  getContactAoTexture,
  getDryStoneWallTexture,
  getFacadeBumpTexture,
  getFacadeRenderTexture,
  getGarageDoorTexture,
  getInsulationTexture,
  getLimestonePavingTexture,
  getPoolMosaicTexture,
  getRoofBumpTexture,
  getRoofCoveringTexture,
  getSolarPanelTexture,
  getSteelSandwichTexture,
  getTerrainGrassTexture,
  getTimberFrameTexture,
  getTimberTexture,
  getYtongTexture,
} from './textures';
import { uValueToThermalColor } from './thermalColors';
import { instantiateJoineryGlb, type JoineryGlbKind } from './joineryGlbLoader';
import { buildXrayMepSystems, type XrayMepMetrics } from './buildXrayMep3D';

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
  dispose: () => void;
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

/**
 * Helper to create a 3D wall mesh (extruded Shape with real rectangular cutouts for openings)
 * spanning horizontal width `span` (centered at X=0), height `height` (Y from 0..height),
 * thickness `thick` (Z from -thick/2..+thick/2).
 */
function createWallWithOpeningsGeometry(
  span: number,
  height: number,
  thick: number,
  openings: { centerOffset: number; width: number; height: number; sill: number }[],
): THREE.ExtrudeGeometry {
  const half = span / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, height);
  shape.lineTo(-half, height);
  shape.closePath();

  for (const op of openings) {
    const w = Math.min(op.width, span - 0.6);
    const xMin = Math.max(-half + 0.25, Math.min(half - 0.25 - w, op.centerOffset - w / 2));
    const xMax = xMin + w;
    const yMin = Math.max(0.02, op.sill);
    const yMax = Math.min(height - 0.18, yMin + op.height);
    if (yMax - yMin < 0.25 || xMax - xMin < 0.25) continue;

    const hole = new THREE.Path();
    hole.moveTo(xMin, yMin);
    hole.lineTo(xMax, yMin);
    hole.lineTo(xMax, yMax);
    hole.lineTo(xMin, yMax);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
    steps: 1,
  });
  // Center thickness along Z and normalize UVs to meters!
  geom.translate(0, 0, -thick / 2);
  geom.computeVertexNormals();
  return geom;
}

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
  root.add(buildingRig);

  const floorGroups: THREE.Group[] = [];
  const floorCeilingItems: THREE.Object3D[][] = [];
  const roofGroup = new THREE.Group();
  const simulationGroup = new THREE.Group();
  const pickableMeshes: THREE.Object3D[] = [];
  const interiorLights: THREE.PointLight[] = [];
  const windParticles: THREE.Mesh[] = [];
  const stressPulses: THREE.Mesh[] = [];

  const tagPickable = (obj: THREE.Object3D, part: PickablePartId) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.userData.pickPart = part;
        pickableMeshes.push(child);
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

  const isXray = inspection.viewMode === 'xray_rebar';
  const isThermal = inspection.viewMode === 'thermal';
  const isNightLed = Boolean(inspection.nightMode) && !isXray && !isThermal;
  const activeClips =
    inspection.viewMode === 'section' ? clippingPlanes : [];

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

  // Material factory respecting X-Ray, Thermal & Section Clipping!
  const waterBumpTextures: THREE.CanvasTexture[] = [];
  const staticDisposableTextures: THREE.Texture[] = [];
  const joineryMixers: THREE.AnimationMixer[] = [];
  const joineryDisposers: Array<() => void> = [];
  const makeMat = (opts: {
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
  }): THREE.MeshStandardMaterial => {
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

  // Shared materials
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
    map: getInsulationTexture(
      config.roofInsulation === 'bachl_pir' ? 'xps' : 'rockwool',
      3,
      3,
    ),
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
      : config.facadeInsulation === 'eps_graphite_031' || config.facadeInsulation === 'baumit_open_reflect'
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

  // Authentic Dalmatian Benkovac cut-stone cladding material for villa facade accents!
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

  const matWindowFrame = makeMat({
    color: winColor.hex,
    roughness: winProfile.material === 'ALU' ? 0.24 : 0.44,
    metalness: winProfile.material === 'ALU' ? 0.82 : 0.16,
    envMapIntensity: winProfile.material === 'ALU' ? 1.65 : 1.0,
    thermalU: Math.min(1.45, physics.uWindow * 1.15),
    xrayGhost: true,
  });

  const matGlass = isThermal
    ? makeMat({
        thermalU: physics.uWindow,
        transparent: false,
      })
    : trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(isNightLed ? '#ffdaa0' : glazing.tintHex),
          emissive: new THREE.Color(isNightLed ? '#ffad47' : '#000000'),
          emissiveIntensity: isNightLed ? 0.82 : 0,
          transparent: true,
          opacity: isXray ? 0.12 : isNightLed ? 0.8 : 0.34,
          roughness: 0.03,
          metalness: isNightLed ? 0.06 : 0.18,
          reflectivity: 0.98,
          ior: 1.52,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: isNightLed ? 1.15 : 2.45,
          side: THREE.DoubleSide,
          clippingPlanes: activeClips,
        }),
      );

  // =========================================================================
  // 0. SLOPED 3D TERRAIN WITH REAL EXCAVATION PIT & SUBSOIL STRATA
  // =========================================================================
  const hasComplexCompanions = Boolean(config.complexBuildings && config.complexBuildings.length > 0);
  const complexMaxExtent = hasComplexCompanions
    ? Math.max(
        ...config.complexBuildings!.map((c) =>
          Math.max(Math.abs(c.offsetX) + c.widthM / 2 + 12, Math.abs(c.offsetZ) + c.lengthM / 2 + 15),
        ),
      )
    : 0;

  const cutFill = computeCutAndFillReport(config);

  if (inspection.showTerrain) {
    const terrainSize = Math.max(Math.max(W, L) * 3.1, complexMaxExtent * 2.15);
    const segs = hasComplexCompanions ? 68 : 72;
    const terrainGeo = trackGeom(
      new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs),
    );
    terrainGeo.rotateX(-Math.PI / 2);

    const ORTHO_SPAN_M = 185;
    const siteCfg = config.siteLocation;
    const orthoMode = siteCfg ? (siteCfg.terrainTextureMode ?? 'orthophoto') : 'grass';
    const useOrtho = Boolean(siteCfg && orthoMode !== 'grass' && !isThermal && !isXray);
    const orthoTexture =
      useOrtho && siteCfg
        ? getOrLoadOrthophotoTexture(
            siteCfg.lat,
            siteCfg.lng,
            siteCfg.buildingRotationDeg,
            orthoMode === 'map' ? 'map' : 'orthophoto',
            siteCfg.orthophotoOpacity ?? 0.95,
            ORTHO_SPAN_M,
          )
        : null;

    const posAttr = terrainGeo.attributes.position;
    const uvAttr = terrainGeo.attributes.uv;
    const vColors = new Float32Array(posAttr.count * 3);
    const colBase = new THREE.Color('#ffffff');
    const colCutKarst = new THREE.Color(
      config.soilClass === 'A' ? '#c8c0b2' : config.soilClass === 'B' ? '#b3a38c' : '#8d755c',
    );
    const colFillTampon = new THREE.Color('#cfc9be');
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const carved = evaluateCarved3DMeshVertexY(vx, vz, config, visiblePhase);
      posAttr.setY(i, carved.y);

      // Subtle vertex tinting where Dalmatian karst rock is carved or tampon fill is compacted
      tmpCol.copy(colBase);
      if (!isThermal && !isXray && visiblePhase >= 1) {
        if (carved.cutDepthM > 0.22) {
          const blend = Math.min(0.88, (carved.cutDepthM - 0.22) / 1.35);
          tmpCol.lerp(colCutKarst, blend);
        } else if (carved.fillDepthM > 0.28) {
          const blend = Math.min(0.42, (carved.fillDepthM - 0.28) / 1.6);
          tmpCol.lerp(colFillTampon, blend);
        }
      }
      vColors[i * 3] = tmpCol.r;
      vColors[i * 3 + 1] = tmpCol.g;
      vColors[i * 3 + 2] = tmpCol.b;

      // Exact 1:1 georeferenced planar UVs when real Satellite Orthophoto or Map is active
      if (useOrtho && uvAttr) {
        uvAttr.setXY(i, 0.5 + vx / ORTHO_SPAN_M, 0.5 - vz / ORTHO_SPAN_M);
      }
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    terrainGeo.computeVertexNormals();
    if (useOrtho && uvAttr) {
      uvAttr.needsUpdate = true;
    }

    const terrainMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: orthoTexture ?? getTerrainGrassTexture(soil.colorHex),
        color: isThermal ? '#14172b' : isXray ? '#252a33' : useOrtho ? '#ffffff' : '#c6d1bc',
        vertexColors: !isThermal && !isXray,
        roughness: useOrtho ? 0.94 : 0.96,
        metalness: 0.0,
        transparent: isXray,
        opacity: isXray ? 0.28 : 1.0,
        side: THREE.DoubleSide,
        clippingPlanes: activeClips,
      }),
    );

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    root.add(terrainMesh);

    // Earth soil-strata block skirt under terrain edges for architectural cutaway look
    const skirtDepth = 5.5;
    const skirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isThermal ? '#0e1120' : soil.subsoilHex,
        roughness: 1,
        transparent: isXray,
        opacity: isXray ? 0.18 : 0.95,
        side: THREE.DoubleSide,
      }),
    );
    const halfT = terrainSize / 2;
    const makeSkirtSide = (zEdge: number) => {
      const s = new THREE.Shape();
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const px = -halfT + (i / steps) * terrainSize;
        const py = terrainElevationAt(
          px,
          zEdge,
          config.terrainSlopeDeg,
          config.slopeDirection,
          config.siteLocation,
        );
        if (i === 0) s.moveTo(0, py);
        else s.lineTo((i / steps) * terrainSize, py);
      }
      s.lineTo(terrainSize, -skirtDepth);
      s.lineTo(0, -skirtDepth);
      s.closePath();
      return trackGeom(new THREE.ShapeGeometry(s));
    };

    if (!useOrtho) {
      const skirtN = new THREE.Mesh(makeSkirtSide(-halfT), skirtMat);
      skirtN.position.set(-halfT, 0, -halfT);
      root.add(skirtN);

      const skirtS = new THREE.Mesh(makeSkirtSide(halfT), skirtMat);
      skirtS.position.set(-halfT, 0, halfT);
      root.add(skirtS);
    }

    // REAL GEOLOCATION OVERLAY: Cadastral Parcel Boundary (Rectangle OR Exact Irregular Polygon!), GUP Setback Line, 3D North Compass & Adriatic Sea Horizon!
    if (config.siteLocation) {
      const site = config.siteLocation;
      const gup = computeGupParcelMetrics(config, site);
      const pHalfW = Math.min(halfT - 0.6, site.parcelWidthM / 2);
      const pHalfD = Math.min(halfT - 0.6, site.parcelDepthM / 2);
      const hasCustomPoly = Boolean(site.parcelPolygonWorldM && site.parcelPolygonWorldM.length >= 3);

      const outerPolyLocal: [number, number][] = hasCustomPoly
        ? site.parcelPolygonWorldM!.map(([we, ws]) =>
            worldToLocalPoint(we, ws, site.buildingRotationDeg),
          )
        : [
            [-pHalfW, -pHalfD],
            [pHalfW, -pHalfD],
            [pHalfW, pHalfD],
            [-pHalfW, pHalfD],
          ];

      const insetPolyLocal: [number, number][] = hasCustomPoly
        ? insetPolygonM(
            site.parcelPolygonWorldM!,
            site.setbackM,
            site.roadEdgeIndex ?? 0,
            site.roadSetbackM ?? 5.0,
          ).map(([we, ws]) => worldToLocalPoint(we, ws, site.buildingRotationDeg))
        : (() => {
            const sbHW = Math.max(2, pHalfW - site.setbackM);
            const sbHD = Math.max(2, pHalfD - site.setbackM);
            return [
              [-sbHW, -sbHD],
              [sbHW, -sbHD],
              [sbHW, sbHD],
              [-sbHW, sbHD],
            ];
          })();

      const makePolyContourLoop = (
        polyPts: [number, number][],
        yOff: number,
        colorHex: string,
      ) => {
        const loopPts: THREE.Vector3[] = [];
        const segPerEdge = 10;
        for (let i = 0; i < polyPts.length; i++) {
          const [x0, z0] = polyPts[i];
          const [x1, z1] = polyPts[(i + 1) % polyPts.length];
          for (let s = 0; s < segPerEdge; s++) {
            const t = s / segPerEdge;
            const px = x0 + (x1 - x0) * t;
            const pz = z0 + (z1 - z0) * t;
            const py =
              terrainElevationAt(px, pz, config.terrainSlopeDeg, config.slopeDirection, site) +
              yOff;
            loopPts.push(new THREE.Vector3(px, py, pz));
          }
        }
        if (loopPts.length > 0) loopPts.push(loopPts[0].clone());
        const geo = trackGeom(new THREE.BufferGeometry().setFromPoints(loopPts));
        const mat = trackMat(new THREE.LineBasicMaterial({ color: colorHex }));
        return new THREE.Line(geo, mat);
      };

      // 1. Copper cadastral boundary contour + survey corner posts (međaši) at every vertex!
      root.add(makePolyContourLoop(outerPolyLocal, 0.16, '#B8502A'));
      const postGeo = trackGeom(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 8));
      const postMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#B8502A', roughness: 0.55, metalness: 0.25 }),
      );
      outerPolyLocal.forEach(([cx, cz]) => {
        const cy = terrainElevationAt(cx, cz, config.terrainSlopeDeg, config.slopeDirection, site);
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(cx, cy + 0.35, cz);
        root.add(post);
      });

      // 2. GUP Zadar inward-offset setback polygon (3m neighbor / 5m road frontage)
      if (insetPolyLocal.length >= 3) {
        root.add(
          makePolyContourLoop(
            insetPolyLocal,
            0.14,
            gup.setbackPass ? '#1B6B40' : '#B42318',
          ),
        );
      }

      // 3. 3D Ground True North Compass Arrow outside parcel corner
      const compX = Math.max(-halfT + 2.4, -pHalfW - 2.4);
      const compZ = Math.max(-halfT + 2.4, -pHalfD + 2.2);
      const compY =
        terrainElevationAt(compX, compZ, config.terrainSlopeDeg, config.slopeDirection, site) +
        0.18;
      const compassGroup = new THREE.Group();
      compassGroup.position.set(compX, compY, compZ);
      // True North in local space is localAz = -buildingRotationDeg
      // Three.js rotation.y rotates -Z counter-clockwise; clockwise azimuth localAz = -rot means rotation.y = +rotRad
      compassGroup.rotation.y = (site.buildingRotationDeg * Math.PI) / 180;

      const ringMesh = new THREE.Mesh(
        trackGeom(new THREE.RingGeometry(0.95, 1.08, 28)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: '#53524D',
            roughness: 0.7,
            side: THREE.DoubleSide,
          }),
        ),
      );
      ringMesh.rotation.x = -Math.PI / 2;
      compassGroup.add(ringMesh);

      const arrowShape = new THREE.Shape();
      arrowShape.moveTo(0, 1.35);
      arrowShape.lineTo(0.36, -0.35);
      arrowShape.lineTo(0, -0.1);
      arrowShape.lineTo(-0.36, -0.35);
      arrowShape.closePath();
      const arrowMesh = new THREE.Mesh(
        trackGeom(new THREE.ShapeGeometry(arrowShape)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: '#B8502A',
            roughness: 0.45,
            side: THREE.DoubleSide,
          }),
        ),
      );
      arrowMesh.rotation.x = -Math.PI / 2;
      arrowMesh.position.y = 0.03;
      compassGroup.add(arrowMesh);
      root.add(compassGroup);

      // 4. Adriatic Sea / Zadarski kanal Horizon & Ugljan/Pašman Island Silhouette (coastal Zadar!)
      if (!isThermal && !isXray && site.distanceToSeaKm <= 6.5) {
        const seaLocalAzRad = ((site.seaBearingDeg - site.buildingRotationDeg) * Math.PI) / 180;
        const seaGroup = new THREE.Group();
        // Place sea group rotated so its local -Z points toward the true sea direction
        seaGroup.rotation.y = -seaLocalAzRad;

        // Sea level sits below site elevation (scaled cleanly for visual depth)
        const seaY = -Math.min(8.5, Math.max(2.2, site.elevationM * 0.16));
        const seaStart = useOrtho ? ORTHO_SPAN_M / 2 - 4 : halfT + 4.5;
        const seaDepth = 82;
        const seaWidth = 220;

        const seaMesh = new THREE.Mesh(
          trackGeom(new THREE.PlaneGeometry(seaWidth, seaDepth)),
          trackMat(
            new THREE.MeshPhysicalMaterial({
              color: '#3c7fa6',
              roughness: 0.18,
              metalness: 0.12,
              transparent: true,
              opacity: 0.84,
              side: THREE.DoubleSide,
            }),
          ),
        );
        seaMesh.rotation.x = -Math.PI / 2;
        seaMesh.position.set(0, seaY, -(seaStart + seaDepth / 2));
        seaGroup.add(seaMesh);

        // Distant Ugljan / Pašman karst island silhouette across Zadar Channel
        const islandShape = new THREE.Shape();
        islandShape.moveTo(-66, 0);
        islandShape.quadraticCurveTo(-48, 4.2, -30, 2.8);
        islandShape.quadraticCurveTo(-12, 6.4, 8, 5.2);
        islandShape.quadraticCurveTo(26, 3.6, 44, 5.8);
        islandShape.quadraticCurveTo(58, 2.5, 70, 0);
        islandShape.closePath();

        const islandMesh = new THREE.Mesh(
          trackGeom(new THREE.ShapeGeometry(islandShape)),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: '#8f9aa3',
              roughness: 0.95,
              transparent: true,
              opacity: 0.72,
              side: THREE.DoubleSide,
            }),
          ),
        );
        islandMesh.position.set(0, seaY - 0.1, -(seaStart + seaDepth - 2));
        seaGroup.add(islandMesh);

        root.add(seaGroup);
      }

      // 4b. EXTENDED 185×185 m GEOREFERENCED ORTHOPHOTO / CONTEXT TERRAIN APRON
      if (
        !isThermal &&
        !isXray &&
        (useOrtho || (site.showNeighborsIn3D !== false && (site.neighborBuildings?.length ?? 0) > 0))
      ) {
        const apronGeo = trackGeom(new THREE.PlaneGeometry(ORTHO_SPAN_M, ORTHO_SPAN_M, 42, 42));
        apronGeo.rotateX(-Math.PI / 2);
        const aPos = apronGeo.attributes.position;
        const aUv = apronGeo.attributes.uv;
        for (let i = 0; i < aPos.count; i++) {
          const ax = aPos.getX(i);
          const az = aPos.getZ(i);
          let ay = terrainElevationAt(ax, az, config.terrainSlopeDeg, config.slopeDirection, site);
          // Drop inner apron cleanly beneath the detailed excavation terrain to prevent z-fighting
          if (Math.abs(ax) < halfT - 1.4 && Math.abs(az) < halfT - 1.4) {
            ay -= 1.8;
          } else {
            ay -= 0.04;
          }
          aPos.setY(i, ay);
          if (useOrtho && aUv) {
            aUv.setXY(i, 0.5 + ax / ORTHO_SPAN_M, 0.5 - az / ORTHO_SPAN_M);
          }
        }
        apronGeo.computeVertexNormals();
        if (useOrtho && aUv) aUv.needsUpdate = true;

        const apronMesh = new THREE.Mesh(
          apronGeo,
          trackMat(
            new THREE.MeshStandardMaterial({
              map: orthoTexture ?? undefined,
              color: useOrtho ? '#ffffff' : '#E2DFD7',
              roughness: 0.96,
              metalness: 0.0,
              transparent: !useOrtho,
              opacity: useOrtho ? 1.0 : 0.8,
              polygonOffset: true,
              polygonOffsetFactor: 2,
              polygonOffsetUnits: 2,
              side: THREE.DoubleSide,
            }),
          ),
        );
        apronMesh.receiveShadow = true;
        root.add(apronMesh);
      }

      // 5. REAL OPENSTREETMAP 3D NEIGHBOR BUILDINGS ONLY (never render invented/synthetic fallback boxes!)
      if (
        site.showNeighborsIn3D !== false &&
        site.neighborSource === 'osm-overpass' &&
        site.neighborBuildings &&
        site.neighborBuildings.length > 0 &&
        !isThermal
      ) {
        const neighborsGroup = new THREE.Group();
        const seaViewFloor0 = analyzeSeaViewByFloor(config, site)[0];
        const groundBlockers = new Set(seaViewFloor0?.blockingNeighborIds ?? []);

        const matNeighborPlaster = trackMat(
          new THREE.MeshStandardMaterial({
            color: isXray ? '#323842' : '#EBE8E0',
            roughness: 0.9,
            metalness: 0.02,
            transparent: isXray,
            opacity: isXray ? 0.22 : 0.96,
            side: THREE.DoubleSide,
          }),
        );
        const matNeighborBlocker = trackMat(
          new THREE.MeshStandardMaterial({
            color: isXray ? '#4a3a35' : '#E6DFD6',
            roughness: 0.88,
            metalness: 0.02,
            transparent: isXray,
            opacity: isXray ? 0.25 : 0.96,
            side: THREE.DoubleSide,
          }),
        );
        const matNeighborEdge = trackMat(
          new THREE.LineBasicMaterial({
            color: isXray ? '#64748b' : '#7A7972',
            transparent: true,
            opacity: isXray ? 0.25 : 0.32,
          }),
        );
        const matBlockerEdge = trackMat(
          new THREE.LineBasicMaterial({
            color: '#B8502A',
            transparent: true,
            opacity: 0.72,
          }),
        );

        const skirtBelow = 3.2;

        for (const nb of site.neighborBuildings) {
          if (nb.footprintWorldM.length < 3) continue;
          const localPts = nb.footprintWorldM.map(([we, ws]) =>
            worldToLocalPoint(we, ws, site.buildingRotationDeg),
          );

          // Skip any neighbor that somehow overlaps our own building envelope
          const cx = localPts.reduce((s, p) => s + p[0], 0) / localPts.length;
          const cz = localPts.reduce((s, p) => s + p[1], 0) / localPts.length;
          if (Math.abs(cx) < W / 2 + 2.2 && Math.abs(cz) < L / 2 + 2.2) continue;

          const baseTerrainY = terrainElevationAt(
            cx,
            cz,
            config.terrainSlopeDeg,
            config.slopeDirection,
            site,
          );
          const totalExtrudeH = nb.heightM + skirtBelow;

          const shape = new THREE.Shape();
          localPts.forEach(([lx, lz], idx) => {
            // Shape uses (lx, -lz) so rotateX(-PI/2) maps cleanly to (lx, +Y, lz)!
            if (idx === 0) shape.moveTo(lx, -lz);
            else shape.lineTo(lx, -lz);
          });
          shape.closePath();

          try {
            const geom = trackGeom(
              new THREE.ExtrudeGeometry(shape, {
                depth: totalExtrudeH,
                bevelEnabled: false,
                steps: 1,
              }),
            );
            geom.rotateX(-Math.PI / 2);
            geom.translate(0, baseTerrainY - skirtBelow, 0);
            geom.computeVertexNormals();

            const isBlocker = groundBlockers.has(nb.id);
            const mesh = new THREE.Mesh(
              geom,
              isBlocker ? matNeighborBlocker : matNeighborPlaster,
            );
            mesh.castShadow = !isXray;
            mesh.receiveShadow = true;
            neighborsGroup.add(mesh);

            // Crisp architectural contour edges (copper if blocking ground-floor sea view!)
            const edgesGeo = trackGeom(new THREE.EdgesGeometry(geom, 24));
            const edgesLine = new THREE.LineSegments(
              edgesGeo,
              isBlocker ? matBlockerEdge : matNeighborEdge,
            );
            neighborsGroup.add(edgesLine);
          } catch {
            // Skip malformed OSM polygon silently
          }
        }

        root.add(neighborsGroup);
      }
    }

    // Phase 0 footprint survey outline (always helpful at Phase 0!)
    if (visiblePhase === 0) {
      const pts = [
        new THREE.Vector3(-W / 2, 0.15, -L / 2),
        new THREE.Vector3(W / 2, 0.15, -L / 2),
        new THREE.Vector3(W / 2, 0.15, L / 2),
        new THREE.Vector3(-W / 2, 0.15, L / 2),
        new THREE.Vector3(-W / 2, 0.15, -L / 2),
      ].map((v) => {
        v.y =
          terrainElevationAt(
            v.x,
            v.z,
            config.terrainSlopeDeg,
            config.slopeDirection,
            config.siteLocation,
          ) + 0.18;
        return v;
      });
      const lineGeo = trackGeom(new THREE.BufferGeometry().setFromPoints(pts));
      const lineMat = trackMat(new THREE.LineBasicMaterial({ color: '#f59e0b' }));
      root.add(new THREE.Line(lineGeo, lineMat));

      // Corner survey stakes
      const stakeGeo = trackGeom(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8));
      const stakeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b' }));
      for (let i = 0; i < 4; i++) {
        const st = new THREE.Mesh(stakeGeo, stakeMat);
        st.position.copy(pts[i]);
        st.position.y += 0.25;
        root.add(st);
      }
    }
  }

  // Rebar bar instances collector (renders thousands of real B500B steel rods at 60 FPS!)
  const rebarTransforms: { pos: THREE.Vector3; scale: THREE.Vector3; rot?: THREE.Euler }[] = [];
  const addRebarRod = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    rebarTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      scale: new THREE.Vector3(sx, sy, sz),
    });
  };

  // =========================================================================
  // 1. EXCAVATION BED, FOUNDATIONS, PILES, RETAINING WALL & B500B REBAR
  // =========================================================================
  const baseFoundTopY = -basementH; // top of foundation slab (Y=0 if no basement)
  const foundBottomY = baseFoundTopY - raftT;

  if (visiblePhase >= 1) {
    const fGroup = new THREE.Group();
    buildingRig.add(fGroup);

    // Gravel bed 30cm
    const gravelMesh = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(W + 1.4, 0.28, L + 1.4)),
      matGravel,
    );
    gravelMesh.position.y = foundBottomY - xpsT - 0.1 - 0.14;
    gravelMesh.receiveShadow = true;
    fGroup.add(gravelMesh);

    // Blinding concrete C12/15 10cm
    const blindMesh = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(W + 0.8, 0.1, L + 0.8)),
      matBlinding,
    );
    blindMesh.position.y = foundBottomY - xpsT - 0.05;
    blindMesh.receiveShadow = true;
    fGroup.add(blindMesh);

    if (config.foundationType === 'strip') {
      const sw = config.stripWidthMm / 1000;
      const sh = Math.max(0.5, config.foundationDepthMm / 1000);
      // 4 perimeter strip footings
      const makeStrip = (bx: number, bz: number, px: number, pz: number) => {
        const m = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, sh, bz)), matConcrete);
        m.position.set(px, baseFoundTopY - sh / 2, pz);
        m.castShadow = true;
        m.receiveShadow = true;
        fGroup.add(m);
      };
      makeStrip(W + sw, sw, 0, L / 2 - wallT / 2);
      makeStrip(W + sw, sw, 0, -L / 2 + wallT / 2);
      makeStrip(sw, L - sw, -W / 2 + wallT / 2, 0);
      makeStrip(sw, L - sw, W / 2 - wallT / 2, 0);

      // Ground concrete slab 14 cm over strips
      const gSlab = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(W, 0.15, L)), matConcrete);
      gSlab.position.y = baseFoundTopY - 0.075;
      gSlab.receiveShadow = true;
      fGroup.add(gSlab);

      // Longitudinal rebar bars along perimeter strips
      const barY1 = baseFoundTopY - sh + 0.08;
      const barY2 = baseFoundTopY - 0.12;
      for (const zPos of [-L / 2 + wallT / 2 - 0.15, -L / 2 + wallT / 2 + 0.15, L / 2 - wallT / 2 - 0.15, L / 2 - wallT / 2 + 0.15]) {
        addRebarRod(0, barY1, zPos, W, 0.025, 0.025);
        addRebarRod(0, barY2, zPos, W, 0.025, 0.025);
      }
      for (const xPos of [-W / 2 + wallT / 2 - 0.15, -W / 2 + wallT / 2 + 0.15, W / 2 - wallT / 2 - 0.15, W / 2 - wallT / 2 + 0.15]) {
        addRebarRod(xPos, barY1, 0, 0.025, 0.025, L);
        addRebarRod(xPos, barY2, 0, 0.025, 0.025, L);
      }
    } else {
      // Full AB Raft Slab
      const raftMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W + 0.4, raftT, L + 0.4)),
        matConcrete,
      );
      raftMesh.position.y = foundBottomY + raftT / 2;
      raftMesh.castShadow = true;
      raftMesh.receiveShadow = true;
      fGroup.add(raftMesh);

      // Bottom & Top Q-Mesh Rebar grids inside the Raft Slab!
      const meshStep = rebarMeshSpec.barDiameterMm >= 10 ? 0.65 : rebarMeshSpec.barDiameterMm >= 8 ? 0.85 : 1.1;
      const rodThick = 0.022;
      for (const yOff of [foundBottomY + 0.06, baseFoundTopY - 0.06]) {
        for (let rx = -W / 2; rx <= W / 2 + 0.01; rx += meshStep) {
          addRebarRod(rx, yOff, 0, rodThick, rodThick, L + 0.15);
        }
        for (let rz = -L / 2; rz <= L / 2 + 0.01; rz += meshStep) {
          addRebarRod(0, yOff + 0.02, rz, W + 0.15, rodThick, rodThick);
        }
      }

      // Piles descending deep into soil!
      if (config.foundationType === 'piles_raft') {
        const pileGeo = trackGeom(new THREE.CylinderGeometry(0.25, 0.25, 4.2, 12));
        const nx = Math.max(3, Math.round(W / 3.4));
        const nz = Math.max(3, Math.round(L / 3.4));
        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz < nz; iz++) {
            const px = -W / 2 + 0.6 + (ix / (nx - 1)) * (W - 1.2);
            const pz = -L / 2 + 0.6 + (iz / (nz - 1)) * (L - 1.2);
            const pile = new THREE.Mesh(pileGeo, matConcrete);
            pile.position.set(px, foundBottomY - 2.1, pz);
            fGroup.add(pile);
            // Vertical steel bars inside pile
            addRebarRod(px - 0.12, foundBottomY - 2.0, pz, 0.025, 4.2, 0.025);
            addRebarRod(px + 0.12, foundBottomY - 2.0, pz, 0.025, 4.2, 0.025);
          }
        }
      }
    }

    // Retaining Wall / Basement Concrete Walls + Real Cut & Fill Slope-Fitted Perimeter AB Walls!
    const rwT = config.retainingWallThicknessMm / 1000;
    if (config.hasBasement) {
      const bWallH = basementH;
      const makeBWall = (bx: number, bz: number, px: number, pz: number) => {
        const m = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, bWallH, bz)), matConcrete);
        m.position.set(px, baseFoundTopY + bWallH / 2, pz);
        m.castShadow = true;
        m.receiveShadow = true;
        fGroup.add(m);
      };
      makeBWall(W, rwT, 0, -L / 2 + rwT / 2);
      makeBWall(W, rwT, 0, L / 2 - rwT / 2);
      makeBWall(rwT, L - rwT * 2, -W / 2 + rwT / 2, 0);
      makeBWall(rwT, L - rwT * 2, W / 2 - rwT / 2, 0);

      // Basement top slab at Y=0
      const bSlab = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(W, slabT, L)), matConcrete);
      bSlab.position.y = -slabT / 2;
      bSlab.castShadow = true;
      bSlab.receiveShadow = true;
      fGroup.add(bSlab);
    }

    // Slope-fitted 3D perimeter AB retaining walls computed from real DEM Cut & Fill analysis
    if (cutFill.retainingWalls.length > 0 && inspection.showTerrain) {
      const matCoping = makeMat({ color: '#d7d2c8', roughness: 0.72 });
      const matDrain = makeMat({ color: '#eab308', roughness: 0.42 });

      for (const rw of cutFill.retainingWalls) {
        const len = rw.lengthM;
        const tWall = rw.thicknessMm / 1000;
        const isUphill = rw.role === 'uphill_cut';
        const angle = -Math.atan2(rw.z2 - rw.z1, rw.x2 - rw.x1);
        const midX = (rw.x1 + rw.x2) / 2;
        const midZ = (rw.z1 + rw.z2) / 2;

        // Trapezoidal elevation profile matching real DEM hillside start->end height!
        const yBotStart = isUphill
          ? rw.padY - 0.35
          : Math.min(rw.padY - 0.55, rw.startTerrainY - 0.35);
        const yBotEnd = isUphill
          ? rw.padY - 0.35
          : Math.min(rw.padY - 0.55, rw.endTerrainY - 0.35);
        const yTopStart = isUphill
          ? Math.max(rw.padY + 0.42, rw.startTerrainY + 0.16)
          : rw.padY + 0.08;
        const yTopEnd = isUphill
          ? Math.max(rw.padY + 0.42, rw.endTerrainY + 0.16)
          : rw.padY + 0.08;

        const wallShape = new THREE.Shape();
        wallShape.moveTo(-len / 2, yBotStart);
        wallShape.lineTo(len / 2, yBotEnd);
        wallShape.lineTo(len / 2, yTopEnd);
        wallShape.lineTo(-len / 2, yTopStart);
        wallShape.closePath();

        const wallGeo = trackGeom(
          new THREE.ExtrudeGeometry(wallShape, {
            depth: tWall,
            bevelEnabled: false,
            steps: 1,
          }),
        );
        wallGeo.translate(0, 0, -tWall / 2);

        const wallHolder = new THREE.Group();
        wallHolder.position.set(midX, 0, midZ);
        wallHolder.rotation.y = angle;

        // Downhill terrace walls get Dalmatian stone finish at Phase 7+; uphill cut walls show crisp architectural concrete!
        const wallMesh = new THREE.Mesh(
          wallGeo,
          !isUphill && visiblePhase >= 7 ? matPlinth : matConcrete,
        );
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        wallHolder.add(wallMesh);

        // Crisp concrete/limestone coping cap along the top of the retaining wall
        const topSlopeAngle = Math.atan2(yTopEnd - yTopStart, len);
        const topLen = Math.hypot(len, yTopEnd - yTopStart);
        const coping = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(topLen + 0.08, 0.07, tWall + 0.08)),
          matCoping,
        );
        coping.position.set(0, (yTopStart + yTopEnd) / 2 + 0.035, 0);
        coping.rotation.z = topSlopeAngle;
        coping.castShadow = true;
        wallHolder.add(coping);

        // Exposed Ø110 yellow perforated drainage pipe along uphill retaining wall toe at Phase 1 / X-ray
        if (isUphill && (visiblePhase <= 2 || isXray)) {
          const drainGeo = trackGeom(new THREE.CylinderGeometry(0.065, 0.065, len + 0.1, 10));
          drainGeo.rotateZ(Math.PI / 2);
          const drainMesh = new THREE.Mesh(drainGeo, matDrain);
          drainMesh.position.set(0, rw.padY - 0.18, tWall * 0.65);
          wallHolder.add(drainMesh);
        }

        fGroup.add(wallHolder);
      }
    }
    tagPickable(fGroup, 'foundation');
  }

  // =========================================================================
  // 2. WATERPROOFING & XPS THERMAL INSULATION
  // =========================================================================
  if (visiblePhase >= 2) {
    const wpGroup = new THREE.Group();
    buildingRig.add(wpGroup);

    // Waterproofing membrane layer
    const wpMesh = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(W + 0.5, 0.035, L + 0.5)),
      matWaterproof,
    );
    wpMesh.position.y = baseFoundTopY + 0.02;
    wpGroup.add(wpMesh);

    if (xpsT > 0.005) {
      // Sub-slab XPS board (visible right underneath the raft / plinth!)
      const xpsSlab = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W + 0.56, xpsT, L + 0.56)),
        matXps,
      );
      xpsSlab.position.y = foundBottomY - xpsT / 2;
      wpGroup.add(xpsSlab);

      // Perimeter plinth XPS collar
      const collarH = config.hasBasement ? basementH : raftT + 0.25;
      const collarY = foundBottomY + collarH / 2;
      const makeCollar = (bx: number, bz: number, px: number, pz: number) => {
        const c = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, collarH, bz)), matXps);
        c.position.set(px, collarY, pz);
        wpGroup.add(c);
      };
      makeCollar(W + 0.4 + xpsT * 2, xpsT, 0, L / 2 + 0.2 + xpsT / 2);
      makeCollar(W + 0.4 + xpsT * 2, xpsT, 0, -(L / 2 + 0.2 + xpsT / 2));
      makeCollar(xpsT, L + 0.4, -(W / 2 + 0.2 + xpsT / 2), 0);
      makeCollar(xpsT, L + 0.4, W / 2 + 0.2 + xpsT / 2, 0);
    }
    tagPickable(wpGroup, 'waterproofing');
  }

  // Helper to get active openings on a given side & floor
  const getSideOpenings = (side: FacadeSide, floorIdx: number) => {
    const span = side === 'south' || side === 'north' ? W : L;
    return config.floorplan.openings
      .filter((op) => {
        if (op.side !== side) return false;
        return (
          op.floors === 'all' ||
          (op.floors === 'ground' && floorIdx === 0) ||
          (op.floors === 'upper' && floorIdx > 0)
        );
      })
      .map((op) => ({
        raw: op,
        centerOffset: (op.positionRatio - 0.5) * span,
        width: op.widthM,
        height: Math.min(op.heightM, floorH - 0.22),
        sill: op.sillHeightM,
      }));
  };

  // =========================================================================
  // 3, 4, 6, 7, 8 — FLOOR-BY-FLOOR WALLS, SERKLAŽI, SLABS, WINDOWS, FACADE
  // =========================================================================
  const seismicFailed = structural.checks.some(
    (c) => (c.id === 'seismic-shear' || c.id === 'tie-columns-missing' || c.id === 'masonry-min-thickness') && c.status === 'error',
  );

  for (let f = 0; f < config.floors; f++) {
    const fGroup = new THREE.Group();
    const baseY = f * storyStep;
    fGroup.position.y = baseY;
    buildingRig.add(fGroup);
    floorGroups.push(fGroup);
    const ceilBucket: THREE.Object3D[] = [];
    floorCeilingItems.push(ceilBucket);

    const sidesMeta: {
      side: FacadeSide;
      span: number;
      pos: [number, number, number];
      rotY: number;
      normalOut: [number, number];
    }[] = [
      { side: 'south', span: W, pos: [0, 0, L / 2 - wallT / 2], rotY: 0, normalOut: [0, 1] },
      { side: 'north', span: W, pos: [0, 0, -L / 2 + wallT / 2], rotY: Math.PI, normalOut: [0, -1] },
      { side: 'east', span: L - wallT * 2, pos: [W / 2 - wallT / 2, 0, 0], rotY: Math.PI / 2, normalOut: [1, 0] },
      { side: 'west', span: L - wallT * 2, pos: [-W / 2 + wallT / 2, 0, 0], rotY: -Math.PI / 2, normalOut: [-1, 0] },
    ];

    // --- PHASE 3: MASONRY WALLS, SERKLAŽI, INTERNAL WALLS & COLUMNS ---
    if (visiblePhase >= 3) {
      for (const sm of sidesMeta) {
        const ops = getSideOpenings(sm.side, f);
        // Flip horizontal offset on back/west sides so 2D floorplan matches 3D orientation!
        const localOps = ops.map((o) => ({
          ...o,
          centerOffset: sm.side === 'north' || sm.side === 'east' ? -o.centerOffset : o.centerOffset,
        }));

        const wallGeo = trackGeom(
          createWallWithOpeningsGeometry(sm.span, floorH, wallT, localOps),
        );
        const wallMesh = new THREE.Mesh(wallGeo, matMasonry);
        wallMesh.position.set(...sm.pos);
        wallMesh.rotation.y = sm.rotY;
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        fGroup.add(wallMesh);
        tagPickable(wallMesh, 'wall');

        // Phase 8: Crisp warm-white interior architectural plaster liner on interior wall face!
        if (visiblePhase >= 8 && !isXray && !isThermal) {
          const intT = 0.016;
          const intSpan = Math.max(1, sm.span - wallT * 0.4);
          const intGeo = trackGeom(
            createWallWithOpeningsGeometry(intSpan, floorH - 0.04, intT, localOps),
          );
          const intMat = makeMat({
            color: '#f3f1eb',
            roughness: 0.92,
            metalness: 0.0,
          });
          const intMesh = new THREE.Mesh(intGeo, intMat);
          intMesh.position.set(
            sm.pos[0] - sm.normalOut[0] * (wallT / 2 + intT / 2 + 0.002),
            0.03,
            sm.pos[2] - sm.normalOut[1] * (wallT / 2 + intT / 2 + 0.002),
          );
          intMesh.rotation.y = sm.rotY;
          intMesh.receiveShadow = true;
          fGroup.add(intMesh);
        }

        // If Phase 7: ETICS Insulation Layer + Render Coat wrapping outside!
        if (visiblePhase >= 7) {
          const outerSpan = sm.side === 'south' || sm.side === 'north' ? W + facadeInsT * 2 + 0.04 : L + facadeInsT * 2 + 0.04;
          if (facadeInsT > 0.005) {
            const insGeo = trackGeom(
              createWallWithOpeningsGeometry(outerSpan, storyStep, facadeInsT, localOps),
            );
            const insMesh = new THREE.Mesh(insGeo, matFacadeIns);
            insMesh.position.set(
              sm.pos[0] + sm.normalOut[0] * (wallT / 2 + facadeInsT / 2),
              0,
              sm.pos[2] + sm.normalOut[1] * (wallT / 2 + facadeInsT / 2),
            );
            insMesh.rotation.y = sm.rotY;
            insMesh.castShadow = true;
            insMesh.receiveShadow = true;
            fGroup.add(insMesh);
            tagPickable(insMesh, 'facade');
          }

          // Render finish coat (1.8 cm visible architectural shell)
          const finT = 0.022;
          const finGeo = trackGeom(
            createWallWithOpeningsGeometry(outerSpan + 0.02, storyStep, finT, localOps),
          );
          const finMesh = new THREE.Mesh(finGeo, matFacadeFinish);
          finMesh.position.set(
            sm.pos[0] + sm.normalOut[0] * (wallT / 2 + facadeInsT + finT / 2),
            0,
            sm.pos[2] + sm.normalOut[1] * (wallT / 2 + facadeInsT + finT / 2),
          );
          finMesh.rotation.y = sm.rotY;
          finMesh.castShadow = true;
          finMesh.receiveShadow = true;
          fGroup.add(finMesh);
          tagPickable(finMesh, 'facade');

          // Plinth accent strip at ground floor base
          if (f === 0) {
            const plMesh = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(outerSpan + 0.04, 0.38, 0.03)),
              matPlinth,
            );
            plMesh.position.set(
              sm.pos[0] + sm.normalOut[0] * (wallT / 2 + facadeInsT + finT + 0.01),
              0.19,
              sm.pos[2] + sm.normalOut[1] * (wallT / 2 + facadeInsT + finT + 0.01),
            );
            plMesh.rotation.y = sm.rotY;
            fGroup.add(plMesh);
            tagPickable(plMesh, 'facade');
          }
        }

        // --- PHASE 6: DETAILED 3D WINDOWS, DOORS & SHADING ---
        if (visiblePhase >= 6) {
          for (const op of localOps) {
            const winAssembly = buildWindowAssembly(
              op.width,
              op.height,
              op.raw,
              wallT,
              facadeInsT,
              config.shading,
              matWindowFrame,
              matGlass,
              trackGeom,
              {
                useGlb: !isXray && !isThermal,
                preferAlu: winProfile.material.toUpperCase().includes('ALU'),
                activeClips,
                isNightLed,
                joineryMixers,
                companionDisposers: joineryDisposers,
              },
            );
            // Position opening in wall plane
            const groupHolder = new THREE.Group();
            groupHolder.position.set(...sm.pos);
            groupHolder.rotation.y = sm.rotY;
            winAssembly.position.set(op.centerOffset, Math.max(0.02, op.sill), 0);
            groupHolder.add(winAssembly);
            fGroup.add(groupHolder);
            tagPickable(groupHolder, 'window');
          }
        }
      }

      // Vertical RC Tie-Columns (Vertikalni serklaži) for masonry, OR Exposed Steel HEA Columns for Steel Hall!
      const isMasonryWall =
        masonry.category === 'clay_brick' ||
        masonry.category === 'aac_ytong' ||
        masonry.category === 'concrete_block';
      const showTieColumns = isMasonryWall && config.tieColumnRebar !== 'none';
      if (showTieColumns) {
        const tc = config.tieColumnSizeMm / 1000;
        const tcPositions: [number, number][] = [
          [-W / 2 + tc / 2, -L / 2 + tc / 2],
          [W / 2 - tc / 2, -L / 2 + tc / 2],
          [-W / 2 + tc / 2, L / 2 - tc / 2],
          [W / 2 - tc / 2, L / 2 - tc / 2],
          [0, -L / 2 + tc / 2],
          [0, L / 2 - tc / 2],
          [-W / 2 + tc / 2, 0],
          [W / 2 - tc / 2, 0],
        ];
        const tcGeo = trackGeom(new THREE.BoxGeometry(tc + 0.01, floorH, tc + 0.01));
        for (const [tx, tz] of tcPositions) {
          const tcMesh = new THREE.Mesh(tcGeo, matConcrete);
          tcMesh.position.set(tx, floorH / 2, tz);
          fGroup.add(tcMesh);

          // 4 vertical B500B bars + horizontal stirrups inside every tie-column!
          const off = tc * 0.3;
          for (const [ox, oz] of [
            [-off, -off],
            [off, -off],
            [-off, off],
            [off, off],
          ]) {
            addRebarRod(tx + ox, baseY + floorH / 2, tz + oz, 0.022, floorH + slabT, 0.022);
          }
          for (let sy = 0.25; sy < floorH; sy += 0.45) {
            addRebarRod(tx, baseY + sy, tz - off, off * 2, 0.014, 0.014);
            addRebarRod(tx, baseY + sy, tz + off, off * 2, 0.014, 0.014);
          }
        }
      } else if (masonry.category === 'steel_pir') {
        // Structural Steel HEA 240 portal columns along building bays!
        const steelMat = makeMat({
          color: '#2b313a',
          metalness: 0.78,
          roughness: 0.32,
          thermalU: 0.9,
        });
        const bays = Math.max(3, Math.round(W / 5));
        for (let b = 0; b <= bays; b++) {
          const sx = -W / 2 + (b / bays) * W;
          for (const sz of [-L / 2 + 0.16, L / 2 - 0.16]) {
            const col = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.24, floorH, 0.24)), steelMat);
            col.position.set(sx, floorH / 2, sz);
            col.castShadow = true;
            fGroup.add(col);
          }
        }
      }

      // Internal walls from 2D floorplan (floor-aware + architectural 3D doorways!)
      const matDoorFrame = makeMat({ color: '#8f6942', roughness: 0.65 });
      for (const iw of config.floorplan.internalWalls) {
        const wf = iw.floor ?? 'all';
        const activeOnFloor =
          wf === 'all' || (wf === 'ground' && f === 0) || (wf === 'upper' && f > 0);
        if (!activeOnFloor) continue;

        const x1 = (iw.x1 - 0.5) * (W - wallT * 2);
        const z1 = (iw.y1 - 0.5) * (L - wallT * 2);
        const x2 = (iw.x2 - 0.5) * (W - wallT * 2);
        const z2 = (iw.y2 - 0.5) * (L - wallT * 2);
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        if (segLen < 0.3) continue;

        const thick = iw.loadBearing ? Math.max(0.2, wallT * 0.85) : 0.125;
        const wallMat = iw.loadBearing ? matMasonry : matPartition;
        const angle = -Math.atan2(z2 - z1, x2 - x1);
        const midX = (x1 + x2) / 2;
        const midZ = (z1 + z2) / 2;

        // Cut a clean architectural doorway (0.90m x 2.05m) on interior partition walls when enabled
        const makeDoor = iw.hasDoor !== false && segLen >= 2.05 && floorH >= 2.3;
        if (makeDoor) {
          const wallHolder = new THREE.Group();
          wallHolder.position.set(midX, 0, midZ);
          wallHolder.rotation.y = angle;
          const doorW = 0.92;
          const doorH = Math.min(2.08, floorH - 0.32);
          const sideLen = (segLen - doorW) / 2;

          if (sideLen > 0.08) {
            const leftSeg = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(sideLen, floorH, thick)),
              wallMat,
            );
            leftSeg.position.set(-doorW / 2 - sideLen / 2, floorH / 2, 0);
            leftSeg.castShadow = true;
            leftSeg.receiveShadow = true;
            wallHolder.add(leftSeg);

            const rightSeg = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(sideLen, floorH, thick)),
              wallMat,
            );
            rightSeg.position.set(doorW / 2 + sideLen / 2, floorH / 2, 0);
            rightSeg.castShadow = true;
            rightSeg.receiveShadow = true;
            wallHolder.add(rightSeg);
          }

          const lintelH = Math.max(0.18, floorH - doorH);
          const lintel = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(doorW + 0.02, lintelH, thick)),
            wallMat,
          );
          lintel.position.set(0, doorH + lintelH / 2, 0);
          lintel.castShadow = true;
          wallHolder.add(lintel);

          // Crisp oak interior door jambs & head casing
          for (const sx of [-doorW / 2 + 0.025, doorW / 2 - 0.025]) {
            const jamb = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.05, doorH, thick + 0.03)),
              matDoorFrame,
            );
            jamb.position.set(sx, doorH / 2, 0);
            wallHolder.add(jamb);
          }
          const headTrim = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(doorW, 0.05, thick + 0.03)),
            matDoorFrame,
          );
          headTrim.position.set(0, doorH - 0.025, 0);
          wallHolder.add(headTrim);

          fGroup.add(wallHolder);
        } else {
          const iwMesh = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(segLen, floorH, thick)),
            wallMat,
          );
          iwMesh.position.set(midX, floorH / 2, midZ);
          iwMesh.rotation.y = angle;
          iwMesh.castShadow = true;
          iwMesh.receiveShadow = true;
          fGroup.add(iwMesh);
        }
      }

      // Internal RC columns from 2D floorplan
      for (const col of config.floorplan.columns) {
        const cx = (col.x - 0.5) * (W - wallT * 2);
        const cz = (col.y - 0.5) * (L - wallT * 2);
        const cs = col.sizeMm / 1000;
        const cMesh = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(cs, floorH, cs)),
          matConcrete,
        );
        cMesh.position.set(cx, floorH / 2, cz);
        cMesh.castShadow = true;
        fGroup.add(cMesh);
        // Column rebar
        const off = cs * 0.32;
        addRebarRod(cx - off, baseY + floorH / 2, cz - off, 0.024, floorH + slabT, 0.024);
        addRebarRod(cx + off, baseY + floorH / 2, cz - off, 0.024, floorH + slabT, 0.024);
        addRebarRod(cx - off, baseY + floorH / 2, cz + off, 0.024, floorH + slabT, 0.024);
        addRebarRod(cx + off, baseY + floorH / 2, cz + off, 0.024, floorH + slabT, 0.024);
      }
    }

    // --- PHASE 4: INTERMEDIATE / TOP SLAB & HORIZONTAL RING BEAM REBAR ---
    if (visiblePhase >= 4) {
      const slabMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W + 0.02, slabT, L + 0.02)),
        matConcrete,
      );
      slabMesh.position.y = floorH + slabT / 2;
      slabMesh.castShadow = true;
      slabMesh.receiveShadow = true;
      fGroup.add(slabMesh);
      ceilBucket.push(slabMesh);
      tagPickable(slabMesh, 'slab');

      // CANTILEVERED BALCONY ON UPPER FLOORS (f >= 1) WITH GLASS OR ANTHRACITE ALU RAILING!
      if (config.hasBalcony && f >= 1) {
        const balSide = config.balconySide ?? 'south';
        const balDepth = config.balconyDepthM ?? 1.7;
        const balSpan =
          balSide === 'east' || balSide === 'west' ? L * 0.62 : W * 0.62;
        const balGroup = new THREE.Group();

        const balDeck = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(balSpan, 0.2, balDepth)),
          visiblePhase >= 7 ? matFacadeFinish : matConcrete,
        );
        balDeck.position.set(0, -0.1, balDepth / 2);
        balDeck.castShadow = true;
        balDeck.receiveShadow = true;
        balGroup.add(balDeck);

        // Dark architectural metal drip-edge trim
        const trimMat = makeMat({ color: '#2e333a', metalness: 0.65, roughness: 0.35 });
        const frontTrim = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(balSpan + 0.02, 0.21, 0.03)),
          trimMat,
        );
        frontTrim.position.set(0, -0.1, balDepth + 0.01);
        balGroup.add(frontTrim);

        // Tiled balcony floor surface
        const tileDeck = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(balSpan - 0.08, 0.025, balDepth - 0.06)),
          makeMat({ color: '#9f9b92', roughness: 0.78 }),
        );
        tileDeck.position.set(0, 0.012, balDepth / 2);
        tileDeck.receiveShadow = true;
        balGroup.add(tileDeck);

        // Balcony Railing (rendered at Phase 6+)
        if (visiblePhase >= 6) {
          const railH = 1.05;
          if ((config.balconyRailing ?? 'glass') === 'glass') {
            const balGlassMat = isThermal
              ? makeMat({ thermalU: 0.4 })
              : trackMat(
                  new THREE.MeshPhysicalMaterial({
                    color: new THREE.Color('#8cb5cc'),
                    transparent: true,
                    opacity: isXray ? 0.12 : 0.36,
                    roughness: 0.06,
                    metalness: 0.1,
                    side: THREE.DoubleSide,
                    clippingPlanes: activeClips,
                  }),
                );
            // Front + Left + Right glass balustrade panels
            const gFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan - 0.04, railH, 0.024)),
              balGlassMat,
            );
            gFront.position.set(0, railH / 2, balDepth - 0.04);
            balGroup.add(gFront);

            for (const xSign of [-1, 1]) {
              const gSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.024, railH, balDepth - 0.06)),
                balGlassMat,
              );
              gSide.position.set(xSign * (balSpan / 2 - 0.04), railH / 2, balDepth / 2);
              balGroup.add(gSide);
            }

            // Minimal anthracite top handrail + base shoe
            const topFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan, 0.035, 0.045)),
              trimMat,
            );
            topFront.position.set(0, railH + 0.01, balDepth - 0.04);
            balGroup.add(topFront);
            for (const xSign of [-1, 1]) {
              const topSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.045, 0.035, balDepth)),
                trimMat,
              );
              topSide.position.set(xSign * (balSpan / 2 - 0.04), railH + 0.01, balDepth / 2);
              balGroup.add(topSide);
            }
          } else {
            // Anthracite Horizontal ALU Slats (RAL 7016)
            for (let s = 0; s < 5; s++) {
              const sy = 0.18 + s * 0.2;
              const fSlat = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(balSpan, 0.055, 0.03)),
                trimMat,
              );
              fSlat.position.set(0, sy, balDepth - 0.04);
              fSlat.castShadow = true;
              balGroup.add(fSlat);
              for (const xSign of [-1, 1]) {
                const sSlat = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.03, 0.055, balDepth)),
                  trimMat,
                );
                sSlat.position.set(xSign * (balSpan / 2 - 0.04), sy, balDepth / 2);
                balGroup.add(sSlat);
              }
            }
            // Corner posts
            for (const xSign of [-1, 1]) {
              const post = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.055, railH, 0.055)),
                trimMat,
              );
              post.position.set(xSign * (balSpan / 2 - 0.04), railH / 2, balDepth - 0.04);
              balGroup.add(post);
            }
          }
        }

        // Position balcony on chosen exterior wall face
        if (balSide === 'south') {
          balGroup.position.set(0, 0, L / 2 + facadeInsT);
          balGroup.rotation.y = 0;
        } else if (balSide === 'east') {
          balGroup.position.set(W / 2 + facadeInsT, 0, 0);
          balGroup.rotation.y = Math.PI / 2;
        } else {
          balGroup.position.set(-(W / 2 + facadeInsT), 0, 0);
          balGroup.rotation.y = -Math.PI / 2;
        }

        fGroup.add(balGroup);
        tagPickable(balGroup, 'slab');
      }

      // Horizontal ring beam (serklaž) & slab Q-mesh rebar
      const slabMidY = baseY + floorH + slabT * 0.45;
      const step = 1.25;
      for (let rx = -W / 2 + 0.3; rx <= W / 2 - 0.25; rx += step) {
        addRebarRod(rx, slabMidY, 0, 0.018, 0.018, L - 0.2);
      }
      for (let rz = -L / 2 + 0.3; rz <= L / 2 - 0.25; rz += step) {
        addRebarRod(0, slabMidY + 0.025, rz, W - 0.2, 0.018, 0.018);
      }

      // Interior concrete staircase (between floors!)
      if (f < config.floors - 1) {
        const stepsCount = 14;
        const stepH = storyStep / stepsCount;
        const stepD = 0.27;
        const stairW = 1.05;
        for (let s = 0; s < stepsCount; s++) {
          const stMesh = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(stairW, stepH * (s + 1), stepD)),
            matConcrete,
          );
          stMesh.position.set(
            W * 0.22,
            (stepH * (s + 1)) / 2,
            -L * 0.25 + s * stepD,
          );
          fGroup.add(stMesh);
        }
      }
    }

    // --- PHASE 8: INTERIOR FLOATING FLOOR SCREED & RADIANT HEATING PIPES ---
    if (visiblePhase >= 8) {
      const floorFinishMat = makeMat({
        color: '#b89467',
        roughness: 0.65,
        thermalU: 0.22,
        xrayGhost: true,
      });
      const floorPlate = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W - wallT * 2.1, 0.06, L - wallT * 2.1)),
        floorFinishMat,
      );
      floorPlate.position.y = 0.035;
      floorPlate.receiveShadow = true;
      fGroup.add(floorPlate);

      // (Room-by-room PEX-a underfloor heating loops are built cleanly in buildXrayMepSystems!)

      // Interior ceiling liner, warm dusk lamps & minimalist architectural scale furniture
      if (!isXray && !isThermal) {
        const ceilMesh = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(W - wallT * 2.05, 0.02, L - wallT * 2.05)),
          makeMat({ color: '#f7f6f2', roughness: 0.95 }),
        );
        ceilMesh.position.y = floorH - 0.015;
        fGroup.add(ceilMesh);
        ceilBucket.push(ceilMesh);

        // Two warm architectural ceiling lights per floor (dynamically dimmed/brightened with solar hour!)
        const lampShadeMat = makeMat({
          color: '#fff8e8',
          emissive: '#ffcf87',
          emissiveIntensity: 0.35,
          roughness: 0.4,
        });
        for (const lx of [-W * 0.24, W * 0.24]) {
          const fixture = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 14)),
            lampShadeMat,
          );
          fixture.position.set(lx, floorH - 0.04, 0.2);
          fGroup.add(fixture);
          ceilBucket.push(fixture);

          const pLight = new THREE.PointLight('#ffdda8', 0, 14, 1.7);
          pLight.position.set(lx, floorH - 0.35, 0.2);
          fGroup.add(pLight);
          interiorLights.push(pLight);
        }

        // Minimalist architectural furniture synced live to Drag & Drop 2D rooms!
        const matOak = makeMat({ color: '#a88156', roughness: 0.72 });
        const matLinen = makeMat({ color: '#dfdbd2', roughness: 0.92 });
        const matRug = makeMat({ color: '#d5d0c4', roughness: 0.98 });
        const matKitchen = makeMat({ color: '#33363b', roughness: 0.52, metalness: 0.15 });
        const matCeramic = makeMat({ color: '#f8fafc', roughness: 0.22, metalness: 0.08 });
        const matBathTile = makeMat({ color: '#dbe7ec', roughness: 0.55 });

        const floorRooms = (config.floorplan.rooms ?? []).filter((rm) => {
          const rf = rm.floor ?? 'all';
          if (rf === 'ground') return f === 0;
          if (rf === 'upper') return f > 0;
          // Legacy rooms without explicit floor show on ground floor (or all if single-story)
          return f === 0 || Boolean(rm.kind);
        });

        const showFurn = inspection.showFurniture !== false;
        if (showFurn && floorRooms.length > 0) {
          const innerHalfW = Math.max(1.2, W / 2 - wallT - 0.95);
          const innerHalfL = Math.max(1.2, L / 2 - wallT - 0.95);

          for (const rm of floorRooms) {
            const rx = Math.max(
              -innerHalfW,
              Math.min(innerHalfW, (rm.x - 0.5) * (W - wallT * 2)),
            );
            const rz = Math.max(
              -innerHalfL,
              Math.min(innerHalfL, (rm.y - 0.5) * (L - wallT * 2)),
            );
            const kind = inferRoomKind(rm);

            if (kind === 'living') {
              const rug = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.6, 0.015, 1.9)), matRug);
              rug.position.set(rx, 0.072, rz);
              rug.receiveShadow = true;
              fGroup.add(rug);

              const sofaBase = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.2, 0.42, 0.88)),
                matLinen,
              );
              sofaBase.position.set(rx, 0.28, rz - 0.55);
              sofaBase.castShadow = true;
              sofaBase.receiveShadow = true;
              fGroup.add(sofaBase);

              const sofaBack = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.2, 0.4, 0.2)),
                matLinen,
              );
              sofaBack.position.set(rx, 0.6, rz - 0.9);
              sofaBack.castShadow = true;
              fGroup.add(sofaBack);

              const coffeeTbl = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.1, 0.34, 0.58)),
                matOak,
              );
              coffeeTbl.position.set(rx, 0.24, rz + 0.28);
              coffeeTbl.castShadow = true;
              fGroup.add(coffeeTbl);
            } else if (kind === 'kitchen') {
              const island = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.1, 0.88, 0.82)),
                matKitchen,
              );
              island.position.set(rx, 0.51, rz);
              island.castShadow = true;
              island.receiveShadow = true;
              fGroup.add(island);
              const worktop = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.16, 0.05, 0.88)),
                matOak,
              );
              worktop.position.set(rx, 0.97, rz);
              fGroup.add(worktop);
            } else if (kind === 'dining') {
              const tableTop = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.7, 0.06, 0.9)),
                matOak,
              );
              tableTop.position.set(rx, 0.78, rz);
              tableTop.castShadow = true;
              tableTop.receiveShadow = true;
              fGroup.add(tableTop);
              for (const [lx, lz] of [
                [-0.72, -0.34],
                [0.72, -0.34],
                [-0.72, 0.34],
                [0.72, 0.34],
              ]) {
                const leg = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.06, 0.72, 0.06)),
                  matKitchen,
                );
                leg.position.set(rx + lx, 0.42, rz + lz);
                fGroup.add(leg);
              }
            } else if (kind === 'bedroom') {
              const bedFrame = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.8, 0.42, 2.02)),
                matLinen,
              );
              bedFrame.position.set(rx, 0.28, rz);
              bedFrame.castShadow = true;
              bedFrame.receiveShadow = true;
              fGroup.add(bedFrame);

              const headboard = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.9, 0.9, 0.13)),
                matOak,
              );
              headboard.position.set(rx, 0.52, rz - 0.98);
              headboard.castShadow = true;
              fGroup.add(headboard);

              for (const sx of [-1.18, 1.18]) {
                const night = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.42, 0.46, 0.38)),
                  matOak,
                );
                night.position.set(rx + sx, 0.3, rz - 0.78);
                night.castShadow = true;
                fGroup.add(night);
              }
            } else if (kind === 'bathroom') {
              // Tiled wet-zone floor + modern white freestanding tub + oak vanity + WC
              const tileMat = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.1, 0.014, 1.9)),
                matBathTile,
              );
              tileMat.position.set(rx, 0.072, rz);
              tileMat.receiveShadow = true;
              fGroup.add(tileMat);

              const tubOuter = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.62, 0.56, 0.74)),
                matCeramic,
              );
              tubOuter.position.set(rx, 0.35, rz - 0.45);
              tubOuter.castShadow = true;
              fGroup.add(tubOuter);

              const vanity = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.95, 0.78, 0.46)),
                matOak,
              );
              vanity.position.set(rx - 0.38, 0.46, rz + 0.55);
              vanity.castShadow = true;
              fGroup.add(vanity);

              const basin = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.55, 0.14, 0.38)),
                matCeramic,
              );
              basin.position.set(rx - 0.38, 0.9, rz + 0.55);
              fGroup.add(basin);

              const wc = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.38, 0.42, 0.56)),
                matCeramic,
              );
              wc.position.set(rx + 0.62, 0.28, rz + 0.5);
              wc.castShadow = true;
              fGroup.add(wc);
            } else if (kind === 'office') {
              const desk = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.45, 0.06, 0.68)),
                matOak,
              );
              desk.position.set(rx, 0.78, rz);
              desk.castShadow = true;
              fGroup.add(desk);
              const chair = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.5, 0.46, 0.48)),
                matKitchen,
              );
              chair.position.set(rx, 0.3, rz + 0.52);
              chair.castShadow = true;
              fGroup.add(chair);
            } else {
              // Hallway / Storage wardrobe unit
              const cab = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.2, 1.95, 0.55)),
                matOak,
              );
              cab.position.set(rx, 1.04, rz);
              cab.castShadow = true;
              fGroup.add(cab);
            }
          }
        } else if (showFurn && f === 0) {
          // Living area (South-West facing glass sliding wall)
          const livX = -W * 0.24;
          const livZ = L * 0.22;
          const rug = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.8, 0.015, 2.0)), matRug);
          rug.position.set(livX, 0.072, livZ);
          rug.receiveShadow = true;
          fGroup.add(rug);

          const sofaBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.3, 0.42, 0.92)), matLinen);
          sofaBase.position.set(livX, 0.28, livZ - 0.65);
          sofaBase.castShadow = true;
          sofaBase.receiveShadow = true;
          fGroup.add(sofaBase);

          const sofaBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.3, 0.42, 0.22)), matLinen);
          sofaBack.position.set(livX, 0.62, livZ - 1.0);
          sofaBack.castShadow = true;
          fGroup.add(sofaBack);

          const coffeeTbl = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.15, 0.34, 0.62)), matOak);
          coffeeTbl.position.set(livX, 0.24, livZ + 0.25);
          coffeeTbl.castShadow = true;
          coffeeTbl.receiveShadow = true;
          fGroup.add(coffeeTbl);

          // Kitchen island (North-West)
          const kitX = -W * 0.24;
          const kitZ = -L * 0.26;
          const island = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.2, 0.88, 0.85)), matKitchen);
          island.position.set(kitX, 0.51, kitZ);
          island.castShadow = true;
          island.receiveShadow = true;
          fGroup.add(island);
          const worktop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.26, 0.05, 0.9)), matOak);
          worktop.position.set(kitX, 0.97, kitZ);
          fGroup.add(worktop);

          // Dining table (South-East)
          const dinX = W * 0.24;
          const dinZ = L * 0.22;
          const tableTop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.75, 0.06, 0.92)), matOak);
          tableTop.position.set(dinX, 0.78, dinZ);
          tableTop.castShadow = true;
          tableTop.receiveShadow = true;
          fGroup.add(tableTop);
          for (const [lx, lz] of [
            [-0.76, -0.36],
            [0.76, -0.36],
            [-0.76, 0.36],
            [0.76, 0.36],
          ]) {
            const leg = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.06, 0.72, 0.06)), matKitchen);
            leg.position.set(dinX + lx, 0.42, dinZ + lz);
            fGroup.add(leg);
          }
        } else if (showFurn) {
          // Upper floor: Master bedroom silhouette facing South window
          const bedX = -W * 0.24;
          const bedZ = L * 0.16;
          const bedFrame = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.85, 0.44, 2.1)), matLinen);
          bedFrame.position.set(bedX, 0.29, bedZ);
          bedFrame.castShadow = true;
          bedFrame.receiveShadow = true;
          fGroup.add(bedFrame);

          const headboard = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.95, 0.92, 0.14)), matOak);
          headboard.position.set(bedX, 0.54, bedZ - 1.02);
          headboard.castShadow = true;
          fGroup.add(headboard);

          // Minimalist study desk near East window
          const desk = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.4, 0.05, 0.65)), matOak);
          desk.position.set(W * 0.26, 0.78, L * 0.22);
          desk.castShadow = true;
          fGroup.add(desk);
        }
      }
    }

    // Seismic weak-point pulsing stress indicators when simulation=seismic & seismic fails!
    if (inspection.viewMode === 'simulation' && inspection.simulation === 'seismic' && seismicFailed && f === 0) {
      const stressMat = trackMat(
        new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.72 }),
      );
      for (const [cx, cz] of [
        [-W / 2, -L / 2],
        [W / 2, -L / 2],
        [-W / 2, L / 2],
        [W / 2, L / 2],
      ]) {
        const sphere = new THREE.Mesh(trackGeom(new THREE.SphereGeometry(0.45, 16, 16)), stressMat);
        sphere.position.set(cx, floorH * 0.5, cz);
        fGroup.add(sphere);
        stressPulses.push(sphere);
      }
    }
  }

  // =========================================================================
  // 5. COMPLETE 3D ROOF SYSTEM (GABLE / HIP / MONO / FLAT + VELUX + SOLAR PV)
  // =========================================================================
  const eaveY = config.floors * storyStep;
  roofGroup.position.y = eaveY;
  buildingRig.add(roofGroup);

  const pitchRad = ((config.roofShape === 'flat' ? 2 : config.roofPitchDeg) * Math.PI) / 180;
  const overhang = 0.6;
  const roofW = W + overhang * 2;
  const roofL = L + overhang * 2;
  let roofRidgeRise = 0.45;

  if (visiblePhase >= 5) {
    if (config.roofShape === 'flat') {
      roofRidgeRise = 0.6;
      const paraH = 0.58;
      const paraT = 0.24;
      const paraMat = visiblePhase >= 7 ? matFacadeFinish : matConcrete;

      // Parapet attic walls on all 4 edges
      const addPara = (bx: number, bz: number, px: number, pz: number) => {
        const p = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, paraH, bz)), paraMat);
        p.position.set(px, paraH / 2, pz);
        p.castShadow = true;
        p.receiveShadow = true;
        roofGroup.add(p);
      };
      addPara(W + facadeInsT * 2, paraT, 0, L / 2 + facadeInsT - paraT / 2);
      addPara(W + facadeInsT * 2, paraT, 0, -(L / 2 + facadeInsT - paraT / 2));
      addPara(paraT, L + facadeInsT * 2, -(W / 2 + facadeInsT - paraT / 2), 0);
      addPara(paraT, L + facadeInsT * 2, W / 2 + facadeInsT - paraT / 2, 0);

      // Aluminum parapet coping cap
      const copingMat = makeMat({ color: '#333942', metalness: 0.7, roughness: 0.35, thermalU: physics.uRoof });
      const addCap = (bx: number, bz: number, px: number, pz: number) => {
        const c = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, 0.05, bz)), copingMat);
        c.position.set(px, paraH + 0.025, pz);
        roofGroup.add(c);
      };
      addCap(W + facadeInsT * 2 + 0.08, paraT + 0.08, 0, L / 2 + facadeInsT - paraT / 2);
      addCap(W + facadeInsT * 2 + 0.08, paraT + 0.08, 0, -(L / 2 + facadeInsT - paraT / 2));
      addCap(paraT + 0.08, L + facadeInsT * 2 + 0.08, -(W / 2 + facadeInsT - paraT / 2), 0);
      addCap(paraT + 0.08, L + facadeInsT * 2 + 0.08, W / 2 + facadeInsT - paraT / 2, 0);

      // PIR/Rockwool flat roof insulation layer
      const insH = Math.min(0.32, config.roofInsulationThicknessMm / 1000);
      const flatIns = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W - 0.3, insH, L - 0.3)),
        matRoofIns,
      );
      flatIns.position.y = insH / 2 + 0.01;
      roofGroup.add(flatIns);

      // Gravel ballast or Green Sedum Roof layer
      const topLayer = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W - 0.32, 0.12, L - 0.32)),
        matRoofCover,
      );
      topLayer.position.y = insH + 0.07;
      topLayer.receiveShadow = true;
      roofGroup.add(topLayer);

      // Tilted Solar PV array on flat roof!
      if (showSolarPv) {
        const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
        const rows = 2;
        const cols = Math.max(3, Math.floor((W - 2.2) / 1.6));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const px = -((cols - 1) * 1.45) / 2 + c * 1.45;
            const pz = -L * 0.2 + r * 2.4;
            const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.32, 0.05, 1.85)), pvMat);
            panel.position.set(px, insH + 0.55, pz);
            panel.rotation.x = 0.42;
            panel.castShadow = true;
            roofGroup.add(panel);
          }
        }
      }
    } else if (config.roofShape === 'gable') {
      const halfSpan = L / 2;
      roofRidgeRise = Math.tan(pitchRad) * halfSpan;
      const slopeHalfLen = (halfSpan + overhang) / Math.cos(pitchRad);

      // Gable masonry/facade end triangles (East & West) flush with outer facade shell
      const outerHalfL = L / 2 + (visiblePhase >= 7 ? facadeInsT + 0.02 : 0);
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-outerHalfL, -0.02);
      gableShape.lineTo(outerHalfL, -0.02);
      gableShape.lineTo(0, roofRidgeRise + 0.04);
      gableShape.closePath();
      const gableDepth = wallT + (visiblePhase >= 7 ? facadeInsT + 0.022 : 0);
      const gableGeo = trackGeom(
        new THREE.ExtrudeGeometry(gableShape, { depth: gableDepth, bevelEnabled: false }),
      );
      gableGeo.rotateY(Math.PI / 2);
      const gableMat = visiblePhase >= 7 ? matFacadeFinish : matMasonry;
      const gableW = new THREE.Mesh(gableGeo, gableMat);
      gableW.position.set(-W / 2 - (visiblePhase >= 7 ? facadeInsT + 0.022 : 0), 0, 0);
      gableW.castShadow = true;
      gableW.receiveShadow = true;
      roofGroup.add(gableW);

      const gableE = new THREE.Mesh(gableGeo, gableMat);
      gableE.position.set(W / 2 - wallT, 0, 0);
      gableE.castShadow = true;
      gableE.receiveShadow = true;
      roofGroup.add(gableE);

      // Visible 3D Timber Rafters (rogovi) + Ridge Beam!
      const rafterCount = Math.max(8, Math.floor(roofW / 0.85));
      const rafterGeo = trackGeom(new THREE.BoxGeometry(0.11, 0.17, slopeHalfLen));
      for (let i = 0; i <= rafterCount; i++) {
        const rx = -roofW / 2 + (i / rafterCount) * roofW;
        for (const sideSign of [-1, 1]) {
          const rafter = new THREE.Mesh(rafterGeo, matTimber);
          const midZ = sideSign * ((halfSpan + overhang) / 2);
          const midY = roofRidgeRise - ((halfSpan + overhang) / 2) * Math.tan(pitchRad) - 0.08;
          rafter.position.set(rx, midY, midZ);
          rafter.rotation.x = sideSign * pitchRad;
          roofGroup.add(rafter);
        }
      }
      // Ridge beam (sljemenjača)
      const ridgeBeam = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(roofW, 0.22, 0.16)),
        matTimber,
      );
      ridgeBeam.position.set(0, roofRidgeRise - 0.1, 0);
      roofGroup.add(ridgeBeam);

      // Insulation & Roof Covering Slopes (South +Z & North -Z)
      const insThick = Math.min(0.26, config.roofInsulationThicknessMm / 1000);
      for (const sideSign of [-1, 1]) {
        const slopeCenterZ = sideSign * ((halfSpan + overhang) / 2);
        const slopeCenterY = roofRidgeRise - ((halfSpan + overhang) / 2) * Math.tan(pitchRad);

        // Insulation layer
        const insSlab = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(roofW - 0.2, insThick, slopeHalfLen - 0.15)),
          matRoofIns,
        );
        insSlab.position.set(0, slopeCenterY + insThick * 0.35, slopeCenterZ);
        insSlab.rotation.x = sideSign * pitchRad;
        roofGroup.add(insSlab);

        // Outer covering layer (Tondach / Bramac / Lindab)
        const coverSlab = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(roofW, 0.09, slopeHalfLen + 0.06)),
          matRoofCover,
        );
        coverSlab.position.set(0, slopeCenterY + insThick * 0.85 + 0.05, slopeCenterZ);
        coverSlab.rotation.x = sideSign * pitchRad;
        coverSlab.castShadow = true;
        coverSlab.receiveShadow = true;
        roofGroup.add(coverSlab);

        // VELUX roof windows on lower-south slope (kept cleanly separated from PV array!)
        if (sideSign === 1 && config.veluxCount > 0) {
          const vCount = Math.min(config.veluxCount, Math.floor(W / 2.2));
          const veluxShiftDown = hvac.hasSolarPv ? slopeHalfLen * 0.22 : 0;
          for (let v = 0; v < vCount; v++) {
            const vx = -((vCount - 1) * 2.1) / 2 + v * 2.1;
            const vz = slopeCenterZ + veluxShiftDown * Math.cos(pitchRad);
            const vy =
              slopeCenterY -
              veluxShiftDown * Math.sin(pitchRad) +
              insThick * 0.9 +
              0.08;
            const vf = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.95, 0.13, 1.15)),
              matWindowFrame,
            );
            vf.position.set(vx, vy, vz);
            vf.rotation.x = pitchRad;
            roofGroup.add(vf);

            const vg = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.78, 0.15, 0.98)),
              matGlass,
            );
            vg.position.copy(vf.position);
            vg.rotation.x = pitchRad;
            roofGroup.add(vg);
          }
        }

        // Solar PV panels on upper-south slope (zero overlap with VELUX!)
        if (sideSign === 1 && showSolarPv) {
          const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
          const cols = Math.max(3, Math.floor((W - 1.8) / 1.45));
          const pvShiftUp = config.veluxCount > 0 ? -slopeHalfLen * 0.25 : -0.2;
          const pvLen = config.veluxCount > 0 ? Math.min(1.45, slopeHalfLen * 0.34) : 1.7;
          for (let c = 0; c < cols; c++) {
            const px = -((cols - 1) * 1.38) / 2 + c * 1.38;
            const pz = slopeCenterZ + pvShiftUp * Math.cos(pitchRad);
            const py =
              slopeCenterY -
              pvShiftUp * Math.sin(pitchRad) +
              insThick * 0.95 +
              0.15;
            const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.25, 0.045, pvLen)), pvMat);
            panel.position.set(px, py, pz);
            panel.rotation.x = pitchRad;
            panel.castShadow = true;
            roofGroup.add(panel);
          }
        }
      }

      // Ridge cap tiles
      const ridgeCap = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.14, 0.14, roofW, 8)),
        matRoofCover,
      );
      ridgeCap.rotation.z = Math.PI / 2;
      ridgeCap.position.set(0, roofRidgeRise + insThick * 0.9 + 0.12, 0);
      roofGroup.add(ridgeCap);
    } else if (config.roofShape === 'mono') {
      roofRidgeRise = Math.tan(pitchRad) * L;
      const slopeLen = (L + overhang * 2) / Math.cos(pitchRad);
      const insThick = Math.min(0.24, config.roofInsulationThicknessMm / 1000);

      // Sloped side walls closing the mono-pitch volume
      const monoShape = new THREE.Shape();
      monoShape.moveTo(-L / 2, 0);
      monoShape.lineTo(L / 2, 0);
      monoShape.lineTo(L / 2, roofRidgeRise);
      monoShape.closePath();
      const monoGeo = trackGeom(
        new THREE.ExtrudeGeometry(monoShape, { depth: wallT + facadeInsT, bevelEnabled: false }),
      );
      monoGeo.rotateY(Math.PI / 2);
      const gableMat = visiblePhase >= 7 ? matFacadeFinish : matMasonry;
      const mw1 = new THREE.Mesh(monoGeo, gableMat);
      mw1.position.set(-W / 2 - facadeInsT, 0, 0);
      roofGroup.add(mw1);
      const mw2 = new THREE.Mesh(monoGeo, gableMat);
      mw2.position.set(W / 2 - wallT, 0, 0);
      roofGroup.add(mw2);

      // High south/north wall infill
      const backFill = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W + facadeInsT * 2, roofRidgeRise, wallT + facadeInsT)),
        gableMat,
      );
      backFill.position.set(0, roofRidgeRise / 2, -L / 2 + (wallT - facadeInsT) / 2);
      roofGroup.add(backFill);

      // Rafters
      const rCount = Math.max(8, Math.floor(roofW / 0.9));
      for (let i = 0; i <= rCount; i++) {
        const rx = -roofW / 2 + (i / rCount) * roofW;
        const rafter = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.11, 0.18, slopeLen)),
          matTimber,
        );
        rafter.position.set(rx, roofRidgeRise / 2 - 0.08, 0);
        rafter.rotation.x = pitchRad;
        roofGroup.add(rafter);
      }

      const insM = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(roofW - 0.1, insThick, slopeLen - 0.1)),
        matRoofIns,
      );
      insM.position.set(0, roofRidgeRise / 2 + insThick * 0.35, 0);
      insM.rotation.x = pitchRad;
      roofGroup.add(insM);

      const coverM = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(roofW, 0.09, slopeLen)),
        matRoofCover,
      );
      coverM.position.set(0, roofRidgeRise / 2 + insThick * 0.85 + 0.05, 0);
      coverM.rotation.x = pitchRad;
      coverM.castShadow = true;
      coverM.receiveShadow = true;
      roofGroup.add(coverM);

      if (showSolarPv) {
        const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
        const cols = Math.max(3, Math.floor((W - 2) / 1.5));
        for (let c = 0; c < cols; c++) {
          const px = -((cols - 1) * 1.45) / 2 + c * 1.45;
          const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.3, 0.05, 1.9)), pvMat);
          panel.position.set(px, roofRidgeRise / 2 + insThick + 0.14, 0.3);
          panel.rotation.x = pitchRad;
          roofGroup.add(panel);
        }
      }
    } else {
      // HIP ROOF (Četverostrešni krov) — custom faceted geometry!
      const halfW = roofW / 2;
      const halfL = roofL / 2;
      const minHalf = Math.min(halfW, halfL);
      roofRidgeRise = Math.tan(pitchRad) * minHalf;
      const ridgeHalfLen = Math.max(0.1, Math.abs(halfW - halfL));
      const ridgeAlongX = halfW >= halfL;

      const r1 = ridgeAlongX
        ? new THREE.Vector3(-ridgeHalfLen, roofRidgeRise, 0)
        : new THREE.Vector3(0, roofRidgeRise, -ridgeHalfLen);
      const r2 = ridgeAlongX
        ? new THREE.Vector3(ridgeHalfLen, roofRidgeRise, 0)
        : new THREE.Vector3(0, roofRidgeRise, ridgeHalfLen);

      const cNW = new THREE.Vector3(-halfW, 0, -halfL);
      const cNE = new THREE.Vector3(halfW, 0, -halfL);
      const cSE = new THREE.Vector3(halfW, 0, halfL);
      const cSW = new THREE.Vector3(-halfW, 0, halfL);

      const verts: number[] = [];
      const uvs: number[] = [];
      const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
        verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        uvs.push(a.x * 0.2, a.z * 0.2, b.x * 0.2, b.z * 0.2, c.x * 0.2, c.z * 0.2);
      };

      if (ridgeAlongX) {
        // South slope
        pushTri(cSW, cSE, r2);
        pushTri(cSW, r2, r1);
        // North slope
        pushTri(cNE, cNW, r1);
        pushTri(cNE, r1, r2);
        // West hip
        pushTri(cNW, cSW, r1);
        // East hip
        pushTri(cSE, cNE, r2);
      } else {
        pushTri(cNW, cSW, r2);
        pushTri(cNW, r2, r1);
        pushTri(cSE, cNE, r1);
        pushTri(cSE, r1, r2);
        pushTri(cNE, cNW, r1);
        pushTri(cSW, cSE, r2);
      }

      const hipGeo = trackGeom(new THREE.BufferGeometry());
      hipGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      hipGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      hipGeo.computeVertexNormals();

      const hipMesh = new THREE.Mesh(hipGeo, matRoofCover);
      hipMesh.castShadow = true;
      hipMesh.receiveShadow = true;
      roofGroup.add(hipMesh);

      // Soffit underside
      const soffit = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(roofW, 0.08, roofL)),
        matTimber,
      );
      soffit.position.y = -0.02;
      roofGroup.add(soffit);

      if (showSolarPv) {
        const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
        const cols = Math.max(2, Math.floor((ridgeHalfLen * 2 + 2) / 1.45));
        for (let c = 0; c < cols; c++) {
          const px = -((cols - 1) * 1.35) / 2 + c * 1.35;
          const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.22, 0.05, 1.5)), pvMat);
          panel.position.set(px, roofRidgeRise * 0.55 + 0.14, halfL * 0.48);
          panel.rotation.x = pitchRad;
          roofGroup.add(panel);
        }
      }
    }

    // Rain gutters (žljebovi) along eave
    if (config.roofShape !== 'flat') {
      const gutterMat = makeMat({ color: '#3b424c', metalness: 0.72, roughness: 0.35 });
      for (const zSign of [-1, 1]) {
        const gut = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.075, 0.075, roofW, 8)),
          gutterMat,
        );
        gut.rotation.z = Math.PI / 2;
        gut.position.set(0, -0.06, zSign * (L / 2 + overhang));
        roofGroup.add(gut);
      }
    }
    tagPickable(roofGroup, 'roof');
  }

  // =========================================================================
  // ATTACHED GARAGE WITH SECTIONAL MOTOR DOOR (Phase 3+ Structure, Phase 6+ Door, Phase 7+ Facade)
  // =========================================================================
  if (config.hasGarage && visiblePhase >= 3) {
    const gSide = config.garageSide ?? 'west';
    const gW = config.garageWidthM ?? 4.2;
    const gL = Math.min(L, 6.4);
    const gH = Math.min(floorH + slabT, 3.05);
    const gSign = gSide === 'east' ? 1 : -1;
    const gCenterX = gSign * (W / 2 + facadeInsT + gW / 2 - 0.04);
    const gCenterZ = -L / 2 + gL / 2; // Flush with North street side!

    const garageGroup = new THREE.Group();
    garageGroup.position.set(gCenterX, 0, gCenterZ);

    // Deep grounded foundation plinth so garage never floats on slopes!
    const gPlinthH = Math.max(2.6, basementH + Math.tan((config.terrainSlopeDeg * Math.PI) / 180) * (W / 2 + gW) + 1.2);
    const gPlinth = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(gW + 0.16, gPlinthH, gL + 0.16)),
      matConcrete,
    );
    gPlinth.position.y = -gPlinthH / 2;
    gPlinth.receiveShadow = true;
    garageGroup.add(gPlinth);

    // Garage main envelope volume
    const gMat = visiblePhase >= 7 ? matFacadeFinish : matMasonry;
    const gBody = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(gW, gH, gL)),
      gMat,
    );
    gBody.position.y = gH / 2;
    gBody.castShadow = true;
    gBody.receiveShadow = true;
    garageGroup.add(gBody);

    // Dark parapet roof coping & gravel top
    const gCopingMat = makeMat({ color: '#2f343c', metalness: 0.65, roughness: 0.35 });
    const gCap = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(gW + 0.12, 0.14, gL + 0.12)),
      gCopingMat,
    );
    gCap.position.y = gH + 0.07;
    gCap.castShadow = true;
    garageGroup.add(gCap);

    // Motorized Hörmann Sectional Garage Door on North (-Z) street face!
    if (visiblePhase >= 6) {
      const doorW = Math.min(gW - 0.7, gW >= 5.2 ? 4.8 : 2.75);
      const doorH = Math.min(gH - 0.55, 2.25);
      const doorFrame = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(doorW + 0.16, doorH + 0.12, 0.12)),
        gCopingMat,
      );
      doorFrame.position.set(0, doorH / 2 + 0.04, -gL / 2 - 0.02);
      garageGroup.add(doorFrame);

      const doorPanel = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(doorW, doorH, 0.08)),
        makeMat({
          map: getGarageDoorTexture(),
          color: '#ffffff',
          roughness: 0.42,
          metalness: 0.35,
          thermalU: 1.1,
        }),
      );
      doorPanel.position.set(0, doorH / 2 + 0.04, -gL / 2 - 0.05);
      garageGroup.add(doorPanel);

      // Small rear garden service door on South (+Z) face of garage
      const rearDoor = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.95, 2.05, 0.08)),
        matWindowFrame,
      );
      rearDoor.position.set(0, 1.05, gL / 2 + 0.02);
      garageGroup.add(rearDoor);
    }

    buildingRig.add(garageGroup);
    tagPickable(garageGroup, visiblePhase >= 7 ? 'facade' : 'wall');
  }

  // =========================================================================
  // L-SHAPE ARCHITECTURAL WING (Courtyard Pavilion projecting South)
  // =========================================================================
  const lwW = config.hasLWing ? Math.min(W * 0.55, config.lWingWidthM ?? 4.8) : 0;
  const lwL = config.hasLWing ? config.lWingLengthM ?? 4.5 : 0;
  const lwSide = config.lWingSide ?? 'east';

  if (config.hasLWing && visiblePhase >= 3) {
    const lwH = floorH + slabT;
    const lwSign = lwSide === 'east' ? 1 : -1;
    const lwCenterX = lwSign * (W / 2 - lwW / 2);
    const lwCenterZ = L / 2 + facadeInsT + lwL / 2 - 0.04;

    const lwGroup = new THREE.Group();
    lwGroup.position.set(lwCenterX, 0, lwCenterZ);

    // Deep grounded plinth for sloped sites
    const lwPlinthH = Math.max(
      2.6,
      basementH + Math.tan((config.terrainSlopeDeg * Math.PI) / 180) * (L / 2 + lwL + 1.5) + 1.2,
    );
    const lwPlinth = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(lwW + 0.14, lwPlinthH, lwL + 0.14)),
      matPlinth,
    );
    lwPlinth.position.y = -lwPlinthH / 2;
    lwPlinth.receiveShadow = true;
    lwGroup.add(lwPlinth);

    const lwMat =
      visiblePhase >= 7
        ? config.hasStoneFacadeAccent
          ? matStoneFacade
          : matFacadeFinish
        : matMasonry;
    const lwBody = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(lwW, lwH, lwL)),
      lwMat,
    );
    lwBody.position.y = lwH / 2;
    lwBody.castShadow = true;
    lwBody.receiveShadow = true;
    lwGroup.add(lwBody);

    // Flat roof parapet coping
    const lwCapMat = makeMat({ color: '#2f343c', metalness: 0.65, roughness: 0.35 });
    const lwCap = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(lwW + 0.14, 0.16, lwL + 0.14)),
      lwCapMat,
    );
    lwCap.position.y = lwH + 0.08;
    lwCap.castShadow = true;
    lwGroup.add(lwCap);

    // Courtyard & South large architectural sliding glass walls on L-wing
    if (visiblePhase >= 6) {
      const glassFrameS = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(lwW * 0.72, floorH * 0.82, 0.12)),
        matWindowFrame,
      );
      glassFrameS.position.set(0, floorH * 0.43, lwL / 2 + 0.02);
      lwGroup.add(glassFrameS);

      const glassPaneS = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(lwW * 0.66, floorH * 0.76, 0.14)),
        matGlass,
      );
      glassPaneS.position.copy(glassFrameS.position);
      lwGroup.add(glassPaneS);

      // Courtyard-facing glass sliding wall
      const innerFaceX = -lwSign * (lwW / 2 + 0.02);
      const glassFrameIn = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.12, floorH * 0.82, lwL * 0.68)),
        matWindowFrame,
      );
      glassFrameIn.position.set(innerFaceX, floorH * 0.43, 0);
      lwGroup.add(glassFrameIn);

      const glassPaneIn = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.14, floorH * 0.76, lwL * 0.62)),
        matGlass,
      );
      glassPaneIn.position.copy(glassFrameIn.position);
      lwGroup.add(glassPaneIn);
    }

    buildingRig.add(lwGroup);
    tagPickable(lwGroup, visiblePhase >= 7 ? 'facade' : 'wall');
  }

  // DALMATIAN BENKOVAC CUT-STONE ARCHITECTURAL FACADE ACCENT VOLUME (Porsche Concept #2 Signature!)
  if (config.hasStoneFacadeAccent && visiblePhase >= 7 && !isXray && !isThermal) {
    const stoneGroup = new THREE.Group();
    const stoneRelief = 0.055;
    const accentH = config.floors >= 2 ? storyStep * 2 : floorH + slabT;

    if (config.hasLWing) {
      // Complementary vertical stone feature column framing the opposite main corner + entrance portal!
      const pierW = Math.min(2.6, W * 0.22);
      const oppSign = lwSide === 'east' ? -1 : 1;
      const pierX = oppSign * (W / 2 - pierW / 2 + 0.03);
      const southPier = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(pierW, floorH + slabT, stoneRelief)),
        matStoneFacade,
      );
      southPier.position.set(pierX, (floorH + slabT) / 2, L / 2 + facadeInsT + stoneRelief / 2);
      southPier.castShadow = true;
      southPier.receiveShadow = true;
      stoneGroup.add(southPier);

      // Matching Benkovac stone wrap on the side gable wall of that corner
      const sidePier = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(stoneRelief, floorH + slabT, Math.min(3.4, L * 0.35))),
        matStoneFacade,
      );
      sidePier.position.set(
        oppSign * (W / 2 + facadeInsT + stoneRelief / 2),
        (floorH + slabT) / 2,
        L / 2 - Math.min(3.4, L * 0.35) / 2,
      );
      sidePier.castShadow = true;
      sidePier.receiveShadow = true;
      stoneGroup.add(sidePier);
    } else {
      // Full-height architectural Benkovac stone accent bay on the right third of South & North facades!
      const bayW = Math.min(3.4, W * 0.3);
      const bayX = W / 2 - bayW / 2 - 0.15;
      const sBay = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(bayW, accentH, stoneRelief)),
        matStoneFacade,
      );
      sBay.position.set(bayX, accentH / 2, L / 2 + facadeInsT + stoneRelief / 2);
      sBay.castShadow = true;
      sBay.receiveShadow = true;
      stoneGroup.add(sBay);

      // North entrance stone feature surround
      const nBay = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(Math.min(3.0, W * 0.28), floorH + slabT, stoneRelief)),
        matStoneFacade,
      );
      nBay.position.set(0, (floorH + slabT) / 2, -(L / 2 + facadeInsT + stoneRelief / 2));
      nBay.castShadow = true;
      nBay.receiveShadow = true;
      stoneGroup.add(nBay);
    }

    buildingRig.add(stoneGroup);
    tagPickable(stoneGroup, 'facade');
  }

  // SOFT ARCHVIZ GROUND AMBIENT-OCCLUSION CONTACT SHADOW (Grounds villa cleanly onto terrain at 0 GPU cost!)
  if (inspection.showTerrain && !isXray && !isThermal && visiblePhase >= 3) {
    const aoCanvas = document.createElement('canvas');
    aoCanvas.width = 128;
    aoCanvas.height = 128;
    const actx = aoCanvas.getContext('2d');
    if (actx) {
      const grad = actx.createRadialGradient(64, 64, 24, 64, 64, 64);
      grad.addColorStop(0, 'rgba(10, 12, 16, 0.46)');
      grad.addColorStop(0.62, 'rgba(10, 12, 16, 0.24)');
      grad.addColorStop(1, 'rgba(10, 12, 16, 0.0)');
      actx.fillStyle = grad;
      actx.fillRect(0, 0, 128, 128);
      const aoTex = new THREE.CanvasTexture(aoCanvas);
      staticDisposableTextures.push(aoTex); // auto-disposed on rebuild (never scrolled!)
      const aoPlane = new THREE.Mesh(
        trackGeom(new THREE.PlaneGeometry(W + 3.6, L + 3.6)),
        trackMat(
          new THREE.MeshBasicMaterial({
            map: aoTex,
            transparent: true,
            depthWrite: false,
          }),
        ),
      );
      aoPlane.rotation.x = -Math.PI / 2;
      aoPlane.position.set(0, 0.04, 0);
      buildingRig.add(aoPlane);
    }
  }

  // =========================================================================
  // SCHIEDEL CHIMNEY STACK + MODERN INTERIOR FIREPLACE
  // =========================================================================
  if (config.hasChimney && visiblePhase >= 5) {
    const chimX = -W * 0.36;
    const chimZ = -L * 0.08;
    const chimTopY = eaveY + roofRidgeRise + 1.15;
    const chimMat = makeMat({ color: '#383d45', roughness: 0.78, metalness: 0.12 });
    const steelCapMat = makeMat({ color: '#b5bcc4', metalness: 0.85, roughness: 0.22 });

    // Exterior visible chimney shaft rising cleanly through roof
    const shaftStart = Math.max(0.1, eaveY - 0.5);
    const shaftH = chimTopY - shaftStart;
    const shaft = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.48, shaftH, 0.48)),
      chimMat,
    );
    shaft.position.set(chimX, shaftStart + shaftH / 2, chimZ);
    shaft.castShadow = true;
    buildingRig.add(shaft);

    // Stainless steel flue & rain cap
    const flue = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.13, 0.13, 0.35, 14)),
      steelCapMat,
    );
    flue.position.set(chimX, chimTopY + 0.16, chimZ);
    buildingRig.add(flue);

    const rainHood = new THREE.Mesh(
      trackGeom(new THREE.ConeGeometry(0.26, 0.14, 14)),
      steelCapMat,
    );
    rainHood.position.set(chimX, chimTopY + 0.4, chimZ);
    buildingRig.add(rainHood);

    // Modern Interior Hearth & Glowing Fireplace inside Ground Floor Living Room!
    if (visiblePhase >= 8 && !isXray && !isThermal) {
      const hearth = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(1.15, floorH, 0.52)),
        makeMat({ color: '#34383f', roughness: 0.82 }),
      );
      hearth.position.set(chimX, floorH / 2, chimZ);
      hearth.castShadow = true;
      buildingRig.add(hearth);

      const emberBox = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.76, 0.42, 0.06)),
        makeMat({
          color: '#ff6a1a',
          emissive: '#ff5500',
          emissiveIntensity: 1.4,
          roughness: 0.3,
        }),
      );
      emberBox.position.set(chimX, 0.72, chimZ + 0.25);
      buildingRig.add(emberBox);
    }
  }

  // =========================================================================
  // 8. EXTERIOR HVAC HEAT PUMP UNIT & ENTRANCE PAVING
  // =========================================================================
  if (visiblePhase >= 8) {
    // Sleek outdoor Heat Pump unit (Daikin / Vaillant) placed clear of garage & windows
    if (config.hvacSystem !== 'gas_condensing') {
      const hpGroup = new THREE.Group();
      const hpOnWest = config.hasGarage && config.garageSide === 'east';
      const hpX = hpOnWest ? -(W / 2 + facadeInsT + 1.05) : W / 2 + facadeInsT + 1.05;
      const hpZ = -L * 0.4;
      const groundY = terrainElevationAt(
        hpX,
        hpZ,
        config.terrainSlopeDeg,
        config.slopeDirection,
        config.siteLocation,
      );
      const padTopY = Math.max(-0.08, groundY + 0.08);
      hpGroup.position.set(hpX, padTopY, hpZ);

      // Grounded concrete mounting plinth extending deep into sloped terrain
      const padH = 1.6;
      const pad = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.75, padH, 1.35)),
        matConcrete,
      );
      pad.position.y = -padH / 2;
      pad.receiveShadow = true;
      hpGroup.add(pad);

      // Rubber vibration feet
      const footMat = makeMat({ color: '#1e242b', roughness: 0.9 });
      for (const fz of [-0.42, 0.42]) {
        const foot = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.42, 0.08, 0.1)), footMat);
        foot.position.set(0, 0.04, fz);
        hpGroup.add(foot);
      }

      const casing = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.45, 0.92, 1.08)),
        makeMat({ color: '#e2e6eb', roughness: 0.45, metalness: 0.25 }),
      );
      casing.position.y = 0.54;
      casing.castShadow = true;
      hpGroup.add(casing);

      const fanGrille = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20)),
        makeMat({ color: '#1e242b', roughness: 0.5, metalness: 0.5 }),
      );
      fanGrille.rotation.z = Math.PI / 2;
      fanGrille.position.set(0.22, 0.56, 0.12);
      hpGroup.add(fanGrille);

      buildingRig.add(hpGroup);
      tagPickable(hpGroup, 'hvac');
    }

    // Southern architectural patio deck with Dalmatian cut limestone paving & deep grounded plinth!
    const patioTopY = -0.04;
    const patioPlinthH = Math.max(2.6, basementH + Math.tan((config.terrainSlopeDeg * Math.PI) / 180) * (L / 2 + 3.2) + 1.2);
    const patioDeck = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(W * 0.76, 0.14, 2.75)),
      makeMat({
        map: getLimestonePavingTexture(4, 2),
        color: '#ffffff',
        roughness: 0.78,
        thermalU: 0.18,
        xrayGhost: true,
      }),
    );
    patioDeck.position.set(0, patioTopY - 0.07, L / 2 + facadeInsT + 1.4);
    patioDeck.receiveShadow = true;
    patioDeck.castShadow = true;
    buildingRig.add(patioDeck);

    const patioBase = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(W * 0.74, patioPlinthH, 2.62)),
      matPlinth,
    );
    patioBase.position.set(0, patioTopY - 0.14 - patioPlinthH / 2, L / 2 + facadeInsT + 1.4);
    patioBase.receiveShadow = true;
    buildingRig.add(patioBase);

    // Subtle Architectural Contact AO shadow grounding the building onto terrain
    if (!isXray && !isThermal && config.terrainSlopeDeg <= 5) {
      const aoMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: getContactAoTexture(),
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      );
      const aoPlane = new THREE.Mesh(
        trackGeom(new THREE.PlaneGeometry(W + 4.4, L + 4.4)),
        aoMat,
      );
      aoPlane.rotation.x = -Math.PI / 2;
      aoPlane.position.set(0, 0.025, 0);
      buildingRig.add(aoPlane);
    }

    // OUTDOOR PATIO LOUNGE SET + TEAK TABLE + WARM LANTERN UNDER PERGOLA / SOUTH TERRACE
    if (visiblePhase >= 7 && !isXray && !isThermal && config.buildingType !== 'steel_hall') {
      const loungeX = config.hasLWing
        ? lwSide === 'east'
          ? -(lwW / 2 + 0.15)
          : lwW / 2 + 0.15
        : 0;
      const loungeZ = L / 2 + facadeInsT + 1.45;
      const loungeGroup = new THREE.Group();
      loungeGroup.position.set(loungeX, patioTopY, loungeZ);

      const matTeak = makeMat({ color: '#a5794d', roughness: 0.76 });
      const matOutAlu = makeMat({ color: '#262a30', metalness: 0.65, roughness: 0.36 });
      const matOutCushion = makeMat({ color: '#f1ede4', roughness: 0.92 });
      const matOutPillow = makeMat({ color: '#b8502a', roughness: 0.88 });

      // Outdoor teak dining/lounge table
      const tTop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.75, 0.06, 0.88)), matTeak);
      tTop.position.set(0, 0.68, 0.08);
      tTop.castShadow = true;
      tTop.receiveShadow = true;
      loungeGroup.add(tTop);
      for (const lx of [-0.76, 0.76]) {
        for (const lz of [-0.34, 0.34]) {
          const leg = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.055, 0.66, 0.055)), matOutAlu);
          leg.position.set(lx, 0.33, 0.08 + lz);
          loungeGroup.add(leg);
        }
      }

      // Warm table lantern (glows golden in Night LED mode!)
      const lantern = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 10)),
        makeMat({
          color: isNightLed ? '#ffe0a3' : '#d8d2c7',
          emissive: isNightLed ? '#ffad42' : '#000000',
          emissiveIntensity: isNightLed ? 2.4 : 0,
          roughness: 0.3,
        }),
      );
      lantern.position.set(0, 0.83, 0.08);
      loungeGroup.add(lantern);

      // Outdoor upholstered sofa bench along north edge + 2 lounge armchairs facing terrace
      const benchBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.9, 0.34, 0.64)), matOutAlu);
      benchBase.position.set(0, 0.17, -0.78);
      benchBase.castShadow = true;
      loungeGroup.add(benchBase);
      const benchSeat = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.82, 0.12, 0.6)), matOutCushion);
      benchSeat.position.set(0, 0.4, -0.76);
      loungeGroup.add(benchSeat);
      const benchBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.82, 0.36, 0.12)), matOutCushion);
      benchBack.position.set(0, 0.62, -1.02);
      loungeGroup.add(benchBack);

      for (const px of [-0.55, 0.55]) {
        const pil = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.32, 0.24, 0.1)), matOutPillow);
        pil.position.set(px, 0.58, -0.92);
        pil.rotation.x = -0.18;
        loungeGroup.add(pil);
      }

      // 2 side outdoor armchairs
      for (const sx of [-1.28, 1.28]) {
        const chBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.58, 0.36, 0.58)), matOutAlu);
        chBase.position.set(sx, 0.18, 0.08);
        chBase.castShadow = true;
        loungeGroup.add(chBase);
        const chCush = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.54, 0.1, 0.54)), matOutCushion);
        chCush.position.set(sx, 0.41, 0.08);
        loungeGroup.add(chCush);
        const chBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.1, 0.36, 0.54)), matOutCushion);
        chBack.position.set(sx + (sx > 0 ? 0.24 : -0.24), 0.62, 0.08);
        loungeGroup.add(chBack);
      }

      buildingRig.add(loungeGroup);
    }

    // BIOCLIMATIC ALU PERGOLA OVER SOUTH TERRACE (Shifts clear of L-Wing!)
    if (config.hasPergola && !isXray && !isThermal) {
      const pergMat = makeMat({ color: '#2b3038', metalness: 0.68, roughness: 0.32 });
      const pergW = config.hasLWing ? Math.max(3.2, W - lwW - 0.6) : Math.min(W * 0.7, 7.8);
      const pergD = 2.65;
      const pergH = Math.min(floorH - 0.05, 2.75);
      const pergCenterX = config.hasLWing
        ? lwSide === 'east'
          ? -(lwW / 2 + 0.15)
          : lwW / 2 + 0.15
        : 0;
      const pergCenterZ = L / 2 + facadeInsT + pergD / 2 + 0.06;

      const pergGroup = new THREE.Group();
      pergGroup.position.set(pergCenterX, patioTopY, pergCenterZ);

      // 4 perimeter columns
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.12, pergH, 0.12)),
            pergMat,
          );
          post.position.set(sx * (pergW / 2 - 0.08), pergH / 2, sz * (pergD / 2 - 0.08));
          post.castShadow = true;
          pergGroup.add(post);
        }
      }
      // Perimeter roof beams
      for (const sz of [-1, 1]) {
        const beam = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(pergW, 0.18, 0.12)),
          pergMat,
        );
        beam.position.set(0, pergH - 0.09, sz * (pergD / 2 - 0.08));
        beam.castShadow = true;
        pergGroup.add(beam);
      }
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.12, 0.18, pergD)),
          pergMat,
        );
        beam.position.set(sx * (pergW / 2 - 0.08), pergH - 0.09, 0);
        beam.castShadow = true;
        pergGroup.add(beam);
      }
      // Motorized angled bioclimatic ALU louver blades (casts crisp architectural striped shadows!)
      const bladeCount = Math.max(8, Math.floor(pergD / 0.19));
      for (let b = 0; b < bladeCount; b++) {
        const bz = -pergD / 2 + 0.22 + (b / Math.max(1, bladeCount - 1)) * (pergD - 0.44);
        const blade = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(pergW - 0.26, 0.025, 0.14)),
          pergMat,
        );
        blade.position.set(0, pergH - 0.07, bz);
        blade.rotation.x = 0.45;
        blade.castShadow = true;
        pergGroup.add(blade);
      }
      buildingRig.add(pergGroup);
    }

    // ARCHITECTURAL SWIMMING POOL + LIMESTONE SUN DECK + LOUNGERS!
    if (config.hasPool && !isXray && !isThermal) {
      const pL = config.poolLengthM ?? 8.5;
      const pW = config.poolWidthM ?? 4.0;
      const poolCenterX = config.hasLWing
        ? lwSide === 'east'
          ? -Math.min(1.8, lwW * 0.35)
          : Math.min(1.8, lwW * 0.35)
        : 0;
      const poolCenterZ = L / 2 + facadeInsT + Math.max(3.6, lwL + 0.6) + pW / 2;
      const deckTopY = Math.min(
        -0.12,
        terrainElevationAt(
          poolCenterX,
          poolCenterZ - pW / 2,
          config.terrainSlopeDeg,
          config.slopeDirection,
          config.siteLocation,
        ) + 0.32,
      );
      const basinPlinthH = Math.max(
        2.8,
        Math.tan((config.terrainSlopeDeg * Math.PI) / 180) * (pW + 4) + 1.8,
      );

      const poolGroup = new THREE.Group();
      poolGroup.position.set(poolCenterX, deckTopY, poolCenterZ);

      // Deep grounded infinity retaining base into sloped terrain
      const deckW = pL + 2.6;
      const deckD = pW + 2.4;
      const basePlinth = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(deckW - 0.12, basinPlinthH, deckD - 0.12)),
        matPlinth,
      );
      basePlinth.position.y = -basinPlinthH / 2 - 0.08;
      basePlinth.receiveShadow = true;
      poolGroup.add(basePlinth);

      // Warm Dalmatian cut limestone sun deck framing around pool + crisp stone coping edge
      const deckMat = makeMat({
        map: getLimestonePavingTexture(5, 3),
        color: '#ffffff',
        roughness: 0.76,
      });
      const copingMat = makeMat({ color: '#ece6da', roughness: 0.62 });
      const borderT = 1.45;
      const addDeckEdge = (bx: number, bz: number, px: number, pz: number) => {
        const m = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, 0.16, bz)), deckMat);
        m.position.set(px, -0.06, pz);
        m.receiveShadow = true;
        m.castShadow = true;
        poolGroup.add(m);
      };
      addDeckEdge(deckW, borderT, 0, -(pW / 2 + borderT / 2));
      addDeckEdge(deckW, borderT, 0, pW / 2 + borderT / 2);
      addDeckEdge(borderT, pW, -(pL / 2 + borderT / 2), 0);
      addDeckEdge(borderT, pW, pL / 2 + borderT / 2, 0);

      // Raised travertine coping stones framing water edge
      const addCoping = (bx: number, bz: number, px: number, pz: number) => {
        const c = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(bx, 0.05, bz)), copingMat);
        c.position.set(px, 0.04, pz);
        c.receiveShadow = true;
        c.castShadow = true;
        poolGroup.add(c);
      };
      addCoping(pL + 0.56, 0.28, 0, -(pW / 2 + 0.14));
      addCoping(pL + 0.56, 0.28, 0, pW / 2 + 0.14);
      addCoping(0.28, pW, -(pL / 2 + 0.14), 0);
      addCoping(0.28, pW, pL / 2 + 0.14, 0);

      // Recessed turquoise ceramic mosaic pool floor & inner walls with sunlit caustics
      const poolMosaicMat = makeMat({
        map: getPoolMosaicTexture(5, 3),
        color: '#ffffff',
        roughness: 0.35,
      });
      const poolFloor = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(pL, 0.12, pW)),
        poolMosaicMat,
      );
      poolFloor.position.y = -0.58;
      poolGroup.add(poolFloor);

      // Animated shimmering Mediterranean turquoise water surface (+ Underwater LED Glow in Night Mode!)
      const waterBumpTex = createWaterRippleBumpTexture();
      waterBumpTextures.push(waterBumpTex);
      const waterMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(isNightLed ? '#22e4f0' : '#1fa3c7'),
          emissive: new THREE.Color(isNightLed ? '#0ea5c6' : '#000000'),
          emissiveIntensity: isNightLed ? 1.2 : 0,
          bumpMap: waterBumpTex,
          bumpScale: 0.045,
          transparent: true,
          opacity: isNightLed ? 0.86 : 0.66,
          roughness: 0.05,
          metalness: 0.08,
          reflectivity: 0.96,
          ior: 1.333,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: isNightLed ? 1.2 : 2.25,
        }),
      );
      const waterMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(pL - 0.04, 0.44, pW - 0.04)),
        waterMat,
      );
      if (isNightLed) {
        const poolLedLight = new THREE.PointLight('#22e8f6', 3.8, 16, 1.5);
        poolLedLight.position.set(0, 0.45, 0);
        poolGroup.add(poolLedLight);
      }
      waterMesh.position.y = -0.26;
      poolGroup.add(waterMesh);

      // Brushed stainless steel pool ladder handrails
      const inoxMat = makeMat({ color: '#d9e0e7', metalness: 0.92, roughness: 0.16, envMapIntensity: 1.6 });
      for (const lz of [-0.26, 0.26]) {
        const rail = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 10)), inoxMat);
        rail.position.set(pL / 2 - 0.18, 0.28, lz);
        poolGroup.add(rail);
      }

      // 2–4 Designer Resort Sun Loungers, Teak Side Tables & Cantilever Umbrellas!
      const mg = config.mediterraneanGarden;
      const showLoungers = !mg || !mg.enabled || mg.hasSunLoungers;
      const showShower = !mg || !mg.enabled || mg.hasOutdoorShower;
      const showSummerKitchen = !mg || !mg.enabled || mg.hasSummerKitchen;

      const loungerMat = makeMat({ color: '#f5f1ea', roughness: 0.86 });
      const towelMat = makeMat({ color: '#c0653e', roughness: 0.92 });
      const teakMat = makeMat({ color: '#a5794d', roughness: 0.74 });
      const frameMat = makeMat({ color: '#2b3038', metalness: 0.68, roughness: 0.32, envMapIntensity: 1.2 });

      if (showLoungers) {
        const loungerXs = pL >= 8.2 ? [-2.7, -1.15, 1.15, 2.7] : [-1.45, 1.45];
        for (const lx of loungerXs) {
          const lz = -(pW / 2 + 0.82);
          const legBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.7, 0.16, 1.72)), frameMat);
          legBase.position.set(lx, 0.12, lz);
          legBase.castShadow = true;
          poolGroup.add(legBase);

          const bed = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.74, 0.1, 1.32)), loungerMat);
          bed.position.set(lx, 0.25, lz + 0.28);
          bed.castShadow = true;
          poolGroup.add(bed);

          const backrest = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.74, 0.1, 0.66)), loungerMat);
          backrest.position.set(lx, 0.42, lz - 0.62);
          backrest.rotation.x = 0.56;
          backrest.castShadow = true;
          poolGroup.add(backrest);

          const pillow = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.46, 0.09, 0.24)), towelMat);
          pillow.position.set(lx, 0.52, lz - 0.72);
          pillow.rotation.x = 0.56;
          poolGroup.add(pillow);
        }

        // Teak resort side tables between loungers
        const tableXs = pL >= 8.2 ? [-1.92, 1.92] : [0];
        for (const tx of tableXs) {
          const tz = -(pW / 2 + 0.82);
          const tblTop = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 14)), teakMat);
          tblTop.position.set(tx, 0.42, tz);
          tblTop.castShadow = true;
          poolGroup.add(tblTop);
          const tblLeg = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.03, 0.12, 0.4, 10)), frameMat);
          tblLeg.position.set(tx, 0.2, tz);
          poolGroup.add(tblLeg);
        }

        // Architectural Cantilever Sun Umbrella(s) beside loungers
        const umbrellaXs = pL >= 8.2 ? [-3.65, 3.65] : [-3.05];
        for (const umbX of umbrellaXs) {
          const umbZ = -(pW / 2 + 0.86);
          const umbBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.58, 0.1, 0.58)), frameMat);
          umbBase.position.set(umbX, 0.07, umbZ);
          poolGroup.add(umbBase);
          const umbPole = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.036, 0.042, 2.58, 10)), frameMat);
          umbPole.position.set(umbX, 1.34, umbZ);
          umbPole.castShadow = true;
          poolGroup.add(umbPole);
          const canopyShift = umbX < 0 ? 0.72 : -0.72;
          const umbArm = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.95, 0.045, 0.045)), frameMat);
          umbArm.position.set(umbX + canopyShift * 0.5, 2.48, umbZ + 0.12);
          poolGroup.add(umbArm);
          const umbCanopy = new THREE.Mesh(
            trackGeom(new THREE.ConeGeometry(1.78, 0.4, 8)),
            makeMat({ color: '#efe9dd', roughness: 0.88 }),
          );
          umbCanopy.position.set(umbX + canopyShift, 2.55, umbZ + 0.22);
          umbCanopy.castShadow = true;
          poolGroup.add(umbCanopy);
        }
      }

      // OUTDOOR SOLAR POOL SHOWER ON TEAK & WHITE PEBBLE DRAINAGE PAD
      if (showShower) {
        const shX = -(pL / 2 + 0.86);
        const shZ = pW / 2 - 0.55;
        const showerGroup = new THREE.Group();
        showerGroup.position.set(shX, 0.02, shZ);

        // White Dalmatian pebble drainage frame + teak duckboard
        const pebbleBase = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(1.05, 0.05, 1.05)),
          makeMat({ color: '#ece9e2', roughness: 0.92 }),
        );
        pebbleBase.position.set(0, 0.025, 0);
        pebbleBase.receiveShadow = true;
        showerGroup.add(pebbleBase);

        const teakPad = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.84, 0.04, 0.84)),
          teakMat,
        );
        teakPad.position.set(0, 0.06, 0);
        teakPad.receiveShadow = true;
        showerGroup.add(teakPad);

        // Tall brushed anthracite/solar curved shower column (2.25 m)
        const colMesh = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.065, 0.075, 2.22, 14)),
          frameMat,
        );
        colMesh.position.set(-0.32, 1.15, 0);
        colMesh.castShadow = true;
        showerGroup.add(colMesh);

        // Overhead rain shower arm & wide stainless disc head
        const armMesh = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.42, 0.032, 0.032)),
          inoxMat,
        );
        armMesh.position.set(-0.12, 2.2, 0);
        showerGroup.add(armMesh);

        const rainHead = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 16)),
          inoxMat,
        );
        rainHead.position.set(0.06, 2.15, 0);
        showerGroup.add(rainHead);

        // Mixer valve & lower foot-wash tap
        const mixer = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10)),
          inoxMat,
        );
        mixer.rotation.z = Math.PI / 2;
        mixer.position.set(-0.22, 1.12, 0);
        showerGroup.add(mixer);

        const footTap = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8)),
          inoxMat,
        );
        footTap.rotation.z = Math.PI / 2;
        footTap.position.set(-0.22, 0.42, 0);
        showerGroup.add(footTap);

        poolGroup.add(showerGroup);
      }

      // DALMATIAN STONE SUMMER KITCHEN & AUTHENTIC KOMIN BBQ BESIDE POOL
      if (showSummerKitchen) {
        const stoneMat = makeMat({
          map: getDryStoneWallTexture(1.6, 1.2),
          color: '#ece6da',
          roughness: 0.88,
        });
        const graniteMat = makeMat({ color: '#24282e', roughness: 0.28, metalness: 0.22 });
        const terracottaCapMat = makeMat({ color: '#b55638', roughness: 0.78 });

        const bbqGroup = new THREE.Group();
        bbqGroup.position.set(pL / 2 + 0.88, 0.02, 0.1);

        // Benkovac stone base counter body
        const bbqBody = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.82, 0.88, 2.65)),
          stoneMat,
        );
        bbqBody.position.set(0, 0.44, 0);
        bbqBody.castShadow = true;
        bbqBody.receiveShadow = true;
        bbqGroup.add(bbqBody);

        // Under-counter teak cabinet doors facing pool
        for (const dz of [-0.62, 0.62]) {
          const door = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.04, 0.62, 0.64)), teakMat);
          door.position.set(-0.41, 0.42, dz);
          bbqGroup.add(door);
        }

        // Polished dark granite countertop
        const bbqCounter = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.92, 0.065, 2.75)),
          graniteMat,
        );
        bbqCounter.position.set(0, 0.91, 0);
        bbqCounter.castShadow = true;
        bbqGroup.add(bbqCounter);

        // Dalmatian Stone Komin Fireplace Hearth + Tapered Chimney Stack!
        const kominZ = -0.68;
        const hearthBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.18, 0.82, 1.04)), stoneMat);
        hearthBack.position.set(0.32, 1.35, kominZ);
        hearthBack.castShadow = true;
        bbqGroup.add(hearthBack);
        for (const side of [-0.46, 0.46]) {
          const cheek = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.68, 0.82, 0.14)), stoneMat);
          cheek.position.set(0.04, 1.35, kominZ + side);
          cheek.castShadow = true;
          bbqGroup.add(cheek);
        }
        // Tapered stone chimney hood & flue
        const hood = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.24, 0.56, 0.68, 4)),
          stoneMat,
        );
        hood.rotation.y = Math.PI / 4;
        hood.position.set(0.08, 2.08, kominZ);
        hood.castShadow = true;
        bbqGroup.add(hood);

        const flue = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.38, 0.62, 0.38)), stoneMat);
        flue.position.set(0.08, 2.68, kominZ);
        flue.castShadow = true;
        bbqGroup.add(flue);

        const kominCap = new THREE.Mesh(
          trackGeom(new THREE.ConeGeometry(0.36, 0.16, 4)),
          terracottaCapMat,
        );
        kominCap.rotation.y = Math.PI / 4;
        kominCap.position.set(0.08, 3.06, kominZ);
        bbqGroup.add(kominCap);

        // Inox grill grate + glowing warm charcoal embers in Night LED mode!
        const grillGrate = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.48, 0.03, 0.66)),
          inoxMat,
        );
        grillGrate.position.set(0.02, 1.06, kominZ);
        bbqGroup.add(grillGrate);

        if (isNightLed) {
          const embers = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.36, 0.05, 0.52)),
            makeMat({ color: '#ff6a00', emissive: '#ff4d00', emissiveIntensity: 3.0 }),
          );
          embers.position.set(0.02, 0.97, kominZ);
          bbqGroup.add(embers);
          const fireLight = new THREE.PointLight('#ff8438', 1.8, 7, 1.8);
          fireLight.position.set(-0.1, 1.25, kominZ);
          bbqGroup.add(fireLight);
        }

        // Outdoor stainless sink basin + curved faucet
        const sinkBasin = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.46, 0.03, 0.52)),
          inoxMat,
        );
        sinkBasin.position.set(0, 0.945, 0.72);
        bbqGroup.add(sinkBasin);
        const faucet = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.015, 0.018, 0.3, 8)),
          inoxMat,
        );
        faucet.position.set(0.24, 1.09, 0.72);
        bbqGroup.add(faucet);

        // 3 Outdoor teak bar stools facing summer kitchen
        for (const bz of [-0.62, 0.06, 0.74]) {
          const sLeg = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.03, 0.14, 0.64, 8)), frameMat);
          sLeg.position.set(-0.68, 0.32, bz);
          bbqGroup.add(sLeg);
          const sTop = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.18, 0.17, 0.06, 12)),
            teakMat,
          );
          sTop.position.set(-0.68, 0.66, bz);
          bbqGroup.add(sTop);
        }

        poolGroup.add(bbqGroup);
      }

      buildingRig.add(poolGroup);
    }

    // ARCHITECTURAL NIGHT LED LIGHTING (21:30 — Warm 2700K Up/Down Facade Sconces, Soffit LED Strips & Terrace Glow)
    if (isNightLed && visiblePhase >= 7) {
      const ledGroup = new THREE.Group();
      const matSconceBody = makeMat({ color: '#1f2329', roughness: 0.4, metalness: 0.65 });
      const matWarmLed = makeMat({
        color: '#ffe4b5',
        emissive: '#ffae42',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      const matBeamCone = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffbe66',
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );

      const addWallSconce = (x: number, y: number, z: number) => {
        const body = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.11, 0.26, 0.1)),
          matSconceBody,
        );
        body.position.set(x, y, z);
        ledGroup.add(body);

        const lens = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.09, 0.28, 0.08)),
          matWarmLed,
        );
        lens.position.set(x, y, z);
        ledGroup.add(lens);

        // Subtle upward & downward architectural light wash cones
        const upCone = new THREE.Mesh(
          trackGeom(new THREE.ConeGeometry(0.45, 1.35, 10, 1, true)),
          matBeamCone,
        );
        upCone.position.set(x, y + 0.75, z);
        upCone.rotation.x = Math.PI;
        ledGroup.add(upCone);

        const downCone = new THREE.Mesh(
          trackGeom(new THREE.ConeGeometry(0.48, 1.45, 10, 1, true)),
          matBeamCone,
        );
        downCone.position.set(x, y - 0.8, z);
        ledGroup.add(downCone);
      };

      const southFaceZ = L / 2 + facadeInsT + 0.06;
      const northFaceZ = -(L / 2 + facadeInsT + 0.06);
      const sconceXs = [-W / 2 + 0.45, 0, W / 2 - 0.45];

      for (let f = 0; f < Math.min(config.floors, 4); f++) {
        const sy = f * storyStep + 1.85;
        sconceXs.forEach((sx) => {
          addWallSconce(sx, sy, southFaceZ);
          if (f === 0) addWallSconce(sx, sy, northFaceZ);
        });
      }

      // Continuous warm architectural LED strip along South terrace / balcony soffit & cornice
      const stripGeo = trackGeom(new THREE.BoxGeometry(W - 0.5, 0.04, 0.06));
      const southStrip = new THREE.Mesh(stripGeo, matWarmLed);
      southStrip.position.set(0, floorH - 0.04, southFaceZ + 0.05);
      ledGroup.add(southStrip);

      if (config.hasBalcony && config.floors >= 2) {
        const bStrip = new THREE.Mesh(stripGeo, matWarmLed);
        bStrip.position.set(
          0,
          storyStep - 0.08,
          southFaceZ + (config.balconyDepthM ?? 1.8) - 0.15,
        );
        ledGroup.add(bStrip);
      }

      // Warm exterior point lights casting golden architectural glow on patio & entrance
      const southPatioLight = new THREE.PointLight('#ffb95c', 3.2, 16, 1.5);
      southPatioLight.position.set(0, 2.6, southFaceZ + 1.8);
      ledGroup.add(southPatioLight);

      const northEntryLight = new THREE.PointLight('#ffc470', 2.4, 13, 1.6);
      northEntryLight.position.set(0, 2.5, northFaceZ - 1.4);
      ledGroup.add(northEntryLight);

      buildingRig.add(ledGroup);
    }

    // 3D EV WALLBOX CHARGER (11/22 kW) ON GARAGE OR NORTH ENTRANCE WALL
    if (config.solarEv?.enabled && config.solarEv?.hasEvCharger && !isXray && !isThermal) {
      const evGroup = new THREE.Group();
      const evX = config.hasGarage
        ? config.garageSide === 'west'
          ? -(W / 2 + 1.4)
          : W / 2 + 1.4
        : Math.min(W / 2 - 1.1, 2.2);
      const evZ = -(L / 2 + facadeInsT + 0.08);
      evGroup.position.set(evX, 1.32, evZ);

      const evBox = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.28, 0.42, 0.12)),
        makeMat({ color: '#1e2228', roughness: 0.35, metalness: 0.5 }),
      );
      evBox.castShadow = true;
      evGroup.add(evBox);

      // Glowing emerald status LED ring
      const evLed = new THREE.Mesh(
        trackGeom(new THREE.TorusGeometry(0.065, 0.012, 8, 20)),
        makeMat({
          color: '#10b981',
          emissive: '#10b981',
          emissiveIntensity: isNightLed ? 2.6 : 1.1,
        }),
      );
      evLed.position.set(0, 0.05, -0.065);
      evGroup.add(evLed);

      // Coiled Type-2 charging cable
      const evCable = new THREE.Mesh(
        trackGeom(new THREE.TorusGeometry(0.14, 0.016, 8, 20)),
        makeMat({ color: '#141413', roughness: 0.85 }),
      );
      evCable.position.set(0, -0.26, -0.02);
      evGroup.add(evCable);

      buildingRig.add(evGroup);
    }

    // PARKED MODERN ELECTRIC SUV ON NORTH DRIVEWAY (+ LIVE TYPE-2 CABLE TO EV WALLBOX!)
    if (
      visiblePhase >= 7 &&
      !isXray &&
      !isThermal &&
      inspection.showEnvironment &&
      !config.multiUnit?.enabled
    ) {
      const carX = config.hasGarage
        ? config.garageSide === 'west'
          ? -(W / 2 + (config.garageWidthM ?? 4.2) * 0.5)
          : W / 2 + (config.garageWidthM ?? 4.2) * 0.5
        : Math.min(W / 2 - 0.6, 1.5);
      const carZ = -(L / 2 + facadeInsT + 3.05);
      const carGroundY = terrainElevationAt(
        carX,
        carZ,
        config.terrainSlopeDeg,
        config.slopeDirection,
        config.siteLocation,
      );

      const carGroup = new THREE.Group();
      carGroup.position.set(carX, carGroundY, carZ);

      const matCarBody = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#d8dce2',
          metalness: 0.42,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.85,
        }),
      );
      const matCarGlass = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#1b2430',
          metalness: 0.25,
          roughness: 0.06,
          clearcoat: 1.0,
          envMapIntensity: 2.1,
        }),
      );
      const matCarTrim = makeMat({ color: '#1d2026', roughness: 0.55, metalness: 0.2 });
      const matRim = makeMat({ color: '#cfd6df', metalness: 0.88, roughness: 0.2, envMapIntensity: 1.5 });
      const matHeadLed = makeMat({
        color: '#f5fbff',
        emissive: '#dbeeff',
        emissiveIntensity: isNightLed ? 3.2 : 0.8,
        roughness: 0.1,
      });
      const matTailLed = makeMat({
        color: '#ef4444',
        emissive: '#ef4444',
        emissiveIntensity: isNightLed ? 2.6 : 0.5,
        roughness: 0.15,
      });

      // Lower chassis & sculpted SUV body
      const lowerBody = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.86, 0.58, 4.38)), matCarBody);
      lowerBody.position.set(0, 0.58, 0);
      lowerBody.castShadow = true;
      lowerBody.receiveShadow = true;
      carGroup.add(lowerBody);

      // Matte black rocker skirt & wheel arches
      const skirt = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.9, 0.16, 4.44)), matCarTrim);
      skirt.position.set(0, 0.28, 0);
      carGroup.add(skirt);

      // Sleek tapered glass cabin greenhouse
      const cabin = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.56, 0.52, 2.28)), matCarGlass);
      cabin.position.set(0, 1.08, -0.18);
      cabin.castShadow = true;
      carGroup.add(cabin);

      const roofCap = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.52, 0.06, 2.05)), matCarBody);
      roofCap.position.set(0, 1.35, -0.18);
      carGroup.add(roofCap);

      // Front LED daytime bar (+Z facing house) & Rear continuous LED tail light bar (-Z facing street)
      const headBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.64, 0.06, 0.05)), matHeadLed);
      headBar.position.set(0, 0.68, 2.19);
      carGroup.add(headBar);

      const tailBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.66, 0.06, 0.05)), matTailLed);
      tailBar.position.set(0, 0.72, -2.19);
      carGroup.add(tailBar);

      // 4 Wheels with metallic alloy rims
      const tireGeo = trackGeom(new THREE.CylinderGeometry(0.35, 0.35, 0.24, 16));
      tireGeo.rotateZ(Math.PI / 2);
      const rimGeo = trackGeom(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 12));
      rimGeo.rotateZ(Math.PI / 2);

      for (const wx of [-0.88, 0.88]) {
        for (const wz of [-1.36, 1.38]) {
          const tire = new THREE.Mesh(tireGeo, matCarTrim);
          tire.position.set(wx, 0.35, wz);
          tire.castShadow = true;
          carGroup.add(tire);

          const rim = new THREE.Mesh(rimGeo, matRim);
          rim.position.set(wx, 0.35, wz);
          carGroup.add(rim);
        }
      }

      buildingRig.add(carGroup);

      // Live Curved Type-2 Charging Cable connecting EV Wallbox directly to the parked EV SUV!
      if (config.solarEv?.enabled && config.solarEv?.hasEvCharger) {
        const wallboxX = config.hasGarage
          ? config.garageSide === 'west'
            ? -(W / 2 + 1.4)
            : W / 2 + 1.4
          : Math.min(W / 2 - 1.1, 2.2);
        const wallboxZ = -(L / 2 + facadeInsT + 0.14);
        const carPortX = carX + (wallboxX >= carX ? 0.94 : -0.94);
        const carPortZ = carZ + 1.15;
        const midY = Math.min(carGroundY + 0.14, 0.18);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(wallboxX, 1.12, wallboxZ),
          new THREE.Vector3(wallboxX, 0.45, wallboxZ - 0.55),
          new THREE.Vector3((wallboxX + carPortX) / 2, midY, (wallboxZ + carPortZ) / 2),
          new THREE.Vector3(carPortX, carGroundY + 0.68, carPortZ),
        ]);
        const cableGeo = trackGeom(new THREE.TubeGeometry(curve, 22, 0.022, 8, false));
        const cableMesh = new THREE.Mesh(
          cableGeo,
          makeMat({
            color: '#181b20',
            emissive: isNightLed ? '#0c4a35' : '#000000',
            emissiveIntensity: isNightLed ? 0.5 : 0,
            roughness: 0.72,
          }),
        );
        cableMesh.castShadow = true;
        buildingRig.add(cableMesh);
      }
    }

    // 3D ARCHITECTURAL INTERIOR FURNITURE & FLOATING OAK/STEEL STAIRCASE
    if (
      inspection.showFurniture !== false &&
      !isXray &&
      !isThermal &&
      config.buildingType !== 'steel_hall'
    ) {
      const furnGroup = new THREE.Group();
      const matOak = makeMat({ color: '#b48a5a', roughness: 0.72 });
      const matWalnut = makeMat({ color: '#6b4d35', roughness: 0.68 });
      const matFabric = makeMat({ color: '#ddd8ce', roughness: 0.92 });
      const matFabricAccent = makeMat({ color: '#b8502a', roughness: 0.88 });
      const matStoneTop = makeMat({ color: '#ece9e1', roughness: 0.32, metalness: 0.05 });
      const matDarkMetal = makeMat({ color: '#24272d', roughness: 0.38, metalness: 0.7 });
      const matLinen = makeMat({ color: '#f7f5f0', roughness: 0.9 });
      const matRug = makeMat({ color: '#cfc9bc', roughness: 0.98 });
      const matCabinet = makeMat({ color: '#e8e5dd', roughness: 0.55 });
      const matTvScreen = makeMat({ color: '#12151a', roughness: 0.14, metalness: 0.35 });

      const innerW = Math.max(4.4, W - wallT * 2 - 0.5);
      const innerL = Math.max(4.4, L - wallT * 2 - 0.5);

      // --- GROUND FLOOR (f = 0): LIVING ROOM + KITCHEN ISLAND + DINING TABLE ---
      const y0 = 0.02;

      // 1. Living Room (South-West zone): Woven Rug, Designer L-Sofa, Oak Coffee Table, TV Console
      const livX = -innerW * 0.24;
      const livZ = innerL * 0.18;

      const rug = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(3.2, 0.02, 2.4)), matRug);
      rug.position.set(livX, y0 + 0.01, livZ);
      rug.receiveShadow = true;
      furnGroup.add(rug);

      // L-shaped sofa base + backrest + chaise
      const sofaSeat = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.5, 0.42, 0.92)), matFabric);
      sofaSeat.position.set(livX, y0 + 0.21, livZ - 0.55);
      sofaSeat.castShadow = true;
      sofaSeat.receiveShadow = true;
      furnGroup.add(sofaSeat);

      const sofaBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.5, 0.45, 0.2)), matFabric);
      sofaBack.position.set(livX, y0 + 0.58, livZ - 0.92);
      sofaBack.castShadow = true;
      furnGroup.add(sofaBack);

      const sofaChaise = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.9, 0.42, 1.1)), matFabric);
      sofaChaise.position.set(livX - 0.8, y0 + 0.21, livZ + 0.32);
      sofaChaise.castShadow = true;
      furnGroup.add(sofaChaise);

      // Terracotta accent cushions
      for (const cx of [-0.65, 0.55]) {
        const cushion = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.42, 0.32, 0.14)),
          matFabricAccent,
        );
        cushion.position.set(livX + cx, y0 + 0.56, livZ - 0.72);
        cushion.rotation.x = -0.22;
        furnGroup.add(cushion);
      }

      // Low architectural oak coffee table
      const coffeeTop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.15, 0.06, 0.68)), matOak);
      coffeeTop.position.set(livX + 0.25, y0 + 0.36, livZ + 0.32);
      coffeeTop.castShadow = true;
      furnGroup.add(coffeeTop);
      const coffeeBase = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.92, 0.32, 0.46)),
        matDarkMetal,
      );
      coffeeBase.position.set(livX + 0.25, y0 + 0.17, livZ + 0.32);
      furnGroup.add(coffeeBase);

      // Minimalist TV credenza + flatscreen OLED on West wall
      const tvX = -innerW / 2 + 0.28;
      const credenza = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.42, 0.48, 2.0)),
        matWalnut,
      );
      credenza.position.set(tvX, y0 + 0.24, livZ);
      credenza.castShadow = true;
      furnGroup.add(credenza);

      const tvPanel = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.05, 0.85, 1.48)),
        matTvScreen,
      );
      tvPanel.position.set(tvX - 0.12, y0 + 1.12, livZ);
      furnGroup.add(tvPanel);

      // 2. Kitchen + Sculptural Stone Island + 3 Bar Stools (North-West zone)
      const kitX = -innerW * 0.24;
      const kitBackZ = -innerL / 2 + 0.4;
      const kitW = Math.min(3.6, innerW * 0.42);

      const backCounter = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(kitW, 0.9, 0.65)),
        matCabinet,
      );
      backCounter.position.set(kitX, y0 + 0.45, kitBackZ);
      backCounter.castShadow = true;
      furnGroup.add(backCounter);

      const backStone = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(kitW + 0.04, 0.05, 0.68)),
        matStoneTop,
      );
      backStone.position.set(kitX, y0 + 0.92, kitBackZ);
      furnGroup.add(backStone);

      const upperCab = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(kitW, 0.72, 0.38)),
        matOak,
      );
      upperCab.position.set(kitX, y0 + 1.92, kitBackZ - 0.12);
      furnGroup.add(upperCab);

      // Kitchen Island
      const islandZ = kitBackZ + 1.55;
      const islandW = Math.min(2.6, kitW * 0.82);
      const islandBody = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(islandW, 0.88, 0.92)),
        matWalnut,
      );
      islandBody.position.set(kitX, y0 + 0.44, islandZ);
      islandBody.castShadow = true;
      furnGroup.add(islandBody);

      const islandTop = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(islandW + 0.12, 0.06, 1.04)),
        matStoneTop,
      );
      islandTop.position.set(kitX, y0 + 0.91, islandZ);
      furnGroup.add(islandTop);

      // 3 Bar Stools facing island
      for (let s = -1; s <= 1; s++) {
        const sx = kitX + s * (islandW * 0.32);
        const stoolLeg = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.03, 0.14, 0.64, 8)),
          matDarkMetal,
        );
        stoolLeg.position.set(sx, y0 + 0.32, islandZ + 0.68);
        furnGroup.add(stoolLeg);
        const stoolSeat = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.18, 0.17, 0.06, 12)),
          matOak,
        );
        stoolSeat.position.set(sx, y0 + 0.66, islandZ + 0.68);
        furnGroup.add(stoolSeat);
      }

      // 3. Dining Area (South-East zone): Oak Dining Table + 6 Minimalist Chairs
      const dinX = innerW * 0.23;
      const dinZ = innerL * 0.16;
      const tblW = Math.min(2.1, innerW * 0.3);
      const tblD = 0.96;

      const tblTop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(tblW, 0.06, tblD)), matOak);
      tblTop.position.set(dinX, y0 + 0.75, dinZ);
      tblTop.castShadow = true;
      furnGroup.add(tblTop);

      for (const lx of [-tblW / 2 + 0.12, tblW / 2 - 0.12]) {
        for (const lz of [-tblD / 2 + 0.1, tblD / 2 - 0.1]) {
          const leg = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.06, 0.74, 0.06)),
            matDarkMetal,
          );
          leg.position.set(dinX + lx, y0 + 0.37, dinZ + lz);
          furnGroup.add(leg);
        }
      }

      for (const side of [-1, 1]) {
        for (let ci = -1; ci <= 1; ci++) {
          const chX = dinX + ci * (tblW * 0.3);
          const chZ = dinZ + side * (tblD / 2 + 0.28);
          const seat = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.42, 0.06, 0.42)),
            matFabric,
          );
          seat.position.set(chX, y0 + 0.46, chZ);
          furnGroup.add(seat);
          const back = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.42, 0.4, 0.06)),
            matOak,
          );
          back.position.set(chX, y0 + 0.66, chZ + side * 0.18);
          furnGroup.add(back);
        }
      }

      // --- UPPER FLOORS (f = 1 .. floors-1): MASTER BEDROOMS, NIGHTSTANDS & WARDROBES ---
      const addBedSuite = (bx: number, bz: number, yBase: number, facingSouth: boolean) => {
        const dir = facingSouth ? 1 : -1;
        const bedFrame = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(1.9, 0.32, 2.1)),
          matWalnut,
        );
        bedFrame.position.set(bx, yBase + 0.16, bz);
        bedFrame.castShadow = true;
        furnGroup.add(bedFrame);

        const mattress = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(1.8, 0.22, 2.0)),
          matLinen,
        );
        mattress.position.set(bx, yBase + 0.42, bz);
        furnGroup.add(mattress);

        const headboard = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(2.1, 1.05, 0.12)),
          matFabric,
        );
        headboard.position.set(bx, yBase + 0.54, bz - dir * 1.02);
        furnGroup.add(headboard);

        for (const px of [-0.45, 0.45]) {
          const pillow = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.62, 0.12, 0.38)),
            matFabricAccent,
          );
          pillow.position.set(bx + px, yBase + 0.58, bz - dir * 0.72);
          furnGroup.add(pillow);
        }

        // Twin oak nightstands
        for (const nx of [-1.25, 1.25]) {
          const ns = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.46, 0.46, 0.42)),
            matOak,
          );
          ns.position.set(bx + nx, yBase + 0.23, bz - dir * 0.8);
          furnGroup.add(ns);
        }
      };

      for (let f = 1; f < config.floors; f++) {
        const yf = f * storyStep + 0.02;
        addBedSuite(-innerW * 0.24, innerL * 0.14, yf, true);
        addBedSuite(innerW * 0.24, innerL * 0.14, yf, true);

        // Floor-to-ceiling architectural wardrobe along West wall
        const ward = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.62, Math.min(2.45, floorH - 0.15), 2.4)),
          matCabinet,
        );
        ward.position.set(-innerW / 2 + 0.38, yf + Math.min(2.45, floorH - 0.15) / 2, -innerL * 0.18);
        ward.castShadow = true;
        furnGroup.add(ward);
      }

      // --- FLOATING OAK & STEEL INTERIOR STAIRCASE (when floors >= 2 and not multi-unit core) ---
      if (config.floors >= 2 && !config.multiUnit?.enabled) {
        const stairX = innerW * 0.28;
        const stairZStart = -innerL * 0.34;
        const stairRunZ = Math.min(3.8, innerL * 0.44);
        const stairW = 1.05;
        const stepsCount = 14;

        const matStairGlass = trackMat(
          new THREE.MeshPhysicalMaterial({
            color: '#b8d7e8',
            transparent: true,
            opacity: 0.3,
            roughness: 0.08,
            side: THREE.DoubleSide,
            clippingPlanes: activeClips,
          }),
        );

        for (let f = 0; f < config.floors - 1; f++) {
          const yBot = f * storyStep + 0.02;
          const riseTotal = storyStep;
          const stepRise = riseTotal / stepsCount;
          const stepRun = stairRunZ / stepsCount;

          // Twin diagonal anthracite steel stringer beams
          const diagLen = Math.hypot(stairRunZ, riseTotal);
          const diagAng = Math.atan2(riseTotal, stairRunZ);
          for (const sx of [-stairW * 0.36, stairW * 0.36]) {
            const stringer = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.08, 0.18, diagLen)),
              matDarkMetal,
            );
            stringer.position.set(
              stairX + sx,
              yBot + riseTotal / 2 - 0.08,
              stairZStart + stairRunZ / 2,
            );
            stringer.rotation.x = -diagAng;
            stringer.castShadow = true;
            furnGroup.add(stringer);
          }

          // 14 solid floating oak treads
          for (let st = 1; st <= stepsCount; st++) {
            const tread = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(stairW, 0.055, stepRun + 0.05)),
              matOak,
            );
            tread.position.set(
              stairX,
              yBot + st * stepRise - 0.03,
              stairZStart + (st - 0.5) * stepRun,
            );
            tread.castShadow = true;
            tread.receiveShadow = true;
            furnGroup.add(tread);
          }

          // Sleek frameless glass side balustrade + dark steel handrail
          const railPlane = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.03, 0.95, diagLen)),
            matStairGlass,
          );
          railPlane.position.set(
            stairX - stairW / 2 - 0.02,
            yBot + riseTotal / 2 + 0.48,
            stairZStart + stairRunZ / 2,
          );
          railPlane.rotation.x = -diagAng;
          furnGroup.add(railPlane);

          const handrail = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.05, 0.05, diagLen + 0.1)),
            matDarkMetal,
          );
          handrail.position.set(
            stairX - stairW / 2 - 0.02,
            yBot + riseTotal / 2 + 0.96,
            stairZStart + stairRunZ / 2,
          );
          handrail.rotation.x = -diagAng;
          furnGroup.add(handrail);
        }
      }

      // Floor-to-ceiling sheer linen interior curtains framing South sliding glass walls on every floor!
      const matCurtain = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f5f2eb',
          roughness: 0.96,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          clippingPlanes: activeClips,
        }),
      );
      for (let f = 0; f < config.floors; f++) {
        const yFloor = f * storyStep + 0.04;
        const curtH = Math.max(1.8, floorH - 0.12);
        const curtZ = L / 2 - wallT - 0.16;
        for (const cx of [-innerW * 0.42, -innerW * 0.06, innerW * 0.06, innerW * 0.42]) {
          // 3 soft pleated vertical folds per drape panel
          for (let fold = -1; fold <= 1; fold++) {
            const drape = new THREE.Mesh(
              trackGeom(new THREE.CylinderGeometry(0.055, 0.065, curtH, 8)),
              matCurtain,
            );
            drape.position.set(cx + fold * 0.11, yFloor + curtH / 2, curtZ + (fold === 0 ? -0.03 : 0.02));
            furnGroup.add(drape);
          }
        }
      }

      buildingRig.add(furnGroup);
    }
  }

  // =========================================================================
  // MULTI-UNIT 3D ARCHITECTURE: STAIRCASE CORES, ELEVATOR SHAFT + ROOFTOP PENTHOUSE,
  // BALCONY APARTMENT DIVIDERS, ROOFTOP TERRACE & UNDERGROUND GARAGE ACCESS RAMP
  // =========================================================================
  if (config.multiUnit?.enabled) {
    const mu = config.multiUnit;
    const totalBldgH = config.floors * storyStep;
    const corePositionsX = mu.staircaseCores === 2 ? [-W * 0.25, W * 0.25] : [0];
    const coreW = 2.8;
    const coreDepth = 0.34;
    const northOuterZ = -(L / 2 + facadeInsT);

    const matCoreAlu = makeMat({
      color: '#2b3038',
      roughness: 0.36,
      metalness: 0.65,
      xrayGhost: true,
    });
    const matCoreGlass = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#9ec4dc',
        transparent: true,
        opacity: isXray ? 0.14 : 0.44,
        roughness: 0.08,
        metalness: 0.14,
        side: THREE.DoubleSide,
        clippingPlanes: activeClips,
      }),
    );

    // 1. Vertical Glazed Staircase Core(s) on North (-Z) Entrance Facade
    if (visiblePhase >= 3) {
      for (const cx of corePositionsX) {
        const coreGroup = new THREE.Group();

        // Architectural framing bay projecting subtly on North facade
        const bayH = totalBldgH + 0.35;
        const leftPillar = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.18, bayH, coreDepth)),
          matCoreAlu,
        );
        leftPillar.position.set(cx - coreW / 2, bayH / 2, northOuterZ - coreDepth / 2);
        leftPillar.castShadow = true;
        coreGroup.add(leftPillar);

        const rightPillar = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.18, bayH, coreDepth)),
          matCoreAlu,
        );
        rightPillar.position.set(cx + coreW / 2, bayH / 2, northOuterZ - coreDepth / 2);
        rightPillar.castShadow = true;
        coreGroup.add(rightPillar);

        // Full-height stairwell curtain glass
        if (visiblePhase >= 6) {
          const curtainGlass = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(coreW - 0.18, bayH - 2.6, 0.05)),
            matCoreGlass,
          );
          curtainGlass.position.set(cx, 2.5 + (bayH - 2.6) / 2, northOuterZ - coreDepth + 0.08);
          coreGroup.add(curtainGlass);
        }

        // Floor landing slabs + inclined concrete stair flights visible through glass!
        for (let f = 0; f < config.floors; f++) {
          const yFloor = f * storyStep;
          const transom = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(coreW, 0.12, coreDepth)),
            matCoreAlu,
          );
          transom.position.set(cx, yFloor + storyStep, northOuterZ - coreDepth / 2);
          coreGroup.add(transom);

          // Mid-floor landing & inclined flight inside stairwell
          const landing = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(coreW - 0.3, 0.16, 1.15)),
            matConcrete,
          );
          landing.position.set(cx, yFloor + storyStep * 0.5, northOuterZ + 0.52);
          coreGroup.add(landing);

          const flight = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(1.15, 0.14, 1.9)),
            matConcrete,
          );
          flight.position.set(cx - 0.55, yFloor + storyStep * 0.25, northOuterZ + 1.25);
          flight.rotation.x = 0.55;
          coreGroup.add(flight);
        }

        // Ground entrance architectural canopy (nadstrešnica glavnog ulaza)
        if (visiblePhase >= 7) {
          const canopy = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(coreW + 1.1, 0.16, 1.65)),
            matCoreAlu,
          );
          canopy.position.set(cx, 2.55, northOuterZ - 0.85);
          canopy.castShadow = true;
          coreGroup.add(canopy);
        }

        buildingRig.add(coreGroup);
      }
    }

    // 2. Elevator RC Shear Shaft + Rooftop Machine Penthouse (AB okno lifta + izlaz na krov)
    if (mu.hasElevator && visiblePhase >= 3) {
      const shaftW = 2.25;
      const shaftD = 2.35;
      const shaftX = mu.staircaseCores === 2 ? -W * 0.25 : 0;
      const shaftZ = -L / 2 + shaftD / 2 + 0.45;
      const penthouseH = config.roofShape === 'flat' ? 2.3 : 0.4;
      const totalShaftH = totalBldgH + penthouseH + (mu.hasUndergroundGarage || config.hasBasement ? 2.8 : 0);
      const shaftBaseY = mu.hasUndergroundGarage || config.hasBasement ? -2.8 : 0;

      // Internal RC shear shaft visible in X-Ray / Section + protruding penthouse above flat roof
      const shaftMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(shaftW, totalShaftH, shaftD)),
        visiblePhase >= 7 && !isXray && !isThermal ? matFacadeFinish : matConcrete,
      );
      shaftMesh.position.set(shaftX, shaftBaseY + totalShaftH / 2, shaftZ);
      shaftMesh.castShadow = true;
      shaftMesh.receiveShadow = true;
      buildingRig.add(shaftMesh);

      // Rooftop elevator penthouse coping + terrace access door on flat roofs
      if (config.roofShape === 'flat' && visiblePhase >= 5) {
        const cap = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(shaftW + 0.22, 0.14, shaftD + 0.22)),
          matCoreAlu,
        );
        cap.position.set(shaftX, totalBldgH + penthouseH + 0.07, shaftZ);
        cap.castShadow = true;
        buildingRig.add(cap);

        const roofDoor = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(1.05, 2.0, 0.08)),
          matCoreAlu,
        );
        roofDoor.position.set(shaftX, totalBldgH + 1.05, shaftZ + shaftD / 2 + 0.03);
        buildingRig.add(roofDoor);
      }

      // Vertical B500B seismic shear-core rebar inside elevator shaft
      for (const rx of [-shaftW / 2 + 0.12, 0, shaftW / 2 - 0.12]) {
        for (const rz of [-shaftD / 2 + 0.12, shaftD / 2 - 0.12]) {
          addRebarRod(
            shaftX + rx,
            shaftBaseY + totalShaftH / 2,
            shaftZ + rz,
            0.03,
            totalShaftH,
            0.03,
          );
        }
      }
    }

    // 3. Penthouse Rooftop Glass Balustrade & Timber Lounge Deck (flat roofs)
    if (mu.hasPenthouseTerrace && config.roofShape === 'flat' && visiblePhase >= 5 && !isXray && !isThermal) {
      const roofTopY = totalBldgH + 0.42;
      const railH = 1.05;
      const inset = 0.28;
      const deckW = W - inset * 2;
      const deckL = L - inset * 2;

      const matGlassRail = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#b8d7e8',
          transparent: true,
          opacity: 0.34,
          roughness: 0.08,
          metalness: 0.15,
          side: THREE.DoubleSide,
          clippingPlanes: activeClips,
        }),
      );

      // Perimeter glass panels around roof terrace
      const northSouthGeo = trackGeom(new THREE.BoxGeometry(deckW, railH, 0.04));
      const eastWestGeo = trackGeom(new THREE.BoxGeometry(0.04, railH, deckL));

      for (const zSign of [-1, 1]) {
        const gPanel = new THREE.Mesh(northSouthGeo, matGlassRail);
        gPanel.position.set(0, roofTopY + railH / 2, zSign * (deckL / 2));
        buildingRig.add(gPanel);
        const capBar = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(deckW + 0.06, 0.05, 0.06)),
          matCoreAlu,
        );
        capBar.position.set(0, roofTopY + railH, zSign * (deckL / 2));
        buildingRig.add(capBar);
      }
      for (const xSign of [-1, 1]) {
        const gPanel = new THREE.Mesh(eastWestGeo, matGlassRail);
        gPanel.position.set(xSign * (deckW / 2), roofTopY + railH / 2, 0);
        buildingRig.add(gPanel);
        const capBar = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.06, 0.05, deckL + 0.06)),
          matCoreAlu,
        );
        capBar.position.set(xSign * (deckW / 2), roofTopY + railH, 0);
        buildingRig.add(capBar);
      }

      // Warm teak/WPC penthouse terrace decking zone on South half of roof
      const deckMat = makeMat({ color: '#9c7b58', roughness: 0.82 });
      const deckPad = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(deckW - 1.2, 0.08, deckL * 0.48)),
        deckMat,
      );
      deckPad.position.set(0, roofTopY + 0.04, deckL * 0.2);
      deckPad.receiveShadow = true;
      buildingRig.add(deckPad);
    }

    // 4. Apartment Balcony Privacy Divider Screens (clearly delineates individual apartments!)
    if (config.hasBalcony && mu.unitsPerFloor >= 2 && visiblePhase >= 4 && !isXray && !isThermal) {
      const bSide = config.balconySide ?? 'south';
      const bDepth = config.balconyDepthM ?? 1.8;
      if (bSide === 'south') {
        const dividerMat = makeMat({ color: '#dcd9d1', roughness: 0.65 });
        const divisions = mu.unitsPerFloor - 1;
        for (let f = 1; f < config.floors; f++) {
          const yBase = f * storyStep;
          for (let d = 1; d <= divisions; d++) {
            const dx = -W / 2 + (W * d) / mu.unitsPerFloor;
            const screen = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.12, Math.min(2.2, floorH - 0.2), bDepth - 0.15)),
              dividerMat,
            );
            screen.position.set(dx, yBase + Math.min(2.2, floorH - 0.2) / 2, L / 2 + facadeInsT + bDepth / 2);
            screen.castShadow = true;
            screen.receiveShadow = true;
            buildingRig.add(screen);
          }
        }
      }
    }

    // 5. Subterranean Underground Garage Access Ramp + Retaining Walls + Industrial Sectional Gate
    if (mu.hasUndergroundGarage && visiblePhase >= 1) {
      const rampW = 4.6;
      const rampLen = 9.5;
      const rampDrop = 2.65;
      const rampX = W / 2 + facadeInsT + rampW / 2 + 0.35;
      const rampEndZ = -L * 0.12;
      const rampStartZ = rampEndZ - rampLen;
      const rampGroundY = terrainElevationAt(
        rampX,
        rampStartZ,
        config.terrainSlopeDeg,
        config.slopeDirection,
        config.siteLocation,
      );
      const rampBottomY = -rampDrop;

      const rampGroup = new THREE.Group();

      // Sloped ribbed concrete driveway slab
      const dz = rampLen;
      const dy = rampGroundY - rampBottomY;
      const hyp = Math.hypot(dz, dy);
      const slopeAng = Math.atan2(dy, dz);
      const rampSlab = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(rampW, 0.24, hyp)),
        matConcrete,
      );
      rampSlab.position.set(
        rampX,
        (rampGroundY + rampBottomY) / 2 - 0.12,
        (rampStartZ + rampEndZ) / 2,
      );
      rampSlab.rotation.x = slopeAng;
      rampSlab.receiveShadow = true;
      rampGroup.add(rampSlab);

      // Left & Right RC retaining wing walls along the ramp + safety railings
      const wallH = rampDrop + 1.05;
      for (const sideSign of [-1, 1]) {
        const wx = rampX + sideSign * (rampW / 2 + 0.15);
        const wingWall = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.28, wallH, rampLen + 0.6)),
          matConcrete,
        );
        wingWall.position.set(wx, rampBottomY + wallH / 2, (rampStartZ + rampEndZ) / 2);
        wingWall.castShadow = true;
        wingWall.receiveShadow = true;
        rampGroup.add(wingWall);

        // Top galvanized safety handrail
        const rail = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.06, 0.06, rampLen + 0.4)),
          matCoreAlu,
        );
        rail.position.set(wx, rampBottomY + wallH + 0.45, (rampStartZ + rampEndZ) / 2);
        rampGroup.add(rail);
      }

      // Garage underground portal lintel + industrial Hörmann sectional gate + yellow/black clearance bar
      const portalZ = rampEndZ + 0.15;
      const portalWall = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(rampW + 0.6, 1.05, 0.35)),
        matConcrete,
      );
      portalWall.position.set(rampX, rampBottomY + 2.75, portalZ);
      portalWall.castShadow = true;
      rampGroup.add(portalWall);

      const garageGate = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(rampW - 0.2, 2.25, 0.1)),
        makeMat({
          map: getGarageDoorTexture(),
          color: '#3a4048',
          roughness: 0.42,
          metalness: 0.55,
        }),
      );
      garageGate.position.set(rampX, rampBottomY + 1.15, portalZ + 0.12);
      rampGroup.add(garageGate);

      // Yellow warning clearance bar (MAX 2.2m) + green entry indicator LED
      const clearBar = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(rampW - 0.4, 0.1, 0.08)),
        makeMat({ color: '#eab308', roughness: 0.4 }),
      );
      clearBar.position.set(rampX, rampBottomY + 2.32, portalZ - 0.22);
      rampGroup.add(clearBar);

      const signalLight = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.18, 0.34, 0.12)),
        makeMat({ color: '#16a34a', emissive: '#16a34a', emissiveIntensity: 0.8 }),
      );
      signalLight.position.set(rampX + rampW / 2 - 0.18, rampBottomY + 2.65, portalZ - 0.2);
      rampGroup.add(signalLight);

      buildingRig.add(rampGroup);
    }
  }

  // =========================================================================
  // BUILD INSTANCED REBAR MESH (All B500B steel bars in 1 GPU draw call!)
  // =========================================================================
  let rebarMeshObj: THREE.Object3D | undefined;
  if (rebarTransforms.length > 0 && (isXray || inspection.viewMode === 'section' || visiblePhase <= 4)) {
    const unitBox = trackGeom(new THREE.BoxGeometry(1, 1, 1));
    const instancedRebar = new THREE.InstancedMesh(unitBox, matRebar, rebarTransforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rebarTransforms.length; i++) {
      dummy.position.copy(rebarTransforms[i].pos);
      dummy.scale.copy(rebarTransforms[i].scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      instancedRebar.setMatrixAt(i, dummy.matrix);
    }
    instancedRebar.instanceMatrix.needsUpdate = true;
    instancedRebar.visible = isXray ? (inspection.xrayLayers?.rebar ?? true) : true;
    buildingRig.add(instancedRebar);
    rebarMeshObj = instancedRebar;
  }

  // =========================================================================
  // 3D X-RAY MEP INSTALLATIONS (Podno grijanje, Dizalica topline, Voda, Odvodnja / Bio-jama, Solar -> Baterija -> EV)
  // =========================================================================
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
      ridgeY: eaveY + roofRidgeRise,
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

  // =========================================================================
  // LIVE 3D SIMULATIONS: SNOW LOAD BLANKET + WIND STREAMLINES
  // =========================================================================
  root.add(simulationGroup);

  if (inspection.viewMode === 'simulation' && inspection.simulation === 'snow' && visiblePhase >= 5) {
    const snowThickness = Math.max(
      0.12,
      Math.min(0.95, structural.snowLoadKnM2 * 0.22 * inspection.simulationIntensity),
    );
    const snowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f1f7ff',
        emissive: '#bfdbfe',
        emissiveIntensity: 0.15,
        roughness: 0.72,
      }),
    );

    if (config.roofShape === 'flat') {
      const snowMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(W - 0.35, snowThickness, L - 0.35)),
        snowMat,
      );
      snowMesh.position.y = eaveY + 0.35 + snowThickness / 2;
      simulationGroup.add(snowMesh);
    } else {
      const halfSpan = L / 2;
      const slopeLen = (halfSpan + overhang) / Math.cos(pitchRad);
      for (const sideSign of [-1, 1]) {
        const sMesh = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(roofW - 0.05, snowThickness, slopeLen)),
          snowMat,
        );
        const cz = sideSign * ((halfSpan + overhang) / 2);
        const cy = eaveY + roofRidgeRise - ((halfSpan + overhang) / 2) * Math.tan(pitchRad) + 0.32 + snowThickness / 2;
        sMesh.position.set(0, cy, cz);
        sMesh.rotation.x = sideSign * pitchRad;
        simulationGroup.add(sMesh);
      }
    }

    // Downward snow force vectors (arrows)
    const arrowMat = trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        const arrowGroup = new THREE.Group();
        const shaft = new THREE.Mesh(trackGeom(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 8)), arrowMat);
        shaft.position.y = 0.7;
        const head = new THREE.Mesh(trackGeom(new THREE.ConeGeometry(0.18, 0.45, 10)), arrowMat);
        head.rotation.x = Math.PI;
        head.position.y = -0.15;
        arrowGroup.add(shaft, head);
        arrowGroup.position.set(ix * (W * 0.32), eaveY + roofRidgeRise + 1.6, iz * (L * 0.28));
        simulationGroup.add(arrowGroup);
      }
    }
  }

  if (inspection.viewMode === 'simulation' && inspection.simulation === 'wind') {
    const windMat = trackMat(
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.78 }),
    );
    const totalH = eaveY + roofRidgeRise;
    for (let i = 0; i < 28; i++) {
      const streak = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.035, 0.035, 2.2 + (i % 3) * 0.9, 6)),
        windMat,
      );
      streak.rotation.x = Math.PI / 2;
      const laneX = -W * 0.65 + ((i * 1.73) % (W * 1.3));
      const laneY = 0.8 + ((i * 1.37) % Math.max(2, totalH));
      const startZ = -L * 1.3 + ((i * 2.1) % (L * 2.6));
      streak.position.set(laneX, laneY, startZ);
      streak.userData = { baseZ: -L * 1.4, maxZ: L * 1.4, speed: 6 + (i % 4) * 2.4 };
      simulationGroup.add(streak);
      windParticles.push(streak);
    }
  }

  // =========================================================================
  // MULTI-BUILDING COMPLEX: 2–4 FULL 3D BUILDINGS ON SHARED PARCEL + H/2 LINES + SHARED ACCESS LANE
  // =========================================================================
  const companionDisposers: Array<() => void> = [];
  if (hasComplexCompanions && config.complexBuildings) {
    const storyStepLocal = floorH + slabT;
    const roofExtraLocal = config.roofShape === 'flat' ? 0.55 : 2.1;

    // 1. Build every companion villa / apartment building at full 3D fidelity
    for (const comp of config.complexBuildings) {
      const compConfig: BuildingConfig = {
        ...config,
        widthM: comp.widthM,
        lengthM: comp.lengthM,
        floors: comp.floors,
        hasPool: Boolean(comp.hasPool),
        facadeColorHex: comp.facadeColorHex,
        hasGarage: false,
        hasLWing: false,
        complexBuildings: undefined,
        siteLocation: undefined,
      };
      const compBuilt = buildBuildingScene(
        compConfig,
        structural,
        physics,
        visiblePhase,
        { ...inspection, showTerrain: false, showEnvironment: false },
        clippingPlanes,
      );
      const compGroundY = terrainElevationAt(
        comp.offsetX,
        comp.offsetZ,
        config.terrainSlopeDeg,
        config.slopeDirection,
        config.siteLocation,
      );
      compBuilt.buildingRig.position.set(comp.offsetX, compGroundY, comp.offsetZ);
      compBuilt.buildingRig.rotation.y = -(comp.rotationDeg * Math.PI) / 180;
      buildingRig.add(compBuilt.buildingRig);
      companionDisposers.push(compBuilt.dispose);
    }

    // 2. Shared internal paved access lane connecting all complex buildings along North approach
    if (inspection.showTerrain && !isXray && !isThermal && visiblePhase >= 1) {
      const allX = [0, ...config.complexBuildings.map((c) => c.offsetX)];
      const allMinZ = [
        -L / 2,
        ...config.complexBuildings.map((c) => c.offsetZ - c.lengthM / 2),
      ];
      const laneX0 = Math.min(...allX) - W * 0.6;
      const laneX1 = Math.max(...allX) + W * 0.6;
      const laneZCenter = Math.min(...allMinZ) - 4.4;
      const laneW = Math.max(8, laneX1 - laneX0);
      const laneD = 4.6;

      const laneGeo = trackGeom(new THREE.PlaneGeometry(laneW, laneD, 24, 3));
      laneGeo.rotateX(-Math.PI / 2);
      const lPos = laneGeo.attributes.position;
      const cx = (laneX0 + laneX1) / 2;
      for (let i = 0; i < lPos.count; i++) {
        const vx = lPos.getX(i) + cx;
        const vz = lPos.getZ(i) + laneZCenter;
        const vy =
          terrainElevationAt(
            vx,
            vz,
            config.terrainSlopeDeg,
            config.slopeDirection,
            config.siteLocation,
          ) + 0.08;
        lPos.setXYZ(i, vx, vy, vz);
      }
      laneGeo.computeVertexNormals();
      const laneMesh = new THREE.Mesh(
        laneGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#b8b4aa', roughness: 0.9 })),
      );
      laneMesh.receiveShadow = true;
      root.add(laneMesh);
    }

    // 3. Pairwise 3D H/2 legal clearance indicator lines on the ground (Emerald OK / Crimson Violation)
    if (inspection.showTerrain) {
      const nodes = [
        { x: 0, z: 0, w: W, l: L, h: config.floors * storyStepLocal + roofExtraLocal },
        ...config.complexBuildings.map((c) => ({
          x: c.offsetX,
          z: c.offsetZ,
          w: c.widthM,
          l: c.lengthM,
          h: c.floors * storyStepLocal + roofExtraLocal,
        })),
      ];
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dist = Math.hypot(b.x - a.x, b.z - a.z);
          if (dist < 0.1) continue;
          const ux = (b.x - a.x) / dist;
          const uz = (b.z - a.z) / dist;
          const rA = (a.w / 2) * Math.abs(ux) + (a.l / 2) * Math.abs(uz);
          const rB = (b.w / 2) * Math.abs(ux) + (b.l / 2) * Math.abs(uz);
          const clearGap = Math.max(0, dist - rA - rB);
          const reqGap = Math.max(6.0, (a.h + b.h) / 2);
          const ok = clearGap >= reqGap;

          const p0x = a.x + ux * (rA + 0.2);
          const p0z = a.z + uz * (rA + 0.2);
          const p1x = b.x - ux * (rB + 0.2);
          const p1z = b.z - uz * (rB + 0.2);
          const linePts: THREE.Vector3[] = [];
          for (let s = 0; s <= 8; s++) {
            const t = s / 8;
            const px = p0x + (p1x - p0x) * t;
            const pz = p0z + (p1z - p0z) * t;
            const py =
              terrainElevationAt(
                px,
                pz,
                config.terrainSlopeDeg,
                config.slopeDirection,
                config.siteLocation,
              ) + 0.25;
            linePts.push(new THREE.Vector3(px, py, pz));
          }
          const lGeo = trackGeom(new THREE.BufferGeometry().setFromPoints(linePts));
          const lMat = trackMat(
            new THREE.LineBasicMaterial({ color: ok ? '#1B6B40' : '#B42318' }),
          );
          root.add(new THREE.Line(lGeo, lMat));
        }
      }
    }
  }

  // =========================================================================
  // ARCHITECTURAL SITE ENVIRONMENT (ACCESS ROAD, DRIVEWAY, FENCE, TREES)
  // =========================================================================
  if (
    inspection.showTerrain &&
    inspection.showEnvironment &&
    !isXray &&
    !isThermal &&
    !hasComplexCompanions
  ) {
    const envGroup = buildArchitecturalEnvironment(
      config,
      W,
      L,
      visiblePhase,
      isNightLed,
      trackGeom,
      trackMat,
    );
    root.add(envGroup);
  }

  const totalHeightM = eaveY + roofRidgeRise;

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

/**
 * Constructs a slope-conforming European architectural site surround:
 * - Asphalt access road along North (-Z) boundary with curbs & center markings
 * - Paved driveway & entrance path connecting street to North entrance door
 * - Modern anthracite ALU slat fence on concrete plinth following terrain slope
 * - Climate-adapted architectural trees (Mediterranean cypress, Alpine spruce, Continental oak)
 */
function buildArchitecturalEnvironment(
  config: BuildingConfig,
  W: number,
  L: number,
  visiblePhase: number,
  isNightLed: boolean,
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): THREE.Group {
  const env = new THREE.Group();
  const mg = config.mediterraneanGarden;
  const gardenActive = mg ? mg.enabled : config.climateZone === 'coastal';
  const fenceStyle = mg?.enabled
    ? mg.fenceStyle
    : config.climateZone === 'coastal'
      ? 'dry_stone_alu'
      : 'modern_alu';
  const hasSlidingGate = mg ? mg.enabled && mg.hasSlidingGate : true;
  const gateOpen = mg?.gateOpen !== false;
  const hasOlivesAndLavender = mg ? mg.enabled && mg.hasOlivesAndLavender : config.climateZone === 'coastal';
  const showStandaloneKomin = Boolean(mg?.enabled && mg.hasSummerKitchen && !config.hasPool && visiblePhase >= 7);

  const terrainSize = Math.max(W, L) * 3.1;
  const halfT = terrainSize / 2;
  const parcelX = Math.min(halfT - 1.4, W / 2 + (config.hasGarage ? (config.garageWidthM ?? 4.2) + 3.2 : 5.8));
  const extraSouth =
    (config.hasPool ? (config.poolWidthM ?? 4.0) + 5.2 : 0) +
    (config.hasLWing ? (config.lWingLengthM ?? 4.5) * 0.7 : 0);
  const parcelZ = Math.min(halfT - 2.4, L / 2 + Math.max(7.0, extraSouth));
  const roadZ = -(parcelZ + 2.4);

  const elev = (x: number, z: number) =>
    terrainElevationAt(
      x,
      z,
      config.terrainSlopeDeg,
      config.slopeDirection,
      config.siteLocation,
    );

  const matAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      map: getAsphaltTexture(12, 2),
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.04,
    }),
  );
  const matRoadStripe = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e6e2d8', roughness: 0.75 }),
  );
  const matCurb = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c4bfb5', roughness: 0.88 }),
  );
  const matPaving = trackMat(
    new THREE.MeshStandardMaterial({
      map: getLimestonePavingTexture(3, 5),
      color: '#ffffff',
      roughness: 0.8,
    }),
  );
  const matFencePlinth = trackMat(
    new THREE.MeshStandardMaterial({
      map: getDryStoneWallTexture(2.2, 1),
      color: '#e6e1d7',
      roughness: 0.88,
    }),
  );
  const matFenceMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#252930',
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.3,
    }),
  );
  const matTrunk = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b5340', roughness: 0.95 }),
  );
  const matOliveFoliage = trackMat(
    new THREE.MeshStandardMaterial({ color: '#798b6c', roughness: 0.88 }),
  );
  const matLavender = trackMat(
    new THREE.MeshStandardMaterial({ color: '#7b6aa8', roughness: 0.9 }),
  );

  // Helper: creates a terrain-conforming horizontal ribbon/strip mesh!
  const createTerrainRibbon = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yOffset: number,
    segX: number,
    segZ: number,
    mat: THREE.Material,
  ) => {
    const geo = trackGeom(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0), segX, segZ));
    geo.rotateX(-Math.PI / 2);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) + cx;
      const vz = pos.getZ(i) + cz;
      pos.setXYZ(i, vx, elev(vx, vz) + yOffset, vz);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    env.add(mesh);
  };

  const hasRealOrthophoto =
    Boolean(config.siteLocation) &&
    (config.siteLocation?.terrainTextureMode ?? 'orthophoto') !== 'grass';

  // 1. Access Asphalt Road along North (-Z) street frontage (skip synthetic road when real satellite orthophoto shows actual Zadar streets!)
  if (!hasRealOrthophoto && roadZ - 2.0 > -halfT) {
    createTerrainRibbon(-halfT + 0.4, halfT - 0.4, roadZ - 2.1, roadZ + 2.1, 0.05, 24, 3, matAsphalt);
    // Concrete road curbs on both sides
    createTerrainRibbon(-halfT + 0.4, halfT - 0.4, roadZ - 2.3, roadZ - 2.1, 0.11, 24, 1, matCurb);
    createTerrainRibbon(-halfT + 0.4, halfT - 0.4, roadZ + 2.1, roadZ + 2.3, 0.11, 24, 1, matCurb);

    // Subtle dashed center lane line
    for (let sx = -halfT + 2.2; sx < halfT - 2.4; sx += 4.2) {
      createTerrainRibbon(sx, sx + 1.9, roadZ - 0.07, roadZ + 0.07, 0.07, 2, 1, matRoadStripe);
    }
  }

  // 2. Paved Driveway & Entrance Walkway (widens automatically to align with attached Garage!)
  if (visiblePhase >= 7) {
    const gW = config.garageWidthM ?? 4.2;
    const driveX0 = config.hasGarage && config.garageSide === 'west' ? -(W / 2 + gW + 0.4) : -2.2;
    const driveX1 = config.hasGarage && config.garageSide === 'east' ? W / 2 + gW + 0.4 : 2.2;
    const driveZ0 = roadZ + 2.2;
    const driveZ1 = -(L / 2 + 0.8);
    if (driveZ1 > driveZ0 + 0.6) {
      createTerrainRibbon(driveX0, driveX1, driveZ0, driveZ1, 0.07, 6, 8, matPaving);
    }
  }

  // 3. Perimeter Wall (Zadarski Benkovac Dry-Stone Suhozid / Suhozid+ALU / Modern ALU) + Motorized Sliding Entrance Gate!
  if (visiblePhase >= 7) {
    const matStoneCap = trackMat(
      new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.7 }),
    );
    const matModernPlinth = trackMat(
      new THREE.MeshStandardMaterial({ color: '#b7b3aa', roughness: 0.88 }),
    );

    const addFenceRun = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      gateGap?: { from: number; to: number },
    ) => {
      const totalLen = Math.hypot(bx - ax, bz - az);
      const bayCount = Math.max(2, Math.round(totalLen / 2.6));
      const angle = -Math.atan2(bz - az, bx - ax);

      for (let i = 0; i < bayCount; i++) {
        const t0 = i / bayCount;
        const t1 = (i + 1) / bayCount;
        const tMid = (t0 + t1) / 2;
        if (gateGap && tMid >= gateGap.from && tMid <= gateGap.to) continue;

        const mx = ax + (bx - ax) * tMid;
        const mz = az + (bz - az) * tMid;
        const bayLen = totalLen / bayCount;
        const groundY = elev(mx, mz);

        if (fenceStyle === 'dry_stone') {
          // Authentic full-height Dalmatian Benkovac dry-stone suhozid (1.35 m tall, 0.36 m thick + limestone coping!)
          const wallBody = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(bayLen + 0.05, 1.55, 0.36)),
            matFencePlinth,
          );
          wallBody.position.set(mx, groundY + 0.56, mz);
          wallBody.rotation.y = angle;
          wallBody.castShadow = true;
          wallBody.receiveShadow = true;
          env.add(wallBody);

          const capSlab = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(bayLen + 0.06, 0.08, 0.42)),
            matStoneCap,
          );
          capSlab.position.set(mx, groundY + 1.36, mz);
          capSlab.rotation.y = angle;
          capSlab.castShadow = true;
          capSlab.receiveShadow = true;
          env.add(capSlab);
        } else {
          // Low Benkovac stone or architectural concrete plinth grounded into slope
          const plinthH = fenceStyle === 'dry_stone_alu' ? 1.0 : 0.85;
          const plinthT = fenceStyle === 'dry_stone_alu' ? 0.26 : 0.16;
          const plinth = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(bayLen + 0.04, plinthH, plinthT)),
            fenceStyle === 'dry_stone_alu' ? matFencePlinth : matModernPlinth,
          );
          plinth.position.set(mx, groundY + (fenceStyle === 'dry_stone_alu' ? 0.14 : -0.12), mz);
          plinth.rotation.y = angle;
          plinth.castShadow = true;
          plinth.receiveShadow = true;
          env.add(plinth);

          if (fenceStyle === 'dry_stone_alu') {
            const cap = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(bayLen + 0.05, 0.055, 0.3)),
              matStoneCap,
            );
            cap.position.set(mx, groundY + 0.66, mz);
            cap.rotation.y = angle;
            env.add(cap);
          }

          // 4 horizontal anthracite ALU slats above plinth
          const slatBaseY = fenceStyle === 'dry_stone_alu' ? 0.78 : 0.44;
          for (let s = 0; s < 4; s++) {
            const slat = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(bayLen - 0.06, 0.11, 0.04)),
              matFenceMetal,
            );
            slat.position.set(mx, groundY + slatBaseY + s * 0.17, mz);
            slat.rotation.y = angle;
            slat.castShadow = true;
            env.add(slat);
          }

          // Steel post at bay start
          const px = ax + (bx - ax) * t0;
          const pz = az + (bz - az) * t0;
          const postY = elev(px, pz);
          const post = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.08, 1.45, 0.08)),
            matFenceMetal,
          );
          post.position.set(px, postY + 0.7, pz);
          post.castShadow = true;
          env.add(post);
        }
      }
    };

    // North street fence (with driveway + pedestrian gate opening in center!)
    addFenceRun(-parcelX, -parcelZ, parcelX, -parcelZ, { from: 0.35, to: 0.65 });
    // South garden fence
    addFenceRun(-parcelX, parcelZ, parcelX, parcelZ);
    // West & East perimeter fences
    addFenceRun(-parcelX, -parcelZ, -parcelX, parcelZ);
    addFenceRun(parcelX, -parcelZ, parcelX, parcelZ);

    // MOTORIZED SLIDING DRIVEWAY GATE + BENKOVAC STONE ENTRANCE PIERS + VIDEO INTERCOM + PEDESTRIAN GATE
    if (hasSlidingGate) {
      const gapHalfW = parcelX * 0.28;
      const gateZ = -parcelZ;
      const pierMat = fenceStyle === 'modern_alu' ? matModernPlinth : matFencePlinth;
      const pierXs = [-gapHalfW, gapHalfW, gapHalfW - 1.25];
      const matLampGlow = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fff4d6',
          emissive: '#ffae42',
          emissiveIntensity: isNightLed ? 2.6 : 0.35,
          roughness: 0.25,
        }),
      );
      const matBeacon = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#f59e0b',
          emissiveIntensity: isNightLed ? 2.2 : 0.7,
          roughness: 0.3,
        }),
      );

      // Stone entrance piers with warm architectural pillar lanterns
      pierXs.forEach((px, pIdx) => {
        const py = elev(px, gateZ);
        const pSize = pIdx === 2 ? 0.38 : 0.52;
        const pier = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(pSize, 1.85, pSize)),
          pierMat,
        );
        pier.position.set(px, py + 0.78, gateZ);
        pier.castShadow = true;
        pier.receiveShadow = true;
        env.add(pier);

        const pCap = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(pSize + 0.08, 0.08, pSize + 0.08)),
          matStoneCap,
        );
        pCap.position.set(px, py + 1.73, gateZ);
        env.add(pCap);

        // Warm pillar top lantern
        const lantern = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.18, 0.22, 0.18)),
          matLampGlow,
        );
        lantern.position.set(px, py + 1.88, gateZ);
        env.add(lantern);
      });

      // Brushed inox video-intercom & house number plaque on right pedestrian pier
      const icX = gapHalfW;
      const icY = elev(icX, gateZ);
      const intercom = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.16, 0.28, 0.04)),
        trackMat(new THREE.MeshStandardMaterial({ color: '#cfd6df', metalness: 0.85, roughness: 0.22 })),
      );
      intercom.position.set(icX, icY + 1.28, gateZ - 0.28);
      env.add(intercom);

      // Sliding steel ground rail across driveway opening
      const driveGateLeft = -gapHalfW + 0.26;
      const driveGateRight = gapHalfW - 1.44;
      const gateW = Math.max(3.2, driveGateRight - driveGateLeft);
      const gateCenterX = (driveGateLeft + driveGateRight) / 2;
      const gateGroundY = elev(gateCenterX, gateZ);

      const trackRail = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(gateW * 1.85, 0.04, 0.09)),
        trackMat(new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.8, roughness: 0.3 })),
      );
      trackRail.position.set(gateCenterX - gateW * 0.32, gateGroundY + 0.03, gateZ + 0.16);
      env.add(trackRail);

      // Motorized sliding anthracite ALU gate leaf (shifts left 32% when gateOpen is true!)
      const leafOffsetX = gateOpen ? -gateW * 0.34 : 0;
      const leafGroup = new THREE.Group();
      leafGroup.position.set(gateCenterX + leafOffsetX, gateGroundY + 0.08, gateZ + 0.16);

      // Perimeter welded frame of sliding gate
      const gH = 1.44;
      const topF = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(gateW, 0.07, 0.07)), matFenceMetal);
      topF.position.set(0, gH, 0);
      const botF = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(gateW, 0.09, 0.08)), matFenceMetal);
      botF.position.set(0, 0.05, 0);
      const leftF = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.08, gH, 0.07)), matFenceMetal);
      leftF.position.set(-gateW / 2 + 0.04, gH / 2, 0);
      const rightF = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.08, gH, 0.07)), matFenceMetal);
      rightF.position.set(gateW / 2 - 0.04, gH / 2, 0);
      leafGroup.add(topF, botF, leftF, rightF);

      for (let s = 0; s < 6; s++) {
        const slat = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(gateW - 0.12, 0.14, 0.035)),
          matFenceMetal,
        );
        slat.position.set(0, 0.22 + s * 0.2, 0);
        slat.castShadow = true;
        leafGroup.add(slat);
      }
      env.add(leafGroup);

      // BFT/Hörmann electric gate drive motor housing + amber safety beacon on left pier!
      const motorY = elev(-gapHalfW, gateZ);
      const motorBox = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.32, 0.38, 0.26)),
        matFenceMetal,
      );
      motorBox.position.set(-gapHalfW - 0.38, motorY + 0.22, gateZ + 0.36);
      motorBox.castShadow = true;
      env.add(motorBox);

      const beacon = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.05, 0.06, 0.14, 10)),
        matBeacon,
      );
      beacon.position.set(-gapHalfW, motorY + 1.84, gateZ + 0.18);
      env.add(beacon);

      // Separate Pedestrian Wicket Gate (between right pier and inner pier)
      const pedX = gapHalfW - 0.62;
      const pedY = elev(pedX, gateZ);
      const pedLeaf = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.92, 1.38, 0.05)),
        matFenceMetal,
      );
      pedLeaf.position.set(pedX, pedY + 0.78, gateZ);
      pedLeaf.castShadow = true;
      env.add(pedLeaf);

      // Warm Garden LED Path Bollards lining driveway (glowing in Night LED mode!)
      const bollardZs = [gateZ + 1.6, gateZ + 3.8, -(L / 2 + 1.8)];
      for (const bz of bollardZs) {
        if (bz >= -(L / 2 + 0.9) || bz <= gateZ + 0.6) continue;
        for (const bx of [-2.45, 2.45]) {
          const by = elev(bx, bz);
          const bPost = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.055, 0.06, 0.68, 10)),
            matFenceMetal,
          );
          bPost.position.set(bx, by + 0.34, bz);
          bPost.castShadow = true;
          env.add(bPost);
          const bLens = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10)),
            matLampGlow,
          );
          bLens.position.set(bx, by + 0.58, bz);
          env.add(bLens);
        }
      }

      // 2 Mediterranean Terracotta Urn Planters with mini olive/lavender flanking entrance piers
      const matTerracotta = trackMat(
        new THREE.MeshStandardMaterial({ color: '#b96444', roughness: 0.82 }),
      );
      for (const ux of [-gapHalfW - 0.75, gapHalfW + 0.75]) {
        const uy = elev(ux, gateZ - 0.45);
        const urn = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.28, 0.18, 0.52, 12)),
          matTerracotta,
        );
        urn.position.set(ux, uy + 0.26, gateZ - 0.45);
        urn.castShadow = true;
        env.add(urn);
        const crown = new THREE.Mesh(
          trackGeom(new THREE.DodecahedronGeometry(0.32, 1)),
          matLavender,
        );
        crown.position.set(ux, uy + 0.62, gateZ - 0.45);
        crown.castShadow = true;
        env.add(crown);
      }
    }

    // STANDALONE DALMATIAN STONE KOMIN / SUMMER KITCHEN PATIO (when Mediterranean garden is ON without a pool!)
    if (showStandaloneKomin) {
      const kx = W / 2 + 2.6;
      const kz = L / 2 + 1.8;
      if (Math.abs(kx) < parcelX - 1.2 && Math.abs(kz) < parcelZ - 1.2) {
        const ky = elev(kx, kz);
        const kGroup = new THREE.Group();
        kGroup.position.set(kx, ky, kz);

        const pad = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(3.2, 0.14, 2.8)),
          matPaving,
        );
        pad.position.set(0, 0.05, 0);
        pad.receiveShadow = true;
        kGroup.add(pad);

        const base = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(2.3, 0.88, 0.84)),
          matFencePlinth,
        );
        base.position.set(0, 0.52, -0.5);
        base.castShadow = true;
        kGroup.add(base);

        const counter = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(2.4, 0.06, 0.92)),
          trackMat(new THREE.MeshStandardMaterial({ color: '#24282e', roughness: 0.3 })),
        );
        counter.position.set(0, 0.99, -0.5);
        kGroup.add(counter);

        const hood = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.22, 0.54, 0.72, 4)),
          matFencePlinth,
        );
        hood.rotation.y = Math.PI / 4;
        hood.position.set(-0.45, 1.98, -0.5);
        hood.castShadow = true;
        kGroup.add(hood);

        const flue = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.36, 0.6, 0.36)),
          matFencePlinth,
        );
        flue.position.set(-0.45, 2.58, -0.5);
        kGroup.add(flue);

        env.add(kGroup);
      }
    }
  }

  // 4. Climate-Adapted Architectural Trees & Perimeter Hedges (Always ground-anchored!)
  const foliagePrimaryHex =
    config.climateZone === 'coastal'
      ? '#4b6344'
      : config.climateZone === 'mountain'
        ? '#35503b'
        : '#557346';
  const foliageAccentHex =
    config.climateZone === 'coastal'
      ? '#6b7e59'
      : config.climateZone === 'mountain'
        ? '#45644b'
        : '#6c8a56';

  const matFoliage1 = trackMat(
    new THREE.MeshStandardMaterial({ color: foliagePrimaryHex, roughness: 0.92 }),
  );
  const matFoliage2 = trackMat(
    new THREE.MeshStandardMaterial({ color: foliageAccentHex, roughness: 0.92 }),
  );

  const treeSpots: [number, number, number][] = [
    [-parcelX + 1.5, -parcelZ + 1.6, 1.05],
    [parcelX - 1.6, -parcelZ + 1.8, 0.95],
    [-parcelX + 1.7, parcelZ - 1.7, 1.15],
    [parcelX - 1.8, parcelZ - 1.6, 1.0],
    [-parcelX - 2.0, 0.4, 1.2],
    [parcelX + 2.1, -0.8, 1.1],
    [-parcelX + 2.6, parcelZ + 2.1, 0.9],
    [parcelX - 2.4, parcelZ + 2.3, 1.05],
  ];

  for (let i = 0; i < treeSpots.length; i++) {
    const [tx, tz, sc] = treeSpots[i];
    if (Math.abs(tx) > halfT - 1.4 || Math.abs(tz) > halfT - 1.4) continue;
    // Stay strictly clear of house footprint + excavation buffer
    if (Math.abs(tx) < W / 2 + 2.6 && Math.abs(tz) < L / 2 + 2.6) continue;

    const ty = elev(tx, tz);
    const tree = new THREE.Group();
    tree.position.set(tx, ty, tz);

    if (hasOlivesAndLavender || config.climateZone === 'coastal') {
      if (i % 2 === 0) {
        // Raised Benkovac stone circular planter with white Dalmatian gravel around inside-parcel ancient olive trees!
        if (i < 4 && gardenActive) {
          const planterWall = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(1.02 * sc, 1.08 * sc, 0.36, 14)),
            matFencePlinth,
          );
          planterWall.position.set(0, 0.16, 0);
          planterWall.castShadow = true;
          planterWall.receiveShadow = true;
          tree.add(planterWall);

          const gravelDisc = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.92 * sc, 0.92 * sc, 0.06, 14)),
            trackMat(new THREE.MeshStandardMaterial({ color: '#edeae1', roughness: 0.94 })),
          );
          gravelDisc.position.set(0, 0.34, 0);
          gravelDisc.receiveShadow = true;
          tree.add(gravelDisc);
        }

        // Sculptural Mediterranean Olive Tree (gnarled angled trunk + layered silver-green canopy!)
        const trunk1 = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.11 * sc, 0.22 * sc, 1.55 * sc, 8)),
          matTrunk,
        );
        trunk1.position.set(0, 0.72 * sc, 0);
        trunk1.rotation.z = 0.14;
        trunk1.castShadow = true;
        tree.add(trunk1);

        const branchA = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.06 * sc, 0.1 * sc, 1.0 * sc, 6)),
          matTrunk,
        );
        branchA.position.set(0.32 * sc, 1.65 * sc, 0.1 * sc);
        branchA.rotation.z = -0.58;
        branchA.castShadow = true;
        tree.add(branchA);

        const branchB = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.05 * sc, 0.09 * sc, 0.95 * sc, 6)),
          matTrunk,
        );
        branchB.position.set(-0.28 * sc, 1.62 * sc, -0.15 * sc);
        branchB.rotation.z = 0.52;
        branchB.castShadow = true;
        tree.add(branchB);

        const oliveClouds: [number, number, number, number][] = [
          [0, 2.55, 0, 1.18],
          [0.78, 2.25, 0.28, 0.88],
          [-0.74, 2.3, -0.25, 0.86],
          [0.24, 2.95, -0.32, 0.82],
          [-0.22, 2.15, 0.65, 0.76],
          [0.52, 2.6, -0.58, 0.72],
        ];
        oliveClouds.forEach(([bx, by, bz, br], ci) => {
          const leaf = new THREE.Mesh(
            trackGeom(new THREE.DodecahedronGeometry(br * sc, 1)),
            ci % 2 === 0 ? matOliveFoliage : matFoliage2,
          );
          leaf.position.set(bx * sc, by * sc, bz * sc);
          leaf.scale.set(1.15, 0.74, 1.1);
          leaf.castShadow = true;
          leaf.receiveShadow = true;
          tree.add(leaf);
        });
      } else {
        // Multi-tiered Sculptural Dalmatian Cypress (rich tapered organic profile!)
        const trunk = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.08 * sc, 0.14 * sc, 1.2 * sc, 7)),
          matTrunk,
        );
        trunk.position.y = 0.6 * sc;
        trunk.castShadow = true;
        tree.add(trunk);

        const cLayers: [number, number, number][] = [
          [0.74, 1.9, 1.65],
          [0.64, 2.0, 2.65],
          [0.48, 1.9, 3.65],
          [0.28, 1.5, 4.55],
        ];
        cLayers.forEach(([r, h, cy], ci) => {
          const seg = new THREE.Mesh(
            trackGeom(new THREE.ConeGeometry(r * sc, h * sc, 10)),
            ci % 2 === 0 ? matFoliage1 : matFoliage2,
          );
          seg.position.y = cy * sc;
          seg.rotation.y = ci * 0.6;
          seg.castShadow = true;
          seg.receiveShadow = true;
          tree.add(seg);
        });
      }
    } else if (config.climateZone === 'mountain') {
      // Multi-tiered Alpine Spruce
      const trunk = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.11 * sc, 0.18 * sc, 1.4 * sc, 7)),
        matTrunk,
      );
      trunk.position.y = 0.7 * sc;
      trunk.castShadow = true;
      tree.add(trunk);

      const tiers: [number, number, number][] = [
        [1.55, 2.0, 1.9],
        [1.22, 1.85, 3.05],
        [0.85, 1.6, 4.1],
      ];
      tiers.forEach(([r, h, yPos]) => {
        const cone = new THREE.Mesh(
          trackGeom(new THREE.ConeGeometry(r * sc, h * sc, 9)),
          i % 2 === 0 ? matFoliage1 : matFoliage2,
        );
        cone.position.y = yPos * sc;
        cone.castShadow = true;
        cone.receiveShadow = true;
        tree.add(cone);
      });
    } else {
      // Architectural Deciduous Oak / Beech (clustered geometric canopies)
      const trunk = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.11 * sc, 0.18 * sc, 2.1 * sc, 8)),
        matTrunk,
      );
      trunk.position.y = 1.05 * sc;
      trunk.castShadow = true;
      tree.add(trunk);

      const blobs: [number, number, number, number][] = [
        [0, 3.1, 0, 1.25],
        [0.62, 2.65, 0.35, 0.85],
        [-0.58, 2.75, -0.25, 0.88],
        [0.15, 3.7, -0.2, 0.78],
      ];
      blobs.forEach(([bx, by, bz, br], idx) => {
        const canopy = new THREE.Mesh(
          trackGeom(new THREE.IcosahedronGeometry(br * sc, 1)),
          (i + idx) % 2 === 0 ? matFoliage1 : matFoliage2,
        );
        canopy.position.set(bx * sc, by * sc, bz * sc);
        canopy.castShadow = true;
        canopy.receiveShadow = true;
        tree.add(canopy);
      });
    }

    env.add(tree);
  }

  // Organic Mediterranean Lavender & Rosemary Garden Borders (replaces boxy hedges!)
  if (visiblePhase >= 7) {
    const hedgeSpots: [number, number][] = [
      [-W * 0.44, L / 2 + 2.2],
      [W * 0.44, L / 2 + 2.2],
      [-W / 2 - 1.6, -L * 0.25],
      [-W / 2 - 1.6, L * 0.25],
      [W / 2 + 1.6, L * 0.2],
      ...(hasOlivesAndLavender
        ? ([
            [-3.1, -L / 2 - 1.4],
            [3.1, -L / 2 - 1.4],
            [-W * 0.22, -L / 2 - 1.3],
            [W * 0.22, -L / 2 - 1.3],
          ] as [number, number][])
        : []),
    ];
    for (const [hx, hz] of hedgeSpots) {
      const hy = elev(hx, hz);
      const shrubGroup = new THREE.Group();
      shrubGroup.position.set(hx, hy, hz);
      const offsets: [number, number, number][] = [
        [-0.36, 0.26, 0.05],
        [0, 0.34, -0.04],
        [0.36, 0.25, 0.06],
      ];
      offsets.forEach(([ox, oy, oz], idx) => {
        const bush = new THREE.Mesh(
          trackGeom(new THREE.DodecahedronGeometry(0.36 + (idx === 1 ? 0.08 : 0), 1)),
          idx === 1 ? matOliveFoliage : matFoliage2,
        );
        bush.position.set(ox, oy, oz);
        bush.scale.set(1.15, 0.78, 1.05);
        bush.castShadow = true;
        bush.receiveShadow = true;
        shrubGroup.add(bush);

        if (hasOlivesAndLavender || config.climateZone === 'coastal') {
          const bloom = new THREE.Mesh(
            trackGeom(new THREE.DodecahedronGeometry(0.18, 0)),
            matLavender,
          );
          bloom.position.set(ox, oy + 0.26, oz);
          bloom.scale.set(1.25, 0.7, 1.15);
          shrubGroup.add(bloom);
        }
      });
      env.add(shrubGroup);
    }
  }

  // 5. Floating 3D Architectural Ground Compass Rose (aligned with true North / buildingRotationDeg!)
  const compX = Math.min(halfT - 2.6, parcelX + 2.4);
  const compZ = Math.min(halfT - 2.6, parcelZ - 0.8);
  const compY = elev(compX, compZ) + 0.1;
  const compGeo = trackGeom(new THREE.PlaneGeometry(4.4, 4.4));
  compGeo.rotateX(-Math.PI / 2);
  const compMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getCompassRoseTexture(),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  const compMesh = new THREE.Mesh(compGeo, compMat);
  compMesh.position.set(compX, compY, compZ);
  // Rotate compass so S (North) points to True North when siteLocation has custom buildingRotationDeg
  if (config.siteLocation) {
    compMesh.rotation.y = (config.siteLocation.buildingRotationDeg * Math.PI) / 180;
  }
  env.add(compMesh);

  return env;
}

function buildWindowAssembly(
  width: number,
  height: number,
  opening: FloorplanOpening,
  wallT: number,
  facadeInsT: number,
  shading: string,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T,
  glbOpts?: {
    useGlb: boolean;
    preferAlu: boolean;
    activeClips: THREE.Plane[];
    isNightLed: boolean;
    joineryMixers: THREE.AnimationMixer[];
    companionDisposers: (() => void)[];
  },
): THREE.Group {
  const g = new THREE.Group();
  const fThick = 0.085;
  const fDepth = Math.max(0.11, wallT * 0.45);
  const zPos = wallT * 0.15;

  // Try mounting real Blender-exported animated GLB joinery (Feal TERMO 85 / PVC Deceuninck 76)
  let usedBlenderGlb = false;
  if (glbOpts?.useGlb && opening.kind !== 'entrance_door') {
    const isDoorSized =
      opening.kind === 'balcony_door' ||
      opening.kind === 'sliding_wall' ||
      (opening.sillHeightM <= 0.12 && height >= 1.85);
    const kind: JoineryGlbKind = glbOpts.preferAlu || isDoorSized ? 'alu' : 'pvc';
    const inst = instantiateJoineryGlb(kind, width, height, zPos, {
      clippingPlanes: glbOpts.activeClips,
      isNightLed: glbOpts.isNightLed,
    });
    if (inst) {
      g.add(inst.group);
      glbOpts.joineryMixers.push(inst.mixer);
      glbOpts.companionDisposers.push(inst.dispose);
      usedBlenderGlb = true;
    }
  }

  if (!usedBlenderGlb) {
    // Perimeter frame bars
    const topBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(width, fThick, fDepth)), frameMat);
    topBar.position.set(0, height - fThick / 2, zPos);
    const botBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(width, fThick, fDepth)), frameMat);
    botBar.position.set(0, fThick / 2, zPos);
    const leftBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(fThick, height, fDepth)), frameMat);
    leftBar.position.set(-width / 2 + fThick / 2, height / 2, zPos);
    const rightBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(fThick, height, fDepth)), frameMat);
    rightBar.position.set(width / 2 - fThick / 2, height / 2, zPos);
    g.add(topBar, botBar, leftBar, rightBar);
  }

  if (opening.kind === 'entrance_door') {
    const leaf = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(width - fThick * 2, height - fThick * 2, 0.075)),
      frameMat,
    );
    leaf.position.set(0, height / 2, zPos);
    g.add(leaf);

    // Narrow modern vertical sidelight glass + stainless pull handle
    const handle = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 8)),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.9, roughness: 0.2 }),
    );
    handle.position.set(width * 0.28, height * 0.5, zPos + 0.08);
    g.add(handle);
  } else {
    if (!usedBlenderGlb) {
      // Center mullion for wide windows / sliding glass walls
      if (width >= 1.55) {
        const mullions = width >= 3.2 ? 2 : 1;
        for (let m = 1; m <= mullions; m++) {
          const mx = -width / 2 + (m * width) / (mullions + 1);
          const mul = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(fThick * 0.85, height - fThick * 2, fDepth * 0.9)),
            frameMat,
          );
          mul.position.set(mx, height / 2, zPos);
          g.add(mul);
        }
      }

      // Glazing pane
      const glass = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(width - fThick * 2, height - fThick * 2, 0.04)),
        glassMat,
      );
      glass.position.set(0, height / 2, zPos);
      g.add(glass);
    }

    // Exterior aluminum window sill
    if (opening.sillHeightM > 0.1) {
      const sillDepth = wallT * 0.5 + facadeInsT + 0.08;
      const sill = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(width + 0.06, 0.04, sillDepth)),
        frameMat,
      );
      sill.position.set(0, -0.01, zPos + sillDepth * 0.45);
      g.add(sill);
    }

    // Optional External Shading (Shutters box or Raffstore louvre slats!)
    if (shading !== 'none') {
      const boxZ = wallT / 2 + facadeInsT + 0.03;
      const box = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(width + 0.04, 0.18, 0.14)),
        frameMat,
      );
      box.position.set(0, height - 0.06, boxZ);
      g.add(box);

      if (shading === 'raffstore') {
        for (let i = 0; i < 4; i++) {
          const slat = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(width - 0.06, 0.025, 0.07)),
            frameMat,
          );
          slat.position.set(0, height - 0.22 - i * 0.08, boxZ + 0.02);
          slat.rotation.x = 0.45;
          g.add(slat);
        }
      }
    }
  }

  return g;
}
