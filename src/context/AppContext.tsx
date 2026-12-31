import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { deduplicateAuditLogs, isMatchingTriggerLog } from '../lib/auditUtils';
import {
  SYSTEM_RECEPTION_DEFAULT_DESCRIPTION,
  SYSTEM_RECEPTION_DEFAULT_KEYWORDS,
  SYSTEM_RECEPTION_DEPARTMENT_NAME,
  computeDepartmentQuotaSummary,
  isCountableDepartment,
  isExemptDepartment,
  isReceptionDepartmentName,
} from '../lib/departmentLimits';
import { THIRTY_DAYS_MS } from '../lib/guestSession';
import {
  normalizeDescriptionHint,
  normalizeRoutingKeywords,
} from '../lib/routingHints';
import {
  getLocalDayIsoBounds,
  normalizeRoomChatMessage,
  type RoomChatMessage,
} from '../lib/roomChatHistory';
import {
  normalizePhoneNumber,
  validateOptionalPhoneNumber,
} from '../lib/staffSearch';
import {
  clearInitialRecoveryUrlSnapshot,
  getEnvConfig,
  getSupabaseClient,
  initialRecoveryUrlSnapshot,
  isN8nConfigured,
  isRecoveryCallbackUrl,
  isSupabaseConfigured,
  resolveN8nChatHistoryUrl,
  saveEnvConfig,
} from '../lib/supabase';
import type {
  AuditLog,
  ChatMessage,
  Department,
  DepartmentCatalogItem,
  EnvIntegrationConfig,
  Hotel,
  HotelRagKnowledge,
  Room,
  RoomServiceMenuItem,
  StaffUser,
  Ticket,
  TicketNote,
  TicketNoteAuthorRole,
  TicketPriority,
  TicketStatus,
} from '../types/iprijava';

interface AppState {
  hotels: Hotel[];
  departmentCatalog: DepartmentCatalogItem[];
  departments: Department[];
  users: StaffUser[];
  tickets: Ticket[];
  ticketNotes: TicketNote[];
  ragKnowledge: HotelRagKnowledge[];
  roomServiceMenu: RoomServiceMenuItem[];
  rooms: Room[];
  auditLogs: AuditLog[];
}

interface CreateUserPayload {
  full_name: string;
  email: string;
  phone_number?: string | null;
  password?: string;
  role: StaffUser['role'];
  hotel_id: number | null;
  assigned_departments: number[];
  must_change_password?: boolean;
}

export type RealtimeStatus = 'connecting' | 'live' | 'polling';

export type SyncTable =
  | 'hotels'
  | 'department_catalog'
  | 'departments'
  | 'users'
  | 'tickets'
  | 'ticket_notes'
  | 'hotel_rag_knowledge'
  | 'room_service_menu'
  | 'rooms'
  | 'audit_logs';

interface AppContextValue extends AppState {
  envConfig: EnvIntegrationConfig;
  updateEnvConfig: (cfg: EnvIntegrationConfig) => void;
  supabaseReady: boolean;
  n8nReady: boolean;
  isLoadingLive: boolean;
  isBackgroundSyncing: boolean;
  realtimeStatus: RealtimeStatus;
  liveError: string | null;
  lastSyncedAt: string | null;
  refreshLiveData: () => Promise<void>;
  loadGuestHotelData: (hotelIdOrSlug?: number | string) => Promise<{ ok: boolean; error?: string; hotelsCount: number }>;
  guestHotelAdminStatus: Record<number, 'active' | 'inactive' | 'unknown'>;
  guestRoomsChecked: Record<number, boolean>;
  currentUser: StaffUser | null;
  authChecking: boolean;
  authError: string | null;
  isPasswordRecoverySession: boolean;
  clearAuthError: () => void;
  clearPasswordRecoverySession: () => void;
  loginWithEmail: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; user?: StaffUser }>;
  completeFirstSignInPasswordChange: (
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string; user?: StaffUser }>;
  logout: (reason?: string) => Promise<void>;
  // Hotels
  createHotel: (
    payload: Omit<Hotel, 'id' | 'created_at' | 'is_active'> & { is_active?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  updateHotel: (
    id: number,
    updates: Partial<Omit<Hotel, 'id' | 'created_at'>>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteHotel: (id: number) => Promise<{ ok: boolean; error?: string }>;
  // Global Department Catalog (Super Admin)
  departmentCatalogLoaded: boolean;
  addGlobalDepartment: (
    name: string
  ) => Promise<{ ok: boolean; error?: string; item?: DepartmentCatalogItem }>;
  renameGlobalDepartment: (
    id: number,
    newName: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateGlobalDepartmentDefaults: (
    id: number,
    payload: { description: string | null; routing_keywords: string | null }
  ) => Promise<{ ok: boolean; error?: string; item?: DepartmentCatalogItem }>;
  applyCatalogDefaultsToBlankHotelDepartments: (
    catalogId: number
  ) => Promise<{ ok: boolean; updatedCount: number; error?: string }>;
  deleteGlobalDepartment: (id: number) => Promise<{ ok: boolean; error?: string }>;
  // Departments (per-hotel rows in public.departments)
  toggleHotelDepartment: (
    hotelId: number,
    deptName: string,
    nextActive: boolean,
    catalogDepartmentId?: number | null
  ) => Promise<void>;
  createDepartment: (
    hotelId: number,
    name: string,
    catalogDepartmentId?: number | null
  ) => Promise<void>;
  updateDepartmentRoutingHints: (
    departmentId: number,
    payload: { description: string | null; routing_keywords: string | null }
  ) => Promise<{ ok: boolean; error?: string; department?: Department }>;
  // Users
  createUser: (payload: CreateUserPayload) => Promise<{ ok: boolean; error?: string }>;
  updateUser: (
    id: string,
    updates: Partial<
      Pick<
        StaffUser,
        'full_name' | 'email' | 'phone_number' | 'role' | 'hotel_id' | 'assigned_departments'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  deactivateUser: (id: string) => Promise<{ ok: boolean; error?: string }>;
  reactivateUser: (id: string) => Promise<{ ok: boolean; error?: string }>;
  deleteUser: (id: string) => Promise<{ ok: boolean; error?: string }>;
  // Tickets
  createTicket: (payload: {
    hotel_id: number;
    department_id: number | null;
    room_number: string;
    original_guest_message: string;
    bosnian_croatian_summary: string;
    guest_language?: string;
    priority: TicketPriority;
    status?: TicketStatus;
    assigned_worker_id?: string | null;
  }) => Promise<{ ok: boolean; ticket?: Ticket; error?: string }>;
  updateTicket: (
    id: string,
    updates: Partial<
      Pick<
        Ticket,
        | 'hotel_id'
        | 'department_id'
        | 'room_number'
        | 'original_guest_message'
        | 'bosnian_croatian_summary'
        | 'guest_language'
        | 'priority'
        | 'status'
        | 'assigned_worker_id'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteTicket: (id: string) => Promise<void>;
  assignTicket: (id: string, workerId: string | null) => Promise<void>;
  updateTicketStatus: (
    id: string,
    status: TicketStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchTicketNotes: (
    ticketId: string
  ) => Promise<{ ok: boolean; notes: TicketNote[]; error?: string }>;
  addTicketNote: (payload: {
    ticket: Ticket;
    noteText: string;
  }) => Promise<{ ok: boolean; note?: TicketNote; error?: string }>;
  // RAG Knowledge
  createRagEntry: (
    payload: Omit<HotelRagKnowledge, 'id' | 'updated_at' | 'is_active'> & {
      is_active?: boolean;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  updateRagEntry: (
    id: string,
    updates: Partial<Pick<HotelRagKnowledge, 'category' | 'title' | 'content'>>
  ) => Promise<void>;
  deleteRagEntry: (id: string) => Promise<void>;
  // Room Service Menu
  createMenuItem: (payload: Omit<RoomServiceMenuItem, 'id' | 'updated_at'>) => Promise<void>;
  updateMenuItem: (
    id: string,
    updates: Partial<Pick<RoomServiceMenuItem, 'item_name' | 'description' | 'category' | 'price_bam' | 'is_available'>>
  ) => Promise<void>;
  deleteMenuItem: (id: string) => Promise<void>;
  // Rooms & QR Links
  createRoom: (payload: {
    hotel_id: number;
    room_number: string;
    floor?: string | null;
    is_active?: boolean;
  }) => Promise<{ ok: boolean; error?: string; room?: Room }>;
  createRoomRange: (payload: {
    hotel_id: number;
    start: number;
    end: number;
    floor?: string | null;
    is_active?: boolean;
  }) => Promise<{ ok: boolean; error?: string; createdCount: number; skippedCount: number }>;
  toggleRoomActive: (id: string, nextActive: boolean) => Promise<{ ok: boolean; error?: string }>;
  deleteRoom: (id: string) => Promise<{ ok: boolean; error?: string }>;
  // Guest Chat
  fetchGuestChatHistory: (params: {
    hotelId: string;
    roomNumber: string;
    sessionId: string;
    limit?: number;
    signal?: AbortSignal;
  }) => Promise<{ messages: ChatMessage[] }>;
  sendGuestChatMessage: (params: {
    hotelId: string;
    roomNumber: string;
    message: string;
    sessionId: string;
  }) => Promise<{ reply: string; sessionId?: string }>;
  // Admin Room Chat History (gated by hotels.can_view_chat_history)
  fetchRoomChatMessages: (params: {
    hotelId: number;
    roomNumber: string;
    date?: string | null;
    allDates?: boolean;
  }) => Promise<{ ok: boolean; messages: RoomChatMessage[]; error?: string }>;
  // Audit helpers
  recordAuditEvent: (
    entry: Omit<AuditLog, 'id' | 'created_at' | 'actor_id' | 'actor_role'>
  ) => Promise<void>;
  refreshAuditLogs: () => Promise<void>;
}

export const DEACTIVATED_ACCOUNT_MESSAGE =
  'Vaš profil je deaktiviran. Molimo vas da kontaktirate administratora hotela ili sistemsku podršku.';

export const DELETED_ACCOUNT_MESSAGE =
  'This profile has been deleted and is no longer active.';

const STORAGE_USER_KEY = 'iprijava_current_user_v1';

const INACTIVE_DEPARTMENT_ACCESS_ERROR_BS =
  'Vaš dodijeljeni odjel trenutno nije aktivan. Obratite se administratoru hotela radi aktivacije ili ponovne dodjele odjela.';

const emptyState: AppState = {
  hotels: [],
  departmentCatalog: [],
  departments: [],
  users: [],
  tickets: [],
  ticketNotes: [],
  ragKnowledge: [],
  roomServiceMenu: [],
  rooms: [],
  auditLogs: [],
};

const AppContext = createContext<AppContextValue | null>(null);

function normalizeUser(raw: StaffUser): StaffUser {
  const rawStatus = raw.account_status;
  const account_status =
    rawStatus === 'deactivated'
      ? 'deactivated'
      : rawStatus === 'deleted'
      ? 'deleted'
      : 'active';
  const rawPhoneCandidate =
    typeof raw.phone_number === 'string'
      ? raw.phone_number
      : typeof (raw as unknown as { phone?: unknown }).phone === 'string'
      ? String((raw as unknown as { phone?: string }).phone)
      : '';
  const rawPhone = rawPhoneCandidate.trim();
  return {
    ...raw,
    phone_number: rawPhone || null,
    hotel_id: raw.hotel_id !== null && raw.hotel_id !== undefined ? Number(raw.hotel_id) : null,
    assigned_departments: Array.isArray(raw.assigned_departments)
      ? raw.assigned_departments.map((d) => Number(d))
      : [],
    must_change_password: Boolean(raw.must_change_password),
    account_status,
  };
}

function normalizeHotel(raw: Hotel): Hotel {
  return {
    ...raw,
    id: Number(raw.id),
    max_departments_limit: Number(raw.max_departments_limit ?? 10),
    allowed_departments: Array.isArray(raw.allowed_departments) ? raw.allowed_departments : [],
    room_access_mode: raw.room_access_mode === 'limited' ? 'limited' : 'full',
    max_rooms_limit: Number(raw.max_rooms_limit ?? 25),
    rag_access_mode: raw.rag_access_mode === 'limited' ? 'limited' : 'full',
    max_rag_limit: Math.max(0, Number(raw.max_rag_limit ?? 15)),
    can_view_chat_history: Boolean(raw.can_view_chat_history),
    is_active: raw.is_active !== false,
  };
}

interface DepartmentCatalogInsertPayload {
  name: string;
  description?: string | null;
  routing_keywords?: string | null;
  counts_toward_limit?: boolean;
  is_system_default?: boolean;
}

interface DepartmentInsertPayload {
  hotel_id: number;
  name: string;
  is_active: boolean;
  catalog_department_id: number | null;
  description?: string | null;
  routing_keywords?: string | null;
  counts_toward_limit?: boolean;
  is_system_default?: boolean;
}

function isMissingColumnError(
  error: { message?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /column .* does not exist/i.test(msg) ||
    /could not find the .* column/i.test(msg)
  );
}

function normalizeDepartmentCatalogItem(raw: DepartmentCatalogItem): DepartmentCatalogItem {
  const name = String(raw.name ?? '').trim();
  const fallbackReception = isReceptionDepartmentName(name);
  const isSystemDefault =
    raw.is_system_default !== undefined ? Boolean(raw.is_system_default) : fallbackReception;
  const countsTowardLimit =
    raw.counts_toward_limit !== undefined ? Boolean(raw.counts_toward_limit) : !isSystemDefault;
  return {
    ...raw,
    id: Number(raw.id),
    name,
    description: normalizeDescriptionHint(raw.description),
    routing_keywords: normalizeRoutingKeywords(raw.routing_keywords),
    counts_toward_limit: countsTowardLimit,
    is_system_default: isSystemDefault,
  };
}

function normalizeDepartment(raw: Department): Department {
  const rawCatalogId = raw.catalog_department_id ?? raw.catalog_id;
  const parsedCatalogId =
    rawCatalogId !== null && rawCatalogId !== undefined ? Number(rawCatalogId) : null;
  const name = String(raw.name ?? '').trim();
  const fallbackReception = isReceptionDepartmentName(name);
  const isSystemDefault =
    raw.is_system_default !== undefined ? Boolean(raw.is_system_default) : fallbackReception;
  const countsTowardLimit =
    raw.counts_toward_limit !== undefined ? Boolean(raw.counts_toward_limit) : !isSystemDefault;
  return {
    ...raw,
    id: Number(raw.id),
    hotel_id: Number(raw.hotel_id),
    name,
    is_active: Boolean(raw.is_active),
    catalog_department_id:
      parsedCatalogId !== null && Number.isFinite(parsedCatalogId) ? parsedCatalogId : null,
    description: normalizeDescriptionHint(raw.description),
    routing_keywords: normalizeRoutingKeywords(raw.routing_keywords),
    counts_toward_limit: countsTowardLimit,
    is_system_default: isSystemDefault,
  };
}

const TICKET_SELECT_COLUMNS =
  'id, ticket_number, ticket_code, hotel_id, room_number, department_id, assigned_worker_id, guest_language, original_guest_message, bosnian_croatian_summary, status, priority, created_at, updated_at';

function normalizeTicket(raw: Ticket): Ticket {
  const parsedTicketNumber =
    raw.ticket_number !== null && raw.ticket_number !== undefined && raw.ticket_number !== ('' as unknown)
      ? Number(raw.ticket_number)
      : null;
  const normalizedTicketCode =
    typeof raw.ticket_code === 'string' && raw.ticket_code.trim() !== ''
      ? raw.ticket_code.trim()
      : null;

  return {
    ...raw,
    ticket_number:
      parsedTicketNumber !== null && Number.isFinite(parsedTicketNumber)
        ? parsedTicketNumber
        : null,
    ticket_code: normalizedTicketCode,
    hotel_id: Number(raw.hotel_id),
    department_id: raw.department_id !== null && raw.department_id !== undefined ? Number(raw.department_id) : null,
  };
}

function normalizeRagEntry(raw: HotelRagKnowledge): HotelRagKnowledge {
  return {
    ...raw,
    hotel_id: Number(raw.hotel_id),
    is_active: raw.is_active !== false,
  };
}

const VALID_NOTE_AUTHOR_ROLES = new Set<TicketNoteAuthorRole>([
  'guest',
  'worker',
  'supervisor',
  'admin',
  'superadmin',
  'system',
]);

function normalizeTicketNote(raw: TicketNote): TicketNote {
  const rawRole = String(raw.author_role ?? 'system').toLowerCase() as TicketNoteAuthorRole;
  return {
    ...raw,
    id: String(raw.id),
    hotel_id: Number(raw.hotel_id),
    ticket_id: String(raw.ticket_id),
    department_id:
      raw.department_id !== null && raw.department_id !== undefined
        ? Number(raw.department_id)
        : null,
    author_role: VALID_NOTE_AUTHOR_ROLES.has(rawRole) ? rawRole : 'system',
    author_user_id: raw.author_user_id ? String(raw.author_user_id) : null,
    note_bosnian_croatian: String(raw.note_bosnian_croatian ?? ''),
    note_original:
      raw.note_original !== null &&
      raw.note_original !== undefined &&
      String(raw.note_original).trim() !== ''
        ? String(raw.note_original)
        : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeMenuItem(raw: RoomServiceMenuItem): RoomServiceMenuItem {
  return {
    ...raw,
    hotel_id: Number(raw.hotel_id),
    price_bam: Number(raw.price_bam ?? 0),
    category: raw.category || 'General',
  };
}

function normalizeRoom(raw: Room): Room {
  return {
    ...raw,
    id: String(raw.id),
    hotel_id: Number(raw.hotel_id),
    room_number: String(raw.room_number ?? '').trim(),
    floor: raw.floor !== null && raw.floor !== undefined && String(raw.floor).trim() !== '' ? String(raw.floor).trim() : null,
    is_active: Boolean(raw.is_active),
  };
}

function sortRooms(list: Room[]): Room[] {
  return [...list].sort((a, b) => {
    if (a.hotel_id !== b.hotel_id) return a.hotel_id - b.hotel_id;
    return a.room_number.localeCompare(b.room_number, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function formatDbErrorMessage(err: unknown, fallbackMessage: string): string {
  const enrichKnownDbError = (rawMessage: string, code?: unknown): string => {
    const codeStr = typeof code === 'string' ? code : '';
    if (codeStr === '42P01' || /relation ["']?users["']? does not exist/i.test(rawMessage)) {
      return 'Database RPC error (42P01: relation "users" does not exist): public.delete_managed_user references unqualified "users" with an empty search_path. Run supabase/migrations/20261227_fix_delete_managed_user.sql in the Supabase SQL Editor to qualify public.users and auth.users.';
    }
    return rawMessage;
  };

  if (err instanceof Error && err.message.trim()) {
    return enrichKnownDbError(err.message.trim());
  }
  if (err && typeof err === 'object') {
    const rec = err as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      error?: unknown;
    };
    const parts: string[] = [];
    if (typeof rec.message === 'string' && rec.message.trim()) {
      parts.push(rec.message.trim());
    } else if (typeof rec.error === 'string' && rec.error.trim()) {
      parts.push(rec.error.trim());
    }
    if (typeof rec.details === 'string' && rec.details.trim()) {
      parts.push(rec.details.trim());
    }
    if (parts.length > 0) {
      return enrichKnownDbError(parts.join(' — '), rec.code);
    }
  }
  return fallbackMessage;
}

async function extractEdgeFunctionError(
  error: unknown,
  data: unknown,
  fallbackMessage: string
): Promise<string> {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim()) {
      return record.error.trim();
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
  }

  if (error && typeof error === 'object') {
    const errObj = error as { message?: unknown; context?: unknown };
    if (errObj.context && typeof (errObj.context as Response).clone === 'function') {
      try {
        const res = (errObj.context as Response).clone();
        const text = await res.text();
        if (text.trim()) {
          try {
            const parsed = JSON.parse(text) as Record<string, unknown>;
            if (typeof parsed.error === 'string' && parsed.error.trim()) {
              return parsed.error.trim();
            }
            if (typeof parsed.message === 'string' && parsed.message.trim()) {
              return parsed.message.trim();
            }
          } catch {
            return text.trim();
          }
        }
      } catch {
        // ignore body read error and fall back to errObj.message
      }
    }
    if (typeof errObj.message === 'string' && errObj.message.trim()) {
      return errObj.message.trim();
    }
  }

  return fallbackMessage;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(emptyState);
  const [envConfig, setEnvConfig] = useState<EnvIntegrationConfig>(getEnvConfig);

  const [currentUser, setCurrentUser] = useState<StaffUser | null>(() => {
    try {
      localStorage.removeItem('iprijava_preview_state_v1');
      localStorage.removeItem('iprijava_data_mode_v1');
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      if (raw) return normalizeUser(JSON.parse(raw) as StaffUser);
    } catch {
      // ignore
    }
    return null;
  });

  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isPasswordRecoverySession, setIsPasswordRecoverySession] = useState<boolean>(() =>
    Boolean(
      initialRecoveryUrlSnapshot.hasImplicitRecoveryToken ||
        initialRecoveryUrlSnapshot.type === 'recovery'
    )
  );
  const [isLoadingLive, setIsLoadingLive] = useState(false);
  const [isBackgroundSyncing, setIsBackgroundSyncing] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [departmentCatalogLoaded, setDepartmentCatalogLoaded] = useState(false);
  const [guestHotelAdminStatus, setGuestHotelAdminStatus] = useState<
    Record<number, 'active' | 'inactive' | 'unknown'>
  >({});
  const [guestRoomsChecked, setGuestRoomsChecked] = useState<Record<number, boolean>>({});

  const isLoadingLiveRef = useRef(false);
  const isBackgroundSyncRef = useRef(false);
  const lastSyncedAtRef = useRef<string | null>(null);
  const pendingTempPasswordRef = useRef<string | null>(null);

  useEffect(() => {
    isLoadingLiveRef.current = isLoadingLive;
  }, [isLoadingLive]);

  useEffect(() => {
    isBackgroundSyncRef.current = isBackgroundSyncing;
  }, [isBackgroundSyncing]);

  useEffect(() => {
    lastSyncedAtRef.current = lastSyncedAt;
  }, [lastSyncedAt]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearPasswordRecoverySession = useCallback(() => {
    clearInitialRecoveryUrlSnapshot();
    setIsPasswordRecoverySession(false);
  }, []);

  const supabaseReady = isSupabaseConfigured(envConfig);
  const n8nReady = isN8nConfigured(envConfig);

  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(STORAGE_USER_KEY);
      }
    } catch {
      // ignore
    }
  }, [currentUser]);

  const updateEnvConfig = useCallback((cfg: EnvIntegrationConfig) => {
    saveEnvConfig(cfg);
    setEnvConfig(cfg);
  }, []);

  const currentUserRef = useRef<StaffUser | null>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const loadGuestHotelData = useCallback(
    async (
      hotelIdOrSlug?: number | string
    ): Promise<{ ok: boolean; error?: string; hotelsCount: number }> => {
      const client = getSupabaseClient();
      if (!client) return { ok: false, error: 'Supabase is not configured.', hotelsCount: 0 };
      try {
        const rawParam =
          hotelIdOrSlug !== undefined && hotelIdOrSlug !== null
            ? String(hotelIdOrSlug).trim()
            : '';
        const parsedId =
          rawParam !== '' && /^\d+$/.test(rawParam) ? Number(rawParam) : undefined;

        let hotelsRes =
          parsedId !== undefined && Number.isFinite(parsedId)
            ? await client.from('hotels').select('*').eq('id', parsedId)
            : await client.from('hotels').select('*').order('id', { ascending: true });

        // Fallback to public display columns if select('*') is restricted
        if (hotelsRes.error) {
          hotelsRes =
            parsedId !== undefined && Number.isFinite(parsedId)
              ? await client.from('hotels').select('id, name, address, is_active').eq('id', parsedId)
              : await client
                  .from('hotels')
                  .select('id, name, address, is_active')
                  .order('id', { ascending: true });
        }

        if (hotelsRes.error) {
          hotelsRes =
            parsedId !== undefined && Number.isFinite(parsedId)
              ? await client.from('hotels').select('id, name, address').eq('id', parsedId)
              : await client
                  .from('hotels')
                  .select('id, name, address')
                  .order('id', { ascending: true });
        }

        // If numeric ID lookup returned empty, fetch all accessible hotels as fallback
        if (!hotelsRes.error && (!hotelsRes.data || hotelsRes.data.length === 0) && parsedId !== undefined) {
          const allRes = await client.from('hotels').select('*').order('id', { ascending: true });
          if (!allRes.error && allRes.data && allRes.data.length > 0) {
            hotelsRes = allRes;
          }
        }

        const fetchedHotels: Hotel[] = hotelsRes.data
          ? (hotelsRes.data as Hotel[]).map((raw) =>
              normalizeHotel({
                ...raw,
                department_access_mode: raw.department_access_mode ?? 'full',
                max_departments_limit: raw.max_departments_limit ?? 4,
                allowed_departments: raw.allowed_departments ?? [],
                room_access_mode: raw.room_access_mode ?? 'full',
                max_rooms_limit: raw.max_rooms_limit ?? 25,
                rag_access_mode: raw.rag_access_mode ?? 'full',
                max_rag_limit: raw.max_rag_limit ?? 15,
                can_view_chat_history: Boolean(raw.can_view_chat_history),
                is_active: raw.is_active !== false,
                created_at: raw.created_at ?? new Date().toISOString(),
              })
            )
          : [];

        // Determine resolved numeric hotel ID for RAG, Room Service, Rooms, and Admin status queries
        let targetHotelId = parsedId;
        if (targetHotelId === undefined && rawParam && fetchedHotels.length > 0) {
          let decoded = rawParam;
          try {
            decoded = decodeURIComponent(rawParam);
          } catch {
            // keep rawParam
          }
          const normalizedDecoded = decoded.trim().toLowerCase();
          const slugify = (v: string) =>
            v
              .replace(/đ/g, 'd')
              .replace(/Đ/g, 'd')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '');
          const matched = fetchedHotels.find(
            (h) =>
              h.name.trim().toLowerCase() === normalizedDecoded ||
              slugify(h.name) === slugify(decoded)
          );
          if (matched) targetHotelId = matched.id;
        }

        const ragQuery =
          targetHotelId !== undefined && Number.isFinite(targetHotelId)
            ? client
                .from('hotel_rag_knowledge')
                .select('*')
                .eq('hotel_id', targetHotelId)
                .order('updated_at', { ascending: false })
            : client
                .from('hotel_rag_knowledge')
                .select('*')
                .order('updated_at', { ascending: false });
        const menuQuery =
          targetHotelId !== undefined && Number.isFinite(targetHotelId)
            ? client
                .from('room_service_menu')
                .select('*')
                .eq('hotel_id', targetHotelId)
                .order('category', { ascending: true })
            : client
                .from('room_service_menu')
                .select('*')
                .order('category', { ascending: true });

        const roomsQuery =
          targetHotelId !== undefined && Number.isFinite(targetHotelId)
            ? client
                .from('rooms')
                .select('*')
                .eq('hotel_id', targetHotelId)
                .order('room_number', { ascending: true })
            : Promise.resolve(null);

        const adminStatusQuery =
          targetHotelId !== undefined && Number.isFinite(targetHotelId)
            ? client
                .from('users')
                .select('id, role, account_status')
                .eq('hotel_id', targetHotelId)
                .eq('role', 'admin')
            : Promise.resolve(null);

        const [ragRes, menuRes, roomsRes, adminStatusRes] = await Promise.all([
          ragQuery,
          menuQuery,
          roomsQuery,
          adminStatusQuery,
        ]);

        if (targetHotelId !== undefined && Number.isFinite(targetHotelId)) {
          const resolvedId = targetHotelId;
          setGuestRoomsChecked((prev) => ({
            ...prev,
            [resolvedId]: Boolean(roomsRes && !roomsRes.error),
          }));

          if (adminStatusRes && !adminStatusRes.error && Array.isArray(adminStatusRes.data)) {
            const adminRows = adminStatusRes.data as Array<{
              id: string;
              role: string;
              account_status?: string | null;
            }>;
            const statusValue: 'active' | 'inactive' | 'unknown' =
              adminRows.length === 0
                ? 'unknown'
                : adminRows.some((a) => (a.account_status ?? 'active') === 'active')
                ? 'active'
                : 'inactive';
            setGuestHotelAdminStatus((prev) => ({ ...prev, [resolvedId]: statusValue }));
          } else {
            setGuestHotelAdminStatus((prev) => ({ ...prev, [resolvedId]: 'unknown' }));
          }
        }

        setState((prev) => {
          const mergedHotels =
            fetchedHotels.length > 0
              ? [
                  ...prev.hotels.filter((ph) => !fetchedHotels.some((fh) => fh.id === ph.id)),
                  ...fetchedHotels,
                ].sort((a, b) => a.id - b.id)
              : prev.hotels;

          let nextRooms = prev.rooms;
          if (
            targetHotelId !== undefined &&
            Number.isFinite(targetHotelId) &&
            roomsRes &&
            !roomsRes.error &&
            Array.isArray(roomsRes.data)
          ) {
            const fetchedHotelRooms = (roomsRes.data as Room[]).map(normalizeRoom);
            nextRooms = sortRooms([
              ...prev.rooms.filter((r) => r.hotel_id !== targetHotelId),
              ...fetchedHotelRooms,
            ]);
          }

          return {
            ...prev,
            hotels: mergedHotels,
            ragKnowledge: ragRes.data
              ? (ragRes.data as HotelRagKnowledge[]).map(normalizeRagEntry)
              : prev.ragKnowledge,
            roomServiceMenu: menuRes.data
              ? (menuRes.data as RoomServiceMenuItem[]).map(normalizeMenuItem)
              : prev.roomServiceMenu,
            rooms: nextRooms,
          };
        });
        setLastSyncedAt(new Date().toISOString());

        if (hotelsRes.error) {
          return { ok: false, error: hotelsRes.error.message, hotelsCount: fetchedHotels.length };
        }
        return { ok: true, hotelsCount: fetchedHotels.length };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to load hotel information.',
          hotelsCount: 0,
        };
      }
    },
    []
  );

  const refreshTables = useCallback(
    async (
      tables: SyncTable[],
      options?: { userOverride?: StaffUser | null; silent?: boolean }
    ) => {
      const client = getSupabaseClient();
      if (!client) return;

      const activeUser =
        options?.userOverride !== undefined ? options.userOverride : currentUserRef.current;

      if (!activeUser) {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/chat')) {
          await loadGuestHotelData();
        }
        return;
      }

      const uniqueTables = Array.from(new Set(tables));
      if (uniqueTables.length === 0) return;

      const isSilent = Boolean(options?.silent);
      if (isSilent) {
        setIsBackgroundSyncing(true);
      } else {
        setIsLoadingLive(true);
        setLiveError(null);
      }

      try {
        const isWorker = activeUser.role === 'worker';
        const isSupervisor = activeUser.role === 'supervisor';
        const isReception = activeUser.role === 'reception';
        const isSuperAdmin = activeUser.role === 'superadmin';
        const scopedHotelId = !isSuperAdmin && activeUser.hotel_id !== null ? activeUser.hotel_id : null;
        const canReadRag = isSuperAdmin || activeUser.role === 'admin';
        const canReadMenu = isSuperAdmin || activeUser.role === 'admin' || activeUser.role === 'supervisor';
        const canReadRooms =
          isSuperAdmin ||
          activeUser.role === 'admin' ||
          activeUser.role === 'supervisor' ||
          isReception;

        const wants = (t: SyncTable) => uniqueTables.includes(t);

        const hotelsPromise = wants('hotels')
          ? (scopedHotelId !== null
              ? client.from('hotels').select('*').eq('id', scopedHotelId).order('id', { ascending: true })
              : client.from('hotels').select('*').order('id', { ascending: true }))
          : Promise.resolve(null);

        const departmentCatalogPromise = wants('department_catalog')
          ? client.from('department_catalog').select('*').order('id', { ascending: true })
          : Promise.resolve(null);

        const deptsPromise = wants('departments')
          ? (scopedHotelId !== null
              ? client
                  .from('departments')
                  .select('*')
                  .eq('hotel_id', scopedHotelId)
                  .order('id', { ascending: true })
              : client
                  .from('departments')
                  .select('*')
                  .order('id', { ascending: true }))
          : Promise.resolve(null);

        const usersPromise =
          wants('users')
            ? isWorker && scopedHotelId !== null
              ? client
                  .from('users')
                  .select('*')
                  .eq('hotel_id', scopedHotelId)
                  .order('created_at', { ascending: true })
              : isWorker
              ? client.from('users').select('*').eq('id', activeUser.id).limit(1)
              : scopedHotelId !== null
              ? client
                  .from('users')
                  .select('*')
                  .eq('hotel_id', scopedHotelId)
                  .order('created_at', { ascending: true })
              : client.from('users').select('*').order('created_at', { ascending: true })
            : Promise.resolve(null);

        const ticketsPromise = wants('tickets')
          ? (scopedHotelId !== null
              ? client
                  .from('tickets')
                  .select(TICKET_SELECT_COLUMNS)
                  .eq('hotel_id', scopedHotelId)
                  .order('created_at', { ascending: false })
              : client
                  .from('tickets')
                  .select(TICKET_SELECT_COLUMNS)
                  .order('created_at', { ascending: false }))
          : Promise.resolve(null);

        const ticketNotesPromise = wants('ticket_notes')
          ? (scopedHotelId !== null
              ? client.from('ticket_notes').select('*').eq('hotel_id', scopedHotelId).order('created_at', { ascending: true })
              : client.from('ticket_notes').select('*').order('created_at', { ascending: true }))
          : Promise.resolve(null);

        const ragPromise =
          wants('hotel_rag_knowledge') && canReadRag
            ? (scopedHotelId !== null
                ? client
                    .from('hotel_rag_knowledge')
                    .select('*')
                    .eq('hotel_id', scopedHotelId)
                    .order('updated_at', { ascending: false })
                : client.from('hotel_rag_knowledge').select('*').order('updated_at', { ascending: false }))
            : Promise.resolve(null);

        const menuPromise =
          wants('room_service_menu') && canReadMenu
            ? (scopedHotelId !== null
                ? client
                    .from('room_service_menu')
                    .select('*')
                    .eq('hotel_id', scopedHotelId)
                    .order('category', { ascending: true })
                : client.from('room_service_menu').select('*').order('category', { ascending: true }))
            : Promise.resolve(null);

        const roomsPromise =
          wants('rooms') && canReadRooms
            ? (scopedHotelId !== null
                ? client
                    .from('rooms')
                    .select('*')
                    .eq('hotel_id', scopedHotelId)
                    .order('room_number', { ascending: true })
                : client.from('rooms').select('*').order('room_number', { ascending: true }))
            : Promise.resolve(null);

        const auditPromise =
          wants('audit_logs') && !isReception
            ? (() => {
                if (isSupervisor && activeUser.assigned_departments.length === 0) {
                  return Promise.resolve({ data: [], error: null });
                }
                let q = client
                  .from('audit_logs')
                  .select(
                    'id, hotel_id, department_id, actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, created_at'
                  );
                if (scopedHotelId !== null) {
                  q = q.eq('hotel_id', scopedHotelId);
                }
                if (isSupervisor || isWorker) {
                  q = q
                    .in('entity_type', ['ticket', 'tickets'])
                    .or('actor_role.is.null,actor_role.neq.superadmin');
                }
                if (isSupervisor && activeUser.assigned_departments.length > 0) {
                  q = q.in('department_id', activeUser.assigned_departments);
                }
                return q.order('created_at', { ascending: false }).limit(200);
              })()
            : Promise.resolve(null);

        const [
          hotelsRes,
          departmentCatalogRes,
          deptsRes,
          usersRes,
          ticketsRes,
          ticketNotesRes,
          ragRes,
          menuRes,
          roomsRes,
          auditRes,
        ] = await Promise.all([
          hotelsPromise,
          departmentCatalogPromise,
          deptsPromise,
          usersPromise,
          ticketsPromise,
          ticketNotesPromise,
          ragPromise,
          menuPromise,
          roomsPromise,
          auditPromise,
        ]);

        const coreErrors = [hotelsRes?.error, deptsRes?.error, ticketsRes?.error]
          .filter(Boolean)
          .map((e) => e!.message);

        if (coreErrors.length > 0 && !isSilent) {
          setLiveError(coreErrors[0]);
        }

        let resolvedUsersData =
          usersRes && !usersRes.error && usersRes.data && usersRes.data.length > 0
            ? (usersRes.data as StaffUser[])
            : null;
        if (!resolvedUsersData && wants('users') && (isReception || isWorker)) {
          const selfRes = await client
            .from('users')
            .select('*')
            .eq('id', activeUser.id)
            .limit(1);
          if (!selfRes.error && selfRes.data) {
            resolvedUsersData = selfRes.data as StaffUser[];
          }
        }

        const normalizedUsers = resolvedUsersData
          ? resolvedUsersData.map(normalizeUser)
          : null;

        let effectiveUser = activeUser;
        if (normalizedUsers) {
          const selfProfile = normalizedUsers.find((u) => u.id === activeUser.id);
          if (selfProfile && selfProfile.account_status !== 'active') {
            await client.auth.signOut().catch(() => {});
            pendingTempPasswordRef.current = null;
            currentUserRef.current = null;
            setCurrentUser(null);
            setState(emptyState);
            setDepartmentCatalogLoaded(false);
            setAuthError(
              selfProfile.account_status === 'deleted'
                ? DELETED_ACCOUNT_MESSAGE
                : DEACTIVATED_ACCOUNT_MESSAGE
            );
            return;
          }
          if (selfProfile) {
            effectiveUser = selfProfile;
            const deptsChanged =
              selfProfile.assigned_departments.length !== activeUser.assigned_departments.length ||
              selfProfile.assigned_departments.some(
                (id, idx) => id !== activeUser.assigned_departments[idx]
              );
            if (
              deptsChanged ||
              selfProfile.full_name !== activeUser.full_name ||
              selfProfile.email !== activeUser.email ||
              selfProfile.role !== activeUser.role ||
              selfProfile.hotel_id !== activeUser.hotel_id
            ) {
              currentUserRef.current = selfProfile;
              setCurrentUser(selfProfile);
            }
          }
        }

        const normalizedHotels =
          hotelsRes && !hotelsRes.error && hotelsRes.data
            ? (hotelsRes.data as Hotel[]).map(normalizeHotel)
            : null;

        const normalizedDepts =
          deptsRes && deptsRes.data
            ? (deptsRes.data as Department[]).map(normalizeDepartment)
            : null;

        const normalizedCatalog =
          departmentCatalogRes && !departmentCatalogRes.error && departmentCatalogRes.data
            ? (departmentCatalogRes.data as DepartmentCatalogItem[]).map(
                normalizeDepartmentCatalogItem
              )
            : null;
        if (normalizedCatalog !== null) {
          setDepartmentCatalogLoaded(true);
        }

        // Auto-seed built-in System / Exempt Reception department in catalog (Super Admin)
        if (
          normalizedCatalog !== null &&
          isSuperAdmin &&
          !normalizedCatalog.some((c) => isExemptDepartment(c))
        ) {
          const extCatPayload: DepartmentCatalogInsertPayload = {
            name: SYSTEM_RECEPTION_DEPARTMENT_NAME,
            description: SYSTEM_RECEPTION_DEFAULT_DESCRIPTION,
            routing_keywords: SYSTEM_RECEPTION_DEFAULT_KEYWORDS,
            counts_toward_limit: false,
            is_system_default: true,
          };
          let catSeedRes = await client
            .from('department_catalog')
            .insert(extCatPayload)
            .select('*')
            .single();
          if (catSeedRes.error && isMissingColumnError(catSeedRes.error)) {
            const baseCatPayload: DepartmentCatalogInsertPayload = {
              name: SYSTEM_RECEPTION_DEPARTMENT_NAME,
              description: SYSTEM_RECEPTION_DEFAULT_DESCRIPTION,
              routing_keywords: SYSTEM_RECEPTION_DEFAULT_KEYWORDS,
            };
            catSeedRes = await client
              .from('department_catalog')
              .insert(baseCatPayload)
              .select('*')
              .single();
            if (catSeedRes.error && isMissingColumnError(catSeedRes.error)) {
              catSeedRes = await client
                .from('department_catalog')
                .insert({ name: SYSTEM_RECEPTION_DEPARTMENT_NAME })
                .select('*')
                .single();
            }
          }
          if (!catSeedRes.error && catSeedRes.data) {
            normalizedCatalog.push(
              normalizeDepartmentCatalogItem(catSeedRes.data as DepartmentCatalogItem)
            );
          }
        }

        // Auto-ensure built-in System / Exempt Reception row exists per hotel (Super Admin & Hotel Admin)
        if (
          normalizedDepts !== null &&
          (isSuperAdmin || activeUser.role === 'admin')
        ) {
          const receptionCatalogItem =
            normalizedCatalog?.find((c) => isExemptDepartment(c)) ?? null;
          const targetHotelIds =
            scopedHotelId !== null
              ? [scopedHotelId]
              : (normalizedHotels ?? []).map((h) => h.id);

          for (const targetHotelId of targetHotelIds) {
            if (!normalizedDepts.some((d) => d.hotel_id === targetHotelId && isExemptDepartment(d))) {
              const extDeptPayload: DepartmentInsertPayload = {
                hotel_id: targetHotelId,
                name: receptionCatalogItem?.name ?? SYSTEM_RECEPTION_DEPARTMENT_NAME,
                is_active: true,
                catalog_department_id: receptionCatalogItem?.id ?? null,
                counts_toward_limit: false,
                is_system_default: true,
              };
              let seedDeptRes = await client
                .from('departments')
                .insert(extDeptPayload)
                .select('*')
                .single();
              if (seedDeptRes.error && isMissingColumnError(seedDeptRes.error)) {
                const baseDeptPayload: DepartmentInsertPayload = {
                  hotel_id: targetHotelId,
                  name: receptionCatalogItem?.name ?? SYSTEM_RECEPTION_DEPARTMENT_NAME,
                  is_active: true,
                  catalog_department_id: receptionCatalogItem?.id ?? null,
                };
                seedDeptRes = await client
                  .from('departments')
                  .insert(baseDeptPayload)
                  .select('*')
                  .single();
              }
              if (!seedDeptRes.error && seedDeptRes.data) {
                normalizedDepts.push(normalizeDepartment(seedDeptRes.data as Department));
              }
            }
          }
        }

        if (effectiveUser.role === 'supervisor' || effectiveUser.role === 'worker') {
          if (normalizedDepts && !deptsRes?.error) {
            const hasActiveAssignedDept =
              effectiveUser.hotel_id !== null &&
              effectiveUser.assigned_departments.length > 0 &&
              normalizedDepts.some(
                (d) =>
                  d.hotel_id === effectiveUser.hotel_id &&
                  d.is_active === true &&
                  effectiveUser.assigned_departments.includes(d.id)
              );

            if (!hasActiveAssignedDept) {
              await client.auth.signOut().catch(() => {});
              currentUserRef.current = null;
              setCurrentUser(null);
              setState(emptyState);
              setDepartmentCatalogLoaded(false);
              setAuthError(INACTIVE_DEPARTMENT_ACCESS_ERROR_BS);
              return;
            }
          } else if (normalizedUsers && effectiveUser.assigned_departments.length === 0) {
            await client.auth.signOut().catch(() => {});
            currentUserRef.current = null;
            setCurrentUser(null);
            setState(emptyState);
            setDepartmentCatalogLoaded(false);
            setAuthError(INACTIVE_DEPARTMENT_ACCESS_ERROR_BS);
            return;
          }
        }

        setState((prev) => ({
          hotels: normalizedHotels ?? prev.hotels,
          departmentCatalog: normalizedCatalog ?? prev.departmentCatalog,
          departments: normalizedDepts ?? prev.departments,
          users: normalizedUsers && !isWorker ? normalizedUsers : prev.users,
          tickets:
            ticketsRes && !ticketsRes.error && ticketsRes.data
              ? (ticketsRes.data as Ticket[]).map(normalizeTicket)
              : prev.tickets,
          ticketNotes:
            ticketNotesRes && !ticketNotesRes.error && ticketNotesRes.data
              ? (ticketNotesRes.data as TicketNote[]).map(normalizeTicketNote)
              : prev.ticketNotes,
          ragKnowledge:
            ragRes && !ragRes.error && ragRes.data
              ? (ragRes.data as HotelRagKnowledge[]).map(normalizeRagEntry)
              : prev.ragKnowledge,
          roomServiceMenu:
            menuRes && !menuRes.error && menuRes.data
              ? (menuRes.data as RoomServiceMenuItem[]).map(normalizeMenuItem)
              : prev.roomServiceMenu,
          rooms:
            roomsRes && !roomsRes.error && roomsRes.data
              ? sortRooms((roomsRes.data as Room[]).map(normalizeRoom))
              : prev.rooms,
          auditLogs:
            auditRes && !auditRes.error && auditRes.data
              ? deduplicateAuditLogs(
                  (auditRes.data as AuditLog[])
                    .map((a) => ({
                      ...a,
                      hotel_id:
                        a.hotel_id !== null && a.hotel_id !== undefined ? Number(a.hotel_id) : null,
                      department_id:
                        a.department_id !== null && a.department_id !== undefined
                          ? Number(a.department_id)
                          : null,
                    }))
                    .filter((a) => {
                      if (activeUser.role !== 'superadmin' && a.actor_role === 'superadmin') {
                        return false;
                      }
                      if (activeUser.role === 'supervisor' || activeUser.role === 'worker') {
                        const entity = String(a.entity_type ?? '').toLowerCase();
                        return entity === 'ticket' || entity === 'tickets';
                      }
                      return true;
                    })
                )
              : prev.auditLogs,
        }));
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (!isSilent) {
          setLiveError(err instanceof Error ? err.message : 'Failed to load Supabase data.');
        }
      } finally {
        if (isSilent) {
          setIsBackgroundSyncing(false);
        } else {
          setIsLoadingLive(false);
        }
      }
    },
    [loadGuestHotelData]
  );

  const loadLiveSupabaseData = useCallback(
    async (userOverride?: StaffUser | null, options?: { silent?: boolean }) => {
      await refreshTables(
        [
          'hotels',
          'department_catalog',
          'departments',
          'users',
          'tickets',
          'ticket_notes',
          'hotel_rag_knowledge',
          'room_service_menu',
          'rooms',
          'audit_logs',
        ],
        { userOverride, silent: options?.silent }
      );
    },
    [refreshTables]
  );

  const refreshLiveData = useCallback(async () => {
    if (!isSupabaseConfigured(envConfig)) {
      setLiveError('Supabase URL and Anon Key must be configured before refreshing.');
      return;
    }
    await loadLiveSupabaseData(undefined, { silent: false });
  }, [envConfig, loadLiveSupabaseData]);

  // Hydrate Supabase Auth session on mount
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthChecking(false);
      return;
    }

    let mounted = true;
    const isResetPasswordRoute =
      typeof window !== 'undefined' && window.location.pathname === '/reset-password';
    const hasRecoveryUrlParams = isRecoveryCallbackUrl(initialRecoveryUrlSnapshot);

    const hydrateSession = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (error) {
          await client.auth.signOut().catch(() => {});
          if (mounted) setCurrentUser(null);
          return;
        }
        const sessionUser = data.session?.user;
        if (sessionUser && mounted) {
          let matchedRow: StaffUser | null = null;
          const byId = await client
            .from('users')
            .select('*')
            .eq('id', sessionUser.id)
            .limit(1);
          if (byId.data && byId.data.length > 0) {
            matchedRow = byId.data[0] as StaffUser;
          } else if (sessionUser.email) {
            const byEmail = await client
              .from('users')
              .select('*')
              .ilike('email', sessionUser.email.toLowerCase())
              .limit(1);
            if (byEmail.data && byEmail.data.length > 0) {
              matchedRow = byEmail.data[0] as StaffUser;
            }
          }
          const profile = matchedRow ? normalizeUser(matchedRow) : null;
          if (profile && profile.account_status !== 'active') {
            await client.auth.signOut().catch(() => {});
            if (mounted) {
              pendingTempPasswordRef.current = null;
              currentUserRef.current = null;
              setCurrentUser(null);
              setState(emptyState);
              setAuthError(
                profile.account_status === 'deleted'
                  ? DELETED_ACCOUNT_MESSAGE
                  : DEACTIVATED_ACCOUNT_MESSAGE
              );
            }
            return;
          }
          if (
            profile &&
            (profile.role === 'supervisor' || profile.role === 'worker') &&
            !isResetPasswordRoute &&
            !hasRecoveryUrlParams
          ) {
            let hasActiveDept = false;
            if (profile.hotel_id !== null && profile.assigned_departments.length > 0) {
              const { data: activeDepts, error: deptErr } = await client
                .from('departments')
                .select('id')
                .eq('hotel_id', profile.hotel_id)
                .in('id', profile.assigned_departments)
                .eq('is_active', true);

              if (!deptErr && activeDepts && activeDepts.length > 0) {
                hasActiveDept = true;
              }
            }

            if (!hasActiveDept) {
              await client.auth.signOut().catch(() => {});
              if (mounted) {
                currentUserRef.current = null;
                setCurrentUser(null);
                setState(emptyState);
                setAuthError(INACTIVE_DEPARTMENT_ACCESS_ERROR_BS);
              }
              return;
            }
          }

          if (mounted) {
            currentUserRef.current = profile;
            setCurrentUser(profile);
          }
        } else if (mounted) {
          setCurrentUser(null);
        }
      } catch {
        if (mounted) {
          setCurrentUser(null);
        }
      } finally {
        if (mounted) setAuthChecking(false);
      }
    };

    void hydrateSession();

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoverySession(Boolean(session?.user));
        return;
      }
      if (event === 'SIGNED_IN') {
        const onResetRoute =
          typeof window !== 'undefined' && window.location.pathname === '/reset-password';
        if (!onResetRoute && !initialRecoveryUrlSnapshot.hasImplicitRecoveryToken && initialRecoveryUrlSnapshot.type !== 'recovery') {
          setIsPasswordRecoverySession(false);
        }
        return;
      }
      if (event === 'SIGNED_OUT' || !session?.user) {
        setIsPasswordRecoverySession(false);
        pendingTempPasswordRef.current = null;
        setCurrentUser(null);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [envConfig.supabaseUrl, envConfig.supabaseAnonKey]);

  // Load Supabase data only once auth state is resolved and password change/recovery is not pending
  useEffect(() => {
    const isResetPasswordRoute =
      typeof window !== 'undefined' && window.location.pathname === '/reset-password';
    if (!supabaseReady || authChecking || isPasswordRecoverySession || isResetPasswordRoute) return;
    if (!currentUser?.id || currentUser.must_change_password) return;
    void loadLiveSupabaseData(currentUser);
  }, [
    supabaseReady,
    authChecking,
    isPasswordRecoverySession,
    currentUser?.id,
    currentUser?.must_change_password,
    envConfig.supabaseUrl,
    envConfig.supabaseAnonKey,
    loadLiveSupabaseData,
  ]);

  // Subscribe to scoped Realtime updates + lightweight visible-tab polling fallback
  useEffect(() => {
    const isResetPasswordRoute =
      typeof window !== 'undefined' && window.location.pathname === '/reset-password';
    if (
      !supabaseReady ||
      authChecking ||
      isPasswordRecoverySession ||
      isResetPasswordRoute ||
      !currentUser?.id ||
      currentUser.must_change_password
    ) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;

    const isWorker = currentUser.role === 'worker';
    const isReception = currentUser.role === 'reception';
    const isSuperAdmin = currentUser.role === 'superadmin';
    const scopedHotelId =
      !isSuperAdmin && currentUser.hotel_id !== null ? currentUser.hotel_id : null;
    const canReadRag = isSuperAdmin || currentUser.role === 'admin';
    const canReadMenu =
      isSuperAdmin || currentUser.role === 'admin' || currentUser.role === 'supervisor';
    const canReadRooms =
      isSuperAdmin ||
      currentUser.role === 'admin' ||
      currentUser.role === 'supervisor' ||
      isReception;

    let disposed = false;
    let activeChannel: ReturnType<typeof client.channel> | null = null;
    let reconnectTimer: number | null = null;
    let flushTimer: number | null = null;
    const pendingTables = new Set<SyncTable>();

    const scheduleTableRefresh = (table: SyncTable) => {
      if (disposed) return;
      pendingTables.add(table);
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
      }
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        if (disposed || pendingTables.size === 0) return;
        const batch = Array.from(pendingTables);
        pendingTables.clear();
        void refreshTables(batch, { silent: true });
      }, 180);
    };

    const hotelFilter = scopedHotelId !== null ? `hotel_id=eq.${scopedHotelId}` : undefined;
    const hotelRowFilter = scopedHotelId !== null ? `id=eq.${scopedHotelId}` : undefined;

    const subscribeChannel = () => {
      if (disposed) return;
      setRealtimeStatus('connecting');

      let channel = client
        .channel(`iprijava-live-sync-${currentUser.id}-${scopedHotelId ?? 'all'}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'hotels',
            ...(hotelRowFilter ? { filter: hotelRowFilter } : {}),
          },
          () => scheduleTableRefresh('hotels')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'department_catalog',
          },
          () => scheduleTableRefresh('department_catalog')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'departments',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('departments')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'tickets',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('tickets')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'ticket_notes',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('ticket_notes')
        );

      if (isWorker) {
        channel = channel
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'users',
              filter: `id=eq.${currentUser.id}`,
            },
            () => scheduleTableRefresh('users')
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'audit_logs',
              ...(hotelFilter ? { filter: hotelFilter } : {}),
            },
            () => scheduleTableRefresh('audit_logs')
          );
      } else if (isReception) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'users',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('users')
        );
      } else {
        channel = channel
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'users',
              ...(hotelFilter ? { filter: hotelFilter } : {}),
            },
            () => scheduleTableRefresh('users')
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'audit_logs',
              ...(hotelFilter ? { filter: hotelFilter } : {}),
            },
            () => scheduleTableRefresh('audit_logs')
          );
      }

      if (canReadRag) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'hotel_rag_knowledge',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('hotel_rag_knowledge')
        );
      }

      if (canReadMenu) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_service_menu',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('room_service_menu')
        );
      }

      if (canReadRooms) {
        channel = channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rooms',
            ...(hotelFilter ? { filter: hotelFilter } : {}),
          },
          () => scheduleTableRefresh('rooms')
        );
      }

      activeChannel = channel;
      channel.subscribe((status) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('polling');
          if (activeChannel) {
            const toRemove = activeChannel;
            activeChannel = null;
            void client.removeChannel(toRemove).catch(() => {});
          }
          if (reconnectTimer === null) {
            reconnectTimer = window.setTimeout(() => {
              reconnectTimer = null;
              if (!disposed) {
                subscribeChannel();
              }
            }, 10000);
          }
        }
      });
    };

    subscribeChannel();

    // Lightweight background polling fallback every 20s when browser tab is visible
    const pollInterval = window.setInterval(() => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isBackgroundSyncRef.current || isLoadingLiveRef.current) return;
      void loadLiveSupabaseData(undefined, { silent: true });
    }, 20000);

    const handleVisibilityOrOnline = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isBackgroundSyncRef.current || isLoadingLiveRef.current) return;
      const lastMs = lastSyncedAtRef.current ? Date.parse(lastSyncedAtRef.current) : 0;
      if (!lastMs || Date.now() - lastMs > 10000) {
        void loadLiveSupabaseData(undefined, { silent: true });
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleVisibilityOrOnline);
    }

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleVisibilityOrOnline);
      }
      if (activeChannel) {
        void client.removeChannel(activeChannel).catch(() => {});
        activeChannel = null;
      }
    };
  }, [
    supabaseReady,
    authChecking,
    currentUser?.id,
    currentUser?.role,
    currentUser?.hotel_id,
    currentUser?.must_change_password,
    envConfig.supabaseUrl,
    envConfig.supabaseAnonKey,
    loadLiveSupabaseData,
    refreshTables,
  ]);

  const generateUuid = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  };

  const appendAuditLog = useCallback(
    (
      entry: Omit<AuditLog, 'id' | 'created_at' | 'actor_id' | 'actor_role'>
    ): AuditLog => {
      return {
        id: generateUuid(),
        hotel_id: entry.hotel_id,
        department_id: entry.department_id,
        actor_id: currentUser?.id ?? null,
        actor_role: currentUser?.role ?? 'system',
        action: entry.action,
        entity_type: entry.entity_type,
        entity_id: entry.entity_id,
        old_data: entry.old_data,
        new_data: entry.new_data,
        created_at: new Date().toISOString(),
      };
    },
    [currentUser]
  );

  const insertAuditLog = useCallback(async (audit: AuditLog) => {
    // Workers and reception have no audit_logs permissions; server-side DB triggers handle audit logging
    if (
      currentUserRef.current?.role === 'worker' ||
      currentUserRef.current?.role === 'reception'
    ) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    try {
      const { data: sessionData } = await client.auth.getSession();
      const authUserId = sessionData.session?.user?.id;
      if (!authUserId) return;

      const normalizeAuditRow = (raw: AuditLog): AuditLog => ({
        ...raw,
        hotel_id: raw.hotel_id !== null && raw.hotel_id !== undefined ? Number(raw.hotel_id) : null,
        department_id:
          raw.department_id !== null && raw.department_id !== undefined
            ? Number(raw.department_id)
            : null,
      });

      // Check first if a database trigger already recorded this exact mutation
      const { data: recentMatchingRows } = await client
        .from('audit_logs')
        .select(
          'id, hotel_id, department_id, actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, created_at'
        )
        .eq('entity_type', audit.entity_type)
        .eq('entity_id', String(audit.entity_id))
        .order('created_at', { ascending: false })
        .limit(5);

      if (recentMatchingRows && recentMatchingRows.length > 0) {
        const normalizedRecent = (recentMatchingRows as AuditLog[]).map(normalizeAuditRow);
        const triggerMatch = normalizedRecent.find((row) => isMatchingTriggerLog(row, audit));
        if (triggerMatch) {
          setState((prev) => ({
            ...prev,
            auditLogs: deduplicateAuditLogs(
              prev.auditLogs.map((l) => (l.id === audit.id ? triggerMatch : l))
            ),
          }));
          return;
        }
      }

      const insertPayload = {
        hotel_id: audit.hotel_id,
        department_id: audit.department_id,
        actor_id: authUserId,
        actor_role: audit.actor_role,
        action: audit.action,
        entity_type: audit.entity_type,
        entity_id: audit.entity_id,
        old_data: audit.old_data,
        new_data: audit.new_data,
      };

      const { data, error } = await client
        .from('audit_logs')
        .insert(insertPayload)
        .select(
          'id, hotel_id, department_id, actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, created_at'
        )
        .single();

      if (!error && data) {
        const saved = normalizeAuditRow(data as AuditLog);
        setState((prev) => ({
          ...prev,
          auditLogs: deduplicateAuditLogs(
            prev.auditLogs.map((l) => (l.id === audit.id ? saved : l))
          ),
        }));
        return;
      }

      if (error) {
        const isRlsError =
          error.code === '42501' || /row-level security/i.test(error.message);

        if (isRlsError) {
          // Check if a database trigger already wrote the audit row
          const { data: latestAudits } = await client
            .from('audit_logs')
            .select(
              'id, hotel_id, department_id, actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, created_at'
            )
            .order('created_at', { ascending: false })
            .limit(50);

          if (latestAudits) {
            const normalized = (latestAudits as AuditLog[]).map(normalizeAuditRow);
            const hasTriggerMatch = normalized.some((a) => isMatchingTriggerLog(a, audit));
            if (hasTriggerMatch) {
              const roleScoped =
                currentUserRef.current?.role === 'superadmin'
                  ? normalized
                  : normalized.filter((a) => {
                      if (a.actor_role === 'superadmin') return false;
                      if (
                        currentUserRef.current?.role === 'supervisor' ||
                        currentUserRef.current?.role === 'worker'
                      ) {
                        const entity = String(a.entity_type ?? '').toLowerCase();
                        return entity === 'ticket' || entity === 'tickets';
                      }
                      return true;
                    });
              setState((prev) => ({ ...prev, auditLogs: deduplicateAuditLogs(roleScoped) }));
              return;
            }
          }

          setState((prev) => ({
            ...prev,
            auditLogs: prev.auditLogs.filter((l) => l.id !== audit.id),
          }));
          return;
        }

        setLiveError(error.message);
      }
    } catch {
      // Prevent audit logging transient failures from causing unhandled promise rejections
    }
  }, []);

  const loginWithEmail = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; user?: StaffUser }> => {
      const normalized = email.trim().toLowerCase();
      const client = getSupabaseClient();
      setAuthError(null);
      if (!client) {
        return {
          ok: false,
          error: 'Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        };
      }

      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: normalized,
          password,
        });

        if (error || !data.user) {
          const { data: emailProfileRows } = await client
            .from('users')
            .select('account_status')
            .ilike('email', normalized)
            .limit(1);

          const emailStatus = emailProfileRows?.[0]?.account_status;
          if (emailStatus === 'deleted') {
            return { ok: false, error: DELETED_ACCOUNT_MESSAGE };
          }
          if (emailStatus === 'deactivated') {
            return { ok: false, error: DEACTIVATED_ACCOUNT_MESSAGE };
          }
          return { ok: false, error: error?.message ?? 'Invalid credentials.' };
        }

        let matchedRow: StaffUser | null = null;
        const byId = await client
          .from('users')
          .select('*')
          .eq('id', data.user.id)
          .limit(1);

        if (byId.error) {
          return { ok: false, error: byId.error.message };
        }

        if (byId.data && byId.data.length > 0) {
          matchedRow = byId.data[0] as StaffUser;
        } else {
          const byEmail = await client
            .from('users')
            .select('*')
            .ilike('email', normalized)
            .limit(1);
          if (byEmail.error) {
            return { ok: false, error: byEmail.error.message };
          }
          if (byEmail.data && byEmail.data.length > 0) {
            matchedRow = byEmail.data[0] as StaffUser;
          }
        }

        const profile = matchedRow ? normalizeUser(matchedRow) : undefined;
        if (!profile) {
          await client.auth.signOut().catch(() => {});
          return {
            ok: false,
            error: 'Authenticated account has no matching staff profile in the users table.',
          };
        }

        if (profile.account_status === 'deactivated') {
          await client.auth.signOut().catch(() => {});
          pendingTempPasswordRef.current = null;
          currentUserRef.current = null;
          setCurrentUser(null);
          setState(emptyState);
          setAuthError(DEACTIVATED_ACCOUNT_MESSAGE);
          return { ok: false, error: DEACTIVATED_ACCOUNT_MESSAGE };
        }

        if (profile.account_status === 'deleted') {
          await client.auth.signOut().catch(() => {});
          pendingTempPasswordRef.current = null;
          currentUserRef.current = null;
          setCurrentUser(null);
          setState(emptyState);
          setAuthError(DELETED_ACCOUNT_MESSAGE);
          return { ok: false, error: DELETED_ACCOUNT_MESSAGE };
        }

        if (profile.role === 'supervisor' || profile.role === 'worker') {
          let hasActiveDept = false;
          if (profile.hotel_id !== null && profile.assigned_departments.length > 0) {
            const { data: activeDepts, error: deptErr } = await client
              .from('departments')
              .select('id')
              .eq('hotel_id', profile.hotel_id)
              .in('id', profile.assigned_departments)
              .eq('is_active', true);

            if (deptErr) {
              await client.auth.signOut().catch(() => {});
              currentUserRef.current = null;
              setCurrentUser(null);
              return { ok: false, error: deptErr.message };
            }

            hasActiveDept = Boolean(activeDepts && activeDepts.length > 0);
          }

          if (!hasActiveDept) {
            await client.auth.signOut().catch(() => {});
            currentUserRef.current = null;
            setCurrentUser(null);
            setState(emptyState);
            setAuthError(INACTIVE_DEPARTMENT_ACCESS_ERROR_BS);
            return {
              ok: false,
              error: INACTIVE_DEPARTMENT_ACCESS_ERROR_BS,
            };
          }
        }

        pendingTempPasswordRef.current = profile.must_change_password ? password : null;
        clearInitialRecoveryUrlSnapshot();
        setIsPasswordRecoverySession(false);
        currentUserRef.current = profile;
        setCurrentUser(profile);
        setAuthError(null);
        return { ok: true, user: profile };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to reach authentication service.',
        };
      }
    },
    []
  );

  const completeFirstSignInPasswordChange = useCallback(
    async (
      newPassword: string
    ): Promise<{ ok: boolean; error?: string; user?: StaffUser }> => {
      const client = getSupabaseClient();
      const activeUser = currentUserRef.current;
      if (!client || !activeUser) {
        return { ok: false, error: 'You must be signed in to update your password.' };
      }

      if (newPassword.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }

      if (
        pendingTempPasswordRef.current !== null &&
        newPassword === pendingTempPasswordRef.current
      ) {
        return {
          ok: false,
          error: 'New password must be different from your temporary password.',
        };
      }

      try {
        const { error: authUpdateErr } = await client.auth.updateUser({
          password: newPassword,
        });

        if (authUpdateErr) {
          return {
            ok: false,
            error: authUpdateErr.message || 'Failed to update password.',
          };
        }

        const { data: updatedRow, error: profileUpdateErr } = await client
          .from('users')
          .update({ must_change_password: false })
          .eq('id', activeUser.id)
          .select('*')
          .single();

        if (profileUpdateErr) {
          return {
            ok: false,
            error:
              profileUpdateErr.message ||
              'Password updated, but failed to update must_change_password on your profile.',
          };
        }

        pendingTempPasswordRef.current = null;
        const updatedProfile = updatedRow
          ? normalizeUser(updatedRow as StaffUser)
          : { ...activeUser, must_change_password: false };

        currentUserRef.current = updatedProfile;
        setCurrentUser(updatedProfile);
        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === updatedProfile.id ? updatedProfile : u)),
        }));

        if (updatedProfile.role !== 'worker') {
          void refreshTables(['users'], { userOverride: updatedProfile, silent: true });
        }

        return { ok: true, user: updatedProfile };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to update password.',
        };
      }
    },
    [refreshTables]
  );

  const logout = useCallback(async (reason?: string) => {
    const client = getSupabaseClient();
    await client?.auth.signOut().catch(() => {});
    pendingTempPasswordRef.current = null;
    clearInitialRecoveryUrlSnapshot();
    setIsPasswordRecoverySession(false);
    currentUserRef.current = null;
    setCurrentUser(null);
    setState(emptyState);
    setDepartmentCatalogLoaded(false);
    setLiveError(null);
    setAuthError(reason ?? null);
    setLastSyncedAt(null);
    setRealtimeStatus('connecting');
  }, []);

  const formatHotelMutationError = useCallback((rawMessage: string): string => {
    if (/record\s+"?(new|old)"?\s+has\s+no\s+field\s+"?hotel_id"?/i.test(rawMessage)) {
      return `${rawMessage} — Database trigger error on public.hotels: the "hotels" table uses "id" (not "hotel_id"). Update the Supabase trigger function on public.hotels to use NEW.id (or to_jsonb(NEW)->>'hotel_id' in a shared audit trigger).`;
    }
    return rawMessage;
  }, []);

  // Hotels CRUD
  const createHotel = useCallback(
    async (
      payload: Omit<Hotel, 'id' | 'created_at' | 'is_active'> & { is_active?: boolean }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);
      const { data, error } = await client
        .from('hotels')
        .insert({
          name: payload.name,
          address: payload.address,
          department_access_mode: payload.department_access_mode,
          max_departments_limit: payload.max_departments_limit,
          allowed_departments: payload.allowed_departments,
          room_access_mode: payload.room_access_mode,
          max_rooms_limit: payload.max_rooms_limit,
          rag_access_mode: payload.rag_access_mode,
          max_rag_limit: payload.max_rag_limit,
          can_view_chat_history: Boolean(payload.can_view_chat_history),
        })
        .select('*')
        .single();
      if (error || !data) {
        const formatted = formatHotelMutationError(error?.message ?? 'Failed to create hotel.');
        setLiveError(formatted);
        return { ok: false, error: formatted };
      }
      const created = normalizeHotel(data as Hotel);

      let catalogRows = state.departmentCatalog;
      if (catalogRows.length === 0) {
        const { data: fetchedCatalog } = await client
          .from('department_catalog')
          .select('*');
        if (Array.isArray(fetchedCatalog)) {
          catalogRows = (fetchedCatalog as DepartmentCatalogItem[]).map(
            normalizeDepartmentCatalogItem
          );
        }
      }
      const catalogIdByName = new Map(
        catalogRows.map((c) => [c.name.trim().toLowerCase(), c.id])
      );
      const receptionCatalogItem = catalogRows.find((c) => isExemptDepartment(c)) ?? null;
      const receptionName = receptionCatalogItem?.name ?? SYSTEM_RECEPTION_DEPARTMENT_NAME;

      // Always seed built-in System / Exempt Recepcija row (even for limited hotels);
      // for Full Access hotels, seed all allowed departments as active too.
      const namesToSeed: string[] =
        created.department_access_mode === 'full'
          ? [...created.allowed_departments]
          : [];
      if (!namesToSeed.some((n) => isReceptionDepartmentName(n))) {
        namesToSeed.unshift(receptionName);
      }

      let seededDepts: Department[] = [];
      if (namesToSeed.length > 0) {
        const extPayloads: DepartmentInsertPayload[] = namesToSeed.map((name) => {
          const isExempt = isReceptionDepartmentName(name);
          return {
            hotel_id: created.id,
            name,
            is_active: true,
            catalog_department_id:
              catalogIdByName.get(name.trim().toLowerCase()) ??
              (isExempt ? receptionCatalogItem?.id ?? null : null),
            counts_toward_limit: !isExempt,
            is_system_default: isExempt,
          };
        });
        let deptSeedRes = await client
          .from('departments')
          .insert(extPayloads)
          .select('*');
        if (deptSeedRes.error && isMissingColumnError(deptSeedRes.error)) {
          const basePayloads: DepartmentInsertPayload[] = namesToSeed.map((name) => ({
            hotel_id: created.id,
            name,
            is_active: true,
            catalog_department_id:
              catalogIdByName.get(name.trim().toLowerCase()) ??
              (isReceptionDepartmentName(name) ? receptionCatalogItem?.id ?? null : null),
          }));
          deptSeedRes = await client
            .from('departments')
            .insert(basePayloads)
            .select('*');
        }
        if (deptSeedRes.data) {
          seededDepts = (deptSeedRes.data as Department[]).map(normalizeDepartment);
        }
      }

      const audit = appendAuditLog({
        hotel_id: created.id,
        department_id: null,
        action: 'hotel.created',
        entity_type: 'hotel',
        entity_id: String(created.id),
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        hotels: [...prev.hotels, created],
        departments: [...prev.departments, ...seededDepts],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['hotels', 'departments', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [state.departmentCatalog, appendAuditLog, formatHotelMutationError, insertAuditLog, refreshTables]
  );

  const updateHotel = useCallback(
    async (
      id: number,
      updates: Partial<Omit<Hotel, 'id' | 'created_at'>>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.hotels.find((h) => h.id === id);
      if (!existing) {
        return { ok: false, error: 'Selected hotel was not found.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);
      const { data, error } = await client
        .from('hotels')
        .update(updates)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        const formatted = formatHotelMutationError(error.message);
        setLiveError(formatted);
        return { ok: false, error: formatted };
      }
      const updated = data ? normalizeHotel(data as Hotel) : { ...existing, ...updates };

      let refreshedDepartments: Department[] | null = null;
      if (
        updates.department_access_mode !== undefined ||
        updates.max_departments_limit !== undefined
      ) {
        const hotelDeptsRes = await client
          .from('departments')
          .select('*')
          .eq('hotel_id', id)
          .order('id', { ascending: true });

        if (!hotelDeptsRes.error && Array.isArray(hotelDeptsRes.data)) {
          const hotelDepts = (hotelDeptsRes.data as Department[]).map(normalizeDepartment);
          // Ensure built-in exempt Recepcija stays active and never gets deactivated
          const exemptRows = hotelDepts.filter((d) => isExemptDepartment(d));
          if (exemptRows.length === 0) {
            const receptionCatalog = state.departmentCatalog.find((c) => isExemptDepartment(c));
            const extInsert: DepartmentInsertPayload = {
              hotel_id: id,
              name: receptionCatalog?.name ?? SYSTEM_RECEPTION_DEPARTMENT_NAME,
              is_active: true,
              catalog_department_id: receptionCatalog?.id ?? null,
              counts_toward_limit: false,
              is_system_default: true,
            };
            let seedRes = await client.from('departments').insert(extInsert).select('*').single();
            if (seedRes.error && isMissingColumnError(seedRes.error)) {
              const baseInsert: DepartmentInsertPayload = {
                hotel_id: id,
                name: receptionCatalog?.name ?? SYSTEM_RECEPTION_DEPARTMENT_NAME,
                is_active: true,
                catalog_department_id: receptionCatalog?.id ?? null,
              };
              seedRes = await client.from('departments').insert(baseInsert).select('*').single();
            }
          } else {
            const inactiveExemptIds = exemptRows.filter((d) => !d.is_active).map((d) => d.id);
            if (inactiveExemptIds.length > 0) {
              await client
                .from('departments')
                .update({ is_active: true })
                .eq('hotel_id', id)
                .in('id', inactiveExemptIds);
            }
          }

          // When limiting departments, only deactivate excess *countable* departments
          if (updated.department_access_mode === 'limited') {
            const targetLimit = Math.max(0, updated.max_departments_limit ?? 0);
            const activeCountable = hotelDepts.filter(
              (d) => d.is_active && isCountableDepartment(d)
            );
            if (activeCountable.length > targetLimit) {
              const toDeactivateIds = activeCountable.slice(targetLimit).map((d) => d.id);
              if (toDeactivateIds.length > 0) {
                await client
                  .from('departments')
                  .update({ is_active: false })
                  .eq('hotel_id', id)
                  .in('id', toDeactivateIds);
              }
            }
          }
        }

        const allDeptsRes = await client
          .from('departments')
          .select('*')
          .order('id', { ascending: true });
        if (!allDeptsRes.error && allDeptsRes.data) {
          refreshedDepartments = (allDeptsRes.data as Department[]).map(normalizeDepartment);
        }
      }

      let refreshedRooms: Room[] | null = null;
      if (
        updates.room_access_mode !== undefined ||
        updates.max_rooms_limit !== undefined
      ) {
        const roomsRes = await client
          .from('rooms')
          .select('*')
          .order('room_number', { ascending: true });
        if (!roomsRes.error && roomsRes.data) {
          refreshedRooms = sortRooms((roomsRes.data as Room[]).map(normalizeRoom));
        }
      }

      let refreshedRag: HotelRagKnowledge[] | null = null;
      if (
        updates.rag_access_mode !== undefined ||
        updates.max_rag_limit !== undefined
      ) {
        const hotelRagRes = await client
          .from('hotel_rag_knowledge')
          .select('*')
          .eq('hotel_id', id)
          .order('updated_at', { ascending: false });

        if (!hotelRagRes.error && Array.isArray(hotelRagRes.data) && hotelRagRes.data.length > 0) {
          const rows = hotelRagRes.data as Array<Record<string, unknown>>;
          const hasIsActiveColumn = Object.prototype.hasOwnProperty.call(rows[0], 'is_active');
          if (hasIsActiveColumn) {
            if (updated.rag_access_mode === 'limited') {
              const targetLimit = Math.max(0, updated.max_rag_limit ?? 0);
              const currentlyActive = rows.filter((r) => r.is_active !== false);
              if (currentlyActive.length > targetLimit) {
                const toDeactivateIds = currentlyActive
                  .slice(targetLimit)
                  .map((r) => String(r.id));
                if (toDeactivateIds.length > 0) {
                  await client
                    .from('hotel_rag_knowledge')
                    .update({ is_active: false })
                    .eq('hotel_id', id)
                    .in('id', toDeactivateIds);
                }
              } else if (currentlyActive.length < targetLimit) {
                const hiddenRows = rows.filter((r) => r.is_active === false);
                const toRestoreIds = hiddenRows
                  .slice(0, targetLimit - currentlyActive.length)
                  .map((r) => String(r.id));
                if (toRestoreIds.length > 0) {
                  await client
                    .from('hotel_rag_knowledge')
                    .update({ is_active: true })
                    .eq('hotel_id', id)
                    .in('id', toRestoreIds);
                }
              }
            } else {
              const hiddenIds = rows
                .filter((r) => r.is_active === false)
                .map((r) => String(r.id));
              if (hiddenIds.length > 0) {
                await client
                  .from('hotel_rag_knowledge')
                  .update({ is_active: true })
                  .eq('hotel_id', id)
                  .in('id', hiddenIds);
              }
            }
          }
        }

        const allRagRes = await client
          .from('hotel_rag_knowledge')
          .select('*')
          .order('updated_at', { ascending: false });
        if (!allRagRes.error && allRagRes.data) {
          refreshedRag = (allRagRes.data as HotelRagKnowledge[]).map(normalizeRagEntry);
        }
      }

      const audit = appendAuditLog({
        hotel_id: id,
        department_id: null,
        action: 'hotel.updated',
        entity_type: 'hotel',
        entity_id: String(id),
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updated as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        hotels: prev.hotels.map((h) => (h.id === id ? updated : h)),
        departments: refreshedDepartments ?? prev.departments,
        rooms: refreshedRooms ?? prev.rooms,
        ragKnowledge: refreshedRag ?? prev.ragKnowledge,
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      const tablesToRefresh: SyncTable[] = ['hotels', 'audit_logs'];
      if (
        updates.department_access_mode !== undefined ||
        updates.max_departments_limit !== undefined
      ) {
        tablesToRefresh.push('departments');
      }
      if (updates.room_access_mode !== undefined || updates.max_rooms_limit !== undefined) {
        tablesToRefresh.push('rooms');
      }
      if (updates.rag_access_mode !== undefined || updates.max_rag_limit !== undefined) {
        tablesToRefresh.push('hotel_rag_knowledge');
      }
      void refreshTables(tablesToRefresh, { silent: true });
      return { ok: true };
    },
    [state.hotels, state.departmentCatalog, appendAuditLog, formatHotelMutationError, insertAuditLog, refreshTables]
  );

  const deleteHotel = useCallback(
    async (id: number): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role !== 'superadmin') {
        return { ok: false, error: 'Only Super Admin can delete hotels.' };
      }
      const existing = state.hotels.find((h) => h.id === id);
      if (!existing) return { ok: false, error: 'Hotel not found.' };
      const client = getSupabaseClient();
      if (!client) {
        const msg =
          'Supabase client is not configured (missing supabaseUrl or supabaseAnonKey).';
        console.warn('[iPrijava] deleteHotel aborted:', msg);
        setLiveError(msg);
        return { ok: false, error: msg };
      }
      setLiveError(null);

      const runHotelDeleteFallback = async (reason: string): Promise<{ ok: boolean; error?: string }> => {
        console.warn(
          '[iPrijava] delete-account (hotel) falling back to initialized Supabase client singleton:',
          reason
        );

        let { error: directHotelErr } = await client.from('hotels').delete().eq('id', id);
        if (
          directHotelErr &&
          (directHotelErr.code === '23503' ||
            /foreign key|violates/i.test(directHotelErr.message))
        ) {
          await client.from('ticket_notes').delete().eq('hotel_id', id);
          await client.from('chat_messages').delete().eq('hotel_id', id);
          await client.from('rooms').delete().eq('hotel_id', id);
          await client.from('hotel_rag_knowledge').delete().eq('hotel_id', id);
          await client.from('room_service_menu').delete().eq('hotel_id', id);
          await client.from('tickets').delete().eq('hotel_id', id);
          await client.from('departments').delete().eq('hotel_id', id);
          await client
            .from('users')
            .update({ account_status: 'deleted', hotel_id: null })
            .eq('hotel_id', id)
            .in('role', ['admin', 'supervisor', 'worker', 'reception']);
          const retryRes = await client.from('hotels').delete().eq('id', id);
          directHotelErr = retryRes.error;

          if (
            directHotelErr &&
            (directHotelErr.code === '23503' ||
              /foreign key|violates/i.test(directHotelErr.message))
          ) {
            await client.from('audit_logs').delete().eq('hotel_id', id);
            const finalRetry = await client.from('hotels').delete().eq('id', id);
            directHotelErr = finalRetry.error;
          }
        }

        if (directHotelErr) {
          setLiveError(directHotelErr.message);
          return { ok: false, error: directHotelErr.message };
        }
        return { ok: true };
      };

      const finalizeHotelDeleteSuccess = async () => {
        const audit = appendAuditLog({
          hotel_id: id,
          department_id: null,
          action: 'hotel.deleted',
          entity_type: 'hotel',
          entity_id: String(id),
          old_data: existing as unknown as Record<string, unknown>,
          new_data: null,
        });
        setState((prev) => ({
          ...prev,
          hotels: prev.hotels.filter((h) => h.id !== id),
          departments: prev.departments.filter((d) => d.hotel_id !== id),
          rooms: prev.rooms.filter((r) => r.hotel_id !== id),
          users: prev.users.filter((u) => u.hotel_id !== id),
          tickets: prev.tickets.filter((t) => t.hotel_id !== id),
          ragKnowledge: prev.ragKnowledge.filter((k) => k.hotel_id !== id),
          roomServiceMenu: prev.roomServiceMenu.filter((m) => m.hotel_id !== id),
          auditLogs: [audit, ...prev.auditLogs],
        }));

        await refreshTables(
          [
            'hotels',
            'departments',
            'rooms',
            'users',
            'tickets',
            'hotel_rag_knowledge',
            'room_service_menu',
            'audit_logs',
          ],
          { silent: true }
        );
      };

      const isEdgeConfigFallbackMsg = (message: string) =>
        /supabase\s*url is required|supabase_url|failed to send a request to the edge function/i.test(
          message
        );

      try {
        const { data, error } = await client.functions.invoke('delete-account', {
          body: { mode: 'hotel', hotelId: id },
        });

        const dataRecord =
          data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
        const hasAppError =
          Boolean(error) ||
          (dataRecord !== null &&
            (dataRecord.ok === false ||
              (typeof dataRecord.error === 'string' && dataRecord.error.trim().length > 0)));

        if (hasAppError) {
          const msg = await extractEdgeFunctionError(error, data, 'Failed to delete hotel.');
          if (!isEdgeConfigFallbackMsg(msg)) {
            setLiveError(msg);
            return { ok: false, error: msg };
          }
          const fallbackRes = await runHotelDeleteFallback(msg);
          if (!fallbackRes.ok) {
            return fallbackRes;
          }
        }

        await finalizeHotelDeleteSuccess();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete hotel.';
        if (isEdgeConfigFallbackMsg(msg)) {
          const fallbackRes = await runHotelDeleteFallback(msg);
          if (fallbackRes.ok) {
            await finalizeHotelDeleteSuccess();
            return { ok: true };
          }
          return fallbackRes;
        }
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.hotels, appendAuditLog, refreshTables]
  );

  // Global Department Catalog CRUD (Super Admin)
  const addGlobalDepartment = useCallback(
    async (
      name: string
    ): Promise<{ ok: boolean; error?: string; item?: DepartmentCatalogItem }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Department name is required.' };
      }

      const duplicate = state.departmentCatalog.some(
        (d) => d.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Department "${trimmed}" already exists in the global catalog.`,
        };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const { data: existingRows } = await client
        .from('department_catalog')
        .select('id, name');
      if (
        Array.isArray(existingRows) &&
        existingRows.some(
          (r) => String(r.name ?? '').trim().toLowerCase() === trimmed.toLowerCase()
        )
      ) {
        const msg = `Department "${trimmed}" already exists in the global catalog.`;
        return { ok: false, error: msg };
      }

      const isExempt = isReceptionDepartmentName(trimmed);
      const extCatPayload: DepartmentCatalogInsertPayload = {
        name: trimmed,
        counts_toward_limit: !isExempt,
        is_system_default: isExempt,
      };
      let { data, error } = await client
        .from('department_catalog')
        .insert(extCatPayload)
        .select('*')
        .single();

      if (error && isMissingColumnError(error)) {
        const fallbackRes = await client
          .from('department_catalog')
          .insert({ name: trimmed })
          .select('*')
          .single();
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error || !data) {
        const msg = error?.message ?? 'Failed to add global department.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }

      const created = normalizeDepartmentCatalogItem(data as DepartmentCatalogItem);
      const audit = appendAuditLog({
        hotel_id: null,
        department_id: null,
        action: 'department_catalog.created',
        entity_type: 'department_catalog',
        entity_id: String(created.id),
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });

      setDepartmentCatalogLoaded(true);
      setState((prev) => ({
        ...prev,
        departmentCatalog: [...prev.departmentCatalog, created].sort((a, b) => a.id - b.id),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['department_catalog', 'audit_logs'], { silent: true });
      return { ok: true, item: created };
    },
    [state.departmentCatalog, appendAuditLog, insertAuditLog, refreshTables]
  );

  const renameGlobalDepartment = useCallback(
    async (id: number, newName: string): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.departmentCatalog.find((d) => d.id === id);
      if (!existing) {
        return { ok: false, error: 'Department was not found in the catalog.' };
      }
      if (isExemptDepartment(existing)) {
        return {
          ok: false,
          error: 'The built-in System / Exempt Reception department cannot be renamed.',
        };
      }

      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Department name is required.' };
      }

      const duplicate = state.departmentCatalog.some(
        (d) => d.id !== id && d.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Another department named "${trimmed}" already exists in the catalog.`,
        };
      }

      if (trimmed === existing.name) {
        return { ok: true };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const { data: updatedCatalogRow, error: catErr } = await client
        .from('department_catalog')
        .update({ name: trimmed })
        .eq('id', id)
        .select('*')
        .single();

      if (catErr || !updatedCatalogRow) {
        const msg = catErr?.message ?? 'Failed to rename global department.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }

      const updatedCatalog = normalizeDepartmentCatalogItem(
        updatedCatalogRow as DepartmentCatalogItem
      );

      // Sync name across all matching per-hotel department rows without touching IDs, is_active, staff, or ticket links
      const { data: allDeptsData, error: fetchDeptsErr } = await client
        .from('departments')
        .select('*');

      if (fetchDeptsErr) {
        setLiveError(fetchDeptsErr.message);
        return { ok: false, error: fetchDeptsErr.message };
      }

      const allDepts = (allDeptsData as Department[] | null)?.map(normalizeDepartment) ?? [];
      const matchingDepts = allDepts.filter(
        (d) =>
          (d.catalog_department_id !== null &&
            d.catalog_department_id !== undefined &&
            d.catalog_department_id === id) ||
          d.name.trim().toLowerCase() === existing.name.trim().toLowerCase()
      );
      const matchingDeptIds = matchingDepts.map((d) => d.id);

      let updatedHotelDeptRows: Department[] = [];
      if (matchingDeptIds.length > 0) {
        const { data: renamedRows, error: renameDeptsErr } = await client
          .from('departments')
          .update({ name: trimmed })
          .in('id', matchingDeptIds)
          .select('*');

        if (renameDeptsErr) {
          setLiveError(renameDeptsErr.message);
          return { ok: false, error: renameDeptsErr.message };
        }
        updatedHotelDeptRows =
          (renamedRows as Department[] | null)?.map(normalizeDepartment) ?? [];
      }

      // Update hotels.allowed_departments entries matching old name
      const { data: allHotelsData } = await client.from('hotels').select('*');
      const allHotels = (allHotelsData as Hotel[] | null)?.map(normalizeHotel) ?? state.hotels;
      const updatedHotelsById = new Map<number, Hotel>();
      for (const hotel of allHotels) {
        const hasOld = hotel.allowed_departments.some(
          (n) => n.trim().toLowerCase() === existing.name.trim().toLowerCase()
        );
        if (!hasOld) continue;
        const nextAllowed = Array.from(
          new Set(
            hotel.allowed_departments.map((n) =>
              n.trim().toLowerCase() === existing.name.trim().toLowerCase() ? trimmed : n
            )
          )
        );
        const { data: hotelUpdated, error: hotelErr } = await client
          .from('hotels')
          .update({ allowed_departments: nextAllowed })
          .eq('id', hotel.id)
          .select('*')
          .single();
        if (!hotelErr && hotelUpdated) {
          updatedHotelsById.set(hotel.id, normalizeHotel(hotelUpdated as Hotel));
        }
      }

      const audit = appendAuditLog({
        hotel_id: null,
        department_id: null,
        action: 'department_catalog.updated',
        entity_type: 'department_catalog',
        entity_id: String(id),
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updatedCatalog as unknown as Record<string, unknown>,
      });

      const updatedDeptById = new Map(updatedHotelDeptRows.map((d) => [d.id, d]));
      const matchingIdSet = new Set(matchingDeptIds);

      setState((prev) => ({
        ...prev,
        departmentCatalog: prev.departmentCatalog.map((d) => (d.id === id ? updatedCatalog : d)),
        departments: prev.departments.map((d) =>
          updatedDeptById.get(d.id) ??
          (matchingIdSet.has(d.id) ? { ...d, name: trimmed } : d)
        ),
        hotels: prev.hotels.map((h) => updatedHotelsById.get(h.id) ?? h),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['department_catalog', 'departments', 'hotels', 'audit_logs'], {
        silent: true,
      });
      return { ok: true };
    },
    [state.departmentCatalog, state.hotels, appendAuditLog, insertAuditLog, refreshTables]
  );

  const updateGlobalDepartmentDefaults = useCallback(
    async (
      id: number,
      payload: { description: string | null; routing_keywords: string | null }
    ): Promise<{ ok: boolean; error?: string; item?: DepartmentCatalogItem }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.departmentCatalog.find((d) => d.id === id);
      if (!existing) {
        return { ok: false, error: 'Department was not found in the catalog.' };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const nextDescription = normalizeDescriptionHint(payload.description);
      const nextKeywords = normalizeRoutingKeywords(payload.routing_keywords);

      const { data, error } = await client
        .from('department_catalog')
        .update({
          description: nextDescription,
          routing_keywords: nextKeywords,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error || !data) {
        const msg = error?.message ?? 'Failed to update department catalog defaults.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }

      const updatedItem = normalizeDepartmentCatalogItem(data as DepartmentCatalogItem);
      const audit = appendAuditLog({
        hotel_id: null,
        department_id: null,
        action: 'department_catalog.updated',
        entity_type: 'department_catalog',
        entity_id: String(id),
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updatedItem as unknown as Record<string, unknown>,
      });

      setState((prev) => ({
        ...prev,
        departmentCatalog: prev.departmentCatalog.map((d) => (d.id === id ? updatedItem : d)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['department_catalog', 'audit_logs'], { silent: true });
      return { ok: true, item: updatedItem };
    },
    [state.departmentCatalog, appendAuditLog, insertAuditLog, refreshTables]
  );

  const applyCatalogDefaultsToBlankHotelDepartments = useCallback(
    async (
      catalogId: number
    ): Promise<{ ok: boolean; updatedCount: number; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, updatedCount: 0, error: 'Reception accounts are read-only.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, updatedCount: 0, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      let catalogItem = state.departmentCatalog.find((c) => c.id === catalogId) ?? null;
      if (!catalogItem) {
        const { data: catData, error: catErr } = await client
          .from('department_catalog')
          .select('*')
          .eq('id', catalogId)
          .single();
        if (catErr || !catData) {
          return {
            ok: false,
            updatedCount: 0,
            error: catErr?.message ?? 'Catalog department not found.',
          };
        }
        catalogItem = normalizeDepartmentCatalogItem(catData as DepartmentCatalogItem);
      }

      const defaultDescription = normalizeDescriptionHint(catalogItem.description);
      const defaultKeywords = normalizeRoutingKeywords(catalogItem.routing_keywords);

      if (!defaultDescription && !defaultKeywords) {
        return {
          ok: false,
          updatedCount: 0,
          error:
            'Set a default description or routing keywords on this catalog item before applying to blank hotel rows.',
        };
      }

      const previousRowsById = new Map(
        state.departments
          .filter(
            (d) =>
              d.catalog_department_id === catalogId &&
              d.description == null &&
              d.routing_keywords == null
          )
          .map((d) => [d.id, d])
      );

      const { data: updatedRows, error } = await client
        .from('departments')
        .update({
          description: defaultDescription,
          routing_keywords: defaultKeywords,
        })
        .eq('catalog_department_id', catalogId)
        .is('description', null)
        .is('routing_keywords', null)
        .select('*');

      if (error) {
        setLiveError(error.message);
        return { ok: false, updatedCount: 0, error: error.message };
      }

      const normalizedUpdated =
        (updatedRows as Department[] | null)?.map(normalizeDepartment) ?? [];
      if (normalizedUpdated.length === 0) {
        return { ok: true, updatedCount: 0 };
      }

      const updatedById = new Map(normalizedUpdated.map((d) => [d.id, d]));
      const audits = normalizedUpdated.map((updatedRow) =>
        appendAuditLog({
          hotel_id: updatedRow.hotel_id,
          department_id: updatedRow.id,
          action: 'department.updated',
          entity_type: 'department',
          entity_id: String(updatedRow.id),
          old_data:
            (previousRowsById.get(updatedRow.id) as unknown as Record<string, unknown>) ?? {
              description: null,
              routing_keywords: null,
            },
          new_data: updatedRow as unknown as Record<string, unknown>,
        })
      );

      setState((prev) => ({
        ...prev,
        departments: prev.departments.map((d) => updatedById.get(d.id) ?? d),
        auditLogs: [...audits, ...prev.auditLogs],
      }));
      await Promise.all(audits.map((a) => insertAuditLog(a)));
      void refreshTables(['departments', 'audit_logs'], { silent: true });
      return { ok: true, updatedCount: normalizedUpdated.length };
    },
    [state.departmentCatalog, state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deleteGlobalDepartment = useCallback(
    async (id: number): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.departmentCatalog.find((d) => d.id === id);
      if (!existing) {
        return { ok: false, error: 'Department was not found in the catalog.' };
      }
      if (isExemptDepartment(existing)) {
        return {
          ok: false,
          error: 'The built-in System / Exempt Reception department cannot be deleted.',
        };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      // 1. Find all per-hotel department rows matching this global department
      const { data: allDeptsData, error: fetchDeptsErr } = await client
        .from('departments')
        .select('*');

      if (fetchDeptsErr) {
        setLiveError(fetchDeptsErr.message);
        return { ok: false, error: fetchDeptsErr.message };
      }

      const allDepts = (allDeptsData as Department[] | null)?.map(normalizeDepartment) ?? [];
      const matchingDepts = allDepts.filter(
        (d) =>
          (d.catalog_department_id !== null &&
            d.catalog_department_id !== undefined &&
            d.catalog_department_id === id) ||
          d.name.trim().toLowerCase() === existing.name.trim().toLowerCase()
      );
      const removedDeptIds = matchingDepts.map((d) => d.id);
      const removedDeptIdSet = new Set(removedDeptIds);
      const affectedHotelIds = Array.from(new Set(matchingDepts.map((d) => d.hotel_id)));

      let revokedStaffCount = 0;

      if (removedDeptIds.length > 0) {
        // 2. Revoke supervisor/worker access by removing deleted department IDs from assigned_departments
        const { data: allUsersData, error: fetchUsersErr } = await client
          .from('users')
          .select('id, assigned_departments');

        if (fetchUsersErr) {
          setLiveError(fetchUsersErr.message);
          return { ok: false, error: fetchUsersErr.message };
        }

        const affectedUsers = (
          (allUsersData as Array<{ id: string; assigned_departments: number[] | null }> | null) ??
          []
        ).filter(
          (u) =>
            Array.isArray(u.assigned_departments) &&
            u.assigned_departments.some((deptId) => removedDeptIdSet.has(Number(deptId)))
        );

        for (const staff of affectedUsers) {
          const nextAssigned = (staff.assigned_departments ?? [])
            .map((n) => Number(n))
            .filter((deptId) => !removedDeptIdSet.has(deptId));
          const { error: userUpdateErr } = await client
            .from('users')
            .update({ assigned_departments: nextAssigned })
            .eq('id', staff.id);
          if (userUpdateErr) {
            setLiveError(userUpdateErr.message);
            return { ok: false, error: userUpdateErr.message };
          }
          revokedStaffCount += 1;
        }

        // 3. Unroute tickets referencing deleted department IDs before deleting departments (FK safety)
        const { error: ticketUpdateErr } = await client
          .from('tickets')
          .update({ department_id: null })
          .in('department_id', removedDeptIds);

        if (ticketUpdateErr) {
          setLiveError(ticketUpdateErr.message);
          return { ok: false, error: ticketUpdateErr.message };
        }

        // 4. Remove the department from every hotel that has it
        const { error: deleteDeptsErr } = await client
          .from('departments')
          .delete()
          .in('id', removedDeptIds);

        if (deleteDeptsErr) {
          setLiveError(deleteDeptsErr.message);
          return { ok: false, error: deleteDeptsErr.message };
        }
      }

      // 5. Remove department name from hotels.allowed_departments where present
      const { data: allHotelsData } = await client.from('hotels').select('*');
      const allHotels = (allHotelsData as Hotel[] | null)?.map(normalizeHotel) ?? state.hotels;
      const updatedHotelsById = new Map<number, Hotel>();
      for (const hotel of allHotels) {
        const hasDept = hotel.allowed_departments.some(
          (n) => n.trim().toLowerCase() === existing.name.trim().toLowerCase()
        );
        if (!hasDept) continue;
        const nextAllowed = hotel.allowed_departments.filter(
          (n) => n.trim().toLowerCase() !== existing.name.trim().toLowerCase()
        );
        const { data: hotelUpdated, error: hotelErr } = await client
          .from('hotels')
          .update({ allowed_departments: nextAllowed })
          .eq('id', hotel.id)
          .select('*')
          .single();
        if (!hotelErr && hotelUpdated) {
          updatedHotelsById.set(hotel.id, normalizeHotel(hotelUpdated as Hotel));
        }
      }

      // 6. Delete the global catalog entry
      const { error: catDeleteErr } = await client
        .from('department_catalog')
        .delete()
        .eq('id', id);

      if (catDeleteErr) {
        setLiveError(catDeleteErr.message);
        return { ok: false, error: catDeleteErr.message };
      }

      const audit = appendAuditLog({
        hotel_id: null,
        department_id: null,
        action: 'department_catalog.deleted',
        entity_type: 'department_catalog',
        entity_id: String(id),
        old_data: {
          ...existing,
          affected_hotels_count: affectedHotelIds.length,
          revoked_staff_count: revokedStaffCount,
        },
        new_data: null,
      });

      setState((prev) => ({
        ...prev,
        departmentCatalog: prev.departmentCatalog.filter((d) => d.id !== id),
        departments: prev.departments.filter((d) => !removedDeptIdSet.has(d.id)),
        users: prev.users.map((u) => ({
          ...u,
          assigned_departments: u.assigned_departments.filter(
            (deptId) => !removedDeptIdSet.has(deptId)
          ),
        })),
        tickets: prev.tickets.map((t) =>
          t.department_id !== null && removedDeptIdSet.has(t.department_id)
            ? { ...t, department_id: null }
            : t
        ),
        hotels: prev.hotels.map((h) => updatedHotelsById.get(h.id) ?? h),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(
        ['department_catalog', 'departments', 'users', 'tickets', 'hotels', 'audit_logs'],
        { silent: true }
      );
      return { ok: true };
    },
    [state.departmentCatalog, state.hotels, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Per-hotel Departments management
  const toggleHotelDepartment = useCallback(
    async (
      hotelId: number,
      deptName: string,
      nextActive: boolean,
      catalogDepartmentId?: number | null
    ) => {
      if (currentUserRef.current?.role === 'reception') return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);

      const trimmedName = deptName.trim();
      let resolvedCatalogId: number | null =
        typeof catalogDepartmentId === 'number' && Number.isFinite(catalogDepartmentId)
          ? catalogDepartmentId
          : state.departmentCatalog.find(
              (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase()
            )?.id ?? null;

      if (resolvedCatalogId === null && trimmedName) {
        const { data: catalogRows } = await client
          .from('department_catalog')
          .select('id, name');
        if (Array.isArray(catalogRows)) {
          const matchedCatalog = catalogRows.find(
            (r) => String(r.name ?? '').trim().toLowerCase() === trimmedName.toLowerCase()
          );
          if (matchedCatalog && Number.isFinite(Number(matchedCatalog.id))) {
            resolvedCatalogId = Number(matchedCatalog.id);
          }
        }
      }

      const existing = state.departments.find(
        (d) =>
          d.hotel_id === hotelId &&
          ((resolvedCatalogId !== null && d.catalog_department_id === resolvedCatalogId) ||
            d.name.trim().toLowerCase() === trimmedName.toLowerCase())
      );

      const catalogMatch = state.departmentCatalog.find(
        (c) =>
          (resolvedCatalogId !== null && c.id === resolvedCatalogId) ||
          c.name.trim().toLowerCase() === trimmedName.toLowerCase()
      );
      const isExempt = isExemptDepartment({
        name: existing?.name ?? catalogMatch?.name ?? trimmedName,
        counts_toward_limit: existing?.counts_toward_limit ?? catalogMatch?.counts_toward_limit,
        is_system_default: existing?.is_system_default ?? catalogMatch?.is_system_default,
      });

      if (!nextActive && isExempt) {
        setLiveError('Built-in Recepcija is a system exempt department and cannot be deactivated.');
        return;
      }

      if (nextActive && !isExempt) {
        const targetHotel = state.hotels.find((h) => h.id === hotelId);
        const hotelDepts = state.departments.filter((d) => d.hotel_id === hotelId);
        const currentlyActive = existing?.is_active ?? false;
        if (
          !currentlyActive &&
          computeDepartmentQuotaSummary(hotelDepts, targetHotel).limitReached
        ) {
          setLiveError(
            `Department limit reached: maximum ${targetHotel?.max_departments_limit ?? 0} billable active departments allowed on this plan.`
          );
          return;
        }
      }

      if (existing) {
        const updatePayload: { is_active: boolean; catalog_department_id?: number } = {
          is_active: nextActive,
        };
        if (
          (existing.catalog_department_id === null ||
            existing.catalog_department_id === undefined) &&
          resolvedCatalogId !== null
        ) {
          updatePayload.catalog_department_id = resolvedCatalogId;
        }

        const { data, error } = await client
          .from('departments')
          .update(updatePayload)
          .eq('id', existing.id)
          .select('*')
          .single();
        if (error) {
          setLiveError(error.message);
          return;
        }
        const updated = data
          ? normalizeDepartment(data as Department)
          : {
              ...existing,
              is_active: nextActive,
              catalog_department_id:
                existing.catalog_department_id ?? resolvedCatalogId ?? null,
            };
        const audit = appendAuditLog({
          hotel_id: hotelId,
          department_id: updated.id,
          action: nextActive ? 'department.enabled' : 'department.disabled',
          entity_type: 'department',
          entity_id: String(updated.id),
          old_data: existing as unknown as Record<string, unknown>,
          new_data: updated as unknown as Record<string, unknown>,
        });
        setState((prev) => ({
          ...prev,
          departments: prev.departments.map((d) => (d.id === updated.id ? updated : d)),
          auditLogs: [audit, ...prev.auditLogs],
        }));
        await insertAuditLog(audit);
      } else {
        const extInsert: DepartmentInsertPayload = {
          hotel_id: hotelId,
          name: trimmedName,
          is_active: nextActive,
          catalog_department_id: resolvedCatalogId,
          counts_toward_limit: !isExempt,
          is_system_default: isExempt,
        };
        let { data, error } = await client
          .from('departments')
          .insert(extInsert)
          .select('*')
          .single();
        if (error && isMissingColumnError(error)) {
          const baseInsert: DepartmentInsertPayload = {
            hotel_id: hotelId,
            name: trimmedName,
            is_active: nextActive,
            catalog_department_id: resolvedCatalogId,
          };
          const fallbackRes = await client
            .from('departments')
            .insert(baseInsert)
            .select('*')
            .single();
          data = fallbackRes.data;
          error = fallbackRes.error;
        }
        if (error || !data) {
          setLiveError(error?.message ?? 'Failed to create department.');
          return;
        }
        const created = normalizeDepartment(data as Department);
        const audit = appendAuditLog({
          hotel_id: hotelId,
          department_id: created.id,
          action: 'department.created',
          entity_type: 'department',
          entity_id: String(created.id),
          old_data: null,
          new_data: created as unknown as Record<string, unknown>,
        });
        setState((prev) => ({
          ...prev,
          departments: [...prev.departments, created],
          auditLogs: [audit, ...prev.auditLogs],
        }));
        await insertAuditLog(audit);
      }
      void refreshTables(['departments', 'audit_logs'], { silent: true });
    },
    [state.departments, state.departmentCatalog, state.hotels, appendAuditLog, insertAuditLog, refreshTables]
  );

  const createDepartment = useCallback(
    async (hotelId: number, name: string, catalogDepartmentId?: number | null) => {
      if (currentUserRef.current?.role === 'reception') return;
      await toggleHotelDepartment(hotelId, name.trim(), true, catalogDepartmentId);
    },
    [toggleHotelDepartment]
  );

  const updateDepartmentRoutingHints = useCallback(
    async (
      departmentId: number,
      payload: { description: string | null; routing_keywords: string | null }
    ): Promise<{ ok: boolean; error?: string; department?: Department }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.departments.find((d) => d.id === departmentId);
      if (!existing) {
        return { ok: false, error: 'Hotel department row was not found.' };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const nextDescription = normalizeDescriptionHint(payload.description);
      const nextKeywords = normalizeRoutingKeywords(payload.routing_keywords);

      const { data, error } = await client
        .from('departments')
        .update({
          description: nextDescription,
          routing_keywords: nextKeywords,
        })
        .eq('id', departmentId)
        .select('*')
        .single();

      if (error || !data) {
        const msg = error?.message ?? 'Failed to update department routing hints.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }

      const updatedDept = normalizeDepartment(data as Department);
      const audit = appendAuditLog({
        hotel_id: updatedDept.hotel_id,
        department_id: updatedDept.id,
        action: 'department.updated',
        entity_type: 'department',
        entity_id: String(updatedDept.id),
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updatedDept as unknown as Record<string, unknown>,
      });

      setState((prev) => ({
        ...prev,
        departments: prev.departments.map((d) => (d.id === departmentId ? updatedDept : d)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['departments', 'audit_logs'], { silent: true });
      return { ok: true, department: updatedDept };
    },
    [state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Users CRUD
  const createUser = useCallback(
    async (payload: CreateUserPayload): Promise<{ ok: boolean; error?: string }> => {
      const caller = currentUserRef.current;
      if (!caller || caller.role === 'reception') {
        return { ok: false, error: 'Nemate ovlaštenje za kreiranje korisničkih naloga.' };
      }
      if (payload.role === 'reception' && caller.role !== 'superadmin' && caller.role !== 'admin') {
        return {
          ok: false,
          error: 'Only Super Admins and Hotel Admins can create Reception accounts.',
        };
      }
      if (caller.role === 'admin') {
        if (payload.hotel_id !== caller.hotel_id) {
          return {
            ok: false,
            error: 'Hotel Admins can only create staff accounts for their own hotel.',
          };
        }
        if (
          payload.role !== 'supervisor' &&
          payload.role !== 'worker' &&
          payload.role !== 'reception'
        ) {
          return {
            ok: false,
            error: 'Hotel Admins can only create Supervisor, Worker, or Reception accounts.',
          };
        }
      }
      if (
        payload.role === 'supervisor' &&
        payload.assigned_departments.some((deptId) => {
          const dept = state.departments.find((d) => d.id === deptId);
          return dept ? isExemptDepartment(dept) : false;
        })
      ) {
        return {
          ok: false,
          error: 'Recepcija is a system view-only department and cannot be assigned to a Supervisor.',
        };
      }
      const sanitizedDepartments =
        payload.role === 'reception' ? [] : payload.assigned_departments;
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not configured.' };
      }
      setLiveError(null);

      const cleanEmail = payload.email.trim().toLowerCase();
      const cleanName = payload.full_name.trim();
      const phoneValidation = validateOptionalPhoneNumber(payload.phone_number);
      if (!phoneValidation.ok) {
        setLiveError(phoneValidation.error);
        return { ok: false, error: phoneValidation.error };
      }
      const cleanPhone = phoneValidation.value;
      const passwordToUse =
        payload.password && payload.password.length >= 6
          ? payload.password
          : `iPrijava!${Math.random().toString(36).slice(2, 10)}`;

      try {
        const { data: sessionData } = await client.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          const msg = 'Your session has expired. Please sign in again.';
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        const mustChangePassword = Boolean(payload.must_change_password);
        const requestBody = {
          full_name: cleanName,
          email: cleanEmail,
          phone_number: cleanPhone,
          password: passwordToUse,
          role: payload.role,
          hotel_id: payload.hotel_id,
          assigned_departments: sanitizedDepartments,
          must_change_password: mustChangePassword,
        };

        let createdUserRow: StaffUser | null = null;
        let shouldTryEdgeFunction = false;
        let expressMissingKey = false;

        try {
          const serverRes = await fetch('/api/create-user', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(requestBody),
          });

          const contentType = serverRes.headers.get('content-type') ?? '';
          if (contentType.includes('application/json')) {
            const serverJson = (await serverRes.json()) as {
              ok?: boolean;
              code?: string;
              error?: string;
              user?: StaffUser;
            };

            if (serverRes.ok && serverJson.ok && serverJson.user) {
              createdUserRow = serverJson.user;
            } else if (
              serverRes.status === 503 &&
              serverJson.code === 'SERVER_SERVICE_ROLE_MISSING'
            ) {
              expressMissingKey = true;
              shouldTryEdgeFunction = true;
            } else if (serverRes.status === 404) {
              shouldTryEdgeFunction = true;
            } else {
              const msg =
                serverJson.error ?? 'Failed to create user account on server.';
              setLiveError(msg);
              return { ok: false, error: msg };
            }
          } else {
            shouldTryEdgeFunction = true;
          }
        } catch {
          shouldTryEdgeFunction = true;
        }

        if (!createdUserRow && shouldTryEdgeFunction) {
          const { data: fnData, error: fnError } = await client.functions.invoke(
            'create-user',
            {
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
              body: requestBody,
            }
          );

          if (fnError) {
            let fnErrMsg = fnError.message || 'Failed to invoke create-user function.';
            const ctx = (fnError as { context?: unknown }).context;
            if (ctx && typeof (ctx as Response).json === 'function') {
              try {
                const errBody = (await (ctx as Response).clone().json()) as {
                  error?: string;
                };
                if (typeof errBody?.error === 'string' && errBody.error.trim()) {
                  fnErrMsg = errBody.error.trim();
                }
              } catch {
                // Keep default Edge Function error message
              }
            }
            const isUnavailable =
              /failed to send a request to the edge function|404|not found/i.test(
                fnErrMsg
              );
            const msg =
              isUnavailable || expressMissingKey
                ? isUnavailable
                  ? 'Server-side user creation is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server or deploy the create-user Supabase Edge Function.'
                  : fnErrMsg
                : fnErrMsg;
            setLiveError(msg);
            return { ok: false, error: msg };
          }

          const fnPayload = fnData as {
            ok?: boolean;
            error?: string;
            user?: StaffUser;
          } | null;

          if (!fnPayload?.ok || !fnPayload.user) {
            const msg =
              fnPayload?.error ?? 'Failed to create staff user record.';
            setLiveError(msg);
            return { ok: false, error: msg };
          }

          createdUserRow = fnPayload.user;
        }

        if (!createdUserRow) {
          const msg = 'Failed to create staff user record.';
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        const created = normalizeUser(createdUserRow);
        const audit = appendAuditLog({
          hotel_id: created.hotel_id,
          department_id: created.assigned_departments[0] ?? null,
          action: 'user.created',
          entity_type: 'user',
          entity_id: String(created.id),
          old_data: null,
          new_data: created as unknown as Record<string, unknown>,
        });
        setState((prev) => ({
          ...prev,
          users: [...prev.users, created],
          auditLogs: [audit, ...prev.auditLogs],
        }));
        await insertAuditLog(audit);
        void refreshTables(['users', 'audit_logs'], { silent: true });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected error creating staff user.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  const updateUser = useCallback(
    async (
      id: string,
      updates: Partial<
        Pick<
          StaffUser,
          'full_name' | 'email' | 'phone_number' | 'role' | 'hotel_id' | 'assigned_departments'
        >
      >
    ): Promise<{ ok: boolean; error?: string }> => {
      const caller = currentUserRef.current;
      if (!caller || caller.role === 'reception' || caller.role === 'worker') {
        return { ok: false, error: 'Nemate ovlaštenje za uređivanje korisničkih naloga.' };
      }
      const existing = state.users.find((u) => u.id === id);
      if (!existing) {
        return { ok: false, error: 'Target user not found.' };
      }
      if (caller.role === 'admin' && existing.hotel_id !== caller.hotel_id) {
        return {
          ok: false,
          error: 'Hotel Admins can only edit staff accounts for their own hotel.',
        };
      }
      if (caller.role === 'supervisor') {
        const sharesDepartment = caller.assigned_departments.some((deptId) =>
          existing.assigned_departments.includes(deptId)
        );
        if (
          existing.hotel_id !== caller.hotel_id ||
          existing.role !== 'worker' ||
          !sharesDepartment
        ) {
          return {
            ok: false,
            error: 'Supervisors can only edit workers in their own assigned departments.',
          };
        }
      }
      if (
        updates.role === 'reception' &&
        caller.role !== 'superadmin' &&
        caller.role !== 'admin'
      ) {
        return {
          ok: false,
          error: 'Only Super Admins and Hotel Admins can assign the Reception role.',
        };
      }

      const nextFullName =
        updates.full_name !== undefined ? updates.full_name.trim() : existing.full_name.trim();
      const nextEmail =
        updates.email !== undefined
          ? updates.email.trim().toLowerCase()
          : existing.email.trim().toLowerCase();

      if (!nextFullName) {
        return { ok: false, error: 'Full name is required.' };
      }
      if (!nextEmail) {
        return { ok: false, error: 'A valid email address is required.' };
      }

      let nextPhone = existing.phone_number;
      if (updates.phone_number !== undefined) {
        const phoneValidation = validateOptionalPhoneNumber(updates.phone_number);
        if (!phoneValidation.ok) {
          setLiveError(phoneValidation.error);
          return { ok: false, error: phoneValidation.error };
        }
        nextPhone = phoneValidation.value;
      }

      const effectiveRole = updates.role ?? existing.role;
      const effectiveHotelId =
        updates.hotel_id !== undefined ? updates.hotel_id : existing.hotel_id;
      const effectiveDepartments =
        effectiveRole === 'reception'
          ? []
          : updates.assigned_departments !== undefined
          ? effectiveRole === 'supervisor'
            ? updates.assigned_departments.filter((deptId) => {
                const dept = state.departments.find((d) => d.id === deptId);
                return dept ? !isExemptDepartment(dept) : true;
              })
            : updates.assigned_departments
          : existing.assigned_departments;

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not configured.' };
      }
      setLiveError(null);

      try {
        const { data: sessionData } = await client.auth.getSession();
        let activeSession = sessionData.session;
        const expiresAtMs = activeSession?.expires_at ? activeSession.expires_at * 1000 : 0;
        if (!activeSession?.access_token || (expiresAtMs > 0 && expiresAtMs <= Date.now() + 30_000)) {
          const { data: refreshed } = await client.auth.refreshSession();
          if (refreshed.session?.access_token) {
            activeSession = refreshed.session;
          }
        }

        const accessToken = activeSession?.access_token;
        if (!accessToken) {
          const msg = 'Your session has expired. Please sign in again.';
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        type EditInvokeMode = 'strict' | 'aliases' | 'aliases-omit-null-phone';

        const invokeEditUser = async (token: string, mode: EditInvokeMode = 'strict') => {
          const fallbackPhone = nextPhone ?? '';
          const phoneFields =
            mode === 'aliases-omit-null-phone' && nextPhone === null
              ? {}
              : {
                  phone_number: fallbackPhone,
                  phoneNumber: fallbackPhone,
                  phone: fallbackPhone,
                };

          const body: Record<string, unknown> =
            mode === 'strict'
              ? {
                  targetUserId: id,
                  full_name: nextFullName,
                  email: nextEmail,
                  phone_number: nextPhone,
                }
              : {
                  targetUserId: id,
                  userId: id,
                  user_id: id,
                  id,
                  full_name: nextFullName,
                  fullName: nextFullName,
                  name: nextFullName,
                  email: nextEmail,
                  ...phoneFields,
                };

          return client.functions.invoke('edit-user', {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body,
          });
        };

        const extractFnInvocationError = async (error: unknown) => {
          const errObj = error as { message?: string; name?: string; context?: unknown };
          let fnErrMsg = errObj.message || 'Failed to invoke edit-user Edge Function.';
          let parsedErrorBody: Record<string, unknown> | null = null;
          const ctx = errObj.context;
          const httpStatus =
            ctx && typeof (ctx as Response).status === 'number'
              ? (ctx as Response).status
              : undefined;

          if (ctx && typeof (ctx as Response).text === 'function') {
            try {
              const rawText =
                typeof (ctx as Response).clone === 'function'
                  ? await (ctx as Response).clone().text()
                  : await (ctx as Response).text();
              if (rawText && rawText.trim()) {
                try {
                  const parsed = JSON.parse(rawText) as unknown;
                  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    parsedErrorBody = parsed as Record<string, unknown>;
                    const candidate =
                      parsedErrorBody.error ??
                      parsedErrorBody.message ??
                      parsedErrorBody.msg;
                    const details =
                      typeof parsedErrorBody.details === 'string' && parsedErrorBody.details.trim()
                        ? parsedErrorBody.details.trim()
                        : '';
                    if (typeof candidate === 'string' && candidate.trim()) {
                      fnErrMsg = details ? `${candidate.trim()}: ${details}` : candidate.trim();
                    } else if (details) {
                      fnErrMsg = details;
                    }
                  }
                } catch {
                  fnErrMsg = rawText.trim();
                }
              }
            } catch {
              // Keep default Edge Function error message
            }
          }

          return { fnErrMsg, parsedErrorBody, httpStatus };
        };

        const parseFnPayload = (raw: unknown) => {
          let parsedData: unknown = raw;
          if (typeof raw === 'string') {
            try {
              parsedData = JSON.parse(raw);
            } catch {
              parsedData = null;
            }
          }
          return parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)
            ? (parsedData as {
                ok?: boolean;
                success?: boolean;
                error?: string;
                details?: string;
                user?: StaffUser;
              })
            : null;
        };

        let activeToken = accessToken;
        let { data: fnData, error: fnError } = await invokeEditUser(activeToken, 'strict');

        // Retry once with a refreshed session if the gateway or Edge Function rejected a stale JWT
        if (fnError) {
          const status = (fnError as { context?: { status?: number } }).context?.status;
          if (status === 401) {
            const { data: refreshed } = await client.auth.refreshSession();
            const freshToken = refreshed.session?.access_token;
            if (freshToken) {
              activeToken = freshToken;
              const retryRes = await invokeEditUser(activeToken, 'strict');
              fnData = retryRes.data;
              fnError = retryRes.error;
            }
          }
        }

        const isLegacyFieldMismatchMessage = (msg: string) =>
          /user\s*id\s*(is\s*)?required|missing\s*user\s*id|invalid\s+name,\s*email\s+or\s+phone\s+number/i.test(
            msg
          );
        const isInvalidFieldsMessage = (msg: string) =>
          /invalid\s+name,\s*email\s+or\s+phone\s+number/i.test(msg);

        const getInvocationErrorText = async (
          err: unknown,
          data: unknown
        ): Promise<{
          errText: string | null;
          cachedErr: Awaited<ReturnType<typeof extractFnInvocationError>> | null;
        }> => {
          if (err) {
            const extracted = await extractFnInvocationError(err);
            return { errText: extracted.fnErrMsg, cachedErr: extracted };
          }
          const parsed = parseFnPayload(data);
          if (parsed && (parsed.ok === false || parsed.success === false) && typeof parsed.error === 'string') {
            return { errText: parsed.error, cachedErr: null };
          }
          return { errText: null, cachedErr: null };
        };

        let { errText, cachedErr: cachedFnErr } = await getInvocationErrorText(fnError, fnData);
        if (errText && isLegacyFieldMismatchMessage(errText)) {
          const aliasRetry = await invokeEditUser(activeToken, 'aliases');
          fnData = aliasRetry.data;
          fnError = aliasRetry.error;
          const retryCheck = await getInvocationErrorText(fnError, fnData);
          errText = retryCheck.errText;
          cachedFnErr = retryCheck.cachedErr;

          if (errText && isInvalidFieldsMessage(errText) && nextPhone === null) {
            const omitPhoneRetry = await invokeEditUser(activeToken, 'aliases-omit-null-phone');
            fnData = omitPhoneRetry.data;
            fnError = omitPhoneRetry.error;
            cachedFnErr = null;
          }
        }

        if (fnError) {
          const { fnErrMsg, parsedErrorBody, httpStatus } =
            cachedFnErr ?? (await extractFnInvocationError(fnError));

          const isFetchOrMissingFunction =
            fnError.name === 'FunctionsFetchError' ||
            /failed to send a request to the edge function/i.test(fnErrMsg) ||
            (httpStatus === 404 && parsedErrorBody?.ok !== false);

          const msg = isFetchOrMissingFunction
            ? 'The edit-user Supabase Edge Function is not deployed or unreachable. Deploy supabase/functions/edit-user and try again.'
            : fnErrMsg;
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        const fnPayload = parseFnPayload(fnData);
        const isSuccess = Boolean(
          fnPayload && (fnPayload.ok === true || fnPayload.success === true)
        );

        if (!isSuccess) {
          const baseErr = fnPayload?.error ?? 'Failed to update user account.';
          const detailErr =
            typeof fnPayload?.details === 'string' && fnPayload.details.trim()
              ? `: ${fnPayload.details.trim()}`
              : '';
          const msg = `${baseErr}${detailErr}`;
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        let latestUserRow: StaffUser = fnPayload?.user ?? {
          ...existing,
          full_name: nextFullName,
          email: nextEmail,
          phone_number: nextPhone,
        };
        const normalizedIdentityUser = normalizeUser(latestUserRow);

        // Immediately sync updated identity fields (full_name, email, phone_number) in local state
        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === id ? normalizedIdentityUser : u)),
        }));
        if (currentUserRef.current?.id === id) {
          currentUserRef.current = normalizedIdentityUser;
          setCurrentUser(normalizedIdentityUser);
        }

        // Preserve existing Edit User capability when role, hotel_id, or assigned_departments also changed
        const roleChanged = effectiveRole !== existing.role;
        const hotelChanged = effectiveHotelId !== existing.hotel_id;
        const sortedPrevDepts = [...existing.assigned_departments].sort((a, b) => a - b);
        const sortedNextDepts = [...effectiveDepartments].sort((a, b) => a - b);
        const deptsChanged =
          sortedPrevDepts.length !== sortedNextDepts.length ||
          sortedPrevDepts.some((val, idx) => val !== sortedNextDepts[idx]);

        if (roleChanged || hotelChanged || deptsChanged) {
          const extraUpdates: Record<string, unknown> = {};
          if (roleChanged) extraUpdates.role = effectiveRole;
          if (hotelChanged) extraUpdates.hotel_id = effectiveHotelId;
          if (deptsChanged || roleChanged) {
            extraUpdates.assigned_departments = effectiveDepartments;
          }

          const { data: extraData, error: extraError } = await client
            .from('users')
            .update(extraUpdates)
            .eq('id', id)
            .select('*')
            .single();

          if (extraError) {
            void refreshTables(['users'], { silent: true });
            setLiveError(extraError.message);
            return { ok: false, error: extraError.message };
          }
          if (extraData) {
            latestUserRow = extraData as StaffUser;
          }
        }

        const updated = normalizeUser(latestUserRow);
        const audit = appendAuditLog({
          hotel_id: updated.hotel_id,
          department_id: updated.assigned_departments[0] ?? null,
          action: 'user.updated',
          entity_type: 'user',
          entity_id: id,
          old_data: existing as unknown as Record<string, unknown>,
          new_data: updated as unknown as Record<string, unknown>,
        });
        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === id ? updated : u)),
          auditLogs: [audit, ...prev.auditLogs],
        }));
        if (currentUser?.id === id || currentUserRef.current?.id === id) {
          currentUserRef.current = updated;
          setCurrentUser(updated);
        }
        await insertAuditLog(audit);
        await refreshTables(['users', 'audit_logs'], { silent: true });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected error updating user.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.users, state.departments, currentUser, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deactivateUser = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.users.find((u) => u.id === id);
      if (!existing) return { ok: false, error: 'User account not found.' };
      if (existing.role === 'superadmin') {
        return { ok: false, error: 'Superadmin accounts cannot be deactivated.' };
      }
      if (existing.account_status === 'deleted') {
        return { ok: false, error: 'Deleted profiles cannot be deactivated.' };
      }
      const client = getSupabaseClient();
      if (!client) return { ok: false, error: 'Supabase is not configured.' };
      setLiveError(null);

      try {
        if (existing.role === 'admin' && existing.hotel_id !== null) {
          const targetHotelId = existing.hotel_id;

          const { error: staffErr } = await client
            .from('users')
            .update({ account_status: 'deactivated' })
            .eq('hotel_id', targetHotelId)
            .in('role', ['admin', 'supervisor', 'worker', 'reception'])
            .neq('account_status', 'deleted');

          if (staffErr) {
            setLiveError(staffErr.message);
            return { ok: false, error: staffErr.message };
          }

          const { error: roomsErr } = await client
            .from('rooms')
            .update({ is_active: false })
            .eq('hotel_id', targetHotelId);

          if (roomsErr) {
            setLiveError(roomsErr.message);
            return { ok: false, error: roomsErr.message };
          }

          const { error: hotelErr } = await client
            .from('hotels')
            .update({ is_active: false })
            .eq('id', targetHotelId);

          if (hotelErr && !/column .*is_active.* does not exist/i.test(hotelErr.message)) {
            setLiveError(hotelErr.message);
            return { ok: false, error: hotelErr.message };
          }

          const audit = appendAuditLog({
            hotel_id: targetHotelId,
            department_id: null,
            action: 'hotel_admin.deactivated',
            entity_type: 'user',
            entity_id: id,
            old_data: existing as unknown as Record<string, unknown>,
            new_data: {
              ...existing,
              account_status: 'deactivated',
              cascaded_hotel_id: targetHotelId,
            },
          });

          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u.hotel_id === targetHotelId &&
              u.role !== 'superadmin' &&
              u.account_status !== 'deleted'
                ? { ...u, account_status: 'deactivated' }
                : u
            ),
            rooms: prev.rooms.map((r) =>
              r.hotel_id === targetHotelId ? { ...r, is_active: false } : r
            ),
            hotels: prev.hotels.map((h) =>
              h.id === targetHotelId ? { ...h, is_active: false } : h
            ),
            auditLogs: [audit, ...prev.auditLogs],
          }));

          await insertAuditLog(audit);
          void refreshTables(['users', 'rooms', 'hotels', 'audit_logs'], { silent: true });
          return { ok: true };
        }

        const { data, error } = await client
          .from('users')
          .update({ account_status: 'deactivated' })
          .eq('id', id)
          .select('*')
          .single();

        if (error) {
          setLiveError(error.message);
          return { ok: false, error: error.message };
        }

        const updated = data
          ? normalizeUser(data as StaffUser)
          : { ...existing, account_status: 'deactivated' as const };
        const audit = appendAuditLog({
          hotel_id: updated.hotel_id,
          department_id: updated.assigned_departments[0] ?? null,
          action: 'user.deactivated',
          entity_type: 'user',
          entity_id: id,
          old_data: existing as unknown as Record<string, unknown>,
          new_data: updated as unknown as Record<string, unknown>,
        });

        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === id ? updated : u)),
          auditLogs: [audit, ...prev.auditLogs],
        }));

        await insertAuditLog(audit);
        void refreshTables(['users', 'audit_logs'], { silent: true });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to deactivate account.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.users, appendAuditLog, insertAuditLog, refreshTables]
  );

  const reactivateUser = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.users.find((u) => u.id === id);
      if (!existing) return { ok: false, error: 'User account not found.' };
      if (existing.account_status === 'deleted') {
        return { ok: false, error: 'Deleted profiles cannot be reactivated.' };
      }
      const client = getSupabaseClient();
      if (!client) return { ok: false, error: 'Supabase is not configured.' };
      setLiveError(null);

      try {
        if (existing.role === 'admin' && existing.hotel_id !== null) {
          const targetHotelId = existing.hotel_id;
          const targetHotel = state.hotels.find((h) => h.id === targetHotelId);

          const { error: staffErr } = await client
            .from('users')
            .update({ account_status: 'active' })
            .eq('hotel_id', targetHotelId)
            .in('role', ['admin', 'supervisor', 'worker', 'reception'])
            .eq('account_status', 'deactivated');

          if (staffErr) {
            setLiveError(staffErr.message);
            return { ok: false, error: staffErr.message };
          }

          const { error: hotelErr } = await client
            .from('hotels')
            .update({ is_active: true })
            .eq('id', targetHotelId);

          if (hotelErr && !/column .*is_active.* does not exist/i.test(hotelErr.message)) {
            setLiveError(hotelErr.message);
            return { ok: false, error: hotelErr.message };
          }

          const hotelRooms = sortRooms(state.rooms.filter((r) => r.hotel_id === targetHotelId));
          const isLimitedRooms = targetHotel?.room_access_mode === 'limited';
          const maxRooms = Math.max(0, targetHotel?.max_rooms_limit ?? 25);

          if (hotelRooms.length > 0) {
            if (isLimitedRooms) {
              const idsToActivate = hotelRooms.slice(0, maxRooms).map((r) => r.id);
              if (idsToActivate.length > 0) {
                const { error: roomsErr } = await client
                  .from('rooms')
                  .update({ is_active: true })
                  .in('id', idsToActivate);
                if (roomsErr) {
                  setLiveError(roomsErr.message);
                  return { ok: false, error: roomsErr.message };
                }
              }
            } else {
              const { error: roomsErr } = await client
                .from('rooms')
                .update({ is_active: true })
                .eq('hotel_id', targetHotelId);
              if (roomsErr) {
                setLiveError(roomsErr.message);
                return { ok: false, error: roomsErr.message };
              }
            }
          }

          const activatedRoomIdSet = new Set(
            isLimitedRooms
              ? hotelRooms.slice(0, maxRooms).map((r) => r.id)
              : hotelRooms.map((r) => r.id)
          );

          const audit = appendAuditLog({
            hotel_id: targetHotelId,
            department_id: null,
            action: 'hotel_admin.reactivated',
            entity_type: 'user',
            entity_id: id,
            old_data: existing as unknown as Record<string, unknown>,
            new_data: {
              ...existing,
              account_status: 'active',
              cascaded_hotel_id: targetHotelId,
            },
          });

          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u.hotel_id === targetHotelId &&
              u.role !== 'superadmin' &&
              u.account_status === 'deactivated'
                ? { ...u, account_status: 'active' }
                : u
            ),
            rooms: prev.rooms.map((r) =>
              r.hotel_id === targetHotelId && activatedRoomIdSet.has(r.id)
                ? { ...r, is_active: true }
                : r
            ),
            hotels: prev.hotels.map((h) =>
              h.id === targetHotelId ? { ...h, is_active: true } : h
            ),
            auditLogs: [audit, ...prev.auditLogs],
          }));

          await insertAuditLog(audit);
          void refreshTables(['users', 'rooms', 'hotels', 'audit_logs'], { silent: true });
          return { ok: true };
        }

        const { data, error } = await client
          .from('users')
          .update({ account_status: 'active' })
          .eq('id', id)
          .select('*')
          .single();

        if (error) {
          setLiveError(error.message);
          return { ok: false, error: error.message };
        }

        const updated = data
          ? normalizeUser(data as StaffUser)
          : { ...existing, account_status: 'active' as const };
        const audit = appendAuditLog({
          hotel_id: updated.hotel_id,
          department_id: updated.assigned_departments[0] ?? null,
          action: 'user.reactivated',
          entity_type: 'user',
          entity_id: id,
          old_data: existing as unknown as Record<string, unknown>,
          new_data: updated as unknown as Record<string, unknown>,
        });

        setState((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.id === id ? updated : u)),
          auditLogs: [audit, ...prev.auditLogs],
        }));

        await insertAuditLog(audit);
        void refreshTables(['users', 'audit_logs'], { silent: true });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to reactivate account.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.users, state.hotels, state.rooms, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deleteUser = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      const targetUserId = typeof id === 'string' ? id.trim() : '';
      if (!targetUserId) {
        return { ok: false, error: 'A valid targetUserId UUID is required.' };
      }
      const existing = state.users.find((u) => u.id === targetUserId);
      const client = getSupabaseClient();
      if (!client) {
        const msg =
          'Supabase client is not configured (missing supabaseUrl or supabaseAnonKey).';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
      setLiveError(null);

      try {
        const { data: sessionData } = await client.auth.getSession();
        let activeSession = sessionData.session;
        const expiresAtMs = activeSession?.expires_at ? activeSession.expires_at * 1000 : 0;
        if (!activeSession?.access_token || (expiresAtMs > 0 && expiresAtMs <= Date.now() + 30_000)) {
          const { data: refreshed } = await client.auth.refreshSession();
          if (refreshed.session?.access_token) {
            activeSession = refreshed.session;
          }
        }

        const accessToken = activeSession?.access_token;
        if (!accessToken) {
          const msg = 'Your session has expired. Please sign in again.';
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        const invokeDeleteUser = async (token: string) =>
          client.functions.invoke('delete-user', {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body: {
              targetUserId,
            },
          });

        let { data: fnData, error: fnError } = await invokeDeleteUser(accessToken);

        // Retry once with a refreshed session if the gateway or Edge Function rejected a stale JWT
        if (fnError) {
          const status = (fnError as { context?: { status?: number } }).context?.status;
          if (status === 401) {
            const { data: refreshed } = await client.auth.refreshSession();
            const freshToken = refreshed.session?.access_token;
            if (freshToken) {
              const retryRes = await invokeDeleteUser(freshToken);
              fnData = retryRes.data;
              fnError = retryRes.error;
            }
          }
        }

        if (fnError) {
          let fnErrMsg = fnError.message || 'Failed to invoke delete-user Edge Function.';
          let parsedErrorBody: Record<string, unknown> | null = null;
          const ctx = (fnError as { context?: unknown }).context;
          const httpStatus =
            ctx && typeof (ctx as Response).status === 'number'
              ? (ctx as Response).status
              : undefined;

          if (ctx && typeof (ctx as Response).text === 'function') {
            try {
              const rawText =
                typeof (ctx as Response).clone === 'function'
                  ? await (ctx as Response).clone().text()
                  : await (ctx as Response).text();
              if (rawText && rawText.trim()) {
                try {
                  const parsed = JSON.parse(rawText) as unknown;
                  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    parsedErrorBody = parsed as Record<string, unknown>;
                    const candidate =
                      parsedErrorBody.error ??
                      parsedErrorBody.message ??
                      parsedErrorBody.msg;
                    const details =
                      typeof parsedErrorBody.details === 'string' && parsedErrorBody.details.trim()
                        ? parsedErrorBody.details.trim()
                        : '';
                    if (typeof candidate === 'string' && candidate.trim()) {
                      fnErrMsg = details ? `${candidate.trim()}: ${details}` : candidate.trim();
                    } else if (details) {
                      fnErrMsg = details;
                    }
                  }
                } catch {
                  fnErrMsg = rawText.trim();
                }
              }
            } catch {
              // Keep default Edge Function error message
            }
          }

          const isFetchOrMissingFunction =
            fnError.name === 'FunctionsFetchError' ||
            /failed to send a request to the edge function/i.test(fnErrMsg) ||
            (httpStatus === 404 &&
              parsedErrorBody?.ok !== false &&
              parsedErrorBody?.success !== false);

          const msg = isFetchOrMissingFunction
            ? 'The delete-user Supabase Edge Function is not deployed or unreachable. Deploy supabase/functions/delete-user and try again.'
            : fnErrMsg;
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        let parsedData: unknown = fnData;
        if (typeof fnData === 'string') {
          try {
            parsedData = JSON.parse(fnData);
          } catch {
            parsedData = null;
          }
        }

        const dataRecord =
          parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)
            ? (parsedData as {
                ok?: boolean;
                success?: boolean;
                error?: string;
                details?: string;
                message?: string;
              })
            : null;

        const isDeleted = Boolean(
          dataRecord && (dataRecord.ok === true || dataRecord.success === true)
        );
        if (!isDeleted) {
          const baseErr =
            typeof dataRecord?.error === 'string' && dataRecord.error.trim()
              ? dataRecord.error.trim()
              : typeof dataRecord?.message === 'string' && dataRecord.message.trim()
              ? dataRecord.message.trim()
              : 'User deletion was unsuccessful';
          const detailErr =
            typeof dataRecord?.details === 'string' && dataRecord.details.trim()
              ? `: ${dataRecord.details.trim()}`
              : '';
          const msg = `${baseErr}${detailErr}`;
          setLiveError(msg);
          return { ok: false, error: msg };
        }

        const isHotelAdminDelete = existing?.role === 'admin' && existing.hotel_id !== null;
        const audit = existing
          ? appendAuditLog({
              hotel_id: existing.hotel_id,
              department_id: isHotelAdminDelete
                ? null
                : existing.assigned_departments[0] ?? null,
              action: isHotelAdminDelete ? 'hotel_admin.deleted' : 'user.deleted',
              entity_type: 'user',
              entity_id: targetUserId,
              old_data: existing as unknown as Record<string, unknown>,
              new_data: null,
            })
          : null;

        setState((prev) => ({
          ...prev,
          users: prev.users.filter((u) => u.id !== targetUserId),
          ...(audit ? { auditLogs: [audit, ...prev.auditLogs] } : {}),
        }));

        if (audit) {
          await insertAuditLog(audit);
        }
        await refreshTables(['users', 'rooms', 'hotels', 'tickets', 'audit_logs'], {
          silent: true,
        });
        return { ok: true };
      } catch (err) {
        const msg = formatDbErrorMessage(err, 'User deletion was unsuccessful');
        setLiveError(msg);
        return { ok: false, error: msg };
      }
    },
    [state.users, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Tickets CRUD
  const validateTicketRoomForHotel = useCallback(
    async (
      hotelId: number,
      roomNumber: string
    ): Promise<{ ok: true; canonicalRoomNumber: string } | { ok: false; error: string }> => {
      const cleanRoom = roomNumber.trim();
      if (!cleanRoom) {
        return { ok: false, error: 'Please select a valid room number.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }

      const { data: hotelRoomRows, error: roomsErr } = await client
        .from('rooms')
        .select('id, room_number, is_active')
        .eq('hotel_id', hotelId);

      if (roomsErr) {
        return { ok: false, error: roomsErr.message };
      }

      const rows = (hotelRoomRows ?? []) as Array<{
        id: string;
        room_number: string;
        is_active: boolean;
      }>;

      if (rows.length === 0) {
        return {
          ok: false,
          error:
            'No rooms are configured for this hotel in Rooms & QR. Please add rooms before creating a ticket.',
        };
      }

      const matched = rows.find(
        (r) => String(r.room_number).trim().toLowerCase() === cleanRoom.toLowerCase()
      );
      if (!matched) {
        return {
          ok: false,
          error: `Room "${cleanRoom}" does not exist for this hotel. Please select a valid room.`,
        };
      }

      return { ok: true, canonicalRoomNumber: String(matched.room_number).trim() };
    },
    []
  );

  const createTicket = useCallback(
    async (payload: {
      hotel_id: number;
      department_id: number | null;
      room_number: string;
      original_guest_message: string;
      bosnian_croatian_summary: string;
      guest_language?: string;
      priority: TicketPriority;
      status?: TicketStatus;
      assigned_worker_id?: string | null;
    }): Promise<{ ok: boolean; ticket?: Ticket; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const roomCheck = await validateTicketRoomForHotel(payload.hotel_id, payload.room_number);
      if (!roomCheck.ok) {
        setLiveError(roomCheck.error);
        return { ok: false, error: roomCheck.error };
      }

      const now = new Date().toISOString();
      const insertPayload = {
        hotel_id: payload.hotel_id,
        department_id: payload.department_id,
        room_number: roomCheck.canonicalRoomNumber,
        original_guest_message: payload.original_guest_message,
        bosnian_croatian_summary: payload.bosnian_croatian_summary,
        guest_language: payload.guest_language?.trim() || 'Bosanski',
        priority: payload.priority,
        status: payload.status ?? 'open',
        assigned_worker_id: payload.assigned_worker_id ?? null,
        created_at: now,
        updated_at: now,
      };
      const { data, error } = await client
        .from('tickets')
        .insert(insertPayload)
        .select(TICKET_SELECT_COLUMNS)
        .single();
      if (error || !data) {
        const errMsg = error?.message ?? 'Failed to create ticket.';
        setLiveError(errMsg);
        return { ok: false, error: errMsg };
      }
      const created = normalizeTicket(data as Ticket);
      const audit = appendAuditLog({
        hotel_id: created.hotel_id,
        department_id: created.department_id,
        action: 'ticket.created',
        entity_type: 'ticket',
        entity_id: String(created.id),
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        tickets: [created, ...prev.tickets],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['tickets', 'audit_logs'], { silent: true });
      return { ok: true, ticket: created };
    },
    [appendAuditLog, insertAuditLog, refreshTables, validateTicketRoomForHotel]
  );

  const updateTicket = useCallback(
    async (
      id: string,
      updates: Partial<
        Pick<
          Ticket,
          | 'hotel_id'
          | 'department_id'
          | 'room_number'
          | 'original_guest_message'
          | 'bosnian_croatian_summary'
          | 'guest_language'
          | 'priority'
          | 'status'
          | 'assigned_worker_id'
        >
      >
    ): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.tickets.find((t) => t.id === id);
      if (!existing) {
        return { ok: false, error: 'Selected ticket was not found.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);

      const targetHotelId = updates.hotel_id ?? existing.hotel_id;
      const targetDepartmentId =
        updates.department_id !== undefined ? updates.department_id : existing.department_id;
      const departmentOrHotelChanged =
        targetDepartmentId !== existing.department_id || targetHotelId !== existing.hotel_id;

      const cleanUpdates = { ...updates };
      if (departmentOrHotelChanged) {
        const requestedWorkerId = updates.assigned_worker_id;
        const workerWasExplicitlyReassigned =
          typeof requestedWorkerId === 'string' &&
          requestedWorkerId.length > 0 &&
          requestedWorkerId !== existing.assigned_worker_id;

        if (!workerWasExplicitlyReassigned || targetDepartmentId === null) {
          cleanUpdates.assigned_worker_id = null;
        } else {
          const matchedWorker = state.users.find((u) => u.id === requestedWorkerId);
          const isValidForNewDepartment =
            matchedWorker !== undefined &&
            matchedWorker.role === 'worker' &&
            matchedWorker.hotel_id === targetHotelId &&
            matchedWorker.account_status === 'active' &&
            matchedWorker.assigned_departments.includes(targetDepartmentId);
          if (!isValidForNewDepartment) {
            cleanUpdates.assigned_worker_id = null;
          }
        }
      }

      if (
        updates.room_number !== undefined &&
        (updates.room_number.trim() !== existing.room_number.trim() ||
          targetHotelId !== existing.hotel_id)
      ) {
        const roomCheck = await validateTicketRoomForHotel(targetHotelId, updates.room_number);
        if (!roomCheck.ok) {
          setLiveError(roomCheck.error);
          return { ok: false, error: roomCheck.error };
        }
        cleanUpdates.room_number = roomCheck.canonicalRoomNumber;
      }

      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('tickets')
        .update({ ...cleanUpdates, updated_at: updatedAt })
        .eq('id', id)
        .select(TICKET_SELECT_COLUMNS)
        .single();
      if (error) {
        setLiveError(error.message);
        return { ok: false, error: error.message };
      }
      const updated = data
        ? normalizeTicket(data as Ticket)
        : { ...existing, ...cleanUpdates, updated_at: updatedAt };
      const audit = appendAuditLog({
        hotel_id: updated.hotel_id,
        department_id: updated.department_id,
        action: 'ticket.updated',
        entity_type: 'ticket',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updated as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (t.id === id ? updated : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['tickets', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [
      state.tickets,
      state.users,
      appendAuditLog,
      insertAuditLog,
      refreshTables,
      validateTicketRoomForHotel,
    ]
  );

  const deleteTicket = useCallback(
    async (id: string) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.tickets.find((t) => t.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const { error } = await client.from('tickets').delete().eq('id', id);
      if (error) {
        setLiveError(error.message);
        return;
      }
      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: existing.department_id,
        action: 'ticket.deleted',
        entity_type: 'ticket',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: null,
      });
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.filter((t) => t.id !== id),
        ticketNotes: prev.ticketNotes.filter((n) => n.ticket_id !== id),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['tickets', 'audit_logs'], { silent: true });
    },
    [state.tickets, appendAuditLog, insertAuditLog, refreshTables]
  );

  const assignTicket = useCallback(
    async (id: string, workerId: string | null) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.tickets.find((t) => t.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      if (workerId !== null) {
        if (existing.department_id === null) {
          setLiveError('Cannot assign a worker until a department is selected for this ticket.');
          return;
        }
        const matchedWorker = state.users.find((u) => u.id === workerId);
        if (
          matchedWorker &&
          (matchedWorker.role !== 'worker' ||
            matchedWorker.hotel_id !== existing.hotel_id ||
            matchedWorker.account_status !== 'active' ||
            !matchedWorker.assigned_departments.includes(existing.department_id))
        ) {
          setLiveError('Selected worker does not belong to this ticket department.');
          return;
        }
      }
      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('tickets')
        .update({ assigned_worker_id: workerId, updated_at: updatedAt })
        .eq('id', id)
        .select(TICKET_SELECT_COLUMNS)
        .single();
      if (error) {
        setLiveError(error.message);
        return;
      }
      const updated = data
        ? normalizeTicket(data as Ticket)
        : { ...existing, assigned_worker_id: workerId, updated_at: updatedAt };
      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: existing.department_id,
        action: workerId ? 'ticket.assigned' : 'ticket.unassigned',
        entity_type: 'ticket',
        entity_id: id,
        old_data: { assigned_worker_id: existing.assigned_worker_id },
        new_data: { assigned_worker_id: workerId },
      });
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (t.id === id ? updated : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['tickets', 'audit_logs'], { silent: true });
    },
    [state.tickets, state.users, appendAuditLog, insertAuditLog, refreshTables]
  );

  const updateTicketStatus = useCallback(
    async (id: string, status: TicketStatus): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.tickets.find((t) => t.id === id);
      if (!existing) {
        return { ok: false, error: 'Ticket was not found.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }
      setLiveError(null);
      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('tickets')
        .update({ status, updated_at: updatedAt })
        .eq('id', id)
        .select(TICKET_SELECT_COLUMNS)
        .single();
      if (error) {
        setLiveError(error.message);
        return { ok: false, error: error.message };
      }
      const updated = data
        ? normalizeTicket(data as Ticket)
        : { ...existing, status, updated_at: updatedAt };

      if (currentUserRef.current?.role === 'worker') {
        setState((prev) => ({
          ...prev,
          tickets: prev.tickets.map((t) => (t.id === id ? updated : t)),
        }));
        void refreshTables(['tickets', 'audit_logs'], { silent: true });
        return { ok: true };
      }

      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: existing.department_id,
        action: 'ticket.status_updated',
        entity_type: 'ticket',
        entity_id: id,
        old_data: { status: existing.status },
        new_data: { status },
      });
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (t.id === id ? updated : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['tickets', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [state.tickets, appendAuditLog, insertAuditLog, refreshTables]
  );

  const fetchTicketNotes = useCallback(
    async (
      ticketId: string
    ): Promise<{ ok: boolean; notes: TicketNote[]; error?: string }> => {
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, notes: [], error: 'Supabase client is not initialized.' };
      }

      const { data, error } = await client
        .from('ticket_notes')
        .select('*')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true });

      if (error) {
        return { ok: false, notes: [], error: error.message };
      }

      const normalized = ((data ?? []) as TicketNote[]).map(normalizeTicketNote);
      setState((prev) => ({
        ...prev,
        ticketNotes: [
          ...prev.ticketNotes.filter((n) => n.ticket_id !== ticketId),
          ...normalized,
        ].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
      }));
      return { ok: true, notes: normalized };
    },
    []
  );

  const addTicketNote = useCallback(
    async (payload: {
      ticket: Ticket;
      noteText: string;
    }): Promise<{ ok: boolean; note?: TicketNote; error?: string }> => {
      const trimmed = payload.noteText.trim();
      if (!trimmed) {
        return { ok: false, error: 'Note text cannot be empty.' };
      }

      const activeUser = currentUserRef.current;
      if (!activeUser) {
        return { ok: false, error: 'Authentication required.' };
      }
      if (activeUser.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase client is not initialized.' };
      }

      const { data, error } = await client
        .from('ticket_notes')
        .insert({
          hotel_id: payload.ticket.hotel_id,
          ticket_id: payload.ticket.id,
          department_id: payload.ticket.department_id,
          author_role: activeUser.role,
          author_user_id: activeUser.id,
          note_bosnian_croatian: trimmed,
        })
        .select('*')
        .single();

      if (error) {
        return { ok: false, error: error.message };
      }

      const createdNote = data ? normalizeTicketNote(data as TicketNote) : undefined;
      if (createdNote) {
        setState((prev) => ({
          ...prev,
          ticketNotes: [
            ...prev.ticketNotes.filter((n) => n.id !== createdNote.id),
            createdNote,
          ].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
        }));
      }

      await fetchTicketNotes(payload.ticket.id);
      return { ok: true, note: createdNote };
    },
    [fetchTicketNotes]
  );

  // RAG Knowledge CRUD
  const createRagEntry = useCallback(
    async (
      payload: Omit<HotelRagKnowledge, 'id' | 'updated_at' | 'is_active'> & {
        is_active?: boolean;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      const activeUser = currentUserRef.current;
      const isAuthorized =
        activeUser?.role === 'superadmin' ||
        (activeUser?.role === 'admin' && activeUser.hotel_id === payload.hotel_id);
      if (!activeUser || !isAuthorized) {
        return { ok: false, error: 'Nemate ovlaštenje za dodavanje u bazu znanja.' };
      }

      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase veza nije inicijalizovana.' };
      }
      setLiveError(null);

      const targetHotel = state.hotels.find((h) => h.id === payload.hotel_id);
      if (targetHotel?.rag_access_mode === 'limited') {
        const limit = Math.max(0, targetHotel.max_rag_limit ?? 0);
        const { data: existingRows, error: countErr } = await client
          .from('hotel_rag_knowledge')
          .select('*')
          .eq('hotel_id', payload.hotel_id);
        const activeCount =
          !countErr && Array.isArray(existingRows)
            ? existingRows.filter((r) => (r as { is_active?: boolean }).is_active !== false).length
            : state.ragKnowledge.filter(
                (r) => r.hotel_id === payload.hotel_id && r.is_active !== false
              ).length;
        if (activeCount >= limit) {
          const limitMsg =
            'Dostigli ste limit baze znanja za vaš paket. Kontaktirajte Super Admina za nadogradnju paketa.';
          setLiveError(limitMsg);
          return { ok: false, error: limitMsg };
        }
      }

      const { data, error } = await client
        .from('hotel_rag_knowledge')
        .insert({ ...payload, updated_at: new Date().toISOString() })
        .select('*')
        .single();
      if (error || !data) {
        const msg = error?.message ?? 'Failed to create knowledge entry.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }
      const created = normalizeRagEntry(data as HotelRagKnowledge);
      const audit = appendAuditLog({
        hotel_id: created.hotel_id,
        department_id: null,
        action: 'rag_knowledge.created',
        entity_type: 'hotel_rag_knowledge',
        entity_id: String(created.id),
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        ragKnowledge: [created, ...prev.ragKnowledge],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['hotel_rag_knowledge', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [state.hotels, state.ragKnowledge, appendAuditLog, insertAuditLog, refreshTables]
  );

  const updateRagEntry = useCallback(
    async (
      id: string,
      updates: Partial<Pick<HotelRagKnowledge, 'category' | 'title' | 'content'>>
    ) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.ragKnowledge.find((r) => r.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('hotel_rag_knowledge')
        .update({ ...updates, updated_at: updatedAt })
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        setLiveError(error.message);
        return;
      }
      const rawUpdated = (data as HotelRagKnowledge) ?? {
        ...existing,
        ...updates,
        updated_at: updatedAt,
      };
      const updated = normalizeRagEntry(rawUpdated);
      const audit = appendAuditLog({
        hotel_id: updated.hotel_id,
        department_id: null,
        action: 'rag_knowledge.updated',
        entity_type: 'hotel_rag_knowledge',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updated as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        ragKnowledge: prev.ragKnowledge.map((r) => (r.id === id ? updated : r)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['hotel_rag_knowledge', 'audit_logs'], { silent: true });
    },
    [state.ragKnowledge, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deleteRagEntry = useCallback(
    async (id: string) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.ragKnowledge.find((r) => r.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const { error } = await client.from('hotel_rag_knowledge').delete().eq('id', id);
      if (error) {
        setLiveError(error.message);
        return;
      }
      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: null,
        action: 'rag_knowledge.deleted',
        entity_type: 'hotel_rag_knowledge',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: null,
      });
      setState((prev) => ({
        ...prev,
        ragKnowledge: prev.ragKnowledge.filter((r) => r.id !== id),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['hotel_rag_knowledge', 'audit_logs'], { silent: true });
    },
    [state.ragKnowledge, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Room Service Menu CRUD
  const createMenuItem = useCallback(
    async (payload: Omit<RoomServiceMenuItem, 'id' | 'updated_at'>) => {
      if (currentUserRef.current?.role === 'reception') return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const { data, error } = await client
        .from('room_service_menu')
        .insert({
          hotel_id: payload.hotel_id,
          item_name: payload.item_name,
          description: payload.description,
          price_bam: payload.price_bam,
          is_available: payload.is_available,
          category: payload.category || 'General',
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .single();
      if (error || !data) {
        setLiveError(error?.message ?? 'Failed to create menu item.');
        return;
      }
      const created = normalizeMenuItem(data as RoomServiceMenuItem);
      const roomServiceDept = state.departments.find(
        (d) => d.hotel_id === created.hotel_id && d.name.toLowerCase() === 'room service'
      );
      const audit = appendAuditLog({
        hotel_id: created.hotel_id,
        department_id: roomServiceDept?.id ?? null,
        action: 'room_service_menu.created',
        entity_type: 'room_service_menu',
        entity_id: String(created.id),
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        roomServiceMenu: [created, ...prev.roomServiceMenu],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['room_service_menu', 'audit_logs'], { silent: true });
    },
    [state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  const updateMenuItem = useCallback(
    async (
      id: string,
      updates: Partial<
        Pick<
          RoomServiceMenuItem,
          'item_name' | 'description' | 'category' | 'price_bam' | 'is_available'
        >
      >
    ) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.roomServiceMenu.find((m) => m.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('room_service_menu')
        .update({ ...updates, updated_at: updatedAt })
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        setLiveError(error.message);
        return;
      }
      const updated = data
        ? normalizeMenuItem(data as RoomServiceMenuItem)
        : { ...existing, ...updates, updated_at: updatedAt };
      const roomServiceDept = state.departments.find(
        (d) => d.hotel_id === updated.hotel_id && d.name.toLowerCase() === 'room service'
      );
      const audit = appendAuditLog({
        hotel_id: updated.hotel_id,
        department_id: roomServiceDept?.id ?? null,
        action: 'room_service_menu.updated',
        entity_type: 'room_service_menu',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updated as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        roomServiceMenu: prev.roomServiceMenu.map((m) => (m.id === id ? updated : m)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['room_service_menu', 'audit_logs'], { silent: true });
    },
    [state.roomServiceMenu, state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deleteMenuItem = useCallback(
    async (id: string) => {
      if (currentUserRef.current?.role === 'reception') return;
      const existing = state.roomServiceMenu.find((m) => m.id === id);
      if (!existing) return;
      const client = getSupabaseClient();
      if (!client) return;
      setLiveError(null);
      const { error } = await client.from('room_service_menu').delete().eq('id', id);
      if (error) {
        setLiveError(error.message);
        return;
      }
      const roomServiceDept = state.departments.find(
        (d) => d.hotel_id === existing.hotel_id && d.name.toLowerCase() === 'room service'
      );
      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: roomServiceDept?.id ?? null,
        action: 'room_service_menu.deleted',
        entity_type: 'room_service_menu',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: null,
      });
      setState((prev) => ({
        ...prev,
        roomServiceMenu: prev.roomServiceMenu.filter((m) => m.id !== id),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['room_service_menu', 'audit_logs'], { silent: true });
    },
    [state.roomServiceMenu, state.departments, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Rooms & QR Links CRUD
  const createRoom = useCallback(
    async (payload: {
      hotel_id: number;
      room_number: string;
      floor?: string | null;
      is_active?: boolean;
    }): Promise<{ ok: boolean; error?: string; room?: Room }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      const cleanNumber = payload.room_number.trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Room number is required.' };
      }
      const nextActive = payload.is_active ?? true;
      const targetHotel = state.hotels.find((h) => h.id === payload.hotel_id);
      if (nextActive && targetHotel?.room_access_mode === 'limited') {
        const activeRoomsCount = state.rooms.filter(
          (r) => r.hotel_id === payload.hotel_id && r.is_active
        ).length;
        if (activeRoomsCount >= targetHotel.max_rooms_limit) {
          return {
            ok: false,
            error: `Room limit reached: maximum ${targetHotel.max_rooms_limit} active rooms allowed on this plan.`,
          };
        }
      }
      const duplicate = state.rooms.some(
        (r) =>
          r.hotel_id === payload.hotel_id &&
          r.room_number.trim().toLowerCase() === cleanNumber.toLowerCase()
      );
      if (duplicate) {
        return { ok: false, error: `Room ${cleanNumber} already exists for this hotel.` };
      }

      setLiveError(null);
      const { data, error } = await client
        .from('rooms')
        .insert({
          hotel_id: payload.hotel_id,
          room_number: cleanNumber,
          floor: payload.floor?.trim() || null,
          is_active: nextActive,
        })
        .select('*')
        .single();

      if (error || !data) {
        const msg =
          error?.code === '23505'
            ? `Room ${cleanNumber} already exists for this hotel.`
            : error?.message ?? 'Failed to create room.';
        setLiveError(msg);
        return { ok: false, error: msg };
      }

      const created = normalizeRoom(data as Room);
      const audit = appendAuditLog({
        hotel_id: created.hotel_id,
        department_id: null,
        action: 'room.created',
        entity_type: 'room',
        entity_id: created.id,
        old_data: null,
        new_data: created as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        rooms: sortRooms([...prev.rooms.filter((r) => r.id !== created.id), created]),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['rooms', 'audit_logs'], { silent: true });
      return { ok: true, room: created };
    },
    [state.hotels, state.rooms, appendAuditLog, insertAuditLog, refreshTables]
  );

  const createRoomRange = useCallback(
    async (payload: {
      hotel_id: number;
      start: number;
      end: number;
      floor?: string | null;
      is_active?: boolean;
    }): Promise<{ ok: boolean; error?: string; createdCount: number; skippedCount: number }> => {
      if (currentUserRef.current?.role === 'reception') {
        return {
          ok: false,
          error: 'Reception accounts are read-only.',
          createdCount: 0,
          skippedCount: 0,
        };
      }
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, error: 'Supabase is not configured.', createdCount: 0, skippedCount: 0 };
      }
      const { hotel_id, start, end, floor, is_active = true } = payload;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
        return {
          ok: false,
          error: 'Start room number must be a non-negative integer less than or equal to end room number.',
          createdCount: 0,
          skippedCount: 0,
        };
      }
      const totalRequested = end - start + 1;
      if (totalRequested > 500) {
        return {
          ok: false,
          error: 'You can add up to 500 rooms at once.',
          createdCount: 0,
          skippedCount: 0,
        };
      }

      setLiveError(null);
      const { data: existingRows, error: fetchErr } = await client
        .from('rooms')
        .select('room_number, is_active')
        .eq('hotel_id', hotel_id);

      if (fetchErr) {
        setLiveError(fetchErr.message);
        return { ok: false, error: fetchErr.message, createdCount: 0, skippedCount: 0 };
      }

      const typedExisting = (existingRows ?? []) as Array<{ room_number: string; is_active: boolean }>;
      const existingSet = new Set(
        typedExisting.map((r) => String(r.room_number).trim().toLowerCase())
      );

      const cleanFloor = floor?.trim() || null;
      const toInsert: Array<{
        hotel_id: number;
        room_number: string;
        floor: string | null;
        is_active: boolean;
      }> = [];

      for (let num = start; num <= end; num += 1) {
        const roomStr = String(num);
        if (!existingSet.has(roomStr.toLowerCase())) {
          toInsert.push({
            hotel_id,
            room_number: roomStr,
            floor: cleanFloor,
            is_active,
          });
        }
      }

      const skippedCount = totalRequested - toInsert.length;
      if (toInsert.length === 0) {
        return { ok: true, createdCount: 0, skippedCount };
      }

      const targetHotel = state.hotels.find((h) => h.id === hotel_id);
      if (is_active && targetHotel?.room_access_mode === 'limited') {
        const currentActiveCount = typedExisting.filter((r) => Boolean(r.is_active)).length;
        if (currentActiveCount >= targetHotel.max_rooms_limit) {
          return {
            ok: false,
            error: `Room limit reached: maximum ${targetHotel.max_rooms_limit} active rooms allowed on this plan.`,
            createdCount: 0,
            skippedCount,
          };
        }
        const remainingSlots = targetHotel.max_rooms_limit - currentActiveCount;
        if (toInsert.length > remainingSlots) {
          return {
            ok: false,
            error: `Only ${remainingSlots} active room slots remaining on this plan (limit: ${targetHotel.max_rooms_limit}).`,
            createdCount: 0,
            skippedCount,
          };
        }
      }

      const { data, error } = await client.from('rooms').insert(toInsert).select('*');
      if (error || !data) {
        const msg = error?.message ?? 'Failed to create room range.';
        setLiveError(msg);
        return { ok: false, error: msg, createdCount: 0, skippedCount };
      }

      const createdRooms = (data as Room[]).map(normalizeRoom);
      const audit = appendAuditLog({
        hotel_id,
        department_id: null,
        action: 'room.created',
        entity_type: 'room',
        entity_id: String(createdRooms[0]?.id ?? `${hotel_id}-${start}-${end}`),
        old_data: null,
        new_data:
          createdRooms.length === 1
            ? (createdRooms[0] as unknown as Record<string, unknown>)
            : {
                hotel_id,
                room_number: `${start}–${end}`,
                range_start: start,
                range_end: end,
                batch_count: createdRooms.length,
                floor: cleanFloor,
                is_active,
              },
      });

      setState((prev) => {
        const createdIds = new Set(createdRooms.map((r) => r.id));
        return {
          ...prev,
          rooms: sortRooms([...prev.rooms.filter((r) => !createdIds.has(r.id)), ...createdRooms]),
          auditLogs: [audit, ...prev.auditLogs],
        };
      });
      await insertAuditLog(audit);
      void refreshTables(['rooms', 'audit_logs'], { silent: true });
      return { ok: true, createdCount: createdRooms.length, skippedCount };
    },
    [state.hotels, appendAuditLog, insertAuditLog, refreshTables]
  );

  const toggleRoomActive = useCallback(
    async (id: string, nextActive: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.rooms.find((r) => r.id === id);
      if (!existing) return { ok: false, error: 'Room not found.' };
      const client = getSupabaseClient();
      if (!client) return { ok: false, error: 'Supabase is not configured.' };

      if (nextActive && !existing.is_active) {
        const targetHotel = state.hotels.find((h) => h.id === existing.hotel_id);
        if (targetHotel?.room_access_mode === 'limited') {
          const activeRoomsCount = state.rooms.filter(
            (r) => r.hotel_id === existing.hotel_id && r.is_active
          ).length;
          if (activeRoomsCount >= targetHotel.max_rooms_limit) {
            return {
              ok: false,
              error: `Room limit reached: maximum ${targetHotel.max_rooms_limit} active rooms allowed on this plan.`,
            };
          }
        }
      }

      setLiveError(null);

      const { data, error } = await client
        .from('rooms')
        .update({ is_active: nextActive })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        setLiveError(error.message);
        return { ok: false, error: error.message };
      }

      const updated = data ? normalizeRoom(data as Room) : { ...existing, is_active: nextActive };
      const audit = appendAuditLog({
        hotel_id: updated.hotel_id,
        department_id: null,
        action: nextActive ? 'room.enabled' : 'room.disabled',
        entity_type: 'room',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: updated as unknown as Record<string, unknown>,
      });
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === id ? updated : r)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['rooms', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [state.hotels, state.rooms, appendAuditLog, insertAuditLog, refreshTables]
  );

  const deleteRoom = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (currentUserRef.current?.role === 'reception') {
        return { ok: false, error: 'Reception accounts are read-only.' };
      }
      const existing = state.rooms.find((r) => r.id === id);
      if (!existing) return { ok: false, error: 'Room not found.' };
      const client = getSupabaseClient();
      if (!client) return { ok: false, error: 'Supabase is not configured.' };
      setLiveError(null);

      const { error } = await client.from('rooms').delete().eq('id', id);
      if (error) {
        setLiveError(error.message);
        return { ok: false, error: error.message };
      }

      const audit = appendAuditLog({
        hotel_id: existing.hotel_id,
        department_id: null,
        action: 'room.deleted',
        entity_type: 'room',
        entity_id: id,
        old_data: existing as unknown as Record<string, unknown>,
        new_data: null,
      });
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== id),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      await insertAuditLog(audit);
      void refreshTables(['rooms', 'audit_logs'], { silent: true });
      return { ok: true };
    },
    [state.rooms, appendAuditLog, insertAuditLog, refreshTables]
  );

  // Guest Chat Webhook Integration (strictly n8n GET history + POST chat)
  const fetchGuestChatHistory = useCallback(
    async ({
      hotelId,
      roomNumber,
      sessionId,
      limit = 50,
      signal,
    }: {
      hotelId: string;
      roomNumber: string;
      sessionId: string;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<{ messages: ChatMessage[] }> => {
      const cleanHotelId = String(hotelId).trim();
      const cleanRoom = roomNumber.trim();
      const cleanSessionId = sessionId.trim();
      if (!n8nReady || !cleanHotelId || !cleanRoom || !cleanSessionId) {
        return { messages: [] };
      }

      const queryParams = new URLSearchParams({
        hotel_id: cleanHotelId,
        room: cleanRoom,
        session_id: cleanSessionId,
        limit: String(limit),
      });

      const proxyParams = new URLSearchParams(queryParams);
      proxyParams.set('webhookUrl', envConfig.n8nWebhookUrl);

      let res: Response;
      const proxyRes = await fetch(`/api/concierge-chat-history?${proxyParams.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      }).catch(() => null);

      const proxyContentType = proxyRes?.headers.get('content-type') ?? '';
      if (proxyRes && (proxyRes.ok || proxyContentType.includes('application/json'))) {
        res = proxyRes;
      } else {
        const directHistoryUrl = resolveN8nChatHistoryUrl(envConfig.n8nWebhookUrl);
        res = await fetch(`${directHistoryUrl}?${queryParams.toString()}`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          signal,
        });
      }

      if (!res.ok) {
        let serverError = '';
        try {
          const errJson = (await res.json()) as { error?: string; message?: string };
          serverError = errJson.error || errJson.message || '';
        } catch {
          serverError = '';
        }
        throw new Error(
          serverError || `Unable to load chat history (HTTP ${res.status}).`
        );
      }

      const rawJson = (await res.json()) as unknown;
      const rawItems: unknown[] = Array.isArray(rawJson)
        ? rawJson
        : rawJson &&
          typeof rawJson === 'object' &&
          Array.isArray((rawJson as { messages?: unknown }).messages)
        ? ((rawJson as { messages: unknown[] }).messages ?? [])
        : [];

      const cutoffMs = Date.now() - THIRTY_DAYS_MS;
      const normalized: ChatMessage[] = [];

      rawItems.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const row = entry as Record<string, unknown>;
        const rowSessionId =
          typeof row.session_id === 'string'
            ? row.session_id.trim()
            : typeof row.sessionId === 'string'
            ? row.sessionId.trim()
            : '';
        if (rowSessionId && rowSessionId !== cleanSessionId) {
          return;
        }

        const rawContent =
          (typeof row.content === 'string' && row.content) ||
          (typeof row.message === 'string' && row.message) ||
          (typeof row.text === 'string' && row.text) ||
          '';
        if (!rawContent.trim()) return;

        const rawRole = String(row.role ?? row.sender ?? 'assistant')
          .trim()
          .toLowerCase();
        const role: ChatMessage['role'] =
          rawRole === 'user' || rawRole === 'guest' ? 'user' : 'assistant';

        const rawTimestamp =
          (typeof row.created_at === 'string' && row.created_at) ||
          (typeof row.timestamp === 'string' && row.timestamp) ||
          new Date().toISOString();
        const parsedMs = Date.parse(rawTimestamp);
        if (Number.isFinite(parsedMs) && parsedMs < cutoffMs) {
          return;
        }

        const id =
          row.id !== undefined && row.id !== null && String(row.id).trim() !== ''
            ? String(row.id)
            : `hist-${cleanSessionId}-${idx}-${Number.isFinite(parsedMs) ? parsedMs : idx}`;

        normalized.push({
          id,
          role,
          content: rawContent,
          timestamp: Number.isFinite(parsedMs)
            ? new Date(parsedMs).toISOString()
            : new Date().toISOString(),
          session_id: rowSessionId || cleanSessionId,
        });
      });

      normalized.sort((a, b) => {
        const msA = Date.parse(a.timestamp);
        const msB = Date.parse(b.timestamp);
        if (Number.isFinite(msA) && Number.isFinite(msB) && msA !== msB) {
          return msA - msB;
        }
        return 0;
      });

      return { messages: normalized };
    },
    [n8nReady, envConfig.n8nWebhookUrl]
  );

  const sendGuestChatMessage = useCallback(
    async ({
      hotelId,
      roomNumber,
      message,
      sessionId,
    }: {
      hotelId: string;
      roomNumber: string;
      message: string;
      sessionId: string;
    }): Promise<{ reply: string; sessionId?: string }> => {
      if (!n8nReady) {
        throw new Error('Concierge webhook is not configured (VITE_N8N_WEBHOOK_URL).');
      }

      const payload = {
        hotel_id: Number(hotelId) || hotelId,
        room_number: roomNumber,
        message,
        session_id: sessionId,
      };

      let res: Response;
      const proxyRes = await fetch('/api/concierge-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: envConfig.n8nWebhookUrl,
          payload,
        }),
      }).catch(() => null);

      const proxyContentType = proxyRes?.headers.get('content-type') ?? '';
      if (proxyRes && (proxyRes.ok || proxyContentType.includes('application/json'))) {
        res = proxyRes;
      } else {
        res = await fetch(envConfig.n8nWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      if (!res.ok) {
        let serverError = '';
        try {
          const errJson = (await res.json()) as { error?: string; message?: string };
          serverError = errJson.error || errJson.message || '';
        } catch {
          serverError = '';
        }
        throw new Error(
          serverError ||
            `Concierge service returned HTTP ${res.status}. Please try again or contact reception.`
        );
      }

      const data = (await res.json()) as Record<string, unknown>;
      const replyText =
        (typeof data.reply === 'string' && data.reply) ||
        (typeof data.output === 'string' && data.output) ||
        (typeof data.message === 'string' && data.message) ||
        (typeof data.text === 'string' && data.text) ||
        JSON.stringify(data);

      const returnedSessionId =
        typeof data.session_id === 'string' && data.session_id.trim()
          ? data.session_id.trim()
          : typeof data.sessionId === 'string' && data.sessionId.trim()
          ? data.sessionId.trim()
          : undefined;

      return { reply: replyText, sessionId: returnedSessionId };
    },
    [n8nReady, envConfig.n8nWebhookUrl]
  );

  const fetchRoomChatMessages = useCallback(
    async ({
      hotelId,
      roomNumber,
      date,
      allDates = false,
    }: {
      hotelId: number;
      roomNumber: string;
      date?: string | null;
      allDates?: boolean;
    }): Promise<{ ok: boolean; messages: RoomChatMessage[]; error?: string }> => {
      const activeUser = currentUserRef.current;
      const isAuthorizedRole =
        activeUser?.role === 'superadmin' ||
        (activeUser?.role === 'admin' && activeUser.hotel_id === hotelId);
      if (!activeUser || !isAuthorizedRole) {
        return {
          ok: false,
          messages: [],
          error: 'Nemate ovlaštenje za pregled historije razgovora.',
        };
      }

      const targetHotel = state.hotels.find((h) => h.id === hotelId);
      if (!targetHotel?.can_view_chat_history) {
        return {
          ok: false,
          messages: [],
          error:
            'Pregled historije razgovora nije uključen u licencu ovog hotela.',
        };
      }

      const cleanRoom = roomNumber.trim();
      if (!cleanRoom) {
        return {
          ok: false,
          messages: [],
          error: 'Odaberite broj sobe za prikaz razgovora.',
        };
      }

      const bounds = allDates ? null : getLocalDayIsoBounds(date ?? '');
      if (!allDates && !bounds) {
        return {
          ok: false,
          messages: [],
          error: 'Odaberite ispravan datum.',
        };
      }

      const client = getSupabaseClient();
      if (!client) {
        return {
          ok: false,
          messages: [],
          error: 'Supabase veza nije inicijalizovana.',
        };
      }

      let query = client
        .from('chat_messages')
        .select('id, hotel_id, room_number, session_id, role, content, created_at')
        .eq('hotel_id', hotelId)
        .eq('room_number', cleanRoom);

      if (bounds) {
        query = query.gte('created_at', bounds.startIso).lte('created_at', bounds.endIso);
      }

      const { data, error } = await query.order('created_at', { ascending: true });

      if (error) {
        return {
          ok: false,
          messages: [],
          error: error.message,
        };
      }

      const messages = Array.isArray(data)
        ? data.map((row) => normalizeRoomChatMessage(row as Record<string, unknown>))
        : [];

      return { ok: true, messages };
    },
    [state.hotels]
  );

  const recordAuditEvent = useCallback(
    async (entry: Omit<AuditLog, 'id' | 'created_at' | 'actor_id' | 'actor_role'>) => {
      const audit = appendAuditLog(entry);
      setState((prev) => ({
        ...prev,
        auditLogs: deduplicateAuditLogs([audit, ...prev.auditLogs]),
      }));
      await insertAuditLog(audit);
      void refreshTables(['audit_logs'], { silent: true });
    },
    [appendAuditLog, insertAuditLog, refreshTables]
  );

  const refreshAuditLogs = useCallback(async () => {
    await refreshTables(['audit_logs'], { silent: true });
  }, [refreshTables]);

  return (
    <AppContext.Provider
      value={{
        ...state,
        envConfig,
        updateEnvConfig,
        supabaseReady,
        n8nReady,
        isLoadingLive,
        isBackgroundSyncing,
        realtimeStatus,
        liveError,
        lastSyncedAt,
        refreshLiveData,
        loadGuestHotelData,
        guestHotelAdminStatus,
        guestRoomsChecked,
        currentUser,
        authChecking,
        authError,
        isPasswordRecoverySession,
        clearAuthError,
        clearPasswordRecoverySession,
        loginWithEmail,
        completeFirstSignInPasswordChange,
        logout,
        createHotel,
        updateHotel,
        deleteHotel,
        departmentCatalogLoaded,
        addGlobalDepartment,
        renameGlobalDepartment,
        updateGlobalDepartmentDefaults,
        applyCatalogDefaultsToBlankHotelDepartments,
        deleteGlobalDepartment,
        toggleHotelDepartment,
        createDepartment,
        updateDepartmentRoutingHints,
        createUser,
        updateUser,
        deactivateUser,
        reactivateUser,
        deleteUser,
        createTicket,
        updateTicket,
        deleteTicket,
        assignTicket,
        updateTicketStatus,
        fetchTicketNotes,
        addTicketNote,
        createRagEntry,
        updateRagEntry,
        deleteRagEntry,
        createMenuItem,
        updateMenuItem,
        deleteMenuItem,
        createRoom,
        createRoomRange,
        toggleRoomActive,
        deleteRoom,
        fetchGuestChatHistory,
        sendGuestChatMessage,
        fetchRoomChatMessages,
        recordAuditEvent,
        refreshAuditLogs,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
