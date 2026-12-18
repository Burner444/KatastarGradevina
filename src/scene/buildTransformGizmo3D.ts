import * as THREE from 'three';

export type GizmoHandleAxis = 'window-slide' | 'move-x' | 'move-z' | 'rotate-y';

export interface BuiltGizmo3D {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  dispose: () => void;
}

/**
 * Builds sleek, high-contrast 3D Transform Gizmo handles (arrows + rotation ring)
 * with generous invisible hitboxes so grabbing & dragging in 3D feels effortless on trackpad & mouse!
 */
export function buildTransformGizmo3D(params: {
  mode: 'window' | 'pool' | 'garage' | 'building';
  anchorWorldPos: THREE.Vector3;
  rotationY: number;
  spanRadius: number;
  isGupCompliant?: boolean;
}): BuiltGizmo3D {
  const { mode, anchorWorldPos, rotationY, spanRadius, isGupCompliant = true } = params;
  const group = new THREE.Group();
  group.name = 'TransformGizmo3D';
  group.position.copy(anchorWorldPos);
  group.rotation.y = rotationY;
  group.renderOrder = 1010;

  const hitMeshes: THREE.Object3D[] = [];
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const hitMat = trackM(
    new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
    }),
  );

  const addArrow = (
    dir: THREE.Vector3,
    length: number,
    colorHex: string,
    axis: GizmoHandleAxis,
    bidirectional = false,
  ) => {
    const arrowMat = trackM(
      new THREE.MeshBasicMaterial({
        color: colorHex,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.96,
      }),
    );

    const holder = new THREE.Group();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    holder.quaternion.copy(quat);

    const shaftLen = bidirectional ? length * 2 : length;
    const shaft = new THREE.Mesh(
      trackG(new THREE.CylinderGeometry(0.045, 0.045, shaftLen, 10)),
      arrowMat,
    );
    shaft.position.y = bidirectional ? 0 : length / 2;
    shaft.renderOrder = 1012;
    holder.add(shaft);

    const conePos = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.16, 0.42, 12)), arrowMat);
    conePos.position.y = length + 0.18;
    conePos.renderOrder = 1013;
    holder.add(conePos);

    if (bidirectional) {
      const coneNeg = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.16, 0.42, 12)), arrowMat);
      coneNeg.rotation.z = Math.PI;
      coneNeg.position.y = -length - 0.18;
      coneNeg.renderOrder = 1013;
      holder.add(coneNeg);

      // Center grab knob
      const knob = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.13, 12, 12)), arrowMat);
      knob.renderOrder = 1014;
      holder.add(knob);
    }

    // Generous invisible cylinder hitbox for effortless mouse grabbing!
    const hitMesh = new THREE.Mesh(
      trackG(new THREE.CylinderGeometry(0.36, 0.36, shaftLen + 0.9, 8)),
      hitMat,
    );
    hitMesh.position.y = bidirectional ? 0 : length / 2 + 0.15;
    hitMesh.userData.gizmoAxis = axis;
    holder.add(hitMesh);
    hitMeshes.push(hitMesh);

    group.add(holder);
  };

  if (mode === 'window') {
    // Bidirectional copper slide handle right in front of the selected window along wall local X!
    const arrowLen = Math.max(0.75, Math.min(1.8, spanRadius * 0.65));
    addArrow(new THREE.Vector3(1, 0, 0), arrowLen, '#E8663A', 'window-slide', true);
  } else if (mode === 'garage') {
    // Bidirectional Z-axis arrow along side facade
    const len = Math.max(2.2, Math.min(3.8, spanRadius * 0.6));
    addArrow(new THREE.Vector3(0, 0, 1), len, '#38BDF8', 'move-z', true);
  } else if (mode === 'pool') {
    // Dual X (copper) & Z (sky-blue) bidirectional move arrows centered above pool
    const len = Math.max(2.4, Math.min(4.2, spanRadius * 0.65));
    addArrow(new THREE.Vector3(1, 0, 0), len, '#E8663A', 'move-x', true);
    addArrow(new THREE.Vector3(0, 0, 1), len, '#38BDF8', 'move-z', true);
  } else if (mode === 'building') {
    // Full parcel placement gizmo: X + Z move arrows + 360° GUP-colored rotation ring!
    const ringRadius = Math.max(6.2, spanRadius + 1.4);
    const arrowLen = ringRadius * 0.85;
    addArrow(new THREE.Vector3(1, 0, 0), arrowLen, '#E8663A', 'move-x', true);
    addArrow(new THREE.Vector3(0, 0, 1), arrowLen, '#38BDF8', 'move-z', true);

    const ringColor = isGupCompliant ? '#34D399' : '#F87171';
    const ringMat = trackM(
      new THREE.MeshBasicMaterial({
        color: ringColor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.9,
      }),
    );
    const ringMesh = new THREE.Mesh(
      trackG(new THREE.TorusGeometry(ringRadius, 0.08, 10, 72)),
      ringMat,
    );
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.renderOrder = 1011;
    group.add(ringMesh);

    // 4 tactile compass rotation grip spheres around the ring
    const gripGeom = trackG(new THREE.SphereGeometry(0.24, 12, 12));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const grip = new THREE.Mesh(gripGeom, ringMat);
      grip.position.set(Math.cos(a) * ringRadius, 0, Math.sin(a) * ringRadius);
      grip.renderOrder = 1013;
      group.add(grip);
    }

    // Generous invisible torus hitbox for smooth 360° dragging!
    const ringHit = new THREE.Mesh(
      trackG(new THREE.TorusGeometry(ringRadius, 0.65, 8, 48)),
      hitMat,
    );
    ringHit.rotation.x = Math.PI / 2;
    ringHit.userData.gizmoAxis = 'rotate-y' as GizmoHandleAxis;
    group.add(ringHit);
    hitMeshes.push(ringHit);
  }

  return {
    group,
    hitMeshes,
    dispose: () => {
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
