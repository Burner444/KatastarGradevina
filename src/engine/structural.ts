import {
  CLIMATE_ZONES,
  CONCRETE_CLASSES,
  FACADE_COLOR_SWATCHES,
  FACADE_INSULATIONS,
  FOUNDATION_XPS,
  GLAZINGS,
  MASONRY_CATALOG,
  MORTARS,
  PARTITION_WALLS,
  REBAR_BAR_CONFIGS,
  REBAR_MESHES,
  ROOF_COVERINGS,
  ROOF_STRUCTURES,
  SEISMIC_ZONES,
  SLAB_TYPES,
  SOIL_CLASSES,
  TIE_COLUMN_REBARS,
  WATERPROOFINGS,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BuildingConfig,
  CheckSeverity,
  EngineeringCheck,
  FloorplanOpening,
  StructuralReport,
} from '../types/building';

export function getOpeningsAreaForFloor(
  openings: FloorplanOpening[],
  floorIndex: number, // 0 = ground, >=1 = upper
): number {
  let area = 0;
  for (const op of openings) {
    const active =
      op.floors === 'all' ||
      (op.floors === 'ground' && floorIndex === 0) ||
      (op.floors === 'upper' && floorIndex > 0);
    if (active) {
      area += op.widthM * op.heightM;
    }
  }
  return area;
}

export function getTotalOpeningsStats(config: BuildingConfig): {
  totalAreaM2: number;
  totalPerimeterM: number;
  maxOpeningWidthM: number;
  groundOpeningWidthTotalM: number;
  count: number;
} {
  let totalAreaM2 = 0;
  let totalPerimeterM = 0;
  let maxOpeningWidthM = 0;
  let groundOpeningWidthTotalM = 0;
  let count = 0;

  for (let f = 0; f < config.floors; f++) {
    for (const op of config.floorplan.openings) {
      const active =
        op.floors === 'all' ||
        (op.floors === 'ground' && f === 0) ||
        (op.floors === 'upper' && f > 0);
      if (!active) continue;
      count++;
      totalAreaM2 += op.widthM * op.heightM;
      totalPerimeterM += 2 * (op.widthM + op.heightM);
      if (op.widthM > maxOpeningWidthM) maxOpeningWidthM = op.widthM;
      if (f === 0) groundOpeningWidthTotalM += op.widthM;
    }
  }

  return { totalAreaM2, totalPerimeterM, maxOpeningWidthM, groundOpeningWidthTotalM, count };
}

/**
 * Estimates maximum clear slab span (meters) directly from the 2D floorplan's
 * perimeter walls, internal load-bearing walls, and structural columns!
 */
export function computeMaxClearSpanM(config: BuildingConfig): number {
  const W = config.widthM;
  const L = config.lengthM;
  const loadWalls = config.floorplan.internalWalls.filter((w) => w.loadBearing);
  const cols = config.floorplan.columns;

  // Sample a 19x19 interior grid; for each grid point find distance to nearest support
  // (outer perimeter wall, internal load-bearing wall segment, or column).
  // Max clear span of a two-way slab panel is approximately 2 * maxDistToNearestSupport.
  const steps = 18;
  let maxDist = 0;

  for (let ix = 1; ix < steps; ix++) {
    for (let iy = 1; iy < steps; iy++) {
      const px = (ix / steps) * W;
      const py = (iy / steps) * L;

      let dMin = Math.min(px, W - px, py, L - py);

      for (const wall of loadWalls) {
        const ax = wall.x1 * W;
        const ay = wall.y1 * L;
        const bx = wall.x2 * W;
        const by = wall.y2 * L;
        const d = pointToSegmentDist(px, py, ax, ay, bx, by);
        if (d < dMin) dMin = d;
      }

      for (const col of cols) {
        const cx = col.x * W;
        const cy = col.y * L;
        const d = Math.hypot(px - cx, py - cy);
        if (d < dMin) dMin = d;
      }

      if (dMin > maxDist) maxDist = dMin;
    }
  }

  // Two-way slab effective controlling span
  return Number(Math.max(2.4, Math.min(Math.min(W, L), maxDist * 2.12)).toFixed(2));
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * vx + (py - ay) * vy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

export function getInternalWallsLengthM(config: BuildingConfig): {
  loadBearingM: number;
  partitionM: number;
} {
  let loadBearingM = 0;
  let partitionM = 0;
  const totalFloors = Math.max(1, config.floors);
  for (const w of config.floorplan.internalWalls) {
    const len = Math.hypot((w.x2 - w.x1) * config.widthM, (w.y2 - w.y1) * config.lengthM);
    const wf = w.floor ?? 'all';
    const floorShare =
      wf === 'ground'
        ? 1 / totalFloors
        : wf === 'upper'
          ? Math.max(0, totalFloors - 1) / totalFloors
          : 1;
    if (w.loadBearing) loadBearingM += len * floorShare;
    else partitionM += len * floorShare;
  }
  return { loadBearingM, partitionM };
}

export function evaluateStructure(config: BuildingConfig): StructuralReport {
  const checks: EngineeringCheck[] = [];

  const soil = SOIL_CLASSES[config.soilClass];
  const seismic = SEISMIC_ZONES[config.seismicZone];
  const climate = CLIMATE_ZONES[config.climateZone];
  const concrete = CONCRETE_CLASSES[config.concreteClass];
  const slabConcrete = CONCRETE_CLASSES[config.slabConcreteClass];
  const masonry = MASONRY_CATALOG[config.masonry];
  const mortar = MORTARS[config.mortar];
  const tieRebar = TIE_COLUMN_REBARS[config.tieColumnRebar];
  const partition = PARTITION_WALLS[config.partitionWall];
  const slabSpec = SLAB_TYPES[config.slabType];
  const roofStruct = ROOF_STRUCTURES[config.roofStructure];
  const roofCover = ROOF_COVERINGS[config.roofCovering];
  const facadeIns = FACADE_INSULATIONS[config.facadeInsulation];
  const wp = WATERPROOFINGS[config.waterproofing];
  const xps = FOUNDATION_XPS[config.foundationXpsGrade];
  const rebarMesh = REBAR_MESHES[config.foundationRebarMesh];
  const slabMesh = REBAR_MESHES[config.slabRebarMesh];
  const rebarBars = REBAR_BAR_CONFIGS[config.foundationRebarBars];
  const winProfile = WINDOW_PROFILES[config.windowProfile];
  const glazing = GLAZINGS[config.glazing];

  const footprintAreaM2 = config.widthM * config.lengthM;
  const perimeterM = 2 * (config.widthM + config.lengthM);
  const totalStoriesStruct = config.floors + (config.hasBasement ? 1 : 0);
  const { loadBearingM, partitionM } = getInternalWallsLengthM(config);
  const openingsStats = getTotalOpeningsStats(config);

  // Terrain geometry & excavation
  const slopeRad = (config.terrainSlopeDeg * Math.PI) / 180;
  const slopeSpanM = config.slopeDirection === 'north_south' ? config.lengthM : config.widthM;
  const heightDropAcrossSiteM = Math.tan(slopeRad) * slopeSpanM;
  const baseCutDepthM = config.hasBasement
    ? 2.75 + heightDropAcrossSiteM * 0.5
    : config.foundationDepthMm / 1000 + heightDropAcrossSiteM * 0.55;
  const excavationAreaM2 = (config.widthM + 2.4) * (config.lengthM + 2.4);
  const excavationVolumeM3 = Math.round(excavationAreaM2 * baseCutDepthM);
  const needsRetainingWall = config.terrainSlopeDeg >= 8 || config.hasBasement;

  // Roof geometry & building height
  const roofRiseM =
    config.roofShape === 'flat'
      ? 0.45
      : Math.tan((config.roofPitchDeg * Math.PI) / 180) *
        (config.roofShape === 'mono' ? config.lengthM : config.lengthM / 2);
  const eaveHeightM = config.floors * (config.floorHeightM + config.slabThicknessMm / 1000);
  const buildingHeightM = Number((eaveHeightM + roofRiseM).toFixed(2));
  const roofSlopeFactor = config.roofShape === 'flat' ? 1.02 : 1 / Math.cos((config.roofPitchDeg * Math.PI) / 180);
  const roofAreaM2 = (config.widthM + 1.0) * (config.lengthM + 1.0) * roofSlopeFactor;

  // --- REAL DEAD & LIVE LOADS (kN) ---
  const wallThickM = masonry.thicknessMm / 1000;
  const netWallAreaPerFloor =
    (perimeterM + loadBearingM) * config.floorHeightM - openingsStats.totalAreaM2 / Math.max(1, config.floors);
  const wallsDeadKn =
    Math.max(10, netWallAreaPerFloor) * config.floors * wallThickM * (masonry.densityKgM3 * 9.81) / 1000;
  const basementWallsDeadKn = config.hasBasement
    ? (perimeterM + loadBearingM) * 2.6 * (config.retainingWallThicknessMm / 1000) * 24.5
    : 0;
  const partitionsDeadKn = partitionM * config.floorHeightM * config.floors * (partition.weightKgM2 * 9.81) / 1000;
  const slabsCount = config.floors + (config.hasBasement ? 1 : 0);
  const slabsDeadKn =
    slabsCount *
    footprintAreaM2 *
    ((config.slabThicknessMm / 1000) * (slabSpec.densityKgM3 * 9.81) / 1000 + 1.6); // +1.6 kN/m2 screed/plaster
  const roofDeadKn =
    roofAreaM2 * ((roofStruct.weightKgM2 + roofCover.weightKgM2 + 25) * 9.81) / 1000;
  const facadeDeadKn =
    perimeterM *
    eaveHeightM *
    (((config.facadeInsulationThicknessMm / 1000) * facadeIns.densityKgM3 + 18) * 9.81) /
    1000;
  const foundationDeadKn =
    config.foundationType === 'strip'
      ? (perimeterM + loadBearingM) * (config.stripWidthMm / 1000) * 0.55 * 24.5
      : footprintAreaM2 * (config.raftThicknessMm / 1000) * 24.5;

  const balconyAreaM2 =
    config.hasBalcony && config.floors >= 2
      ? (config.balconySide === 'east' || config.balconySide === 'west' ? config.lengthM * 0.62 : config.widthM * 0.62) *
        (config.balconyDepthM ?? 1.7) *
        (config.floors - 1)
      : 0;
  const balconyDeadKn = balconyAreaM2 * 6.2;

  const garageAreaM2 = config.hasGarage ? (config.garageWidthM ?? 4.2) * Math.min(config.lengthM, 6.4) : 0;
  const garageDeadKn = garageAreaM2 * 14.5;

  const lWingAreaM2 = config.hasLWing ? (config.lWingWidthM ?? 4.8) * (config.lWingLengthM ?? 4.5) : 0;
  const lWingDeadKn = lWingAreaM2 * (config.floors >= 2 ? 22 : 13);

  const totalDeadLoadKn = Math.round(
    wallsDeadKn +
      basementWallsDeadKn +
      partitionsDeadKn +
      slabsDeadKn +
      roofDeadKn +
      facadeDeadKn +
      foundationDeadKn +
      balconyDeadKn +
      garageDeadKn +
      lWingDeadKn,
  );
  const totalLiveLoadKn = Math.round(footprintAreaM2 * config.floors * 2.0); // HRN EN 1991-1-1 kat A = 2.0 kN/m2

  // Snow load shape coefficient mu1(alpha) per EC1-1-3
  const alpha = config.roofShape === 'flat' ? 2 : config.roofPitchDeg;
  const mu1 = alpha <= 30 ? 0.8 : alpha >= 60 ? 0 : 0.8 * ((60 - alpha) / 30);
  const snowLoadKnM2 = Number((climate.snowLoadSkKnM2 * mu1).toFixed(2));
  const totalSnowKn = snowLoadKnM2 * footprintAreaM2;

  // Wind peak velocity pressure q_p (kN/m2) per EC1-1-4
  const vb = climate.windBaseSpeedMs;
  const qb = (0.5 * 1.25 * vb * vb) / 1000; // kN/m2
  const exposureFactor = 1.6 + Math.min(0.9, buildingHeightM * 0.055);
  const windPressureKnM2 = Number((qb * exposureFactor).toFixed(2));

  const totalBuildingMassTons = Math.round((totalDeadLoadKn + 0.3 * totalLiveLoadKn) / 9.81);

  // --- PHASE 0 CHECKS: TERRAIN & SLOPE ---
  if (config.terrainSlopeDeg >= 16 && !config.hasBasement) {
    checks.push({
      id: 'slope-basement',
      phase: 0,
      codeRef: 'HRN EN 1997-1 (EC7)',
      title: 'Strma padina bez suterena/kaskadiranja',
      status: 'warning',
      utilizationPct: Math.round((config.terrainSlopeDeg / 18) * 100),
      actualValue: `Nagib ${config.terrainSlopeDeg}° (visinska razlika ${heightDropAcrossSiteM.toFixed(1)} m)`,
      limitValue: 'Preporučen suteren za nagib > 15°',
      explanation: `Na padini od ${config.terrainSlopeDeg}° visinska razlika preko tlocrta iznosi ${heightDropAcrossSiteM.toFixed(1)} m. Bez suterena nastaju visoki nasipi i skupi potporni zidovi.`,
      recommendation: 'Uključi opciju Suteren / Podrum u Fazi 0 ili smanji nagib terena.',
    });
  } else {
    checks.push({
      id: 'slope-check',
      phase: 0,
      codeRef: 'HRN EN 1997-1 (EC7)',
      title: 'Prilagodba nagibu terena',
      status: 'pass',
      utilizationPct: Math.min(100, Math.round((config.terrainSlopeDeg / 25) * 100)),
      actualValue: `Nagib ${config.terrainSlopeDeg}° (iskop ~${excavationVolumeM3} m³)`,
      limitValue: config.terrainSlopeDeg >= 8 ? 'Aktiviran AB potporni zid + drenaža' : 'Standardni iskop',
      explanation:
        config.terrainSlopeDeg >= 8
          ? `Teren je u nagibu (${heightDropAcrossSiteM.toFixed(1)} m razlike). Projekt automatski uključuje ukopavanje i AB potporni zid debljine ${config.retainingWallThicknessMm} mm s drenažom.`
          : 'Teren je povoljan s umjerenim ili blagim nagibom bez opasnosti od klizišta.',
    });
  }

  // --- PHASE 1 CHECKS: FOUNDATIONS, SOIL STRESS, FROST, CONCRETE, REBAR ---
  const foundationBearingAreaM2 =
    config.foundationType === 'strip'
      ? (perimeterM + loadBearingM) * (config.stripWidthMm / 1000)
      : footprintAreaM2;

  const designServiceLoadKn = totalDeadLoadKn + totalLiveLoadKn + totalSnowKn;
  const rawContactStressKpa = designServiceLoadKn / Math.max(1, foundationBearingAreaM2);
  // Piles transfer ~70% load to deep firm stratum
  const effectiveContactStressKpa =
    config.foundationType === 'piles_raft' ? rawContactStressKpa * 0.35 : rawContactStressKpa;
  const soilUtilPct = Math.round((effectiveContactStressKpa / soil.allowableStressKpa) * 100);

  checks.push({
    id: 'soil-bearing',
    phase: 1,
    codeRef: 'HRN EN 1997-1 (EC7)',
    title: 'Nosivost tla ispod temelja',
    status: soilUtilPct > 100 ? 'error' : soilUtilPct > 85 ? 'warning' : 'pass',
    utilizationPct: soilUtilPct,
    actualValue: `${effectiveContactStressKpa.toFixed(1)} kN/m²`,
    limitValue: `≤ ${soil.allowableStressKpa} kN/m² (${soil.name.split('—')[0].trim()})`,
    explanation:
      soilUtilPct > 100
        ? `Kontaktno naprezanje (${effectiveContactStressKpa.toFixed(1)} kPa) prelazi dopuštenu nosivost tla (${soil.allowableStressKpa} kPa) — prijeti prekomjerno slijeganje i pucanje zgrade!`
        : `Opterećenje građevine (${totalBuildingMassTons} t) sigurno se prenosi na temeljno tlo.`,
    recommendation:
      soilUtilPct > 100
        ? config.foundationType === 'strip'
          ? 'Prijeđi na AB temeljnu ploču ili proširi trakaste temelje na 900–1000 mm.'
          : 'Za meko tlo klase D i ovu katnost odaberi AB temeljnu ploču na pilotima (Ø500 mm)!'
        : undefined,
  });

  // Soft soil + strip foundations seismic restriction
  if (config.soilClass === 'D' && config.foundationType === 'strip') {
    checks.push({
      id: 'soft-soil-strip',
      phase: 1,
      codeRef: 'HRN EN 1998-5 (EC8-5)',
      title: 'Trakasti temelji na mekom tlu klase D',
      status: 'error',
      utilizationPct: 135,
      actualValue: 'Trakasti temelji na tlu klase D',
      limitValue: 'Obavezna AB temeljna ploča ili piloti',
      explanation:
        'Na mekom/nasutom tlu klase D trakasti temelji uzrokuju nejednoliko (diferencijalno) slijeganje i pucanje u potresu.',
      recommendation: 'Promijeni tip temelja u AB temeljnu ploču ili Temeljnu ploču na pilotima.',
    });
  }

  // Frost depth check (strip foundations)
  if (config.foundationType === 'strip' && config.foundationDepthMm < climate.frostDepthMm) {
    checks.push({
      id: 'frost-depth',
      phase: 1,
      codeRef: 'HRN EN 1997-1',
      title: 'Dubina smrzavanja temelja',
      status: 'error',
      utilizationPct: Math.round((climate.frostDepthMm / config.foundationDepthMm) * 100),
      actualValue: `${config.foundationDepthMm} mm`,
      limitValue: `≥ ${climate.frostDepthMm} mm (${climate.name})`,
      explanation: `Trakasti temelj plići od ${climate.frostDepthMm} mm u klimatskoj zoni "${climate.name}" izložen je smrzavanju i podizanju tla.`,
      recommendation: `Povećaj dubinu temeljenja na najmanje ${climate.frostDepthMm} mm.`,
    });
  }

  // Concrete class & cover durability check
  const minConcFck =
    config.waterproofing === 'white_tank' || config.floors >= 3 || config.foundationType === 'piles_raft'
      ? 30
      : 25;
  if (concrete.fckMpa < minConcFck) {
    checks.push({
      id: 'foundation-concrete-class',
      phase: 1,
      codeRef: 'HRN EN 206 / EC2',
      title: 'Klasa betona temelja',
      status: config.concreteClass === 'C20_25' && config.floors >= 3 ? 'error' : 'warning',
      utilizationPct: Math.round((minConcFck / concrete.fckMpa) * 100),
      actualValue: concrete.name,
      limitValue: minConcFck >= 30 ? 'Min. C30/37' : 'Min. C25/30',
      explanation:
        config.waterproofing === 'white_tank'
          ? 'Sustav "Bijela kada" zahtijeva vodonepropusni beton minimalno C30/37 VDP!'
          : 'Za trajnost temelja u tlu (klasa izloženosti XC2/XC4) i potresnu otpornost traži se viša klasa betona.',
      recommendation: `Odaberi beton ${minConcFck >= 30 ? 'C30/37 VDP' : 'C25/30'}.`,
    });
  }

  if (config.concreteCoverMm < 40) {
    checks.push({
      id: 'concrete-cover',
      phase: 1,
      codeRef: 'HRN EN 1992-1-1 (4.4.1)',
      title: 'Zaštitni sloj betona temeljne armature',
      status: 'error',
      utilizationPct: Math.round((45 / config.concreteCoverMm) * 100),
      actualValue: `c_nom = ${config.concreteCoverMm} mm`,
      limitValue: '≥ 40 mm (preporučeno 45–50 mm u tlu)',
      explanation: 'Nedovoljan zaštitni sloj betona uzrokuje brzu koroziju čelika B500B u vlažnom tlu.',
      recommendation: 'Povećaj zaštitni sloj betona na najmanje 45 mm.',
    });
  }

  // Raft thickness & foundation rebar check
  if (config.foundationType !== 'strip') {
    const reqRaftMm = 200 + totalStoriesStruct * 55 + (config.soilClass === 'D' ? 50 : 0);
    const raftUtil = Math.round((reqRaftMm / config.raftThicknessMm) * 100);
    if (config.raftThicknessMm < reqRaftMm) {
      checks.push({
        id: 'raft-thickness',
        phase: 1,
        codeRef: 'HRN EN 1992-1-1 (EC2)',
        title: 'Debljina AB temeljne ploče (proboj i savijanje)',
        status: raftUtil > 112 ? 'error' : 'warning',
        utilizationPct: raftUtil,
        actualValue: `${config.raftThicknessMm} mm`,
        limitValue: `≥ ${Math.ceil(reqRaftMm / 50) * 50} mm za ${totalStoriesStruct} etaže`,
        explanation: 'Tanka temeljna ploča pod visokim opterećenjem zidova/stupova riskira proboj i prevelike momente savijanja.',
        recommendation: `Povećaj debljinu temeljne ploče na ${Math.ceil(reqRaftMm / 50) * 50} mm i provjeri armaturu Q335/Q503.`,
      });
    }
  }

  const reqFoundationMeshArea = totalStoriesStruct >= 4 ? 4.5 : totalStoriesStruct >= 2 ? 2.8 : 1.88;
  if (rebarMesh.areaCm2PerM < reqFoundationMeshArea) {
    checks.push({
      id: 'foundation-rebar',
      phase: 1,
      codeRef: 'HRN EN 1992-1-1 (9.2)',
      title: 'Minimalna armatura temelja (B500B)',
      status: 'error',
      utilizationPct: Math.round((reqFoundationMeshArea / rebarMesh.areaCm2PerM) * 100),
      actualValue: `${rebarMesh.name} (${rebarMesh.areaCm2PerM} cm²/m)`,
      limitValue: `≥ ${reqFoundationMeshArea.toFixed(2)} cm²/m`,
      explanation: 'Premali presjek armaturne mreže ne zadovoljava minimalni stupanj armiranja niti kontrolu pukotina za ovu masu objekta.',
      recommendation: totalStoriesStruct >= 4 ? 'Odaberi armaturnu mrežu Q503.' : 'Odaberi armaturnu mrežu Q335 ili Q503.',
    });
  }

  if (config.foundationType === 'strip' && totalStoriesStruct >= 3 && rebarBars.areaCm2 < 9.0) {
    checks.push({
      id: 'strip-bars',
      phase: 1,
      codeRef: 'HRN EN 1998-5',
      title: 'Uzdužna armatura trakastih temelja',
      status: 'warning',
      utilizationPct: Math.round((9.2 / rebarBars.areaCm2) * 100),
      actualValue: rebarBars.name,
      limitValue: 'Preporučeno ≥ 6Ø14 za ≥ 3 etaže',
      explanation: 'Za višestambene objekte na trakastim temeljima potrebna je jača uzdužna armatura protiv nejednolikog slijeganja.',
      recommendation: 'Povećaj šipke temelja na 6Ø14 ili 8Ø16 (ili odaberi temeljnu ploču).',
    });
  }

  // --- PHASE 2 CHECKS: WATERPROOFING & XPS CREEP ---
  if (config.groundwaterLevel === 'high' && !wp.handlesHighGroundwater) {
    checks.push({
      id: 'waterproofing-groundwater',
      phase: 2,
      codeRef: 'DIN 18533 / HR pravila',
      title: 'Hidroizolacija kod visoke podzemne vode',
      status: 'error',
      utilizationPct: 150,
      actualValue: wp.name,
      limitValue: 'Obavezna SikaProof FPO ili Bijela kada',
      explanation: 'Kod visoke razine podzemne vode (< 2 m) hidrostatički tlak probija običnu bitumensku ljepenku i poplavljuje temelje/podrum!',
      recommendation: 'Odaberi "SikaProof A+ FPO membrana" ili sustav "Bijela kada".',
    });
  } else if (
    (config.groundwaterLevel === 'medium' || config.hasBasement) &&
    !wp.handlesMediumGroundwater
  ) {
    checks.push({
      id: 'waterproofing-basement',
      phase: 2,
      codeRef: 'DIN 18533',
      title: 'Jednoslojna ljepenka za podrum / vlažno tlo',
      status: 'error',
      utilizationPct: 130,
      actualValue: wp.name,
      limitValue: 'Min. dvostruki polimer-bitumen 4+4 mm ili Sika FPO',
      explanation: 'Jednoslojna V4 ljepenka nije dopuštena za ukopane zidove podruma ni kod povišene vlage tla.',
      recommendation: 'Odaberi dvostruki polimer-bitumen Elastomer 4+4 mm ili SikaProof FPO.',
    });
  } else {
    checks.push({
      id: 'waterproofing-ok',
      phase: 2,
      codeRef: 'DIN 18533',
      title: 'Hidroizolacija temeljne konstrukcije',
      status: 'pass',
      utilizationPct: 60,
      actualValue: wp.name,
      limitValue: `Podzemna voda: ${config.groundwaterLevel === 'high' ? 'visoka' : config.groundwaterLevel === 'medium' ? 'srednja' : 'duboka'}`,
      explanation: 'Odabrani sustav hidroizolacije potpuno odgovara hidrološkim uvjetima parcele.',
    });
  }

  if (config.foundationType !== 'strip' && config.foundationXpsThicknessMm > 0) {
    const xpsUtil = Math.round((rawContactStressKpa / xps.designCreepKpa) * 100);
    if (xpsUtil > 100) {
      checks.push({
        id: 'xps-creep',
        phase: 2,
        codeRef: 'HRN EN 13164 (Dugotrajno puzanje XPS)',
        title: 'Tlačna čvrstoća XPS-a ispod temeljne ploče',
        status: 'error',
        utilizationPct: xpsUtil,
        actualValue: `${rawContactStressKpa.toFixed(0)} kPa na ${xps.name}`,
        limitValue: `Dugotrajno dopušteno ≤ ${xps.designCreepKpa} kPa`,
        explanation: `XPS klase ${xps.compressiveKpa} kPa bi pod masom ove građevine (${rawContactStressKpa.toFixed(0)} kPa) dugoročno puzio i deformirao se!`,
        recommendation: 'Odaberi XPS 500 kPa ili XPS 700 kPa (Austrotherm TOP 50/70).',
      });
    }
  }

  // --- PHASE 3 CHECKS: MASONRY, CLT (EC5), TIMBER FRAME (EC5), STEEL HALL (EC3) & SEISMIC (EC8) ---
  const isEngineeredNonMasonry =
    masonry.category === 'rc_wall' ||
    masonry.category === 'clt_timber' ||
    masonry.category === 'timber_frame' ||
    masonry.category === 'steel_pir';

  if (!masonry.isLoadBearingApproved || (!isEngineeredNonMasonry && masonry.thicknessMm < 200)) {
    checks.push({
      id: 'masonry-min-thickness',
      phase: 3,
      codeRef: 'HRN EN 1998-1 (9.5.1)',
      title: 'Nedopuštena debljina nosivog zida!',
      status: 'error',
      utilizationPct: 210,
      actualValue: `${masonry.name} (${masonry.thicknessMm} mm)`,
      limitValue: `≥ ${seismic.minMasonryMm} mm za ziđe (ili AB / CLT / čelik)`,
      explanation: `${masonry.name} je pregradna opeka i ZABRANJENA je za nosive zidove! Prijeti trenutno izvijanje i urušavanje objekta.`,
      recommendation: 'Odaberi nosivi blok 250–440 mm, AB zid, CLT masivno drvo ili čelični okvir.',
    });
  } else if (!isEngineeredNonMasonry && masonry.thicknessMm < seismic.minMasonryMm) {
    checks.push({
      id: 'masonry-ec8-thickness',
      phase: 3,
      codeRef: 'HRN EN 1998-1 (Tablica 9.2)',
      title: 'Minimalna debljina zidanih nosivih zidova (EC8)',
      status: 'error',
      utilizationPct: Math.round((seismic.minMasonryMm / masonry.thicknessMm) * 100),
      actualValue: `${masonry.thicknessMm} mm (${masonry.name})`,
      limitValue: `≥ ${seismic.minMasonryMm} mm u zoni ${seismic.agG}g`,
      explanation: `U potresnoj zoni ${seismic.name} Eurokod 8 zahtijeva minimalnu debljinu nosivog ziđa od ${seismic.minMasonryMm} mm.`,
      recommendation: 'Odaberi debljinu ziđa ≥ 250 mm ili prijeđi na AB zid / CLT drvo.',
    });
  }

  // Timber frame & CLT storey rules (EC5)
  if (masonry.category === 'timber_frame' && config.floors > 3) {
    checks.push({
      id: 'timber-frame-stories',
      phase: 3,
      codeRef: 'HRN EN 1995-1-1 (EC5) & EC8',
      title: 'Montažni drveni okvir — ograničenje katnosti',
      status: 'error',
      utilizationPct: Math.round((config.floors / 3) * 100),
      actualValue: `${config.floors} etaže na drvenom okviru`,
      limitValue: 'Maks. 3 etaže za klasični drveni okvir',
      explanation: 'Klasična montažna drvena okvirna konstrukcija (KVH) statički i protupožarno je ograničena na najviše 3 nadzemne etaže.',
      recommendation: 'Za višekatnu drvenu gradnju prijeđi na CLT 160 mm ili AB zidove.',
    });
  } else if (config.masonry === 'clt_120' && config.floors > 3) {
    checks.push({
      id: 'clt120-stories',
      phase: 3,
      codeRef: 'HRN EN 1995-1-1 (EC5)',
      title: 'CLT 120 mm — nedovoljna debljina za ≥ 4 etaže',
      status: 'warning',
      utilizationPct: 108,
      actualValue: `CLT 120 mm za ${config.floors} etaže`,
      limitValue: 'Preporučeno CLT 160 mm za ≥ 4 etaže',
      explanation: 'Za zgrade od 4–5 etaža u potresnoj zoni potrebna je veća debljina masivnih CLT zidova radi krutosti i otpornosti na izvijanje.',
      recommendation: 'Odaberi CLT 160 mm (5-slojni za višekatnice).',
    });
  }

  // Mortar compatibility (only for brick / Ytong / concrete block masonry)
  if (!isEngineeredNonMasonry) {
    if (mortar.forPrecisionOnly && !masonry.requiresPrecisionMortar) {
      checks.push({
        id: 'mortar-compat',
        phase: 3,
        codeRef: 'Tehnologija zidanja / Proizvođač',
        title: 'Nekompatibilan tankoslojni mort / Dryfix pjena',
        status: 'error',
        utilizationPct: 120,
        actualValue: `${mortar.name} na ${masonry.name}`,
        limitValue: 'Dryfix samo za brušenu PROFI opeku ili Ytong',
        explanation: `${masonry.name} nije tvornički brušen na ±0.5 mm — nemoguće ga je zidati PU pjenom ili tankoslojnim ljepilom od 1 mm!`,
        recommendation: 'Odaberi produžni/termo mort M5 ILI prijeđi na brušenu opeku (Porotherm PROFI / Ytong).',
      });
    } else if (!mortar.forPrecisionOnly && masonry.category === 'aac_ytong') {
      checks.push({
        id: 'mortar-ytong',
        phase: 3,
        codeRef: 'Xella Ytong uputa',
        title: 'Klasični debeloslojni mort na Ytong blokovima',
        status: 'warning',
        utilizationPct: 95,
        actualValue: mortar.name,
        limitValue: 'Preporučen tankoslojni bijeli mort (1–3 mm)',
        explanation: 'Debeli sloj običnog morta stvara toplinske mostove kroz Ytong zid i kvari U-vrijednost.',
        recommendation: 'Odaberi tankoslojni mort / Dryfix za Ytong.',
      });
    }
  }

  // Tie columns check (EC8 — applies to masonry walls)
  if (!isEngineeredNonMasonry && config.tieColumnRebar === 'none') {
    checks.push({
      id: 'tie-columns-missing',
      phase: 3,
      codeRef: 'HRN EN 1998-1 (9.5.3)',
      title: 'NEDOSTAJU vertikalni AB serklaži!',
      status: 'error',
      utilizationPct: 185,
      actualValue: 'Bez vertikalnih serklaža',
      limitValue: `Obavezni serklaži (min. 4Ø12–4Ø16) u zoni ${seismic.agG}g`,
      explanation: `U Hrvatskoj (${seismic.name}) neomeđeno ziđe bez vertikalnih i horizontalnih serklaža nije dopušteno po Eurokodu 8 — zidovi pucaju po dijagonali i ruše se pri potresu!`,
      recommendation: 'Uključi vertikalne serklaže (min. 4Ø14 u Zagrebu/Istri ili 4Ø16 u Dalmaciji).',
    });
  } else if (
    !isEngineeredNonMasonry &&
    seismic.agG >= 0.25 &&
    config.tieColumnRebar === '4x12' &&
    config.floors >= 2
  ) {
    checks.push({
      id: 'tie-columns-light',
      phase: 3,
      codeRef: 'HRN EN 1998-1 (HR NA)',
      title: 'Slaba armatura serklaža za visoku seizmičku zonu',
      status: 'warning',
      utilizationPct: 94,
      actualValue: tieRebar.name,
      limitValue: 'Preporučeno 4Ø14 ili 4Ø16 + vilice Ø8/100–125',
      explanation: `Za ${config.floors} etaže u zoni ${seismic.agG}g (${seismic.regionExample}) 4Ø12 je na granici duktilnosti u čvorovima.`,
      recommendation: 'Pojačaj armaturu serklaža na 4Ø14 ili 4Ø16.',
    });
  }

  // Ground-floor wall compressive stress check (EC2 / EC3 / EC5 / EC6)
  const netGroundWallLengthM = Math.max(
    4,
    perimeterM + loadBearingM - openingsStats.groundOpeningWidthTotalM,
  );
  const groundWallCrossAreaM2 = netGroundWallLengthM * wallThickM;
  const designWallLoadKn = 1.35 * (totalDeadLoadKn - foundationDeadKn) + 1.5 * totalLiveLoadKn;
  const wallStressMpa = designWallLoadKn / (groundWallCrossAreaM2 * 1000);
  const gammaM =
    masonry.category === 'steel_pir'
      ? 1.1
      : masonry.category === 'clt_timber' || masonry.category === 'timber_frame'
        ? 1.3
        : masonry.category === 'rc_wall'
          ? 1.5
          : 2.2;
  const slendernessPhi = Math.max(0.55, 1 - 0.015 * (config.floorHeightM / Math.max(0.115, wallThickM)));
  const wallDesignStrengthMpa = (masonry.fkMpa / gammaM) * slendernessPhi;
  const wallCompUtilPct = Math.round((wallStressMpa / Math.max(0.1, wallDesignStrengthMpa)) * 100);

  const wallCodeRef =
    masonry.category === 'steel_pir'
      ? 'HRN EN 1993-1-1 (EC3 Čelik)'
      : masonry.category === 'clt_timber' || masonry.category === 'timber_frame'
        ? 'HRN EN 1995-1-1 (EC5 Drvo)'
        : masonry.category === 'rc_wall'
          ? 'HRN EN 1992-1-1 (EC2)'
          : 'HRN EN 1996-1-1 (EC6)';

  checks.push({
    id: 'wall-compression',
    phase: 3,
    codeRef: wallCodeRef,
    title: 'Nosivost prizemnih zidova / stupova',
    status: wallCompUtilPct > 100 ? 'error' : wallCompUtilPct > 82 ? 'warning' : 'pass',
    utilizationPct: wallCompUtilPct,
    actualValue: `σ_Ed = ${wallStressMpa.toFixed(2)} MPa`,
    limitValue: `≤ f_d = ${wallDesignStrengthMpa.toFixed(2)} MPa`,
    explanation:
      wallCompUtilPct > 100
        ? 'Vertikalno naprezanje u nosivoj konstrukciji prizemlja prelazi dopuštenu nosivost!'
        : `Nosiva konstrukcija prizemlja (${netGroundWallLengthM.toFixed(1)} m' neto) sigurno nosi ${config.floors} nadzemne etaže.`,
    recommendation:
      wallCompUtilPct > 100
        ? 'Povećaj debljinu zida, odaberi čvršći sustav (Porotherm PROFI / CLT 160 / AB zid / Čelik) ili smanji otvore u prizemlju.'
        : undefined,
  });

  // --- SEISMIC BASE SHEAR & STOREY LIMIT (EC8 Lateral Force Method) ---
  const behaviorFactorQ =
    masonry.category === 'steel_pir'
      ? 4.0
      : masonry.category === 'rc_wall'
        ? 3.0
        : masonry.category === 'clt_timber'
          ? 2.8
          : masonry.category === 'timber_frame'
            ? 2.5
            : config.tieColumnRebar === 'none'
              ? 1.5
              : 2.5;
  const spectralPlateauSdG = (seismic.agG * soil.soilFactorS * 2.5) / behaviorFactorQ;
  const lambdaEC8 = config.floors <= 2 ? 0.85 : 1.0;
  const seismicMassTons = (totalDeadLoadKn - foundationDeadKn + 0.3 * totalLiveLoadKn) / 9.81;
  const seismicBaseShearKn = Math.round(seismicMassTons * 9.81 * spectralPlateauSdG * lambdaEC8);

  // Shear capacity in weaker axis (~48% of net wall cross-section resists each direction)
  const effectiveAxisWallAreaM2 = groundWallCrossAreaM2 * 0.48;
  const normalStressOnWallMpa = (seismicMassTons * 9.81) / (groundWallCrossAreaM2 * 1000);
  const fvdMpa = isEngineeredNonMasonry
    ? masonry.fvk0Mpa / 1.4
    : Math.min(0.065 * masonry.fkMpa, (masonry.fvk0Mpa + 0.4 * normalStressOnWallMpa) / 1.8) *
      tieRebar.shearBoostFactor;
  const seismicShearCapacityKn = Math.round(effectiveAxisWallAreaM2 * fvdMpa * 1000);
  const seismicUtilPct = Math.round((seismicBaseShearKn / Math.max(1, seismicShearCapacityKn)) * 100);

  // Estimate inter-storey drift (%) for live 3D earthquake animation
  const stiffnessFactor =
    masonry.category === 'rc_wall'
      ? 0.14
      : masonry.category === 'steel_pir'
        ? 0.28
        : masonry.category === 'clt_timber'
          ? 0.24
          : masonry.category === 'aac_ytong'
            ? 0.52
            : 0.36;
  const estimatedInterStoreyDriftPct = Number(
    Math.min(
      2.8,
      (seismicUtilPct / 100) * stiffnessFactor * (!isEngineeredNonMasonry && config.tieColumnRebar === 'none' ? 2.1 : 1.0),
    ).toFixed(2),
  );

  const masonryStoriesExceeded =
    !isEngineeredNonMasonry && config.floors > seismic.maxMasonryFloorsNoRcCore;
  const yTongHighSeismic =
    masonry.category === 'aac_ytong' && seismic.agG >= 0.25 && config.floors >= 3;

  checks.push({
    id: 'seismic-shear',
    phase: 3,
    codeRef: 'HRN EN 1998-1 (EC8)',
    title: 'Potresna otpornost (poprečna sila i katnost)',
    status:
      seismicUtilPct > 100 || masonryStoriesExceeded || yTongHighSeismic
        ? 'error'
        : seismicUtilPct > 80
          ? 'warning'
          : 'pass',
    utilizationPct: Math.max(
      seismicUtilPct,
      masonryStoriesExceeded || yTongHighSeismic ? 118 : 0,
    ),
    actualValue: `F_b = ${seismicBaseShearKn} kN (pomak ${estimatedInterStoreyDriftPct}%)`,
    limitValue: `V_Rd = ${seismicShearCapacityKn} kN (a_g = ${seismic.agG}g, tlo S=${soil.soilFactorS})`,
    explanation: masonryStoriesExceeded
      ? `U zoni ${seismic.name} za ${config.floors} etaže zidana konstrukcija prelazi ograničenje Eurokoda 8 (max ${seismic.maxMasonryFloorsNoRcCore} etaže bez AB zidova)!`
      : yTongHighSeismic
        ? `Porobeton (Ytong) ima nižu posmičnu čvrstoću i ne zadovoljava za ${config.floors} kata u visokoj seizmičkoj zoni (${seismic.agG}g)!`
        : seismicUtilPct > 100
          ? `Seizmička sila potresa (${seismicBaseShearKn} kN) nadmašuje posmičnu nosivost zidova (${seismicShearCapacityKn} kN)!`
          : `Konstrukcija sigurno preuzima projektni potres (${seismic.regionExample}, a_g=${seismic.agG}g).`,
    recommendation:
      seismicUtilPct > 100 || masonryStoriesExceeded || yTongHighSeismic
        ? 'Prijeđi na AB zidove (200/250 mm), dodaj unutarnje nosive zidove u 2D tlocrtu, ili pojačaj serklaže (4Ø16) i debljinu ziđa.'
        : undefined,
  });

  // --- PHASE 4 CHECKS: SLAB SPAN, THICKNESS & REBAR (EC2 / EC4 / EC5) ---
  const maxClearSpanM = computeMaxClearSpanM(config);
  const isSingleStorySteelPortal =
    config.floors === 1 && config.roofStructure === 'steel_ipe_portal';
  const effectiveDepthMm = config.slabThicknessMm - 25;
  const actualSpanRatio = (maxClearSpanM * 1000) / Math.max(100, effectiveDepthMm);
  const slabLimitRatio = slabSpec.maxSpanToDepthRatio * (slabMesh.areaCm2PerM >= 3.35 ? 1.05 : 0.94);
  const slabSpanUtilPct = isSingleStorySteelPortal
    ? Math.round((maxClearSpanM / 22) * 100)
    : Math.round((actualSpanRatio / slabLimitRatio) * 100);
  const semiPrefabOverSpan =
    !isSingleStorySteelPortal && config.slabType === 'semi_prefab_porotherm' && maxClearSpanM > 6.2;

  checks.push({
    id: 'slab-span-deflection',
    phase: 4,
    codeRef: isSingleStorySteelPortal
      ? 'HRN EN 1993-1-1 (EC3 Portal)'
      : config.slabType === 'clt_slab'
        ? 'HRN EN 1995-1-1 (EC5 CLT)'
        : 'HRN EN 1992-1-1 (7.4.2)',
    title: isSingleStorySteelPortal
      ? 'Slobodni raspon čeličnog okvira hale'
      : 'Raspon i progib međukatne ploče',
    status: slabSpanUtilPct > 100 || semiPrefabOverSpan ? 'error' : slabSpanUtilPct > 86 ? 'warning' : 'pass',
    utilizationPct: Math.max(slabSpanUtilPct, semiPrefabOverSpan ? 115 : 0),
    actualValue: `L_max = ${maxClearSpanM.toFixed(2)} m / d = ${config.slabThicknessMm} mm`,
    limitValue: isSingleStorySteelPortal
      ? 'Čelični portal IPE 300/360 do 22 m'
      : `L/d ≤ ${slabLimitRatio.toFixed(0)}${config.slabType === 'semi_prefab_porotherm' ? ' (max 6.2 m fert)' : ''}`,
    explanation: isSingleStorySteelPortal
      ? `Čelični portalni okviri (IPE/HEA S355) bez problema premošćuju slobodni raspon hale od ${maxClearSpanM.toFixed(2)} m bez unutarnjih stupova.`
      : semiPrefabOverSpan
        ? `Polumontažni strop (Porotherm/Fert) ne može savladati čisti raspon od ${maxClearSpanM.toFixed(2)} m bez dodatnog nosivog zida ili grede!`
        : slabSpanUtilPct > 100
          ? `Ploča debljine ${config.slabThicknessMm} mm je pretanka za najveći tlocrtni raspon od ${maxClearSpanM.toFixed(2)} m — prijeti preveliki progib i pucanje pregrada!`
          : `Međukatna ploča sigurno premošćuje maksimalni čisti raspon od ${maxClearSpanM.toFixed(2)} m.`,
    recommendation:
      slabSpanUtilPct > 100 || semiPrefabOverSpan
        ? 'Povećaj debljinu ploče (220–260 mm), prijeđi na monolitnu AB/čeličnu spregnutu ploču, ILI dodaj nosivi zid / AB stup u 2D tlocrtu!'
        : undefined,
  });

  if (slabConcrete.fckMpa < 25) {
    checks.push({
      id: 'slab-concrete',
      phase: 4,
      codeRef: 'HRN EN 1992-1-1',
      title: 'Klasa betona međukatne ploče',
      status: 'warning',
      utilizationPct: 105,
      actualValue: slabConcrete.name,
      limitValue: 'Preporučeno ≥ C25/30',
      explanation: 'Za monolitne ploče i krute potresne dijafragme standard je najmanje C25/30.',
      recommendation: 'Odaberi C25/30 ili C30/37 za međukatnu ploču.',
    });
  }

  // --- PHASE 5 CHECKS: ROOF PITCH, STRUCTURE COMPATIBILITY, SNOW & WIND ---
  const isFlat = config.roofShape === 'flat';
  if (isFlat && !roofStruct.isFlatCompatible) {
    checks.push({
      id: 'roof-struct-compat',
      phase: 5,
      codeRef: 'Krovne konstrukcije',
      title: 'Kosa konstrukcija odabrana na ravnom krovu',
      status: 'error',
      utilizationPct: 140,
      actualValue: roofStruct.name,
      limitValue: 'Ravni krov zahtijeva Ravnu AB ploču 220 mm',
      explanation: 'Drveni kosi rogovi nisu konstrukcijski sustav za ravni balastirani/zeleni krov.',
      recommendation: 'Odaberi "Ravna AB krovna ploča 220 mm + beton u padu".',
    });
  } else if (!isFlat && !roofStruct.isSlopedCompatible) {
    checks.push({
      id: 'roof-struct-compat',
      phase: 5,
      codeRef: 'Krovne konstrukcije',
      title: 'Ravna krovna ploča na kosom krovu',
      status: 'error',
      utilizationPct: 140,
      actualValue: roofStruct.name,
      limitValue: 'Odaberi drvenu građu C24 / GL24h ili kosu AB ploču',
      explanation: 'Za kosi krov potrebno je tesarsko krovište, lamelirano drvo ili kosa AB ploča.',
      recommendation: 'Odaberi Drvenu građu C24, GL24h ili Kosu AB ploču 180 mm.',
    });
  }

  const effectivePitch = isFlat ? 2 : config.roofPitchDeg;
  if (effectivePitch < roofCover.minPitchDeg || effectivePitch > roofCover.maxPitchDeg) {
    checks.push({
      id: 'roof-pitch-covering',
      phase: 5,
      codeRef: 'Pravila krova / Uputa proizvođača',
      title: 'Nagib krova ne odgovara odabranom pokrovu!',
      status: 'error',
      utilizationPct: 145,
      actualValue: `${roofCover.name} na nagibu ${effectivePitch}°`,
      limitValue: `Dopušteni nagib: ${roofCover.minPitchDeg}° – ${roofCover.maxPitchDeg}°`,
      explanation:
        effectivePitch < roofCover.minPitchDeg
          ? `Na nagibu od ${effectivePitch}° kiša i vjetar podlijevaju ispod pokrova "${roofCover.name}" — krov će prokišnjavati!`
          : `Pokrov "${roofCover.name}" namijenjen je isključivo ravnim krovovima (2°–6°)!`,
      recommendation: isFlat
        ? 'Za ravni krov odaberi Sika Sarnafil TPO + šljunak ili Ekstenzivni zeleni krov.'
        : `Povećaj nagib krova na barem ${roofCover.minPitchDeg}° ili odaberi falcani lim Lindab (od 7°).`,
    });
  }

  // Roof snow & dead load structural capacity check (EC5 / EC1-1-3)
  const roofTotalLoadKnM2 =
    1.35 * ((roofStruct.weightKgM2 + roofCover.weightKgM2 + 25) * 9.81) / 1000 +
    1.5 * snowLoadKnM2 +
    0.6 * windPressureKnM2;
  const rafterSpanM = isFlat ? maxClearSpanM : Math.min(config.lengthM, config.widthM) * 0.52;
  const requiredRoofMoment = (roofTotalLoadKnM2 * rafterSpanM * rafterSpanM) / 8;
  const roofUtilPct = Math.round((requiredRoofMoment / roofStruct.bendingCapacityKnM) * 100);

  checks.push({
    id: 'roof-snow-capacity',
    phase: 5,
    codeRef: 'HRN EN 1995-1-1 / EC1-1-3',
    title: 'Nosivost krovišta na snijeg i vjetar',
    status: roofUtilPct > 100 ? 'error' : roofUtilPct > 84 ? 'warning' : 'pass',
    utilizationPct: roofUtilPct,
    actualValue: `Opterećenje ${roofTotalLoadKnM2.toFixed(2)} kN/m² (snijeg ${snowLoadKnM2} kN/m²)`,
    limitValue: `Kapacitet: ${roofStruct.name}`,
    explanation:
      roofUtilPct > 100
        ? `Krovna konstrukcija (${roofStruct.name}) preopterećena je pod opterećenjem snijega (${snowLoadKnM2} kN/m²) i pokrova za ovaj raspon!`
        : `Krovište pouzdano podnosi klimatska opterećenja zone "${climate.name}".`,
    recommendation:
      roofUtilPct > 100
        ? 'Odaberi jače rogove (C24 12×18 cm), lamelirano drvo GL24h 14×22 cm ili kosi AB krov.'
        : undefined,
  });

  if (climate.windBaseSpeedMs > roofCover.windResistanceMs) {
    checks.push({
      id: 'roof-wind-bura',
      phase: 5,
      codeRef: 'HRN EN 1991-1-4 (Bura)',
      title: 'Otpornost pokrova na olujnu buru',
      status: 'warning',
      utilizationPct: Math.round((climate.windBaseSpeedMs / roofCover.windResistanceMs) * 100),
      actualValue: `Vjetar ${climate.windBaseSpeedMs} m/s vs pokrov ${roofCover.windResistanceMs} m/s`,
      limitValue: 'Preporučeno kopčanje svakog crijepa / Mediteran / AB',
      explanation: `Na Jadranu udari bure prelaze ${climate.windBaseSpeedMs} m/s; klasični crijep mora biti dodatno pričvršćen olujnim kopčama ili zamijenjen Mediteran/Bramac/lim pokrovom.`,
      recommendation: 'Odaberi Tondach Mediteran Plus, Bramac Tegalit ili falcani lim.',
    });
  }

  // --- PHASE 6 CHECKS: WINDOWS PROFILE DEPTH & LARGE SPAN STIFFNESS ---
  if (glazing.thicknessMm > winProfile.maxGlazingMm) {
    checks.push({
      id: 'window-glazing-fit',
      phase: 6,
      codeRef: 'Tehnički katalog stolarije',
      title: 'Debljina IZO stakla ne stane u odabrani profil!',
      status: 'error',
      utilizationPct: Math.round((glazing.thicknessMm / winProfile.maxGlazingMm) * 100),
      actualValue: `Staklo ${glazing.thicknessMm} mm u profilu ${winProfile.depthMm} mm`,
      limitValue: `Maks. staklo za ${winProfile.name}: ${winProfile.maxGlazingMm} mm`,
      explanation: `Odabrani stakleni paket (${glazing.name}, ${glazing.thicknessMm} mm) fizički je predebeo za falc profila ${winProfile.name}!`,
      recommendation: 'Odaberi dublji profil (Rehau Synego 80, Geneo 86, Salamander 92, ALU ili Drvo-ALU) ili tanje staklo.',
    });
  }

  if (openingsStats.maxOpeningWidthM > winProfile.maxSpanWidthM) {
    checks.push({
      id: 'window-span-stiffness',
      phase: 6,
      codeRef: 'HRN EN 12210 (Opterećenje vjetrom)',
      title: 'Preširok otvor za krutost odabranog profila',
      status: openingsStats.maxOpeningWidthM > winProfile.maxSpanWidthM * 1.25 ? 'error' : 'warning',
      utilizationPct: Math.round((openingsStats.maxOpeningWidthM / winProfile.maxSpanWidthM) * 100),
      actualValue: `Najveći otvor ${openingsStats.maxOpeningWidthM.toFixed(1)} m na ${winProfile.material}`,
      limitValue: `Maks. raspon profila: ${winProfile.maxSpanWidthM.toFixed(1)} m`,
      explanation: `Velika staklena/klizna stijena širine ${openingsStats.maxOpeningWidthM.toFixed(1)} m pod opterećenjem vjetra (${windPressureKnM2} kN/m²) zahtijeva aluminijski ili karbonski ojačani profil.`,
      recommendation: 'Odaberi ALU profil (Schüco AWS / Feal Termo 85), Drvo-ALU (Internorm) ili Rehau Geneo.',
    });
  }

  // --- PHASE 7 CHECKS: FIRE SAFETY (>11m A1 RULE!) & DARK FACADE HBW ---
  if (buildingHeightM > 11.0 && facadeIns.fireClass !== 'A1') {
    checks.push({
      id: 'fire-safety-facade',
      phase: 7,
      codeRef: 'Pravilnik o otpornosti na požar (RH > 11 m)',
      title: 'PROTUPOŽARNA ZABRANA: Gorivi EPS na zgradi > 11 m!',
      status: 'error',
      utilizationPct: 165,
      actualValue: `Visina ${buildingHeightM.toFixed(1)} m s izolacijom klase ${facadeIns.fireClass}`,
      limitValue: 'Obavezna NEGORAIVA izolacija klase A1 (Kamena vuna)',
      explanation: `Zgrade visine iznad 11 m (ova zgrada: ${buildingHeightM.toFixed(1)} m) u Hrvatskoj i EU po strogim protupožarnim propisima NE SMIJU imati zapaljivu EPS fasadu (klasa E)!`,
      recommendation: 'Odaberi "Kamena vuna ETICS (Rockwool / Knauf A1)" ili "Ventiliranu fasadu"!',
    });
  }

  const chosenSwatch = FACADE_COLOR_SWATCHES.find((s) => s.hex.toLowerCase() === config.facadeColorHex.toLowerCase());
  if (chosenSwatch && chosenSwatch.hbw < 20 && config.facadeInsulation.startsWith('eps')) {
    checks.push({
      id: 'facade-hbw-dark',
      phase: 7,
      codeRef: 'ETAG 004 / HUPFAS smjernice',
      title: 'Tamna boja fasade (HBW < 20) na EPS stiroporu',
      status: 'warning',
      utilizationPct: 105,
      actualValue: `${chosenSwatch.name} (HBW=${chosenSwatch.hbw}%) na EPS-u`,
      limitValue: 'Preporučeno HBW ≥ 20% za EPS',
      explanation: 'Tamna fasada ljeti doseže > 70°C na suncu, uzrokujući toplinske dilatacije, pucanje žbuke i omekšavanje EPS-a.',
      recommendation: 'Odaberi svjetliju nijansu fasade ili prijeđi na kamenu vunu / ventiliranu fasadu.',
    });
  }

  // --- MULTI-UNIT APARTMENT BUILDING CHECKS (Pravilnik o pristupačnosti, EC8 >= 5 etaža, GUP Zadar Parking) ---
  if (config.multiUnit?.enabled) {
    const mu = config.multiUnit;
    const totalUnits = Math.max(1, mu.unitsPerFloor * config.floors);

    if (config.floors >= 4 && !mu.hasElevator) {
      checks.push({
        id: 'multiunit-elevator-required',
        phase: 0,
        codeRef: 'Pravilnik o osiguranju pristupačnosti (RH)',
        title: 'Obvezno dizalo (lift) za zgrade s 4 i više etaža!',
        status: 'error',
        utilizationPct: 140,
        actualValue: `${config.floors} etaža bez dizala`,
        limitValue: 'Obvezno osobno dizalo za P+3 (4 etaže) i više',
        explanation:
          'Prema hrvatskom Pravilniku o pristupačnosti građevina, višestambene zgrade s 4 ili više nadzemnih etaža moraju imati ugrađeno osobno dizalo (min. 630 kg / 8 osoba).',
        recommendation: 'Uključi "Osobno dizalo (Lift)" u postavkama višestambene zgrade (Faza 0).',
      });
    }

    if (config.floors >= 5 && config.masonry !== 'ab_zid_200' && config.masonry !== 'ab_zid_250') {
      checks.push({
        id: 'multiunit-rc-core-5plus',
        phase: 3,
        codeRef: 'HRN EN 1998-1 (Seizmički sustav 5–6 etaža)',
        title: 'Zgrada 5–6 etaža zahtijeva armiranobetonske nosive zidove (AB jezgra)',
        status: 'error',
        utilizationPct: 145,
        actualValue: `${config.floors} etaža na sustavu: ${masonry.name}`,
        limitValue: 'Obvezni AB zidovi (AB 200 / AB 250 mm) za ≥ 5 etaža',
        explanation:
          'Za višestambene zgrade od 5 i 6 etaža u seizmički aktivnim zonama (Dalmacija/Zagreb), zidani sustavi bez AB posmičnih zidova ne zadovoljavaju Eurokod 8 zahtjeve duktilnosti i katnog pomaka.',
        recommendation: 'U Fazi 3 odaberi "Armiranobetonski zid 250 mm (C30/37)" i temeljnu ploču ≥ 450 mm.',
      });
    }

    const reqParking = Math.ceil(totalUnits * 1.5);
    const actualParking = (mu.hasUndergroundGarage ? mu.garageSpaces : 0) + mu.outdoorParkingSpaces;
    if (actualParking < reqParking) {
      checks.push({
        id: 'multiunit-parking-gup',
        phase: 0,
        codeRef: 'GUP Zadar (1.5 PM / stan)',
        title: `Nedovoljno parkirnih mjesta za ${totalUnits} stanova`,
        status: 'warning',
        utilizationPct: Math.round((reqParking / Math.max(1, actualParking)) * 100),
        actualValue: `${actualParking} PM (${mu.hasUndergroundGarage ? mu.garageSpaces : 0} GPM + ${mu.outdoorParkingSpaces} VPM)`,
        limitValue: `Min. ${reqParking} PM (1.5 PM × ${totalUnits} stanova)`,
        explanation: `Prostorni plan (GUP Zadar) zahtijeva minimalno 1.5 parkirno mjesto po stambenoj jedinici. Nedostaje ${reqParking - actualParking} PM.`,
        recommendation: 'Uključi podzemnu AB garažu ili povećaj broj garažnih/vanjskih parkirnih mjesta.',
      });
    }
  }

  // Compute overall status
  const hasError = checks.some((c) => c.status === 'error');
  const hasWarning = checks.some((c) => c.status === 'warning');
  const overallStatus: CheckSeverity = hasError ? 'error' : hasWarning ? 'warning' : 'pass';

  return {
    checks,
    overallStatus,
    totalDeadLoadKn,
    totalLiveLoadKn,
    snowLoadKnM2,
    windPressureKnM2,
    totalBuildingMassTons,
    foundationContactStressKpa: Number(effectiveContactStressKpa.toFixed(1)),
    soilAllowableStressKpa: soil.allowableStressKpa,
    seismicBaseShearKn,
    seismicShearCapacityKn,
    estimatedInterStoreyDriftPct,
    maxClearSpanM,
    excavationVolumeM3,
    needsRetainingWall,
    buildingHeightM,
  };
}
