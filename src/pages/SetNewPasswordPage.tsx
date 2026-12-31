import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
import {
  PasswordConfirmFields,
  validatePasswordPair,
} from '../components/PasswordConfirmFields';
import {
  DEACTIVATED_ACCOUNT_MESSAGE,
  DELETED_ACCOUNT_MESSAGE,
  useApp,
} from '../context/AppContext';
import { translateErrorToBs } from '../lib/i18nBs';
import type { UserRole } from '../types/iprijava';

const ROLE_ROUTE: Record<UserRole, string> = {
  superadmin: '/superadmin',
  admin: '/admin',
  supervisor: '/supervisor',
  worker: '/worker',
  reception: '/reception',
};

export function SetNewPasswordPage() {
  const {
    currentUser,
    authChecking,
    isPasswordRecoverySession,
    completeFirstSignInPasswordChange,
    logout,
  } = useApp();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inactiveReason =
    currentUser?.account_status === 'deleted'
      ? DELETED_ACCOUNT_MESSAGE
      : currentUser?.account_status === 'deactivated'
      ? DEACTIVATED_ACCOUNT_MESSAGE
      : null;

  useEffect(() => {
    if (!authChecking && inactiveReason) {
      void logout(inactiveReason);
    }
  }, [authChecking, inactiveReason, logout]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        Provjera sesije...
      </div>
    );
  }

  if (isPasswordRecoverySession) {
    return <Navigate to="/reset-password" replace />;
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (inactiveReason) {
    return <Navigate to="/login" replace />;
  }

  if (!currentUser.must_change_password) {
    return <Navigate to={ROLE_ROUTE[currentUser.role]} replace />;
  }

  const isBs = currentUser.role !== 'superadmin';
  const locale = isBs ? 'bs' : 'en';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setError(null);

    const validation = validatePasswordPair(newPassword, confirmPassword, locale);
    if (!validation.isValid) {
      return;
    }

    setSubmitting(true);
    try {
      const res = await completeFirstSignInPasswordChange(newPassword);
      if (!res.ok || !res.user) {
        setError(
          res.error
            ? isBs
              ? translateErrorToBs(res.error)
              : res.error
            : isBs
            ? 'Promjena lozinke nije uspjela.'
            : 'Failed to update password.'
        );
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      setSubmitAttempted(false);
      navigate(ROLE_ROUTE[res.user.role], { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setNewPassword('');
    setConfirmPassword('');
    setSubmitAttempted(false);
    setError(null);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
          iPrijava
        </span>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <LogOut className="w-4 h-4" />
          <span>{isBs ? 'Odjavi se' : 'Sign Out'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <section className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-900">
              <KeyRound className="w-4 h-4" />
              <span>{isBs ? 'Prva prijava na sistem' : 'First Sign-In Security Step'}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              {isBs ? 'Postavite novu lozinku' : 'Set New Password'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isBs
                ? 'Prijavili ste se sa privremenom lozinkom. Postavite novu ličnu lozinku prije pristupa kontrolnoj tabli.'
                : 'You signed in with a temporary password. Set a new personal password before accessing your dashboard.'}
            </p>
            <div className="pt-1 text-xs text-slate-500">
              <span className="font-medium text-slate-800">{currentUser.full_name}</span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              <span className="font-mono">{currentUser.email}</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <PasswordConfirmFields
              idPrefix="first-signin"
              locale={locale}
              password={newPassword}
              confirmPassword={confirmPassword}
              onPasswordChange={(val) => {
                setNewPassword(val);
                if (error) setError(null);
              }}
              onConfirmPasswordChange={(val) => {
                setConfirmPassword(val);
                if (error) setError(null);
              }}
              submitAttempted={submitAttempted}
              disabled={submitting}
              passwordLabel={isBs ? 'Nova lozinka' : 'New Password'}
              confirmLabel={isBs ? 'Potvrdi novu lozinku' : 'Confirm New Password'}
              passwordPlaceholder={
                isBs
                  ? 'Najmanje 6 znakova (drugačija od privremene)'
                  : 'Minimum 6 characters (different from temporary)'
              }
              confirmPlaceholder={
                isBs ? 'Ponovo unesite novu lozinku' : 'Re-enter new password'
              }
            />

            {error && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting
                ? isBs
                  ? 'Spremanje lozinke...'
                  : 'Saving Password...'
                : isBs
                ? 'Sačuvaj novu lozinku i nastavi'
                : 'Save New Password & Continue'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
