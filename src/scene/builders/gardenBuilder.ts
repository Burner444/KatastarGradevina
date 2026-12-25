import * as THREE from "three";
import type { BuildingConfig } from "../../types/building";
import { computeSunHoursHeatmap, createSunHoursHeatmapTexture } from "../../engine/sunHoursHeatmap";
import {
  createWaterRippleBumpTexture,
  getAsphaltTexture,
  getCompassRoseTexture,
  getContactAoTexture,
  getDryStoneWallTexture,
  getLimestonePavingTexture,
  getPoolMosaicTexture,
} from "../textures";
import {
  buildArchitecturalScaleFigure,
  buildSculptedEvSuv,
  buildSculpturalOliveTree,
  createInstancedBoxBatch,
  type BoxInstanceSpec,
} from "./archModels3D";
import { terrainElevationAt, type SceneBuildContext } from "./sceneContext";

export function buildGardenAndExterior(ctx: SceneBuildContext): void {
  const {
    config,
    visiblePhase,
    inspection,
    root,
    buildingRig,
    waterBumpTextures,
    staticDisposableTextures,
    isXray,
    isThermal,
    isNightLed,
    activeClips,
    W,
    L,
    wallT,
    floorH,
    storyStep,
    basementH,
    facadeInsT,
    lwW,
    lwL,
    lwSide,
    hasComplexCompanions,
    matConcrete,
    matPlinth,
    trackGeom,
    trackMat,
    makeMat,
    tagPickable,
    registerPhaseAnim,
    livePatchTargets,
  } = ctx;

  // =========================================================================
  // DALMATIAN KARST WATER & DRAINAGE 3D SYSTEM (F1/F2 Underground Excavation + F8 Finished Lids)
  // Rainwater Cistern, SBR Bio-Purifier / Septic Tank, Karst Soakaway Pit & Parking Oil Separator
  // =========================================================================
  if (config.dalmatianWater?.enabled && visiblePhase >= 1 && !isThermal) {
    const dw = config.dalmatianWater;
    const waterGroup = new THREE.Group();
    const showCutaway = visiblePhase <= 2 || isXray || inspection.viewMode === 'section';

    const sideSign = config.hasGarage && config.garageSide === 'west' ? 1 : -1;
    const baseSideX = sideSign * (W / 2 + facadeInsT + 2.45);
    const elevAt = (x: number, z: number) =>
      terrainElevationAt(x, z, config.terrainSlopeDeg, config.slopeDirection, config.siteLocation);

    const matCisternTank = makeMat({
      color: '#2563eb',
      roughness: 0.45,
      metalness: 0.15,
      transparent: !showCutaway,
      opacity: showCutaway ? 0.92 : 0.0,
    });
    const matWaterInner = makeMat({
      color: '#38bdf8',
      roughness: 0.12,
      transparent: true,
      opacity: 0.65,
    });
    const matBioTank = makeMat({
      color: '#15803d',
      roughness: 0.55,
      metalness: 0.08,
    });
    const matSepticTank = makeMat({
      color: '#78716c',
      roughness: 0.85,
    });
    const matLidCast = makeMat({
      color: '#2c3138',
      roughness: 0.48,
      metalness: 0.65,
    });
    const matLidGreen = makeMat({
      color: '#1f6f43',
      roughness: 0.55,
      metalness: 0.12,
    });
    const matPipeBlue = makeMat({ color: '#0284c7', roughness: 0.4 });
    const matPipeOrange = makeMat({ color: '#ea580c', roughness: 0.45 });
    const matKarstGravel = makeMat({ color: '#b5afa3', roughness: 0.95 });

    // 1. Underground Rainwater Cistern (Cisterna za kišnicu) + Garden Tap Pillar
    if (dw.rainwaterCisternEnabled) {
      const cx = baseSideX;
      const cz = L * 0.28;
      const gy = elevAt(cx, cz);
      const radius = Math.max(1.05, Math.min(1.85, Math.cbrt(dw.cisternVolumeM3 / 3.4)));
      const tankH = Math.max(1.7, Math.min(2.4, dw.cisternVolumeM3 / (Math.PI * radius * radius)));

      if (showCutaway) {
        const tank = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(radius, radius, tankH, 20)),
          matCisternTank,
        );
        tank.position.set(cx, gy - tankH / 2 - 0.25, cz);
        tank.castShadow = true;
        waterGroup.add(tank);

        const waterVol = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, tankH * 0.68, 16)),
          matWaterInner,
        );
        waterVol.position.set(cx, gy - tankH / 2 - 0.35, cz);
        waterGroup.add(waterVol);

        // Downspout feeder pipe from house corner into cistern
        const houseX = sideSign * (W / 2 + facadeInsT + 0.08);
        const pipeLen = Math.abs(cx - houseX);
        const pipe = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.06, 0.06, pipeLen, 10)),
          matPipeBlue,
        );
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set((cx + houseX) / 2, gy - 0.28, cz);
        waterGroup.add(pipe);
      }

      // Surface inspection riser + heavy cast-iron manhole lid + blue garden irrigation tap
      const collar = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.42, 0.46, 0.35, 16)),
        matConcrete,
      );
      collar.position.set(cx, gy - 0.06, cz);
      collar.receiveShadow = true;
      waterGroup.add(collar);

      const lid = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16)),
        matLidCast,
      );
      lid.position.set(cx, gy + 0.13, cz);
      lid.castShadow = true;
      waterGroup.add(lid);

      if (visiblePhase >= 8) {
        // Stone/metal garden water tap pillar for olive/garden irrigation
        const tapPost = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.14, 0.72, 0.14)),
          matPlinth,
        );
        tapPost.position.set(cx + sideSign * 0.58, gy + 0.36, cz);
        tapPost.castShadow = true;
        waterGroup.add(tapPost);

        const tapSpout = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.16, 0.05, 0.05)),
          makeMat({ color: '#b48a4e', metalness: 0.8, roughness: 0.28 }),
        );
        tapSpout.position.set(cx + sideSign * 0.58 - sideSign * 0.1, gy + 0.62, cz);
        waterGroup.add(tapSpout);
      }
    }

    // 2. Biological SBR Purifier or Watertight RC Septic Tank (Bio-pročistač / Sabirna jama)
    if (dw.wastewaterSystem !== 'public_sewer') {
      const bx = baseSideX;
      const bz = -L * 0.22;
      const gy = elevAt(bx, bz);
      const isBio = dw.wastewaterSystem === 'bio_purifier';
      const r = isBio ? 0.95 + Math.min(0.45, dw.bioPurifierCapacityEs * 0.03) : 1.35;
      const h = isBio ? 1.95 : 2.1;

      if (showCutaway) {
        const tank = new THREE.Mesh(
          isBio
            ? trackGeom(new THREE.CylinderGeometry(r, r * 0.95, h, 18))
            : trackGeom(new THREE.BoxGeometry(r * 2.1, h, r * 1.6)),
          isBio ? matBioTank : matSepticTank,
        );
        tank.position.set(bx, gy - h / 2 - 0.25, bz);
        tank.castShadow = true;
        waterGroup.add(tank);

        // Orange KG DN160 sewage pipe from house
        const houseX = sideSign * (W / 2 + facadeInsT + 0.08);
        const pipeLen = Math.abs(bx - houseX);
        const sewerPipe = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.08, 0.08, pipeLen, 10)),
          matPipeOrange,
        );
        sewerPipe.rotation.z = Math.PI / 2;
        sewerPipe.position.set((bx + houseX) / 2, gy - 0.45, bz);
        waterGroup.add(sewerPipe);
      }

      // Surface green SBR dome lid (or RC manhole) + subtle air vent pipe
      const lid = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.38, 0.42, 0.1, 16)),
        isBio ? matLidGreen : matLidCast,
      );
      lid.position.set(bx, gy + 0.05, bz);
      lid.castShadow = true;
      waterGroup.add(lid);

      if (isBio) {
        const vent = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.045, 0.045, 0.48, 10)),
          matLidGreen,
        );
        vent.position.set(bx + sideSign * 0.48, gy + 0.24, bz);
        waterGroup.add(vent);
      }
    }

    // 3. Karst Soakaway Pit (Upojna jama u kršu za oborinske vode)
    if (dw.soakawayPitEnabled) {
      const sx = baseSideX + sideSign * 1.45;
      const sz = L * 0.48;
      const gy = elevAt(sx, sz);

      if (showCutaway) {
        const gravelBed = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(2.0, 1.35, 1.8)),
          matKarstGravel,
        );
        gravelBed.position.set(sx, gy - 0.92, sz);
        waterGroup.add(gravelBed);
      }

      const pitLid = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.55, 0.07, 0.55)),
        matLidCast,
      );
      pitLid.position.set(sx, gy + 0.04, sz);
      pitLid.castShadow = true;
      waterGroup.add(pitLid);
    }

    // 4. Parking Oil & Grease Separator (Separator ulja HRN EN 858 uz sjeverni prilaz)
    if (dw.oilSeparatorEnabled) {
      const ox = config.hasGarage
        ? config.garageSide === 'west'
          ? -(W / 2 + 1.8)
          : W / 2 + 1.8
        : 0;
      const oz = -(L / 2 + facadeInsT + 4.4);
      const gy = elevAt(ox, oz);

      if (showCutaway) {
        const sepBody = new THREE.Mesh(
          trackGeom(new THREE.CylinderGeometry(0.65, 0.65, 1.45, 16)),
          makeMat({ color: '#d97706', roughness: 0.45 }),
        );
        sepBody.position.set(ox, gy - 0.9, oz);
        waterGroup.add(sepBody);
      }

      // Linear parking drainage channel grating + heavy-duty cast lid
      const channel = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(3.2, 0.04, 0.16)),
        matLidCast,
      );
      channel.position.set(ox, gy + 0.08, oz + 0.55);
      waterGroup.add(channel);

      const sepLid = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 14)),
        matLidCast,
      );
      sepLid.position.set(ox, gy + 0.09, oz);
      waterGroup.add(sepLid);
    }

    buildingRig.add(waterGroup);
    if (visiblePhase === 1 || visiblePhase === 2) {
      registerPhaseAnim(visiblePhase, waterGroup, 'rise');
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
      registerPhaseAnim(8, hpGroup, 'rise');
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
    registerPhaseAnim(8, patioDeck, 'rise');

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
      // Motorized angled bioclimatic ALU louver blades packed into a SINGLE InstancedMesh draw call!
      const bladeCount = Math.max(8, Math.floor(pergD / 0.19));
      const bladeSpecs: BoxInstanceSpec[] = [];
      for (let b = 0; b < bladeCount; b++) {
        const bz = -pergD / 2 + 0.22 + (b / Math.max(1, bladeCount - 1)) * (pergD - 0.44);
        bladeSpecs.push({
          x: 0,
          y: pergH - 0.07,
          z: bz,
          sx: pergW - 0.26,
          sy: 0.025,
          sz: 0.14,
          rotX: 0.45,
        });
      }
      const bladeInst = createInstancedBoxBatch(bladeSpecs, pergMat, trackGeom, true, false);
      if (bladeInst) pergGroup.add(bladeInst);
      buildingRig.add(pergGroup);
      tagPickable(pergGroup, 'pergola', {
        targetId: 'pergola',
        highlightRoot: pergGroup,
      });
    }

    // ARCHITECTURAL SWIMMING POOL + LIMESTONE SUN DECK + LOUNGERS!
    if (config.hasPool && !isXray && !isThermal) {
      const pL = config.poolLengthM ?? 8.5;
      const pW = config.poolWidthM ?? 4.0;
      const basePoolX = config.hasLWing
        ? lwSide === 'east'
          ? -Math.min(1.8, lwW * 0.35)
          : Math.min(1.8, lwW * 0.35)
        : 0;
      const basePoolZ = L / 2 + facadeInsT + Math.max(3.6, lwL + 0.6) + pW / 2;
      const poolCenterX = basePoolX + (config.poolOffsetX ?? 0);
      const poolCenterZ = basePoolZ + (config.poolOffsetZ ?? 0);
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
      livePatchTargets.dragTargets.poolGroup = poolGroup;
      livePatchTargets.dragTargets.poolBaseX = basePoolX;
      livePatchTargets.dragTargets.poolBaseZ = basePoolZ;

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
      const poolLedEnabled = isNightLed && (config.nightLighting?.poolLed ?? true);
      const waterMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(poolLedEnabled ? '#22e4f0' : '#1fa3c7'),
          emissive: new THREE.Color(poolLedEnabled ? '#0ea5c6' : '#000000'),
          emissiveIntensity: poolLedEnabled ? 1.2 : 0,
          bumpMap: waterBumpTex,
          bumpScale: 0.045,
          transparent: true,
          opacity: poolLedEnabled ? 0.86 : 0.66,
          roughness: 0.05,
          metalness: 0.08,
          reflectivity: 0.96,
          ior: 1.333,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: poolLedEnabled ? 1.2 : 2.25,
        }),
      );
      const waterMesh = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(pL - 0.04, 0.44, pW - 0.04)),
        waterMat,
      );
      waterMesh.userData.isPoolWater = true;
      waterMesh.userData.poolW = pL - 0.04;
      waterMesh.userData.poolD = pW - 0.04;
      waterMesh.userData.topOffsetY = 0.225;
      livePatchTargets.nightLedRig.poolWaterMat = waterMat;
      if (isNightLed) {
        const poolLedLight = new THREE.PointLight('#22e8f6', 3.8, 16, 1.5);
        poolLedLight.position.set(0, 0.45, 0);
        poolLedLight.visible = poolLedEnabled;
        poolGroup.add(poolLedLight);
        livePatchTargets.nightLedRig.poolLight = poolLedLight;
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
        tagPickable(bbqGroup, 'kitchen', {
          targetId: 'kitchen',
          highlightRoot: bbqGroup,
        });
      }

      buildingRig.add(poolGroup);
      registerPhaseAnim(8, poolGroup, 'rise');
      tagPickable(poolGroup, 'pool', {
        targetId: 'pool',
        highlightRoot: poolGroup,
        preserveExisting: true,
      });
    }

    // ARCHITECTURAL NIGHT LED LIGHTING (21:30 — Live 0.1ms-patchable 2700K/3000K/4000K Facade Sconces & Strips)
    const facadeLedEnabled = isNightLed && (config.nightLighting?.facadeLed ?? true);
    if (isNightLed && visiblePhase >= 7) {
      const nlKelvin = config.nightLighting?.kelvin ?? 2700;
      const ledPalette =
        nlKelvin === 4000
          ? { lens: '#eef6ff', emissive: '#cde6ff', beam: '#d8ecff', point: '#dff0ff' }
          : nlKelvin === 3000
            ? { lens: '#ffefd0', emissive: '#ffc470', beam: '#ffd494', point: '#ffc87a' }
            : { lens: '#ffe4b5', emissive: '#ff9d3b', beam: '#ffb354', point: '#ffa84a' };

      const ledGroup = new THREE.Group();
      ledGroup.visible = facadeLedEnabled;
      const matSconceBody = makeMat({ color: '#1f2329', roughness: 0.4, metalness: 0.65 });
      const matWarmLed = makeMat({
        color: ledPalette.lens,
        emissive: ledPalette.emissive,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      const matBeamCone = trackMat(
        new THREE.MeshBasicMaterial({
          color: ledPalette.beam,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      livePatchTargets.nightLedRig.facadeGroup = ledGroup;
      livePatchTargets.nightLedRig.facadeWarmMats.push(matWarmLed);
      livePatchTargets.nightLedRig.facadeBeamMat = matBeamCone;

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

      // Exterior point lights casting Kelvin-tuned architectural glow on patio & entrance
      const southPatioLight = new THREE.PointLight(ledPalette.point, 3.2, 16, 1.5);
      southPatioLight.position.set(0, 2.6, southFaceZ + 1.8);
      southPatioLight.visible = facadeLedEnabled;
      ledGroup.add(southPatioLight);

      const northEntryLight = new THREE.PointLight(ledPalette.point, 2.4, 13, 1.6);
      northEntryLight.position.set(0, 2.5, northFaceZ - 1.4);
      northEntryLight.visible = facadeLedEnabled;
      ledGroup.add(northEntryLight);

      livePatchTargets.nightLedRig.facadeLights.push(southPatioLight, northEntryLight);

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

      const carGroup = buildSculptedEvSuv({
        isNightLed,
        trackGeom,
        trackMat,
        activeClips,
      });
      carGroup.position.set(carX, carGroundY, carZ);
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

    // Architectural Scale People (1.76 m silhouettes for realistic space scale perception!)
    if (inspection.showScaleFigures && !isXray && !isThermal) {
      const fig1 = buildArchitecturalScaleFigure({
        heightM: 1.78,
        trackGeom,
        trackMat,
        activeClips,
      });
      fig1.position.set(W * 0.16, patioTopY, L / 2 + facadeInsT + 1.55);
      fig1.rotation.y = -0.35;
      buildingRig.add(fig1);

      if (config.hasPool) {
        const fig2 = buildArchitecturalScaleFigure({
          heightM: 1.68,
          trackGeom,
          trackMat,
          activeClips,
        });
        fig2.position.set(W * 0.22, patioTopY, L / 2 + facadeInsT + 3.2);
        fig2.rotation.y = 0.5;
        buildingRig.add(fig2);
      }

      if (config.hasBalcony && config.floors >= 2) {
        const figBalc = buildArchitecturalScaleFigure({
          heightM: 1.74,
          trackGeom,
          trackMat,
          activeClips,
        });
        figBalc.position.set(-W * 0.14, storyStep + 0.04, L / 2 + facadeInsT + (config.balconyDepthM ?? 1.7) * 0.55);
        figBalc.rotation.y = 0.15;
        buildingRig.add(figBalc);
      }
    }

    // FLOOR-TO-CEILING SHEER LINEN CURTAINS FRAMING SOUTH GLASS WALLS
    // (Per-room style furniture, kitchens, bathrooms & staircases are built cleanly per floor in facadeBuilder.ts)
    if (
      inspection.showFurniture !== false &&
      !isXray &&
      !isThermal &&
      config.buildingType !== 'steel_hall'
    ) {
      const furnGroup = new THREE.Group();
      const innerW = Math.max(4.4, W - wallT * 2 - 0.5);
      const curtainHex =
        config.interiorDesign?.style === 'luxury_stone_walnut'
          ? '#dedad0'
          : config.interiorDesign?.style === 'japandi'
            ? '#eae3d5'
            : '#f5f2eb';
      const matCurtain = trackMat(
        new THREE.MeshStandardMaterial({
          color: curtainHex,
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
  // 3D SUN-HOURS HEATMAP OVERLAY ON POOL & SOUTH TERRACE TILES
  // =========================================================================
  if (inspection.showSunHeatmap && !isXray && !isThermal) {
    const heatRep = computeSunHoursHeatmap(config, inspection.sunSeason);
    const heatTex = createSunHoursHeatmapTexture(heatRep);
    staticDisposableTextures.push(heatTex);

    const hmW = Math.max(1.5, heatRep.bounds.maxX - heatRep.bounds.minX);
    const hmD = Math.max(1.5, heatRep.bounds.maxZ - heatRep.bounds.minZ);
    const hmCx = (heatRep.bounds.minX + heatRep.bounds.maxX) / 2;
    const hmCz = (heatRep.bounds.minZ + heatRep.bounds.maxZ) / 2;
    const hmGroundY = terrainElevationAt(
      hmCx,
      hmCz,
      config.terrainSlopeDeg,
      config.slopeDirection,
      config.siteLocation,
    );
    const hmY = Math.max(0.06, hmGroundY + 0.14);

    const hmMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: heatTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const hmPlane = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(hmW, hmD)), hmMat);
    hmPlane.rotation.x = -Math.PI / 2;
    hmPlane.position.set(hmCx, hmY, hmCz);
    hmPlane.renderOrder = 25;
    buildingRig.add(hmPlane);

    // Crisp luminous perimeter frame around measured pool+terrace heatmap zone
    const framePts = [
      new THREE.Vector3(heatRep.bounds.minX, hmY + 0.02, heatRep.bounds.minZ),
      new THREE.Vector3(heatRep.bounds.maxX, hmY + 0.02, heatRep.bounds.minZ),
      new THREE.Vector3(heatRep.bounds.maxX, hmY + 0.02, heatRep.bounds.maxZ),
      new THREE.Vector3(heatRep.bounds.minX, hmY + 0.02, heatRep.bounds.maxZ),
      new THREE.Vector3(heatRep.bounds.minX, hmY + 0.02, heatRep.bounds.minZ),
    ];
    const frameGeo = trackGeom(new THREE.BufferGeometry().setFromPoints(framePts));
    const frameMat = trackMat(new THREE.LineBasicMaterial({ color: '#f97316' }));
    buildingRig.add(new THREE.Line(frameGeo, frameMat));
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
      tagPickable,
      livePatchTargets,
    );
    root.add(envGroup);
    if (visiblePhase >= 8) {
      registerPhaseAnim(8, envGroup, 'rise');
    }
  }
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
  tagPickable: SceneBuildContext['tagPickable'],
  livePatchTargets: SceneBuildContext['livePatchTargets'],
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
  const showStandaloneKomin = Boolean(mg?.enabled && mg.hasSummerKitchen && !config.hasPool && visiblePhase >= 8);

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
  if (visiblePhase >= 8) {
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
  if (visiblePhase >= 8) {
    const matStoneCap = trackMat(
      new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.7 }),
    );
    const matModernPlinth = trackMat(
      new THREE.MeshStandardMaterial({ color: '#b7b3aa', roughness: 0.88 }),
    );

    // Batched InstancedMesh Fence Builder (~250 fence meshes collapsed into 3 GPU draw calls!)
    const fencePlinthSpecs: BoxInstanceSpec[] = [];
    const fenceCapSpecs: BoxInstanceSpec[] = [];
    const fenceMetalSpecs: BoxInstanceSpec[] = [];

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
          fencePlinthSpecs.push({
            x: mx,
            y: groundY + 0.56,
            z: mz,
            sx: bayLen + 0.05,
            sy: 1.55,
            sz: 0.36,
            rotY: angle,
          });
          fenceCapSpecs.push({
            x: mx,
            y: groundY + 1.36,
            z: mz,
            sx: bayLen + 0.06,
            sy: 0.08,
            sz: 0.42,
            rotY: angle,
          });
        } else {
          const plinthH = fenceStyle === 'dry_stone_alu' ? 1.0 : 0.85;
          const plinthT = fenceStyle === 'dry_stone_alu' ? 0.26 : 0.16;
          fencePlinthSpecs.push({
            x: mx,
            y: groundY + (fenceStyle === 'dry_stone_alu' ? 0.14 : -0.12),
            z: mz,
            sx: bayLen + 0.04,
            sy: plinthH,
            sz: plinthT,
            rotY: angle,
          });

          if (fenceStyle === 'dry_stone_alu') {
            fenceCapSpecs.push({
              x: mx,
              y: groundY + 0.66,
              z: mz,
              sx: bayLen + 0.05,
              sy: 0.055,
              sz: 0.3,
              rotY: angle,
            });
          }

          const slatBaseY = fenceStyle === 'dry_stone_alu' ? 0.78 : 0.44;
          for (let s = 0; s < 4; s++) {
            fenceMetalSpecs.push({
              x: mx,
              y: groundY + slatBaseY + s * 0.17,
              z: mz,
              sx: bayLen - 0.06,
              sy: 0.11,
              sz: 0.04,
              rotY: angle,
            });
          }

          const px = ax + (bx - ax) * t0;
          const pz = az + (bz - az) * t0;
          const postY = elev(px, pz);
          fenceMetalSpecs.push({
            x: px,
            y: postY + 0.7,
            z: pz,
            sx: 0.08,
            sy: 1.45,
            sz: 0.08,
          });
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

    const fenceBatchGroup = new THREE.Group();
    const plinthBatch = createInstancedBoxBatch(
      fencePlinthSpecs,
      fenceStyle === 'modern_alu' ? matModernPlinth : matFencePlinth,
      trackGeom,
      true,
      true,
    );
    if (plinthBatch) fenceBatchGroup.add(plinthBatch);

    const capBatch = createInstancedBoxBatch(fenceCapSpecs, matStoneCap, trackGeom, true, true);
    if (capBatch) fenceBatchGroup.add(capBatch);

    const metalBatch = createInstancedBoxBatch(fenceMetalSpecs, matFenceMetal, trackGeom, true, false);
    if (metalBatch) fenceBatchGroup.add(metalBatch);

    env.add(fenceBatchGroup);
    tagPickable(fenceBatchGroup, 'fence', {
      targetId: 'fence',
      highlightRoot: fenceBatchGroup,
    });

    // MOTORIZED SLIDING DRIVEWAY GATE + BENKOVAC STONE ENTRANCE PIERS + VIDEO INTERCOM + PEDESTRIAN GATE
    if (hasSlidingGate) {
      const gapHalfW = parcelX * 0.28;
      const gateZ = -parcelZ;
      const pierMat = fenceStyle === 'modern_alu' ? matModernPlinth : matFencePlinth;
      const pierXs = [-gapHalfW, gapHalfW, gapHalfW - 1.25];
      const gardenBollardsOn = isNightLed && (config.nightLighting?.gardenBollards ?? true);
      const gardenKelvin = config.nightLighting?.kelvin ?? 2700;
      const gardenGlowHex =
        gardenKelvin === 4000 ? '#cfe7ff' : gardenKelvin === 3000 ? '#ffc875' : '#ffae42';
      const matLampGlow = trackMat(
        new THREE.MeshStandardMaterial({
          color: gardenKelvin === 4000 ? '#f0f7ff' : '#fff4d6',
          emissive: gardenGlowHex,
          emissiveIntensity: gardenBollardsOn ? 2.6 : 0.2,
          roughness: 0.25,
        }),
      );
      livePatchTargets.nightLedRig.gardenGlowMat = matLampGlow;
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
        tagPickable(kGroup, 'kitchen', {
          targetId: 'kitchen',
          highlightRoot: kGroup,
        });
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

        // Sculptural Mediterranean Olive Tree (curved multi-branch TubeGeometry trunk + layered silver-green canopy + contact AO!)
        const oliveSculpt = buildSculpturalOliveTree({
          scale: sc,
          seedIdx: i,
          matTrunk,
          matFoliageA: matOliveFoliage,
          matFoliageB: matFoliage2,
          trackGeom,
          trackMat,
          activeClips: [],
        });
        tree.add(oliveSculpt);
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
  if (visiblePhase >= 8) {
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
