import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import {
  PasswordConfirmFields,
  validatePasswordPair,
} from '../components/PasswordConfirmFields';
import { useApp } from '../context/AppContext';
import { translateErrorToBs } from '../lib/i18nBs';
import {
  clearInitialRecoveryUrlSnapshot,
  getSupabaseClient,
  initialRecoveryUrlSnapshot,
  isRecoveryCallbackUrl,
  readRecoveryUrlSnapshot,
} from '../lib/supabase';

const INVALID_RECOVERY_LINK_MESSAGE =
  'Link za resetovanje lozinke nije važeći, nedostaje ili je istekao. Zatražite novi link za oporavak lozinke.';

export function ResetPasswordPage() {
  const { isPasswordRecoverySession, clearPasswordRecoverySession } = useApp();
  const navigate = useNavigate();

  const [checkingLink, setCheckingLink] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  const submittingRef = useRef(false);
  const completedRef = useRef(false);
  const recoveryEventSeenRef = useRef(isPasswordRecoverySession);
  const isPasswordRecoverySessionRef = useRef(isPasswordRecoverySession);
  const verifiedTokenHashRef = useRef<string | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isPasswordRecoverySessionRef.current = isPasswordRecoverySession;
    if (isPasswordRecoverySession) {
      recoveryEventSeenRef.current = true;
    }
  }, [isPasswordRecoverySession]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setError('Supabase klijent nije konfigurisan.');
      setCheckingLink(false);
      return;
    }

    let active = true;

    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      if (!active || completedRef.current) return;
      if (event === 'PASSWORD_RECOVERY' && session?.user) {
        recoveryEventSeenRef.current = true;
        setHasRecoverySession(true);
        setError(null);
        setCheckingLink(false);
      } else if (event === 'SIGNED_OUT') {
        recoveryEventSeenRef.current = false;
        setHasRecoverySession(false);
      }
    });

    const validateRecoverySession = async () => {
      try {
        const liveSnapshot = readRecoveryUrlSnapshot();
        const urlSnapshot = isRecoveryCallbackUrl(liveSnapshot)
          ? liveSnapshot
          : initialRecoveryUrlSnapshot;

        if (urlSnapshot.errorDescription) {
          if (active) {
            setError(translateErrorToBs(urlSnapshot.errorDescription));
            setHasRecoverySession(false);
            setCheckingLink(false);
          }
          return;
        }

        // Wait for GoTrueClient's built-in URL session detection (implicit hash or PKCE code)
        const initResult = await client.auth.initialize();
        if (!active) return;

        if (initResult?.error) {
          setError(translateErrorToBs(initResult.error.message));
          setHasRecoverySession(false);
          setCheckingLink(false);
          return;
        }

        // Support custom Supabase email templates passing ?token_hash=...&type=recovery
        if (
          urlSnapshot.tokenHash &&
          urlSnapshot.type === 'recovery' &&
          verifiedTokenHashRef.current !== urlSnapshot.tokenHash
        ) {
          verifiedTokenHashRef.current = urlSnapshot.tokenHash;
          const { data: otpData, error: otpErr } = await client.auth.verifyOtp({
            token_hash: urlSnapshot.tokenHash,
            type: 'recovery',
          });
          if (!active) return;
          if (otpErr || !otpData.session) {
            setError(
              translateErrorToBs(otpErr?.message || INVALID_RECOVERY_LINK_MESSAGE)
            );
            setHasRecoverySession(false);
            setCheckingLink(false);
            return;
          }
          recoveryEventSeenRef.current = true;
        }

        // GoTrueClient schedules PASSWORD_RECOVERY via setTimeout(..., 0) after _initialize()
        if (isRecoveryCallbackUrl(urlSnapshot) && !recoveryEventSeenRef.current) {
          await new Promise((resolve) => window.setTimeout(resolve, 100));
          if (!active) return;
        }

        const { data: sessionData, error: sessionErr } = await client.auth.getSession();
        if (!active) return;

        if (sessionErr || !sessionData.session) {
          if (urlSnapshot.code && !recoveryEventSeenRef.current) {
            setError(
              'Link za resetovanje lozinke nije moguće potvrditi u ovom pregledniku ili je istekao. Otvorite link u istom pregledniku u kojem ste ga zatražili ili zatražite novi link.'
            );
          } else {
            setError(
              sessionErr ? translateErrorToBs(sessionErr.message) : INVALID_RECOVERY_LINK_MESSAGE
            );
          }
          setHasRecoverySession(false);
          setCheckingLink(false);
          return;
        }

        // Verify the recovery session JWT against the Supabase Auth server
        const { data: userData, error: userErr } = await client.auth.getUser();
        if (!active) return;

        if (userErr || !userData.user) {
          setError(
            translateErrorToBs(userErr?.message || INVALID_RECOVERY_LINK_MESSAGE)
          );
          setHasRecoverySession(false);
          setCheckingLink(false);
          return;
        }

        const hasAuthenticRecoveryContext = Boolean(
          recoveryEventSeenRef.current ||
            isPasswordRecoverySessionRef.current ||
            urlSnapshot.hasImplicitRecoveryToken ||
            (urlSnapshot.tokenHash &&
              urlSnapshot.type === 'recovery' &&
              verifiedTokenHashRef.current === urlSnapshot.tokenHash)
        );

        if (!hasAuthenticRecoveryContext) {
          setError(INVALID_RECOVERY_LINK_MESSAGE);
          setHasRecoverySession(false);
          setCheckingLink(false);
          return;
        }

        setError(null);
        setHasRecoverySession(true);
      } catch (err) {
        if (active && !completedRef.current) {
          setError(
            err instanceof Error
              ? translateErrorToBs(err.message)
              : INVALID_RECOVERY_LINK_MESSAGE
          );
          setHasRecoverySession(false);
        }
      } finally {
        if (active) {
          setCheckingLink(false);
        }
      }
    };

    void validateRecoverySession();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleReturnToLogin = async () => {
    const client = getSupabaseClient();
    clearInitialRecoveryUrlSnapshot();
    if (isPasswordRecoverySessionRef.current || recoveryEventSeenRef.current) {
      recoveryEventSeenRef.current = false;
      clearPasswordRecoverySession();
      await client?.auth.signOut().catch(() => {});
    }
    navigate('/login', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) {
      return;
    }

    setSubmitAttempted(true);
    setError(null);

    if (!hasRecoverySession) {
      setError(INVALID_RECOVERY_LINK_MESSAGE);
      return;
    }

    const validation = validatePasswordPair(newPassword, confirmPassword, 'bs');
    if (!validation.isValid) {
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
      const { data: userCheck, error: userCheckErr } = await client.auth.getUser();
      if (userCheckErr || !userCheck.user) {
        setHasRecoverySession(false);
        setError(translateErrorToBs(userCheckErr?.message || INVALID_RECOVERY_LINK_MESSAGE));
        return;
      }

      const { data: updatedAuth, error: updateErr } = await client.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        setError(translateErrorToBs(updateErr.message));
        return;
      }

      if (updatedAuth.user?.id) {
        await client
          .from('users')
          .update({ must_change_password: false })
          .eq('id', updatedAuth.user.id);
      }

      completedRef.current = true;
      setNewPassword('');
      setConfirmPassword('');
      setSubmitAttempted(false);
      recoveryEventSeenRef.current = false;
      clearInitialRecoveryUrlSnapshot();
      clearPasswordRecoverySession();
      setCompleted(true);
      await client.auth.signOut().catch(() => {});

      redirectTimerRef.current = window.setTimeout(() => {
        navigate('/login', {
          replace: true,
          state: { passwordResetSuccess: true },
        });
      }, 1500);
    } catch (err) {
      setError(
        err instanceof Error
          ? translateErrorToBs(err.message)
          : 'Promjena lozinke nije uspjela.'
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
        <button
          type="button"
          onClick={() => void handleReturnToLogin()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Nazad na prijavu</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <section className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {checkingLink ? (
            <div className="py-6 text-center text-sm text-slate-600">
              Provjera sesije za oporavak lozinke...
            </div>
          ) : completed ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-900">
                <CheckCircle2 className="w-4 h-4" />
                <span>Lozinka je uspješno promijenjena</span>
              </div>
              <h1 className="font-display text-2xl font-semibold text-slate-900">
                Nova lozinka je sačuvana
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Preusmjeravamo vas na stranicu za prijavu gdje možete koristiti svoju novu lozinku.
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate('/login', {
                    replace: true,
                    state: { passwordResetSuccess: true },
                  })
                }
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors"
              >
                Idi na prijavu
              </button>
            </div>
          ) : !hasRecoverySession ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-red-700">
                <AlertCircle className="w-4 h-4" />
                <span>Sesija oporavka nije važeća</span>
              </div>
              <h1 className="font-display text-xl font-semibold text-slate-900">
                Link za resetovanje nije važeći
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {error || INVALID_RECOVERY_LINK_MESSAGE}
              </p>
              <div className="space-y-2.5 pt-1">
                <Link
                  to="/forgot-password"
                  className="inline-flex w-full justify-center py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors"
                >
                  Zatraži novi link za resetovanje
                </Link>
                <button
                  type="button"
                  onClick={() => void handleReturnToLogin()}
                  className="inline-flex w-full justify-center py-2.5 px-4 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  Nazad na prijavu
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-900">
                  <KeyRound className="w-4 h-4" />
                  <span>Oporavak pristupa</span>
                </div>
                <h1 className="font-display text-2xl font-semibold text-slate-900">
                  Resetovanje lozinke
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Unesite i potvrdite novu lozinku za vaš iPrijava nalog.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <PasswordConfirmFields
                  idPrefix="reset-password"
                  locale="bs"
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
                  passwordLabel="Nova lozinka"
                  confirmLabel="Potvrdi novu lozinku"
                  passwordPlaceholder="Najmanje 6 znakova"
                  confirmPlaceholder="Ponovo unesite novu lozinku"
                />

                {error && (
                  <div
                    role="alert"
                    className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Spremanje lozinke...' : 'Sačuvaj novu lozinku'}
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
