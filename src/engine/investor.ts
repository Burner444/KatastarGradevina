import type {
  BomReport,
  BuildingConfig,
  MultiUnitConfig,
  ZadarZoneId,
} from '../types/building';
import { ZADAR_ZONES } from './bom';

export interface ApartmentUnitRow {
  code: string; // S1, S2...
  floorIndex: number; // 0 = Prizemlje, 1 = 1. kat...
  floorLabel: string;
  typology: string; // 1S+DB, 2S+DB, 3S+DB, Penthouse
  interiorNetM2: number;
  balconyOrTerraceNkpM2: number;
  totalNkpM2: number;
  pricePerM2Eur: number;
  unitPriceEur: number;
  parkingLabel: string;
}

export interface InvestorFeasibilityReport {
  isMultiUnit: boolean;
  totalUnits: number;
  totalFloors: number;
  totalGrossAreaM2: number;
  undergroundGarageAreaM2: number;
  commonCirculationM2: number;
  totalInteriorNetM2: number;
  totalBalconyNkpM2: number;
  totalSaleableNkpM2: number;
  /** Saleable NKP / Above-ground BGP (%) */
  efficiencyRatioPct: number;
  // Parking compliance (GUP Zadar: 1.5 PM / stan)
  requiredParkingSpaces: number;
  actualParkingSpaces: number;
  parkingCompliant: boolean;
  // Financial P&L (EUR)
  landCostEur: number;
  constructionAndPermitsEur: number;
  financingAndContingencyEur: number;
  marketingAndSalesEur: number;
  totalInvestmentEur: number;
  apartmentsRevenueEur: number;
  parkingRevenueEur: number;
  totalRevenueEur: number;
  grossProfitEur: number;
  corporateTaxEur: number;
  netProfitEur: number;
  costPerSaleableM2Eur: number;
  avgSalePricePerM2Eur: number;
  breakEvenPriceEurM2: number;
  roiPct: number;
  profitMarginPct: number;
  units: ApartmentUnitRow[];
}

export const ZADAR_SALE_PRICE_BENCHMARKS: Record<
  ZadarZoneId,
  { minEurM2: number; avgEurM2: number; maxEurM2: number; label: string }
> = {
  zadar_1: {
    minEurM2: 4200,
    avgEurM2: 4650,
    maxEurM2: 5400,
    label: 'Zadar I. zona (Diklo, Borik, Puntamika)',
  },
  zadar_2: {
    minEurM2: 3400,
    avgEurM2: 3750,
    maxEurM2: 4150,
    label: 'Zadar II. zona (Bili Brig, Voštarnica, Brodarica)',
  },
  zadar_3: {
    minEurM2: 3100,
    avgEurM2: 3450,
    maxEurM2: 3800,
    label: 'Zadar III. zona (Kožino, Bokanjac, Crno)',
  },
  zadar_county: {
    minEurM2: 2950,
    avgEurM2: 3400,
    maxEurM2: 3900,
    label: 'Zadarska županija (Bibinje, Sukošan, Nin, Privlaka, Biograd)',
  },
};

export function getDefaultMultiUnitConfig(
  config: BuildingConfig,
  zadarZone: ZadarZoneId = 'zadar_2',
): MultiUnitConfig {
  const existing = config.multiUnit;
  if (existing) return existing;

  const floors = config.floors;
  const approxUnitsPerFloor = config.widthM >= 19 ? 3 : config.widthM >= 13 ? 2 : 1;
  const totalUnits = Math.max(1, floors * approxUnitsPerFloor);
  const benchmark = ZADAR_SALE_PRICE_BENCHMARKS[zadarZone];

  return {
    enabled: false,
    unitsPerFloor: approxUnitsPerFloor,
    staircaseCores: config.widthM >= 23 ? 2 : 1,
    hasElevator: floors >= 4,
    hasUndergroundGarage: floors >= 3,
    garageSpaces: Math.ceil(totalUnits * 1.2),
    outdoorParkingSpaces: Math.ceil(totalUnits * 0.4),
    hasPenthouseTerrace: config.roofShape === 'flat',
    landCostEur: Math.round(config.widthM * config.lengthM * 1450),
    targetSalePriceEurM2: benchmark.avgEurM2,
    garageSpotPriceEur: 22000,
    outdoorSpotPriceEur: 10000,
    marketingFeePct: 3.0,
    financingAndContingencyPct: 4.5,
  };
}

function classifyTypology(netM2: number, isTopPenthouse: boolean): string {
  if (isTopPenthouse && netM2 >= 72) {
    return netM2 >= 105 ? '4S+DB Penthouse' : '3S+DB Penthouse';
  }
  if (netM2 < 44) return '1S+DB (Jednosobni)';
  if (netM2 < 72) return '2S+DB (Dvosobni)';
  if (netM2 < 105) return '3S+DB (Trosobni)';
  return '4S+DB (Četverosobni)';
}

function floorLabelHr(floorIndex: number): string {
  if (floorIndex === 0) return 'Prizemlje';
  return `${floorIndex}. kat`;
}

/**
 * Computes full Croatian investor feasibility (Investitorski elaborat) & HRN ISO 9836 NKP unit schedule
 * for multi-unit apartment buildings (up to 6 floors) or single-family developments in Zadar County.
 */
export function computeInvestorFeasibility(
  config: BuildingConfig,
  bom: BomReport,
  zadarZone: ZadarZoneId,
): InvestorFeasibilityReport {
  const mu = getDefaultMultiUnitConfig(config, zadarZone);
  const isMultiUnit = Boolean(mu.enabled);
  const unitsPerFloor = isMultiUnit ? Math.max(1, mu.unitsPerFloor) : 1;
  const totalFloors = config.floors;
  const totalUnits = isMultiUnit ? totalFloors * unitsPerFloor : 1;

  const footprintM2 = config.widthM * config.lengthM;
  const aboveGroundGrossM2 = Math.round(footprintM2 * totalFloors);
  const undergroundGarageAreaM2 =
    isMultiUnit && mu.hasUndergroundGarage
      ? Math.round(Math.max(footprintM2 * 1.15, mu.garageSpaces * 28))
      : 0;

  // Common circulation per floor (stairwell + elevator lobby + landing corridor)
  const corePerFloorM2 = isMultiUnit
    ? mu.staircaseCores * (mu.hasElevator ? 22 : 15) + (unitsPerFloor >= 4 ? 8 : 0)
    : 0;
  const commonCirculationM2 = Math.round(corePerFloorM2 * totalFloors);

  // Wall-area loss factor (~0.84 net/gross for RC/masonry multi-unit buildings)
  const netPerFloorTotal = Math.max(
    28,
    footprintM2 * 0.84 - corePerFloorM2,
  );

  // Balcony area per floor (HRN ISO 9836: covered balcony/loggia NKP coeff = 0.50..0.75)
  const balconyDepth = config.hasBalcony ? (config.balconyDepthM ?? 1.8) : 0;
  const balconyGrossPerFloorM2 = config.hasBalcony
    ? Math.max(0, (config.widthM - 1.2) * balconyDepth)
    : 0;
  const balconyNkpPerFloorM2 = balconyGrossPerFloorM2 * 0.5;

  const units: ApartmentUnitRow[] = [];
  let unitCounter = 1;
  let totalInteriorNetM2 = 0;
  let totalBalconyNkpM2 = 0;
  let apartmentsRevenueEur = 0;

  if (isMultiUnit) {
    for (let f = 0; f < totalFloors; f++) {
      const isTopFloor = f === totalFloors - 1;
      // Floor height price premium (Zadar market: higher floor = better sea view & privacy)
      const floorMultiplier =
        f === 0
          ? 0.97
          : isTopFloor && mu.hasPenthouseTerrace
            ? 1.12
            : 1 + Math.min(0.1, f * 0.025);

      // Slight size variation across units on same floor (e.g. corner apartments slightly larger)
      const weights = Array.from({ length: unitsPerFloor }, (_, idx) => {
        if (unitsPerFloor === 1) return 1;
        if (unitsPerFloor === 2) return 0.5;
        const isCorner = idx === 0 || idx === unitsPerFloor - 1;
        return isCorner ? 1.12 : 0.88;
      });
      const weightSum = weights.reduce((s, w) => s + w, 0);

      for (let u = 0; u < unitsPerFloor; u++) {
        const share = weights[u] / weightSum;
        const interiorNetM2 = Number((netPerFloorTotal * share).toFixed(1));
        const roofTerraceNkp =
          isTopFloor && mu.hasPenthouseTerrace
            ? Number(((footprintM2 * 0.45 * share) * 0.25).toFixed(1))
            : 0;
        const floorBalconyNkp =
          f === 0
            ? Number((interiorNetM2 * 0.1 * 0.25 + balconyNkpPerFloorM2 * share * 0.5).toFixed(1))
            : Number((balconyNkpPerFloorM2 * share + roofTerraceNkp).toFixed(1));

        const totalNkpM2 = Number((interiorNetM2 + floorBalconyNkp).toFixed(1));
        const pricePerM2Eur = Math.round(mu.targetSalePriceEurM2 * floorMultiplier);
        const unitPriceEur = Math.round(totalNkpM2 * pricePerM2Eur);

        const hasGpm = mu.hasUndergroundGarage && unitCounter <= mu.garageSpaces;
        const parkingLabel = hasGpm ? 'GPM (garaža)' : 'VPM (vanjsko)';

        units.push({
          code: `S${unitCounter}`,
          floorIndex: f,
          floorLabel: floorLabelHr(f),
          typology: classifyTypology(interiorNetM2, isTopFloor && mu.hasPenthouseTerrace),
          interiorNetM2,
          balconyOrTerraceNkpM2: floorBalconyNkp,
          totalNkpM2,
          pricePerM2Eur,
          unitPriceEur,
          parkingLabel,
        });

        totalInteriorNetM2 += interiorNetM2;
        totalBalconyNkpM2 += floorBalconyNkp;
        apartmentsRevenueEur += unitPriceEur;
        unitCounter++;
      }
    }
  } else {
    // Single-house / villa investment view
    totalInteriorNetM2 = bom.netAreaM2;
    totalBalconyNkpM2 = Number((balconyNkpPerFloorM2 * Math.max(1, totalFloors - 1)).toFixed(1));
    const totalNkp = Number((totalInteriorNetM2 + totalBalconyNkpM2).toFixed(1));
    const unitPriceEur = Math.round(totalNkp * mu.targetSalePriceEurM2);
    apartmentsRevenueEur = unitPriceEur;
    units.push({
      code: 'OBJ-1',
      floorIndex: 0,
      floorLabel: `P + ${Math.max(0, totalFloors - 1)}`,
      typology: config.buildingType === 'villa' ? 'Luksuzna vila' : 'Obiteljska kuća',
      interiorNetM2: totalInteriorNetM2,
      balconyOrTerraceNkpM2: totalBalconyNkpM2,
      totalNkpM2: totalNkp,
      pricePerM2Eur: mu.targetSalePriceEurM2,
      unitPriceEur,
      parkingLabel: config.hasGarage ? 'Garaža + 2 VPM' : '2 VPM',
    });
  }

  totalInteriorNetM2 = Number(totalInteriorNetM2.toFixed(1));
  totalBalconyNkpM2 = Number(totalBalconyNkpM2.toFixed(1));
  const totalSaleableNkpM2 = Number((totalInteriorNetM2 + totalBalconyNkpM2).toFixed(1));
  const efficiencyRatioPct = Math.round(
    (totalSaleableNkpM2 / Math.max(1, aboveGroundGrossM2)) * 100,
  );

  // Parking revenue & GUP Zadar compliance (1.5 PM / stan minimum)
  const requiredParkingSpaces = isMultiUnit ? Math.ceil(totalUnits * 1.5) : 2;
  const actualParkingSpaces = isMultiUnit
    ? (mu.hasUndergroundGarage ? mu.garageSpaces : 0) + mu.outdoorParkingSpaces
    : config.hasGarage
      ? 3
      : 2;
  const parkingCompliant = actualParkingSpaces >= requiredParkingSpaces;

  const parkingRevenueEur = isMultiUnit
    ? (mu.hasUndergroundGarage ? mu.garageSpaces * mu.garageSpotPriceEur : 0) +
      mu.outdoorParkingSpaces * mu.outdoorSpotPriceEur
    : 0;

  const totalRevenueEur = apartmentsRevenueEur + parkingRevenueEur;

  // Development Cost Structure
  const landCostEur = mu.landCostEur;
  const constructionAndPermitsEur = bom.grandTotalEur;
  const financingAndContingencyEur = Math.round(
    (constructionAndPermitsEur + landCostEur) * (mu.financingAndContingencyPct / 100),
  );
  const marketingAndSalesEur = Math.round(totalRevenueEur * (mu.marketingFeePct / 100));
  const totalInvestmentEur =
    landCostEur + constructionAndPermitsEur + financingAndContingencyEur + marketingAndSalesEur;

  const grossProfitEur = totalRevenueEur - totalInvestmentEur;
  // Croatian corporate income tax (Porez na dobit: 10% up to 1M EUR revenue, 18% above)
  const taxRate = totalRevenueEur > 1000000 ? 0.18 : 0.1;
  const corporateTaxEur = grossProfitEur > 0 ? Math.round(grossProfitEur * taxRate) : 0;
  const netProfitEur = grossProfitEur - corporateTaxEur;

  const safeNkp = Math.max(1, totalSaleableNkpM2);
  const costPerSaleableM2Eur = Math.round(totalInvestmentEur / safeNkp);
  const avgSalePricePerM2Eur = Math.round(totalRevenueEur / safeNkp);
  const breakEvenPriceEurM2 = Math.round(
    Math.max(0, totalInvestmentEur - parkingRevenueEur) / safeNkp,
  );
  const roiPct = Number(((grossProfitEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));
  const profitMarginPct = Number(((grossProfitEur / Math.max(1, totalRevenueEur)) * 100).toFixed(1));

  return {
    isMultiUnit,
    totalUnits,
    totalFloors,
    totalGrossAreaM2: bom.grossAreaM2,
    undergroundGarageAreaM2,
    commonCirculationM2,
    totalInteriorNetM2,
    totalBalconyNkpM2,
    totalSaleableNkpM2,
    efficiencyRatioPct,
    requiredParkingSpaces,
    actualParkingSpaces,
    parkingCompliant,
    landCostEur,
    constructionAndPermitsEur,
    financingAndContingencyEur,
    marketingAndSalesEur,
    totalInvestmentEur,
    apartmentsRevenueEur,
    parkingRevenueEur,
    totalRevenueEur,
    grossProfitEur,
    corporateTaxEur,
    netProfitEur,
    costPerSaleableM2Eur,
    avgSalePricePerM2Eur,
    breakEvenPriceEurM2,
    roiPct,
    profitMarginPct,
    units,
  };
}

/**
 * Exports a clean boardroom-ready Croatian Investor Feasibility PDF Report
 * (Investitorski elaborat + Etažni popis stanova) with embedded 3D Studio Render cover.
 */
export function exportInvestorFeasibilityPdf(
  config: BuildingConfig,
  bom: BomReport,
  report: InvestorFeasibilityReport,
  zadarZone: ZadarZoneId,
  renderImageDataUrl?: string | null,
): void {
  const win = window.open('', '_blank', 'width=1080,height=840');
  if (!win) return;

  const zoneInfo = ZADAR_ZONES[zadarZone];
  const unitRowsHtml = report.units
    .map(
      (u) => `
      <tr>
        <td><strong>${u.code}</strong></td>
        <td>${u.floorLabel}</td>
        <td>${u.typology}</td>
        <td style="text-align:right">${u.interiorNetM2.toFixed(1)} m²</td>
        <td style="text-align:right">${u.balconyOrTerraceNkpM2.toFixed(1)} m²</td>
        <td style="text-align:right"><strong>${u.totalNkpM2.toFixed(1)} m²</strong></td>
        <td>${u.parkingLabel}</td>
        <td style="text-align:right">${u.pricePerM2Eur.toLocaleString('hr-HR')} €/m²</td>
        <td style="text-align:right;font-weight:600">${u.unitPriceEur.toLocaleString('hr-HR')} €</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Investitorski elaborat — ${config.projectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 32px; line-height: 1.45; }
      h1 { font-size: 22px; margin: 0 0 4px; }
      h2 { font-size: 14px; border-bottom: 2px solid #141413; padding-bottom: 4px; margin-top: 24px; text-transform: uppercase; letter-spacing: 0.05em; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0; }
      .card { border: 1px solid #d6d3cb; border-radius: 5px; padding: 10px 12px; background: #faf9f6; }
      .card label { font-size: 10px; color: #53524d; display: block; text-transform: uppercase; letter-spacing: 0.05em; }
      .card strong { font-size: 17px; display: block; margin-top: 2px; }
      .profit { color: ${report.grossProfitEur >= 0 ? '#15803d' : '#b91c1c'}; }
      table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
      th, td { border-bottom: 1px solid #e5e2da; padding: 6px 8px; text-align: left; }
      th { background: #f3f1eb; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>INVESTITORSKI ELABORAT ISPLATIVOSTI — ${config.projectName}</h1>
        <div style="color:#53524d;font-size:12.5px">
          ${zoneInfo.name} • ${report.totalFloors} nadzemnih etaža • ${report.totalUnits} stambenih jedinica •
          Prodajni NKP: <strong>${report.totalSaleableNkpM2} m²</strong> (efikasnost ${report.efficiencyRatioPct}%)
        </div>
        ${
          config.siteLocation
            ? `<div style="font-size:11.5px;margin-top:3px">Lokacija: <strong>${config.siteLocation.name}</strong> (${config.siteLocation.cadastralMunicipality}, k.č. ${config.siteLocation.parcelNumber}) • ${config.siteLocation.elevationM} m n.v.</div>`
            : ''
        }
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    ${
      renderImageDataUrl
        ? `<div style="margin:16px 0;border:1px solid #d6d3cb;border-radius:5px;overflow:hidden;background:#eae8e2">
             <img src="${renderImageDataUrl}" alt="3D Vizualizacija zgrade" style="width:100%;max-height:330px;object-fit:cover;display:block" />
           </div>`
        : ''
    }

    <div class="grid">
      <div class="card"><label>Ukupni prihod (s GPM/VPM)</label><strong>${report.totalRevenueEur.toLocaleString('hr-HR')} €</strong><small>${report.avgSalePricePerM2Eur.toLocaleString('hr-HR')} €/m² NKP</small></div>
      <div class="card"><label>Ukupna investicija</label><strong>${report.totalInvestmentEur.toLocaleString('hr-HR')} €</strong><small>${report.costPerSaleableM2Eur.toLocaleString('hr-HR')} €/m² NKP</small></div>
      <div class="card"><label>Bruto dobit / ROI</label><strong class="profit">${report.grossProfitEur.toLocaleString('hr-HR')} €</strong><small>ROI ${report.roiPct}% · Marža ${report.profitMarginPct}%</small></div>
      <div class="card"><label>Neto dobit (nakon poreza)</label><strong class="profit">${report.netProfitEur.toLocaleString('hr-HR')} €</strong><small>Točka pokrića: ${report.breakEvenPriceEurM2.toLocaleString('hr-HR')} €/m²</small></div>
    </div>

    <h2>1. Financijska rekapitulacija investicije (Zadar 2025./2026.)</h2>
    <table>
      <thead><tr><th>Stavka proračuna</th><th style="text-align:right">Iznos (EUR)</th><th style="text-align:right">Po m² prodajnog NKP</th></tr></thead>
      <tbody>
        <tr><td>Kupnja građevinskog zemljišta</td><td style="text-align:right">${report.landCostEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(report.landCostEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr><td>Gradnja Ključ u ruke (s PDV-om 25%) + lift + podzemna garaža</td><td style="text-align:right">${bom.turnkeyWithVatEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(bom.turnkeyWithVatEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr><td>Dozvole, komunalni i vodni doprinos (Zadar) + HEP/Vodovod</td><td style="text-align:right">${bom.permitsAndUtilitiesEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(bom.permitsAndUtilitiesEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr><td>Financiranje banke i nepredviđeni troškovi</td><td style="text-align:right">${report.financingAndContingencyEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(report.financingAndContingencyEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr><td>Agencijska provizija, marketing i pravna podrška prodaje</td><td style="text-align:right">${report.marketingAndSalesEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(report.marketingAndSalesEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr style="background:#f3f1eb"><td><strong>UKUPNA INVESTICIJA</strong></td><td style="text-align:right"><strong>${report.totalInvestmentEur.toLocaleString('hr-HR')} €</strong></td><td style="text-align:right"><strong>${report.costPerSaleableM2Eur.toLocaleString('hr-HR')} €/m²</strong></td></tr>
        <tr><td>Prihod od prodaje stanova (${report.totalUnits} kom)</td><td style="text-align:right">${report.apartmentsRevenueEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(report.apartmentsRevenueEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr><td>Prihod od prodaje garažnih i vanjskih parkirnih mjesta (${report.actualParkingSpaces} PM)</td><td style="text-align:right">${report.parkingRevenueEur.toLocaleString('hr-HR')} €</td><td style="text-align:right">${Math.round(report.parkingRevenueEur / Math.max(1, report.totalSaleableNkpM2)).toLocaleString('hr-HR')} €/m²</td></tr>
        <tr style="background:#f3f1eb"><td><strong>UKUPNI PRIHOD OD PRODAJE</strong></td><td style="text-align:right"><strong>${report.totalRevenueEur.toLocaleString('hr-HR')} €</strong></td><td style="text-align:right"><strong>${report.avgSalePricePerM2Eur.toLocaleString('hr-HR')} €/m²</strong></td></tr>
        <tr><td><strong>BRUTO DOBIT PROJEKTA (prije poreza na dobit)</strong></td><td style="text-align:right" class="profit"><strong>${report.grossProfitEur.toLocaleString('hr-HR')} €</strong></td><td style="text-align:right" class="profit"><strong>ROI ${report.roiPct}%</strong></td></tr>
      </tbody>
    </table>

    <h2>2. Etažni popis stanova i cjenik prodaje (HRN ISO 9836 NKP)</h2>
    <p style="font-size:11.5px;color:#53524d">
      Parkiranje (GUP Zadar min. 1.5 PM/stan): <strong>${report.actualParkingSpaces} / ${report.requiredParkingSpaces} PM</strong> (${report.parkingCompliant ? 'ZADOVOLJAVA' : 'NEDOSTAJE PARKIRNIH MJESTA'}) •
      Zajedničke komunikacije (stubište/lift): <strong>${report.commonCirculationM2} m²</strong>${report.undergroundGarageAreaM2 > 0 ? ` • Podzemna garaža: <strong>${report.undergroundGarageAreaM2} m²</strong>` : ''}
    </p>
    <table>
      <thead>
        <tr>
          <th>Oznaka</th><th>Etaža</th><th>Tip stana</th>
          <th style="text-align:right">Neto stan</th><th style="text-align:right">Balkon/Ter. NKP</th>
          <th style="text-align:right">Ukupno NKP</th><th>Parking</th>
          <th style="text-align:right">Cijena/m²</th><th style="text-align:right">Prodajna cijena</th>
        </tr>
      </thead>
      <tbody>${unitRowsHtml}</tbody>
    </table>
  </body>
  </html>`);
  win.document.close();
}
