import type { RagAccessMode } from '../types/iprijava';

export interface RagVisibilitySummary<T extends { is_active?: boolean }> {
  visibleEntries: T[];
  activeCount: number;
  hiddenCount: number;
  totalCount: number;
  isLimited: boolean;
  maxLimit: number;
  limitReached: boolean;
  percentUsed: number;
}

export function computeRagVisibility<T extends { is_active?: boolean }>(
  entries: T[],
  ragAccessMode: RagAccessMode | undefined,
  maxRagLimit: number | undefined
): RagVisibilitySummary<T> {
  const isLimited = ragAccessMode === 'limited';
  const maxLimit = Math.max(0, Number.isFinite(Number(maxRagLimit)) ? Number(maxRagLimit) : 15);
  const totalCount = entries.length;

  if (!isLimited) {
    return {
      visibleEntries: entries,
      activeCount: totalCount,
      hiddenCount: 0,
      totalCount,
      isLimited: false,
      maxLimit,
      limitReached: false,
      percentUsed: 0,
    };
  }

  const visibleEntries = entries.filter((entry) => entry.is_active !== false).slice(0, maxLimit);
  const activeCount = visibleEntries.length;
  const hiddenCount = Math.max(0, totalCount - activeCount);
  const limitReached = activeCount >= maxLimit;
  const percentUsed =
    maxLimit > 0 ? Math.min(100, Math.round((activeCount / maxLimit) * 100)) : 100;

  return {
    visibleEntries,
    activeCount,
    hiddenCount,
    totalCount,
    isLimited: true,
    maxLimit,
    limitReached,
    percentUsed,
  };
}
