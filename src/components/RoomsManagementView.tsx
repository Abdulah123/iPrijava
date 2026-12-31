import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Hash,
  Layers,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { formatDateBs, translateErrorToBs } from '../lib/i18nBs';
import { PRODUCTION_APP_URL } from '../lib/supabase';
import type { Hotel, Room } from '../types/iprijava';

interface RoomsManagementViewProps {
  hotels: Hotel[];
  rooms: Room[];
  fixedHotelId?: number;
  hotelFilter?: string;
  onHotelFilterChange?: (hotelId: string) => void;
  locale?: 'en' | 'bs';
  openModalSignal?: { mode: 'single' | 'range'; seq: number } | null;
  onCreateRoom: (payload: {
    hotel_id: number;
    room_number: string;
    floor?: string | null;
    is_active?: boolean;
  }) => Promise<{ ok: boolean; error?: string; room?: Room }>;
  onCreateRoomRange: (payload: {
    hotel_id: number;
    start: number;
    end: number;
    floor?: string | null;
    is_active?: boolean;
  }) => Promise<{ ok: boolean; error?: string; createdCount: number; skippedCount: number }>;
  onToggleRoomActive: (id: string, nextActive: boolean) => Promise<{ ok: boolean; error?: string }>;
  onDeleteRoom: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

export function buildGuestChatUrl(hotelId: number, roomNumber: string): string {
  return `${PRODUCTION_APP_URL}/chat/${hotelId}/?room=${encodeURIComponent(roomNumber.trim())}`;
}

export function RoomsManagementView({
  hotels,
  rooms,
  fixedHotelId,
  hotelFilter: controlledHotelFilter,
  onHotelFilterChange,
  locale = 'en',
  openModalSignal = null,
  onCreateRoom,
  onCreateRoomRange,
  onToggleRoomActive,
  onDeleteRoom,
}: RoomsManagementViewProps) {
  const isBs = locale === 'bs';

  const [internalHotelFilter, setInternalHotelFilter] = useState<string>(
    fixedHotelId !== undefined ? String(fixedHotelId) : 'all'
  );
  const hotelFilter = controlledHotelFilter ?? internalHotelFilter;
  const setHotelFilter = (val: string) => {
    setInternalHotelFilter(val);
    onHotelFilterChange?.(val);
  };
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [copiedQrModal, setCopiedQrModal] = useState(false);
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Add Room / Range Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'single' | 'range'>('single');
  const [selectedHotelId, setSelectedHotelId] = useState<number>(
    fixedHotelId ?? hotels[0]?.id ?? 0
  );
  const [singleRoomNumber, setSingleRoomNumber] = useState('');
  const [rangeStart, setRangeStart] = useState('101');
  const [rangeEnd, setRangeEnd] = useState('120');
  const [floorInput, setFloorInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [savingAdd, setSavingAdd] = useState(false);
  const [addModalError, setAddModalError] = useState<string | null>(null);

  // QR Modal
  const [qrRoom, setQrRoom] = useState<Room | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvgMarkup, setQrSvgMarkup] = useState<string>('');
  const [qrGenerating, setQrGenerating] = useState(false);

  const effectiveHotelIdFilter = fixedHotelId !== undefined ? String(fixedHotelId) : hotelFilter;

  useEffect(() => {
    if (fixedHotelId !== undefined) {
      setHotelFilter(String(fixedHotelId));
      setSelectedHotelId(fixedHotelId);
    } else if (selectedHotelId === 0 && hotels[0]?.id) {
      setSelectedHotelId(hotels[0].id);
    }
  }, [fixedHotelId, hotels, selectedHotelId]);

  const openAddModal = (mode: 'single' | 'range') => {
    setAddMode(mode);
    setAddModalError(null);
    if (fixedHotelId !== undefined) {
      setSelectedHotelId(fixedHotelId);
    } else if (hotelFilter !== 'all') {
      setSelectedHotelId(Number(hotelFilter));
    } else if (!selectedHotelId && hotels[0]?.id) {
      setSelectedHotelId(hotels[0].id);
    }
    setSingleRoomNumber('');
    setFloorInput('');
    setIsActiveInput(true);
    setAddModalOpen(true);
  };

  useEffect(() => {
    if (openModalSignal && openModalSignal.seq > 0) {
      openAddModal(openModalSignal.mode);
    }
  }, [openModalSignal?.seq]);

  const scopedRooms = useMemo(() => {
    if (fixedHotelId !== undefined) {
      return rooms.filter((r) => r.hotel_id === fixedHotelId);
    }
    if (effectiveHotelIdFilter !== 'all') {
      return rooms.filter((r) => r.hotel_id === Number(effectiveHotelIdFilter));
    }
    return rooms;
  }, [rooms, fixedHotelId, effectiveHotelIdFilter]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedRooms.filter((r) => {
      if (statusFilter === 'active' && !r.is_active) return false;
      if (statusFilter === 'inactive' && r.is_active) return false;
      if (!q) return true;
      const hotelName = hotels.find((h) => h.id === r.hotel_id)?.name ?? '';
      return (
        r.room_number.toLowerCase().includes(q) ||
        (r.floor ?? '').toLowerCase().includes(q) ||
        hotelName.toLowerCase().includes(q)
      );
    });
  }, [scopedRooms, statusFilter, search, hotels]);

  const stats = useMemo(() => {
    const total = scopedRooms.length;
    const active = scopedRooms.filter((r) => r.is_active).length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [scopedRooms]);

  const activeCountByHotelId = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of rooms) {
      if (r.is_active) {
        map.set(r.hotel_id, (map.get(r.hotel_id) ?? 0) + 1);
      }
    }
    return map;
  }, [rooms]);

  const focusedHotel = useMemo(() => {
    if (fixedHotelId !== undefined) {
      return hotels.find((h) => h.id === fixedHotelId) ?? null;
    }
    if (effectiveHotelIdFilter !== 'all') {
      return hotels.find((h) => h.id === Number(effectiveHotelIdFilter)) ?? null;
    }
    return null;
  }, [hotels, fixedHotelId, effectiveHotelIdFilter]);

  const focusedHotelActiveCount = focusedHotel
    ? activeCountByHotelId.get(focusedHotel.id) ?? 0
    : 0;
  const focusedHotelLimited = focusedHotel?.room_access_mode === 'limited';
  const focusedHotelLimit = focusedHotel?.max_rooms_limit ?? 0;
  const focusedHotelLimitReached = Boolean(
    focusedHotel && focusedHotelLimited && focusedHotelActiveCount >= focusedHotelLimit
  );
  const addDisabled = Boolean(focusedHotel && focusedHotelLimitReached);

  const modalTargetHotelId = fixedHotelId !== undefined ? fixedHotelId : selectedHotelId;
  const modalTargetHotel = useMemo(
    () => hotels.find((h) => h.id === modalTargetHotelId) ?? null,
    [hotels, modalTargetHotelId]
  );
  const modalTargetActiveCount = modalTargetHotel
    ? activeCountByHotelId.get(modalTargetHotel.id) ?? 0
    : 0;
  const modalTargetLimited = modalTargetHotel?.room_access_mode === 'limited';
  const modalTargetLimit = modalTargetHotel?.max_rooms_limit ?? 0;
  const modalTargetRemainingSlots = modalTargetLimited
    ? Math.max(0, modalTargetLimit - modalTargetActiveCount)
    : Infinity;
  const modalTargetLimitReached = Boolean(
    modalTargetHotel && modalTargetLimited && modalTargetActiveCount >= modalTargetLimit
  );

  const rangePreview = useMemo(() => {
    const s = parseInt(rangeStart.trim(), 10);
    const e = parseInt(rangeEnd.trim(), 10);
    if (!Number.isFinite(s) || !Number.isFinite(e) || !/^\d+$/.test(rangeStart.trim()) || !/^\d+$/.test(rangeEnd.trim())) {
      return null;
    }
    if (s < 0 || e < s) return { valid: false as const, count: 0, newCount: 0, duplicateCount: 0 };
    const count = e - s + 1;
    if (count > 500) return { valid: false as const, count, newCount: 0, duplicateCount: 0 };
    const existingSet = new Set(
      rooms
        .filter((r) => r.hotel_id === selectedHotelId)
        .map((r) => r.room_number.trim().toLowerCase())
    );
    let duplicateCount = 0;
    for (let n = s; n <= e; n += 1) {
      if (existingSet.has(String(n))) duplicateCount += 1;
    }
    return {
      valid: true as const,
      count,
      newCount: count - duplicateCount,
      duplicateCount,
    };
  }, [rangeStart, rangeEnd, rooms, selectedHotelId]);

  const getHotelName = (hId: number) =>
    hotels.find((h) => h.id === hId)?.name ?? `Hotel #${hId}`;

  const copyLink = async (url: string, roomId?: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      if (roomId) {
        setCopiedRoomId(roomId);
        window.setTimeout(() => {
          setCopiedRoomId((prev) => (prev === roomId ? null : prev));
        }, 2000);
      } else {
        setCopiedQrModal(true);
        window.setTimeout(() => setCopiedQrModal(false), 2000);
      }
    } catch {
      setBannerMessage({
        type: 'error',
        text: isBs
          ? 'Kopiranje linka nije uspjelo. Kopirajte URL ručno.'
          : 'Failed to copy link to clipboard.',
      });
    }
  };

  useEffect(() => {
    if (!qrRoom) {
      setQrDataUrl('');
      setQrSvgMarkup('');
      return;
    }
    let cancelled = false;
    setQrGenerating(true);
    const url = buildGuestChatUrl(qrRoom.hotel_id, qrRoom.room_number);
    Promise.all([
      QRCode.toDataURL(url, {
        width: 512,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      }),
      QRCode.toString(url, {
        type: 'svg',
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      }),
    ])
      .then(([pngUrl, svg]) => {
        if (cancelled) return;
        setQrDataUrl(pngUrl);
        setQrSvgMarkup(svg);
      })
      .catch(() => {
        if (cancelled) return;
        setQrDataUrl('');
        setQrSvgMarkup('');
      })
      .finally(() => {
        if (!cancelled) setQrGenerating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [qrRoom]);

  const handleDownloadPng = () => {
    if (!qrRoom || !qrDataUrl) return;
    const safeRoom = qrRoom.room_number.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `qr-hotel-${qrRoom.hotel_id}-room-${safeRoom}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadSvg = () => {
    if (!qrRoom || !qrSvgMarkup) return;
    const safeRoom = qrRoom.room_number.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const blob = new Blob([qrSvgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `qr-hotel-${qrRoom.hotel_id}-room-${safeRoom}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  };

  const handleSubmitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddModalError(null);
    setBannerMessage(null);

    const targetHotelId = fixedHotelId !== undefined ? fixedHotelId : selectedHotelId;
    if (!targetHotelId) {
      setAddModalError(isBs ? 'Odaberite hotel.' : 'Please select a hotel.');
      return;
    }

    setSavingAdd(true);
    try {
      if (addMode === 'single') {
        const res = await onCreateRoom({
          hotel_id: targetHotelId,
          room_number: singleRoomNumber.trim(),
          floor: floorInput.trim() || null,
          is_active: isActiveInput,
        });
        if (!res.ok) {
          setAddModalError(
            res.error
              ? isBs
                ? translateErrorToBs(res.error)
                : res.error
              : isBs
              ? 'Dodavanje sobe nije uspjelo.'
              : 'Failed to create room.'
          );
          return;
        }
        setBannerMessage({
          type: 'success',
          text: isBs
            ? `Soba ${singleRoomNumber.trim()} je uspješno dodana.`
            : `Room ${singleRoomNumber.trim()} created successfully.`,
        });
        setAddModalOpen(false);
      } else {
        if (!/^\d+$/.test(rangeStart.trim()) || !/^\d+$/.test(rangeEnd.trim())) {
          setAddModalError(
            isBs
              ? 'Početni i završni broj raspona moraju biti cijeli brojevi.'
              : 'Start and end room numbers must be whole integers.'
          );
          return;
        }
        const s = parseInt(rangeStart.trim(), 10);
        const en = parseInt(rangeEnd.trim(), 10);
        if (en < s) {
          setAddModalError(
            isBs
              ? 'Završni broj mora biti veći ili jednak početnom broju.'
              : 'End room number must be greater than or equal to start room number.'
          );
          return;
        }
        if (en - s + 1 > 500) {
          setAddModalError(
            isBs
              ? 'Odjednom možete dodati najviše 500 soba.'
              : 'You can add a maximum of 500 rooms at once.'
          );
          return;
        }
        const res = await onCreateRoomRange({
          hotel_id: targetHotelId,
          start: s,
          end: en,
          floor: floorInput.trim() || null,
          is_active: isActiveInput,
        });
        if (!res.ok) {
          setAddModalError(
            res.error
              ? isBs
                ? translateErrorToBs(res.error)
                : res.error
              : isBs
              ? 'Dodavanje raspona soba nije uspjelo.'
              : 'Failed to create room range.'
          );
          return;
        }
        if (res.createdCount === 0 && res.skippedCount > 0) {
          setAddModalError(
            isBs
              ? `Sve sobe u rasponu ${s}–${en} već postoje (${res.skippedCount}).`
              : `All ${res.skippedCount} rooms in range ${s}–${en} already exist.`
          );
          return;
        }
        setBannerMessage({
          type: 'success',
          text: isBs
            ? `Dodano ${res.createdCount} soba (${s}–${en})${
                res.skippedCount > 0 ? `, preskočeno postojećih: ${res.skippedCount}` : ''
              }.`
            : `Added ${res.createdCount} rooms (${s}–${en})${
                res.skippedCount > 0 ? `, ${res.skippedCount} existing skipped` : ''
              }.`,
        });
        setAddModalOpen(false);
      }
    } finally {
      setSavingAdd(false);
    }
  };

  const handleToggle = async (room: Room) => {
    setBusyRoomId(room.id);
    setBannerMessage(null);
    try {
      const res = await onToggleRoomActive(room.id, !room.is_active);
      if (!res.ok && res.error) {
        setBannerMessage({
          type: 'error',
          text: isBs ? translateErrorToBs(res.error) : res.error,
        });
      }
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleDelete = async (room: Room) => {
    if (confirmDeleteId !== room.id) {
      setConfirmDeleteId(room.id);
      return;
    }
    setBusyRoomId(room.id);
    setConfirmDeleteId(null);
    setBannerMessage(null);
    try {
      const res = await onDeleteRoom(room.id);
      if (!res.ok && res.error) {
        setBannerMessage({
          type: 'error',
          text: isBs ? translateErrorToBs(res.error) : res.error,
        });
      }
    } finally {
      setBusyRoomId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            {isBs ? 'Sobe i QR linkovi' : 'Rooms & QR Links'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isBs
              ? 'Dodajte sobe pojedinačno ili u numeričkom rasponu, kopirajte linkove za goste i preuzmite QR kodove.'
              : 'Manage property rooms individually or by numeric range, copy guest chat links, and download QR codes.'}
          </p>
          {focusedHotel && (
            <p className="text-xs text-slate-600 mt-2">
              {isBs ? 'Paket soba:' : 'Room plan:'}{' '}
              <span
                className={`font-medium font-mono tabular-nums ${
                  focusedHotelLimitReached ? 'text-amber-800 font-semibold' : 'text-slate-900'
                }`}
              >
                {focusedHotelLimited
                  ? isBs
                    ? `Ograničeni pristup (${focusedHotelActiveCount} / ${focusedHotelLimit} aktivnih soba iskorišteno)`
                    : `${focusedHotelActiveCount} / ${focusedHotelLimit} active rooms used`
                  : isBs
                  ? `Puni pristup (neograničeno · ${focusedHotelActiveCount} aktivnih)`
                  : `Full Access (${focusedHotelActiveCount} active rooms)`}
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={addDisabled}
            title={
              addDisabled
                ? isBs
                  ? 'Dostignuto je ograničenje paketa soba'
                  : 'Room plan limit reached'
                : undefined
            }
            onClick={() => openAddModal('range')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Layers className="w-3.5 h-3.5 text-slate-600" />
            <span>{isBs ? 'Dodaj raspon soba' : 'Add Range'}</span>
          </button>
          <button
            type="button"
            disabled={addDisabled}
            title={
              addDisabled
                ? isBs
                  ? 'Dostignuto je ograničenje paketa soba'
                  : 'Room plan limit reached'
                : undefined
            }
            onClick={() => openAddModal('single')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isBs ? 'Dodaj sobu' : 'Add Room'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {isBs ? 'Ukupno soba' : 'Total Rooms'}
            </div>
            <div className="font-display text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
              {stats.total}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
            <Hash className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {isBs ? 'Aktivne sobe' : 'Active Rooms'}
            </div>
            <div className="font-display text-2xl font-semibold text-teal-900 mt-1 tabular-nums">
              {stats.active}
              {focusedHotel && focusedHotelLimited && (
                <span className="text-sm font-mono text-slate-500 ml-1.5">
                  / {focusedHotelLimit}
                </span>
              )}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-900 flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {isBs ? 'Neaktivne sobe' : 'Inactive Rooms'}
            </div>
            <div className="font-display text-2xl font-semibold text-slate-700 mt-1 tabular-nums">
              {stats.inactive}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
            <XCircle className="w-4 h-4" />
          </div>
        </div>
      </div>

      {focusedHotel && focusedHotelLimitReached && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              {isBs
                ? `Dostignuto ograničenje paketa soba (${focusedHotelActiveCount} / ${focusedHotelLimit} aktivnih soba)`
                : `Room plan limit reached (${focusedHotelActiveCount} / ${focusedHotelLimit} active rooms)`}
            </p>
            <p className="text-amber-800 mt-0.5">
              {isBs
                ? 'Dodavanje novih soba i aktiviranje neaktivnih soba je onemogućeno dok ne deaktivirate neku postojeću sobu ili ne povećate paket kod superadministratora.'
                : 'Adding new active rooms and activating inactive rooms are disabled until an existing room is deactivated or the room limit is increased.'}
            </p>
          </div>
        </div>
      )}

      {bannerMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            bannerMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="p-1 opacity-70 hover:opacity-100"
            aria-label={isBs ? 'Zatvori obavijest' : 'Dismiss'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isBs ? 'Pretraži po broju sobe ili spratu...' : 'Search by room number or floor...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-900/20"
            />
          </div>

          {fixedHotelId === undefined && (
            <select
              value={hotelFilter}
              onChange={(e) => setHotelFilter(e.target.value)}
              aria-label="Filter rooms by hotel"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">All Hotels</option>
              {hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: isBs ? 'Sve' : 'All' },
              { id: 'active', label: isBs ? 'Aktivne' : 'Active' },
              { id: 'inactive', label: isBs ? 'Neaktivne' : 'Inactive' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rooms Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredRooms.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">
              {scopedRooms.length === 0
                ? isBs
                  ? 'Još nema dodanih soba. Dodajte pojedinačnu sobu ili cijeli raspon soba.'
                  : 'No rooms configured yet. Add a single room or generate a numeric range.'
                : isBs
                ? 'Nema soba koje odgovaraju odabranim filterima.'
                : 'No rooms match your current filters.'}
            </p>
            {scopedRooms.length === 0 && !addDisabled && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddModal('single')}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg"
                >
                  {isBs ? 'Dodaj prvu sobu' : 'Add First Room'}
                </button>
                <button
                  type="button"
                  onClick={() => openAddModal('range')}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  {isBs ? 'Dodaj raspon (npr. 101–120)' : 'Add Range (e.g. 101–120)'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  {fixedHotelId === undefined && <th className="py-3 px-4">Hotel</th>}
                  <th className="py-3 px-4 whitespace-nowrap">{isBs ? 'Soba' : 'Room'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{isBs ? 'Sprat' : 'Floor'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4">{isBs ? 'URL za goste' : 'Guest Chat URL'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{isBs ? 'Kreirano' : 'Created'}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    {isBs ? 'Radnje' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRooms.map((room) => {
                  const guestUrl = buildGuestChatUrl(room.hotel_id, room.room_number);
                  const isCopied = copiedRoomId === room.id;
                  const isBusy = busyRoomId === room.id;
                  const awaitingDeleteConfirm = confirmDeleteId === room.id;
                  const roomHotel = hotels.find((h) => h.id === room.hotel_id);
                  const rowActiveCount = activeCountByHotelId.get(room.hotel_id) ?? 0;
                  const rowLimitReached = Boolean(
                    roomHotel &&
                      roomHotel.room_access_mode === 'limited' &&
                      rowActiveCount >= roomHotel.max_rooms_limit
                  );
                  const cannotActivate = !room.is_active && rowLimitReached;

                  return (
                    <tr
                      key={room.id}
                      className={`transition-colors ${
                        room.is_active
                          ? 'hover:bg-slate-50/80'
                          : 'bg-slate-50/75 hover:bg-slate-100/70'
                      }`}
                    >
                      {fixedHotelId === undefined && (
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {getHotelName(room.hotel_id)}
                        </td>
                      )}
                      <td
                        className={`py-3 px-4 font-mono font-semibold tabular-nums whitespace-nowrap ${
                          room.is_active ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {room.room_number}
                      </td>
                      <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                        {room.floor || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {room.is_active ? (
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-teal-900 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                              <span>{isBs ? 'Aktivan' : 'Active'}</span>
                            </span>
                            <div className="text-[11px] text-emerald-700 mt-0.5">
                              {isBs ? 'QR link aktivan' : 'QR link active'}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                              <XCircle className="w-3.5 h-3.5 text-slate-400" />
                              <span>{isBs ? 'Neaktivan' : 'Inactive'}</span>
                            </span>
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              {isBs ? 'Neaktivna soba (QR pauziran)' : 'Inactive room (QR paused)'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="space-y-0.5">
                          <span
                            className={`font-mono text-[11px] truncate block ${
                              room.is_active ? 'text-slate-700' : 'text-slate-400'
                            }`}
                            title={guestUrl}
                          >
                            {guestUrl}
                          </span>
                          {!room.is_active && (
                            <span className="text-[11px] text-slate-500 block">
                              {isBs
                                ? 'Soba je neaktivna dok se ponovo ne aktivira'
                                : 'Room is inactive until reactivated'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {room.created_at
                          ? isBs
                            ? formatDateBs(room.created_at)
                            : new Date(room.created_at).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void copyLink(guestUrl, room.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-medium border rounded-md transition-colors ${
                              isCopied
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                            }`}
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>{isBs ? 'Kopirano!' : 'Copied!'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>{isBs ? 'Kopiraj link' : 'Copy Link'}</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setQrRoom(room)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-teal-950 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>{isBs ? 'QR kod' : 'QR Code'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || cannotActivate}
                            title={
                              cannotActivate
                                ? isBs
                                  ? 'Dostignuto je ograničenje paketa soba'
                                  : 'Room plan limit reached'
                                : undefined
                            }
                            onClick={() => void handleToggle(room)}
                            className="px-2.5 py-1.5 font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {room.is_active
                              ? isBs
                                ? 'Deaktiviraj'
                                : 'Deactivate'
                              : isBs
                              ? 'Aktiviraj'
                              : 'Activate'}
                          </button>

                          {awaitingDeleteConfirm ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(room)}
                                className="px-2 py-1.5 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
                              >
                                {isBs ? 'Potvrdi' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
                              >
                                {isBs ? 'Ne' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(room)}
                              className="p-1.5 text-red-600 hover:text-red-800 border border-slate-200 rounded-md disabled:opacity-50"
                              aria-label={
                                isBs
                                  ? `Obriši sobu ${room.room_number}`
                                  : `Delete room ${room.room_number}`
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Single Room or Numeric Range Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {addMode === 'single'
                  ? isBs
                    ? 'Dodaj sobu'
                    : 'Add Room'
                  : isBs
                  ? 'Dodaj raspon soba'
                  : 'Add Room Range'}
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label={isBs ? 'Zatvori prozor' : 'Close modal'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => {
                  setAddMode('single');
                  setAddModalError(null);
                }}
                className={`py-2 px-3 font-medium rounded-md transition-colors ${
                  addMode === 'single'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isBs ? 'Pojedinačna soba' : 'Single Room'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode('range');
                  setAddModalError(null);
                }}
                className={`py-2 px-3 font-medium rounded-md transition-colors ${
                  addMode === 'range'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isBs ? 'Numerički raspon' : 'Numeric Range'}
              </button>
            </div>

            <form onSubmit={handleSubmitAdd} className="space-y-3 text-xs">
              {fixedHotelId === undefined && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Hotel</label>
                  <select
                    value={selectedHotelId}
                    onChange={(e) => {
                      setSelectedHotelId(Number(e.target.value));
                      setAddModalError(null);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {hotels.length === 0 && <option value={0}>No hotels available</option>}
                    {hotels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {addMode === 'single' ? (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {isBs ? 'Broj sobe' : 'Room Number'}
                  </label>
                  <input
                    type="text"
                    required
                    value={singleRoomNumber}
                    onChange={(e) => {
                      setSingleRoomNumber(e.target.value);
                      if (addModalError) setAddModalError(null);
                    }}
                    placeholder={isBs ? 'npr. 101 ili VIP-1' : 'e.g. 101 or VIP-1'}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {isBs ? 'Početni broj' : 'Start Room'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={rangeStart}
                        onChange={(e) => {
                          setRangeStart(e.target.value);
                          if (addModalError) setAddModalError(null);
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {isBs ? 'Završni broj' : 'End Room'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={rangeEnd}
                        onChange={(e) => {
                          setRangeEnd(e.target.value);
                          if (addModalError) setAddModalError(null);
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  {rangePreview && rangePreview.valid && (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700">
                      {isBs ? (
                        <>
                          Bit će obrađeno <span className="font-mono font-semibold">{rangePreview.count}</span> soba:{' '}
                          <span className="font-mono font-semibold">{rangePreview.newCount}</span> novih
                          {rangePreview.duplicateCount > 0 &&
                            ` (${rangePreview.duplicateCount} već postoji i bit će preskočeno)`}
                          .
                        </>
                      ) : (
                        <>
                          Will process <span className="font-mono font-semibold">{rangePreview.count}</span> rooms:{' '}
                          <span className="font-mono font-semibold">{rangePreview.newCount}</span> new
                          {rangePreview.duplicateCount > 0 &&
                            ` (${rangePreview.duplicateCount} duplicates will be skipped)`}
                          .
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {isBs ? 'Sprat (opciono)' : 'Floor (optional)'}
                </label>
                <input
                  type="text"
                  value={floorInput}
                  onChange={(e) => setFloorInput(e.target.value)}
                  placeholder={isBs ? 'npr. 1, 2, Prizemlje' : 'e.g. 1, 2, Ground'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 text-slate-800">
                <input
                  type="checkbox"
                  checked={isActiveInput}
                  onChange={(e) => setIsActiveInput(e.target.checked)}
                />
                <span>
                  {isBs ? 'Soba je aktivna (is_active)' : 'Active room (is_active)'}
                </span>
              </label>

              {modalTargetHotel && modalTargetLimited && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] ${
                    modalTargetLimitReached
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {isBs ? (
                    <>
                      Paket soba:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {modalTargetActiveCount} / {modalTargetLimit}
                      </span>{' '}
                      aktivnih soba (preostalo mjesta:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {modalTargetRemainingSlots}
                      </span>
                      ).
                    </>
                  ) : (
                    <>
                      Room plan:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {modalTargetActiveCount} / {modalTargetLimit}
                      </span>{' '}
                      active rooms used (remaining slots:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {modalTargetRemainingSlots}
                      </span>
                      ).
                    </>
                  )}
                </div>
              )}

              {addModalError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {addModalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  {isBs ? 'Otkaži' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingAdd || (isActiveInput && modalTargetLimitReached)}
                  className="px-4 py-2 font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {savingAdd
                    ? isBs
                      ? 'Spremanje...'
                      : 'Saving...'
                    : addMode === 'single'
                    ? isBs
                      ? 'Sačuvaj sobu'
                      : 'Create Room'
                    : isBs
                    ? 'Generiši sobe'
                    : 'Create Rooms'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Preview & Download Modal */}
      {qrRoom && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {getHotelName(qrRoom.hotel_id)} ·{' '}
                  <span className="font-mono">
                    {isBs ? `Soba ${qrRoom.room_number}` : `Room ${qrRoom.room_number}`}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {qrRoom.floor
                    ? `${isBs ? 'Sprat' : 'Floor'}: ${qrRoom.floor} · `
                    : ''}
                  {qrRoom.is_active
                    ? isBs
                      ? 'Aktivna soba'
                      : 'Active room'
                    : isBs
                    ? 'Neaktivna soba'
                    : 'Inactive room'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrRoom(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label={isBs ? 'Zatvori QR pregled' : 'Close QR modal'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center justify-center p-6 bg-slate-50 border border-slate-200 rounded-xl">
              {qrGenerating || !qrDataUrl ? (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-500">
                  {isBs ? 'Generisanje QR koda...' : 'Generating QR code...'}
                </div>
              ) : (
                <div className="p-3 bg-white border border-slate-200 rounded-lg">
                  <img
                    src={qrDataUrl}
                    alt={`QR ${getHotelName(qrRoom.hotel_id)} ${qrRoom.room_number}`}
                    className="w-52 h-52 block"
                  />
                </div>
              )}
              <div className="mt-3 text-center">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  {isBs ? 'Link za gosta' : 'Guest Chat Link'}
                </div>
                <div className="font-mono text-xs text-slate-900 break-all mt-1">
                  {buildGuestChatUrl(qrRoom.hotel_id, qrRoom.room_number)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() =>
                  void copyLink(buildGuestChatUrl(qrRoom.hotel_id, qrRoom.room_number))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors ${
                  copiedQrModal
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                }`}
              >
                {copiedQrModal ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{isBs ? 'Kopirano!' : 'Copied!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isBs ? 'Kopiraj link' : 'Copy Link'}</span>
                  </>
                )}
              </button>

              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={!qrSvgMarkup}
                  onClick={handleDownloadSvg}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isBs ? 'Preuzmi PNG' : 'Download PNG'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
