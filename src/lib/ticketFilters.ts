import { displayDepartmentNameBs } from './i18nBs';
import type { Department, Hotel, StaffUser, Ticket } from '../types/iprijava';

export interface TicketFilterValues {
  search: string;
  hotelId?: string;
  room: string;
  departmentId: string;
  status: string;
  priority: string;
  workerId: string;
  ticketCode?: string;
}

export const DEFAULT_TICKET_FILTERS: TicketFilterValues = {
  search: '',
  hotelId: 'all',
  room: 'all',
  departmentId: 'all',
  status: 'all',
  priority: 'all',
  workerId: 'all',
  ticketCode: '',
};

export function formatTicketNumber(ticketNumber: number | null | undefined): string {
  if (typeof ticketNumber === 'number' && Number.isFinite(ticketNumber)) {
    return String(ticketNumber);
  }
  return '—';
}

export function hasActiveTicketFilters(
  filters: TicketFilterValues,
  includeHotel = false
): boolean {
  if (filters.search.trim() !== '') return true;
  if (includeHotel && filters.hotelId && filters.hotelId !== 'all') return true;
  if (filters.room !== 'all') return true;
  if (filters.departmentId !== 'all') return true;
  if (filters.status !== 'all') return true;
  if (filters.priority !== 'all') return true;
  if (filters.workerId !== 'all') return true;
  if ((filters.ticketCode ?? '').trim() !== '') return true;
  return false;
}

export function filterTicketsList({
  tickets,
  filters,
  departments,
  users,
  hotels = [],
  locale = 'bs',
}: {
  tickets: Ticket[];
  filters: TicketFilterValues;
  departments: Department[];
  users: StaffUser[];
  hotels?: Hotel[];
  locale?: 'en' | 'bs';
}): Ticket[] {
  const query = filters.search.trim().toLowerCase();

  return tickets.filter((ticket) => {
    if (filters.hotelId && filters.hotelId !== 'all') {
      if (ticket.hotel_id !== Number(filters.hotelId)) return false;
    }

    if (filters.departmentId !== 'all') {
      if (filters.departmentId === 'unrouted') {
        if (ticket.department_id !== null) return false;
      } else if (ticket.department_id !== Number(filters.departmentId)) {
        return false;
      }
    }

    if (filters.room !== 'all') {
      if (ticket.room_number.trim().toLowerCase() !== filters.room.trim().toLowerCase()) {
        return false;
      }
    }

    if (filters.status !== 'all' && ticket.status !== filters.status) {
      return false;
    }

    if (filters.priority !== 'all' && ticket.priority !== filters.priority) {
      return false;
    }

    if (filters.workerId !== 'all') {
      if (filters.workerId === 'unassigned') {
        if (ticket.assigned_worker_id) return false;
      } else if (ticket.assigned_worker_id !== filters.workerId) {
        return false;
      }
    }

    const codeFilter = (filters.ticketCode ?? '').trim().toLowerCase();
    if (codeFilter !== '') {
      const ticketCodeText = (ticket.ticket_code ?? '').trim().toLowerCase();
      if (!ticketCodeText.includes(codeFilter)) {
        return false;
      }
    }

    if (query) {
      const ticketNumText =
        typeof ticket.ticket_number === 'number' && Number.isFinite(ticket.ticket_number)
          ? String(ticket.ticket_number)
          : '';
      const ticketCodeText = (ticket.ticket_code ?? '').trim().toLowerCase();
      const dept = departments.find((d) => d.id === ticket.department_id);
      const deptLabel = dept
        ? (locale === 'bs' ? displayDepartmentNameBs(dept.name) : dept.name).toLowerCase()
        : '';
      const workerName = ticket.assigned_worker_id
        ? (users.find((u) => u.id === ticket.assigned_worker_id)?.full_name ?? '').toLowerCase()
        : '';
      const hotelName =
        hotels.find((h) => h.id === ticket.hotel_id)?.name.toLowerCase() ?? '';

      const matchesQuery =
        (ticketNumText !== '' && ticketNumText.includes(query)) ||
        (ticketCodeText !== '' && ticketCodeText.includes(query)) ||
        ticket.room_number.toLowerCase().includes(query) ||
        ticket.bosnian_croatian_summary.toLowerCase().includes(query) ||
        ticket.original_guest_message.toLowerCase().includes(query) ||
        deptLabel.includes(query) ||
        workerName.includes(query) ||
        hotelName.includes(query);

      if (!matchesQuery) return false;
    }

    return true;
  });
}
