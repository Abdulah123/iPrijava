import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  deduplicateAuditLogs,
  getAuditOperationKind,
  normalizeAuditActionLabel,
} from '../lib/auditUtils';
import {
  displayAccountStatusBs,
  displayDepartmentNameBs,
  displayEntityTypeBs,
  displayGuestLanguageBs,
  displayRoleBs,
  formatDateTimeBs,
} from '../lib/i18nBs';
import type { AuditLog, TicketPriority, TicketStatus, UserRole } from '../types/iprijava';

interface AuditHistoryViewProps {
  logs: AuditLog[];
  title: string;
  subtitle: string;
  showHotelColumn?: boolean;
  locale?: 'en' | 'bs';
  allowJsonInspect?: boolean;
  ticketOnly?: boolean;
}

interface FormattedAuditField {
  key: string;
  label: string;
  value: string;
}

interface AuditSidePresentation {
  isEmpty: boolean;
  entries: FormattedAuditField[];
  searchText: string;
}

const IGNORED_SUMMARY_KEYS = new Set([
  'id',
  'hotel_id',
  'created_at',
  'updated_at',
  'catalog_id',
  'catalog_department_id',
]);

function asRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

function asString(val: unknown): string | null {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return String(val);
  }
  return null;
}

function asNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asNumberArray(val: unknown): number[] {
  if (!Array.isArray(val)) return [];
  return val.map((v) => Number(v)).filter((n) => Number.isFinite(n));
}

function areAuditValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, idx) => areAuditValuesEqual(v, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

export function AuditHistoryView({
  logs,
  title,
  subtitle,
  showHotelColumn = true,
  locale = 'en',
  allowJsonInspect = true,
  ticketOnly = false,
}: AuditHistoryViewProps) {
  const { hotels, departments, users } = useApp();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<string>('all');

  const isBs = locale === 'bs';

  const formatActorRoleLabel = (role: string | null | undefined): string => {
    const normalized = String(role ?? '').trim().toLowerCase();
    if (!normalized) return isBs ? 'Sistem' : 'System';
    if (normalized === 'system_or_ai_webhook' || normalized === 'guest' || normalized === 'gost') {
      return isBs ? 'Gost' : 'Guest';
    }
    return isBs ? displayRoleBs(normalized) : normalized;
  };

  const hotelName = (id: number | null) => {
    if (id === null || id === undefined) return isBs ? 'Platforma' : 'Platform';
    return hotels.find((h) => h.id === id)?.name ?? `Hotel #${id}`;
  };

  const deptName = (id: number | null) => {
    if (id === null || id === undefined) return isBs ? 'Neusmjereno' : 'Unrouted';
    const dept = departments.find((d) => d.id === id);
    if (!dept) return isBs ? `Odjel #${id}` : `Dept #${id}`;
    const label = isBs ? displayDepartmentNameBs(dept.name) : dept.name;
    if (dept.is_active) return label;
    return `${label} (${isBs ? 'neaktivan' : 'inactive'})`;
  };

  const statusLabel = (raw: string | null): string => {
    const s = raw as TicketStatus | null;
    if (s === 'open') return isBs ? 'Otvoreno' : 'Open';
    if (s === 'in_progress') return isBs ? 'U toku' : 'In Progress';
    if (s === 'closed') return isBs ? 'Završeno' : 'Closed';
    return raw ?? '—';
  };

  const priorityLabel = (raw: string | null): string => {
    const p = raw as TicketPriority | null;
    if (p === 'high') return isBs ? 'Visok' : 'High';
    if (p === 'medium') return isBs ? 'Srednji' : 'Medium';
    if (p === 'low') return isBs ? 'Nizak' : 'Low';
    return raw ?? '—';
  };

  const workerLabel = (
    id: string | null,
    log?: AuditLog,
    side?: 'old' | 'new'
  ): string => {
    if (!id) return isBs ? 'Nedodijeljeno' : 'Unassigned';
    const cleanId = id.trim().toLowerCase();
    const matchedUser = users.find((u) => u.id.trim().toLowerCase() === cleanId);
    if (matchedUser?.full_name) {
      return matchedUser.full_name;
    }
    if (log) {
      const sideRec = asRecord(side === 'old' ? log.old_data : log.new_data);
      const embeddedName =
        asString(sideRec?.assigned_worker_name) ?? asString(sideRec?.worker_name);
      if (embeddedName) return embeddedName;
    }
    const looksLikeUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
    if (looksLikeUuid) {
      return isBs ? 'Nepoznat radnik' : 'Unknown worker';
    }
    return id.trim();
  };

  const deptListLabel = (ids: number[]): string => {
    if (ids.length === 0) return isBs ? 'nijedan' : 'none';
    return ids.map((id) => deptName(id)).join(', ');
  };

  const formatFieldLabel = (key: string): string => {
    const labelsEn: Record<string, string> = {
      ticket_number: 'Ticket Number',
      status: 'Status',
      priority: 'Priority',
      department_id: 'Department',
      assigned_worker_id: 'Assigned Worker',
      room_number: 'Room',
      guest_language: 'Guest Language',
      bosnian_croatian_summary: 'Summary',
      original_guest_message: 'Guest Message',
      full_name: 'Full Name',
      email: 'Email',
      phone_number: 'Phone Number',
      role: 'Role',
      account_status: 'Account Status',
      assigned_departments: 'Assigned Depts',
      must_change_password: 'Must Change Password',
      name: 'Name',
      address: 'Address',
      is_active: 'Active',
      department_access_mode: 'Dept Access',
      max_departments_limit: 'Max Depts',
      allowed_departments: 'Allowed Depts',
      room_access_mode: 'Room Access',
      max_rooms_limit: 'Max Rooms',
      rag_access_mode: 'RAG Access',
      max_rag_limit: 'Max RAG Entries',
      can_view_chat_history: 'Chat History Access',
      floor: 'Floor',
      batch_count: 'Rooms Added',
      range_start: 'Range Start',
      range_end: 'Range End',
      item_name: 'Menu Item',
      price_bam: 'Price',
      is_available: 'Available',
      category: 'Category',
      title: 'Title',
      content: 'Content',
      description: 'Description',
      routing_keywords: 'Routing Keywords',
      affected_hotels_count: 'Affected Hotels',
      revoked_staff_count: 'Revoked Staff',
      source_file_name: 'Source PDF',
      import_batch_id: 'Import Batch',
      section_order: 'Section Order',
      deleted_count: 'Deleted Sections',
      created_by: 'Created By',
    };
    const labelsBs: Record<string, string> = {
      ticket_number: 'Broj naloga',
      status: 'Status',
      priority: 'Prioritet',
      department_id: 'Odjel',
      assigned_worker_id: 'Dodijeljeni radnik',
      room_number: 'Soba',
      guest_language: 'Jezik gosta',
      bosnian_croatian_summary: 'Sažetak',
      original_guest_message: 'Poruka gosta',
      full_name: 'Ime i prezime',
      email: 'E-pošta',
      phone_number: 'Telefon',
      role: 'Uloga',
      account_status: 'Status naloga',
      assigned_departments: 'Dodijeljeni odjeli',
      must_change_password: 'Promjena lozinke',
      name: 'Naziv',
      address: 'Adresa',
      is_active: 'Aktivan',
      department_access_mode: 'Režim odjela',
      max_departments_limit: 'Limit odjela',
      allowed_departments: 'Dozvoljeni odjeli',
      room_access_mode: 'Režim soba',
      max_rooms_limit: 'Limit soba',
      rag_access_mode: 'Režim baze znanja',
      max_rag_limit: 'Limit baze znanja',
      can_view_chat_history: 'Pristup historiji razgovora',
      floor: 'Sprat',
      batch_count: 'Broj soba',
      range_start: 'Početna soba',
      range_end: 'Završna soba',
      item_name: 'Stavka',
      price_bam: 'Cijena',
      is_available: 'Dostupno',
      category: 'Kategorija',
      title: 'Naslov',
      content: 'Sadržaj',
      description: 'Opis',
      routing_keywords: 'Ključne riječi za AI',
      affected_hotels_count: 'Pogođeni hoteli',
      revoked_staff_count: 'Uklonjeno osoblje',
      source_file_name: 'Izvorni PDF',
      import_batch_id: 'ID uvoza',
      section_order: 'Redoslijed sekcije',
      deleted_count: 'Obrisanih sekcija',
      created_by: 'Kreirao',
    };
    const map = isBs ? labelsBs : labelsEn;
    if (map[key]) return map[key];
    return key.replace(/_/g, ' ');
  };

  const formatFieldValue = (
    log: AuditLog,
    key: string,
    rawVal: unknown,
    side: 'old' | 'new'
  ): string => {
    if (rawVal === null || rawVal === undefined) {
      if (key === 'assigned_worker_id') return workerLabel(null, log, side);
      if (key === 'department_id') return deptName(null);
      return '—';
    }

    if (key === 'ticket_number') {
      const num = asNumber(rawVal);
      return num !== null ? String(num) : '—';
    }
    if (key === 'status') return statusLabel(asString(rawVal));
    if (key === 'priority') return priorityLabel(asString(rawVal));
    if (key === 'department_id') return deptName(asNumber(rawVal));
    if (key === 'assigned_worker_id') return workerLabel(asString(rawVal), log, side);
    if (key === 'assigned_departments') return deptListLabel(asNumberArray(rawVal));
    if (key === 'guest_language') {
      const lang = asString(rawVal);
      if (!lang) return '—';
      return isBs ? displayGuestLanguageBs(lang) : lang;
    }
    if (key === 'role') {
      const role = asString(rawVal) as UserRole | null;
      return isBs ? displayRoleBs(role) : role ?? '—';
    }
    if (key === 'account_status') {
      const st = asString(rawVal) as 'active' | 'deactivated' | 'deleted' | null;
      return isBs ? displayAccountStatusBs(st) : st ?? '—';
    }
    if (key === 'name' && (log.entity_type === 'department' || log.entity_type === 'department_catalog')) {
      const rawName = asString(rawVal);
      if (!rawName) return '—';
      return isBs && log.entity_type === 'department'
        ? displayDepartmentNameBs(rawName)
        : rawName;
    }
    if (key === 'price_bam') {
      const price = asNumber(rawVal);
      return price !== null ? `${price.toFixed(2)} BAM` : String(rawVal);
    }
    if (typeof rawVal === 'boolean') {
      if (key === 'is_active') {
        return rawVal ? (isBs ? 'Aktivan' : 'Active') : isBs ? 'Neaktivan' : 'Inactive';
      }
      if (key === 'is_available') {
        return rawVal ? (isBs ? 'Dostupno' : 'Available') : isBs ? 'Nedostupno' : 'Unavailable';
      }
      return rawVal ? (isBs ? 'Da' : 'Yes') : isBs ? 'Ne' : 'No';
    }
    if (Array.isArray(rawVal)) {
      if (rawVal.length === 0) return isBs ? 'nijedan' : 'none';
      return rawVal.map((item) => String(item)).join(', ');
    }
    if (typeof rawVal === 'object') {
      return JSON.stringify(rawVal);
    }
    const text = String(rawVal).trim();
    return text || '—';
  };

  const buildSidePresentation = (
    log: AuditLog,
    side: 'old' | 'new'
  ): AuditSidePresentation => {
    const op = getAuditOperationKind(log.action);
    const oldData = asRecord(log.old_data);
    const newData = asRecord(log.new_data);
    const targetData = side === 'old' ? oldData : newData;

    if (
      (side === 'old' && op === 'create' && !oldData) ||
      (side === 'new' && op === 'delete' && !newData) ||
      !targetData
    ) {
      return {
        isEmpty: true,
        entries: [],
        searchText: '',
      };
    }

    const keys = Object.keys(targetData);
    if (keys.length === 0) {
      return {
        isEmpty: true,
        entries: [],
        searchText: '',
      };
    }

    let selectedKeys: string[];
    if (oldData && newData && op === 'update') {
      const unionKeys = Array.from(
        new Set([...Object.keys(oldData), ...Object.keys(newData)])
      );
      const changedKeys = unionKeys.filter(
        (k) =>
          !IGNORED_SUMMARY_KEYS.has(k) &&
          !areAuditValuesEqual(oldData[k], newData[k])
      );
      if (changedKeys.length > 0) {
        selectedKeys = changedKeys.filter((k) => k in targetData);
        if (selectedKeys.length === 0) {
          selectedKeys = changedKeys;
        }
      } else {
        const meaningful = keys.filter((k) => !IGNORED_SUMMARY_KEYS.has(k));
        selectedKeys = meaningful.length > 0 ? meaningful : keys;
      }
    } else {
      const meaningful = keys.filter((k) => !IGNORED_SUMMARY_KEYS.has(k));
      selectedKeys = meaningful.length > 0 ? meaningful : keys;
    }

    const entries: FormattedAuditField[] = selectedKeys.map((key) => ({
      key,
      label: formatFieldLabel(key),
      value: formatFieldValue(log, key, targetData[key], side),
    }));

    const searchText = entries
      .map((e) => `${e.label} ${e.value}`)
      .join(' ')
      .toLowerCase();

    return {
      isEmpty: false,
      entries,
      searchText,
    };
  };

  const orderedAndPrepared = useMemo(() => {
    const baseLogs = ticketOnly
      ? logs.filter((log) => {
          const entity = String(log.entity_type ?? '').toLowerCase();
          return entity === 'ticket' || entity === 'tickets';
        })
      : logs;
    const deduped = deduplicateAuditLogs(baseLogs);
    return deduped.map((log) => ({
      log,
      actionLabel: normalizeAuditActionLabel(log, locale),
      oldSide: buildSidePresentation(log, 'old'),
      newSide: buildSidePresentation(log, 'new'),
    }));
  }, [logs, users, departments, hotels, locale, ticketOnly]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedAndPrepared.filter(({ log, actionLabel, oldSide, newSide }) => {
      if (!ticketOnly && entityFilter !== 'all') {
        if (entityFilter === 'department') {
          if (log.entity_type !== 'department' && log.entity_type !== 'department_catalog') {
            return false;
          }
        } else if (log.entity_type !== entityFilter) {
          return false;
        }
      }
      if (!q) return true;
      const localizedEntity = isBs ? displayEntityTypeBs(log.entity_type) : log.entity_type;
      const localizedRole = formatActorRoleLabel(log.actor_role);
      return (
        actionLabel.toLowerCase().includes(q) ||
        oldSide.searchText.includes(q) ||
        newSide.searchText.includes(q) ||
        log.entity_id.toLowerCase().includes(q) ||
        log.entity_type.toLowerCase().includes(q) ||
        localizedEntity.toLowerCase().includes(q) ||
        localizedRole.toLowerCase().includes(q)
      );
    });
  }, [orderedAndPrepared, search, entityFilter, isBs, ticketOnly]);

  const renderValueCell = (presentation: AuditSidePresentation) => {
    if (presentation.isEmpty) {
      return <span className="text-slate-400">—</span>;
    }

    return (
      <div className="space-y-1 min-w-[180px] max-w-xs">
        {presentation.entries.map((entry) => (
          <div key={entry.key} className="leading-snug break-words">
            <span className="text-[11px] font-medium text-slate-500">{entry.label}: </span>
            <span className="text-xs text-slate-800">{entry.value}</span>
          </div>
        ))}
      </div>
    );
  };

  const filterTabs = isBs
    ? [
        { id: 'all', label: 'Sve' },
        { id: 'ticket', label: 'Nalozi' },
        { id: 'room', label: 'Sobe' },
        { id: 'user', label: 'Osoblje' },
        { id: 'hotel', label: 'Hoteli' },
        { id: 'department', label: 'Odjeli' },
        { id: 'hotel_rag_knowledge', label: 'Baza znanja' },
        { id: 'room_service_menu', label: 'Jelovnik' },
      ]
    : [
        { id: 'all', label: 'All' },
        { id: 'ticket', label: 'Tickets' },
        { id: 'room', label: 'Rooms' },
        { id: 'user', label: 'Staff' },
        { id: 'hotel', label: 'Hotels' },
        { id: 'department', label: 'Departments' },
        { id: 'hotel_rag_knowledge', label: 'RAG' },
        { id: 'room_service_menu', label: 'Menu' },
      ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
        </div>
        <div className="text-xs font-mono text-slate-500 tabular-nums">
          {isBs ? `Zabilježeno događaja: ${filtered.length}` : `${filtered.length} events recorded`}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBs
                ? 'Pretraži po ulozi, radnji, staroj ili novoj vrijednosti...'
                : 'Search by role, action, old or new value...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
          />
        </div>
        {!ticketOnly && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEntityFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  entityFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Audit Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isBs
              ? 'Nema zabilježenih događaja koji odgovaraju odabranim filterima.'
              : 'No audit events match your current filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isBs ? 'Datum i vrijeme' : 'Timestamp'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">{isBs ? 'Uloga' : 'Role'}</th>
                  {showHotelColumn && <th className="py-3 px-4 whitespace-nowrap">Hotel</th>}
                  <th className="py-3 px-4 whitespace-nowrap">{isBs ? 'Radnja' : 'Action'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isBs ? 'Stara vrijednost' : 'Old Value'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {isBs ? 'Nova vrijednost' : 'New Value'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map(({ log, actionLabel, oldSide, newSide }) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors align-top">
                    <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {isBs
                        ? formatDateTimeBs(log.created_at)
                        : new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-slate-700 capitalize whitespace-nowrap">
                      {formatActorRoleLabel(log.actor_role)}
                    </td>
                    {showHotelColumn && (
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {hotelName(log.hotel_id)}
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{actionLabel}</div>
                      <div className="text-[11px] text-slate-500">
                        {isBs ? displayEntityTypeBs(log.entity_type) : log.entity_type}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {renderValueCell(oldSide)}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {renderValueCell(newSide)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
