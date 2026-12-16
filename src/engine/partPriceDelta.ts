import { computeBom } from './bom';
import { evaluateStructure } from './structural';
import type { BuildingConfig, StructuralReport } from '../types/building';

/**
 * Computes exact turnkey BOM price delta (EUR, incl. VAT) for any candidate BuildingConfig patch,
 * Porsche Configurator style (+4.200 € / -1.850 €).
 */
export function computeConfigPriceDeltaEur(
  baseConfig: BuildingConfig,
  baseStructural: StructuralReport,
  patch: Partial<BuildingConfig>,
): number {
  const baseBom = computeBom(baseConfig, baseStructural);
  const nextConfig: BuildingConfig = { ...baseConfig, ...patch };
  // Re-evaluate structural only when geometry/structural keys change, otherwise reuse for speed
  const needsStruct =
    patch.floors !== undefined ||
    patch.widthM !== undefined ||
    patch.lengthM !== undefined ||
    patch.masonry !== undefined ||
    patch.slabType !== undefined ||
    patch.roofShape !== undefined ||
    patch.hasGarage !== undefined ||
    patch.hasBalcony !== undefined;
  const nextStruct = needsStruct ? evaluateStructure(nextConfig) : baseStructural;
  const nextBom = computeBom(nextConfig, nextStruct);
  return Math.round(nextBom.grandTotalEur - baseBom.grandTotalEur);
}

/** Formats a price delta cleanly as "+4.200 €", "-1.850 €", or "0 €" */
export function formatPriceDeltaEur(deltaEur: number): string {
  const rounded = Math.round(deltaEur / 10) * 10;
  if (Math.abs(rounded) < 10) return '0 €';
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toLocaleString('hr-HR')} €`;
}
