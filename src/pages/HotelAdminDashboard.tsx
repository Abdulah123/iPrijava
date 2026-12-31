import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  ClipboardList,
  Edit3,
  History,
  Layers,
  Lock,
  MessageSquareText,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  AccountActionConfirmModal,
  AccountStatusText,
  type AccountActionType,
} from '../components/AccountStatusComponents';
import { AuditHistoryView } from '../components/AuditHistoryView';
import { GuestLanguageSelector } from '../components/GuestLanguageSelector';
import { HotelAdminAnalyticsView } from '../components/HotelAdminAnalyticsView';
import { HotelAdminChatHistoryView } from '../components/HotelAdminChatHistoryView';
import { HotelStatutoryDocumentsSection } from '../components/HotelStatutoryDocumentsSection';
import { validatePasswordPair } from '../components/PasswordConfirmFields';
import { PortalShell, type NavItem } from '../components/PortalShell';
import { RoomSelector } from '../components/RoomSelector';
import { RoomsManagementView } from '../components/RoomsManagementView';
import { TemporaryPasswordFields } from '../components/TemporaryPasswordFields';
import { TicketDetailNotesModal } from '../components/TicketDetailNotesModal';
import { TicketFilterBar } from '../components/TicketFilterBar';
import { TicketPriorityText, TicketStatusText } from '../components/TicketStatusText';
import { useApp } from '../context/AppContext';
import {
  computeDepartmentQuotaSummary,
  isExemptDepartment,
  isReceptionDepartmentName,
  SYSTEM_RECEPTION_DEPARTMENT_NAME,
} from '../lib/departmentLimits';
import {
  displayDepartmentNameBs,
  displayGuestLanguageBs,
  displayRoleBs,
  formatDateBs,
  resolveGuestLanguageOption,
  translateErrorToBs,
} from '../lib/i18nBs';
import { computeRagVisibility } from '../lib/ragLimits';
import { matchesStaffSearch, normalizePhoneNumber } from '../lib/staffSearch';
import {
  DEFAULT_TICKET_FILTERS,
  filterTicketsList,
  formatTicketNumber,
  type TicketFilterValues,
} from '../lib/ticketFilters';
import {
  STANDARD_DEPARTMENTS,
  type HotelRagKnowledge,
  type StaffUser,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
} from '../types/iprijava';

type TabId =
  | 'analytics'
  | 'rooms'
  | 'staff'
  | 'departments'
  | 'rag'
  | 'tickets'
  | 'chat-history'
  | 'audit';

const VALID_ADMIN_TABS: readonly TabId[] = [
  'analytics',
  'rooms',
  'staff',
  'departments',
  'rag',
  'tickets',
  'chat-history',
  'audit',
];

export function HotelAdminDashboard() {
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
    envConfig,
    currentUser,
    toggleHotelDepartment,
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
    createRagEntry,
    updateRagEntry,
    deleteRagEntry,
    createRoom,
    createRoomRange,
    toggleRoomActive,
    deleteRoom,
    fetchRoomChatMessages,
    recordAuditEvent,
    refreshAuditLogs,
  } = useApp();

  const activeUserHotelId = currentUser?.hotel_id ?? null;

  const hotel = useMemo(
    () => hotels.find((h) => h.id === activeUserHotelId) ?? hotels[0],
    [hotels, activeUserHotelId]
  );

  const hotelId = hotel?.id ?? 0;

  const hotelDepartments = useMemo(
    () => departments.filter((d) => d.hotel_id === hotelId),
    [departments, hotelId]
  );

  const activeHotelDepartments = useMemo(
    () => hotelDepartments.filter((d) => d.is_active),
    [hotelDepartments]
  );

  const activeDeptIdSet = useMemo(
    () => new Set(activeHotelDepartments.map((d) => d.id)),
    [activeHotelDepartments]
  );

  const deptQuota = useMemo(
    () => computeDepartmentQuotaSummary(hotelDepartments, hotel),
    [hotelDepartments, hotel]
  );

  const countableCatalogCount = useMemo(() => {
    const base = departmentCatalogLoaded
      ? departmentCatalog.map((d) => d.name)
      : [...STANDARD_DEPARTMENTS];
    return base.filter((name) => !isReceptionDepartmentName(name)).length;
  }, [departmentCatalog, departmentCatalogLoaded]);

  const deptProgressWidthClass = (() => {
    const p = deptQuota.percentUsed;
    if (p <= 0) return 'w-0';
    if (p <= 10) return 'w-[10%]';
    if (p <= 20) return 'w-[20%]';
    if (p <= 30) return 'w-[30%]';
    if (p <= 40) return 'w-[40%]';
    if (p <= 50) return 'w-1/2';
    if (p <= 60) return 'w-[60%]';
    if (p <= 70) return 'w-[70%]';
    if (p <= 80) return 'w-[80%]';
    if (p <= 90) return 'w-[90%]';
    if (p < 100) return 'w-[95%]';
    return 'w-full';
  })();

  const departmentCatalogEntries = useMemo(() => {
    const base: Array<{
      catalogId: number | null;
      name: string;
      counts_toward_limit?: boolean;
      is_system_default?: boolean;
    }> = departmentCatalogLoaded
      ? departmentCatalog.map((d) => ({
          catalogId: d.id,
          name: d.name,
          counts_toward_limit: d.counts_toward_limit,
          is_system_default: d.is_system_default,
        }))
      : STANDARD_DEPARTMENTS.map((name) => ({
          catalogId: null,
          name,
          counts_toward_limit: !isReceptionDepartmentName(name),
          is_system_default: isReceptionDepartmentName(name),
        }));
    const seenIds = new Set(
      base.map((e) => e.catalogId).filter((id): id is number => id !== null)
    );
    const seenNames = new Set(base.map((e) => e.name.trim().toLowerCase()));
    const combined = [...base];
    for (const hd of hotelDepartments) {
      const trimmed = hd.name.trim();
      const matchedById =
        hd.catalog_department_id !== null &&
        hd.catalog_department_id !== undefined &&
        seenIds.has(hd.catalog_department_id);
      if (!matchedById && trimmed && !seenNames.has(trimmed.toLowerCase())) {
        seenNames.add(trimmed.toLowerCase());
        if (hd.catalog_department_id !== null && hd.catalog_department_id !== undefined) {
          seenIds.add(hd.catalog_department_id);
        }
        combined.push({
          catalogId: hd.catalog_department_id ?? null,
          name: trimmed,
          counts_toward_limit: hd.counts_toward_limit,
          is_system_default: hd.is_system_default,
        });
      }
    }
    if (!combined.some((e) => isReceptionDepartmentName(e.name))) {
      combined.push({
        catalogId: null,
        name: SYSTEM_RECEPTION_DEPARTMENT_NAME,
        counts_toward_limit: false,
        is_system_default: true,
      });
    }
    return combined;
  }, [departmentCatalog, departmentCatalogLoaded, hotelDepartments]);

  const hotelTickets = useMemo(
    () => tickets.filter((t) => t.hotel_id === hotelId),
    [tickets, hotelId]
  );

  const hotelRooms = useMemo(
    () => rooms.filter((r) => r.hotel_id === hotelId),
    [rooms, hotelId]
  );

  const hotelStaff = useMemo(
    () =>
      users.filter(
        (u) =>
          u.hotel_id === hotelId &&
          u.account_status !== 'deleted' &&
          (u.role === 'supervisor' || u.role === 'worker' || u.role === 'reception')
      ),
    [users, hotelId]
  );

  const [staffSearch, setStaffSearch] = useState('');

  const filteredHotelStaff = useMemo(
    () => hotelStaff.filter((s) => matchesStaffSearch(s, staffSearch)),
    [hotelStaff, staffSearch]
  );

  const staffWithoutActiveDept = useMemo(
    () =>
      hotelStaff.filter(
        (s) =>
          (s.role === 'supervisor' || s.role === 'worker') &&
          s.account_status === 'active' &&
          s.assigned_departments.filter((id) => activeDeptIdSet.has(id)).length === 0
      ),
    [hotelStaff, activeDeptIdSet]
  );

  const hotelWorkers = useMemo(
    () => hotelStaff.filter((u) => u.role === 'worker' && u.account_status === 'active'),
    [hotelStaff]
  );

  const hotelRag = useMemo(
    () => ragKnowledge.filter((r) => r.hotel_id === hotelId),
    [ragKnowledge, hotelId]
  );

  const hotelMenu = useMemo(
    () => roomServiceMenu.filter((m) => m.hotel_id === hotelId),
    [roomServiceMenu, hotelId]
  );

  const hotelAuditLogs = useMemo(
    () => auditLogs.filter((l) => l.hotel_id === hotelId && l.actor_role !== 'superadmin'),
    [auditLogs, hotelId]
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTabParam = searchParams.get('tab');
  const activeTab: TabId = VALID_ADMIN_TABS.includes(urlTabParam as TabId)
    ? (urlTabParam as TabId)
    : 'analytics';

  const handleSelectTab = (tabId: string) => {
    const nextTab: TabId = VALID_ADMIN_TABS.includes(tabId as TabId)
      ? (tabId as TabId)
      : 'analytics';
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextTab === 'analytics') {
          next.delete('tab');
        } else {
          next.set('tab', nextTab);
        }
        return next;
      },
      { replace: true }
    );
  };

  const canViewChatHistory = Boolean(hotel?.can_view_chat_history);

  // Staff modal state (Supervisor & Worker CRUD with mandatory department assignment)
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffUser | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffSuccessNotice, setStaffSuccessNotice] = useState<string | null>(null);
  const [staffPasswordSubmitted, setStaffPasswordSubmitted] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [accountActionTarget, setAccountActionTarget] = useState<{
    user: StaffUser;
    action: AccountActionType;
  } | null>(null);
  const [accountActionBusy, setAccountActionBusy] = useState(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState({
    full_name: '',
    email: '',
    phone_number: '',
    password: '',
    confirmPassword: '',
    role: 'worker' as 'supervisor' | 'worker' | 'reception',
    assigned_departments: [] as number[],
  });

  const selectableStaffDepartments = useMemo(() => {
    if (staffForm.role === 'supervisor') {
      return activeHotelDepartments.filter((d) => !isExemptDepartment(d));
    }
    if (staffForm.role === 'worker') {
      return activeHotelDepartments;
    }
    return [];
  }, [activeHotelDepartments, staffForm.role]);

  // Department limit alert
  const [deptLimitMsg, setDeptLimitMsg] = useState<string | null>(null);

  // RAG modal state
  const [ragModalOpen, setRagModalOpen] = useState(false);
  const [editingRag, setEditingRag] = useState<HotelRagKnowledge | null>(null);
  const [ragModalError, setRagModalError] = useState<string | null>(null);
  const [savingRag, setSavingRag] = useState(false);
  const [ragForm, setRagForm] = useState({ title: '', category: 'Sadržaji', content: '' });

  const ragSummary = useMemo(
    () =>
      computeRagVisibility(
        hotelRag,
        hotel?.rag_access_mode,
        hotel?.max_rag_limit
      ),
    [hotelRag, hotel?.rag_access_mode, hotel?.max_rag_limit]
  );
  const visibleHotelRag = ragSummary.visibleEntries;
  const isRagLimited = ragSummary.isLimited;
  const maxRagLimit = ragSummary.maxLimit;
  const ragCount = ragSummary.activeCount;
  const totalRagCount = ragSummary.totalCount;
  const hiddenRagCount = ragSummary.hiddenCount;
  const ragLimitReached = ragSummary.limitReached;
  const ragPercent = ragSummary.percentUsed;
  const ragProgressWidthClass = (() => {
    if (ragPercent <= 0) return 'w-0';
    if (ragPercent <= 10) return 'w-[10%]';
    if (ragPercent <= 20) return 'w-[20%]';
    if (ragPercent <= 30) return 'w-[30%]';
    if (ragPercent <= 40) return 'w-[40%]';
    if (ragPercent <= 50) return 'w-1/2';
    if (ragPercent <= 60) return 'w-[60%]';
    if (ragPercent <= 70) return 'w-[70%]';
    if (ragPercent <= 80) return 'w-[80%]';
    if (ragPercent <= 90) return 'w-[90%]';
    if (ragPercent < 100) return 'w-[95%]';
    return 'w-full';
  })();

  // Ticket modal state
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);
  const [savingTicket, setSavingTicket] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    department_id: '' as string,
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
    if (activeDeptIdSet.has(editingTicket.department_id)) return null;
    return hotelDepartments.find((d) => d.id === editingTicket.department_id) ?? null;
  }, [editingTicket, activeDeptIdSet, hotelDepartments]);

  const ticketModalWorkers = useMemo(() => {
    const deptId = ticketForm.department_id ? Number(ticketForm.department_id) : null;
    if (deptId === null) return [];
    return hotelWorkers.filter((w) => w.assigned_departments.includes(deptId));
  }, [hotelWorkers, ticketForm.department_id]);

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
    () => (detailTicketId ? hotelTickets.find((t) => t.id === detailTicketId) ?? null : null),
    [hotelTickets, detailTicketId]
  );

  const detailTicketNotes = useMemo(
    () => (detailTicketId ? ticketNotes.filter((n) => n.ticket_id === detailTicketId) : []),
    [ticketNotes, detailTicketId]
  );

  const ticketFilterDepartments = useMemo(() => {
    const deptIdsOnTickets = new Set(
      hotelTickets.map((t) => t.department_id).filter((id): id is number => id !== null)
    );
    return hotelDepartments
      .filter((d) => d.is_active || deptIdsOnTickets.has(d.id))
      .map((d) => ({
        id: String(d.id),
        label: `${displayDepartmentNameBs(d.name)}${d.is_active ? '' : ' (neaktivan)'}`,
      }));
  }, [hotelDepartments, hotelTickets]);

  const ticketFilterIncludeUnrouted = useMemo(
    () => hotelTickets.some((t) => t.department_id === null),
    [hotelTickets]
  );

  const ticketFilterRooms = useMemo(() => {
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

  const ticketFilterWorkers = useMemo(() => {
    const selectedDeptId =
      ticketFilters.departmentId !== 'all' && ticketFilters.departmentId !== 'unrouted'
        ? Number(ticketFilters.departmentId)
        : null;
    const assignedIds = new Set(
      hotelTickets
        .map((t) => t.assigned_worker_id)
        .filter((id): id is string => Boolean(id))
    );
    return hotelStaff
      .filter((u) => {
        const isActiveWorker = u.role === 'worker' && u.account_status === 'active';
        if (!isActiveWorker && !assignedIds.has(u.id)) return false;
        if (selectedDeptId !== null && !u.assigned_departments.includes(selectedDeptId)) {
          return false;
        }
        return true;
      })
      .map((u) => ({ id: u.id, label: u.full_name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [hotelStaff, hotelTickets, ticketFilters.departmentId]);

  const filteredHotelTickets = useMemo(
    () =>
      filterTicketsList({
        tickets: hotelTickets,
        filters: ticketFilters,
        departments,
        users,
        locale: 'bs',
      }),
    [hotelTickets, ticketFilters, departments, users]
  );

  const navItems: NavItem[] = [
    { id: 'analytics', label: 'Analitika hotela', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'rooms', label: 'Sobe i QR linkovi', icon: <QrCode className="w-4 h-4" /> },
    { id: 'staff', label: 'Osoblje hotela', icon: <Users className="w-4 h-4" /> },
    { id: 'departments', label: 'Odjeli', icon: <Layers className="w-4 h-4" /> },
    { id: 'rag', label: 'Baza znanja', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'tickets', label: 'Radni nalozi hotela', icon: <ClipboardList className="w-4 h-4" /> },
    {
      id: 'chat-history',
      label: 'Historija razgovora',
      icon: canViewChatHistory ? (
        <MessageSquareText className="w-4 h-4" />
      ) : (
        <Lock className="w-4 h-4" />
      ),
      locked: !canViewChatHistory,
      badge: !canViewChatHistory ? 'Zaključano' : undefined,
    },
    { id: 'audit', label: 'Historija revizije hotela', icon: <History className="w-4 h-4" /> },
  ];

  // Staff Handlers
  const closeStaffModal = () => {
    setStaffModalOpen(false);
    setEditingStaff(null);
    setStaffError(null);
    setStaffPasswordSubmitted(false);
    setStaffForm((prev) => ({
      ...prev,
      password: '',
      confirmPassword: '',
    }));
  };

  const openCreateStaff = () => {
    setEditingStaff(null);
    setStaffError(null);
    setStaffPasswordSubmitted(false);
    const defaultDept = activeHotelDepartments.find((d) => !isExemptDepartment(d)) ?? activeHotelDepartments[0];
    setStaffForm({
      full_name: '',
      email: '',
      phone_number: '',
      password: '',
      confirmPassword: '',
      role: 'worker',
      assigned_departments: defaultDept ? [defaultDept.id] : [],
    });
    setStaffModalOpen(true);
  };

  const openEditStaff = (staff: StaffUser) => {
    setEditingStaff(staff);
    setStaffError(null);
    setStaffPasswordSubmitted(false);
    const nextRole =
      staff.role === 'supervisor'
        ? 'supervisor'
        : staff.role === 'reception'
        ? 'reception'
        : 'worker';
    setStaffForm({
      full_name: staff.full_name,
      email: staff.email,
      phone_number: staff.phone_number ?? '',
      password: '',
      confirmPassword: '',
      role: nextRole,
      assigned_departments:
        nextRole === 'reception'
          ? []
          : staff.assigned_departments.filter((id) => {
              if (!activeDeptIdSet.has(id)) return false;
              if (nextRole === 'supervisor') {
                const dept = activeHotelDepartments.find((d) => d.id === id);
                return dept ? !isExemptDepartment(dept) : true;
              }
              return true;
            }),
    });
    setStaffModalOpen(true);
  };

  const toggleStaffDept = (deptId: number) => {
    setStaffForm((prev) => ({
      ...prev,
      assigned_departments: prev.assigned_departments.includes(deptId)
        ? prev.assigned_departments.filter((id) => id !== deptId)
        : [...prev.assigned_departments, deptId],
    }));
    if (staffError) setStaffError(null);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) {
      setStaffPasswordSubmitted(true);
      const passwordCheck = validatePasswordPair(
        staffForm.password,
        staffForm.confirmPassword,
        'bs'
      );
      if (!passwordCheck.isValid) {
        return;
      }
    }
    const needsDepartment = staffForm.role === 'supervisor' || staffForm.role === 'worker';
    const hasExemptSupervisorDept =
      staffForm.role === 'supervisor' &&
      staffForm.assigned_departments.some((deptId) => {
        const dept = activeHotelDepartments.find((d) => d.id === deptId);
        return dept ? isExemptDepartment(dept) : false;
      });
    if (hasExemptSupervisorDept) {
      setStaffError(
        'Odjel Recepcija je sistemski odjel samo za pregled i ne može imati dodijeljenog supervizora.'
      );
      return;
    }
    if (needsDepartment && staffForm.assigned_departments.length === 0) {
      setStaffError(
        'Odabir najmanje jednog pridruženog odjela obavezan je za supervizore i radnike.'
      );
      return;
    }

    const finalDepartments = needsDepartment ? staffForm.assigned_departments : [];
    const cleanPhone = normalizePhoneNumber(staffForm.phone_number);

    setStaffError(null);
    setSavingStaff(true);
    try {
      if (editingStaff) {
        const res = await updateUser(editingStaff.id, {
          full_name: staffForm.full_name.trim(),
          email: staffForm.email.trim(),
          phone_number: cleanPhone,
          role: staffForm.role,
          assigned_departments: finalDepartments,
        });
        if (res.ok) {
          const updatedName = staffForm.full_name.trim();
          closeStaffModal();
          setStaffSuccessNotice(`Korisnički nalog za ${updatedName} je uspješno ažuriran.`);
        } else {
          setStaffError(
            res.error ? translateErrorToBs(res.error) : 'Ažuriranje naloga osoblja nije uspjelo.'
          );
        }
      } else {
        const res = await createUser({
          full_name: staffForm.full_name.trim(),
          email: staffForm.email.trim(),
          phone_number: cleanPhone,
          password: staffForm.password,
          role: staffForm.role,
          hotel_id: hotelId,
          assigned_departments: finalDepartments,
          must_change_password: true,
        });
        if (res.ok) {
          closeStaffModal();
        } else {
          setStaffError(
            res.error ? translateErrorToBs(res.error) : 'Kreiranje naloga osoblja nije uspjelo.'
          );
        }
      }
    } finally {
      setSavingStaff(false);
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
        setStaffSuccessNotice(`Korisnički nalog za ${user.full_name} je trajno obrisan.`);
      }
    } finally {
      setAccountActionBusy(false);
    }
  };

  // Department toggle respecting Super Admin limit (Recepcija is always exempt)
  const handleToggleHotelDepartment = async (
    deptName: string,
    catalogDepartmentId: number | null,
    isExempt = false
  ) => {
    if (!hotel) return;
    setDeptLimitMsg(null);
    const existingRow = hotelDepartments.find(
      (d) =>
        (catalogDepartmentId !== null && d.catalog_department_id === catalogDepartmentId) ||
        d.name.trim().toLowerCase() === deptName.trim().toLowerCase()
    );
    const rowExempt = isExempt || isExemptDepartment(existingRow);
    const currentlyActive = existingRow?.is_active ?? false;

    if (currentlyActive) {
      if (rowExempt) {
        setDeptLimitMsg(
          'Recepcija je sistemski odjel izuzet od limita paketa i ostaje stalno aktivna.'
        );
        return;
      }
      await toggleHotelDepartment(hotel.id, deptName, false, catalogDepartmentId);
      return;
    }

    if (
      !rowExempt &&
      hotel.department_access_mode === 'limited' &&
      deptQuota.limitReached
    ) {
      setDeptLimitMsg(
        `Dostignuto ograničenje odjela: ovaj hotel ima licencu za najviše ${hotel.max_departments_limit} aktivnih naplatnih odjela (Recepcija je izuzeta).`
      );
      return;
    }

    await toggleHotelDepartment(hotel.id, deptName, true, catalogDepartmentId);
  };

  // RAG Handlers
  const openCreateRag = () => {
    if (ragLimitReached) return;
    setEditingRag(null);
    setRagModalError(null);
    setRagForm({ title: '', category: 'Sadržaji', content: '' });
    setRagModalOpen(true);
  };

  const openEditRag = (entry: HotelRagKnowledge) => {
    setEditingRag(entry);
    setRagModalError(null);
    setRagForm({ title: entry.title, category: entry.category, content: entry.content });
    setRagModalOpen(true);
  };

  const handleSaveRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRag) return;
    setRagModalError(null);
    setSavingRag(true);
    try {
      if (editingRag) {
        await updateRagEntry(editingRag.id, {
          title: ragForm.title.trim(),
          category: ragForm.category.trim(),
          content: ragForm.content.trim(),
        });
        setRagModalOpen(false);
      } else {
        const res = await createRagEntry({
          hotel_id: hotelId,
          title: ragForm.title.trim(),
          category: ragForm.category.trim(),
          content: ragForm.content.trim(),
        });
        if (!res.ok) {
          setRagModalError(
            translateErrorToBs(res.error ?? 'Dodavanje članka u bazu znanja nije uspjelo.')
          );
          return;
        }
        setRagModalOpen(false);
      }
    } finally {
      setSavingRag(false);
    }
  };

  // Ticket Handlers
  const openCreateTicket = () => {
    setEditingTicket(null);
    setTicketModalError(null);
    setTicketForm({
      department_id: activeHotelDepartments[0] ? String(activeHotelDepartments[0].id) : '',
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
        'Ovaj hotel još nema konfigurisanih soba. Prvo dodajte sobe u sekciji „Sobe i QR linkovi“.'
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

  const primaryAction =
    activeTab === 'staff' ? (
      <button
        type="button"
        onClick={openCreateStaff}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Dodaj osoblje</span>
      </button>
    ) : activeTab === 'rag' ? (
      <button
        type="button"
        disabled={ragLimitReached}
        onClick={openCreateRag}
        title={
          ragLimitReached
            ? 'Dostigli ste limit baze znanja za vaš paket.'
            : 'Dodaj novi članak u bazu znanja'
        }
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Dodaj članak</span>
      </button>
    ) : activeTab === 'tickets' ? (
      <button
        type="button"
        onClick={openCreateTicket}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Otvori nalog</span>
      </button>
    ) : null;

  if (!currentUser) {
    return null;
  }

  return (
    <PortalShell
      portalTitle="Administrator hotela"
      roleLabel="Upravljanje hotelom"
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      navItems={navItems}
      activeUser={currentUser}
      breadcrumbContext={hotel?.name ?? `Hotel #${hotelId}`}
      primaryAction={primaryAction}
      locale="bs"
    >
      {activeTab === 'analytics' && (
        <HotelAdminAnalyticsView
          hotelId={hotelId}
          hotelName={hotel?.name ?? `Hotel #${hotelId}`}
          tickets={hotelTickets}
          departments={hotelDepartments}
          staff={hotelStaff}
          ragKnowledge={hotelRag}
          roomServiceMenu={hotelMenu}
        />
      )}

      {activeTab === 'rooms' && (
        <RoomsManagementView
          hotels={hotels}
          rooms={rooms}
          fixedHotelId={hotelId}
          locale="bs"
          onCreateRoom={createRoom}
          onCreateRoomRange={createRoomRange}
          onToggleRoomActive={toggleRoomActive}
          onDeleteRoom={deleteRoom}
        />
      )}

      {activeTab === 'staff' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Osoblje hotela
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Upravljajte nalozima supervizora, radnika i recepcije (samo pregled). Dodjela aktivnog odjela je obavezna za supervizore i radnike.
            </p>
          </div>

          {staffWithoutActiveDept.length > 0 && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Upozorenje: {staffWithoutActiveDept.length} član(ova) osoblja nema aktivan odjel
                  </p>
                  <p className="text-amber-800 mt-0.5">
                    Nakon izmjene kataloga odjela, smanjenja dozvoljenog broja ili deaktivacije odjela, sljedeći članovi osoblja nemaju nijedan aktivan dodijeljeni odjel:{' '}
                    <span className="font-medium">
                      {staffWithoutActiveDept
                        .map((s) => `${s.full_name} (${displayRoleBs(s.role)})`)
                        .join(', ')}
                    </span>
                    . Potrebna je ponovna dodjela aktivnog odjela ili uklanjanje naloga.
                  </p>
                </div>
              </div>
              {staffWithoutActiveDept.length === 1 && activeHotelDepartments.length > 0 && (
                <button
                  type="button"
                  onClick={() => openEditStaff(staffWithoutActiveDept[0])}
                  className="px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
                >
                  Dodijeli odjel
                </button>
              )}
            </div>
          )}

          {hotelStaff.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Pretraži po imenu, e-pošti ili telefonu..."
                  aria-label="Pretraži osoblje po imenu, e-pošti ili telefonu"
                  className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
                />
                {staffSearch && (
                  <button
                    type="button"
                    onClick={() => setStaffSearch('')}
                    aria-label="Očisti pretragu"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                {staffSearch.trim()
                  ? `Prikazano ${filteredHotelStaff.length} od ${hotelStaff.length} članova`
                  : `Ukupno osoblja: ${hotelStaff.length}`}
              </div>
            </div>
          )}

          {staffSuccessNotice && (
            <div className="p-3 rounded-lg border text-xs flex items-center justify-between gap-3 bg-teal-50 border-teal-200 text-teal-900">
              <span>{staffSuccessNotice}</span>
              <button
                type="button"
                onClick={() => setStaffSuccessNotice(null)}
                className="text-current opacity-70 hover:opacity-100"
                aria-label="Zatvori obavijest"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {hotelStaff.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Još nema dodanih supervizora, radnika ni recepcije u ovom hotelu.
              </div>
            ) : filteredHotelStaff.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  Nijedan član osoblja ne odgovara pretrazi „{staffSearch.trim()}“.
                </p>
                <button
                  type="button"
                  onClick={() => setStaffSearch('')}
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
                      <th className="py-3 px-4">Član osoblja</th>
                      <th className="py-3 px-4">Telefon</th>
                      <th className="py-3 px-4">Uloga</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Dodijeljeni odjel(i)</th>
                      <th className="py-3 px-4">Kreirano</th>
                      <th className="py-3 px-4 text-right">Radnje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHotelStaff.map((staff) => {
                      const activeStaffDepts = staff.assigned_departments.filter((id) =>
                        activeDeptIdSet.has(id)
                      );
                      const isStaffWithoutActiveDept =
                        (staff.role === 'supervisor' || staff.role === 'worker') &&
                        staff.account_status === 'active' &&
                        activeStaffDepts.length === 0;
                      const deptDisplays = staff.assigned_departments.map((id) => {
                        const dept = hotelDepartments.find((d) => d.id === id);
                        if (!dept) return { id, label: `Odjel #${id}`, active: false };
                        return {
                          id,
                          label: displayDepartmentNameBs(dept.name),
                          active: dept.is_active,
                        };
                      });

                      return (
                        <tr
                          key={staff.id}
                          className={
                            isStaffWithoutActiveDept
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50'
                          }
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
                            <div>{displayRoleBs(staff.role)}</div>
                            {isStaffWithoutActiveDept && (
                              <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>Bez aktivnog odjela</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <AccountStatusText status={staff.account_status} locale="bs" />
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {isStaffWithoutActiveDept ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 text-amber-900 font-medium">
                                  Potrebna ponovna dodjela odjela
                                </span>
                                {deptDisplays.length > 0 && (
                                  <div className="text-[11px] text-slate-500">
                                    Neaktivni:{' '}
                                    {deptDisplays.map((d) => d.label).join(' · ')}
                                  </div>
                                )}
                              </div>
                            ) : staff.role === 'reception' ? (
                              <span className="text-slate-600">
                                Samo pregled · Pult za goste (bez odjela)
                              </span>
                            ) : deptDisplays.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                {deptDisplays.map((d, idx) => (
                                  <span
                                    key={`${d.id}-${idx}`}
                                    className={d.active ? 'text-slate-800' : 'text-slate-400'}
                                  >
                                    {idx > 0 && <span className="mr-1.5 text-slate-300">·</span>}
                                    {d.label}
                                    {!d.active && ' (neaktivan)'}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {formatDateBs(staff.created_at)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isStaffWithoutActiveDept ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditStaff(staff)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-teal-950 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md"
                                >
                                  Dodijeli odjel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAccountActionModal(staff, 'deactivate')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-white hover:bg-amber-50 border border-slate-200 rounded-md"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Deaktiviraj</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAccountActionModal(staff, 'delete')}
                                  className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md"
                                >
                                  Ukloni
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {staff.account_status === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => openAccountActionModal(staff, 'deactivate')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-white hover:bg-amber-50 border border-slate-200 rounded-md"
                                    aria-label={`Deaktiviraj ${staff.full_name}`}
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                    <span>Deaktiviraj</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openAccountActionModal(staff, 'reactivate')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 bg-white hover:bg-emerald-50 border border-slate-200 rounded-md"
                                    aria-label={`Reaktiviraj ${staff.full_name}`}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Reaktiviraj</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditStaff(staff)}
                                  className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                                  aria-label={`Uredi ${staff.full_name}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAccountActionModal(staff, 'delete')}
                                  className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md"
                                  aria-label={`Obriši ${staff.full_name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
      )}

      {activeTab === 'departments' && hotel && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900">
                Konfiguracija odjela hotela
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Režim licence:{' '}
                <span className="font-medium text-slate-900">
                  {hotel.department_access_mode === 'full'
                    ? `Puni pristup (otključano svih ${countableCatalogCount} odjela iz kataloga + sistemski odjel Recepcija)`
                    : `Ograničeni pristup (${deptQuota.activeCount} / ${hotel.max_departments_limit} aktivnih naplatnih odjela · Recepcija izuzeta)`}
                </span>
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 min-w-[215px] shrink-0 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-600">Kvota odjela</span>
                {deptQuota.isLimited ? (
                  <span
                    className={`font-mono font-semibold tabular-nums px-2 py-0.5 rounded border text-[11px] ${
                      deptQuota.limitReached
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-teal-50 text-teal-900 border-teal-200'
                    }`}
                  >
                    {deptQuota.activeCount} / {deptQuota.maxLimit} odjela
                  </span>
                ) : (
                  <span className="font-mono font-medium px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]">
                    Neograničeno
                  </span>
                )}
              </div>
              {deptQuota.isLimited && (
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${deptProgressWidthClass} ${
                      deptQuota.limitReached ? 'bg-amber-600' : 'bg-teal-950'
                    }`}
                  />
                </div>
              )}
              <div className="text-[11px] text-slate-500">
                Recepcija je sistemski odjel i ne ulazi u limit paketa.
              </div>
            </div>
          </div>

          {deptLimitMsg && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              {deptLimitMsg}
            </div>
          )}

          {staffWithoutActiveDept.length > 0 && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {staffWithoutActiveDept.length} član(ova) osoblja trenutno nema aktivan odjel (
                  {staffWithoutActiveDept.map((s) => s.full_name).join(', ')}).
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSelectTab('staff')}
                className="px-3 py-1.5 font-medium bg-white border border-amber-300 hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0"
              >
                Uredi osoblje
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {departmentCatalogEntries.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Trenutno nema dostupnih odjela u globalnom katalogu.
              </div>
            ) : (
              departmentCatalogEntries.map((entry) => {
                const row = hotelDepartments.find(
                  (d) =>
                    (entry.catalogId !== null && d.catalog_department_id === entry.catalogId) ||
                    d.name.trim().toLowerCase() === entry.name.trim().toLowerCase()
                );
                const isExempt = isExemptDepartment({
                  name: entry.name,
                  counts_toward_limit: row?.counts_toward_limit ?? entry.counts_toward_limit,
                  is_system_default: row?.is_system_default ?? entry.is_system_default,
                });
                const isEnabled = isExempt ? (row ? row.is_active : true) : (row?.is_active ?? false);
                const limitReached =
                  !isExempt &&
                  !isEnabled &&
                  hotel.department_access_mode === 'limited' &&
                  deptQuota.limitReached;

                return (
                  <div
                    key={entry.catalogId !== null ? `cat-${entry.catalogId}` : entry.name}
                    className="p-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {displayDepartmentNameBs(entry.name)}
                        </span>
                        {isExempt && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            System / Exempt
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {isExempt
                          ? 'Ugrađeni sistemski odjel za recepciju — ne ulazi u limit paketa i ne može se deaktivirati'
                          : isEnabled
                          ? 'Aktivan za usmjeravanje zahtjeva gostiju i dodjelu osoblju'
                          : limitReached
                          ? `Dostignuto ograničenje (najviše ${hotel.max_departments_limit} aktivnih odjela)`
                          : row
                          ? 'Trenutno neaktivan za ovaj hotel'
                          : 'Dostupan iz globalnog kataloga — dodajte i aktivirajte za hotel'}
                      </p>
                    </div>
                    {isExempt ? (
                      <button
                        type="button"
                        disabled
                        title="Sistemski odjel Recepcija je izuzet od ograničenja i stalno aktivan"
                        className="px-4 py-2 text-xs font-medium rounded-lg border bg-teal-50 text-teal-900 border-teal-200 cursor-default whitespace-nowrap shrink-0"
                      >
                        Uvijek aktivan · Izuzeto
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isEnabled}
                        aria-label={`${displayDepartmentNameBs(entry.name)}: ${
                          isEnabled ? 'Aktivan' : 'Neaktivan'
                        }`}
                        disabled={limitReached}
                        title={
                          limitReached
                            ? `Dostignuto ograničenje (najviše ${hotel.max_departments_limit} aktivnih odjela)`
                            : isEnabled
                            ? 'Kliknite da deaktivirate odjel'
                            : 'Kliknite da aktivirate odjel'
                        }
                        onClick={() =>
                          void handleToggleHotelDepartment(entry.name, entry.catalogId, isExempt)
                        }
                        className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          limitReached
                            ? 'bg-slate-50 border-slate-200 cursor-not-allowed opacity-75'
                            : isEnabled
                            ? 'bg-teal-50/70 border-teal-200 hover:bg-teal-50 cursor-pointer'
                            : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <span
                          className={`text-xs ${
                            limitReached
                              ? 'text-slate-400 font-medium'
                              : isEnabled
                              ? 'text-teal-950 font-semibold'
                              : 'text-slate-600 font-medium'
                          }`}
                        >
                          {limitReached
                            ? 'Neaktivan · Ograničenje dostignuto'
                            : isEnabled
                            ? 'Aktivan'
                            : 'Neaktivan'}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                            limitReached
                              ? 'bg-slate-200'
                              : isEnabled
                              ? 'bg-teal-950'
                              : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                              isEnabled ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'rag' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-slate-900">
                Baza znanja hotela (RAG)
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Dodajte bitne napomene Vašeg hotela kako bih se prikazale na chatu sa gostima.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 min-w-[210px] shrink-0 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-600">Iskorištenost paketa</span>
                {isRagLimited ? (
                  <span
                    className={`font-mono font-semibold tabular-nums px-2 py-0.5 rounded border text-[11px] ${
                      ragLimitReached
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-50 text-slate-800 border-slate-200'
                    }`}
                  >
                    {ragCount} / {maxRagLimit} artikala
                  </span>
                ) : (
                  <span className="font-medium px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]">
                    Neograničeno
                  </span>
                )}
              </div>
              {isRagLimited ? (
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      ragLimitReached ? 'bg-amber-600' : 'bg-teal-900'
                    } ${ragProgressWidthClass}`}
                  />
                </div>
              ) : (
                <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {ragCount} aktivnih artikala
                </p>
              )}
            </div>
          </div>

          {(ragLimitReached || (isRagLimited && hiddenRagCount > 0)) && (
            <div
              role="alert"
              className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                {isRagLimited && hiddenRagCount > 0 && (
                  <p className="font-semibold">
                    Neki unosi su sakriveni zbog limita paketa (prikazano {ragCount} od {totalRagCount}). Kontaktirajte Super Admina za nadogradnju.
                  </p>
                )}
                {ragLimitReached && (
                  <p className={hiddenRagCount > 0 ? 'text-amber-800' : 'font-semibold'}>
                    Dostigli ste limit baze znanja za vaš paket. Kontaktirajte Super Admina za nadogradnju paketa.
                  </p>
                )}
                <p className="text-amber-800">
                  Postojeće aktivne članke možete i dalje uređivati ili brisati ({ragCount} / {maxRagLimit} artikala).
                </p>
              </div>
            </div>
          )}

          {visibleHotelRag.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {hiddenRagCount > 0
                  ? `Nema aktivnih članaka za prikaz pod trenutnim limitom paketa (prikazano 0 od ${totalRagCount}).`
                  : 'Još nema kreiranih članaka u bazi znanja.'}
              </p>
              <button
                type="button"
                disabled={ragLimitReached}
                onClick={openCreateRag}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
              >
                Dodaj prvi članak
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleHotelRag.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500">
                      <span>{entry.category}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Ažurirano {formatDateBs(entry.updated_at)}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {entry.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{entry.content}</p>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEditRag(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Uredi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRagEntry(entry.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Obriši</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <HotelStatutoryDocumentsSection
            hotelId={hotelId}
            currentUserId={currentUser.id}
            n8nWebhookUrl={envConfig.n8nWebhookUrl}
            onRecordAudit={recordAuditEvent}
            onRefreshAuditLogs={refreshAuditLogs}
          />
        </div>
      )}

      {activeTab === 'tickets' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Upravljanje radnim nalozima hotela
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Otvarajte, uređujte, brišite, dodjeljujte i uklanjajte dodjele radnih naloga za {hotel?.name ?? 'ovaj hotel'}.
            </p>
          </div>

          <TicketFilterBar
            filters={ticketFilters}
            onChange={setTicketFilters}
            onReset={() => setTicketFilters(DEFAULT_TICKET_FILTERS)}
            totalCount={hotelTickets.length}
            filteredCount={filteredHotelTickets.length}
            locale="bs"
            departmentOptions={ticketFilterDepartments}
            includeUnroutedOption={ticketFilterIncludeUnrouted}
            roomOptions={ticketFilterRooms}
            workerOptions={ticketFilterWorkers}
          />

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {hotelTickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Trenutno nema radnih naloga za ovaj hotel.
              </div>
            ) : filteredHotelTickets.length === 0 ? (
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
                    {filteredHotelTickets.map((t) => {
                      const workerPool =
                        t.department_id !== null
                          ? hotelWorkers.filter((w) =>
                              w.assigned_departments.includes(t.department_id!)
                            )
                          : [];
                      const assignedOutsidePool =
                        t.assigned_worker_id &&
                        !workerPool.some((w) => w.id === t.assigned_worker_id)
                          ? users.find((u) => u.id === t.assigned_worker_id) ?? null
                          : null;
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
                            <select
                              value={t.assigned_worker_id ?? ''}
                              onChange={(e) => void assignTicket(t.id, e.target.value || null)}
                              aria-label={`Dodijeli radnika za nalog ${t.id}`}
                              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                            >
                              <option value="">Nedodijeljeno</option>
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
                                Odjel nije odabran
                              </div>
                            ) : workerPool.length === 0 ? (
                              <div className="text-[11px] text-slate-500 mt-1">
                                Nema radnika dodijeljenih ovom odjelu
                              </div>
                            ) : null}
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

      {activeTab === 'chat-history' && (
        <HotelAdminChatHistoryView
          hotelId={hotelId}
          hotelName={hotel?.name ?? 'ovaj hotel'}
          canViewChatHistory={canViewChatHistory}
          rooms={hotelRooms}
          tickets={hotelTickets}
          onFetchMessages={fetchRoomChatMessages}
        />
      )}

      {activeTab === 'audit' && (
        <AuditHistoryView
          logs={hotelAuditLogs}
          title="Historija revizije hotela"
          subtitle={`Kompletan zapis aktivnosti za ${hotel?.name ?? 'ovaj hotel'}.`}
          showHotelColumn={false}
          locale="bs"
          allowJsonInspect={false}
        />
      )}

      {/* Staff Modal */}
      {staffModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingStaff ? 'Uredi nalog osoblja' : 'Kreiraj člana osoblja'}
              </h2>
              <button
                type="button"
                onClick={closeStaffModal}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Ime i prezime</label>
                <input
                  type="text"
                  required
                  value={staffForm.full_name}
                  onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">E-pošta</label>
                <input
                  type="email"
                  required
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Telefon <span className="text-slate-400 font-normal">(opcionalno)</span>
                </label>
                <input
                  type="tel"
                  value={staffForm.phone_number}
                  onChange={(e) => setStaffForm({ ...staffForm, phone_number: e.target.value })}
                  placeholder="+387 61 000 000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              {!editingStaff && (
                <TemporaryPasswordFields
                  idPrefix="admin-staff"
                  locale="bs"
                  email={staffForm.email}
                  password={staffForm.password}
                  confirmPassword={staffForm.confirmPassword}
                  onPasswordChange={(val) =>
                    setStaffForm((prev) => ({ ...prev, password: val }))
                  }
                  onConfirmPasswordChange={(val) =>
                    setStaffForm((prev) => ({ ...prev, confirmPassword: val }))
                  }
                  submitAttempted={staffPasswordSubmitted}
                  disabled={savingStaff}
                  helperNote={
                    staffForm.role === 'supervisor'
                      ? 'Novi supervizor će morati postaviti novu ličnu lozinku pri prvoj prijavi.'
                      : staffForm.role === 'reception'
                      ? 'Novi nalog recepcije (samo pregled · pult za goste) morat će postaviti novu ličnu lozinku pri prvoj prijavi.'
                      : 'Novi radnik će morati postaviti novu ličnu lozinku pri prvoj prijavi.'
                  }
                />
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Uloga</label>
                <select
                  value={staffForm.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as 'supervisor' | 'worker' | 'reception';
                    setStaffForm((prev) => ({
                      ...prev,
                      role: nextRole,
                      assigned_departments:
                        nextRole === 'reception'
                          ? []
                          : nextRole === 'supervisor'
                          ? prev.assigned_departments.filter((deptId) => {
                              const dept = activeHotelDepartments.find((d) => d.id === deptId);
                              return dept ? !isExemptDepartment(dept) : true;
                            })
                          : prev.assigned_departments,
                    }));
                    setStaffError(null);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="supervisor">Supervizor</option>
                  <option value="worker">Radnik</option>
                  <option value="reception">Recepcija (Samo pregled · Pult za goste)</option>
                </select>
              </div>

              {staffForm.role === 'reception' ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                  <strong>Nalog pulta za goste samo za pregled (reception):</strong> Povezan je samo s ovim hotelom. Ne dodjeljuje se odjelu, nema radni red i ne može kreirati, uređivati, dodjeljivati niti zatvarati radne naloge.
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">
                    Pridruženi odjel(i) <span className="text-red-700">(Obavezno)</span>
                  </label>
                  {selectableStaffDepartments.length === 0 ? (
                    <p className="text-xs text-amber-800 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      {staffForm.role === 'supervisor'
                        ? 'Nijedan operativni odjel nije aktivan za supervizora (odjel Recepcija je izuzet i ne može imati supervizora). Aktivirajte najmanje jedan odjel u kartici Odjeli.'
                        : 'Nijedan odjel trenutno nije aktivan. Prvo aktivirajte najmanje jedan odjel u kartici Odjeli.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      {selectableStaffDepartments.map((d) => (
                        <label key={d.id} className="flex items-center gap-2 text-slate-800">
                          <input
                            type="checkbox"
                            checked={staffForm.assigned_departments.includes(d.id)}
                            onChange={() => toggleStaffDept(d.id)}
                          />
                          <span>{displayDepartmentNameBs(d.name)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {staffError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {staffError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeStaffModal}
                  className="px-4 py-2 text-slate-600"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={
                    savingStaff ||
                    ((staffForm.role === 'supervisor' || staffForm.role === 'worker') &&
                      selectableStaffDepartments.length === 0)
                  }
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-60"
                >
                  {savingStaff
                    ? 'Kreiranje...'
                    : editingStaff
                    ? 'Sačuvaj izmjene'
                    : 'Kreiraj nalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RAG Modal */}
      {ragModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingRag ? 'Uredi članak baze znanja' : 'Dodaj članak u bazu znanja'}
              </h2>
              <button
                type="button"
                onClick={() => setRagModalOpen(false)}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRag} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Naslov</label>
                <input
                  type="text"
                  required
                  value={ragForm.title}
                  onChange={(e) => setRagForm({ ...ragForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategorija</label>
                <input
                  type="text"
                  required
                  value={ragForm.category}
                  onChange={(e) => setRagForm({ ...ragForm, category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sadržaj</label>
                <textarea
                  rows={4}
                  required
                  value={ragForm.content}
                  onChange={(e) => setRagForm({ ...ragForm, content: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              {ragModalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {ragModalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingRag}
                  onClick={() => setRagModalOpen(false)}
                  className="px-4 py-2 text-slate-600 disabled:opacity-50"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={savingRag}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingRag ? 'Spremanje...' : editingRag ? 'Sačuvaj članak' : 'Objavi članak'}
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
                  {editingTicket ? 'Uredi radni nalog' : 'Otvori radni nalog hotela'}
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
                    <option value="">Neusmjereno</option>
                    {inactiveEditingTicketDept && (
                      <option value={String(inactiveEditingTicketDept.id)} disabled>
                        {displayDepartmentNameBs(inactiveEditingTicketDept.name)} (neaktivan)
                      </option>
                    )}
                    {activeHotelDepartments.map((d) => (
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
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      Ovaj hotel još nema konfigurisanih soba. Prvo dodajte sobe u sekciji „Sobe i QR linkovi“.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketModalOpen(false);
                      handleSelectTab('rooms');
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-amber-900 text-white rounded-md hover:bg-amber-800 whitespace-nowrap shrink-0"
                  >
                    Dodaj sobe
                  </button>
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
                  disabled={savingTicket || (!editingTicket && hotelRooms.length === 0)}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingTicket ? 'Spremanje...' : editingTicket ? 'Sačuvaj nalog' : 'Otvori nalog'}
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
