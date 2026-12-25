export type BuildingTypeId =
  | 'house'
  | 'villa'
  | 'apartment'
  | 'apartment_6f'
  | 'bungalow'
  | 'clt_house'
  | 'steel_hall';

export type ConstructionMode = 'guided_strict' | 'guided_free' | 'sandbox';

export type ViewMode =
  | 'realistic'
  | 'section'
  | 'xray_rebar'
  | 'thermal'
  | 'simulation';

export type SimulationType = 'none' | 'seismic' | 'snow' | 'wind';

export type SoilClassId = 'A' | 'B' | 'C' | 'D';
export type GroundwaterLevel = 'deep' | 'medium' | 'high';
export type SeismicZoneId = 'slavonia' | 'istria' | 'zagreb' | 'dalmatia';
export type ClimateZoneId = 'continental' | 'mountain' | 'coastal';
export type SlopeDirection = 'north_south' | 'east_west';

export interface SiteElevationGrid {
  /** Grid dimension N (e.g. 5 -> 5x5 points) */
  size: number;
  /** Half-span in meters from center (e.g. 24 -> covers 48m x 48m) */
  halfSpanM: number;
  /** Row-major elevation offsets (m) relative to center; row 0 = North, row N-1 = South; col 0 = West, col N-1 = East */
  offsetsM: number[];
  source: 'open-meteo-dem' | 'zadar-topography-model';
}

export interface NeighborBuildingFootprint {
  id: string;
  /** Polygon vertices in True World meters [worldEastM, worldSouthM] relative to site center */
  footprintWorldM: [number, number][];
  /** Estimated total height above neighbor ground level (m) */
  heightM: number;
  /** Approximate distance from site center (m) */
  distanceM: number;
  /** Compass bearing from site center to neighbor centroid (0=N..360) */
  bearingDeg: number;
  /** Roof hint from OSM tags */
  roofHint?: 'flat' | 'pitched';
  label?: string;
}

export type PpuZoneCode = 'S' | 'M1' | 'M2' | 'T1' | 'T2' | 'K' | 'Z' | 'P2' | 'S_SUMA';

export interface PpuZoningInfo {
  zoneCode: PpuZoneCode;
  zoneLabel: string;
  municipalityName: string;
  planTitle: string;
  wmsLayerName: string;
  /** True for S, M1, M2, T1, T2, K; false for Z, P2 (agricultural), S_SUMA (forest) */
  isBuildable: boolean;
  /** True if within 100m of Adriatic Sea coastline (Zaštićeni obalni pojas - ZOP) */
  isProtectedCoastalBeltZop: boolean;
  maxKig: number;
  maxKis: number;
  maxFloors: number;
  maxEaveHeightM: number;
  minGreenPct: number;
  minParcelAreaM2: number;
  minSetbackM: number;
  minRoadSetbackM: number;
  parkingPerUnit: number;
  detectionSource: 'ispu-wms+osm' | 'ispu-wms' | 'osm-landuse' | 'zadar-gis-model' | 'manual-override';
  confidenceNote: string;
  sampledRgb?: [number, number, number];
}

export interface DguExistingBuilding {
  id: string;
  /** Official DGU BUILDING_NATURE (e.g. "STAMBENA ZGRADA", "POMOĆNA ZGRADA", "RUŠEVINA") */
  buildingNature: string;
  /** Exact footprint area measured from official DGU BU.Building inside the parcel (m²) */
  footprintAreaM2: number;
  /** Polygon vertices in True World meters [worldEastM, worldSouthM] relative to site center */
  footprintWorldM: [number, number][];
  centroidLat: number;
  centroidLng: number;
}

export interface SiteLocationConfig {
  /** Display name (e.g. "Zadar — Diklo") */
  name: string;
  /** Cadastral municipality (katastarska općina, e.g. "k.o. Diklo") */
  cadastralMunicipality: string;
  /** Cadastral parcel number (k.č., e.g. "1248/3") */
  parcelNumber: string;
  lat: number;
  lng: number;
  /** Elevation above Adriatic Sea level at building center (m n.v.) */
  elevationM: number;
  /** Real measured terrain slope (deg, 0..30) */
  realSlopeDeg: number;
  /** Compass azimuth (0=N, 90=E, 180=S, 270=W) towards which terrain slopes DOWNHILL */
  slopeAspectDeg: number;
  /** Building rotation clockwise from True North (0° = +Z facade faces 180° South, 45° = +Z faces 225° SW) */
  buildingRotationDeg: number;
  /** Cadastral parcel dimensions (m) — used when rectangular or as bounding box of polygon */
  parcelWidthM: number;
  parcelDepthM: number;
  /** Optional irregular cadastral parcel polygon in True World meters [worldEastM, worldSouthM] relative to site center */
  parcelPolygonWorldM?: [number, number][];
  /** Required setback from neighbor boundaries (m, GUP Zadar standard 3.0 m) */
  setbackM: number;
  /** Required setback from street/road frontage edge (m, GUP Zadar standard 5.0 m) */
  roadSetbackM?: number;
  /** Index of the polygon edge facing the access street (default 0) */
  roadEdgeIndex?: number;
  /** Compass bearing to nearest Adriatic Sea coast (0=N..360) */
  seaBearingDeg: number;
  /** Distance to nearest Adriatic Sea coast (km) */
  distanceToSeaKm: number;
  /** Sea view likelihood from ground/upper floor */
  hasSeaView: boolean;
  /** Auto-detected Zadar County municipal zone */
  detectedZadarZone: ZadarZoneId;
  /** Real 3D terrain elevation grid */
  elevationGrid?: SiteElevationGrid;
  /** Real surrounding buildings fetched from OpenStreetMap Overpass API */
  neighborBuildings?: NeighborBuildingFootprint[];
  /** Source of neighbor context */
  neighborSource?: 'osm-overpass' | 'zadar-urban-fallback';
  /** Toggle visibility of 3D neighbor context models */
  showNeighborsIn3D?: boolean;
  /** 3D terrain surface texture mode when real site is active */
  terrainTextureMode?: 'orthophoto' | 'map' | 'grass';
  /** Orthophoto blend opacity (0.3..1.0) over architectural base */
  orthophotoOpacity?: number;
  /** Official PPU / GUP Zadar & Zadar County spatial planning zone & legal limits */
  ppuZoning?: PpuZoningInfo;
  /** Official DGU DKP existing buildings detected inside this cadastral parcel */
  existingDguBuildings?: DguExistingBuilding[];
  /** True once official DGU BU.Building check has been executed for this parcel */
  existingBuildingsChecked?: boolean;
}

export type FacadeSide = 'south' | 'north' | 'east' | 'west';

export type OpeningKind = 'window' | 'balcony_door' | 'sliding_wall' | 'entrance_door';

export interface FloorplanOpening {
  id: string;
  side: FacadeSide;
  /** Position along facade from left/start corner as fraction 0.08..0.92 */
  positionRatio: number;
  widthM: number;
  heightM: number;
  sillHeightM: number;
  kind: OpeningKind;
  /** Which floors have this opening: 'all' | 'ground' | 'upper' */
  floors: 'all' | 'ground' | 'upper';
  /** Interactive 3D sliding leaf opening ratio (0 = closed, 1 = fully slid open) for sliding_wall */
  slideOpenRatio?: number;
}

export interface InternalWall {
  id: string;
  /** Normalized coordinates (0..1) inside building footprint */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  loadBearing: boolean;
  label?: string;
  /** Which floors have this internal wall: 'all' | 'ground' | 'upper' */
  floor?: 'all' | 'ground' | 'upper';
  /** Include interior doorway cutout in 3D Dollhouse & Walkthrough */
  hasDoor?: boolean;
}

export interface StructuralColumn {
  id: string;
  /** Normalized coordinates (0..1) inside building footprint */
  x: number;
  y: number;
  sizeMm: number; // e.g., 300x300
}

export type RoomKind =
  | 'living'
  | 'kitchen'
  | 'dining'
  | 'bedroom'
  | 'bathroom'
  | 'office'
  | 'hallway'
  | 'storage';

export type RoomFloorFinishId = 'oak_parquet' | 'travertine' | 'microcement' | 'ceramic_tile';
export type ChimneyCladdingId = 'anthracite' | 'stone' | 'plaster';

export type InteriorStyleId = 'mediterranean_minimal' | 'japandi' | 'luxury_stone_walnut';
export type KitchenLayoutId = 'island' | 'l_shape';
export type StaircaseStyleId = 'floating_oak_glass' | 'concrete_stone';
export type BathroomStyleId = 'walkin_spa' | 'freestanding_tub';
export type InteriorLightingId = 'recessed_spot' | 'cove_linear' | 'designer_pendant';
export type FurnitureTierId = 'standard' | 'custom_carpentry' | 'designer_italian';

export interface InteriorDesignConfig {
  /** Global architectural interior design style (can be overridden per room!) */
  style: InteriorStyleId;
  /** Kitchen 3D geometry & carpentry layout: sculptural island vs. corner L-kitchen */
  kitchenLayout: KitchenLayoutId;
  /** Interior staircase 3D geometry: floating oak treads + glass vs. monolithic concrete + stone */
  staircaseStyle: StaircaseStyleId;
  /** Bathroom 3D layout: walk-in glass spa shower vs. freestanding sculptural bathtub */
  bathroomStyle: BathroomStyleId;
  /** Default interior architectural lighting fixture style */
  lightingType: InteriorLightingId;
  /** Furniture & custom carpentry pricing tier in Zadar market */
  furnitureTier: FurnitureTierId;
  /** Include interior turnkey finishes & bespoke furniture in main project BOM total */
  includeTurnkeyFurnitureInBom: boolean;
}

export interface NightLightingConfig {
  /** Color temperature in Kelvin: 2700K warm Mediterranean, 3000K neutral warm, 4000K modern cool white */
  kelvin: 2700 | 3000 | 4000;
  /** Exterior up/down facade sconces & cornice LED strips */
  facadeLed: boolean;
  /** Underwater turquoise/white pool LED floodlight */
  poolLed: boolean;
  /** Driveway garden bollards & entrance pier lanterns */
  gardenBollards: boolean;
}

export interface FloorplanRoom {
  id: string;
  name: string;
  /** Semantic room type driving live 3D Dollhouse furniture placement */
  kind?: RoomKind;
  /** Floor assignment ('all' | 'ground' | 'upper') */
  floor?: 'all' | 'ground' | 'upper';
  /** Normalized center coordinates (0..1) inside building footprint */
  x: number;
  y: number;
  /** Optional normalized room footprint size (0.12..0.85) for visual zone & auto m² */
  wRatio?: number;
  hRatio?: number;
  areaM2: number;
  /** Interactive 3D Dollhouse per-room floor finish material */
  floorFinish?: RoomFloorFinishId;
  /** Optional per-room interior style override (inherits building global interior style if omitted) */
  interiorStyle?: InteriorStyleId;
  /** Optional per-room architectural lighting fixture style override */
  lightingType?: InteriorLightingId;
}

export interface FloorplanLayout {
  openings: FloorplanOpening[];
  internalWalls: InternalWall[];
  columns: StructuralColumn[];
  rooms?: FloorplanRoom[];
}

export type FoundationTypeId = 'strip' | 'raft' | 'piles_raft';
export type ConcreteClassId = 'C20_25' | 'C25_30' | 'C30_37' | 'C35_45';
export type RebarMeshId = 'Q188' | 'Q257' | 'Q335' | 'Q503';
export type RebarBarConfigId = '4x12' | '6x12' | '6x14' | '8x16';

export type WaterproofingId = 'bitumen_1' | 'bitumen_2' | 'sika_fpo' | 'white_tank';
export type FoundationXpsId = 'xps_300' | 'xps_500' | 'xps_700';

export type MasonryId =
  | 'porotherm_25_s'
  | 'porotherm_30_s'
  | 'porotherm_25_profi'
  | 'porotherm_30_profi'
  | 'porotherm_38_izo'
  | 'porotherm_44_izo'
  | 'nexe_25'
  | 'nexe_30'
  | 'ytong_250'
  | 'ytong_300'
  | 'ytong_365'
  | 'ytong_400'
  | 'beton_blok_200'
  | 'beton_blok_250'
  | 'ab_zid_200'
  | 'ab_zid_250'
  | 'clt_120'
  | 'clt_160'
  | 'timber_frame_210'
  | 'steel_pir_120'
  | 'steel_pir_160'
  | 'porotherm_115_trap';

export type MortarId = 'cement_m5' | 'thermo_m5' | 'dryfix_thin';
export type TieColumnRebarId = 'none' | '4x12' | '4x14' | '4x16';
export type PartitionWallId = 'porotherm_115' | 'ytong_125' | 'knauf_w112';

export type SlabTypeId = 'rc_monolithic' | 'semi_prefab_porotherm' | 'clt_slab' | 'steel_composite';

export type BalconyRailingId = 'glass' | 'alu_slats' | 'solid_wall' | 'steel_bars';
export type SideAttachment = 'east' | 'west';
export type BalconySide = 'south' | 'east' | 'west';

export type RoofShapeId = 'gable' | 'hip' | 'mono' | 'flat';
export type RoofStructureId =
  | 'timber_c24_10x14'
  | 'timber_c24_12x18'
  | 'glulam_gl24_14x22'
  | 'steel_ipe_portal'
  | 'rc_sloped_180'
  | 'rc_flat_220';
export type RoofCoveringId =
  | 'tondach_kontinental'
  | 'tondach_mediteran'
  | 'bramac_tegalit'
  | 'lindab_standing_seam'
  | 'sika_flat_gravel'
  | 'bauder_green_roof';
export type RoofInsulationId = 'rockwool_roof' | 'knauf_glass_wool' | 'bachl_pir' | 'steico_wood_fiber';

export type WindowProfileId =
  | 'gealan_s8000'
  | 'rehau_synego'
  | 'rehau_geneo'
  | 'salamander_bluevo92'
  | 'feal_termo85'
  | 'schuco_aws75'
  | 'schuco_aws90'
  | 'lokve_wood78'
  | 'internorm_wood_alu';

export type GlazingId =
  | 'double_lowe'
  | 'triple_lowe_44'
  | 'triple_passive_48'
  | 'triple_acoustic_45db'
  | 'triple_solar_control';

export type WindowInstallId = 'pur_foam' | 'ral_tape';
export type ShadingId = 'none' | 'alu_shutters' | 'raffstore';
export type WindowColorId = 'white_9016' | 'anthracite_7016' | 'golden_oak' | 'dark_walnut' | 'anodized_alu';

export type FacadeInsulationId =
  | 'none'
  | 'eps_white_70'
  | 'eps_graphite_031'
  | 'rockwool_frontrock'
  | 'baumit_open_reflect'
  | 'ventilated_hpl';

export type FacadeRenderId = 'silicone_baumit' | 'silicate_rofix' | 'lotusan_sto' | 'acrylic_basic';

export type InteriorPlasterId = 'lime_cement_vc40' | 'gypsum_knauf_mp75';
export type FloorScreedId = 'eps_t_cement' | 'rockwool_steprock_cement' | 'rockwool_anhydrite';
export type HvacSystemId = 'heat_pump_daikin' | 'heat_pump_pv' | 'gas_condensing' | 'heat_pump_pv_hrv';

export interface MultiUnitConfig {
  enabled: boolean;
  /** Apartments per floor (1..6) */
  unitsPerFloor: number;
  /** Number of vertical staircase cores (1 or 2) */
  staircaseCores: 1 | 2;
  /** Passenger elevator (Kone/Schindler 630 kg, mandatory >= 4 floors in Croatia) */
  hasElevator: boolean;
  /** Subterranean RC underground garage with sloped access ramp */
  hasUndergroundGarage: boolean;
  /** Underground garage parking spaces (GPM) */
  garageSpaces: number;
  /** Outdoor surface parking spaces (VPM) */
  outdoorParkingSpaces: number;
  /** Rooftop penthouse terrace + glass balustrade */
  hasPenthouseTerrace: boolean;
  // --- Investor Feasibility Inputs (Zadar 2025/2026) ---
  /** Land acquisition cost (EUR) */
  landCostEur: number;
  /** Base selling price per saleable NKP m² (EUR/m² incl. VAT) */
  targetSalePriceEurM2: number;
  /** Underground garage parking space selling price (EUR/unit) */
  garageSpotPriceEur: number;
  /** Outdoor parking space selling price (EUR/unit) */
  outdoorSpotPriceEur: number;
  /** Brokerage, marketing & sales legal fees (% of revenue) */
  marketingFeePct: number;
  /** Bank financing interest & contingency (% of construction/dev cost) */
  financingAndContingencyPct: number;
}

export interface ComplexBuildingInstance {
  id: string;
  /** Display name (e.g. "Vila B", "Zgrada B") */
  name: string;
  /** Offset in meters relative to primary building (X = East/Right, Z = South/Front) */
  offsetX: number;
  offsetZ: number;
  /** Rotation clockwise in degrees relative to primary building (-180..180) */
  rotationDeg: number;
  widthM: number;
  lengthM: number;
  floors: number;
  hasPool?: boolean;
  facadeColorHex: string;
  unitsPerFloor?: number;
}

export interface SolarEvConfig {
  enabled: boolean;
  /** Installed PV power in kWp (e.g. 6.0 .. 18.0 kWp) */
  pvKwp: number;
  /** Battery storage capacity in kWh (0 = no battery, 5 / 10 / 15 / 20 kWh) */
  batteryKwh: number;
  /** Include 11 kW or 22 kW EV Wallbox charger */
  hasEvCharger: boolean;
  evChargerKw: 11 | 22;
  /** Annual electric vehicle mileage (km/year) for fuel savings calculation */
  evAnnualKm: number;
  /** Annual building electricity consumption (kWh/year) */
  annualConsumptionKwh: number;
  /** Apply Croatian FZOEU subsidy (50% up to 6,000 EUR) */
  includeFzoeuSubsidy: boolean;
}

export type MediterraneanFenceStyle = 'dry_stone' | 'dry_stone_alu' | 'modern_alu';

export interface MediterraneanGardenConfig {
  /** Turnkey Dalmatian / Zadar Mediterranean exterior landscaping */
  enabled: boolean;
  /** Perimeter wall style: full Benkovac dry-stone suhozid, suhozid + anthracite ALU slats, or modern ALU */
  fenceStyle: MediterraneanFenceStyle;
  /** Motorized anthracite sliding driveway gate + Benkovac stone intercom pillar + pedestrian wicket gate */
  hasSlidingGate: boolean;
  /** Visual open/closed position of the sliding driveway gate (true = 30% open welcoming angle) */
  gateOpen?: boolean;
  /** Ancient sculptural olive trees in stone planters + flowering lavender & rosemary borders */
  hasOlivesAndLavender: boolean;
  /** Outdoor brushed inox / solar rain shower on stone & teak pad beside pool */
  hasOutdoorShower: boolean;
  /** Resort sun loungers, teak side tables & dual architectural cantilever umbrellas */
  hasSunLoungers: boolean;
  /** Dalmatian stone summer kitchen / komin BBQ with granite counter, sink & bar stools */
  hasSummerKitchen: boolean;
}

export type DalmatianWastewaterId = 'public_sewer' | 'bio_purifier' | 'septic_tank';

export interface DalmatianWaterConfig {
  enabled: boolean;
  rainwaterCisternEnabled: boolean;
  /** Underground rainwater cistern volume in m³ (8..45 m³) */
  cisternVolumeM3: number;
  wastewaterSystem: DalmatianWastewaterId;
  /** Biological SBR purifier capacity in population equivalents (4, 6, 8, 12 ES) */
  bioPurifierCapacityEs: number;
  soakawayPitEnabled: boolean;
  oilSeparatorEnabled: boolean;
  /** True = pneumatic hammer excavation in Dalmatian karst limestone (115 €/m³ vs 32 €/m³ soil) */
  karstRockExcavation: boolean;
}

export interface BuildingConfig {
  projectName: string;
  buildingType: BuildingTypeId;

  // Phase 0: Site, Dimensions & Geotechnics
  widthM: number; // X axis (6..28m)
  lengthM: number; // Z axis (6..18m)
  floors: number; // above ground (1..6)
  floorHeightM: number; // clear height (2.6..5.5m)
  hasBasement: boolean;
  multiUnit?: MultiUnitConfig;
  /** Additional companion buildings on the same parcel (2–4 total buildings in an urban complex!) */
  complexBuildings?: ComplexBuildingInstance[];
  hasBalcony?: boolean;
  balconySide?: BalconySide;
  balconyDepthM?: number; // 1.4..2.4
  balconyRailing?: BalconyRailingId;
  hasGarage?: boolean;
  garageSide?: SideAttachment;
  garageWidthM?: number; // 3.5..6.5
  hasLWing?: boolean;
  lWingSide?: SideAttachment;
  lWingWidthM?: number; // 4.0..7.0
  lWingLengthM?: number; // 3.5..7.0
  hasPool?: boolean;
  poolLengthM?: number; // 6.0..11.0
  poolWidthM?: number; // 3.0..5.0
  hasPergola?: boolean;
  hasChimney?: boolean;
  chimneyCladding?: ChimneyCladdingId;
  /** Interactive Drag-in-3D placement offsets on the parcel (meters, 10 cm snap) */
  buildingOffsetX?: number;
  buildingOffsetZ?: number;
  /** Interactive 3D building rotation when no real siteLocation is set (degrees) */
  buildingRotationOffsetDeg?: number;
  /** Interactive Drag-in-3D pool offsets relative to default south terrace anchor (meters) */
  poolOffsetX?: number;
  poolOffsetZ?: number;
  /** Interactive Drag-in-3D garage offset along side wall (meters) */
  garageOffsetZ?: number;
  /** Interior plaster wall paint color visible in Dollhouse & First-Person walk-through */
  interiorWallColorHex?: string;
  /** Interactive architectural night lighting zone & Kelvin temperature controls */
  nightLighting?: NightLightingConfig;
  mediterraneanGarden?: MediterraneanGardenConfig;
  terrainSlopeDeg: number; // 0..30 deg
  slopeDirection: SlopeDirection;
  soilClass: SoilClassId;
  groundwaterLevel: GroundwaterLevel;
  seismicZone: SeismicZoneId;
  climateZone: ClimateZoneId;
  siteLocation?: SiteLocationConfig;
  floorplan: FloorplanLayout;

  // Phase 1: Foundations & Rebar
  foundationType: FoundationTypeId;
  concreteClass: ConcreteClassId;
  stripWidthMm: number; // 500..1000
  raftThicknessMm: number; // 250..500
  foundationDepthMm: number; // 800..1400
  foundationRebarMesh: RebarMeshId;
  foundationRebarBars: RebarBarConfigId;
  concreteCoverMm: number; // 30..60
  retainingWallThicknessMm: number; // 200..350

  // Phase 2: Waterproofing & Sub-slab Thermal
  waterproofing: WaterproofingId;
  foundationXpsGrade: FoundationXpsId;
  foundationXpsThicknessMm: number; // 0..200

  // Phase 3: Masonry, Tie-Columns & Partitions
  masonry: MasonryId;
  mortar: MortarId;
  tieColumnRebar: TieColumnRebarId;
  tieColumnSizeMm: number; // 200..300
  partitionWall: PartitionWallId;

  // Phase 4: Slabs
  slabType: SlabTypeId;
  slabThicknessMm: number; // 160..260
  slabConcreteClass: ConcreteClassId;
  slabRebarMesh: RebarMeshId;

  // Phase 5: Roof
  roofShape: RoofShapeId;
  roofPitchDeg: number; // 2..45
  roofStructure: RoofStructureId;
  roofCovering: RoofCoveringId;
  roofInsulation: RoofInsulationId;
  roofInsulationThicknessMm: number; // 100..320
  hasVaporBarrier: boolean;
  veluxCount: number; // 0..6

  // Phase 6: Windows, Doors & Glazing
  windowProfile: WindowProfileId;
  glazing: GlazingId;
  windowInstall: WindowInstallId;
  shading: ShadingId;
  /** Interactive 3D external shading drop ratio (0 = raised, 1 = fully lowered) */
  shadingDropRatio?: number;
  windowColor: WindowColorId;

  // Phase 7: Facade (ETICS / Ventilated)
  facadeInsulation: FacadeInsulationId;
  facadeInsulationThicknessMm: number; // 0..240
  facadeRender: FacadeRenderId;
  facadeColorHex: string;
  facadePlinthColorHex: string;
  /** Authentic Dalmatian Benkovac cut-stone accent cladding on villa L-wing / architectural feature piers */
  hasStoneFacadeAccent?: boolean;
  /** Optional specific facade sides clad in Benkovac stone (e.g. ['south', 'west']) */
  facadeStoneSides?: FacadeSide[];

  // Phase 8: Interior & HVAC
  interiorPlaster: InteriorPlasterId;
  floorScreed: FloorScreedId;
  hvacSystem: HvacSystemId;
  solarEv?: SolarEvConfig;
  /** Dalmatian karst drainage & water module (rainwater cistern, SBR bio-purifier, soakaway pit, parking oil separator) */
  dalmatianWater?: DalmatianWaterConfig;
  /** Room-by-room 3D Interior Configurator (styles, kitchen, bath, staircase, lighting & turnkey furniture BOM) */
  interiorDesign?: InteriorDesignConfig;
}

export type CheckSeverity = 'pass' | 'warning' | 'error';

export interface EngineeringCheck {
  id: string;
  phase: number; // 0..8
  codeRef: string; // e.g. 'HRN EN 1998-1 (EC8)'
  title: string;
  status: CheckSeverity;
  utilizationPct?: number; // 0..200%
  actualValue: string;
  limitValue: string;
  explanation: string;
  recommendation?: string;
}

export interface StructuralReport {
  checks: EngineeringCheck[];
  overallStatus: CheckSeverity;
  totalDeadLoadKn: number;
  totalLiveLoadKn: number;
  snowLoadKnM2: number;
  windPressureKnM2: number;
  totalBuildingMassTons: number;
  foundationContactStressKpa: number;
  soilAllowableStressKpa: number;
  seismicBaseShearKn: number;
  seismicShearCapacityKn: number;
  estimatedInterStoreyDriftPct: number;
  maxClearSpanM: number;
  excavationVolumeM3: number;
  needsRetainingWall: boolean;
  buildingHeightM: number;
}

export interface WallLayerSpec {
  name: string;
  thicknessMm: number;
  lambda: number;
  mu: number;
  rValue: number;
  sdValue: number;
  tempStartC: number;
  tempEndC: number;
  dewPointEndC: number;
  colorHex: string;
}

export type EnergyClass = 'A+' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export interface PhysicsReport {
  wallLayers: WallLayerSpec[];
  uWall: number;
  uWallLimit: number;
  uRoof: number;
  uRoofLimit: number;
  uFloor: number;
  uFloorLimit: number;
  uWindow: number;
  uWindowLimit: number;
  thermalBridgePsi: number;
  heatedAreaM2: number;
  envelopeAreaM2: number;
  glazingRatioPct: number;
  qHndKwhM2a: number;
  ePrimKwhM2a: number;
  energyClass: EnergyClass;
  nzebPass: boolean;
  facadeRwDb: number;
  wallRwDb: number;
  windowRwDb: number;
  impactSoundLnwDb: number;
  phaseShiftHours: number;
  condensationRisk: 'none' | 'moderate' | 'high';
  condensationNote: string;
  annualHeatingCostEur: number;
  checks: EngineeringCheck[];
}

export type ZadarZoneId = 'zadar_1' | 'zadar_2' | 'zadar_3' | 'zadar_county';

export interface BomItem {
  code: string;
  phase: number;
  phaseName: string;
  name: string;
  brand: string;
  spec: string;
  quantity: number;
  unit: string;
  unitPriceEur: number;
  defaultUnitPriceEur: number;
  isCustomPrice?: boolean;
  vatExempt?: boolean;
  totalEur: number;
  massTons: number;
}

export interface BomReport {
  items: BomItem[];
  byPhase: { phase: number; phaseName: string; totalEur: number; pct: number }[];
  subtotalMaterialAndWorkEur: number;
  permitsAndUtilitiesEur: number;
  vat25Eur: number;
  /** Complete construction Turnkey total incl. 25% VAT (F1–F8, without permits/land) */
  turnkeyWithVatEur: number;
  turnkeyPerM2GrossEur: number;
  /** Roh-bau (F1–F5) excl. VAT & per m2 */
  rohBauExclVatEur: number;
  rohBauPerM2Eur: number;
  /** Visoki roh-bau (F1–F7 + žbuka/estrih/instalacije) excl. VAT & per m2 */
  highRohBauExclVatEur: number;
  highRohBauPerM2Eur: number;
  /** Grand total incl. VAT + optional Zadar permits/contributions/utilities */
  grandTotalEur: number;
  costPerM2GrossEur: number;
  buildingVolumeM3: number;
  grossAreaM2: number;
  netAreaM2: number;
  totalConcreteM3: number;
  totalRebarKg: number;
  totalMasonryUnits: number;
  totalInsulationM2: number;
  totalGlazingM2: number;
}

export type PickablePartId =
  | 'foundation'
  | 'waterproofing'
  | 'wall'
  | 'slab'
  | 'roof'
  | 'window'
  | 'facade'
  | 'hvac'
  | 'railing'
  | 'pool'
  | 'pergola'
  | 'garage'
  | 'fence'
  | 'solar'
  | 'kitchen'
  | 'room'
  | 'staircase'
  | 'velux'
  | 'chimney';

export type SolarSeason = 'summer' | 'equinox' | 'winter';

export interface XrayLayerVisibility {
  rebar: boolean;
  heating: boolean;
  water: boolean;
  drainage: boolean;
  solar: boolean;
}

export interface InspectionSettings {
  viewMode: ViewMode;
  sectionYRatio: number; // 0..1 (horizontal cut height)
  sectionXRatio: number; // 0..1 (vertical cut slice)
  enableSectionY: boolean;
  enableSectionX: boolean;
  sunAzimuthDeg: number; // 0..360
  sunElevationDeg: number; // 15..75
  sunHour: number; // 6.0 .. 20.5 (decimal hour of day)
  sunSeason: SolarSeason;
  /** Architectural Night Render Mode (21:30 — warm facade LED, underwater turquoise pool LED, interior glow) */
  nightMode?: boolean;
  walkthroughActive: boolean;
  simulation: SimulationType;
  simulationIntensity: number; // 0.2..1.5
  showDimensions: boolean;
  showTerrain: boolean;
  showEnvironment: boolean;
  /** Toggle 3D interior furniture & staircase visibility (great for First-Person walkthrough!) */
  showFurniture?: boolean;
  /** Toggle sculptural 3D architectural scale people (1.75 m silhouettes for realistic space feel) */
  showScaleFigures?: boolean;
  /** Toggle real-time Ground Truth Ambient Occlusion (GTAO) post-processing pass (recommended on Ultra/M4) */
  enableGtao?: boolean;
  /** Individual X-Ray structural & MEP installation layer toggles */
  xrayLayers?: XrayLayerVisibility;
  /** Toggle 3D Sun-Hours Heatmap overlay on the pool & terrace tiles (July vs. December) */
  showSunHeatmap?: boolean;
}
