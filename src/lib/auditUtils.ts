import { displayActionBs } from './i18nBs';
import type { AuditLog } from '../types/iprijava';

export type AuditOperationKind = 'create' | 'update' | 'delete';

export function asAuditRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

export function isRawSqlAction(action: string): boolean {
  const upper = action.trim().toUpperCase();
  return upper === 'INSERT' || upper === 'UPDATE' || upper === 'DELETE';
}

export function getAuditOperationKind(action: string): AuditOperationKind {
  const lower = action.trim().toLowerCase();
  if (lower === 'insert' || lower.endsWith('.created') || lower.includes('insert')) {
    return 'create';
  }
  if (lower === 'delete' || lower.endsWith('.deleted') || lower.includes('delete')) {
    return 'delete';
  }
  return 'update';
}

function valuesConflict(a: unknown, b: unknown): boolean {
  if (a === undefined || b === undefined) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return true;
    return a.some((v, idx) => String(v) !== String(b[idx]));
  }
  return String(a) !== String(b);
}

function payloadsAreCompatible(a: AuditLog, b: AuditLog): boolean {
  const opA = getAuditOperationKind(a.action);
  if (opA === 'create' || opA === 'delete') {
    return true;
  }

  const newA = asAuditRecord(a.new_data);
  const newB = asAuditRecord(b.new_data);
  if (!newA || !newB) return true;

  const comparableKeys = [
    'status',
    'assigned_worker_id',
    'priority',
    'department_id',
    'room_number',
    'is_available',
    'price_bam',
    'is_active',
    'title',
    'item_name',
    'role',
    'name',
    'description',
    'routing_keywords',
    'department_access_mode',
    'max_departments_limit',
    'rag_access_mode',
    'max_rag_limit',
    'can_view_chat_history',
    'source_file_name',
    'import_batch_id',
    'section_order',
    'content',
    'phone_number',
  ];

  for (const key of comparableKeys) {
    if (key in newA && key in newB && valuesConflict(newA[key], newB[key])) {
      return false;
    }
  }
  return true;
}

function mergeAuditPair(primary: AuditLog, duplicate: AuditLog): AuditLog {
  const primaryRaw = isRawSqlAction(primary.action);
  const duplicateRaw = isRawSqlAction(duplicate.action);

  // Prefer semantic action (e.g. ticket.status_updated) over raw SQL INSERT/UPDATE/DELETE
  const chosenAction =
    primaryRaw && !duplicateRaw ? duplicate.action : primary.action;

  const oldPrimary = asAuditRecord(primary.old_data);
  const oldDup = asAuditRecord(duplicate.old_data);
  const oldPrimaryKeys = oldPrimary ? Object.keys(oldPrimary).length : 0;
  const oldDupKeys = oldDup ? Object.keys(oldDup).length : 0;
  const chosenOldData =
    oldDupKeys > oldPrimaryKeys ? duplicate.old_data : primary.old_data ?? duplicate.old_data;

  const newPrimary = asAuditRecord(primary.new_data);
  const newDup = asAuditRecord(duplicate.new_data);
  const newPrimaryKeys = newPrimary ? Object.keys(newPrimary).length : 0;
  const newDupKeys = newDup ? Object.keys(newDup).length : 0;
  const chosenNewData =
    newDupKeys > newPrimaryKeys ? duplicate.new_data : primary.new_data ?? duplicate.new_data;

  return {
    ...primary,
    action: chosenAction,
    hotel_id: primary.hotel_id ?? duplicate.hotel_id,
    department_id: primary.department_id ?? duplicate.department_id,
    actor_id: primary.actor_id ?? duplicate.actor_id,
    actor_role:
      primary.actor_role && primary.actor_role !== 'system'
        ? primary.actor_role
        : duplicate.actor_role ?? primary.actor_role,
    old_data: chosenOldData,
    new_data: chosenNewData,
  };
}

export function isMatchingTriggerLog(existing: AuditLog, candidate: AuditLog): boolean {
  if (existing.entity_type !== candidate.entity_type) return false;
  if (String(existing.entity_id) !== String(candidate.entity_id)) return false;
  if (getAuditOperationKind(existing.action) !== getAuditOperationKind(candidate.action)) {
    return false;
  }
  const timeA = new Date(existing.created_at).getTime();
  const timeB = new Date(candidate.created_at).getTime();
  if (!Number.isFinite(timeA) || !Number.isFinite(timeB)) return false;
  if (Math.abs(timeA - timeB) > 15_000) return false;
  return payloadsAreCompatible(existing, candidate);
}

/**
 * Deduplicates audit log entries caused by DB triggers firing alongside frontend audit inserts
 * or double triggers, keeping a single clean entry sorted by created_at descending.
 */
export function deduplicateAuditLogs(logs: AuditLog[]): AuditLog[] {
  const sorted = [...logs].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const result: AuditLog[] = [];
  const seenIds = new Set<string>();

  for (const item of sorted) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    const itemMs = new Date(item.created_at).getTime();
    const itemOp = getAuditOperationKind(item.action);

    const dupIndex = result.findIndex((kept) => {
      if (kept.entity_type !== item.entity_type) return false;
      if (String(kept.entity_id) !== String(item.entity_id)) return false;
      if (kept.hotel_id !== null && item.hotel_id !== null && kept.hotel_id !== item.hotel_id) {
        return false;
      }
      if (getAuditOperationKind(kept.action) !== itemOp) return false;
      const keptMs = new Date(kept.created_at).getTime();
      if (!Number.isFinite(itemMs) || !Number.isFinite(keptMs)) return false;
      if (Math.abs(keptMs - itemMs) > 15_000) return false;
      return payloadsAreCompatible(kept, item);
    });

    if (dupIndex >= 0) {
      result[dupIndex] = mergeAuditPair(result[dupIndex], item);
    } else {
      result.push(item);
    }
  }

  return result;
}

const EN_ACTION_LABELS: Record<string, string> = {
  'hotel.created': 'Hotel created',
  'hotel.updated': 'Hotel updated',
  'hotel.deleted': 'Hotel deleted',
  'department.created': 'Department created',
  'department.enabled': 'Department enabled',
  'department.disabled': 'Department disabled',
  'department.updated': 'Department updated',
  'department.deleted': 'Department deleted',
  'department_catalog.created': 'Global department added',
  'department_catalog.updated': 'Global department updated',
  'department_catalog.deleted': 'Global department deleted',
  'user.created': 'User created',
  'user.updated': 'User updated',
  'user.deleted': 'User deleted',
  'ticket.created': 'Ticket created',
  'ticket.updated': 'Ticket updated',
  'ticket.deleted': 'Ticket deleted',
  'ticket.assigned': 'Worker assigned',
  'ticket.unassigned': 'Worker unassigned',
  'ticket.status_updated': 'Ticket status updated',
  'rag_knowledge.created': 'RAG entry added',
  'rag_knowledge.updated': 'RAG entry updated',
  'rag_knowledge.deleted': 'RAG entry deleted',
  'statutory_document.created': 'Statutory document added',
  'statutory_document.updated': 'Statutory document updated',
  'statutory_document.deleted': 'Statutory section deleted',
  'statutory_document.batch_deleted': 'Statutory import batch deleted',
  'room_service_menu.created': 'Menu item added',
  'room_service_menu.updated': 'Menu item updated',
  'room_service_menu.deleted': 'Menu item deleted',
  'room.created': 'Room added',
  'room.updated': 'Room updated',
  'room.deleted': 'Room deleted',
  'room.enabled': 'Room activated',
  'room.disabled': 'Room deactivated',
};

function inferSemanticAction(log: AuditLog): string {
  const rawLower = log.action.trim().toLowerCase();
  const oldData = asAuditRecord(log.old_data);
  const newData = asAuditRecord(log.new_data);

  if (!isRawSqlAction(log.action)) {
    return rawLower;
  }

  const op = getAuditOperationKind(log.action);

  if (log.entity_type === 'hotel_rag_knowledge') {
    if (op === 'create') return 'rag_knowledge.created';
    if (op === 'delete') return 'rag_knowledge.deleted';
    return 'rag_knowledge.updated';
  }

  if (
    log.entity_type === 'hotel_statutory_documents' ||
    log.entity_type === 'hotel_statutory_document'
  ) {
    if (op === 'create') return 'statutory_document.created';
    if (op === 'delete') return 'statutory_document.deleted';
    return 'statutory_document.updated';
  }

  if (log.entity_type === 'room_service_menu') {
    if (op === 'create') return 'room_service_menu.created';
    if (op === 'delete') return 'room_service_menu.deleted';
    return 'room_service_menu.updated';
  }

  if (log.entity_type === 'ticket') {
    if (op === 'create') return 'ticket.created';
    if (op === 'delete') return 'ticket.deleted';
    if (oldData && newData) {
      const workerChanged = oldData.assigned_worker_id !== newData.assigned_worker_id;
      const statusChanged = oldData.status !== newData.status;
      const priorityChanged = oldData.priority !== newData.priority;
      const deptChanged = oldData.department_id !== newData.department_id;
      const roomChanged = oldData.room_number !== newData.room_number;
      const summaryChanged =
        oldData.bosnian_croatian_summary !== newData.bosnian_croatian_summary;

      if (workerChanged && !statusChanged && !priorityChanged && !deptChanged && !roomChanged && !summaryChanged) {
        return newData.assigned_worker_id ? 'ticket.assigned' : 'ticket.unassigned';
      }
      if (statusChanged && !workerChanged && !priorityChanged && !deptChanged && !roomChanged && !summaryChanged) {
        return 'ticket.status_updated';
      }
    }
    return 'ticket.updated';
  }

  if (log.entity_type === 'user') {
    if (op === 'create') return 'user.created';
    if (op === 'delete') return 'user.deleted';
    return 'user.updated';
  }

  if (log.entity_type === 'department') {
    if (op === 'create') return 'department.created';
    if (op === 'delete') return 'department.deleted';
    if (oldData && newData && oldData.is_active !== newData.is_active) {
      return newData.is_active ? 'department.enabled' : 'department.disabled';
    }
    return 'department.updated';
  }

  if (log.entity_type === 'department_catalog') {
    if (op === 'create') return 'department_catalog.created';
    if (op === 'delete') return 'department_catalog.deleted';
    return 'department_catalog.updated';
  }

  if (log.entity_type === 'hotel') {
    if (op === 'create') return 'hotel.created';
    if (op === 'delete') return 'hotel.deleted';
    return 'hotel.updated';
  }

  if (log.entity_type === 'room') {
    if (op === 'create') return 'room.created';
    if (op === 'delete') return 'room.deleted';
    if (oldData && newData && oldData.is_active !== newData.is_active) {
      return newData.is_active ? 'room.enabled' : 'room.disabled';
    }
    return 'room.updated';
  }

  if (op === 'create') return 'record.created';
  if (op === 'delete') return 'record.deleted';
  return 'record.updated';
}

export function normalizeAuditActionLabel(
  log: AuditLog,
  locale: 'en' | 'bs'
): string {
  const semantic = inferSemanticAction(log);

  if (locale === 'bs') {
    if (semantic === 'department.updated') return 'Odjel ažuriran';
    if (semantic === 'department.deleted') return 'Odjel obrisan';
    if (semantic === 'record.created') return 'Zapis kreiran';
    if (semantic === 'record.updated') return 'Zapis ažuriran';
    if (semantic === 'record.deleted') return 'Zapis obrisan';
    const mapped = displayActionBs(semantic);
    if (!isRawSqlAction(mapped) && mapped !== semantic) {
      return mapped;
    }
    const op = getAuditOperationKind(log.action);
    if (op === 'create') return 'Zapis kreiran';
    if (op === 'delete') return 'Zapis obrisan';
    return 'Zapis ažuriran';
  }

  if (EN_ACTION_LABELS[semantic]) {
    return EN_ACTION_LABELS[semantic];
  }
  const op = getAuditOperationKind(log.action);
  if (op === 'create') return 'Record created';
  if (op === 'delete') return 'Record deleted';
  return 'Record updated';
}
