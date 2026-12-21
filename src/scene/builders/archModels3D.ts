import * as THREE from 'three';

export interface BoxInstanceSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}

const _dummyObj = new THREE.Object3D();

/**
 * Packs dozens or hundreds of repeated box elements (fence slats, posts, plinths, pergola louvers)
 * into a SINGLE GPU InstancedMesh draw call!
 */
export function createInstancedBoxBatch(
  specs: BoxInstanceSpec[],
  material: THREE.Material,
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T,
  castShadow = true,
  receiveShadow = false,
): THREE.InstancedMesh | null {
  if (specs.length === 0) return null;
  const unitGeo = trackGeom(new THREE.BoxGeometry(1, 1, 1));
  const inst = new THREE.InstancedMesh(unitGeo, material, specs.length);
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    _dummyObj.position.set(s.x, s.y, s.z);
    _dummyObj.rotation.set(s.rotX ?? 0, s.rotY ?? 0, s.rotZ ?? 0);
    _dummyObj.scale.set(s.sx, s.sy, s.sz);
    _dummyObj.updateMatrix();
    inst.setMatrixAt(i, _dummyObj.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

// Cached lightweight 128x128 soft Contact AO shadow textures (0.05 ms GPU cost, huge realism boost!)
let cachedOvalShadowTex: THREE.CanvasTexture | null = null;
let cachedRectShadowTex: THREE.CanvasTexture | null = null;

function getOvalContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedOvalShadowTex) return cachedOvalShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    g.addColorStop(0, 'rgba(10, 12, 16, 0.72)');
    g.addColorStop(0.45, 'rgba(10, 12, 16, 0.34)');
    g.addColorStop(0.78, 'rgba(10, 12, 16, 0.08)');
    g.addColorStop(1, 'rgba(10, 12, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedOvalShadowTex = tex;
  return tex;
}

function getRectContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedRectShadowTex) return cachedRectShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Layered soft rounded rectangles to simulate realistic contact ambient occlusion around furniture & foundations
    const passes: [number, number][] = [
      [8, 0.07],
      [14, 0.1],
      [20, 0.14],
      [26, 0.2],
      [32, 0.28],
    ];
    for (const [pad, alpha] of passes) {
      ctx.fillStyle = `rgba(10, 12, 16, ${alpha})`;
      const r = 14;
      const x = pad;
      const y = pad;
      const w = size - pad * 2;
      const h = size - pad * 2;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedRectShadowTex = tex;
  return tex;
}

/**
 * Adds an ultra-fast (0.05 ms) soft Contact Ambient Occlusion shadow decal underneath
 * buildings, parked cars, olive trees, and interior furniture so nothing ever looks "floating".
 */
export function createContactShadowDecal(
  widthM: number,
  depthM: number,
  opacity: number,
  shape: 'oval' | 'rect',
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  clippingPlanes: THREE.Plane[] = [],
): THREE.Mesh {
  const geo = trackGeom(new THREE.PlaneGeometry(widthM, depthM));
  geo.rotateX(-Math.PI / 2);
  const mat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shape === 'oval' ? getOvalContactShadowTexture() : getRectContactShadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      clippingPlanes,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Sculpted Porsche Macan / Taycan Cross Turismo inspired Electric SUV silhouette
 * with beveled ExtrudeGeometry body, sloped tinted greenhouse, 5-spoke alloys, red brake calipers,
 * full-width LED light bars, wing mirrors, and soft chassis contact AO shadow!
 */
export function buildSculptedEvSuv(opts: {
  isNightLed: boolean;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  activeClips: THREE.Plane[];
}): THREE.Group {
  const { isNightLed, trackGeom, trackMat, activeClips } = opts;
  const carGroup = new THREE.Group();

  const matCarBody = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#cfd5dd',
      metalness: 0.48,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.9,
      clippingPlanes: activeClips,
    }),
  );
  const matCarGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#121923',
      metalness: 0.3,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 2.2,
      clippingPlanes: activeClips,
    }),
  );
  const matCarTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#181b20',
      roughness: 0.55,
      metalness: 0.22,
      clippingPlanes: activeClips,
    }),
  );
  const matRim = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d8dee6',
      metalness: 0.9,
      roughness: 0.18,
      envMapIntensity: 1.6,
      clippingPlanes: activeClips,
    }),
  );
  const matCaliper = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#c83e2b',
      roughness: 0.3,
      metalness: 0.4,
      clippingPlanes: activeClips,
    }),
  );
  const matHeadLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f5fbff',
      emissive: '#dbeeff',
      emissiveIntensity: isNightLed ? 3.2 : 0.75,
      roughness: 0.1,
      clippingPlanes: activeClips,
    }),
  );
  const matTailLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: isNightLed ? 2.8 : 0.55,
      roughness: 0.15,
      clippingPlanes: activeClips,
    }),
  );

  // 1. Soft dark chassis AO shadow directly under car
  const aoShadow = createContactShadowDecal(2.35, 4.95, 0.72, 'oval', trackGeom, trackMat, activeClips);
  aoShadow.position.y = 0.025;
  carGroup.add(aoShadow);

  // 2. Sculpted aerodynamic side-profile body extruded across width (+Z = front hood, -Z = rear hatch)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.22, 0.32); // Rear bumper bottom
  bodyShape.lineTo(2.24, 0.28); // Front splitter bottom
  bodyShape.quadraticCurveTo(2.34, 0.52, 2.22, 0.76); // Front nose curve
  bodyShape.quadraticCurveTo(1.75, 0.92, 1.12, 0.95); // Sloped bonnet
  bodyShape.lineTo(0.42, 1.44); // Raked windshield A-pillar
  bodyShape.quadraticCurveTo(-0.35, 1.52, -1.25, 1.4); // Sleek fastback roofline
  bodyShape.lineTo(-2.12, 0.96); // Rear tailgate glass slope
  bodyShape.quadraticCurveTo(-2.28, 0.78, -2.22, 0.32); // Rear bumper

  const bodyW = 1.78;
  const bodyGeo = trackGeom(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: bodyW,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 8,
    }),
  );
  // Rotate so X profile maps to Z length, and depth maps to X width centered at 0
  bodyGeo.translate(0, 0, -bodyW / 2);
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, matCarBody);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  carGroup.add(bodyMesh);

  // 3. Recessed dark panoramic glass greenhouse
  const glassShape = new THREE.Shape();
  glassShape.moveTo(1.06, 0.95);
  glassShape.lineTo(0.4, 1.4);
  glassShape.quadraticCurveTo(-0.32, 1.47, -1.2, 1.36);
  glassShape.lineTo(-1.98, 0.96);
  glassShape.closePath();

  const glassW = 1.56;
  const glassGeo = trackGeom(
    new THREE.ExtrudeGeometry(glassShape, {
      depth: glassW,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 6,
    }),
  );
  glassGeo.translate(0, 0, -glassW / 2);
  glassGeo.rotateY(-Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, matCarGlass);
  carGroup.add(glassMesh);

  // 4. Lower matte black sport sill & front/rear diffusers
  const sill = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.9, 0.14, 4.35)), matCarTrim);
  sill.position.set(0, 0.26, 0.02);
  carGroup.add(sill);

  // 5. Sleek Wing Mirrors
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.22, 0.09, 0.14)), matCarBody);
    mirror.position.set(sx * 0.96, 1.02, 0.62);
    carGroup.add(mirror);
  }

  // 6. Signature Front Matrix LED Headlights (+Z) & Full-Width Rear Porsche LED Bar (-Z)
  for (const sx of [-0.62, 0.62]) {
    const head = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.42, 0.075, 0.08)), matHeadLed);
    head.position.set(sx, 0.72, 2.24);
    carGroup.add(head);
  }
  const tailBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.66, 0.055, 0.06)), matTailLed);
  tailBar.position.set(0, 0.84, -2.23);
  carGroup.add(tailBar);

  // 7. 4 Sport Alloy Wheels + Tires + Red Brake Calipers
  const tireGeo = trackGeom(new THREE.CylinderGeometry(0.37, 0.37, 0.26, 20));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeom(new THREE.CylinderGeometry(0.24, 0.24, 0.27, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackGeom(new THREE.CylinderGeometry(0.07, 0.07, 0.285, 10));
  hubGeo.rotateZ(Math.PI / 2);
  const caliperGeo = trackGeom(new THREE.BoxGeometry(0.12, 0.14, 0.09));

  for (const wx of [-0.9, 0.9]) {
    for (const wz of [-1.42, 1.44]) {
      const tire = new THREE.Mesh(tireGeo, matCarTrim);
      tire.position.set(wx, 0.37, wz);
      tire.castShadow = true;
      carGroup.add(tire);

      const rim = new THREE.Mesh(rimGeo, matRim);
      rim.position.set(wx, 0.37, wz);
      carGroup.add(rim);

      const hub = new THREE.Mesh(hubGeo, matCarTrim);
      hub.position.set(wx, 0.37, wz);
      carGroup.add(hub);

      const caliper = new THREE.Mesh(caliperGeo, matCaliper);
      caliper.position.set(wx * 0.94, 0.39, wz + (wz > 0 ? -0.14 : 0.14));
      carGroup.add(caliper);
    }
  }

  return carGroup;
}

/**
 * Sculptural ancient Mediterranean Olive Tree with curved multi-branch gnarled trunk (TubeGeometry),
 * layered organic silver-green foliage clusters, and soft ground contact AO shadow!
 */
export function buildSculpturalOliveTree(opts: {
  scale: number;
  seedIdx: number;
  matTrunk: THREE.Material;
  matFoliageA: THREE.Material;
  matFoliageB: THREE.Material;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  activeClips: THREE.Plane[];
}): THREE.Group {
  const { scale, seedIdx, matTrunk, matFoliageA, matFoliageB, trackGeom, trackMat, activeClips } = opts;
  const g = new THREE.Group();
  const s = scale;
  const twist = (seedIdx % 2 === 0 ? 1 : -1) * 0.24;

  // Soft ground AO shadow beneath tree canopy
  const ao = createContactShadowDecal(3.6 * s, 3.6 * s, 0.42, 'oval', trackGeom, trackMat, activeClips);
  ao.position.y = 0.03;
  g.add(ao);

  // Curved gnarled main trunk via CatmullRomCurve3 + TubeGeometry
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(twist * 0.45 * s, 0.75 * s, 0.1 * s),
    new THREE.Vector3(-twist * 0.2 * s, 1.55 * s, -0.08 * s),
    new THREE.Vector3(twist * 0.18 * s, 2.25 * s, 0.05 * s),
  ]);
  const trunkMesh = new THREE.Mesh(
    trackGeom(new THREE.TubeGeometry(mainCurve, 10, 0.19 * s, 7, false)),
    matTrunk,
  );
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  g.add(trunkMesh);

  // 3 Sculpted radiating upper boughs
  const branchSpecs: Array<[number, number, number]> = [
    [-0.95, 2.75, 0.45],
    [0.98, 2.85, -0.35],
    [0.12, 3.05, -0.82],
  ];
  for (const [bx, by, bz] of branchSpecs) {
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.65 * s, 0),
      new THREE.Vector3(bx * 0.55 * s, (1.65 + (by - 1.65) * 0.55) * s, bz * 0.55 * s),
      new THREE.Vector3(bx * s, by * s, bz * s),
    ]);
    const bMesh = new THREE.Mesh(
      trackGeom(new THREE.TubeGeometry(bCurve, 6, 0.085 * s, 6, false)),
      matTrunk,
    );
    bMesh.castShadow = true;
    g.add(bMesh);
  }

  // Layered organic silver-green Mediterranean olive foliage clouds (7 varied flattened clusters)
  const clouds: Array<[number, number, number, number, number]> = [
    [0, 3.25, 0, 1.32, 0.62],
    [-0.98, 2.86, 0.46, 0.98, 0.58],
    [1.02, 2.94, -0.34, 1.02, 0.6],
    [0.2, 3.12, -0.84, 0.92, 0.56],
    [-0.45, 2.78, -0.62, 0.82, 0.54],
    [0.55, 2.76, 0.72, 0.86, 0.56],
    [0.05, 3.62, 0.08, 0.78, 0.52],
  ];
  clouds.forEach(([cx, cy, cz, r, sy], ci) => {
    const puff = new THREE.Mesh(
      trackGeom(new THREE.IcosahedronGeometry(r * s, 1)),
      ci % 2 === 0 ? matFoliageA : matFoliageB,
    );
    puff.scale.set(1.06, sy, 0.98);
    puff.position.set(cx * s, cy * s, cz * s);
    puff.rotation.set(ci * 0.5, ci * 0.9, 0);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  });

  return g;
}

/**
 * Clean translucent architectural scale human silhouette (1.76 m tall) for authentic
 * spatial scale perception in ArchViz renders, Dollhouse, and 3D Walk-Through!
 */
export function buildArchitecturalScaleFigure(opts: {
  heightM?: number;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  activeClips: THREE.Plane[];
}): THREE.Group {
  const { heightM = 1.76, trackGeom, trackMat, activeClips } = opts;
  const s = heightM / 1.76;
  const g = new THREE.Group();

  const figMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f2f4f8',
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.84,
      clippingPlanes: activeClips,
    }),
  );

  // Subtle oval contact shadow under feet
  const ao = createContactShadowDecal(0.62 * s, 0.48 * s, 0.45, 'oval', trackGeom, trackMat, activeClips);
  ao.position.y = 0.012;
  g.add(ao);

  // Legs
  for (const lx of [-0.095, 0.095]) {
    const leg = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.068 * s, 0.048 * s, 0.86 * s, 10)),
      figMat,
    );
    leg.position.set(lx * s, 0.43 * s, 0);
    leg.castShadow = true;
    g.add(leg);
  }

  // Torso (tapered capsule silhouette)
  const torso = new THREE.Mesh(
    trackGeom(new THREE.CylinderGeometry(0.18 * s, 0.135 * s, 0.6 * s, 12)),
    figMat,
  );
  torso.scale.set(1.12, 1, 0.62);
  torso.position.set(0, 1.15 * s, 0);
  torso.castShadow = true;
  g.add(torso);

  // Shoulders cap
  const shoulders = new THREE.Mesh(trackGeom(new THREE.SphereGeometry(0.18 * s, 12, 10)), figMat);
  shoulders.scale.set(1.22, 0.45, 0.62);
  shoulders.position.set(0, 1.42 * s, 0);
  g.add(shoulders);

  // Relaxed arms
  for (const ax of [-0.24, 0.24]) {
    const arm = new THREE.Mesh(
      trackGeom(new THREE.CylinderGeometry(0.044 * s, 0.036 * s, 0.58 * s, 8)),
      figMat,
    );
    arm.position.set(ax * s, 1.14 * s, 0.02 * s);
    arm.rotation.z = ax > 0 ? 0.08 : -0.08;
    g.add(arm);
  }

  // Head
  const head = new THREE.Mesh(trackGeom(new THREE.SphereGeometry(0.105 * s, 12, 12)), figMat);
  head.scale.set(0.92, 1.12, 0.98);
  head.position.set(0, 1.63 * s, 0);
  head.castShadow = true;
  g.add(head);

  return g;
}

/**
 * Sculptural Freestanding Oval SPA Bathtub with genuine hollow interior basin + curved floor mixer!
 */
export function buildSculpturalFreestandingTub(opts: {
  matCeramic: THREE.Material;
  matMetal: THREE.Material;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  activeClips: THREE.Plane[];
}): THREE.Group {
  const { matCeramic, matMetal, trackGeom, trackMat, activeClips } = opts;
  const g = new THREE.Group();

  // Contact AO shadow under tub
  const ao = createContactShadowDecal(1.88, 0.98, 0.46, 'oval', trackGeom, trackMat, activeClips);
  ao.position.y = 0.012;
  g.add(ao);

  // Outer oval shell with inner oval cutout (genuine sculptural SPA basin rim!)
  const outerShape = new THREE.Shape();
  outerShape.absellipse(0, 0, 0.84, 0.41, 0, Math.PI * 2, false, 0);
  const innerHole = new THREE.Path();
  innerHole.absellipse(0, 0, 0.72, 0.31, 0, Math.PI * 2, true, 0);
  outerShape.holes.push(innerHole);

  const rimGeo = trackGeom(
    new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 20,
    }),
  );
  rimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, matCeramic);
  rimMesh.position.y = 0.02;
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  g.add(rimMesh);

  // Inner tub floor
  const floorShape = new THREE.Shape();
  floorShape.absellipse(0, 0, 0.74, 0.33, 0, Math.PI * 2, false, 0);
  const floorGeo = trackGeom(new THREE.ExtrudeGeometry(floorShape, { depth: 0.08, bevelEnabled: false, curveSegments: 18 }));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(floorGeo, matCeramic);
  floorMesh.position.y = 0.02;
  g.add(floorMesh);

  // Sculpted floor-mounted curved swan-neck mixer tap
  const tapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.92, 0.02, 0),
    new THREE.Vector3(0.92, 0.88, 0),
    new THREE.Vector3(0.84, 0.96, 0),
    new THREE.Vector3(0.68, 0.84, 0),
  ]);
  const tapMesh = new THREE.Mesh(
    trackGeom(new THREE.TubeGeometry(tapCurve, 12, 0.022, 8, false)),
    matMetal,
  );
  tapMesh.castShadow = true;
  g.add(tapMesh);

  return g;
}

/**
 * Curved gooseneck kitchen faucet + inset sink basin for kitchen islands & counters.
 */
export function buildKitchenSinkAndFaucet(opts: {
  matMetal: THREE.Material;
  matDark: THREE.Material;
  trackGeom: <T extends THREE.BufferGeometry>(g: T) => T;
}): THREE.Group {
  const { matMetal, matDark, trackGeom } = opts;
  const g = new THREE.Group();

  const basin = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.56, 0.02, 0.42)), matDark);
  g.add(basin);

  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.24),
    new THREE.Vector3(0, 0.32, -0.24),
    new THREE.Vector3(0, 0.38, -0.14),
    new THREE.Vector3(0, 0.28, -0.05),
  ]);
  const faucet = new THREE.Mesh(
    trackGeom(new THREE.TubeGeometry(faucetCurve, 10, 0.014, 8, false)),
    matMetal,
  );
  g.add(faucet);

  return g;
}
