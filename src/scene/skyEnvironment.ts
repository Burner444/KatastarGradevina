import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export interface SkyEnvironmentRig {
  sky: Sky;
  nightDome: THREE.Mesh;
  stars: THREE.Points;
  cloudsGroup: THREE.Group;
  updateSun: (
    sunPosition: [number, number, number],
    elevationDeg: number,
    nightMode: boolean,
    isDarkTechnicalMode: boolean,
  ) => void;
  updateClouds: (dt: number) => void;
  rebuildEnvironment: (renderer: THREE.WebGLRenderer, nightMode: boolean) => THREE.Texture;
  dispose: () => void;
}

/**
 * Creates a physical Rayleigh/Mie 3D atmospheric sky dome, a starry Mediterranean night sky,
 * and a PMREM HDRI environment map generator so glass, ALU frames, solar PV and pool water
 * reflect real sky gradients and sunlight!
 */
export function createSkyEnvironmentRig(scene: THREE.Scene): SkyEnvironmentRig {
  // 1. Physical Daytime & Golden-Hour Atmospheric Sky Dome
  const sky = new Sky();
  sky.scale.setScalar(420);
  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 3.2;
  skyUniforms['rayleigh'].value = 1.65;
  skyUniforms['mieCoefficient'].value = 0.0045;
  skyUniforms['mieDirectionalG'].value = 0.82;
  scene.add(sky);

  // 2. Mediterranean Deep Indigo Night Sky Dome (gradient shader)
  const nightGeo = new THREE.SphereGeometry(360, 32, 20);
  const nightMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#060b18') },
      midColor: { value: new THREE.Color('#0e1a33') },
      horizonColor: { value: new THREE.Color('#1d2c4a') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.05, 0.25, h));
        col = mix(col, topColor, smoothstep(0.22, 0.78, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const nightDome = new THREE.Mesh(nightGeo, nightMat);
  nightDome.visible = false;
  scene.add(nightDome);

  // 3. Subtle Crisp Starfield for Night Architectural Renders
  const starCount = 420;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    // Deterministic pseudo-random stars in upper hemisphere
    const u = ((i * 7919) % 1000) / 1000;
    const v = ((i * 104729) % 1000) / 1000;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(0.14 + v * 0.85);
    const r = 320;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#e8f0ff',
    size: 1.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.visible = false;
  scene.add(stars);

  // 4. Slow Drifting Volumetric 3D Mediterranean Clouds (tinted warm at Golden Hour!)
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e8eff8',
    emissiveIntensity: 0.35,
    roughness: 1.0,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const cloudPuffGeo = new THREE.SphereGeometry(1, 12, 10);

  interface CloudItem {
    group: THREE.Group;
    speedX: number;
    speedZ: number;
  }
  const cloudItems: CloudItem[] = [];

  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const ang = (i / 12) * Math.PI * 2 + (i % 3) * 0.18;
    const dist = 85 + (i % 4) * 30;
    const alt = 48 + (i % 3) * 11;
    cg.position.set(Math.cos(ang) * dist, alt, Math.sin(ang) * dist);

    const puffCount = 4 + (i % 3);
    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(cloudPuffGeo, cloudMat);
      const sx = 6.5 + ((i * 7 + p * 5) % 7);
      const sy = 2.4 + ((i + p) % 3) * 0.9;
      const sz = 5.0 + ((i * 3 + p * 4) % 5);
      puff.scale.set(sx, sy, sz);
      puff.position.set((p - (puffCount - 1) / 2) * 5.8, (p % 2) * 1.1, ((p * 3) % 3 - 1) * 2.4);
      cg.add(puff);
    }
    cloudsGroup.add(cg);
    cloudItems.push({
      group: cg,
      speedX: 0.75 + (i % 3) * 0.35,
      speedZ: 0.22 + (i % 2) * 0.15,
    });
  }
  scene.add(cloudsGroup);

  const updateClouds = (dt: number) => {
    if (!cloudsGroup.visible) return;
    for (const c of cloudItems) {
      c.group.position.x += c.speedX * dt;
      c.group.position.z += c.speedZ * dt;
      if (c.group.position.x > 195) c.group.position.x = -195;
      if (c.group.position.z > 195) c.group.position.z = -195;
    }
  };

  let envRT: THREE.WebGLRenderTarget | null = null;
  let lastSunDir = new THREE.Vector3(0.4, 0.7, 0.5).normalize();

  const updateSun = (
    sunPosition: [number, number, number],
    elevationDeg: number,
    nightMode: boolean,
    isDarkTechnicalMode: boolean,
  ) => {
    if (isDarkTechnicalMode) {
      sky.visible = false;
      nightDome.visible = false;
      stars.visible = false;
      cloudsGroup.visible = false;
      return;
    }

    if (nightMode) {
      sky.visible = false;
      nightDome.visible = true;
      stars.visible = true;
      cloudsGroup.visible = false;
      return;
    }

    sky.visible = true;
    nightDome.visible = false;
    stars.visible = false;
    cloudsGroup.visible = true;

    const dir = new THREE.Vector3(sunPosition[0], Math.max(1.2, sunPosition[1]), sunPosition[2]).normalize();
    lastSunDir.copy(dir);
    skyUniforms['sunPosition'].value.copy(dir);

    // Dynamically tune atmospheric scattering & warm cloud tinting at Golden Hour
    const isGolden = elevationDeg < 22;
    skyUniforms['turbidity'].value = isGolden ? 6.5 : 2.8;
    skyUniforms['rayleigh'].value = isGolden ? 2.4 : 1.55;
    skyUniforms['mieCoefficient'].value = isGolden ? 0.008 : 0.004;
    skyUniforms['mieDirectionalG'].value = isGolden ? 0.88 : 0.8;

    cloudMat.color.set(isGolden ? '#ffe0c2' : '#ffffff');
    cloudMat.emissive.set(isGolden ? '#ffaa70' : '#dde8f5');
    cloudMat.emissiveIntensity = isGolden ? 0.42 : 0.32;
  };

  /**
   * Generates a real PMREM CubeMap environment from an isolated sky + warm Adriatic ground studio scene.
   * Gives glass facades, pool water, solar panels and metallic ALU frames authentic sky reflections!
   */
  const rebuildEnvironment = (renderer: THREE.WebGLRenderer, nightMode: boolean): THREE.Texture => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    if (nightMode) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(50, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          uniforms: {
            topCol: { value: new THREE.Color('#09142b') },
            horCol: { value: new THREE.Color('#23385c') },
            botCol: { value: new THREE.Color('#18191e') },
          },
          vertexShader: `
            varying vec3 vPos;
            void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
          `,
          fragmentShader: `
            uniform vec3 topCol;
            uniform vec3 horCol;
            uniform vec3 botCol;
            varying vec3 vPos;
            void main() {
              float y = normalize(vPos).y;
              vec3 c = y >= 0.0 ? mix(horCol, topCol, pow(y, 0.7)) : mix(horCol, botCol, min(1.0, -y * 2.5));
              gl_FragColor = vec4(c, 1.0);
            }
          `,
        }),
      );
      envScene.add(dome);
      // Warm bounce spots mimicking architectural facade lights in reflections
      const warmOrb = new THREE.Mesh(
        new THREE.SphereGeometry(4, 12, 12),
        new THREE.MeshBasicMaterial({ color: '#ffcb80' }),
      );
      warmOrb.position.set(14, -4, 14);
      envScene.add(warmOrb);
    } else {
      const envSky = new Sky();
      envSky.scale.setScalar(100);
      envSky.material.uniforms['turbidity'].value = skyUniforms['turbidity'].value;
      envSky.material.uniforms['rayleigh'].value = skyUniforms['rayleigh'].value;
      envSky.material.uniforms['mieCoefficient'].value = skyUniforms['mieCoefficient'].value;
      envSky.material.uniforms['mieDirectionalG'].value = skyUniforms['mieDirectionalG'].value;
      envSky.material.uniforms['sunPosition'].value.copy(lastSunDir);
      envScene.add(envSky);

      // Warm Mediterranean limestone & olive ground bounce hemisphere inside PMREM
      const groundDisc = new THREE.Mesh(
        new THREE.SphereGeometry(48, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#8a8576', side: THREE.BackSide }),
      );
      envScene.add(groundDisc);

      // Soft studio cloud bands for rich architectural glass reflections
      const cloudMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.35;
        const cloud = new THREE.Mesh(new THREE.PlaneGeometry(24, 6), cloudMat);
        cloud.position.set(Math.cos(ang) * 34, 11 + (i % 2) * 5, Math.sin(ang) * 34);
        cloud.lookAt(0, 8, 0);
        envScene.add(cloud);
      }
    }

    const nextRT = pmrem.fromScene(envScene, 0.035);
    pmrem.dispose();

    // Dispose temp envScene resources
    envScene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });

    if (envRT) envRT.dispose();
    envRT = nextRT;
    return nextRT.texture;
  };

  const dispose = () => {
    if (envRT) {
      envRT.dispose();
      envRT = null;
    }
    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
    nightGeo.dispose();
    nightMat.dispose();
    starGeo.dispose();
    starMat.dispose();
    cloudPuffGeo.dispose();
    cloudMat.dispose();
  };

  return {
    sky,
    nightDome,
    stars,
    cloudsGroup,
    updateSun,
    updateClouds,
    rebuildEnvironment,
    dispose,
  };
}
