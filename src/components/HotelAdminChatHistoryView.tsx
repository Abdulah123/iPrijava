import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Lock,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';
import { formatDateBs, formatDateTimeBs } from '../lib/i18nBs';
import {
  buildChatTranscriptFilename,
  formatChatTranscriptTxt,
  getTodayLocalDateStr,
  type RoomChatMessage,
} from '../lib/roomChatHistory';
import type { Room, Ticket } from '../types/iprijava';

interface HotelAdminChatHistoryViewProps {
  hotelId: number;
  hotelName: string;
  canViewChatHistory: boolean;
  rooms: Room[];
  tickets: Ticket[];
  onFetchMessages: (params: {
    hotelId: number;
    roomNumber: string;
    date?: string | null;
    allDates?: boolean;
  }) => Promise<{ ok: boolean; messages: RoomChatMessage[]; error?: string }>;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function HotelAdminChatHistoryView({
  hotelId,
  hotelName,
  canViewChatHistory,
  rooms,
  tickets,
  onFetchMessages,
}: HotelAdminChatHistoryViewProps) {
  const roomOptions = useMemo(() => {
    const map = new Map<string, { roomNumber: string; isActive: boolean | null }>();
    rooms
      .filter((r) => r.hotel_id === hotelId)
      .forEach((r) => {
        const clean = r.room_number.trim();
        if (clean) {
          map.set(clean, { roomNumber: clean, isActive: r.is_active });
        }
      });
    tickets
      .filter((t) => t.hotel_id === hotelId)
      .forEach((t) => {
        const clean = t.room_number.trim();
        if (clean && !map.has(clean)) {
          map.set(clean, { roomNumber: clean, isActive: null });
        }
      });
    return Array.from(map.values()).sort((a, b) =>
      a.roomNumber.localeCompare(b.roomNumber, undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }, [rooms, tickets, hotelId]);

  const [selectedRoom, setSelectedRoom] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocalDateStr());
  const [allDates, setAllDates] = useState(false);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const requestSeqRef = useRef(0);

  // Sync default selectedRoom when rooms load
  useEffect(() => {
    if (roomOptions.length === 0) {
      setSelectedRoom('');
      return;
    }
    setSelectedRoom((prev) =>
      prev && roomOptions.some((r) => r.roomNumber === prev)
        ? prev
        : roomOptions[0].roomNumber
    );
  }, [roomOptions]);

  const loadTranscript = useCallback(async () => {
    if (!canViewChatHistory || !hotelId || !selectedRoom.trim()) {
      setMessages([]);
      setError(null);
      setLoading(false);
      setHasLoaded(false);
      return;
    }

    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await onFetchMessages({
        hotelId,
        roomNumber: selectedRoom.trim(),
        date: allDates ? null : selectedDate,
        allDates,
      });

      if (reqId !== requestSeqRef.current) return;

      if (!res.ok) {
        setMessages([]);
        setError(res.error ?? 'Učitavanje historije razgovora nije uspjelo.');
        setHasLoaded(true);
        return;
      }

      setMessages(res.messages);
      setHasLoaded(true);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      setMessages([]);
      setError(
        err instanceof Error ? err.message : 'Greška pri dohvaćanju poruka iz baze.'
      );
      setHasLoaded(true);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canViewChatHistory, hotelId, selectedRoom, selectedDate, allDates, onFetchMessages]);

  // Direct state/license guard: immediately wipe messages & skip fetch if disabled
  useEffect(() => {
    if (!canViewChatHistory) {
      requestSeqRef.current += 1;
      setMessages([]);
      setError(null);
      setLoading(false);
      setHasLoaded(false);
      return;
    }
    if (selectedRoom.trim() && (allDates || selectedDate)) {
      void loadTranscript();
    } else {
      setMessages([]);
      setHasLoaded(false);
    }
  }, [canViewChatHistory, selectedRoom, selectedDate, allDates, loadTranscript]);

  if (!canViewChatHistory) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Historija razgovora soba
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pregled i preuzimanje transkripata razgovora gostiju sa AI konsijeržom.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Funkcija zaključana licencom</span>
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Pristup historiji razgovora nije omogućen za ovaj hotel
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Pregled i preuzimanje historije razgovora gostiju po sobama trenutno su onemogućeni u licencnim postavkama za{' '}
            <span className="font-semibold text-slate-900">{hotelName}</span>. Kontaktirajte Super Administratora kako bi uključio opciju{' '}
            <span className="font-medium text-slate-800">Chat History Access</span> u postavkama hotela i licenci.
          </p>
        </div>
      </div>
    );
  }

  const activeDateLabel = allDates ? 'Svi datumi' : formatDateBs(selectedDate);
  const fileDateSlug = allDates ? 'all-dates' : selectedDate || getTodayLocalDateStr();

  const handleDownloadTxt = () => {
    if (!canViewChatHistory || !selectedRoom || messages.length === 0) return;
    const exportedAtIso = new Date().toISOString();
    const content = formatChatTranscriptTxt({
      hotelName,
      hotelId,
      roomNumber: selectedRoom,
      dateLabel: activeDateLabel,
      exportedAtIso,
      messages,
    });
    const filename = buildChatTranscriptFilename(hotelId, selectedRoom, fileDateSlug, 'txt');
    triggerFileDownload(filename, content, 'text/plain;charset=utf-8');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Historija razgovora soba
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Odaberite sobu i datum za pregled hronološkog transkripta razgovora i izvoz u TXT format.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || !selectedRoom || messages.length === 0}
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-950 hover:bg-teal-900 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Preuzmi TXT</span>
          </button>
        </div>
      </div>

      {/* Room & Date Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="chat-history-room-select"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Soba
            </label>
            <select
              id="chat-history-room-select"
              value={selectedRoom}
              onChange={(e) => setSelectedRoom(e.target.value)}
              disabled={roomOptions.length === 0}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-900/20 disabled:bg-slate-50"
            >
              {roomOptions.length === 0 ? (
                <option value="">Nema evidentiranih soba</option>
              ) : (
                roomOptions.map((r) => (
                  <option key={r.roomNumber} value={r.roomNumber}>
                    Soba {r.roomNumber}
                    {r.isActive === false ? ' (neaktivna)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="chat-history-date-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Datum
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="chat-history-date-input"
                type="date"
                value={selectedDate}
                disabled={allDates}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-900/20 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none py-2">
              <input
                type="checkbox"
                checked={allDates}
                onChange={(e) => setAllDates(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-950 focus:ring-teal-900/20"
              />
              <span>Svi datumi za sobu</span>
            </label>

            <button
              type="button"
              disabled={loading || !selectedRoom}
              onClick={() => void loadTranscript()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Osvježi</span>
            </button>
          </div>
        </div>
      </div>

      {/* Transcript Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700">
            <MessageSquareText className="w-4 h-4 text-teal-900 shrink-0" />
            <span className="font-semibold text-slate-900">
              {selectedRoom ? `Soba ${selectedRoom}` : 'Transkript razgovora'}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono text-slate-600">{activeDateLabel}</span>
          </div>
          {hasLoaded && !loading && !error && (
            <div className="flex items-center gap-3 text-slate-600">
              <span className="font-mono tabular-nums">
                {messages.length} {messages.length === 1 ? 'poruka' : 'poruka'}
              </span>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1 text-teal-900 hover:text-teal-950 font-medium"
                >
                  <Download className="w-3 h-3" />
                  <span>TXT</span>
                </button>
              )}
            </div>
          )}
        </div>

        {roomOptions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Još nema dodanih soba za ovaj hotel. Dodajte sobe u sekciji &quot;Sobe i QR linkovi&quot;.
          </div>
        ) : error ? (
          <div className="p-6">
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3 text-xs text-red-800">
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={() => void loadTranscript()}
                className="px-2.5 py-1 bg-white border border-red-200 rounded font-medium text-red-800 hover:bg-red-100 whitespace-nowrap"
              >
                Pokušaj ponovo
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="p-6 space-y-3" aria-label="Učitavanje transkripta">
            <div className="h-12 w-2/3 max-w-md rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-14 w-1/2 max-w-md ml-auto rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-12 w-3/4 max-w-lg rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Nema zabilježenih razgovora
            </p>
            <p className="text-xs text-slate-500">
              Za sobu <span className="font-mono font-semibold">{selectedRoom}</span> ({activeDateLabel}) nije pronađena nijedna poruka.
            </p>
          </div>
        ) : (
          <div className="p-5 space-y-3 max-h-[620px] overflow-y-auto bg-slate-50/40">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-teal-950 text-white rounded-br-sm'
                        : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-4 mb-1 text-[11px] ${
                        isUser ? 'text-teal-200' : 'text-slate-500'
                      }`}
                    >
                      <span className="font-semibold">
                        {isUser ? 'Gost (user)' : 'AI Konsijerž (assistant)'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {msg.created_at ? formatDateTimeBs(msg.created_at) : '—'}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-xs sm:text-[13px]">
                      {msg.content}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
