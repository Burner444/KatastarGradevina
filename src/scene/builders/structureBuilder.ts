import * as THREE from "three";
import { getSolarPanelTexture } from "../textures";
import { type SceneBuildContext } from "./sceneContext";

export function buildFoundationsAndWaterproofing(ctx: SceneBuildContext): void {
  const {
    config,
    visiblePhase,
    inspection,
    buildingRig,
    isXray,
    rebarMeshSpec,
    W,
    L,
    wallT,
    slabT,
    basementH,
    raftT,
    xpsT,
    cutFill,
    matConcrete,
    matBlinding,
    matGravel,
    matWaterproof,
    matXps,
    matPlinth,
    trackGeom,
    makeMat,
    tagPickable,
    addRebarRod,
    registerPhaseAnim,
  } = ctx;

  // =========================================================================
  // 1. EXCAVATION BED, FOUNDATIONS, PILES, RETAINING WALL & B500B REBAR
  // =========================================================================
  const baseFoundTopY = -basementH; // top of foundation slab (Y=0 if no basement)
  const foundBottomY = baseFoundTopY - raftT;

  if (visiblePhase >= 1) {
    const fGroup = new THREE.Group();
    buildingRig.add(fGroup);
    registerPhaseAnim(1, fGroup, 'rise');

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
    registerPhaseAnim(2, wpGroup, 'drop');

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
}

export function buildRoofSection(ctx: SceneBuildContext): void {
  const {
    config,
    physics,
    visiblePhase,
    buildingRig,
    roofGroup,
    hvac,
    showSolarPv,
    W,
    L,
    wallT,
    facadeInsT,
    eaveY,
    pitchRad,
    overhang,
    matConcrete,
    matMasonry,
    matTimber,
    matRoofIns,
    matRoofCover,
    matFacadeFinish,
    matWindowFrame,
    matGlass,
    trackGeom,
    makeMat,
    tagPickable,
    registerPhaseAnim,
  } = ctx;

  // =========================================================================
  // 5. COMPLETE 3D ROOF SYSTEM (GABLE / HIP / MONO / FLAT + VELUX + SOLAR PV)
  // =========================================================================
  
  roofGroup.position.y = eaveY;
  buildingRig.add(roofGroup);
  if (visiblePhase >= 5) {
    registerPhaseAnim(5, roofGroup, 'drop');
  }

  
  
  const roofW = W + overhang * 2;
  const roofL = L + overhang * 2;
  let roofRidgeRise = ctx.roofRidgeRise;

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
        const solarGroup = new THREE.Group();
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
            solarGroup.add(panel);
          }
        }
        roofGroup.add(solarGroup);
        tagPickable(solarGroup, 'solar', { targetId: 'solar', highlightRoot: solarGroup });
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
          const veluxGroup = new THREE.Group();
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
            veluxGroup.add(vf);

            const vg = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.78, 0.15, 0.98)),
              matGlass,
            );
            vg.position.copy(vf.position);
            vg.rotation.x = pitchRad;
            veluxGroup.add(vg);
          }
          roofGroup.add(veluxGroup);
          tagPickable(veluxGroup, 'velux', { targetId: 'velux', highlightRoot: veluxGroup });
        }

        // Solar PV panels on upper-south slope (zero overlap with VELUX!)
        if (sideSign === 1 && showSolarPv) {
          const solarGroup = new THREE.Group();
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
            solarGroup.add(panel);
          }
          roofGroup.add(solarGroup);
          tagPickable(solarGroup, 'solar', { targetId: 'solar', highlightRoot: solarGroup });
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
        const solarGroup = new THREE.Group();
        const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
        const cols = Math.max(3, Math.floor((W - 2) / 1.5));
        for (let c = 0; c < cols; c++) {
          const px = -((cols - 1) * 1.45) / 2 + c * 1.45;
          const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.3, 0.05, 1.9)), pvMat);
          panel.position.set(px, roofRidgeRise / 2 + insThick + 0.14, 0.3);
          panel.rotation.x = pitchRad;
          solarGroup.add(panel);
        }
        roofGroup.add(solarGroup);
        tagPickable(solarGroup, 'solar', { targetId: 'solar', highlightRoot: solarGroup });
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
        const solarGroup = new THREE.Group();
        const pvMat = makeMat({ map: getSolarPanelTexture(), roughness: 0.22, metalness: 0.45 });
        const cols = Math.max(2, Math.floor((ridgeHalfLen * 2 + 2) / 1.45));
        for (let c = 0; c < cols; c++) {
          const px = -((cols - 1) * 1.35) / 2 + c * 1.35;
          const panel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.22, 0.05, 1.5)), pvMat);
          panel.position.set(px, roofRidgeRise * 0.55 + 0.14, halfL * 0.48);
          panel.rotation.x = pitchRad;
          solarGroup.add(panel);
        }
        roofGroup.add(solarGroup);
        tagPickable(solarGroup, 'solar', { targetId: 'solar', highlightRoot: solarGroup });
      }
    }

    // Rain gutters (žljebovi) + 4 vertical corner downspouts (vertikalne odvodne cijevi + koljena)
    if (config.roofShape !== 'flat') {
      const gutterMat = makeMat({ color: '#323842', metalness: 0.72, roughness: 0.32 });
      const eaveZ = L / 2 + overhang;
      const wallFaceZ = L / 2 + (visiblePhase >= 7 ? facadeInsT + 0.06 : 0.06);
      const wallCornerX = W / 2 + (visiblePhase >= 7 ? facadeInsT + 0.04 : 0.04);
      const pipeLen = Math.max(2.4, eaveY - 0.1);

      for (const zSign of [-1, 1]) {
        const gut = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.075, 0.075, roofW, 10)),
          gutterMat,
        );
        gut.rotation.z = Math.PI / 2;
        gut.position.set(0, -0.06, zSign * eaveZ);
        gut.castShadow = true;
        roofGroup.add(gut);

        // Corner downspouts with swan-neck elbow connecting gutter to facade corner
        for (const xSign of [-1, 1]) {
          const px = xSign * (wallCornerX - 0.14);
          const pz = zSign * wallFaceZ;
          const elbowLen = Math.max(0.2, Math.abs(eaveZ - wallFaceZ));
          const elbow = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.048, 0.048, elbowLen + 0.12, 8)),
            gutterMat,
          );
          elbow.rotation.x = Math.PI / 2 - zSign * 0.35;
          elbow.position.set(px, -0.18, zSign * (wallFaceZ + elbowLen * 0.48));
          roofGroup.add(elbow);

          const pipe = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.048, 0.048, pipeLen, 8)),
            gutterMat,
          );
          pipe.position.set(px, -0.26 - pipeLen / 2, pz);
          pipe.castShadow = true;
          roofGroup.add(pipe);

          // Discharge shoe at ground level
          const shoe = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.052, 0.055, 0.22, 8)),
            gutterMat,
          );
          shoe.rotation.x = zSign * 0.65;
          shoe.position.set(px, -eaveY + 0.14, pz + zSign * 0.06);
          roofGroup.add(shoe);
        }
      }
    }
    tagPickable(roofGroup, 'roof', { preserveExisting: true });
  }


  ctx.roofRidgeRise = roofRidgeRise;
}

export function buildInstancedRebarAndSimulations(ctx: SceneBuildContext): THREE.Object3D | undefined {
  const {
    config,
    structural,
    visiblePhase,
    inspection,
    root,
    buildingRig,
    simulationGroup,
    windParticles,
    rebarTransforms,
    isXray,
    W,
    L,
    eaveY,
    pitchRad,
    overhang,
    roofRidgeRise,
    matRebar,
    trackGeom,
    trackMat,
  } = ctx;
  const roofW = W + overhang * 2;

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


  return rebarMeshObj;
}
