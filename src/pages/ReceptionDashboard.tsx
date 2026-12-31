import { useMemo, useState } from 'react';
import { Eye, LogOut, RefreshCw, RotateCcw } from 'lucide-react';
import { TicketPriorityText, TicketStatusText } from '../components/TicketStatusText';
import { useApp } from '../context/AppContext';
import {
  displayDepartmentNameBs,
  displayGuestLanguageBs,
  formatDateTimeBs,
  translateErrorToBs,
} from '../lib/i18nBs';
import { formatTicketNumber } from '../lib/ticketFilters';

export function ReceptionDashboard() {
  const {
    hotels,
    departments,
    rooms,
    users,
    tickets,
    currentUser,
    isLoadingLive,
    isBackgroundSyncing,
    liveError,
    refreshLiveData,
    logout,
  } = useApp();

  const [selectedRoom, setSelectedRoom] = useState<string>('all');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('all');

  const scopedHotelId = currentUser?.hotel_id ?? null;

  const hotel = useMemo(
    () =>
      scopedHotelId !== null
        ? hotels.find((h) => h.id === scopedHotelId) ?? null
        : null,
    [hotels, scopedHotelId]
  );

  const hotelDepartments = useMemo(
    () =>
      scopedHotelId !== null
        ? departments.filter((d) => d.hotel_id === scopedHotelId)
        : [],
    [departments, scopedHotelId]
  );

  const hotelRooms = useMemo(
    () =>
      scopedHotelId !== null
        ? rooms.filter((r) => r.hotel_id === scopedHotelId)
        : [],
    [rooms, scopedHotelId]
  );

  // Scoped strictly to users.hotel_id (never filtered by assigned_worker_id)
  const hotelTickets = useMemo(
    () =>
      scopedHotelId !== null
        ? tickets.filter((t) => t.hotel_id === scopedHotelId)
        : [],
    [tickets, scopedHotelId]
  );

  const roomOptions = useMemo(() => {
    const roomSet = new Set<string>();
    hotelRooms.forEach((r) => {
      const clean = r.room_number.trim();
      if (clean) roomSet.add(clean);
    });
    hotelTickets.forEach((t) => {
      const clean = t.room_number.trim();
      if (clean) roomSet.add(clean);
    });
    return Array.from(roomSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [hotelRooms, hotelTickets]);

  const departmentOptions = useMemo(() => {
    const deptIdsOnTickets = new Set(
      hotelTickets
        .map((t) => t.department_id)
        .filter((id): id is number => id !== null)
    );
    return hotelDepartments
      .filter((d) => d.is_active || deptIdsOnTickets.has(d.id))
      .map((d) => ({
        id: String(d.id),
        label: `${displayDepartmentNameBs(d.name)}${d.is_active ? '' : ' (neaktivan)'}`,
      }));
  }, [hotelDepartments, hotelTickets]);

  const includeUnroutedOption = useMemo(
    () => hotelTickets.some((t) => t.department_id === null),
    [hotelTickets]
  );

  const filteredTickets = useMemo(() => {
    return hotelTickets.filter((t) => {
      if (selectedRoom !== 'all' && t.room_number.trim() !== selectedRoom) {
        return false;
      }
      if (selectedDepartmentId === 'unrouted') {
        if (t.department_id !== null) return false;
      } else if (selectedDepartmentId !== 'all') {
        if (String(t.department_id ?? '') !== selectedDepartmentId) return false;
      }
      return true;
    });
  }, [hotelTickets, selectedRoom, selectedDepartmentId]);

  const hasFilters = selectedRoom !== 'all' || selectedDepartmentId !== 'all';

  const resetFilters = () => {
    setSelectedRoom('all');
    setSelectedDepartmentId('all');
  };

  if (!currentUser) {
    return null;
  }

  if (scopedHotelId === null) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Pristup ograničen — hotel nije dodijeljen
          </h1>
          <p className="text-sm text-slate-600">
            Vaš nalog recepcije trenutno nije povezan ni s jednim hotelom. Kontaktirajte administratora hotela ili sistemsku podršku.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
            >
              Nazad na prijavu
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hotelName = hotel?.name ?? `Hotel #${scopedHotelId}`;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg font-semibold tracking-tight text-slate-900 shrink-0">
              iPrijava
            </span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
              {hotelName}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-md whitespace-nowrap shrink-0">
              <Eye className="w-3.5 h-3.5" />
              <span>View only</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshLiveData()}
              disabled={isLoadingLive || isBackgroundSyncing}
              title="Osvježi podatke"
              aria-label="Osvježi podatke"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoadingLive || isBackgroundSyncing ? 'animate-spin text-teal-800' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Odjavi se</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto p-4 sm:p-6 space-y-4">
        {liveError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center justify-between gap-4">
            <span>Greška pri sinhronizaciji sa bazom: {translateErrorToBs(liveError)}</span>
            <button
              type="button"
              onClick={() => void refreshLiveData()}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Pokušaj ponovo
            </button>
          </div>
        )}

        {/* Room & Department Filter Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <div>
              <label
                htmlFor="reception-room-filter"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Soba
              </label>
              <select
                id="reception-room-filter"
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                aria-label="Filtriraj po sobi"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                <option value="all">Sve sobe</option>
                {roomOptions.map((roomNum) => (
                  <option key={roomNum} value={roomNum}>
                    Soba {roomNum}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="reception-department-filter"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Odjel
              </label>
              <select
                id="reception-department-filter"
                value={selectedDepartmentId}
                onChange={(e) => setSelectedDepartmentId(e.target.value)}
                aria-label="Filtriraj po odjelu"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                <option value="all">Svi odjeli</option>
                {includeUnroutedOption && (
                  <option value="unrouted">Neusmjereno</option>
                )}
                {departmentOptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:hover:bg-white transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Poništi filtere</span>
            </button>
          </div>
        </div>

        {/* Read-Only Hotel Ticket List */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {hotelTickets.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Trenutno nema evidentiranih radnih naloga za ovaj hotel.
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-500">
                Nijedan radni nalog ne odgovara odabranim filterima.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Poništi filtere</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-3 px-4 whitespace-nowrap">Broj / Kod</th>
                    <th className="py-3 px-4">Soba</th>
                    <th className="py-3 px-4">Odjel</th>
                    <th className="py-3 px-4">Sažetak zahtjeva</th>
                    <th className="py-3 px-4">Prioritet</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Dodijeljeni radnik</th>
                    <th className="py-3 px-4 whitespace-nowrap">Kreirano</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTickets.map((t) => {
                    const dept = departments.find((d) => d.id === t.department_id);
                    const deptName = dept
                      ? displayDepartmentNameBs(dept.name)
                      : t.department_id
                      ? `Odjel #${t.department_id}`
                      : 'Neusmjereno';
                    const assignedWorker = t.assigned_worker_id
                      ? users.find((u) => u.id === t.assigned_worker_id) ?? null
                      : null;

                    return (
                      <tr key={t.id} className="hover:bg-slate-50 align-top">
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {formatTicketNumber(t.ticket_number)}
                          </div>
                          {t.ticket_code && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {t.ticket_code}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                          {t.room_number}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {deptName}
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="font-semibold text-slate-900">
                            {t.bosnian_croatian_summary}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            <span className="font-mono text-[11px]">
                              {displayGuestLanguageBs(t.guest_language)}:
                            </span>{' '}
                            {t.original_guest_message}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <TicketPriorityText priority={t.priority} locale="bs" />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <TicketStatusText status={t.status} locale="bs" />
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {assignedWorker ? assignedWorker.full_name : 'Nedodijeljeno'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTimeBs(t.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
