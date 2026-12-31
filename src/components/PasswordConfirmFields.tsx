import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export const MIN_PASSWORD_LENGTH = 6;

export interface PasswordValidationResult {
  passwordError: string | null;
  confirmPasswordError: string | null;
  isValid: boolean;
}

export function validatePasswordPair(
  password: string,
  confirmPassword: string,
  locale: 'en' | 'bs' = 'en'
): PasswordValidationResult {
  let passwordError: string | null = null;
  let confirmPasswordError: string | null = null;

  if (!password) {
    passwordError =
      locale === 'bs' ? 'Lozinka je obavezna.' : 'Password is required.';
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    passwordError =
      locale === 'bs'
        ? `Lozinka mora sadržavati najmanje ${MIN_PASSWORD_LENGTH} znakova.`
        : `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }

  if (!confirmPassword) {
    confirmPasswordError =
      locale === 'bs'
        ? 'Potvrda lozinke je obavezna.'
        : 'Please confirm your password.';
  } else if (password !== confirmPassword) {
    confirmPasswordError =
      locale === 'bs'
        ? 'Lozinke se ne podudaraju.'
        : 'Passwords do not match.';
  }

  return {
    passwordError,
    confirmPasswordError,
    isValid: !passwordError && !confirmPasswordError,
  };
}

interface PasswordConfirmFieldsProps {
  password: string;
  confirmPassword: string;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  submitAttempted: boolean;
  locale?: 'en' | 'bs';
  idPrefix: string;
  disabled?: boolean;
  passwordLabel?: string;
  confirmLabel?: string;
  passwordPlaceholder?: string;
  confirmPlaceholder?: string;
}

export function PasswordConfirmFields({
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  submitAttempted,
  locale = 'en',
  idPrefix,
  disabled = false,
  passwordLabel,
  confirmLabel,
  passwordPlaceholder,
  confirmPlaceholder,
}: PasswordConfirmFieldsProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);

  const validation = validatePasswordPair(password, confirmPassword, locale);
  const hasMismatchWhileTyping =
    confirmPassword.length > 0 && !password.startsWith(confirmPassword);
  const visiblePasswordError =
    passwordTouched || submitAttempted ? validation.passwordError : null;
  const visibleConfirmError =
    confirmTouched || submitAttempted || hasMismatchWhileTyping
      ? validation.confirmPasswordError
      : null;

  const isBs = locale === 'bs';
  const passwordId = `${idPrefix}-password`;
  const confirmId = `${idPrefix}-confirm-password`;

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={passwordId} className="block font-medium text-slate-700 mb-1">
          {passwordLabel ?? (isBs ? 'Početna lozinka' : 'Initial Password')}
        </label>
        <div className="relative">
          <input
            id={passwordId}
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            disabled={disabled}
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            onBlur={() => setPasswordTouched(true)}
            placeholder={
              passwordPlaceholder ??
              (isBs
                ? `Najmanje ${MIN_PASSWORD_LENGTH} znakova`
                : `Minimum ${MIN_PASSWORD_LENGTH} characters`)
            }
            aria-invalid={Boolean(visiblePasswordError)}
            aria-describedby={visiblePasswordError ? `${passwordId}-error` : undefined}
            className={`w-full pl-3 pr-10 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
              visiblePasswordError
                ? 'border-red-400 focus:ring-red-500/20'
                : 'border-slate-200 focus:ring-teal-900/20'
            } disabled:bg-slate-50 disabled:text-slate-500`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={disabled}
            aria-label={
              showPassword
                ? isBs
                  ? 'Sakrij lozinku'
                  : 'Hide password'
                : isBs
                ? 'Prikaži lozinku'
                : 'Show password'
            }
            className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-700 disabled:opacity-50"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {visiblePasswordError && (
          <p id={`${passwordId}-error`} role="alert" className="mt-1 text-[11px] text-red-700">
            {visiblePasswordError}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={confirmId} className="block font-medium text-slate-700 mb-1">
          {confirmLabel ?? (isBs ? 'Potvrdi lozinku' : 'Confirm Password')}
        </label>
        <div className="relative">
          <input
            id={confirmId}
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            disabled={disabled}
            value={confirmPassword}
            onChange={(e) => onConfirmPasswordChange(e.target.value)}
            onBlur={() => setConfirmTouched(true)}
            placeholder={
              confirmPlaceholder ??
              (isBs ? 'Ponovo unesite lozinku' : 'Re-enter password')
            }
            aria-invalid={Boolean(visibleConfirmError)}
            aria-describedby={visibleConfirmError ? `${confirmId}-error` : undefined}
            className={`w-full pl-3 pr-10 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
              visibleConfirmError
                ? 'border-red-400 focus:ring-red-500/20'
                : 'border-slate-200 focus:ring-teal-900/20'
            } disabled:bg-slate-50 disabled:text-slate-500`}
          />
          <button
            type="button"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            disabled={disabled}
            aria-label={
              showConfirmPassword
                ? isBs
                  ? 'Sakrij potvrdu lozinke'
                  : 'Hide confirm password'
                : isBs
                ? 'Prikaži potvrdu lozinke'
                : 'Show confirm password'
            }
            className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-700 disabled:opacity-50"
          >
            {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {visibleConfirmError && (
          <p id={`${confirmId}-error`} role="alert" className="mt-1 text-[11px] text-red-700">
            {visibleConfirmError}
          </p>
        )}
      </div>
    </div>
  );
}
