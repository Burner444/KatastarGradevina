import { BUILDING_PRESETS } from '../data/presets';
import type { BuildingConfig } from '../types/building';

export interface SavedProject {
  id: string;
  name: string;
  savedAt: string;
  updatedAt: string;
  config: BuildingConfig;
}

const STORAGE_KEY = 'struktura3d.saved_projects.v1';

export function loadSavedProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is SavedProject =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && p.config),
    );
  } catch {
    return [];
  }
}

function persistProjects(projects: SavedProject[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function upsertSavedProject(
  name: string,
  config: BuildingConfig,
  existingId?: string,
): { projects: SavedProject[]; saved: SavedProject } {
  const current = loadSavedProjects();
  const now = new Date().toISOString();
  const cleanName = name.trim() || config.projectName || 'Bez naziva';
  const clonedConfig: BuildingConfig = {
    ...structuredClone(config),
    projectName: cleanName,
  };

  if (existingId) {
    const idx = current.findIndex((p) => p.id === existingId);
    if (idx !== -1) {
      const updated: SavedProject = {
        ...current[idx],
        name: cleanName,
        updatedAt: now,
        config: clonedConfig,
      };
      const next = [...current];
      next[idx] = updated;
      persistProjects(next);
      return { projects: next, saved: updated };
    }
  }

  const created: SavedProject = {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    savedAt: now,
    updatedAt: now,
    config: clonedConfig,
  };
  const next = [created, ...current];
  persistProjects(next);
  return { projects: next, saved: created };
}

export function deleteSavedProject(id: string): SavedProject[] {
  const next = loadSavedProjects().filter((p) => p.id !== id);
  persistProjects(next);
  return next;
}

export function duplicateSavedProject(id: string): SavedProject[] {
  const current = loadSavedProjects();
  const src = current.find((p) => p.id === id);
  if (!src) return current;
  const now = new Date().toISOString();
  const copy: SavedProject = {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${src.name} (kopija)`,
    savedAt: now,
    updatedAt: now,
    config: {
      ...structuredClone(src.config),
      projectName: `${src.name} (kopija)`,
    },
  };
  const next = [copy, ...current];
  persistProjects(next);
  return next;
}

/**
 * Parses either a full STRUKTURA 3D exported JSON specification (`{ config: ... }`)
 * or a raw BuildingConfig JSON object, safely merging with base defaults for missing fields.
 */
export function parseImportedProjectJson(rawText: string): {
  config: BuildingConfig;
  name: string;
} | null {
  try {
    const parsed = JSON.parse(rawText);
    const candidate = parsed?.config && typeof parsed.config === 'object' ? parsed.config : parsed;
    if (
      !candidate ||
      typeof candidate.widthM !== 'number' ||
      typeof candidate.lengthM !== 'number' ||
      typeof candidate.masonry !== 'string'
    ) {
      return null;
    }
    const base = structuredClone(BUILDING_PRESETS.house.config);
    const merged: BuildingConfig = {
      ...base,
      ...candidate,
      floorplan: candidate.floorplan ?? base.floorplan,
    };
    return {
      config: merged,
      name: typeof merged.projectName === 'string' && merged.projectName.trim()
        ? merged.projectName.trim()
        : 'Uvezeni projekt',
    };
  } catch {
    return null;
  }
}
