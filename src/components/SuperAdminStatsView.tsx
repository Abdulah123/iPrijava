import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  RotateCcw,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { AnalyticsSummary } from './AnalyticsSummary';
import type {
  Department,
  Hotel,
  Room,
  RoomServiceMenuItem,
  StaffUser,
  Ticket,
} from '../types/iprijava';

interface SuperAdminStatsViewProps {
  hotels: Hotel[];
  departments: Department[];
  users: StaffUser[];
  tickets: Ticket[];
  roomServiceMenu: RoomServiceMenuItem[];
  rooms: Room[];
  onNavigateHotelTickets: (hotelId: number) => void;
  onNavigateHotelMenu: (hotelId: number) => void;
  onNavigateHotelRooms?: (hotelId: number) => void;
}

export function SuperAdminStatsView({
  hotels,
  departments,
  users,
  tickets,
  roomServiceMenu,
  rooms,
  onNavigateHotelTickets,
  onNavigateHotelMenu,
  onNavigateHotelRooms,
}: SuperAdminStatsViewProps) {
  const [selectedHotelId, setSelectedHotelId] = useState<number | null>(null);

  const selectedHotel = useMemo(
    () => (selectedHotelId !== null ? hotels.find((h) => h.id === selectedHotelId) ?? null : null),
    [hotels, selectedHotelId]
  );

  // Platform-wide KPI counts
  const platformKpis = useMemo(() => {
    const openTickets = tickets.filter((t) => t.status === 'open').length;
    const inProgressTickets = tickets.filter((t) => t.status === 'in_progress').length;
    const closedTickets = tickets.filter((t) => t.status === 'closed').length;

    const nonSuperStaff = users.filter((u) => u.role !== 'superadmin');
    const adminCount = nonSuperStaff.filter((u) => u.role === 'admin').length;
    const supervisorCount = nonSuperStaff.filter((u) => u.role === 'supervisor').length;
    const workerCount = nonSuperStaff.filter((u) => u.role === 'worker').length;
    const receptionCount = nonSuperStaff.filter((u) => u.role === 'reception').length;

    const availableMenu = roomServiceMenu.filter((m) => m.is_available).length;
    const unavailableMenu = roomServiceMenu.length - availableMenu;

    const fullModeHotels = hotels.filter((h) => h.department_access_mode === 'full').length;
    const limitedModeHotels = hotels.length - fullModeHotels;

    return {
      totalHotels: hotels.length,
      fullModeHotels,
      limitedModeHotels,
      totalTickets: tickets.length,
      openTickets,
      inProgressTickets,
      closedTickets,
      activeStaffCount: nonSuperStaff.length,
      adminCount,
      supervisorCount,
      workerCount,
      receptionCount,
      totalMenuItems: roomServiceMenu.length,
      availableMenu,
      unavailableMenu,
    };
  }, [hotels, tickets, users, roomServiceMenu]);

  // Per-hotel ticket & room metrics
  const hotelRows = useMemo(() => {
    return hotels.map((hotel) => {
      const hTickets = tickets.filter((t) => t.hotel_id === hotel.id);
      const open = hTickets.filter((t) => t.status === 'open').length;
      const inProgress = hTickets.filter((t) => t.status === 'in_progress').length;
      const closed = hTickets.filter((t) => t.status === 'closed').length;
      const hRooms = rooms.filter((r) => r.hotel_id === hotel.id);
      const activeRooms = hRooms.filter((r) => r.is_active).length;
      return {
        hotel,
        total: hTickets.length,
        open,
        inProgress,
        closed,
        activeRooms,
        totalRooms: hRooms.length,
      };
    });
  }, [hotels, tickets, rooms]);

  const maxHotelTickets = useMemo(
    () => Math.max(1, ...hotelRows.map((r) => r.total)),
    [hotelRows]
  );

  const scopedTickets = useMemo(
    () =>
      selectedHotelId !== null
        ? tickets.filter((t) => t.hotel_id === selectedHotelId)
        : tickets,
    [tickets, selectedHotelId]
  );

  const scopedDepartments = useMemo(
    () =>
      selectedHotelId !== null
        ? departments.filter(
            (d) =>
              d.hotel_id === selectedHotelId &&
              (d.is_active || scopedTickets.some((t) => t.department_id === d.id))
          )
        : departments.filter(
            (d) => d.is_active || tickets.some((t) => t.department_id === d.id)
          ),
    [departments, selectedHotelId, scopedTickets, tickets]
  );

  const toggleHotelFilter = (hotelId: number) => {
    setSelectedHotelId((prev) => (prev === hotelId ? null : hotelId));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Platform Statistics
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          All-hotels overview across properties, tickets, staff accounts, and room service menus.
        </p>
      </div>

      {/* Top Platform-Wide KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total Hotels</span>
            <span className="p-2 bg-teal-50 text-teal-900 rounded-lg">
              <Building2 className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {platformKpis.totalHotels}
          </p>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
            {platformKpis.fullModeHotels} full · {platformKpis.limitedModeHotels} limited
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Total Tickets Across All Hotels
            </span>
            <span className="p-2 bg-amber-50 text-amber-700 rounded-lg">
              <ClipboardList className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {platformKpis.totalTickets}
          </p>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
            <span className="text-red-700 font-medium">{platformKpis.openTickets}</span> open
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium">{platformKpis.inProgressTickets}</span>{' '}
            in progress
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-emerald-700 font-medium">{platformKpis.closedTickets}</span>{' '}
            closed
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Active Staff Accounts</span>
            <span className="p-2 bg-slate-100 text-slate-700 rounded-lg">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {platformKpis.activeStaffCount}
          </p>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
            {platformKpis.adminCount} admin · {platformKpis.supervisorCount} sup ·{' '}
            {platformKpis.workerCount} worker · {platformKpis.receptionCount} rec
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Total Room Service Menu Items
            </span>
            <span className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
              <UtensilsCrossed className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {platformKpis.totalMenuItems}
          </p>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
            {platformKpis.availableMenu} available · {platformKpis.unavailableMenu} unavailable
          </p>
        </div>
      </div>

      {/* Selected Hotel Filter Banner */}
      {selectedHotel && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-teal-950">
            Filtered department breakdown by:{' '}
            <strong className="font-semibold">{selectedHotel.name}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateHotelTickets(selectedHotel.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-teal-950 bg-white border border-teal-200 hover:bg-teal-100/60 rounded-md"
            >
              <span>View Tickets</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateHotelMenu(selectedHotel.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-teal-950 bg-white border border-teal-200 hover:bg-teal-100/60 rounded-md"
            >
              <span>View Menu</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {onNavigateHotelRooms && (
              <button
                type="button"
                onClick={() => onNavigateHotelRooms(selectedHotel.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-teal-950 bg-white border border-teal-200 hover:bg-teal-100/60 rounded-md"
              >
                <span>View Rooms</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedHotelId(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>All Hotels</span>
            </button>
          </div>
        </div>
      )}

      {/* Simple Bar Chart Comparing Ticket Counts Across Hotels */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ticket Volume by Hotel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any hotel bar or row below to filter department metrics by that property.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs shrink-0">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
              <span>Open</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
              <span>In Progress</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              <span>Closed</span>
            </span>
          </div>
        </div>

        {hotelRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
            No hotels onboarded yet.
          </div>
        ) : (
          <div className="space-y-3">
            {hotelRows.map(({ hotel, total, open, inProgress, closed }) => {
              const isSelected = selectedHotelId === hotel.id;
              const openPct = (open / maxHotelTickets) * 100;
              const inProgPct = (inProgress / maxHotelTickets) * 100;
              const closedPct = (closed / maxHotelTickets) * 100;

              return (
                <button
                  key={hotel.id}
                  type="button"
                  onClick={() => toggleHotelFilter(hotel.id)}
                  className={`w-full text-left p-2.5 -mx-2.5 rounded-lg transition-colors ${
                    isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center justify-between text-xs gap-4 mb-1.5">
                    <span className="font-medium text-slate-900 truncate">{hotel.name}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      <span className="text-red-700">{open} open</span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="text-amber-700">{inProgress} in progress</span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span className="text-emerald-700">{closed} closed</span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">/</span>
                      <strong className="text-slate-900">{total}</strong>
                    </span>
                  </span>
                  <span className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                    {open > 0 && (
                      <span
                        className="block h-full bg-red-600 transition-all"
                        style={{ width: `${Math.max(2, openPct)}%` }}
                      />
                    )}
                    {inProgress > 0 && (
                      <span
                        className="block h-full bg-amber-600 transition-all"
                        style={{ width: `${Math.max(2, inProgPct)}%` }}
                      />
                    )}
                    {closed > 0 && (
                      <span
                        className="block h-full bg-emerald-600 transition-all"
                        style={{ width: `${Math.max(2, closedPct)}%` }}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Summary Table by Hotel (Click-to-Filter) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Hotel Summary Table
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click a hotel row to filter statistics or inspect its tickets and room service menu.
            </p>
          </div>
          {selectedHotelId !== null && (
            <button
              type="button"
              onClick={() => setSelectedHotelId(null)}
              className="text-xs font-medium text-teal-900 hover:underline whitespace-nowrap shrink-0"
            >
              Show All Hotels
            </button>
          )}
        </div>
        {hotelRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No hotels found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-3 px-4">Hotel Name</th>
                  <th className="py-3 px-4">Department Mode</th>
                  <th className="py-3 px-4">Room Plan</th>
                  <th className="py-3 px-4 text-right">Total Tickets</th>
                  <th className="py-3 px-4 text-right">Open Tickets</th>
                  <th className="py-3 px-4 text-right">In Progress</th>
                  <th className="py-3 px-4 text-right">Closed Tickets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hotelRows.map(({ hotel, total, open, inProgress, closed, activeRooms }) => {
                  const isSelected = selectedHotelId === hotel.id;
                  const roomLimitReached =
                    hotel.room_access_mode === 'limited' &&
                    activeRooms >= hotel.max_rooms_limit;
                  return (
                    <tr
                      key={hotel.id}
                      onClick={() => toggleHotelFilter(hotel.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/70 hover:bg-teal-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{hotel.name}</div>
                        {hotel.address && (
                          <div className="text-slate-500 mt-0.5">{hotel.address}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {hotel.department_access_mode === 'full'
                          ? 'Full Access'
                          : `Limited (max ${hotel.max_departments_limit} + Recepcija)`}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        {hotel.room_access_mode === 'full' ? (
                          <span className="text-slate-700">
                            Full Access
                            <span className="text-slate-400 ml-1.5">· {activeRooms} active</span>
                          </span>
                        ) : (
                          <span
                            className={
                              roomLimitReached ? 'text-amber-700 font-semibold' : 'text-slate-700'
                            }
                          >
                            {activeRooms} / {hotel.max_rooms_limit} active rooms
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {total}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums">
                        {open}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-700 tabular-nums">
                        {inProgress}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums">
                        {closed}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Department Breakdown (All Hotels or Selected Hotel) */}
      <AnalyticsSummary
        stats={[]}
        tickets={scopedTickets}
        departments={scopedDepartments}
        title={
          selectedHotel
            ? `${selectedHotel.name} — Department Breakdown`
            : 'Global Department Breakdown'
        }
      />
    </div>
  );
}
