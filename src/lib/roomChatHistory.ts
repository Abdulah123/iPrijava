import { formatDateTimeBs } from './i18nBs';

export interface RoomChatMessage {
  id: string;
  hotel_id: number;
  room_number: string;
  session_id: string | null;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export function normalizeRoomChatMessage(raw: Record<string, unknown>): RoomChatMessage {
  const rawRole = String(raw.role ?? '').trim().toLowerCase();
  const role: 'user' | 'assistant' =
    rawRole === 'assistant' || rawRole === 'ai' || rawRole === 'bot' ? 'assistant' : 'user';
  const rawContent = raw.content ?? raw.message ?? raw.text ?? '';
  const rawSession = raw.session_id;
  return {
    id: String(raw.id ?? ''),
    hotel_id: Number(raw.hotel_id ?? 0),
    room_number: String(raw.room_number ?? '').trim(),
    session_id: typeof rawSession === 'string' && rawSession.trim() ? rawSession.trim() : null,
    role,
    content: typeof rawContent === 'string' ? rawContent : String(rawContent),
    created_at: String(raw.created_at ?? ''),
  };
}

export function getTodayLocalDateStr(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayIsoBounds(
  dateStr: string
): { startIso: string; endIso: string } | null {
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    Number.isNaN(start.getTime()) ||
    start.getFullYear() !== year ||
    start.getMonth() !== month - 1 ||
    start.getDate() !== day
  ) {
    return null;
  }

  const end = new Date(year, month - 1, day, 23, 59, 59, 999);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

function sanitizeFilenameSegment(value: string, fallback = 'unknown'): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || fallback;
}

export function buildChatTranscriptFilename(
  hotelId: number,
  roomNumber: string,
  dateLabel: string,
  ext: 'txt' | 'json'
): string {
  const safeHotel = Number.isFinite(hotelId) && hotelId > 0 ? String(Math.trunc(hotelId)) : '0';
  const safeRoom = sanitizeFilenameSegment(roomNumber, 'room');
  const safeDate = sanitizeFilenameSegment(dateLabel, 'all-dates');
  return `chat-hotel-${safeHotel}-room-${safeRoom}-${safeDate}.${ext}`;
}

export interface ChatTranscriptExportInput {
  hotelName: string;
  hotelId: number;
  roomNumber: string;
  dateLabel: string;
  exportedAtIso: string;
  messages: RoomChatMessage[];
}

export function formatChatTranscriptTxt(input: ChatTranscriptExportInput): string {
  const headerLines = [
    'iPrijava - Transkript razgovora sobe',
    `Hotel: ${input.hotelName} (ID: ${input.hotelId})`,
    `Soba: ${input.roomNumber}`,
    `Datum: ${input.dateLabel}`,
    `Izvezeno: ${formatDateTimeBs(input.exportedAtIso)} (${input.exportedAtIso})`,
    `Ukupno poruka: ${input.messages.length}`,
    '------------------------------------------------------------',
  ];

  const messageBlocks = input.messages.map((msg) => {
    const roleLabel = msg.role === 'user' ? 'Gost (user)' : 'AI Konsijerž (assistant)';
    const ts = msg.created_at ? formatDateTimeBs(msg.created_at) : '—';
    return `[${ts}] ${roleLabel}\n${msg.content}`;
  });

  if (messageBlocks.length === 0) {
    return `${headerLines.join('\n')}\nNema poruka za odabrani period.\n`;
  }

  return `${headerLines.join('\n')}\n${messageBlocks.join('\n\n')}\n`;
}

export function formatChatTranscriptJson(input: ChatTranscriptExportInput): string {
  return JSON.stringify(
    {
      metadata: {
        hotel_id: input.hotelId,
        hotel_name: input.hotelName,
        room_number: input.roomNumber,
        date: input.dateLabel,
        exported_at: input.exportedAtIso,
        message_count: input.messages.length,
      },
      messages: input.messages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        session_id: msg.session_id,
        created_at: msg.created_at,
      })),
    },
    null,
    2
  );
}
