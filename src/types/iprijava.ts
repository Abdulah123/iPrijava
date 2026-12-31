export type UserRole = 'superadmin' | 'admin' | 'supervisor' | 'worker' | 'reception';

export type AccountStatus = 'active' | 'deactivated' | 'deleted';

export type DepartmentAccessMode = 'full' | 'limited';

export type RoomAccessMode = 'full' | 'limited';

export type RagAccessMode = 'full' | 'limited';

export type TicketStatus = 'open' | 'in_progress' | 'closed';

export type TicketPriority = 'low' | 'medium' | 'high';

export const STANDARD_DEPARTMENTS = [
  'Recepcija',
  'IT',
  'Maintenance',
  'Laundry',
  'Room Service',
] as const;

export interface Hotel {
  id: number;
  name: string;
  address: string | null;
  department_access_mode: DepartmentAccessMode;
  max_departments_limit: number;
  allowed_departments: string[];
  room_access_mode: RoomAccessMode;
  max_rooms_limit: number;
  rag_access_mode: RagAccessMode;
  max_rag_limit: number;
  can_view_chat_history: boolean;
  is_active: boolean;
  created_at: string;
}

export interface DepartmentCatalogItem {
  id: number;
  name: string;
  description: string | null;
  routing_keywords: string | null;
  counts_toward_limit?: boolean;
  is_system_default?: boolean;
  created_at?: string;
}

export interface Department {
  id: number;
  hotel_id: number;
  name: string;
  is_active: boolean;
  created_at: string;
  catalog_department_id?: number | null;
  catalog_id?: number | null;
  description?: string | null;
  routing_keywords?: string | null;
  counts_toward_limit?: boolean;
  is_system_default?: boolean;
}

export interface StaffUser {
  id: string;
  hotel_id: number | null;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: UserRole;
  assigned_departments: number[];
  must_change_password: boolean;
  account_status: AccountStatus;
  created_at: string;
}

export interface Ticket {
  id: string;
  ticket_number?: number | null;
  ticket_code?: string | null;
  hotel_id: number;
  room_number: string;
  department_id: number | null;
  assigned_worker_id: string | null;
  guest_language: string;
  original_guest_message: string;
  bosnian_croatian_summary: string;
  status: TicketStatus;
  priority: TicketPriority;
  created_at: string;
  updated_at: string;
}

export type TicketNoteAuthorRole =
  | 'guest'
  | 'worker'
  | 'supervisor'
  | 'admin'
  | 'superadmin'
  | 'system';

export interface TicketNote {
  id: string;
  hotel_id: number;
  ticket_id: string;
  department_id: number | null;
  author_role: TicketNoteAuthorRole;
  author_user_id: string | null;
  note_bosnian_croatian: string;
  note_original?: string | null;
  created_at: string;
}

export interface HotelRagKnowledge {
  id: string;
  hotel_id: number;
  category: string;
  title: string;
  content: string;
  is_active: boolean;
  updated_at: string;
}

export interface HotelStatutoryDocument {
  id: string;
  hotel_id: number;
  import_batch_id: string;
  section_order: number;
  title: string;
  content: string;
  source_file_name: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoomServiceMenuItem {
  id: string;
  hotel_id: number;
  item_name: string;
  description: string | null;
  price_bam: number;
  is_available: boolean;
  updated_at: string;
  category: string;
}

export interface AuditLog {
  id: string;
  hotel_id: number | null;
  department_id: number | null;
  actor_id: string | null;
  actor_role: UserRole | 'system' | null;
  action: string;
  entity_type: string;
  entity_id: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  session_id?: string;
}

export interface Room {
  id: string;
  hotel_id: number;
  room_number: string;
  floor: string | null;
  is_active: boolean;
  created_at: string;
}

export interface EnvIntegrationConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  n8nWebhookUrl: string;
}
