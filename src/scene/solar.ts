import type { ClimateZoneId, SolarSeason } from '../types/building';

export interface SolarState {
  /** 3D unit-scaled sun direction vector (X: East +, Z: South +, Y: Up +) */
  position: [number, number, number];
  elevationDeg: number;
  azimuthCompassDeg: number; // 0 = N, 90 = E, 180 = S, 270 = W
  compassLabel: string;
  sunColorHex: string;
  skyColorHex: string;
  sunIntensity: number;
  hemiIntensity: number;
  interiorLampIntensity: number;
  sunlitRoomsNote: string;
  isDaylight: boolean;
}

const SEASON_DECLINATION_DEG: Record<SolarSeason, number> = {
  summer: 23.44, // June 21
  equinox: 0.0,  // March 21 / Sept 21
  winter: -23.44, // Dec 21
};

const CLIMATE_LATITUDE_DEG: Record<ClimateZoneId, number> = {
  continental: 45.8, // Zagreb
  mountain: 45.4,    // Delnice / Gorski kotar
  coastal: 43.5,     // Split / Dalmacija
};

export function formatSolarHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  const hh = String(m === 60 ? h + 1 : h).padStart(2, '0');
  const mm = String(m === 60 ? 0 : m).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Computes physically accurate solar position, sky atmosphere, and sunlit room exposure
 * for Croatia's latitude in our 3D world coordinates (East = +X, South = +Z, Up = +Y).
 */
export function computeSolarState(
  hour: number,
  season: SolarSeason,
  climateZone: ClimateZoneId,
  distance = 36,
): SolarState {
  const latRad = (CLIMATE_LATITUDE_DEG[climateZone] * Math.PI) / 180;
  const decRad = (SEASON_DECLINATION_DEG[season] * Math.PI) / 180;

  // Solar noon ~12:30 in Croatia (slightly later in summer DST)
  const solarNoon = season === 'summer' ? 13.0 : 12.25;
  const hourAngleRad = ((hour - solarNoon) * 15 * Math.PI) / 180;

  const sinAlt =
    Math.sin(latRad) * Math.sin(decRad) +
    Math.cos(latRad) * Math.cos(decRad) * Math.cos(hourAngleRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const elevationDeg = (altRad * 180) / Math.PI;

  // Azimuth measured clockwise from North (0=N, 90=E, 180=S, 270=W)
  const cosAz =
    (Math.sin(decRad) - Math.sin(latRad) * sinAlt) /
    Math.max(1e-5, Math.cos(latRad) * Math.cos(altRad));
  let azRad = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (hourAngleRad > 0) {
    azRad = Math.PI * 2 - azRad;
  }
  const azimuthCompassDeg = (azRad * 180) / Math.PI;

  // Map compass azimuth to 3D world (North = -Z, East = +X, South = +Z, West = -X)
  const clampedAlt = Math.max(0.03, altRad);
  const horiz = Math.cos(clampedAlt) * distance;
  const x = Math.sin(azRad) * horiz;
  const z = -Math.cos(azRad) * horiz;
  const y = Math.sin(clampedAlt) * distance;

  const isDaylight = elevationDeg > 1.5;

  // Dynamic sky & sun color temperature progression
  let sunColorHex = '#fffaf0';
  let skyColorHex = '#EAE8E2';
  let sunIntensity = 2.05;
  let hemiIntensity = 1.08;
  let interiorLampIntensity = 0.0;

  if (elevationDeg <= 0) {
    // Twilight / Night
    sunColorHex = '#6b82b8';
    skyColorHex = '#192233';
    sunIntensity = 0.12;
    hemiIntensity = 0.28;
    interiorLampIntensity = 1.45;
  } else if (elevationDeg < 11) {
    // Golden sunrise / sunset
    const t = elevationDeg / 11;
    sunColorHex = lerpHex('#ff944d', '#ffe2b8', t);
    skyColorHex = lerpHex('#c8b4a6', '#e4dfd7', t);
    sunIntensity = 0.75 + t * 0.95;
    hemiIntensity = 0.55 + t * 0.35;
    interiorLampIntensity = (1 - t) * 1.1;
  } else if (elevationDeg < 26) {
    const t = (elevationDeg - 11) / 15;
    sunColorHex = lerpHex('#ffe6c4', '#fffaf0', t);
    skyColorHex = lerpHex('#e5e1d8', '#EAE8E2', t);
    sunIntensity = 1.7 + t * 0.35;
    hemiIntensity = 0.9 + t * 0.18;
    interiorLampIntensity = (1 - t) * 0.2;
  }

  // Compass label & sunlit rooms interpretation
  const compassLabel =
    azimuthCompassDeg < 45 || azimuthCompassDeg >= 315
      ? 'S'
      : azimuthCompassDeg < 135
        ? 'I'
        : azimuthCompassDeg < 225
          ? 'J'
          : 'Z';

  let sunlitRoomsNote = 'Sumrak / Noć — aktivna unutarnja ambijentalna rasvjeta';
  if (elevationDeg > 1.5) {
    if (azimuthCompassDeg < 130) {
      sunlitRoomsNote = 'Istočne sobe & blagovaonica · Jutarnje nisko sunce';
    } else if (azimuthCompassDeg <= 225) {
      sunlitRoomsNote =
        season === 'winter'
          ? 'Južni dnevni boravak · Duboki zimski sunčevi dobici'
          : season === 'summer'
            ? 'Južna fasada · Visoko ljetno sunce (streha/sjenila štite)'
            : 'Južni dnevni boravak i terasa · Optimalna dnevna svjetlost';
    } else {
      sunlitRoomsNote = 'Zapadne sobe & terasa · Popodnevno zlatno sunce';
    }
  }

  return {
    position: [x, y, z],
    elevationDeg: Number(elevationDeg.toFixed(1)),
    azimuthCompassDeg: Math.round(azimuthCompassDeg),
    compassLabel,
    sunColorHex,
    skyColorHex,
    sunIntensity,
    hemiIntensity,
    interiorLampIntensity,
    sunlitRoomsNote,
    isDaylight,
  };
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - c) + ((b >> 16) & 255) * c);
  const g = Math.round(((a >> 8) & 255) * (1 - c) + ((b >> 8) & 255) * c);
  const bl = Math.round((a & 255) * (1 - c) + (b & 255) * c);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}
