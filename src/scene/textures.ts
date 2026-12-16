import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCanvasTexture(
  key: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
  isDataMap = false,
): THREE.CanvasTexture {
  const fullKey = `${key}_${repeatX}_${repeatY}_${isDataMap ? 'd' : 'c'}`;
  const cached = textureCache.get(fullKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isDataMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textureCache.set(fullKey, tex);
  return tex;
}

export function getClayBrickTexture(baseHex = '#b85437', repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    `clay_${baseHex}`,
    256,
    (ctx, s) => {
      // Mortar background
      ctx.fillStyle = '#a89f92';
      ctx.fillRect(0, 0, s, s);
      const rows = 4;
      const cols = 3;
      const rh = s / rows;
      const cw = s / cols;

      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * rh;
          ctx.fillStyle = baseHex;
          ctx.fillRect(x + 2, y + 3, cw - 4, rh - 5);
          // Subtle terracotta variation
          const shade = ((r * 7 + c * 13) % 3) * 8 - 8;
          ctx.fillStyle = shade > 0 ? 'rgba(255,210,180,0.08)' : 'rgba(40,10,0,0.08)';
          ctx.fillRect(x + 2, y + 3, cw - 4, rh - 5);
          // Porotherm vertical tongue-and-groove flutes
          ctx.strokeStyle = 'rgba(0,0,0,0.14)';
          ctx.lineWidth = 1;
          for (let g = 8; g < cw - 6; g += 8) {
            ctx.beginPath();
            ctx.moveTo(x + g, y + 4);
            ctx.lineTo(x + g, y + rh - 3);
            ctx.stroke();
          }
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getYtongTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    'ytong',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d3cdc0';
      ctx.fillRect(0, 0, s, s);
      const rows = 5;
      const cols = 2;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * rh;
          ctx.fillStyle = '#ece8dd';
          ctx.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
          // Cellular pores
          ctx.fillStyle = 'rgba(130,125,115,0.12)';
          for (let i = 0; i < 18; i++) {
            const px = x + 4 + ((i * 37 + r * 19) % Math.max(4, Math.floor(cw - 8)));
            const py = y + 4 + ((i * 23 + c * 17) % Math.max(4, Math.floor(rh - 8)));
            ctx.fillRect(px, py, 2, 2);
          }
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getConcreteBlockTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    'concblock',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#686c70';
      ctx.fillRect(0, 0, s, s);
      const rows = 5;
      const cols = 3;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#8c9096' : '#83878d';
          ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getConcreteTexture(tint = '#9ca2a9', repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    `concrete_${tint}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, s, s);
      // Formwork panel lines
      ctx.strokeStyle = 'rgba(40,45,50,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s / 2 - 2);
      ctx.strokeRect(1, s / 2 + 1, s - 2, s / 2 - 2);
      // Subtle aggregate speckles
      for (let i = 0; i < 420; i++) {
        const x = (i * 73) % s;
        const y = (i * 139) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,25,30,0.07)';
        ctx.fillRect(x, y, 2, 2);
      }
      // Formwork tie-rod cones
      ctx.fillStyle = 'rgba(45,50,56,0.28)';
      const dots = [
        [s * 0.25, s * 0.25],
        [s * 0.75, s * 0.25],
        [s * 0.25, s * 0.75],
        [s * 0.75, s * 0.75],
      ];
      for (const [dx, dy] of dots) {
        ctx.beginPath();
        ctx.arc(dx, dy, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    repeatX,
    repeatY,
  );
}

export function getInsulationTexture(
  kind: 'eps_white' | 'eps_graphite' | 'rockwool' | 'xps',
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  return makeCanvasTexture(
    `ins_${kind}`,
    256,
    (ctx, s) => {
      const bg =
        kind === 'eps_white'
          ? '#edf1f5'
          : kind === 'eps_graphite'
            ? '#646a73'
            : kind === 'rockwool'
              ? '#7c7b48'
              : '#3da5bd';
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, s, s);

      // Board joints
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s / 2 - 2);
      ctx.strokeRect(1, s / 2 + 1, s - 2, s / 2 - 2);

      if (kind === 'rockwool') {
        // Dense mineral fibers
        for (let i = 0; i < 380; i++) {
          const x = (i * 61) % s;
          const y = (i * 97) % s;
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(185,175,95,0.22)' : 'rgba(55,55,28,0.22)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 12, y + ((i % 5) - 2) * 3);
          ctx.stroke();
        }
      } else if (kind === 'eps_white' || kind === 'eps_graphite') {
        // EPS beads
        for (let i = 0; i < 360; i++) {
          const x = (i * 43) % s;
          const y = (i * 89) % s;
          ctx.fillStyle =
            kind === 'eps_white'
              ? i % 2 === 0
                ? 'rgba(200,210,220,0.32)'
                : 'rgba(255,255,255,0.45)'
              : i % 2 === 0
                ? 'rgba(130,138,148,0.30)'
                : 'rgba(42,46,52,0.28)';
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // XPS diagonal embossed waffle lines
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        for (let i = -s; i < s * 2; i += 20) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + s, s);
          ctx.stroke();
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getFacadeRenderTexture(hex: string, ventilated = false, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    `render_v2_${hex}_${ventilated}`,
    512,
    (ctx, s) => {
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, s, s);
      if (ventilated) {
        // Architectural HPL/fibre-cement panel grid with deep shadow joints & subtle sheen gradient
        const grad = ctx.createLinearGradient(0, 0, s, s);
        grad.addColorStop(0, 'rgba(255,255,255,0.06)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.07)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(15,20,25,0.58)';
        ctx.lineWidth = 5;
        ctx.strokeRect(3, 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(s / 2 + 3, 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(3, s / 2 + 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(s / 2 + 3, s / 2 + 3, s / 2 - 6, s / 2 - 6);
      } else {
        // Fine architectural silicone plaster micro-grain + soft organic plaster mottling
        for (let m = 0; m < 40; m++) {
          const mx = (m * 137) % s;
          const my = (m * 223) % s;
          const mr = 32 + (m % 4) * 18;
          const rg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
          rg.addColorStop(0, m % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)');
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = rg;
          ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
        }
        for (let i = 0; i < 3200; i++) {
          const x = (i * 97 + ((i >> 4) * 31)) % s;
          const y = (i * 193 + ((i >> 3) * 17)) % s;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.055)';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getFacadeBumpTexture(ventilated = false, repeatX = 1.6, repeatY = 1.6): THREE.CanvasTexture {
  return makeCanvasTexture(
    `render_bump_${ventilated}`,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      if (ventilated) {
        ctx.strokeStyle = '#181818';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(s / 2 + 3, 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(3, s / 2 + 3, s / 2 - 6, s / 2 - 6);
        ctx.strokeRect(s / 2 + 3, s / 2 + 3, s / 2 - 6, s / 2 - 6);
      } else {
        for (let i = 0; i < 5200; i++) {
          const x = (i * 83 + ((i >> 5) * 29)) % s;
          const y = (i * 179 + ((i >> 4) * 23)) % s;
          ctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    repeatX,
    repeatY,
    true,
  );
}

export function getRoofCoveringTexture(
  pattern: 'clay_tile' | 'concrete_tile' | 'standing_seam' | 'gravel_flat' | 'green_roof',
  colorHex: string,
  repeatX = 4,
  repeatY = 4,
): THREE.CanvasTexture {
  return makeCanvasTexture(
    `roof_v2_${pattern}_${colorHex}`,
    512,
    (ctx, s) => {
      ctx.fillStyle = colorHex;
      ctx.fillRect(0, 0, s, s);

      if (pattern === 'clay_tile' || pattern === 'concrete_tile') {
        const rows = 8;
        const cols = 8;
        const rh = s / rows;
        const cw = s / cols;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const y = r * rh;
            // Natural per-tile terracotta / Mediterranean color variation
            const tone = ((r * 11 + c * 17) % 5) - 2;
            if (tone !== 0) {
              ctx.fillStyle =
                tone > 0
                  ? `rgba(255,215,175,${tone * 0.045})`
                  : `rgba(35,12,4,${Math.abs(tone) * 0.06})`;
              ctx.fillRect(x, y, cw, rh);
            }
            // Curved Mediterranean barrel/wave highlight & trough shadow
            const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
            grad.addColorStop(0, 'rgba(0,0,0,0.34)');
            grad.addColorStop(0.28, 'rgba(255,255,255,0.14)');
            grad.addColorStop(0.55, 'rgba(255,255,255,0.06)');
            grad.addColorStop(1, 'rgba(0,0,0,0.34)');
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, cw, rh);
          }
          // Deep horizontal overlap lip shadow under each tile course
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.fillRect(0, (r + 1) * rh - 7, s, 7);
          ctx.fillStyle = 'rgba(255,255,255,0.11)';
          ctx.fillRect(0, r * rh, s, 4);
        }
      } else if (pattern === 'standing_seam') {
        const cols = 6;
        const cw = s / cols;
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const pGrad = ctx.createLinearGradient(x, 0, x + cw, 0);
          pGrad.addColorStop(0, 'rgba(255,255,255,0.08)');
          pGrad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
          pGrad.addColorStop(1, 'rgba(0,0,0,0.12)');
          ctx.fillStyle = pGrad;
          ctx.fillRect(x, 0, cw, s);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(x, 0, 5, s);
          ctx.fillStyle = 'rgba(0,0,0,0.48)';
          ctx.fillRect(x + 5, 0, 5, s);
        }
      } else if (pattern === 'gravel_flat') {
        for (let i = 0; i < 3200; i++) {
          const x = (i * 89 + ((i >> 4) * 23)) % s;
          const y = (i * 173 + ((i >> 3) * 31)) % s;
          ctx.fillStyle =
            i % 4 === 0 ? '#b7b6ae' : i % 4 === 1 ? '#7d7f79' : i % 4 === 2 ? '#d2d0c7' : '#96968e';
          ctx.beginPath();
          ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Green sedum roof
        for (let i = 0; i < 3200; i++) {
          const x = (i * 79 + ((i >> 3) * 19)) % s;
          const y = (i * 157 + ((i >> 4) * 29)) % s;
          ctx.fillStyle =
            i % 4 === 0 ? '#5c8a4b' : i % 4 === 1 ? '#3d6334' : i % 4 === 2 ? '#7ea358' : '#4a743d';
          ctx.beginPath();
          ctx.arc(x, y, 2.5 + (i % 3), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getRoofBumpTexture(
  pattern: 'clay_tile' | 'concrete_tile' | 'standing_seam' | 'gravel_flat' | 'green_roof',
  repeatX = 4,
  repeatY = 4,
): THREE.CanvasTexture {
  return makeCanvasTexture(
    `roof_bump_${pattern}`,
    512,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      if (pattern === 'clay_tile' || pattern === 'concrete_tile') {
        const rows = 8;
        const cols = 8;
        const rh = s / rows;
        const cw = s / cols;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
            grad.addColorStop(0, '#303030');
            grad.addColorStop(0.5, '#e8e8e8');
            grad.addColorStop(1, '#303030');
            ctx.fillStyle = grad;
            ctx.fillRect(x, r * rh, cw, rh);
          }
          ctx.fillStyle = '#141414';
          ctx.fillRect(0, (r + 1) * rh - 7, s, 7);
        }
      } else if (pattern === 'standing_seam') {
        const cols = 6;
        const cw = s / cols;
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(c * cw, 0, 8, s);
        }
      } else {
        for (let i = 0; i < 3000; i++) {
          const x = (i * 73) % s;
          const y = (i * 149) % s;
          ctx.fillStyle = i % 2 === 0 ? '#c8c8c8' : '#3e3e3e';
          ctx.fillRect(x, y, 4, 4);
        }
      }
    },
    repeatX,
    repeatY,
    true,
  );
}

export function getTimberTexture(repeatX = 1, repeatY = 2): THREE.CanvasTexture {
  return makeCanvasTexture(
    'timber_c24',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c4935a';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 48; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(115,68,26,0.14)' : 'rgba(255,225,180,0.08)';
        ctx.fillRect(0, i * (s / 48), s, 2);
      }
    },
    repeatX,
    repeatY,
  );
}

/** Realistic wood-grain laminate texture for Golden Oak & Dark Walnut window/door profiles */
export function getWoodJoineryTexture(baseHex: string, grainHex: string): THREE.CanvasTexture {
  return makeCanvasTexture(
    `wood_joinery_${baseHex}_${grainHex}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 88; i++) {
        const y = (i / 88) * s;
        ctx.strokeStyle = i % 3 === 0 ? grainHex : 'rgba(255,232,198,0.13)';
        ctx.globalAlpha = i % 3 === 0 ? 0.36 : 0.22;
        ctx.lineWidth = 0.8 + (i % 4) * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, y);
        const wave = Math.sin(i * 0.42) * 5.5;
        ctx.bezierCurveTo(s * 0.33, y + wave, s * 0.66, y - wave, s, y + wave * 0.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = grainHex;
      for (let i = 0; i < 150; i++) {
        ctx.fillRect((i * 53) % s, (i * 31) % s, 8 + (i % 10), 1);
      }
      ctx.globalAlpha = 1;
    },
    1.5,
    1.5,
  );
}

export function getWoodJoineryBumpTexture(): THREE.CanvasTexture {
  const tex = makeCanvasTexture(
    'wood_joinery_bump',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 86; i++) {
        const y = (i / 86) * s;
        ctx.strokeStyle = i % 2 === 0 ? '#5f5f5f' : '#a1a1a1';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        const wave = Math.sin(i * 0.42) * 5;
        ctx.bezierCurveTo(s * 0.33, y + wave, s * 0.66, y - wave, s, y);
        ctx.stroke();
      }
    },
    1.5,
    1.5,
  );
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function getCltTimberTexture(repeatX = 1.4, repeatY = 1.4): THREE.CanvasTexture {
  return makeCanvasTexture(
    'clt_mass_timber',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d4a66e';
      ctx.fillRect(0, 0, s, s);
      const lamellas = 8;
      const lw = s / lamellas;
      for (let i = 0; i < lamellas; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(165,105,45,0.11)' : 'rgba(255,232,198,0.12)';
        ctx.fillRect(i * lw, 0, lw, s);
        ctx.strokeStyle = 'rgba(95,58,24,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(i * lw, 0);
        ctx.lineTo(i * lw, s);
        ctx.stroke();
      }
      // Subtle wood grain fibers
      for (let g = 0; g < 60; g++) {
        ctx.fillStyle = 'rgba(120,75,30,0.07)';
        ctx.fillRect((g * 29) % s, 0, 2, s);
      }
      // Horizontal engineered CLT panel seam
      ctx.strokeStyle = 'rgba(75,44,18,0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, s / 2);
      ctx.lineTo(s, s / 2);
      ctx.stroke();
    },
    repeatX,
    repeatY,
  );
}

export function getTimberFrameTexture(repeatX = 1.3, repeatY = 1.3): THREE.CanvasTexture {
  return makeCanvasTexture(
    'timber_frame_studs',
    256,
    (ctx, s) => {
      // Mineral wool infill background
      ctx.fillStyle = '#8b844e';
      ctx.fillRect(0, 0, s, s);
      // Wool fibers
      for (let i = 0; i < 240; i++) {
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(195,185,110,0.2)' : 'rgba(65,60,30,0.2)';
        ctx.beginPath();
        const x = (i * 53) % s;
        const y = (i * 97) % s;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 14, y + 4);
        ctx.stroke();
      }
      // Vertical KVH timber studs + top/bottom plates
      ctx.fillStyle = '#cfa064';
      const studs = 4;
      for (let i = 0; i < studs; i++) {
        ctx.fillRect(i * (s / studs), 0, 14, s);
      }
      ctx.fillRect(0, 0, s, 14);
      ctx.fillRect(0, s - 14, s, 14);
      ctx.fillRect(0, s / 2 - 6, s, 12);
    },
    repeatX,
    repeatY,
  );
}

export function getSteelSandwichTexture(repeatX = 1.6, repeatY = 1.6): THREE.CanvasTexture {
  return makeCanvasTexture(
    'steel_pir_sandwich',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#757e88';
      ctx.fillRect(0, 0, s, s);
      // Micro-ribbed metallic industrial PIR panel fluting
      for (let y = 0; y < s; y += 8) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y, s, 2);
        ctx.fillStyle = 'rgba(15,20,28,0.14)';
        ctx.fillRect(0, y + 3, s, 2);
      }
      // Horizontal panel joints
      ctx.fillStyle = 'rgba(15,20,28,0.45)';
      ctx.fillRect(0, s / 2 - 2, s, 4);
      ctx.fillRect(0, s - 3, s, 3);
    },
    repeatX,
    repeatY,
  );
}

export function getGarageDoorTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(
    'hormann_garage_door',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#2d3239';
      ctx.fillRect(0, 0, s, s);
      const panels = 5;
      const ph = s / panels;
      for (let p = 0; p < panels; p++) {
        const y = p * ph;
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(0, y + 2, s, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, y + ph - 3, s, 3);
        // Subtle horizontal micro-grooves
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(0, y + ph * 0.45, s, 2);
      }
    },
    1,
    1,
  );
}

export function getSolarPanelTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(
    'solar_pv',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#0f1c36';
      ctx.fillRect(0, 0, s, s);
      // Cell grid
      ctx.strokeStyle = 'rgba(180,210,255,0.45)';
      ctx.lineWidth = 2;
      const cols = 6;
      const rows = 10;
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath();
        ctx.moveTo((c * s) / cols, 0);
        ctx.lineTo((c * s) / cols, s);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, (r * s) / rows);
        ctx.lineTo(s, (r * s) / rows);
        ctx.stroke();
      }
      // Fine silver busbars
      ctx.strokeStyle = 'rgba(220,235,255,0.18)';
      ctx.lineWidth = 1;
      for (let c = 0; c < cols; c++) {
        const bx = ((c + 0.5) * s) / cols;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, s);
        ctx.stroke();
      }
    },
    1,
    1,
  );
}

export function getTerrainGrassTexture(soilHex: string): THREE.CanvasTexture {
  return makeCanvasTexture(
    `grass_v2_${soilHex}`,
    512,
    (ctx, s) => {
      // Natural warm Adriatic / Mediterranean meadow base
      ctx.fillStyle = '#5c7448';
      ctx.fillRect(0, 0, s, s);

      // Soft organic lawn mottling (avoids artificial flat green plastic)
      for (let m = 0; m < 65; m++) {
        const mx = (m * 131 + 19) % s;
        const my = (m * 197 + 43) % s;
        const mr = 30 + (m % 5) * 16;
        const rg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
        const tint =
          m % 3 === 0
            ? 'rgba(118,144,82,0.22)'
            : m % 3 === 1
              ? 'rgba(62,85,46,0.24)'
              : 'rgba(138,136,92,0.16)';
        rg.addColorStop(0, tint);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
      }

      // Fine organic grass blades & subtle soil texture
      for (let i = 0; i < 4200; i++) {
        const x = (i * 97 + ((i >> 4) * 29)) % s;
        const y = (i * 163 + ((i >> 3) * 17)) % s;
        ctx.fillStyle =
          i % 5 === 0
            ? 'rgba(145,168,104,0.26)'
            : i % 5 === 1
              ? 'rgba(54,74,40,0.28)'
              : i % 5 === 2
                ? 'rgba(165,158,110,0.18)'
                : `${soilHex}26`;
        ctx.fillRect(x, y, 2, 5);
      }
    },
    14,
    14,
  );
}

/**
 * Warm Dalmatian / Brač-style cut limestone paving tiles for sun decks, terraces and walkways.
 */
export function getLimestonePavingTexture(repeatX = 4, repeatY = 3): THREE.CanvasTexture {
  return makeCanvasTexture(
    'limestone_paving_v2',
    512,
    (ctx, s) => {
      // Grout joints
      ctx.fillStyle = '#a7a092';
      ctx.fillRect(0, 0, s, s);
      const rows = 4;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;

      const palette = ['#ddd6c9', '#d6cfc1', '#e2dcd0', '#cfc8b9', '#dad3c5'];
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * rh;
          ctx.fillStyle = palette[Math.abs(r * 7 + c * 11) % palette.length];
          ctx.fillRect(x + 2.5, y + 2.5, cw - 5, rh - 5);
          // Subtle natural travertine veining
          ctx.fillStyle = 'rgba(110,100,85,0.06)';
          ctx.fillRect(x + 6, y + rh * 0.38, cw - 14, 4);
          ctx.fillStyle = 'rgba(255,252,245,0.09)';
          ctx.fillRect(x + 4, y + 4, cw - 8, 3);
        }
      }
      // Natural mineral micro-pores
      for (let i = 0; i < 1600; i++) {
        const x = (i * 83) % s;
        const y = (i * 151) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(90,82,70,0.06)' : 'rgba(255,255,255,0.07)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    repeatX,
    repeatY,
  );
}

/**
 * Dalmatian carved dry-stone wall texture for garden perimeter plinths & retaining walls.
 */
export function getDryStoneWallTexture(repeatX = 3, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTexture(
    'dalmatian_stone_wall',
    512,
    (ctx, s) => {
      ctx.fillStyle = '#8b8579';
      ctx.fillRect(0, 0, s, s);
      const rows = 6;
      const rh = s / rows;
      const stoneCols = ['#cbc4b6', '#bfb7a8', '#d4cec0', '#b5ad9e', '#c8c0b0'];
      for (let r = 0; r < rows; r++) {
        let x = -((r * 47) % 80);
        let idx = r * 13;
        while (x < s) {
          const w = 54 + ((idx * 37) % 68);
          ctx.fillStyle = stoneCols[idx % stoneCols.length];
          ctx.fillRect(x + 2, r * rh + 2, w - 4, rh - 4);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(x + 3, r * rh + 3, w - 6, 4);
          ctx.fillStyle = 'rgba(30,26,20,0.18)';
          ctx.fillRect(x + 2, (r + 1) * rh - 5, w - 4, 3);
          x += w;
          idx++;
        }
      }
    },
    repeatX,
    repeatY,
  );
}

/**
 * Mediterranean turquoise ceramic mosaic pool bottom with subtle sunlit caustics.
 */
export function getPoolMosaicTexture(repeatX = 5, repeatY = 3): THREE.CanvasTexture {
  return makeCanvasTexture(
    'pool_mosaic_caustics',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#176c8a';
      ctx.fillRect(0, 0, s, s);
      const step = 16;
      for (let y = 0; y < s; y += step) {
        for (let x = 0; x < s; x += step) {
          const shade = (x * 3 + y * 5) % 4;
          ctx.fillStyle =
            shade === 0 ? '#1b82a3' : shade === 1 ? '#157294' : shade === 2 ? '#2394b5' : '#126585';
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      // Subtle sunlit caustic shimmer webs
      ctx.strokeStyle = 'rgba(180,245,255,0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const cx = (i * 53 + 20) % s;
        const cy = (i * 89 + 30) % s;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 26, 14, (i * 0.7) % Math.PI, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    repeatX,
    repeatY,
  );
}

/**
 * Seamless tileable water ripple bump map (animated by scrolling UV offset in Viewport3D!).
 */
export function createWaterRippleBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        // Seamless multi-frequency Mediterranean pool wave heightfield
        const w1 = Math.sin(u * 3 + v * 2);
        const w2 = Math.cos(u * 5 - v * 4) * 0.6;
        const w3 = Math.sin(u * 2 - v * 6) * 0.45;
        const w4 = Math.cos(u * 8 + v * 7) * 0.25;
        const val = Math.max(0, Math.min(255, Math.round(128 + (w1 + w2 + w3 + w4) * 48)));
        const idx = (y * size + x) * 4;
        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 2.2);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Soft Contact Ambient Occlusion (AO) alpha texture that grounds buildings, pools & terraces into the terrain.
 */
export function getContactAoTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(
    'contact_ao_soft',
    256,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.16, s / 2, s / 2, s * 0.49);
      grad.addColorStop(0, 'rgba(12,14,18,0.48)');
      grad.addColorStop(0.62, 'rgba(12,14,18,0.26)');
      grad.addColorStop(1, 'rgba(12,14,18,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    1,
    1,
  );
}

export function getAsphaltTexture(repeatX = 12, repeatY = 2): THREE.CanvasTexture {
  return makeCanvasTexture(
    'asphalt_road_v2',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#383b40';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2400; i++) {
        const x = (i * 73 + ((i >> 4) * 19)) % s;
        const y = (i * 139 + ((i >> 3) * 11)) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    repeatX,
    repeatY,
  );
}

/**
 * Architectural ground compass rose (S = Sjever/North in terracotta, J/I/Z cardinal rings).
 */
export function getCompassRoseTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(
    'architectural_compass_rose_v1',
    512,
    (ctx, s) => {
      const c = s / 2;
      ctx.clearRect(0, 0, s, s);

      // Subtle translucent dark backing ring for contrast over both grass & orthophoto
      ctx.beginPath();
      ctx.arc(c, c, s * 0.44, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 20, 19, 0.34)';
      ctx.fill();

      // Crisp architectural concentric rings
      ctx.strokeStyle = 'rgba(252, 251, 248, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c, c, s * 0.41, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(252, 251, 248, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c, c, s * 0.32, 0, Math.PI * 2);
      ctx.stroke();

      // Degree ticks
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const inner = deg % 45 === 0 ? s * 0.34 : s * 0.38;
        ctx.strokeStyle = deg === 0 ? '#D9825B' : 'rgba(252, 251, 248, 0.55)';
        ctx.lineWidth = deg % 45 === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(c + Math.sin(rad) * inner, c - Math.cos(rad) * inner);
        ctx.lineTo(c + Math.sin(rad) * (s * 0.41), c - Math.cos(rad) * (s * 0.41));
        ctx.stroke();
      }

      // North terracotta pointer needle (points toward -Z on PlaneGeometry rotated -PI/2 around X)
      ctx.fillStyle = '#D9825B';
      ctx.beginPath();
      ctx.moveTo(c, c - s * 0.31);
      ctx.lineTo(c + 24, c);
      ctx.lineTo(c, c - 14);
      ctx.lineTo(c - 24, c);
      ctx.closePath();
      ctx.fill();

      // South cream counter-needle
      ctx.fillStyle = 'rgba(252, 251, 248, 0.78)';
      ctx.beginPath();
      ctx.moveTo(c, c + s * 0.28);
      ctx.lineTo(c + 18, c);
      ctx.lineTo(c, c + 12);
      ctx.lineTo(c - 18, c);
      ctx.closePath();
      ctx.fill();

      // Cardinal letters (Croatian: S / J / I / Z)
      ctx.font = '700 44px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#D9825B';
      ctx.fillText('S', c, c - s * 0.36);
      ctx.fillStyle = '#FCFBF8';
      ctx.font = '600 34px Inter, sans-serif';
      ctx.fillText('J', c, c + s * 0.365);
      ctx.fillText('I', c + s * 0.365, c);
      ctx.fillText('Z', c - s * 0.365, c);
    },
    1,
    1,
  );
}
