import { RotateCcw, Search, X } from 'lucide-react';
import { hasActiveTicketFilters, type TicketFilterValues } from '../lib/ticketFilters';
import type { Hotel } from '../types/iprijava';

interface SelectOption {
  id: string;
  label: string;
}

interface TicketFilterBarProps {
  filters: TicketFilterValues;
  onChange: (next: TicketFilterValues) => void;
  onReset: () => void;
  totalCount: number;
  filteredCount: number;
  locale?: 'en' | 'bs';
  hotels?: Hotel[];
  departmentOptions: SelectOption[];
  includeUnroutedOption?: boolean;
  roomOptions: string[];
  workerOptions: SelectOption[];
}

export function TicketFilterBar({
  filters,
  onChange,
  onReset,
  totalCount,
  filteredCount,
  locale = 'bs',
  hotels,
  departmentOptions,
  includeUnroutedOption = false,
  roomOptions,
  workerOptions,
}: TicketFilterBarProps) {
  const isBs = locale === 'bs';
  const showHotelFilter = Array.isArray(hotels);
  const filtersActive = hasActiveTicketFilters(filters, showHotelFilter);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder={
              isBs
                ? 'Pretraga po broju naloga (npr. 100001), sobi ili poruci...'
                : 'Search by ticket number (e.g. 100001), room, or message...'
            }
            aria-label={isBs ? 'Pretraga radnih naloga' : 'Search tickets'}
            className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400"
          />
          {filters.search !== '' && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, search: '' })}
              aria-label={isBs ? 'Očisti pretragu' : 'Clear search'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            {isBs
              ? `Prikazano ${filteredCount} od ${totalCount} naloga`
              : `Showing ${filteredCount} of ${totalCount} tickets`}
          </span>
          <button
            type="button"
            onClick={onReset}
            disabled={!filtersActive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:hover:bg-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isBs ? 'Poništi filtere' : 'Clear Filters'}</span>
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
          showHotelFilter ? 'xl:grid-cols-6' : 'xl:grid-cols-5'
        } gap-2.5`}
      >
        {showHotelFilter && (
          <select
            value={filters.hotelId ?? 'all'}
            onChange={(e) =>
              onChange({
                ...filters,
                hotelId: e.target.value,
                departmentId: 'all',
                room: 'all',
                workerId: 'all',
              })
            }
            aria-label={isBs ? 'Filtriraj po hotelu' : 'Filter by hotel'}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="all">{isBs ? 'Svi hoteli' : 'All Hotels'}</option>
            {hotels!.map((h) => (
              <option key={h.id} value={String(h.id)}>
                {h.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={filters.room}
          onChange={(e) => onChange({ ...filters, room: e.target.value })}
          aria-label={isBs ? 'Filtriraj po sobi' : 'Filter by room'}
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
        >
          <option value="all">{isBs ? 'Sve sobe' : 'All Rooms'}</option>
          {roomOptions.map((roomNum) => (
            <option key={roomNum} value={roomNum}>
              {isBs ? `Soba ${roomNum}` : `Room ${roomNum}`}
            </option>
          ))}
        </select>

        <select
          value={filters.departmentId}
          onChange={(e) => onChange({ ...filters, departmentId: e.target.value })}
          aria-label={isBs ? 'Filtriraj po odjelu' : 'Filter by department'}
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
        >
          <option value="all">{isBs ? 'Svi odjeli' : 'All Departments'}</option>
          {includeUnroutedOption && (
            <option value="unrouted">{isBs ? 'Neusmjereno' : 'Unrouted'}</option>
          )}
          {departmentOptions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={(e) => onChange({ ...filters, status: e.target.value })}
          aria-label={isBs ? 'Filtriraj po statusu' : 'Filter by status'}
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
        >
          <option value="all">{isBs ? 'Svi statusi' : 'All Statuses'}</option>
          <option value="open">{isBs ? 'Otvoreno' : 'Open'}</option>
          <option value="in_progress">{isBs ? 'U toku' : 'In Progress'}</option>
          <option value="closed">{isBs ? 'Završeno' : 'Closed'}</option>
        </select>

        <select
          value={filters.priority}
          onChange={(e) => onChange({ ...filters, priority: e.target.value })}
          aria-label={isBs ? 'Filtriraj po prioritetu' : 'Filter by priority'}
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
        >
          <option value="all">{isBs ? 'Svi prioriteti' : 'All Priorities'}</option>
          <option value="high">{isBs ? 'Visok' : 'High'}</option>
          <option value="medium">{isBs ? 'Srednji' : 'Medium'}</option>
          <option value="low">{isBs ? 'Nizak' : 'Low'}</option>
        </select>

        <select
          value={filters.workerId}
          onChange={(e) => onChange({ ...filters, workerId: e.target.value })}
          aria-label={isBs ? 'Filtriraj po radniku' : 'Filter by assigned worker'}
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
        >
          <option value="all">{isBs ? 'Svi radnici' : 'All Workers'}</option>
          <option value="unassigned">{isBs ? 'Nedodijeljeno' : 'Unassigned'}</option>
          {workerOptions.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
