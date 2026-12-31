import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translateErrorToBs } from '../lib/i18nBs';
import { getPasswordResetRedirectUrl, getSupabaseClient } from '../lib/supabase';
import type { UserRole } from '../types/iprijava';

const ROLE_ROUTE: Record<UserRole, string> = {
  superadmin: '/superadmin',
  admin: '/admin',
  supervisor: '/supervisor',
  worker: '/worker',
  reception: '/reception',
};

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage() {
  const { currentUser, authChecking, isPasswordRecoverySession } = useApp();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (
      !authChecking &&
      !isPasswordRecoverySession &&
      currentUser &&
      currentUser.account_status === 'active'
    ) {
      navigate(
        currentUser.must_change_password ? '/set-new-password' : ROLE_ROUTE[currentUser.role],
        { replace: true }
      );
    }
  }, [authChecking, currentUser, isPasswordRecoverySession, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) {
      return;
    }

    setError(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Unesite svoju poslovnu e-poštu.');
      return;
    }
    if (!EMAIL_FORMAT_REGEX.test(trimmedEmail)) {
      setError('Unesite ispravnu adresu e-pošte (npr. ime@hotel.ba).');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError('Supabase klijent nije konfigurisan.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { error: resetErr } = await client.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: getPasswordResetRedirectUrl(),
      });

      if (resetErr) {
        setError(translateErrorToBs(resetErr.message));
        return;
      }

      setSuccessMessage(
        'Ako postoji nalog povezan s ovom adresom e-pošte, poslali smo upute i link za resetovanje lozinke.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? translateErrorToBs(err.message)
          : 'Slanje linka za resetovanje lozinke nije uspjelo.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
          iPrijava
        </span>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Nazad na prijavu</span>
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <section className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-900">
              <Mail className="w-4 h-4" />
              <span>Oporavak pristupa</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Zaboravili ste lozinku?
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Unesite svoju poslovnu adresu e-pošte kako bismo vam poslali link za postavljanje nove lozinke.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Poslovna e-pošta
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                disabled={submitting}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                  if (successMessage) setSuccessMessage(null);
                }}
                placeholder="ime@hotel.ba"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 leading-relaxed"
              >
                {error}
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900 leading-relaxed flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Slanje zahtjeva...' : 'Pošalji link za resetovanje'}
            </button>

            <div className="pt-1 text-center">
              <Link
                to="/login"
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Nazad na prijavu
              </Link>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
