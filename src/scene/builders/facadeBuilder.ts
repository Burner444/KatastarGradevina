import * as THREE from "three";
import { inferRoomKind } from "../../engine/floorplanRooms";
import {
  getDefaultInteriorConfig,
  getDisplayInteriorRooms,
  getEffectiveRoomFloorFinish,
  getEffectiveRoomLighting,
  getEffectiveRoomStyle,
  INTERIOR_STYLES,
} from "../../engine/interiorDesign";
import type { FacadeSide, FloorplanOpening, InteriorStyleId } from "../../types/building";
import { instantiateJoineryGlb, type JoineryGlbKind } from "../joineryGlbLoader";
import {
  getGarageDoorTexture,
  getLimestonePavingTexture,
  getWoodJoineryTexture,
} from "../textures";
import {
  buildArchitecturalScaleFigure,
  buildKitchenSinkAndFaucet,
  buildSculpturalFreestandingTub,
  createContactShadowDecal,
} from "./archModels3D";
import { type SceneBuildContext } from "./sceneContext";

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

export function buildFloorsAndFacade(ctx: SceneBuildContext): void {
  const {
    config,
    structural,
    visiblePhase,
    inspection,
    buildingRig,
    floorGroups,
    floorCeilingItems,
    interiorLights,
    stressPulses,
    joineryMixers,
    joineryDisposers,
    isXray,
    isThermal,
    isNightLed,
    activeClips,
    masonry,
    winProfile,
    glazing,
    winColor,
    W,
    L,
    wallT,
    slabT,
    floorH,
    storyStep,
    facadeInsT,
    matConcrete,
    matMasonry,
    matPartition,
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
    livePatchTargets,
  } = ctx;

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
      if (visiblePhase === 3) {
        registerPhaseAnim(3, fGroup, 'scaleY');
      }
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
        tagPickable(wallMesh, 'wall', {
          targetId: sm.side,
          instanceKey: `wall-${sm.side}-f${f}`,
          facadeSide: sm.side,
          facadeSpan: sm.span,
          facadeFloor: f,
        });

        // Reinforced RC Lintel Beams (AB nadvoji) + B500B rebar above wide openings (>= 2.2 m)!
        for (const op of localOps) {
          if (op.width < 2.2) continue;
          const lintelH = op.width >= 4.0 ? 0.36 : op.width >= 2.8 ? 0.28 : 0.22;
          const lintelSpan = Math.min(sm.span - 0.2, op.width + 0.5);
          const lintelY = Math.min(floorH - lintelH / 2 - 0.02, Math.max(0.02, op.sill) + op.height + lintelH / 2);

          // Concrete beam visible in Roh-bau, Section & X-Ray modes
          if (visiblePhase < 7 || isXray || inspection.viewMode === 'section') {
            const lintelHolder = new THREE.Group();
            lintelHolder.position.set(...sm.pos);
            lintelHolder.rotation.y = sm.rotY;
            const lintelBeam = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(lintelSpan, lintelH, wallT + 0.015)),
              matConcrete,
            );
            lintelBeam.position.set(op.centerOffset, lintelY, 0);
            lintelBeam.castShadow = true;
            lintelHolder.add(lintelBeam);
            fGroup.add(lintelHolder);
          }

          // Longitudinal B500B top & bottom lintel rebar bars visible in X-Ray Armatura!
          const worldLintelY = baseY + lintelY;
          const cosR = Math.cos(sm.rotY);
          const sinR = Math.sin(sm.rotY);
          const wx = sm.pos[0] + op.centerOffset * cosR;
          const wz = sm.pos[2] - op.centerOffset * sinR;
          const alongX = sm.side === 'south' || sm.side === 'north';
          for (const dy of [-lintelH * 0.34, lintelH * 0.34]) {
            if (alongX) {
              addRebarRod(wx, worldLintelY + dy, wz - 0.05, lintelSpan, 0.02, 0.02);
              addRebarRod(wx, worldLintelY + dy, wz + 0.05, lintelSpan, 0.02, 0.02);
            } else {
              addRebarRod(wx - 0.05, worldLintelY + dy, wz, 0.02, 0.02, lintelSpan);
              addRebarRod(wx + 0.05, worldLintelY + dy, wz, 0.02, 0.02, lintelSpan);
            }
          }
        }

        // Phase 8: Crisp warm-white interior architectural plaster liner on interior wall face!
        if (visiblePhase >= 8 && !isXray && !isThermal) {
          const intT = 0.016;
          const intSpan = Math.max(1, sm.span - wallT * 0.4);
          const intGeo = trackGeom(
            createWallWithOpeningsGeometry(intSpan, floorH - 0.04, intT, localOps),
          );
          const intCfgWall = getDefaultInteriorConfig(config);
          const defaultWallHex = INTERIOR_STYLES[intCfgWall.style].wallHex;
          const intMat = makeMat({
            color: config.interiorWallColorHex ?? defaultWallHex,
            roughness: 0.92,
            metalness: 0.0,
          });
          livePatchTargets.interiorWallMaterials.push(intMat);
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
            registerPhaseAnim(7, insMesh, 'rise');
            tagPickable(insMesh, 'facade', {
              targetId: sm.side,
              instanceKey: `facade-${sm.side}-f${f}`,
              facadeSide: sm.side,
              facadeSpan: sm.span,
              facadeFloor: f,
            });
          }

          // Render finish coat (1.8 cm visible architectural shell, or Benkovac cut-stone if enabled on this facade side!)
          const finT = 0.022;
          const finGeo = trackGeom(
            createWallWithOpeningsGeometry(outerSpan + 0.02, storyStep, finT, localOps),
          );
          const useStoneOnSide = Boolean(config.facadeStoneSides?.includes(sm.side));
          const finMesh = new THREE.Mesh(finGeo, useStoneOnSide ? matStoneFacade : matFacadeFinish);
          finMesh.position.set(
            sm.pos[0] + sm.normalOut[0] * (wallT / 2 + facadeInsT + finT / 2),
            0,
            sm.pos[2] + sm.normalOut[1] * (wallT / 2 + facadeInsT + finT / 2),
          );
          finMesh.rotation.y = sm.rotY;
          finMesh.castShadow = true;
          finMesh.receiveShadow = true;
          fGroup.add(finMesh);
          registerPhaseAnim(7, finMesh, 'rise');
          tagPickable(finMesh, 'facade', {
            targetId: sm.side,
            instanceKey: `facade-${sm.side}-f${f}`,
            facadeSide: sm.side,
            facadeSpan: sm.span,
            facadeFloor: f,
          });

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
            registerPhaseAnim(7, plMesh, 'rise');
            tagPickable(plMesh, 'facade', {
              targetId: sm.side,
              instanceKey: `facade-${sm.side}-f0`,
              facadeSide: sm.side,
              facadeSpan: sm.span,
              facadeFloor: 0,
            });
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
              trackMat,
              {
                useGlb: !isXray && !isThermal,
                preferAlu: winProfile.material.toUpperCase().includes('ALU'),
                activeClips,
                isNightLed,
                frameColorHex: winColor.hex,
                frameMap: matWindowFrame.map ?? undefined,
                frameBumpMap: matWindowFrame.bumpMap ?? undefined,
                frameRoughness: matWindowFrame.roughness,
                frameMetalness: matWindowFrame.metalness,
                glassTintHex: glazing.tintHex,
                shadingDropRatio: config.shadingDropRatio ?? 0.22,
                joineryMixers,
                companionDisposers: joineryDisposers,
                livePatchTargets,
              },
            );
            // Position opening in wall plane + attach ultra-fast 12-triangle pick hitbox (1,000x faster raycast than GLB!)
            const groupHolder = new THREE.Group();
            groupHolder.position.set(...sm.pos);
            groupHolder.rotation.y = sm.rotY;
            winAssembly.position.set(op.centerOffset, Math.max(0.02, op.sill), 0);
            groupHolder.add(winAssembly);

            const hitMat = trackMat(
              new THREE.MeshBasicMaterial({
                colorWrite: false,
                depthWrite: false,
              }),
            );
            const hitBox = new THREE.Mesh(
              trackGeom(
                new THREE.BoxGeometry(
                  op.width + 0.08,
                  op.height + 0.08,
                  Math.max(0.28, wallT + facadeInsT + 0.16),
                ),
              ),
              hitMat,
            );
            hitBox.position.set(
              op.centerOffset,
              Math.max(0.02, op.sill) + op.height / 2,
              wallT * 0.15,
            );
            groupHolder.add(hitBox);
            fGroup.add(groupHolder);
            registerPhaseAnim(6, groupHolder, 'drop');
            tagPickable(hitBox, 'window', {
              targetId: op.raw.id,
              instanceKey: `${op.raw.id}@f${f}`,
              highlightRoot: winAssembly,
            });
            livePatchTargets.dragTargets.openingDragEntries.push({
              openingId: op.raw.id,
              winAssembly,
              hitBox,
              side: sm.side,
              wallSpanM: sm.span,
              baseCenterOffset: op.centerOffset,
              rotY: sm.rotY,
            });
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
      registerPhaseAnim(4, slabMesh, 'drop');
      ceilBucket.push(slabMesh);
      tagPickable(slabMesh, 'slab');

      // CANTILEVERED BALCONY ON UPPER FLOORS (f >= 1) WITH GLASS OR ANTHRACITE ALU RAILING!
      if (config.hasBalcony && f >= 1) {
        const balSide = config.balconySide ?? 'south';
        const balDepth = config.balconyDepthM ?? 1.7;
        const balSpan =
          balSide === 'east' || balSide === 'west' ? L * 0.62 : W * 0.62;
        const balGroup = new THREE.Group();
        registerPhaseAnim(4, balGroup, 'drop');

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
          const railType = config.balconyRailing ?? 'glass';
          if (railType === 'glass') {
            const balGlassMat = isThermal
              ? makeMat({ thermalU: 0.4 })
              : trackMat(
                  new THREE.MeshStandardMaterial({
                    color: new THREE.Color('#8cb5cc'),
                    transparent: true,
                    opacity: isXray ? 0.12 : 0.36,
                    roughness: 0.06,
                    metalness: 0.18,
                    envMapIntensity: 1.85,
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
          } else if (railType === 'solid_wall') {
            // Solid plastered RC / masonry parapet wall with stone/metal coping cap
            const parapetMat = visiblePhase >= 7 ? matFacadeFinish : matConcrete;
            const copingMat = makeMat({ color: '#d8d2c6', roughness: 0.62 });
            const pThick = 0.18;

            const pFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan, railH, pThick)),
              parapetMat,
            );
            pFront.position.set(0, railH / 2, balDepth - pThick / 2);
            pFront.castShadow = true;
            pFront.receiveShadow = true;
            balGroup.add(pFront);

            const capFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan + 0.04, 0.045, pThick + 0.05)),
              copingMat,
            );
            capFront.position.set(0, railH + 0.02, balDepth - pThick / 2);
            capFront.castShadow = true;
            balGroup.add(capFront);

            for (const xSign of [-1, 1]) {
              const pSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(pThick, railH, balDepth - pThick)),
                parapetMat,
              );
              pSide.position.set(xSign * (balSpan / 2 - pThick / 2), railH / 2, (balDepth - pThick) / 2);
              pSide.castShadow = true;
              pSide.receiveShadow = true;
              balGroup.add(pSide);

              const capSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(pThick + 0.05, 0.045, balDepth)),
                copingMat,
              );
              capSide.position.set(xSign * (balSpan / 2 - pThick / 2), railH + 0.02, balDepth / 2);
              balGroup.add(capSide);
            }
          } else if (railType === 'steel_bars') {
            // Modern architectural black vertical steel picket balusters + top & bottom rails
            const steelMat = makeMat({ color: '#1e2126', metalness: 0.78, roughness: 0.3 });
            const railTopFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan, 0.042, 0.048)),
              steelMat,
            );
            railTopFront.position.set(0, railH, balDepth - 0.04);
            railTopFront.castShadow = true;
            balGroup.add(railTopFront);

            const railBotFront = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(balSpan, 0.032, 0.04)),
              steelMat,
            );
            railBotFront.position.set(0, 0.09, balDepth - 0.04);
            balGroup.add(railBotFront);

            const frontBarCount = Math.max(8, Math.floor(balSpan / 0.13));
            const barGeom = trackGeom(new THREE.BoxGeometry(0.018, railH - 0.1, 0.018));
            for (let b = 0; b <= frontBarCount; b++) {
              const bx = -balSpan / 2 + 0.04 + (b / frontBarCount) * (balSpan - 0.08);
              const bar = new THREE.Mesh(barGeom, steelMat);
              bar.position.set(bx, 0.09 + (railH - 0.1) / 2, balDepth - 0.04);
              bar.castShadow = true;
              balGroup.add(bar);
            }

            const sideBarCount = Math.max(4, Math.floor((balDepth - 0.1) / 0.13));
            for (const xSign of [-1, 1]) {
              const rTopSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.048, 0.042, balDepth)),
                steelMat,
              );
              rTopSide.position.set(xSign * (balSpan / 2 - 0.04), railH, balDepth / 2);
              balGroup.add(rTopSide);

              const rBotSide = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.04, 0.032, balDepth)),
                steelMat,
              );
              rBotSide.position.set(xSign * (balSpan / 2 - 0.04), 0.09, balDepth / 2);
              balGroup.add(rBotSide);

              for (let b = 1; b < sideBarCount; b++) {
                const bz = (b / sideBarCount) * (balDepth - 0.08);
                const sBar = new THREE.Mesh(barGeom, steelMat);
                sBar.position.set(xSign * (balSpan / 2 - 0.04), 0.09 + (railH - 0.1) / 2, bz);
                balGroup.add(sBar);
              }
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
        tagPickable(balGroup, 'railing', {
          targetId: `balcony-f${f}`,
          highlightRoot: balGroup,
        });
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

      // Interior architectural staircase (between floors — Floating Oak + Glass vs. Monolithic AB + Stone!)
      if (
        f < config.floors - 1 &&
        !config.multiUnit?.enabled &&
        config.buildingType !== 'steel_hall'
      ) {
        const interiorCfgStair = getDefaultInteriorConfig(config);
        const stairStyle = interiorCfgStair.staircaseStyle;
        const stairPalette = INTERIOR_STYLES[interiorCfgStair.style];

        const stairGroup = new THREE.Group();
        const stepsCount = 14;
        const stepRise = storyStep / stepsCount;
        const stairRunZ = Math.min(3.7, Math.max(2.6, L * 0.36));
        const stepRun = stairRunZ / stepsCount;
        const stairW = 1.06;
        const stairX = W * 0.25;
        const stairZStart = -L * 0.28;
        const diagLen = Math.hypot(stairRunZ, storyStep);
        const diagAng = Math.atan2(storyStep, stairRunZ);

        if (visiblePhase < 8 || isXray || isThermal || stairStyle === 'concrete_stone') {
          // Monolithic AB concrete staircase clad in stone/travertine (Phase 8) + subtle under-tread LED strips
          const matStoneClad =
            visiblePhase >= 8 && !isXray && !isThermal
              ? makeMat({
                  map: getLimestonePavingTexture(2.4, 2.4),
                  color:
                    interiorCfgStair.style === 'luxury_stone_walnut' ? '#d8d3c9' : '#f1eadc',
                  roughness: 0.56,
                })
              : matConcrete;
          const matStepLed =
            visiblePhase >= 8 && !isXray && !isThermal
              ? makeMat({
                  color: stairPalette.ledHex,
                  emissive: stairPalette.ledHex,
                  emissiveIntensity: isNightLed ? 1.6 : 0.45,
                  roughness: 0.3,
                })
              : null;

          for (let s = 0; s < stepsCount; s++) {
            const riserH = stepRise * (s + 1);
            const stMesh = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(stairW, riserH, stepRun + 0.01)),
              matStoneClad,
            );
            stMesh.position.set(stairX, riserH / 2, stairZStart + (s + 0.5) * stepRun);
            stMesh.castShadow = true;
            stMesh.receiveShadow = true;
            stairGroup.add(stMesh);

            if (matStepLed) {
              const ledStrip = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(stairW * 0.88, 0.014, 0.025)),
                matStepLed,
              );
              ledStrip.position.set(
                stairX,
                riserH - 0.02,
                stairZStart + s * stepRun - 0.008,
              );
              stairGroup.add(ledStrip);
            }
          }

          // Solid architectural plaster/stone balustrade parapet + wood cap on inner side
          if (visiblePhase >= 8 && !isXray && !isThermal) {
            const parapetMat = makeMat({
              color: config.interiorWallColorHex ?? stairPalette.wallHex,
              roughness: 0.9,
            });
            livePatchTargets.interiorWallMaterials.push(parapetMat);
            const parapet = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.1, 0.94, diagLen)),
              parapetMat,
            );
            parapet.position.set(
              stairX - stairW / 2 - 0.05,
              storyStep / 2 + 0.44,
              stairZStart + stairRunZ / 2,
            );
            parapet.rotation.x = -diagAng;
            parapet.castShadow = true;
            stairGroup.add(parapet);

            const capMat = makeMat({ color: stairPalette.woodPrimaryHex, roughness: 0.6 });
            const cap = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.12, 0.04, diagLen + 0.08)),
              capMat,
            );
            cap.position.set(
              stairX - stairW / 2 - 0.05,
              storyStep / 2 + 0.92,
              stairZStart + stairRunZ / 2,
            );
            cap.rotation.x = -diagAng;
            stairGroup.add(cap);
          }
        } else {
          // Floating designer timber treads (Oak / Ash / Walnut) on twin steel stringers + 16mm tempered glass balustrade
          const matTreadWood = makeMat({
            map: getWoodJoineryTexture(stairPalette.woodPrimaryHex, stairPalette.woodSecondaryHex),
            color: '#ffffff',
            roughness: 0.54,
          });
          const matStringer = makeMat({
            color: stairPalette.metalHex,
            roughness: 0.36,
            metalness: 0.72,
          });
          const matStairGlass = trackMat(
            new THREE.MeshPhysicalMaterial({
              color: '#c4e0ee',
              transparent: true,
              opacity: 0.32,
              roughness: 0.08,
              metalness: 0.05,
              side: THREE.DoubleSide,
              clippingPlanes: activeClips,
            }),
          );

          for (const sx of [-stairW * 0.35, stairW * 0.35]) {
            const stringer = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(0.075, 0.16, diagLen)),
              matStringer,
            );
            stringer.position.set(
              stairX + sx,
              storyStep / 2 - 0.08,
              stairZStart + stairRunZ / 2,
            );
            stringer.rotation.x = -diagAng;
            stringer.castShadow = true;
            stairGroup.add(stringer);
          }

          for (let st = 1; st <= stepsCount; st++) {
            const tread = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(stairW, 0.06, stepRun + 0.055)),
              matTreadWood,
            );
            tread.position.set(
              stairX,
              st * stepRise - 0.03,
              stairZStart + (st - 0.5) * stepRun,
            );
            tread.castShadow = true;
            tread.receiveShadow = true;
            stairGroup.add(tread);
          }

          const railGlass = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.025, 0.96, diagLen)),
            matStairGlass,
          );
          railGlass.position.set(
            stairX - stairW / 2 - 0.02,
            storyStep / 2 + 0.48,
            stairZStart + stairRunZ / 2,
          );
          railGlass.rotation.x = -diagAng;
          stairGroup.add(railGlass);

          const handrail = new THREE.Mesh(
            trackGeom(new THREE.BoxGeometry(0.05, 0.045, diagLen + 0.1)),
            matStringer,
          );
          handrail.position.set(
            stairX - stairW / 2 - 0.02,
            storyStep / 2 + 0.97,
            stairZStart + stairRunZ / 2,
          );
          handrail.rotation.x = -diagAng;
          stairGroup.add(handrail);
        }

        fGroup.add(stairGroup);
        tagPickable(stairGroup, 'staircase', {
          targetId: 'staircase',
          instanceKey: `staircase-f${f}`,
          highlightRoot: stairGroup,
        });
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
        // Only spawn dynamic interior PointLights during dusk/night (0 shader overhead during bright daylight!)
        const needInteriorLights =
          isNightLed || inspection.sunHour >= 17.2 || inspection.sunHour <= 7.2;
        for (const lx of [-W * 0.24, W * 0.24]) {
          const fixture = new THREE.Mesh(
            trackGeom(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 10)),
            lampShadeMat,
          );
          fixture.position.set(lx, floorH - 0.04, 0.2);
          fGroup.add(fixture);
          ceilBucket.push(fixture);

          if (needInteriorLights) {
            const pLight = new THREE.PointLight('#ffdda8', 0, 14, 1.7);
            pLight.position.set(lx, floorH - 0.35, 0.2);
            fGroup.add(pLight);
            interiorLights.push(pLight);
          }
        }

        // Per-Room Interior Style Materials, Architectural Lighting, Kitchens, Bathrooms & Designer Furniture
        const interiorCfg = getDefaultInteriorConfig(config);
        const allDisplayRooms =
          config.buildingType === 'steel_hall' ? [] : getDisplayInteriorRooms(config);

        const floorRooms = allDisplayRooms.filter((rm) => {
          const rf = rm.floor ?? 'all';
          if (rf === 'ground') return f === 0;
          if (rf === 'upper') return f > 0;
          return true;
        });

        const styleMatsCache = new Map<
          InteriorStyleId,
          {
            wood: THREE.Material;
            woodDark: THREE.Material;
            fabric: THREE.Material;
            accent: THREE.Material;
            rug: THREE.Material;
            cabinet: THREE.Material;
            worktop: THREE.Material;
            metal: THREE.Material;
            bathTile: THREE.Material;
            led: THREE.Material;
          }
        >();

        const getStyleMats = (styleId: InteriorStyleId) => {
          const cached = styleMatsCache.get(styleId);
          if (cached) return cached;
          const pal = INTERIOR_STYLES[styleId];
          const bundle = {
            wood: makeMat({ color: pal.woodPrimaryHex, roughness: 0.64 }),
            woodDark: makeMat({ color: pal.woodSecondaryHex, roughness: 0.6 }),
            fabric: makeMat({ color: pal.fabricHex, roughness: 0.92 }),
            accent: makeMat({ color: pal.accentHex, roughness: 0.85 }),
            rug: makeMat({ color: pal.rugHex, roughness: 0.98 }),
            cabinet: makeMat({ color: pal.cabinetHex, roughness: 0.48, metalness: 0.08 }),
            worktop: makeMat({ color: pal.worktopHex, roughness: 0.26, metalness: 0.06 }),
            metal: makeMat({ color: pal.metalHex, roughness: 0.34, metalness: 0.72 }),
            bathTile: makeMat({ color: pal.bathTileHex, roughness: 0.45 }),
            led: makeMat({
              color: pal.ledHex,
              emissive: pal.ledHex,
              emissiveIntensity: isNightLed ? 1.85 : 0.42,
              roughness: 0.3,
            }),
          };
          styleMatsCache.set(styleId, bundle);
          return bundle;
        };

        const matCeramic = makeMat({ color: '#f8fafc', roughness: 0.18, metalness: 0.06 });
        const matLinenWhite = makeMat({ color: '#f7f5f0', roughness: 0.92 });
        const matTvScreen = makeMat({ color: '#111419', roughness: 0.12, metalness: 0.38 });
        const matShowerGlass = trackMat(
          new THREE.MeshPhysicalMaterial({
            color: '#c9e4f2',
            transparent: true,
            opacity: 0.28,
            roughness: 0.06,
            metalness: 0.05,
            side: THREE.DoubleSide,
            clippingPlanes: activeClips,
          }),
        );
        const matMirror = makeMat({ color: '#dbe7ef', roughness: 0.08, metalness: 0.88 });

        // Clickable 3D Per-Room Floor Finish Zones + Ceiling Architectural Lighting per room!
        if (floorRooms.length > 0) {
          const matRoomOak = makeMat({
            map: getWoodJoineryTexture('#b88e5c', '#6e4722'),
            color: '#ffffff',
            roughness: 0.58,
          });
          const matRoomTravertine = makeMat({
            map: getLimestonePavingTexture(2.6, 2.6),
            color: '#f2eadb',
            roughness: 0.62,
          });
          const matRoomMicrocement = makeMat({
            color: '#b9b6ae',
            roughness: 0.44,
            metalness: 0.04,
          });
          const matRoomCeramic = makeMat({
            color: '#dfe6ec',
            roughness: 0.28,
            metalness: 0.06,
          });

          const innerW = Math.max(2.0, W - wallT * 2.2);
          const innerL = Math.max(2.0, L - wallT * 2.2);

          for (const rm of floorRooms) {
            const finish = getEffectiveRoomFloorFinish(rm, interiorCfg);
            const rmStyle = getEffectiveRoomStyle(rm, interiorCfg);
            const rmLighting = getEffectiveRoomLighting(rm, interiorCfg);
            const sm = getStyleMats(rmStyle);

            const rmMat =
              finish === 'travertine'
                ? matRoomTravertine
                : finish === 'microcement'
                  ? matRoomMicrocement
                  : finish === 'ceramic_tile'
                    ? matRoomCeramic
                    : matRoomOak;

            const padW = Math.max(1.6, Math.min(innerW * 0.92, (rm.wRatio ?? 0.36) * innerW));
            const padL = Math.max(1.6, Math.min(innerL * 0.92, (rm.hRatio ?? 0.36) * innerL));
            const maxCX = Math.max(0, (innerW - padW) / 2);
            const maxCZ = Math.max(0, (innerL - padL) / 2);
            const cx = Math.max(-maxCX, Math.min(maxCX, (rm.x - 0.5) * innerW));
            const cz = Math.max(-maxCZ, Math.min(maxCZ, (rm.y - 0.5) * innerL));

            const roomPad = new THREE.Mesh(
              trackGeom(new THREE.BoxGeometry(padW, 0.014, padL)),
              rmMat,
            );
            roomPad.position.set(cx, 0.068, cz);
            roomPad.receiveShadow = true;
            fGroup.add(roomPad);
            tagPickable(roomPad, 'room', {
              targetId: rm.id,
              instanceKey: `room-${rm.id}@f${f}`,
              highlightRoot: roomPad,
            });

            // Per-room architectural ceiling lighting (hidden automatically in Dollhouse cut via ceilBucket!)
            if (rmLighting === 'cove_linear') {
              const cw = Math.max(1.0, padW * 0.68);
              const cl = Math.max(1.0, padL * 0.68);
              const stripT = 0.035;
              const yCeil = floorH - 0.05;
              const bars: [number, number, number, number][] = [
                [cx, cz - cl / 2, cw, stripT],
                [cx, cz + cl / 2, cw, stripT],
                [cx - cw / 2, cz, stripT, cl],
                [cx + cw / 2, cz, stripT, cl],
              ];
              for (const [bx, bz, bw, bl] of bars) {
                const strip = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(bw, 0.022, bl)),
                  sm.led,
                );
                strip.position.set(bx, yCeil, bz);
                fGroup.add(strip);
                ceilBucket.push(strip);
              }
            } else if (rmLighting === 'designer_pendant') {
              const dropH = 0.58;
              const rod = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.012, 0.012, dropH, 8)),
                sm.metal,
              );
              rod.position.set(cx, floorH - 0.03 - dropH / 2, cz);
              fGroup.add(rod);
              ceilBucket.push(rod);

              const ring = new THREE.Mesh(
                trackGeom(new THREE.TorusGeometry(0.32, 0.025, 8, 20)),
                sm.metal,
              );
              ring.rotation.x = Math.PI / 2;
              ring.position.set(cx, floorH - 0.03 - dropH, cz);
              fGroup.add(ring);
              ceilBucket.push(ring);

              const glowCore = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.28, 0.28, 0.022, 16)),
                sm.led,
              );
              glowCore.position.set(cx, floorH - 0.04 - dropH, cz);
              fGroup.add(glowCore);
              ceilBucket.push(glowCore);
            } else {
              // Recessed architectural downlight spots (4-point grid)
              const ox = Math.min(0.95, padW * 0.26);
              const oz = Math.min(0.95, padL * 0.26);
              for (const sx of [-ox, ox]) {
                for (const sz of [-oz, oz]) {
                  const spot = new THREE.Mesh(
                    trackGeom(new THREE.CylinderGeometry(0.065, 0.065, 0.018, 10)),
                    sm.led,
                  );
                  spot.position.set(cx + sx, floorH - 0.028, cz + sz);
                  fGroup.add(spot);
                  ceilBucket.push(spot);
                }
              }
            }
          }
        }

        const showFurn = inspection.showFurniture !== false;
        if (showFurn && floorRooms.length > 0) {
          const innerHalfW = Math.max(1.2, W / 2 - wallT - 1.05);
          const innerHalfL = Math.max(1.2, L / 2 - wallT - 1.05);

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
            const rmStyle = getEffectiveRoomStyle(rm, interiorCfg);
            const sm = getStyleMats(rmStyle);
            const rmFurn = new THREE.Group();

            if (kind === 'living') {
              const aoLiving = createContactShadowDecal(3.15, 2.35, 0.36, 'rect', trackGeom, trackMat, activeClips);
              aoLiving.position.set(rx, 0.078, rz);
              rmFurn.add(aoLiving);

              const rug = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.85, 0.016, 2.1)), sm.rug);
              rug.position.set(rx, 0.084, rz);
              rug.receiveShadow = true;
              rmFurn.add(rug);

              // Designer L-sofa + armrests + chaise + style accent cushions + standing architectural floor lamp
              const sofaBase = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.35, 0.4, 0.9)),
                sm.fabric,
              );
              sofaBase.position.set(rx, 0.28, rz - 0.58);
              sofaBase.castShadow = true;
              sofaBase.receiveShadow = true;
              rmFurn.add(sofaBase);

              const sofaBack = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.35, 0.44, 0.2)),
                sm.fabric,
              );
              sofaBack.position.set(rx, 0.6, rz - 0.94);
              sofaBack.castShadow = true;
              rmFurn.add(sofaBack);

              for (const ax of [-1.14, 1.14]) {
                const arm = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.16, 0.54, 0.9)),
                  sm.fabric,
                );
                arm.position.set(rx + ax, 0.36, rz - 0.58);
                arm.castShadow = true;
                rmFurn.add(arm);
              }

              const sofaChaise = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.86, 0.4, 1.02)),
                sm.fabric,
              );
              sofaChaise.position.set(rx - 0.74, 0.28, rz + 0.26);
              sofaChaise.castShadow = true;
              rmFurn.add(sofaChaise);

              for (const cx of [-0.62, 0.52]) {
                const cushion = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.4, 0.3, 0.13)),
                  sm.accent,
                );
                cushion.position.set(rx + cx, 0.58, rz - 0.74);
                cushion.rotation.x = -0.22;
                rmFurn.add(cushion);
              }

              // Warm architectural standing floor lamp next to sofa
              const lampStem = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.016, 0.02, 1.56, 8)),
                sm.metal,
              );
              lampStem.position.set(rx + 1.46, 0.86, rz - 0.78);
              rmFurn.add(lampStem);
              const lampShade = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.15, 0.22, 0.28, 14)),
                sm.led,
              );
              lampShade.position.set(rx + 1.46, 1.66, rz - 0.78);
              rmFurn.add(lampShade);

              // Architectural coffee table (wood/stone top + metal legs + contact AO)
              const coffeeTop = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.56, 0.54, 0.05, 20)),
                rmStyle === 'luxury_stone_walnut' ? sm.worktop : sm.wood,
              );
              coffeeTop.position.set(rx + 0.25, 0.41, rz + 0.3);
              coffeeTop.castShadow = true;
              rmFurn.add(coffeeTop);

              const coffeeBase = new THREE.Mesh(
                trackGeom(new THREE.CylinderGeometry(0.28, 0.34, 0.32, 16)),
                sm.metal,
              );
              coffeeBase.position.set(rx + 0.25, 0.23, rz + 0.3);
              rmFurn.add(coffeeBase);

              // TV Credenza + Wall OLED Screen facing sofa
              const credenza = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.85, 0.44, 0.42)),
                sm.woodDark,
              );
              credenza.position.set(rx, 0.3, rz + 1.15);
              credenza.castShadow = true;
              rmFurn.add(credenza);

              const tvPanel = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.42, 0.8, 0.05)),
                matTvScreen,
              );
              tvPanel.position.set(rx, 1.12, rz + 1.24);
              rmFurn.add(tvPanel);

              if (inspection.showScaleFigures && f === 0) {
                const indoorFig = buildArchitecturalScaleFigure({
                  heightM: 1.72,
                  trackGeom,
                  trackMat,
                  activeClips,
                });
                indoorFig.position.set(rx + 0.95, 0.08, rz + 0.48);
                indoorFig.rotation.y = -2.2;
                rmFurn.add(indoorFig);
              }
            } else if (kind === 'kitchen') {
              if (interiorCfg.kitchenLayout === 'l_shape') {
                // Corner L-Shape Kitchen + tall appliance tower + bistro prep counter
                const legA = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.6, 0.88, 0.64)),
                  sm.cabinet,
                );
                legA.position.set(rx, 0.52, rz - 0.78);
                legA.castShadow = true;
                legA.receiveShadow = true;
                rmFurn.add(legA);

                const topA = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.64, 0.055, 0.68)),
                  sm.worktop,
                );
                topA.position.set(rx, 0.98, rz - 0.78);
                rmFurn.add(topA);

                const legB = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.64, 0.88, 1.85)),
                  sm.cabinet,
                );
                legB.position.set(rx - 0.98, 0.52, rz + 0.42);
                legB.castShadow = true;
                rmFurn.add(legB);

                const topB = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.68, 0.055, 1.88)),
                  sm.worktop,
                );
                topB.position.set(rx - 0.98, 0.98, rz + 0.42);
                rmFurn.add(topB);

                // Tall integrated oven/fridge column at right end
                const tower = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.68, 2.22, 0.65)),
                  sm.woodDark,
                );
                tower.position.set(rx + 1.0, 1.19, rz - 0.78);
                tower.castShadow = true;
                rmFurn.add(tower);

                // Upper wall cabinets along back leg
                const upper = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(1.9, 0.68, 0.36)),
                  sm.wood,
                );
                upper.position.set(rx - 0.32, 1.92, rz - 0.92);
                rmFurn.add(upper);

                // Compact breakfast peninsula / round bistro table
                const bistro = new THREE.Mesh(
                  trackGeom(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 16)),
                  sm.wood,
                );
                bistro.position.set(rx + 0.55, 0.82, rz + 0.45);
                rmFurn.add(bistro);
                const bistroLeg = new THREE.Mesh(
                  trackGeom(new THREE.CylinderGeometry(0.05, 0.22, 0.74, 10)),
                  sm.metal,
                );
                bistroLeg.position.set(rx + 0.55, 0.44, rz + 0.45);
                rmFurn.add(bistroLeg);
              } else {
                // Sculptural Kitchen Island + Back Wall Run + 3 Bar Stools
                const backCab = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.7, 0.88, 0.64)),
                  sm.cabinet,
                );
                backCab.position.set(rx, 0.52, rz - 0.92);
                backCab.castShadow = true;
                rmFurn.add(backCab);

                const backTop = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.74, 0.05, 0.68)),
                  sm.worktop,
                );
                backTop.position.set(rx, 0.98, rz - 0.92);
                rmFurn.add(backTop);

                const upperCab = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.7, 0.68, 0.36)),
                  sm.wood,
                );
                upperCab.position.set(rx, 1.92, rz - 1.04);
                rmFurn.add(upperCab);

                // Central Island + Soft Contact AO + Induction Hob + Curved Gooseneck Sink Faucet
                const aoIsland = createContactShadowDecal(2.65, 1.32, 0.38, 'rect', trackGeom, trackMat, activeClips);
                aoIsland.position.set(rx, 0.078, rz + 0.38);
                rmFurn.add(aoIsland);

                const island = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.25, 0.88, 0.88)),
                  sm.woodDark,
                );
                island.position.set(rx, 0.52, rz + 0.38);
                island.castShadow = true;
                island.receiveShadow = true;
                rmFurn.add(island);

                const worktop = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(2.34, 0.06, 0.98)),
                  sm.worktop,
                );
                worktop.position.set(rx, 0.99, rz + 0.38);
                rmFurn.add(worktop);

                // Induction cooktop glass plate
                const hob = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.76, 0.015, 0.52)),
                  matTvScreen,
                );
                hob.position.set(rx - 0.52, 1.03, rz + 0.38);
                rmFurn.add(hob);

                // Inset sink basin + curved gooseneck faucet on island
                const sinkRig = buildKitchenSinkAndFaucet({
                  matMetal: sm.metal,
                  matDark: matTvScreen,
                  trackGeom,
                });
                sinkRig.position.set(rx + 0.52, 1.02, rz + 0.38);
                rmFurn.add(sinkRig);

                // 3 Sculpted Bar Stools with curved backrests facing island
                for (let s = -1; s <= 1; s++) {
                  const sx = rx + s * 0.68;
                  const sLeg = new THREE.Mesh(
                    trackGeom(new THREE.CylinderGeometry(0.028, 0.14, 0.64, 8)),
                    sm.metal,
                  );
                  sLeg.position.set(sx, 0.39, rz + 1.04);
                  rmFurn.add(sLeg);
                  const sSeat = new THREE.Mesh(
                    trackGeom(new THREE.CylinderGeometry(0.18, 0.17, 0.06, 14)),
                    sm.wood,
                  );
                  sSeat.position.set(sx, 0.72, rz + 1.04);
                  rmFurn.add(sSeat);
                  const sBack = new THREE.Mesh(
                    trackGeom(new THREE.BoxGeometry(0.32, 0.22, 0.045)),
                    sm.fabric,
                  );
                  sBack.position.set(sx, 0.86, rz + 1.19);
                  rmFurn.add(sBack);
                }
              }
            } else if (kind === 'dining') {
              const tableTop = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.9, 0.065, 0.95)),
                sm.wood,
              );
              tableTop.position.set(rx, 0.82, rz);
              tableTop.castShadow = true;
              tableTop.receiveShadow = true;
              rmFurn.add(tableTop);

              for (const [lx, lz] of [
                [-0.82, -0.36],
                [0.82, -0.36],
                [-0.82, 0.36],
                [0.82, 0.36],
              ]) {
                const leg = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.06, 0.74, 0.06)),
                  sm.metal,
                );
                leg.position.set(rx + lx, 0.44, rz + lz);
                rmFurn.add(leg);
              }

              // 6 Dining chairs
              for (const side of [-1, 1]) {
                for (let ci = -1; ci <= 1; ci++) {
                  const chX = rx + ci * 0.58;
                  const chZ = rz + side * 0.72;
                  const seat = new THREE.Mesh(
                    trackGeom(new THREE.BoxGeometry(0.42, 0.06, 0.42)),
                    sm.fabric,
                  );
                  seat.position.set(chX, 0.52, chZ);
                  rmFurn.add(seat);
                  const back = new THREE.Mesh(
                    trackGeom(new THREE.BoxGeometry(0.42, 0.38, 0.055)),
                    sm.wood,
                  );
                  back.position.set(chX, 0.72, chZ + side * 0.18);
                  rmFurn.add(back);
                }
              }
            } else if (kind === 'bedroom') {
              const aoBed = createContactShadowDecal(2.55, 2.55, 0.38, 'rect', trackGeom, trackMat, activeClips);
              aoBed.position.set(rx, 0.078, rz);
              rmFurn.add(aoBed);

              const bedFrame = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.88, 0.32, 2.08)),
                sm.woodDark,
              );
              bedFrame.position.set(rx, 0.24, rz);
              bedFrame.castShadow = true;
              bedFrame.receiveShadow = true;
              rmFurn.add(bedFrame);

              const mattress = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.78, 0.22, 1.98)),
                matLinenWhite,
              );
              mattress.position.set(rx, 0.49, rz);
              rmFurn.add(mattress);

              // Folded designer bed throw blanket across foot of bed
              const throwBlanket = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.82, 0.06, 0.68)),
                sm.accent,
              );
              throwBlanket.position.set(rx, 0.6, rz + 0.56);
              rmFurn.add(throwBlanket);

              const headboard = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.04, 1.02, 0.12)),
                sm.fabric,
              );
              headboard.position.set(rx, 0.58, rz - 1.0);
              headboard.castShadow = true;
              rmFurn.add(headboard);

              for (const px of [-0.44, 0.44]) {
                const pillow = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.58, 0.12, 0.36)),
                  sm.accent,
                );
                pillow.position.set(rx + px, 0.65, rz - 0.7);
                rmFurn.add(pillow);
              }

              for (const sx of [-1.2, 1.2]) {
                const night = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(0.44, 0.46, 0.4)),
                  sm.wood,
                );
                night.position.set(rx + sx, 0.3, rz - 0.78);
                night.castShadow = true;
                rmFurn.add(night);

                // Warm bedside designer globe lamp
                const bLamp = new THREE.Mesh(
                  trackGeom(new THREE.SphereGeometry(0.095, 12, 10)),
                  sm.led,
                );
                bLamp.position.set(rx + sx, 0.63, rz - 0.78);
                rmFurn.add(bLamp);
              }

              // Floor-to-ceiling wardrobe along opposite side
              const ward = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.65, Math.min(2.35, floorH - 0.2), 0.56)),
                sm.cabinet,
              );
              ward.position.set(rx, Math.min(2.35, floorH - 0.2) / 2 + 0.08, rz + 1.48);
              ward.castShadow = true;
              rmFurn.add(ward);
            } else if (kind === 'bathroom') {
              const tileMat = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(2.25, 0.015, 2.0)),
                sm.bathTile,
              );
              tileMat.position.set(rx, 0.082, rz);
              tileMat.receiveShadow = true;
              rmFurn.add(tileMat);

              if (interiorCfg.bathroomStyle === 'walkin_spa') {
                // Walk-in glass SPA shower tray + tempered glass screen + black/brass frame + rain shower
                const tray = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(1.38, 0.045, 0.88)),
                  matCeramic,
                );
                tray.position.set(rx - 0.32, 0.105, rz - 0.5);
                rmFurn.add(tray);

                const screen = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(1.18, 2.08, 0.024)),
                  matShowerGlass,
                );
                screen.position.set(rx - 0.42, 1.15, rz - 0.06);
                rmFurn.add(screen);

                const frameTop = new THREE.Mesh(
                  trackGeom(new THREE.BoxGeometry(1.22, 0.035, 0.04)),
                  sm.metal,
                );
                frameTop.position.set(rx - 0.42, 2.2, rz - 0.06);
                rmFurn.add(frameTop);

                const rainHead = new THREE.Mesh(
                  trackGeom(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 14)),
                  sm.metal,
                );
                rainHead.position.set(rx - 0.42, 2.15, rz - 0.5);
                rmFurn.add(rainHead);
              } else {
                // Sculptural Hollow Oval Freestanding Designer SPA Bathtub + curved floor swan-neck mixer!
                const tubSculpt = buildSculpturalFreestandingTub({
                  matCeramic,
                  matMetal: sm.metal,
                  trackGeom,
                  trackMat,
                  activeClips,
                });
                tubSculpt.position.set(rx - 0.1, 0.08, rz - 0.5);
                rmFurn.add(tubSculpt);
              }

              // Vanity cabinet + countertop basin + backlit LED mirror + WC
              const vanity = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.08, 0.76, 0.46)),
                sm.wood,
              );
              vanity.position.set(rx - 0.35, 0.48, rz + 0.62);
              vanity.castShadow = true;
              rmFurn.add(vanity);

              const basin = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.58, 0.13, 0.38)),
                matCeramic,
              );
              basin.position.set(rx - 0.35, 0.92, rz + 0.62);
              rmFurn.add(basin);

              const mirror = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.95, 0.78, 0.03)),
                matMirror,
              );
              mirror.position.set(rx - 0.35, 1.54, rz + 0.84);
              rmFurn.add(mirror);

              const mirrorHalo = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.02, 0.84, 0.015)),
                sm.led,
              );
              mirrorHalo.position.set(rx - 0.35, 1.54, rz + 0.86);
              rmFurn.add(mirrorHalo);

              const wc = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.38, 0.42, 0.56)),
                matCeramic,
              );
              wc.position.set(rx + 0.68, 0.3, rz + 0.56);
              wc.castShadow = true;
              rmFurn.add(wc);
            } else if (kind === 'office') {
              const desk = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.5, 0.06, 0.7)),
                sm.wood,
              );
              desk.position.set(rx, 0.8, rz);
              desk.castShadow = true;
              rmFurn.add(desk);
              const chair = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(0.5, 0.46, 0.48)),
                sm.fabric,
              );
              chair.position.set(rx, 0.32, rz + 0.54);
              chair.castShadow = true;
              rmFurn.add(chair);
            } else {
              const cab = new THREE.Mesh(
                trackGeom(new THREE.BoxGeometry(1.28, 2.05, 0.56)),
                sm.wood,
              );
              cab.position.set(rx, 1.1, rz);
              cab.castShadow = true;
              rmFurn.add(cab);
            }

            fGroup.add(rmFurn);
            tagPickable(rmFurn, 'room', {
              targetId: rm.id,
              instanceKey: `room-furn-${rm.id}@f${f}`,
              highlightRoot: rmFurn,
            });
          }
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

}

export function buildGarageWingAndChimney(ctx: SceneBuildContext): void {
  const {
    config,
    visiblePhase,
    inspection,
    buildingRig,
    staticDisposableTextures,
    isXray,
    isThermal,
    W,
    L,
    slabT,
    floorH,
    storyStep,
    basementH,
    facadeInsT,
    eaveY,
    roofRidgeRise,
    lwW,
    lwL,
    lwSide,
    matConcrete,
    matMasonry,
    matFacadeFinish,
    matPlinth,
    matStoneFacade,
    matWindowFrame,
    matGlass,
    trackGeom,
    trackMat,
    makeMat,
    tagPickable,
    registerPhaseAnim,
  } = ctx;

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
    const gCenterZ = -L / 2 + gL / 2 + (config.garageOffsetZ ?? 0); // Flush with North street side + user 3D drag offset!

    const garageGroup = new THREE.Group();
    garageGroup.position.set(gCenterX, 0, gCenterZ);
    ctx.livePatchTargets.dragTargets.garageGroup = garageGroup;
    ctx.livePatchTargets.dragTargets.garageBaseZ = -L / 2 + gL / 2;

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
    tagPickable(garageGroup, 'garage', {
      targetId: 'garage',
      highlightRoot: garageGroup,
    });
  }

  // =========================================================================
  // L-SHAPE ARCHITECTURAL WING (Courtyard Pavilion projecting South)
  // =========================================================================
  
  
  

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
    registerPhaseAnim(7, stoneGroup, 'rise');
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
    const chimCladding = config.chimneyCladding ?? 'anthracite';
    const chimMat =
      chimCladding === 'stone'
        ? matStoneFacade
        : chimCladding === 'plaster'
          ? matFacadeFinish
          : makeMat({ color: '#383d45', roughness: 0.78, metalness: 0.12 });
    const steelCapMat = makeMat({ color: '#b5bcc4', metalness: 0.85, roughness: 0.22 });

    const chimneyGroup = new THREE.Group();
    registerPhaseAnim(5, chimneyGroup, 'drop');

    // Exterior visible chimney shaft rising cleanly through roof
    const shaftStart = Math.max(0.1, eaveY - 0.5);
    const shaftH = chimTopY - shaftStart;
    const shaft = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(0.48, shaftH, 0.48)),
      chimMat,
    );
    shaft.position.set(chimX, shaftStart + shaftH / 2, chimZ);
    shaft.castShadow = true;
    chimneyGroup.add(shaft);

    // Stainless steel flue & rain cap
    const flue = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.13, 0.13, 0.35, 14)),
      steelCapMat,
    );
    flue.position.set(chimX, chimTopY + 0.16, chimZ);
    chimneyGroup.add(flue);

    const rainHood = new THREE.Mesh(
      trackGeom(new THREE.ConeGeometry(0.26, 0.14, 14)),
      steelCapMat,
    );
    rainHood.position.set(chimX, chimTopY + 0.4, chimZ);
    chimneyGroup.add(rainHood);

    buildingRig.add(chimneyGroup);
    tagPickable(chimneyGroup, 'chimney', {
      targetId: 'chimney',
      highlightRoot: chimneyGroup,
    });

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
  trackMat: <T extends THREE.Material>(m: T) => T,
  glbOpts?: {
    useGlb: boolean;
    preferAlu: boolean;
    activeClips: THREE.Plane[];
    isNightLed: boolean;
    frameColorHex: string;
    frameMap?: THREE.Texture;
    frameBumpMap?: THREE.Texture;
    frameRoughness: number;
    frameMetalness: number;
    glassTintHex: string;
    shadingDropRatio?: number;
    joineryMixers: THREE.AnimationMixer[];
    companionDisposers: (() => void)[];
    livePatchTargets?: SceneBuildContext['livePatchTargets'];
  },
): THREE.Group {
  const g = new THREE.Group();
  const fThick = 0.085;
  const fDepth = Math.max(0.11, wallT * 0.45);
  const zPos = wallT * 0.15;
  const shadingDrop = Math.min(1, Math.max(0, glbOpts?.shadingDropRatio ?? 0.22));

  // Helper to mount interactive external shading (0.1 ms live-patchable ALU roller shutters & Raffstore louvres!)
  const addExternalShading = () => {
    if (shading === 'none') return;
    const boxZ = wallT / 2 + facadeInsT + 0.03;
    const box = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(width + 0.04, 0.18, 0.14)),
      frameMat,
    );
    box.position.set(0, height - 0.06, boxZ);
    g.add(box);

    const maxDropH = Math.max(0.18, height - 0.18);
    const topY = height - 0.15;

    if (shading === 'raffstore') {
      const slatStep = 0.085;
      const maxSlats = Math.max(2, Math.min(28, Math.floor(maxDropH / slatStep)));
      const visibleCount = shadingDrop <= 0.02 ? 0 : Math.max(1, Math.round(maxSlats * shadingDrop));
      const slatGeom = trackGeom(new THREE.BoxGeometry(width - 0.06, 0.022, 0.07));
      const slatsGroup = new THREE.Group();
      for (let i = 0; i < maxSlats; i++) {
        const slat = new THREE.Mesh(slatGeom, frameMat);
        slat.position.set(0, height - 0.18 - i * slatStep, boxZ + 0.02);
        slat.rotation.x = 0.35 + shadingDrop * 0.45;
        slat.castShadow = true;
        slat.visible = i < visibleCount;
        slatsGroup.add(slat);
      }
      g.add(slatsGroup);
      glbOpts?.livePatchTargets?.shadingTargets.push({
        kind: 'raffstore',
        group: slatsGroup,
        maxDropH,
        topY,
      });
    } else if (shading === 'alu_shutters') {
      // Single scale-from-top curtain group -> updates smoothly in 0.01 ms with zero geometry rebuild!
      const curtainGroup = new THREE.Group();
      curtainGroup.position.set(0, topY, boxZ + 0.015);
      const curtain = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(width - 0.05, maxDropH, 0.032)),
        frameMat,
      );
      curtain.position.set(0, -maxDropH / 2, 0);
      curtain.castShadow = true;
      curtainGroup.add(curtain);

      const ribCount = Math.max(3, Math.min(14, Math.floor(maxDropH / 0.14)));
      const ribGeom = trackGeom(new THREE.BoxGeometry(width - 0.04, 0.012, 0.042));
      for (let r = 1; r <= ribCount; r++) {
        const rib = new THREE.Mesh(ribGeom, frameMat);
        rib.position.set(0, -(r / ribCount) * maxDropH, 0.003);
        curtainGroup.add(rib);
      }
      curtainGroup.scale.y = Math.max(0.001, shadingDrop);
      curtainGroup.visible = shadingDrop > 0.02;
      g.add(curtainGroup);
      glbOpts?.livePatchTargets?.shadingTargets.push({
        kind: 'alu_shutters',
        group: curtainGroup,
        maxDropH,
        topY,
      });
    }
  };

  // Try mounting real Blender-exported animated GLB joinery (Feal TERMO 85 / PVC Deceuninck 76)
  // For panoramic lift-and-slide glass walls ('sliding_wall'), render crisp multi-panel sliding tracks below!
  let usedBlenderGlb = false;
  if (glbOpts?.useGlb && opening.kind !== 'entrance_door' && opening.kind !== 'sliding_wall') {
    const isDoorSized =
      opening.kind === 'balcony_door' ||
      (opening.sillHeightM <= 0.12 && height >= 1.85);
    const kind: JoineryGlbKind = glbOpts.preferAlu || isDoorSized ? 'alu' : 'pvc';
    const inst = instantiateJoineryGlb(kind, width, height, zPos, {
      clippingPlanes: glbOpts.activeClips,
      isNightLed: glbOpts.isNightLed,
      frameColorHex: glbOpts.frameColorHex,
      frameMap: glbOpts.frameMap,
      frameBumpMap: glbOpts.frameBumpMap,
      frameRoughness: glbOpts.frameRoughness,
      frameMetalness: glbOpts.frameMetalness,
      glassTintHex: glbOpts.glassTintHex,
    });
    if (inst) {
      g.add(inst.group);
      glbOpts.joineryMixers.push(inst.mixer);
      glbOpts.companionDisposers.push(inst.dispose);
      if (glbOpts.livePatchTargets) {
        glbOpts.livePatchTargets.glbFrameMaterials.push(...inst.frameMaterials);
      }
      usedBlenderGlb = true;
    }
  }

  if (!usedBlenderGlb) {
    // Perimeter frame bars
    const topBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(width, fThick, fDepth)), frameMat);
    topBar.position.set(0, height - fThick / 2, zPos);
    const botBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(width, fThick * (opening.kind === 'sliding_wall' ? 0.55 : 1), fDepth)), frameMat);
    botBar.position.set(0, fThick * (opening.kind === 'sliding_wall' ? 0.275 : 0.5), zPos);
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

    // Narrow modern vertical sidelight glass + brushed stainless pull bar
    const handleMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.9, roughness: 0.2 }),
    );
    const handle = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 8)),
      handleMat,
    );
    handle.position.set(width * 0.28, height * 0.52, zPos + 0.08);
    g.add(handle);

    const glassStrip = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(Math.min(0.18, width * 0.15), height * 0.72, 0.082)),
      glassMat,
    );
    glassStrip.position.set(-width * 0.14, height * 0.52, zPos);
    g.add(glassStrip);
  } else if (opening.kind === 'sliding_wall') {
    // Architectural HST Lift-and-Slide panoramic glass wall (2 or 3 staggered sliding sashes + handle + rail)
    const panels = width >= 3.6 ? 3 : 2;
    const innerW = width - fThick * 2;
    const innerH = height - fThick * 1.55;
    const panelW = innerW / panels + 0.045;
    const sashT = 0.052;
    const trackRailMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#a8b0ba', metalness: 0.85, roughness: 0.28 }),
    );

    // Bottom metallic sliding guide rail
    const guideRail = new THREE.Mesh(
      trackGeom(new THREE.BoxGeometry(innerW, 0.018, fDepth * 0.72)),
      trackRailMat,
    );
    guideRail.position.set(0, fThick * 0.55 + 0.008, zPos);
    g.add(guideRail);

    const slideRatio = Math.min(1, Math.max(0, opening.slideOpenRatio ?? 0));
    const maxSlideTravel = (innerW / panels) * 0.88;

    for (let p = 0; p < panels; p++) {
      const basePx = -innerW / 2 + (p + 0.5) * (innerW / panels);
      const isActiveLeaf = p === panels - 1;
      const targetParent = isActiveLeaf ? new THREE.Group() : g;
      if (isActiveLeaf) {
        targetParent.position.x = -maxSlideTravel * slideRatio;
        g.add(targetParent);
        glbOpts?.livePatchTargets?.slidingSashes.push({
          openingId: opening.id,
          sashGroup: targetParent,
          maxTravel: maxSlideTravel,
        });
      }
      // Stagger alternating sashes slightly in Z for authentic lift-and-slide depth
      const pz = zPos + (p % 2 === 0 ? -0.026 : 0.026);
      const py = fThick * 0.55 + innerH / 2;

      // Sash perimeter (top, bottom, left, right)
      const sTop = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(panelW, sashT, 0.055)), frameMat);
      sTop.position.set(basePx, py + innerH / 2 - sashT / 2, pz);
      const sBot = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(panelW, sashT, 0.055)), frameMat);
      sBot.position.set(basePx, py - innerH / 2 + sashT / 2, pz);
      const sLeft = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(sashT, innerH, 0.055)), frameMat);
      sLeft.position.set(basePx - panelW / 2 + sashT / 2, py, pz);
      const sRight = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(sashT, innerH, 0.055)), frameMat);
      sRight.position.set(basePx + panelW / 2 - sashT / 2, py, pz);

      const sGlass = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(panelW - sashT * 2, innerH - sashT * 2, 0.028)),
        glassMat,
      );
      sGlass.position.set(basePx, py, pz);
      targetParent.add(sTop, sBot, sLeft, sRight, sGlass);

      // Stainless vertical sliding handle on the active sliding leaf
      if (isActiveLeaf) {
        const slideHandle = new THREE.Mesh(
          trackGeom(new THREE.BoxGeometry(0.022, 0.32, 0.045)),
          trackRailMat,
        );
        slideHandle.position.set(
          basePx - panelW / 2 + sashT * 1.15,
          Math.min(1.12, innerH * 0.48),
          pz + 0.042,
        );
        targetParent.add(slideHandle);
      }
    }

    // Optional External Shading above sliding wall
    addExternalShading();
  } else {
    if (!usedBlenderGlb) {
      // Center mullion for wide windows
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
    addExternalShading();
  }

  return g;
}
