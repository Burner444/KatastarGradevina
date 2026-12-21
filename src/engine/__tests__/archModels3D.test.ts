import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildArchitecturalScaleFigure,
  buildKitchenSinkAndFaucet,
  buildSculptedEvSuv,
  buildSculpturalFreestandingTub,
  buildSculpturalOliveTree,
  createInstancedBoxBatch,
} from '../../scene/builders/archModels3D';

const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => g;
const trackMat = <T extends THREE.Material>(m: T): T => m;

describe('3D Visual & Performance Upgrade (InstancedMesh + Sculptural Models)', () => {
  it('batches repeated fence/pergola elements into a single InstancedMesh draw call', () => {
    const mat = new THREE.MeshStandardMaterial();
    const specs = Array.from({ length: 48 }, (_, i) => ({
      x: i * 1.2,
      y: 0.8,
      z: 0,
      sx: 1.0,
      sy: 0.12,
      sz: 0.04,
      rotY: 0.2,
    }));

    const inst = createInstancedBoxBatch(specs, mat, trackGeom, true, false);
    expect(inst).toBeInstanceOf(THREE.InstancedMesh);
    expect(inst?.count).toBe(48);
    expect(createInstancedBoxBatch([], mat, trackGeom)).toBeNull();
  });

  it('builds sculpted EV SUV, olive tree, freestanding oval SPA tub, kitchen sink, and scale figure without empty meshes', () => {
    const suv = buildSculptedEvSuv({
      isNightLed: true,
      trackGeom,
      trackMat,
      activeClips: [],
    });
    expect(suv.children.length).toBeGreaterThanOrEqual(15);

    const olive = buildSculpturalOliveTree({
      scale: 1.1,
      seedIdx: 0,
      matTrunk: new THREE.MeshStandardMaterial(),
      matFoliageA: new THREE.MeshStandardMaterial(),
      matFoliageB: new THREE.MeshStandardMaterial(),
      trackGeom,
      trackMat,
      activeClips: [],
    });
    expect(olive.children.length).toBeGreaterThanOrEqual(10);

    const tub = buildSculpturalFreestandingTub({
      matCeramic: new THREE.MeshStandardMaterial(),
      matMetal: new THREE.MeshStandardMaterial(),
      trackGeom,
      trackMat,
      activeClips: [],
    });
    expect(tub.children.length).toBeGreaterThanOrEqual(4);

    const sink = buildKitchenSinkAndFaucet({
      matMetal: new THREE.MeshStandardMaterial(),
      matDark: new THREE.MeshStandardMaterial(),
      trackGeom,
    });
    expect(sink.children.length).toBe(2);

    const fig = buildArchitecturalScaleFigure({
      heightM: 1.76,
      trackGeom,
      trackMat,
      activeClips: [],
    });
    expect(fig.children.length).toBeGreaterThanOrEqual(7);
  });
});
