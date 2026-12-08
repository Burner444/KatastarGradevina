import * as THREE from 'three';

export type TerrainOrthoStyle = 'orthophoto' | 'map';

interface CachedOrthoEntry {
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  loaded: boolean;
}

const orthoCache = new Map<string, CachedOrthoEntry>();

function tileUrl(style: TerrainOrthoStyle, z: number, x: number, y: number): string {
  if (style === 'map') {
    const sub = ['a', 'b', 'c', 'd'][(Math.abs(x + y)) % 4];
    return `https://${sub}.basemaps.cartocdn.com/light_all/${z}/${x}/${y}.png`;
  }
  // Esri World Imagery high-resolution aerial orthophoto (CORS enabled, keyless)
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Returns a cached Three.js CanvasTexture containing a 1:1 georeferenced, rotated
 * satellite orthophoto (or clean street map) covering `spanM × spanM` meters centered at (lat, lng).
 *
 * UV mapping convention for meshes sampling this texture:
 *   u = 0.5 + localX / spanM
 *   v = 0.5 - localZ / spanM
 * Because Three.js CanvasTexture has flipY = true, v = 1 maps to canvas top (localZ = -spanM/2)
 * and u = 1 maps to canvas right (localX = +spanM/2).
 *
 * The 9 Web Mercator tiles (3×3 grid at zoom 18) are drawn rotated by `-buildingRotationDeg`
 * so every real street, roof, and coastline pixel aligns 1:1 with the 3D OSM neighbor models
 * and cadastral parcel boundaries!
 */
export function getOrLoadOrthophotoTexture(
  lat: number,
  lng: number,
  buildingRotationDeg: number,
  style: TerrainOrthoStyle,
  opacity = 0.95,
  spanM = 185,
): THREE.CanvasTexture {
  const clampedOpacity = Math.max(0.25, Math.min(1, Number(opacity.toFixed(2))));
  const key = `${style}:${lat.toFixed(5)}:${lng.toFixed(5)}:${Math.round(buildingRotationDeg)}:${clampedOpacity}:${spanM}`;

  const existing = orthoCache.get(key);
  if (existing) {
    return existing.texture;
  }

  const canvasSize = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext('2d')!;

  // Warm architectural base color shown immediately while tiles stream in (~250ms)
  ctx.fillStyle = style === 'map' ? '#EAE8E2' : '#CFCBC0';
  ctx.fillRect(0, 0, canvasSize, canvasSize);

  // Subtle temporary drafting grid until orthophoto tiles finish loading
  ctx.strokeStyle = 'rgba(20, 20, 19, 0.06)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 16; i++) {
    const p = (i / 16) * canvasSize;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, canvasSize);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(canvasSize, p);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  const entry: CachedOrthoEntry = { texture, canvas, loaded: false };
  orthoCache.set(key, entry);

  // Cap cache size to prevent unbounded memory growth across many map clicks
  if (orthoCache.size > 16) {
    const oldestKey = orthoCache.keys().next().value;
    if (oldestKey && oldestKey !== key) {
      orthoCache.get(oldestKey)?.texture.dispose();
      orthoCache.delete(oldestKey);
    }
  }

  // Compute exact Web Mercator fractional tile coordinates at zoom 18 (~0.43 m/px in Zadar)
  const zoom = 18;
  const n = 2 ** zoom;
  const latRad = (lat * Math.PI) / 180;
  const tileXf = ((lng + 180) / 360) * n;
  const tileYf =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const centerTx = Math.floor(tileXf);
  const centerTy = Math.floor(tileYf);

  const mPerTilePx = (156543.03392 * Math.cos(latRad)) / n;
  const canvasPxPerMeter = canvasSize / spanM;
  const tilePxToCanvasPx = mPerTilePx * canvasPxPerMeter;
  const drawTileSize = 256 * tilePxToCanvasPx;

  const tileCoords: Array<{ tx: number; ty: number }> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      tileCoords.push({ tx: centerTx + dx, ty: centerTy + dy });
    }
  }

  // Fetch all 9 tiles in parallel and composite onto the live CanvasTexture
  void Promise.all(
    tileCoords.map(async ({ tx, ty }) => ({
      tx,
      ty,
      img: await loadCorsImage(tileUrl(style, zoom, tx, ty)),
    })),
  ).then((tiles) => {
    const loadedCount = tiles.filter((t) => t.img !== null).length;
    if (loadedCount === 0) return;

    // 1. Fill warm architectural ground base (visible when opacity < 1.0)
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = style === 'map' ? '#EAE8E2' : '#CBC8BC';
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    // 2. Apply exact building rotation (-buildingRotationDeg) around canvas center
    ctx.translate(canvasSize / 2, canvasSize / 2);
    ctx.rotate((-buildingRotationDeg * Math.PI) / 180);
    ctx.globalAlpha = clampedOpacity;

    for (const { tx, ty, img } of tiles) {
      if (!img) continue;
      const dxTilePx = (tx - tileXf) * 256;
      const dyTilePx = (ty - tileYf) * 256;
      // +0.8px overlap avoids hairline seams between adjacent tiles
      ctx.drawImage(
        img,
        dxTilePx * tilePxToCanvasPx,
        dyTilePx * tilePxToCanvasPx,
        drawTileSize + 0.8,
        drawTileSize + 0.8,
      );
    }
    ctx.restore();

    // 3. Soft radial edge vignette so the 185m orthophoto blends naturally into horizon fog
    const grad = ctx.createRadialGradient(
      canvasSize / 2,
      canvasSize / 2,
      canvasSize * 0.34,
      canvasSize / 2,
      canvasSize / 2,
      canvasSize * 0.52,
    );
    const edgeHex = style === 'map' ? 'rgba(234, 232, 226, 0.92)' : 'rgba(234, 232, 226, 0.88)';
    grad.addColorStop(0, 'rgba(234, 232, 226, 0)');
    grad.addColorStop(0.75, 'rgba(234, 232, 226, 0.15)');
    grad.addColorStop(1, edgeHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    entry.loaded = true;
    texture.needsUpdate = true;
  });

  return texture;
}
