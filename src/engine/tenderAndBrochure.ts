import {
  FACADE_INSULATIONS,
  GLAZINGS,
  HVAC_SYSTEMS,
  MASONRY_CATALOG,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  ZadarZoneId,
} from '../types/building';
import { ZADAR_ZONES } from './bom';
import { buildFloorplanSvgString } from './exporters';
import { getCompassDirectionHr } from './geolocation';
import type { ApartmentUnitRow } from './investor';
import { analyzeSeaViewByFloor } from './neighbors';

export interface ContractorBid {
  id: string;
  name: string;
  city: string;
  durationMonths: number;
  warrantyYears: number;
  /** Contractor's quoted amount (EUR excl. VAT) per construction phase 1..8 */
  phaseBidsEur: Record<number, number>;
  note: string;
}

export interface BidPhaseBenchmark {
  phase: number;
  phaseName: string;
  zadarAvgEur: number;
}

export interface EvaluatedContractorBid {
  bid: ContractorBid;
  totalExclVatEur: number;
  vat25Eur: number;
  totalWithVatEur: number;
  eurPerM2ExclVat: number;
  deltaVsZadarAvgEur: number;
  deltaVsZadarAvgPct: number;
  filledPhasesCount: number;
  isComplete: boolean;
}

export interface TenderComparisonSummary {
  benchmarks: BidPhaseBenchmark[];
  zadarTotalExclVatEur: number;
  evaluated: EvaluatedContractorBid[];
  bestOverallId: string | null;
  /** Optimal split contracting: sum of lowest entered bid in each phase 1..8 */
  optimalSplitExclVatEur: number;
  optimalSplitByPhase: Record<number, { bidderId: string; bidderName: string; amountEur: number }>;
  savingsVsBestOverallEur: number;
}

function slugify(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'projekt'
  );
}

/**
 * Generates 3 realistic Zadar County contractor bids around the project's BOM benchmark
 * so the user can test comparison immediately or edit with real emailed quotes!
 */
export function createInitialContractorBids(
  bom: BomReport,
  prefillSampleValues = false,
): ContractorBid[] {
  const constructionPhases = bom.byPhase.filter((p) => p.phase >= 1);

  const makeBid = (
    id: string,
    name: string,
    city: string,
    durationMonths: number,
    warrantyYears: number,
    multipliers: Record<number, number>,
    note: string,
  ): ContractorBid => {
    const phaseBidsEur: Record<number, number> = {};
    for (const p of constructionPhases) {
      phaseBidsEur[p.phase] = prefillSampleValues
        ? Math.round((p.totalEur * (multipliers[p.phase] ?? 1)) / 100) * 100
        : 0;
    }
    return { id, name, city, durationMonths, warrantyYears, phaseBidsEur, note };
  };

  return [
    makeBid(
      'bid-1',
      'Zadar Gradnja d.o.o.',
      'Zadar',
      14,
      5,
      { 1: 0.96, 2: 1.02, 3: 0.94, 4: 0.97, 5: 1.04, 6: 1.08, 7: 0.98, 8: 1.05 },
      'Ključ u ruke · Vlastita mehanizacija i pikamer',
    ),
    makeBid(
      'bid-2',
      'Dalmacija Projekt & Montaža',
      'Bibinje / Zadar',
      15,
      3,
      { 1: 1.06, 2: 0.95, 3: 1.05, 4: 1.02, 5: 0.93, 6: 0.91, 7: 0.94, 8: 0.92 },
      'Jaki na stolariji, fasadi i završnim obrtničkim radovima',
    ),
    makeBid(
      'bid-3',
      'Jadran Beton & Inženjering',
      'Biograd / Zadar',
      13,
      5,
      { 1: 0.79, 2: 1.12, 3: 1.08, 4: 1.09, 5: 1.16, 6: 1.14, 7: 1.18, 8: 1.12 },
      'Brži rok · Provjeriti nisku cijenu iskopa (mogući VTR)',
    ),
  ];
}

export function evaluateContractorBids(
  bom: BomReport,
  bids: ContractorBid[],
): TenderComparisonSummary {
  const benchmarks: BidPhaseBenchmark[] = bom.byPhase
    .filter((p) => p.phase >= 1)
    .map((p) => ({
      phase: p.phase,
      phaseName: `F${p.phase} · ${p.phaseName}`,
      zadarAvgEur: p.totalEur,
    }));

  const zadarTotalExclVatEur = benchmarks.reduce((s, b) => s + b.zadarAvgEur, 0);
  const safeGross = Math.max(1, bom.grossAreaM2);

  const evaluated: EvaluatedContractorBid[] = bids.map((bid) => {
    let totalExcl = 0;
    let filled = 0;
    for (const b of benchmarks) {
      const val = bid.phaseBidsEur[b.phase] ?? 0;
      if (val > 0) {
        totalExcl += val;
        filled++;
      }
    }
    const vat25 = Math.round(totalExcl * 0.25);
    const totalWithVat = totalExcl + vat25;
    const deltaEur = totalExcl - zadarTotalExclVatEur;
    const deltaPct =
      zadarTotalExclVatEur > 0 ? Number(((deltaEur / zadarTotalExclVatEur) * 100).toFixed(1)) : 0;

    return {
      bid,
      totalExclVatEur: totalExcl,
      vat25Eur: vat25,
      totalWithVatEur: totalWithVat,
      eurPerM2ExclVat: Math.round(totalExcl / safeGross),
      deltaVsZadarAvgEur: deltaEur,
      deltaVsZadarAvgPct: deltaPct,
      filledPhasesCount: filled,
      isComplete: filled === benchmarks.length && totalExcl > 0,
    };
  });

  const completeBids = evaluated.filter((e) => e.totalExclVatEur > 0);
  completeBids.sort((a, b) => a.totalExclVatEur - b.totalExclVatEur);
  const bestOverall = completeBids[0] ?? null;

  const optimalSplitByPhase: Record<
    number,
    { bidderId: string; bidderName: string; amountEur: number }
  > = {};
  let optimalSplitExclVatEur = 0;

  for (const b of benchmarks) {
    let bestAmt = Infinity;
    let bestBidder: ContractorBid | null = null;
    for (const bid of bids) {
      const amt = bid.phaseBidsEur[b.phase] ?? 0;
      if (amt > 0 && amt < bestAmt) {
        bestAmt = amt;
        bestBidder = bid;
      }
    }
    if (bestBidder && bestAmt < Infinity) {
      optimalSplitByPhase[b.phase] = {
        bidderId: bestBidder.id,
        bidderName: bestBidder.name,
        amountEur: bestAmt,
      };
      optimalSplitExclVatEur += bestAmt;
    }
  }

  const savingsVsBestOverallEur =
    bestOverall && optimalSplitExclVatEur > 0
      ? Math.max(0, bestOverall.totalExclVatEur - optimalSplitExclVatEur)
      : 0;

  return {
    benchmarks,
    zadarTotalExclVatEur,
    evaluated,
    bestOverallId: bestOverall?.bid.id ?? null,
    optimalSplitExclVatEur,
    optimalSplitByPhase,
    savingsVsBestOverallEur,
  };
}

/**
 * Exports a BLANK Tender BOM (Poziv na dostavu ponude — bez cijena!) as CSV ready for Excel & email.
 */
export function exportBlankTenderCsv(
  bom: BomReport,
  config: BuildingConfig,
  zadarZone: ZadarZoneId,
): void {
  const constructionItems = bom.items.filter((it) => it.phase >= 1);
  const zoneInfo = ZADAR_ZONES[zadarZone];

  const metaLines = [
    `"POZIV NA DOSTAVU PONUDE (TROŠKOVNIK RADOVA BEZ CIJENA)"`,
    `"Projekt:";"${config.projectName.replace(/"/g, '""')}"`,
    `"Lokacija / Zona:";"${config.siteLocation ? `${config.siteLocation.name} (${config.siteLocation.cadastralMunicipality}, k.č. ${config.siteLocation.parcelNumber})` : zoneInfo.name}"`,
    `"Gabariti:";"${config.widthM} x ${config.lengthM} m | ${config.floors} etaže | BGP ${bom.grossAreaM2} m²"`,
    `"Napomena:";"Molimo upisati jedinične cijene (EUR bez PDV-a) za svaku stavku i vratiti na e-mail investitora."`,
    '',
  ];

  const headers = [
    'Šifra',
    'Faza',
    'Opis radova i materijala',
    'Referentni sustav / Brend',
    'Tehnička specifikacija',
    'Količina',
    'Jed. mj.',
    'Jedinična cijena (EUR bez PDV)',
    'Ukupno stavka (EUR bez PDV)',
    'Napomena izvođača',
  ];

  const rows = constructionItems.map((it) =>
    [
      it.code,
      `"${it.phaseName}"`,
      `"${it.name.replace(/"/g, '""')}"`,
      `"${it.brand.replace(/"/g, '""')}"`,
      `"${it.spec.replace(/"/g, '""')}"`,
      it.quantity,
      it.unit,
      '',
      '',
      '',
    ].join(';'),
  );

  rows.push('');
  rows.push(['', '', '"UKUPNO RADOVI I MATERIJAL BEZ PDV-a (EUR)"', '', '', '', '', '', '', ''].join(';'));
  rows.push(['', '', '"PDV 25% (EUR)"', '', '', '', '', '', '', ''].join(';'));
  rows.push(['', '', '"SVEUKUPNO PONUDA S PDV-om (EUR)"', '', '', '', '', '', '', ''].join(';'));
  rows.push(['', '', '"Predloženi rok izvođenja (mjeseci) i jamstvo (god.)"', '', '', '', '', '', '', ''].join(';'));

  const csv = '\uFEFF' + [...metaLines, headers.join(';'), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(config.projectName)}-POZIV-NA-PONUDU-prazan-troskovnik.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports a clean printable BLANK Tender Request (Poziv na ponudu PDF) ready to send to contractors.
 */
export function exportBlankTenderPdf(
  bom: BomReport,
  config: BuildingConfig,
  zadarZone: ZadarZoneId,
): void {
  const win = window.open('', '_blank', 'width=1060,height=840');
  if (!win) return;

  const constructionItems = bom.items.filter((it) => it.phase >= 1);
  const zoneInfo = ZADAR_ZONES[zadarZone];

  const rowsHtml = constructionItems
    .map(
      (it) => `<tr>
        <td style="font-family:monospace">${it.code}</td>
        <td><strong>${it.name}</strong><br/><small style="color:#53524d">${it.brand} • ${it.spec}</small></td>
        <td style="text-align:right;white-space:nowrap"><strong>${it.quantity} ${it.unit}</strong></td>
        <td style="width:105px;border-left:1px solid #d6d3cb"></td>
        <td style="width:115px;border-left:1px solid #d6d3cb"></td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Poziv na ponudu — ${config.projectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 28px; line-height: 1.42; }
      h1 { font-size: 20px; margin: 0 0 4px; }
      .meta { border: 1px solid #d6d3cb; background: #faf9f6; padding: 12px 14px; border-radius: 5px; font-size: 12px; margin: 14px 0; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
      th, td { border-bottom: 1px solid #dcd9d0; padding: 6px 7px; text-align: left; vertical-align: top; }
      th { background: #f3f1eb; font-weight: 600; }
      .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; font-size: 11.5px; }
      .sig-box { border: 1px solid #d6d3cb; padding: 12px; border-radius: 5px; min-height: 85px; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.1em;color:#b8502a;font-weight:700">Poziv na dostavu ponude — Prazan troškovnik radova</div>
        <h1>${config.projectName}</h1>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    <div class="meta">
      <strong>Lokacija:</strong> ${config.siteLocation ? `${config.siteLocation.name} (${config.siteLocation.cadastralMunicipality}, k.č. ${config.siteLocation.parcelNumber})` : zoneInfo.name} &nbsp;•&nbsp;
      <strong>Gabariti:</strong> ${config.widthM} × ${config.lengthM} m, ${config.floors} etaže, BGP ${bom.grossAreaM2} m² (${bom.buildingVolumeM3} m³)<br/>
      <strong>Upute ponuditelju:</strong> Molimo upisati jedinične cijene i ukupne iznose u EUR bez PDV-a (uključujući materijal, rad, transport i opremu). Ponuditelj može dostaviti ponudu za sve faze (Ključ u ruke) ili pojedinačne grupe radova (npr. Roh-bau F1–F5).
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:46px">Šifra</th>
          <th>Opis stavke, referentni sustav i specifikacija</th>
          <th style="text-align:right;width:85px">Količina</th>
          <th style="text-align:right">Jed. cijena (€)</th>
          <th style="text-align:right">Ukupno (€)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#f3f1eb"><td colspan="4" style="text-align:right"><strong>UKUPNO BEZ PDV-a (EUR):</strong></td><td style="border-left:1px solid #d6d3cb"></td></tr>
        <tr><td colspan="4" style="text-align:right">PDV 25% (EUR):</td><td style="border-left:1px solid #d6d3cb"></td></tr>
        <tr style="background:#f3f1eb"><td colspan="4" style="text-align:right;font-size:13px"><strong>SVEUKUPNO PONUDA S PDV-om (EUR):</strong></td><td style="border-left:1px solid #d6d3cb"></td></tr>
      </tbody>
    </table>

    <div class="sig-grid">
      <div class="sig-box">
        <strong>Podaci izvođača / ponuditelja:</strong><br/>
        Naziv tvrtke / OIB: ___________________________<br/>
        Rok izvođenja radova: ________ mj. &nbsp; Jamstvo: ____ god.<br/>
        Valjanost ponude: ________ dana
      </div>
      <div class="sig-box">
        <strong>Datum, pečat i potpis ovlaštene osobe:</strong><br/><br/><br/>
        Zadar, ___.___.2026. &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ________________________
      </div>
    </div>
  </body>
  </html>`);
  win.document.close();
}

/**
 * Exports Contractor Bid Comparison Record (Zapisnik o usporedbi ponuda izvođača PDF).
 */
export function exportBidComparisonPdf(
  config: BuildingConfig,
  summary: TenderComparisonSummary,
  zadarZone: ZadarZoneId,
): void {
  const win = window.open('', '_blank', 'width=1120,height=820');
  if (!win) return;

  const zoneInfo = ZADAR_ZONES[zadarZone];
  const bidderCols = summary.evaluated
    .map(
      (ev) =>
        `<th style="text-align:right">${ev.bid.name}<br/><small style="font-weight:400;color:#53524d">${ev.bid.city} · ${ev.bid.durationMonths} mj.</small></th>`,
    )
    .join('');

  const phaseRows = summary.benchmarks
    .map((b) => {
      const best = summary.optimalSplitByPhase[b.phase];
      const cells = summary.evaluated
        .map((ev) => {
          const amt = ev.bid.phaseBidsEur[b.phase] ?? 0;
          if (!amt) return `<td style="text-align:right;color:#999">—</td>`;
          const pct = b.zadarAvgEur > 0 ? Math.round(((amt - b.zadarAvgEur) / b.zadarAvgEur) * 100) : 0;
          const isBest = best?.bidderId === ev.bid.id;
          const color = pct > 15 ? '#b42318' : pct < -18 ? '#9a5807' : isBest ? '#15803d' : '#141413';
          return `<td style="text-align:right;color:${color};font-weight:${isBest ? 700 : 400}">${amt.toLocaleString('hr-HR')} €<br/><small>${pct >= 0 ? '+' : ''}${pct}%</small></td>`;
        })
        .join('');
      return `<tr>
        <td><strong>${b.phaseName}</strong></td>
        <td style="text-align:right;font-family:monospace">${b.zadarAvgEur.toLocaleString('hr-HR')} €</td>
        ${cells}
      </tr>`;
    })
    .join('');

  const totalCells = summary.evaluated
    .map(
      (ev) =>
        `<td style="text-align:right"><strong>${ev.totalExclVatEur.toLocaleString('hr-HR')} €</strong><br/><small>s PDV: ${ev.totalWithVatEur.toLocaleString('hr-HR')} € (${ev.deltaVsZadarAvgPct >= 0 ? '+' : ''}${ev.deltaVsZadarAvgPct}%)</small></td>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Usporedba ponuda izvođača — ${config.projectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 28px; line-height: 1.42; }
      h1 { font-size: 20px; margin: 0 0 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 14px; }
      th, td { border-bottom: 1px solid #e2dfd7; padding: 7px 8px; text-align: left; }
      th { background: #f3f1eb; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>ZAPISNIK O USPOREDBI PONUDA IZVOĐAČA — ${config.projectName}</h1>
        <div style="color:#53524d;font-size:12px">${zoneInfo.name} · Usporedba pristiglih ponuda s tržišnim prosjekom Zadarske županije (bez PDV-a)</div>
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#141413;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    <table>
      <thead>
        <tr><th>Faza radova</th><th style="text-align:right">ZD prosjek (bez PDV)</th>${bidderCols}</tr>
      </thead>
      <tbody>
        ${phaseRows}
        <tr style="background:#f3f1eb">
          <td><strong>UKUPNO PONUDA (bez PDV-a)</strong></td>
          <td style="text-align:right"><strong>${summary.zadarTotalExclVatEur.toLocaleString('hr-HR')} €</strong></td>
          ${totalCells}
        </tr>
      </tbody>
    </table>

    ${
      summary.optimalSplitExclVatEur > 0
        ? `<p style="margin-top:16px;font-size:12px"><strong>Optimalni miks (podugovaranje najpovoljnije ponude po fazama):</strong> ${summary.optimalSplitExclVatEur.toLocaleString('hr-HR')} € bez PDV-a (ušteda <strong>${summary.savingsVsBestOverallEur.toLocaleString('hr-HR')} €</strong> u odnosu na najpovoljniju jedinstvenu ponudu).</p>`
        : ''
    }
  </body>
  </html>`);
  win.document.close();
}

/**
 * Generates a luxury Croatian Real-Estate Apartment Sales Brochure (Prodajni list stana — PDF)
 * for any individual apartment S1..Sn (or villa/house) complete with 3D studio render,
 * real Zadar location, distance to sea, exact sea-view percentage from THAT floor, 2D floorplan SVG & technical specs!
 */
export function exportApartmentBrochurePdf(
  unit: ApartmentUnitRow,
  config: BuildingConfig,
  physics: PhysicsReport,
  zadarZone: ZadarZoneId,
  renderImageDataUrl?: string | null,
): void {
  const win = window.open('', '_blank', 'width=1024,height=860');
  if (!win) return;

  const zoneInfo = ZADAR_ZONES[zadarZone];
  const site = config.siteLocation;
  const masonry = MASONRY_CATALOG[config.masonry];
  const facadeIns = FACADE_INSULATIONS[config.facadeInsulation];
  const winProf = WINDOW_PROFILES[config.windowProfile];
  const glazing = GLAZINGS[config.glazing];
  const hvac = HVAC_SYSTEMS[config.hvacSystem];
  const floorplanSvg = buildFloorplanSvgString(config);

  const seaViewFloor = site
    ? analyzeSeaViewByFloor(config, site).find((fl) => fl.floorIndex === unit.floorIndex) ?? null
    : null;

  const locationTitle = site ? site.name : zoneInfo.name.split('(')[0].trim();
  const seaSummary = site
    ? `${site.distanceToSeaKm} km od mora (${getCompassDirectionHr(site.seaBearingDeg)}) · ${site.elevationM} m n.v.`
    : 'Zadarska županija · Mediteranska lokacija';

  const mapsLink = site
    ? `https://www.google.com/maps?q=${site.lat.toFixed(6)},${site.lng.toFixed(6)}`
    : null;

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Prodajni prospekt — ${unit.code} (${config.projectName})</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #141413; margin: 0; background: #fcfbf8; }
      .page { max-width: 900px; margin: 0 auto; padding: 28px 34px 36px; }
      .topbar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #141413; padding-bottom: 12px; }
      .eyebrow { font-size: 10px; text-transform: uppercase; letter-spacing: 0.14em; color: #b8502a; font-weight: 700; }
      h1 { font-size: 26px; margin: 4px 0 2px; letter-spacing: -0.02em; }
      .price-box { text-align: right; }
      .price-main { font-size: 26px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, monospace; color: #141413; }
      .price-sub { font-size: 12px; color: #53524d; font-family: ui-monospace, SFMono-Regular, monospace; }
      .hero { margin: 16px 0; border-radius: 6px; overflow: hidden; border: 1px solid #d6d3cb; background: #eae8e2; position: relative; }
      .hero img { width: 100%; max-height: 360px; object-fit: cover; display: block; }
      .kpi-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0; }
      .kpi { border: 1px solid #dcd9d0; background: #f6f5f1; border-radius: 5px; padding: 10px 12px; }
      .kpi label { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #6b6a64; display: block; }
      .kpi strong { font-size: 16px; display: block; margin-top: 2px; }
      .two-col { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 18px; margin-top: 18px; }
      h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; border-bottom: 1px solid #141413; padding-bottom: 4px; margin: 0 0 10px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      td { padding: 6px 4px; border-bottom: 1px solid #e5e2da; }
      .svg-wrap { border: 1px solid #dcd9d0; border-radius: 5px; background: #fcfbf8; padding: 8px; overflow: hidden; }
      .svg-wrap svg { width: 100%; height: auto; max-height: 290px; display: block; }
      .seaview-card { margin-top: 14px; padding: 10px 12px; border-radius: 5px; background: #eff6ff; border: 1px solid #bfdbfe; font-size: 12px; color: #0c4a6e; }
      .spec-list { list-style: none; padding: 0; margin: 0; font-size: 11.5px; }
      .spec-list li { padding: 5px 0; border-bottom: 1px solid #eceae3; display: flex; justify-content: space-between; gap: 10px; }
      .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid #d6d3cb; display: flex; justify-content: space-between; font-size: 11px; color: #6b6a64; }
      @media print { .no-print { display: none; } .page { padding: 12px; } }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="topbar">
        <div>
          <div class="eyebrow">Prodajni prospekt nekretnine · ${locationTitle}</div>
          <h1>${unit.code} — ${unit.typology} (${unit.floorLabel})</h1>
          <div style="font-size:12.5px;color:#53524d">${config.projectName} · ${seaSummary}</div>
        </div>
        <div class="price-box">
          <div class="price-main">${unit.unitPriceEur.toLocaleString('hr-HR')} €</div>
          <div class="price-sub">${unit.pricePerM2Eur.toLocaleString('hr-HR')} €/m² NKP (s PDV-om)</div>
          <button class="no-print" onclick="window.print()" style="margin-top:8px;padding:6px 12px;background:#141413;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600">Ispiši / Spremi PDF prospekt</button>
        </div>
      </div>

      ${
        renderImageDataUrl
          ? `<div class="hero">
               <img src="${renderImageDataUrl}" alt="3D Vizualizacija zgrade" />
             </div>`
          : ''
      }

      <div class="kpi-strip">
        <div class="kpi"><label>Prodajna površina (NKP)</label><strong>${unit.totalNkpM2.toFixed(1)} m²</strong></div>
        <div class="kpi"><label>Etaža / Pozicija</label><strong>${unit.floorLabel}</strong></div>
        <div class="kpi"><label>Parkirno mjesto</label><strong>${unit.parkingLabel}</strong></div>
        <div class="kpi"><label>Energetski razred</label><strong>${physics.energyClass} ${physics.nzebPass ? '(nZEB)' : ''}</strong></div>
      </div>

      ${
        seaViewFloor
          ? `<div class="seaview-card">
               <strong>Analiza pogleda na more s kata (${unit.floorLabel} · +${seaViewFloor.eyeHeightAboveGroundM} m / ${seaViewFloor.eyeElevationSeaM} m n.v.):</strong>
               <strong>${seaViewFloor.openSeaViewPct}% otvorena vizura prema moru</strong> — ${seaViewFloor.summaryNote}
             </div>`
          : ''
      }

      <div class="two-col">
        <div>
          <h2>Tlocrt etaže i prostorna organizacija</h2>
          <div class="svg-wrap">${floorplanSvg}</div>

          <h2 style="margin-top:16px">Specifikacija površina (HRN ISO 9836)</h2>
          <table>
            <tr><td>Neto zatvoreni stambeni prostor</td><td style="text-align:right;font-family:monospace"><strong>${unit.interiorNetM2.toFixed(1)} m²</strong></td></tr>
            <tr><td>Balkon / Loggia / Terasa (obračunski NKP)</td><td style="text-align:right;font-family:monospace"><strong>${unit.balconyOrTerraceNkpM2.toFixed(1)} m²</strong></td></tr>
            <tr style="background:#f3f1eb"><td><strong>UKUPNO OBRAČUNSKI NKP</strong></td><td style="text-align:right;font-family:monospace"><strong>${unit.totalNkpM2.toFixed(1)} m²</strong></td></tr>
            <tr><td>Pripadajuće parkiranje</td><td style="text-align:right">${unit.parkingLabel}</td></tr>
          </table>
        </div>

        <div>
          <h2>Standard gradnje i opreme</h2>
          <ul class="spec-list">
            <li><span>Nosiva konstrukcija</span><strong>${masonry.name}</strong></li>
            <li><span>Toplinska fasada</span><strong>${facadeIns.name} (${config.facadeInsulationThicknessMm} mm)</strong></li>
            <li><span>Vanjska stolarija</span><strong>${winProf.name}</strong></li>
            <li><span>Stakleni paket</span><strong>${glazing.name}</strong></li>
            <li><span>Zvučna izolacija fasade</span><strong>Rw = ${physics.facadeRwDb} dB</strong></li>
            <li><span>Grijanje i hlađenje</span><strong>${hvac.name}</strong></li>
            <li><span>Dizalo (lift)</span><strong>${config.multiUnit?.hasElevator ? 'Da (Kone / Schindler 630 kg)' : 'Nije predviđeno'}</strong></li>
            <li><span>Podzemna garaža</span><strong>${config.multiUnit?.hasUndergroundGarage ? 'Da (AB garaža s rampom)' : config.hasGarage ? 'Privatna garaža' : 'Vanjski parking'}</strong></li>
            <li><span>Sigurnost i ulaz</span><strong>Protuprovalna / T30 vrata, video-portafon</strong></li>
          </ul>

          <h2 style="margin-top:18px">Lokacija i mikrolokacija</h2>
          <div style="font-size:11.5px;color:#53524d;line-height:1.55">
            <strong>${locationTitle}</strong><br/>
            ${
              site
                ? `Katastarska općina: <strong>${site.cadastralMunicipality}</strong> (k.č. ${site.parcelNumber})<br/>
                   Koordinate: <span style="font-family:monospace">${site.lat.toFixed(5)}° N, ${site.lng.toFixed(5)}° E</span><br/>
                   Udaljenost od Jadranskog mora: <strong>${site.distanceToSeaKm} km (${getCompassDirectionHr(site.seaBearingDeg)})</strong><br/>
                   ${mapsLink ? `<a href="${mapsLink}" target="_blank" style="color:#b8502a;text-decoration:underline">Otvori točnu lokaciju na Google Kartama ↗</a>` : ''}`
                : `${zoneInfo.name}<br/>Moderna nZEB novogradnja vrhunske energetske učinkovitosti.`
            }
          </div>
        </div>
      </div>

      <div class="footer">
        <span>Izrađeno u STRUKTURA 3D · Informativni prodajni list nekretnine</span>
        <span>${unit.code} · ${unit.totalNkpM2.toFixed(1)} m² NKP · ${unit.unitPriceEur.toLocaleString('hr-HR')} €</span>
      </div>
    </div>
  </body>
  </html>`);
  win.document.close();
}
