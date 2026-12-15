import * as THREE from "three";
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  StructuralReport,
} from "../../types/building";
import type { BuiltSceneHandles } from "../buildBuilding3D";
import { getGarageDoorTexture } from "../textures";
import { terrainElevationAt, type SceneBuildContext } from "./sceneContext";

export function buildMultiUnitArchitecture(ctx: SceneBuildContext): void {
  const {
    config,
    visiblePhase,
    buildingRig,
    isXray,
    isThermal,
    activeClips,
    W,
    L,
    floorH,
    storyStep,
    facadeInsT,
    matConcrete,
    matFacadeFinish,
    trackGeom,
    trackMat,
    makeMat,
    addRebarRod,
  } = ctx;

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

}

export function buildComplexCompanions(
  ctx: SceneBuildContext,
  buildBuildingSceneFn: (
    config: BuildingConfig,
    structural: StructuralReport,
    physics: PhysicsReport,
    visiblePhase: number,
    inspection: InspectionSettings,
    clippingPlanes: THREE.Plane[],
  ) => BuiltSceneHandles,
): void {
  const {
    config,
    structural,
    physics,
    visiblePhase,
    inspection,
    clippingPlanes,
    root,
    buildingRig,
    companionDisposers,
    isXray,
    isThermal,
    hasComplexCompanions,
    W,
    L,
    slabT,
    floorH,
    trackGeom,
    trackMat,
  } = ctx;

  // =========================================================================
  // MULTI-BUILDING COMPLEX: 2–4 FULL 3D BUILDINGS ON SHARED PARCEL + H/2 LINES + SHARED ACCESS LANE
  // =========================================================================
  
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
      const compBuilt = buildBuildingSceneFn(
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

}
