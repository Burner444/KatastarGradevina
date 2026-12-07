import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCanvasTexture(
  key: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const fullKey = `${key}_${repeatX}_${repeatY}`;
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
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
    `render_${hex}_${ventilated}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, s, s);
      if (ventilated) {
        // Architectural HPL panel grid with shadow joints
        ctx.strokeStyle = 'rgba(15,20,25,0.55)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, s / 2 - 4, s / 2 - 4);
        ctx.strokeRect(s / 2 + 2, 2, s / 2 - 4, s / 2 - 4);
        ctx.strokeRect(2, s / 2 + 2, s / 2 - 4, s / 2 - 4);
        ctx.strokeRect(s / 2 + 2, s / 2 + 2, s / 2 - 4, s / 2 - 4);
      } else {
        // Fine architectural stucco micro-grain
        for (let i = 0; i < 600; i++) {
          const x = (i * 53) % s;
          const y = (i * 113) % s;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    repeatX,
    repeatY,
  );
}

export function getRoofCoveringTexture(
  pattern: 'clay_tile' | 'concrete_tile' | 'standing_seam' | 'gravel_flat' | 'green_roof',
  colorHex: string,
  repeatX = 4,
  repeatY = 4,
): THREE.CanvasTexture {
  return makeCanvasTexture(
    `roof_${pattern}_${colorHex}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = colorHex;
      ctx.fillRect(0, 0, s, s);

      if (pattern === 'clay_tile' || pattern === 'concrete_tile') {
        const rows = 8;
        const cols = 8;
        const rh = s / rows;
        const cw = s / cols;
        for (let r = 0; r < rows; r++) {
          // Horizontal tile lip shadow
          ctx.fillStyle = 'rgba(0,0,0,0.26)';
          ctx.fillRect(0, (r + 1) * rh - 4, s, 4);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(0, r * rh, s, 3);
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            // Vertical wave crest/trough
            const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
            grad.addColorStop(0, 'rgba(0,0,0,0.22)');
            grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
            grad.addColorStop(1, 'rgba(0,0,0,0.22)');
            ctx.fillStyle = grad;
            ctx.fillRect(x, r * rh, cw, rh);
          }
        }
      } else if (pattern === 'standing_seam') {
        const cols = 6;
        const cw = s / cols;
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fillRect(x, 0, 3, s);
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.fillRect(x + 3, 0, 3, s);
        }
      } else if (pattern === 'gravel_flat') {
        for (let i = 0; i < 900; i++) {
          const x = (i * 47) % s;
          const y = (i * 131) % s;
          ctx.fillStyle = i % 3 === 0 ? '#a9aba6' : i % 3 === 1 ? '#70736e' : '#c0c2bc';
          ctx.fillRect(x, y, 3, 3);
        }
      } else {
        // Green sedum roof
        for (let i = 0; i < 950; i++) {
          const x = (i * 59) % s;
          const y = (i * 107) % s;
          ctx.fillStyle = i % 3 === 0 ? '#5b8c4e' : i % 3 === 1 ? '#3e6635' : '#789e55';
          ctx.fillRect(x, y, 4, 4);
        }
      }
    },
    repeatX,
    repeatY,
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
    `grass_${soilHex}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#4e6b40';
      ctx.fillRect(0, 0, s, s);
      // Subtle organic grass & contour speckles
      for (let i = 0; i < 800; i++) {
        const x = (i * 67) % s;
        const y = (i * 127) % s;
        ctx.fillStyle =
          i % 4 === 0
            ? 'rgba(105,138,78,0.26)'
            : i % 4 === 1
              ? 'rgba(54,78,42,0.28)'
              : `${soilHex}33`;
        ctx.fillRect(x, y, 4, 4);
      }
      // Faint architectural survey grid (1m cues)
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, 0, s, s);
    },
    18,
    18,
  );
}
