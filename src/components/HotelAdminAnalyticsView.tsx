import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Filter,
  Globe2,
  Home,
  Inbox,
  Layers,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {
  displayDepartmentNameBs,
  displayGuestLanguageBs,
  formatDateBs,
  formatDateTimeBs,
} from '../lib/i18nBs';
import type {
  Department,
  HotelRagKnowledge,
  RoomServiceMenuItem,
  StaffUser,
  Ticket,
  TicketPriority,
  TicketStatus,
} from '../types/iprijava';

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

interface HotelAdminAnalyticsViewProps {
  hotelId: number;
  hotelName: string;
  tickets: Ticket[];
  departments: Department[];
  staff: StaffUser[];
  ragKnowledge: HotelRagKnowledge[];
  roomServiceMenu: RoomServiceMenuItem[];
}

const DEPT_COLOR_MAP: Record<string, string> = {
  IT: '#0f766e',
  Maintenance: '#d97706',
  Laundry: '#2563eb',
  'Room Service': '#0891b2',
};

const FALLBACK_DEPT_COLORS = ['#4f46e5', '#059669', '#9333ea', '#e11d48', '#0284c7'];

const STATUS_META: Record<TicketStatus, { label: string; color: string }> = {
  open: { label: 'Otvoreno', color: '#dc2626' },
  in_progress: { label: 'U toku', color: '#d97706' },
  closed: { label: 'Završeno', color: '#16a34a' },
};

const PRIORITY_META: Record<TicketPriority, { label: string; color: string }> = {
  high: { label: 'Visok', color: '#dc2626' },
  medium: { label: 'Srednji', color: '#d97706' },
  low: { label: 'Nizak', color: '#64748b' },
};

function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDateStart(value: string): Date | null {
  if (!value) return null;
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function parseLocalDateEnd(value: string): Date | null {
  if (!value) return null;
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
}

function getPresetRange(preset: Exclude<DatePreset, 'all' | 'custom'>): {
  start: string;
  end: string;
} {
  const now = new Date();
  const todayStr = toLocalDateInput(now);
  if (preset === 'today') {
    return { start: todayStr, end: todayStr };
  }
  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { start: toLocalDateInput(start), end: todayStr };
  }
  if (preset === '30d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 29);
    return { start: toLocalDateInput(start), end: todayStr };
  }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return { start: toLocalDateInput(monthStart), end: todayStr };
}

function formatDurationBs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 min';
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} min`;
  const hours = ms / 3600000;
  if (hours < 24) {
    return `${hours.toFixed(1).replace('.', ',')} h`;
  }
  const days = hours / 24;
  return `${days.toFixed(1).replace('.', ',')} d`;
}

function getAvgResolutionMs(tickets: Ticket[]): number | null {
  const durations: number[] = [];
  for (const t of tickets) {
    if (t.status !== 'closed') continue;
    const created = new Date(t.created_at).getTime();
    const updated = new Date(t.updated_at).getTime();
    if (!Number.isFinite(created) || !Number.isFinite(updated)) continue;
    if (updated > created) {
      durations.push(updated - created);
    }
  }
  if (durations.length === 0) return null;
  const sum = durations.reduce((acc, v) => acc + v, 0);
  return sum / durations.length;
}

function getDepartmentColor(name: string, index: number): string {
  if (DEPT_COLOR_MAP[name]) return DEPT_COLOR_MAP[name];
  return FALLBACK_DEPT_COLORS[index % FALLBACK_DEPT_COLORS.length];
}

function buildSmoothSvgPath(points: { x: number; y: number }[], maxY: number, minY: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const parts: string[] = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    parts.push(
      `C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    );
  }
  return parts.join(' ');
}

function csvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

function DonutChartCard({
  title,
  subtitle,
  slices,
  centerValue,
  centerLabel,
  emptyMessage,
  size = 172,
  strokeWidth = 22,
}: {
  title: string;
  subtitle?: string;
  slices: DonutSlice[];
  centerValue: string | number;
  centerLabel: string;
  emptyMessage: string;
  size?: number;
  strokeWidth?: number;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const nonZero = slices.filter((s) => s.value > 0);
  const hoveredSlice = hoveredId ? slices.find((s) => s.id === hoveredId) ?? null : null;

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const cx = size / 2;
  const cy = size / 2;

  let cumulativeFraction = 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
          {total} ukupno
        </span>
      </div>

      {total === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
          {emptyMessage}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="-rotate-90 overflow-visible"
              role="img"
              aria-label={title}
            >
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={strokeWidth}
              />
              {nonZero.length === 1 ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={nonZero[0].color}
                  strokeWidth={hoveredId === nonZero[0].id ? strokeWidth + 3 : strokeWidth}
                  className="transition-all duration-150 cursor-pointer"
                  onMouseEnter={() => setHoveredId(nonZero[0].id)}
                  onMouseLeave={() => setHoveredId(null)}
                />
              ) : (
                nonZero.map((slice) => {
                  const fraction = slice.value / total;
                  const gap = 3;
                  const dashLen = Math.max(0, fraction * circumference - gap);
                  const offset = -cumulativeFraction * circumference;
                  cumulativeFraction += fraction;
                  const isActive = hoveredId === slice.id;
                  const isDimmed = hoveredId !== null && !isActive;

                  return (
                    <circle
                      key={slice.id}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                      strokeDasharray={`${dashLen} ${circumference}`}
                      strokeDashoffset={offset}
                      strokeLinecap="butt"
                      opacity={isDimmed ? 0.35 : 1}
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredId(slice.id)}
                      onMouseLeave={() => setHoveredId(null)}
                    />
                  );
                })
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              <span className="font-display text-2xl font-semibold text-slate-900 tabular-nums leading-tight">
                {hoveredSlice ? hoveredSlice.value : centerValue}
              </span>
              <span className="text-[11px] text-slate-500 truncate max-w-[110px] mt-0.5">
                {hoveredSlice
                  ? `${hoveredSlice.label} (${Math.round((hoveredSlice.value / total) * 100)}%)`
                  : centerLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {slices.map((slice) => {
              const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
              const isActive = hoveredId === slice.id;
              return (
                <button
                  key={slice.id}
                  type="button"
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(slice.id)}
                  onBlur={() => setHoveredId(null)}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors ${
                    isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="font-medium text-slate-800 truncate">{slice.label}</span>
                    {slice.sublabel && (
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {slice.sublabel}
                      </span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    <span className="font-semibold text-slate-900">{slice.value}</span>
                    <span className="text-slate-400 ml-1.5">({pct}%)</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function HotelAdminAnalyticsView({
  hotelId,
  hotelName,
  tickets,
  departments,
  staff,
  ragKnowledge,
  roomServiceMenu,
}: HotelAdminAnalyticsViewProps) {
  // Strict hotel_id defense-in-depth scoping
  const scopedTickets = useMemo(
    () => tickets.filter((t) => t.hotel_id === hotelId),
    [tickets, hotelId]
  );
  const scopedDepartments = useMemo(
    () => departments.filter((d) => d.hotel_id === hotelId),
    [departments, hotelId]
  );
  const scopedStaff = useMemo(
    () => staff.filter((s) => s.hotel_id === hotelId),
    [staff, hotelId]
  );
  const scopedRag = useMemo(
    () => ragKnowledge.filter((r) => r.hotel_id === hotelId),
    [ragKnowledge, hotelId]
  );
  const scopedMenu = useMemo(
    () => roomServiceMenu.filter((m) => m.hotel_id === hotelId),
    [roomServiceMenu, hotelId]
  );

  // Filter states
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [roomSearch, setRoomSearch] = useState<string>('');
  const [roomDropdownOpen, setRoomDropdownOpen] = useState(false);

  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');
  const [workerFilter, setWorkerFilter] = useState<string>('all');

  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);

  const roomMenuRef = useRef<HTMLDivElement | null>(null);
  const deptMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (roomMenuRef.current && !roomMenuRef.current.contains(target)) {
        setRoomDropdownOpen(false);
      }
      if (deptMenuRef.current && !deptMenuRef.current.contains(target)) {
        setDeptDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectPreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else {
      const range = getPresetRange(preset);
      setStartDate(range.start);
      setEndDate(range.end);
    }
  };

  const resetFilters = () => {
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setSelectedRooms([]);
    setRoomSearch('');
    setSelectedDepartments([]);
    setStatusFilter('all');
    setPriorityFilter('all');
    setWorkerFilter('all');
  };

  const hasActiveFilters =
    datePreset !== 'all' ||
    startDate !== '' ||
    endDate !== '' ||
    selectedRooms.length > 0 ||
    selectedDepartments.length > 0 ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    workerFilter !== 'all';

  // Unique sorted rooms from hotel tickets
  const availableRooms = useMemo(() => {
    const set = new Set<string>();
    for (const t of scopedTickets) {
      if (t.room_number && t.room_number.trim()) {
        set.add(t.room_number.trim());
      }
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [scopedTickets]);

  const filteredRoomOptions = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return availableRooms;
    return availableRooms.filter((r) => r.toLowerCase().includes(q));
  }, [availableRooms, roomSearch]);

  // Department catalog for filtering & coloring (active + any historical inactive departments present on tickets)
  const departmentCatalog = useMemo(() => {
    const list: {
      key: string;
      deptId: number | null;
      rawName: string;
      label: string;
      isActive: boolean;
      color: string;
    }[] = [];

    const relevantDepts = scopedDepartments.filter(
      (d) => d.is_active || scopedTickets.some((t) => t.department_id === d.id)
    );

    relevantDepts.forEach((d, idx) => {
      list.push({
        key: String(d.id),
        deptId: d.id,
        rawName: d.name,
        label: displayDepartmentNameBs(d.name),
        isActive: d.is_active,
        color: getDepartmentColor(d.name, idx),
      });
    });

    // Include any orphan department_id referenced on tickets not found in departments table
    const knownIds = new Set(relevantDepts.map((d) => d.id));
    for (const t of scopedTickets) {
      if (t.department_id !== null && !knownIds.has(t.department_id)) {
        knownIds.add(t.department_id);
        list.push({
          key: String(t.department_id),
          deptId: t.department_id,
          rawName: `Odjel #${t.department_id}`,
          label: `Odjel #${t.department_id}`,
          isActive: false,
          color: getDepartmentColor(`Odjel #${t.department_id}`, list.length),
        });
      }
    }

    // Include unrouted bucket if any ticket has department_id === null
    if (scopedTickets.some((t) => t.department_id === null)) {
      list.push({
        key: 'unrouted',
        deptId: null,
        rawName: 'Neusmjereno',
        label: 'Neusmjereno',
        isActive: true,
        color: '#94a3b8',
      });
    }

    return list;
  }, [scopedDepartments, scopedTickets]);

  const deptByIdMap = useMemo(() => {
    const map = new Map<string, (typeof departmentCatalog)[number]>();
    for (const item of departmentCatalog) {
      map.set(item.key, item);
    }
    return map;
  }, [departmentCatalog]);

  // Workers pool (all hotel workers + any assigned_worker_id present on tickets)
  const workerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of scopedStaff) {
      if (u.role === 'worker' || scopedTickets.some((t) => t.assigned_worker_id === u.id)) {
        map.set(u.id, u.full_name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'bs'));
  }, [scopedStaff, scopedTickets]);

  const workerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of scopedStaff) {
      map.set(u.id, u.full_name);
    }
    return map;
  }, [scopedStaff]);

  // Apply non-date filters first so period-over-period comparison uses identical attribute filters
  const attributeFilteredTickets = useMemo(() => {
    return scopedTickets.filter((t) => {
      if (selectedRooms.length > 0 && !selectedRooms.includes(t.room_number)) {
        return false;
      }
      if (selectedDepartments.length > 0) {
        const key = t.department_id !== null ? String(t.department_id) : 'unrouted';
        if (!selectedDepartments.includes(key)) return false;
      }
      if (statusFilter !== 'all' && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) {
        return false;
      }
      if (workerFilter === 'unassigned') {
        if (t.assigned_worker_id !== null) return false;
      } else if (workerFilter !== 'all') {
        if (t.assigned_worker_id !== workerFilter) return false;
      }
      return true;
    });
  }, [
    scopedTickets,
    selectedRooms,
    selectedDepartments,
    statusFilter,
    priorityFilter,
    workerFilter,
  ]);

  const startMs = useMemo(() => {
    const d = parseLocalDateStart(startDate);
    return d ? d.getTime() : null;
  }, [startDate]);

  const endMs = useMemo(() => {
    const d = parseLocalDateEnd(endDate);
    return d ? d.getTime() : null;
  }, [endDate]);

  const filteredTickets = useMemo(() => {
    return attributeFilteredTickets.filter((t) => {
      const created = new Date(t.created_at).getTime();
      if (Number.isNaN(created)) return false;
      if (startMs !== null && created < startMs) return false;
      if (endMs !== null && created > endMs) return false;
      return true;
    });
  }, [attributeFilteredTickets, startMs, endMs]);

  // Previous equal-length period comparison
  const periodComparison = useMemo(() => {
    let currStart: number;
    let currEnd: number;
    let prevStart: number;
    let prevEnd: number;
    let label: string;

    if (startMs !== null && endMs !== null && endMs >= startMs) {
      currStart = startMs;
      currEnd = endMs;
      const duration = currEnd - currStart + 1;
      prevEnd = currStart - 1;
      prevStart = currStart - duration;
      label = 'u odnosu na prethodni period';
    } else {
      const now = new Date();
      const endToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
        999
      ).getTime();
      const dayMs = 86400000;
      currEnd = endToday;
      currStart = endToday - 30 * dayMs + 1;
      prevEnd = currStart - 1;
      prevStart = currStart - 30 * dayMs;
      label = 'zadnjih 30 d. vs prethodnih 30 d.';
    }

    const currentSlice = attributeFilteredTickets.filter((t) => {
      const ms = new Date(t.created_at).getTime();
      return ms >= currStart && ms <= currEnd;
    });
    const previousSlice = attributeFilteredTickets.filter((t) => {
      const ms = new Date(t.created_at).getTime();
      return ms >= prevStart && ms <= prevEnd;
    });

    return { currentSlice, previousSlice, label };
  }, [attributeFilteredTickets, startMs, endMs]);

  // KPI computations
  const kpis = useMemo(() => {
    const total = filteredTickets.length;
    const openCount = filteredTickets.filter((t) => t.status === 'open').length;
    const inProgressCount = filteredTickets.filter((t) => t.status === 'in_progress').length;
    const activeCount = openCount + inProgressCount;
    const closedCount = filteredTickets.filter((t) => t.status === 'closed').length;
    const closureRate = total > 0 ? Math.round((closedCount / total) * 100) : 0;
    const highPriorityCount = filteredTickets.filter((t) => t.priority === 'high').length;
    const avgResolutionMs = getAvgResolutionMs(filteredTickets);
    const activeRoomsCount = new Set(
      filteredTickets.map((t) => t.room_number).filter(Boolean)
    ).size;

    const curr = periodComparison.currentSlice;
    const prev = periodComparison.previousSlice;
    const calcDeltaPct = (c: number, p: number): number | null => {
      if (p === 0 && c === 0) return 0;
      if (p === 0) return null;
      return Math.round(((c - p) / p) * 100);
    };

    const prevActive = prev.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    ).length;
    const currActive = curr.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    ).length;
    const prevClosed = prev.filter((t) => t.status === 'closed').length;
    const currClosed = curr.filter((t) => t.status === 'closed').length;
    const prevHigh = prev.filter((t) => t.priority === 'high').length;
    const currHigh = curr.filter((t) => t.priority === 'high').length;

    const currAvgRes = getAvgResolutionMs(curr);
    const prevAvgRes = getAvgResolutionMs(prev);
    const avgResDeltaPct =
      currAvgRes !== null && prevAvgRes !== null && prevAvgRes > 0
        ? Math.round(((currAvgRes - prevAvgRes) / prevAvgRes) * 100)
        : null;

    return {
      total,
      openCount,
      inProgressCount,
      activeCount,
      closedCount,
      closureRate,
      highPriorityCount,
      avgResolutionMs,
      activeRoomsCount,
      totalDeltaPct: calcDeltaPct(curr.length, prev.length),
      totalDiff: curr.length - prev.length,
      activeDeltaPct: calcDeltaPct(currActive, prevActive),
      activeDiff: currActive - prevActive,
      closedDeltaPct: calcDeltaPct(currClosed, prevClosed),
      closedDiff: currClosed - prevClosed,
      highDeltaPct: calcDeltaPct(currHigh, prevHigh),
      highDiff: currHigh - prevHigh,
      avgResDeltaPct,
    };
  }, [filteredTickets, periodComparison]);

  // Line chart buckets
  const timeSeries = useMemo(() => {
    const now = new Date();
    const isHourly = datePreset === 'today' || (startDate !== '' && startDate === endDate);

    if (isHourly) {
      const targetDay = parseLocalDateStart(startDate || toLocalDateInput(now)) ?? now;
      const buckets = Array.from({ length: 12 }, (_, idx) => {
        const hourStart = idx * 2;
        const from = new Date(
          targetDay.getFullYear(),
          targetDay.getMonth(),
          targetDay.getDate(),
          hourStart,
          0,
          0,
          0
        ).getTime();
        const to = new Date(
          targetDay.getFullYear(),
          targetDay.getMonth(),
          targetDay.getDate(),
          hourStart + 1,
          59,
          59,
          999
        ).getTime();
        const inBucket = filteredTickets.filter((t) => {
          const ms = new Date(t.created_at).getTime();
          return ms >= from && ms <= to;
        });
        const label = `${String(hourStart).padStart(2, '0')}:00`;
        return {
          key: label,
          shortLabel: label,
          fullLabel: `${formatDateBs(targetDay.toISOString())} · ${label}–${String(
            hourStart + 2
          ).padStart(2, '0')}:00`,
          total: inBucket.length,
          closed: inBucket.filter((t) => t.status === 'closed').length,
        };
      });
      return { granularity: 'Po satima (2h intervali)', buckets };
    }

    let rangeStartDate: Date;
    let rangeEndDate: Date;

    if (startDate && endDate) {
      rangeStartDate = parseLocalDateStart(startDate) ?? now;
      rangeEndDate = parseLocalDateEnd(endDate) ?? now;
    } else if (filteredTickets.length > 0) {
      const times = filteredTickets
        .map((t) => new Date(t.created_at).getTime())
        .filter((n) => Number.isFinite(n));
      const minMs = Math.min(...times);
      const maxMs = Math.max(...times, now.getTime());
      const minD = new Date(minMs);
      rangeStartDate = new Date(minD.getFullYear(), minD.getMonth(), minD.getDate(), 0, 0, 0, 0);
      if (startDate) {
        rangeStartDate = parseLocalDateStart(startDate) ?? rangeStartDate;
      }
      const maxD = new Date(maxMs);
      rangeEndDate = new Date(maxD.getFullYear(), maxD.getMonth(), maxD.getDate(), 23, 59, 59, 999);
      if (endDate) {
        rangeEndDate = parseLocalDateEnd(endDate) ?? rangeEndDate;
      }
    } else {
      rangeEndDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      const s = new Date(rangeEndDate);
      s.setDate(s.getDate() - 13);
      rangeStartDate = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
    }

    // Ensure at least 7 days visible for clean horizontal line curve
    const dayMs = 86400000;
    const totalDays = Math.max(
      1,
      Math.ceil((rangeEndDate.getTime() - rangeStartDate.getTime() + 1) / dayMs)
    );

    if (totalDays < 7 && datePreset === 'all') {
      const padded = new Date(rangeEndDate);
      padded.setDate(padded.getDate() - 6);
      rangeStartDate = new Date(padded.getFullYear(), padded.getMonth(), padded.getDate(), 0, 0, 0, 0);
    }

    const effectiveDays = Math.max(
      1,
      Math.ceil((rangeEndDate.getTime() - rangeStartDate.getTime() + 1) / dayMs)
    );

    if (effectiveDays <= 45) {
      const buckets: {
        key: string;
        shortLabel: string;
        fullLabel: string;
        total: number;
        closed: number;
      }[] = [];

      for (let i = 0; i < effectiveDays; i++) {
        const d = new Date(rangeStartDate);
        d.setDate(rangeStartDate.getDate() + i);
        const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
        const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
        const inBucket = filteredTickets.filter((t) => {
          const ms = new Date(t.created_at).getTime();
          return ms >= dayStart && ms <= dayEnd;
        });
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        buckets.push({
          key: `${d.getFullYear()}-${mm}-${dd}`,
          shortLabel: `${dd}.${mm}.`,
          fullLabel: `${dd}.${mm}.${d.getFullYear()}.`,
          total: inBucket.length,
          closed: inBucket.filter((t) => t.status === 'closed').length,
        });
      }
      return { granularity: 'Dnevni pregled', buckets };
    }

    if (effectiveDays <= 180) {
      const buckets: {
        key: string;
        shortLabel: string;
        fullLabel: string;
        total: number;
        closed: number;
      }[] = [];
      let cursor = new Date(rangeStartDate);
      while (cursor.getTime() <= rangeEndDate.getTime()) {
        const wStart = new Date(
          cursor.getFullYear(),
          cursor.getMonth(),
          cursor.getDate(),
          0,
          0,
          0,
          0
        );
        const wEnd = new Date(wStart);
        wEnd.setDate(wStart.getDate() + 6);
        wEnd.setHours(23, 59, 59, 999);
        const cappedEnd = Math.min(wEnd.getTime(), rangeEndDate.getTime());

        const inBucket = filteredTickets.filter((t) => {
          const ms = new Date(t.created_at).getTime();
          return ms >= wStart.getTime() && ms <= cappedEnd;
        });
        const dd = String(wStart.getDate()).padStart(2, '0');
        const mm = String(wStart.getMonth() + 1).padStart(2, '0');
        buckets.push({
          key: `w-${wStart.getTime()}`,
          shortLabel: `${dd}.${mm}.`,
          fullLabel: `${formatDateBs(wStart.toISOString())} – ${formatDateBs(
            new Date(cappedEnd).toISOString()
          )}`,
          total: inBucket.length,
          closed: inBucket.filter((t) => t.status === 'closed').length,
        });
        cursor.setDate(cursor.getDate() + 7);
      }
      return { granularity: 'Sedmični pregled', buckets };
    }

    // Monthly buckets for > 180 days
    const buckets: {
      key: string;
      shortLabel: string;
      fullLabel: string;
      total: number;
      closed: number;
    }[] = [];
    let cursor = new Date(rangeStartDate.getFullYear(), rangeStartDate.getMonth(), 1);
    const endCursor = new Date(rangeEndDate.getFullYear(), rangeEndDate.getMonth(), 1);
    while (cursor.getTime() <= endCursor.getTime()) {
      const mStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0, 0).getTime();
      const mEnd = new Date(
        cursor.getFullYear(),
        cursor.getMonth() + 1,
        0,
        23,
        59,
        59,
        999
      ).getTime();
      const inBucket = filteredTickets.filter((t) => {
        const ms = new Date(t.created_at).getTime();
        return ms >= mStart && ms <= mEnd;
      });
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const yyyy = cursor.getFullYear();
      buckets.push({
        key: `${yyyy}-${mm}`,
        shortLabel: `${mm}.${yyyy}.`,
        fullLabel: `${mm}.${yyyy}.`,
        total: inBucket.length,
        closed: inBucket.filter((t) => t.status === 'closed').length,
      });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    }
    return { granularity: 'Mjesečni pregled', buckets };
  }, [filteredTickets, datePreset, startDate, endDate]);

  // Department donut slices
  const departmentSlices = useMemo<DonutSlice[]>(() => {
    const counts = new Map<string, number>();
    for (const t of filteredTickets) {
      const key = t.department_id !== null ? String(t.department_id) : 'unrouted';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const slices: DonutSlice[] = [];
    for (const dept of departmentCatalog) {
      const count = counts.get(dept.key) ?? 0;
      if (count > 0 || (selectedDepartments.length === 0 && dept.isActive)) {
        slices.push({
          id: dept.key,
          label: dept.label,
          value: count,
          color: dept.color,
          sublabel: !dept.isActive ? '(neaktivan)' : undefined,
        });
      }
    }
    return slices.sort((a, b) => b.value - a.value);
  }, [filteredTickets, departmentCatalog, selectedDepartments.length]);

  // Status & Priority donut slices
  const statusSlices = useMemo<DonutSlice[]>(() => {
    return (['open', 'in_progress', 'closed'] as TicketStatus[]).map((st) => ({
      id: st,
      label: STATUS_META[st].label,
      value: filteredTickets.filter((t) => t.status === st).length,
      color: STATUS_META[st].color,
    }));
  }, [filteredTickets]);

  const prioritySlices = useMemo<DonutSlice[]>(() => {
    return (['high', 'medium', 'low'] as TicketPriority[]).map((pr) => ({
      id: pr,
      label: PRIORITY_META[pr].label,
      value: filteredTickets.filter((t) => t.priority === pr).length,
      color: PRIORITY_META[pr].color,
    }));
  }, [filteredTickets]);

  // Top Rooms breakdown
  const topRooms = useMemo(() => {
    const map = new Map<
      string,
      { room: string; total: number; open: number; inProgress: number; closed: number }
    >();
    for (const t of filteredTickets) {
      const room = t.room_number?.trim() || '—';
      const curr = map.get(room) ?? { room, total: 0, open: 0, inProgress: 0, closed: 0 };
      curr.total += 1;
      if (t.status === 'open') curr.open += 1;
      else if (t.status === 'in_progress') curr.inProgress += 1;
      else curr.closed += 1;
      map.set(room, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total || a.room.localeCompare(b.room, undefined, { numeric: true }))
      .slice(0, 6);
  }, [filteredTickets]);

  // Guest Languages breakdown
  const guestLanguages = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const t of filteredTickets) {
      const label = displayGuestLanguageBs(t.guest_language);
      const curr = map.get(label) ?? { label, count: 0 };
      curr.count += 1;
      map.set(label, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredTickets]);

  // CSV Export
  const handleExportCsv = () => {
    const headers = [
      'ID naloga',
      'Datum i vrijeme kreiranja',
      'Datum zadnjeg ažuriranja',
      'Soba',
      'Odjel',
      'Status',
      'Prioritet',
      'Dodijeljeni radnik',
      'Jezik gosta',
      'Sažetak (BS/HR)',
      'Izvorna poruka gosta',
    ];

    const rows = filteredTickets.map((t) => {
      const deptKey = t.department_id !== null ? String(t.department_id) : 'unrouted';
      const dept = deptByIdMap.get(deptKey);
      const deptLabel = dept
        ? `${dept.label}${!dept.isActive ? ' (neaktivan)' : ''}`
        : t.department_id !== null
        ? `Odjel #${t.department_id}`
        : 'Neusmjereno';
      const workerName = t.assigned_worker_id
        ? workerNameMap.get(t.assigned_worker_id) ?? 'Nepoznato'
        : 'Nedodijeljeno';

      return [
        t.ticket_code || '—',
        formatDateTimeBs(t.created_at),
        formatDateTimeBs(t.updated_at),
        t.room_number,
        deptLabel,
        STATUS_META[t.status].label,
        PRIORITY_META[t.priority].label,
        workerName,
        displayGuestLanguageBs(t.guest_language),
        t.bosnian_croatian_summary,
        t.original_guest_message,
      ]
        .map(csvCell)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = hotelName
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '');
    const todaySlug = toLocalDateInput(new Date());
    link.href = url;
    link.download = `iprijava-${slug || `hotel-${hotelId}`}-statistika-${todaySlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Line Chart SVG geometry
  const chartW = 760;
  const chartH = 260;
  const padL = 40;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxBucketVal = useMemo(() => {
    const rawMax = Math.max(0, ...timeSeries.buckets.map((b) => b.total));
    if (rawMax <= 4) return 4;
    return Math.ceil(rawMax * 1.15);
  }, [timeSeries.buckets]);

  const yTicks = useMemo(() => {
    const step = Math.max(1, Math.ceil(maxBucketVal / 4));
    const top = step * 4;
    return { top, ticks: [0, step, step * 2, step * 3, top] };
  }, [maxBucketVal]);

  const lineGeometry = useMemo(() => {
    const n = timeSeries.buckets.length;
    const totalPts = timeSeries.buckets.map((b, idx) => {
      const x = n <= 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
      const y = padT + plotH - (b.total / yTicks.top) * plotH;
      return { x, y };
    });
    const closedPts = timeSeries.buckets.map((b, idx) => {
      const x = n <= 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
      const y = padT + plotH - (b.closed / yTicks.top) * plotH;
      return { x, y };
    });
    const totalPath = buildSmoothSvgPath(totalPts, padT + plotH, padT);
    const closedPath = buildSmoothSvgPath(closedPts, padT + plotH, padT);
    const areaPath =
      totalPts.length > 0
        ? `${totalPath} L ${totalPts[totalPts.length - 1].x.toFixed(1)} ${(
            padT + plotH
          ).toFixed(1)} L ${totalPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    return { totalPts, closedPts, totalPath, closedPath, areaPath };
  }, [timeSeries.buckets, yTicks.top, plotW, plotH]);

  const xLabelStep = Math.max(1, Math.ceil(timeSeries.buckets.length / 8));
  const activeBucket =
    hoveredBucketIdx !== null ? timeSeries.buckets[hoveredBucketIdx] ?? null : null;

  const renderTrendBadge = (
    deltaPct: number | null,
    diff: number,
    invertPositive = false
  ) => {
    const isGood = invertPositive ? diff <= 0 : diff >= 0;
    if (deltaPct === 0 && diff === 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500">
          <span>0%</span>
          <span className="font-sans text-slate-400">· {periodComparison.label}</span>
        </span>
      );
    }
    const sign = diff > 0 ? '+' : '';
    const textVal = deltaPct !== null ? `${sign}${deltaPct}%` : `${sign}${diff}`;
    const toneClass =
      diff === 0
        ? 'text-slate-500'
        : isGood
        ? 'text-emerald-700'
        : 'text-red-700';

    return (
      <span className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${toneClass}`}>
        {diff > 0 ? (
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <TrendingDown className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="font-semibold">{textVal}</span>
        <span className="font-sans text-slate-500 font-normal">
          {periodComparison.label}
        </span>
      </span>
    );
  };

  const toggleRoomSelection = (room: string) => {
    setSelectedRooms((prev) =>
      prev.includes(room) ? prev.filter((r) => r !== room) : [...prev, room]
    );
  };

  const toggleDeptSelection = (deptKey: string) => {
    setSelectedDepartments((prev) =>
      prev.includes(deptKey) ? prev.filter((k) => k !== deptKey) : [...prev, deptKey]
    );
  };

  const roomButtonSummary =
    selectedRooms.length === 0
      ? 'Sve sobe'
      : selectedRooms.length === 1
      ? `Soba ${selectedRooms[0]}`
      : `Odabrano soba: ${selectedRooms.length}`;

  const deptButtonSummary =
    selectedDepartments.length === 0
      ? 'Svi odjeli'
      : selectedDepartments.length === 1
      ? deptByIdMap.get(selectedDepartments[0])?.label ?? '1 odjel'
      : `Odabrano odjela: ${selectedDepartments.length}`;

  const availableMenuCount = useMemo(
    () => scopedMenu.filter((m) => m.is_available).length,
    [scopedMenu]
  );

  return (
    <div className="space-y-6">
      {/* Page Header & CSV Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            {hotelName} — Statistika i analitika
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Operativni pokazatelji, trendovi i raspodjela radnih naloga isključivo za{' '}
            {hotelName}.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resetuj filtere</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTickets.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Izvezi filtrirani CSV</span>
          </button>
        </div>
      </div>

      {/* Interactive Top Filter Bar */}
      <section
        aria-label="Filteri statistike"
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 mr-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Vremenski period:</span>
            </span>
            <div
              className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
              role="group"
              aria-label="Brzi izbor perioda"
            >
              {(
                [
                  { id: 'all', label: 'Sve' },
                  { id: 'today', label: 'Danas' },
                  { id: '7d', label: 'Zadnjih 7 dana' },
                  { id: '30d', label: 'Zadnjih 30 dana' },
                  { id: 'month', label: 'Ovaj mjesec' },
                ] as const
              ).map((preset) => {
                const isActive = datePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>Od:</span>
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('custom');
                }}
                aria-label="Početni datum"
                className="px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/15"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>Do:</span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('custom');
                }}
                aria-label="Završni datum"
                className="px-2.5 py-1.5 font-mono text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/15"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100 text-xs">
          {/* Room Searchable Multi-Select */}
          <div className="relative" ref={roomMenuRef}>
            <label className="block font-medium text-slate-600 mb-1">Soba</label>
            <button
              type="button"
              onClick={() => {
                setRoomDropdownOpen((v) => !v);
                setDeptDropdownOpen(false);
              }}
              aria-expanded={roomDropdownOpen}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <span className="truncate">{roomButtonSummary}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {roomDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 space-y-2 min-w-[220px]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                    placeholder="Pretraži sobu..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-900/15"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedRooms([])}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-left ${
                      selectedRooms.length === 0
                        ? 'bg-teal-50 text-teal-950 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>Sve sobe</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {availableRooms.length}
                    </span>
                  </button>
                  {filteredRoomOptions.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] text-slate-400">
                      Nema soba za zadatu pretragu.
                    </p>
                  ) : (
                    filteredRoomOptions.map((room) => {
                      const checked = selectedRooms.includes(room);
                      return (
                        <label
                          key={room}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-50 cursor-pointer text-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRoomSelection(room)}
                          />
                          <span className="font-mono">Soba {room}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Department Multi-Select */}
          <div className="relative" ref={deptMenuRef}>
            <label className="block font-medium text-slate-600 mb-1">Odjel</label>
            <button
              type="button"
              onClick={() => {
                setDeptDropdownOpen((v) => !v);
                setRoomDropdownOpen(false);
              }}
              aria-expanded={deptDropdownOpen}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <span className="truncate">{deptButtonSummary}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {deptDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1 min-w-[230px]">
                <button
                  type="button"
                  onClick={() => setSelectedDepartments([])}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-left ${
                    selectedDepartments.length === 0
                      ? 'bg-teal-50 text-teal-950 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Svi odjeli</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {departmentCatalog.length}
                  </span>
                </button>
                <div className="max-h-52 overflow-y-auto space-y-0.5 pt-1 border-t border-slate-100">
                  {departmentCatalog.map((dept) => {
                    const checked = selectedDepartments.includes(dept.key);
                    return (
                      <label
                        key={dept.key}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-50 cursor-pointer text-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDeptSelection(dept.key)}
                        />
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: dept.color }}
                        />
                        <span className="truncate">
                          {dept.label}
                          {!dept.isActive && (
                            <span className="text-slate-400 ml-1">(neaktivan)</span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Status Filter */}
          <div>
            <label htmlFor="analytics-status-filter" className="block font-medium text-slate-600 mb-1">
              Status
            </label>
            <select
              id="analytics-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
              className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/15"
            >
              <option value="all">Svi statusi</option>
              <option value="open">Otvoreno</option>
              <option value="in_progress">U toku</option>
              <option value="closed">Završeno</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div>
            <label
              htmlFor="analytics-priority-filter"
              className="block font-medium text-slate-600 mb-1"
            >
              Prioritet
            </label>
            <select
              id="analytics-priority-filter"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)}
              className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/15"
            >
              <option value="all">Svi prioriteti</option>
              <option value="high">Visok</option>
              <option value="medium">Srednji</option>
              <option value="low">Nizak</option>
            </select>
          </div>

          {/* Worker Filter */}
          <div>
            <label htmlFor="analytics-worker-filter" className="block font-medium text-slate-600 mb-1">
              Radnik
            </label>
            <select
              id="analytics-worker-filter"
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/15"
            >
              <option value="all">Svi radnici</option>
              <option value="unassigned">Nedodijeljeno</option>
              {workerOptions.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500">
          <div className="inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Prikazano{' '}
              <strong className="font-mono text-slate-800 tabular-nums">
                {filteredTickets.length}
              </strong>{' '}
              od ukupno{' '}
              <strong className="font-mono text-slate-800 tabular-nums">
                {scopedTickets.length}
              </strong>{' '}
              radnih naloga hotela.
            </span>
          </div>
          {(startDate || endDate) && (
            <span className="font-mono tabular-nums text-slate-500">
              {startDate ? formatDateBs(startDate) : 'Početak'} —{' '}
              {endDate ? formatDateBs(endDate) : 'Danas'}
            </span>
          )}
        </div>
      </section>

      {/* Top 4 KPI Summary Cards */}
      <section
        aria-label="Ključni pokazatelji"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Ukupno radnih naloga</span>
            <span className="p-2 bg-teal-50 text-teal-900 rounded-lg">
              <Inbox className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
              {kpis.total}
            </p>
            <div className="mt-1.5">{renderTrendBadge(kpis.totalDeltaPct, kpis.totalDiff)}</div>
          </div>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 tabular-nums">
            Aktivno soba: <span className="font-medium text-slate-700">{kpis.activeRoomsCount}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Otvoreno i u toku</span>
            <span className="p-2 bg-amber-50 text-amber-700 rounded-lg">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
              {kpis.activeCount}
            </p>
            <div className="mt-1.5">
              {renderTrendBadge(kpis.activeDeltaPct, kpis.activeDiff, true)}
            </div>
          </div>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
            <span className="text-red-700 font-medium">{kpis.openCount}</span> otvoreno
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium">{kpis.inProgressCount}</span> u toku
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Završeni nalozi</span>
            <span className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
                {kpis.closedCount}
              </p>
              <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                {kpis.closureRate}% stopa
              </span>
            </div>
            <div className="mt-1.5">{renderTrendBadge(kpis.closedDeltaPct, kpis.closedDiff)}</div>
          </div>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 tabular-nums">
            Od {kpis.total} filtriranih radnih naloga
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {kpis.avgResolutionMs !== null
                ? 'Prosj. vrijeme rješavanja'
                : 'Nalozi visokog prioriteta'}
            </span>
            <span className="p-2 bg-red-50 text-red-700 rounded-lg">
              <AlertCircle className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
              {kpis.avgResolutionMs !== null
                ? formatDurationBs(kpis.avgResolutionMs)
                : kpis.highPriorityCount}
            </p>
            <div className="mt-1.5">
              {kpis.avgResolutionMs !== null ? (
                kpis.avgResDeltaPct !== null ? (
                  renderTrendBadge(kpis.avgResDeltaPct, kpis.avgResDeltaPct, true)
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Zatvoreni nalozi u odabranom periodu
                  </span>
                )
              ) : (
                renderTrendBadge(kpis.highDeltaPct, kpis.highDiff, true)
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 tabular-nums">
            {kpis.avgResolutionMs !== null ? (
              <>
                Visok prioritet:{' '}
                <span className="font-semibold text-red-700">{kpis.highPriorityCount}</span> naloga
              </>
            ) : (
              'Potrebni završeni nalozi za izračun trajanja'
            )}
          </p>
        </div>
      </section>

      {/* Main Charts Row: Line Chart (2 cols) + Department Donut (1 col) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Line Chart — Ticket Volume Over Time */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Kretanje broja radnih naloga kroz vrijeme
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {timeSeries.granularity} · Ukupni zahtjevi u odnosu na završene naloge
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs shrink-0">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-3 h-0.5 bg-teal-700 inline-block" />
                <span>Ukupno naloga</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
                <span>Završeni</span>
              </span>
            </div>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2.5">
              <p className="text-sm font-medium text-slate-700">
                Nema radnih naloga za odabrane filtere.
              </p>
              <p className="text-xs text-slate-500">
                Prilagodite vremenski raspon ili poništite aktivne filtere da vidite trend.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-950 bg-teal-50 hover:bg-teal-100 rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Resetuj filtere</span>
                </button>
              )}
            </div>
          ) : (
            <div className="relative">
              {activeBucket && hoveredBucketIdx !== null && (
                <div className="mb-2 px-3 py-2 bg-slate-900 text-white rounded-lg text-xs flex flex-wrap items-center justify-between gap-3">
                  <span className="font-medium">{activeBucket.fullLabel}</span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span>
                      Ukupno: <strong className="text-teal-300">{activeBucket.total}</strong>
                    </span>
                    <span>
                      Završeno: <strong className="text-emerald-300">{activeBucket.closed}</strong>
                    </span>
                    <span>
                      Aktivno:{' '}
                      <strong className="text-amber-300">
                        {activeBucket.total - activeBucket.closed}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-auto min-w-[460px]"
                  role="img"
                  aria-label="Linijski grafikon kretanja broja radnih naloga"
                  onMouseLeave={() => setHoveredBucketIdx(null)}
                >
                  <defs>
                    <linearGradient id="iprijava-total-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0f766e" stopOpacity="0.14" />
                      <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Y-axis gridlines & labels */}
                  {yTicks.ticks.map((tick) => {
                    const y = padT + plotH - (tick / yTicks.top) * plotH;
                    return (
                      <g key={tick}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeDasharray={tick === 0 ? undefined : '3 3'}
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono tabular-nums"
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}

                  {/* Hover vertical guideline */}
                  {hoveredBucketIdx !== null && lineGeometry.totalPts[hoveredBucketIdx] && (
                    <line
                      x1={lineGeometry.totalPts[hoveredBucketIdx].x}
                      y1={padT}
                      x2={lineGeometry.totalPts[hoveredBucketIdx].x}
                      y2={padT + plotH}
                      stroke="#94a3b8"
                      strokeDasharray="2 2"
                      strokeWidth="1"
                    />
                  )}

                  {/* Area under total line */}
                  {lineGeometry.areaPath && (
                    <path d={lineGeometry.areaPath} fill="url(#iprijava-total-area)" />
                  )}

                  {/* Smooth lines */}
                  {lineGeometry.totalPath && (
                    <path
                      d={lineGeometry.totalPath}
                      fill="none"
                      stroke="#0f766e"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  )}
                  {lineGeometry.closedPath && (
                    <path
                      d={lineGeometry.closedPath}
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Data points & X-axis labels */}
                  {timeSeries.buckets.map((bucket, idx) => {
                    const ptTotal = lineGeometry.totalPts[idx];
                    const ptClosed = lineGeometry.closedPts[idx];
                    const isHovered = hoveredBucketIdx === idx;
                    const showLabel =
                      idx % xLabelStep === 0 || idx === timeSeries.buckets.length - 1;
                    const sliceWidth =
                      timeSeries.buckets.length > 1
                        ? plotW / (timeSeries.buckets.length - 1)
                        : plotW;

                    return (
                      <g key={bucket.key}>
                        {showLabel && (
                          <text
                            x={ptTotal.x}
                            y={chartH - 10}
                            textAnchor="middle"
                            className="fill-slate-500 text-[10px] font-mono tabular-nums"
                          >
                            {bucket.shortLabel}
                          </text>
                        )}

                        {(isHovered || bucket.total > 0 || timeSeries.buckets.length <= 16) && (
                          <>
                            <circle
                              cx={ptTotal.x}
                              cy={ptTotal.y}
                              r={isHovered ? 5 : 3}
                              fill="#0f766e"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                            <circle
                              cx={ptClosed.x}
                              cy={ptClosed.y}
                              r={isHovered ? 4.5 : 2.5}
                              fill="#16a34a"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                          </>
                        )}

                        <rect
                          x={ptTotal.x - sliceWidth / 2}
                          y={padT}
                          width={sliceWidth}
                          height={plotH}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoveredBucketIdx(idx)}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* Donut Chart — Tickets by Department */}
        <div className="xl:col-span-5 flex flex-col">
          <DonutChartCard
            title="Raspodjela po odjelima"
            subtitle="Uključuje i neaktivne odjele za historijske naloge"
            slices={departmentSlices}
            centerValue={filteredTickets.length}
            centerLabel="naloga"
            emptyMessage="Nema naloga za prikaz raspodjele po odjelima."
          />
        </div>
      </div>

      {/* Second Charts Row: Status Donut + Priority Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <DonutChartCard
          title="Struktura prema statusu"
          subtitle="Udio otvorenih, aktivnih i završenih naloga"
          slices={statusSlices}
          centerValue={`${kpis.closureRate}%`}
          centerLabel="završeno"
          emptyMessage="Nema naloga za prikaz statusa."
          size={156}
          strokeWidth={20}
        />

        <DonutChartCard
          title="Struktura prema prioritetu"
          subtitle="Raspodjela po nivou hitnosti zahtjeva"
          slices={prioritySlices}
          centerValue={kpis.highPriorityCount}
          centerLabel="visok prioritet"
          emptyMessage="Nema naloga za prikaz prioriteta."
          size={156}
          strokeWidth={20}
        />
      </div>

      {/* Compact Breakdown Row: Top Rooms + Guest Languages & Hotel Content Context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Rooms */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-teal-800 shrink-0" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Najaktivnije sobe po broju naloga
                </h3>
                <p className="text-xs text-slate-500">
                  Kliknite na sobu za brzo filtriranje
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Top {topRooms.length}
            </span>
          </div>

          {topRooms.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Nema evidentiranih soba za odabrane filtere.
            </p>
          ) : (
            <div className="space-y-3">
              {topRooms.map((item) => {
                const maxRoomCount = topRooms[0]?.total || 1;
                const widthPct = Math.max(8, Math.round((item.total / maxRoomCount) * 100));
                const isSelected = selectedRooms.includes(item.room);
                return (
                  <button
                    key={item.room}
                    type="button"
                    onClick={() => toggleRoomSelection(item.room)}
                    className={`w-full text-left p-2 -mx-2 rounded-lg transition-colors ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-mono font-semibold text-slate-900">
                        Soba {item.room}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        <span className="text-red-700">{item.open} otv.</span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className="text-amber-700">{item.inProgress} u toku</span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className="text-emerald-700">{item.closed} zavr.</span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">/</span>
                        <strong className="text-slate-900">{item.total}</strong>
                      </span>
                    </span>
                    <span className="block h-2 bg-slate-100 rounded-full overflow-hidden">
                      <span
                        className="block h-full bg-teal-800 rounded-full transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Guest Languages + Hotel Operational Context */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-teal-800 shrink-0" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Jezici gostiju
                  </h3>
                  <p className="text-xs text-slate-500">
                    Raspodjela prema izvornom jeziku poruke
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {guestLanguages.length} jezika
              </span>
            </div>

            {guestLanguages.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Nema podataka o jezicima gostiju.
              </p>
            ) : (
              <div className="space-y-2.5">
                {guestLanguages.slice(0, 6).map((lang) => {
                  const pct =
                    filteredTickets.length > 0
                      ? Math.round((lang.count / filteredTickets.length) * 100)
                      : 0;
                  return (
                    <div key={lang.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{lang.label}</span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          <strong className="text-slate-900">{lang.count}</strong> ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-700 rounded-full transition-all"
                          style={{ width: `${Math.max(5, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="flex items-center gap-1 text-slate-500">
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Osoblje</span>
              </div>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {scopedStaff.length}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1 text-slate-500">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Aktivni odjeli</span>
              </div>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {scopedDepartments.filter((d) => d.is_active).length}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1 text-slate-500">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>RAG / Jelovnik</span>
              </div>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                {scopedRag.length} / {availableMenuCount}
                <UtensilsCrossed className="w-3 h-3 inline-block ml-1 text-slate-400" />
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
