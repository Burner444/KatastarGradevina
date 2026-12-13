import React from 'react';

export type SwatchVisualKind =
  | 'brick_porotherm'
  | 'ytong'
  | 'concrete_ab'
  | 'clt_wood'
  | 'timber_frame'
  | 'steel_hall'
  | 'stone_benkovac'
  | 'window_pvc'
  | 'window_alu'
  | 'window_wood_alu'
  | 'roof_tile_red'
  | 'roof_tile_dark'
  | 'roof_metal'
  | 'roof_flat'
  | 'roof_green'
  | 'insulation_eps'
  | 'insulation_graphite'
  | 'insulation_rockwool'
  | 'facade_render'
  | 'facade_hpl'
  | 'pool_pergola'
  | 'garden_suhozid'
  | 'sliding_gate'
  | 'komin_bbq'
  | 'hvac_solar'
  | 'foundation'
  | 'generic';

interface MaterialSwatchThumbProps {
  kind: SwatchVisualKind;
  colorHex?: string;
  className?: string;
}

/**
 * Crisp high-contrast tactile architectural material swatch previews for the
 * Porsche Configurator 2x2 visual material cards (zero external network fetches, instant 60 FPS!).
 */
export const MaterialSwatchThumb: React.FC<MaterialSwatchThumbProps> = ({
  kind,
  colorHex,
  className = 'w-full h-24',
}) => {
  switch (kind) {
    case 'brick_porotherm':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background:
              'linear-gradient(145deg, #c96843 0%, #a54829 55%, #7c311a 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full opacity-90" preserveAspectRatio="xMidYMid slice">
            {/* Porotherm multi-chamber honeycomb brick texture */}
            <defs>
              <pattern id="poroCells" width="16" height="12" patternUnits="userSpaceOnUse">
                <rect x="2" y="2" width="5" height="8" rx="1" fill="#4f1c0e" opacity="0.65" />
                <rect x="9" y="2" width="5" height="8" rx="1" fill="#4f1c0e" opacity="0.65" />
              </pattern>
            </defs>
            <rect x="14" y="14" width="132" height="68" rx="3" fill="#c25937" stroke="#e48763" strokeWidth="1.5" />
            <rect x="18" y="18" width="124" height="60" fill="url(#poroCells)" />
            <line x1="14" y1="48" x2="146" y2="48" stroke="#d97b59" strokeWidth="2" opacity="0.7" />
          </svg>
        </div>
      );

    case 'ytong':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #f3f1eb 0%, #dedad0 65%, #c5c0b4 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="18" y="18" width="124" height="60" rx="2" fill="#f7f5ef" stroke="#c8c3b7" strokeWidth="1.5" />
            <line x1="18" y1="48" x2="142" y2="48" stroke="#d4cfc3" strokeWidth="1.5" />
            <line x1="80" y1="18" x2="80" y2="48" stroke="#d4cfc3" strokeWidth="1.5" />
            <line x1="50" y1="48" x2="50" y2="78" stroke="#d4cfc3" strokeWidth="1.5" />
            <line x1="112" y1="48" x2="112" y2="78" stroke="#d4cfc3" strokeWidth="1.5" />
            <circle cx="38" cy="32" r="1.2" fill="#a8a397" opacity="0.6" />
            <circle cx="96" cy="36" r="1.4" fill="#a8a397" opacity="0.5" />
            <circle cx="68" cy="64" r="1.3" fill="#a8a397" opacity="0.6" />
          </svg>
        </div>
      );

    case 'stone_benkovac':
    case 'garden_suhozid':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(155deg, #ddd4c3 0%, #bfb39c 55%, #998c75 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {[
              [4, 4, 48, 22, '#e6dfd1'],
              [55, 4, 62, 22, '#d3c8b4'],
              [120, 4, 36, 22, '#e1d8c7'],
              [4, 29, 32, 20, '#cbc0ab'],
              [39, 29, 58, 20, '#e8e2d5'],
              [100, 29, 56, 20, '#d8cebc'],
              [4, 52, 54, 21, '#dfd6c5'],
              [61, 52, 42, 21, '#c5b8a2'],
              [106, 52, 50, 21, '#e6dfd0'],
              [4, 76, 44, 17, '#d1c6b2'],
              [51, 76, 66, 17, '#e4dccd'],
              [120, 76, 36, 17, '#c7bba5'],
            ].map(([x, y, w, h, fill], idx) => (
              <rect
                key={idx}
                x={x as number}
                y={y as number}
                width={w as number}
                height={h as number}
                rx="2"
                fill={fill as string}
                stroke="#6b604e"
                strokeWidth="1.2"
                opacity="0.95"
              />
            ))}
          </svg>
        </div>
      );

    case 'concrete_ab':
    case 'foundation':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(150deg, #9ca2ab 0%, #7d848f 55%, #5f6670 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <line x1="0" y1="32" x2="160" y2="32" stroke="#4c525c" strokeWidth="1" opacity="0.55" />
            <line x1="0" y1="64" x2="160" y2="64" stroke="#4c525c" strokeWidth="1" opacity="0.55" />
            <line x1="80" y1="0" x2="80" y2="96" stroke="#4c525c" strokeWidth="1" opacity="0.45" />
            {/* Architectural formwork tie holes */}
            {[
              [22, 16],
              [58, 16],
              [102, 16],
              [138, 16],
              [22, 48],
              [58, 48],
              [102, 48],
              [138, 48],
              [22, 80],
              [58, 80],
              [102, 80],
              [138, 80],
            ].map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="2.2" fill="#3b4048" opacity="0.7" />
            ))}
          </svg>
        </div>
      );

    case 'clt_wood':
    case 'timber_frame':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(150deg, #d8b282 0%, #b98952 55%, #8f6336 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {[10, 22, 34, 46, 58, 70, 82].map((y, i) => (
              <line
                key={i}
                x1="0"
                y1={y}
                x2="160"
                y2={y + (i % 2 === 0 ? 1.5 : -1.5)}
                stroke="#6b4420"
                strokeWidth="1.2"
                opacity="0.35"
              />
            ))}
            <rect x="0" y="31" width="160" height="34" fill="#c79962" opacity="0.45" />
          </svg>
        </div>
      );

    case 'steel_hall':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #434b56 0%, #2b313a 60%, #191d24 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {[16, 36, 56, 76, 96, 116, 136].map((x) => (
              <rect key={x} x={x} y="0" width="8" height="96" fill="#5b6574" opacity="0.35" />
            ))}
            {/* I-Beam Steel Silhouette */}
            <path d="M52 20 H108 V30 H86 V66 H108 V76 H52 V66 H74 V30 H52 Z" fill="#9ca8b8" stroke="#e2e8f0" strokeWidth="1.5" />
          </svg>
        </div>
      );

    case 'window_alu':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #252b34 0%, #151920 65%, #0c0e12 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {/* Sleek Schuco / Feal Anthracite ALU corner frame with reflective triple glass */}
            <rect x="24" y="12" width="112" height="72" rx="2" fill="#1e242c" stroke="#525c6a" strokeWidth="2.5" />
            <rect x="33" y="20" width="94" height="56" fill="url(#aluGlass)" stroke="#38414e" strokeWidth="1.5" />
            <defs>
              <linearGradient id="aluGlass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#89b8d8" stopOpacity="0.85" />
                <stop offset="45%" stopColor="#467399" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#1b344d" stopOpacity="0.9" />
              </linearGradient>
            </defs>
            <line x1="80" y1="12" x2="80" y2="84" stroke="#252c36" strokeWidth="5" />
            <line x1="42" y1="22" x2="68" y2="74" stroke="#ffffff" strokeWidth="2" opacity="0.24" />
            <line x1="94" y1="22" x2="118" y2="74" stroke="#ffffff" strokeWidth="1.5" opacity="0.18" />
          </svg>
        </div>
      );

    case 'window_pvc':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #343b46 0%, #20252e 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="26" y="12" width="108" height="72" rx="2" fill="#e9ecef" stroke="#cfd5dc" strokeWidth="2.5" />
            <rect x="36" y="21" width="88" height="54" fill="#6ea5c9" opacity="0.72" stroke="#b5bec7" strokeWidth="1.5" />
            <line x1="80" y1="12" x2="80" y2="84" stroke="#e9ecef" strokeWidth="6" />
            <line x1="44" y1="23" x2="66" y2="73" stroke="#ffffff" strokeWidth="2.5" opacity="0.35" />
          </svg>
        </div>
      );

    case 'window_wood_alu':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #2d261f 0%, #191613 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="24" y="12" width="112" height="72" rx="2" fill="#a87644" stroke="#363c46" strokeWidth="3.5" />
            <rect x="35" y="21" width="90" height="54" fill="#5e93b8" opacity="0.75" />
            <line x1="80" y1="12" x2="80" y2="84" stroke="#a87644" strokeWidth="6" />
          </svg>
        </div>
      );

    case 'roof_tile_red':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(160deg, #b85234 0%, #8f3920 60%, #662412 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {[0, 24, 48, 72].map((y) => (
              <g key={y}>
                {[0, 20, 40, 60, 80, 100, 120, 140].map((x) => (
                  <path
                    key={x}
                    d={`M${x} ${y} Q${x + 10} ${y + 10} ${x + 20} ${y} L${x + 20} ${y + 24} Q${x + 10} ${y + 32} ${x} ${y + 24} Z`}
                    fill={x % 40 === 0 ? '#bd5638' : '#a44529'}
                    stroke="#5c1f0e"
                    strokeWidth="1"
                  />
                ))}
              </g>
            ))}
          </svg>
        </div>
      );

    case 'roof_tile_dark':
    case 'roof_metal':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(160deg, #3c434e 0%, #262b33 60%, #171a20 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {[16, 38, 60, 82, 104, 126, 148].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="96" stroke="#647082" strokeWidth="2" opacity="0.55" />
            ))}
          </svg>
        </div>
      );

    case 'roof_flat':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(155deg, #c4c0b7 0%, #9c988f 65%, #7c7870 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="0" y="0" width="160" height="14" fill="#30353e" />
            {Array.from({ length: 34 }).map((_, i) => (
              <circle
                key={i}
                cx={10 + ((i * 37) % 142)}
                cy={22 + ((i * 23) % 66)}
                r={2 + (i % 3)}
                fill={i % 2 === 0 ? '#e2ded5' : '#6c685f'}
                opacity="0.7"
              />
            ))}
          </svg>
        </div>
      );

    case 'roof_green':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(155deg, #4b7747 0%, #325732 60%, #1e3a20 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 22 }).map((_, i) => (
              <circle
                key={i}
                cx={12 + ((i * 31) % 138)}
                cy={14 + ((i * 19) % 70)}
                r={6 + (i % 5)}
                fill={i % 3 === 0 ? '#69995c' : i % 3 === 1 ? '#3e693c' : '#85ab6e'}
                opacity="0.75"
              />
            ))}
          </svg>
        </div>
      );

    case 'insulation_rockwool':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(150deg, #9c9268 0%, #7d744d 60%, #5c5434 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 24 }).map((_, i) => (
              <line
                key={i}
                x1="0"
                y1={i * 4.2}
                x2="160"
                y2={i * 4.2 + (i % 2 === 0 ? 3 : -2)}
                stroke="#c7be90"
                strokeWidth="1"
                opacity="0.4"
              />
            ))}
          </svg>
        </div>
      );

    case 'insulation_graphite':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #5c636e 0%, #3d434d 60%, #272b33 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 36 }).map((_, i) => (
              <circle
                key={i}
                cx={8 + ((i * 29) % 146)}
                cy={8 + ((i * 17) % 82)}
                r={3}
                fill={i % 2 === 0 ? '#798290' : '#2d323b'}
                opacity="0.65"
              />
            ))}
          </svg>
        </div>
      );

    case 'insulation_eps':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #f8f9fa 0%, #e5e8ec 65%, #cfd5dd 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 32 }).map((_, i) => (
              <circle
                key={i}
                cx={10 + ((i * 31) % 142)}
                cy={10 + ((i * 19) % 78)}
                r={3.5}
                fill="#ffffff"
                stroke="#cbd2da"
                strokeWidth="0.7"
              />
            ))}
          </svg>
        </div>
      );

    case 'pool_pergola':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(155deg, #34c7dc 0%, #158fad 58%, #0e637d 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {/* Limestone coping frame + shimmering turquoise Adriatic pool water */}
            <rect x="0" y="0" width="160" height="18" fill="#e5ddd0" />
            <rect x="0" y="18" width="160" height="4" fill="#c7bcaa" />
            <path d="M0 40 Q40 32 80 40 T160 40" fill="none" stroke="#8ff2ff" strokeWidth="2" opacity="0.55" />
            <path d="M0 62 Q40 54 80 62 T160 62" fill="none" stroke="#8ff2ff" strokeWidth="1.6" opacity="0.4" />
            <path d="M0 80 Q40 74 80 80 T160 80" fill="none" stroke="#8ff2ff" strokeWidth="1.4" opacity="0.3" />
          </svg>
        </div>
      );

    case 'sliding_gate':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #2e343e 0%, #181c22 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="0" y="12" width="22" height="84" fill="#cfc6b4" />
            <rect x="138" y="12" width="22" height="84" fill="#cfc6b4" />
            {[22, 34, 46, 58, 70, 82].map((y) => (
              <rect key={y} x="22" y={y} width="116" height="7" fill="#3e4654" stroke="#111419" strokeWidth="1" />
            ))}
          </svg>
        </div>
      );

    case 'komin_bbq':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(155deg, #2b2725 0%, #171514 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="34" y="42" width="92" height="48" fill="#d3c9b7" />
            <polygon points="48,42 112,42 96,12 64,12" fill="#c7bcab" />
            <rect x="52" y="48" width="56" height="32" rx="4" fill="#1b1817" />
            <ellipse cx="80" cy="74" rx="18" ry="6" fill="#ff6a1a" opacity="0.88" />
          </svg>
        </div>
      );

    case 'hvac_solar':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #162642 0%, #0d182d 65%, #070d1a 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            {/* Monocrystalline Solar PV Grid */}
            {[20, 50, 80, 110, 140].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="96" stroke="#5b84c4" strokeWidth="1" opacity="0.45" />
            ))}
            {[24, 48, 72].map((y) => (
              <line key={y} x1="0" y1={y} x2="160" y2={y} stroke="#5b84c4" strokeWidth="1" opacity="0.45" />
            ))}
            <line x1="14" y1="88" x2="136" y2="8" stroke="#93c5fd" strokeWidth="10" opacity="0.12" />
          </svg>
        </div>
      );

    case 'facade_hpl':
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: 'linear-gradient(145deg, #4b4743 0%, #2d2a28 100%)',
          }}
        >
          <svg viewBox="0 0 160 96" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="6" y="6" width="70" height="40" fill="#635c56" />
            <rect x="82" y="6" width="72" height="40" fill="#524c47" />
            <rect x="6" y="52" width="70" height="38" fill="#524c47" />
            <rect x="82" y="52" width="72" height="38" fill="#68605a" />
          </svg>
        </div>
      );

    case 'facade_render':
    default:
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{
            background: colorHex
              ? `linear-gradient(145deg, ${colorHex} 0%, ${colorHex}dd 100%)`
              : 'linear-gradient(145deg, #ece8df 0%, #d4cec2 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(rgba(0,0,0,0.35) 0.7px, transparent 0.7px)',
              backgroundSize: '6px 6px',
            }}
          />
        </div>
      );
  }
};
