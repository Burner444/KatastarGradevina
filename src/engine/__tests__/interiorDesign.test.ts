import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom } from '../bom';
import {
  calculateInteriorTurnkeyBom,
  getDefaultInteriorConfig,
  getDisplayInteriorRooms,
  getEffectiveRoomStyle,
} from '../interiorDesign';
import { evaluateStructure } from '../structural';
import type { FloorplanRoom } from '../../types/building';

describe('Room-by-Room Interior Configurator & Turnkey Furniture BOM', () => {
  it('synthesizes clean rooms for default family house and computes realistic Zadar turnkey BOM', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const rooms = getDisplayInteriorRooms(cfg);
    expect(rooms.length).toBeGreaterThanOrEqual(4);

    const bom = calculateInteriorTurnkeyBom(cfg);
    expect(bom.totalAreaM2).toBeGreaterThan(50);
    expect(bom.totalNetEur).toBeGreaterThan(20000);
    expect(bom.vat25Eur).toBe(Math.round(bom.totalNetEur * 0.25));
    expect(bom.totalGrossEur).toBe(bom.totalNetEur + bom.vat25Eur);
    expect(bom.staircaseFlights).toBe(cfg.floors - 1);
    expect(bom.staircaseNetEur).toBeGreaterThan(0);
  });

  it('prices Luxury Stone & Walnut higher than Mediterranean Minimal and Island Kitchen higher than L-Kitchen', () => {
    const base = structuredClone(BUILDING_PRESETS.villa.config);

    const medL = calculateInteriorTurnkeyBom({
      ...base,
      interiorDesign: {
        ...getDefaultInteriorConfig(base),
        style: 'mediterranean_minimal',
        kitchenLayout: 'l_shape',
        staircaseStyle: 'concrete_stone',
        bathroomStyle: 'walkin_spa',
        furnitureTier: 'standard',
      },
    });

    const luxIsland = calculateInteriorTurnkeyBom({
      ...base,
      interiorDesign: {
        ...getDefaultInteriorConfig(base),
        style: 'luxury_stone_walnut',
        kitchenLayout: 'island',
        staircaseStyle: 'floating_oak_glass',
        bathroomStyle: 'freestanding_tub',
        furnitureTier: 'designer_italian',
      },
    });

    expect(luxIsland.kitchenAndBathNetEur).toBeGreaterThan(medL.kitchenAndBathNetEur);
    expect(luxIsland.staircaseNetEur).toBeGreaterThan(medL.staircaseNetEur);
    expect(luxIsland.totalGrossEur).toBeGreaterThan(medL.totalGrossEur * 1.5);
  });

  it('respects per-room interior style overrides over building default style', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const interior = {
      ...getDefaultInteriorConfig(cfg),
      style: 'mediterranean_minimal' as const,
    };
    const defaultRoom: FloorplanRoom = { id: 'r1', name: 'Dnevni', x: 0.3, y: 0.6, areaM2: 30 };
    const japandiRoom: FloorplanRoom = {
      id: 'r2',
      name: 'Spavaća',
      x: 0.7,
      y: 0.6,
      areaM2: 18,
      interiorStyle: 'japandi',
    };

    expect(getEffectiveRoomStyle(defaultRoom, interior)).toBe('mediterranean_minimal');
    expect(getEffectiveRoomStyle(japandiRoom, interior)).toBe('japandi');
  });

  it('includes turnkey interior & furniture items in main BOM when includeTurnkeyFurnitureInBom is enabled', () => {
    const cfgOff = structuredClone(BUILDING_PRESETS.house.config);
    const struct = evaluateStructure(cfgOff);
    const bomWithout = computeBom(cfgOff, struct);

    const cfgOn = {
      ...cfgOff,
      interiorDesign: {
        ...getDefaultInteriorConfig(cfgOff),
        includeTurnkeyFurnitureInBom: true,
      },
    };
    const bomWith = computeBom(cfgOn, struct);

    expect(bomWith.grandTotalEur).toBeGreaterThan(bomWithout.grandTotalEur + 25000);
    expect(bomWith.items.some((it) => it.code === '8.12')).toBe(true);
    expect(bomWith.items.some((it) => it.code === '8.13')).toBe(true);
    expect(bomWith.items.some((it) => it.code === '8.15')).toBe(true);
  });

  it('always provides both ground-floor and upper-floor rooms on 2-story house & villa presets (no empty 1st floor)', () => {
    for (const presetKey of ['house', 'villa', 'clt_house'] as const) {
      const cfg = structuredClone(BUILDING_PRESETS[presetKey].config);
      const rooms = getDisplayInteriorRooms(cfg);
      const groundRooms = rooms.filter((r) => r.floor === 'ground');
      const upperRooms = rooms.filter((r) => r.floor === 'upper');
      expect(groundRooms.length).toBeGreaterThanOrEqual(3);
      expect(upperRooms.length).toBeGreaterThanOrEqual(2);
    }
  });
});
