import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, MessageSquarePlus, X } from 'lucide-react';
import { TicketPriorityText, TicketStatusText } from './TicketStatusText';
import {
  displayGuestLanguageBs,
  displayTicketNoteAuthorRole,
  formatDateTimeBs,
  translateErrorToBs,
} from '../lib/i18nBs';
import { formatTicketNumber } from '../lib/ticketFilters';
import type {
  StaffUser,
  Ticket,
  TicketNote,
  TicketNoteAuthorRole,
} from '../types/iprijava';

interface TicketDetailNotesModalProps {
  open: boolean;
  ticket: Ticket | null;
  notes: TicketNote[];
  users: StaffUser[];
  departmentLabel: string;
  hotelLabel?: string | null;
  locale?: 'bs' | 'en';
  canAddNote: boolean;
  onClose: () => void;
  onFetchNotes: (ticketId: string) => Promise<{ ok: boolean; notes: TicketNote[]; error?: string }>;
  onAddNote: (
    ticket: Ticket,
    noteText: string
  ) => Promise<{ ok: boolean; note?: TicketNote; error?: string }>;
}

const AUTHOR_BADGE_STYLES: Record<TicketNoteAuthorRole, string> = {
  guest: 'text-sky-800 bg-sky-50 border-sky-200',
  worker: 'text-teal-900 bg-teal-50 border-teal-200',
  supervisor: 'text-indigo-900 bg-indigo-50 border-indigo-200',
  admin: 'text-amber-900 bg-amber-50 border-amber-200',
  superadmin: 'text-slate-800 bg-slate-100 border-slate-300',
  system: 'text-slate-600 bg-slate-50 border-slate-200',
};

export function TicketDetailNotesModal({
  open,
  ticket,
  notes,
  users,
  departmentLabel,
  hotelLabel,
  locale = 'bs',
  canAddNote,
  onClose,
  onFetchNotes,
  onAddNote,
}: TicketDetailNotesModalProps) {
  const isEn = locale === 'en';
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [expandedOriginalIds, setExpandedOriginalIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open || !ticket) return;
    let cancelled = false;
    setFetchError(null);
    setSubmitError(null);
    setNoteInput('');
    setExpandedOriginalIds({});
    setLoadingNotes(true);

    void onFetchNotes(ticket.id).then((res) => {
      if (cancelled) return;
      setLoadingNotes(false);
      if (!res.ok && res.error) {
        setFetchError(isEn ? res.error : translateErrorToBs(res.error));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, ticket?.id, onFetchNotes, isEn]);

  const orderedNotes = useMemo(
    () =>
      [...notes].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      ),
    [notes]
  );

  const userById = useMemo(() => {
    const map = new Map<string, StaffUser>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  if (!open || !ticket) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = noteInput.trim();
    if (!trimmed) {
      setSubmitError(isEn ? 'Please enter a note before submitting.' : 'Unesite tekst napomene prije slanja.');
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await onAddNote(ticket, trimmed);
      if (!res.ok) {
        setSubmitError(
          res.error
            ? isEn
              ? res.error
              : translateErrorToBs(res.error)
            : isEn
            ? 'Failed to save note.'
            : 'Spremanje napomene nije uspjelo.'
        );
        return;
      }
      setNoteInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleOriginal = (noteId: string) => {
    setExpandedOriginalIds((prev) => ({ ...prev, [noteId]: !prev[noteId] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-detail-modal-title"
    >
      <div className="bg-white border-l border-slate-200 w-full max-w-xl h-full flex flex-col shadow-xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span
                id="ticket-detail-modal-title"
                className="font-mono text-sm font-semibold text-slate-900 tabular-nums"
              >
                {isEn
                  ? `Ticket ${formatTicketNumber(ticket.ticket_number)}`
                  : `Radni nalog ${formatTicketNumber(ticket.ticket_number)}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {isEn ? `Room ${ticket.room_number}` : `Soba ${ticket.room_number}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>{departmentLabel}</span>
              {hotelLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 font-medium">{hotelLabel}</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <TicketPriorityText priority={ticket.priority} locale={locale} />
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <TicketStatusText status={ticket.status} locale={locale} />
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {formatDateTimeBs(ticket.created_at)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label={isEn ? 'Close ticket details' : 'Zatvori detalje naloga'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Ticket Request Overview */}
          <div className="space-y-2 pb-5 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
              {ticket.bosnian_croatian_summary}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              <span className="font-mono text-[11px] text-slate-700">
                {displayGuestLanguageBs(ticket.guest_language)}:
              </span>{' '}
              {ticket.original_guest_message}
            </p>
          </div>

          {/* Ticket Notes Timeline */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {isEn
                  ? `Notes${orderedNotes.length > 0 ? ` (${orderedNotes.length})` : ''}`
                  : `Napomene${orderedNotes.length > 0 ? ` (${orderedNotes.length})` : ''}`}
              </h4>
              {loadingNotes && orderedNotes.length > 0 && (
                <span className="text-[11px] text-slate-400">
                  {isEn ? 'Refreshing...' : 'Osvježavanje...'}
                </span>
              )}
            </div>

            {fetchError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {fetchError}
              </div>
            )}

            {loadingNotes && orderedNotes.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isEn ? 'Loading notes...' : 'Učitavanje napomena...'}
              </p>
            ) : orderedNotes.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isEn ? 'No additional notes.' : 'Nema dodatnih napomena.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {orderedNotes.map((note) => {
                  const authorUser = note.author_user_id
                    ? userById.get(note.author_user_id)
                    : undefined;
                  const roleStyle =
                    AUTHOR_BADGE_STYLES[note.author_role] ?? AUTHOR_BADGE_STYLES.system;
                  const hasOriginalDiff =
                    Boolean(note.note_original && note.note_original.trim() !== '') &&
                    note.note_original!.trim().toLowerCase() !==
                      note.note_bosnian_croatian.trim().toLowerCase();
                  const isExpanded = Boolean(expandedOriginalIds[note.id]);

                  return (
                    <li key={note.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium rounded border ${roleStyle}`}
                          >
                            {displayTicketNoteAuthorRole(note.author_role, locale)}
                          </span>
                          {authorUser && (
                            <span className="text-xs font-medium text-slate-800 truncate">
                              {authorUser.full_name}
                            </span>
                          )}
                        </div>
                        <time
                          dateTime={note.created_at}
                          className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap"
                        >
                          {formatDateTimeBs(note.created_at)}
                        </time>
                      </div>

                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                        {note.note_bosnian_croatian}
                      </p>

                      {hasOriginalDiff && (
                        <div className="pt-0.5">
                          <button
                            type="button"
                            onClick={() => toggleOriginal(note.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                            <span>{isEn ? 'Original note' : 'Izvorna napomena'}</span>
                          </button>
                          {isExpanded && (
                            <p className="mt-1 pl-3 border-l border-slate-200 text-xs text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                              {note.note_original}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Staff Note Input Footer */}
        {canAddNote && (
          <form
            onSubmit={handleSubmit}
            className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 space-y-3 shrink-0"
          >
            <label
              htmlFor="new-ticket-note-input"
              className="block text-xs font-medium text-slate-700"
            >
              {isEn ? 'Add internal note (BS/HR)' : 'Dodaj napomenu'}
            </label>
            <textarea
              id="new-ticket-note-input"
              rows={2}
              value={noteInput}
              disabled={submitting}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder={
                isEn
                  ? 'Write a note or follow-up update for this ticket...'
                  : 'Upišite dodatnu napomenu ili zapažanje za ovaj nalog...'
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20 focus:border-teal-900 disabled:opacity-60"
            />
            {submitError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {submitError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
              >
                {isEn ? 'Close' : 'Zatvori'}
              </button>
              <button
                type="submit"
                disabled={submitting || noteInput.trim().length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? isEn
                      ? 'Saving...'
                      : 'Spremanje...'
                    : isEn
                    ? 'Add Note'
                    : 'Dodaj napomenu'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
