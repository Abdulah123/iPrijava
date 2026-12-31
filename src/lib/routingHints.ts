import type { Department, DepartmentCatalogItem } from '../types/iprijava';

export interface EffectiveDepartmentHints {
  effectiveDescription: string;
  effectiveKeywords: string;
  effectiveKeywordChips: string[];
  isOverride: boolean;
  hasAnyHint: boolean;
}

/**
 * Normalizes a department description hint before persisting.
 * Trims surrounding whitespace and returns null when blank.
 */
export function normalizeDescriptionHint(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalizes comma-separated routing keywords before persisting:
 * lowercase, trimmed, comma-separated, deduplicated (preserving first-seen order).
 * Returns null if blank.
 */
export function normalizeRoutingKeywords(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const seen = new Set<string>();
  const tokens: string[] = [];

  for (const part of raw.split(',')) {
    const token = part.trim().toLowerCase();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
  }

  return tokens.length > 0 ? tokens.join(', ') : null;
}

/**
 * Parses a comma-separated routing_keywords string into compact normalized chips.
 */
export function parseRoutingKeywordChips(raw: string | null | undefined): string[] {
  const normalized = normalizeRoutingKeywords(raw);
  if (!normalized) return [];
  return normalized.split(',').map((k) => k.trim()).filter(Boolean);
}

/**
 * Finds the matching catalog item for a per-hotel department row.
 * Prefers catalog_department_id, falling back to case-insensitive name match for legacy rows.
 */
export function findCatalogForDepartment(
  department: Pick<Department, 'catalog_department_id' | 'catalog_id' | 'name'>,
  catalog: DepartmentCatalogItem[]
): DepartmentCatalogItem | null {
  const catalogId = department.catalog_department_id ?? department.catalog_id ?? null;
  if (catalogId !== null && catalogId !== undefined) {
    const byId = catalog.find((c) => c.id === catalogId);
    if (byId) return byId;
  }
  const cleanName = department.name.trim().toLowerCase();
  if (!cleanName) return null;
  return catalog.find((c) => c.name.trim().toLowerCase() === cleanName) ?? null;
}

/**
 * Resolves two-tier effective routing hints for a hotel department row.
 */
export function resolveEffectiveDepartmentHints(
  department: Pick<Department, 'description' | 'routing_keywords'>,
  catalog: Pick<DepartmentCatalogItem, 'description' | 'routing_keywords'> | null | undefined
): EffectiveDepartmentHints {
  const deptDesc = normalizeDescriptionHint(department.description);
  const deptKeywords = normalizeRoutingKeywords(department.routing_keywords);
  const catDesc = normalizeDescriptionHint(catalog?.description);
  const catKeywords = normalizeRoutingKeywords(catalog?.routing_keywords);

  const effectiveDescription = deptDesc ?? catDesc ?? '';
  const effectiveKeywords = deptKeywords ?? catKeywords ?? '';
  const effectiveKeywordChips = parseRoutingKeywordChips(effectiveKeywords);
  const isOverride = Boolean(deptDesc || deptKeywords);
  const hasAnyHint = Boolean(effectiveDescription || effectiveKeywordChips.length > 0);

  return {
    effectiveDescription,
    effectiveKeywords,
    effectiveKeywordChips,
    isOverride,
    hasAnyHint,
  };
}
