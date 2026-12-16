import { describe, expect, it } from 'vitest';
import type { DguImportedParcel } from '../dguCadastre';
import {
  DEFAULT_LAND_SCANNER_FILTERS,
  evaluateScannedParcel,
  filterAndRankParcels,
  generateProbeGrid,
  ZADAR_SCAN_HOT_ZONES,
} from '../landScanner';
import { buildPpuZoningInfo, resolveIspuMunicipality } from '../ppuZadar';

function makeMockDguParcel(overrides: Partial<DguImportedParcel> = {}): DguImportedParcel {
  return {
    parcelNumber: '1248/3',
    maticniBrojKo: '334634',
    cadastralMunicipality: 'k.o. Diklo',
    centroidLat: 44.1615,
    centroidLng: 15.1932,
    areaM2: 860,
    primaryEdgeIndex: 0,
    polygonLatLng: [
      [44.1613, 15.1930],
      [44.1613, 15.1934],
      [44.1617, 15.1934],
      [44.1617, 15.1930],
    ],
    existingBuildings: [],
    source: 'dgu-inspire-wms',
    ...overrides,
  };
}

describe('Zadar / HR Land Scanner (Lovac na najisplativije parcele)', () => {
  it('sadrži sve ključne zadarske Hot-Zone (Kožino, Diklo, Bibinje, Sukošan, Petrčane, Privlaka, Novi Bokanjac)', () => {
    expect(ZADAR_SCAN_HOT_ZONES.length).toBeGreaterThanOrEqual(7);
    const ids = ZADAR_SCAN_HOT_ZONES.map((z) => z.id);
    expect(ids).toContain('kozino_primorje');
    expect(ids).toContain('diklo_vile');
    expect(ids).toContain('bibinje_punta');
    expect(ids).toContain('sukosan_zlatna');
  });

  it('generateProbeGrid generira točan broj točaka strogo unutar označenih granica karte', () => {
    const bounds = ZADAR_SCAN_HOT_ZONES[0].bounds;
    const pts = generateProbeGrid(bounds, 4, 4);
    expect(pts.length).toBe(16);
    for (const [lat, lng] of pts) {
      expect(lat).toBeGreaterThanOrEqual(bounds.south - 0.001);
      expect(lat).toBeLessThanOrEqual(bounds.north + 0.001);
      expect(lng).toBeGreaterThanOrEqual(bounds.west - 0.001);
      expect(lng).toBeLessThanOrEqual(bounds.east + 0.001);
    }
  });

  it('evaluira neizgrađenu M1 česticu u Kožinu s realnim profitom, ROI-em i 3D konfiguracijom', () => {
    const parcel = makeMockDguParcel({ areaM2: 920 });
    const muni = resolveIspuMunicipality(parcel.centroidLat, parcel.centroidLng);
    const ppu = buildPpuZoningInfo('M1', muni, 0.35, 'ispu-wms', 'Test M1 zona');

    const evaluated = evaluateScannedParcel(
      parcel,
      { elevationM: 16, slopeDeg: 3.5, slopeAspectDeg: 225 },
      ppu,
      DEFAULT_LAND_SCANNER_FILTERS,
    );

    expect(evaluated.isVacant).toBe(true);
    expect(evaluated.matchesFilters).toBe(true);
    expect(evaluated.estimatedLandCostEur).toBeGreaterThan(100_000);
    expect(evaluated.estimatedGrossRevenueEur).toBeGreaterThan(evaluated.estimatedTotalInvestmentEur);
    expect(evaluated.estimatedNetProfitEur).toBeGreaterThan(0);
    expect(evaluated.scannerScore).toBeGreaterThan(55);
    expect(evaluated.recommendedConfig.siteLocation?.parcelNumber).toBe('1248/3');
  });

  it('ispravno filtrira izgrađene čestice, poljoprivredne zone (P2), strmi nagib i ZOP < 100 m', () => {
    const muni = resolveIspuMunicipality(44.1615, 15.1932);
    const ppuM1 = buildPpuZoningInfo('M1', muni, 0.45, 'ispu-wms', 'M1');
    const ppuZop = buildPpuZoningInfo('M1', muni, 0.05, 'ispu-wms', 'ZOP <100m');
    const ppuAgri = buildPpuZoningInfo('P2', muni, 0.65, 'ispu-wms', 'Poljoprivredno');

    const vacantGood = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '1/1', areaM2: 880, existingBuildings: [] }),
      { elevationM: 18, slopeDeg: 4, slopeAspectDeg: 220 },
      ppuM1,
      DEFAULT_LAND_SCANNER_FILTERS,
    );
    const builtParcel = evaluateScannedParcel(
      makeMockDguParcel({
        parcelNumber: '2/2',
        areaM2: 880,
        existingBuildings: [
          {
            id: 'b1',
            buildingNature: 'STAMBENA ZGRADA',
            footprintAreaM2: 120,
            polygonLatLng: [
              [44.1614, 15.1931],
              [44.1614, 15.1933],
              [44.1616, 15.1933],
              [44.1616, 15.1931],
            ],
            centroidLat: 44.1615,
            centroidLng: 15.1932,
          },
        ],
      }),
      { elevationM: 18, slopeDeg: 4, slopeAspectDeg: 220 },
      ppuM1,
      DEFAULT_LAND_SCANNER_FILTERS,
    );
    const zopParcel = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '3/3', areaM2: 880 }),
      { elevationM: 4, slopeDeg: 3, slopeAspectDeg: 220 },
      ppuZop,
      DEFAULT_LAND_SCANNER_FILTERS,
    );
    const agriParcel = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '4/4', areaM2: 900 }),
      { elevationM: 22, slopeDeg: 3, slopeAspectDeg: 220 },
      ppuAgri,
      DEFAULT_LAND_SCANNER_FILTERS,
    );
    const steepParcel = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '5/5', areaM2: 880 }),
      { elevationM: 35, slopeDeg: 14, slopeAspectDeg: 220 },
      ppuM1,
      DEFAULT_LAND_SCANNER_FILTERS,
    );

    const ranked = filterAndRankParcels(
      [builtParcel, zopParcel, agriParcel, steepParcel, vacantGood],
      DEFAULT_LAND_SCANNER_FILTERS,
    );

    // #1 MUST be the only parcel passing all filters!
    expect(ranked[0].parcelNumber).toBe('1/1');
    expect(ranked[0].matchesFilters).toBe(true);
    expect(ranked.slice(1).every((r) => !r.matchesFilters)).toBe(true);
  });

  it('rangira više prolaznih čestica strogo silazno po Neto dobiti ili ROI-u', () => {
    const muni = resolveIspuMunicipality(44.1615, 15.1932);
    const ppuM1 = buildPpuZoningInfo('M1', muni, 0.45, 'ispu-wms', 'M1');

    const smallVillaLot = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '10/1', areaM2: 600 }),
      { elevationM: 15, slopeDeg: 2.5, slopeAspectDeg: 220 },
      ppuM1,
      DEFAULT_LAND_SCANNER_FILTERS,
    );
    const largeAptLot = evaluateScannedParcel(
      makeMockDguParcel({ parcelNumber: '20/2', areaM2: 1400 }),
      { elevationM: 18, slopeDeg: 2.5, slopeAspectDeg: 220 },
      ppuM1,
      DEFAULT_LAND_SCANNER_FILTERS,
    );

    const byProfit = filterAndRankParcels([smallVillaLot, largeAptLot], {
      ...DEFAULT_LAND_SCANNER_FILTERS,
      sortBy: 'netProfit',
    });
    expect(byProfit[0].estimatedNetProfitEur).toBeGreaterThanOrEqual(byProfit[1].estimatedNetProfitEur);

    const byRoi = filterAndRankParcels([smallVillaLot, largeAptLot], {
      ...DEFAULT_LAND_SCANNER_FILTERS,
      sortBy: 'roi',
    });
    expect(byRoi[0].estimatedRoiPct).toBeGreaterThanOrEqual(byRoi[1].estimatedRoiPct);
  });
});
