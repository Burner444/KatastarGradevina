import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import {
  generateBlenderCyclesScript,
  resolveStudioCameraPose,
  STUDIO_LIGHTING_PRESETS,
  STUDIO_RESOLUTIONS,
  type StudioRenderConfig,
} from '../../scene/studioPathTracer';

function makeRenderCfg(overrides: Partial<StudioRenderConfig> = {}): StudioRenderConfig {
  return {
    lightingPreset: 'golden_hour',
    cameraPreset: 'hero_pool',
    resolution: 'uhd_4k',
    samples: 32,
    focalLengthMm: 28,
    exposure: 1.05,
    enableWaterMirror: true,
    enableSoftShadows: true,
    enableArchGrading: true,
    ...overrides,
  };
}

describe('Photo Studio 4K · Path-Tracing & Blender Cycles Generator', () => {
  it('sadrži sva 4 arhitektonska preseta osvjetljenja i FHD / 2K / 4K UHD rezolucije', () => {
    expect(Object.keys(STUDIO_LIGHTING_PRESETS)).toEqual([
      'golden_hour',
      'adriatic_noon',
      'blue_hour_led',
      'archdaily_overcast',
    ]);
    expect(STUDIO_RESOLUTIONS.uhd_4k.width).toBe(3840);
    expect(STUDIO_RESOLUTIONS.uhd_4k.height).toBe(2160);
    expect(STUDIO_LIGHTING_PRESETS.blue_hour_led.nightMode).toBe(true);
    expect(STUDIO_LIGHTING_PRESETS.golden_hour.nightMode).toBe(false);
  });

  it('resolveStudioCameraPose poštuje trenutnu 3D kameru i računa različite kuteve za Dron vs. Terasa', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const custom = resolveStudioCameraPose(
      cfg,
      8.5,
      makeRenderCfg({
        cameraPreset: 'current_view',
        currentCameraPos: [12, 5, 18],
        currentCameraTarget: [0, 2, 0],
      }),
    );
    expect(custom.pos).toEqual([12, 5, 18]);
    expect(custom.target).toEqual([0, 2, 0]);

    const drone = resolveStudioCameraPose(cfg, 8.5, makeRenderCfg({ cameraPreset: 'aerial_drone' }));
    const eye = resolveStudioCameraPose(cfg, 8.5, makeRenderCfg({ cameraPreset: 'terrace_eye' }));
    expect(drone.pos[1]).toBeGreaterThan(eye.pos[1] * 4);
  });

  it('generateBlenderCyclesScript generira valjanu Blender 4.x Cycles Metal/OptiX 4K skriptu s Nishita nebom', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const py = generateBlenderCyclesScript(cfg, makeRenderCfg(), 8.2, 'vila_diklo.glb', 'vila_4k.png');

    expect(py).toContain("scene.render.engine = 'CYCLES'");
    expect(py).toContain('scene.render.resolution_x = 3840');
    expect(py).toContain('scene.render.resolution_y = 2160');
    expect(py).toContain("'METAL', 'OPTIX', 'CUDA'");
    expect(py).toContain('OPENIMAGEDENOISE');
    expect(py).toContain("sky_node.sky_type = 'NISHITA'");
    expect(py).toContain('vila_diklo.glb');
    expect(py).toContain('vila_4k.png');
    expect(py).toContain("bsdf.inputs['IOR'].default_value = 1.52");
  });
});
