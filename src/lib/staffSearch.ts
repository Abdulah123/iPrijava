import type { StaffUser } from '../types/iprijava';

function normalizePhoneTokens(val: string): string {
  return val.replace(/[\s\-().]/g, '').toLowerCase();
}

export function normalizePhoneNumber(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[\s\-().]+/g, '');
  return compact.length > 0 ? compact : null;
}

const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

export function validateOptionalPhoneNumber(
  val: string | null | undefined
): { ok: true; value: string | null } | { ok: false; error: string } {
  const normalized = normalizePhoneNumber(val);
  if (normalized === null) {
    return { ok: true, value: null };
  }
  if (!E164_PHONE_REGEX.test(normalized)) {
    return {
      ok: false,
      error:
        'Phone number must be in international format starting with + and country code (e.g. +387 61 000 000).',
    };
  }
  return { ok: true, value: normalized };
}

export function matchesStaffSearch(user: StaffUser, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (user.full_name.toLowerCase().includes(q)) return true;
  if (user.email.toLowerCase().includes(q)) return true;
  const phone = (user.phone_number ?? '').trim();
  if (!phone) return false;
  if (phone.toLowerCase().includes(q)) return true;
  const phoneQuery = normalizePhoneTokens(q);
  return phoneQuery.length > 0 && normalizePhoneTokens(phone).includes(phoneQuery);
}
