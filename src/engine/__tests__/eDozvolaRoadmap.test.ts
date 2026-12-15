import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import {
  buildEDozvolaRoadmap,
  isDateInZadarSummerBan,
} from '../eDozvolaRoadmap';

describe('eDozvola Roadmap (Lista dokumenata i rokova do građevinske dozvole — Zadar)', () => {
  it('generira sve obavezne faze od ZK izvatka i geodeta do prijave gradilišta s realnim rokovima u tjednima', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const rep = buildEDozvolaRoadmap(cfg, 'zadar_2', '2026-01-15');

    expect(rep.steps.length).toBeGreaterThanOrEqual(11);
    expect(rep.totalWeeksToPermit).toBeGreaterThanOrEqual(20);
    expect(rep.totalWeeksToExcavation).toBeGreaterThan(rep.totalWeeksToPermit);
    expect(rep.estimatedPreparationCostEur).toBeGreaterThan(15_000);
    expect(rep.steps.some((s) => s.id === 'geodetic_survey')).toBe(true);
    expect(rep.steps.some((s) => s.id === 'special_conditions_utilities')).toBe(true);
    expect(rep.steps.some((s) => s.id === 'main_project_arch')).toBe(true);
    expect(rep.steps.some((s) => s.id === 'construction_start_notice')).toBe(true);
  });

  it('automatski dodaje ZOP suglasnost (< 100 m od mora) i produljuje rok kad je parcela uz obalu', () => {
    const inland = structuredClone(BUILDING_PRESETS.villa.config);
    inland.siteLocation = undefined;

    const coastalZop = structuredClone(inland);
    coastalZop.siteLocation = {
      name: 'Diklo — Prvi red do mora',
      cadastralMunicipality: 'k.o. Diklo',
      parcelNumber: '120/2',
      lat: 44.144,
      lng: 15.203,
      elevationM: 4,
      realSlopeDeg: 3,
      slopeAspectDeg: 225,
      buildingRotationDeg: 0,
      parcelWidthM: 22,
      parcelDepthM: 26,
      setbackM: 3,
      seaBearingDeg: 230,
      distanceToSeaKm: 0.06, // 60 m od mora!
      hasSeaView: true,
      detectedZadarZone: 'zadar_1',
    };

    const rInland = buildEDozvolaRoadmap(inland, 'zadar_1', '2026-01-10');
    const rZop = buildEDozvolaRoadmap(coastalZop, 'zadar_1', '2026-01-10');

    expect(rInland.flags.isZopUnder100m).toBe(false);
    expect(rZop.flags.isZopUnder100m).toBe(true);
    expect(rZop.steps.some((s) => s.id === 'zop_coastal_consent')).toBe(true);
    expect(rZop.totalWeeksToPermit).toBeGreaterThan(rInland.totalWeeksToPermit);
  });

  it('automatski uključuje Geotehnički elaborat (podrum/krš), MUP zaštitu od požara (zgrada) i Projekt uklanjanja (DGU)', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    cfg.hasBasement = true;
    cfg.siteLocation = {
      name: 'Zadar — Stara kuća za rušenje',
      cadastralMunicipality: 'k.o. Zadar',
      parcelNumber: '4401/3',
      lat: 44.119,
      lng: 15.239,
      elevationM: 20,
      realSlopeDeg: 2,
      slopeAspectDeg: 180,
      buildingRotationDeg: 0,
      parcelWidthM: 24,
      parcelDepthM: 28,
      setbackM: 3,
      seaBearingDeg: 220,
      distanceToSeaKm: 1.2,
      hasSeaView: false,
      detectedZadarZone: 'zadar_2',
      existingDguBuildings: [
        {
          id: 'old_house',
          buildingNature: 'STAMBENA ZGRADA',
          footprintAreaM2: 88,
          footprintWorldM: [
            [-4, -4],
            [4, -4],
            [4, 4],
            [-4, 4],
          ],
          centroidLat: 44.119,
          centroidLng: 15.239,
        },
      ],
    };

    const rep = buildEDozvolaRoadmap(cfg, 'zadar_2', '2026-02-01');

    expect(rep.flags.needsGeotechReport).toBe(true);
    expect(rep.flags.isMultiUnitFireSafety).toBe(true);
    expect(rep.flags.hasExistingDguBuilding).toBe(true);
    expect(rep.steps.some((s) => s.id === 'geotech_report')).toBe(true);
    expect(rep.steps.some((s) => s.id === 'mup_fire_conditions')).toBe(true);
    expect(rep.steps.some((s) => s.id === 'demolition_project')).toBe(true);
  });

  it('točno detektira zadarsku ljetnu zabranu radova (15.06. – 15.09.) na datumu iskopa', () => {
    expect(isDateInZadarSummerBan('2026-06-14')).toBe(false);
    expect(isDateInZadarSummerBan('2026-06-15')).toBe(true);
    expect(isDateInZadarSummerBan('2026-08-05')).toBe(true);
    expect(isDateInZadarSummerBan('2026-09-15')).toBe(true);
    expect(isDateInZadarSummerBan('2026-09-16')).toBe(false);
  });

  it('prebacivanje javne kanalizacije na false automatski dodaje posebne uvjete za Bio-pročišćivač', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const repNoSewer = buildEDozvolaRoadmap(cfg, 'zadar_county', '2026-01-10', {
      hasPublicSewer: false,
    });
    const utilStep = repNoSewer.steps.find((s) => s.id === 'special_conditions_utilities')!;

    expect(repNoSewer.flags.needsBioPurifierConditions).toBe(true);
    expect(utilStep.description.toLowerCase()).toContain('bio-jam');
  });
});
