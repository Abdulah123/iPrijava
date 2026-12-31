import React, { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Search, UtensilsCrossed, XCircle } from 'lucide-react';
import type { Hotel, RoomServiceMenuItem } from '../types/iprijava';

interface SuperAdminMenuViewProps {
  hotels: Hotel[];
  roomServiceMenu: RoomServiceMenuItem[];
  hotelFilter: string;
  onHotelFilterChange: (hotelId: string) => void;
}

export function SuperAdminMenuView({
  hotels,
  roomServiceMenu,
  hotelFilter,
  onHotelFilterChange,
}: SuperAdminMenuViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>(
    'all'
  );

  const hotelNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const h of hotels) {
      map.set(h.id, h.name);
    }
    return map;
  }, [hotels]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roomServiceMenu.filter((item) => {
      if (hotelFilter !== 'all' && item.hotel_id !== Number(hotelFilter)) {
        return false;
      }
      if (availabilityFilter === 'available' && !item.is_available) {
        return false;
      }
      if (availabilityFilter === 'unavailable' && item.is_available) {
        return false;
      }
      if (q) {
        const hotelName = (hotelNameMap.get(item.hotel_id) ?? '').toLowerCase();
        const matches =
          item.item_name.toLowerCase().includes(q) ||
          (item.description ?? '').toLowerCase().includes(q) ||
          (item.category ?? '').toLowerCase().includes(q) ||
          hotelName.includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [roomServiceMenu, hotelFilter, availabilityFilter, searchQuery, hotelNameMap]);

  const availableCount = useMemo(
    () => filteredItems.filter((i) => i.is_available).length,
    [filteredItems]
  );

  const hasActiveFilters =
    hotelFilter !== 'all' || availabilityFilter !== 'all' || searchQuery.trim() !== '';

  const handleResetFilters = () => {
    onHotelFilterChange('all');
    setAvailabilityFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Room Service Menu Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect room service items, BAM pricing, and availability across all onboarded hotels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items or descriptions..."
              aria-label="Search menu items"
              className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg min-w-[210px] focus:outline-none focus:ring-2 focus:ring-teal-900/15"
            />
          </div>

          <select
            value={hotelFilter}
            onChange={(e) => onHotelFilterChange(e.target.value)}
            aria-label="Filter menu by hotel"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Hotels</option>
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>

          <select
            value={availabilityFilter}
            onChange={(e) =>
              setAvailabilityFilter(e.target.value as 'all' | 'available' | 'unavailable')
            }
            aria-label="Filter menu by availability"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Availability</option>
            <option value="available">Available</option>
            <option value="unavailable">Unavailable</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <div className="inline-flex items-center gap-2">
          <UtensilsCrossed className="w-3.5 h-3.5 text-slate-400" />
          <span>
            Showing <strong className="font-mono text-slate-900 tabular-nums">{filteredItems.length}</strong>{' '}
            of <strong className="font-mono text-slate-900 tabular-nums">{roomServiceMenu.length}</strong>{' '}
            menu items
          </span>
        </div>
        <span className="font-mono tabular-nums">
          {availableCount} available · {filteredItems.length - availableCount} unavailable
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <p className="text-sm font-medium text-slate-700">
              {roomServiceMenu.length === 0
                ? 'No room service menu items have been added across hotels yet.'
                : 'No menu items match your current filters.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-950 bg-teal-50 hover:bg-teal-100 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-3 px-4">Hotel</th>
                  <th className="py-3 px-4">Item Name</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Price (BAM)</th>
                  <th className="py-3 px-4">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const hotelLabel =
                    hotelNameMap.get(item.hotel_id) ?? `Hotel #${item.hotel_id}`;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {hotelLabel}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{item.item_name}</div>
                        {item.category && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.category}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-md">
                        {item.description || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {Number(item.price_bam).toFixed(2)} BAM
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {item.is_available ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Available</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Unavailable</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
