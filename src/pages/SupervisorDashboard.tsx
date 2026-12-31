import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Edit3,
  History,
  MessageSquareText,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserX,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  AccountActionConfirmModal,
  AccountStatusText,
  type AccountActionType,
} from '../components/AccountStatusComponents';
import { AnalyticsSummary } from '../components/AnalyticsSummary';
import { AuditHistoryView } from '../components/AuditHistoryView';
import { GuestLanguageSelector } from '../components/GuestLanguageSelector';
import { validatePasswordPair } from '../components/PasswordConfirmFields';
import { PortalShell, type NavItem } from '../components/PortalShell';
import { RoomSelector } from '../components/RoomSelector';
import { TemporaryPasswordFields } from '../components/TemporaryPasswordFields';
import { TicketDetailNotesModal } from '../components/TicketDetailNotesModal';
import { TicketFilterBar } from '../components/TicketFilterBar';
import { TicketPriorityText, TicketStatusText } from '../components/TicketStatusText';
import { useApp } from '../context/AppContext';
import {
  displayDepartmentNameBs,
  displayGuestLanguageBs,
  formatDateBs,
  resolveGuestLanguageOption,
  translateErrorToBs,
} from '../lib/i18nBs';
import { matchesStaffSearch, normalizePhoneNumber } from '../lib/staffSearch';
import {
  DEFAULT_TICKET_FILTERS,
  filterTicketsList,
  formatTicketNumber,
  type TicketFilterValues,
} from '../lib/ticketFilters';
import type {
  RoomServiceMenuItem,
  StaffUser,
  Ticket,
  TicketPriority,
  TicketStatus,
} from '../types/iprijava';

type TabId = 'analytics' | 'workers' | 'tickets' | 'room-service' | 'audit';

export function SupervisorDashboard() {
  const {
    hotels,
    departments,
    users,
    tickets,
    ticketNotes,
    roomServiceMenu,
    rooms,
    auditLogs,
    currentUser,
    createUser,
    updateUser,
    deactivateUser,
    reactivateUser,
    deleteUser,
    createTicket,
    updateTicket,
    deleteTicket,
    assignTicket,
    fetchTicketNotes,
    addTicketNote,
    createMenuItem,
    updateMenuItem,
    deleteMenuItem,
  } = useApp();

  const hotelId = currentUser?.hotel_id ?? 0;
  const activeAssignedDeptIds = currentUser?.assigned_departments ?? [];
  const hotel = useMemo(() => hotels.find((h) => h.id === hotelId), [hotels, hotelId]);

  const hotelRooms = useMemo(
    () => rooms.filter((r) => r.hotel_id === hotelId),
    [rooms, hotelId]
  );

  const allAssignedDepartments = useMemo(
    () =>
      departments.filter(
        (d) =>
          (hotelId === 0 || d.hotel_id === hotelId) &&
          activeAssignedDeptIds.includes(d.id)
      ),
    [departments, hotelId, activeAssignedDeptIds]
  );

  const activeAssignedDepartments = useMemo(
    () => allAssignedDepartments.filter((d) => d.is_active),
    [allAssignedDepartments]
  );

  const activeAssignedDeptIdSet = useMemo(
    () => new Set(activeAssignedDepartments.map((d) => d.id)),
    [activeAssignedDepartments]
  );

  // Conditional Room Service check by active department name
  const hasRoomServiceAccess = useMemo(
    () =>
      activeAssignedDepartments.some((d) =>
        d.name.toLowerCase().includes('room service')
      ),
    [activeAssignedDepartments]
  );

  const deptTickets = useMemo(
    () =>
      tickets.filter(
        (t) =>
          t.hotel_id === hotelId &&
          t.department_id !== null &&
          activeAssignedDeptIdSet.has(t.department_id)
      ),
    [tickets, hotelId, activeAssignedDeptIdSet]
  );

  const deptWorkers = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === 'worker' &&
          u.account_status !== 'deleted' &&
          u.hotel_id === hotelId &&
          u.assigned_departments.some((id) => activeAssignedDeptIdSet.has(id))
      ),
    [users, hotelId, activeAssignedDeptIdSet]
  );

  const activeDeptWorkers = useMemo(
    () => deptWorkers.filter((w) => w.account_status === 'active'),
    [deptWorkers]
  );

  const deptAuditLogs = useMemo(
    () =>
      auditLogs.filter((l) => {
        const entity = String(l.entity_type ?? '').toLowerCase();
        return (
          (entity === 'ticket' || entity === 'tickets') &&
          l.hotel_id === hotelId &&
          l.actor_role !== 'superadmin' &&
          l.department_id !== null &&
          activeAssignedDeptIdSet.has(l.department_id)
        );
      }),
    [auditLogs, hotelId, activeAssignedDeptIdSet]
  );

  const hotelMenuItems = useMemo(
    () => roomServiceMenu.filter((m) => m.hotel_id === hotelId),
    [roomServiceMenu, hotelId]
  );

  const [activeTab, setActiveTab] = useState<TabId>('analytics');

  const safeActiveTab: TabId =
    activeTab === 'room-service' && !hasRoomServiceAccess ? 'analytics' : activeTab;

  // Worker modal
  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<StaffUser | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [workerSuccessNotice, setWorkerSuccessNotice] = useState<string | null>(null);
  const [workerPasswordSubmitted, setWorkerPasswordSubmitted] = useState(false);
  const [savingWorker, setSavingWorker] = useState(false);
  const [accountActionTarget, setAccountActionTarget] = useState<{
    user: StaffUser;
    action: AccountActionType;
  } | null>(null);
  const [accountActionBusy, setAccountActionBusy] = useState(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [workerSearch, setWorkerSearch] = useState('');
  const filteredDeptWorkers = useMemo(
    () => deptWorkers.filter((w) => matchesStaffSearch(w, workerSearch)),
    [deptWorkers, workerSearch]
  );

  const [workerForm, setWorkerForm] = useState({
    full_name: '',
    email: '',
    phone_number: '',
    password: '',
    confirmPassword: '',
    assigned_departments: activeAssignedDepartments.map((d) => d.id),
  });

  // Ticket modal
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);
  const [savingTicket, setSavingTicket] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    department_id: String(activeAssignedDepartments[0]?.id ?? ''),
    room_number: '',
    guest_language: 'Bosanski',
    original_guest_message: '',
    bosnian_croatian_summary: '',
    priority: 'medium' as TicketPriority,
    status: 'open' as TicketStatus,
    assigned_worker_id: '',
  });

  const inactiveEditingTicketDept = useMemo(() => {
    if (!editingTicket || editingTicket.department_id === null) return null;
    if (activeAssignedDeptIdSet.has(editingTicket.department_id)) return null;
    return departments.find((d) => d.id === editingTicket.department_id) ?? null;
  }, [editingTicket, activeAssignedDeptIdSet, departments]);

  const ticketModalWorkers = useMemo(() => {
    const deptId = ticketForm.department_id ? Number(ticketForm.department_id) : null;
    if (deptId === null) return [];
    return activeDeptWorkers.filter((w) => w.assigned_departments.includes(deptId));
  }, [activeDeptWorkers, ticketForm.department_id]);

  const [ticketFilters, setTicketFilters] = useState<TicketFilterValues>(DEFAULT_TICKET_FILTERS);
  const [detailTicketId, setDetailTicketId] = useState<string | null>(null);

  const noteCountByTicketId = useMemo(() => {
    const counts = new Map<string, number>();
    ticketNotes.forEach((n) => {
      if (n.hotel_id === hotelId) {
        counts.set(n.ticket_id, (counts.get(n.ticket_id) ?? 0) + 1);
      }
    });
    return counts;
  }, [ticketNotes, hotelId]);

  const detailTicket = useMemo(
    () => (detailTicketId ? deptTickets.find((t) => t.id === detailTicketId) ?? null : null),
    [deptTickets, detailTicketId]
  );

  const detailTicketNotes = useMemo(
    () => (detailTicketId ? ticketNotes.filter((n) => n.ticket_id === detailTicketId) : []),
    [ticketNotes, detailTicketId]
  );

  const ticketFilterDepartments = useMemo(() => {
    const deptIdsOnTickets = new Set(
      deptTickets.map((t) => t.department_id).filter((id): id is number => id !== null)
    );
    return allAssignedDepartments
      .filter((d) => d.is_active || deptIdsOnTickets.has(d.id))
      .map((d) => ({
        id: String(d.id),
        label: `${displayDepartmentNameBs(d.name)}${d.is_active ? '' : ' (neaktivan)'}`,
      }));
  }, [allAssignedDepartments, deptTickets]);

  const ticketFilterRooms = useMemo(() => {
    const roomSet = new Set<string>();
    hotelRooms.forEach((r) => {
      const clean = r.room_number.trim();
      if (clean) roomSet.add(clean);
    });
    deptTickets.forEach((t) => {
      const clean = t.room_number.trim();
      if (clean) roomSet.add(clean);
    });
    return Array.from(roomSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [hotelRooms, deptTickets]);

  const ticketFilterWorkers = useMemo(() => {
    const selectedDeptId =
      ticketFilters.departmentId !== 'all' && ticketFilters.departmentId !== 'unrouted'
        ? Number(ticketFilters.departmentId)
        : null;
    const assignedIds = new Set(
      deptTickets
        .map((t) => t.assigned_worker_id)
        .filter((id): id is string => Boolean(id))
    );
    return users
      .filter((u) => {
        if (u.hotel_id !== hotelId) return false;
        const isActiveDeptWorker =
          u.role === 'worker' &&
          u.account_status === 'active' &&
          u.assigned_departments.some((id) => activeAssignedDeptIdSet.has(id));
        if (!isActiveDeptWorker && !assignedIds.has(u.id)) return false;
        if (selectedDeptId !== null && !u.assigned_departments.includes(selectedDeptId)) {
          return false;
        }
        return true;
      })
      .map((u) => ({ id: u.id, label: u.full_name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [users, hotelId, activeAssignedDeptIdSet, deptTickets, ticketFilters.departmentId]);

  const filteredDeptTickets = useMemo(
    () =>
      filterTicketsList({
        tickets: deptTickets,
        filters: ticketFilters,
        departments,
        users,
        locale: 'bs',
      }),
    [deptTickets, ticketFilters, departments, users]
  );

  // Room Service Menu modal (BAM)
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState<RoomServiceMenuItem | null>(null);
  const [menuForm, setMenuForm] = useState({
    item_name: '',
    description: '',
    category: 'Glavno jelo',
    price_bam: '12.00',
    is_available: true,
  });

  const navItems = useMemo<NavItem[]>(() => {
    const base: NavItem[] = [
      { id: 'analytics', label: 'Analitika odjela', icon: <BarChart3 className="w-4 h-4" /> },
      { id: 'workers', label: 'Radnici odjela', icon: <Users className="w-4 h-4" /> },
      { id: 'tickets', label: 'Radni nalozi odjela', icon: <ClipboardList className="w-4 h-4" /> },
    ];
    if (hasRoomServiceAccess) {
      base.push({
        id: 'room-service',
        label: 'Jelovnik posluge u sobu (BAM)',
        icon: <UtensilsCrossed className="w-4 h-4" />,
      });
    }
    base.push({
      id: 'audit',
      label: 'Historija revizije odjela',
      icon: <History className="w-4 h-4" />,
    });
    return base;
  }, [hasRoomServiceAccess]);

  // Worker handlers
  const closeWorkerModal = () => {
    setWorkerModalOpen(false);
    setEditingWorker(null);
    setWorkerError(null);
    setWorkerPasswordSubmitted(false);
    setWorkerForm((prev) => ({
      ...prev,
      password: '',
      confirmPassword: '',
    }));
  };

  const openCreateWorker = () => {
    setEditingWorker(null);
    setWorkerError(null);
    setWorkerPasswordSubmitted(false);
    setWorkerForm({
      full_name: '',
      email: '',
      phone_number: '',
      password: '',
      confirmPassword: '',
      assigned_departments: activeAssignedDepartments[0] ? [activeAssignedDepartments[0].id] : [],
    });
    setWorkerModalOpen(true);
  };

  const openEditWorker = (worker: StaffUser) => {
    setEditingWorker(worker);
    setWorkerError(null);
    setWorkerPasswordSubmitted(false);
    setWorkerForm({
      full_name: worker.full_name,
      email: worker.email,
      phone_number: worker.phone_number ?? '',
      password: '',
      confirmPassword: '',
      assigned_departments: worker.assigned_departments.filter((id) =>
        activeAssignedDeptIdSet.has(id)
      ),
    });
    setWorkerModalOpen(true);
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorker) {
      setWorkerPasswordSubmitted(true);
      const passwordCheck = validatePasswordPair(
        workerForm.password,
        workerForm.confirmPassword,
        'bs'
      );
      if (!passwordCheck.isValid) {
        return;
      }
    }
    if (workerForm.assigned_departments.length === 0) {
      setWorkerError('Odaberite najmanje jedan aktivan dodijeljeni odjel za ovog radnika.');
      return;
    }
    const cleanPhone = normalizePhoneNumber(workerForm.phone_number);
    setWorkerError(null);
    setSavingWorker(true);
    try {
      if (editingWorker) {
        const res = await updateUser(editingWorker.id, {
          full_name: workerForm.full_name.trim(),
          email: workerForm.email.trim(),
          phone_number: cleanPhone,
          assigned_departments: workerForm.assigned_departments,
        });
        if (res.ok) {
          const updatedName = workerForm.full_name.trim();
          closeWorkerModal();
          setWorkerSuccessNotice(`Nalog radnika za ${updatedName} je uspješno ažuriran.`);
        } else {
          setWorkerError(
            res.error ? translateErrorToBs(res.error) : 'Ažuriranje naloga radnika nije uspjelo.'
          );
        }
      } else {
        const res = await createUser({
          full_name: workerForm.full_name.trim(),
          email: workerForm.email.trim(),
          phone_number: cleanPhone,
          password: workerForm.password,
          role: 'worker',
          hotel_id: hotelId,
          assigned_departments: workerForm.assigned_departments,
          must_change_password: true,
        });
        if (res.ok) {
          closeWorkerModal();
        } else {
          setWorkerError(
            res.error ? translateErrorToBs(res.error) : 'Kreiranje naloga radnika nije uspjelo.'
          );
        }
      }
    } finally {
      setSavingWorker(false);
    }
  };

  const openAccountActionModal = (user: StaffUser, action: AccountActionType) => {
    setAccountActionError(null);
    setAccountActionTarget({ user, action });
  };

  const handleConfirmAccountAction = async () => {
    if (!accountActionTarget || accountActionBusy) return;
    setAccountActionBusy(true);
    setAccountActionError(null);
    try {
      const { user, action } = accountActionTarget;
      const res =
        action === 'deactivate'
          ? await deactivateUser(user.id)
          : action === 'reactivate'
          ? await reactivateUser(user.id)
          : await deleteUser(user.id);
      if (!res.ok) {
        setAccountActionError(
          res.error ? translateErrorToBs(res.error) : 'Radnja nije uspjela. Pokušajte ponovo.'
        );
        return;
      }
      setAccountActionTarget(null);
      if (action === 'delete') {
        setWorkerSuccessNotice(`Nalog radnika za ${user.full_name} je trajno obrisan.`);
      }
    } finally {
      setAccountActionBusy(false);
    }
  };

  // Ticket handlers
  const openCreateTicket = () => {
    setEditingTicket(null);
    setTicketModalError(null);
    setTicketForm({
      department_id: String(activeAssignedDepartments[0]?.id ?? ''),
      room_number: '',
      guest_language: 'Bosanski',
      original_guest_message: '',
      bosnian_croatian_summary: '',
      priority: 'medium',
      status: 'open',
      assigned_worker_id: '',
    });
    setTicketModalOpen(true);
  };

  const openEditTicket = (t: Ticket) => {
    setEditingTicket(t);
    setTicketModalError(null);
    setTicketForm({
      department_id: t.department_id !== null ? String(t.department_id) : '',
      room_number: t.room_number,
      guest_language: resolveGuestLanguageOption(t.guest_language),
      original_guest_message: t.original_guest_message,
      bosnian_croatian_summary: t.bosnian_croatian_summary,
      priority: t.priority,
      status: t.status,
      assigned_worker_id: t.assigned_worker_id ?? '',
    });
    setTicketModalOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTicket) return;
    setTicketModalError(null);

    const cleanRoom = ticketForm.room_number.trim();
    if (!editingTicket && hotelRooms.length === 0) {
      setTicketModalError(
        'Ovaj hotel još nema konfigurisanih soba. Kontaktirajte administratora hotela da prvo doda sobe u sekciji „Sobe i QR linkovi“.'
      );
      return;
    }

    if (!cleanRoom) {
      setTicketModalError('Odaberite važeći broj sobe iz liste soba hotela.');
      return;
    }

    const matchedRoom = hotelRooms.find(
      (r) => r.room_number.trim().toLowerCase() === cleanRoom.toLowerCase()
    );
    const isKeepingUnchangedHistoricalRoom = Boolean(
      editingTicket &&
        cleanRoom.toLowerCase() === editingTicket.room_number.trim().toLowerCase()
    );

    if (!matchedRoom && !isKeepingUnchangedHistoricalRoom) {
      setTicketModalError(
        'Odabrana soba ne postoji u listi soba ovog hotela. Odaberite važeću sobu.'
      );
      return;
    }

    const canonicalRoom = matchedRoom ? matchedRoom.room_number : cleanRoom;
    const deptId = ticketForm.department_id ? Number(ticketForm.department_id) : null;
    const summary = ticketForm.bosnian_croatian_summary.trim();
    const originalMsg = ticketForm.original_guest_message.trim() || summary;

    setSavingTicket(true);
    try {
      const res = editingTicket
        ? await updateTicket(editingTicket.id, {
            department_id: deptId,
            room_number: canonicalRoom,
            guest_language: resolveGuestLanguageOption(ticketForm.guest_language),
            original_guest_message: originalMsg,
            bosnian_croatian_summary: summary,
            priority: ticketForm.priority,
            status: ticketForm.status,
            assigned_worker_id: ticketForm.assigned_worker_id || null,
          })
        : await createTicket({
            hotel_id: hotelId,
            department_id: deptId,
            room_number: canonicalRoom,
            guest_language: resolveGuestLanguageOption(ticketForm.guest_language),
            original_guest_message: originalMsg,
            bosnian_croatian_summary: summary,
            priority: ticketForm.priority,
            status: ticketForm.status,
            assigned_worker_id: ticketForm.assigned_worker_id || null,
          });

      if (!res.ok) {
        setTicketModalError(
          translateErrorToBs(res.error ?? 'Spremanje radnog naloga nije uspjelo.')
        );
        return;
      }
      setTicketModalOpen(false);
    } finally {
      setSavingTicket(false);
    }
  };

  // Menu handlers
  const openCreateMenu = () => {
    setEditingMenuItem(null);
    setMenuForm({
      item_name: '',
      description: '',
      category: 'Glavno jelo',
      price_bam: '15.00',
      is_available: true,
    });
    setMenuModalOpen(true);
  };

  const openEditMenu = (item: RoomServiceMenuItem) => {
    setEditingMenuItem(item);
    setMenuForm({
      item_name: item.item_name,
      description: item.description ?? '',
      category: item.category,
      price_bam: Number(item.price_bam).toFixed(2),
      is_available: item.is_available,
    });
    setMenuModalOpen(true);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Math.max(0, Number(menuForm.price_bam) || 0);
    if (editingMenuItem) {
      await updateMenuItem(editingMenuItem.id, {
        item_name: menuForm.item_name.trim(),
        description: menuForm.description.trim() || null,
        category: menuForm.category.trim() || 'General',
        price_bam: numericPrice,
        is_available: menuForm.is_available,
      });
    } else {
      await createMenuItem({
        hotel_id: hotelId,
        item_name: menuForm.item_name.trim(),
        description: menuForm.description.trim() || null,
        category: menuForm.category.trim() || 'General',
        price_bam: numericPrice,
        is_available: menuForm.is_available,
      });
    }
    setMenuModalOpen(false);
  };

  const primaryAction =
    safeActiveTab === 'workers' ? (
      <button
        type="button"
        onClick={openCreateWorker}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Dodaj radnika</span>
      </button>
    ) : safeActiveTab === 'tickets' ? (
      <button
        type="button"
        onClick={openCreateTicket}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Otvori nalog</span>
      </button>
    ) : safeActiveTab === 'room-service' && hasRoomServiceAccess ? (
      <button
        type="button"
        onClick={openCreateMenu}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Dodaj stavku</span>
      </button>
    ) : null;

  const assignedDeptNames = activeAssignedDepartments
    .map((d) => displayDepartmentNameBs(d.name))
    .join(', ');

  const analyticsDepartments = useMemo(
    () => activeAssignedDepartments,
    [activeAssignedDepartments]
  );

  if (!currentUser) {
    return null;
  }

  return (
    <PortalShell
      portalTitle="Supervizor"
      roleLabel={
        activeAssignedDepartments.map((d) => displayDepartmentNameBs(d.name)).join(' · ') ||
        'Bez aktivnog odjela'
      }
      activeTab={safeActiveTab}
      onSelectTab={(id) => setActiveTab(id as TabId)}
      navItems={navItems}
      activeUser={currentUser}
      breadcrumbContext={hotel?.name ?? `Hotel #${hotelId}`}
      primaryAction={primaryAction}
      locale="bs"
    >
      {activeAssignedDepartments.length === 0 && (
        <div className="mb-5 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Trenutno nemate aktivan dodijeljeni odjel</p>
            <p className="text-amber-800 mt-0.5">
              Možete pregledati postojeće radne naloge i historiju revizije, ali kreiranje novih naloga i uređivanje radnika zahtijeva aktivan odjel. Obratite se administratoru hotela.
            </p>
          </div>
        </div>
      )}

      {safeActiveTab === 'analytics' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Analitika odjela
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Pokazatelji isključivo za vaše dodijeljene odjele:{' '}
              {assignedDeptNames || 'Nema aktivnih odjela'}.
            </p>
          </div>

          <AnalyticsSummary
            stats={[
              {
                label: 'Nalozi odjela',
                value: deptTickets.length,
                detail: 'Ukupno u dodijeljenim odjelima',
              },
              {
                label: 'Otvoreni nalozi',
                value: deptTickets.filter((t) => t.status === 'open').length,
                detail: 'Čekaju dodjelu ili početak',
              },
              {
                label: 'U toku',
                value: deptTickets.filter((t) => t.status === 'in_progress').length,
                detail: 'Aktivno kod radnika',
              },
              {
                label: 'Završeni nalozi',
                value: deptTickets.filter((t) => t.status === 'closed').length,
                detail: `Broj aktivnih radnika u odjelu: ${activeDeptWorkers.length}`,
              },
            ]}
            tickets={deptTickets}
            departments={analyticsDepartments}
            title="Pregled po dodijeljenim odjelima"
            locale="bs"
          />
        </div>
      )}

      {safeActiveTab === 'workers' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Radnici odjela
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Kreirajte, uređujte i uklanjajte naloge radnika dodijeljenih odjelu:{' '}
              {assignedDeptNames || 'Nije dodijeljeno'}.
            </p>
          </div>

          {deptWorkers.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={workerSearch}
                  onChange={(e) => setWorkerSearch(e.target.value)}
                  placeholder="Pretraži po imenu, e-pošti ili telefonu..."
                  aria-label="Pretraži radnike po imenu, e-pošti ili telefonu"
                  className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
                {workerSearch && (
                  <button
                    type="button"
                    onClick={() => setWorkerSearch('')}
                    aria-label="Očisti pretragu"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                {workerSearch.trim()
                  ? `Prikazano ${filteredDeptWorkers.length} od ${deptWorkers.length} radnika`
                  : `Ukupno radnika: ${deptWorkers.length}`}
              </div>
            </div>
          )}

          {workerSuccessNotice && (
            <div className="p-3 rounded-lg border text-xs flex items-center justify-between gap-3 bg-teal-50 border-teal-200 text-teal-900">
              <span>{workerSuccessNotice}</span>
              <button
                type="button"
                onClick={() => setWorkerSuccessNotice(null)}
                className="text-current opacity-70 hover:opacity-100"
                aria-label="Zatvori obavijest"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {deptWorkers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Još nema radnika dodijeljenih ovom odjelu.
              </div>
            ) : filteredDeptWorkers.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  Nijedan radnik ne odgovara pretrazi „{workerSearch.trim()}“.
                </p>
                <button
                  type="button"
                  onClick={() => setWorkerSearch('')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Poništi pretragu</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-3 px-4">Ime i prezime</th>
                      <th className="py-3 px-4">E-pošta</th>
                      <th className="py-3 px-4">Telefon</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Odjel(i)</th>
                      <th className="py-3 px-4">Kreirano</th>
                      <th className="py-3 px-4 text-right">Radnje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDeptWorkers.map((worker) => (
                      <tr
                        key={worker.id}
                        className="hover:bg-slate-50"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {worker.full_name}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{worker.email}</td>
                        <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {worker.phone_number || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <AccountStatusText status={worker.account_status} locale="bs" />
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {worker.assigned_departments
                            .map((id) => {
                              const dept = departments.find((d) => d.id === id);
                              if (!dept) return `Odjel #${id}`;
                              const label = displayDepartmentNameBs(dept.name);
                              return dept.is_active ? label : `${label} (neaktivan)`;
                            })
                            .join(' · ') || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 tabular-nums">
                          {formatDateBs(worker.created_at)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {worker.account_status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => openAccountActionModal(worker, 'deactivate')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-white hover:bg-amber-50 border border-slate-200 rounded-md"
                                aria-label={`Deaktiviraj ${worker.full_name}`}
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Deaktiviraj</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openAccountActionModal(worker, 'reactivate')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 bg-white hover:bg-emerald-50 border border-slate-200 rounded-md"
                                aria-label={`Reaktiviraj ${worker.full_name}`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reaktiviraj</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditWorker(worker)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                              aria-label={`Uredi ${worker.full_name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAccountActionModal(worker, 'delete')}
                              className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                              aria-label={`Obriši ${worker.full_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {safeActiveTab === 'tickets' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Red radnih naloga odjela
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Otvarajte, uređujte, brišite, dodjeljujte i uklanjajte dodjele radnih naloga unutar vaših odjela.
            </p>
          </div>

          <TicketFilterBar
            filters={ticketFilters}
            onChange={setTicketFilters}
            onReset={() => setTicketFilters(DEFAULT_TICKET_FILTERS)}
            totalCount={deptTickets.length}
            filteredCount={filteredDeptTickets.length}
            locale="bs"
            departmentOptions={ticketFilterDepartments}
            includeUnroutedOption={false}
            roomOptions={ticketFilterRooms}
            workerOptions={ticketFilterWorkers}
          />

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {deptTickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Trenutno nema radnih naloga za vaš odjel.
              </div>
            ) : filteredDeptTickets.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  Nijedan radni nalog ne odgovara odabranim filterima.
                </p>
                <button
                  type="button"
                  onClick={() => setTicketFilters(DEFAULT_TICKET_FILTERS)}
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
                      <th className="py-3 px-4 whitespace-nowrap">Broj naloga</th>
                      <th className="py-3 px-4">Odjel</th>
                      <th className="py-3 px-4">Soba</th>
                      <th className="py-3 px-4">Sažetak (BS/HR)</th>
                      <th className="py-3 px-4">Prioritet</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Dodijeljeni radnik</th>
                      <th className="py-3 px-4 text-right">Radnje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDeptTickets.map((t) => {
                      const deptObj = departments.find((d) => d.id === t.department_id);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatTicketNumber(t.ticket_number)}
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                            {deptObj ? (
                              <span>
                                {displayDepartmentNameBs(deptObj.name)}
                                {!deptObj.is_active && (
                                  <span className="text-slate-400 ml-1">(neaktivan)</span>
                                )}
                              </span>
                            ) : t.department_id ? (
                              `Odjel #${t.department_id}`
                            ) : (
                              'Neusmjereno'
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                            {t.room_number}
                          </td>
                          <td className="py-3 px-4 max-w-sm">
                            <div className="font-semibold text-slate-900">
                              {t.bosnian_croatian_summary}
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              <span className="font-mono text-[11px]">
                                {displayGuestLanguageBs(t.guest_language)}:
                              </span>{' '}
                              {t.original_guest_message}
                            </div>
                            {(noteCountByTicketId.get(t.id) ?? 0) > 0 && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailTicketId(t.id)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded whitespace-nowrap"
                                >
                                  <MessageSquareText className="w-3 h-3" />
                                  <span>Napomene ({noteCountByTicketId.get(t.id)})</span>
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <TicketPriorityText priority={t.priority} locale="bs" />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <TicketStatusText status={t.status} locale="bs" />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {(() => {
                              const pool = activeDeptWorkers.filter(
                                (w) =>
                                  t.department_id !== null &&
                                  w.assigned_departments.includes(t.department_id)
                              );
                              const outsidePool =
                                t.assigned_worker_id &&
                                !pool.some((w) => w.id === t.assigned_worker_id)
                                  ? users.find((u) => u.id === t.assigned_worker_id) ?? null
                                  : null;
                              return (
                                <>
                                  <select
                                    value={t.assigned_worker_id ?? ''}
                                    onChange={(e) => void assignTicket(t.id, e.target.value || null)}
                                    aria-label={`Dodijeli radnika za nalog ${t.id}`}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                                  >
                                    <option value="">Nedodijeljeno</option>
                                    {outsidePool && (
                                      <option value={outsidePool.id}>{outsidePool.full_name}</option>
                                    )}
                                    {pool.map((w) => (
                                      <option key={w.id} value={w.id}>
                                        {w.full_name}
                                      </option>
                                    ))}
                                  </select>
                                  {t.department_id === null ? (
                                    <div className="text-[11px] text-slate-500 mt-1">
                                      Odjel nije odabran
                                    </div>
                                  ) : pool.length === 0 ? (
                                    <div className="text-[11px] text-slate-500 mt-1">
                                      Nema radnika dodijeljenih ovom odjelu
                                    </div>
                                  ) : null}
                                </>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailTicketId(t.id)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                                aria-label={`Napomene za nalog ${formatTicketNumber(t.ticket_number)}`}
                                title="Detalji i napomene"
                              >
                                <MessageSquareText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditTicket(t)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                                aria-label={`Uredi nalog ${t.id}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteTicket(t.id)}
                                className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                                aria-label={`Obriši nalog ${t.id}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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
      )}

      {safeActiveTab === 'room-service' && hasRoomServiceAccess && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Jelovnik posluge u sobu (BAM)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Upravljajte jelima, pićima i cijenama u konvertibilnim markama (BAM) za {hotel?.name ?? 'ovaj hotel'}.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {hotelMenuItems.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-600">Još nema dodanih stavki u jelovniku posluge u sobu.</p>
                <button
                  type="button"
                  onClick={openCreateMenu}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-950 rounded-lg"
                >
                  Dodaj prvu stavku jelovnika
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-3 px-4">Naziv stavke</th>
                      <th className="py-3 px-4">Kategorija</th>
                      <th className="py-3 px-4">Opis</th>
                      <th className="py-3 px-4 text-right">Cijena (BAM)</th>
                      <th className="py-3 px-4">Dostupnost</th>
                      <th className="py-3 px-4 text-right">Radnje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hotelMenuItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">{item.item_name}</td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{item.category}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-md">{item.description || '—'}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {Number(item.price_bam).toFixed(2)} BAM
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={item.is_available ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                            {item.is_available ? 'Dostupno' : 'Nedostupno'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditMenu(item)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                              aria-label={`Uredi ${item.item_name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteMenuItem(item.id)}
                              className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                              aria-label={`Obriši ${item.item_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {safeActiveTab === 'audit' && (
        <AuditHistoryView
          logs={deptAuditLogs}
          title="Historija revizije odjela"
          subtitle={`Pregled promjena radnih naloga za odjel: ${assignedDeptNames || 'Nije dodijeljeno'}.`}
          showHotelColumn={false}
          locale="bs"
          allowJsonInspect={false}
          ticketOnly
        />
      )}

      {/* Worker Modal */}
      {workerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingWorker ? 'Uredi radnika odjela' : 'Kreiraj radnika odjela'}
              </h2>
              <button
                type="button"
                onClick={closeWorkerModal}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveWorker} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Ime i prezime</label>
                <input
                  type="text"
                  required
                  value={workerForm.full_name}
                  onChange={(e) => setWorkerForm({ ...workerForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">E-pošta</label>
                <input
                  type="email"
                  required
                  value={workerForm.email}
                  onChange={(e) => setWorkerForm({ ...workerForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Telefon <span className="text-slate-400 font-normal">(opcionalno)</span>
                </label>
                <input
                  type="tel"
                  value={workerForm.phone_number}
                  onChange={(e) => setWorkerForm({ ...workerForm, phone_number: e.target.value })}
                  placeholder="+387 61 000 000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              {!editingWorker && (
                <TemporaryPasswordFields
                  idPrefix="supervisor-worker"
                  locale="bs"
                  email={workerForm.email}
                  password={workerForm.password}
                  confirmPassword={workerForm.confirmPassword}
                  onPasswordChange={(val) =>
                    setWorkerForm((prev) => ({ ...prev, password: val }))
                  }
                  onConfirmPasswordChange={(val) =>
                    setWorkerForm((prev) => ({ ...prev, confirmPassword: val }))
                  }
                  submitAttempted={workerPasswordSubmitted}
                  disabled={savingWorker}
                  helperNote="Novi radnik će morati postaviti novu ličnu lozinku pri prvoj prijavi."
                />
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  Dodijeljeni odjel(i) <span className="text-red-700">(Obavezno)</span>
                </label>
                {activeAssignedDepartments.length === 0 ? (
                  <p className="text-xs text-amber-800 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    Nema aktivnih dodijeljenih odjela. Obratite se administratoru hotela za aktivaciju odjela.
                  </p>
                ) : (
                  <div className="space-y-1.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    {activeAssignedDepartments.map((d) => (
                      <label key={d.id} className="flex items-center gap-2 text-slate-800">
                        <input
                          type="checkbox"
                          checked={workerForm.assigned_departments.includes(d.id)}
                          onChange={() => {
                            setWorkerForm((prev) => ({
                              ...prev,
                              assigned_departments: prev.assigned_departments.includes(d.id)
                                ? prev.assigned_departments.filter((id) => id !== d.id)
                                : [...prev.assigned_departments, d.id],
                            }));
                            setWorkerError(null);
                          }}
                        />
                        <span>{displayDepartmentNameBs(d.name)}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {workerError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {workerError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeWorkerModal}
                  className="px-4 py-2 text-slate-600"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={savingWorker || activeAssignedDepartments.length === 0}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-60"
                >
                  {savingWorker
                    ? 'Kreiranje...'
                    : editingWorker
                    ? 'Sačuvaj radnika'
                    : 'Kreiraj radnika'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket Modal */}
      {ticketModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {editingTicket ? 'Uredi radni nalog' : 'Otvori radni nalog odjela'}
                </h2>
                {editingTicket && (
                  <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                    Broj naloga: {formatTicketNumber(editingTicket.ticket_number)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTicketModalOpen(false)}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTicket} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Odjel</label>
                  <select
                    value={ticketForm.department_id}
                    onChange={(e) => {
                      const nextDeptId = e.target.value;
                      setTicketForm((prev) => ({
                        ...prev,
                        department_id: nextDeptId,
                        assigned_worker_id:
                          nextDeptId !== prev.department_id ? '' : prev.assigned_worker_id,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {activeAssignedDepartments.length === 0 && (
                      <option value="">Nema aktivnih odjela</option>
                    )}
                    {inactiveEditingTicketDept && (
                      <option value={String(inactiveEditingTicketDept.id)} disabled>
                        {displayDepartmentNameBs(inactiveEditingTicketDept.name)} (neaktivan)
                      </option>
                    )}
                    {activeAssignedDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {displayDepartmentNameBs(d.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Broj sobe</label>
                  <RoomSelector
                    rooms={hotelRooms}
                    value={ticketForm.room_number}
                    onChange={(val) => {
                      setTicketForm({ ...ticketForm, room_number: val });
                      if (ticketModalError) setTicketModalError(null);
                    }}
                    locale="bs"
                    historicalFallbackRoom={editingTicket?.room_number ?? null}
                  />
                </div>
              </div>
              {!editingTicket && hotelRooms.length === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Ovaj hotel još nema konfigurisanih soba. Kontaktirajte administratora hotela da prvo doda sobe u sekciji „Sobe i QR linkovi“.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Prioritet</label>
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value as TicketPriority })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="low">Nizak</option>
                    <option value="medium">Srednji</option>
                    <option value="high">Visok</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={ticketForm.status}
                    onChange={(e) => setTicketForm({ ...ticketForm, status: e.target.value as TicketStatus })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="open">Otvoreno</option>
                    <option value="in_progress">U toku</option>
                    <option value="closed">Završeno</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Dodijeli radnika</label>
                  <select
                    value={ticketForm.assigned_worker_id}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, assigned_worker_id: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Nedodijeljeno</option>
                    {editingTicket &&
                      ticketForm.department_id ===
                        (editingTicket.department_id !== null
                          ? String(editingTicket.department_id)
                          : '') &&
                      ticketForm.assigned_worker_id &&
                      !ticketModalWorkers.some((w) => w.id === ticketForm.assigned_worker_id) &&
                      (() => {
                        const existingAssigned = users.find(
                          (u) => u.id === ticketForm.assigned_worker_id
                        );
                        return existingAssigned ? (
                          <option value={existingAssigned.id}>{existingAssigned.full_name}</option>
                        ) : null;
                      })()}
                    {ticketModalWorkers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.full_name}
                      </option>
                    ))}
                  </select>
                  {!ticketForm.department_id ? (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Odaberite odjel za prikaz dodijeljenih radnika.
                    </p>
                  ) : ticketModalWorkers.length === 0 ? (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Nema radnika dodijeljenih ovom odjelu.
                    </p>
                  ) : null}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Sažetak (bosanski / hrvatski)
                </label>
                <textarea
                  rows={2}
                  required
                  value={ticketForm.bosnian_croatian_summary}
                  onChange={(e) =>
                    setTicketForm({ ...ticketForm, bosnian_croatian_summary: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jezik gosta</label>
                  <GuestLanguageSelector
                    value={ticketForm.guest_language}
                    onChange={(val) => setTicketForm({ ...ticketForm, guest_language: val })}
                    locale="bs"
                    disabled={savingTicket}
                    historicalFallbackLanguage={editingTicket?.guest_language ?? null}
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    Izvorna poruka gosta
                  </label>
                  <input
                    type="text"
                    value={ticketForm.original_guest_message}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, original_guest_message: e.target.value })
                    }
                    placeholder="Ako je prazno, koristi se sažetak"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              {ticketModalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {ticketModalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingTicket}
                  onClick={() => setTicketModalOpen(false)}
                  className="px-4 py-2 text-slate-600 disabled:opacity-50"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={
                    savingTicket ||
                    !ticketForm.department_id ||
                    (!editingTicket && hotelRooms.length === 0)
                  }
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-60"
                >
                  {savingTicket ? 'Spremanje...' : editingTicket ? 'Sačuvaj nalog' : 'Otvori nalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Room Service Menu Item Modal */}
      {menuModalOpen && hasRoomServiceAccess && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingMenuItem ? 'Uredi stavku posluge u sobu' : 'Dodaj stavku posluge u sobu'}
              </h2>
              <button
                type="button"
                onClick={() => setMenuModalOpen(false)}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMenu} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Naziv stavke</label>
                <input
                  type="text"
                  required
                  value={menuForm.item_name}
                  onChange={(e) => setMenuForm({ ...menuForm, item_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kategorija</label>
                  <input
                    type="text"
                    required
                    value={menuForm.category}
                    onChange={(e) => setMenuForm({ ...menuForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cijena (BAM)</label>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    required
                    value={menuForm.price_bam}
                    onChange={(e) => setMenuForm({ ...menuForm, price_bam: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Opis</label>
                <textarea
                  rows={3}
                  value={menuForm.description}
                  onChange={(e) => setMenuForm({ ...menuForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={menuForm.is_available}
                  onChange={(e) => setMenuForm({ ...menuForm, is_available: e.target.checked })}
                />
                <span>Dostupno za narudžbe gostiju</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMenuModalOpen(false)}
                  className="px-4 py-2 text-slate-600"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
                >
                  {editingMenuItem ? 'Sačuvaj stavku' : 'Dodaj stavku'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <AccountActionConfirmModal
        open={accountActionTarget !== null}
        user={accountActionTarget?.user ?? null}
        action={accountActionTarget?.action ?? null}
        hotelName={hotel?.name ?? null}
        locale="bs"
        busy={accountActionBusy}
        error={accountActionError}
        onCancel={() => {
          if (!accountActionBusy) {
            setAccountActionTarget(null);
            setAccountActionError(null);
          }
        }}
        onConfirm={() => void handleConfirmAccountAction()}
      />
      <TicketDetailNotesModal
        open={detailTicket !== null}
        ticket={detailTicket}
        notes={detailTicketNotes}
        users={users}
        departmentLabel={
          detailTicket
            ? (() => {
                const d = departments.find((dept) => dept.id === detailTicket.department_id);
                if (d) return displayDepartmentNameBs(d.name);
                return detailTicket.department_id ? `Odjel #${detailTicket.department_id}` : 'Neusmjereno';
              })()
            : ''
        }
        hotelLabel={hotel?.name ?? null}
        locale="bs"
        canAddNote
        onClose={() => setDetailTicketId(null)}
        onFetchNotes={fetchTicketNotes}
        onAddNote={(ticket, noteText) => addTicketNote({ ticket, noteText })}
      />
    </PortalShell>
  );
}
