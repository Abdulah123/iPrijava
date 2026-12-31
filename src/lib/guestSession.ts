export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface GuestSessionRecord {
  sessionId: string;
  startedAt: number;
}

function generateUuidV4Fallback(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateGuestSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return generateUuidV4Fallback();
}

export function getGuestSessionStorageKey(
  hotelId: string | number,
  roomNumber: string
): string {
  const cleanHotel = String(hotelId).trim();
  const cleanRoom = roomNumber.trim();
  return `iprijava_session_${cleanHotel}_${cleanRoom}`;
}

function readStoredSession(
  key: string,
  storage?: Pick<Storage, 'getItem'> | null
): GuestSessionRecord | null {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!target) return null;
    const raw = target.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestSessionRecord>;
    if (
      typeof parsed?.sessionId === 'string' &&
      parsed.sessionId.trim().length > 0 &&
      typeof parsed?.startedAt === 'number' &&
      Number.isFinite(parsed.startedAt) &&
      parsed.startedAt > 0
    ) {
      return {
        sessionId: parsed.sessionId.trim(),
        startedAt: parsed.startedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredSession(
  key: string,
  record: GuestSessionRecord,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!target) return;
    target.setItem(key, JSON.stringify(record));
  } catch {
    // Ignore storage write errors (e.g. private browsing quota)
  }
}

export function isGuestSessionExpired(
  startedAt: number,
  now = Date.now()
): boolean {
  if (!Number.isFinite(startedAt) || startedAt <= 0) return true;
  if (startedAt > now + 60_000) return true;
  return now - startedAt >= THIRTY_DAYS_MS;
}

export function getOrCreateGuestSession(
  hotelId: string | number,
  roomNumber: string,
  options?: {
    now?: number;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  }
): GuestSessionRecord {
  const now = options?.now ?? Date.now();
  const key = getGuestSessionStorageKey(hotelId, roomNumber);
  const existing = readStoredSession(key, options?.storage);

  if (existing && !isGuestSessionExpired(existing.startedAt, now)) {
    return existing;
  }

  const fresh: GuestSessionRecord = {
    sessionId: generateGuestSessionId(),
    startedAt: now,
  };
  writeStoredSession(key, fresh, options?.storage);
  return fresh;
}

export function rotateGuestSession(
  hotelId: string | number,
  roomNumber: string,
  options?: {
    now?: number;
    storage?: Pick<Storage, 'setItem'> | null;
  }
): GuestSessionRecord {
  const now = options?.now ?? Date.now();
  const key = getGuestSessionStorageKey(hotelId, roomNumber);
  const fresh: GuestSessionRecord = {
    sessionId: generateGuestSessionId(),
    startedAt: now,
  };
  writeStoredSession(key, fresh, options?.storage);
  return fresh;
}

export function persistGuestSessionId(
  hotelId: string | number,
  roomNumber: string,
  sessionId: string,
  options?: {
    now?: number;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  }
): GuestSessionRecord {
  const cleanId = sessionId.trim();
  const now = options?.now ?? Date.now();
  if (!cleanId) {
    return getOrCreateGuestSession(hotelId, roomNumber, options);
  }
  const key = getGuestSessionStorageKey(hotelId, roomNumber);
  const existing = readStoredSession(key, options?.storage);
  const startedAt =
    existing && !isGuestSessionExpired(existing.startedAt, now)
      ? existing.startedAt
      : now;
  const record: GuestSessionRecord = {
    sessionId: cleanId,
    startedAt,
  };
  writeStoredSession(key, record, options?.storage);
  return record;
}
