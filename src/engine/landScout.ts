import { SOIL_CLASSES } from '../data/materials';
import type { BuildingConfig, SoilClassId, ZadarZoneId } from '../types/building';
import { ZADAR_ZONES } from './bom';
import {
  buildFallbackElevationGrid,
  computeSeaMetrics,
  ZADAR_SITE_PRESETS,
} from './geolocation';
import { ZADAR_SALE_PRICE_BENCHMARKS } from './investor';

export type SeaViewTier = 'panoramic' | 'partial' | 'none';

export interface LandScoutCandidate {
  id: string;
  name: string;
  cadastralMunicipality: string;
  parcelNumber: string;
  lat: number;
  lng: number;
  zadarZone: ZadarZoneId;
  parcelAreaM2: number;
  askingPriceEurM2: number;
  slopeDeg: number;
  soilClass: SoilClassId;
  distanceToSeaKm: number;
  elevationM: number;
  seaViewTier: SeaViewTier;
  targetFloors: number; // 2..6
  expectedSalePriceEurM2: number;
}

export interface EvaluatedLandCandidate {
  candidate: LandScoutCandidate;
  askingTotalEur: number;
  maxFootprintM2: number;
  maxGrossBgpM2: number;
  estimatedUnits: number;
  saleableNkpM2: number;
  buildingVolumeM3: number;
  municipalAndWaterFeesEur: number;
  excavationAndSitePrepEur: number;
  constructionWithVatEur: number;
  totalInvestmentEur: number;
  apartmentsAndParkingRevenueEur: number;
  grossProfitEur: number;
  netProfitEur: number;
  roiPct: number;
  marginPct: number;
  /** Residual Land Value: max EUR/m² you can pay for this land and still achieve 22% ROI! */
  maxJustifiedLandEurM2: number;
  landDealDeltaEurM2: number; // positive = bargain, negative = overpriced
  /** Overall investor score 0..100 */
  score: number;
  verdictNote: string;
}

export function createDefaultLandScoutCandidates(): LandScoutCandidate[] {
  const diklo = ZADAR_SITE_PRESETS[0];
  const biliBrig = ZADAR_SITE_PRESETS[2];
  const sukosan = ZADAR_SITE_PRESETS[5];

  return [
    {
      id: 'land-1',
      name: diklo.name,
      cadastralMunicipality: diklo.cadastralMunicipality,
      parcelNumber: diklo.parcelNumber,
      lat: diklo.lat,
      lng: diklo.lng,
      zadarZone: 'zadar_1',
      parcelAreaM2: 680,
      askingPriceEurM2: 345,
      slopeDeg: 7.5,
      soilClass: 'A',
      distanceToSeaKm: 0.45,
      elevationM: 22,
      seaViewTier: 'panoramic',
      targetFloors: 3,
      expectedSalePriceEurM2: 4650,
    },
    {
      id: 'land-2',
      name: biliBrig.name,
      cadastralMunicipality: biliBrig.cadastralMunicipality,
      parcelNumber: biliBrig.parcelNumber,
      lat: biliBrig.lat,
      lng: biliBrig.lng,
      zadarZone: 'zadar_2',
      parcelAreaM2: 920,
      askingPriceEurM2: 215,
      slopeDeg: 9.0,
      soilClass: 'A',
      distanceToSeaKm: 1.85,
      elevationM: 54,
      seaViewTier: 'partial',
      targetFloors: 4,
      expectedSalePriceEurM2: 3800,
    },
    {
      id: 'land-3',
      name: sukosan.name,
      cadastralMunicipality: sukosan.cadastralMunicipality,
      parcelNumber: sukosan.parcelNumber,
      lat: sukosan.lat,
      lng: sukosan.lng,
      zadarZone: 'zadar_county',
      parcelAreaM2: 840,
      askingPriceEurM2: 175,
      slopeDeg: 4.0,
      soilClass: 'B',
      distanceToSeaKm: 0.65,
      elevationM: 14,
      seaViewTier: 'panoramic',
      targetFloors: 3,
      expectedSalePriceEurM2: 3550,
    },
  ];
}

export function createCandidateFromActiveSite(
  id: string,
  config: BuildingConfig,
  zadarZone: ZadarZoneId,
): LandScoutCandidate {
  const site = config.siteLocation;
  const zone = site?.detectedZadarZone ?? zadarZone;
  const bench = ZADAR_SALE_PRICE_BENCHMARKS[zone];
  const area = site
    ? Math.round(site.parcelWidthM * site.parcelDepthM)
    : 750;
  const defaultAsk =
    zone === 'zadar_1' ? 350 : zone === 'zadar_2' ? 225 : zone === 'zadar_3' ? 185 : 165;

  return {
    id,
    name: site?.name ?? config.projectName,
    cadastralMunicipality: site?.cadastralMunicipality ?? 'k.o. Zadar',
    parcelNumber: site?.parcelNumber ?? '1024/1',
    lat: site?.lat ?? 44.131,
    lng: site?.lng ?? 15.225,
    zadarZone: zone,
    parcelAreaM2: area,
    askingPriceEurM2: defaultAsk,
    slopeDeg: site?.realSlopeDeg ?? config.terrainSlopeDeg,
    soilClass: config.soilClass,
    distanceToSeaKm: site?.distanceToSeaKm ?? 1.2,
    elevationM: site?.elevationM ?? 20,
    seaViewTier: site?.hasSeaView ? 'panoramic' : 'partial',
    targetFloors: Math.max(2, Math.min(6, config.floors)),
    expectedSalePriceEurM2: bench.avgEurM2,
  };
}

/**
 * Evaluates a candidate Zadar County land plot under real GUP Zadar limits (k_ig 0.35, k_is 1.20),
 * Zadar municipal & water contributions, karst excavation cost, turnkey construction cost,
 * expected revenue, Net Profit, ROI % and Residual Land Value (max fair price for 22% ROI)!
 */
export function evaluateLandCandidate(cand: LandScoutCandidate): EvaluatedLandCandidate {
  const zoneInfo = ZADAR_ZONES[cand.zadarZone];
  const soil = SOIL_CLASSES[cand.soilClass];
  const askingTotalEur = Math.round(cand.parcelAreaM2 * cand.askingPriceEurM2);

  // GUP Zadar max envelope (k_ig <= 0.35, k_is <= 1.20)
  const kigLimit = 0.35;
  const kisLimit = 1.2;
  const maxFootprintByKig = cand.parcelAreaM2 * kigLimit;
  const maxGrossByKis = cand.parcelAreaM2 * kisLimit;

  const floors = Math.max(1, Math.min(6, cand.targetFloors));
  const maxGrossBgpM2 = Math.round(Math.min(maxFootprintByKig * floors, maxGrossByKis));
  const maxFootprintM2 = Math.round(Math.min(maxFootprintByKig, maxGrossBgpM2 / floors));

  // Net saleable NKP ratio (~79% of above-ground BGP for multi-unit with balconies, ~84% for 2-floor villas)
  const nkpRatio = floors >= 3 ? 0.79 : 0.84;
  const saleableNkpM2 = Number((maxGrossBgpM2 * nkpRatio).toFixed(1));
  const estimatedUnits = Math.max(1, Math.round(saleableNkpM2 / 72));
  const needsElevator = floors >= 4;
  const needsUndergroundGarage = floors >= 3 && estimatedUnits >= 5;
  const garageAreaM2 = needsUndergroundGarage ? Math.round(maxFootprintM2 * 1.15) : 0;

  // Volume for Zadar municipal & water contribution
  const buildingVolumeM3 = Math.round(maxGrossBgpM2 * 3.15 + garageAreaM2 * 2.85);
  const municipalAndWaterFeesEur = Math.round(
    buildingVolumeM3 * (zoneInfo.municipalFeeEurM3 + zoneInfo.waterFeeEurM3),
  );

  // Karst Excavation & Slope Retaining Cost (real Zadar Klasa A pikamer 52 €/m³ vs B/C/D!)
  const slopeDepthAdd = Math.tan((Math.min(25, cand.slopeDeg) * Math.PI) / 180) * 6.5;
  const excDepthM = (needsUndergroundGarage ? 3.2 : 1.1) + slopeDepthAdd * 0.5;
  const excVolumeM3 = Math.round((maxFootprintM2 + 35) * excDepthM);
  const retainingWallEur = cand.slopeDeg >= 8 ? Math.round(cand.slopeDeg * 2400) : 0;
  const excavationAndSitePrepEur = Math.round(
    (excVolumeM3 * soil.excavationEurM3 + retainingWallEur) * 1.25,
  );

  // Zadar 2025/2026 Turnkey Construction Cost (incl. VAT 25%) + Lift + Underground Garage + Permits/Utilities
  const baseTurnkeyEurM2 =
    (floors >= 4 ? 1680 : 1560) * zoneInfo.laborIndex;
  const liftWithVatEur = needsElevator ? Math.round((28500 + (floors + 1) * 4200) * 1.25) : 0;
  const garageWithVatEur = needsUndergroundGarage ? Math.round(garageAreaM2 * 760 * 1.25) : 0;
  const designAndUtilitiesWithVatEur = Math.round(
    (Math.max(6000, maxGrossBgpM2 * 38) + estimatedUnits * 1950 + 3500) * 1.25,
  );

  const constructionWithVatEur = Math.round(
    maxGrossBgpM2 * baseTurnkeyEurM2 +
      excavationAndSitePrepEur * 0.45 + // incremental karst/slope surcharge above baseline flat earth
      liftWithVatEur +
      garageWithVatEur +
      designAndUtilitiesWithVatEur,
  );

  // Revenue (apartments + parking spots)
  const parkingSpaces = Math.ceil(estimatedUnits * 1.5);
  const parkingRevenueEur = needsUndergroundGarage
    ? Math.round(parkingSpaces * 0.75) * 22000 + Math.round(parkingSpaces * 0.25) * 10000
    : parkingSpaces * 9500;
  const apartmentsAndParkingRevenueEur = Math.round(
    saleableNkpM2 * cand.expectedSalePriceEurM2 + parkingRevenueEur,
  );

  // Soft costs: financing 4.5% + marketing/agency 3%
  const baseDevNoLand = constructionWithVatEur + municipalAndWaterFeesEur;
  const financingEur = Math.round((askingTotalEur + baseDevNoLand) * 0.045);
  const marketingEur = Math.round(apartmentsAndParkingRevenueEur * 0.03);

  const totalInvestmentEur = askingTotalEur + baseDevNoLand + financingEur + marketingEur;
  const grossProfitEur = apartmentsAndParkingRevenueEur - totalInvestmentEur;
  const taxRate = apartmentsAndParkingRevenueEur > 1_000_000 ? 0.18 : 0.1;
  const netProfitEur =
    grossProfitEur > 0 ? Math.round(grossProfitEur * (1 - taxRate)) : grossProfitEur;
  const roiPct = Number(((grossProfitEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));
  const marginPct = Number(
    ((grossProfitEur / Math.max(1, apartmentsAndParkingRevenueEur)) * 100).toFixed(1),
  );

  // Residual Land Value for 22% target ROI:
  // Revenue / 1.22 = MaxTotalInvestment => MaxLand * 1.045 = MaxTotalInv - baseDevNoLand*1.045 - marketingEur
  const targetMaxTotalInv = apartmentsAndParkingRevenueEur / 1.22;
  const maxJustifiedLandTotal = Math.max(
    0,
    (targetMaxTotalInv - baseDevNoLand * 1.045 - marketingEur) / 1.045,
  );
  const maxJustifiedLandEurM2 = Math.round(maxJustifiedLandTotal / Math.max(1, cand.parcelAreaM2));
  const landDealDeltaEurM2 = maxJustifiedLandEurM2 - cand.askingPriceEurM2;

  // Composite Score (0..100): ROI (45%) + Net Profit scale (25%) + Sea View/Location (15%) + Deal Discount vs RLV (15%)
  const roiScore = Math.max(0, Math.min(45, (roiPct / 30) * 45));
  const profitScore = Math.max(0, Math.min(25, (netProfitEur / 450000) * 25));
  const seaScore =
    cand.seaViewTier === 'panoramic' ? 15 : cand.seaViewTier === 'partial' ? 9 : 4;
  const rlvScore = Math.max(0, Math.min(15, ((landDealDeltaEurM2 + 80) / 160) * 15));
  const score = Math.round(roiScore + profitScore + seaScore + rlvScore);

  let verdictNote = '';
  if (landDealDeltaEurM2 >= 25) {
    verdictNote = `Odlična kupnja — cijena je ${landDealDeltaEurM2} €/m² ispod max. granice za 22% ROI.`;
  } else if (landDealDeltaEurM2 >= -15) {
    verdictNote = `Realna tržišna cijena — ciljaj pregovor oko ${maxJustifiedLandEurM2} €/m².`;
  } else {
    verdictNote = `Zemljište je preskupo za ${Math.abs(landDealDeltaEurM2)} €/m² — spusti cijenu na ≤ ${maxJustifiedLandEurM2} €/m²!`;
  }

  return {
    candidate: cand,
    askingTotalEur,
    maxFootprintM2,
    maxGrossBgpM2,
    estimatedUnits,
    saleableNkpM2,
    buildingVolumeM3,
    municipalAndWaterFeesEur,
    excavationAndSitePrepEur,
    constructionWithVatEur,
    totalInvestmentEur,
    apartmentsAndParkingRevenueEur,
    grossProfitEur,
    netProfitEur,
    roiPct,
    marginPct,
    maxJustifiedLandEurM2,
    landDealDeltaEurM2,
    score,
    verdictNote,
  };
}

export function buildSiteConfigFromLandCandidate(cand: LandScoutCandidate) {
  const side = Math.round(Math.sqrt(cand.parcelAreaM2));
  const sea = computeSeaMetrics(cand.lat, cand.lng, cand.elevationM);
  return {
    name: cand.name,
    cadastralMunicipality: cand.cadastralMunicipality,
    parcelNumber: cand.parcelNumber,
    lat: cand.lat,
    lng: cand.lng,
    elevationM: cand.elevationM,
    realSlopeDeg: cand.slopeDeg,
    slopeAspectDeg: sea.seaBearingDeg,
    buildingRotationDeg: Math.round(((sea.seaBearingDeg - 180 + 360) % 360) / 5) * 5,
    parcelWidthM: side,
    parcelDepthM: Math.max(16, Math.round(cand.parcelAreaM2 / Math.max(12, side))),
    setbackM: 3.0,
    roadSetbackM: 5.0,
    seaBearingDeg: sea.seaBearingDeg,
    distanceToSeaKm: cand.distanceToSeaKm,
    hasSeaView: cand.seaViewTier !== 'none',
    detectedZadarZone: cand.zadarZone,
    elevationGrid: buildFallbackElevationGrid(cand.slopeDeg, sea.seaBearingDeg),
    showNeighborsIn3D: true,
    terrainTextureMode: 'orthophoto' as const,
    orthophotoOpacity: 0.95,
  };
}

export function exportLandScoutPdf(evaluated: EvaluatedLandCandidate[]): void {
  const win = window.open('', '_blank', 'width=1120,height=840');
  if (!win) return;

  const sorted = [...evaluated].sort((a, b) => b.score - a.score);
  const winnerId = sorted[0]?.candidate.id;

  const headers = evaluated
    .map(
      (ev) =>
        `<th style="text-align:right;${ev.candidate.id === winnerId ? 'background:#ecfdf5;color:#15803d' : ''}">
          ${ev.candidate.id === winnerId ? '🏆 ' : ''}${ev.candidate.name}<br/>
          <small style="font-weight:400;color:#53524d">${ev.candidate.cadastralMunicipality}, k.č. ${ev.candidate.parcelNumber} · Skor ${ev.score}/100</small>
        </th>`,
    )
    .join('');

  const row = (label: string, fn: (ev: EvaluatedLandCandidate) => string, bold = false) =>
    `<tr style="${bold ? 'background:#f3f1eb;font-weight:700' : ''}">
      <td>${label}</td>
      ${evaluated.map((ev) => `<td style="text-align:right">${fn(ev)}</td>`).join('')}
    </tr>`;

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Land Scout — Usporedba zemljišta u Zadarskoj županiji</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 28px; line-height: 1.45; }
      h1 { font-size: 20px; margin: 0 0 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 16px; }
      th, td { border-bottom: 1px solid #e2dfd7; padding: 7px 8px; text-align: left; }
      th { background: #f3f1eb; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>LAND SCOUT — USPOREDBA ZEMLJIŠTA PRIJE KUPNJE (ZADAR)</h1>
        <div style="color:#53524d;font-size:12px">Usporedni investitorski elaborat isplativosti parcela (GUP Zadar k_ig ≤ 0.35 / k_is ≤ 1.20 · Residual Land Value za 22% ROI)</div>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    <table>
      <thead><tr><th>Pokazatelj</th>${headers}</tr></thead>
      <tbody>
        ${row('Površina parcele', (e) => `${e.candidate.parcelAreaM2} m²`)}
        ${row('Tražena cijena zemljišta', (e) => `${e.askingTotalEur.toLocaleString('hr-HR')} € (${e.candidate.askingPriceEurM2} €/m²)`)}
        ${row('Maks. isplativa cijena zemljišta (22% ROI)', (e) => `<strong>${e.maxJustifiedLandEurM2} €/m²</strong> (${e.landDealDeltaEurM2 >= 0 ? '+' : ''}${e.landDealDeltaEurM2} €/m²)`, true)}
        ${row('Maks. dopušteni BGP / Prodajni NKP', (e) => `${e.maxGrossBgpM2} m² BGP · <strong>${e.saleableNkpM2} m² NKP</strong> (${e.estimatedUnits} st.)`)}
        ${row('Komunalni + vodni doprinos (Zadar)', (e) => `${e.municipalAndWaterFeesEur.toLocaleString('hr-HR')} €`)}
        ${row('Iskop u kršu & nagib terena', (e) => `${e.excavationAndSitePrepEur.toLocaleString('hr-HR')} € (Klasa ${e.candidate.soilClass}, ${e.candidate.slopeDeg}°)`)}
        ${row('Udaljenost od mora & pogled', (e) => `${e.candidate.distanceToSeaKm} km · ${e.candidate.seaViewTier === 'panoramic' ? 'Panoramski' : e.candidate.seaViewTier === 'partial' ? 'Djelomičan' : 'Zaleđe'}`)}
        ${row('Očekivana prodajna cijena / Ukupni prihod', (e) => `${e.apartmentsAndParkingRevenueEur.toLocaleString('hr-HR')} € (${e.candidate.expectedSalePriceEurM2} €/m²)`)}
        ${row('Ukupna investicija', (e) => `${e.totalInvestmentEur.toLocaleString('hr-HR')} €`)}
        ${row('BRUTO DOBIT / ROI %', (e) => `${e.grossProfitEur.toLocaleString('hr-HR')} € · <strong>ROI ${e.roiPct}%</strong>`, true)}
        ${row('NETO DOBIT (nakon poreza)', (e) => `<strong style="color:${e.netProfitEur >= 0 ? '#15803d' : '#b91c1c'}">${e.netProfitEur.toLocaleString('hr-HR')} €</strong>`, true)}
        ${row('Preporuka investitoru', (e) => `<small>${e.verdictNote}</small>`)}
      </tbody>
    </table>
  </body>
  </html>`);
  win.document.close();
}
