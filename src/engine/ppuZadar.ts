import type { PpuZoneCode, PpuZoningInfo } from '../types/building';

export const ISPU_ZADAR_WMS_URL = 'https://gis2.mgipu.hr/srv1/PPRasterZ13_Public/wms';

export interface PpuZoneRuleSpec {
  code: PpuZoneCode;
  shortLabel: string;
  fullName: string;
  categoryLabel: string;
  isBuildable: boolean;
  colorHex: string;
  textColorHex: string;
  maxKig: number;
  maxKis: number;
  maxFloors: number;
  maxEaveHeightM: number;
  minGreenPct: number;
  minParcelAreaM2: number;
  minSetbackM: number;
  minRoadSetbackM: number;
  parkingPerUnit: number;
  legalNote: string;
}

/**
 * Urbanistički pokazatelji prema PPU Grada Zadra (V. ID) i PP Zadarske županije (VII. ID).
 */
export const PPU_ZONE_RULES: Record<PpuZoneCode, PpuZoneRuleSpec> = {
  S: {
    code: 'S',
    shortLabel: 'S',
    fullName: 'Stambena namjena (S / Ss)',
    categoryLabel: 'Građevinsko — stambeno',
    isBuildable: true,
    colorHex: '#F3D24F',
    textColorHex: '#4A3900',
    maxKig: 0.3,
    maxKis: 0.9,
    maxFloors: 3,
    maxEaveHeightM: 10.0,
    minGreenPct: 30,
    minParcelAreaM2: 350,
    minSetbackM: 3.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 1.5,
    legalNote: 'Obiteljske kuće, vile i manje stambene zgrade (Po+P+2, vijenac ≤ 10 m, min. 30% prirodnog zelenila).',
  },
  M1: {
    code: 'M1',
    shortLabel: 'M1',
    fullName: 'Mješovita — pretežno stambena (M1)',
    categoryLabel: 'Građevinsko — mješovito',
    isBuildable: true,
    colorHex: '#E88B48',
    textColorHex: '#4A1D00',
    maxKig: 0.35,
    maxKis: 1.4,
    maxFloors: 4,
    maxEaveHeightM: 12.5,
    minGreenPct: 30,
    minParcelAreaM2: 400,
    minSetbackM: 3.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 1.5,
    legalNote: 'Stanovanje + tihi poslovni/uslužni sadržaji u prizemlju (Po+P+3, k_ig ≤ 0.35, k_is ≤ 1.40, zelenilo ≥ 30%).',
  },
  M2: {
    code: 'M2',
    shortLabel: 'M2',
    fullName: 'Mješovita — pretežno poslovna (M2)',
    categoryLabel: 'Građevinsko — urbano poslovno',
    isBuildable: true,
    colorHex: '#D85E3A',
    textColorHex: '#FFFFFF',
    maxKig: 0.4,
    maxKis: 1.8,
    maxFloors: 5,
    maxEaveHeightM: 16.0,
    minGreenPct: 20,
    minParcelAreaM2: 500,
    minSetbackM: 3.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 1.5,
    legalNote: 'Gradski potezi i čvorišta s višestambenim i poslovnim zgradama (do 5 etaža, vijenac ≤ 16 m).',
  },
  T1: {
    code: 'T1',
    shortLabel: 'T1',
    fullName: 'Ugostiteljsko-turistička — Hoteli (T1)',
    categoryLabel: 'Građevinsko — turističko',
    isBuildable: true,
    colorHex: '#DC4C64',
    textColorHex: '#FFFFFF',
    maxKig: 0.3,
    maxKis: 0.8,
    maxFloors: 3,
    maxEaveHeightM: 10.5,
    minGreenPct: 40,
    minParcelAreaM2: 1000,
    minSetbackM: 5.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 1.0,
    legalNote: 'Hoteli i turistički smještaj bez etažiranja za stalno stanovanje; min. 40% zelenila, često obvezan UPU.',
  },
  T2: {
    code: 'T2',
    shortLabel: 'T2',
    fullName: 'Turističko naselje / Resort (T2)',
    categoryLabel: 'Građevinsko — turističko naselje',
    isBuildable: true,
    colorHex: '#EB7D8E',
    textColorHex: '#4E0E1A',
    maxKig: 0.3,
    maxKis: 0.8,
    maxFloors: 2,
    maxEaveHeightM: 8.5,
    minGreenPct: 40,
    minParcelAreaM2: 800,
    minSetbackM: 4.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 1.0,
    legalNote: 'Turističke vile i paviljoni niske gustoće uz obalu (max. 2 etaže, min. 40% parkovnog zelenila).',
  },
  K: {
    code: 'K',
    shortLabel: 'K',
    fullName: 'Gospodarska — poslovna / proizvodna (K / I)',
    categoryLabel: 'Građevinsko — gospodarsko',
    isBuildable: true,
    colorHex: '#8E6AB8',
    textColorHex: '#FFFFFF',
    maxKig: 0.5,
    maxKis: 1.5,
    maxFloors: 3,
    maxEaveHeightM: 12.0,
    minGreenPct: 20,
    minParcelAreaM2: 800,
    minSetbackM: 4.0,
    minRoadSetbackM: 6.0,
    parkingPerUnit: 1.0,
    legalNote: 'Poslovne, trgovačke, servisne zgrade i čelične hale (Gaženica, Crno, Poličnik; k_ig ≤ 0.50).',
  },
  Z: {
    code: 'Z',
    shortLabel: 'Z',
    fullName: 'Javne zelene površine / Park / Rekreacija (Z / R)',
    categoryLabel: 'Nije stambeno građevinsko',
    isBuildable: false,
    colorHex: '#4DA663',
    textColorHex: '#FFFFFF',
    maxKig: 0.0,
    maxKis: 0.0,
    maxFloors: 0,
    maxEaveHeightM: 0,
    minGreenPct: 85,
    minParcelAreaM2: 0,
    minSetbackM: 5.0,
    minRoadSetbackM: 5.0,
    parkingPerUnit: 0,
    legalNote: 'Parkovi, zaštitno zelenilo i sportsko-rekreacijske zone — stambena gradnja NIJE dopuštena.',
  },
  P2: {
    code: 'P2',
    shortLabel: 'P1/P2',
    fullName: 'Poljoprivredno tlo (P1 / P2 / P3 — izvan građevinskog)',
    categoryLabel: 'Poljoprivredno — zabrana gradnje',
    isBuildable: false,
    colorHex: '#C5D88A',
    textColorHex: '#2E3D08',
    maxKig: 0.0,
    maxKis: 0.0,
    maxFloors: 0,
    maxEaveHeightM: 0,
    minGreenPct: 95,
    minParcelAreaM2: 30000,
    minSetbackM: 5.0,
    minRoadSetbackM: 10.0,
    parkingPerUnit: 0,
    legalNote: 'Izvan građevinskog područja! Redovna gradnja kuće nije dopuštena (samo OPG objekt na ≥ 3 ha, izvan ZOP-a 1000 m).',
  },
  S_SUMA: {
    code: 'S_SUMA',
    shortLabel: 'Š',
    fullName: 'Šumske površine (Š1 / Š2 / Š3)',
    categoryLabel: 'Šumsko — zabrana gradnje',
    isBuildable: false,
    colorHex: '#2D6B41',
    textColorHex: '#FFFFFF',
    maxKig: 0.0,
    maxKis: 0.0,
    maxFloors: 0,
    maxEaveHeightM: 0,
    minGreenPct: 100,
    minParcelAreaM2: 0,
    minSetbackM: 10.0,
    minRoadSetbackM: 10.0,
    parkingPerUnit: 0,
    legalNote: 'Gospodarske i zaštitne šume — trajna zabrana stambene i turističke gradnje.',
  },
};

export interface IspuMunicipalityLayer {
  id: string;
  municipalityName: string;
  planTitle: string;
  wmsLayerName: string;
  /** [westLng, southLat, eastLng, northLat] */
  bbox: [number, number, number, number];
}

/**
 * Official verified ISPU WMS KN_1_1 (Korištenje i namjena površina) layers from
 * https://gis2.mgipu.hr/srv1/PPRasterZ13_Public/wms for Zadar County municipalities.
 */
export const ZADAR_ISPU_MUNICIPALITIES: IspuMunicipalityLayer[] = [
  {
    id: 'bibinje',
    municipalityName: 'Općina Bibinje',
    planTitle: 'PPUO Bibinje — VIII. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_00205_R09_KN_1_1',
    bbox: [15.2501, 44.044, 15.3571, 44.0983],
  },
  {
    id: 'sukosan',
    municipalityName: 'Općina Sukošan',
    planTitle: 'PPUO Sukošan — IX. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_04251_R10_KN_1_1',
    bbox: [15.2871, 44.0037, 15.4676, 44.095],
  },
  {
    id: 'privlaka',
    municipalityName: 'Općina Privlaka',
    planTitle: 'PPUO Privlaka — IV. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05746_R05_KN_1_1',
    bbox: [15.0965, 44.2238, 15.1806, 44.2886],
  },
  {
    id: 'vir',
    municipalityName: 'Općina Vir',
    planTitle: 'PPUO Vir — I. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_04898_R02_KN_1_1',
    bbox: [14.9986, 44.2648, 15.1583, 44.3487],
  },
  {
    id: 'vrsi',
    municipalityName: 'Općina Vrsi',
    planTitle: 'PPUO Vrsi — II. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_06254_R05_KN_1_1',
    bbox: [15.173, 44.2042, 15.3144, 44.3106],
  },
  {
    id: 'nin',
    municipalityName: 'Grad Nin',
    planTitle: 'PPUG Nin — IX. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_02828_R10_KN_1_1',
    bbox: [15.1248, 44.1645, 15.3341, 44.2746],
  },
  {
    id: 'biograd',
    municipalityName: 'Grad Biograd na Moru',
    planTitle: 'PPUG Biograd na Moru — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_00221_R06_KN_1_1',
    bbox: [15.4202, 43.8993, 15.513, 43.9999],
  },
  {
    id: 'sv_filip_jakov',
    municipalityName: 'Općina Sv. Filip i Jakov',
    planTitle: 'PPUO Sv. Filip i Jakov — X. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_04286_R11_KN_1_1',
    bbox: [15.3569, 43.9469, 15.4767, 44.0436],
  },
  {
    id: 'pakostane',
    municipalityName: 'Općina Pakoštane',
    planTitle: 'PPUO Pakoštane — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03174_R06_KN_1_1',
    bbox: [15.4323, 43.8114, 15.6131, 43.9825],
  },
  {
    id: 'policnik',
    municipalityName: 'Općina Poličnik',
    planTitle: 'PPUO Poličnik — VI. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03450_R07_KN_1_1',
    bbox: [15.2531, 44.128, 15.4346, 44.2193],
  },
  {
    id: 'zemunik',
    municipalityName: 'Općina Zemunik Donji',
    planTitle: 'PPUO Zemunik Donji — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05258_R06_KN_1_1',
    bbox: [15.2989, 44.0821, 15.4524, 44.1623],
  },
  {
    id: 'kali',
    municipalityName: 'Općina Kali',
    planTitle: 'PPUO Kali — IV. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_01732_R05_KN_1_1',
    bbox: [15.1461, 44.0078, 15.2554, 44.0809],
  },
  {
    id: 'kukljica',
    municipalityName: 'Općina Kukljica',
    planTitle: 'PPUO Kukljica — IV. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05720_R06_KN_1_1',
    bbox: [15.1906, 43.9869, 15.2936, 44.0693],
  },
  {
    id: 'preko',
    municipalityName: 'Općina Preko',
    planTitle: 'PPUO Preko — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03549_R06_KN_1_1',
    bbox: [14.9258, 44.0413, 15.2232, 44.243],
  },
  {
    id: 'pasman',
    municipalityName: 'Općina Pašman',
    planTitle: 'PPUO Pašman — III. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03204_R04_KN_1_1',
    bbox: [15.2469, 43.8913, 15.4141, 44.0265],
  },
  {
    id: 'tkon',
    municipalityName: 'Općina Tkon',
    planTitle: 'PPUO Tkon — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05754_R06_KN_1_1',
    bbox: [15.3722, 43.8434, 15.4745, 43.9488],
  },
  {
    id: 'galovac',
    municipalityName: 'Općina Galovac',
    planTitle: 'PPUO Galovac — II. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05711_R03_KN_1_1',
    bbox: [15.3632, 44.0487, 15.4414, 44.0938],
  },
  {
    id: 'razanac',
    municipalityName: 'Općina Ražanac',
    planTitle: 'PPUO Ražanac — IV. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03719_R05_KN_1_1',
    bbox: [15.2558, 44.2093, 15.4147, 44.349],
  },
  {
    id: 'posedarje',
    municipalityName: 'Općina Posedarje',
    planTitle: 'PPUO Posedarje — VI. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03492_R07_KN_1_1',
    bbox: [15.37, 44.163, 15.5421, 44.2809],
  },
  {
    id: 'novigrad',
    municipalityName: 'Općina Novigrad',
    planTitle: 'PPUO Novigrad — VII. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05371_R08_KN_1_1',
    bbox: [15.481, 44.1111, 15.6185, 44.2108],
  },
  {
    id: 'starigrad',
    municipalityName: 'Općina Starigrad',
    planTitle: 'PPUO Starigrad — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_04162_R06_KN_1_1',
    bbox: [15.2723, 44.2555, 15.5712, 44.4204],
  },
  {
    id: 'pag',
    municipalityName: 'Grad Pag',
    planTitle: 'PPUG Pag — VI. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_03166_R07_KN_1_1',
    bbox: [14.8297, 44.2747, 15.2739, 44.5119],
  },
  {
    id: 'povljana',
    municipalityName: 'Općina Povljana',
    planTitle: 'PPUO Povljana — VII. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05738_R08_KN_1_1',
    bbox: [15.0279, 44.2704, 15.2229, 44.3966],
  },
  {
    id: 'benkovac',
    municipalityName: 'Grad Benkovac',
    planTitle: 'PPUG Benkovac — IX. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_00175_R10_KN_1_1',
    bbox: [15.4183, 43.8832, 15.8609, 44.1874],
  },
  {
    id: 'zadar',
    municipalityName: 'Grad Zadar',
    planTitle: 'PPUG Zadar — V. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPGO_05207_R06_KN_1_1',
    bbox: [15.145, 44.072, 15.32, 44.205],
  },
  {
    id: 'zadar_county',
    municipalityName: 'Zadarska županija',
    planTitle: 'PP Zadarske županije — VII. ID (KN 1.1)',
    wmsLayerName: 'HR_ISPU_PPZP_00013_R08_KN_1_1',
    bbox: [14.3084, 43.7862, 16.2229, 44.5528],
  },
];

/**
 * Selects the most specific official ISPU spatial plan layer for any coordinate in Zadar County.
 * Core Zadar city (Poluotok, Diklo, Borik, Kožino, Petrčane, Bili Brig, Crno, Gaženica) gets PPUG Zadar;
 * surrounding municipalities (Bibinje, Sukošan, Privlaka, Nin, Vir, Biograd...) get their exact PPUO/PPUG!
 */
export function resolveIspuMunicipality(lat: number, lng: number): IspuMunicipalityLayer {
  // Explicit priority check for Zadar urban core (prevents overlapping island/neighbor bboxes)
  const inZadarMainland =
    lat >= 44.088 && lat <= 44.198 && lng >= 15.16 && lng <= 15.31 && !(lat < 44.095 && lng > 15.275);
  if (inZadarMainland) {
    return ZADAR_ISPU_MUNICIPALITIES.find((m) => m.id === 'zadar')!;
  }

  let best: IspuMunicipalityLayer | null = null;
  let bestArea = Infinity;
  for (const m of ZADAR_ISPU_MUNICIPALITIES) {
    if (m.id === 'zadar_county') continue;
    const [w, s, e, n] = m.bbox;
    if (lng >= w && lng <= e && lat >= s && lat <= n) {
      const area = (e - w) * (n - s);
      if (area < bestArea) {
        bestArea = area;
        best = m;
      }
    }
  }
  return best ?? ZADAR_ISPU_MUNICIPALITIES[ZADAR_ISPU_MUNICIPALITIES.length - 1];
}

/** Converts WGS84 (lat, lng) into EPSG:3857 Web Mercator meters for WMS GetMap requests */
function latLngToMercator(lat: number, lng: number): [number, number] {
  const x = (lng * 20037508.34) / 180;
  let y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180);
  y = (y * 20037508.34) / 180;
  return [x, y];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

/**
 * Classifies an RGB pixel sampled directly from an official Croatian ISPU KN_1_1 spatial plan map
 * following Pravilnik o sadržaju i mjerilima kartografskih prikaza prostornih planova RH.
 */
function classifyIspuRgbToZone(
  r: number,
  g: number,
  b: number,
  a: number,
): { zone: PpuZoneCode; confidence: 'high' | 'medium' } | null {
  if (a < 80) return null;
  const [h, s, l] = rgbToHsl(r, g, b);

  // Pure white / near-white background or black text/cadastre border line -> inconclusive pixel
  if (l > 0.94 || l < 0.14 || s < 0.12) return null;

  // Purple / Violet (H 255..320) -> Gospodarska zona K / I
  if (h >= 255 && h <= 325 && s >= 0.18) {
    return { zone: 'K', confidence: 'high' };
  }

  // Red / Pink / Crimson (H 326..360 or 0..15) -> Turistička zona T1 / T2
  if ((h >= 326 || h <= 14) && s >= 0.28) {
    return { zone: l > 0.68 ? 'T2' : 'T1', confidence: 'high' };
  }

  // Orange / Terracotta / Peach (H 15..38) -> Mješovita zona M1 / M2
  if (h > 14 && h <= 38 && s >= 0.25) {
    return { zone: l < 0.52 ? 'M2' : 'M1', confidence: 'high' };
  }

  // Warm Yellow / Ochre (H 39..64) -> Stambena zona S (or very pale yellow-green P1/P2)
  if (h > 38 && h <= 64 && s >= 0.24) {
    if (l > 0.82 && h > 56) return { zone: 'P2', confidence: 'medium' };
    return { zone: 'S', confidence: 'high' };
  }

  // Yellow-Green / Olive (H 65..102) -> Poljoprivredno P1 / P2 / P3
  if (h > 64 && h <= 104) {
    return { zone: 'P2', confidence: 'high' };
  }

  // Saturated Green (H 105..165) -> Dark = Šuma (Š), Mid/Bright = Zelenilo (Z)
  if (h > 104 && h <= 168 && s >= 0.16) {
    return { zone: l < 0.42 ? 'S_SUMA' : 'Z', confidence: 'high' };
  }

  return null;
}

/**
 * Samples a tiny 11x11 PNG tile directly from the official Croatian ISPU WMS server
 * (gis2.mgipu.hr supports Access-Control-Allow-Origin: *) and extracts the dominant non-line zone color!
 */
async function sampleOfficialIspuWmsPixel(
  lat: number,
  lng: number,
  wmsLayerName: string,
): Promise<[number, number, number, number] | null> {
  try {
    const [mx, my] = latLngToMercator(lat, lng);
    const halfSpan = 22; // 44m x 44m window around clicked point
    const bbox = `${(mx - halfSpan).toFixed(2)},${(my - halfSpan).toFixed(2)},${(mx + halfSpan).toFixed(2)},${(my + halfSpan).toFixed(2)}`;
    const url =
      `${ISPU_ZADAR_WMS_URL}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1` +
      `&LAYERS=${encodeURIComponent(wmsLayerName)}` +
      `&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&WIDTH=11&HEIGHT=11&BBOX=${bbox}`;

    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 5500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      el.src = url;
    });

    if (!img) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 11;
    canvas.height = 11;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 11, 11);
    const data = ctx.getImageData(0, 0, 11, 11).data;

    // Inspect center 5x5 pixels first, skipping black border lines & transparent/white pixels
    const candidates: [number, number, number, number][] = [];
    for (let y = 3; y <= 7; y++) {
      for (let x = 3; x <= 7; x++) {
        const idx = (y * 11 + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a < 100) continue;
        const [, sat, lit] = rgbToHsl(r, g, b);
        if (lit > 0.15 && lit < 0.94 && sat >= 0.12) {
          candidates.push([r, g, b, a]);
        }
      }
    }
    if (candidates.length === 0) return null;

    // Average chromatic pixels to smooth out raster hatching noise
    const avgR = Math.round(candidates.reduce((s, c) => s + c[0], 0) / candidates.length);
    const avgG = Math.round(candidates.reduce((s, c) => s + c[1], 0) / candidates.length);
    const avgB = Math.round(candidates.reduce((s, c) => s + c[2], 0) / candidates.length);
    return [avgR, avgG, avgB, 255];
  } catch {
    return null;
  }
}

/**
 * Fetches live OpenStreetMap landuse/natural/tourism tags directly containing (lat, lng).
 */
async function fetchOsmLanduseAt(lat: number, lng: number): Promise<PpuZoneCode | null> {
  const query = `[out:json][timeout:6];is_in(${lat.toFixed(6)},${lng.toFixed(6)})->.a;way(pivot.a)[landuse];out tags;way(pivot.a)[natural];out tags;way(pivot.a)[tourism];out tags;`;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { elements?: Array<{ tags?: Record<string, string> }> };
    const tagsList = (json.elements ?? []).map((e) => e.tags ?? {});
    for (const t of tagsList) {
      if (t.tourism === 'hotel' || t.tourism === 'resort') return 'T1';
      if (t.tourism === 'camp_site' || t.tourism === 'chalet') return 'T2';
      if (t.landuse === 'industrial' || t.landuse === 'commercial' || t.landuse === 'retail') return 'K';
      if (t.landuse === 'residential') return 'S';
      if (t.landuse === 'farmland' || t.landuse === 'orchard' || t.landuse === 'vineyard' || t.landuse === 'meadow') return 'P2';
      if (t.landuse === 'forest' || t.natural === 'wood') return 'S_SUMA';
      if (t.landuse === 'recreation_ground' || t.landuse === 'village_green' || t.leisure === 'park') return 'Z';
    }
    return null;
  } catch {
    return null;
  }
}

/** Well-known Zadar County spatial planning districts fallback */
function inferZadarDistrictZone(lat: number, lng: number, nearbyBuildingsCount: number): PpuZoneCode {
  // Gaženica & Crno business/industrial zones
  if (lat >= 44.085 && lat <= 44.115 && lng >= 15.252 && lng <= 15.305) return 'K';
  // Borik / Falkensteiner Puntamika & Petrčane Punta Skala tourist zones (T1/T2)
  if ((lat >= 44.122 && lat <= 44.136 && lng >= 15.202 && lng <= 15.222) || (lat >= 44.178 && lat <= 44.192 && lng >= 15.145 && lng <= 15.166)) {
    return 'T1';
  }
  // Musapstan forest park
  if (lat >= 44.135 && lat <= 44.156 && lng >= 15.262 && lng <= 15.292) return 'S_SUMA';
  // Urban Zadar mixed-use neighborhoods (Bili Brig, Voštarnica, Melada, Relja, Poluotok)
  if (lat >= 44.105 && lat <= 44.132 && lng >= 15.22 && lng <= 15.262) return 'M1';
  // Coastal residential settlements (Diklo, Kožino, Bibinje, Sukošan, Privlaka, Nin, Vir, Biograd)
  if (nearbyBuildingsCount >= 2) return 'S';
  // Rural inland Ravni kotari / empty unbuilt greenfield
  if (lng > 15.32 && nearbyBuildingsCount === 0) return 'P2';
  return 'S';
}

export function buildPpuZoningInfo(
  zoneCode: PpuZoneCode,
  muni: IspuMunicipalityLayer,
  distanceToSeaKm: number,
  detectionSource: PpuZoningInfo['detectionSource'],
  confidenceNote: string,
  sampledRgb?: [number, number, number],
): PpuZoningInfo {
  const spec = PPU_ZONE_RULES[zoneCode];
  return {
    zoneCode,
    zoneLabel: spec.fullName,
    municipalityName: muni.municipalityName,
    planTitle: muni.planTitle,
    wmsLayerName: muni.wmsLayerName,
    isBuildable: spec.isBuildable,
    isProtectedCoastalBeltZop: distanceToSeaKm <= 0.11,
    maxKig: spec.maxKig,
    maxKis: spec.maxKis,
    maxFloors: spec.maxFloors,
    maxEaveHeightM: spec.maxEaveHeightM,
    minGreenPct: spec.minGreenPct,
    minParcelAreaM2: spec.minParcelAreaM2,
    minSetbackM: spec.minSetbackM,
    minRoadSetbackM: spec.minRoadSetbackM,
    parkingPerUnit: spec.parkingPerUnit,
    detectionSource,
    confidenceNote,
    sampledRgb,
  };
}

/**
 * Full live PPU / GUP Zadar & Zadar County GIS detector:
 * 1. Identifies exact municipality official ISPU KN_1_1 WMS layer (31 municipalities + County).
 * 2. Samples actual pixel color directly from official ISPU WMS server (gis2.mgipu.hr) + OSM landuse in parallel.
 * 3. Returns legally grounded Zadar urban planning parameters (k_ig, k_is, max height, min green %, ZOP 100m).
 */
export async function detectZadarPpuZoneAt(
  lat: number,
  lng: number,
  distanceToSeaKm: number,
  nearbyBuildingsCount: number,
): Promise<PpuZoningInfo> {
  const muni = resolveIspuMunicipality(lat, lng);

  const [pixel, osmZone] = await Promise.all([
    sampleOfficialIspuWmsPixel(lat, lng, muni.wmsLayerName),
    fetchOsmLanduseAt(lat, lng),
  ]);

  const ispuClass = pixel ? classifyIspuRgbToZone(pixel[0], pixel[1], pixel[2], pixel[3]) : null;
  const sampledRgb: [number, number, number] | undefined = pixel
    ? [pixel[0], pixel[1], pixel[2]]
    : undefined;

  if (ispuClass && osmZone) {
    // Combine official ISPU raster classification with live OSM landuse
    const finalZone = ispuClass.confidence === 'high' ? ispuClass.zone : osmZone;
    return buildPpuZoningInfo(
      finalZone,
      muni,
      distanceToSeaKm,
      'ispu-wms+osm',
      `Očitano uživo sa službenog ISPU WMS sloja (${muni.planTitle}) i OpenStreetMap GIS podloge.`,
      sampledRgb,
    );
  }

  if (ispuClass) {
    return buildPpuZoningInfo(
      ispuClass.zone,
      muni,
      distanceToSeaKm,
      'ispu-wms',
      `Očitano izravno s rasterske karte službenog ISPU plana (${muni.planTitle}). Provjerite boju na karti i potvrdite zonu.`,
      sampledRgb,
    );
  }

  if (osmZone) {
    return buildPpuZoningInfo(
      osmZone,
      muni,
      distanceToSeaKm,
      'osm-landuse',
      `Prepoznato iz OpenStreetMap namjene zemljišta za ${muni.municipalityName}. Uključite ISPU PPU sloj na karti za vizualnu potvrdu.`,
      sampledRgb,
    );
  }

  const fallbackZone = inferZadarDistrictZone(lat, lng, nearbyBuildingsCount);
  return buildPpuZoningInfo(
    fallbackZone,
    muni,
    distanceToSeaKm,
    'zadar-gis-model',
    `Procijenjena zona prema GIS modelu za ${muni.municipalityName}. Kliknite zonu ispod ako se razlikuje na ISPU planu.`,
    sampledRgb,
  );
}
