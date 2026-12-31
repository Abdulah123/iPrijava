import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  GUEST_LANGUAGE_SEARCH_KEYWORDS,
  STANDARD_GUEST_LANGUAGES_BS,
  isStandardGuestLanguageBs,
  resolveGuestLanguageOption,
} from '../lib/i18nBs';

interface GuestLanguageSelectorProps {
  value: string;
  onChange: (language: string) => void;
  locale?: 'bs' | 'en';
  disabled?: boolean;
  historicalFallbackLanguage?: string | null;
}

function normalizeSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/č/g, 'c')
    .replace(/ć/g, 'c')
    .replace(/š/g, 's')
    .replace(/ž/g, 'z')
    .replace(/đ/g, 'dj');
}

export function GuestLanguageSelector({
  value,
  onChange,
  locale = 'bs',
  disabled = false,
  historicalFallbackLanguage = null,
}: GuestLanguageSelectorProps) {
  const isBs = locale === 'bs';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedValue = useMemo(() => resolveGuestLanguageOption(value), [value]);

  const legacyCustomValue = useMemo(() => {
    const candidate = normalizedValue.trim();
    if (candidate && !isStandardGuestLanguageBs(candidate)) {
      return candidate;
    }
    const fallbackTrimmed = (historicalFallbackLanguage ?? '').trim();
    if (fallbackTrimmed) {
      const resolvedFallback = resolveGuestLanguageOption(fallbackTrimmed);
      if (!isStandardGuestLanguageBs(resolvedFallback)) {
        return resolvedFallback;
      }
    }
    return null;
  }, [normalizedValue, historicalFallbackLanguage]);

  const filteredLanguages = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return [...STANDARD_GUEST_LANGUAGES_BS];
    return STANDARD_GUEST_LANGUAGES_BS.filter((lang) => {
      const haystack = normalizeSearchText(`${lang} ${GUEST_LANGUAGE_SEARCH_KEYWORDS[lang]}`);
      return haystack.includes(q);
    });
  }, [query]);

  const showLegacyOption = useMemo(() => {
    if (!legacyCustomValue) return false;
    const q = normalizeSearchText(query);
    if (!q) return true;
    return normalizeSearchText(legacyCustomValue).includes(q);
  }, [legacyCustomValue, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
    }
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={isBs ? 'Odaberite jezik gosta' : 'Select guest language'}
        className={`w-full px-3 py-2 border rounded-lg bg-white text-left flex items-center justify-between gap-2 transition-colors ${
          disabled
            ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
            : open
            ? 'border-teal-800 ring-2 ring-teal-900/15 text-slate-900'
            : 'border-slate-200 hover:border-slate-300 text-slate-900'
        }`}
      >
        <span className="truncate text-slate-900 font-medium">
          {normalizedValue || (isBs ? 'Odaberite jezik...' : 'Select language...')}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 bottom-full mb-1.5 min-w-[230px] w-full z-40 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isBs ? 'Pretraži jezik...' : 'Search language...'}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-800"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {showLegacyOption && legacyCustomValue && (
              <button
                type="button"
                role="option"
                aria-selected={normalizedValue.toLowerCase() === legacyCustomValue.toLowerCase()}
                onClick={() => {
                  onChange(legacyCustomValue);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                  normalizedValue.toLowerCase() === legacyCustomValue.toLowerCase()
                    ? 'bg-teal-50 text-teal-950 font-medium'
                    : 'hover:bg-slate-50 text-slate-800'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{legacyCustomValue}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    ({isBs ? 'postojeći zapis' : 'existing'})
                  </span>
                </span>
                {normalizedValue.toLowerCase() === legacyCustomValue.toLowerCase() && (
                  <Check className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                )}
              </button>
            )}

            {filteredLanguages.length === 0 && !showLegacyOption ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                {isBs
                  ? 'Nijedan jezik ne odgovara pretrazi.'
                  : 'No languages match your search.'}
              </div>
            ) : (
              filteredLanguages.map((lang) => {
                const isSelected = normalizedValue.toLowerCase() === lang.toLowerCase();
                return (
                  <button
                    key={lang}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(lang);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                      isSelected
                        ? 'bg-teal-50 text-teal-950 font-medium'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span className="truncate">{lang}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-teal-800 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
