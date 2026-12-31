import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileText,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatDateTimeBs,
  translateErrorToBs,
} from '../lib/i18nBs';
import {
  getSupabaseClient,
  resolveN8nStatutoryPdfUrl,
} from '../lib/supabase';
import type { AuditLog, HotelStatutoryDocument } from '../types/iprijava';

const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

interface HotelStatutoryDocumentsSectionProps {
  hotelId: number;
  currentUserId?: string | null;
  n8nWebhookUrl: string;
  onRecordAudit: (
    entry: Omit<AuditLog, 'id' | 'created_at' | 'actor_id' | 'actor_role'>
  ) => Promise<void>;
  onRefreshAuditLogs: () => Promise<void>;
}

interface StatutoryBatchGroup {
  importBatchId: string;
  sourceFileName: string;
  latestTimestamp: string;
  sections: HotelStatutoryDocument[];
}

type DeleteTarget =
  | {
      kind: 'section';
      doc: HotelStatutoryDocument;
    }
  | {
      kind: 'batch';
      batchId: string;
      sourceFileName: string;
      sectionCount: number;
      sections: HotelStatutoryDocument[];
    };

function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function isPdfFile(file: File): boolean {
  const nameLower = file.name.trim().toLowerCase();
  const typeLower = (file.type || '').trim().toLowerCase();
  return nameLower.endsWith('.pdf') || typeLower === 'application/pdf';
}

const MANUAL_ENTRY_SOURCE_NAME = 'Manual entry';

function isManualEntrySource(sourceFileName: string): boolean {
  return sourceFileName.trim().toLowerCase() === MANUAL_ENTRY_SOURCE_NAME.toLowerCase();
}

function displaySourceLabel(sourceFileName: string): string {
  return isManualEntrySource(sourceFileName) ? 'Ručni unos' : sourceFileName;
}

function normalizeSearchText(value: string): string {
  return value
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function normalizeStatutoryDoc(raw: Record<string, unknown>): HotelStatutoryDocument {
  const rawOrder = Number(raw.section_order);
  const createdAt =
    typeof raw.created_at === 'string' && raw.created_at
      ? raw.created_at
      : new Date().toISOString();
  const updatedAt =
    typeof raw.updated_at === 'string' && raw.updated_at ? raw.updated_at : createdAt;

  return {
    id: String(raw.id ?? ''),
    hotel_id: Number(raw.hotel_id ?? 0),
    import_batch_id: String(raw.import_batch_id ?? ''),
    section_order: Number.isFinite(rawOrder) ? rawOrder : 0,
    title: typeof raw.title === 'string' ? raw.title : '',
    content: typeof raw.content === 'string' ? raw.content : '',
    source_file_name:
      typeof raw.source_file_name === 'string' && raw.source_file_name.trim()
        ? raw.source_file_name.trim()
        : 'dokument.pdf',
    created_by: typeof raw.created_by === 'string' ? raw.created_by : null,
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

export function HotelStatutoryDocumentsSection({
  hotelId,
  currentUserId,
  n8nWebhookUrl,
  onRecordAudit,
  onRefreshAuditLogs,
}: HotelStatutoryDocumentsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<HotelStatutoryDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replacePrevious, setReplacePrevious] = useState(false);
  const [previousBatchId, setPreviousBatchId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Toast confirmation banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Search filter state
  const [searchQuery, setSearchQuery] = useState('');

  // Manual create modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createContent, setCreateContent] = useState('');
  const [createSectionOrder, setCreateSectionOrder] = useState('');
  const [savingCreate, setSavingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal state
  const [editingDoc, setEditingDoc] = useState<HotelStatutoryDocument | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const fetchDocuments = useCallback(async () => {
    if (!hotelId) {
      setDocuments([]);
      setLoadingDocs(false);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setLoadError('Supabase veza nije inicijalizovana.');
      setLoadingDocs(false);
      return;
    }

    setLoadingDocs(true);
    setLoadError(null);

    try {
      const { data, error } = await client
        .from('hotel_statutory_documents')
        .select('*')
        .eq('hotel_id', hotelId)
        .order('import_batch_id', { ascending: true })
        .order('section_order', { ascending: true })
        .order('created_at', { ascending: false });

      if (error) {
        setLoadError(translateErrorToBs(error.message));
        return;
      }

      const normalized = Array.isArray(data)
        ? data.map((row) => normalizeStatutoryDoc(row as Record<string, unknown>))
        : [];
      setDocuments(normalized);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Učitavanje zakonskih dokumenata nije uspjelo.';
      setLoadError(translateErrorToBs(message));
    } finally {
      setLoadingDocs(false);
    }
  }, [hotelId]);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  const batches = useMemo<StatutoryBatchGroup[]>(() => {
    const byBatch = new Map<string, HotelStatutoryDocument[]>();
    for (const doc of documents) {
      const key = doc.import_batch_id || `legacy-${doc.id}`;
      const list = byBatch.get(key) ?? [];
      list.push(doc);
      byBatch.set(key, list);
    }

    const groups: StatutoryBatchGroup[] = [];
    for (const [importBatchId, rawSections] of byBatch.entries()) {
      const sections = [...rawSections].sort((a, b) => {
        if (a.section_order !== b.section_order) {
          return a.section_order - b.section_order;
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      let latestMs = 0;
      let latestTimestamp = sections[0]?.created_at ?? '';
      for (const s of sections) {
        const ms = Date.parse(s.created_at);
        if (Number.isFinite(ms) && ms > latestMs) {
          latestMs = ms;
          latestTimestamp = s.created_at;
        }
      }

      groups.push({
        importBatchId,
        sourceFileName: sections[0]?.source_file_name ?? 'dokument.pdf',
        latestTimestamp,
        sections,
      });
    }

    return groups.sort((a, b) => {
      const msA = Date.parse(a.latestTimestamp);
      const msB = Date.parse(b.latestTimestamp);
      const safeA = Number.isFinite(msA) ? msA : 0;
      const safeB = Number.isFinite(msB) ? msB : 0;
      if (safeA !== safeB) return safeB - safeA;
      return a.importBatchId.localeCompare(b.importBatchId);
    });
  }, [documents]);

  const filteredBatches = useMemo<StatutoryBatchGroup[]>(() => {
    const rawQ = searchQuery.trim().toLowerCase();
    if (!rawQ) return batches;
    const normQ = normalizeSearchText(rawQ);

    const matchesDoc = (doc: HotelStatutoryDocument): boolean => {
      const haystackRaw = `${doc.title}\n${doc.content}\n${displaySourceLabel(doc.source_file_name)}\n${doc.source_file_name}`.toLowerCase();
      if (haystackRaw.includes(rawQ)) return true;
      const haystackNorm = normalizeSearchText(haystackRaw);
      return haystackNorm.includes(normQ);
    };

    const result: StatutoryBatchGroup[] = [];
    for (const batch of batches) {
      const matchingSections = batch.sections.filter(matchesDoc);
      if (matchingSections.length > 0) {
        result.push({
          ...batch,
          sections: matchingSections,
        });
      }
    }
    return result;
  }, [batches, searchQuery]);

  const totalMatchingSections = useMemo(
    () => filteredBatches.reduce((sum, b) => sum + b.sections.length, 0),
    [filteredBatches]
  );

  const nextSectionOrder = useMemo(() => {
    if (documents.length === 0) return 1;
    const maxOrder = documents.reduce((max, doc) => {
      const ord = Number.isFinite(doc.section_order) ? doc.section_order : 0;
      return ord > max ? ord : max;
    }, 0);
    return maxOrder + 1;
  }, [documents]);

  // Keep selected previousBatchId valid whenever batches list changes
  useEffect(() => {
    if (batches.length === 0) {
      setPreviousBatchId('');
      setReplacePrevious(false);
      return;
    }
    setPreviousBatchId((prev) =>
      prev && batches.some((b) => b.importBatchId === prev)
        ? prev
        : batches[0].importBatchId
    );
  }, [batches]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!isPdfFile(file)) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadError('Dozvoljen je isključivo uvoz PDF datoteka (.pdf).');
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadError('Odabrana PDF datoteka je prazna.');
      return;
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadError('PDF datoteka premašuje maksimalnu dozvoljenu veličinu od 15 MB.');
      return;
    }

    setSelectedFile(file);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setUploadError(null);

    if (!selectedFile) {
      setUploadError('Prvo odaberite PDF datoteku za uvoz.');
      return;
    }

    if (!isPdfFile(selectedFile)) {
      setUploadError('Dozvoljen je isključivo uvoz PDF datoteka (.pdf).');
      return;
    }

    if (selectedFile.size > MAX_PDF_SIZE_BYTES) {
      setUploadError('PDF datoteka premašuje maksimalnu dozvoljenu veličinu od 15 MB.');
      return;
    }

    const webhookUrl = resolveN8nStatutoryPdfUrl(n8nWebhookUrl);
    const importBatchId = generateClientUuid();
    const shouldReplace = Boolean(replacePrevious && previousBatchId);

    const formData = new FormData();
    formData.append('file', selectedFile, selectedFile.name);
    formData.append('hotel_id', String(hotelId));
    formData.append('source_file_name', selectedFile.name);
    formData.append('import_batch_id', importBatchId);
    formData.append('replace_previous', shouldReplace ? 'true' : 'false');
    if (shouldReplace && previousBatchId) {
      formData.append('previous_batch_id', previousBatchId);
    }
    if (currentUserId) {
      formData.append('created_by', currentUserId);
    }

    setUploading(true);
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        body: formData,
      });

      const rawText = await response.text();

      if (
        response.headers.get('ngrok-error-code') === 'ERR_NGROK_3200' ||
        rawText.includes('ERR_NGROK_3200')
      ) {
        setUploadError(
          'n8n tunel (ngrok) trenutno nije aktivan. Pokrenite n8n servis i pokušajte ponovo.'
        );
        return;
      }

      if (
        response.headers.get('content-type')?.includes('text/html') &&
        rawText.toLowerCase().includes('ngrok')
      ) {
        setUploadError(
          'ngrok je presreo zahtjev ka n8n webhooku. Provjerite da li je n8n instanca aktivna.'
        );
        return;
      }

      let parsedBody: Record<string, unknown> | null = null;
      if (rawText.trim()) {
        try {
          const json = JSON.parse(rawText) as unknown;
          if (json && typeof json === 'object' && !Array.isArray(json)) {
            parsedBody = json as Record<string, unknown>;
          }
        } catch {
          parsedBody = null;
        }
      }

      if (!response.ok) {
        const detail =
          (typeof parsedBody?.error === 'string' && parsedBody.error) ||
          (typeof parsedBody?.message === 'string' && parsedBody.message) ||
          rawText.slice(0, 200).trim();
        setUploadError(
          detail
            ? `Obrada PDF dokumenta nije uspjela (HTTP ${response.status}): ${detail}`
            : `Obrada PDF dokumenta nije uspjela (HTTP ${response.status}).`
        );
        return;
      }

      if (
        parsedBody &&
        (parsedBody.ok === false ||
          parsedBody.success === false ||
          typeof parsedBody.error === 'string')
      ) {
        const detail =
          (typeof parsedBody.error === 'string' && parsedBody.error) ||
          (typeof parsedBody.message === 'string' && parsedBody.message) ||
          'n8n obrada dokumenta nije uspjela.';
        setUploadError(detail);
        return;
      }

      const uploadedFileName = selectedFile.name;
      setSelectedFile(null);
      setReplacePrevious(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      await fetchDocuments();
      void onRefreshAuditLogs();
      showToast(
        `PDF dokument „${uploadedFileName}“ je uspješno obrađen i sekcije su učitane.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Slanje PDF dokumenta na obradu nije uspjelo.';
      setUploadError(translateErrorToBs(msg));
    } finally {
      setUploading(false);
    }
  };

  const openCreateModal = () => {
    setCreateTitle('');
    setCreateContent('');
    setCreateSectionOrder(String(nextSectionOrder));
    setCreateError(null);
    setCreateModalOpen(true);
  };

  const handleCreateManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCreate) return;

    const cleanTitle = createTitle.trim();
    const cleanContent = createContent.trim();
    if (!cleanTitle || !cleanContent) {
      setCreateError('Naslov i sadržaj zapisa su obavezni.');
      return;
    }

    const rawOrder = createSectionOrder.trim();
    let resolvedOrder = nextSectionOrder;
    if (rawOrder !== '') {
      const parsed = Number(rawOrder);
      if (!Number.isInteger(parsed) || parsed < 0) {
        setCreateError('Redoslijed sekcije mora biti cijeli nenegativan broj.');
        return;
      }
      resolvedOrder = parsed;
    }

    const client = getSupabaseClient();
    if (!client) {
      setCreateError('Supabase veza nije inicijalizovana.');
      return;
    }

    setSavingCreate(true);
    setCreateError(null);

    try {
      const insertPayload: Record<string, unknown> = {
        hotel_id: hotelId,
        import_batch_id: generateClientUuid(),
        source_file_name: MANUAL_ENTRY_SOURCE_NAME,
        section_order: resolvedOrder,
        title: cleanTitle,
        content: cleanContent,
      };
      if (currentUserId) {
        insertPayload.created_by = currentUserId;
      }

      const { data, error } = await client
        .from('hotel_statutory_documents')
        .insert(insertPayload)
        .select('*')
        .single();

      if (error || !data) {
        setCreateError(
          translateErrorToBs(
            error?.message ?? 'Dodavanje zapisa u zakonske dokumente nije uspjelo.'
          )
        );
        return;
      }

      const created = normalizeStatutoryDoc(data as Record<string, unknown>);
      await onRecordAudit({
        hotel_id: hotelId,
        department_id: null,
        action: 'statutory_document.created',
        entity_type: 'hotel_statutory_documents',
        entity_id: String(created.id),
        old_data: null,
        new_data: {
          title: created.title,
          content: created.content,
          source_file_name: created.source_file_name,
          section_order: created.section_order,
          import_batch_id: created.import_batch_id,
        },
      });

      setCreateModalOpen(false);
      await fetchDocuments();
      showToast('Zakonski zapis je uspješno dodan.');
    } finally {
      setSavingCreate(false);
    }
  };

  const openEditModal = (doc: HotelStatutoryDocument) => {
    setEditingDoc(doc);
    setEditTitle(doc.title);
    setEditContent(doc.content);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || savingEdit) return;

    const cleanTitle = editTitle.trim();
    const cleanContent = editContent.trim();
    if (!cleanTitle || !cleanContent) {
      setEditError('Naslov i sadržaj sekcije su obavezni.');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setEditError('Supabase veza nije inicijalizovana.');
      return;
    }

    setSavingEdit(true);
    setEditError(null);

    try {
      const updatedAt = new Date().toISOString();
      const { data, error } = await client
        .from('hotel_statutory_documents')
        .update({
          title: cleanTitle,
          content: cleanContent,
          updated_at: updatedAt,
        })
        .eq('id', editingDoc.id)
        .eq('hotel_id', hotelId)
        .select('*')
        .single();

      if (error || !data) {
        setEditError(
          translateErrorToBs(
            error?.message ?? 'Spremanje izmjena zakonskog dokumenta nije uspjelo.'
          )
        );
        return;
      }

      const updated = normalizeStatutoryDoc(data as Record<string, unknown>);
      setDocuments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );

      await onRecordAudit({
        hotel_id: hotelId,
        department_id: null,
        action: 'statutory_document.updated',
        entity_type: 'hotel_statutory_documents',
        entity_id: String(updated.id),
        old_data: {
          title: editingDoc.title,
          content: editingDoc.content,
          source_file_name: editingDoc.source_file_name,
          section_order: editingDoc.section_order,
          import_batch_id: editingDoc.import_batch_id,
        },
        new_data: {
          title: updated.title,
          content: updated.content,
          source_file_name: updated.source_file_name,
          section_order: updated.section_order,
          import_batch_id: updated.import_batch_id,
        },
      });

      setEditingDoc(null);
      showToast('Sekcija zakonskog dokumenta je uspješno ažurirana.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    const client = getSupabaseClient();
    if (!client) {
      setDeleteError('Supabase veza nije inicijalizovana.');
      return;
    }

    setDeleting(true);
    setDeleteError(null);

    try {
      if (deleteTarget.kind === 'section') {
        const target = deleteTarget.doc;
        const { error } = await client
          .from('hotel_statutory_documents')
          .delete()
          .eq('id', target.id)
          .eq('hotel_id', hotelId);

        if (error) {
          setDeleteError(translateErrorToBs(error.message));
          return;
        }

        await onRecordAudit({
          hotel_id: hotelId,
          department_id: null,
          action: 'statutory_document.deleted',
          entity_type: 'hotel_statutory_documents',
          entity_id: String(target.id),
          old_data: {
            title: target.title,
            content: target.content,
            source_file_name: target.source_file_name,
            section_order: target.section_order,
            import_batch_id: target.import_batch_id,
          },
          new_data: null,
        });

        setDeleteTarget(null);
        await fetchDocuments();
        showToast('Sekcija zakonskog dokumenta je obrisana.');
      } else {
        const { error } = await client
          .from('hotel_statutory_documents')
          .delete()
          .eq('hotel_id', hotelId)
          .eq('import_batch_id', deleteTarget.batchId);

        if (error) {
          setDeleteError(translateErrorToBs(error.message));
          return;
        }

        await onRecordAudit({
          hotel_id: hotelId,
          department_id: null,
          action: 'statutory_document.batch_deleted',
          entity_type: 'hotel_statutory_documents',
          entity_id: deleteTarget.batchId,
          old_data: {
            source_file_name: deleteTarget.sourceFileName,
            import_batch_id: deleteTarget.batchId,
            deleted_count: deleteTarget.sectionCount,
          },
          new_data: null,
        });

        setDeleteTarget(null);
        await fetchDocuments();
        showToast(
          `Cijeli uvoz „${deleteTarget.sourceFileName}“ (${deleteTarget.sectionCount} sekcija) je obrisan.`
        );
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="statutory-docs-heading"
      className="pt-6 border-t border-slate-200 space-y-5"
    >
      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-md bg-teal-950 text-white px-4 py-3 rounded-xl shadow-lg border border-teal-800 flex items-start gap-2.5 text-xs"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <p className="flex-1 leading-relaxed">{toastMessage}</p>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Zatvori obavijest"
            className="text-teal-200 hover:text-white p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2
            id="statutory-docs-heading"
            className="font-display text-xl font-semibold text-slate-900"
          >
            Zakonski / interni dokumenti (PDF)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Uvezite zakonske pravilnike ili interne PDF akte hotela. Dokumenti se automatski razdvajaju na sekcije i ne ulaze u limit paketa. Važno! AI Chat koristi ove sekcije kako bih odgovorio gostima o pravilima/informacijama Vašeg hotela.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Dodaj zapis</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchDocuments()}
            disabled={loadingDocs || uploading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDocs ? 'animate-spin' : ''}`} />
            <span>Osvježi</span>
          </button>
        </div>
      </div>

      {/* PDF Upload Form */}
      <form
        onSubmit={handleUploadSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 space-y-2">
            <label
              htmlFor="statutory-pdf-upload"
              className="block text-xs font-medium text-slate-700"
            >
              Odaberi PDF dokument (maks. 15 MB)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="statutory-pdf-upload"
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  uploading
                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-300 cursor-pointer'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Odaberi PDF</span>
              </label>
              <input
                ref={fileInputRef}
                id="statutory-pdf-upload"
                type="file"
                accept=".pdf,application/pdf"
                disabled={uploading}
                onChange={handleFileChange}
                className="sr-only"
              />

              {selectedFile ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-950 max-w-full">
                  <FileText className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                  <span className="font-medium truncate max-w-[240px]">
                    {selectedFile.name}
                  </span>
                  <span className="font-mono text-[11px] text-teal-800 tabular-nums shrink-0">
                    ({formatFileSize(selectedFile.size)})
                  </span>
                  {!uploading && (
                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      aria-label="Ukloni odabrani PDF"
                      className="text-teal-800 hover:text-teal-950 p-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-500">
                  Nije odabrana nijedna datoteka.
                </span>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap shrink-0 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
          >
            {uploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Obrada PDF-a u toku...</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Uvezi i obradi PDF</span>
              </>
            )}
          </button>
        </div>

        {/* Optional Replace Previous Checkbox & Batch Selector */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <label
            className={`inline-flex items-center gap-2 ${
              batches.length === 0 || uploading
                ? 'text-slate-400 cursor-not-allowed'
                : 'text-slate-700 cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              checked={replacePrevious}
              disabled={batches.length === 0 || uploading}
              onChange={(e) => setReplacePrevious(e.target.checked)}
              className="rounded border-slate-300 text-teal-950 focus:ring-teal-900/20"
            />
            <span className="font-medium">Zamijeni prethodni uvoz</span>
          </label>

          {batches.length === 0 ? (
            <span className="text-[11px] text-slate-500">
              Nema prethodnih uvoza za zamjenu.
            </span>
          ) : replacePrevious ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 shrink-0">
                Uvoz koji se mijenja:
              </span>
              <select
                value={previousBatchId}
                disabled={uploading}
                onChange={(e) => setPreviousBatchId(e.target.value)}
                aria-label="Odaberi prethodni uvoz za zamjenu"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white max-w-xs"
              >
                {batches.map((b) => (
                  <option key={b.importBatchId} value={b.importBatchId}>
                    {displaySourceLabel(b.sourceFileName)} ({b.sections.length} sekc. · {formatDateTimeBs(b.latestTimestamp)})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-[11px] text-slate-500">
              Ako ostane neoznačeno, novi dokument će biti dodan kao zaseban uvoz.
            </span>
          )}
        </div>

        {uploading && (
          <div
            role="status"
            className="p-3.5 bg-teal-50 border border-teal-200 rounded-lg flex items-start gap-2.5 text-xs text-teal-950"
          >
            <Loader2 className="w-4 h-4 text-teal-800 animate-spin shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Obrada PDF dokumenta je u toku...</p>
              <p className="text-teal-800 mt-0.5">
                Sistem izdvaja tekst i organizuje sekcije u bazu zakonskih dokumenata. Ovo može potrajati nekoliko sekundi.
              </p>
            </div>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-xs text-red-800"
          >
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span className="break-words">{uploadError}</span>
          </div>
        )}
      </form>

      {/* Load Error */}
      {loadError && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span className="break-words">{loadError}</span>
        </div>
      )}

      {/* Search Bar */}
      {documents.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pretraži po naslovu ili tekstu sadržaja dokumenta..."
              aria-label="Pretraži zakonske i interne dokumente po naslovu i sadržaju"
              className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Očisti pretragu"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
            {searchQuery.trim()
              ? `Prikazano ${totalMatchingSections} od ${documents.length} sekcija`
              : `Ukupno sekcija: ${documents.length}`}
          </div>
        </div>
      )}

      {/* Extracted Sections List */}
      {loadingDocs && documents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-teal-900" />
          <span>Učitavanje zakonskih dokumenata...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <FileText className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700">
            Još nema uvezenih zakonskih ili internih PDF dokumenata.
          </p>
          <p className="text-xs text-slate-500">
            Odaberite PDF iznad da automatski izdvojite i pregledate sekcije dokumenta.
          </p>
        </div>
      ) : filteredBatches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Search className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-600">
            Nijedna sekcija ne odgovara pretrazi „{searchQuery.trim()}“.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
            <span>Poništi pretragu</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredBatches.map((batch) => (
            <div key={batch.importBatchId} className="space-y-3">
              {/* Batch Header */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-teal-900 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate flex items-center gap-2">
                      {isManualEntrySource(batch.sourceFileName) ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200 text-xs font-medium">
                          Ručni unos
                        </span>
                      ) : (
                        <span className="truncate">{batch.sourceFileName}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Layers className="w-3 h-3" />
                        {batch.sections.length}{' '}
                        {batch.sections.length % 10 >= 2 &&
                        batch.sections.length % 10 <= 4 &&
                        (batch.sections.length % 100 < 12 || batch.sections.length % 100 > 14)
                          ? 'sekcije'
                          : 'sekcija'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {isManualEntrySource(batch.sourceFileName) ? 'Dodano' : 'Uvezeno'}{' '}
                        {formatDateTimeBs(batch.latestTimestamp)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget({
                      kind: 'batch',
                      batchId: batch.importBatchId,
                      sourceFileName: displaySourceLabel(batch.sourceFileName),
                      sectionCount: batch.sections.length,
                      sections: batch.sections,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Obriši cijeli uvoz</span>
                </button>
              </div>

              {/* Section Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {batch.sections.map((doc) => (
                  <div
                    key={doc.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
                        {isManualEntrySource(doc.source_file_name) ? (
                          <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-900 border border-teal-200 font-medium text-[11px]">
                            Ručni unos
                          </span>
                        ) : (
                          <span className="font-medium text-slate-700 truncate max-w-[200px]">
                            {doc.source_file_name}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Sekcija #{doc.section_order}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Ažurirano {formatDateTimeBs(doc.updated_at)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {doc.title || 'Sekcija bez naslova'}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                        {doc.content}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openEditModal(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Uredi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget({ kind: 'section', doc });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Obriši</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manual Create Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Dodaj zakonski / interni zapis
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ručni unos direktno u bazu zakonskih dokumenata hotela.
                </p>
              </div>
              <button
                type="button"
                disabled={savingCreate}
                onClick={() => setCreateModalOpen(false)}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateManualEntry} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Naslov</label>
                <input
                  type="text"
                  required
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder="npr. Pravilnik o kućnom redu"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sadržaj</label>
                <textarea
                  rows={6}
                  required
                  value={createContent}
                  onChange={(e) => setCreateContent(e.target.value)}
                  placeholder="Unesite tekst zakonske odredbe ili internog pravila..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Redoslijed sekcije (opcionalno)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={createSectionOrder}
                  onChange={(e) => setCreateSectionOrder(e.target.value)}
                  placeholder={String(nextSectionOrder)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Podrazumijevano: {nextSectionOrder} (sljedeći redni broj za ovaj hotel).
                </p>
              </div>

              {createError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingCreate}
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-slate-600 disabled:opacity-50"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={savingCreate}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingCreate ? 'Spremanje...' : 'Sačuvaj zapis'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Uredi sekciju zakonskog dokumenta
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {displaySourceLabel(editingDoc.source_file_name)} · Sekcija #{editingDoc.section_order}
                </p>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingDoc(null)}
                aria-label="Zatvori prozor"
                className="p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Naslov</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sadržaj</label>
                <textarea
                  rows={6}
                  required
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              {editError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                  {editError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingDoc(null)}
                  className="px-4 py-2 text-slate-600 disabled:opacity-50"
                >
                  Otkaži
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  {savingEdit ? 'Spremanje...' : 'Sačuvaj izmjene'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {deleteTarget.kind === 'section'
                      ? 'Obrisati sekciju dokumenta?'
                      : 'Obrisati cijeli uvoz dokumenta?'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {deleteTarget.kind === 'section' ? (
                      <>
                        Ova radnja trajno briše sekciju{' '}
                        <span className="font-semibold text-slate-900">
                          „{deleteTarget.doc.title || `Sekcija #${deleteTarget.doc.section_order}`}“
                        </span>{' '}
                        iz baze zakonskih dokumenata.
                      </>
                    ) : (
                      <>
                        Ova radnja trajno briše sve sekcije ({deleteTarget.sectionCount}) iz uvoza{' '}
                        <span className="font-semibold text-slate-900">
                          „{deleteTarget.sourceFileName}“
                        </span>
                        .
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Zatvori prozor"
                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 text-xs">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                Otkaži
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                {deleting
                  ? 'Brisanje...'
                  : deleteTarget.kind === 'section'
                  ? 'Obriši sekciju'
                  : 'Obriši cijeli uvoz'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
