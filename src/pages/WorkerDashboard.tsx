import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Clock, History, MessageSquareText } from 'lucide-react';
import { AuditHistoryView } from '../components/AuditHistoryView';
import { PortalShell, type NavItem } from '../components/PortalShell';
import { TicketDetailNotesModal } from '../components/TicketDetailNotesModal';
import { TicketPriorityText, TicketStatusText } from '../components/TicketStatusText';
import { useApp } from '../context/AppContext';
import { displayDepartmentNameBs, displayGuestLanguageBs } from '../lib/i18nBs';
import { formatTicketNumber } from '../lib/ticketFilters';
import type { TicketStatus } from '../types/iprijava';

type WorkerTabId = 'tasks' | 'audit';

export function WorkerDashboard() {
  const {
    hotels,
    departments,
    users,
    tickets,
    ticketNotes,
    auditLogs,
    currentUser,
    updateTicketStatus,
    fetchTicketNotes,
    addTicketNote,
  } = useApp();

  const activeUserHotelId = currentUser?.hotel_id ?? null;
  const activeUserId = currentUser?.id ?? '';

  const hotel = useMemo(
    () => hotels.find((h) => h.id === activeUserHotelId),
    [hotels, activeUserHotelId]
  );

  // Strictly assigned to this worker
  const assignedTickets = useMemo(
    () => tickets.filter((t) => t.assigned_worker_id === activeUserId),
    [tickets, activeUserId]
  );

  const activeAssignedDeptIdSet = useMemo(
    () =>
      new Set(
        (currentUser?.assigned_departments ?? []).filter((deptId) =>
          departments.some(
            (d) =>
              d.id === deptId &&
              d.hotel_id === activeUserHotelId &&
              d.is_active
          )
        )
      ),
    [currentUser?.assigned_departments, departments, activeUserHotelId]
  );

  const assignedTicketIdSet = useMemo(
    () => new Set(assignedTickets.map((t) => String(t.id))),
    [assignedTickets]
  );

  // Strictly ticket-related audit logs within worker's hotel + (assigned department OR assigned ticket), excluding superadmin
  const workerAuditLogs = useMemo(
    () =>
      auditLogs.filter((l) => {
        const entity = String(l.entity_type ?? '').toLowerCase();
        if (entity !== 'ticket' && entity !== 'tickets') return false;
        if (activeUserHotelId === null || l.hotel_id !== activeUserHotelId) return false;
        if (l.actor_role === 'superadmin') return false;
        const matchesAssignedTicket = assignedTicketIdSet.has(String(l.entity_id));
        const matchesDepartment =
          l.department_id !== null && activeAssignedDeptIdSet.has(l.department_id);
        return matchesAssignedTicket || matchesDepartment;
      }),
    [auditLogs, activeUserHotelId, assignedTicketIdSet, activeAssignedDeptIdSet]
  );

  const openedAssignedCount = useMemo(
    () => assignedTickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    [assignedTickets]
  );

  const closedAssignedCount = useMemo(
    () => assignedTickets.filter((t) => t.status === 'closed').length,
    [assignedTickets]
  );

  const [activeTab, setActiveTab] = useState<WorkerTabId>('tasks');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);
  const [detailTicketId, setDetailTicketId] = useState<string | null>(null);

  const handleStatusChange = async (ticketId: string, nextStatus: TicketStatus) => {
    if (busyTicketId === ticketId) return;
    setBusyTicketId(ticketId);
    try {
      await updateTicketStatus(ticketId, nextStatus);
    } finally {
      setBusyTicketId((prev) => (prev === ticketId ? null : prev));
    }
  };

  const visibleTickets = useMemo(() => {
    if (statusFilter === 'all') return assignedTickets;
    return assignedTickets.filter((t) => t.status === statusFilter);
  }, [assignedTickets, statusFilter]);

  const noteCountByTicketId = useMemo(() => {
    const counts = new Map<string, number>();
    ticketNotes.forEach((n) => {
      counts.set(n.ticket_id, (counts.get(n.ticket_id) ?? 0) + 1);
    });
    return counts;
  }, [ticketNotes]);

  const detailTicket = useMemo(
    () => (detailTicketId ? assignedTickets.find((t) => t.id === detailTicketId) ?? null : null),
    [assignedTickets, detailTicketId]
  );

  const detailTicketNotes = useMemo(
    () => (detailTicketId ? ticketNotes.filter((n) => n.ticket_id === detailTicketId) : []),
    [ticketNotes, detailTicketId]
  );

  const navItems: NavItem[] = [
    { id: 'tasks', label: 'Moji dodijeljeni zadaci', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'audit', label: 'Historija revizije naloga', icon: <History className="w-4 h-4" /> },
  ];

  if (!currentUser) {
    return null;
  }
  const activeUser = currentUser;

  const deptNames = activeUser.assigned_departments
    .map((id) => departments.find((d) => d.id === id && d.hotel_id === activeUser.hotel_id && d.is_active))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .map((d) => displayDepartmentNameBs(d.name))
    .join(' · ');

  return (
    <PortalShell
      portalTitle="Radnik"
      roleLabel={deptNames || 'Član osoblja'}
      activeTab={activeTab}
      onSelectTab={(id) => setActiveTab(id as WorkerTabId)}
      navItems={navItems}
      activeUser={activeUser}
      breadcrumbContext={hotel?.name ?? `Hotel #${activeUser.hotel_id ?? '1'}`}
      locale="bs"
    >
      {activeTab === 'tasks' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900">
                Moji dodijeljeni zadaci
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Izvršavajte radne naloge koji su vam dodijeljeni i ažurirajte status zadatka na „U toku“ ili „Završeno“.
              </p>
            </div>
          </div>

          {/* Personal Worker Statistics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Otvoreni / dodijeljeni nalozi</p>
              <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
                {openedAssignedCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Ukupno vam dodijeljeno: {assignedTickets.length}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Završeni nalozi</p>
              <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
                {closedAssignedCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">Riješeni dodijeljeni radni nalozi</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Vaš učinak</p>
              <p className="font-display text-3xl font-semibold text-teal-950 tabular-nums mt-2">
                {closedAssignedCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Naloge završio/la: {activeUser.full_name}
              </p>
            </div>
          </div>

          {/* Status Filter Bar */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Svi dodijeljeni' },
                  { id: 'open', label: 'Otvoreno' },
                  { id: 'in_progress', label: 'U toku' },
                  { id: 'closed', label: 'Završeno' },
                ] as const
              ).map((status) => (
                <button
                  key={status.id}
                  type="button"
                  onClick={() => setStatusFilter(status.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === status.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status.label}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
              Ukupno: {visibleTickets.length}
            </span>
          </div>

          {/* Task List (Strict Worker Restrictions: NO create, NO edit, NO delete, NO assign) */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {visibleTickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Nema radnih naloga koji su vam dodijeljeni u odabranom filteru.
              </div>
            ) : (
              visibleTickets.map((ticket) => {
                const rawDeptName = departments.find((d) => d.id === ticket.department_id)?.name;
                const deptName = rawDeptName
                  ? displayDepartmentNameBs(rawDeptName)
                  : ticket.department_id
                  ? `Odjel #${ticket.department_id}`
                  : 'Opće';
                return (
                  <div
                    key={ticket.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          Broj naloga {formatTicketNumber(ticket.ticket_number)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          Soba {ticket.room_number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{deptName}</span>
                        <span aria-hidden="true">·</span>
                        <TicketPriorityText priority={ticket.priority} locale="bs" />
                        <span aria-hidden="true">·</span>
                        <TicketStatusText status={ticket.status} locale="bs" />
                      </div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        {ticket.bosnian_croatian_summary}
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        <span className="font-mono">{displayGuestLanguageBs(ticket.guest_language)}:</span>{' '}
                        {ticket.original_guest_message}
                      </p>
                      {(noteCountByTicketId.get(ticket.id) ?? 0) > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setDetailTicketId(ticket.id)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded whitespace-nowrap"
                          >
                            <MessageSquareText className="w-3 h-3" />
                            <span>Napomene ({noteCountByTicketId.get(ticket.id)})</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDetailTicketId(ticket.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
                      >
                        <MessageSquareText className="w-3.5 h-3.5" />
                        <span>Napomene</span>
                      </button>

                      {ticket.status !== 'in_progress' && ticket.status !== 'closed' && (
                        <button
                          type="button"
                          disabled={busyTicketId === ticket.id}
                          onClick={() => void handleStatusChange(ticket.id, 'in_progress')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg whitespace-nowrap disabled:opacity-50"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{busyTicketId === ticket.id ? 'Ažuriranje...' : 'Započni (U toku)'}</span>
                        </button>
                      )}

                      {ticket.status !== 'closed' ? (
                        <button
                          type="button"
                          disabled={busyTicketId === ticket.id}
                          onClick={() => void handleStatusChange(ticket.id, 'closed')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{busyTicketId === ticket.id ? 'Ažuriranje...' : 'Označi kao završeno'}</span>
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700 px-3 py-2">
                          Završeno
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <AuditHistoryView
          logs={workerAuditLogs}
          title="Historija revizije naloga"
          subtitle={`Pregled promjena radnih naloga za ${deptNames || 'vaše dodijeljene zadatke'}.`}
          showHotelColumn={false}
          locale="bs"
          allowJsonInspect={false}
          ticketOnly
        />
      )}

      <TicketDetailNotesModal
        open={detailTicket !== null}
        ticket={detailTicket}
        notes={detailTicketNotes}
        users={users.length > 0 ? users : [activeUser]}
        departmentLabel={
          detailTicket
            ? (() => {
                const d = departments.find((dept) => dept.id === detailTicket.department_id);
                if (d) return displayDepartmentNameBs(d.name);
                return detailTicket.department_id ? `Odjel #${detailTicket.department_id}` : 'Opće';
              })()
            : ''
        }
        hotelLabel={hotel?.name ?? null}
        locale="bs"
        canAddNote={Boolean(detailTicket && detailTicket.assigned_worker_id === activeUserId)}
        onClose={() => setDetailTicketId(null)}
        onFetchNotes={fetchTicketNotes}
        onAddNote={(ticket, noteText) => addTicketNote({ ticket, noteText })}
      />
    </PortalShell>
  );
}
