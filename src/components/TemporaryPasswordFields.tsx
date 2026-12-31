import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { PasswordConfirmFields } from './PasswordConfirmFields';

export function generateTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const getRand = (max: number): number => {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars = [
    upper[getRand(upper.length)],
    lower[getRand(lower.length)],
    digits[getRand(digits.length)],
    symbols[getRand(symbols.length)],
  ];

  while (chars.length < length) {
    chars.push(all[getRand(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = getRand(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

interface TemporaryPasswordFieldsProps {
  idPrefix: string;
  locale?: 'en' | 'bs';
  email: string;
  password: string;
  confirmPassword: string;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  submitAttempted: boolean;
  disabled?: boolean;
  helperNote?: string;
}

export function TemporaryPasswordFields({
  idPrefix,
  locale = 'bs',
  email,
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  submitAttempted,
  disabled = false,
  helperNote,
}: TemporaryPasswordFieldsProps) {
  const isBs = locale === 'bs';
  const [copiedCredType, setCopiedCredType] = useState<'password' | 'credentials' | null>(null);

  useEffect(() => {
    setCopiedCredType(null);
  }, [email, password]);

  const handleGenerateTempPassword = () => {
    const generated = generateTemporaryPassword(12);
    onPasswordChange(generated);
    onConfirmPasswordChange(generated);
    setCopiedCredType(null);
  };

  const handleCopyCredentials = async (mode: 'password' | 'credentials') => {
    if (!password) return;
    const cleanEmail = email.trim() || (isBs ? '(nije uneseno)' : '(pending)');
    const text =
      mode === 'password'
        ? password
        : isBs
        ? `E-pošta: ${cleanEmail}\nPrivremena lozinka: ${password}`
        : `Email: ${cleanEmail}\nTemporary Password: ${password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredType(mode);
      window.setTimeout(() => {
        setCopiedCredType((prev) => (prev === mode ? null : prev));
      }, 2000);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  return (
    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleGenerateTempPassword}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-teal-950 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-50"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>{isBs ? 'Generiši privremenu lozinku' : 'Generate Temporary Password'}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyCredentials('password')}
            disabled={!password || disabled}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
          >
            {copiedCredType === 'password' ? (
              <Check className="w-3 h-3 text-emerald-700" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>
              {copiedCredType === 'password'
                ? isBs
                  ? 'Kopirano'
                  : 'Copied'
                : isBs
                ? 'Kopiraj lozinku'
                : 'Copy Password'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyCredentials('credentials')}
            disabled={!password || disabled}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md disabled:opacity-40"
          >
            {copiedCredType === 'credentials' ? (
              <Check className="w-3 h-3 text-emerald-700" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>
              {copiedCredType === 'credentials'
                ? isBs
                  ? 'Kopirano'
                  : 'Copied'
                : isBs
                ? 'Kopiraj podatke'
                : 'Copy Credentials'}
            </span>
          </button>
        </div>
      </div>

      <PasswordConfirmFields
        idPrefix={idPrefix}
        locale={locale}
        password={password}
        confirmPassword={confirmPassword}
        onPasswordChange={onPasswordChange}
        onConfirmPasswordChange={onConfirmPasswordChange}
        submitAttempted={submitAttempted}
        disabled={disabled}
        passwordLabel={isBs ? 'Privremena lozinka' : 'Temporary Password'}
        passwordPlaceholder={
          isBs
            ? 'Unesite ili generišite privremenu lozinku'
            : 'Enter or generate temporary password'
        }
      />

      <p className="text-[11px] text-slate-600">
        {helperNote ??
          (isBs
            ? 'Korisnik će morati postaviti novu ličnu lozinku pri prvoj prijavi.'
            : 'This user will be forced to set a new personal password on first sign-in.')}
      </p>
    </div>
  );
}
