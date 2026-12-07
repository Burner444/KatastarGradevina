import * as THREE from 'three';

/**
 * Maps a U-value (W/m2K) into an authentic FLIR Ironbow thermal camera color:
 * - Cold / super-insulated (U <= 0.14): Deep Indigo / Blue (#1b1464 -> #2e3192)
 * - Good nZEB (U ~ 0.22): Violet / Magenta (#7a1fa2)
 * - Moderate (U ~ 0.40): Crimson / Orange (#d84315)
 * - Heat Leak (U ~ 0.85): Bright Orange-Amber (#ff8f00)
 * - Severe Heat Leak / Thermal Bridge (U >= 1.30): Blazing Yellow-White (#ffee58 -> #ffffff)
 */
export function uValueToThermalColor(uValue: number): THREE.Color {
  // Normalize U from 0.10 .. 1.45 -> t in [0..1]
  const t = Math.max(0, Math.min(1, (uValue - 0.1) / 1.35));

  const stops: [number, number, number, number][] = [
    [0.0, 0.08, 0.06, 0.36], // deep cold indigo
    [0.2, 0.24, 0.10, 0.58], // purple-blue (nZEB wall)
    [0.4, 0.62, 0.11, 0.45], // magenta
    [0.6, 0.88, 0.26, 0.10], // red-orange
    [0.8, 0.99, 0.65, 0.05], // bright amber
    [1.0, 1.0, 0.96, 0.65],  // hot yellow-white
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, r0, g0, b0] = stops[i];
    const [t1, r1, g1, b1] = stops[i + 1];
    if (t >= t0 && t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return new THREE.Color(r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f);
    }
  }
  return new THREE.Color(1, 0.96, 0.65);
}
