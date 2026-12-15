import { describe, expect, it } from 'vitest';
import { BUILDING_PRESETS } from '../../data/presets';
import { computeBom, ZADAR_ZONES } from '../bom';
import { evaluateStructure } from '../structural';
import {
  computeBuildingPermitVolumeM3,
  computeZadarPermitsReport,
  detectPermitMunicipality,
  ZADAR_PERMIT_MUNICIPALITIES,
} from '../zadarPermits';
import type { ZadarZoneId } from '../../types/building';

describe('Zadarski troškovnik (BOM) & realne cijene po zonama', () => {
  it('računa dosljedan troškovnik, PDV 25% i cijenu po m² za sve 4 zadarske zone', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const struct = evaluateStructure(cfg);
    const zones: ZadarZoneId[] = ['zadar_1', 'zadar_2', 'zadar_3', 'zadar_county'];

    const totals = zones.map((z) => computeBom(cfg, struct, { zadarZone: z, includePermitsAndUtilities: true }));

    for (const bom of totals) {
      expect(bom.items.length).toBeGreaterThan(18);
      expect(bom.subtotalMaterialAndWorkEur).toBeGreaterThan(80_000);
      // PDV 25% obračunava se na sve oporezive stavke (radovi F1-F8 + oporezivi projekt/geodet F0, bez komunalnog/vodnog doprinosa)
      const taxableSum = bom.items
        .filter((i) => !i.vatExempt)
        .reduce((s, i) => s + i.totalEur, 0);
      expect(bom.vat25Eur).toBeCloseTo(taxableSum * 0.25, -1);
      expect(bom.turnkeyWithVatEur).toBeCloseTo(bom.subtotalMaterialAndWorkEur * 1.25, -1);
      expect(bom.grandTotalEur).toBeGreaterThan(bom.turnkeyWithVatEur);
      expect(bom.costPerM2GrossEur).toBeGreaterThan(1100);
      expect(bom.costPerM2GrossEur).toBeLessThan(5500);
    }

    // Zadar I. zona (Diklo / Borik) ima najveći komunalni doprinos i koeficijent
    expect(totals[0].permitsAndUtilitiesEur).toBeGreaterThan(totals[3].permitsAndUtilitiesEur);
    expect(ZADAR_ZONES.zadar_1.municipalFeeEurM3).toBeGreaterThan(ZADAR_ZONES.zadar_3.municipalFeeEurM3);
  });

  it('isključivanje dozvola i priključaka postavlja permitsAndUtilitiesEur na 0 € i smanjuje grandTotalEur', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const struct = evaluateStructure(cfg);

    const withPermits = computeBom(cfg, struct, { zadarZone: 'zadar_1', includePermitsAndUtilities: true });
    const withoutPermits = computeBom(cfg, struct, { zadarZone: 'zadar_1', includePermitsAndUtilities: false });

    expect(withPermits.permitsAndUtilitiesEur).toBeGreaterThan(10_000);
    expect(withoutPermits.permitsAndUtilitiesEur).toBe(0);
    expect(withPermits.grandTotalEur - withoutPermits.grandTotalEur).toBeCloseTo(
      withPermits.permitsAndUtilitiesEur,
      0,
    );
  });

  it('vlastite jedinične cijene izvođača (priceOverrides) točno prepisuju stavku i zbroj troškovnika', () => {
    const cfg = structuredClone(BUILDING_PRESETS.house.config);
    const struct = evaluateStructure(cfg);

    const baseBom = computeBom(cfg, struct, { zadarZone: 'zadar_2' });
    const targetItem = baseBom.items.find((i) => i.phase >= 1 && !i.vatExempt)!;
    const doubledPrice = Math.round(targetItem.unitPriceEur * 2);

    const customBom = computeBom(cfg, struct, {
      zadarZone: 'zadar_2',
      priceOverrides: { [targetItem.code]: doubledPrice },
    });

    const updatedItem = customBom.items.find((i) => i.code === targetItem.code)!;
    expect(updatedItem.isCustomPrice).toBe(true);
    expect(updatedItem.unitPriceEur).toBe(doubledPrice);
    expect(customBom.subtotalMaterialAndWorkEur).toBeGreaterThan(baseBom.subtotalMaterialAndWorkEur);
  });

  it('dodavanje bazena, pergole, benkovačkog kamena i mediteranske okućnice deterministički diže cijenu troškovnika', () => {
    const base = structuredClone(BUILDING_PRESETS.villa.config);
    base.hasPool = false;
    base.hasPergola = false;
    base.hasStoneFacadeAccent = false;
    base.mediterraneanGarden = undefined;

    const full = structuredClone(base);
    full.hasPool = true;
    full.hasPergola = true;
    full.hasStoneFacadeAccent = true;
    full.mediterraneanGarden = {
      enabled: true,
      fenceStyle: 'dry_stone_alu',
      hasSlidingGate: true,
      hasOlivesAndLavender: true,
      hasOutdoorShower: true,
      hasSunLoungers: true,
      hasSummerKitchen: true,
    };

    const bomBase = computeBom(base, evaluateStructure(base), { zadarZone: 'zadar_1' });
    const bomFull = computeBom(full, evaluateStructure(full), { zadarZone: 'zadar_1' });

    expect(bomFull.grandTotalEur - bomBase.grandTotalEur).toBeGreaterThan(45_000);
    expect(bomFull.items.some((i) => i.code === '7.03')).toBe(true); // Benkovački kamen
  });

  it('dodavanje podruma i L-krila povećava volumen betona, armaturu i ukupnu površinu', () => {
    const base = structuredClone(BUILDING_PRESETS.house.config);
    base.hasBasement = false;
    base.hasLWing = false;

    const extended = structuredClone(base);
    extended.hasBasement = true;
    extended.hasLWing = true;

    const b1 = computeBom(base, evaluateStructure(base), { zadarZone: 'zadar_2' });
    const b2 = computeBom(extended, evaluateStructure(extended), { zadarZone: 'zadar_2' });

    expect(b2.totalConcreteM3).toBeGreaterThan(b1.totalConcreteM3 * 1.25);
    expect(b2.totalRebarKg).toBeGreaterThan(b1.totalRebarKg * 1.2);
    expect(b2.grandTotalEur).toBeGreaterThan(b1.grandTotalEur);
  });

  it('nadogradnja HVAC-a na dizalicu topline + PV solar + rekuperacija povećava cijenu strojarskog dijela BOM-a', () => {
    const basic = structuredClone(BUILDING_PRESETS.villa.config);
    basic.hvacSystem = 'gas_condensing';

    const premium = structuredClone(basic);
    premium.hvacSystem = 'heat_pump_pv_hrv';

    const b1 = computeBom(basic, evaluateStructure(basic), { zadarZone: 'zadar_1' });
    const b2 = computeBom(premium, evaluateStructure(premium), { zadarZone: 'zadar_1' });

    expect(b2.subtotalMaterialAndWorkEur - b1.subtotalMaterialAndWorkEur).toBeGreaterThan(15_000);
  });

  it('zbroj faza (byPhase) točno odgovara zbroju svih pojedinačnih stavki troškovnika', () => {
    const cfg = structuredClone(BUILDING_PRESETS.apartment.config);
    const bom = computeBom(cfg, evaluateStructure(cfg), {
      zadarZone: 'zadar_2',
      includePermitsAndUtilities: true,
    });

    const sumPhases = bom.byPhase.reduce((acc, p) => acc + p.totalEur, 0);
    const sumItems = bom.items.reduce((acc, i) => acc + i.totalEur, 0);
    expect(sumPhases).toBeCloseTo(sumItems, 0);
  });
});

describe('Kalkulator komunalnih priključaka & dozvola po općinama Zadarske županije', () => {
  it('sadrži sve ključne općine i gradove Zadarske županije (Zadar, Bibinje, Sukošan, Nin, Privlaka, Vir, Biograd)', () => {
    const ids = ZADAR_PERMIT_MUNICIPALITIES.map((m) => m.id);
    expect(ids.length).toBeGreaterThanOrEqual(8);
    expect(ids.some((k) => k.includes('zadar'))).toBe(true);
    expect(ids.some((k) => k.includes('bibinje'))).toBe(true);
    expect(ids.some((k) => k.includes('sukosan'))).toBe(true);
    expect(ids.some((k) => k.includes('nin'))).toBe(true);
    expect(ids.some((k) => k.includes('privlaka'))).toBe(true);
  });

  it('točno računa volumen građevine (m³) za komunalni i vodni doprinos (veća kuća = veći volumen)', () => {
    const small = structuredClone(BUILDING_PRESETS.bungalow.config);
    const big = structuredClone(BUILDING_PRESETS.apartment_6f.config);

    const vSmall = computeBuildingPermitVolumeM3(small);
    const vBig = computeBuildingPermitVolumeM3(big);

    expect(vSmall.grossVolumeM3).toBeGreaterThan(250);
    expect(vBig.grossVolumeM3).toBeGreaterThan(vSmall.grossVolumeM3 * 4);
  });

  it('izračunava realne naknade dozvola i priključaka za Grad Zadar I. zona vs. Bibinje', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    const repZadar = computeZadarPermitsReport(cfg, {
      municipalityId: 'zadar_1',
      purpose: 'residential',
      lumpSumDiscount: false,
      hepPowerKwPerUnit: 11.04,
      hasPublicSewer: true,
      includeExecutionDesign: true,
      includeSupervision: true,
    });
    const repBibinje = computeZadarPermitsReport(cfg, {
      municipalityId: 'bibinje',
      purpose: 'residential',
      lumpSumDiscount: false,
      hepPowerKwPerUnit: 11.04,
      hasPublicSewer: true,
      includeExecutionDesign: true,
      includeSupervision: true,
    });

    expect(repZadar.grandTotalEur).toBeGreaterThan(15_000);
    expect(repBibinje.grandTotalEur).toBeGreaterThan(10_000);
    expect(repZadar.categoryTotals.doprinosi).toBeGreaterThan(0);
    expect(repZadar.categoryTotals.prikljucci).toBeGreaterThan(2000);
    expect(repZadar.items.length).toBeGreaterThan(5);
    expect(repZadar.grandTotalEur).toBeGreaterThan(repBibinje.grandTotalEur);
  });

  it('detektira ispravnu općinu prema katastarskoj općini na parceli', () => {
    const cfg = structuredClone(BUILDING_PRESETS.villa.config);
    cfg.siteLocation = {
      name: 'Sukošan — Zlatna luka',
      cadastralMunicipality: 'k.o. Sukošan',
      parcelNumber: '512/1',
      lat: 44.047,
      lng: 15.313,
      elevationM: 6,
      realSlopeDeg: 2,
      slopeAspectDeg: 220,
      buildingRotationDeg: 0,
      parcelWidthM: 22,
      parcelDepthM: 26,
      setbackM: 3,
      seaBearingDeg: 230,
      distanceToSeaKm: 0.25,
      hasSeaView: true,
      detectedZadarZone: 'zadar_county',
    };

    const detected = detectPermitMunicipality(cfg, 'zadar_county');
    expect(detected).toBe('sukosan');
  });
});
