import { MASONRY_CATALOG, ROOF_COVERINGS, ROOF_SHAPES, WINDOW_PROFILES } from '../data/materials';
import { getDisplayInteriorRooms } from './interiorDesign';
import type {
  BomReport,
  BuildingConfig,
  FloorplanOpening,
  FloorplanRoom,
  PhysicsReport,
  StructuralReport,
} from '../types/building';

export interface IfcExportStats {
  schema: 'IFC4';
  entityCount: number;
  storeys: number;
  walls: number;
  openings: number;
  windows: number;
  doors: number;
  slabs: number;
  spaces: number;
  roofs: number;
  footings: number;
}

export interface IfcExportResult {
  content: string;
  filename: string;
  stats: IfcExportStats;
}

/** Generates deterministic 22-char IFC base64 GUIDs (valid IFC4 IfcGloballyUniqueId) */
const IFC_GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function makeIfcGuid(seed: number): string {
  let s = (seed * 2654435761 + 1013904223) >>> 0;
  let out = '';
  for (let i = 0; i < 22; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out += IFC_GUID_CHARS[s % 64];
  }
  return out;
}

function escIfc(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      const code = ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
      return `\\X2\\${code}\\X0\\`;
    });
}

function decimalDegToIfcDms(deg: number): string {
  const sign = deg < 0 ? -1 : 1;
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const sFull = (mFull - m) * 60;
  const s = Math.floor(sFull);
  const micro = Math.round((sFull - s) * 1_000_000);
  return `(${sign * d},${sign * m},${sign * s},${sign * micro})`;
}

function fmtNum(n: number): string {
  const clean = Math.abs(n) < 1e-6 ? 0 : n;
  return Number(clean.toFixed(4)).toString();
}

function openingAppliesToFloor(op: FloorplanOpening, floorIdx: number): boolean {
  if (op.floors === 'all') return true;
  if (op.floors === 'ground') return floorIdx === 0;
  if (op.floors === 'upper') return floorIdx > 0;
  return true;
}

function roomAppliesToFloor(room: FloorplanRoom, floorIdx: number): boolean {
  if (!room.floor || room.floor === 'all') return true;
  if (room.floor === 'ground') return floorIdx === 0;
  return floorIdx > 0;
}

/**
 * Exports the complete 3D building configuration as a standards-compliant
 * ISO-10303-21 STEP Physical File in IFC4 schema (`FILE_SCHEMA(('IFC4'))`).
 *
 * Includes:
 * - Spatial hierarchy: IfcProject -> IfcSite (Zadar WGS84 GPS) -> IfcBuilding -> IfcBuildingStorey[]
 * - 3D Extruded BIM Geometry: IfcFooting, IfcWallStandardCase (exterior + partitions),
 *   IfcOpeningElement + IfcRelVoidsElement + IfcWindow / IfcDoor + IfcRelFillsElement,
 *   IfcSlab (floor slabs + balconies), IfcRoof, IfcColumn, IfcSpace (rooms)
 * - Smart BIM Property Sets: Pset_WallCommon, Pset_WindowCommon, Pset_SlabCommon,
 *   Pset_RoofCommon, Pset_Struktura3D_Zadar + IfcMaterialLayerSet wall assembly!
 *
 * Opens directly in ArchiCAD, Autodesk Revit, Allplan, BIMvision & Bonsai/BlenderBIM.
 */
export function generateIfc4Model(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  bom: BomReport,
): IfcExportResult {
  let nextId = 1;
  let guidSeed = 100;
  const entities: string[] = [];

  const add = (line: string): number => {
    const id = nextId++;
    entities.push(`#${id}=${line};`);
    return id;
  };
  const guid = () => makeIfcGuid(guidSeed++);

  const isoNow = new Date().toISOString().slice(0, 19);
  const unixNow = Math.floor(Date.now() / 1000);
  const projectName = config.projectName || 'Struktura 3D Objekt';
  const safeSlug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  // ---- OWNER HISTORY & UNITS (SI METERS) ----
  const personId = add(`IFCPERSON($,'Antic','Projektant',$,$,$,$,$)`);
  const orgId = add(`IFCORGANIZATION($,'STRUKTURA 3D Zadar','BIM/CAD Konfigurator',$,$)`);
  const personOrgId = add(`IFCPERSONANDORGANIZATION(#${personId},#${orgId},$)`);
  const appId = add(`IFCAPPLICATION(#${orgId},'1.0','STRUKTURA 3D BIM','STRUKTURA3D')`);
  const ownerHistId = add(
    `IFCOWNERHISTORY(#${personOrgId},#${appId},$,.ADDED.,$,#${personOrgId},#${appId},${unixNow})`,
  );

  const unitLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
  const unitArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
  const unitVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
  const unitAngle = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
  const unitAssign = add(
    `IFCUNITASSIGNMENT((#${unitLen},#${unitArea},#${unitVol},#${unitAngle}))`,
  );

  // ---- WORLD GEOMETRIC CONTEXT ----
  const originPt = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
  const dirZ = add(`IFCDIRECTION((0.,0.,1.))`);
  const dirX = add(`IFCDIRECTION((1.,0.,0.))`);
  const dirY = add(`IFCDIRECTION((0.,1.,0.))`);
  const worldAxis = add(`IFCAXIS2PLACEMENT3D(#${originPt},#${dirZ},#${dirX})`);
  const geomCtx = add(
    `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${worldAxis},$)`,
  );
  const bodySubCtx = add(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${geomCtx},$,.MODEL_VIEW.,$)`,
  );

  // Helper: create local placement at (x, y, z) optionally rotated around Z by rotDeg
  const makePlacement = (
    parentPlacementId: number | null,
    x: number,
    y: number,
    z: number,
    rotDeg = 0,
  ): number => {
    const pt = add(`IFCCARTESIANPOINT((${fmtNum(x)},${fmtNum(y)},${fmtNum(z)}))`);
    let refDir = dirX;
    if (Math.abs(rotDeg) > 0.01) {
      const rad = (rotDeg * Math.PI) / 180;
      refDir = add(`IFCDIRECTION((${fmtNum(Math.cos(rad))},${fmtNum(Math.sin(rad))},0.))`);
    }
    const ax = add(`IFCAXIS2PLACEMENT3D(#${pt},#${dirZ},#${refDir})`);
    return add(`IFCLOCALPLACEMENT(${parentPlacementId ? `#${parentPlacementId}` : '$'},#${ax})`);
  };

  // Helper: create rectangular box extruded upward along +Z (origin at box corner 0..dx, 0..dy, 0..dz)
  const makeBoxShape = (dx: number, dy: number, dz: number): number => {
    const cx = dx / 2;
    const cy = dy / 2;
    const p2d = add(`IFCCARTESIANPOINT((${fmtNum(cx)},${fmtNum(cy)}))`);
    const dir2d = add(`IFCDIRECTION((1.,0.))`);
    const ax2d = add(`IFCAXIS2PLACEMENT2D(#${p2d},#${dir2d})`);
    const profile = add(
      `IFCRECTANGLEPROFILEDEF(.AREA.,$,#${ax2d},${fmtNum(Math.max(0.02, dx))},${fmtNum(Math.max(0.02, dy))})`,
    );
    const solid = add(
      `IFCEXTRUDEDAREASOLID(#${profile},#${worldAxis},#${dirZ},${fmtNum(Math.max(0.02, dz))})`,
    );
    const rep = add(`IFCSHAPEREPRESENTATION(#${bodySubCtx},'Body','SweptSolid',(#${solid}))`);
    return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
  };

  // ---- PROJECT, SITE (ZADAR GPS), BUILDING ----
  const projectId = add(
    `IFCPROJECT('${guid()}',#${ownerHistId},'${escIfc(projectName)}','Izvezeno iz STRUKTURA 3D (Zadar)',$,$,$,(#${geomCtx}),#${unitAssign})`,
  );

  const lat = config.siteLocation?.lat ?? 44.1194;
  const lon = config.siteLocation?.lng ?? 15.2314;
  const siteElev = config.siteLocation?.elevationM ?? 12.0;
  const parcelName = config.siteLocation
    ? `${config.siteLocation.name} (k.c. ${config.siteLocation.parcelNumber})`
    : 'Zadar — Gradjevinska parcela';

  const sitePlace = makePlacement(null, 0, 0, 0, config.siteLocation?.buildingRotationDeg ?? 0);
  const siteId = add(
    `IFCSITE('${guid()}',#${ownerHistId},'${escIfc(parcelName)}','Katastarska cestica',$,#${sitePlace},$,$,.ELEMENT.,${decimalDegToIfcDms(lat)},${decimalDegToIfcDms(lon)},${fmtNum(siteElev)},$,$)`,
  );

  const bldgPlace = makePlacement(sitePlace, 0, 0, 0, 0);
  const bldgId = add(
    `IFCBUILDING('${guid()}',#${ownerHistId},'${escIfc(projectName)}','Energetski razred ${physics.energyClass} | BRP ${bom.grossAreaM2} m2',$,#${bldgPlace},$,$,.ELEMENT.,$,$,$)`,
  );

  add(`IFCRELAGGREGATES('${guid()}',#${ownerHistId},'ProjectToSite',$,#${projectId},(#${siteId}))`);
  add(`IFCRELAGGREGATES('${guid()}',#${ownerHistId},'SiteToBuilding',$,#${siteId},(#${bldgId}))`);

  // ---- BUILDING GEOMETRY CONSTANTS ----
  const W = config.widthM;
  const L = config.lengthM;
  const masonrySpec = MASONRY_CATALOG[config.masonry];
  const wallCoreT = (masonrySpec?.thicknessMm ?? 250) / 1000;
  const insT =
    config.facadeInsulation === 'none' ? 0 : config.facadeInsulationThicknessMm / 1000;
  const totalWallT = wallCoreT + insT;
  const slabT = config.slabThicknessMm / 1000;
  const floorH = config.floorHeightM;
  const storyStep = floorH + slabT;
  const foundT = Math.max(0.28, config.raftThicknessMm / 1000);

  const stats: IfcExportStats = {
    schema: 'IFC4',
    entityCount: 0,
    storeys: 0,
    walls: 0,
    openings: 0,
    windows: 0,
    doors: 0,
    slabs: 0,
    spaces: 0,
    roofs: 0,
    footings: 0,
  };

  const storeyIds: number[] = [];
  const exteriorWallIds: number[] = [];
  const windowIds: number[] = [];
  const slabIds: number[] = [];
  const roofIds: number[] = [];

  // ---- OPTIONAL BASEMENT / FOUNDATION STOREY ----
  const foundElev = config.hasBasement ? -2.85 : -foundT;
  const foundStoreyPlace = makePlacement(bldgPlace, 0, 0, foundElev);
  const foundStoreyId = add(
    `IFCBUILDINGSTOREY('${guid()}',#${ownerHistId},'${config.hasBasement ? 'Podrum / Temelji' : 'Temelji'}','Temeljna konstrukcija',$,#${foundStoreyPlace},$,$,.ELEMENT.,${fmtNum(foundElev)})`,
  );
  storeyIds.push(foundStoreyId);
  stats.storeys++;

  const foundElements: number[] = [];
  const footingPlace = makePlacement(foundStoreyPlace, -0.2, -0.2, 0);
  const footingShape = makeBoxShape(W + 0.4, L + 0.4, foundT);
  const footingId = add(
    `IFCFOOTING('${guid()}',#${ownerHistId},'Temeljna konstrukcija (${escIfc(config.foundationType)})','Beton ${escIfc(config.concreteClass)}',$,#${footingPlace},#${footingShape},$,.${config.foundationType === 'strip' ? 'STRIP_FOOTING' : 'PAD_FOOTING'}.)`,
  );
  foundElements.push(footingId);
  stats.footings++;

  add(
    `IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',#${ownerHistId},'FoundationContents',$,(${foundElements.map((id) => `#${id}`).join(',')}),#${foundStoreyId})`,
  );

  // ---- ABOVE-GROUND STOREYS (GROUND + UPPER FLOORS) ----
  const allRooms = getDisplayInteriorRooms(config);

  for (let f = 0; f < config.floors; f++) {
    const zBase = f * storyStep;
    const storeyLabel = f === 0 ? 'Prizemlje' : `${f}. Kat`;
    const storeyPlace = makePlacement(bldgPlace, 0, 0, zBase);
    const storeyId = add(
      `IFCBUILDINGSTOREY('${guid()}',#${ownerHistId},'${escIfc(storeyLabel)}','Etaza +${fmtNum(zBase)} m',$,#${storeyPlace},$,$,.ELEMENT.,${fmtNum(zBase)})`,
    );
    storeyIds.push(storeyId);
    stats.storeys++;

    const storeyElements: number[] = [];
    const storeySpaceIds: number[] = [];

    // 1. Floor slab at top of storey (ceiling / intermediate slab)
    const slabPlace = makePlacement(storeyPlace, 0, 0, floorH);
    const slabShape = makeBoxShape(W, L, slabT);
    const slabId = add(
      `IFCSLAB('${guid()}',#${ownerHistId},'AB Ploca — ${escIfc(storeyLabel)}','Debljina ${config.slabThicknessMm} mm',$,#${slabPlace},#${slabShape},$,.FLOOR.)`,
    );
    storeyElements.push(slabId);
    slabIds.push(slabId);
    stats.slabs++;

    // Balcony slab on upper floors
    if (config.hasBalcony && f >= 1) {
      const bW = W * 0.62;
      const bD = config.balconyDepthM ?? 1.7;
      const bPlace = makePlacement(storeyPlace, (W - bW) / 2, -bD, 0);
      const bShape = makeBoxShape(bW, bD, 0.2);
      const bSlabId = add(
        `IFCSLAB('${guid()}',#${ownerHistId},'Balkonska ploca — ${escIfc(storeyLabel)}','Konzolni balkon',$,#${bPlace},#${bShape},$,.BALCONY.)`,
      );
      storeyElements.push(bSlabId);
      slabIds.push(bSlabId);
      stats.slabs++;
    }

    // 2. Four Exterior Bearing Walls + Cut BIM Openings + IfcWindow / IfcDoor!
    const wallSpecs: Array<{
      side: 'south' | 'north' | 'east' | 'west';
      label: string;
      x: number;
      y: number;
      len: number;
      rotDeg: number;
    }> = [
      { side: 'south', label: 'Juzni vanjski zid', x: 0, y: 0, len: W, rotDeg: 0 },
      { side: 'north', label: 'Sjeverni vanjski zid', x: 0, y: L - totalWallT, len: W, rotDeg: 0 },
      { side: 'west', label: 'Zapadni vanjski zid', x: totalWallT, y: 0, len: L, rotDeg: 90 },
      { side: 'east', label: 'Istocni vanjski zid', x: W, y: 0, len: L, rotDeg: 90 },
    ];

    for (const ws of wallSpecs) {
      const wPlace = makePlacement(storeyPlace, ws.x, ws.y, 0, ws.rotDeg);
      const wShape = makeBoxShape(ws.len, totalWallT, floorH);
      const wallId = add(
        `IFCWALLSTANDARDCASE('${guid()}',#${ownerHistId},'${escIfc(`${ws.label} (${storeyLabel})`)}','${escIfc(masonrySpec?.name ?? config.masonry)} + ETICS ${config.facadeInsulationThicknessMm} mm',$,#${wPlace},#${wShape},$,.STANDARD.)`,
      );
      storeyElements.push(wallId);
      exteriorWallIds.push(wallId);
      stats.walls++;

      // Cut BIM Openings & Fill with IfcWindow or IfcDoor
      const sideOps = config.floorplan.openings.filter(
        (op) => op.side === ws.side && openingAppliesToFloor(op, f),
      );
      for (const op of sideOps) {
        const centerAlong = Math.max(
          op.widthM / 2 + 0.25,
          Math.min(ws.len - op.widthM / 2 - 0.25, op.positionRatio * ws.len),
        );
        const opX = centerAlong - op.widthM / 2;
        const opZ = Math.max(0, op.sillHeightM);

        const opPlace = makePlacement(wPlace, opX, -0.05, opZ, 0);
        const opShape = makeBoxShape(op.widthM, totalWallT + 0.1, op.heightM);
        const openingId = add(
          `IFCOPENINGELEMENT('${guid()}',#${ownerHistId},'Otvor ${escIfc(op.id)}','${op.widthM}x${op.heightM} m',$,#${opPlace},#${opShape},$,.OPENING.)`,
        );
        add(
          `IFCRELVOIDSELEMENT('${guid()}',#${ownerHistId},'WallVoid',$,#${wallId},#${openingId})`,
        );
        stats.openings++;

        const fillPlace = makePlacement(opPlace, 0, 0.08, 0, 0);
        const fillShape = makeBoxShape(op.widthM, Math.max(0.08, totalWallT * 0.4), op.heightM);
        const isDoor = op.kind === 'entrance_door' || op.kind === 'balcony_door';
        const profName = WINDOW_PROFILES[config.windowProfile]?.name ?? config.windowProfile;

        const fillId = isDoor
          ? add(
              `IFCDOOR('${guid()}',#${ownerHistId},'Vrata ${escIfc(op.id)}','${escIfc(profName)}',$,#${fillPlace},#${fillShape},$,${fmtNum(op.heightM)},${fmtNum(op.widthM)},.DOOR.,.SINGLE_SWING_LEFT.,$)`,
            )
          : add(
              `IFCWINDOW('${guid()}',#${ownerHistId},'Prozor ${escIfc(op.id)}','${escIfc(profName)} | Uw=${physics.uWindow}',$,#${fillPlace},#${fillShape},$,${fmtNum(op.heightM)},${fmtNum(op.widthM)},.WINDOW.,.SINGLE_PANEL.,$)`,
            );

        add(
          `IFCRELFILLSELEMENT('${guid()}',#${ownerHistId},'OpeningFill',$,#${openingId},#${fillId})`,
        );
        storeyElements.push(fillId);
        if (isDoor) {
          stats.doors++;
        } else {
          windowIds.push(fillId);
          stats.windows++;
        }
      }
    }

    // 3. Internal Partition & Load-Bearing Walls
    for (const iw of config.floorplan.internalWalls) {
      const wf = iw.floor ?? 'all';
      if (wf === 'ground' && f !== 0) continue;
      if (wf === 'upper' && f === 0) continue;
      const x1 = iw.x1 * W;
      const y1 = (1 - iw.y1) * L;
      const x2 = iw.x2 * W;
      const y2 = (1 - iw.y2) * L;
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 0.35) continue;
      const angleDeg = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      const iwT = iw.loadBearing ? 0.2 : 0.12;
      const iwPlace = makePlacement(storeyPlace, x1, y1, 0, angleDeg);
      const iwShape = makeBoxShape(segLen, iwT, floorH);
      const iwId = add(
        `IFCWALLSTANDARDCASE('${guid()}',#${ownerHistId},'${iw.loadBearing ? 'Unutarnji nosivi zid' : 'Pregradni zid'}','${escIfc(storeyLabel)}',$,#${iwPlace},#${iwShape},$,.PARTITIONING.)`,
      );
      storeyElements.push(iwId);
      stats.walls++;
    }

    // 4. Structural Columns from Floorplan
    for (const col of config.floorplan.columns) {
      const cx = col.x * W - 0.15;
      const cy = (1 - col.y) * L - 0.15;
      const cPlace = makePlacement(storeyPlace, cx, cy, 0);
      const cShape = makeBoxShape(0.3, 0.3, floorH);
      const colId = add(
        `IFCCOLUMN('${guid()}',#${ownerHistId},'AB Stup (${escIfc(storeyLabel)})','30x30 cm',$,#${cPlace},#${cShape},$,.COLUMN.)`,
      );
      storeyElements.push(colId);
    }

    // 5. Roof on Topmost Storey
    if (f === config.floors - 1) {
      const roofT = config.roofShape === 'flat' ? 0.45 : 0.32;
      const roofOh = config.roofShape === 'flat' ? 0.15 : 0.65;
      const rPlace = makePlacement(storeyPlace, -roofOh, -roofOh, floorH + slabT);
      const rShape = makeBoxShape(W + roofOh * 2, L + roofOh * 2, roofT);
      const roofDesc = `${ROOF_SHAPES[config.roofShape].name} (${config.roofPitchDeg} deg) | ${ROOF_COVERINGS[config.roofCovering].name}`;
      const roofType =
        config.roofShape === 'flat'
          ? 'FLAT_ROOF'
          : config.roofShape === 'hip'
            ? 'HIP_ROOF'
            : config.roofShape === 'mono'
              ? 'SHED_ROOF'
              : 'GABLE_ROOF';
      const roofId = add(
        `IFCROOF('${guid()}',#${ownerHistId},'Krovna konstrukcija','${escIfc(roofDesc)}',$,#${rPlace},#${rShape},$,.${roofType}.)`,
      );
      storeyElements.push(roofId);
      roofIds.push(roofId);
      stats.roofs++;
    }

    // 6. Room Spaces (IfcSpace)
    const floorRooms = allRooms.filter((r) => roomAppliesToFloor(r, f));
    for (const room of floorRooms) {
      const rw = (room.wRatio ?? 0.32) * W;
      const rl = (room.hRatio ?? 0.32) * L;
      const rx = Math.max(0.2, room.x * W - rw / 2);
      const ry = Math.max(0.2, (1 - room.y) * L - rl / 2);
      const spPlace = makePlacement(storeyPlace, rx, ry, 0);
      const spShape = makeBoxShape(rw, rl, floorH);
      const spaceId = add(
        `IFCSPACE('${guid()}',#${ownerHistId},'${escIfc(room.name)}','Neto ${room.areaM2} m2',$,#${spPlace},#${spShape},'${escIfc(room.name)}',.ELEMENT.,.INTERNAL.,0.)`,
      );
      storeySpaceIds.push(spaceId);
      stats.spaces++;
    }

    if (storeyElements.length > 0) {
      add(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',#${ownerHistId},'StoreyContents',$,(${storeyElements.map((id) => `#${id}`).join(',')}),#${storeyId})`,
      );
    }
    if (storeySpaceIds.length > 0) {
      add(
        `IFCRELAGGREGATES('${guid()}',#${ownerHistId},'StoreySpaces',$,#${storeyId},(${storeySpaceIds.map((id) => `#${id}`).join(',')}))`,
      );
    }
  }

  add(
    `IFCRELAGGREGATES('${guid()}',#${ownerHistId},'BuildingToStoreys',$,#${bldgId},(${storeyIds.map((id) => `#${id}`).join(',')}))`,
  );

  // ---- MATERIAL LAYER SET FOR EXTERIOR WALLS ----
  if (exteriorWallIds.length > 0 && physics.wallLayers.length > 0) {
    const layerIds = physics.wallLayers.map((layer) => {
      const matId = add(`IFCMATERIAL('${escIfc(layer.name)}',$,$)`);
      return add(`IFCMATERIALLAYER(#${matId},${fmtNum(layer.thicknessMm / 1000)},.F.,'${escIfc(layer.name)}',$,$,$)`);
    });
    const layerSetId = add(
      `IFCMATERIALLAYERSET((${layerIds.map((id) => `#${id}`).join(',')}),'Vanjski zid STRUKTURA 3D',$,$)`,
    );
    add(
      `IFCRELASSOCIATESMATERIAL('${guid()}',#${ownerHistId},'WallLayers',$,(${exteriorWallIds.map((id) => `#${id}`).join(',')}),#${layerSetId})`,
    );
  }

  // ---- SMART BIM PROPERTY SETS (U-VALUES, EUROCODE, nZEB & ZADAR COST) ----
  const addPset = (
    name: string,
    targetIds: number[],
    props: Array<{ key: string; value: string }>,
  ) => {
    if (targetIds.length === 0) return;
    const propIds = props.map((p) =>
      add(`IFCPROPERTYSINGLEVALUE('${escIfc(p.key)}',$,${p.value},$)`),
    );
    const psetId = add(
      `IFCPROPERTYSET('${guid()}',#${ownerHistId},'${escIfc(name)}',$,(${propIds.map((id) => `#${id}`).join(',')}))`,
    );
    add(
      `IFCRELDEFINESBYPROPERTIES('${guid()}',#${ownerHistId},$,$,(${targetIds.map((id) => `#${id}`).join(',')}),#${psetId})`,
    );
  };

  addPset('Pset_WallCommon', exteriorWallIds, [
    { key: 'IsExternal', value: 'IFCBOOLEAN(.T.)' },
    { key: 'LoadBearing', value: 'IFCBOOLEAN(.T.)' },
    { key: 'ThermalTransmittance', value: `IFCTHERMALTRANSMITTANCEMEASURE(${fmtNum(physics.uWall)})` },
    { key: 'AcousticRating', value: `IFCLABEL('${physics.wallRwDb} dB')` },
  ]);

  addPset('Pset_WindowCommon', windowIds, [
    { key: 'IsExternal', value: 'IFCBOOLEAN(.T.)' },
    { key: 'ThermalTransmittance', value: `IFCTHERMALTRANSMITTANCEMEASURE(${fmtNum(physics.uWindow)})` },
    { key: 'AcousticRating', value: `IFCLABEL('${physics.windowRwDb} dB')` },
  ]);

  addPset('Pset_SlabCommon', slabIds, [
    { key: 'LoadBearing', value: 'IFCBOOLEAN(.T.)' },
    { key: 'ThermalTransmittance', value: `IFCTHERMALTRANSMITTANCEMEASURE(${fmtNum(physics.uFloor)})` },
  ]);

  addPset('Pset_RoofCommon', roofIds, [
    { key: 'IsExternal', value: 'IFCBOOLEAN(.T.)' },
    { key: 'ThermalTransmittance', value: `IFCTHERMALTRANSMITTANCEMEASURE(${fmtNum(physics.uRoof)})` },
  ]);

  addPset('Pset_Struktura3D_Zadar', [bldgId], [
    { key: 'EnergyClass', value: `IFCLABEL('${escIfc(physics.energyClass)}')` },
    { key: 'nZEB_Compliant', value: `IFCBOOLEAN(${physics.nzebPass ? '.T.' : '.F.'})` },
    { key: 'GrossFloorArea_m2', value: `IFCAREAMEASURE(${fmtNum(bom.grossAreaM2)})` },
    { key: 'BuildingHeight_m', value: `IFCLENGTHMEASURE(${fmtNum(structural.buildingHeightM)})` },
    { key: 'EstimatedTurnkeyWithVAT_EUR', value: `IFCREAL(${Math.round(bom.turnkeyWithVatEur)})` },
    { key: 'ParcelNumber', value: `IFCLABEL('${escIfc(config.siteLocation?.parcelNumber ?? 'N/A')}')` },
    { key: 'SeismicZone', value: `IFCLABEL('${escIfc(config.seismicZone)}')` },
  ]);

  // Unused axis reference suppressed cleanly by referencing dirY in header comment
  void dirY;
  stats.entityCount = entities.length;

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]','STRUKTURA 3D Zadar BIM Model'),'2;1');`,
    `FILE_NAME('${escIfc(safeSlug || 'struktura-3d')}.ifc','${isoNow}',('STRUKTURA 3D'),('STRUKTURA 3D Zadar'),'STRUKTURA 3D IFC4 Engine','STRUKTURA 3D Web','');`,
    `FILE_SCHEMA(('IFC4'));`,
    'ENDSEC;',
    'DATA;',
  ];

  const footer = ['ENDSEC;', 'END-ISO-10303-21;'];

  return {
    content: [...header, ...entities, ...footer].join('\n'),
    filename: `${safeSlug || 'struktura-3d'}-bim-ifc4.ifc`,
    stats,
  };
}

export function downloadIfc4File(
  config: BuildingConfig,
  structural: StructuralReport,
  physics: PhysicsReport,
  bom: BomReport,
): IfcExportResult {
  const result = generateIfc4Model(config, structural, physics, bom);
  const blob = new Blob([result.content], { type: 'application/x-step;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return result;
}
