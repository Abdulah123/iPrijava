import React from 'react';
import { AlertTriangle, CheckCircle2, Trash2, UserX, X } from 'lucide-react';
import { displayAccountStatusBs, displayRoleBs } from '../lib/i18nBs';
import type { AccountStatus, StaffUser } from '../types/iprijava';

export type AccountActionType = 'deactivate' | 'reactivate' | 'delete';

export function AccountStatusText({
  status,
  locale = 'en',
}: {
  status: AccountStatus;
  locale?: 'en' | 'bs';
}) {
  const dotColor =
    status === 'active'
      ? 'bg-emerald-500'
      : status === 'deactivated'
      ? 'bg-amber-500'
      : 'bg-red-500';

  const textColor =
    status === 'active'
      ? 'text-emerald-800'
      : status === 'deactivated'
      ? 'text-amber-800'
      : 'text-red-700';

  const label =
    locale === 'bs'
      ? displayAccountStatusBs(status)
      : status === 'active'
      ? 'Active'
      : status === 'deactivated'
      ? 'Deactivated'
      : 'Deleted';

  return (
    <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${textColor}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function AccountActionConfirmModal({
  open,
  user,
  action,
  hotelName,
  locale = 'en',
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  user: StaffUser | null;
  action: AccountActionType | null;
  hotelName?: string | null;
  locale?: 'en' | 'bs';
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open || !user || !action) return null;

  const isBs = locale === 'bs';
  const propertyLabel =
    hotelName?.trim() || (user.hotel_id ? (isBs ? `Hotel #${user.hotel_id}` : `Hotel #${user.hotel_id}`) : 'this hotel');
  const isHotelAdmin = user.role === 'admin';
  const roleDisplay = isBs
    ? displayRoleBs(user.role)
    : user.role === 'admin'
    ? 'Hotel Admin'
    : user.role === 'supervisor'
    ? 'Supervisor'
    : user.role === 'reception'
    ? 'Reception (View-Only Front Desk)'
    : 'Worker';

  const title = isBs
    ? action === 'deactivate'
      ? 'Deaktivirati nalog osoblja?'
      : action === 'reactivate'
      ? 'Reaktivirati nalog osoblja?'
      : 'Trajno obrisati nalog osoblja?'
    : action === 'deactivate'
    ? isHotelAdmin
      ? 'Deactivate Hotel Admin & Offboard Hotel?'
      : `Deactivate ${roleDisplay}?`
    : action === 'reactivate'
    ? isHotelAdmin
      ? 'Reactivate Hotel Admin & Restore Hotel?'
      : `Reactivate ${roleDisplay}?`
    : isHotelAdmin
    ? 'Delete Hotel Admin & Remove Hotel Access?'
    : `Delete ${roleDisplay}?`;

  const description = (() => {
    if (isBs) {
      if (action === 'deactivate') {
        return `Deaktivacija naloga za ${user.full_name} (${roleDisplay}) odmah će blokirati prijavu ovom članu osoblja. Ostali nalozi i QR kodovi soba u hotelu ostaju aktivni, a pristup možete vratiti u bilo kojem trenutku putem opcije Reaktiviraj.`;
      }
      if (action === 'reactivate') {
        return `Reaktivacija naloga za ${user.full_name} (${roleDisplay}) ponovo će omogućiti prijavu i pristup dodijeljenoj kontrolnoj tabli.`;
      }
      return `Brisanje profila za ${user.full_name} (${roleDisplay}) trajno će označiti ovaj nalog kao obrisan i onemogućiti sve buduće prijave. Ostali nalozi i sobe hotela ostaju nepromijenjeni. Ova radnja se ne može poništiti.`;
    }

    if (isHotelAdmin) {
      if (action === 'deactivate') {
        return `Deactivating Hotel Admin ${user.full_name} will deactivate this Admin, all Supervisors and Workers in ${propertyLabel}, and disable all QR codes and room links for ${propertyLabel}. Access can be restored later via Reactivate.`;
      }
      if (action === 'reactivate') {
        return `Reactivating Hotel Admin ${user.full_name} will reactivate this Admin, all deactivated Supervisors and Workers in ${propertyLabel}, and re-enable QR codes and room links for ${propertyLabel} (within any room plan limit).`;
      }
      return `Deleting Hotel Admin ${user.full_name} will permanently mark this Admin and all Supervisors and Workers in ${propertyLabel} as deleted, deactivate ${propertyLabel}, and permanently delete all rooms and QR links for ${propertyLabel}. This cannot be undone.`;
    }

    if (action === 'deactivate') {
      return `Deactivating ${roleDisplay} ${user.full_name} will apply only to this individual staff account and immediately block their sign-in access. All other staff and QR links remain active.`;
    }
    if (action === 'reactivate') {
      return `Reactivating ${roleDisplay} ${user.full_name} will restore sign-in access for this individual staff account.`;
    }
    return `Deleting ${roleDisplay} ${user.full_name} will apply only to this individual staff account, marking it as deleted and permanently blocking future sign-ins. This cannot be undone.`;
  })();

  const confirmLabel = isBs
    ? busy
      ? 'Obrada...'
      : action === 'deactivate'
      ? 'Deaktiviraj nalog'
      : action === 'reactivate'
      ? 'Reaktiviraj nalog'
      : 'Obriši nalog'
    : busy
    ? 'Processing...'
    : action === 'deactivate'
    ? 'Confirm Deactivation'
    : action === 'reactivate'
    ? 'Confirm Reactivation'
    : 'Confirm Deletion';

  const cancelLabel = isBs ? 'Otkaži' : 'Cancel';

  const confirmBtnClass =
    action === 'delete'
      ? 'bg-red-700 hover:bg-red-800 text-white'
      : action === 'deactivate'
      ? 'bg-amber-700 hover:bg-amber-800 text-white'
      : 'bg-teal-950 hover:bg-teal-900 text-white';

  const Icon =
    action === 'delete'
      ? Trash2
      : action === 'deactivate'
      ? UserX
      : CheckCircle2;

  const iconBgClass =
    action === 'delete'
      ? 'bg-red-50 text-red-700 border-red-200'
      : action === 'deactivate'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-action-modal-title"
        className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-lg border shrink-0 ${iconBgClass}`}>
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="account-action-modal-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                {title}
              </h2>
              <p className="text-xs font-mono text-slate-500 mt-0.5">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={isBs ? 'Zatvori prozor' : 'Close dialog'}
            className="p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`p-3 rounded-lg border text-xs leading-relaxed flex items-start gap-2 ${
            action === 'delete'
              ? 'bg-red-50 border-red-200 text-red-900'
              : action === 'deactivate'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {action !== 'reactivate' && (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{description}</span>
        </div>

        {error && (
          <div role="alert" className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 text-xs">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 font-medium rounded-lg transition-colors disabled:opacity-60 ${confirmBtnClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
