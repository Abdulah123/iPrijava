import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, RotateCcw, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { isExemptDepartment } from '../lib/departmentLimits';
import {
  findCatalogForDepartment,
  normalizeDescriptionHint,
  normalizeRoutingKeywords,
  parseRoutingKeywordChips,
  resolveEffectiveDepartmentHints,
} from '../lib/routingHints';
import type { Department, DepartmentCatalogItem, Hotel } from '../types/iprijava';

interface CatalogDefaultsDrawerProps {
  open: boolean;
  catalogItem: DepartmentCatalogItem | null;
  blankHotelRowsCount: number;
  totalLinkedHotelRowsCount: number;
  onClose: () => void;
  onSaveDefaults: (
    id: number,
    payload: { description: string | null; routing_keywords: string | null }
  ) => Promise<{ ok: boolean; error?: string; item?: DepartmentCatalogItem }>;
  onApplyDefaultsToBlankRows: (
    catalogId: number
  ) => Promise<{ ok: boolean; updatedCount: number; error?: string }>;
}

export function CatalogDefaultsDrawer({
  open,
  catalogItem,
  blankHotelRowsCount,
  totalLinkedHotelRowsCount,
  onClose,
  onSaveDefaults,
  onApplyDefaultsToBlankRows,
}: CatalogDefaultsDrawerProps) {
  const [descriptionInput, setDescriptionInput] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !catalogItem) return;
    setDescriptionInput(catalogItem.description ?? '');
    setKeywordsInput(catalogItem.routing_keywords ?? '');
    setError(null);
    setNotice(null);
  }, [open, catalogItem]);

  const normalizedPreviewChips = useMemo(
    () => parseRoutingKeywordChips(keywordsInput),
    [keywordsInput]
  );

  if (!open || !catalogItem) return null;

  const busy = saving || applying;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const normalizedDescription = normalizeDescriptionHint(descriptionInput);
      const normalizedKeywords = normalizeRoutingKeywords(keywordsInput);
      const res = await onSaveDefaults(catalogItem.id, {
        description: normalizedDescription,
        routing_keywords: normalizedKeywords,
      });
      if (!res.ok) {
        setError(res.error ?? 'Failed to save catalog defaults.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleApplyToBlankRows = async () => {
    if (busy) return;
    setError(null);
    setNotice(null);
    setApplying(true);
    try {
      const nextDescription = normalizeDescriptionHint(descriptionInput);
      const nextKeywords = normalizeRoutingKeywords(keywordsInput);
      const currentDescription = normalizeDescriptionHint(catalogItem.description);
      const currentKeywords = normalizeRoutingKeywords(catalogItem.routing_keywords);

      if (nextDescription !== currentDescription || nextKeywords !== currentKeywords) {
        const saveRes = await onSaveDefaults(catalogItem.id, {
          description: nextDescription,
          routing_keywords: nextKeywords,
        });
        if (!saveRes.ok) {
          setError(saveRes.error ?? 'Failed to save catalog defaults before applying.');
          return;
        }
      }

      const applyRes = await onApplyDefaultsToBlankRows(catalogItem.id);
      if (!applyRes.ok) {
        setError(applyRes.error ?? 'Failed to apply defaults to blank hotel rows.');
        return;
      }

      if (applyRes.updatedCount === 0) {
        setNotice(
          'No blank hotel rows matched (existing hotel overrides and populated rows were preserved).'
        );
      } else {
        setNotice(
          `Applied defaults to ${applyRes.updatedCount} blank hotel ${
            applyRes.updatedCount === 1 ? 'row' : 'rows'
          }.`
        );
      }
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
      <div className="bg-white border-l border-slate-200 w-full max-w-lg h-full flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Edit Defaults — {catalogItem.name}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Global fallback hints used by AI routing when a hotel department row has no override.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close defaults drawer"
            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          <div>
            <label
              htmlFor="catalog-default-description"
              className="block font-medium text-slate-800 mb-1.5"
            >
              Default Description (AI Routing Responsibilities)
            </label>
            <textarea
              id="catalog-default-description"
              rows={4}
              value={descriptionInput}
              onChange={(e) => {
                setDescriptionInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Describe typical guest requests and responsibilities handled by this department..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900/20 focus:border-teal-900"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Leave blank to store NULL.
            </p>
          </div>

          <div>
            <label
              htmlFor="catalog-default-keywords"
              className="block font-medium text-slate-800 mb-1.5"
            >
              Default Routing Keywords (EN / BS / HR / SR)
            </label>
            <input
              id="catalog-default-keywords"
              type="text"
              value={keywordsInput}
              onChange={(e) => {
                setKeywordsInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. towel, laundry, veš, pranje, peglanje, rublje"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900/20 focus:border-teal-900"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Comma-separated keywords. Saved normalized (lowercase, trimmed, deduplicated; blank stores NULL).
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {normalizedPreviewChips.length > 0 ? (
                normalizedPreviewChips.map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                  >
                    {chip}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-slate-400 italic">No keywords entered</span>
              )}
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800">Propagate to Blank Hotel Rows</span>
              <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                {blankHotelRowsCount} blank / {totalLinkedHotelRowsCount} linked
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Copies these defaults to hotel <code className="font-mono">departments</code> rows linked to this catalog entry only where both description and routing keywords are currently NULL. Existing hotel overrides are untouched.
            </p>
            <button
              type="button"
              disabled={busy || (normalizedPreviewChips.length === 0 && !descriptionInput.trim())}
              onClick={() => void handleApplyToBlankRows()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-950 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{applying ? 'Applying...' : 'Apply defaults to blank hotel rows'}</span>
            </button>
          </div>

          {notice && (
            <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
              {error}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Save Defaults'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface HotelDepartmentEditDrawerProps {
  open: boolean;
  department: Department | null;
  hotelName: string;
  catalogItem: DepartmentCatalogItem | null;
  onClose: () => void;
  onSaveOverrides: (
    departmentId: number,
    payload: { description: string | null; routing_keywords: string | null }
  ) => Promise<{ ok: boolean; error?: string; department?: Department }>;
}

export function HotelDepartmentEditDrawer({
  open,
  department,
  hotelName,
  catalogItem,
  onClose,
  onSaveOverrides,
}: HotelDepartmentEditDrawerProps) {
  const [descriptionInput, setDescriptionInput] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !department) return;
    setDescriptionInput(department.description ?? '');
    setKeywordsInput(department.routing_keywords ?? '');
    setError(null);
    setNotice(null);
  }, [open, department]);

  const overrideChips = useMemo(
    () => parseRoutingKeywordChips(keywordsInput),
    [keywordsInput]
  );

  const catalogChips = useMemo(
    () => parseRoutingKeywordChips(catalogItem?.routing_keywords),
    [catalogItem?.routing_keywords]
  );

  if (!open || !department) return null;

  const busy = saving || resetting;
  const catalogDescription = normalizeDescriptionHint(catalogItem?.description);
  const catalogKeywords = normalizeRoutingKeywords(catalogItem?.routing_keywords);
  const hasStoredOverride = Boolean(
    normalizeDescriptionHint(department.description) ||
      normalizeRoutingKeywords(department.routing_keywords)
  );
  const hasDraftInput = Boolean(descriptionInput.trim() || keywordsInput.trim());

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const nextDescription = normalizeDescriptionHint(descriptionInput);
      const nextKeywords = normalizeRoutingKeywords(keywordsInput);
      const res = await onSaveOverrides(department.id, {
        description: nextDescription,
        routing_keywords: nextKeywords,
      });
      if (!res.ok) {
        setError(res.error ?? 'Failed to save department routing hints.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    if (busy) return;
    setError(null);
    setNotice(null);
    setResetting(true);
    try {
      const res = await onSaveOverrides(department.id, {
        description: null,
        routing_keywords: null,
      });
      if (!res.ok) {
        setError(res.error ?? 'Failed to reset department to catalog default.');
        return;
      }
      setDescriptionInput('');
      setKeywordsInput('');
      setNotice('Overrides cleared — this department now inherits the catalog default.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
      <div className="bg-white border-l border-slate-200 w-full max-w-lg h-full flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Edit Department — {department.name}
              </h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                  hasStoredOverride
                    ? 'bg-teal-50 text-teal-900 border-teal-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {hasStoredOverride ? 'Override' : 'Default'}
              </span>
              {isExemptDepartment(department) && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                  System / Exempt
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {hotelName}
              <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
              <span>{department.is_active ? 'Active' : 'Inactive'}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close department edit drawer"
            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800">
                Catalog Default Reference{catalogItem ? ` (${catalogItem.name})` : ''}
              </span>
              {!catalogItem && (
                <span className="text-[11px] text-amber-700">Unlinked catalog row</span>
              )}
            </div>
            {catalogDescription || catalogChips.length > 0 ? (
              <div className="space-y-2">
                <p className="text-slate-700 leading-relaxed">
                  {catalogDescription || (
                    <span className="text-slate-400 italic">No default description set</span>
                  )}
                </p>
                {catalogChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {catalogChips.map((chip) => (
                      <span
                        key={chip}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-white text-slate-600 border border-slate-200 text-[11px]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-500 italic">No routing hints set</p>
            )}
          </div>

          <div>
            <label
              htmlFor="hotel-dept-description-override"
              className="block font-medium text-slate-800 mb-1.5"
            >
              Description Override
            </label>
            <textarea
              id="hotel-dept-description-override"
              rows={4}
              value={descriptionInput}
              onChange={(e) => {
                setDescriptionInput(e.target.value);
                if (error) setError(null);
                if (notice) setNotice(null);
              }}
              placeholder={
                catalogDescription ||
                'Enter hotel-specific AI routing description, or leave blank to use catalog default'
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900/20 focus:border-teal-900"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Leave blank to store NULL and fall back to the catalog default description.
            </p>
          </div>

          <div>
            <label
              htmlFor="hotel-dept-keywords-override"
              className="block font-medium text-slate-800 mb-1.5"
            >
              Routing Keywords Override
            </label>
            <input
              id="hotel-dept-keywords-override"
              type="text"
              value={keywordsInput}
              onChange={(e) => {
                setKeywordsInput(e.target.value);
                if (error) setError(null);
                if (notice) setNotice(null);
              }}
              placeholder={
                catalogKeywords ||
                'Comma-separated keywords (EN/BS/HR/SR), or leave blank to use catalog default'
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-900/20 focus:border-teal-900"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Normalized on save: lowercase, trimmed, comma-separated, deduplicated; blank stores NULL.
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {overrideChips.length > 0 ? (
                overrideChips.map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex items-center px-2 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200 text-[11px]"
                  >
                    {chip}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-slate-400 italic">
                  No keyword override — will inherit catalog default keywords
                </span>
              )}
            </div>
          </div>

          {notice && (
            <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
              {error}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={busy || (!hasStoredOverride && !hasDraftInput)}
              onClick={() => void handleResetToDefault()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetting ? 'Resetting...' : 'Reset to catalog default'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface HotelDepartmentsOverridesViewProps {
  hotels: Hotel[];
  departments: Department[];
  departmentCatalog: DepartmentCatalogItem[];
  onSaveDepartmentHints: (
    departmentId: number,
    payload: { description: string | null; routing_keywords: string | null }
  ) => Promise<{ ok: boolean; error?: string; department?: Department }>;
}

export function HotelDepartmentsOverridesView({
  hotels,
  departments,
  departmentCatalog,
  onSaveDepartmentHints,
}: HotelDepartmentsOverridesViewProps) {
  const [selectedHotelId, setSelectedHotelId] = useState<string>(() =>
    hotels[0] ? String(hotels[0].id) : ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'override' | 'default'>('all');
  const [editingDeptId, setEditingDeptId] = useState<number | null>(null);

  useEffect(() => {
    if (hotels.length === 0) return;
    if (!selectedHotelId || !hotels.some((h) => String(h.id) === selectedHotelId)) {
      setSelectedHotelId(String(hotels[0].id));
    }
  }, [hotels, selectedHotelId]);

  const selectedHotel = useMemo(
    () => hotels.find((h) => String(h.id) === selectedHotelId) ?? null,
    [hotels, selectedHotelId]
  );

  const hotelDepartmentRows = useMemo(() => {
    if (!selectedHotel) return [];
    const query = searchQuery.trim().toLowerCase();

    return departments
      .filter((d) => d.hotel_id === selectedHotel.id)
      .map((dept) => {
        const catalog = findCatalogForDepartment(dept, departmentCatalog);
        const hints = resolveEffectiveDepartmentHints(dept, catalog);
        return { dept, catalog, hints };
      })
      .filter(({ dept, hints }) => {
        if (sourceFilter === 'override' && !hints.isOverride) return false;
        if (sourceFilter === 'default' && hints.isOverride) return false;
        if (!query) return true;
        return (
          dept.name.toLowerCase().includes(query) ||
          hints.effectiveDescription.toLowerCase().includes(query) ||
          hints.effectiveKeywords.toLowerCase().includes(query)
        );
      });
  }, [selectedHotel, departments, departmentCatalog, searchQuery, sourceFilter]);

  const totalForHotelCount = useMemo(() => {
    if (!selectedHotel) return 0;
    return departments.filter((d) => d.hotel_id === selectedHotel.id).length;
  }, [selectedHotel, departments]);

  const overrideCountForHotel = useMemo(() => {
    if (!selectedHotel) return 0;
    return departments
      .filter((d) => d.hotel_id === selectedHotel.id)
      .filter((d) => {
        const catalog = findCatalogForDepartment(d, departmentCatalog);
        return resolveEffectiveDepartmentHints(d, catalog).isOverride;
      }).length;
  }, [selectedHotel, departments, departmentCatalog]);

  const editingDept = useMemo(
    () => (editingDeptId !== null ? departments.find((d) => d.id === editingDeptId) ?? null : null),
    [departments, editingDeptId]
  );

  const editingCatalog = useMemo(
    () => (editingDept ? findCatalogForDepartment(editingDept, departmentCatalog) : null),
    [editingDept, departmentCatalog]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Hotel Departments &amp; Routing Hints
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect effective AI routing descriptions and keywords per hotel, or override global catalog defaults for specific properties.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedHotelId}
            onChange={(e) => setSelectedHotelId(e.target.value)}
            aria-label="Select hotel"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-medium text-slate-800"
          >
            {hotels.length === 0 ? (
              <option value="">No hotels configured</option>
            ) : (
              hotels.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {h.name}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {selectedHotel && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{selectedHotel.name}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="tabular-nums">{totalForHotelCount} departments</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="tabular-nums">{overrideCountForHotel} overrides</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="tabular-nums">
              {Math.max(0, totalForHotelCount - overrideCountForHotel)} inheriting defaults
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search department or keyword..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-56"
              />
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 ${
                  sourceFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('override')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 ${
                  sourceFilter === 'override'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Overrides
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('default')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 ${
                  sourceFilter === 'default'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Defaults
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {!selectedHotel ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Create a hotel first to inspect or override per-hotel department routing hints.
          </div>
        ) : hotelDepartmentRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <SlidersHorizontal className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-700 font-medium">
              {totalForHotelCount === 0
                ? 'No departments added for this hotel yet.'
                : 'No hotel departments match the current filter.'}
            </p>
            {(searchQuery || sourceFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSourceFilter('all');
                }}
                className="text-xs font-medium text-teal-900 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Hint Source</th>
                  <th className="py-3 px-4">Effective Description</th>
                  <th className="py-3 px-4">Effective Keywords</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hotelDepartmentRows.map(({ dept, hints }) => (
                  <tr key={dept.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{dept.name}</span>
                        {isExemptDepartment(dept) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            System / Exempt
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
                        ID {dept.id}
                        {dept.catalog_department_id ? ` · Catalog #${dept.catalog_department_id}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                          dept.is_active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {dept.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                          hints.isOverride
                            ? 'bg-teal-50 text-teal-900 border-teal-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {hints.isOverride ? 'Override' : 'Default'}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      {hints.effectiveDescription ? (
                        <p className="text-slate-700 line-clamp-2 leading-relaxed">
                          {hints.effectiveDescription}
                        </p>
                      ) : (
                        <span className="text-slate-400 italic">No routing hints set</span>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-sm">
                      {hints.effectiveKeywordChips.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {hints.effectiveKeywordChips.map((chip) => (
                            <span
                              key={chip}
                              className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">
                          {hints.hasAnyHint ? 'No keywords' : 'No routing hints set'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditingDeptId(dept.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-md bg-white whitespace-nowrap shrink-0"
                        aria-label={`Edit ${dept.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Department</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HotelDepartmentEditDrawer
        open={editingDept !== null}
        department={editingDept}
        hotelName={selectedHotel?.name ?? ''}
        catalogItem={editingCatalog}
        onClose={() => setEditingDeptId(null)}
        onSaveOverrides={onSaveDepartmentHints}
      />
    </div>
  );
}
