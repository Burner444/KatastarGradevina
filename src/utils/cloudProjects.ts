import type { BuildingConfig, InspectionSettings, ZadarZoneId } from '../types/building';

const CLOUD_ACCOUNT_KEY = 'struktura3d.cloudAccount.v1';

export interface CloudAccount {
  label: string;
  ownerHash: string;
  connectedAt: number;
}

export interface CloudProjectPayload {
  v: 1;
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverrides?: Record<string, number>;
  inspection?: Partial<
    Pick<
      InspectionSettings,
      'viewMode' | 'sunHour' | 'sunSeason' | 'nightMode' | 'showTerrain' | 'showEnvironment'
    >
  >;
  presentationMode?: boolean;
  senderNote?: string;
}

export interface CloudProjectSummary {
  slug: string;
  ownerLabel: string;
  title: string;
  locationLabel: string;
  buildingType: string;
  grossAreaM2: number;
  totalEur: number;
  isPublic: boolean;
  presentationMode: boolean;
  senderNote: string;
  views: number;
  createdAt: number;
  updatedAt: number;
}

export interface CloudProjectFull extends CloudProjectSummary {
  isOwner: boolean;
  payload: CloudProjectPayload;
}

/** Converts any Croatian project title into a clean URL slug (e.g. "Vila Diklo (S+P+1)" -> "vila-diklo-s-p-1") */
export function slugifyProjectTitle(raw: string): string {
  const croMap: Record<string, string> = {
    č: 'c',
    ć: 'c',
    ž: 'z',
    š: 's',
    đ: 'dj',
    Č: 'c',
    Ć: 'c',
    Ž: 'z',
    Š: 's',
    Đ: 'dj',
  };
  const clean = raw
    .replace(/[čćžšđČĆŽŠĐ]/g, (ch) => croMap[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean.length >= 3 ? clean : 'projekt-zadar';
}

/** Extracts short project slug from pathname like "/p/vila-diklo" -> "vila-diklo" */
export function extractShortLinkSlugFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/p\/([a-z0-9][a-z0-9-]{1,62}[a-z0-9])\/?$/i);
  return m ? m[1].toLowerCase() : null;
}

/** Builds clean public short URL (e.g. https://katastargradevina.antic-mate.workers.dev/p/vila-diklo) */
export function buildShortPublicUrl(slug: string, origin?: string): string {
  const base = (origin || (typeof window !== 'undefined' ? window.location.origin : 'https://katastargradevina.antic-mate.workers.dev')).replace(/\/+$/, '');
  return `${base}/p/${slug}`;
}

/** Pure deterministic fallback hash when crypto.subtle is unavailable (e.g. non-HTTPS LAN preview) */
function fallbackHexHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0') +
    ((h1 + h2) >>> 0).toString(16).padStart(8, '0')
  );
}

/** Derives a privacy-preserving SHA-256 ownerHash from account label (email/name) + secret sync PIN/passphrase */
export async function deriveOwnerHash(accountLabel: string, secretKey: string): Promise<string> {
  const normalized = `struktura3d:v1:${accountLabel.trim().toLowerCase()}::${secretKey.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return fallbackHexHash(normalized);
}

export function loadCloudAccount(): CloudAccount | null {
  try {
    const raw = window.localStorage.getItem(CLOUD_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudAccount>;
    if (parsed && typeof parsed.label === 'string' && typeof parsed.ownerHash === 'string' && parsed.ownerHash.length >= 16) {
      return {
        label: parsed.label,
        ownerHash: parsed.ownerHash,
        connectedAt: parsed.connectedAt ?? Date.now(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveCloudAccount(account: CloudAccount): void {
  try {
    window.localStorage.setItem(CLOUD_ACCOUNT_KEY, JSON.stringify(account));
  } catch {
    // ignore
  }
}

export function clearCloudAccount(): void {
  try {
    window.localStorage.removeItem(CLOUD_ACCOUNT_KEY);
  } catch {
    // ignore
  }
}

/** Ensures a valid CloudAccount exists (creates an instant device-linked workspace key if user wants 1-click short link!) */
export async function ensureCloudAccountForQuickShare(): Promise<CloudAccount> {
  const existing = loadCloudAccount();
  if (existing) return existing;
  const randomKey = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const hash = await deriveOwnerHash('quick-share', randomKey);
  const acc: CloudAccount = {
    label: 'Brzi uređaj',
    ownerHash: hash,
    connectedAt: Date.now(),
  };
  saveCloudAccount(acc);
  return acc;
}

async function parseApiJson<T>(res: Response, fallbackErr: string): Promise<T> {
  const ct = res.headers.get('content-type') ?? '';
  const text = await res.text();
  if (!ct.toLowerCase().includes('application/json')) {
    throw new Error(
      'Cloudflare D1 API nije dostupan u lokalnom dev modu — otvori live web link za Cloud sinkronizaciju i kratke /p/... linkove.',
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(fallbackErr);
  }
}

export async function listCloudProjects(ownerHash: string): Promise<CloudProjectSummary[]> {
  const res = await fetch('/api/projects', {
    method: 'GET',
    headers: { 'X-Owner-Hash': ownerHash },
  });
  const data = await parseApiJson<{ projects?: CloudProjectSummary[]; error?: string }>(
    res,
    'Ne mogu učitati Cloud projekte.',
  );
  if (!res.ok) {
    throw new Error(data.error || 'Ne mogu učitati Cloud projekte.');
  }
  return data.projects ?? [];
}

export async function saveCloudProject(params: {
  ownerHash: string;
  ownerLabel: string;
  slug?: string;
  strictSlug?: boolean;
  title: string;
  locationLabel: string;
  buildingType: string;
  grossAreaM2: number;
  totalEur: number;
  isPublic: boolean;
  presentationMode: boolean;
  senderNote: string;
  payload: CloudProjectPayload;
}): Promise<{ slug: string; shortPath: string; updated: boolean; views: number; updatedAt: number }> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Owner-Hash': params.ownerHash,
    },
    body: JSON.stringify({
      slug: params.slug,
      strictSlug: params.strictSlug,
      ownerLabel: params.ownerLabel,
      title: params.title,
      locationLabel: params.locationLabel,
      buildingType: params.buildingType,
      grossAreaM2: params.grossAreaM2,
      totalEur: params.totalEur,
      isPublic: params.isPublic,
      presentationMode: params.presentationMode,
      senderNote: params.senderNote,
      payload: params.payload,
    }),
  });
  const data = await parseApiJson<{
    slug?: string;
    shortPath?: string;
    updated?: boolean;
    views?: number;
    updatedAt?: number;
    error?: string;
  }>(res, 'Neuspješno spremanje u Cloud.');
  if (!res.ok || !data.slug) {
    throw new Error(data.error || 'Neuspješno spremanje u Cloud.');
  }
  return {
    slug: data.slug,
    shortPath: data.shortPath ?? `/p/${data.slug}`,
    updated: Boolean(data.updated),
    views: data.views ?? 0,
    updatedAt: data.updatedAt ?? Date.now(),
  };
}

export async function fetchCloudProjectBySlug(
  slug: string,
  ownerHash?: string,
): Promise<CloudProjectFull> {
  const headers: Record<string, string> = {};
  if (ownerHash) headers['X-Owner-Hash'] = ownerHash;
  const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, {
    method: 'GET',
    headers,
  });
  const data = await parseApiJson<{ project?: CloudProjectFull; error?: string }>(
    res,
    `Projekt "/p/${slug}" nije pronađen.`,
  );
  if (!res.ok || !data.project) {
    throw new Error(data.error || `Projekt "/p/${slug}" nije pronađen.`);
  }
  return data.project;
}

export async function deleteCloudProject(slug: string, ownerHash: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: { 'X-Owner-Hash': ownerHash },
  });
  const data = await parseApiJson<{ ok?: boolean; error?: string }>(
    res,
    'Neuspješno brisanje Cloud projekta.',
  );
  if (!res.ok) {
    throw new Error(data.error || 'Neuspješno brisanje Cloud projekta.');
  }
}
