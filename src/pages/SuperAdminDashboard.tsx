import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  ClipboardList,
  Edit3,
  History,
  Layers,
  MessageSquareText,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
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
import { AuditHistoryView } from '../components/AuditHistoryView';
import { GuestLanguageSelector } from '../components/GuestLanguageSelector';
import { validatePasswordPair } from '../components/PasswordConfirmFields';
import { PortalShell, type NavItem } from '../components/PortalShell';
import { RoomSelector } from '../components/RoomSelector';
import { RoomsManagementView } from '../components/RoomsManagementView';
import { SuperAdminMenuView } from '../components/SuperAdminMenuView';
import {
  CatalogDefaultsDrawer,
  HotelDepartmentsOverridesView,
} from '../components/SuperAdminRoutingHintsViews';
import { SuperAdminStatsView } from '../components/SuperAdminStatsView';
import { TemporaryPasswordFields } from '../components/TemporaryPasswordFields';
import { TicketDetailNotesModal } from '../components/TicketDetailNotesModal';
import { TicketFilterBar } from '../components/TicketFilterBar';
import { TicketPriorityText, TicketStatusText } from '../components/TicketStatusText';
import { useApp } from '../context/AppContext';
import {
  computeDepartmentQuotaSummary,
  isExemptDepartment,
  isReceptionDepartmentName,
} from '../lib/departmentLimits';
import { displayGuestLanguageBs, resolveGuestLanguageOption } from '../lib/i18nBs';
import { computeRagVisibility } from '../lib/ragLimits';
import {
  normalizeDescriptionHint,
  normalizeRoutingKeywords,
  parseRoutingKeywordChips,
} from '../lib/routingHints';
import { matchesStaffSearch, normalizePhoneNumber } from '../lib/staffSearch';
import {
  DEFAULT_TICKET_FILTERS,
  filterTicketsList,
  formatTicketNumber,
  type TicketFilterValues,
} from '../lib/ticketFilters';
import {
  STANDARD_DEPARTMENTS,
  type DepartmentAccessMode,
  type DepartmentCatalogItem,
  type Hotel,
  type RagAccessMode,
  type RoomAccessMode,
  type StaffUser,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
} from '../types/iprijava';

type TabId =
  | 'analytics'
  | 'hotels'
  | 'departments'
  | 'hotel-departments'
  | 'rooms'
  | 'admins'
  | 'tickets'
  | 'menu'
  | 'audit';

export function SuperAdminDashboard() {
  const {
    hotels,
    departmentCatalog,
    departmentCatalogLoaded,
    departments,
    users,
    tickets,
    ticketNotes,
    ragKnowledge,
    roomServiceMenu,
    rooms,
    auditLogs,
    currentUser,
    createHotel,
    updateHotel,
    deleteHotel,
    addGlobalDepartment,
    renameGlobalDepartment,
    updateGlobalDepartmentDefaults,
    applyCatalogDefaultsToBlankHotelDepartments,
    deleteGlobalDepartment,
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
    fetchTicketNotes,
    addTicketNote,
    createRoom,
    createRoomRange,
    toggleRoomActive,
    deleteRoom,
  } = useApp();

  const [activeTab, setActiveTab] = useState<TabId>('analytics');

  const catalogDepartmentNames = useMemo(
    () =>
      departmentCatalogLoaded
        ? departmentCatalog.map((d) => d.name)
        : [...STANDARD_DEPARTMENTS],
    [departmentCatalog, departmentCatalogLoaded]
  );

  const countableCatalogNames = useMemo(
    () => catalogDepartmentNames.filter((name) => !isReceptionDepartmentName(name)),
    [catalogDepartmentNames]
  );

  // Global Departments Catalog modal & defaults drawer state
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingCatalogDept, setEditingCatalogDept] = useState<DepartmentCatalogItem | null>(null);
  const [deptNameInput, setDeptNameInput] = useState('');
  const [deptModalError, setDeptModalError] = useState<string | null>(null);
  const [savingDept, setSavingDept] = useState(false);
  const [editingDefaultsCatalogId, setEditingDefaultsCatalogId] = useState<number | null>(null);
  const [applyingCatalogId, setApplyingCatalogId] = useState<number | null>(null);
  const [catalogBanner, setCatalogBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [deleteDeptTarget, setDeleteDeptTarget] = useState<DepartmentCatalogItem | null>(null);
  const [deleteDeptError, setDeleteDeptError] = useState<string | null>(null);
  const [deletingDept, setDeletingDept] = useState(false);

  // Hotel modal state
  const [hotelModalOpen, setHotelModalOpen] = useState(false);
  const [editingHotel, setEditingHotel] = useState<Hotel | null>(null);
  const [hotelModalError, setHotelModalError] = useState<string | null>(null);
  const [savingHotel, setSavingHotel] = useState(false);
  const [deleteHotelTarget, setDeleteHotelTarget] = useState<Hotel | null>(null);
  const [deletingHotel, setDeletingHotel] = useState(false);
  const [deleteHotelError, setDeleteHotelError] = useState<string | null>(null);
  const [hotelForm, setHotelForm] = useState({
    name: '',
    address: '',
    department_access_mode: 'full' as DepartmentAccessMode,
    max_departments_limit: String(STANDARD_DEPARTMENTS.length),
    room_access_mode: 'full' as RoomAccessMode,
    max_rooms_limit: '25',
    rag_access_mode: 'full' as RagAccessMode,
    max_rag_limit: '15',
    can_view_chat_history: false,
  });

  // Staff & Admin modal state
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<StaffUser | null>(null);
  const [staffFilterRole, setStaffFilterRole] = useState<string>('all');
  const [staffFilterHotel, setStaffFilterHotel] = useState<string>('all');
  const [staffFilterStatus, setStaffFilterStatus] = useState<string>('all');
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [staffModalError, setStaffModalError] = useState<string | null>(null);
  const [staffSuccessNotice, setStaffSuccessNotice] = useState<string | null>(null);
  const [adminPasswordSubmitted, setAdminPasswordSubmitted] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [accountActionTarget, setAccountActionTarget] = useState<{
    user: StaffUser;
    action: AccountActionType;
  } | null>(null);
  const [accountActionBusy, setAccountActionBusy] = useState(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [adminForm, setAdminForm] = useState({
    full_name: '',
    email: '',
    phone_number: '',
    password: '',
    confirmPassword: '',
    role: 'admin' as 'admin' | 'supervisor' | 'worker' | 'reception',
    hotel_id: hotels[0]?.id ?? 0,
    assigned_departments: [] as number[],
  });

  // Ticket modal state
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);
  const [savingTicket, setSavingTicket] = useState(false);
  const [ticketFilters, setTicketFilters] = useState<TicketFilterValues>(DEFAULT_TICKET_FILTERS);
  const [menuFilterHotel, setMenuFilterHotel] = useState<string>('all');
  const [roomsFilterHotel, setRoomsFilterHotel] = useState<string>('all');
  const [ticketForm, setTicketForm] = useState({
    hotel_id: hotels[0]?.id ?? 0,
    department_id: '' as string,
    room_number: '',
    guest_language: 'Bosanski',
    original_guest_message: '',
    bosnian_croatian_summary: '',
    priority: 'medium' as TicketPriority,
    status: 'open' as TicketStatus,
    assigned_worker_id: '',
  });

  const managedStaff = useMemo(() => {
    return users.filter((u) => {
      if (u.role === 'superadmin') return false;
      if (u.account_status === 'deleted') return false;
      if (staffFilterRole !== 'all' && u.role !== staffFilterRole) return false;
      if (staffFilterHotel !== 'all' && u.hotel_id !== Number(staffFilterHotel)) return false;
      if (staffFilterStatus !== 'all' && u.account_status !== staffFilterStatus) return false;
      if (!matchesStaffSearch(u, staffSearch)) return false;
      return true;
    });
  }, [users, staffFilterRole, staffFilterHotel, staffFilterStatus, staffSearch]);

  const staffModalDepartments = useMemo(() => {
    const hotelDepts = departments.filter((d) => d.hotel_id === adminForm.hotel_id);
    const active = hotelDepts.filter((d) => d.is_active);
    const base = active.length > 0 ? active : hotelDepts;
    if (adminForm.role === 'supervisor') {
      return base.filter((d) => !isExemptDepartment(d));
    }
    return base;
  }, [departments, adminForm.hotel_id, adminForm.role]);

  const ticketFilterDepartments = useMemo(() => {
    const selectedHotelId =
      ticketFilters.hotelId && ticketFilters.hotelId !== 'all'
        ? Number(ticketFilters.hotelId)
        : null;
    return departments
      .filter((d) => (selectedHotelId !== null ? d.hotel_id === selectedHotelId : true))
      .map((d) => {
        const hotelLabel =
          selectedHotelId === null
            ? ` — ${hotels.find((h) => h.id === d.hotel_id)?.name ?? `Hotel #${d.hotel_id}`}`
            : '';
        const inactiveLabel = d.is_active ? '' : ' (inactive)';
        return {
          id: String(d.id),
          label: `${d.name}${inactiveLabel}${hotelLabel}`,
        };
      });
  }, [departments, hotels, ticketFilters.hotelId]);

  const ticketFilterIncludeUnrouted = useMemo(() => {
    const selectedHotelId =
      ticketFilters.hotelId && ticketFilters.hotelId !== 'all'
        ? Number(ticketFilters.hotelId)
        : null;
    return tickets.some(
      (t) =>
        (selectedHotelId === null || t.hotel_id === selectedHotelId) &&
        t.department_id === null
    );
  }, [tickets, ticketFilters.hotelId]);

  const ticketFilterRooms = useMemo(() => {
    const selectedHotelId =
      ticketFilters.hotelId && ticketFilters.hotelId !== 'all'
        ? Number(ticketFilters.hotelId)
        : null;
    const roomSet = new Set<string>();
    rooms.forEach((r) => {
      if (selectedHotelId === null || r.hotel_id === selectedHotelId) {
        const clean = r.room_number.trim();
        if (clean) roomSet.add(clean);
      }
    });
    tickets.forEach((t) => {
      if (selectedHotelId === null || t.hotel_id === selectedHotelId) {
        const clean = t.room_number.trim();
        if (clean) roomSet.add(clean);
      }
    });
    return Array.from(roomSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [rooms, tickets, ticketFilters.hotelId]);

  const ticketFilterWorkers = useMemo(() => {
    const selectedHotelId =
      ticketFilters.hotelId && ticketFilters.hotelId !== 'all'
        ? Number(ticketFilters.hotelId)
        : null;
    const selectedDeptId =
      ticketFilters.departmentId !== 'all' && ticketFilters.departmentId !== 'unrouted'
        ? Number(ticketFilters.departmentId)
        : null;

    const assignedWorkerIdsOnTickets = new Set(
      tickets
        .filter((t) => selectedHotelId === null || t.hotel_id === selectedHotelId)
        .map((t) => t.assigned_worker_id)
        .filter((id): id is string => Boolean(id))
    );

    return users
      .filter((u) => {
        if (selectedHotelId !== null && u.hotel_id !== selectedHotelId) return false;
        const isActiveWorker = u.role === 'worker' && u.account_status === 'active';
        const isAssignedToScopedTicket = assignedWorkerIdsOnTickets.has(u.id);
        if (!isActiveWorker && !isAssignedToScopedTicket) return false;
        if (selectedDeptId !== null && !u.assigned_departments.includes(selectedDeptId)) {
          return false;
        }
        return true;
      })
      .map((u) => ({
        id: u.id,
        label:
          selectedHotelId === null && u.hotel_id
            ? `${u.full_name} (${hotels.find((h) => h.id === u.hotel_id)?.name ?? `Hotel #${u.hotel_id}`})`
            : u.full_name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [users, tickets, hotels, ticketFilters.hotelId, ticketFilters.departmentId]);

  const filteredTickets = useMemo(() => {
    return filterTicketsList({
      tickets,
      filters: ticketFilters,
      departments,
      users,
      hotels,
      locale: 'en',
    });
  }, [tickets, ticketFilters, departments, users, hotels]);

  const [detailTicketId, setDetailTicketId] = useState<string | null>(null);

  const noteCountByTicketId = useMemo(() => {
    const counts = new Map<string, number>();
    ticketNotes.forEach((n) => {
      counts.set(n.ticket_id, (counts.get(n.ticket_id) ?? 0) + 1);
    });
    return counts;
  }, [ticketNotes]);

  const detailTicket = useMemo(
    () => (detailTicketId ? tickets.find((t) => t.id === detailTicketId) ?? null : null),
    [tickets, detailTicketId]
  );

  const detailTicketNotes = useMemo(
    () => (detailTicketId ? ticketNotes.filter((n) => n.ticket_id === detailTicketId) : []),
    [ticketNotes, detailTicketId]
  );

  const ticketModalDepartments = useMemo(
    () =>
      departments.filter(
        (d) =>
          d.hotel_id === ticketForm.hotel_id &&
          (d.is_active || (editingTicket !== null && editingTicket.department_id === d.id))
      ),
    [departments, ticketForm.hotel_id, editingTicket]
  );

  const ticketModalRooms = useMemo(
    () => rooms.filter((r) => r.hotel_id === ticketForm.hotel_id),
    [rooms, ticketForm.hotel_id]
  );

  const ticketModalWorkers = useMemo(() => {
    const deptId = ticketForm.department_id ? Number(ticketForm.department_id) : null;
    if (deptId === null) return [];
    return users.filter(
      (u) =>
        u.role === 'worker' &&
        u.hotel_id === ticketForm.hotel_id &&
        u.account_status === 'active' &&
        u.assigned_departments.includes(deptId)
    );
  }, [users, ticketForm.hotel_id, ticketForm.department_id]);

  const navItems: NavItem[] = [
    { id: 'analytics', label: 'Statistics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'hotels', label: 'Hotels & Limits', icon: <Building2 className="w-4 h-4" /> },
    { id: 'departments', label: 'Departments Catalog', icon: <Layers className="w-4 h-4" /> },
    { id: 'hotel-departments', label: 'Hotel Departments', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'rooms', label: 'Rooms', icon: <QrCode className="w-4 h-4" /> },
    { id: 'admins', label: 'Staff & Admins', icon: <Users className="w-4 h-4" /> },
    { id: 'tickets', label: 'All Tickets', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'menu', label: 'Room Service Menu', icon: <UtensilsCrossed className="w-4 h-4" /> },
    { id: 'audit', label: 'Global Audit History', icon: <History className="w-4 h-4" /> },
  ];

  const editingDefaultsCatalogItem = useMemo(
    () =>
      editingDefaultsCatalogId !== null
        ? departmentCatalog.find((c) => c.id === editingDefaultsCatalogId) ?? null
        : null,
    [departmentCatalog, editingDefaultsCatalogId]
  );

  const editingDefaultsRowStats = useMemo(() => {
    if (!editingDefaultsCatalogItem) {
      return { blankCount: 0, totalLinkedCount: 0 };
    }
    const linked = departments.filter(
      (d) => d.catalog_department_id === editingDefaultsCatalogItem.id
    );
    const blankCount = linked.filter(
      (d) => d.description == null && d.routing_keywords == null
    ).length;
    return { blankCount, totalLinkedCount: linked.length };
  }, [departments, editingDefaultsCatalogItem]);

  const handleApplyCatalogDefaultsFromTable = async (catalogItem: DepartmentCatalogItem) => {
    if (applyingCatalogId !== null) return;
    setCatalogBanner(null);
    setApplyingCatalogId(catalogItem.id);
    try {
      const res = await applyCatalogDefaultsToBlankHotelDepartments(catalogItem.id);
      if (!res.ok) {
        setCatalogBanner({
          type: 'error',
          text: res.error ?? `Failed to apply defaults for ${catalogItem.name}.`,
        });
        return;
      }
      setCatalogBanner({
        type: 'success',
        text:
          res.updatedCount === 0
            ? `No blank hotel rows matched "${catalogItem.name}" (existing hotel overrides were preserved).`
            : `Applied "${catalogItem.name}" defaults to ${res.updatedCount} blank hotel ${
                res.updatedCount === 1 ? 'row' : 'rows'
              }.`,
      });
    } finally {
      setApplyingCatalogId(null);
    }
  };

  // Global Department Catalog Handlers
  const openAddGlobalDept = () => {
    setEditingCatalogDept(null);
    setDeptNameInput('');
    setDeptModalError(null);
    setDeptModalOpen(true);
  };

  const openRenameGlobalDept = (item: DepartmentCatalogItem) => {
    setEditingCatalogDept(item);
    setDeptNameInput(item.name);
    setDeptModalError(null);
    setDeptModalOpen(true);
  };

  const handleSaveGlobalDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingDept) return;
    setDeptModalError(null);
    setSavingDept(true);
    try {
      const res = editingCatalogDept
        ? await renameGlobalDepartment(editingCatalogDept.id, deptNameInput)
        : await addGlobalDepartment(deptNameInput);
      if (!res.ok) {
        setDeptModalError(res.error ?? 'Failed to save department.');
        return;
      }
      setDeptModalOpen(false);
      setEditingCatalogDept(null);
      setDeptNameInput('');
    } finally {
      setSavingDept(false);
    }
  };

  const handleConfirmDeleteGlobalDept = async () => {
    if (!deleteDeptTarget || deletingDept) return;
    setDeleteDeptError(null);
    setDeletingDept(true);
    try {
      const res = await deleteGlobalDepartment(deleteDeptTarget.id);
      if (!res.ok) {
        setDeleteDeptError(res.error ?? 'Failed to delete department.');
        return;
      }
      setDeleteDeptTarget(null);
    } finally {
      setDeletingDept(false);
    }
  };

  const deleteImpactStats = useMemo(() => {
    if (!deleteDeptTarget) {
      return {
        hotelCount: 0,
        staffCount: 0,
        staffZeroDeptCount: 0,
        ticketCount: 0,
      };
    }
    const matchingDepts = departments.filter(
      (d) =>
        (d.catalog_department_id !== null &&
          d.catalog_department_id !== undefined &&
          d.catalog_department_id === deleteDeptTarget.id) ||
        d.name.trim().toLowerCase() === deleteDeptTarget.name.trim().toLowerCase()
    );
    const matchingDeptIds = new Set(matchingDepts.map((d) => d.id));
    const hotelIds = new Set(matchingDepts.map((d) => d.hotel_id));
    const affectedStaff = users.filter(
      (u) =>
        (u.role === 'supervisor' || u.role === 'worker') &&
        u.assigned_departments.some((id) => matchingDeptIds.has(id))
    );
    const staffZeroDeptCount = affectedStaff.filter((u) =>
      u.assigned_departments.every((id) => matchingDeptIds.has(id))
    ).length;
    const ticketCount = tickets.filter(
      (t) => t.department_id !== null && matchingDeptIds.has(t.department_id)
    ).length;
    return {
      hotelCount: hotelIds.size,
      staffCount: affectedStaff.length,
      staffZeroDeptCount,
      ticketCount,
    };
  }, [deleteDeptTarget, departments, users, tickets]);

  // Hotel Handlers
  const openCreateHotel = () => {
    setEditingHotel(null);
    setHotelModalError(null);
    setHotelForm({
      name: '',
      address: '',
      department_access_mode: 'full',
      max_departments_limit: String(Math.min(2, Math.max(1, countableCatalogNames.length))),
      room_access_mode: 'full',
      max_rooms_limit: '25',
      rag_access_mode: 'full',
      max_rag_limit: '15',
      can_view_chat_history: false,
    });
    setHotelModalOpen(true);
  };

  const openEditHotel = (hotel: Hotel) => {
    setEditingHotel(hotel);
    setHotelModalError(null);
    const maxCatalogCount = Math.max(1, countableCatalogNames.length);
    setHotelForm({
      name: hotel.name,
      address: hotel.address ?? '',
      department_access_mode: hotel.department_access_mode,
      max_departments_limit: String(
        Math.min(maxCatalogCount, Math.max(1, hotel.max_departments_limit || 1))
      ),
      room_access_mode: hotel.room_access_mode ?? 'full',
      max_rooms_limit: String(Math.max(0, hotel.max_rooms_limit ?? 25)),
      rag_access_mode: hotel.rag_access_mode ?? 'full',
      max_rag_limit: String(Math.max(0, hotel.max_rag_limit ?? 15)),
      can_view_chat_history: Boolean(hotel.can_view_chat_history),
    });
    setHotelModalOpen(true);
  };

  const handleSaveHotel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHotel) return;
    setHotelModalError(null);
    setSavingHotel(true);

    const maxCatalogCount = Math.max(1, countableCatalogNames.length);
    const parsedMax = Math.max(
      1,
      Math.min(maxCatalogCount, parseInt(hotelForm.max_departments_limit, 10) || 1)
    );
    const allowed = [...catalogDepartmentNames];
    const maxDept =
      hotelForm.department_access_mode === 'full'
        ? countableCatalogNames.length
        : parsedMax;

    const rawRoomsLimit = parseInt(hotelForm.max_rooms_limit, 10);
    const parsedMaxRooms = Number.isFinite(rawRoomsLimit) ? Math.max(0, rawRoomsLimit) : 25;

    const rawRagLimit = parseInt(hotelForm.max_rag_limit, 10);
    const parsedMaxRag = Number.isFinite(rawRagLimit) ? Math.max(0, rawRagLimit) : 15;

    try {
      const res = editingHotel
        ? await updateHotel(editingHotel.id, {
            name: hotelForm.name.trim(),
            address: hotelForm.address.trim() || null,
            department_access_mode: hotelForm.department_access_mode,
            max_departments_limit: maxDept,
            allowed_departments: allowed,
            room_access_mode: hotelForm.room_access_mode,
            max_rooms_limit: parsedMaxRooms,
            rag_access_mode: hotelForm.rag_access_mode,
            max_rag_limit: parsedMaxRag,
            can_view_chat_history: hotelForm.can_view_chat_history,
          })
        : await createHotel({
            name: hotelForm.name.trim(),
            address: hotelForm.address.trim() || null,
            department_access_mode: hotelForm.department_access_mode,
            max_departments_limit: maxDept,
            allowed_departments: allowed,
            room_access_mode: hotelForm.room_access_mode,
            max_rooms_limit: parsedMaxRooms,
            rag_access_mode: hotelForm.rag_access_mode,
            max_rag_limit: parsedMaxRag,
            can_view_chat_history: hotelForm.can_view_chat_history,
          });

      if (!res.ok) {
        setHotelModalError(res.error ?? 'Failed to save hotel settings.');
        return;
      }
      setHotelModalOpen(false);
    } finally {
      setSavingHotel(false);
    }
  };

  const handleConfirmDeleteHotel = async () => {
    if (!deleteHotelTarget || deletingHotel) return;
    setDeletingHotel(true);
    setDeleteHotelError(null);
    try {
      const res = await deleteHotel(deleteHotelTarget.id);
      if (!res.ok) {
        setDeleteHotelError(res.error ?? 'Failed to delete hotel.');
        return;
      }
      setDeleteHotelTarget(null);
    } finally {
      setDeletingHotel(false);
    }
  };

  // Staff & Admin Handlers
  const closeAdminModal = () => {
    setAdminModalOpen(false);
    setEditingAdmin(null);
    setStaffModalError(null);
    setAdminPasswordSubmitted(false);
    setAdminForm((prev) => ({
      ...prev,
      password: '',
      confirmPassword: '',
    }));
  };

  const openCreateAdmin = () => {
    const defaultHotelId = hotels[0]?.id ?? 0;
    setEditingAdmin(null);
    setStaffModalError(null);
    setAdminPasswordSubmitted(false);
    setAdminForm({
      full_name: '',
      email: '',
      phone_number: '',
      password: '',
      confirmPassword: '',
      role: 'admin',
      hotel_id: defaultHotelId,
      assigned_departments: [],
    });
    setAdminModalOpen(true);
  };

  const openEditAdmin = (staff: StaffUser) => {
    setEditingAdmin(staff);
    setStaffModalError(null);
    setAdminPasswordSubmitted(false);
    setAdminForm({
      full_name: staff.full_name,
      email: staff.email,
      phone_number: staff.phone_number ?? '',
      password: '',
      confirmPassword: '',
      role:
        staff.role === 'supervisor' || staff.role === 'worker' || staff.role === 'reception'
          ? staff.role
          : 'admin',
      hotel_id: staff.hotel_id ?? hotels[0]?.id ?? 0,
      assigned_departments: [...staff.assigned_departments],
    });
    setAdminModalOpen(true);
  };

  const toggleStaffModalDept = (deptId: number) => {
    setAdminForm((prev) => ({
      ...prev,
      assigned_departments: prev.assigned_departments.includes(deptId)
        ? prev.assigned_departments.filter((id) => id !== deptId)
        : [...prev.assigned_departments, deptId],
    }));
    if (staffModalError) setStaffModalError(null);
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) {
      setAdminPasswordSubmitted(true);
      const passwordCheck = validatePasswordPair(
        adminForm.password,
        adminForm.confirmPassword,
        'en'
      );
      if (!passwordCheck.isValid) {
        return;
      }
    }
    if (!adminForm.hotel_id) {
      setStaffModalError('Please select a hotel for this user.');
      return;
    }
    const needsDepartment = adminForm.role === 'supervisor' || adminForm.role === 'worker';
    const selectedSupervisorExempt =
      adminForm.role === 'supervisor' &&
      adminForm.assigned_departments.some((deptId) => {
        const dept = departments.find((d) => d.id === deptId);
        return dept ? isExemptDepartment(dept) : false;
      });
    if (selectedSupervisorExempt) {
      setStaffModalError(
        'Recepcija is a system view-only department and cannot be assigned to a Supervisor.'
      );
      return;
    }
    if (needsDepartment && adminForm.assigned_departments.length === 0) {
      setStaffModalError(
        'Selecting at least one assigned department is mandatory for Supervisors and Workers.'
      );
      return;
    }

    const finalDepartments = needsDepartment ? adminForm.assigned_departments : [];
    const cleanPhone = normalizePhoneNumber(adminForm.phone_number);
    setStaffModalError(null);
    setSavingAdmin(true);
    try {
      if (editingAdmin) {
        const res = await updateUser(editingAdmin.id, {
          full_name: adminForm.full_name.trim(),
          email: adminForm.email.trim(),
          phone_number: cleanPhone,
          role: adminForm.role,
          hotel_id: adminForm.hotel_id || null,
          assigned_departments: finalDepartments,
        });
        if (res.ok) {
          const updatedName = adminForm.full_name.trim();
          closeAdminModal();
          setStaffSuccessNotice(`Updated user account for ${updatedName}.`);
        } else {
          setStaffModalError(res.error ?? 'Failed to update user account.');
        }
      } else {
        const res = await createUser({
          full_name: adminForm.full_name.trim(),
          email: adminForm.email.trim(),
          phone_number: cleanPhone,
          password: adminForm.password,
          role: adminForm.role,
          hotel_id: adminForm.hotel_id || null,
          assigned_departments: finalDepartments,
          must_change_password: true,
        });
        if (res.ok) {
          closeAdminModal();
        } else {
          setStaffModalError(res.error ?? 'Failed to create user account.');
        }
      }
    } finally {
      setSavingAdmin(false);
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
        setAccountActionError(res.error ?? 'Action failed. Please try again.');
        return;
      }
      setAccountActionTarget(null);
      if (action === 'delete') {
        setStaffSuccessNotice(`Deleted user account for ${user.full_name}.`);
      }
    } finally {
      setAccountActionBusy(false);
    }
  };

  // Ticket Handlers
  const openCreateTicket = () => {
    const defaultHotelId = hotels[0]?.id ?? 0;
    const defaultDept = departments.find((d) => d.hotel_id === defaultHotelId && d.is_active);
    setEditingTicket(null);
    setTicketModalError(null);
    setTicketForm({
      hotel_id: defaultHotelId,
      department_id: defaultDept ? String(defaultDept.id) : '',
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

  const openEditTicket = (ticket: Ticket) => {
    setEditingTicket(ticket);
    setTicketModalError(null);
    setTicketForm({
      hotel_id: ticket.hotel_id,
      department_id: ticket.department_id !== null ? String(ticket.department_id) : '',
      room_number: ticket.room_number,
      guest_language: resolveGuestLanguageOption(ticket.guest_language),
      original_guest_message: ticket.original_guest_message,
      bosnian_croatian_summary: ticket.bosnian_croatian_summary,
      priority: ticket.priority,
      status: ticket.status,
      assigned_worker_id: ticket.assigned_worker_id ?? '',
    });
    setTicketModalOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTicket) return;
    setTicketModalError(null);

    const cleanRoom = ticketForm.room_number.trim();
    if (!editingTicket && ticketModalRooms.length === 0) {
      setTicketModalError(
        'No rooms are configured for this hotel in Rooms & QR. Please add rooms before creating a ticket.'
      );
      return;
    }

    if (!cleanRoom) {
      setTicketModalError('Please select a valid room number.');
      return;
    }

    const matchedRoom = ticketModalRooms.find(
      (r) => r.room_number.trim().toLowerCase() === cleanRoom.toLowerCase()
    );
    const isKeepingUnchangedHistoricalRoom = Boolean(
      editingTicket &&
        editingTicket.hotel_id === ticketForm.hotel_id &&
        cleanRoom.toLowerCase() === editingTicket.room_number.trim().toLowerCase()
    );

    if (!matchedRoom && !isKeepingUnchangedHistoricalRoom) {
      setTicketModalError(
        'Selected room does not exist for this hotel. Please select a valid room.'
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
            hotel_id: ticketForm.hotel_id,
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
            hotel_id: ticketForm.hotel_id,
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
        setTicketModalError(res.error ?? 'Failed to save ticket.');
        return;
      }
      setTicketModalOpen(false);
    } finally {
      setSavingTicket(false);
    }
  };

  const primaryAction =
    activeTab === 'hotels' ? (
      <button
        type="button"
        onClick={openCreateHotel}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add Hotel</span>
      </button>
    ) : activeTab === 'departments' ? (
      <button
        type="button"
        onClick={openAddGlobalDept}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add Department</span>
      </button>
    ) : activeTab === 'admins' ? (
      <button
        type="button"
        onClick={openCreateAdmin}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add User</span>
      </button>
    ) : activeTab === 'tickets' ? (
      <button
        type="button"
        onClick={openCreateTicket}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>New Ticket</span>
      </button>
    ) : null;

  if (!currentUser) {
    return null;
  }

  return (
    <PortalShell
      portalTitle="Super Admin"
      roleLabel="Platform Governance"
      activeTab={activeTab}
      onSelectTab={(id) => setActiveTab(id as TabId)}
      navItems={navItems}
      activeUser={currentUser}
      breadcrumbContext="All Properties"
      primaryAction={primaryAction}
    >
      {activeTab === 'analytics' && (
        <SuperAdminStatsView
          hotels={hotels}
          departments={departments}
          users={users}
          tickets={tickets}
          roomServiceMenu={roomServiceMenu}
          rooms={rooms}
          onNavigateHotelTickets={(hotelId) => {
            setTicketFilters({
              ...DEFAULT_TICKET_FILTERS,
              hotelId: String(hotelId),
            });
            setActiveTab('tickets');
          }}
          onNavigateHotelMenu={(hotelId) => {
            setMenuFilterHotel(String(hotelId));
            setActiveTab('menu');
          }}
          onNavigateHotelRooms={(hotelId) => {
            setRoomsFilterHotel(String(hotelId));
            setActiveTab('rooms');
          }}
        />
      )}

      {activeTab === 'hotels' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Hotels, Department & Room Licensing
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage properties and set Full or Limited department and room subscription quotas enforced in Hotel Admin portals.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Property</th>
                    <th className="py-3 px-4">Department Licensing</th>
                    <th className="py-3 px-4">Room Plan &amp; Limits</th>
                    <th className="py-3 px-4">Active Departments</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hotels.map((hotel) => {
                    const hotelDepts = departments.filter((d) => d.hotel_id === hotel.id);
                    const deptQuota = computeDepartmentQuotaSummary(hotelDepts, hotel);
                    const activeDepts = hotelDepts.filter((d) => d.is_active);
                    const hotelRooms = rooms.filter((r) => r.hotel_id === hotel.id);
                    const activeRoomsCount = hotelRooms.filter((r) => r.is_active).length;
                    const roomLimitReached =
                      hotel.room_access_mode === 'limited' &&
                      activeRoomsCount >= hotel.max_rooms_limit;
                    const hotelRagEntries = ragKnowledge.filter((r) => r.hotel_id === hotel.id);
                    const ragSummary = computeRagVisibility(
                      hotelRagEntries,
                      hotel.rag_access_mode,
                      hotel.max_rag_limit
                    );
                    const historyEnabled = Boolean(hotel.can_view_chat_history);

                    return (
                      <tr key={hotel.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">{hotel.id}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{hotel.name}</span>
                            {!hotel.is_active && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                                <span>Inactive</span>
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500">{hotel.address || 'No address set'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div>
                            <span className="font-medium text-slate-900 capitalize">
                              {hotel.department_access_mode}
                            </span>
                            <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              {hotel.department_access_mode === 'full'
                                ? `All ${countableCatalogNames.length} unlocked`
                                : `${deptQuota.activeCount} / ${hotel.max_departments_limit} of ${countableCatalogNames.length}`}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            + Recepcija (System / Exempt)
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {hotel.room_access_mode === 'full' ? (
                            <div>
                              <span className="font-medium text-slate-900">Full Access</span>
                              <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                              <span className="font-mono text-slate-600 tabular-nums">
                                {activeRoomsCount} active
                              </span>
                            </div>
                          ) : (
                            <div>
                              <span className="font-medium text-slate-900">Limited</span>
                              <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                              <span
                                className={`font-mono tabular-nums ${
                                  roomLimitReached
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-slate-700'
                                }`}
                              >
                                {activeRoomsCount} / {hotel.max_rooms_limit} active rooms
                              </span>
                            </div>
                          )}
                          <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                            <span
                              className={`font-mono tabular-nums ${
                                ragSummary.limitReached
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              {hotel.rag_access_mode === 'limited'
                                ? `RAG: ${ragSummary.activeCount}/${hotel.max_rag_limit}${
                                    ragSummary.hiddenCount > 0
                                      ? ` (Hidden: ${ragSummary.hiddenCount})`
                                      : ''
                                  }`
                                : `RAG: Unlimited (${ragSummary.totalCount})`}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span
                              className={
                                historyEnabled ? 'text-emerald-700 font-medium' : 'text-slate-500'
                              }
                            >
                              {historyEnabled ? 'History: On' : 'History: Off'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {activeDepts.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {activeDepts.map((d) => (
                                <span
                                  key={d.id}
                                  className="inline-flex items-center gap-1"
                                >
                                  <span>{d.name}</span>
                                  {isExemptDepartment(d) && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                      System / Exempt
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          ) : (
                            'Pending Hotel Admin selection'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditHotel(hotel)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                              aria-label={`Edit ${hotel.name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteHotelError(null);
                                setDeleteHotelTarget(hotel);
                              }}
                              className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                              aria-label={`Delete ${hotel.name}`}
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
          </div>
        </div>
      )}

      {activeTab === 'departments' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Global Departments Catalog
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage the master list of departments and global AI routing defaults available to hotels. Renaming updates every hotel immediately; per-hotel overrides can be managed in Hotel Departments.
            </p>
          </div>

          {catalogBanner && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                catalogBanner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-teal-50 border-teal-200 text-teal-900'
              }`}
            >
              <span>{catalogBanner.text}</span>
              <button
                type="button"
                onClick={() => setCatalogBanner(null)}
                className="text-current opacity-70 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {departmentCatalog.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  {departmentCatalogLoaded
                    ? 'No departments in the global catalog yet.'
                    : 'Global department catalog has not returned any rows yet.'}
                </p>
                <button
                  type="button"
                  onClick={openAddGlobalDept}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Department</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Department Name</th>
                      <th className="py-3 px-4">Default AI Routing Hints</th>
                      <th className="py-3 px-4">Hotels Enabled / Added</th>
                      <th className="py-3 px-4">Assigned Staff</th>
                      <th className="py-3 px-4">Tickets</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {departmentCatalog.map((catalogItem) => {
                      const hotelRows = departments.filter(
                        (d) =>
                          (d.catalog_department_id !== null &&
                            d.catalog_department_id !== undefined &&
                            d.catalog_department_id === catalogItem.id) ||
                          d.name.trim().toLowerCase() === catalogItem.name.trim().toLowerCase()
                      );
                      const activeHotelCount = hotelRows.filter((d) => d.is_active).length;
                      const matchingIds = new Set(hotelRows.map((d) => d.id));
                      const assignedStaffCount = users.filter(
                        (u) =>
                          (u.role === 'supervisor' || u.role === 'worker') &&
                          u.assigned_departments.some((id) => matchingIds.has(id))
                      ).length;
                      const linkedTicketsCount = tickets.filter(
                        (t) => t.department_id !== null && matchingIds.has(t.department_id)
                      ).length;

                      const defaultDesc = normalizeDescriptionHint(catalogItem.description);
                      const defaultKeywords = normalizeRoutingKeywords(catalogItem.routing_keywords);
                      const keywordChips = parseRoutingKeywordChips(defaultKeywords);
                      const hasDefaults = Boolean(defaultDesc || keywordChips.length > 0);
                      const blankLinkedRowsCount = departments.filter(
                        (d) =>
                          d.catalog_department_id === catalogItem.id &&
                          d.description == null &&
                          d.routing_keywords == null
                      ).length;

                      const isExempt = isExemptDepartment(catalogItem);

                      return (
                        <tr key={catalogItem.id} className="hover:bg-slate-50 align-top">
                          <td className="py-3 px-4 font-mono text-slate-500 tabular-nums">
                            {catalogItem.id}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{catalogItem.name}</span>
                              {isExempt && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                  System / Exempt
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-md space-y-1.5">
                            {hasDefaults ? (
                              <>
                                {defaultDesc ? (
                                  <p className="text-slate-700 line-clamp-2 leading-relaxed">
                                    {defaultDesc}
                                  </p>
                                ) : (
                                  <span className="text-slate-400 italic block">
                                    No default description
                                  </span>
                                )}
                                {keywordChips.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {keywordChips.map((chip) => (
                                      <span
                                        key={chip}
                                        className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                                      >
                                        {chip}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400 italic">No routing hints set</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            <div>
                              {activeHotelCount} active / {hotelRows.length} total
                            </div>
                            {isExempt && (
                              <div className="text-[11px] font-sans text-teal-800 mt-0.5">
                                Exempt from hotel limits
                              </div>
                            )}
                            {blankLinkedRowsCount > 0 && (
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {blankLinkedRowsCount} blank hotel {blankLinkedRowsCount === 1 ? 'row' : 'rows'}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                            {assignedStaffCount}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                            {linkedTicketsCount}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingDefaultsCatalogId(catalogItem.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-teal-950 hover:bg-teal-50 border border-teal-200 rounded-md bg-white whitespace-nowrap shrink-0"
                                aria-label={`Edit defaults for ${catalogItem.name}`}
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>Edit Defaults</span>
                              </button>
                              <button
                                type="button"
                                disabled={!hasDefaults || applyingCatalogId !== null}
                                onClick={() => void handleApplyCatalogDefaultsFromTable(catalogItem)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-md bg-white disabled:opacity-40 whitespace-nowrap shrink-0"
                                title="Fill blank hotel department rows matching this catalog item without overwriting existing overrides"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>
                                  {applyingCatalogId === catalogItem.id
                                    ? 'Applying...'
                                    : 'Apply defaults to blank hotel rows'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={isExempt}
                                onClick={() => openRenameGlobalDept(catalogItem)}
                                title={
                                  isExempt
                                    ? 'Built-in System / Exempt department name is protected'
                                    : undefined
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-md bg-white disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                aria-label={`Edit ${catalogItem.name}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit Name</span>
                              </button>
                              <button
                                type="button"
                                disabled={isExempt}
                                onClick={() => {
                                  setDeleteDeptError(null);
                                  setDeleteDeptTarget(catalogItem);
                                }}
                                title={
                                  isExempt
                                    ? 'Built-in System / Exempt department cannot be deleted'
                                    : undefined
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-red-700 hover:text-red-800 border border-red-200 rounded-md bg-white disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                aria-label={`Delete ${catalogItem.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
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

      {activeTab === 'hotel-departments' && (
        <HotelDepartmentsOverridesView
          hotels={hotels}
          departments={departments}
          departmentCatalog={departmentCatalog}
          onSaveDepartmentHints={updateDepartmentRoutingHints}
        />
      )}

      {activeTab === 'rooms' && (
        <RoomsManagementView
          hotels={hotels}
          rooms={rooms}
          hotelFilter={roomsFilterHotel}
          onHotelFilterChange={setRoomsFilterHotel}
          locale="en"
          onCreateRoom={createRoom}
          onCreateRoomRange={createRoomRange}
          onToggleRoomActive={toggleRoomActive}
          onDeleteRoom={deleteRoom}
        />
      )}

      {activeTab === 'admins' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900">
                Staff & Hotel Admin Accounts
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Provision, edit, and remove Hotel Admins, Supervisors, Workers, and Reception (view-only) accounts across all properties.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search name, email, or phone..."
                  aria-label="Search staff by name, email, or phone number"
                  className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
                {staffSearch && (
                  <button
                    type="button"
                    onClick={() => setStaffSearch('')}
                    aria-label="Clear staff search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <select
                value={staffFilterHotel}
                onChange={(e) => setStaffFilterHotel(e.target.value)}
                aria-label="Filter staff by hotel"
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
                value={staffFilterRole}
                onChange={(e) => setStaffFilterRole(e.target.value)}
                aria-label="Filter staff by role"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">All Roles</option>
                <option value="admin">Hotel Admin</option>
                <option value="supervisor">Supervisor</option>
                <option value="worker">Worker</option>
                <option value="reception">Reception (View-Only Front Desk)</option>
              </select>
              <select
                value={staffFilterStatus}
                onChange={(e) => setStaffFilterStatus(e.target.value)}
                aria-label="Filter staff by status"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="deactivated">Deactivated</option>
              </select>
            </div>
          </div>

          {staffSuccessNotice && (
            <div className="p-3 rounded-lg border text-xs flex items-center justify-between gap-3 bg-teal-50 border-teal-200 text-teal-900">
              <span>{staffSuccessNotice}</span>
              <button
                type="button"
                onClick={() => setStaffSuccessNotice(null)}
                className="text-current opacity-70 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {managedStaff.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No staff or admin accounts match your current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Assigned Hotel</th>
                      <th className="py-3 px-4">Assigned Department(s)</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {managedStaff.map((staff) => (
                      <tr
                        key={staff.id}
                        className="hover:bg-slate-50"
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {staff.full_name}
                          </div>
                          <div className="font-mono text-slate-500">{staff.email}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {staff.phone_number || '—'}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {staff.role === 'admin'
                            ? 'Hotel Admin'
                            : staff.role === 'reception'
                            ? 'Reception (View-Only Front Desk)'
                            : staff.role === 'supervisor'
                            ? 'Supervisor'
                            : 'Worker'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <AccountStatusText status={staff.account_status} locale="en" />
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {hotels.find((h) => h.id === staff.hotel_id)?.name ??
                            (staff.hotel_id ? `Hotel #${staff.hotel_id}` : 'Unassigned')}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {staff.role === 'admin'
                            ? 'All property departments'
                            : staff.role === 'reception'
                            ? 'View-only front desk (no department)'
                            : staff.assigned_departments
                                .map((id) => departments.find((d) => d.id === id)?.name ?? `#${id}`)
                                .join(' · ') || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(staff.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {staff.account_status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => openAccountActionModal(staff, 'deactivate')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-white hover:bg-amber-50 border border-slate-200 rounded-md"
                                aria-label={`Deactivate ${staff.full_name}`}
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Deactivate</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openAccountActionModal(staff, 'reactivate')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 bg-white hover:bg-emerald-50 border border-slate-200 rounded-md"
                                aria-label={`Reactivate ${staff.full_name}`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reactivate</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditAdmin(staff)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                              aria-label={`Edit ${staff.full_name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAccountActionModal(staff, 'delete')}
                              className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                              aria-label={`Delete ${staff.full_name}`}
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

      {activeTab === 'tickets' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Global Ticket Operations
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              View, create, edit, and delete tickets across all properties.
            </p>
          </div>

          <TicketFilterBar
            filters={ticketFilters}
            onChange={setTicketFilters}
            onReset={() => setTicketFilters(DEFAULT_TICKET_FILTERS)}
            totalCount={tickets.length}
            filteredCount={filteredTickets.length}
            locale="en"
            hotels={hotels}
            departmentOptions={ticketFilterDepartments}
            includeUnroutedOption={ticketFilterIncludeUnrouted}
            roomOptions={ticketFilterRooms}
            workerOptions={ticketFilterWorkers}
          />

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {tickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No tickets found on the platform yet.
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  No tickets match the current search or filter criteria.
                </p>
                <button
                  type="button"
                  onClick={() => setTicketFilters(DEFAULT_TICKET_FILTERS)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Filters</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-3 px-4 whitespace-nowrap">Ticket Number</th>
                      <th className="py-3 px-4">Hotel / Dept</th>
                      <th className="py-3 px-4">Room</th>
                      <th className="py-3 px-4">Bosnian/Croatian Summary</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Assigned Worker</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTickets.map((t) => {
                      const workerPool =
                        t.department_id !== null
                          ? users.filter(
                              (u) =>
                                u.role === 'worker' &&
                                u.hotel_id === t.hotel_id &&
                                u.account_status === 'active' &&
                                u.assigned_departments.includes(t.department_id!)
                            )
                          : [];
                      const assignedOutsidePool =
                        t.assigned_worker_id &&
                        !workerPool.some((w) => w.id === t.assigned_worker_id)
                          ? users.find((u) => u.id === t.assigned_worker_id) ?? null
                          : null;

                      return (
                        <tr key={t.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatTicketNumber(t.ticket_number)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {hotels.find((h) => h.id === t.hotel_id)?.name ?? `Hotel #${t.hotel_id}`}
                            </div>
                            <div className="text-slate-500">
                              {departments.find((d) => d.id === t.department_id)?.name ??
                                (t.department_id ? `Dept #${t.department_id}` : 'Unrouted')}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                            {t.room_number}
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
                            {(noteCountByTicketId.get(t.id) ?? 0) > 0 && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailTicketId(t.id)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded whitespace-nowrap"
                                >
                                  <MessageSquareText className="w-3 h-3" />
                                  <span>Notes ({noteCountByTicketId.get(t.id)})</span>
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <TicketPriorityText priority={t.priority} />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <TicketStatusText status={t.status} />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <select
                              value={t.assigned_worker_id ?? ''}
                              onChange={(e) => void assignTicket(t.id, e.target.value || null)}
                              aria-label={`Assign worker to ticket ${t.id}`}
                              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                            >
                              <option value="">Unassigned</option>
                              {assignedOutsidePool && (
                                <option value={assignedOutsidePool.id}>
                                  {assignedOutsidePool.full_name}
                                </option>
                              )}
                              {workerPool.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.full_name}
                                </option>
                              ))}
                            </select>
                            {t.department_id === null ? (
                              <div className="text-[11px] text-slate-500 mt-1">
                                No department selected
                              </div>
                            ) : workerPool.length === 0 ? (
                              <div className="text-[11px] text-slate-500 mt-1">
                                No workers assigned to this department
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailTicketId(t.id)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                                aria-label={`View ticket notes for ${formatTicketNumber(t.ticket_number)}`}
                                title="Ticket details & notes"
                              >
                                <MessageSquareText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditTicket(t)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                                aria-label={`Edit ticket ${t.id}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteTicket(t.id)}
                                className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                                aria-label={`Delete ticket ${t.id}`}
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

      {activeTab === 'menu' && (
        <SuperAdminMenuView
          hotels={hotels}
          roomServiceMenu={roomServiceMenu}
          hotelFilter={menuFilterHotel}
          onHotelFilterChange={setMenuFilterHotel}
        />
      )}

      {activeTab === 'audit' && (
        <AuditHistoryView
          logs={auditLogs}
          title="Global Platform Audit History"
          subtitle="Complete immutable audit stream across all hotels, staff accounts, tickets, and configurations."
          showHotelColumn
        />
      )}

      {/* Hotel Modal */}
      {hotelModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingHotel ? 'Edit Hotel & Licensing' : 'Create Hotel'}
              </h2>
              <button type="button" onClick={() => setHotelModalOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveHotel} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Hotel Name</label>
                <input
                  type="text"
                  required
                  value={hotelForm.name}
                  onChange={(e) => setHotelForm({ ...hotelForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={hotelForm.address}
                  onChange={(e) => setHotelForm({ ...hotelForm, address: e.target.value })}
                  placeholder="Optional street and city address"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <label className="block font-semibold text-slate-900">Department Access Mode</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, department_access_mode: 'full' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.department_access_mode === 'full'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Full Access
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, department_access_mode: 'limited' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.department_access_mode === 'limited'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Limited Access
                  </button>
                </div>

                {hotelForm.department_access_mode === 'limited' && (() => {
                  const editingDeptQuota = editingHotel
                    ? computeDepartmentQuotaSummary(
                        departments.filter((d) => d.hotel_id === editingHotel.id),
                        editingHotel
                      )
                    : null;
                  const currentActiveCountable = editingDeptQuota?.activeCount ?? 0;
                  const parsedDeptLimit = parseInt(hotelForm.max_departments_limit, 10);
                  const willDeactivateDepts =
                    editingHotel !== null &&
                    Number.isFinite(parsedDeptLimit) &&
                    parsedDeptLimit >= 1 &&
                    parsedDeptLimit < currentActiveCountable;

                  return (
                    <div className="space-y-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Maximum Active Billable Departments Limit
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, countableCatalogNames.length)}
                            required
                            value={hotelForm.max_departments_limit}
                            onChange={(e) =>
                              setHotelForm({ ...hotelForm, max_departments_limit: e.target.value })
                            }
                            className="w-28 px-3 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        {editingHotel && (
                          <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                            Currently {currentActiveCountable} billable active
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Built-in <strong>Recepcija</strong> is always enabled and exempt from this limit. Hotel Admin can choose up to this limit from:{' '}
                        {countableCatalogNames.length > 0
                          ? countableCatalogNames.join(', ')
                          : 'No billable catalog departments configured yet'}
                        .
                      </p>
                      {willDeactivateDepts && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                          Lowering the limit below {currentActiveCountable} will set excess billable departments to inactive while keeping Recepcija active.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <label className="block font-semibold text-slate-900">Room Access Mode</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, room_access_mode: 'full' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.room_access_mode === 'full'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Full Access
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, room_access_mode: 'limited' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.room_access_mode === 'limited'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Limited Access
                  </button>
                </div>

                {hotelForm.room_access_mode === 'limited' && (() => {
                  const currentActiveRooms = editingHotel
                    ? rooms.filter((r) => r.hotel_id === editingHotel.id && r.is_active).length
                    : 0;
                  const parsedLimit = parseInt(hotelForm.max_rooms_limit, 10);
                  const willDeactivate =
                    editingHotel !== null &&
                    Number.isFinite(parsedLimit) &&
                    parsedLimit >= 0 &&
                    parsedLimit < currentActiveRooms;

                  return (
                    <div className="space-y-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Maximum Active Rooms Limit
                          </label>
                          <input
                            type="number"
                            min={0}
                            required
                            value={hotelForm.max_rooms_limit}
                            onChange={(e) =>
                              setHotelForm({ ...hotelForm, max_rooms_limit: e.target.value })
                            }
                            className="w-28 px-3 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        {editingHotel && (
                          <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                            Currently {currentActiveRooms} active rooms
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Hotel Admin cannot add new active rooms or reactivate inactive rooms once active rooms reach this limit.
                      </p>
                      {willDeactivate && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                          Lowering the limit below {currentActiveRooms} will automatically set excess rooms to inactive and refresh the rooms list.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <label className="block font-semibold text-slate-900">
                  RAG Baza znanja Access Mode
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, rag_access_mode: 'full' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.rag_access_mode === 'full'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Full Access (Unlimited)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHotelForm({ ...hotelForm, rag_access_mode: 'limited' })
                    }
                    className={`py-2 px-3 font-medium rounded-md ${
                      hotelForm.rag_access_mode === 'limited'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Limited Access
                  </button>
                </div>

                {hotelForm.rag_access_mode === 'limited' && (() => {
                  const hotelRagRows = editingHotel
                    ? ragKnowledge.filter((r) => r.hotel_id === editingHotel.id)
                    : [];
                  const currentRagSummary = editingHotel
                    ? computeRagVisibility(
                        hotelRagRows,
                        editingHotel.rag_access_mode,
                        editingHotel.max_rag_limit
                      )
                    : null;
                  const totalRagCount = hotelRagRows.length;
                  const parsedRagLimit = parseInt(hotelForm.max_rag_limit, 10);
                  const belowCurrent =
                    editingHotel !== null &&
                    Number.isFinite(parsedRagLimit) &&
                    parsedRagLimit >= 0 &&
                    parsedRagLimit < totalRagCount;
                  const willRestore =
                    editingHotel !== null &&
                    currentRagSummary !== null &&
                    currentRagSummary.hiddenCount > 0 &&
                    Number.isFinite(parsedRagLimit) &&
                    parsedRagLimit > currentRagSummary.activeCount;

                  return (
                    <div className="space-y-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            Maximum RAG Knowledge Entries
                          </label>
                          <input
                            type="number"
                            min={0}
                            required
                            value={hotelForm.max_rag_limit}
                            onChange={(e) =>
                              setHotelForm({ ...hotelForm, max_rag_limit: e.target.value })
                            }
                            className="w-28 px-3 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        {editingHotel && currentRagSummary && (
                          <div className="text-right text-[11px] font-mono text-slate-600 tabular-nums space-y-0.5">
                            <div>
                              Active: <span className="font-semibold text-slate-900">{currentRagSummary.activeCount}</span>{' '}
                              / Hidden: <span className="font-semibold text-amber-800">{currentRagSummary.hiddenCount}</span>
                            </div>
                            <div className="text-slate-500">
                              {totalRagCount} total stored
                            </div>
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Hotel Admin cannot add new knowledge base articles once active entries reach this limit. Editing and deleting visible entries remain enabled.
                      </p>
                      {belowCurrent && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                          Saving limit {parsedRagLimit} keeps {parsedRagLimit} entries active and hides {totalRagCount - parsedRagLimit} excess entries (preserved in the database until the limit is raised).
                        </p>
                      )}
                      {willRestore && (
                        <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-2">
                          Raising the limit will automatically restore hidden entries up to {parsedRagLimit} active articles.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <span className="block font-semibold text-slate-900">Chat History Access</span>
                <label className="flex items-start justify-between gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="font-medium text-slate-900">
                      Allow Admin to view &amp; download room chat history
                    </div>
                    <p className="text-[11px] text-slate-600">
                      When disabled, Hotel Admin sees Room Chat History locked and cannot query or export room transcripts.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={hotelForm.can_view_chat_history}
                    onChange={(e) =>
                      setHotelForm({
                        ...hotelForm,
                        can_view_chat_history: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-950 focus:ring-teal-900/20 shrink-0"
                  />
                </label>
              </div>

              {hotelModalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {hotelModalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingHotel}
                  onClick={() => setHotelModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingHotel}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingHotel ? 'Saving...' : editingHotel ? 'Save Changes' : 'Create Hotel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff & Admin Modal */}
      {adminModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingAdmin
                  ? 'Edit User Account'
                  : adminForm.role === 'admin'
                  ? 'Create Hotel Admin'
                  : 'Create User Account'}
              </h2>
              <button
                type="button"
                onClick={closeAdminModal}
                aria-label="Close modal"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAdmin} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={adminForm.full_name}
                  onChange={(e) => setAdminForm({ ...adminForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={adminForm.email}
                  onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Phone Number <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="tel"
                  value={adminForm.phone_number}
                  onChange={(e) => setAdminForm({ ...adminForm, phone_number: e.target.value })}
                  placeholder="+387 61 000 000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              {!editingAdmin && (
                <TemporaryPasswordFields
                  idPrefix="superadmin-user"
                  locale="en"
                  email={adminForm.email}
                  password={adminForm.password}
                  confirmPassword={adminForm.confirmPassword}
                  onPasswordChange={(val) =>
                    setAdminForm((prev) => ({ ...prev, password: val }))
                  }
                  onConfirmPasswordChange={(val) =>
                    setAdminForm((prev) => ({ ...prev, confirmPassword: val }))
                  }
                  submitAttempted={adminPasswordSubmitted}
                  disabled={savingAdmin}
                  helperNote={
                    adminForm.role === 'admin'
                      ? 'This Hotel Admin will be forced to set a new personal password on first sign-in.'
                      : adminForm.role === 'supervisor'
                      ? 'This Supervisor will be forced to set a new personal password on first sign-in.'
                      : adminForm.role === 'reception'
                      ? 'This view-only front-desk account (reception) will be forced to set a new personal password on first sign-in.'
                      : 'This Worker will be forced to set a new personal password on first sign-in.'
                  }
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={adminForm.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as
                        | 'admin'
                        | 'supervisor'
                        | 'worker'
                        | 'reception';
                      const nextDepartments =
                        nextRole === 'admin' || nextRole === 'reception'
                          ? []
                          : nextRole === 'supervisor'
                          ? adminForm.assigned_departments.filter((deptId) => {
                              const dept = departments.find((d) => d.id === deptId);
                              return dept ? !isExemptDepartment(dept) : true;
                            })
                          : adminForm.assigned_departments;
                      setAdminForm({
                        ...adminForm,
                        role: nextRole,
                        assigned_departments: nextDepartments,
                      });
                      setStaffModalError(null);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="admin">Hotel Admin</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="worker">Worker</option>
                    <option value="reception">Reception (View-Only Front Desk)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assigned Hotel</label>
                  <select
                    value={adminForm.hotel_id}
                    onChange={(e) => {
                      setAdminForm({
                        ...adminForm,
                        hotel_id: Number(e.target.value),
                        assigned_departments: [],
                      });
                      setStaffModalError(null);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {hotels.length === 0 && <option value={0}>No hotels available</option>}
                    {hotels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {adminForm.role === 'reception' && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                  <strong>View-only front-desk account (reception):</strong> Scoped to the selected hotel only. No department, worker queue, or ticket-assignment permission is assigned, and tickets cannot be created, edited, or changed.
                </div>
              )}

              {(adminForm.role === 'supervisor' || adminForm.role === 'worker') && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">
                    Assigned Department(s) <span className="text-red-700">(Required)</span>
                  </label>
                  {staffModalDepartments.length === 0 ? (
                    <p className="text-xs text-amber-800 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      {adminForm.role === 'supervisor'
                        ? 'This hotel does not have any active operational departments available for a Supervisor (Recepcija is excluded and cannot have a supervisor).'
                        : 'This hotel does not have any active departments in the database yet.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      {staffModalDepartments.map((d) => (
                        <label key={d.id} className="flex items-center gap-2 text-slate-800">
                          <input
                            type="checkbox"
                            checked={adminForm.assigned_departments.includes(d.id)}
                            onChange={() => toggleStaffModalDept(d.id)}
                          />
                          <span>{d.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {staffModalError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {staffModalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={closeAdminModal} className="px-4 py-2 text-slate-600">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    savingAdmin ||
                    ((adminForm.role === 'supervisor' || adminForm.role === 'worker') &&
                      staffModalDepartments.length === 0)
                  }
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-60"
                >
                  {savingAdmin ? 'Creating...' : editingAdmin ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Ticket Modal */}
      {ticketModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {editingTicket ? 'Edit Ticket' : 'Create Platform Ticket'}
                </h2>
                {editingTicket && (
                  <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                    Ticket Number: {formatTicketNumber(editingTicket.ticket_number)}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setTicketModalOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTicket} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Hotel</label>
                  <select
                    value={ticketForm.hotel_id}
                    onChange={(e) => {
                      const nextHotelId = Number(e.target.value);
                      const firstDept = departments.find(
                        (d) => d.hotel_id === nextHotelId && d.is_active
                      );
                      setTicketModalError(null);
                      setTicketForm({
                        ...ticketForm,
                        hotel_id: nextHotelId,
                        department_id: firstDept ? String(firstDept.id) : '',
                        room_number: '',
                        assigned_worker_id: '',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {hotels.length === 0 && <option value={0}>No hotels available</option>}
                    {hotels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department</label>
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
                    <option value="">Unrouted</option>
                    {ticketModalDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {!editingTicket && ticketModalRooms.length === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      This hotel has no configured rooms yet. Add rooms in the Rooms tab before creating a ticket.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketModalOpen(false);
                      setRoomsFilterHotel(String(ticketForm.hotel_id));
                      setActiveTab('rooms');
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-amber-900 text-white rounded-md hover:bg-amber-800 whitespace-nowrap shrink-0"
                  >
                    Add Rooms
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Room Number</label>
                  <RoomSelector
                    rooms={ticketModalRooms}
                    value={ticketForm.room_number}
                    onChange={(val) => {
                      setTicketForm({ ...ticketForm, room_number: val });
                      if (ticketModalError) setTicketModalError(null);
                    }}
                    locale="en"
                    historicalFallbackRoom={
                      editingTicket && editingTicket.hotel_id === ticketForm.hotel_id
                        ? editingTicket.room_number
                        : null
                    }
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value as TicketPriority })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={ticketForm.status}
                    onChange={(e) => setTicketForm({ ...ticketForm, status: e.target.value as TicketStatus })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assign Worker</label>
                  <select
                    value={ticketForm.assigned_worker_id}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, assigned_worker_id: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Unassigned</option>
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
                      Select a department to view assigned workers.
                    </p>
                  ) : ticketModalWorkers.length === 0 ? (
                    <p className="text-[11px] text-slate-500 mt-1">
                      No workers assigned to this department.
                    </p>
                  ) : null}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Bosnian/Croatian Summary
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
                  <label className="block font-medium text-slate-700 mb-1">Guest Language</label>
                  <GuestLanguageSelector
                    value={ticketForm.guest_language}
                    onChange={(val) => setTicketForm({ ...ticketForm, guest_language: val })}
                    locale="en"
                    disabled={savingTicket}
                    historicalFallbackLanguage={editingTicket?.guest_language ?? null}
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    Original Guest Message
                  </label>
                  <input
                    type="text"
                    value={ticketForm.original_guest_message}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, original_guest_message: e.target.value })
                    }
                    placeholder="Defaults to summary if created internally"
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
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTicket || (!editingTicket && ticketModalRooms.length === 0)}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingTicket ? 'Saving...' : editingTicket ? 'Save Ticket' : 'Create Ticket'}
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
        hotelName={
          accountActionTarget?.user.hotel_id
            ? hotels.find((h) => h.id === accountActionTarget.user.hotel_id)?.name ?? null
            : null
        }
        locale="en"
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

      {/* Global Department Add / Rename Modal */}
      {deptModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingCatalogDept ? 'Rename Global Department' : 'Add Global Department'}
              </h2>
              <button
                type="button"
                disabled={savingDept}
                onClick={() => setDeptModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGlobalDept} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Department Name
                </label>
                <input
                  type="text"
                  required
                  value={deptNameInput}
                  onChange={(e) => setDeptNameInput(e.target.value)}
                  placeholder="e.g. Housekeeping, Wellness & Spa, Reception"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  {editingCatalogDept
                    ? 'Renaming updates this department across all hotels, staff portals, and tickets without changing active status, limits, or historical links.'
                    : 'Adding a department makes it available in Hotel Admin portals so hotels can enable it within their plan limits without auto-activating it everywhere.'}
                </p>
              </div>
              {deptModalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {deptModalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingDept}
                  onClick={() => setDeptModalOpen(false)}
                  className="px-4 py-2 text-slate-600 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDept}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingDept
                    ? 'Saving...'
                    : editingCatalogDept
                    ? 'Save Name'
                    : 'Add Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Department Mandatory Delete Impact Warning Modal */}
      {deleteDeptTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-red-700">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Delete Global Department
                </h2>
              </div>
              <button
                type="button"
                disabled={deletingDept}
                onClick={() => {
                  setDeleteDeptTarget(null);
                  setDeleteDeptError(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 space-y-2">
              <p className="font-semibold">
                Are you sure you want to permanently delete &ldquo;{deleteDeptTarget.name}&rdquo;?
              </p>
              <p>
                Deleting this department will remove it from every hotel that has it and revoke supervisor and worker access to this department across those hotels.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                <div className="text-slate-500">Hotels affected</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {deleteImpactStats.hotelCount}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Supervisors &amp; Workers revoked</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {deleteImpactStats.staffCount}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Staff left with 0 departments</div>
                <div
                  className={`font-mono font-semibold text-sm tabular-nums mt-0.5 ${
                    deleteImpactStats.staffZeroDeptCount > 0
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  }`}
                >
                  {deleteImpactStats.staffZeroDeptCount}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Tickets to become unrouted</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {deleteImpactStats.ticketCount}
                </div>
              </div>
            </div>

            {deleteDeptError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {deleteDeptError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 text-xs">
              <button
                type="button"
                disabled={deletingDept}
                onClick={() => {
                  setDeleteDeptTarget(null);
                  setDeleteDeptError(null);
                }}
                className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingDept}
                onClick={() => void handleConfirmDeleteGlobalDept()}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                {deletingDept ? 'Deleting...' : 'Confirm & Delete Department'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hotel Permanent Delete Confirmation Modal */}
      {deleteHotelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-red-700">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Delete Hotel
                </h2>
              </div>
              <button
                type="button"
                disabled={deletingHotel}
                onClick={() => {
                  setDeleteHotelTarget(null);
                  setDeleteHotelError(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 space-y-2">
              <p className="font-semibold">
                Are you sure you want to permanently delete &ldquo;{deleteHotelTarget.name}&rdquo;?
              </p>
              <p>
                This will remove the hotel and its associated staff accounts, rooms, QR links, departments, tickets, and knowledge base records. This action cannot be undone.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                <div className="text-slate-500">Staff accounts</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {users.filter((u) => u.hotel_id === deleteHotelTarget.id && u.role !== 'superadmin').length}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Rooms</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {rooms.filter((r) => r.hotel_id === deleteHotelTarget.id).length}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Tickets</div>
                <div className="font-mono font-semibold text-slate-900 text-sm tabular-nums mt-0.5">
                  {tickets.filter((t) => t.hotel_id === deleteHotelTarget.id).length}
                </div>
              </div>
            </div>

            {deleteHotelError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {deleteHotelError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 text-xs">
              <button
                type="button"
                disabled={deletingHotel}
                onClick={() => {
                  setDeleteHotelTarget(null);
                  setDeleteHotelError(null);
                }}
                className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingHotel}
                onClick={() => void handleConfirmDeleteHotel()}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                {deletingHotel ? 'Deleting...' : 'Confirm & Delete Hotel'}
              </button>
            </div>
          </div>
        </div>
      )}
      <CatalogDefaultsDrawer
        open={editingDefaultsCatalogItem !== null}
        catalogItem={editingDefaultsCatalogItem}
        blankHotelRowsCount={editingDefaultsRowStats.blankCount}
        totalLinkedHotelRowsCount={editingDefaultsRowStats.totalLinkedCount}
        onClose={() => setEditingDefaultsCatalogId(null)}
        onSaveDefaults={updateGlobalDepartmentDefaults}
        onApplyDefaultsToBlankRows={applyCatalogDefaultsToBlankHotelDepartments}
      />

      <TicketDetailNotesModal
        open={detailTicket !== null}
        ticket={detailTicket}
        notes={detailTicketNotes}
        users={users}
        departmentLabel={
          detailTicket
            ? departments.find((d) => d.id === detailTicket.department_id)?.name ??
              (detailTicket.department_id ? `Dept #${detailTicket.department_id}` : 'Unrouted')
            : ''
        }
        hotelLabel={
          detailTicket
            ? hotels.find((h) => h.id === detailTicket.hotel_id)?.name ??
              `Hotel #${detailTicket.hotel_id}`
            : null
        }
        locale="en"
        canAddNote
        onClose={() => setDetailTicketId(null)}
        onFetchNotes={fetchTicketNotes}
        onAddNote={(ticket, noteText) => addTicketNote({ ticket, noteText })}
      />
    </PortalShell>
  );
}
