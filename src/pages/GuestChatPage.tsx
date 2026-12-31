import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  MessageSquarePlus,
  Moon,
  PhoneCall,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getOrCreateGuestSession,
  persistGuestSessionId,
  rotateGuestSession,
} from '../lib/guestSession';
import { computeRagVisibility } from '../lib/ragLimits';
import { getSupabaseClient } from '../lib/supabase';
import type { ChatMessage } from '../types/iprijava';

const QUICK_PROMPTS = [
  'Please send two extra towels to my room.',
  'Klima uređaj u sobi ne hladi.',
  'Wann gibt es morgen Frühstück?',
  'Can I order Bosnian coffee to my room?',
];

const CHAT_THEME_STORAGE_KEY = 'iprijava_chat_theme';

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome-1',
    role: 'assistant',
    content:
      'Welcome to your hotel concierge. Write to us in your preferred language for housekeeping, maintenance, room service, or hotel information.',
    timestamp: new Date().toISOString(),
  };
}

function mergeChatMessages(
  existing: ChatMessage[],
  incomingList: ChatMessage[]
): ChatMessage[] {
  if (incomingList.length === 0) return existing;
  const next = existing.filter((m) => m.id !== 'welcome-1');

  for (const incoming of incomingList) {
    if (next.some((m) => m.id === incoming.id)) {
      continue;
    }

    const incomingMs = Date.parse(incoming.timestamp);
    const optimisticIdx = next.findIndex((m) => {
      if (!m.id.startsWith('optimistic-')) return false;
      if (m.role !== incoming.role) return false;
      if (m.content.trim() !== incoming.content.trim()) return false;
      const existingMs = Date.parse(m.timestamp);
      if (!Number.isFinite(incomingMs) || !Number.isFinite(existingMs)) return true;
      return Math.abs(incomingMs - existingMs) < 120_000;
    });

    if (optimisticIdx >= 0) {
      next[optimisticIdx] = incoming;
    } else {
      next.push(incoming);
    }
  }

  if (next.length === 0) {
    return existing;
  }

  next.sort((a, b) => {
    const msA = Date.parse(a.timestamp);
    const msB = Date.parse(b.timestamp);
    if (Number.isFinite(msA) && Number.isFinite(msB) && msA !== msB) {
      return msA - msB;
    }
    return 0;
  });

  return next;
}

function slugifyHotelName(value: string): string {
  return value
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const LOCALIZED_RECEPTION_GREETINGS: Record<string, { title: string; body: string }> = {
  de: {
    title: 'Rezeption direkt kontaktieren',
    body: 'Der digitale Chat-Service für dieses Zimmer ist derzeit nicht verfügbar. Bitte rufen Sie direkt an der Rezeption an oder kommen Sie vorbei, damit unser Team Ihnen sofort helfen kann.',
  },
  fr: {
    title: 'Contacter directement la réception',
    body: 'Le service de messagerie numérique pour cette chambre est actuellement indisponible. Veuillez appeler ou vous présenter directement à la réception afin que notre équipe puisse vous aider immédiatement.',
  },
  it: {
    title: 'Contatta direttamente la reception',
    body: 'Il servizio di chat digitale per questa camera non è al momento disponibile. La preghiamo di chiamare o recarsi direttamente alla reception affinché il nostro team possa assisterla subito.',
  },
  es: {
    title: 'Contactar directamente con recepción',
    body: 'El servicio de chat digital para esta habitación no está disponible en este momento. Por favor, llame o acuda directamente a recepción para que nuestro equipo pueda ayudarle de inmediato.',
  },
  tr: {
    title: 'Resepsiyonla doğrudan iletişime geçin',
    body: 'Bu oda için dijital sohbet hizmeti şu anda kullanılamıyor. Ekibimizin size hemen yardımcı olabilmesi için lütfen doğrudan resepsiyonu arayın veya resepsiyona uğrayın.',
  },
  ar: {
    title: 'يرجى التواصل مع مكتب الاستقبال مباشرة',
    body: 'خدمة الدردشة الرقمية لهذه الغرفة غير متاحة حالياً. يرجى الاتصال بمكتب الاستقبال أو زيارته مباشرة ليتمكن فريقنا من مساعدتك على الفور.',
  },
};

function detectBrowserLocalePrefix(): string {
  if (typeof navigator === 'undefined') return 'en';
  const raw = (navigator.language || navigator.languages?.[0] || 'en').toLowerCase();
  return raw.split(/[-_]/)[0] || 'en';
}

export function GuestChatPage() {
  const { hotelId = '1' } = useParams<{ hotelId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const trimmedHotelParam = hotelId.trim();
  const isNumericHotelParam = /^\d+$/.test(trimmedHotelParam);
  const numericHotelId = isNumericHotelParam ? Number(trimmedHotelParam) : NaN;
  const [searchParams] = useSearchParams();
  const roomNumber = (searchParams.get('room') ?? '').trim();

  const {
    hotels,
    rooms,
    ragKnowledge,
    roomServiceMenu,
    guestHotelAdminStatus,
    guestRoomsChecked,
    fetchGuestChatHistory,
    sendGuestChatMessage,
    loadGuestHotelData,
    supabaseReady,
    n8nReady,
    authChecking,
    currentUser,
    lastSyncedAt,
  } = useApp();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(CHAT_THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('dark');
      }
    };
  }, [theme]);

  const [isLoadingHotel, setIsLoadingHotel] = useState<boolean>(supabaseReady);
  const [isRefreshingGuest, setIsRefreshingGuest] = useState(false);
  const [guestRealtimeStatus, setGuestRealtimeStatus] = useState<'connecting' | 'live' | 'polling'>('connecting');
  const [hotelLoadError, setHotelLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseReady) {
      setIsLoadingHotel(false);
      return;
    }
    if (authChecking) return;

    let active = true;
    setIsLoadingHotel(true);
    setHotelLoadError(null);

    void loadGuestHotelData(trimmedHotelParam).then((res) => {
      if (!active) return;
      if (!res.ok && res.error) {
        setHotelLoadError(res.error);
      }
      setIsLoadingHotel(false);
    });

    return () => {
      active = false;
    };
  }, [supabaseReady, authChecking, currentUser?.id, trimmedHotelParam, loadGuestHotelData]);

  const hotel = useMemo(() => {
    if (isNumericHotelParam && Number.isFinite(numericHotelId)) {
      return hotels.find((h) => h.id === numericHotelId);
    }
    let decoded = trimmedHotelParam;
    try {
      decoded = decodeURIComponent(trimmedHotelParam);
    } catch {
      // keep raw param if malformed URI encoding
    }
    const normalizedLower = decoded.trim().toLowerCase();
    const paramSlug = slugifyHotelName(decoded);
    return hotels.find(
      (h) =>
        h.name.trim().toLowerCase() === normalizedLower ||
        slugifyHotelName(h.name) === paramSlug
    );
  }, [hotels, isNumericHotelParam, numericHotelId, trimmedHotelParam]);

  const resolvedHotelId = hotel?.id ?? (Number.isFinite(numericHotelId) ? numericHotelId : undefined);

  // Canonical key for 30-day session isolation (consistent across numeric ID and slug URLs)
  const sessionHotelKey = useMemo(() => {
    if (resolvedHotelId !== undefined) return String(resolvedHotelId);
    if (!isLoadingHotel) return slugifyHotelName(trimmedHotelParam) || trimmedHotelParam;
    return '';
  }, [resolvedHotelId, isLoadingHotel, trimmedHotelParam]);

  const lastSyncedAtRef = useRef<string | null>(lastSyncedAt);
  useEffect(() => {
    lastSyncedAtRef.current = lastSyncedAt;
  }, [lastSyncedAt]);

  const isRefreshingGuestRef = useRef(false);

  const runSilentGuestSync = useCallback(async () => {
    if (!supabaseReady || resolvedHotelId === undefined || isRefreshingGuestRef.current) return;
    isRefreshingGuestRef.current = true;
    setIsRefreshingGuest(true);
    try {
      const res = await loadGuestHotelData(resolvedHotelId);
      if (res.ok) {
        setHotelLoadError(null);
      }
    } finally {
      isRefreshingGuestRef.current = false;
      setIsRefreshingGuest(false);
    }
  }, [supabaseReady, resolvedHotelId, loadGuestHotelData]);

  useEffect(() => {
    if (!hotel?.name) return;
    document.title = `${hotel.name} · Concierge`;
    const targetSlug = slugifyHotelName(hotel.name);
    if (!targetSlug) return;
    if (isNumericHotelParam || trimmedHotelParam !== targetSlug) {
      navigate(`/chat/${targetSlug}${location.search}`, { replace: true });
    }
  }, [hotel?.name, isNumericHotelParam, trimmedHotelParam, location.search, navigate]);

  const hotelRag = useMemo(() => {
    if (resolvedHotelId === undefined) return [];
    const entries = ragKnowledge.filter((r) => r.hotel_id === resolvedHotelId);
    return computeRagVisibility(entries, hotel?.rag_access_mode, hotel?.max_rag_limit)
      .visibleEntries;
  }, [ragKnowledge, resolvedHotelId, hotel?.rag_access_mode, hotel?.max_rag_limit]);

  const hotelMenu = useMemo(
    () =>
      resolvedHotelId !== undefined
        ? roomServiceMenu.filter((m) => m.hotel_id === resolvedHotelId && m.is_available)
        : [],
    [roomServiceMenu, resolvedHotelId]
  );

  const [sessionId, setSessionId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [input, setInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);

  const skipHistoryFetchForSessionRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // 30-day session lifecycle per hotelId + roomNumber
  useEffect(() => {
    if (!sessionHotelKey || !roomNumber) {
      setSessionId('');
      setMessages([createWelcomeMessage()]);
      return;
    }

    const record = getOrCreateGuestSession(sessionHotelKey, roomNumber);
    setSessionId(record.sessionId);
    setRequestError(null);
    setValidationError(null);
    setLastFailedText(null);
  }, [sessionHotelKey, roomNumber]);

  const matchedRoom = useMemo(() => {
    if (resolvedHotelId === undefined || !roomNumber) return undefined;
    const normalizedRoom = roomNumber.trim().toLowerCase();
    return rooms.find(
      (r) =>
        r.hotel_id === resolvedHotelId &&
        r.room_number.trim().toLowerCase() === normalizedRoom
    );
  }, [rooms, resolvedHotelId, roomNumber]);

  const isServiceUnavailable = useMemo(() => {
    if (isLoadingHotel) return false;
    const hotelMissing = supabaseReady && !hotelLoadError && !hotel;
    const hotelInactive = Boolean(hotel && hotel.is_active === false);
    const adminInactive =
      resolvedHotelId !== undefined && guestHotelAdminStatus[resolvedHotelId] === 'inactive';
    const roomUnavailable =
      Boolean(roomNumber) &&
      resolvedHotelId !== undefined &&
      Boolean(guestRoomsChecked[resolvedHotelId]) &&
      (!matchedRoom || !matchedRoom.is_active);
    return hotelMissing || hotelInactive || adminInactive || roomUnavailable;
  }, [
    isLoadingHotel,
    supabaseReady,
    hotelLoadError,
    hotel,
    resolvedHotelId,
    guestHotelAdminStatus,
    roomNumber,
    guestRoomsChecked,
    matchedRoom,
  ]);

  // Hydrate history for current sessionId on mount, refresh, QR rescan, or hotel/room change
  useEffect(() => {
    if (!sessionHotelKey || !roomNumber || !sessionId || isServiceUnavailable) {
      setIsLoadingHistory(false);
      return;
    }

    if (skipHistoryFetchForSessionRef.current === sessionId) {
      skipHistoryFetchForSessionRef.current = null;
      setIsLoadingHistory(false);
      return;
    }

    if (!n8nReady) {
      setIsLoadingHistory(false);
      setMessages([createWelcomeMessage()]);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsLoadingHistory(true);

    void fetchGuestChatHistory({
      hotelId: sessionHotelKey,
      roomNumber,
      sessionId,
      limit: 50,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        if (res.messages.length > 0) {
          setMessages(res.messages);
        } else {
          setMessages([createWelcomeMessage()]);
        }
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Keep clean welcome state on transient history fetch failure without leaking other sessions
        setMessages((prev) => (prev.length > 0 ? prev : [createWelcomeMessage()]));
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setIsLoadingHistory(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    sessionHotelKey,
    roomNumber,
    sessionId,
    isServiceUnavailable,
    n8nReady,
    fetchGuestChatHistory,
  ]);

  // Supabase Realtime subscription for hotel metadata + session-scoped chat_messages
  useEffect(() => {
    if (!supabaseReady || authChecking || resolvedHotelId === undefined) return;
    const client = getSupabaseClient();
    if (!client) return;

    let disposed = false;
    let activeChannel: ReturnType<typeof client.channel> | null = null;
    let debounceTimer: number | null = null;
    let reconnectTimer: number | null = null;

    const scheduleGuestRefresh = () => {
      if (disposed) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          void runSilentGuestSync();
        }
      }, 200);
    };

    const handleRealtimeChatMessage = (payload: {
      new?: Record<string, unknown> | null;
    }) => {
      if (disposed) return;
      const row = payload?.new;
      if (!row || typeof row !== 'object') return;

      const rowHotelId =
        row.hotel_id !== null && row.hotel_id !== undefined ? Number(row.hotel_id) : NaN;
      if (Number.isFinite(rowHotelId) && rowHotelId !== resolvedHotelId) {
        return;
      }

      const rowRoom = String(row.room_number ?? '').trim();
      if (!roomNumber || !rowRoom || rowRoom.toLowerCase() !== roomNumber.toLowerCase()) {
        return;
      }

      const rowSessionId =
        typeof row.session_id === 'string' ? row.session_id.trim() : '';
      if (!sessionId || rowSessionId !== sessionId) {
        return;
      }

      const rawContent =
        (typeof row.content === 'string' && row.content) ||
        (typeof row.message === 'string' && row.message) ||
        (typeof row.text === 'string' && row.text) ||
        '';
      if (!rawContent.trim()) return;

      const rawRole = String(row.role ?? row.sender ?? 'assistant')
        .trim()
        .toLowerCase();
      const role: ChatMessage['role'] =
        rawRole === 'user' || rawRole === 'guest' ? 'user' : 'assistant';

      const timestamp =
        (typeof row.created_at === 'string' && row.created_at) ||
        (typeof row.timestamp === 'string' && row.timestamp) ||
        new Date().toISOString();

      const msgId =
        row.id !== undefined && row.id !== null && String(row.id).trim() !== ''
          ? String(row.id)
          : `rt-${sessionId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const incoming: ChatMessage = {
        id: msgId,
        role,
        content: rawContent,
        timestamp,
        session_id: rowSessionId,
      };

      setMessages((prev) => mergeChatMessages(prev, [incoming]));
    };

    const subscribeGuestChannel = () => {
      if (disposed) return;
      setGuestRealtimeStatus('connecting');
      const channelName = `iprijava-guest-${resolvedHotelId}-${sessionId || 'no-sess'}-${Date.now()}`;
      let channel = client
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'hotels',
            filter: `id=eq.${resolvedHotelId}`,
          },
          scheduleGuestRefresh
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'hotel_rag_knowledge',
            filter: `hotel_id=eq.${resolvedHotelId}`,
          },
          scheduleGuestRefresh
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_service_menu',
            filter: `hotel_id=eq.${resolvedHotelId}`,
          },
          scheduleGuestRefresh
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rooms',
            filter: `hotel_id=eq.${resolvedHotelId}`,
          },
          scheduleGuestRefresh
        );

      if (roomNumber && sessionId) {
        channel = channel.on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
            filter: `hotel_id=eq.${resolvedHotelId}`,
          },
          (payload) =>
            handleRealtimeChatMessage(
              payload as { new?: Record<string, unknown> | null }
            )
        );
      }

      activeChannel = channel;
      channel.subscribe((status) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          setGuestRealtimeStatus('live');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setGuestRealtimeStatus('polling');
          if (activeChannel) {
            const toRemove = activeChannel;
            activeChannel = null;
            void client.removeChannel(toRemove).catch(() => {});
          }
          if (reconnectTimer === null) {
            reconnectTimer = window.setTimeout(() => {
              reconnectTimer = null;
              if (!disposed) {
                subscribeGuestChannel();
              }
            }, 10000);
          }
        }
      });
    };

    subscribeGuestChannel();

    const pollInterval = window.setInterval(() => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void runSilentGuestSync();
    }, 25000);

    const handleVisibilityOrOnline = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const lastMs = lastSyncedAtRef.current ? Date.parse(lastSyncedAtRef.current) : 0;
      if (!lastMs || Date.now() - lastMs > 10000) {
        void runSilentGuestSync();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleVisibilityOrOnline);
    }

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleVisibilityOrOnline);
      }
      if (activeChannel) {
        void client.removeChannel(activeChannel).catch(() => {});
        activeChannel = null;
      }
    };
  }, [
    supabaseReady,
    authChecking,
    resolvedHotelId,
    roomNumber,
    sessionId,
    runSilentGuestSync,
  ]);

  const guestLocalePrefix = useMemo(() => detectBrowserLocalePrefix(), []);
  const extraLocalizedNotice = LOCALIZED_RECEPTION_GREETINGS[guestLocalePrefix] ?? null;

  const handleStartFreshSession = () => {
    if (!sessionHotelKey || !roomNumber || isTyping) return;
    const rotated = rotateGuestSession(sessionHotelKey, roomNumber);
    skipHistoryFetchForSessionRef.current = rotated.sessionId;
    setSessionId(rotated.sessionId);
    setMessages([createWelcomeMessage()]);
    setInput('');
    setValidationError(null);
    setRequestError(null);
    setLastFailedText(null);
  };

  const submitMessage = async (textToSend: string) => {
    if (isServiceUnavailable) {
      return;
    }
    if (!roomNumber) {
      setValidationError('Room number (?room=) is required before sending a message.');
      return;
    }

    const trimmed = textToSend.trim();
    if (!trimmed) {
      setValidationError('Please enter a message before sending.');
      return;
    }

    const effectiveHotelKey = sessionHotelKey || String(resolvedHotelId ?? hotelId);
    const activeSessionId =
      sessionId || getOrCreateGuestSession(effectiveHotelKey, roomNumber).sessionId;
    if (!sessionId) {
      skipHistoryFetchForSessionRef.current = activeSessionId;
      setSessionId(activeSessionId);
    }

    setValidationError(null);
    setRequestError(null);
    setLastFailedText(null);

    const userMsg: ChatMessage = {
      id: `optimistic-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
      session_id: activeSessionId,
    };

    setMessages((prev) => mergeChatMessages(prev, [userMsg]));
    setInput('');
    setIsTyping(true);

    try {
      const { reply, sessionId: returnedSessionId } = await sendGuestChatMessage({
        hotelId: effectiveHotelKey,
        roomNumber,
        message: trimmed,
        sessionId: activeSessionId,
      });

      let finalSessionId = activeSessionId;
      if (returnedSessionId && returnedSessionId !== activeSessionId) {
        finalSessionId = returnedSessionId;
        persistGuestSessionId(effectiveHotelKey, roomNumber, returnedSessionId);
        skipHistoryFetchForSessionRef.current = returnedSessionId;
        setSessionId(returnedSessionId);
      }

      const assistantMsg: ChatMessage = {
        id: `optimistic-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: reply,
        timestamp: new Date().toISOString(),
        session_id: finalSessionId,
      };
      setMessages((prev) => mergeChatMessages(prev, [assistantMsg]));
    } catch (err) {
      setRequestError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the concierge webhook. Please try again.'
      );
      setLastFailedText(trimmed);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitMessage(input);
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={`${
        isDark ? 'dark' : ''
      } min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors`}
    >
      {/* Compact Sticky Mobile/Desktop Header */}
      <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 transition-colors">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              {hotel ? hotel.name : isLoadingHotel ? 'Loading hotel...' : 'Hotel Concierge'}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
              {roomNumber ? `Room ${roomNumber}` : 'Room missing'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {supabaseReady && (
              <>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap mr-1">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      guestRealtimeStatus === 'live'
                        ? 'bg-emerald-500'
                        : guestRealtimeStatus === 'polling'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-600 dark:text-slate-300 hidden sm:inline">
                    {guestRealtimeStatus === 'live'
                      ? 'Live'
                      : guestRealtimeStatus === 'polling'
                      ? 'Auto-sync'
                      : 'Syncing'}
                  </span>
                </span>
                {lastSyncedAt && (
                  <span className="hidden md:inline font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {new Date(lastSyncedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void runSilentGuestSync()}
                  disabled={isRefreshingGuest || isLoadingHotel}
                  title="Refresh hotel information"
                  aria-label="Refresh hotel information"
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      isRefreshingGuest || isLoadingHotel
                        ? 'animate-spin text-teal-800 dark:text-teal-400'
                        : ''
                    }`}
                  />
                </button>
              </>
            )}

            {roomNumber && !isServiceUnavailable && (
              <button
                type="button"
                onClick={handleStartFreshSession}
                disabled={isTyping || isLoadingHistory}
                title="Start fresh chat session"
                aria-label="New chat"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New chat</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Layout */}
      <div className="flex-1 max-w-6xl w-full mx-auto lg:grid lg:grid-cols-12 lg:gap-6 lg:p-6 flex flex-col">
        {/* Desktop Context Column */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Guest Concierge Session
            </p>
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              {hotel ? hotel.name : isLoadingHotel ? 'Loading hotel...' : 'Hotel Concierge'}
            </h1>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p>
                Hotel:{' '}
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {hotel ? hotel.name : isLoadingHotel ? 'Loading...' : 'Hotel Concierge'}
                </span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                Room:{' '}
                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                  {roomNumber || 'Unset'}
                </span>
              </p>
              {hotel?.address && <p className="text-slate-600 dark:text-slate-400">{hotel.address}</p>}
              {!isLoadingHotel && !hotel && !isServiceUnavailable && (
                <p className="text-amber-700 dark:text-amber-400 pt-1">
                  {!supabaseReady
                    ? 'Supabase is not configured in this browser.'
                    : hotelLoadError
                    ? `Could not load hotel name (${hotelLoadError}).`
                    : 'Hotel name unavailable.'}
                </p>
              )}
              <p className="text-slate-500 dark:text-slate-400 pt-1">
                {isServiceUnavailable
                  ? 'Please call or visit Reception directly for immediate assistance.'
                  : n8nReady
                  ? 'Multilingual AI concierge connected.'
                  : 'Concierge webhook not configured.'}
              </p>
            </div>
          </div>

          {hotelRag.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Hotel Information
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {hotelRag.map((item) => (
                  <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hotelMenu.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Room Service Highlights
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {hotelMenu.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="py-2 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3"
                  >
                    <span className="text-xs text-slate-800 dark:text-slate-200">
                      {item.item_name}
                    </span>
                    <span className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {Number(item.price_bam).toFixed(2)} BAM
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Chat Thread & Composer */}
        <section className="flex-1 lg:col-span-8 flex flex-col bg-white dark:bg-slate-900 lg:border lg:border-slate-200 dark:lg:border-slate-800 lg:rounded-xl overflow-hidden min-h-[calc(100vh-3.5rem)] lg:min-h-[640px] lg:max-h-[calc(100vh-6.5rem)] transition-colors">
          {/* Missing ?room= Validation Alert */}
          {!roomNumber && !isServiceUnavailable && (
            <div
              role="alert"
              className="m-4 p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-semibold">Room number is missing</p>
                  <p>
                    Please open this page with a valid <span className="font-mono">?room=</span> query
                    parameter (for example, <span className="font-mono">?room=100</span>).
                  </p>
                </div>
              </div>
              <Link
                to={`/chat/${
                  hotel?.name
                    ? slugifyHotelName(hotel.name) || encodeURIComponent(trimmedHotelParam)
                    : encodeURIComponent(trimmedHotelParam)
                }?room=100`}
                className="px-3.5 py-2 text-xs font-medium bg-amber-900 dark:bg-amber-700 text-white rounded-lg hover:bg-amber-800 dark:hover:bg-amber-600 whitespace-nowrap shrink-0 text-center"
              >
                Open Room 100
              </Link>
            </div>
          )}

          {isServiceUnavailable ? (
            <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-slate-50/40 dark:bg-slate-950/60">
              <div
                role="status"
                className="max-w-lg w-full bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5"
              >
                <div className="flex items-start gap-3.5">
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 shrink-0">
                    <PhoneCall className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                      {hotel?.name ? `${hotel.name} · Reception` : 'Hotel Reception'}
                    </p>
                    <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                      Please Contact Reception
                    </h2>
                  </div>
                </div>

                {extraLocalizedNotice && (
                  <div
                    dir={guestLocalePrefix === 'ar' ? 'rtl' : 'ltr'}
                    className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/60 text-sm text-slate-800 dark:text-slate-200 leading-relaxed space-y-1"
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {extraLocalizedNotice.title}
                    </p>
                    <p>{extraLocalizedNotice.body}</p>
                  </div>
                )}

                <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    Digital chat service for this room is currently unavailable. Please call or visit Reception directly so our team can assist you right away.
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    Digitalna usluga dopisivanja za ovu sobu trenutno nije dostupna. Molimo vas da pozovete ili posjetite recepciju direktno kako bi vam naš tim odmah pomogao.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Messages Stream */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
                {isLoadingHistory && messages.length <= 1 && messages[0]?.id === 'welcome-1' ? (
                  <div className="space-y-3 py-2" aria-label="Loading conversation history">
                    <div className="h-12 w-3/4 max-w-sm rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-10 w-1/2 max-w-xs ml-auto rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                    <div className="h-12 w-2/3 max-w-sm rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isUser
                              ? 'bg-teal-950 dark:bg-teal-700 text-white rounded-br-sm'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          {msg.content}
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums mt-1 px-1">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}

                {isTyping && (
                  <div className="flex items-start">
                    <div className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-2xl rounded-bl-sm px-4 py-3 text-xs flex items-center gap-2">
                      <span>Concierge is typing</span>
                      <span className="inline-flex gap-1" aria-hidden="true">
                        <span className="w-1.5 h-1.5 bg-slate-500 dark:bg-slate-400 rounded-full animate-bounce" />
                        <span className="w-1.5 h-1.5 bg-slate-500 dark:bg-slate-400 rounded-full animate-bounce [animation-delay:120ms]" />
                        <span className="w-1.5 h-1.5 bg-slate-500 dark:bg-slate-400 rounded-full animate-bounce [animation-delay:240ms]" />
                      </span>
                    </div>
                  </div>
                )}

                {requestError && (
                  <div
                    role="alert"
                    className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl flex items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
                      <span>{requestError}</span>
                    </div>
                    {lastFailedText && (
                      <button
                        type="button"
                        onClick={() => void submitMessage(lastFailedText)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-md font-medium text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Quick Prompts */}
              {messages.length <= 2 && roomNumber && !isLoadingHistory && (
                <div className="px-4 sm:px-6 pb-2 flex items-center gap-2 overflow-x-auto">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void submitMessage(prompt)}
                      disabled={isTyping}
                      className="px-3 py-2 text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0 transition-colors min-h-[36px]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              {/* Composer Bar (Mobile Thumb Zone) */}
              <form
                onSubmit={handleSubmit}
                className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-2 transition-colors"
              >
                {validationError && (
                  <p className="text-xs text-red-700 dark:text-red-400 px-1">{validationError}</p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    disabled={!roomNumber || isTyping}
                    placeholder={
                      roomNumber
                        ? 'Write in any language (Bosnian, English, German, Arabic...)'
                        : 'Room parameter required (?room=100)'
                    }
                    aria-label="Message hotel concierge"
                    className="flex-1 min-h-[44px] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-900/20 dark:focus:ring-teal-500/30 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!roomNumber || isTyping}
                    aria-label="Send message"
                    className="min-h-[44px] min-w-[44px] px-4 bg-teal-950 dark:bg-teal-700 hover:bg-teal-900 dark:hover:bg-teal-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white rounded-xl flex items-center justify-center transition-colors shrink-0"
                  >
                    <ArrowUp className="w-5 h-5" />
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
