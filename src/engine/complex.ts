import type {
  BomReport,
  BuildingConfig,
  ComplexBuildingInstance,
  ZadarZoneId,
} from '../types/building';
import { ZADAR_ZONES } from './bom';
import { computeSolarState } from '../scene/solar';
import type { InvestorFeasibilityReport } from './investor';

export interface ComplexBuildingNode {
  id: string;
  name: string;
  isPrimary: boolean;
  offsetX: number;
  offsetZ: number;
  rotationDeg: number;
  widthM: number;
  lengthM: number;
  floors: number;
  heightM: number;
  hasPool: boolean;
  facadeColorHex: string;
  footprintM2: number;
  grossAreaM2: number;
  saleableNkpM2: number;
  unitCount: number;
  estConstructionEur: number;
  estRevenueEur: number;
}

export interface MutualSpacingCheck {
  id: string;
  buildingAId: string;
  buildingAName: string;
  buildingBId: string;
  buildingBName: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  centerDistanceM: number;
  clearGapM: number;
  requiredGapM: number; // Croatian GUP rule: max(6.0 m, (H_a + H_b) / 2)
  status: 'pass' | 'warning' | 'error';
  note: string;
}

export interface MutualShadowFinding {
  casterName: string;
  receiverName: string;
  seasonLabel: string;
  hoursText: string;
  severity: 'info' | 'warning';
}

export interface ComplexRollupReport {
  buildings: ComplexBuildingNode[];
  buildingCount: number;
  totalFootprintM2: number;
  totalGrossAreaM2: number;
  totalSaleableNkpM2: number;
  totalUnits: number;
  parcelAreaM2: number;
  kig: number;
  kigLimit: number;
  kigPass: boolean;
  kis: number;
  kisLimit: number;
  kisPass: boolean;
  spacingChecks: MutualSpacingCheck[];
  allSpacingPass: boolean;
  mutualShadows: MutualShadowFinding[];
  // Financial Complex Rollup (EUR)
  landCostEur: number;
  sharedInfrastructureEur: number;
  /** Volume construction discount (4% for 2 bldgs, 6% for 3-4 bldgs on one site!) */
  volumeDiscountPct: number;
  totalConstructionAndPermitsEur: number;
  totalInvestmentEur: number;
  totalRevenueEur: number;
  grossProfitEur: number;
  netProfitEur: number;
  roiPct: number;
  profitMarginPct: number;
}

/**
 * Computes conservative minimum edge-to-edge clear distance between two oriented rectangles.
 */
function orientedBoxClearGapM(
  ax: number,
  az: number,
  aw: number,
  al: number,
  aRotDeg: number,
  bx: number,
  bz: number,
  bw: number,
  bl: number,
  bRotDeg: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const centerDist = Math.hypot(dx, dz);
  if (centerDist < 0.01) return 0;

  // Unit vector along center-to-center axis
  const ux = dx / centerDist;
  const uz = dz / centerDist;

  // Support projection radius of an oriented rectangle onto unit axis (ux, uz)
  const supportRadius = (w: number, l: number, rotDeg: number) => {
    const rad = (rotDeg * Math.PI) / 180;
    const ex = Math.cos(rad);
    const ez = Math.sin(rad);
    const fx = -Math.sin(rad);
    const fz = Math.cos(rad);
    return (w / 2) * Math.abs(ux * ex + uz * ez) + (l / 2) * Math.abs(ux * fx + uz * fz);
  };

  const rA = supportRadius(aw, al, aRotDeg);
  const rB = supportRadius(bw, bl, bRotDeg);
  return Number(Math.max(0, centerDist - rA - rB).toFixed(1));
}

/**
 * Computes complete multi-building complex metrics:
 * - Legal mutual spacing (H/2 & min 6.0 m between all pairs)
 * - Mutual winter/summer shadows between buildings
 * - Combined GUP Zadar k_ig / k_is on the shared parcel
 * - Combined investor P&L (construction volume efficiency + shared access road + total revenue & ROI)
 */
export function evaluateComplexMasterplan(
  config: BuildingConfig,
  primaryBom: BomReport,
  primaryInvestor: InvestorFeasibilityReport,
): ComplexRollupReport {
  const storyStep = config.floorHeightM + config.slabThicknessMm / 1000;
  const roofExtra = config.roofShape === 'flat' ? 0.55 : 2.1;
  const primaryFootprint = config.widthM * config.lengthM;
  const primaryGross = Math.max(1, primaryBom.grossAreaM2);
  const primaryCostPerGrossM2 = primaryBom.grandTotalEur / primaryGross;
  const primaryRevPerNkpM2 =
    primaryInvestor.totalRevenueEur / Math.max(1, primaryInvestor.totalSaleableNkpM2);
  const primaryNkpRatio = primaryInvestor.totalSaleableNkpM2 / primaryGross;

  const isMulti = Boolean(config.multiUnit?.enabled);
  const primaryUnits = isMulti ? Math.max(1, (config.multiUnit?.unitsPerFloor ?? 2) * config.floors) : 1;

  const buildings: ComplexBuildingNode[] = [
    {
      id: 'primary',
      name: isMulti ? 'Zgrada A (Glavna)' : 'Vila A (Glavna)',
      isPrimary: true,
      offsetX: 0,
      offsetZ: 0,
      rotationDeg: 0,
      widthM: config.widthM,
      lengthM: config.lengthM,
      floors: config.floors,
      heightM: Number((config.floors * storyStep + roofExtra).toFixed(1)),
      hasPool: Boolean(config.hasPool),
      facadeColorHex: config.facadeColorHex,
      footprintM2: Math.round(primaryFootprint),
      grossAreaM2: Math.round(primaryGross),
      saleableNkpM2: Number(primaryInvestor.totalSaleableNkpM2.toFixed(1)),
      unitCount: primaryUnits,
      estConstructionEur: primaryBom.grandTotalEur,
      estRevenueEur: primaryInvestor.totalRevenueEur,
    },
  ];

  const companions = config.complexBuildings ?? [];
  for (const c of companions) {
    const fp = c.widthM * c.lengthM;
    const gross = fp * c.floors;
    const nkp = Number((gross * Math.max(0.72, Math.min(0.92, primaryNkpRatio))).toFixed(1));
    const poolCostAdj = c.hasPool && !config.hasPool ? 42000 : !c.hasPool && config.hasPool ? -38000 : 0;
    const estCost = Math.max(60000, Math.round(gross * primaryCostPerGrossM2 + poolCostAdj));
    const estRev = Math.round(nkp * primaryRevPerNkpM2 + (c.hasPool && !config.hasPool ? 48000 : 0));
    const uCount = isMulti ? Math.max(1, (c.unitsPerFloor ?? config.multiUnit?.unitsPerFloor ?? 2) * c.floors) : 1;

    buildings.push({
      id: c.id,
      name: c.name,
      isPrimary: false,
      offsetX: c.offsetX,
      offsetZ: c.offsetZ,
      rotationDeg: c.rotationDeg,
      widthM: c.widthM,
      lengthM: c.lengthM,
      floors: c.floors,
      heightM: Number((c.floors * storyStep + roofExtra).toFixed(1)),
      hasPool: Boolean(c.hasPool),
      facadeColorHex: c.facadeColorHex,
      footprintM2: Math.round(fp),
      grossAreaM2: Math.round(gross),
      saleableNkpM2: nkp,
      unitCount: uCount,
      estConstructionEur: estCost,
      estRevenueEur: estRev,
    });
  }

  // Pairwise H/2 legal mutual spacing checks (Croatian GUP Zadar standard: >= max(6.0m, (H_a + H_b)/2))
  const spacingChecks: MutualSpacingCheck[] = [];
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      const a = buildings[i];
      const b = buildings[j];
      const centerDistanceM = Number(Math.hypot(b.offsetX - a.offsetX, b.offsetZ - a.offsetZ).toFixed(1));
      const clearGapM = orientedBoxClearGapM(
        a.offsetX,
        a.offsetZ,
        a.widthM,
        a.lengthM,
        a.rotationDeg,
        b.offsetX,
        b.offsetZ,
        b.widthM,
        b.lengthM,
        b.rotationDeg,
      );
      const requiredGapM = Number(Math.max(6.0, (a.heightM + b.heightM) / 2).toFixed(1));
      const status: 'pass' | 'warning' | 'error' =
        clearGapM >= requiredGapM
          ? 'pass'
          : clearGapM >= requiredGapM - 0.8
            ? 'warning'
            : 'error';
      const note =
        status === 'pass'
          ? `Razmak ${clearGapM} m zadovoljava GUP (≥ ${requiredGapM} m / H/2).`
          : `Nedovoljan razmak ${clearGapM} m (zakonski min. ${requiredGapM} m za visine ${a.heightM}m / ${b.heightM}m).`;

      spacingChecks.push({
        id: `${a.id}-${b.id}`,
        buildingAId: a.id,
        buildingAName: a.name,
        buildingBId: b.id,
        buildingBName: b.name,
        ax: a.offsetX,
        az: a.offsetZ,
        bx: b.offsetX,
        bz: b.offsetZ,
        centerDistanceM,
        clearGapM,
        requiredGapM,
        status,
        note,
      });
    }
  }

  // Mutual shadow checks between buildings in Summer & Winter (09h, 12h, 15h, 17h)
  const mutualShadows: MutualShadowFinding[] = [];
  const checkHours = [9, 12, 15, 17];
  for (const season of ['winter', 'summer'] as const) {
    for (let i = 0; i < buildings.length; i++) {
      for (let j = 0; j < buildings.length; j++) {
        if (i === j) continue;
        const caster = buildings[i];
        const recv = buildings[j];
        const shadedHours: number[] = [];

        for (const hr of checkHours) {
          const sol = computeSolarState(hr, season, config.climateZone, 36, config.siteLocation);
          if (sol.elevationDeg <= 4) continue;
          // Sun direction in local XZ is (sol.position[0], sol.position[2]); shadow points opposite!
          const sx = -sol.position[0];
          const sz = -sol.position[2];
          const sLen = Math.hypot(sx, sz);
          if (sLen < 0.01) continue;
          const ux = sx / sLen;
          const uz = sz / sLen;

          const shadowReach = caster.heightM / Math.tan((sol.elevationDeg * Math.PI) / 180);
          // Vector from caster to receiver's south terrace/pool
          const rx = recv.offsetX - caster.offsetX;
          const rz = recv.offsetZ + recv.lengthM * 0.45 - caster.offsetZ;
          const projAlongShadow = rx * ux + rz * uz;
          const perpDist = Math.abs(rx * -uz + rz * ux);

          if (
            projAlongShadow > 2 &&
            projAlongShadow <= shadowReach + recv.lengthM * 0.3 &&
            perpDist < (caster.widthM + recv.widthM) * 0.42
          ) {
            shadedHours.push(hr);
          }
        }

        if (shadedHours.length > 0) {
          mutualShadows.push({
            casterName: caster.name,
            receiverName: recv.name,
            seasonLabel: season === 'winter' ? 'Zima' : 'Ljeto',
            hoursText: shadedHours.map((h) => `${h}:00`).join(', '),
            severity: season === 'summer' || shadedHours.length >= 2 ? 'warning' : 'info',
          });
        }
      }
    }
  }

  const totalFootprintM2 = buildings.reduce((s, b) => s + b.footprintM2, 0);
  const totalGrossAreaM2 = buildings.reduce((s, b) => s + b.grossAreaM2, 0);
  const totalSaleableNkpM2 = Number(buildings.reduce((s, b) => s + b.saleableNkpM2, 0).toFixed(1));
  const totalUnits = buildings.reduce((s, b) => s + b.unitCount, 0);

  // Parcel size: use real site parcel if set (or scale sensibly to complex footprint)
  const minParcelW = config.siteLocation?.parcelWidthM ?? Math.max(46, Math.round(Math.sqrt(totalFootprintM2 * 4.2)));
  const minParcelD = config.siteLocation?.parcelDepthM ?? Math.max(42, Math.round(Math.sqrt(totalFootprintM2 * 3.8)));
  const parcelAreaM2 = Math.round(minParcelW * minParcelD);

  const kigLimit = 0.35;
  const kisLimit = 1.2;
  const kig = Number((totalFootprintM2 / Math.max(100, parcelAreaM2)).toFixed(2));
  const kis = Number((totalGrossAreaM2 / Math.max(100, parcelAreaM2)).toFixed(2));

  // Financial Rollup
  const buildingCount = buildings.length;
  const volumeDiscountPct = buildingCount >= 3 ? 5.5 : buildingCount === 2 ? 3.5 : 0;
  const rawConstrSum = buildings.reduce((s, b) => s + b.estConstructionEur, 0);
  const totalConstructionAndPermitsEur = Math.round(rawConstrSum * (1 - volumeDiscountPct / 100));
  // Shared internal access road, lighting, common gates & utility trenching for multi-building complex
  const sharedInfrastructureEur = buildingCount > 1 ? Math.round((buildingCount - 1) * 26000) : 0;
  const landCostEur = primaryInvestor.landCostEur;
  const totalRevenueEur = buildings.reduce((s, b) => s + b.estRevenueEur, 0);

  const financingPct = config.multiUnit?.financingAndContingencyPct ?? 4.5;
  const marketingPct = config.multiUnit?.marketingFeePct ?? 3.0;
  const softCosts =
    Math.round((totalConstructionAndPermitsEur + sharedInfrastructureEur + landCostEur) * (financingPct / 100)) +
    Math.round(totalRevenueEur * (marketingPct / 100));

  const totalInvestmentEur =
    landCostEur + totalConstructionAndPermitsEur + sharedInfrastructureEur + softCosts;
  const grossProfitEur = totalRevenueEur - totalInvestmentEur;
  const taxRate = totalRevenueEur > 1000000 ? 0.18 : 0.1;
  const netProfitEur = grossProfitEur > 0 ? Math.round(grossProfitEur * (1 - taxRate)) : grossProfitEur;
  const roiPct = Number(((grossProfitEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));
  const profitMarginPct = Number(((grossProfitEur / Math.max(1, totalRevenueEur)) * 100).toFixed(1));

  return {
    buildings,
    buildingCount,
    totalFootprintM2,
    totalGrossAreaM2,
    totalSaleableNkpM2,
    totalUnits,
    parcelAreaM2,
    kig,
    kigLimit,
    kigPass: kig <= kigLimit,
    kis,
    kisLimit,
    kisPass: kis <= kisLimit,
    spacingChecks,
    allSpacingPass: spacingChecks.every((c) => c.status !== 'error'),
    mutualShadows: mutualShadows.slice(0, 6),
    landCostEur,
    sharedInfrastructureEur,
    volumeDiscountPct,
    totalConstructionAndPermitsEur,
    totalInvestmentEur,
    totalRevenueEur,
    grossProfitEur,
    netProfitEur,
    roiPct,
    profitMarginPct,
  };
}

export interface ZadarComplexPreset {
  id: string;
  name: string;
  subtitle: string;
  parcelWidthM: number;
  parcelDepthM: number;
  recommendedLandCostEur: number;
  companions: (primary: BuildingConfig) => ComplexBuildingInstance[];
}

export const ZADAR_COMPLEX_PRESETS: ZadarComplexPreset[] = [
  {
    id: 'kozino_3_villas',
    name: '3 Luksuzne vile — Kožino (2.100 m²)',
    subtitle: '3 vile s bazenima u kaskadnom rasporedu za otvoren pogled na more i razmak ≥ 7 m',
    parcelWidthM: 52,
    parcelDepthM: 40,
    recommendedLandCostEur: 460000,
    companions: (p) => [
      {
        id: 'comp-b',
        name: 'Vila B (Središnja)',
        offsetX: Math.round(p.widthM + 7.5),
        offsetZ: 3.5,
        rotationDeg: 0,
        widthM: p.widthM,
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: true,
        facadeColorHex: '#e6dfd3',
      },
      {
        id: 'comp-c',
        name: 'Vila C (Zapadna)',
        offsetX: -Math.round(p.widthM + 7.5),
        offsetZ: -3.0,
        rotationDeg: 0,
        widthM: Math.max(9, p.widthM - 1),
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: true,
        facadeColorHex: '#f1eee8',
      },
    ],
  },
  {
    id: 'sukosan_2_apartments',
    name: '2 Urbane zgrade — Sukošan / Bili Brig (2.400 m²)',
    subtitle: '2 stambene zgrade s paralelnim ulazima, zajedničkim putem i optimalnim H/2 razmakom',
    parcelWidthM: 56,
    parcelDepthM: 44,
    recommendedLandCostEur: 540000,
    companions: (p) => [
      {
        id: 'comp-b',
        name: 'Zgrada B (Istok)',
        offsetX: Math.round(p.widthM + Math.max(9.5, p.floors * 3.1)),
        offsetZ: 0,
        rotationDeg: 0,
        widthM: p.widthM,
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: p.hasPool,
        facadeColorHex: '#dcd9d0',
        unitsPerFloor: p.multiUnit?.unitsPerFloor,
      },
    ],
  },
  {
    id: 'privlaka_4_villas',
    name: '4 Vile u naselju — Privlaka / Diklo (2.800 m²)',
    subtitle: '2×2 kaskadni raspored 4 vile s privatnim pristupnim putem u sredini',
    parcelWidthM: 54,
    parcelDepthM: 52,
    recommendedLandCostEur: 620000,
    companions: (p) => [
      {
        id: 'comp-b',
        name: 'Vila B (SI)',
        offsetX: Math.round(p.widthM + 7.5),
        offsetZ: 0,
        rotationDeg: 0,
        widthM: p.widthM,
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: true,
        facadeColorHex: '#e8e2d7',
      },
      {
        id: 'comp-c',
        name: 'Vila C (JZ)',
        offsetX: 0,
        offsetZ: Math.round(p.lengthM + 11.5),
        rotationDeg: 0,
        widthM: p.widthM,
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: true,
        facadeColorHex: '#f4f1ea',
      },
      {
        id: 'comp-d',
        name: 'Vila D (JI)',
        offsetX: Math.round(p.widthM + 7.5),
        offsetZ: Math.round(p.lengthM + 11.5),
        rotationDeg: 0,
        widthM: p.widthM,
        lengthM: p.lengthM,
        floors: p.floors,
        hasPool: true,
        facadeColorHex: '#dfd8cc',
      },
    ],
  },
];

export function exportComplexMasterplanPdf(
  config: BuildingConfig,
  rollup: ComplexRollupReport,
  zadarZone: ZadarZoneId,
  renderImageDataUrl?: string | null,
): void {
  const win = window.open('', '_blank', 'width=1080,height=840');
  if (!win) return;

  const zoneInfo = ZADAR_ZONES[zadarZone];
  const bldgRows = rollup.buildings
    .map(
      (b) => `<tr>
        <td><strong>${b.name}</strong></td>
        <td style="text-align:right">${b.widthM}×${b.lengthM} m · ${b.floors} et. (${b.heightM} m)</td>
        <td style="text-align:right">${b.grossAreaM2} m²</td>
        <td style="text-align:right"><strong>${b.saleableNkpM2} m²</strong></td>
        <td style="text-align:right">${b.unitCount}</td>
        <td style="text-align:right">${b.estConstructionEur.toLocaleString('hr-HR')} €</td>
        <td style="text-align:right;font-weight:600">${b.estRevenueEur.toLocaleString('hr-HR')} €</td>
      </tr>`,
    )
    .join('');

  const spacingRows = rollup.spacingChecks
    .map(
      (s) => `<tr>
        <td>${s.buildingAName} ↔ ${s.buildingBName}</td>
        <td style="text-align:right"><strong>${s.clearGapM} m</strong></td>
        <td style="text-align:right">≥ ${s.requiredGapM} m</td>
        <td style="font-weight:700;color:${s.status === 'pass' ? '#15803d' : s.status === 'warning' ? '#b45309' : '#b91c1c'}">${s.status === 'pass' ? 'ZADOVOLJAVA' : s.status === 'warning' ? 'GRANIČNO' : 'NE ZADOVOLJAVA'}</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Investitorski elaborat naselja — ${config.projectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 28px; line-height: 1.42; }
      h1 { font-size: 20px; margin: 0 0 4px; }
      h2 { font-size: 13px; border-bottom: 2px solid #141413; padding-bottom: 4px; margin-top: 22px; text-transform: uppercase; letter-spacing: 0.05em; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
      .card { border: 1px solid #d6d3cb; border-radius: 5px; padding: 10px 12px; background: #faf9f6; }
      .card label { font-size: 9.5px; color: #53524d; display: block; text-transform: uppercase; }
      .card strong { font-size: 16px; display: block; margin-top: 2px; }
      table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
      th, td { border-bottom: 1px solid #e5e2da; padding: 6px 7px; text-align: left; }
      th { background: #f3f1eb; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>MASTERPLAN NASELJA (${rollup.buildingCount} OBJEKTA) — ${config.projectName}</h1>
        <div style="color:#53524d;font-size:12px">${zoneInfo.name} · Parcela ${rollup.parcelAreaM2} m² · k_ig ${rollup.kig} (≤ ${rollup.kigLimit}) · k_is ${rollup.kis} (≤ ${rollup.kisLimit}) · Ukupno ${rollup.totalUnits} jedinica</div>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    ${
      renderImageDataUrl
        ? `<div style="margin:14px 0;border:1px solid #d6d3cb;border-radius:5px;overflow:hidden"><img src="${renderImageDataUrl}" style="width:100%;max-height:320px;object-fit:cover;display:block" /></div>`
        : ''
    }

    <div class="grid">
      <div class="card"><label>Ukupni prihod kompleksa</label><strong>${rollup.totalRevenueEur.toLocaleString('hr-HR')} €</strong><small>${rollup.totalSaleableNkpM2} m² NKP</small></div>
      <div class="card"><label>Ukupna investicija</label><strong>${rollup.totalInvestmentEur.toLocaleString('hr-HR')} €</strong><small>Ušteda serije: -${rollup.volumeDiscountPct}%</small></div>
      <div class="card"><label>Bruto dobit / ROI</label><strong style="color:${rollup.grossProfitEur >= 0 ? '#15803d' : '#b91c1c'}">${rollup.grossProfitEur.toLocaleString('hr-HR')} €</strong><small>ROI ${rollup.roiPct}% · Marža ${rollup.profitMarginPct}%</small></div>
      <div class="card"><label>Neto dobit (nakon poreza)</label><strong style="color:${rollup.netProfitEur >= 0 ? '#15803d' : '#b91c1c'}">${rollup.netProfitEur.toLocaleString('hr-HR')} €</strong><small>Zajednička infra: ${rollup.sharedInfrastructureEur.toLocaleString('hr-HR')} €</small></div>
    </div>

    <h2>1. Popis objekata u kompleksu</h2>
    <table>
      <thead><tr><th>Objekt</th><th style="text-align:right">Gabariti</th><th style="text-align:right">BGP</th><th style="text-align:right">Prodajni NKP</th><th style="text-align:right">Jed.</th><th style="text-align:right">Gradnja (procj.)</th><th style="text-align:right">Prihod prodaje</th></tr></thead>
      <tbody>${bldgRows}</tbody>
    </table>

    <h2>2. Provjera zakonskih razmaka između zgrada (GUP H/2)</h2>
    <table>
      <thead><tr><th>Par objekata</th><th style="text-align:right">Stvarni razmak</th><th style="text-align:right">GUP minimum</th><th>Status</th></tr></thead>
      <tbody>${spacingRows}</tbody>
    </table>
  </body>
  </html>`);
  win.document.close();
}
