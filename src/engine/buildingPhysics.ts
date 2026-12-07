import {
  CLIMATE_ZONES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  FLOOR_SCREEDS,
  FOUNDATION_XPS,
  GLAZINGS,
  HVAC_SYSTEMS,
  INTERIOR_PLASTERS,
  MASONRY_CATALOG,
  MORTARS,
  ROOF_INSULATIONS,
  SHADING_OPTIONS,
  SLAB_TYPES,
  WINDOW_INSTALLS,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BuildingConfig,
  EnergyClass,
  EngineeringCheck,
  PhysicsReport,
  WallLayerSpec,
} from '../types/building';
import { getTotalOpeningsStats } from './structural';

const R_SI_WALL = 0.13;
const R_SE_WALL = 0.04;
const R_SI_ROOF = 0.10;
const R_SE_ROOF = 0.04;
const R_SI_FLOOR = 0.17;
const R_SE_FLOOR = 0.04;

/** Magnus saturation vapor pressure (Pa) at temperature T (C) */
function satVaporPressurePa(tempC: number): number {
  if (tempC >= 0) {
    return 610.5 * Math.exp((17.269 * tempC) / (237.3 + tempC));
  }
  return 610.5 * Math.exp((21.875 * tempC) / (265.5 + tempC));
}

/** Inverse Magnus: dew point (C) for partial vapor pressure p (Pa) */
function dewPointFromPa(pPa: number): number {
  const clamped = Math.max(50, pPa);
  const ln = Math.log(clamped / 610.5);
  return (237.3 * ln) / (17.269 - ln);
}

function classifyEnergy(qHnd: number, climateZone: string): EnergyClass {
  // Croatian energy certificate scale (Kontinentalna vs Primorska slightly adjusted)
  const scale = climateZone === 'coastal' ? 0.65 : 1.0;
  if (qHnd <= 15 * scale) return 'A+';
  if (qHnd <= 25 * scale) return 'A';
  if (qHnd <= 50 * scale) return 'B';
  if (qHnd <= 100 * scale) return 'C';
  if (qHnd <= 150 * scale) return 'D';
  if (qHnd <= 200 * scale) return 'E';
  if (qHnd <= 250 * scale) return 'F';
  return 'G';
}

export function evaluateBuildingPhysics(config: BuildingConfig): PhysicsReport {
  const checks: EngineeringCheck[] = [];

  const climate = CLIMATE_ZONES[config.climateZone];
  const masonry = MASONRY_CATALOG[config.masonry];
  const mortar = MORTARS[config.mortar];
  const facadeIns = FACADE_INSULATIONS[config.facadeInsulation];
  const facadeRender = FACADE_RENDERS[config.facadeRender];
  const interiorPlaster = INTERIOR_PLASTERS[config.interiorPlaster];
  const roofIns = ROOF_INSULATIONS[config.roofInsulation];
  const xps = FOUNDATION_XPS[config.foundationXpsGrade];
  const winProfile = WINDOW_PROFILES[config.windowProfile];
  const glazing = GLAZINGS[config.glazing];
  const winInstall = WINDOW_INSTALLS[config.windowInstall];
  const shading = SHADING_OPTIONS[config.shading];
  const screed = FLOOR_SCREEDS[config.floorScreed];
  const slabSpec = SLAB_TYPES[config.slabType];
  const hvac = HVAC_SYSTEMS[config.hvacSystem];

  // ---- 1. WALL LAYERS & U-VALUE (HRN EN ISO 6946) ----
  const isNonMasonry =
    masonry.category === 'rc_wall' ||
    masonry.category === 'clt_timber' ||
    masonry.category === 'timber_frame' ||
    masonry.category === 'steel_pir';
  const effMasonryLambda = isNonMasonry
    ? masonry.lambda
    : masonry.lambda * mortar.lambdaImpactFactor;

  interface RawLayer {
    name: string;
    thicknessMm: number;
    lambda: number;
    mu: number;
    colorHex: string;
    density: number;
    specificHeat: number;
  }

  const rawLayers: RawLayer[] = [
    {
      name: interiorPlaster.name,
      thicknessMm: interiorPlaster.thicknessMm,
      lambda: interiorPlaster.lambda,
      mu: interiorPlaster.mu,
      colorHex: '#e2e8f0',
      density: 1400,
      specificHeat: 1000,
    },
    {
      name: `${masonry.brand} ${masonry.name}`,
      thicknessMm: masonry.thicknessMm,
      lambda: effMasonryLambda,
      mu: masonry.mu,
      colorHex: masonry.colorHex,
      density: masonry.densityKgM3,
      specificHeat: masonry.specificHeatJkgK,
    },
  ];

  const effFacadeThickMm =
    config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm;

  if (effFacadeThickMm > 0) {
    rawLayers.push({
      name: 'Ljepilo za izolaciju (polimercement)',
      thicknessMm: 5,
      lambda: 0.8,
      mu: 25,
      colorHex: '#94a3b8',
      density: 1600,
      specificHeat: 1000,
    });
    rawLayers.push({
      name: `${facadeIns.name} (${effFacadeThickMm} mm)`,
      thicknessMm: effFacadeThickMm,
      lambda: facadeIns.lambda,
      mu: facadeIns.mu,
      colorHex: facadeIns.colorHex,
      density: facadeIns.densityKgM3,
      specificHeat: facadeIns.specificHeatJkgK,
    });
  }

  if (config.facadeInsulation === 'ventilated_hpl') {
    rawLayers.push({
      name: 'Zračni ventilirani sloj + Fundermax HPL 8 mm',
      thicknessMm: 48,
      lambda: 0.30,
      mu: 2,
      colorHex: '#475569',
      density: 500,
      specificHeat: 1000,
    });
  } else {
    rawLayers.push({
      name: `${facadeRender.brand} ${facadeRender.name} + armirni sloj`,
      thicknessMm: 6,
      lambda: 0.75,
      mu: facadeRender.mu,
      colorHex: config.facadeColorHex,
      density: 1650,
      specificHeat: 1000,
    });
  }

  const totalLayerR = rawLayers.reduce((acc, l) => acc + l.thicknessMm / 1000 / l.lambda, 0);
  const rTotalWall = R_SI_WALL + totalLayerR + R_SE_WALL;
  const uWall = Number((1 / rTotalWall).toFixed(3));

  // ---- Temperature profile & Glaser condensation (Inside 20°C 50% RH -> Outside design temp 80% RH) ----
  const tIn = 20.0;
  const tOut = climate.designTempExtC;
  const pIn = 0.50 * satVaporPressurePa(tIn); // ~1168 Pa
  const pOut = 0.80 * satVaporPressurePa(tOut);

  const totalSd = rawLayers.reduce((acc, l) => acc + (l.thicknessMm / 1000) * l.mu, 0);

  let rCum = R_SI_WALL;
  let sdCum = 0;
  let condensationHit = false;
  let condensationMarginMin = 99;

  const wallLayers: WallLayerSpec[] = rawLayers.map((l) => {
    const rLayer = l.thicknessMm / 1000 / l.lambda;
    const sdLayer = (l.thicknessMm / 1000) * l.mu;
    const tempStartC = tIn - ((tIn - tOut) * rCum) / rTotalWall;
    rCum += rLayer;
    sdCum += sdLayer;
    const tempEndC = tIn - ((tIn - tOut) * rCum) / rTotalWall;
    const pAtEnd = pIn - ((pIn - pOut) * sdCum) / Math.max(0.01, totalSd);
    const dewPointEndC = dewPointFromPa(pAtEnd);

    // Check interface before outer surface
    const margin = tempEndC - dewPointEndC;
    if (margin < condensationMarginMin) condensationMarginMin = margin;
    if (margin < -0.5) condensationHit = true;

    return {
      name: l.name,
      thicknessMm: l.thicknessMm,
      lambda: Number(l.lambda.toFixed(3)),
      mu: l.mu,
      rValue: Number(rLayer.toFixed(2)),
      sdValue: Number(sdLayer.toFixed(2)),
      tempStartC: Number(tempStartC.toFixed(1)),
      tempEndC: Number(tempEndC.toFixed(1)),
      dewPointEndC: Number(dewPointEndC.toFixed(1)),
      colorHex: l.colorHex,
    };
  });

  // Summer thermal phase shift (simplified EN ISO 13786 approximation in hours)
  let phaseShiftHours = 0;
  for (const l of rawLayers) {
    if (l.density > 0 && l.thicknessMm > 0) {
      const alphaTherm = l.lambda / (l.density * l.specificHeat); // m2/s
      const dM = l.thicknessMm / 1000;
      phaseShiftHours += (dM / Math.sqrt(Math.max(1e-9, alphaTherm))) * 0.0155;
    }
  }
  phaseShiftHours = Number(Math.min(20, Math.max(3.5, phaseShiftHours)).toFixed(1));

  // ---- 2. ROOF U-VALUE ----
  const rRoofStruct = config.roofStructure.startsWith('rc_') ? 0.1 : 0.18;
  const rRoofIns = config.roofInsulationThicknessMm / 1000 / roofIns.lambda;
  const rTotalRoof = R_SI_ROOF + 0.08 + rRoofStruct + rRoofIns + R_SE_ROOF;
  const uRoof = Number((1 / rTotalRoof).toFixed(3));

  // ---- 3. FLOOR ON GROUND U-VALUE ----
  const rFloorXps = config.foundationXpsThicknessMm / 1000 / xps.lambda;
  const rFloorScreed = 0.03 / 0.038 + 0.06 / 1.4; // screed + thin acoustic layer
  const rSoilEquivalent = 0.55; // EN ISO 13370 ground resistance contribution
  const rTotalFloor = R_SI_FLOOR + rFloorScreed + 0.14 + rFloorXps + rSoilEquivalent + R_SE_FLOOR;
  const uFloor = Number((1 / rTotalFloor).toFixed(3));

  // ---- 4. WINDOW Uw (HRN EN ISO 10077-1) ----
  // Standard reference window 1.23 x 1.48 m -> frame fraction ~28%, glass ~72%, lg/A ~ 2.45 m/m2
  const frameRatio = winProfile.material === 'ALU' ? 0.24 : 0.28;
  const glassRatio = 1 - frameRatio;
  const lgOverA = 2.45;
  const uWindow = Number(
    (glassRatio * glazing.ug + frameRatio * winProfile.uf + lgOverA * glazing.psiG).toFixed(2),
  );

  // ---- 5. CONDENSATION CHECKS (WALL & ROOF) ----
  const acrylicOnRockwool =
    config.facadeInsulation === 'rockwool_frontrock' && config.facadeRender === 'acrylic_basic';
  const missingRoofVaporBarrier =
    !config.hasVaporBarrier &&
    !config.roofStructure.startsWith('rc_') &&
    config.roofStructure !== 'steel_ipe_portal';

  let condensationRisk: 'none' | 'moderate' | 'high' = 'none';
  let condensationNote = 'Raspodjela paropropusnosti (s_d) od unutra prema van je ispravna — nema kondenzacije u slojevima.';

  if (missingRoofVaporBarrier) {
    condensationRisk = 'high';
    condensationNote = 'NEDOSTAJE parna brana u drvenom krovištu! Vodena para ulazi u izolaciju i uzrokuje kondenzaciju i truljenje rogova!';
  } else if (acrylicOnRockwool) {
    condensationRisk = 'high';
    condensationNote = 'Akrilna žbuka (μ=250) na kamenoj vuni (μ=1.3) blokira izlazak vlage iz zida — rizik kondenzacije i otpadanja fasade!';
  } else if (condensationHit) {
    condensationRisk = 'moderate';
    condensationNote = `Točka rosišta je dostignuta u hladnoj zoni zida pri ${tOut}°C (razlika ${condensationMarginMin.toFixed(1)}°C) — povećaj vanjsku izolaciju.`;
  }

  // ---- 6. BUILDING ANNUAL ENERGY BALANCE & nZEB (HR) ----
  const footprintAreaM2 = config.widthM * config.lengthM;
  const heatedAreaM2 = Number((footprintAreaM2 * config.floors * 0.85).toFixed(1)); // net heated floor area A_k
  const perimeterM = 2 * (config.widthM + config.lengthM);
  const grossFacadeAreaM2 = perimeterM * config.floors * (config.floorHeightM + config.slabThicknessMm / 1000);
  const openingsStats = getTotalOpeningsStats(config);
  const windowAreaM2 = Math.min(grossFacadeAreaM2 * 0.65, openingsStats.totalAreaM2);
  const opaqueWallAreaM2 = Math.max(10, grossFacadeAreaM2 - windowAreaM2);
  const roofAreaM2 = footprintAreaM2 * (config.roofShape === 'flat' ? 1.0 : 1.12);
  const envelopeAreaM2 = Number((opaqueWallAreaM2 + windowAreaM2 + roofAreaM2 + footprintAreaM2).toFixed(1));
  const glazingRatioPct = Number(((windowAreaM2 / Math.max(1, grossFacadeAreaM2)) * 100).toFixed(1));

  // Linear thermal bridge surcharge deltaU_TB
  const thermalBridgePsi = Number(
    (
      (effFacadeThickMm >= 120 ? 0.035 : effFacadeThickMm >= 60 ? 0.06 : 0.11) -
      winInstall.psiReduction
    ).toFixed(3),
  );

  // Transmission heat loss coeff H_T (W/K)
  const hTrans =
    opaqueWallAreaM2 * uWall +
    windowAreaM2 * uWindow +
    roofAreaM2 * uRoof +
    footprintAreaM2 * uFloor * 0.72 + // ground temperature damping factor
    envelopeAreaM2 * Math.max(0.015, thermalBridgePsi);

  // Ventilation heat loss coeff H_V (W/K)
  const heatedVolumeM3 = heatedAreaM2 * config.floorHeightM;
  const airChangeRate = hvac.hasHrvVentilation ? 0.45 * (1 - hvac.ventilationHeatRecovery) + 0.08 : 0.5;
  const hVent = 0.34 * airChangeRate * heatedVolumeM3;

  // Annual losses (kWh/yr)
  const annualHeatLossKwh = ((hTrans + hVent) * climate.hdd * 24) / 1000;

  // Solar + internal gains (south-weighted)
  const southWindowArea = windowAreaM2 * 0.42;
  const solarIrradianceKwhM2 = config.climateZone === 'coastal' ? 560 : 340;
  const solarGainKwh =
    southWindowArea * glazing.gFactor * (1 - shading.solarReduction * 0.18) * solarIrradianceKwhM2 * 0.62;
  const internalGainKwh = heatedAreaM2 * 18.5;
  const gainUtilization = Math.min(0.88, 0.72);
  const netHeatingDemandKwh = Math.max(heatedAreaM2 * 7.5, annualHeatLossKwh - (solarGainKwh + internalGainKwh) * gainUtilization);

  const qHndKwhM2a = Number((netHeatingDemandKwh / Math.max(1, heatedAreaM2)).toFixed(1));
  const deliveredEnergyKwhM2a = qHndKwhM2a / hvac.scop + 12 / hvac.scop; // +DHW
  const ePrimKwhM2a = Number((deliveredEnergyKwhM2a * hvac.primaryEnergyFactor).toFixed(1));

  const energyClass = classifyEnergy(qHndKwhM2a, config.climateZone);
  const annualHeatingCostEur = Math.round(
    (netHeatingDemandKwh / hvac.scop) * hvac.energyPriceEurPerKwh,
  );

  const nzebPass =
    uWall <= climate.uWallLimit &&
    uRoof <= climate.uRoofLimit &&
    uFloor <= climate.uFloorLimit &&
    uWindow <= climate.uWindowLimit &&
    ePrimKwhM2a <= climate.ePrimNzebLimit &&
    hvac.renewableSharePct >= 30;

  // ---- 7. ACOUSTIC INSULATION (Rw in dB — logarithmic area-weighted combination!) ----
  const wallRwDb = masonry.rwDb + (effFacadeThickMm > 0 ? facadeIns.rwBonusDb : 0);
  const windowRwDb = glazing.rwDb + (config.windowInstall === 'ral_tape' ? 2 : 0);
  const wFraction = windowAreaM2 / Math.max(1, grossFacadeAreaM2);
  const tauCombined =
    (1 - wFraction) * Math.pow(10, -wallRwDb / 10) + wFraction * Math.pow(10, -windowRwDb / 10);
  const facadeRwDb = Number((-10 * Math.log10(Math.max(1e-7, tauCombined))).toFixed(1));
  const impactSoundLnwDb = Math.max(
    36,
    screed.impactSoundLnwDb - (slabSpec.id === 'rc_monolithic' && config.slabThicknessMm >= 200 ? 3 : 0),
  );

  // ---- 8. PHYSICS ENGINEERING CHECKS ----
  checks.push({
    id: 'u-wall-nzeb',
    phase: 7,
    codeRef: 'Tehnički propis RH (nZEB)',
    title: 'Toplinska prolaznost vanjskog zida (U_zid)',
    status: uWall > climate.uWallLimit ? 'error' : uWall > climate.uWallLimit * 0.85 ? 'warning' : 'pass',
    utilizationPct: Math.round((uWall / climate.uWallLimit) * 100),
    actualValue: `U = ${uWall.toFixed(2)} W/m²K`,
    limitValue: `≤ ${climate.uWallLimit.toFixed(2)} W/m²K (${climate.name})`,
    explanation:
      uWall > climate.uWallLimit
        ? `Zid ima prevelike toplinske gubitke (U=${uWall.toFixed(2)}) i NE ZADOVOLJAVA hrvatski nZEB propis (≤ ${climate.uWallLimit})!`
        : `Vanjski zid odlično izolira toplinu (fazni pomak ljeti ${phaseShiftHours} h).`,
    recommendation:
      uWall > climate.uWallLimit
        ? 'Povećaj debljinu fasadne izolacije (140–200 mm grafitni EPS / kamena vuna) ili koristi Porotherm IZO PROFI.'
        : undefined,
  });

  checks.push({
    id: 'u-roof-nzeb',
    phase: 5,
    codeRef: 'Tehnički propis RH (nZEB)',
    title: 'Toplinska izolacija krova (U_krov)',
    status: uRoof > climate.uRoofLimit ? 'error' : 'pass',
    utilizationPct: Math.round((uRoof / climate.uRoofLimit) * 100),
    actualValue: `U = ${uRoof.toFixed(2)} W/m²K`,
    limitValue: `≤ ${climate.uRoofLimit.toFixed(2)} W/m²K`,
    explanation:
      uRoof > climate.uRoofLimit
        ? `Kroz nedovoljno izoliran krov gubi se do 35% topline! U=${uRoof.toFixed(2)} prelazi limit od ${climate.uRoofLimit}.`
        : 'Krovna izolacija u potpunosti zadovoljava nZEB zahtjeve.',
    recommendation:
      uRoof > climate.uRoofLimit
        ? 'Povećaj debljinu krovne izolacije na ≥ 200–240 mm ili odaberi PIR ploče (λ=0.022).'
        : undefined,
  });

  checks.push({
    id: 'u-floor-nzeb',
    phase: 2,
    codeRef: 'Tehnički propis RH (nZEB)',
    title: 'Termoizolacija poda na tlu / temelja (U_pod)',
    status: uFloor > climate.uFloorLimit ? 'error' : 'pass',
    utilizationPct: Math.round((uFloor / climate.uFloorLimit) * 100),
    actualValue: `U = ${uFloor.toFixed(2)} W/m²K (${config.foundationXpsThicknessMm} mm XPS)`,
    limitValue: `≤ ${climate.uFloorLimit.toFixed(2)} W/m²K`,
    explanation:
      uFloor > climate.uFloorLimit
        ? 'Bez dovoljne XPS izolacije pod temeljem/podom nastaju veliki gubici u tlo i hladni podovi.'
        : 'Temeljna termoizolacija XPS sprječava toplinske mostove prema tlu.',
    recommendation:
      uFloor > climate.uFloorLimit ? 'Povećaj debljinu XPS izolacije na minimalno 80–120 mm.' : undefined,
  });

  checks.push({
    id: 'u-window-nzeb',
    phase: 6,
    codeRef: 'HRN EN ISO 10077-1 / nZEB',
    title: 'Toplinska prolaznost stolarije (U_w)',
    status: uWindow > climate.uWindowLimit ? 'error' : 'pass',
    utilizationPct: Math.round((uWindow / climate.uWindowLimit) * 100),
    actualValue: `U_w = ${uWindow.toFixed(2)} W/m²K (R_w = ${windowRwDb} dB)`,
    limitValue: `≤ ${climate.uWindowLimit.toFixed(2)} W/m²K`,
    explanation:
      uWindow > climate.uWindowLimit
        ? `Kombinacija profila (${winProfile.uf}) i stakla (${glazing.ug}) daje U_w=${uWindow.toFixed(2)} što prelazi nZEB granicu!`
        : `Odlična stolarija: U_w = ${uWindow.toFixed(2)} W/m²K (${winProfile.material} + ${glazing.panes}-slojno staklo).`,
    recommendation:
      uWindow > climate.uWindowLimit
        ? 'Prijeđi na troslojno Low-E staklo (U_g=0.60) i bolji profil (Rehau Synego/Geneo, Schüco AWS, Internorm).'
        : undefined,
  });

  if (condensationRisk !== 'none') {
    checks.push({
      id: 'glaser-condensation',
      phase: missingRoofVaporBarrier ? 5 : 7,
      codeRef: 'HRN EN ISO 13788 (Glaser)',
      title: 'Rizik kondenzacije vodene pare i plijesni',
      status: condensationRisk === 'high' ? 'error' : 'warning',
      utilizationPct: condensationRisk === 'high' ? 140 : 95,
      actualValue: condensationRisk === 'high' ? 'VISOK RIZIK' : 'UMJEREN RIZIK',
      limitValue: 'Bez unutarnje kondenzacije',
      explanation: condensationNote,
      recommendation: missingRoofVaporBarrier
        ? 'Obavezno uključi parnu branu (Knauf LDS / Siga) s tople strane krovne izolacije!'
        : acrylicOnRockwool
          ? 'Zamijeni akrilnu žbuku silikatno-silikonskom (Röfix SiSi) ili silikonskom (Baumit SilikonTop) žbukom!'
          : 'Povećaj debljinu vanjske izolacije tako da nosivi zid ostane u toploj zoni.',
    });
  }

  // Acoustic & OIE nZEB check
  if (hvac.renewableSharePct < 30) {
    checks.push({
      id: 'nzeb-oie-share',
      phase: 8,
      codeRef: 'Zakon o gradnji RH (nZEB ≥ 30% OIE)',
      title: 'Nedovoljan udio obnovljivih izvora energije (OIE)',
      status: 'error',
      utilizationPct: 130,
      actualValue: `OIE = ${hvac.renewableSharePct}% (${hvac.name})`,
      limitValue: 'Obavezno ≥ 30% OIE za novogradnju u RH!',
      explanation:
        'U Hrvatskoj svaka nova zgrada mora zadovoljiti nZEB standard s najmanje 30% godišnje energije iz obnovljivih izvora (dizalica topline ili solar). Čisti plinski bojler više ne prolazi građevinsku dozvolu!',
      recommendation: 'Odaberi Dizalicu topline (Daikin/Vaillant) ili Dizalicu topline + Fotonaponsku elektranu.',
    });
  }

  if (config.floors >= 2 && impactSoundLnwDb > 52) {
    checks.push({
      id: 'impact-sound',
      phase: 8,
      codeRef: 'HRN U.J6.201 (Zvučna zaštita)',
      title: 'Udarni zvuk međukatnog poda (koraci)',
      status: 'warning',
      utilizationPct: Math.round((impactSoundLnwDb / 52) * 100),
      actualValue: `L'_n,w = ${impactSoundLnwDb} dB`,
      limitValue: 'Preporučeno ≤ 48 dB (zgrade ≤ 52 dB)',
      explanation: 'Tanka podna izolacija slabo prigušuje buku koraka između katova.',
      recommendation: 'Odaberi plivajući pod s Rockwool Steprock 30 mm izolacijom.',
    });
  }

  return {
    wallLayers,
    uWall,
    uWallLimit: climate.uWallLimit,
    uRoof,
    uRoofLimit: climate.uRoofLimit,
    uFloor,
    uFloorLimit: climate.uFloorLimit,
    uWindow,
    uWindowLimit: climate.uWindowLimit,
    thermalBridgePsi,
    heatedAreaM2,
    envelopeAreaM2,
    glazingRatioPct,
    qHndKwhM2a,
    ePrimKwhM2a,
    energyClass,
    nzebPass,
    facadeRwDb,
    wallRwDb,
    windowRwDb,
    impactSoundLnwDb,
    phaseShiftHours,
    condensationRisk,
    condensationNote,
    annualHeatingCostEur,
    checks,
  };
}
