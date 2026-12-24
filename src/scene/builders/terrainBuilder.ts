import * as THREE from "three";
import { evaluateCarved3DMeshVertexY } from "../../engine/cutAndFill";
import { computeGupParcelMetrics, insetPolygonM } from "../../engine/geolocation";
import { analyzeSeaViewByFloor, worldToLocalPoint } from "../../engine/neighbors";
import { getOrLoadOrthophotoTexture } from "../orthophoto";
import { getTerrainGrassTexture } from "../textures";
import { terrainElevationAt, type SceneBuildContext } from "./sceneContext";

export function buildTerrainSection(ctx: SceneBuildContext): void {
  const {
    config,
    visiblePhase,
    inspection,
    root,
    isXray,
    isThermal,
    activeClips,
    soil,
    W,
    L,
    trackGeom,
    trackMat,
  } = ctx;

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

  // cutFill is precomputed on ctx.cutFill for retaining wall & excavation sync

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

    // Phase 0 footprint survey stakeout (clean translucent copper footprint pad + red/white surveyor pegs!)
    if (visiblePhase === 0) {
      const elevAt = (x: number, z: number) =>
        terrainElevationAt(
          x,
          z,
          config.terrainSlopeDeg,
          config.slopeDirection,
          config.siteLocation,
        );

      const pts = [
        new THREE.Vector3(-W / 2, 0.15, -L / 2),
        new THREE.Vector3(W / 2, 0.15, -L / 2),
        new THREE.Vector3(W / 2, 0.15, L / 2),
        new THREE.Vector3(-W / 2, 0.15, L / 2),
        new THREE.Vector3(-W / 2, 0.15, -L / 2),
      ].map((v) => {
        v.y = elevAt(v.x, v.z) + 0.2;
        return v;
      });
      const lineGeo = trackGeom(new THREE.BufferGeometry().setFromPoints(pts));
      const lineMat = trackMat(new THREE.LineBasicMaterial({ color: '#E05A2B' }));
      root.add(new THREE.Line(lineGeo, lineMat));

      // Terrain-conforming translucent building footprint pad so Phase 0 reads unmistakably as a prepared plot
      const padGeo = trackGeom(new THREE.PlaneGeometry(W, L, 8, 8));
      padGeo.rotateX(-Math.PI / 2);
      const padPos = padGeo.attributes.position;
      for (let i = 0; i < padPos.count; i++) {
        const vx = padPos.getX(i);
        const vz = padPos.getZ(i);
        padPos.setY(i, elevAt(vx, vz) + 0.11);
      }
      padGeo.computeVertexNormals();
      const padMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#D4522E',
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      root.add(new THREE.Mesh(padGeo, padMat));

      // Corner surveyor stakes with high-visibility copper/white caps
      const stakeGeo = trackGeom(new THREE.CylinderGeometry(0.055, 0.065, 1.05, 8));
      const capGeo = trackGeom(new THREE.CylinderGeometry(0.068, 0.068, 0.24, 8));
      const stakeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.75 }));
      const capMat = trackMat(new THREE.MeshStandardMaterial({ color: '#E05A2B', roughness: 0.45 }));
      for (let i = 0; i < 4; i++) {
        const baseY = elevAt(pts[i].x, pts[i].z);
        const st = new THREE.Mesh(stakeGeo, stakeMat);
        st.position.set(pts[i].x, baseY + 0.48, pts[i].z);
        st.castShadow = true;
        root.add(st);

        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(pts[i].x, baseY + 0.92, pts[i].z);
        root.add(cap);
      }
    }
  }
}
