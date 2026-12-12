import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
  ZadarZoneId,
} from '../types/building';
import { ZADAR_ZONES } from './bom';
import { computeGupParcelMetrics } from './geolocation';
import type { InvestorFeasibilityReport } from './investor';

export type BankLoanType = 'housing' | 'project_dev';

export interface BankDossierInput {
  loanType: BankLoanType;
  applicantName: string;
  bankTargetName: string;
  landValueEur: number;
  /** Borrower own equity share of total investment (%) */
  equityPct: number;
  /** Annual interest rate (%) */
  interestRatePct: number;
  /** Repayment term in years (for housing) or months (for project_dev, converted from years) */
  termYears: number;
  /** Construction duration in months */
  constructionMonths: number;
  /** Estimated completed market value / GDV (EUR) */
  estimatedMarketValueEur: number;
  /** Contingency reserve on construction (%) */
  contingencyPct: number;
}

export interface BankTrancheSpec {
  trancheNo: number;
  title: string;
  phasesLabel: string;
  monthRange: string;
  constructionCostEur: number;
  sharePct: number;
  loanDisbursementEur: number;
  equityPortionEur: number;
  bankCondition: string;
}

export interface BankDossierReport {
  input: BankDossierInput;
  landValueEur: number;
  constructionTotalInclVatEur: number;
  contingencyEur: number;
  totalInvestmentEur: number;
  equityEur: number;
  loanAmountEur: number;
  estimatedMarketValueEur: number;
  valueGainEur: number;
  valueGainPct: number;
  ltvPct: number;
  ltcPct: number;
  ltvStatus: 'excellent' | 'acceptable' | 'tight';
  ltvVerdict: string;
  monthlyAnnuityEur: number;
  totalInterestHousingEur: number;
  projectFinancingInterestEur: number;
  greenLoanEligible: boolean;
  tranches: BankTrancheSpec[];
}

const ZADAR_LAND_EUR_M2: Record<ZadarZoneId, number> = {
  zadar_1: 380,
  zadar_2: 265,
  zadar_3: 185,
  zadar_county: 135,
};

const ZADAR_COMPLETED_EUR_M2: Record<ZadarZoneId, number> = {
  zadar_1: 4250,
  zadar_2: 3450,
  zadar_3: 2950,
  zadar_county: 2700,
};

export function getDefaultBankDossierInput(
  config: BuildingConfig,
  bom: BomReport,
  investor: InvestorFeasibilityReport,
  zadarZone: ZadarZoneId,
): BankDossierInput {
  const isDev = Boolean(config.multiUnit?.enabled);
  const parcelAreaM2 = config.siteLocation
    ? computeGupParcelMetrics(config, config.siteLocation).parcelAreaM2
    : Math.max(450, Math.round(config.widthM * config.lengthM * 3.4));

  const landValueEur = isDev
    ? Math.round(investor.landCostEur)
    : Math.round((parcelAreaM2 * ZADAR_LAND_EUR_M2[zadarZone]) / 1000) * 1000;

  const baseSaleM2 = ZADAR_COMPLETED_EUR_M2[zadarZone];
  const seaBonus = config.siteLocation?.hasSeaView ? 1.12 : 1.0;
  const poolBonusEur = config.hasPool ? 42000 : 0;
  const estimatedMarketValueEur = isDev
    ? Math.round(investor.totalRevenueEur)
    : Math.round((bom.netAreaM2 * baseSaleM2 * seaBonus + poolBonusEur) / 1000) * 1000;

  return {
    loanType: isDev ? 'project_dev' : 'housing',
    applicantName: config.projectName || 'Investitor / Podnositelj zahtjeva',
    bankTargetName: 'Poslovna banka RH (ZABA / PBZ / Erste / OTP / HPB)',
    landValueEur,
    equityPct: isDev ? 30 : 20,
    interestRatePct: isDev ? 5.2 : 3.6,
    termYears: isDev ? 2 : 25,
    constructionMonths: isDev ? Math.max(14, 10 + config.floors * 2) : config.buildingType === 'villa' ? 14 : 12,
    estimatedMarketValueEur,
    contingencyPct: 5,
  };
}

export function computeBankDossierReport(
  bom: BomReport,
  physics: PhysicsReport,
  input: BankDossierInput,
): BankDossierReport {
  const landValueEur = Math.max(0, Math.round(input.landValueEur));
  const constructionTotalInclVatEur = Math.round(bom.grandTotalEur);
  const contingencyEur = Math.round(
    (constructionTotalInclVatEur * Math.max(0, input.contingencyPct)) / 100,
  );
  const totalInvestmentEur = landValueEur + constructionTotalInclVatEur + contingencyEur;

  const clampedEquityPct = Math.max(0, Math.min(90, input.equityPct));
  const equityEur = Math.round((totalInvestmentEur * clampedEquityPct) / 100);
  const loanAmountEur = Math.max(0, totalInvestmentEur - equityEur);

  const estimatedMarketValueEur = Math.max(1, Math.round(input.estimatedMarketValueEur));
  const valueGainEur = estimatedMarketValueEur - totalInvestmentEur;
  const valueGainPct = Number(((valueGainEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));

  const ltvPct = Number(((loanAmountEur / estimatedMarketValueEur) * 100).toFixed(1));
  const ltcPct = Number(((loanAmountEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));

  const ltvStatus: 'excellent' | 'acceptable' | 'tight' =
    ltvPct <= 70 ? 'excellent' : ltvPct <= 80 ? 'acceptable' : 'tight';
  const ltvVerdict =
    ltvStatus === 'excellent'
      ? `LTV ${ltvPct}% ≤ 70% — visoka kreditna prihvatljivost i snažna pokrivenost kolateralom.`
      : ltvStatus === 'acceptable'
        ? `LTV ${ltvPct}% (70–80%) — standardna bankarska granica za stambeno/projektno financiranje.`
        : `LTV ${ltvPct}% > 80% — preporuka povećati vlastito učešće ili priložiti zamjenski kolateral.`;

  // Exact annuity PMT for housing loan
  const rMonth = Math.max(0.0001, input.interestRatePct / 100 / 12);
  const nMonths = Math.max(12, Math.round(input.termYears * 12));
  const pow = Math.pow(1 + rMonth, nMonths);
  const monthlyAnnuityEur =
    loanAmountEur > 0 ? Math.round((loanAmountEur * (rMonth * pow)) / (pow - 1)) : 0;
  const totalInterestHousingEur = Math.max(0, monthlyAnnuityEur * nMonths - loanAmountEur);

  // Average drawn balance ~58% during construction for project development loan
  const projectFinancingInterestEur = Math.round(
    loanAmountEur * 0.58 * (input.interestRatePct / 100) * (input.constructionMonths / 12),
  );

  const greenLoanEligible = physics.energyClass === 'A+' || physics.energyClass === 'A';

  // Group real BOM phases (F0..F8) into 4 standard Croatian bank tranche drawdown milestones
  const phaseCostInclVat = (phaseIds: number[]): number => {
    const netSum = bom.byPhase
      .filter((bp) => phaseIds.includes(bp.phase))
      .reduce((s, bp) => s + bp.totalEur, 0);
    return Math.round(netSum * 1.25);
  };

  const t1Raw = phaseCostInclVat([0, 1, 2]);
  const t2Raw = phaseCostInclVat([3, 4, 5]);
  const t3Raw = phaseCostInclVat([6, 7]);
  const t4Raw = Math.max(0, constructionTotalInclVatEur - t1Raw - t2Raw - t3Raw);
  const totalRaw = Math.max(1, t1Raw + t2Raw + t3Raw + t4Raw);

  const mTotal = Math.max(8, input.constructionMonths);
  const m1End = Math.max(2, Math.round(mTotal * 0.22));
  const m2End = Math.max(m1End + 2, Math.round(mTotal * 0.52));
  const m3End = Math.max(m2End + 2, Math.round(mTotal * 0.78));

  const rawDefs = [
    {
      no: 1,
      title: 'Priprema, iskop, temelji i hidroizolacija',
      phasesLabel: 'F0 – F2',
      monthRange: `1. – ${m1End}. mj.`,
      cost: t1Raw,
      cond: 'Pravomoćna građevinska dozvola, prijava gradilišta, upis hipoteke na česticu',
    },
    {
      no: 2,
      title: 'Roh-bau konstrukcija, zidovi, AB ploče i krovište',
      phasesLabel: 'F3 – F5',
      monthRange: `${m1End + 1}. – ${m2End}. mj.`,
      cost: t2Raw,
      cond: 'Ovjerena privremena situacija nadzornog inženjera — objekt pod krovom',
    },
    {
      no: 3,
      title: 'Vanjska stolarija i toplinska fasada (ETICS)',
      phasesLabel: 'F6 – F7',
      monthRange: `${m2End + 1}. – ${m3End}. mj.`,
      cost: t3Raw,
      cond: 'Zatvorena ovojnica zgrade + ugrađena stolarija i fasadni sustav',
    },
    {
      no: 4,
      title: 'Instalacije, strojarstvo, završni radovi i uporabna',
      phasesLabel: 'F8 + Uporabna',
      monthRange: `${m3End + 1}. – ${mTotal}. mj.`,
      cost: t4Raw,
      cond: 'Završno izvješće nadzora, energetski certifikat i uporabna dozvola',
    },
  ];

  // Allocate loan disbursement & equity proportionally across the 4 construction tranches
  let loanAllocSoFar = 0;
  const tranches: BankTrancheSpec[] = rawDefs.map((d, idx) => {
    const share = d.cost / totalRaw;
    const sharePct = Math.round(share * 100);
    const loanDisb =
      idx === rawDefs.length - 1
        ? Math.max(0, loanAmountEur - loanAllocSoFar)
        : Math.round(loanAmountEur * share);
    loanAllocSoFar += loanDisb;
    const eqPortion = Math.max(0, d.cost - loanDisb);
    return {
      trancheNo: d.no,
      title: d.title,
      phasesLabel: d.phasesLabel,
      monthRange: d.monthRange,
      constructionCostEur: d.cost,
      sharePct,
      loanDisbursementEur: loanDisb,
      equityPortionEur: eqPortion,
      bankCondition: d.cond,
    };
  });

  return {
    input,
    landValueEur,
    constructionTotalInclVatEur,
    contingencyEur,
    totalInvestmentEur,
    equityEur,
    loanAmountEur,
    estimatedMarketValueEur,
    valueGainEur,
    valueGainPct,
    ltvPct,
    ltcPct,
    ltvStatus,
    ltvVerdict,
    monthlyAnnuityEur,
    totalInterestHousingEur,
    projectFinancingInterestEur,
    greenLoanEligible,
    tranches,
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('hr-HR')} €`;
}

/**
 * Generates and opens a crisp 2-page A4 print-to-PDF Bank Credit Dossier
 * with embedded HD 3D render, DGU parcel & PPU/GUP status, LTV/annuity metrics,
 * full phase BOM summary, and 4-tranche disbursement schedule.
 */
export function openBankDossierPdf(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  bom: BomReport,
  report: BankDossierReport,
  zadarZone: ZadarZoneId,
  renderPngDataUrl: string | null,
): void {
  const win = window.open('', '_blank', 'width=980,height=920');
  if (!win) return;

  const today = new Date().toLocaleDateString('hr-HR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const docRef = `STR-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const site = config.siteLocation;
  const gup = site ? computeGupParcelMetrics(config, site) : null;
  const zoneSpec = ZADAR_ZONES[zadarZone];
  const isHousing = report.input.loanType === 'housing';

  const ec8Errors = structural.checks.filter((c) => c.status === 'error').length;
  const ltvBadgeBg =
    report.ltvStatus === 'excellent'
      ? '#1B6B40'
      : report.ltvStatus === 'acceptable'
        ? '#9A5807'
        : '#B42318';

  const phaseRowsHtml = bom.byPhase
    .map((bp) => {
      const inclVat = Math.round(bp.totalEur * 1.25);
      return `
        <tr>
          <td style="font-family:monospace;color:#B8502A;font-weight:700;">F${bp.phase}</td>
          <td>${escapeHtml(bp.phaseName)}</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(bp.totalEur)}</td>
          <td style="text-align:right;font-family:monospace;font-weight:600;">${fmtEur(inclVat)}</td>
          <td style="text-align:right;font-family:monospace;color:#6B6A64;">${bp.pct}%</td>
        </tr>`;
    })
    .join('');

  const trancheRowsHtml = report.tranches
    .map(
      (tr) => `
      <tr>
        <td style="font-weight:700;color:#141413;">Tranša ${tr.trancheNo}</td>
        <td>
          <div style="font-weight:600;">${escapeHtml(tr.title)}</div>
          <div style="font-size:9.5px;color:#53524D;margin-top:2px;">${escapeHtml(tr.bankCondition)}</div>
        </td>
        <td style="font-family:monospace;font-size:10px;white-space:nowrap;">${escapeHtml(tr.phasesLabel)}<br/><span style="color:#7A7972;">${escapeHtml(tr.monthRange)}</span></td>
        <td style="text-align:right;font-family:monospace;">${fmtEur(tr.constructionCostEur)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;color:#B8502A;">${fmtEur(tr.loanDisbursementEur)}</td>
        <td style="text-align:right;font-family:monospace;">${tr.sharePct}%</td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="hr">
<head>
  <meta charset="UTF-8" />
  <title>Dossier za banku — ${escapeHtml(config.projectName)}</title>
  <style>
    @page { size: A4; margin: 11mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #141413;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.42;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      width: 100%;
      max-width: 794px;
      margin: 0 auto;
      padding: 4px 0;
    }
    .page-break { page-break-after: always; }
    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #141413;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .brand { font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700; color: #B8502A; }
    .doc-title { font-size: 19px; font-weight: 800; letter-spacing: -0.02em; margin: 2px 0 3px; }
    .doc-sub { font-size: 10.5px; color: #53524D; }
    .badge {
      display: inline-block;
      padding: 3px 8px;
      border-radius: 3px;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #fff;
      background: #141413;
    }
    .hero-grid {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 14px;
      margin-bottom: 14px;
    }
    .render-box {
      border: 1px solid rgba(20,20,19,0.14);
      border-radius: 5px;
      overflow: hidden;
      background: #F2F0EA;
      height: 208px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .render-box img { width: 100%; height: 100%; object-fit: cover; }
    .info-card {
      border: 1px solid rgba(20,20,19,0.14);
      border-radius: 5px;
      padding: 10px 12px;
      background: #FCFBF8;
    }
    .sec-label {
      font-size: 9px;
      font-family: monospace;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #7A7972;
      font-weight: 700;
      margin-bottom: 6px;
    }
    .kv { display: flex; justify-content: space-between; padding: 3.5px 0; border-bottom: 1px solid rgba(20,20,19,0.07); font-size: 10.5px; }
    .kv:last-child { border-bottom: none; }
    .kv strong { font-family: monospace; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid rgba(20,20,19,0.13);
      border-radius: 4px;
      padding: 9px 10px;
      background: #F6F5F1;
    }
    .kpi.dark { background: #141413; color: #F6F5F1; border-color: #141413; }
    .kpi .kl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; color: #7A7972; }
    .kpi.dark .kl { color: #D9825B; }
    .kpi .kv-big { font-size: 15px; font-weight: 800; font-family: monospace; margin-top: 3px; }
    .kpi .ks { font-size: 9.5px; color: #53524D; margin-top: 2px; }
    .kpi.dark .ks { color: rgba(255,255,255,0.72); }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 10.5px; }
    th {
      text-align: left;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #53524D;
      background: #F6F5F1;
      padding: 6px 8px;
      border-bottom: 1.5px solid #141413;
    }
    td { padding: 6px 8px; border-bottom: 1px solid rgba(20,20,19,0.09); vertical-align: top; }
    .ltv-box {
      border: 1px solid rgba(20,20,19,0.14);
      border-radius: 5px;
      padding: 10px 12px;
      background: #FCFBF8;
      margin-top: 12px;
    }
    .bar-bg { height: 10px; background: #EAE7E0; border-radius: 99px; overflow: hidden; margin: 6px 0; }
    .bar-fill { height: 100%; border-radius: 99px; }
    .sign-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 20px;
      padding-top: 12px;
      border-top: 1px solid rgba(20,20,19,0.15);
    }
    .sign-line { border-bottom: 1px solid #141413; height: 28px; margin-bottom: 4px; }
    .print-bar {
      position: sticky; top: 0; background: #141413; color: #fff; padding: 8px 16px;
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;
    }
    .print-btn {
      background: #B8502A; color: #fff; border: none; padding: 6px 14px; border-radius: 4px;
      font-weight: 700; cursor: pointer; font-size: 12px;
    }
    @media print { .print-bar { display: none; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>STRUKTURA 3D</strong> — 2-stranični Dossier za banku spreman za spremanje u PDF</span>
    <button class="print-btn" onclick="window.print()">Spremi kao PDF / Ispiši</button>
  </div>

  <!-- ======================== STRANICA 1 ======================== -->
  <div class="page page-break">
    <div class="topbar">
      <div>
        <div class="brand">STRUKTURA 3D · INVESTICIJSKI I KREDITNI ELABORAT</div>
        <div class="doc-title">Dossier za banku — ${escapeHtml(config.projectName)}</div>
        <div class="doc-sub">
          Podnositelj: <strong>${escapeHtml(report.input.applicantName)}</strong> · Naslovljeno na: ${escapeHtml(report.input.bankTargetName)}
        </div>
      </div>
      <div style="text-align:right;">
        <div class="badge">${isHousing ? 'STAMBENI KREDIT — GRADNJA' : 'PROJEKTNI KREDIT — INVESTICIJA'}</div>
        <div style="font-family:monospace;font-size:9.5px;color:#53524D;margin-top:5px;">
          Ref: ${docRef} · Datum: ${today}
        </div>
      </div>
    </div>

    <div class="hero-grid">
      <div class="render-box">
        ${
          renderPngDataUrl
            ? `<img src="${renderPngDataUrl}" alt="3D Vizualizacija objekta" />`
            : `<div style="color:#7A7972;font-size:11px;">3D Arhitektonski prikaz objekta</div>`
        }
      </div>
      <div class="info-card">
        <div class="sec-label">Podaci o nekretnini i lokaciji</div>
        <div class="kv"><span>Lokacija / Općina</span><strong>${escapeHtml(site ? site.name : zoneSpec.shortName)}</strong></div>
        <div class="kv"><span>Katastarska čestica</span><strong>${escapeHtml(site ? `${site.cadastralMunicipality}, k.č. ${site.parcelNumber}` : 'Zadar / Zadarska županija')}</strong></div>
        <div class="kv"><span>Površina parcele / PPU zona</span><strong>${gup ? `${gup.parcelAreaM2} m² · Zona ${site?.ppuZoning?.zoneCode ?? 'S'}` : 'Građevinsko zemljište'}</strong></div>
        <div class="kv"><span>Dimenzije i katnost</span><strong>${config.widthM.toFixed(1)}×${config.lengthM.toFixed(1)} m · ${config.floors} et.${config.hasBasement ? ' + Podrum' : ''}</strong></div>
        <div class="kv"><span>Bruto (BGP) / Neto (NKP)</span><strong>${Math.round(bom.grossAreaM2)} m² / ${Math.round(bom.netAreaM2)} m²</strong></div>
        <div class="kv"><span>Statika (EC8) / Energija</span><strong>${ec8Errors === 0 ? 'EC8 USKLAĐENO' : `${ec8Errors} napomena`} · Razred ${physics.energyClass}</strong></div>
        <div class="kv"><span>Planirani rok gradnje</span><strong>${report.input.constructionMonths} mjeseci</strong></div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi dark">
        <div class="kl">Ukupna investicija</div>
        <div class="kv-big">${fmtEur(report.totalInvestmentEur)}</div>
        <div class="ks">Zemljište + Gradnja s PDV + Rezerva</div>
      </div>
      <div class="kpi">
        <div class="kl">Traženi iznos kredita</div>
        <div class="kv-big" style="color:#B8502A;">${fmtEur(report.loanAmountEur)}</div>
        <div class="ks">Vlastito učešće ${report.input.equityPct}% (${fmtEur(report.equityEur)})</div>
      </div>
      <div class="kpi">
        <div class="kl">Procjena tržišne vrijednosti</div>
        <div class="kv-big" style="color:#1B6B40;">${fmtEur(report.estimatedMarketValueEur)}</div>
        <div class="ks">Stvorena vrijednost ${report.valueGainEur >= 0 ? '+' : ''}${fmtEur(report.valueGainEur)} (${report.valueGainPct}%)</div>
      </div>
      <div class="kpi">
        <div class="kl">${isHousing ? 'Okvirni mjesečni anuitet' : 'Omjer LTV / LTC'}</div>
        <div class="kv-big">${isHousing ? `${fmtEur(report.monthlyAnnuityEur)}/mj` : `${report.ltvPct}%`}</div>
        <div class="ks">${isHousing ? `${report.input.interestRatePct}% kam. · ${report.input.termYears} god.` : `LTC ${report.ltcPct}% · Kamata ${report.input.interestRatePct}%`}</div>
      </div>
    </div>

    <div class="sec-label">1. Struktura ukupne investicije i izvora financiranja</div>
    <table>
      <thead>
        <tr>
          <th>Stavka budžeta / izvora</th>
          <th>Opis obračuna</th>
          <th style="text-align:right;">Iznos (EUR)</th>
          <th style="text-align:right;">Udjel</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Vrijednost građevinskog zemljišta</strong></td>
          <td>${site ? `${escapeHtml(site.cadastralMunicipality)}, k.č. ${escapeHtml(site.parcelNumber)}` : 'Tržišna procjena parcele u Zadarskoj županiji'}</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(report.landValueEur)}</td>
          <td style="text-align:right;font-family:monospace;">${Math.round((report.landValueEur / Math.max(1, report.totalInvestmentEur)) * 100)}%</td>
        </tr>
        <tr>
          <td><strong>Trošak građenja, opreme i dozvola (s PDV 25%)</strong></td>
          <td>Detaljni troškovnik po fazama F0–F8 (${bom.costPerM2GrossEur} €/m² BGP · ${zoneSpec.shortName})</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(report.constructionTotalInclVatEur)}</td>
          <td style="text-align:right;font-family:monospace;">${Math.round((report.constructionTotalInclVatEur / Math.max(1, report.totalInvestmentEur)) * 100)}%</td>
        </tr>
        <tr>
          <td><strong>Nepredviđeni troškovi i rezerva (${report.input.contingencyPct}%)</strong></td>
          <td>Sigurnosni fond investitora za korekcije iskopa / cijena materijala</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(report.contingencyEur)}</td>
          <td style="text-align:right;font-family:monospace;">${Math.round((report.contingencyEur / Math.max(1, report.totalInvestmentEur)) * 100)}%</td>
        </tr>
        <tr style="background:#F6F5F1;font-weight:700;">
          <td colspan="2">UKUPNA VRIJEDNOST INVESTICIJE</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(report.totalInvestmentEur)}</td>
          <td style="text-align:right;font-family:monospace;">100%</td>
        </tr>
        <tr>
          <td>Izvor A — Vlastita sredstva investitora (zemljište / gotovina)</td>
          <td>Vlastito učešće ${report.input.equityPct}% ukupne investicije</td>
          <td style="text-align:right;font-family:monospace;color:#1B6B40;font-weight:700;">${fmtEur(report.equityEur)}</td>
          <td style="text-align:right;font-family:monospace;">${report.input.equityPct}%</td>
        </tr>
        <tr>
          <td>Izvor B — Bankovni kredit (${isHousing ? 'stambeni' : 'projektni'})</td>
          <td>${report.input.interestRatePct}% god. · rok ${report.input.termYears} god. ${report.greenLoanEligible ? '· Zeleni kredit (nZEB A+/A) pogodan' : ''}</td>
          <td style="text-align:right;font-family:monospace;color:#B8502A;font-weight:700;">${fmtEur(report.loanAmountEur)}</td>
          <td style="text-align:right;font-family:monospace;">${100 - report.input.equityPct}%</td>
        </tr>
      </tbody>
    </table>

    <div class="ltv-box">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="sec-label" style="margin:0;">Ocjena pokrivenosti kolateralom (LTV nakon dovršetka gradnje)</span>
        <span style="background:${ltvBadgeBg};color:#fff;padding:2px 8px;border-radius:3px;font-family:monospace;font-size:10px;font-weight:700;">
          LTV ${report.ltvPct}% · LTC ${report.ltcPct}%
        </span>
      </div>
      <div class="bar-bg">
        <div class="bar-fill" style="width:${Math.min(100, report.ltvPct)}%;background:${ltvBadgeBg};"></div>
      </div>
      <div style="font-size:10px;color:#53524D;">
        ${escapeHtml(report.ltvVerdict)}
        ${
          report.greenLoanEligible
            ? ` <strong style="color:#1B6B40;">Objekt ispunjava nZEB razred ${physics.energyClass} (U_zid ${physics.uWall} W/m²K) — kvalificiran za povlaštenu „Zelenu kamatnu stopu”.</strong>`
            : ''
        }
      </div>
    </div>

    <div style="margin-top:10px;display:flex;justify-content:space-between;font-size:9px;color:#7A7972;font-family:monospace;">
      <span>STRUKTURA 3D · Dossier za banku (${docRef})</span>
      <span>Stranica 1 / 2</span>
    </div>
  </div>

  <!-- ======================== STRANICA 2 ======================== -->
  <div class="page">
    <div class="topbar">
      <div>
        <div class="brand">STRUKTURA 3D · TROŠKOVNIK PO FAZAMA I DINAMIKA ISPLATE TRANŠI</div>
        <div class="doc-title" style="font-size:16px;">Situacije za isplatu kredita — ${escapeHtml(config.projectName)}</div>
      </div>
      <div style="text-align:right;font-family:monospace;font-size:9.5px;color:#53524D;">
        Ref: ${docRef} · ${today}<br/>
        Kredit: <strong style="color:#B8502A;">${fmtEur(report.loanAmountEur)}</strong>
      </div>
    </div>

    <div class="sec-label">2. Plan isplate tranši kredita po građevinskim situacijama (nadzorni inženjer)</div>
    <table>
      <thead>
        <tr>
          <th style="width:74px;">Tranša</th>
          <th>Faza radova i uvjet isplate banke</th>
          <th style="width:88px;">Faze / Rok</th>
          <th style="text-align:right;width:92px;">Vrijednost radova</th>
          <th style="text-align:right;width:96px;">Isplata kredita</th>
          <th style="text-align:right;width:48px;">Udjel</th>
        </tr>
      </thead>
      <tbody>
        ${trancheRowsHtml}
        <tr style="background:#F6F5F1;font-weight:700;">
          <td colspan="3">UKUPNO KROZ 4 GRAĐEVINSKE SITUACIJE (${report.input.constructionMonths} MJ.)</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(report.constructionTotalInclVatEur)}</td>
          <td style="text-align:right;font-family:monospace;color:#B8502A;">${fmtEur(report.loanAmountEur)}</td>
          <td style="text-align:right;font-family:monospace;">100%</td>
        </tr>
      </tbody>
    </table>

    <div class="sec-label" style="margin-top:16px;">3. Rekapitulacija troškovnika po fazama građenja (F0 – F8 · ${escapeHtml(zoneSpec.shortName)})</div>
    <table>
      <thead>
        <tr>
          <th style="width:45px;">Faza</th>
          <th>Naziv građevinske faze</th>
          <th style="text-align:right;width:105px;">Neto (bez PDV)</th>
          <th style="text-align:right;width:110px;">Ukupno (s PDV 25%)</th>
          <th style="text-align:right;width:55px;">Udjel</th>
        </tr>
      </thead>
      <tbody>
        ${phaseRowsHtml}
        <tr style="background:#141413;color:#F6F5F1;font-weight:700;">
          <td colspan="2">SVEUKUPNO TROŠKOVNIK GRADNJE (KLJUČ U RUKE)</td>
          <td style="text-align:right;font-family:monospace;">${fmtEur(bom.subtotalMaterialAndWorkEur)}</td>
          <td style="text-align:right;font-family:monospace;color:#D9825B;">${fmtEur(bom.grandTotalEur)}</td>
          <td style="text-align:right;font-family:monospace;">100%</td>
        </tr>
      </tbody>
    </table>

    <div class="info-card" style="margin-top:14px;">
      <div class="sec-label">4. Tehnička sigurnost kolaterala i napomena procjenitelju</div>
      <div style="font-size:10px;color:#2A2927;line-height:1.5;">
        • <strong>Konstrukcija i potresna otpornost (HRN EN 1998-1):</strong> Ukupna masa građevine ${structural.totalBuildingMassTons} t, seizmička posmična sila F_b = ${structural.seismicBaseShearKn} kN (kapacitet V_Rd = ${structural.seismicShearCapacityKn} kN), naprezanje temeljnog tla ${structural.foundationContactStressKpa} kPa / dopušteno ${structural.soilAllowableStressKpa} kPa.<br/>
        • <strong>Energetska učinkovitost (nZEB):</strong> Energetski razred <strong>${physics.energyClass}</strong>, godišnja potreba za toplinom Q''_H,nd = ${physics.qHndKwhM2a} kWh/m²a, U_zid = ${physics.uWall} W/m²K, U_krov = ${physics.uRoof} W/m²K, U_prozor = ${physics.uWindow} W/m²K, zvučna izolacija R'_w = ${physics.facadeRwDb} dB.<br/>
        • <strong>Napomena:</strong> Ovaj sažetak služi kao informativni prilog zahtjevu za stambeni ili projektni kredit te podloga ovlaštenom sudskom procjenitelju nekretnina. Konačni iznos troškova potvrđuje se ovjerenim glavnim projektom i ugovorom s izvođačem.
      </div>
    </div>

    <div class="sign-grid">
      <div>
        <div class="sign-line"></div>
        <div style="font-size:9.5px;color:#53524D;">Podnositelj zahtjeva / Investitor (${escapeHtml(report.input.applicantName)})</div>
      </div>
      <div>
        <div class="sign-line"></div>
        <div style="font-size:9.5px;color:#53524D;">Mjesto i datum: Zadar, ${today}</div>
      </div>
    </div>

    <div style="margin-top:14px;display:flex;justify-content:space-between;font-size:9px;color:#7A7972;font-family:monospace;">
      <span>STRUKTURA 3D · Dossier za banku (${docRef})</span>
      <span>Stranica 2 / 2</span>
    </div>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
