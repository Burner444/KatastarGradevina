import {
  CONCRETE_CLASSES,
  FACADE_INSULATIONS,
  FACADE_RENDERS,
  FLOOR_SCREEDS,
  FOUNDATION_XPS,
  GLAZINGS,
  HVAC_SYSTEMS,
  INTERIOR_PLASTERS,
  MASONRY_CATALOG,
  MORTARS,
  PARTITION_WALLS,
  PHASES,
  REBAR_BAR_CONFIGS,
  REBAR_MESHES,
  ROOF_COVERINGS,
  ROOF_INSULATIONS,
  ROOF_STRUCTURES,
  SHADING_OPTIONS,
  SLAB_TYPES,
  SOIL_CLASSES,
  TIE_COLUMN_REBARS,
  WATERPROOFINGS,
  WINDOW_INSTALLS,
  WINDOW_PROFILES,
} from '../data/materials';
import type {
  BomItem,
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
  ZadarZoneId,
} from '../types/building';
import { getInternalWallsLengthM, getTotalOpeningsStats } from './structural';
import { evaluateDalmatianWater, WASTEWATER_META } from './dalmatianWater';
import {
  calculateInteriorTurnkeyBom,
  FURNITURE_TIER_META,
  INTERIOR_STYLES,
  KITCHEN_LAYOUT_META,
} from './interiorDesign';

export interface ZadarZoneSpec {
  id: ZadarZoneId;
  name: string;
  shortName: string;
  municipalFeeEurM3: number; // Komunalni doprinos EUR/m3
  waterFeeEurM3: number; // Vodni doprinos EUR/m3
  laborIndex: number; // Regional construction labor/transport calibration
}

export const ZADAR_ZONES: Record<ZadarZoneId, ZadarZoneSpec> = {
  zadar_1: {
    id: 'zadar_1',
    name: 'Zadar — I. zona (Obala, Diklo, Puntamika, Centar)',
    shortName: 'Zadar I. zona',
    municipalFeeEurM3: 18.3,
    waterFeeEurM3: 1.5,
    laborIndex: 1.06,
  },
  zadar_2: {
    id: 'zadar_2',
    name: 'Zadar — II. zona (Borik, Arbanasi, Višnjik, Voštarnica)',
    shortName: 'Zadar II. zona',
    municipalFeeEurM3: 14.6,
    waterFeeEurM3: 1.5,
    laborIndex: 1.02,
  },
  zadar_3: {
    id: 'zadar_3',
    name: 'Zadar — III. zona (Bili Brig, Bokanjac, Ploča, Crno)',
    shortName: 'Zadar III. zona',
    municipalFeeEurM3: 10.8,
    waterFeeEurM3: 1.5,
    laborIndex: 1.0,
  },
  zadar_county: {
    id: 'zadar_county',
    name: 'Zadarska županija — općine (Sukošan, Bibinje, Nin, Poličnik, Privlaka)',
    shortName: 'Okolica Zadra',
    municipalFeeEurM3: 7.5,
    waterFeeEurM3: 1.32,
    laborIndex: 0.98,
  },
};

export interface BomOptions {
  zadarZone?: ZadarZoneId;
  includePermitsAndUtilities?: boolean;
  priceOverrides?: Record<string, number>;
}

export function computeBom(
  config: BuildingConfig,
  structural: StructuralReport,
  options?: BomOptions,
): BomReport {
  const items: BomItem[] = [];
  const zadarZone = ZADAR_ZONES[options?.zadarZone ?? 'zadar_2'];
  const includePermits = options?.includePermitsAndUtilities ?? true;
  const overrides = options?.priceOverrides ?? {};
  const zIdx = zadarZone.laborIndex;

  const soil = SOIL_CLASSES[config.soilClass];
  const concrete = CONCRETE_CLASSES[config.concreteClass];
  const slabConcrete = CONCRETE_CLASSES[config.slabConcreteClass];
  const foundMesh = REBAR_MESHES[config.foundationRebarMesh];
  const foundBars = REBAR_BAR_CONFIGS[config.foundationRebarBars];
  const slabMesh = REBAR_MESHES[config.slabRebarMesh];
  const wp = WATERPROOFINGS[config.waterproofing];
  const xps = FOUNDATION_XPS[config.foundationXpsGrade];
  const masonry = MASONRY_CATALOG[config.masonry];
  const mortar = MORTARS[config.mortar];
  const tieRebar = TIE_COLUMN_REBARS[config.tieColumnRebar];
  const partition = PARTITION_WALLS[config.partitionWall];
  const slabSpec = SLAB_TYPES[config.slabType];
  const roofStruct = ROOF_STRUCTURES[config.roofStructure];
  const roofCover = ROOF_COVERINGS[config.roofCovering];
  const roofIns = ROOF_INSULATIONS[config.roofInsulation];
  const winProfile = WINDOW_PROFILES[config.windowProfile];
  const glazing = GLAZINGS[config.glazing];
  const winInstall = WINDOW_INSTALLS[config.windowInstall];
  const shading = SHADING_OPTIONS[config.shading];
  const facadeIns = FACADE_INSULATIONS[config.facadeInsulation];
  const facadeRender = FACADE_RENDERS[config.facadeRender];
  const interiorPlaster = INTERIOR_PLASTERS[config.interiorPlaster];
  const screed = FLOOR_SCREEDS[config.floorScreed];
  const hvac = HVAC_SYSTEMS[config.hvacSystem];

  const footprintM2 = config.widthM * config.lengthM;
  const perimeterM = 2 * (config.widthM + config.lengthM);
  const { loadBearingM, partitionM } = getInternalWallsLengthM(config);
  const openingsStats = getTotalOpeningsStats(config);
  const totalStories = config.floors + (config.hasBasement ? 1 : 0);
  const garageAreaM2 = config.hasGarage
    ? Number(((config.garageWidthM ?? 4.2) * Math.min(config.lengthM, 6.4)).toFixed(1))
    : 0;
  const lWingAreaM2 = config.hasLWing
    ? Number(((config.lWingWidthM ?? 4.8) * (config.lWingLengthM ?? 4.5)).toFixed(1))
    : 0;
  const balconyAreaM2 =
    config.hasBalcony && config.floors >= 2
      ? Number(
          (
            (config.balconySide === 'east' || config.balconySide === 'west'
              ? config.lengthM * 0.62
              : config.widthM * 0.62) *
            (config.balconyDepthM ?? 1.7) *
            (config.floors - 1)
          ).toFixed(1),
        )
      : 0;
  const grossAreaM2 = Number(
    (footprintM2 * totalStories + garageAreaM2 + lWingAreaM2 + balconyAreaM2 * 0.5).toFixed(1),
  );
  const netAreaM2 = Number(
    (footprintM2 * totalStories * 0.85 + garageAreaM2 * 0.9 + lWingAreaM2 * 0.85).toFixed(1),
  );

  let totalConcreteM3 = 0;
  let totalRebarKg = 0;
  let totalMasonryUnits = 0;
  let totalInsulationM2 = 0;
  const totalGlazingM2 = Number(openingsStats.totalAreaM2.toFixed(1));

  const add = (
    code: string,
    phase: number,
    name: string,
    brand: string,
    spec: string,
    quantity: number,
    unit: string,
    unitPriceEur: number,
    massTons = 0,
    vatExempt = false,
  ) => {
    if (quantity <= 0) return;
    const qty = Number(quantity.toFixed(1));
    const defaultUnitPrice = Number((vatExempt ? unitPriceEur : unitPriceEur * zIdx).toFixed(2));
    const hasOverride = typeof overrides[code] === 'number' && !Number.isNaN(overrides[code]);
    const finalUnitPrice = hasOverride ? Number(overrides[code].toFixed(2)) : defaultUnitPrice;
    items.push({
      code,
      phase,
      phaseName: phase === 0 ? 'Dozvole & Priključci' : PHASES[phase].shortTitle,
      name,
      brand,
      spec,
      quantity: qty,
      unit,
      unitPriceEur: finalUnitPrice,
      defaultUnitPriceEur: defaultUnitPrice,
      isCustomPrice: hasOverride,
      vatExempt,
      totalEur: Math.round(qty * finalUnitPrice),
      massTons: Number(massTons.toFixed(2)),
    });
  };

  // --- PHASE 1: EXCAVATION, FOUNDATIONS & REBAR ---
  add(
    '1.01',
    1,
    'Strojni iskop građevinske jame i odvoz viška',
    'Zemljani radovi',
    `${soil.name} (nagib ${config.terrainSlopeDeg}°)`,
    structural.excavationVolumeM3,
    'm³',
    soil.excavationEurM3,
    0,
  );

  const gravelM3 = (config.widthM + 1.6) * (config.lengthM + 1.6) * 0.3;
  add('1.02', 1, 'Tamponski sloj drobljenca 0–63 mm (zbijeno 30 cm)', 'Kamenolom Zadarska žup.', 'Ev2 ≥ 80 MPa', gravelM3, 'm³', 42, gravelM3 * 1.9);

  const blindingM3 = (config.widthM + 0.8) * (config.lengthM + 0.8) * 0.1;
  totalConcreteM3 += blindingM3;
  add('1.03', 1, 'Podložni beton C12/15 (d = 100 mm)', 'Betonara Zadar / Cemex', 'C12/15 s ugradnjom', blindingM3, 'm³', 115, blindingM3 * 2.3);

  let foundConcreteM3 = 0;
  let foundRebarKg = 0;
  if (config.foundationType === 'strip') {
    const stripLen = perimeterM + loadBearingM;
    foundConcreteM3 = stripLen * (config.stripWidthMm / 1000) * 0.55 + stripLen * 0.3 * 0.6 + footprintM2 * 0.14;
    foundRebarKg = stripLen * foundBars.kgPerM + footprintM2 * foundMesh.kgPerM2SingleLayer * 1.15;
  } else {
    foundConcreteM3 = (config.widthM + 0.4) * (config.lengthM + 0.4) * (config.raftThicknessMm / 1000);
    foundRebarKg =
      footprintM2 * foundMesh.kgPerM2SingleLayer * 2.25 + // bottom + top mesh + overlaps
      (perimeterM + loadBearingM) * foundBars.kgPerM * 0.65; // edge reinforcement
  }
  totalConcreteM3 += foundConcreteM3;
  totalRebarKg += foundRebarKg;

  add(
    '1.04',
    1,
    config.foundationType === 'strip' ? 'Betoniranje trakastih temelja i nadtemeljnih zidova' : 'Betoniranje AB temeljne ploče',
    concrete.brand,
    `${concrete.name}, d=${config.foundationType === 'strip' ? config.stripWidthMm : config.raftThicknessMm} mm`,
    foundConcreteM3,
    'm³',
    concrete.priceEurM3 + 22, // + oplata
    foundConcreteM3 * (concrete.densityKgM3 / 1000),
  );

  add(
    '1.05',
    1,
    'Armatura temelja (mreže + šipke + vilice)',
    'Čelik B500B',
    `${foundMesh.name} + ${foundBars.name}`,
    foundRebarKg,
    'kg',
    foundMesh.priceEurKg,
    foundRebarKg / 1000,
  );

  if (config.foundationType === 'piles_raft') {
    const pileCount = Math.max(12, Math.ceil(footprintM2 / 11));
    const pileTotalM = pileCount * 7.5;
    const pileConcM3 = pileTotalM * Math.PI * 0.25 * 0.25;
    const pileSteelKg = pileTotalM * 26;
    totalConcreteM3 += pileConcM3;
    totalRebarKg += pileSteelKg;
    add('1.06', 1, `Bušeni AB piloti Ø500 mm (${pileCount} kom × 7.5 m)`, 'Geotehnika + Cemex C30/37', 'Ø500 mm, B500B', pileTotalM, "m'", 245, pileConcM3 * 2.5 + pileSteelKg / 1000);
  }

  if (structural.needsRetainingWall) {
    const wallLen = config.hasBasement ? perimeterM + loadBearingM * 0.6 : config.slopeDirection === 'north_south' ? config.widthM + 4 : config.lengthM + 4;
    const wallH = config.hasBasement ? 2.65 : Math.min(3.0, Math.tan((config.terrainSlopeDeg * Math.PI) / 180) * (config.slopeDirection === 'north_south' ? config.lengthM : config.widthM) + 0.6);
    const retConcM3 = wallLen * wallH * (config.retainingWallThicknessMm / 1000);
    const retRebarKg = retConcM3 * 115;
    totalConcreteM3 += retConcM3;
    totalRebarKg += retRebarKg;
    add(
      '1.07',
      1,
      config.hasBasement ? 'AB zidovi suterena / podruma + drenaža' : 'AB potporni zid na nagibu + drenaža Ø110',
      concrete.brand,
      `${concrete.name}, d=${config.retainingWallThicknessMm} mm + B500B`,
      retConcM3,
      'm³',
      concrete.priceEurM3 + 68, // + obostrana oplata i drenaža
      retConcM3 * 2.5,
    );
    add('1.08', 1, 'Armatura zidova podruma / potpornog zida', 'Čelik B500B', 'Obostrana mreža Q335 + vilice', retRebarKg, 'kg', 1.98, retRebarKg / 1000);
  }

  // --- PHASE 2: WATERPROOFING & XPS ---
  const wpAreaM2 = footprintM2 * 1.15 + (config.hasBasement ? perimeterM * 2.7 : perimeterM * 0.8);
  add('2.01', 2, wp.name, wp.brand, `sd=${wp.sdM} m`, wpAreaM2, 'm²', wp.priceEurM2, wpAreaM2 * 0.008);

  if (config.foundationXpsThicknessMm > 0) {
    const xpsAreaM2 = footprintM2 + perimeterM * (config.hasBasement ? 2.5 : 0.7);
    totalInsulationM2 += xpsAreaM2;
    const xpsUnitPrice = xps.priceEurM2Per100mm * (config.foundationXpsThicknessMm / 100) + 12; // + postava
    add(
      '2.02',
      2,
      `${xps.name} — d = ${config.foundationXpsThicknessMm} mm`,
      xps.brand,
      `λ=${xps.lambda}, ${xps.compressiveKpa} kPa`,
      xpsAreaM2,
      'm²',
      xpsUnitPrice,
      xpsAreaM2 * (config.foundationXpsThicknessMm / 1000) * 0.035,
    );
  }

  // --- PHASE 3: MASONRY, SERKLAŽI & PARTITIONS ---
  const netMasonryAreaM2 = Math.max(
    15,
    (perimeterM + loadBearingM) * config.floorHeightM * config.floors - openingsStats.totalAreaM2,
  );

  const isNonMasonry =
    masonry.category === 'rc_wall' ||
    masonry.category === 'clt_timber' ||
    masonry.category === 'timber_frame' ||
    masonry.category === 'steel_pir';

  if (masonry.category === 'rc_wall') {
    const rcWallConcM3 = netMasonryAreaM2 * (masonry.thicknessMm / 1000);
    const rcWallSteelKg = rcWallConcM3 * 125;
    totalConcreteM3 += rcWallConcM3;
    totalRebarKg += rcWallSteelKg;
    add('3.01', 3, masonry.name, masonry.brand, `d=${masonry.thicknessMm} mm, oplata + beton`, netMasonryAreaM2, 'm²', masonry.priceEurM2, rcWallConcM3 * 2.5);
  } else if (isNonMasonry) {
    add(
      '3.01',
      3,
      masonry.name,
      masonry.brand,
      `d=${masonry.thicknessMm} mm, λ=${masonry.lambda}, montaža + spojna sredstva`,
      netMasonryAreaM2,
      'm²',
      masonry.priceEurM2,
      netMasonryAreaM2 * (masonry.thicknessMm / 1000) * (masonry.densityKgM3 / 1000),
    );
  } else {
    const unitsCount = Math.ceil(netMasonryAreaM2 * masonry.unitsPerM2 * 1.05); // +5% lom/rezanje
    totalMasonryUnits += unitsCount;
    add(
      '3.01',
      3,
      `Nosivi zidovi — ${masonry.name} (~${unitsCount.toLocaleString('hr-HR')} kom)`,
      masonry.brand,
      `d=${masonry.thicknessMm} mm, λ=${masonry.lambda}`,
      netMasonryAreaM2,
      'm²',
      masonry.priceEurM2,
      netMasonryAreaM2 * (masonry.thicknessMm / 1000) * (masonry.densityKgM3 / 1000),
    );
    add('3.02', 3, mortar.name, mortar.brand, 'Vezivo za nosivo ziđe', netMasonryAreaM2, 'm²', mortar.priceEurM2, netMasonryAreaM2 * 0.015);
  }

  // Tie columns (Vertikalni serklaži + horizontalni — only for masonry walls)
  if (!isNonMasonry && config.tieColumnRebar !== 'none') {
    const colCount = Math.max(6, Math.ceil(perimeterM / 4.2) + Math.ceil(loadBearingM / 4.5));
    const totalTieLenM = colCount * config.floorHeightM * config.floors + (perimeterM + loadBearingM) * config.floors * 0.5;
    const tieConcM3 = totalTieLenM * (config.tieColumnSizeMm / 1000) * (config.tieColumnSizeMm / 1000);
    const tieSteelKg = totalTieLenM * tieRebar.kgPerM;
    totalConcreteM3 += tieConcM3;
    totalRebarKg += tieSteelKg;
    add('3.03', 3, `Vertikalni i horizontalni AB serklaži (${colCount} stupova/etaži)`, 'Cemex C25/30 + B500B', `${config.tieColumnSizeMm}×${config.tieColumnSizeMm} mm, ${tieRebar.name}`, tieConcM3, 'm³', 225, tieConcM3 * 2.45);
    add('3.04', 3, 'Armatura serklaža (šipke + vilice EC8)', 'Čelik B500B', tieRebar.name, tieSteelKg, 'kg', 2.05, tieSteelKg / 1000);
  }

  // Internal columns from 2D floorplan
  if (config.floorplan.columns.length > 0) {
    const colLenM = config.floorplan.columns.length * config.floorHeightM * totalStories;
    const colConcM3 = colLenM * 0.3 * 0.3;
    const colRebarKg = colConcM3 * 165;
    totalConcreteM3 += colConcM3;
    totalRebarKg += colRebarKg;
    add('3.05', 3, `Unutarnji AB stupovi (${config.floorplan.columns.length} kom/etaži)`, 'Cemex C30/37 + B500B', '300×300 mm', colConcM3, 'm³', 340, colConcM3 * 2.5);
  }

  // Partition walls
  const partAreaM2 = partitionM * config.floorHeightM * config.floors;
  add('3.06', 3, `Unutarnji pregradni zidovi — ${partition.name}`, partition.brand, `d=${partition.thicknessMm} mm, Rw=${partition.rwDb} dB`, partAreaM2, 'm²', partition.priceEurM2, partAreaM2 * (partition.weightKgM2 / 1000));

  // --- PHASE 4: SLABS & STAIRCASE ---
  const slabsCount = config.floors + (config.hasBasement ? 1 : 0) - (config.roofShape === 'flat' ? 1 : 0);
  const activeSlabsCount = Math.max(1, slabsCount);
  const totalSlabAreaM2 = footprintM2 * activeSlabsCount;
  const slabConcM3 =
    totalSlabAreaM2 *
    (config.slabType === 'rc_monolithic' ? config.slabThicknessMm / 1000 : 0.095);
  const slabRebarKg =
    totalSlabAreaM2 *
    (config.slabType === 'rc_monolithic' ? slabMesh.kgPerM2SingleLayer * 2.4 : slabMesh.kgPerM2SingleLayer * 1.1);
  totalConcreteM3 += slabConcM3;
  totalRebarKg += slabRebarKg;

  add(
    '4.01',
    4,
    `${slabSpec.name} (${activeSlabsCount} ploče, d=${config.slabThicknessMm} mm)`,
    slabSpec.brand,
    `${slabConcrete.name}`,
    totalSlabAreaM2,
    'm²',
    slabSpec.priceEurM2Base + (config.slabThicknessMm - 180) * 0.45,
    slabConcM3 * 2.45,
  );
  add('4.02', 4, 'Armatura međukatnih ploča (donja + gornja zona)', 'Čelik B500B', slabMesh.name, slabRebarKg, 'kg', slabMesh.priceEurKg, slabRebarKg / 1000);

  if (totalStories >= 2) {
    add('4.03', 4, `AB unutarnje stubište (${totalStories - 1} kraka)`, 'Cemex C25/30 + B500B', 'Oplata, betoniranje, armatura', totalStories - 1, 'kpl', 3800, (totalStories - 1) * 5.2);
  }

  // Attached Balcony (Schöck Isokorb thermal break + cantilevered slab + glass/ALU railing)
  if (balconyAreaM2 > 0) {
    const balSpan =
      config.balconySide === 'east' || config.balconySide === 'west'
        ? config.lengthM * 0.62
        : config.widthM * 0.62;
    const balDepth = config.balconyDepthM ?? 1.7;
    const railingM = (balSpan + balDepth * 2) * (config.floors - 1);
    add(
      '4.04',
      4,
      'Konzolni balkon + Schöck Isokorb toplinski prekid + hidro/keramika',
      'Schöck Isokorb + Sika',
      `${balconyAreaM2} m² (dubina ${balDepth} m)`,
      balconyAreaM2,
      'm²',
      420,
      balconyAreaM2 * 0.45,
    );
    const railType = config.balconyRailing ?? 'glass';
    const railSpec =
      railType === 'glass'
        ? {
            desc: 'Balkonska ograda — kaljeno laminirano staklo 8+8 mm',
            brand: 'Saint-Gobain VSG + ALU profil',
            unitPrice: 385,
          }
        : railType === 'solid_wall'
          ? {
              desc: 'Balkonska ograda — puni zidani / AB parapet sa kamenom okapnicom',
              brand: 'AB / Porotherm + Benkovački kamen',
              unitPrice: 195,
            }
          : railType === 'steel_bars'
            ? {
                desc: 'Balkonska ograda — moderna čelična vertikalna rešetka (antracit/crna)',
                brand: 'Pocinčani čelik + plastifikacija RAL 9005',
                unitPrice: 215,
              }
            : {
                desc: 'Balkonska ograda — antracit ALU letvice RAL 7016',
                brand: 'FEAL Aluminij',
                unitPrice: 245,
              };
    add(
      '6.04',
      6,
      railSpec.desc,
      railSpec.brand,
      'Visina h = 1.05 m',
      railingM,
      "m'",
      railSpec.unitPrice,
      railingM * 0.035,
    );
  }

  // Attached Garage (foundation + structure + roof + motorized Hörmann sectional door)
  if (garageAreaM2 > 0) {
    const gW = config.garageWidthM ?? 4.2;
    const doorCount = gW >= 5.2 ? 2 : 1;
    totalConcreteM3 += garageAreaM2 * 0.25;
    totalRebarKg += garageAreaM2 * 14;
    add(
      '1.09',
      1,
      `Pripojena garaža (${gW} × ${Math.min(config.lengthM, 6.4).toFixed(1)} m) — temelji, zidovi, ravni krov i fasada`,
      'Komplet roh-bau + fasada',
      `${garageAreaM2} m²`,
      garageAreaM2,
      'm²',
      640,
      garageAreaM2 * 0.9,
    );
    add(
      '6.05',
      6,
      `Sekcijska garažna vrata na elektromotor (${gW >= 5.2 ? 'dvostruka 5.0 m' : 'jednostruka 2.75 m'})`,
      'Hörmann RenoMatic / LPU 42 (antracit)',
      'Izolirana 42 mm + daljinski',
      doorCount,
      'kom',
      gW >= 5.2 ? 3250 : 2150,
      0.18,
    );
  }

  // L-Shape Wing addition
  if (lWingAreaM2 > 0) {
    totalConcreteM3 += lWingAreaM2 * 0.38;
    totalRebarKg += lWingAreaM2 * 22;
    add(
      '3.08',
      3,
      `L-krilo građevine (${(config.lWingWidthM ?? 4.8).toFixed(1)} × ${(config.lWingLengthM ?? 4.5).toFixed(1)} m) — konstrukcija, krov, fasada i staklena stijena`,
      masonry.brand,
      `${lWingAreaM2} m² bruto`,
      lWingAreaM2,
      'm²',
      1180,
      lWingAreaM2 * 1.15,
    );
  }

  // Bioclimatic ALU Pergola over South Terrace
  if (config.hasPergola) {
    const pergArea = Number((Math.min(config.widthM * 0.68, 8.0) * 3.0).toFixed(1));
    add(
      '8.08',
      8,
      'Bioklimatska ALU pergola nad terasom s motornim lamelama + LED',
      'Renson / Brustor ALU RAL 7016',
      `${pergArea} m²`,
      pergArea,
      'm²',
      495,
      0.45,
    );
  }

  // Swimming Pool + Sun Deck (Dalmatia / Zadar turnkey pool pricing)
  if (config.hasPool) {
    const pL = config.poolLengthM ?? 8.5;
    const pW = config.poolWidthM ?? 4.0;
    const poolArea = Number((pL * pW).toFixed(1));
    totalConcreteM3 += poolArea * 0.45;
    totalRebarKg += poolArea * 34;
    add(
      '8.09',
      8,
      `AB bazen (${pL.toFixed(1)} × ${pW.toFixed(1)} m) + Sika hidroizolacija, mozaik, filtracija i sunčalište`,
      'Betonara Zadar VDP + Sika + AstralPool',
      `${poolArea} m² vodene površine`,
      poolArea,
      'm²',
      1450,
      poolArea * 1.2,
    );
  }

  // Schiedel Chimney + Modern Fireplace
  if (config.hasChimney) {
    const chimH = Number((structural.buildingHeightM + 1.2).toFixed(1));
    add(
      '8.10',
      8,
      'Troslojni izolirani dimnjak Ø200 + moderan ugradbeni kamin',
      'Schiedel UNI Plus + Piazzetta / Kratki',
      `Visina ${chimH} m' + završna kapa`,
      1,
      'kpl',
      5900,
      1.1,
    );
  }

  // Turnkey Mediterranean 3D Garden & Exterior (Zadarski suhozid, klizna kapija, komin, tuš, masline & lavanda)
  if (config.mediterraneanGarden?.enabled) {
    const mg = config.mediterraneanGarden;
    const estParcelPerimM = Math.round(
      config.siteLocation
        ? 2 * (config.siteLocation.parcelWidthM + config.siteLocation.parcelDepthM)
        : 2 * (config.widthM + 12 + config.lengthM + 12),
    );
    const fenceUnitPrice =
      mg.fenceStyle === 'dry_stone'
        ? 245
        : mg.fenceStyle === 'dry_stone_alu'
          ? 285
          : 210;
    const fenceName =
      mg.fenceStyle === 'dry_stone'
        ? 'Zadarski suhozid od benkovačkog kamena (h=1.35 m) s kamenom kapom'
        : mg.fenceStyle === 'dry_stone_alu'
          ? 'Ogradni zid: benkovački suhozid + antracit ALU letvice RAL 7016'
          : 'Moderna ogradna konstrukcija (AB parapet + antracit ALU letvice)';

    add(
      '8.12',
      8,
      fenceName,
      'Benkovački kamen / ALU RAL 7016 (Zadar)',
      `Opseg parcele ~${estParcelPerimM} m'`,
      estParcelPerimM,
      "m'",
      fenceUnitPrice,
      estParcelPerimM * 0.45,
    );

    if (mg.hasSlidingGate) {
      add(
        '8.13',
        8,
        'Motorizirana klizna kapija (4.5 m) na daljinski + pješačka vrata + kameni stup s portafonom',
        'BFT / Hormann motor + ALU RAL 7016',
        'Vodlica, fotostanice, bljeskalica, video-portafon',
        1,
        'kpl',
        5600,
        0.35,
      );
    }

    if (mg.hasSummerKitchen || mg.hasOutdoorShower || mg.hasSunLoungers) {
      const equipCost =
        (mg.hasSummerKitchen ? 7800 : 0) +
        (mg.hasOutdoorShower ? 1450 : 0) +
        (mg.hasSunLoungers ? 3400 : 0);
      const parts = [
        mg.hasSummerKitchen ? 'dalmatinski kameni komin/ljetna kuhinja' : null,
        mg.hasOutdoorShower ? 'vanjski solarni inox tuš' : null,
        mg.hasSunLoungers ? 'ležaljke & 2 konzolna suncobrana' : null,
      ]
        .filter(Boolean)
        .join(' + ');
      add(
        '8.14',
        8,
        `Oprema okućnice i bazena (${parts})`,
        'Benkovački kamen, granit, Inox 316, tikovina',
        'Ključ u ruke s ugradnjom i vodoinstalacijom',
        1,
        'kpl',
        equipCost,
        2.1,
      );
    }

    if (mg.hasOlivesAndLavender) {
      add(
        '8.15',
        8,
        'Mediteranska hortikultura: stare masline u kamenim žardinjerama, lavanda, ružmarin + navodnjavanje',
        'Rasadnik Zadar + RainBird automatsko navodnjavanje',
        'Stare masline, gredice lavande/ružmarina, bijeli oblutak, LED staza',
        1,
        'kpl',
        6400,
        1.8,
      );
    }
  }

  // --- PHASE 5: ROOF ---
  const roofSlopeFactor = config.roofShape === 'flat' ? 1.03 : 1 / Math.cos((config.roofPitchDeg * Math.PI) / 180);
  const roofAreaM2 = (config.widthM + 1.0) * (config.lengthM + 1.0) * roofSlopeFactor;

  if (config.roofStructure.startsWith('rc_')) {
    const rConc = roofAreaM2 * 0.2;
    totalConcreteM3 += rConc;
    totalRebarKg += roofAreaM2 * 14;
  }
  add('5.01', 5, roofStruct.name, roofStruct.brand, `Nagib ${config.roofShape === 'flat' ? 2 : config.roofPitchDeg}°`, roofAreaM2, 'm²', roofStruct.priceEurM2, (roofAreaM2 * roofStruct.weightKgM2) / 1000);
  add('5.02', 5, roofCover.name, roofCover.brand, `${roofCover.weightKgM2} kg/m²`, roofAreaM2, 'm²', roofCover.priceEurM2, (roofAreaM2 * roofCover.weightKgM2) / 1000);

  totalInsulationM2 += roofAreaM2;
  const roofInsPrice = roofIns.priceEurM2Per100mm * (config.roofInsulationThicknessMm / 100) + 14;
  add('5.03', 5, `Toplinska izolacija krova — ${roofIns.name} (${config.roofInsulationThicknessMm} mm)`, roofIns.brand, `λ=${roofIns.lambda}`, roofAreaM2, 'm²', roofInsPrice, roofAreaM2 * (config.roofInsulationThicknessMm / 1000) * (roofIns.densityKgM3 / 1000));

  if (config.hasVaporBarrier) {
    add('5.04', 5, 'Parna brana + paropropusna krovna folija + brtvene trake', 'Knauf Homeseal LDS / Siga', 'Sustav protiv kondenzacije', roofAreaM2, 'm²', 15, 0.08);
  }
  if (config.veluxCount > 0 && config.roofShape !== 'flat') {
    add('5.05', 5, 'Krovni prozori s opšavom (78×118 cm)', 'VELUX Standard Plus (3-slojno)', 'Uw=1.1 W/m²K', config.veluxCount, 'kom', 980, config.veluxCount * 0.05);
  }
  add('5.06', 5, 'Limarija krova (žljebovi, oluci, opšavi)', 'Lindab / Bojani Al-lim', 'Komplet', perimeterM, "m'", 54, 0.35);

  // --- PHASE 6: WINDOWS & DOORS ---
  const winUnitPrice = winProfile.priceEurM2Frame + glazing.priceEurM2Addon;
  add(
    '6.01',
    6,
    `Vanjska stolarija — ${winProfile.name} (${openingsStats.count} otvora)`,
    winProfile.brand,
    `${glazing.name}`,
    openingsStats.totalAreaM2,
    'm²',
    winUnitPrice,
    openingsStats.totalAreaM2 * (glazing.panes === 3 ? 0.042 : 0.030),
  );
  add('6.02', 6, winInstall.name, winInstall.id === 'ral_tape' ? 'Illbruck / Wurth RAL' : 'Standard', 'Ugradnja i brtvljenje', openingsStats.totalPerimeterM, "m'", winInstall.priceEurPerMPerimeter, 0.05);
  if (config.shading !== 'none') {
    add('6.03', 6, shading.name, 'ALU Sjenila', 'Zaštita od sunca', openingsStats.totalAreaM2 * 0.85, 'm²', shading.priceEurM2, 0.3);
  }

  // --- PHASE 7: FACADE ---
  const eaveH = config.floors * (config.floorHeightM + config.slabThicknessMm / 1000);
  const gableExtra =
    config.roofShape === 'gable'
      ? config.lengthM * Math.tan((config.roofPitchDeg * Math.PI) / 180) * (config.lengthM / 2)
      : 0;
  const facadeNetAreaM2 = Math.max(20, perimeterM * eaveH + gableExtra - openingsStats.totalAreaM2);
  const effFacadeMm = config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm;
  if (effFacadeMm > 0) totalInsulationM2 += facadeNetAreaM2;

  const facadeUnitEur =
    facadeIns.priceEurM2Base +
    ((effFacadeMm - 120) / 10) * facadeIns.priceEurPer10mmDelta +
    (config.facadeInsulation === 'ventilated_hpl' ? 0 : facadeRender.priceEurM2Addon);

  add(
    '7.01',
    7,
    effFacadeMm > 0
      ? `Fasadni sustav — ${facadeIns.name} (d=${effFacadeMm} mm)`
      : 'Završna fasadna žbuka bez dodatne izolacije',
    effFacadeMm > 0 ? facadeIns.brand : facadeRender.brand,
    `${facadeRender.name}, λ=${facadeIns.lambda}, požar ${facadeIns.fireClass}`,
    facadeNetAreaM2,
    'm²',
    Math.max(24, facadeUnitEur),
    facadeNetAreaM2 * ((effFacadeMm / 1000) * (facadeIns.densityKgM3 / 1000) + 0.018),
  );
  add(
    '7.02',
    7,
    'Najam, montaža i demontaža fasadne skele',
    'Fasadna skela (Zadarska žup.)',
    'Sigurnosna skela oko cijelog objekta',
    facadeNetAreaM2 * 1.08,
    'm²',
    5.5,
    0,
  );

  if (config.hasStoneFacadeAccent) {
    const stoneFacadeM2 = Math.round(
      config.hasLWing
        ? ((config.lWingWidthM ?? 4.8) + (config.lWingLengthM ?? 4.5) * 2) *
            (config.floorHeightM + 0.3) +
            14
        : Math.max(24, perimeterM * config.floorHeightM * 0.24),
    );
    add(
      '7.03',
      7,
      'Kamena fasadna obloga (Benkovački rezani bunja kamen, d=3 cm + ljepilo C2TE S1)',
      'Benkovački kamen / Mapei Keraflex (Zadar)',
      `Arhitektonski kameni akcent na fasadi (${stoneFacadeM2} m²)`,
      stoneFacadeM2,
      'm²',
      128,
      stoneFacadeM2 * 0.068,
    );
  }

  // --- PHASE 8: COMPLETE TURNKEY INTERIOR, FINISHES & HVAC (ZADAR 2025/2026) ---
  const interiorWallAreaM2 = (perimeterM + loadBearingM * 2) * config.floorHeightM * config.floors - openingsStats.totalAreaM2;
  add('8.01', 8, `Unutarnje strojno žbukanje + gletanje i 2× bojanje`, interiorPlaster.brand, `${interiorPlaster.name} + Jupol/Caparol`, interiorWallAreaM2, 'm²', interiorPlaster.priceEurM2 + 14, interiorWallAreaM2 * 0.022);
  add('8.02', 8, `Plivajući pod i estrih — ${screed.name}`, screed.brand, `L'_n,w=${screed.impactSoundLnwDb} dB`, netAreaM2, 'm²', screed.priceEurM2, netAreaM2 * 0.12);
  add('8.03', 8, 'Keramičarski i parketarski radovi (dobava + rad + hidro kupaonica)', 'Keramika 60×120 / Troslojni parket (Zadar)', 'Rad 35–45 €/m² + materijal 50 €/m²', netAreaM2, 'm²', 92, netAreaM2 * 0.022);

  const mu = config.multiUnit?.enabled ? config.multiUnit : null;
  const totalMultiUnits = mu ? Math.max(1, mu.unitsPerFloor * config.floors) : 0;

  // --- MULTI-UNIT SPECIFIC INFRASTRUCTURE (Underground Garage, Staircase Cores, Lift, Common Equipment) ---
  let undergroundGarageAreaM2 = 0;
  if (mu) {
    if (mu.hasUndergroundGarage) {
      undergroundGarageAreaM2 = Math.round(Math.max(footprintM2 * 1.15, mu.garageSpaces * 28));
      const garageConcM3 = Number((undergroundGarageAreaM2 * 0.55).toFixed(1));
      const garageRebarKg = Math.round(garageConcM3 * 125);
      totalConcreteM3 += garageConcM3;
      totalRebarKg += garageRebarKg;
      add(
        '1.06',
        1,
        `Podzemna AB garaža s rampom (${mu.garageSpaces} GPM, ventilacija, CO senzori, epoksi pod, sekcijska vrata)`,
        'AB bijela kada + Hörmann industrijska vrata (Zadar)',
        `${undergroundGarageAreaM2} m² garaže + rampa + potporni zidovi`,
        undergroundGarageAreaM2,
        'm²',
        780,
        garageConcM3 * 2.5,
      );
    }

    const totalFlights = mu.staircaseCores * config.floors;
    add(
      '3.05',
      3,
      `AB stubišne jezgre — ${mu.staircaseCores} jezgr${mu.staircaseCores === 1 ? 'a' : 'e'} (krakovi, kamene obloge, inox ograde)`,
      'AB C30/37 + Brački/Benkovački kamen',
      `${totalFlights} etažnih krakova + podesti`,
      totalFlights,
      'et.',
      3900,
      totalFlights * 4.2,
    );

    if (mu.hasElevator) {
      const stops = config.floors + (mu.hasUndergroundGarage || config.hasBasement ? 1 : 0);
      const liftPrice = Math.round(28500 + stops * 4200);
      add(
        '4.03',
        4,
        `Osobno dizalo (lift) 630 kg / 8 osoba — ${stops} stanica + AB okno i nadgradnja`,
        'Kone MonoSpace / Schindler 3000',
        `Bez strojarnice (MRL), ${stops} stanica, atest`,
        1,
        'kpl',
        liftPrice,
        3.2,
      );
    }

    add(
      '8.11',
      8,
      `Zajednička oprema višestambene zgrade (${totalMultiUnits} stanova)`,
      'Protuprovalna/T30 vrata, video-portafoni, hidranti',
      'Ulazna vrata stanova, sandučići, hidrantska mreža, LED stubište',
      totalMultiUnits,
      'stan',
      1950,
      totalMultiUnits * 0.14,
    );
  }

  const interiorDoorCount = mu
    ? Math.max(totalMultiUnits * 3, Math.round(netAreaM2 / 22))
    : Math.max(4, Math.round(netAreaM2 / 22));
  add('8.04', 8, `Sobna vrata s dovratnikom, okovom i ugradnjom (${interiorDoorCount} kom)`, 'Furnir / MDF lakirano (srednja-viša klasa)', 'Komplet s montažom', interiorDoorCount, 'kom', 480, interiorDoorCount * 0.04);

  const bathroomCount = mu
    ? Math.max(totalMultiUnits, Math.round(totalMultiUnits * 1.25))
    : Math.max(1, Math.round(netAreaM2 / 70));
  add('8.05', 8, `Oprema kupaonica i sanitarije (${bathroomCount} kupaonice)`, 'Geberit + Grohe / Hansgrohe + Walk-in tuš', 'Ugradbeni vodokotlići, sanitarije, slavine', bathroomCount, 'kpl', 3400, bathroomCount * 0.25);

  add('8.06', 8, 'Elektroinstalacije, vodovod i odvodnja (grubi + fini razvod)', 'Schneider / Geberit / Rehau (Zadar)', 'Razvodni ormar, utičnice, rasvjeta, cijevi', netAreaM2, 'm²', 115, 0.8);
  add('8.07', 8, `Strojarski sustav grijanja/hlađenja — ${hvac.name}`, hvac.brand, `SCOP=${hvac.scop}, OIE=${hvac.renewableSharePct}%`, 1, 'kpl', Math.round(hvac.baseCostEur + netAreaM2 * hvac.costPerM2Eur), 0.6);

  if (config.interiorDesign?.includeTurnkeyFurnitureInBom) {
    const intBom = calculateInteriorTurnkeyBom(config);
    const styleName = INTERIOR_STYLES[intBom.interior.style].nameHr;
    const tierName = FURNITURE_TIER_META[intBom.interior.furnitureTier].labelHr;
    const kitchenLabel = KITCHEN_LAYOUT_META[intBom.interior.kitchenLayout].labelHr;

    add(
      '8.12',
      8,
      `Interijer — ${kitchenLabel} s aparatima i SPA kupaonice (${styleName})`,
      tierName,
      `${intBom.rooms.length} prostorija · po mjeri`,
      1,
      'kpl',
      intBom.kitchenAndBathNetEur,
      1.1,
    );
    add(
      '8.13',
      8,
      `Interijer — Namještaj po sobama, garniture, kreveti i ormari (${styleName})`,
      tierName,
      `${intBom.totalAreaM2} m² unutarnje površine`,
      1,
      'kpl',
      intBom.furnitureAndJoineryNetEur,
      1.4,
    );
    add(
      '8.14',
      8,
      `Interijer — Dizajnerska rasvjeta i dekorativni završeci po sobama`,
      'Arhitektonski LED + podovi',
      `${intBom.totalAreaM2} m² · sobna rasvjeta i akcenti`,
      1,
      'kpl',
      Math.round(intBom.finishesAndLightingNetEur * 0.45),
      0.35,
    );
    if (intBom.staircaseFlights > 0 && intBom.staircaseNetEur > 0) {
      add(
        '8.15',
        8,
        `Unutarnje dizajnersko stubište — ${intBom.staircaseLabelHr}`,
        styleName,
        `${intBom.staircaseFlights}× krak između etaža`,
        intBom.staircaseFlights,
        'krak',
        Math.round(intBom.staircaseNetEur / intBom.staircaseFlights),
        0.9 * intBom.staircaseFlights,
      );
    }
  }

  // Dalmatian Karst Water & Drainage Module (Rainwater Cistern, SBR Bio-Purifier, Soakaway Pit, Oil Separator)
  if (config.dalmatianWater?.enabled) {
    const dw = evaluateDalmatianWater(config);
    if (dw.excavationCostEur > 0) {
      add(
        '1.07',
        1,
        `Iskop jama i rovova za odvodnju i cisternu (${dw.config.karstRockExcavation ? 'zadarski krš — pikamer' : 'zemljani iskop'})`,
        'Bager s hidrauličkim čekićem + odvoz kamena',
        `${dw.excavationVolumeM3} m³ (cisterna / bio-pročistač / upojna jama / rovovi)`,
        dw.excavationVolumeM3,
        'm³',
        dw.excavationRateEurM3,
        dw.excavationVolumeM3 * 2.1,
      );
    }
    if (dw.config.rainwaterCisternEnabled && dw.cisternCostEur > 0) {
      add(
        '2.04',
        2,
        `Podzemna cisterna za kišnicu ${dw.config.cisternVolumeM3} m³ + hidrofor i filter lišća`,
        'AB vodonepropusna / PEHD + Grundfos pumpa (Zadar)',
        `Sliv ${dw.annualRainYieldM3} m³/god. · ${dw.summerIrrigationDays} dana navodnjavanja`,
        1,
        'kpl',
        dw.cisternCostEur,
        dw.config.cisternVolumeM3 * 0.45,
      );
    }
    const drainageEquipEur =
      dw.wastewaterCostEur + dw.soakawayCostEur + dw.oilSeparatorCostEur + dw.pipingCostEur;
    if (drainageEquipEur > 0) {
      const wwLabel = WASTEWATER_META[dw.config.wastewaterSystem].shortHr;
      const parts = [
        dw.config.wastewaterSystem === 'bio_purifier'
          ? `${wwLabel} (${dw.config.bioPurifierCapacityEs} ES)`
          : wwLabel,
        ...(dw.config.soakawayPitEnabled ? ['Upojna jama u kršu'] : []),
        ...(dw.config.oilSeparatorEnabled ? ['Separator ulja HRN EN 858'] : []),
      ];
      add(
        '8.16',
        8,
        `Odvodnja i pročišćavanje — ${parts.join(' + ')}`,
        'SBR / PEHD / KG DN160 + atest vodonepropusnosti',
        `Vršni pljusak ${dw.peakStormLitersPerMin} L/min · komplet s ugradnjom`,
        1,
        'kpl',
        drainageEquipEur,
        1.2,
      );
    }
  }

  // --- PHASE 0: ZADAR PERMITS, MUNICIPAL & WATER CONTRIBUTIONS, HEP & VODOVOD ZADAR ---
  const buildingVolumeM3 = Math.round(
    footprintM2 * structural.buildingHeightM * 0.92 +
      (config.hasBasement && !undergroundGarageAreaM2 ? footprintM2 * 2.65 : 0) +
      undergroundGarageAreaM2 * 2.85 +
      garageAreaM2 * 3.0 +
      lWingAreaM2 * 3.1,
  );

  // Pre-calculate construction subtotal (Phases 1..8) for supervision fee & stage breakdown
  const constructionItems = items.filter((it) => it.phase >= 1);
  const subtotalMaterialAndWorkEur = constructionItems.reduce((s, it) => s + it.totalEur, 0);

  if (includePermits) {
    const projectFee = Math.max(5500, Math.round(grossAreaM2 * 40));
    add(
      '0.01',
      0,
      'Glavni projekt (arhitektura, statika, fizika, strojarstvo, elektro) + geodetski elaborat',
      'Ovlašteni ured — Zadarska žup.',
      `${grossAreaM2} m² BGP`,
      1,
      'kpl',
      projectFee,
      0,
      false,
    );
    add(
      '0.02',
      0,
      `Komunalni doprinos — ${zadarZone.name}`,
      'Grad Zadar / Općina (bez PDV-a)',
      `${buildingVolumeM3} m³ volumena`,
      buildingVolumeM3,
      'm³',
      zadarZone.municipalFeeEurM3,
      0,
      true,
    );
    add(
      '0.03',
      0,
      'Vodni doprinos (Hrvatske vode — obalna zona)',
      'Hrvatske vode (bez PDV-a)',
      `${buildingVolumeM3} m³ volumena`,
      buildingVolumeM3,
      'm³',
      zadarZone.waterFeeEurM3,
      0,
      true,
    );
    const utilitiesPrice = mu
      ? Math.round(totalMultiUnits * 1450 + 2200 + totalMultiUnits * 480 + 1800)
      : 3100;
    add(
      '0.04',
      0,
      mu
        ? `Priključci HEP ODS Zadar (${totalMultiUnits} brojila + zajednička) + Vodovod Zadar`
        : 'Priključak električne energije (7.36 kW) + vodovodni priključak',
      'HEP ODS Zadar + Vodovod Zadar',
      mu
        ? `${totalMultiUnits} stanova × 7.36 kW + lift/garaža + vodovodni priključak`
        : 'HEP ~1.450 € + Vodovod ~1.650 € (bez PDV)',
      1,
      'kpl',
      utilitiesPrice,
      0,
      false,
    );
    const supervisionFee = Math.max(2200, Math.round(subtotalMaterialAndWorkEur * 0.018));
    add(
      '0.05',
      0,
      'Stručni nadzor građenja (zakonski obvezno, ~1.8%)',
      'Ovlašteni nadzorni inženjer',
      'Kroz sve faze gradnje',
      1,
      'kpl',
      supervisionFee,
      0,
      false,
    );
  }

  // Sort items nicely by phase 0..8 then code
  items.sort((a, b) => a.phase - b.phase || a.code.localeCompare(b.code));

  // Stage Subtotals (Standard Croatian / Zadar Contracting Tiers!)
  const sumPhases = (phases: number[]) =>
    items.filter((it) => phases.includes(it.phase)).reduce((s, it) => s + it.totalEur, 0);

  const rohBauExclVatEur = sumPhases([1, 2, 3, 4, 5]);
  const highRohBauExclVatEur =
    rohBauExclVatEur +
    sumPhases([6, 7]) +
    items
      .filter((it) => ['8.01', '8.02', '8.06'].includes(it.code))
      .reduce((s, it) => s + it.totalEur, 0);

  const constructionExclVat = sumPhases([1, 2, 3, 4, 5, 6, 7, 8]);
  const constructionVat25 = Math.round(constructionExclVat * 0.25);
  const turnkeyWithVatEur = constructionExclVat + constructionVat25;

  const permitsItems = items.filter((it) => it.phase === 0);
  const permitsTaxable = permitsItems
    .filter((it) => !it.vatExempt)
    .reduce((s, it) => s + it.totalEur, 0);
  const permitsExempt = permitsItems
    .filter((it) => it.vatExempt)
    .reduce((s, it) => s + it.totalEur, 0);
  const permitsVat25 = Math.round(permitsTaxable * 0.25);
  const permitsAndUtilitiesEur = permitsTaxable + permitsVat25 + permitsExempt;

  const vat25Eur = constructionVat25 + permitsVat25;
  const grandTotalEur = turnkeyWithVatEur + permitsAndUtilitiesEur;

  const safeGross = Math.max(1, grossAreaM2);
  const rohBauPerM2Eur = Math.round(rohBauExclVatEur / safeGross);
  const highRohBauPerM2Eur = Math.round(highRohBauExclVatEur / safeGross);
  const turnkeyPerM2GrossEur = Math.round(turnkeyWithVatEur / safeGross);
  const costPerM2GrossEur = Math.round(grandTotalEur / safeGross);

  const byPhase = PHASES.filter((p) => (includePermits ? p.id >= 0 : p.id >= 1)).map((p) => {
    const phaseSum = items.filter((it) => it.phase === p.id).reduce((s, it) => s + it.totalEur, 0);
    const totalBase = constructionExclVat + permitsTaxable + permitsExempt;
    return {
      phase: p.id,
      phaseName: p.id === 0 ? 'Dozvole & Doprinosi ZD' : p.shortTitle,
      totalEur: phaseSum,
      pct: totalBase > 0 ? Math.round((phaseSum / totalBase) * 100) : 0,
    };
  });

  return {
    items,
    byPhase,
    subtotalMaterialAndWorkEur: constructionExclVat,
    permitsAndUtilitiesEur,
    vat25Eur,
    turnkeyWithVatEur,
    turnkeyPerM2GrossEur,
    rohBauExclVatEur,
    rohBauPerM2Eur,
    highRohBauExclVatEur,
    highRohBauPerM2Eur,
    grandTotalEur,
    costPerM2GrossEur,
    buildingVolumeM3,
    grossAreaM2,
    netAreaM2,
    totalConcreteM3: Number(totalConcreteM3.toFixed(1)),
    totalRebarKg: Math.round(totalRebarKg),
    totalMasonryUnits,
    totalInsulationM2: Math.round(totalInsulationM2),
    totalGlazingM2,
  };
}

export function exportBomToCsv(bom: BomReport, projectName: string): void {
  const headers = ['Šifra', 'Faza', 'Opis stavke', 'Brend', 'Specifikacija', 'Količina', 'Jed.', 'Jed. cijena (EUR)', 'Ukupno (EUR)', 'Masa (t)'];
  const rows = bom.items.map((it) => [
    it.code,
    `"${it.phaseName}"`,
    `"${it.name.replace(/"/g, '""')}"`,
    `"${it.brand.replace(/"/g, '""')}"`,
    `"${it.spec.replace(/"/g, '""')}"`,
    it.quantity,
    it.unit,
    it.unitPriceEur,
    it.totalEur,
    it.massTons,
  ]);
  const constructionVatEur = bom.turnkeyWithVatEur - bom.subtotalMaterialAndWorkEur;
  rows.push(['', '', '"ROH-BAU (bez PDV-a)"', '', '', '', '', '', bom.rohBauExclVatEur, '']);
  rows.push(['', '', '"VISOKI ROH-BAU (bez PDV-a)"', '', '', '', '', '', bom.highRohBauExclVatEur, '']);
  rows.push(['', '', '"GRADNJA UKUPNO BEZ PDV-a (Faze 1–8)"', '', '', '', '', '', bom.subtotalMaterialAndWorkEur, '']);
  rows.push(['', '', '"PDV 25% na gradnju"', '', '', '', '', '', constructionVatEur, '']);
  rows.push(['', '', '"KLJUČ U RUKE — gradnja s PDV-om"', '', '', '', '', '', bom.turnkeyWithVatEur, '']);
  if (bom.permitsAndUtilitiesEur > 0) {
    rows.push(['', '', '"Dozvole, komunalni i vodni doprinos (Zadar) + priključci"', '', '', '', '', '', bom.permitsAndUtilitiesEur, '']);
  }
  rows.push(['', '', '"SVEUKUPNA INVESTICIJA (EUR)"', '', '', '', '', '', bom.grandTotalEur, '']);

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  triggerDownload(csvContent, `${slugify(projectName)}-troskovnik.csv`, 'text/csv;charset=utf-8;');
}

export function exportProjectToJson(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  bom: BomReport,
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    generator: 'STRUKTURA 3D — Eurokod / nZEB Simulator',
    config,
    summary: {
      structuralStatus: structural.overallStatus,
      totalBuildingMassTons: structural.totalBuildingMassTons,
      energyClass: physics.energyClass,
      nzebPass: physics.nzebPass,
      uWall: physics.uWall,
      uRoof: physics.uRoof,
      uWindow: physics.uWindow,
      facadeRwDb: physics.facadeRwDb,
      grandTotalEur: bom.grandTotalEur,
      costPerM2GrossEur: bom.costPerM2GrossEur,
    },
    bom: bom.items,
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    `${slugify(config.projectName)}-specifikacija.json`,
    'application/json;charset=utf-8;',
  );
}

export function exportEngineeringPdfReport(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  bom: BomReport,
  renderImageDataUrl?: string | null,
): void {
  const win = window.open('', '_blank', 'width=1024,height=800');
  if (!win) return;

  const allChecks = [...structural.checks, ...physics.checks];
  const checkRows = allChecks
    .map(
      (c) => `
      <tr>
        <td>${c.codeRef}</td>
        <td><strong>${c.title}</strong><br/><small style="color:#475569">${c.explanation}</small></td>
        <td>${c.actualValue}</td>
        <td>${c.limitValue}</td>
        <td style="font-weight:700;color:${c.status === 'pass' ? '#15803d' : c.status === 'warning' ? '#b45309' : '#b91c1c'}">
          ${c.status === 'pass' ? 'PROLAZI' : c.status === 'warning' ? 'UPOZORENJE' : 'NE PROLAZI'}
        </td>
      </tr>`,
    )
    .join('');

  const bomRows = bom.items
    .map(
      (it) => `
      <tr>
        <td>${it.code}</td>
        <td>${it.name}<br/><small style="color:#475569">${it.brand} • ${it.spec}</small></td>
        <td style="text-align:right">${it.quantity} ${it.unit}</td>
        <td style="text-align:right">${it.unitPriceEur.toLocaleString('hr-HR')} €</td>
        <td style="text-align:right;font-weight:600">${it.totalEur.toLocaleString('hr-HR')} €</td>
      </tr>`,
    )
    .join('');

  const escHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const safeProjectName = escHtml(config.projectName);
  const safeLocName = config.siteLocation ? escHtml(config.siteLocation.name) : '';
  const safeMuni = config.siteLocation ? escHtml(config.siteLocation.cadastralMunicipality) : '';
  const safeParcel = config.siteLocation ? escHtml(config.siteLocation.parcelNumber) : '';

  win.document.write(`<!doctype html>
  <html lang="hr">
  <head>
    <meta charset="utf-8" />
    <title>Inženjerski elaborat — ${safeProjectName}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #0f172a; margin: 32px; line-height: 1.45; }
      h1 { font-size: 22px; margin: 0 0 4px; }
      h2 { font-size: 15px; border-bottom: 2px solid #0f172a; padding-bottom: 4px; margin-top: 24px; text-transform: uppercase; letter-spacing: 0.04em; }
      .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
      .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
      .card label { font-size: 11px; color: #475569; display: block; text-transform: uppercase; }
      .card strong { font-size: 17px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
      th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; font-weight: 600; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <h1>STRUKTURA 3D — Tehnički elaborat i troškovnik</h1>
        <div style="color:#475569;font-size:13px">${safeProjectName} • Gabariti: ${config.widthM} × ${config.lengthM} m • ${config.floors} etaže${config.hasBasement ? ' + Suteren' : ''}${config.hasLWing ? ' • L-oblik' : ''}${config.hasGarage ? ' • Garaža' : ''}${config.hasPool ? ' • Bazen' : ''} • Nagib: ${config.terrainSlopeDeg}°</div>
        ${
          config.siteLocation
            ? `<div style="color:#0f172a;font-size:12px;margin-top:4px"><strong>Lokacija:</strong> ${safeLocName} (${safeMuni}, k.č. ${safeParcel}) • ${config.siteLocation.lat.toFixed(5)}°N, ${config.siteLocation.lng.toFixed(5)}°E • ${config.siteLocation.elevationM} m n.v. • Čestica ${config.siteLocation.parcelWidthM}×${config.siteLocation.parcelDepthM} m (${Math.round(config.siteLocation.parcelWidthM * config.siteLocation.parcelDepthM)} m²) • Zakret: ${config.siteLocation.buildingRotationDeg}°</div>`
            : ''
        }
      </div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600">Ispiši / Spremi PDF</button>
    </div>

    ${
      renderImageDataUrl
        ? `<div style="margin:18px 0 14px;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;background:#eae8e2">
             <img src="${renderImageDataUrl}" alt="3D Arhitektonski prikaz" style="width:100%;max-height:360px;object-fit:cover;display:block" />
             <div style="padding:6px 12px;font-size:11px;color:#475569;background:#f8fafc;border-top:1px solid #e2e8f0">
               Studio 3D prikaz objekta — ${safeProjectName} (generirano iz STRUKTURA 3D)
             </div>
           </div>`
        : ''
    }

    <div class="grid">
      <div class="card"><label>Statika & Seizmika</label><strong>${structural.overallStatus === 'pass' ? 'ZADOVOLJAVA' : structural.overallStatus === 'warning' ? 'UPOZORENJA' : 'KRITIČNI PAD'}</strong></div>
      <div class="card"><label>Energetski razred / nZEB</label><strong>${physics.energyClass} (${physics.nzebPass ? 'nZEB OK' : 'NE nZEB'})</strong></div>
      <div class="card"><label>Zvučna izolacija fasade</label><strong>${physics.facadeRwDb} dB</strong></div>
      <div class="card"><label>Ukupno s PDV-om (25%)</label><strong>${bom.grandTotalEur.toLocaleString('hr-HR')} € (${bom.costPerM2GrossEur} €/m²)</strong></div>
    </div>

    <h2>1. Fizika zgrade (HRN EN ISO 6946 & nZEB)</h2>
    <p style="font-size:12px">
      U_zid = <strong>${physics.uWall} W/m²K</strong> (limit ≤ ${physics.uWallLimit}) •
      U_krov = <strong>${physics.uRoof} W/m²K</strong> (limit ≤ ${physics.uRoofLimit}) •
      U_pod = <strong>${physics.uFloor} W/m²K</strong> (limit ≤ ${physics.uFloorLimit}) •
      U_prozor = <strong>${physics.uWindow} W/m²K</strong> (limit ≤ ${physics.uWindowLimit}) •
      Q''_H,nd = <strong>${physics.qHndKwhM2a} kWh/m²a</strong> •
      E_prim = <strong>${physics.ePrimKwhM2a} kWh/m²a</strong> •
      Kondenzacija: <strong>${physics.condensationNote}</strong>
    </p>

    <h2>2. Provjere statike, seizmike i propisa</h2>
    <table>
      <thead><tr><th>Norma</th><th>Provjera</th><th>Stvarno</th><th>Granica</th><th>Status</th></tr></thead>
      <tbody>${checkRows}</tbody>
    </table>

    <h2>3. Specifikacija materijala i troškovnik — Zadar i Zadarska županija (2025./2026.)</h2>
    <p style="font-size:12px">
      Bruto (BGP): <strong>${bom.grossAreaM2} m²</strong> (${bom.buildingVolumeM3} m³) •
      Roh-bau: <strong>${bom.rohBauExclVatEur.toLocaleString('hr-HR')} € (${bom.rohBauPerM2Eur} €/m² bez PDV)</strong> •
      Visoki roh-bau: <strong>${bom.highRohBauExclVatEur.toLocaleString('hr-HR')} € (${bom.highRohBauPerM2Eur} €/m²)</strong> •
      Ključ u ruke (s PDV): <strong>${bom.turnkeyWithVatEur.toLocaleString('hr-HR')} € (${bom.turnkeyPerM2GrossEur} €/m²)</strong>
    </p>
    <p style="font-size:12px">
      Beton: <strong>${bom.totalConcreteM3} m³</strong> •
      Armatura B500B: <strong>${bom.totalRebarKg.toLocaleString('hr-HR')} kg</strong> •
      Zidni blokovi: <strong>${bom.totalMasonryUnits.toLocaleString('hr-HR')} kom</strong> •
      Izolacija: <strong>${bom.totalInsulationM2} m²</strong> •
      Stolarija: <strong>${bom.totalGlazingM2} m²</strong>
    </p>
    <table>
      <thead><tr><th>Šifra</th><th>Stavka i brend</th><th style="text-align:right">Količina</th><th style="text-align:right">Jed. cijena</th><th style="text-align:right">Ukupno</th></tr></thead>
      <tbody>
        ${bomRows}
        <tr><td colspan="4" style="text-align:right">Gradnja bez PDV-a (Faze 1–8)</td><td style="text-align:right">${bom.subtotalMaterialAndWorkEur.toLocaleString('hr-HR')} €</td></tr>
        <tr><td colspan="4" style="text-align:right">PDV 25% na gradnju</td><td style="text-align:right">${(bom.turnkeyWithVatEur - bom.subtotalMaterialAndWorkEur).toLocaleString('hr-HR')} €</td></tr>
        <tr><td colspan="4" style="text-align:right"><strong>KLJUČ U RUKE — gradnja s PDV-om (${bom.turnkeyPerM2GrossEur} €/m²)</strong></td><td style="text-align:right"><strong>${bom.turnkeyWithVatEur.toLocaleString('hr-HR')} €</strong></td></tr>
        ${
          bom.permitsAndUtilitiesEur > 0
            ? `<tr><td colspan="4" style="text-align:right">Dozvole, doprinosi Zadar (oslobođeno PDV-a) i priključci (s PDV)</td><td style="text-align:right">${bom.permitsAndUtilitiesEur.toLocaleString('hr-HR')} €</td></tr>`
            : ''
        }
        <tr><td colspan="4" style="text-align:right;font-size:14px"><strong>SVEUKUPNA INVESTICIJA (${bom.costPerM2GrossEur} €/m²)</strong></td><td style="text-align:right;font-size:14px"><strong>${bom.grandTotalEur.toLocaleString('hr-HR')} €</strong></td></tr>
      </tbody>
    </table>
  </body>
  </html>`);
  win.document.close();
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'projekt';
}

function triggerDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
