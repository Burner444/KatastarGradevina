import { BUILDING_PRESETS } from '../data/presets';
import type {
  BuildingConfig,
  EnergyClass,
  SiteLocationConfig,
  ZadarZoneId,
} from '../types/building';
import { computeBom, ZADAR_ZONES } from './bom';
import { evaluateBuildingPhysics } from './buildingPhysics';
import { computeCutAndFillReport } from './cutAndFill';
import { computeDemolitionAndReconstructionAnalysis } from './dguCadastre';
import {
  computeGupAutoFit,
  computeGupParcelMetrics,
} from './geolocation';
import { computeInvestorFeasibility, getDefaultMultiUnitConfig } from './investor';
import { analyzeNeighborShadows, analyzeSeaViewByFloor } from './neighbors';
import { buildPpuZoningInfo, resolveIspuMunicipality } from './ppuZadar';
import { evaluateStructure } from './structural';
import {
  computeZadarPermitsReport,
  detectPermitMunicipality,
  recommendHepKwPerUnit,
  ZADAR_PERMIT_MUNICIPALITIES,
} from './zadarPermits';

export type RiskSeverity = 'critical' | 'warning' | 'ok';

export interface ParcelRiskItem {
  id: string;
  category: string;
  title: string;
  severity: RiskSeverity;
  detail: string;
  impactLabel?: string;
}

export interface AccessRoadInfo {
  status: 'ok' | 'narrow' | 'unpaved' | 'missing' | 'unknown';
  roadName?: string;
  highwayType?: string;
  estimatedWidthM?: number;
  surface?: string;
  distanceM?: number;
  note: string;
}

export interface LegalEnvelopeSummary {
  parcelAreaM2: number;
  frontageEdgeM: number;
  zoneCode: string;
  zoneFullName: string;
  planTitle: string;
  isBuildable: boolean;
  isZop100m: boolean;
  maxKig: number;
  maxKis: number;
  maxFloors: number;
  maxEaveHeightM: number;
  minGreenPct: number;
  minParcelAreaM2: number;
  minSetbackM: number;
  minRoadSetbackM: number;
  parkingPerUnit: number;
  maxFootprintM2: number;
  maxGrossBgpM2: number;
  minGreenAreaM2: number;
  maxRecommendedUnits: number;
}

export type AdvisorVariantTier = 'economic' | 'optimal' | 'premium';

export interface AdvisorVariant {
  tier: AdvisorVariantTier;
  badge: string;
  title: string;
  archetypeLabel: string;
  rationale: string;
  recommended: boolean;
  config: BuildingConfig;
  /** Computed live engineering & financial metrics */
  footprintM2: number;
  grossBgpM2: number;
  saleableNkpM2: number;
  floors: number;
  unitCount: number;
  energyClass: EnergyClass;
  ec8Pass: boolean;
  kig: number;
  kis: number;
  constructionCostEur: number;
  permitsAndCutFillEur: number;
  landCostEur: number;
  totalInvestmentEur: number;
  estimatedMarketValueEur: number;
  netProfitEur: number;
  roiPct: number;
  profitPerM2Eur: number;
  topFloorSeaViewPct: number;
  highlights: string[];
}

export interface ParcelFeasibilityReport {
  site: SiteLocationConfig;
  zadarZone: ZadarZoneId;
  legal: LegalEnvelopeSummary;
  risks: ParcelRiskItem[];
  criticalCount: number;
  warningCount: number;
  feasibilityScore: number; // 0..100
  feasibilityVerdict: string;
  bestStrategyHeadline: string;
  bestStrategyExplanation: string;
  estimatedLandValueEur: number;
  estimatedSalePriceEurM2: number;
  variants: AdvisorVariant[];
}

const ZADAR_LAND_BENCHMARK_M2: Record<ZadarZoneId, number> = {
  zadar_1: 375,
  zadar_2: 265,
  zadar_3: 185,
  zadar_county: 140,
};

const ZADAR_SALE_BENCHMARK_M2: Record<ZadarZoneId, number> = {
  zadar_1: 4300,
  zadar_2: 3500,
  zadar_3: 2980,
  zadar_county: 2750,
};

/**
 * Lightweight live OpenStreetMap Overpass query to detect the closest access road
 * to the parcel (checks road class, surface & width for Croatian building permit access rules).
 */
export async function fetchNearbyAccessRoadInfo(
  lat: number,
  lng: number,
): Promise<AccessRoadInfo> {
  const query = `[out:json][timeout:6];way["highway"~"residential|unclassified|tertiary|secondary|primary|living_street|service|track|path|footway"](around:65,${lat.toFixed(6)},${lng.toFixed(6)});out tags center 8;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const url of endpoints) {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 5500);
      const res = await fetch(url, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        elements?: Array<{
          tags?: Record<string, string>;
          center?: { lat: number; lon: number };
        }>;
      };
      const els = data.elements ?? [];
      if (els.length === 0) {
        return {
          status: 'missing',
          note: 'U krugu od 65 m nije ucrtana javna prometnica u OSM-u — obvezno provjeriti pravni pristupni put (min. 3.5 m) u katastru!',
        };
      }

      // Rank closest usable road
      const ranked = els
        .map((el) => {
          const tags = el.tags ?? {};
          const hw = tags.highway ?? 'unclassified';
          const cLat = el.center?.lat ?? lat;
          const cLng = el.center?.lon ?? lng;
          const distM = Math.round(
            Math.hypot(
              (cLat - lat) * 111320,
              (cLng - lng) * 111320 * Math.cos((lat * Math.PI) / 180),
            ),
          );
          const widthNum = tags.width ? parseFloat(tags.width.replace(',', '.')) : undefined;
          return {
            hw,
            name: tags.name,
            surface: tags.surface,
            widthNum: Number.isFinite(widthNum) ? widthNum : undefined,
            distM,
          };
        })
        .sort((a, b) => a.distM - b.distM);

      const best = ranked[0];
      const isNarrowType = ['service', 'track', 'path', 'footway'].includes(best.hw);
      const isUnpaved =
        best.surface && /gravel|dirt|unpaved|ground|compacted|rock/i.test(best.surface);

      if (best.widthNum !== undefined && best.widthNum < 3.5) {
        return {
          status: 'narrow',
          roadName: best.name,
          highwayType: best.hw,
          estimatedWidthM: best.widthNum,
          surface: best.surface,
          distanceM: best.distM,
          note: `Pristupni put (${best.name || best.hw}) ima širinu ~${best.widthNum} m (< 3.5 m) — može ograničiti građevinsku dozvolu ili više stanova!`,
        };
      }
      if (isNarrowType) {
        return {
          status: 'narrow',
          roadName: best.name,
          highwayType: best.hw,
          estimatedWidthM: best.widthNum ?? (best.hw === 'track' ? 3.0 : 3.5),
          surface: best.surface,
          distanceM: best.distM,
          note: `Najbliži prilaz je "${best.name || best.hw}" (${best.distM} m) — sporedni/makadamski prilaz, provjeriti širinu kolnika (min. 3.5 m za kuću, 5.5 m za zgradu).`,
        };
      }
      if (isUnpaved) {
        return {
          status: 'unpaved',
          roadName: best.name,
          highwayType: best.hw,
          estimatedWidthM: best.widthNum ?? 4.5,
          surface: best.surface,
          distanceM: best.distM,
          note: `Pristupna cesta "${best.name || best.hw}" nije asfaltirana (${best.surface}) — provjeriti komunalnu opremljenost.`,
        };
      }
      return {
        status: 'ok',
        roadName: best.name,
        highwayType: best.hw,
        estimatedWidthM: best.widthNum ?? 5.5,
        surface: best.surface ?? 'asphalt',
        distanceM: best.distM,
        note: `Uredan pristup preko javne prometnice ${best.name ? `"${best.name}"` : `(${best.hw})`} na ~${best.distM} m.`,
      };
    } catch {
      continue;
    }
  }

  return {
    status: 'unknown',
    note: 'Provjera širine prilazne ceste temelji se na geometriji ulične međe čestice.',
  };
}

function measureFrontageEdgeM(site: SiteLocationConfig): number {
  const poly = site.parcelPolygonWorldM;
  if (poly && poly.length >= 3) {
    const idx = (site.roadEdgeIndex ?? 0) % poly.length;
    const p0 = poly[idx];
    const p1 = poly[(idx + 1) % poly.length];
    return Number(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(1));
  }
  return Number(Math.min(site.parcelWidthM, site.parcelDepthM).toFixed(1));
}

function evaluateCandidateVariant(
  tier: AdvisorVariantTier,
  badge: string,
  title: string,
  archetypeLabel: string,
  rationale: string,
  highlights: string[],
  cfg: BuildingConfig,
  zadarZone: ZadarZoneId,
  landCostEur: number,
  salePriceEurM2: number,
  site: SiteLocationConfig,
): AdvisorVariant {
  const structural = evaluateStructure(cfg);
  const physics = evaluateBuildingPhysics(cfg);
  const bom = computeBom(cfg, structural, {
    zadarZone,
    includePermitsAndUtilities: true,
  });
  const cutFill = computeCutAndFillReport(cfg, {
    zadarZone,
    reuseCrushedStoneOnSite: true,
  });
  const muniId = detectPermitMunicipality(cfg, zadarZone);
  const muniSpec =
    ZADAR_PERMIT_MUNICIPALITIES.find((m) => m.id === muniId) ?? ZADAR_PERMIT_MUNICIPALITIES[1];
  const permits = computeZadarPermitsReport(cfg, {
    municipalityId: muniId,
    purpose: cfg.buildingType === 'villa' ? 'tourist_villa' : 'residential',
    lumpSumDiscount: true,
    hepPowerKwPerUnit: recommendHepKwPerUnit(cfg),
    hasPublicSewer: muniSpec.publicSewerDefault,
    includeExecutionDesign: tier !== 'economic',
    includeSupervision: true,
  });

  const gup = computeGupParcelMetrics(cfg, site);
  const seaViews = analyzeSeaViewByFloor(cfg, site);
  const topFloorSeaViewPct = seaViews.length > 0 ? seaViews[seaViews.length - 1].openSeaViewPct : 0;

  const isMultiUnit = Boolean(cfg.multiUnit?.enabled);
  const unitCount = isMultiUnit
    ? Math.max(1, cfg.floors * (cfg.multiUnit?.unitsPerFloor ?? 2))
    : 1;

  // Compute realistic completed market value & total investment
  const demolition = computeDemolitionAndReconstructionAnalysis(
    site.existingDguBuildings ?? [],
    gup.parcelAreaM2,
    ZADAR_ZONES[zadarZone].municipalFeeEurM3,
  );

  // BOM already includes permits estimate, so add only incremental Cut&Fill retaining wall delta + demolition net
  const retainingExtraEur = Math.round(cutFill.retainingWallsExclVatEur * 1.25);
  const constructionCostEur = Math.round(bom.turnkeyWithVatEur + retainingExtraEur);
  const permitsAndCutFillEur = Math.round(permits.grandTotalEur + Math.max(0, demolition.netBudgetImpactEur));
  const totalInvestmentEur = Math.round(
    landCostEur + constructionCostEur + permitsAndCutFillEur,
  );

  let estimatedMarketValueEur = 0;
  let saleableNkpM2 = Math.round(bom.netAreaM2);
  if (isMultiUnit) {
    const inv = computeInvestorFeasibility(cfg, bom, zadarZone);
    saleableNkpM2 = Math.round(inv.totalSaleableNkpM2);
    estimatedMarketValueEur = Math.round(inv.totalRevenueEur);
  } else {
    const seaBonus =
      site.hasSeaView && topFloorSeaViewPct >= 60 ? 1.14 : site.hasSeaView ? 1.07 : 1.0;
    const tierPremium = tier === 'premium' ? 1.12 : tier === 'optimal' ? 1.04 : 0.96;
    const poolBonus = cfg.hasPool ? 48000 : 0;
    const solarBonus = cfg.solarEv?.enabled ? 16000 : 0;
    estimatedMarketValueEur = Math.round(
      (saleableNkpM2 * salePriceEurM2 * seaBonus * tierPremium + poolBonus + solarBonus) / 1000,
    ) * 1000;
  }

  const netProfitEur = estimatedMarketValueEur - totalInvestmentEur;
  const roiPct = Number(((netProfitEur / Math.max(1, totalInvestmentEur)) * 100).toFixed(1));
  const profitPerM2Eur = Math.round(netProfitEur / Math.max(1, saleableNkpM2));
  const ec8Pass = !structural.checks.some((c) => c.status === 'error');

  return {
    tier,
    badge,
    title,
    archetypeLabel,
    rationale,
    recommended: false,
    config: cfg,
    footprintM2: gup.footprintM2,
    grossBgpM2: gup.grossAreaM2,
    saleableNkpM2,
    floors: cfg.floors,
    unitCount,
    energyClass: physics.energyClass,
    ec8Pass,
    kig: gup.kig,
    kis: gup.kis,
    constructionCostEur,
    permitsAndCutFillEur,
    landCostEur,
    totalInvestmentEur,
    estimatedMarketValueEur,
    netProfitEur,
    roiPct,
    profitPerM2Eur,
    topFloorSeaViewPct,
    highlights,
  };
}

/**
 * Runs the complete Automatic Feasibility, Legal PPU/GUP, Hidden Traps & 3-Variant 3D Optimizer
 * for any cadastral parcel in Zadar County!
 */
export function computeParcelFeasibilityReport(
  baseConfig: BuildingConfig,
  site: SiteLocationConfig,
  zadarZoneOverride?: ZadarZoneId,
  accessRoad?: AccessRoadInfo | null,
): ParcelFeasibilityReport {
  const zadarZone = zadarZoneOverride ?? site.detectedZadarZone ?? 'zadar_2';
  const ppu =
    site.ppuZoning ??
    buildPpuZoningInfo(
      'S',
      resolveIspuMunicipality(site.lat, site.lng),
      site.distanceToSeaKm,
      'zadar-gis-model',
      'Službeni PPU/GUP profil Zadarske županije.',
    );

  const siteWithPpu: SiteLocationConfig = {
    ...site,
    ppuZoning: ppu,
    setbackM: site.setbackM || ppu.minSetbackM,
    roadSetbackM: site.roadSetbackM ?? ppu.minRoadSetbackM,
  };

  const gupBase = computeGupParcelMetrics(baseConfig, siteWithPpu);
  const parcelAreaM2 = gupBase.parcelAreaM2;
  const frontageEdgeM = measureFrontageEdgeM(siteWithPpu);

  const maxFootprintM2 = Math.floor(parcelAreaM2 * ppu.maxKig);
  const maxGrossBgpM2 = Math.floor(parcelAreaM2 * ppu.maxKis);
  const minGreenAreaM2 = Math.ceil(parcelAreaM2 * (ppu.minGreenPct / 100));

  // Estimate max legal apartment units considering BGP (~68 m² BGP/unit) AND surface parking
  const openYardForParkingM2 = Math.max(
    0,
    parcelAreaM2 - maxFootprintM2 - minGreenAreaM2 - 30,
  );
  const maxSurfaceParkingSpaces = Math.floor(openYardForParkingM2 / 18);
  const maxUnitsByKis = ppu.isBuildable ? Math.max(1, Math.floor(maxGrossBgpM2 / 68)) : 0;
  const maxUnitsByParking = Math.max(
    1,
    Math.floor(maxSurfaceParkingSpaces / Math.max(1, ppu.parkingPerUnit)),
  );
  // With underground garage (if parcel >= 650 m²), parking isn't limited to yard surface
  const canDoUndergroundGarage = parcelAreaM2 >= 620 && ['M1', 'M2', 'S'].includes(ppu.zoneCode);
  const maxRecommendedUnits = !ppu.isBuildable
    ? 0
    : Math.min(
        18,
        canDoUndergroundGarage
          ? maxUnitsByKis
          : Math.max(1, Math.min(maxUnitsByKis, maxUnitsByParking + 1)),
      );

  const legal: LegalEnvelopeSummary = {
    parcelAreaM2,
    frontageEdgeM,
    zoneCode: ppu.zoneCode === 'S_SUMA' ? 'Š' : ppu.zoneCode,
    zoneFullName: ppu.zoneLabel,
    planTitle: ppu.planTitle,
    isBuildable: ppu.isBuildable,
    isZop100m: ppu.isProtectedCoastalBeltZop,
    maxKig: ppu.maxKig,
    maxKis: ppu.maxKis,
    maxFloors: ppu.maxFloors,
    maxEaveHeightM: ppu.maxEaveHeightM,
    minGreenPct: ppu.minGreenPct,
    minParcelAreaM2: ppu.minParcelAreaM2,
    minSetbackM: ppu.minSetbackM,
    minRoadSetbackM: ppu.minRoadSetbackM,
    parkingPerUnit: ppu.parkingPerUnit,
    maxFootprintM2,
    maxGrossBgpM2,
    minGreenAreaM2,
    maxRecommendedUnits,
  };

  // Market land & selling price calibration for this Zadar micro-location
  const seaLandMult = site.distanceToSeaKm <= 0.35 ? 1.28 : site.hasSeaView ? 1.12 : 1.0;
  const estimatedLandValueEur =
    Math.round((parcelAreaM2 * ZADAR_LAND_BENCHMARK_M2[zadarZone] * seaLandMult) / 1000) * 1000;
  const estimatedSalePriceEurM2 = Math.round(
    ZADAR_SALE_BENCHMARK_M2[zadarZone] * (site.distanceToSeaKm <= 0.4 ? 1.1 : 1.0),
  );

  // =========================================================================
  // 1. HIDDEN TRAPS & LEGAL RISK RADAR (8 REAL ZADAR COUNTY CHECKS)
  // =========================================================================
  const risks: ParcelRiskItem[] = [];

  // Risk 1: Non-buildable spatial plan zone
  if (!ppu.isBuildable) {
    risks.push({
      id: 'non_buildable',
      category: 'Prostorni plan',
      title: `Izvan građevinskog područja (${ppu.zoneLabel})`,
      severity: 'critical',
      detail: `ISPU prostorni plan (${ppu.planTitle}) svrstava ovu česticu u negrađevinsku namjenu. Klasična stambena ili turistička novogradnja nije dopuštena bez izmjene PPU-a.`,
      impactLabel: 'ZABRANA GRADNJE',
    });
  } else {
    risks.push({
      id: 'buildable_ok',
      category: 'Prostorni plan',
      title: `Građevinska zona ${legal.zoneCode} — gradnja dopuštena`,
      severity: 'ok',
      detail: `Dopušteno max ${maxFootprintM2} m² tlocrtno (k_ig ≤ ${ppu.maxKig}), max ${maxGrossBgpM2} m² BGP (k_is ≤ ${ppu.maxKis}), do ${ppu.maxFloors} etaža i vijenac ≤ ${ppu.maxEaveHeightM} m.`,
      impactLabel: `Max ${maxGrossBgpM2} m² BGP`,
    });
  }

  // Risk 2: ZOP 100 m Coastal Belt
  if (ppu.isProtectedCoastalBeltZop) {
    risks.push({
      id: 'zop_100m',
      category: 'Obalni pojas',
      title: 'ZOP 100 m — Zaštićeni obalni pojas mora!',
      severity: 'warning',
      detail: `Čestica je na samo ~${Math.round(site.distanceToSeaKm * 1000)} m od obalne linije. Podliježe strožim odredbama Zakona o prostornom uređenju (ZOP): obvezna provjera UPU-a, zabrana gradnje u pojasu 70–100 m za neizgrađene zone i strože očuvanje zelenila.`,
      impactLabel: 'Obvezna provjera UPU',
    });
  }

  // Risk 3: Minimum parcel area vs PPU limit
  if (ppu.isBuildable && parcelAreaM2 < ppu.minParcelAreaM2) {
    risks.push({
      id: 'small_parcel',
      category: 'Geometrija',
      title: `Čestica (${parcelAreaM2} m²) je manja od minimuma (${ppu.minParcelAreaM2} m²)`,
      severity: 'critical',
      detail: `Za samostojeću zgradu u ovoj zoni PPU traži min. ${ppu.minParcelAreaM2} m². Razmotrite poluugrađenu gradnju (dvojni objekt) ili dokup/spajanje susjedne čestice.`,
      impactLabel: `Manjak ${ppu.minParcelAreaM2 - parcelAreaM2} m²`,
    });
  }

  // Risk 4: Access road width & frontage bottleneck (OSM live + DGU frontage)
  if (frontageEdgeM < 11.5) {
    risks.push({
      id: 'narrow_frontage',
      category: 'Pristupni put',
      title: `Uska fronta čestice prema ulici (${frontageEdgeM} m)`,
      severity: frontageEdgeM < 6.5 ? 'critical' : 'warning',
      detail: `Uz obvezni odmak od susjednih međa (2 × ${ppu.minSetbackM} m), na uskoj čestici ostaje samo ~${Math.max(0, frontageEdgeM - ppu.minSetbackM * 2).toFixed(1)} m neto širine za objekt.`,
      impactLabel: `Fronta ${frontageEdgeM} m`,
    });
  }
  if (accessRoad && (accessRoad.status === 'narrow' || accessRoad.status === 'missing' || accessRoad.status === 'unpaved')) {
    risks.push({
      id: 'access_road_osm',
      category: 'Pristupni put',
      title:
        accessRoad.status === 'missing'
          ? 'Nije pronađen ucrtan javni prilaz (OSM)'
          : accessRoad.status === 'narrow'
            ? 'Uzak / sporedni pristupni put'
            : 'Neasfaltirana pristupna cesta',
      severity: accessRoad.status === 'missing' ? 'critical' : 'warning',
      detail: accessRoad.note,
      impactLabel: accessRoad.estimatedWidthM ? `~${accessRoad.estimatedWidthM} m širina` : 'Provjeriti ZIS',
    });
  } else if (accessRoad?.status === 'ok') {
    risks.push({
      id: 'access_road_ok',
      category: 'Pristupni put',
      title: `Uredan prometni pristup (${accessRoad.roadName || accessRoad.highwayType})`,
      severity: 'ok',
      detail: accessRoad.note,
    });
  }

  // Risk 5: Steep terrain slope & Zadar karst Cut & Fill cost
  const cutFillPreview = computeCutAndFillReport(
    {
      ...baseConfig,
      terrainSlopeDeg: Math.round(siteWithPpu.realSlopeDeg),
      siteLocation: siteWithPpu,
    },
    { zadarZone },
  );
  if (siteWithPpu.realSlopeDeg >= 7.5) {
    risks.push({
      id: 'karst_slope',
      category: 'Reljef & Krš',
      title: `Izražen nagib terena (${siteWithPpu.realSlopeDeg}°) — veći trošak iskopa i AB zidova`,
      severity: siteWithPpu.realSlopeDeg >= 13 ? 'critical' : 'warning',
      detail: `Na padini u zadarskom kršu procjenjuje se ~${cutFillPreview.totalCutM3} m³ iskopa i ${cutFillPreview.totalRetainingWallLengthM} m AB potpornih zidova. Kaskadni projekt ili suteren štedi na nasipu!`,
      impactLabel: `~${cutFillPreview.totalInclVatEur.toLocaleString('hr-HR')} €`,
    });
  }

  // Risk 6: Neighbor shadows & Sea-view obstruction
  const seaViewsBase = analyzeSeaViewByFloor(baseConfig, siteWithPpu);
  const shadowsSummer = analyzeNeighborShadows(baseConfig, siteWithPpu, 'summer');
  const shadedHoursSummer = shadowsSummer.slots.filter((s) => s.shadedByNeighbor).length;
  const gndSea = seaViewsBase[0]?.openSeaViewPct ?? 0;
  const topSea = seaViewsBase[seaViewsBase.length - 1]?.openSeaViewPct ?? 0;

  if (shadedHoursSummer >= 3) {
    risks.push({
      id: 'neighbor_shadow',
      category: 'Sjene susjeda',
      title: `Susjedne zgrade bacaju sjenu na terasu/bazen (${shadedHoursSummer} h dnevno)`,
      severity: 'warning',
      detail: `Analiza stvarnih OSM susjeda pokazuje zasjenjenje okućnice u ${shadedHoursSummer} satnih termina ljeti. Pozicionirajte bazen i terasu dalje od blokirajućih susjeda.`,
      impactLabel: `${shadedHoursSummer} h sjene`,
    });
  }
  if (siteWithPpu.hasSeaView && topSea - gndSea >= 25) {
    risks.push({
      id: 'sea_view_elevation',
      category: 'Pogled na more',
      title: `Prizemlje ima zaklonjen pogled (${gndSea}%), ali gornja etaža otvara ${topSea}% mora!`,
      severity: 'ok',
      detail: `Dizanje objekta na P+1 / P+2 ili dodavanje krovne penthouse terase značajno povećava prodajnu cijenu €/m² na ovoj čestici.`,
      impactLabel: `+${topSea - gndSea}% pogleda`,
    });
  }

  // Risk 7: Existing DGU DKP Buildings (Demolition vs Komunalni credit)
  if (siteWithPpu.existingDguBuildings && siteWithPpu.existingDguBuildings.length > 0) {
    const demo = computeDemolitionAndReconstructionAnalysis(
      siteWithPpu.existingDguBuildings,
      parcelAreaM2,
      ZADAR_ZONES[zadarZone].municipalFeeEurM3,
    );
    risks.push({
      id: 'existing_dkp_buildings',
      category: 'DGU Katastar',
      title: `Postojeća gradnja na čestici (${demo.buildingCount} obj. · ${demo.totalFootprintM2} m²)`,
      severity: 'warning',
      detail: `Trošak rušenja i odvoza šute ~${demo.demolitionAndDisposalEur.toLocaleString('hr-HR')} €, ali legalni volumen (~${demo.estimatedDemolitionVolumeM3} m³) donosi ~${demo.municipalContributionCreditEur.toLocaleString('hr-HR')} € uštede na komunalnom doprinosu!`,
      impactLabel: `Neto ${demo.netBudgetImpactEur > 0 ? '+' : ''}${demo.netBudgetImpactEur.toLocaleString('hr-HR')} €`,
    });
  }

  // Risk 8: Parking tightness for apartments
  if (maxRecommendedUnits >= 4 && !canDoUndergroundGarage) {
    risks.push({
      id: 'parking_tight',
      category: 'Parking (GUP)',
      title: `Ograničen prostor za vanjski parking (max ~${maxSurfaceParkingSpaces} VPM)`,
      severity: 'warning',
      detail: `Uz obvezu ${ppu.parkingPerUnit} PM/stanu i ${ppu.minGreenPct}% zelenila, za veći broj stanova nužna je podzemna garaža ili smanjenje broja stanova.`,
      impactLabel: `${ppu.parkingPerUnit} PM/stan`,
    });
  }

  // =========================================================================
  // 2. SYNTHESIZE 3 COMPLETE, READY-TO-BUILD 3D VARIANTS TAILORED TO PARCEL!
  // =========================================================================
  const makeParcelSyncedBase = (presetId: 'house' | 'villa' | 'apartment'): BuildingConfig => {
    const c = structuredClone(BUILDING_PRESETS[presetId].config);
    c.siteLocation = structuredClone(siteWithPpu);
    c.terrainSlopeDeg = Math.round(siteWithPpu.realSlopeDeg);
    c.climateZone = 'coastal';
    c.seismicZone = 'dalmatia';
    c.soilClass = siteWithPpu.realSlopeDeg >= 8 ? 'A' : 'B';
    return c;
  };

  // --- VARIANT 1: EKONOMIČNA (Compact, low karst excavation, fast payback, nZEB A) ---
  const ecoBase = makeParcelSyncedBase('house');
  const ecoFit = computeGupAutoFit(ecoBase, siteWithPpu);
  const ecoW = Math.max(7.5, Math.min(10.5, Number((ecoFit.widthM * 0.85).toFixed(1))));
  const ecoL = Math.max(7.0, Math.min(9.5, Number((ecoFit.lengthM * 0.85).toFixed(1))));
  const ecoFloors = Math.max(1, Math.min(2, ppu.maxFloors));
  const ecoCfg: BuildingConfig = {
    ...ecoBase,
    projectName: `Ekonomična kuća — ${siteWithPpu.name.replace('Zadar — ', '')}`,
    widthM: ecoW,
    lengthM: ecoL,
    floors: ecoFloors,
    hasBasement: false,
    hasGarage: false,
    hasPool: false,
    hasLWing: false,
    hasPergola: false,
    masonry: 'porotherm_25_s',
    facadeInsulation: 'eps_graphite_031',
    facadeInsulationThicknessMm: 140,
    windowProfile: 'rehau_synego',
    glazing: 'triple_lowe_44',
    hvacSystem: 'heat_pump_daikin',
    roofShape: 'gable',
    roofCovering: 'tondach_mediteran',
    siteLocation: { ...siteWithPpu, buildingRotationDeg: ecoFit.buildingRotationDeg },
  };
  const variantEco = evaluateCandidateVariant(
    'economic',
    'Ekonomična',
    `Kompaktna nZEB kuća (${ecoW}×${ecoL} m · ${ecoFloors} et.)`,
    'Obiteljska / Najam — niski rizik',
    'Najniži početni kapital i minimalan iskop u zadarskom kršu (bez podruma i lifta), uz očuvan nZEB energetski razred.',
    [
      'Porotherm 25 S + 14 cm grafitni EPS',
      'PVC Rehau Synego troslojno staklo',
      'Dizalica topline · bez skupog iskopa podruma',
    ],
    ecoCfg,
    zadarZone,
    estimatedLandValueEur,
    estimatedSalePriceEurM2,
    siteWithPpu,
  );

  // --- VARIANT 2: OPTIMALNA (Auto-picks highest profit: Multi-Unit Apartments vs Modern Adriatic Villa!) ---
  // Candidate 2A: Maximized Apartment Building (if parcel & zone allow >= 3 units)
  const canBuildApartments =
    ppu.isBuildable &&
    parcelAreaM2 >= 480 &&
    ppu.maxFloors >= 3 &&
    ['S', 'M1', 'M2'].includes(ppu.zoneCode) &&
    maxRecommendedUnits >= 3;

  let optAptVariant: AdvisorVariant | null = null;
  if (canBuildApartments) {
    const aptBase = makeParcelSyncedBase('apartment');
    const aptFit = computeGupAutoFit(aptBase, siteWithPpu);
    const optFloors = Math.min(ppu.maxFloors, ppu.maxFloors >= 4 && parcelAreaM2 >= 680 ? 4 : 3);
    const unitsPerFloor = Math.max(
      1,
      Math.min(
        4,
        Math.floor(maxRecommendedUnits / Math.max(1, optFloors)),
      ),
    );
    const totalUnits = optFloors * unitsPerFloor;
    const needsUgGarage = totalUnits * ppu.parkingPerUnit > maxSurfaceParkingSpaces && canDoUndergroundGarage;
    const baseMu = getDefaultMultiUnitConfig(aptBase, zadarZone);
    const aptCfg: BuildingConfig = {
      ...aptBase,
      projectName: `Stambena zgrada (${totalUnits} st.) — ${siteWithPpu.name.replace('Zadar — ', '')}`,
      widthM: aptFit.widthM,
      lengthM: aptFit.lengthM,
      floors: optFloors,
      hasBasement: false,
      hasPool: false,
      hasBalcony: true,
      roofShape: 'flat',
      roofCovering: 'sika_flat_gravel',
      masonry: 'porotherm_25_profi',
      facadeInsulation: 'rockwool_frontrock',
      facadeInsulationThicknessMm: 140,
      windowProfile: 'rehau_synego',
      glazing: 'triple_lowe_44',
      hvacSystem: 'heat_pump_pv',
      multiUnit: {
        ...baseMu,
        enabled: true,
        unitsPerFloor,
        hasElevator: optFloors >= 4,
        hasUndergroundGarage: needsUgGarage,
        garageSpaces: needsUgGarage ? Math.ceil(totalUnits * 1.1) : 0,
        outdoorParkingSpaces: needsUgGarage
          ? Math.max(2, Math.ceil(totalUnits * 0.5))
          : Math.ceil(totalUnits * ppu.parkingPerUnit),
        hasPenthouseTerrace: siteWithPpu.hasSeaView,
        landCostEur: estimatedLandValueEur,
        targetSalePriceEurM2: estimatedSalePriceEurM2,
      },
      siteLocation: { ...siteWithPpu, buildingRotationDeg: aptFit.buildingRotationDeg },
    };
    optAptVariant = evaluateCandidateVariant(
      'optimal',
      'Optimalna',
      `Urbana zgrada (${totalUnits} stanova · ${optFloors} et.)`,
      'Investitorski maksimum profita',
      `Maksimalno iskorišten zakonski k_ig/k_is u zoni ${legal.zoneCode} za ${totalUnits} prodajnih stanova${needsUgGarage ? ' uz podzemnu garažu' : ' s vanjskim parkingom (bez skupe podzemne garaže)'}.`,
      [
        `${totalUnits} stambenih jedinica (${unitsPerFloor}/katu)`,
        'Porotherm Profi + 14 cm kamena vuna A1',
        needsUgGarage ? 'Podzemna garaža + lift' : 'Optimizirano bez podzemne garaže',
      ],
      aptCfg,
      zadarZone,
      estimatedLandValueEur,
      estimatedSalePriceEurM2,
      siteWithPpu,
    );
  }

  // Candidate 2B: Optimal Modern Adriatic Villa with Pool & Solar PV
  const villaOptBase = makeParcelSyncedBase('villa');
  const villaFit = computeGupAutoFit(villaOptBase, siteWithPpu);
  const villaOptFloors = Math.max(1, Math.min(2, ppu.maxFloors));
  const villaOptCfg: BuildingConfig = {
    ...villaOptBase,
    projectName: `Optimalna vila s bazenom — ${siteWithPpu.name.replace('Zadar — ', '')}`,
    widthM: Math.min(13.5, villaFit.widthM),
    lengthM: Math.min(10.0, villaFit.lengthM),
    floors: villaOptFloors,
    hasBasement: false,
    hasPool: parcelAreaM2 >= 360,
    hasPergola: true,
    hasGarage: parcelAreaM2 >= 500,
    hasBalcony: villaOptFloors >= 2,
    roofShape: 'flat',
    roofCovering: 'sika_flat_gravel',
    masonry: 'porotherm_25_profi',
    facadeInsulation: 'rockwool_frontrock',
    facadeInsulationThicknessMm: 160,
    windowProfile: 'feal_termo85',
    glazing: 'triple_lowe_44',
    hvacSystem: 'heat_pump_pv',
    solarEv: {
      enabled: true,
      pvKwp: 8,
      batteryKwh: 10,
      hasEvCharger: true,
      evChargerKw: 11,
      evAnnualKm: 15000,
      annualConsumptionKwh: 11500,
      includeFzoeuSubsidy: true,
    },
    siteLocation: { ...siteWithPpu, buildingRotationDeg: villaFit.buildingRotationDeg },
  };
  const optVillaVariant = evaluateCandidateVariant(
    'optimal',
    'Optimalna',
    `Moderna jadranska vila (${villaOptCfg.widthM}×${villaOptCfg.lengthM} m · P+${villaOptFloors - 1})`,
    'Vila s bazenom & Solar PV — best ROI',
    'Najbolji omjer troška gradnje i prodajne/turističke vrijednosti na ovoj čestici — grijani bazen, 8 kW solarna elektrana i ALU stolarija.',
    [
      'Porotherm Profi + 16 cm kamena vuna A1',
      'ALU Feal Termo 85 + bazen + pergola',
      'Solarna elektrana 8 kW + baterija + EV',
    ],
    villaOptCfg,
    zadarZone,
    estimatedLandValueEur,
    estimatedSalePriceEurM2,
    siteWithPpu,
  );

  const variantOptimal =
    optAptVariant && optAptVariant.netProfitEur > optVillaVariant.netProfitEur
      ? optAptVariant
      : optVillaVariant;

  // --- VARIANT 3: PREMIUM (Flagship Luxury Villa / Penthouse with Schüco ALU, Pool, Pergola, Roof Terrace & Solar!) ---
  const premBase = makeParcelSyncedBase(
    canBuildApartments && parcelAreaM2 >= 750 ? 'apartment' : 'villa',
  );
  const premFit = computeGupAutoFit(premBase, siteWithPpu);
  const isPremApt = canBuildApartments && parcelAreaM2 >= 750 && variantOptimal.unitCount === 1;
  let premCfg: BuildingConfig;
  let premTitle: string;
  let premArch: string;
  let premRationale: string;
  let premHighlights: string[];

  if (isPremApt) {
    const pf = Math.min(ppu.maxFloors, 3);
    const upf = Math.max(1, Math.min(3, Math.floor(maxRecommendedUnits / pf)));
    const totU = pf * upf;
    const baseMu = getDefaultMultiUnitConfig(premBase, zadarZone);
    premCfg = {
      ...premBase,
      projectName: `Premium rezidencija (${totU} luksuzna st.) — ${siteWithPpu.name.replace('Zadar — ', '')}`,
      widthM: premFit.widthM,
      lengthM: premFit.lengthM,
      floors: pf,
      hasPool: true,
      hasBalcony: true,
      hasPergola: true,
      roofShape: 'flat',
      roofCovering: 'bauder_green_roof',
      masonry: 'ab_zid_200',
      facadeInsulation: 'rockwool_frontrock',
      facadeInsulationThicknessMm: 180,
      windowProfile: 'schuco_aws75',
      glazing: 'triple_solar_control',
      shading: 'raffstore',
      hvacSystem: 'heat_pump_pv_hrv',
      multiUnit: {
        ...baseMu,
        enabled: true,
        unitsPerFloor: upf,
        hasElevator: true,
        hasUndergroundGarage: true,
        garageSpaces: Math.ceil(totU * 1.5),
        outdoorParkingSpaces: 2,
        hasPenthouseTerrace: true,
        landCostEur: estimatedLandValueEur,
        targetSalePriceEurM2: Math.round(estimatedSalePriceEurM2 * 1.16),
      },
      siteLocation: { ...siteWithPpu, buildingRotationDeg: premFit.buildingRotationDeg },
    };
    premTitle = `Premium penthouse rezidencija (${totU} st. · krovna terasa)`;
    premArch = 'Luksuzna novogradnja za DACH/strane kupce';
    premRationale =
      'Vrhunska specifikacija (Schüco ALU, 18 cm vuna, lift, podzemna garaža, krovna terasa) za maksimalnu cijenu po m² u Zadru.';
    premHighlights = [
      'Schüco AWS 75 ALU + solarno staklo + Raffstore',
      'Lift + podzemna garaža + krovna penthouse terasa',
      'Dizalica topline + rekuperacija + fotonapon (A+)',
    ];
  } else {
    const premFloors = Math.max(1, Math.min(ppu.maxFloors, siteWithPpu.hasSeaView ? 3 : 2));
    premCfg = {
      ...premBase,
      projectName: `Premium Jadranska Vila — ${siteWithPpu.name.replace('Zadar — ', '')}`,
      widthM: Math.min(15.0, premFit.widthM),
      lengthM: Math.min(11.0, premFit.lengthM),
      floors: premFloors,
      hasBasement: siteWithPpu.realSlopeDeg >= 10,
      hasPool: true,
      poolLengthM: 9.5,
      poolWidthM: 4.0,
      hasPergola: true,
      hasGarage: parcelAreaM2 >= 450,
      hasLWing: parcelAreaM2 >= 620,
      hasBalcony: premFloors >= 2,
      roofShape: 'flat',
      roofCovering: 'bauder_green_roof',
      masonry: 'ab_zid_200',
      facadeInsulation: 'rockwool_frontrock',
      facadeInsulationThicknessMm: 180,
      windowProfile: 'schuco_aws75',
      glazing: 'triple_solar_control',
      shading: 'raffstore',
      hvacSystem: 'heat_pump_pv_hrv',
      solarEv: {
        enabled: true,
        pvKwp: 12,
        batteryKwh: 15,
        hasEvCharger: true,
        evChargerKw: 22,
        evAnnualKm: 18000,
        annualConsumptionKwh: 16500,
        includeFzoeuSubsidy: true,
      },
      siteLocation: { ...siteWithPpu, buildingRotationDeg: premFit.buildingRotationDeg },
    };
    premTitle = `Premium Vila 5★ (${premCfg.widthM}×${premCfg.lengthM} m · ${premFloors} et.)`;
    premArch = 'Luksuzna vila za prodaju / 5★ turizam';
    premRationale =
      'Beskompromisna jadranska arhitektura s velikim Schüco ALU stijenama, bazenom 9.5 m, bioklimatskom pergolom, 12 kW solarom i A+ nZEB certifikatom.';
    premHighlights = [
      'AB konstrukcija + 18 cm kamena vuna + Schüco ALU',
      'Bazen 9.5×4 m + bioklimatska pergola + Raffstore',
      '12 kW Solar PV + 15 kWh baterija + EV + rekuperacija',
    ];
  }

  const variantPremium = evaluateCandidateVariant(
    'premium',
    'Premium',
    premTitle,
    premArch,
    premRationale,
    premHighlights,
    premCfg,
    zadarZone,
    estimatedLandValueEur,
    estimatedSalePriceEurM2,
    siteWithPpu,
  );

  const variants = [variantEco, variantOptimal, variantPremium];
  // Mark highest-ROI / highest-profit variant as recommended
  let bestIdx = 1;
  let bestScore = -Infinity;
  variants.forEach((v, idx) => {
    const score = v.roiPct * 1.4 + v.netProfitEur / 12000;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  variants[bestIdx].recommended = true;
  const winner = variants[bestIdx];

  const criticalCount = risks.filter((r) => r.severity === 'critical').length;
  const warningCount = risks.filter((r) => r.severity === 'warning').length;

  let feasibilityScore = ppu.isBuildable ? 88 : 18;
  feasibilityScore -= criticalCount * 22;
  feasibilityScore -= warningCount * 7;
  if (siteWithPpu.hasSeaView) feasibilityScore += 6;
  if (winner.roiPct >= 22) feasibilityScore += 6;
  feasibilityScore = Math.max(8, Math.min(98, Math.round(feasibilityScore)));

  const feasibilityVerdict = !ppu.isBuildable
    ? 'Visoki rizik — negrađevinska zona prema ISPU prostornom planu'
    : feasibilityScore >= 78
      ? 'Izvrsna investicijska čestica — snažan profitni potencijal'
      : feasibilityScore >= 55
        ? 'Dobra čestica uz nekoliko urbanističkih/tehničkih opreza'
        : 'Zahtjevna čestica — obvezna detaljna provjera prije kupnje';

  const bestStrategyHeadline = !ppu.isBuildable
    ? `Gradnja trenutno nije dopuštena u zoni ${legal.zoneCode}`
    : winner.unitCount > 1
      ? `Najveći profit donosi zgrada s ${winner.unitCount} stanova (${winner.roiPct}% ROI · +${winner.netProfitEur.toLocaleString('hr-HR')} €)`
      : `Najveći povrat donosi ${winner.title} (${winner.roiPct}% ROI · +${winner.netProfitEur.toLocaleString('hr-HR')} €)`;

  const bestStrategyExplanation = !ppu.isBuildable
    ? `Prije bilo kakve kupnje provjerite u Upravnom odjelu za prostorno uređenje Grada Zadra / Zadarske županije je li planirana prenamjena u građevinsku zonu.`
    : `Na parceli od ${parcelAreaM2} m² (${siteWithPpu.cadastralMunicipality}, k.č. ${siteWithPpu.parcelNumber}) zakon dopušta do ${maxFootprintM2} m² tlocrtno i ${maxGrossBgpM2} m² BGP. Varijanta „${winner.badge}” ostvaruje najbolji omjer kapitala (${winner.totalInvestmentEur.toLocaleString('hr-HR')} €) i tržišne vrijednosti (${winner.estimatedMarketValueEur.toLocaleString('hr-HR')} €).`;

  return {
    site: siteWithPpu,
    zadarZone,
    legal,
    risks,
    criticalCount,
    warningCount,
    feasibilityScore,
    feasibilityVerdict,
    bestStrategyHeadline,
    bestStrategyExplanation,
    estimatedLandValueEur,
    estimatedSalePriceEurM2,
    variants,
  };
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Opens a crisp A4 Executive PDF Feasibility Study for the selected parcel & its 3 variants */
export function openParcelFeasibilityPdf(
  report: ParcelFeasibilityReport,
  renderPngDataUrl: string | null,
): void {
  const win = window.open('', '_blank', 'width=980,height=900');
  if (!win) return;
  const today = new Date().toLocaleDateString('hr-HR');
  const { site, legal } = report;

  const risksHtml = report.risks
    .map((r) => {
      const col = r.severity === 'critical' ? '#B42318' : r.severity === 'warning' ? '#9A5807' : '#1B6B40';
      const lbl = r.severity === 'critical' ? 'KRITIČNO' : r.severity === 'warning' ? 'OPREZ' : 'UREDNO';
      return `<tr>
        <td style="font-family:monospace;font-weight:700;color:${col};white-space:nowrap;">${lbl}</td>
        <td><strong>${esc(r.title)}</strong><div style="font-size:9.5px;color:#53524D;margin-top:2px;">${esc(r.detail)}</div></td>
        <td style="text-align:right;font-family:monospace;font-weight:600;white-space:nowrap;">${esc(r.impactLabel ?? '—')}</td>
      </tr>`;
    })
    .join('');

  const variantsHtml = report.variants
    .map(
      (v) => `<tr style="${v.recommended ? 'background:#F6F5F1;font-weight:600;' : ''}">
        <td>${esc(v.badge)}${v.recommended ? ' ★' : ''}<div style="font-size:9.5px;color:#53524D;font-weight:400;">${esc(v.title)}</div></td>
        <td style="font-family:monospace;text-align:right;">${v.grossBgpM2} m² / ${v.unitCount} jed.</td>
        <td style="font-family:monospace;text-align:right;">${v.totalInvestmentEur.toLocaleString('hr-HR')} €</td>
        <td style="font-family:monospace;text-align:right;">${v.estimatedMarketValueEur.toLocaleString('hr-HR')} €</td>
        <td style="font-family:monospace;text-align:right;color:${v.netProfitEur >= 0 ? '#1B6B40' : '#B42318'};font-weight:700;">${v.netProfitEur >= 0 ? '+' : ''}${v.netProfitEur.toLocaleString('hr-HR')} €</td>
        <td style="font-family:monospace;text-align:right;font-weight:700;">${v.roiPct}%</td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html><html lang="hr"><head><meta charset="UTF-8"/>
  <title>Elaborat izvodljivosti — k.č. ${esc(site.parcelNumber)} (${esc(site.cadastralMunicipality)})</title>
  <style>
    @page { size: A4; margin: 11mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color:#141413; font-size:11px; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .print-bar { position:sticky; top:0; background:#141413; color:#fff; padding:8px 16px; display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; }
    .print-btn { background:#B8502A; color:#fff; border:none; padding:6px 14px; border-radius:4px; font-weight:700; cursor:pointer; }
    @media print { .print-bar { display:none; } }
    .wrap { max-width:790px; margin:0 auto; }
    .head { display:flex; justify-content:space-between; border-bottom:2px solid #141413; padding-bottom:10px; margin-bottom:12px; }
    .sec { font-size:9px; font-family:monospace; text-transform:uppercase; letter-spacing:.1em; color:#7A7972; font-weight:700; margin:14px 0 6px; }
    .grid2 { display:grid; grid-template-columns:1.1fr 1fr; gap:12px; }
    .card { border:1px solid rgba(20,20,19,.14); border-radius:5px; padding:10px; background:#FCFBF8; }
    table { width:100%; border-collapse:collapse; font-size:10px; }
    th { text-align:left; background:#F6F5F1; padding:6px; border-bottom:1.5px solid #141413; font-size:9px; text-transform:uppercase; }
    td { padding:6px; border-bottom:1px solid rgba(20,20,19,.08); vertical-align:top; }
  </style></head><body>
  <div class="print-bar">
    <span><strong>STRUKTURA 3D</strong> — Urbanistički &amp; Investitorski Elaborat Izvodljivosti Čestice</span>
    <button class="print-btn" onclick="window.print()">Spremi PDF / Ispiši</button>
  </div>
  <div class="wrap">
    <div class="head">
      <div>
        <div style="font-size:10px;font-weight:700;letter-spacing:.14em;color:#B8502A;text-transform:uppercase;">STRUKTURA 3D · AI URBANISTIČKI SAVJETNIK</div>
        <h1 style="font-size:18px;margin:2px 0;">Elaborat izvodljivosti — ${esc(site.cadastralMunicipality)}, k.č. ${esc(site.parcelNumber)}</h1>
        <div style="font-size:10.5px;color:#53524D;">${esc(site.name)} · ${esc(legal.planTitle)} · Datum: ${today}</div>
      </div>
      <div style="text-align:right;">
        <div style="background:#141413;color:#F6F5F1;padding:4px 10px;border-radius:4px;font-family:monospace;font-weight:700;font-size:13px;">OCJENA ${report.feasibilityScore}/100</div>
        <div style="font-size:9.5px;color:#53524D;margin-top:4px;">Zona ${esc(legal.zoneCode)} · ${legal.parcelAreaM2} m²</div>
      </div>
    </div>

    <div class="grid2">
      <div class="card">
        <div class="sec" style="margin-top:0;">Što zakon dopušta na čestici</div>
        <div><strong>Namjena:</strong> ${esc(legal.zoneFullName)} (${legal.isBuildable ? 'GRAĐEVINSKO' : 'ZABRANA'})</div>
        <div><strong>Max tlocrtno (k_ig ≤ ${legal.maxKig}):</strong> ${legal.maxFootprintM2} m²</div>
        <div><strong>Max ukupno BGP (k_is ≤ ${legal.maxKis}):</strong> ${legal.maxGrossBgpM2} m²</div>
        <div><strong>Katnost &amp; vijenac:</strong> do ${legal.maxFloors} etaža / ≤ ${legal.maxEaveHeightM} m</div>
        <div><strong>Odmaki &amp; zelenilo:</strong> susjed ≥ ${legal.minSetbackM} m, ulica ≥ ${legal.minRoadSetbackM} m, zelenilo ≥ ${legal.minGreenPct}% (${legal.minGreenAreaM2} m²)</div>
        <div><strong>Reljef &amp; more:</strong> nagib ${site.realSlopeDeg}° · ${site.elevationM} m n.v. · more ${site.distanceToSeaKm} km</div>
      </div>
      <div class="card" style="padding:0;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#F2F0EA;">
        ${renderPngDataUrl ? `<img src="${renderPngDataUrl}" style="width:100%;height:168px;object-fit:cover;"/>` : `<div style="color:#7A7972;">3D Prikaz čestice</div>`}
      </div>
    </div>

    <div class="card" style="margin-top:10px;background:#141413;color:#F6F5F1;">
      <div style="font-size:9px;font-family:monospace;color:#D9825B;text-transform:uppercase;letter-spacing:.08em;">PREPORUČENA STRATEGIJA ZA NAJVEĆI PROFIT</div>
      <div style="font-size:13px;font-weight:700;margin-top:2px;">${esc(report.bestStrategyHeadline)}</div>
      <div style="font-size:10px;color:rgba(255,255,255,.78);margin-top:3px;">${esc(report.bestStrategyExplanation)}</div>
    </div>

    <div class="sec">1. Usporedba 3 gotove 3D varijante za ovu česticu</div>
    <table>
      <thead><tr><th>Varijanta</th><th style="text-align:right;">BGP / Jed.</th><th style="text-align:right;">Investicija</th><th style="text-align:right;">Tržišna vrij.</th><th style="text-align:right;">Neto dobit</th><th style="text-align:right;">ROI</th></tr></thead>
      <tbody>${variantsHtml}</tbody>
    </table>

    <div class="sec">2. Radar skrivenih zamki i urbanističkih rizika</div>
    <table>
      <thead><tr><th>Status</th><th>Nalaz i preporuka</th><th style="text-align:right;">Utjecaj</th></tr></thead>
      <tbody>${risksHtml}</tbody>
    </table>
  </div></body></html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
