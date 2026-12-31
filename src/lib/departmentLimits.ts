import type { Department, DepartmentCatalogItem, Hotel } from '../types/iprijava';

export const SYSTEM_RECEPTION_DEPARTMENT_NAME = 'Recepcija';

export const SYSTEM_RECEPTION_DEFAULT_DESCRIPTION =
  'Recepcija i pult za prijem gostiju (sistemski odjel za upite, prijave/odjave i pregled stanja zahtjeva).';

export const SYSTEM_RECEPTION_DEFAULT_KEYWORDS =
  'recepcija, reception, front desk, check-in, check-out, prijava, odjava, ključ, key, kartica';

type DepartmentLike =
  | Pick<Department, 'name' | 'counts_toward_limit' | 'is_system_default'>
  | Pick<DepartmentCatalogItem, 'name' | 'counts_toward_limit' | 'is_system_default'>;

export function isReceptionDepartmentName(name: string | null | undefined): boolean {
  const normalized = String(name ?? '').trim().toLowerCase();
  return normalized === 'recepcija' || normalized === 'reception';
}

export function isExemptDepartment(dept: DepartmentLike | null | undefined): boolean {
  if (!dept) return false;
  if (dept.counts_toward_limit === false || dept.is_system_default === true) {
    return true;
  }
  return isReceptionDepartmentName(dept.name);
}

export function isCountableDepartment(dept: DepartmentLike | null | undefined): boolean {
  return !isExemptDepartment(dept);
}

export interface DepartmentQuotaSummary {
  countableDepartments: Department[];
  activeCountableDepartments: Department[];
  exemptDepartments: Department[];
  activeCount: number;
  isLimited: boolean;
  maxLimit: number;
  limitReached: boolean;
  percentUsed: number;
}

export function computeDepartmentQuotaSummary(
  hotelDepartments: Department[],
  hotel?: Pick<Hotel, 'department_access_mode' | 'max_departments_limit'> | null
): DepartmentQuotaSummary {
  const countableDepartments = hotelDepartments.filter(isCountableDepartment);
  const activeCountableDepartments = countableDepartments.filter((d) => d.is_active);
  const exemptDepartments = hotelDepartments.filter(isExemptDepartment);
  const activeCount = activeCountableDepartments.length;
  const isLimited = hotel?.department_access_mode === 'limited';
  const maxLimit = Math.max(0, Number(hotel?.max_departments_limit ?? 0));
  const limitReached = isLimited && activeCount >= maxLimit;
  const percentUsed =
    isLimited && maxLimit > 0
      ? Math.min(100, Math.round((activeCount / maxLimit) * 100))
      : 0;

  return {
    countableDepartments,
    activeCountableDepartments,
    exemptDepartments,
    activeCount,
    isLimited,
    maxLimit,
    limitReached,
    percentUsed,
  };
}

export function isHotelDepartmentLimitReached(
  hotelDepartments: Department[],
  hotel?: Pick<Hotel, 'department_access_mode' | 'max_departments_limit'> | null
): boolean {
  return computeDepartmentQuotaSummary(hotelDepartments, hotel).limitReached;
}
