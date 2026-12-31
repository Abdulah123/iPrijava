import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { Room } from '../types/iprijava';

interface RoomSelectorProps {
  rooms: Room[];
  value: string;
  onChange: (roomNumber: string) => void;
  locale?: 'bs' | 'en';
  disabled?: boolean;
  historicalFallbackRoom?: string | null;
}

export function RoomSelector({
  rooms,
  value,
  onChange,
  locale = 'bs',
  disabled = false,
  historicalFallbackRoom = null,
}: RoomSelectorProps) {
  const isBs = locale === 'bs';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const sortedRooms = useMemo(() => {
    const active = rooms
      .filter((r) => r.is_active)
      .sort((a, b) =>
        a.room_number.localeCompare(b.room_number, undefined, { numeric: true, sensitivity: 'base' })
      );
    const inactive = rooms
      .filter((r) => !r.is_active)
      .sort((a, b) =>
        a.room_number.localeCompare(b.room_number, undefined, { numeric: true, sensitivity: 'base' })
      );
    return [...active, ...inactive];
  }, [rooms]);

  const selectedRoom = useMemo(() => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return null;
    return sortedRooms.find((r) => r.room_number.trim().toLowerCase() === trimmed) ?? null;
  }, [sortedRooms, value]);

  const isHistoricalUnlisted = Boolean(
    historicalFallbackRoom &&
      value.trim() &&
      value.trim().toLowerCase() === historicalFallbackRoom.trim().toLowerCase() &&
      !selectedRoom
  );

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedRooms;
    return sortedRooms.filter(
      (r) =>
        r.room_number.toLowerCase().includes(q) ||
        (r.floor ?? '').toLowerCase().includes(q)
    );
  }, [sortedRooms, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
    }
  }, [open]);

  const activeCount = useMemo(() => rooms.filter((r) => r.is_active).length, [rooms]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled || (rooms.length === 0 && !isHistoricalUnlisted)}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full px-3 py-2 border rounded-lg bg-white text-left flex items-center justify-between gap-2 transition-colors ${
          disabled || (rooms.length === 0 && !isHistoricalUnlisted)
            ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
            : open
            ? 'border-teal-800 ring-2 ring-teal-900/15 text-slate-900'
            : 'border-slate-200 hover:border-slate-300 text-slate-900'
        }`}
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          {selectedRoom ? (
            <>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {selectedRoom.room_number}
              </span>
              {selectedRoom.floor && (
                <span className="text-slate-500 truncate">
                  · {isBs ? `Sprat ${selectedRoom.floor}` : `Floor ${selectedRoom.floor}`}
                </span>
              )}
              {!selectedRoom.is_active && (
                <span className="text-[11px] font-medium text-amber-700">
                  ({isBs ? 'neaktivna' : 'inactive'})
                </span>
              )}
            </>
          ) : isHistoricalUnlisted ? (
            <>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {value}
              </span>
              <span className="text-[11px] text-slate-500">
                ({isBs ? 'nije na listi soba' : 'not in rooms list'})
              </span>
            </>
          ) : (
            <span className="text-slate-400">
              {rooms.length === 0
                ? isBs
                  ? 'Nema konfigurisanih soba'
                  : 'No rooms configured'
                : isBs
                ? 'Odaberite sobu...'
                : 'Select a room...'}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-40 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isBs ? 'Pretraži broj sobe ili sprat...' : 'Search room number or floor...'
                }
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-800"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 px-0.5 tabular-nums">
              <span>
                {isBs
                  ? `Aktivne sobe: ${activeCount} / ${rooms.length}`
                  : `Active rooms: ${activeCount} / ${rooms.length}`}
              </span>
              {query.trim() && (
                <span>
                  {isBs
                    ? `Prikazano: ${filteredRooms.length}`
                    : `Showing: ${filteredRooms.length}`}
                </span>
              )}
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
            {filteredRooms.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                {isBs
                  ? 'Nijedna soba ne odgovara pretrazi.'
                  : 'No rooms match your search.'}
              </div>
            ) : (
              filteredRooms.map((room) => {
                const isSelected =
                  value.trim().toLowerCase() === room.room_number.trim().toLowerCase();
                return (
                  <button
                    key={room.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(room.room_number);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                      isSelected
                        ? 'bg-teal-50 text-teal-950 font-medium'
                        : room.is_active
                        ? 'hover:bg-slate-50 text-slate-800'
                        : 'bg-slate-50/60 hover:bg-slate-100/80 text-slate-500'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold tabular-nums">
                        {room.room_number}
                      </span>
                      {room.floor && (
                        <span className="text-[11px] text-slate-500 truncate">
                          {isBs ? `Sprat ${room.floor}` : `Floor ${room.floor}`}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {!room.is_active && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          {isBs ? 'Neaktivna' : 'Inactive'}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-teal-800" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
