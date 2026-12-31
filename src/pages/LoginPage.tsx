import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translateErrorToBs } from '../lib/i18nBs';
import { initialRecoveryUrlSnapshot, isRecoveryCallbackUrl } from '../lib/supabase';
import type { UserRole } from '../types/iprijava';

const ROLE_ROUTE: Record<UserRole, string> = {
  superadmin: '/superadmin',
  admin: '/admin',
  supervisor: '/supervisor',
  worker: '/worker',
  reception: '/reception',
};

interface LoginLocationState {
  passwordResetSuccess?: boolean;
}

export function LoginPage() {
  const {
    currentUser,
    authChecking,
    authError,
    isPasswordRecoverySession,
    clearAuthError,
    loginWithEmail,
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as LoginLocationState | null) ?? null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [passwordResetSuccess, setPasswordResetSuccess] = useState(
    Boolean(locationState?.passwordResetSuccess)
  );

  useEffect(() => {
    if (locationState?.passwordResetSuccess) {
      setPasswordResetSuccess(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, locationState?.passwordResetSuccess, navigate]);

  const hasInitialRecoverySignal = Boolean(
    !passwordResetSuccess &&
      !locationState?.passwordResetSuccess &&
      (initialRecoveryUrlSnapshot.hasImplicitRecoveryToken ||
        initialRecoveryUrlSnapshot.type === 'recovery' ||
        initialRecoveryUrlSnapshot.code ||
        (initialRecoveryUrlSnapshot.errorDescription &&
          isRecoveryCallbackUrl(initialRecoveryUrlSnapshot)))
  );

  useEffect(() => {
    if (
      (isPasswordRecoverySession || hasInitialRecoverySignal) &&
      !passwordResetSuccess &&
      !locationState?.passwordResetSuccess
    ) {
      navigate('/reset-password', { replace: true });
      return;
    }
    if (
      !authChecking &&
      currentUser &&
      currentUser.account_status === 'active'
    ) {
      navigate(
        currentUser.must_change_password ? '/set-new-password' : ROLE_ROUTE[currentUser.role],
        { replace: true }
      );
    }
  }, [authChecking, currentUser, hasInitialRecoverySignal, isPasswordRecoverySession, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPasswordResetSuccess(false);
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await loginWithEmail(email, password);
      if (!res.ok || !res.user) {
        setError(res.error ? translateErrorToBs(res.error) : 'Prijava nije uspjela.');
        return;
      }
      navigate(
        res.user.must_change_password ? '/set-new-password' : ROLE_ROUTE[res.user.role],
        { replace: true }
      );
    } catch (err) {
      setError(err instanceof Error ? translateErrorToBs(err.message) : 'Prijava nije uspjela.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || (authError ? translateErrorToBs(authError) : null);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
          iPrijava
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <section className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Prijava na portal za osoblje
            </h1>
            <p className="text-sm text-slate-600 mt-1.5">
              Prijavite se sa svojim iPrijava korisničkim podacima za pristup kontrolnoj tabli.
            </p>
          </div>

          {passwordResetSuccess && (
            <div
              role="status"
              className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900 leading-relaxed flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Vaša lozinka je uspješno promijenjena. Sada se možete prijaviti sa novom lozinkom.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Poslovna e-pošta
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                  if (authError) clearAuthError();
                }}
                placeholder="ime@hotel.ba"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                  Lozinka
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-teal-900 hover:text-teal-700"
                >
                  Zaboravili ste lozinku?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                  if (authError) clearAuthError();
                }}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
              />
            </div>

            {displayError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 leading-relaxed"
              >
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || authChecking}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Prijavljivanje...' : 'Prijavi se'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
