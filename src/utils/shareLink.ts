import type {
  BuildingConfig,
  InspectionSettings,
  SolarSeason,
  ViewMode,
  ZadarZoneId,
} from '../types/building';

const PUBLIC_BASE_URL_KEY = 'struktura3d.publicBaseUrl.v1';

export interface SharedViewPreset {
  sunHour?: number;
  sunSeason?: SolarSeason;
  nightMode?: boolean;
  viewMode?: ViewMode;
  showFurniture?: boolean;
}

export interface SharedProjectPayload {
  /** Schema version */
  v: 1;
  /** Full BuildingConfig (trimmed of oversized regenerable caches) */
  c: BuildingConfig;
  /** Zadar municipal fee & pricing zone */
  z?: ZadarZoneId;
  /** Include Phase 0 permits & utilities in BOM */
  p?: boolean;
  /** Custom contractor unit-price overrides */
  o?: Record<string, number>;
  /** Optional 3D lighting/view state */
  vw?: SharedViewPreset;
  /** Presentation mode for buyers/investors (hides left configurator on open) */
  pm?: boolean;
  /** Optional short sender note shown on the shared banner */
  sn?: string;
}

export interface ShareLinkOptions {
  baseUrl: string;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverrides: Record<string, number>;
  includePricing: boolean;
  includeViewState: boolean;
  inspection: InspectionSettings;
  presentationMode: boolean;
  senderNote?: string;
}

export interface GeneratedShareLink {
  url: string;
  hashLength: number;
  rawJsonBytes: number;
  compressed: boolean;
  qrFriendly: boolean;
}

export function isLocalOrigin(origin: string): boolean {
  return (
    origin.includes('localhost') ||
    origin.includes('127.0.0.1') ||
    origin.includes('192.168.') ||
    origin.startsWith('file:')
  );
}

export function getSavedPublicBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(PUBLIC_BASE_URL_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore storage failures
  }
  return '';
}

export function savePublicBaseUrl(url: string): void {
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (!cleaned) {
      window.localStorage.removeItem(PUBLIC_BASE_URL_KEY);
    } else {
      window.localStorage.setItem(PUBLIC_BASE_URL_KEY, cleaned);
    }
  } catch {
    // ignore storage failures
  }
}

export const DEFAULT_PRODUCTION_URL = 'https://katastargradevina.antic-mate.workers.dev';

export function getDefaultShareBaseUrl(): string {
  const origin = window.location.origin;
  if (!isLocalOrigin(origin)) {
    return `${origin}${window.location.pathname}`.replace(/\/+$/, '');
  }
  const saved = getSavedPublicBaseUrl();
  if (saved) return saved;
  return DEFAULT_PRODUCTION_URL;
}

/**
 * Slims down oversized neighbor arrays so QR codes remain crisp and scannable on phones,
 * while preserving 100% of architectural, structural, parcel polygon, complex & solar data.
 */
function prepareShareableConfig(config: BuildingConfig): BuildingConfig {
  const clone = structuredClone(config);
  if (clone.siteLocation?.neighborBuildings && clone.siteLocation.neighborBuildings.length > 22) {
    clone.siteLocation.neighborBuildings = [...clone.siteLocation.neighborBuildings]
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, 22)
      .map((nb) => ({
        ...nb,
        heightM: Math.round(nb.heightM * 10) / 10,
        distanceM: Math.round(nb.distanceM * 10) / 10,
        bearingDeg: Math.round(nb.bearingDeg),
        footprintWorldM: nb.footprintWorldM.map(([x, z]): [number, number] => [
          Math.round(x * 10) / 10,
          Math.round(z * 10) / 10,
        ]),
      }));
  }
  return clone;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    await writer.write(input as unknown as BufferSource);
    await writer.close();
    const out = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(input as unknown as BufferSource);
    await writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

export async function buildShareProjectLink(
  config: BuildingConfig,
  opts: ShareLinkOptions,
): Promise<GeneratedShareLink> {
  const payload: SharedProjectPayload = {
    v: 1,
    c: prepareShareableConfig(config),
    pm: opts.presentationMode || undefined,
    sn: opts.senderNote?.trim() ? opts.senderNote.trim().slice(0, 140) : undefined,
  };

  if (opts.includePricing) {
    payload.z = opts.zadarZone;
    payload.p = opts.includePermits;
    if (Object.keys(opts.priceOverrides).length > 0) {
      payload.o = opts.priceOverrides;
    }
  }

  if (opts.includeViewState) {
    payload.vw = {
      sunHour: Math.round(opts.inspection.sunHour * 10) / 10,
      sunSeason: opts.inspection.sunSeason,
      nightMode: Boolean(opts.inspection.nightMode),
      viewMode: opts.inspection.viewMode,
      showFurniture: opts.inspection.showFurniture !== false,
    };
  }

  const jsonStr = JSON.stringify(payload);
  const utf8 = new TextEncoder().encode(jsonStr);
  const deflated = await deflateBytes(utf8);

  const token = deflated ? `z.${bytesToBase64Url(deflated)}` : `j.${bytesToBase64Url(utf8)}`;
  const cleanBase = opts.baseUrl.trim().replace(/\/+$/, '');
  const url = `${cleanBase}/#p=${token}`;

  return {
    url,
    hashLength: url.length,
    rawJsonBytes: utf8.length,
    compressed: Boolean(deflated),
    qrFriendly: url.length <= 2400,
  };
}

export function extractShareTokenFromUrl(): string | null {
  try {
    const hash = window.location.hash || '';
    const hashMatch = hash.match(/(?:^#|&)p=([^&]+)/);
    if (hashMatch && hashMatch[1]) {
      return decodeURIComponent(hashMatch[1]);
    }
    const searchParams = new URLSearchParams(window.location.search);
    const q = searchParams.get('p');
    if (q) return q;
    return null;
  } catch {
    return null;
  }
}

export async function decodeShareToken(token: string): Promise<SharedProjectPayload | null> {
  try {
    const isDeflated = token.startsWith('z.');
    const isPlain = token.startsWith('j.');
    const rawPart = isDeflated || isPlain ? token.slice(2) : token;
    const bytes = base64UrlToBytes(rawPart);

    let jsonBytes: Uint8Array | null = bytes;
    if (isDeflated) {
      jsonBytes = await inflateBytes(bytes);
    }
    if (!jsonBytes) return null;

    const text = new TextDecoder().decode(jsonBytes);
    const parsed = JSON.parse(text) as SharedProjectPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.c || typeof parsed.c.widthM !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function decodeSharedProjectFromCurrentUrl(): Promise<SharedProjectPayload | null> {
  const token = extractShareTokenFromUrl();
  if (!token) return null;
  return decodeShareToken(token);
}

export function clearShareTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.delete('p');
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore
  }
}
