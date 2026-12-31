# iPrijava — Google AI Studio Build Tasks

> **Governance Rule:** Do not change requirements, routes, permissions, or business logic without explicit user permission.

## 1. Setup & Routing Skeleton

* \[ \] **1.1 Configure Routes:** Set up `/chat/:hotelId`, `/login`, `/superadmin`, `/admin`, `/supervisor`, and `/worker`.
* \[ \] **1.2 Parse Chat Query Params:** Read `:hotelId` from the path and `?room=` from the query string (e.g., `/chat/1/?room=100`), with a fallback alert if `room` is missing.
* \[ \] **1.3 Environment & Client Wiring:** Prepare configurable environment variables/placeholders for Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and n8n (`VITE_N8N_WEBHOOK_URL`), plus a toggleable preview/mock dataset for instant UI testing.

## 2. Guest AI Chat UI (`/chat/:hotelId?room=100`)

* \[ \] **2.1 Chat Layout:** Build a mobile-first chat screen showing Hotel ID/Name and Room Number in the header.
* \[ \] **2.2 n8n Webhook Integration:** Send `{ hotel_id, room_number, message, session_id, chat_history }` via `POST` and render the AI's reply in the guest's language.
* \[ \] **2.3 Loading & Error States:** Add typing indicators, empty-message validation, and clear error banners on failed requests.

## 3. Role Dashboards & Permissions

* \[ \] **3.1 Super Admin (`/superadmin`):**
  * \[ \] Build global hotel & ticket statistics view.
  * \[ \] Build Hotel & Hotel Admin CRUD controls.
  * \[ \] Build Full vs. Limited department access & limit controls per hotel.
  * \[ \] Build full ticket view/create/edit/delete access across all hotels.
  * \[ \] Build detailed Global Audit History table with JSON inspection.
* \[ \] **3.2 Hotel Admin (`/admin`):**
  * \[ \] Build hotel-specific statistics view.
  * \[ \] Build Supervisor & Worker CRUD with mandatory department assignment.
  * \[ \] Build department selector respecting Super Admin limits/allowed departments.
  * \[ \] Build Hotel RAG Knowledge Base CRUD (`title`, `category`, `content`).
  * \[ \] Build ticket create, edit, delete, assign, and unassign controls.
  * \[ \] Build detailed Hotel Audit History table.
* \[ \] **3.3 Supervisor (`/supervisor`):**
  * \[ \] Build department-scoped statistics view.
  * \[ \] Build Worker CRUD for assigned department(s).
  * \[ \] Build ticket create, edit, delete, assign, and unassign controls for assigned department(s).
  * \[ \] Build conditional **Room Service Menu (BAM)** CRUD section when assigned to Room Service.
  * \[ \] Build detailed Department Audit History table.
* \[ \] **3.4 Worker (`/worker`):**
  * \[ \] Build worker statistics cards (opened/assigned tickets, closed tickets, tickets done by this worker).
  * \[ \] Build assigned tickets list showing Bosnian/Croatian summary and status progression (`In Progress` / `Closed`).
  * \[ \] Enforce strict restrictions: remove/hide ticket creation, editing, deletion, assignment/reassignment, and audit history.

## 4. Verification Checklist

* \[ \] **4.1 Route & Role Guard Check:** Confirm each route (`/chat/:hotelId`, `/superadmin`, `/admin`, `/supervisor`, `/worker`) renders its exact permissions and restrictions.
* \[ \] **4.2 Room Service BAM Check:** Confirm the BAM menu section appears only for Room Service supervisors and formats prices in `BAM`.
* \[ \] **4.3 Worker Restriction Check:** Confirm workers cannot create, edit, delete, assign/reassign tickets, or view audit logs.