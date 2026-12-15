import * as THREE from 'three';
import { HVAC_SYSTEMS } from '../data/materials';
import type { BuildingConfig, FloorplanRoom, RoomKind, XrayLayerVisibility } from '../types/building';

export interface XrayMepMetrics {
  totalPexMeters: number;
  heatingLoopsCount: number;
  heatPumpKw: number;
  waterPipeMeters: number;
  drainagePipeMeters: number;
  bioTankVolumeM3: number;
  solarKw: number;
  batteryKwh: number;
  solarActive: boolean;
  hasEvWallbox: boolean;
}

export interface XrayMepHandles {
  heatingGroup: THREE.Group;
  waterGroup: THREE.Group;
  drainageGroup: THREE.Group;
  solarGroup: THREE.Group;
  metrics: XrayMepMetrics;
}

interface BuildXrayMepParams {
  config: BuildingConfig;
  W: number;
  L: number;
  wallT: number;
  slabT: number;
  floorH: number;
  storyStep: number;
  raftT: number;
  basementH: number;
  facadeInsT: number;
  eaveY: number;
  ridgeY: number;
  visiblePhase: number;
  isXray: boolean;
  isSection: boolean;
  xrayLayers?: XrayLayerVisibility;
  activeClips: THREE.Plane[];
  terrainYAt: (x: number, z: number) => number;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
}

interface ResolvedRoomBox {
  id: string;
  name: string;
  kind: RoomKind;
  cx: number;
  cz: number;
  w: number;
  d: number;
  floorIndex: number;
}

function inferRoomKindLocal(rm: FloorplanRoom): RoomKind {
  if (rm.kind) return rm.kind;
  const low = rm.name.toLowerCase();
  if (low.includes('kupaon') || low.includes('wc') || low.includes('bath') || low.includes('sanit'))
    return 'bathroom';
  if (low.includes('kuhinj') || low.includes('kitch')) return 'kitchen';
  if (low.includes('blagov') || low.includes('din')) return 'dining';
  if (low.includes('spava') || low.includes('soba') || low.includes('bed')) return 'bedroom';
  if (low.includes('ured') || low.includes('radna') || low.includes('office')) return 'office';
  if (low.includes('hodnik') || low.includes('ulaz') || low.includes('hall')) return 'hallway';
  if (low.includes('sprem') || low.includes('kotlov') || low.includes('teh') || low.includes('gara'))
    return 'storage';
  return 'living';
}

/** Add a crisp 3D orthogonal/sloped pipe polyline made of cylinders + elbow spheres */
function addPipeRun(
  parent: THREE.Group,
  pts: [number, number, number][],
  radius: number,
  mat: THREE.Material,
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T,
  unitCyl: THREE.CylinderGeometry,
  unitSphere: THREE.SphereGeometry,
): number {
  let totalLen = 0;
  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();

  for (let i = 0; i < pts.length - 1; i++) {
    a.set(pts[i][0], pts[i][1], pts[i][2]);
    b.set(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]);
    dir.subVectors(b, a);
    const len = dir.length();
    if (len < 0.01) continue;
    totalLen += len;
    mid.addVectors(a, b).multiplyScalar(0.5);

    const seg = new THREE.Mesh(unitCyl, mat);
    seg.position.copy(mid);
    seg.scale.set(radius, len, radius);
    seg.quaternion.setFromUnitVectors(up, dir.normalize());
    parent.add(seg);

    // Elbow fitting sphere at interior bends
    if (i > 0) {
      const joint = new THREE.Mesh(unitSphere, mat);
      joint.position.copy(a);
      joint.scale.setScalar(radius * 1.18);
      parent.add(joint);
    }
  }
  void trackGeom;
  return totalLen;
}

/** Resolve room bounding boxes per floor for accurate MEP routing */
function resolveRoomsPerFloor(
  config: BuildingConfig,
  W: number,
  L: number,
  wallT: number,
): ResolvedRoomBox[] {
  const innerW = Math.max(2.6, W - wallT * 2 - 0.3);
  const innerL = Math.max(2.6, L - wallT * 2 - 0.3);
  const resolved: ResolvedRoomBox[] = [];
  const rawRooms = config.floorplan.rooms ?? [];

  for (let f = 0; f < config.floors; f++) {
    const floorRooms = rawRooms.filter((rm) => {
      const rf = rm.floor ?? 'all';
      if (rf === 'ground') return f === 0;
      if (rf === 'upper') return f > 0;
      return f === 0 || Boolean(rm.kind);
    });

    if (floorRooms.length > 0) {
      for (const rm of floorRooms) {
        const kind = inferRoomKindLocal(rm);
        const w = Math.max(1.4, Math.min(innerW * 0.86, (rm.wRatio ?? 0.36) * innerW));
        const d = Math.max(1.4, Math.min(innerL * 0.86, (rm.hRatio ?? 0.36) * innerL));
        const maxCx = Math.max(0.2, innerW / 2 - w / 2 - 0.12);
        const maxCz = Math.max(0.2, innerL / 2 - d / 2 - 0.12);
        const cx = Math.max(-maxCx, Math.min(maxCx, (rm.x - 0.5) * innerW));
        const cz = Math.max(-maxCz, Math.min(maxCz, (rm.y - 0.5) * innerL));
        resolved.push({
          id: `${rm.id}_f${f}`,
          name: rm.name,
          kind,
          cx,
          cz,
          w,
          d,
          floorIndex: f,
        });
      }
    } else {
      // Fallback logical 4-zone room plan when preset has no explicit room boxes
      const hw = innerW * 0.44;
      const hd = innerL * 0.44;
      resolved.push(
        {
          id: `auto_living_f${f}`,
          name: f === 0 ? 'Dnevni boravak' : 'Master soba',
          kind: f === 0 ? 'living' : 'bedroom',
          cx: -innerW * 0.24,
          cz: innerL * 0.24,
          w: hw,
          d: hd,
          floorIndex: f,
        },
        {
          id: `auto_kitchen_f${f}`,
          name: f === 0 ? 'Kuhinja & blagovaonica' : 'Spavaća soba 2',
          kind: f === 0 ? 'kitchen' : 'bedroom',
          cx: innerW * 0.24,
          cz: innerL * 0.24,
          w: hw,
          d: hd,
          floorIndex: f,
        },
        {
          id: `auto_bath_f${f}`,
          name: 'Kupaonica',
          kind: 'bathroom',
          cx: innerW * 0.26,
          cz: -innerL * 0.24,
          w: Math.max(1.8, innerW * 0.32),
          d: Math.max(1.8, innerL * 0.34),
          floorIndex: f,
        },
        {
          id: `auto_bed_f${f}`,
          name: f === 0 ? 'Radna / gostinjska soba' : 'Spavaća soba 3',
          kind: f === 0 ? 'office' : 'bedroom',
          cx: -innerW * 0.24,
          cz: -innerL * 0.24,
          w: hw,
          d: hd,
          floorIndex: f,
        },
      );
    }
  }

  return resolved;
}

export function buildXrayMepSystems(params: BuildXrayMepParams): XrayMepHandles {
  const {
    config,
    W,
    L,
    wallT,
    storyStep,
    raftT,
    facadeInsT,
    eaveY,
    ridgeY,
    isXray,
    isSection,
    xrayLayers,
    activeClips,
    terrainYAt,
    trackGeom,
    trackMat,
  } = params;

  const heatingGroup = new THREE.Group();
  heatingGroup.name = 'xray_mep_heating';
  const waterGroup = new THREE.Group();
  waterGroup.name = 'xray_mep_water';
  const drainageGroup = new THREE.Group();
  drainageGroup.name = 'xray_mep_drainage';
  const solarGroup = new THREE.Group();
  solarGroup.name = 'xray_mep_solar';

  const layers: XrayLayerVisibility = {
    rebar: xrayLayers?.rebar ?? true,
    heating: xrayLayers?.heating ?? true,
    water: xrayLayers?.water ?? true,
    drainage: xrayLayers?.drainage ?? true,
    solar: xrayLayers?.solar ?? true,
  };

  // Shared unit primitives (zero redundant BufferGeometry allocations!)
  const unitCyl = trackGeom(new THREE.CylinderGeometry(1, 1, 1, 8));
  const unitSphere = trackGeom(new THREE.SphereGeometry(1, 8, 6));

  // Crisp glowing X-Ray MEP materials
  const matPexSupply = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: isXray ? 0.72 : 0.38,
      roughness: 0.35,
      metalness: 0.15,
      clippingPlanes: activeClips,
    }),
  );
  const matPexReturn = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#ea580c',
      emissiveIntensity: isXray ? 0.58 : 0.3,
      roughness: 0.38,
      metalness: 0.15,
      clippingPlanes: activeClips,
    }),
  );
  const matManifoldBrass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#ef4444',
      emissiveIntensity: 0.28,
      roughness: 0.3,
      metalness: 0.6,
      clippingPlanes: activeClips,
    }),
  );
  const matHydroUnit = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#38bdf8',
      emissiveIntensity: 0.25,
      roughness: 0.32,
      metalness: 0.45,
      clippingPlanes: activeClips,
    }),
  );
  const matWaterCold = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#0284c7',
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.2,
      clippingPlanes: activeClips,
    }),
  );
  const matWaterHot = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#e11d48',
      emissiveIntensity: 0.65,
      roughness: 0.32,
      metalness: 0.2,
      clippingPlanes: activeClips,
    }),
  );
  const matDrainPvc = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#eab308',
      emissive: '#ca8a04',
      emissiveIntensity: 0.58,
      roughness: 0.4,
      metalness: 0.12,
      clippingPlanes: activeClips,
    }),
  );
  const matBioTankShell = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#84cc16',
      emissive: '#4d7c0f',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.62,
      roughness: 0.28,
      metalness: 0.15,
      clippingPlanes: activeClips,
    }),
  );
  const matBioChamber = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#0891b2',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.45,
      roughness: 0.2,
      clippingPlanes: activeClips,
    }),
  );
  const matSolarDc = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 0.8,
      roughness: 0.28,
      metalness: 0.25,
      clippingPlanes: activeClips,
    }),
  );
  const matSolarGold = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#eab308',
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.35,
      clippingPlanes: activeClips,
    }),
  );
  const matBatteryGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#059669',
      emissiveIntensity: 0.52,
      roughness: 0.3,
      metalness: 0.4,
      clippingPlanes: activeClips,
    }),
  );

  // Locate Outdoor Heat Pump & Indoor Technical Hub (Kotlovnica)
  const hpOnWest = config.hasGarage && config.garageSide === 'east';
  const sideSign = hpOnWest ? -1 : 1;
  const hpX = sideSign * (W / 2 + facadeInsT + 1.05);
  const hpZ = -L * 0.4;
  const hpGroundY = terrainYAt(hpX, hpZ);
  const hpPadTopY = Math.max(-0.08, hpGroundY + 0.08);

  const hubX = sideSign * Math.max(0.8, W / 2 - wallT - 0.55);
  const hubZ = -L * 0.36;

  // Resolve rooms per floor
  const rooms = resolveRoomsPerFloor(config, W, L, wallT);
  const hvac = HVAC_SYSTEMS[config.hvacSystem];
  const showSolarPv = hvac.hasSolarPv || Boolean(config.solarEv?.enabled);
  const grossAreaM2 = Math.round(W * L * config.floors);

  // =========================================================================
  // 1. PODNO GRIJANJE (PEX-a MEANDER LOOPS) + DIZALICA TOPLINE + PTV SPREMNIK
  // =========================================================================
  const pexSupplySegments: { pos: THREE.Vector3; scale: THREE.Vector3; rotZ: number; rotX: number }[] = [];
  const pexReturnSegments: { pos: THREE.Vector3; scale: THREE.Vector3; rotZ: number; rotX: number }[] = [];
  let totalPexMeters = 0;
  let heatingLoopsCount = 0;

  const pushPexSeg = (
    bucket: typeof pexSupplySegments,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y: number,
    radius = 0.016,
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.02) return;
    totalPexMeters += len;
    if (Math.abs(dx) >= Math.abs(dz)) {
      bucket.push({
        pos: new THREE.Vector3((x1 + x2) / 2, y, (z1 + z2) / 2),
        scale: new THREE.Vector3(radius, len, radius),
        rotZ: Math.PI / 2,
        rotX: 0,
      });
    } else {
      bucket.push({
        pos: new THREE.Vector3((x1 + x2) / 2, y, (z1 + z2) / 2),
        scale: new THREE.Vector3(radius, len, radius),
        rotZ: 0,
        rotX: Math.PI / 2,
      });
    }
  };

  // Floor manifold position (central corridor / near technical shaft on each floor)
  const manifoldX = sideSign * Math.max(0.4, W / 2 - wallT - 1.35);
  const manifoldZ = -L * 0.24;

  // Only build full MEP in X-Ray; in Section mode build clean room PEX loops too!
  for (let f = 0; f < config.floors; f++) {
    const fy = f * storyStep;
    const pexY = fy + 0.082;
    const floorRooms = rooms.filter((r) => r.floorIndex === f && r.kind !== 'storage');

    // Manifold wall cabinet (Razdjelni ormarić podnog grijanja)
    if (isXray) {
      const cab = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.68, 0.56, 0.14)),
        matManifoldBrass,
      );
      cab.position.set(manifoldX, fy + 0.72, manifoldZ);
      heatingGroup.add(cab);

      // Supply (red) & Return (orange) brass collector bars inside cabinet
      const barS = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.54, 0.045, 0.05)), matPexSupply);
      barS.position.set(manifoldX, fy + 0.82, manifoldZ + 0.05);
      heatingGroup.add(barS);

      const barR = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.54, 0.045, 0.05)), matPexReturn);
      barR.position.set(manifoldX, fy + 0.64, manifoldZ + 0.05);
      heatingGroup.add(barR);

      // Drop pipes from manifold bars down into screed floor
      addPipeRun(
        heatingGroup,
        [
          [manifoldX - 0.12, fy + 0.82, manifoldZ],
          [manifoldX - 0.12, pexY, manifoldZ],
        ],
        0.022,
        matPexSupply,
        trackGeom,
        unitCyl,
        unitSphere,
      );
      addPipeRun(
        heatingGroup,
        [
          [manifoldX + 0.12, fy + 0.64, manifoldZ],
          [manifoldX + 0.12, pexY, manifoldZ],
        ],
        0.022,
        matPexReturn,
        trackGeom,
        unitCyl,
        unitSphere,
      );
    }

    // Generate authentic serpentine PEX-a heating coils inside EVERY heated room
    const stepSpacing = 0.34; // visually crisp 34 cm spacing (real 10-15 cm scaled for 3D clarity)
    floorRooms.forEach((rm, rmIdx) => {
      heatingLoopsCount += 1;
      const pad = 0.24;
      const xMin = rm.cx - rm.w / 2 + pad;
      const xMax = rm.cx + rm.w / 2 - pad;
      const zMin = rm.cz - rm.d / 2 + pad;
      const zMax = rm.cz + rm.d / 2 - pad;
      if (xMax - xMin < 0.5 || zMax - zMin < 0.5) return;

      // Feed line from manifold to room loop start (red supply)
      const feedOffset = (rmIdx - floorRooms.length / 2) * 0.07;
      pushPexSeg(pexSupplySegments, manifoldX - 0.08, manifoldZ, xMin, manifoldZ + feedOffset, pexY);
      pushPexSeg(pexSupplySegments, xMin, manifoldZ + feedOffset, xMin, zMin, pexY);

      // Meandering serpentine back-and-forth across the room
      let zCur = zMin;
      let dirRight = true;
      let passIdx = 0;
      let lastX = xMin;
      while (zCur <= zMax) {
        const nextX = dirRight ? xMax : xMin;
        const bucket = passIdx % 2 === 0 ? pexSupplySegments : pexReturnSegments;
        pushPexSeg(bucket, lastX, zCur, nextX, zCur, pexY);
        lastX = nextX;
        const nextZ = zCur + stepSpacing;
        if (nextZ <= zMax) {
          pushPexSeg(bucket, lastX, zCur, lastX, nextZ, pexY);
        }
        zCur = nextZ;
        dirRight = !dirRight;
        passIdx += 1;
      }

      // Return line back to manifold (warm orange)
      const lastZ = Math.min(zMax, zCur - stepSpacing);
      pushPexSeg(pexReturnSegments, lastX, lastZ, manifoldX + 0.08, lastZ, pexY);
      pushPexSeg(pexReturnSegments, manifoldX + 0.08, lastZ, manifoldX + 0.08, manifoldZ, pexY);
    });
  }

  // Build InstancedMesh for ALL PEX-a segments (just 2 GPU draw calls!)
  const dummy = new THREE.Object3D();
  const buildPexInstanced = (
    segs: typeof pexSupplySegments,
    mat: THREE.Material,
  ) => {
    if (segs.length === 0) return;
    const im = new THREE.InstancedMesh(unitCyl, mat, segs.length);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      dummy.position.copy(s.pos);
      dummy.scale.copy(s.scale);
      dummy.rotation.set(s.rotX, 0, s.rotZ);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    heatingGroup.add(im);
  };

  buildPexInstanced(pexSupplySegments, matPexSupply);
  buildPexInstanced(pexReturnSegments, matPexReturn);

  // Full HVAC Indoor Hydrobox + 200L PTV Tank + Outdoor Heat Pump Connection (X-Ray only)
  const heatPumpKw = Math.max(6, Math.round((grossAreaM2 * 0.055) / 2) * 2);
  if (isXray) {
    // Outdoor Heat Pump Highlight Frame (always visible in X-Ray regardless of construction phase)
    const hpGhost = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.48, 0.94, 1.1)),
      matHydroUnit,
    );
    hpGhost.position.set(hpX, hpPadTopY + 0.54, hpZ);
    heatingGroup.add(hpGhost);

    const hpFanRing = new THREE.Mesh(
      trackGeom(new THREE.TorusGeometry(0.28, 0.035, 8, 20)),
      matWaterCold,
    );
    hpFanRing.rotation.y = Math.PI / 2;
    hpFanRing.position.set(hpX + sideSign * 0.25, hpPadTopY + 0.56, hpZ + 0.12);
    heatingGroup.add(hpFanRing);

    // Indoor Hydrobox Unit (wall-mounted in technical room)
    const hydroBox = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.36, 0.86, 0.54)),
      matHydroUnit,
    );
    hydroBox.position.set(hubX, 1.38, hubZ);
    heatingGroup.add(hydroBox);

    // 200L PTV Buffer / Hot Water Cylinder right next to Hydrobox
    const ptvTank = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.27, 0.27, 1.56, 16)),
      matHydroUnit,
    );
    ptvTank.position.set(hubX, 0.84, hubZ + 0.72);
    heatingGroup.add(ptvTank);

    // Red/Blue thermal coil rings around PTV tank
    const tankHotBand = new THREE.Mesh(
      trackGeom(new THREE.TorusGeometry(0.285, 0.025, 8, 18)),
      matPexSupply,
    );
    tankHotBand.rotation.x = Math.PI / 2;
    tankHotBand.position.set(hubX, 1.32, hubZ + 0.72);
    heatingGroup.add(tankHotBand);

    const tankColdBand = new THREE.Mesh(
      trackGeom(new THREE.TorusGeometry(0.285, 0.025, 8, 18)),
      matWaterCold,
    );
    tankColdBand.rotation.x = Math.PI / 2;
    tankColdBand.position.set(hubX, 0.42, hubZ + 0.72);
    heatingGroup.add(tankColdBand);

    // Twin insulated hydronic pipes: Outdoor Heat Pump -> wall penetration -> Indoor Hydrobox
    addPipeRun(
      heatingGroup,
      [
        [hpX, hpPadTopY + 0.36, hpZ - 0.18],
        [hpX, Math.max(0.28, hpPadTopY + 0.36), hubZ - 0.08],
        [hubX, 0.28, hubZ - 0.08],
        [hubX, 1.05, hubZ - 0.08],
      ],
      0.032,
      matPexSupply,
      trackGeom,
      unitCyl,
      unitSphere,
    );
    addPipeRun(
      heatingGroup,
      [
        [hpX, hpPadTopY + 0.24, hpZ - 0.04],
        [hpX, Math.max(0.18, hpPadTopY + 0.24), hubZ + 0.08],
        [hubX, 0.18, hubZ + 0.08],
        [hubX, 1.05, hubZ + 0.08],
      ],
      0.032,
      matPexReturn,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // Hydrobox -> PTV Tank heat exchanger loop
    addPipeRun(
      heatingGroup,
      [
        [hubX, 1.35, hubZ + 0.22],
        [hubX, 1.35, hubZ + 0.72],
      ],
      0.026,
      matPexSupply,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // Vertical main heating riser from Hydrobox to ALL Floor Manifold Cabinets
    const topManifoldY = (config.floors - 1) * storyStep + 0.78;
    addPipeRun(
      heatingGroup,
      [
        [hubX, 1.15, hubZ],
        [manifoldX - 0.14, 1.15, manifoldZ],
        [manifoldX - 0.14, 0.78, manifoldZ],
        [manifoldX - 0.14, topManifoldY, manifoldZ],
      ],
      0.028,
      matPexSupply,
      trackGeom,
      unitCyl,
      unitSphere,
    );
    addPipeRun(
      heatingGroup,
      [
        [hubX, 1.02, hubZ + 0.12],
        [manifoldX + 0.14, 1.02, manifoldZ],
        [manifoldX + 0.14, 0.64, manifoldZ],
        [manifoldX + 0.14, topManifoldY - 0.14, manifoldZ],
      ],
      0.028,
      matPexReturn,
      trackGeom,
      unitCyl,
      unitSphere,
    );
  }

  // Scale PEX length realistically (our 3D visual spacing is 34 cm vs real 12.5 cm -> ~2.6× real m)
  const realisticPexMeters = Math.round(totalPexMeters * 2.55);

  // =========================================================================
  // 2. VODOVOD (HLADNA PITKA VODA + TOPLA PTV) & 3. ODVODNJA + BIO-JAMA
  // =========================================================================
  let waterPipeMeters = 0;
  let drainagePipeMeters = 0;
  const bioTankVolumeM3 = config.multiUnit?.enabled
    ? Math.max(8, (config.multiUnit.unitsPerFloor * config.floors) * 1.5)
    : Math.max(4, Math.round((grossAreaM2 / 45) * 10) / 10);

  if (isXray) {
    // Identify all wet rooms (bathrooms & kitchens) across all floors
    let wetRooms = rooms.filter((r) => r.kind === 'bathroom' || r.kind === 'kitchen');
    if (wetRooms.length === 0) {
      // Guarantee at least 1 kitchen & 1 bathroom stack per floor
      wetRooms = Array.from({ length: config.floors }, (_, f) => ({
        id: `fallback_bath_f${f}`,
        name: 'Kupaonica',
        kind: 'bathroom' as RoomKind,
        cx: sideSign * (W * 0.24),
        cz: -L * 0.22,
        w: 2.2,
        d: 2.2,
        floorIndex: f,
      }));
    }

    // Deduplicate vertical shaft XY columns (group wet rooms within 1.8m horizontally into shared shafts)
    interface WetShaft {
      x: number;
      z: number;
      maxFloor: number;
      rooms: ResolvedRoomBox[];
    }
    const shafts: WetShaft[] = [];
    for (const wr of wetRooms) {
      const existing = shafts.find((s) => Math.hypot(s.x - wr.cx, s.z - wr.cz) < 2.2);
      if (existing) {
        existing.maxFloor = Math.max(existing.maxFloor, wr.floorIndex);
        existing.rooms.push(wr);
      } else {
        shafts.push({
          x: wr.cx,
          z: wr.cz,
          maxFloor: wr.floorIndex,
          rooms: [wr],
        });
      }
    }

    // --- 2A. VODOMJERNI ŠAHT (STREET WATER METER PIT) & MAIN PEHD DN32 SUPPLY ---
    const waterPitX = sideSign * Math.min(W / 2 + 2.2, W * 0.42 + 1.8);
    const waterPitZ = L / 2 + 3.4;
    const pitGroundY = terrainYAt(waterPitX, waterPitZ);

    const waterPit = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.85, 0.95, 0.85)),
      matWaterCold,
    );
    waterPit.position.set(waterPitX, pitGroundY - 0.48, waterPitZ);
    waterGroup.add(waterPit);

    const pitLid = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.92, 0.08, 0.92)),
      matHydroUnit,
    );
    pitLid.position.set(waterPitX, pitGroundY + 0.02, waterPitZ);
    waterGroup.add(pitLid);

    // Buried PEHD DN32 main from Water Meter Pit -> Technical Hub & PTV Tank
    const buryY = Math.min(-0.85, pitGroundY - 0.72);
    waterPipeMeters += addPipeRun(
      waterGroup,
      [
        [waterPitX, buryY, waterPitZ],
        [waterPitX, buryY, hubZ + 0.72],
        [hubX, buryY, hubZ + 0.72],
        [hubX, 0.42, hubZ + 0.72],
      ],
      0.034,
      matWaterCold,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // --- 2B. COLD & HOT WATER RISERS + ROOM BRANCHES ---
    for (const sh of shafts) {
      const topY = sh.maxFloor * storyStep + 1.25;
      // Cold water horizontal main in ceiling/floor slab to shaft + vertical riser
      waterPipeMeters += addPipeRun(
        waterGroup,
        [
          [hubX, 0.36, hubZ + 0.72],
          [hubX, 0.36, sh.z - 0.14],
          [sh.x - 0.14, 0.36, sh.z - 0.14],
          [sh.x - 0.14, topY, sh.z - 0.14],
        ],
        0.024,
        matWaterCold,
        trackGeom,
        unitCyl,
        unitSphere,
      );

      // Hot PTV water horizontal main from top of PTV Tank to shaft + vertical riser
      waterPipeMeters += addPipeRun(
        waterGroup,
        [
          [hubX, 1.52, hubZ + 0.72],
          [hubX, 0.48, hubZ + 0.72],
          [hubX, 0.48, sh.z + 0.08],
          [sh.x + 0.08, 0.48, sh.z + 0.08],
          [sh.x + 0.08, topY, sh.z + 0.08],
        ],
        0.022,
        matWaterHot,
        trackGeom,
        unitCyl,
        unitSphere,
      );

      // Horizontal wall fixture branches on each floor served by this shaft
      for (const wr of sh.rooms) {
        const fy = wr.floorIndex * storyStep;
        const tapY = wr.kind === 'kitchen' ? fy + 0.78 : fy + 1.05;
        const branchX = wr.cx + (wr.cx >= 0 ? -0.55 : 0.55);

        // Cold stub + outlet ring
        waterPipeMeters += addPipeRun(
          waterGroup,
          [
            [sh.x - 0.14, tapY, sh.z - 0.14],
            [branchX, tapY, wr.cz - 0.14],
          ],
          0.017,
          matWaterCold,
          trackGeom,
          unitCyl,
          unitSphere,
        );
        // Hot stub
        waterPipeMeters += addPipeRun(
          waterGroup,
          [
            [sh.x + 0.08, tapY - 0.12, sh.z + 0.08],
            [branchX, tapY - 0.12, wr.cz + 0.08],
          ],
          0.017,
          matWaterHot,
          trackGeom,
          unitCyl,
          unitSphere,
        );

        // Glowing fixture node marker (umivaonik / tuš / sudoper)
        const node = new THREE.Mesh(unitSphere, matWaterCold);
        node.position.set(branchX, tapY, wr.cz - 0.14);
        node.scale.setScalar(0.06);
        waterGroup.add(node);
      }
    }

    // --- 3A. ODVODNJA (PVC DN110 VERTIKALE + ODUŠAK KROZ KROV + PODTEMELJNI KOLEKTOR DN160) ---
    const subSlabY = -(raftT + 0.42);
    const collectorZ = -L * 0.12;
    const drainOutSide = -sideSign; // opposite side of Heat Pump (clean separation from clean water!)
    const manholeX = drainOutSide * (W / 2 + facadeInsT + 2.1);
    const manholeZ = collectorZ;
    const manholeGroundY = terrainYAt(manholeX, manholeZ);

    // Bio-pročišćivač / Bio-jama placed further out in yard (clear of south pool/terrace!)
    const bioX = drainOutSide * (W / 2 + facadeInsT + 4.9);
    const bioZ = -L * 0.25;
    const bioGroundY = terrainYAt(bioX, bioZ);
    const bioTopY = bioGroundY - 0.45;
    const bioCenterY = bioTopY - 0.72;

    for (const sh of shafts) {
      const ventTopY = Math.max(eaveY, ridgeY * 0.78) + 0.55;
      // DN110 Soil Stack straight down through foundation + roof vent pipe above roof!
      drainagePipeMeters += addPipeRun(
        drainageGroup,
        [
          [sh.x, ventTopY, sh.z + 0.24],
          [sh.x, subSlabY, sh.z + 0.24],
        ],
        0.055,
        matDrainPvc,
        trackGeom,
        unitCyl,
        unitSphere,
      );

      // Roof vent mushroom cap (odušnik)
      const ventCap = new THREE.Mesh(
        trackGeom(new THREE.ConeGeometry(0.11, 0.1, 10)),
        matDrainPvc,
      );
      ventCap.position.set(sh.x, ventTopY + 0.05, sh.z + 0.24);
      drainageGroup.add(ventCap);

      // Horizontal WC/Sink drain branch on each floor
      for (const wr of sh.rooms) {
        const fy = wr.floorIndex * storyStep;
        const trapY = fy + 0.18;
        const branchX = wr.cx + (wr.cx >= 0 ? -0.55 : 0.55);
        drainagePipeMeters += addPipeRun(
          drainageGroup,
          [
            [branchX, trapY + 0.12, wr.cz + 0.24],
            [sh.x, trapY, sh.z + 0.24],
          ],
          0.036,
          matDrainPvc,
          trackGeom,
          unitCyl,
          unitSphere,
        );
      }

      // Sloped 2% sub-slab branch from shaft base to main collector line
      drainagePipeMeters += addPipeRun(
        drainageGroup,
        [
          [sh.x, subSlabY, sh.z + 0.24],
          [sh.x, subSlabY - 0.08, collectorZ],
          [manholeX, subSlabY - 0.22, manholeZ],
        ],
        0.072,
        matDrainPvc,
        trackGeom,
        unitCyl,
        unitSphere,
      );
    }

    // Revizijsko okno (Inspection Manhole Ø 65 cm)
    const manholeH = Math.max(1.2, manholeGroundY - (subSlabY - 0.35));
    const manhole = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.32, 0.32, manholeH, 14)),
      matDrainPvc,
    );
    manhole.position.set(manholeX, subSlabY - 0.35 + manholeH / 2, manholeZ);
    drainageGroup.add(manhole);

    const manholeCover = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.36, 0.36, 0.07, 14)),
      matHydroUnit,
    );
    manholeCover.position.set(manholeX, manholeGroundY + 0.03, manholeZ);
    drainageGroup.add(manholeCover);

    // Sloped DN160 pipe from Inspection Manhole -> 3-Chamber Bio-pročišćivač / Bio-jama
    const bioInletY = Math.min(subSlabY - 0.34, bioCenterY + 0.35);
    drainagePipeMeters += addPipeRun(
      drainageGroup,
      [
        [manholeX, subSlabY - 0.24, manholeZ],
        [bioX, bioInletY, bioZ],
      ],
      0.08,
      matDrainPvc,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // 3D Podzemni Bio-pročišćivač / Bio-jama (Zadar 3-chamber biological treatment unit!)
    const bioTank = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.76, 0.76, 2.35, 18)),
      matBioTankShell,
    );
    bioTank.rotation.x = Math.PI / 2;
    bioTank.position.set(bioX, bioCenterY, bioZ);
    drainageGroup.add(bioTank);

    // 3 visible internal chambers (taložnik -> biološki SBR reaktor -> bistrenje)
    for (const czOff of [-0.68, 0, 0.68]) {
      const ch = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.64, 0.64, 0.56, 14)),
        matBioChamber,
      );
      ch.rotation.x = Math.PI / 2;
      ch.position.set(bioX, bioCenterY - 0.05, bioZ + czOff);
      drainageGroup.add(ch);
    }

    // Two top inspection domes reaching terrain surface
    for (const dzOff of [-0.58, 0.58]) {
      const domeH = Math.max(0.55, bioGroundY - (bioCenterY + 0.65));
      const dome = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.24, 0.28, domeH, 12)),
        matBioTankShell,
      );
      dome.position.set(bioX, bioCenterY + 0.65 + domeH / 2, bioZ + dzOff);
      drainageGroup.add(dome);

      const lid = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 12)),
        matHydroUnit,
      );
      lid.position.set(bioX, bioGroundY + 0.02, bioZ + dzOff);
      drainageGroup.add(lid);
    }

    // Treated clean effluent pipe -> Upojni bunar / Drenažni upoj (infiltration well)
    const soakX = bioX + drainOutSide * 2.2;
    const soakZ = bioZ - 1.1;
    const soakGroundY = terrainYAt(soakX, soakZ);
    drainagePipeMeters += addPipeRun(
      drainageGroup,
      [
        [bioX, bioCenterY + 0.22, bioZ - 1.15],
        [soakX, bioCenterY + 0.1, soakZ],
      ],
      0.065,
      matWaterCold,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    const soakWell = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.55, 0.55, 1.35, 14)),
      matBioChamber,
    );
    soakWell.position.set(soakX, Math.min(soakGroundY - 0.72, bioCenterY), soakZ);
    drainageGroup.add(soakWell);
  }

  // =========================================================================
  // 4. SOLAR PV -> DC CONDUIT -> HIBRIDNI INVERTER -> LiFePO4 BATERIJA -> EV WALLBOX
  // =========================================================================
  const solarKw = config.solarEv?.enabled
    ? config.solarEv.pvKwp
    : hvac.hasSolarPv
      ? Math.max(6, Math.round((W * L) / 16))
      : Math.max(6, Math.round((W * L) / 18));
  const batteryKwh = config.solarEv?.enabled
    ? config.solarEv.batteryKwh
    : 10;
  const hasEvWallbox = Boolean(config.solarEv?.enabled ? config.solarEv.hasEvCharger : true);

  if (isXray) {
    const roofArrayY = config.roofShape === 'flat' ? eaveY + 0.52 : (eaveY + ridgeY) * 0.54 + 0.25;
    const roofArrayZ = L * 0.16;
    const invX = hubX;
    const invZ = hubZ - 0.72;

    // Rooftop Solar PV Combiner String Busbar (connects solar panels across roof width)
    const spanX = Math.max(2.4, W * 0.58);
    addPipeRun(
      solarGroup,
      [
        [-spanX / 2, roofArrayY, roofArrayZ],
        [spanX / 2, roofArrayY, roofArrayZ],
      ],
      0.026,
      matSolarGold,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // 4 Glowing PV Panel Array outlines on roof (so PV layout is crystal clear in X-Ray!)
    const panelCount = Math.max(4, Math.min(8, Math.round(solarKw / 1.4)));
    const panelW = Math.min(1.1, (spanX - 0.4) / panelCount);
    for (let p = 0; p < panelCount; p++) {
      const px = -spanX / 2 + panelW / 2 + 0.2 + p * ((spanX - 0.4) / panelCount);
      const pvMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(panelW * 0.88, 0.04, 1.55)),
        matBatteryGlow,
      );
      pvMesh.position.set(px, roofArrayY + 0.03, roofArrayZ);
      solarGroup.add(pvMesh);
    }

    // Twin DC String Drop Conduit (DC+ gold & DC- green) down technical shaft to Hybrid Inverter
    addPipeRun(
      solarGroup,
      [
        [invX - 0.06, roofArrayY, roofArrayZ],
        [invX - 0.06, roofArrayY - 0.25, invZ],
        [invX - 0.06, 1.55, invZ],
      ],
      0.024,
      matSolarGold,
      trackGeom,
      unitCyl,
      unitSphere,
    );
    addPipeRun(
      solarGroup,
      [
        [invX + 0.06, roofArrayY, roofArrayZ],
        [invX + 0.06, roofArrayY - 0.25, invZ + 0.08],
        [invX + 0.06, 1.55, invZ + 0.08],
      ],
      0.024,
      matSolarDc,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // Wall-mounted Hybrid Inverter (Fronius / Huawei / Sungrow)
    const inverter = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.24, 0.64, 0.5)),
      matSolarDc,
    );
    inverter.position.set(invX, 1.48, invZ);
    solarGroup.add(inverter);

    // Stacked LiFePO4 Battery Module (10–15 kWh) directly beneath Inverter
    const batteryH = Math.max(0.55, Math.min(1.15, 0.35 + batteryKwh * 0.045));
    const battery = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.26, batteryH, 0.58)),
      matBatteryGlow,
    );
    battery.position.set(invX, batteryH / 2 + 0.08, invZ);
    solarGroup.add(battery);

    // Glowing DC bus cable between Inverter & Battery
    addPipeRun(
      solarGroup,
      [
        [invX, 1.16, invZ - 0.08],
        [invX, batteryH + 0.08, invZ - 0.08],
      ],
      0.026,
      matSolarGold,
      trackGeom,
      unitCyl,
      unitSphere,
    );

    // AC Power Feeder from Inverter -> EV Wallbox (11 kW) on driveway/garage wall
    if (hasEvWallbox) {
      const evSide = config.hasGarage ? (config.garageSide === 'east' ? 1 : -1) : sideSign;
      const evX = evSide * (W / 2 + facadeInsT + (config.hasGarage ? 3.2 : 0.18));
      const evZ = L / 2 + 0.06;
      const evY = 1.25;

      addPipeRun(
        solarGroup,
        [
          [invX, 1.42, invZ + 0.25],
          [invX, 0.14, invZ + 0.25],
          [invX, 0.14, L / 2 - wallT - 0.25],
          [evX, 0.14, L / 2 - wallT - 0.25],
          [evX, 0.14, evZ],
          [evX, evY, evZ],
        ],
        0.024,
        matSolarDc,
        trackGeom,
        unitCyl,
        unitSphere,
      );

      // Glowing EV Wallbox 11 kW unit
      const wallbox = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.32, 0.48, 0.16)),
        matSolarDc,
      );
      wallbox.position.set(evX, evY, evZ + 0.08);
      solarGroup.add(wallbox);

      const evRing = new THREE.Mesh(
        trackGeom(new THREE.TorusGeometry(0.11, 0.02, 8, 16)),
        matSolarGold,
      );
      evRing.position.set(evX, evY + 0.05, evZ + 0.17);
      solarGroup.add(evRing);
    }
  }

  // Apply initial layer visibility
  heatingGroup.visible = isXray ? layers.heating : isSection;
  waterGroup.visible = isXray && layers.water;
  drainageGroup.visible = isXray && layers.drainage;
  solarGroup.visible = isXray && layers.solar;

  return {
    heatingGroup,
    waterGroup,
    drainageGroup,
    solarGroup,
    metrics: {
      totalPexMeters: realisticPexMeters,
      heatingLoopsCount,
      heatPumpKw,
      waterPipeMeters: Math.round(waterPipeMeters),
      drainagePipeMeters: Math.round(drainagePipeMeters),
      bioTankVolumeM3,
      solarKw,
      batteryKwh,
      solarActive: showSolarPv,
      hasEvWallbox,
    },
  };
}
