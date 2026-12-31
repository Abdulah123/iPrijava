# iPrijava — Google AI Studio Frontend & UI PRD

> **Governance Rule:** No features, routes, permissions, or schema changes may be altered or added without explicit user permission.

## 1. Purpose & Scope (Google AI Studio)

This PRD defines the frontend application architecture, routes, role-based dashboards, and integration contracts for **iPrijava** (`iprijava.ba`) as built in **Google AI Studio**.

* **Domain & Routing:** Single unified web app served under `iprijava.ba` using client-side routing:
  * `/chat/:hotelId` (with query parameter `?room=100`, e.g., `iprijava.ba/chat/1/?room=100`)
  * `/login`
  * `/superadmin`
  * `/admin`
  * `/supervisor`
  * `/worker`

* **Backend Integrations:**
  * **n8n Webhook:** Receives guest messages from `/chat/:hotelId` and returns AI replies in the guest's language while n8n writes Bosnian/Croatian tickets to Supabase.
  * **Supabase:** Provides authentication, database tables (`hotels`, `users`, `departments`, `tickets`, `hotel_rag_knowledge`, `room_service_menu`, `audit_logs`), and Row-Level Security (RLS).

## 2. Guest AI Chat UI (`/chat/:hotelId?room=100`)

* **Access:** Public, mobile-first chat interface with no login required.
* **Header Context:** Displays the active Hotel Name/ID and Room Number (e.g., Room `100`). Shows a clear validation message if `?room=` is missing.
* **Multilingual Experience:**
  * Guests write in their own language and receive replies in that same language.
  * Sends `{ hotel_id, room_number, message, session_id, chat_history }` via `POST` to the n8n webhook URL (`VITE_N8N_WEBHOOK_URL`).
  * Displays typing indicators and error states cleanly if the webhook is unreachable.

## 3. Staff Dashboards & Role Permissions

### 3.1 Super Admin (`/superadmin`)

* **Global Analytics:** Full statistics across all hotels (total tickets, open/in-progress/closed counts, active hotels, department breakdown).
* **Hotel & Admin Management:** Create, edit, and delete Hotels and Hotel Admin accounts.
* **Department Licensing/Limits:** Configure each hotel's department access as either **Full** or **Limited** (including max department limit / allowed departments).
* **Global Ticket Access:** Full view, create, edit, and delete access to all tickets across all hotels.
* **Audit History:** Full platform-wide audit log viewer capturing every detail (`timestamp`, `actor_id`, `actor_role`, `hotel_id`, `department_id`, `action`, `entity_type`, `entity_id`, `old_data`, `new_data`).

### 3.2 Hotel Admin (`/admin`)

* **Hotel Analytics:** Full statistics for the assigned hotel only.
* **Supervisor & Worker Management:** Create, edit, and delete **Supervisor** and **Worker** accounts. *Mandatory:* Selecting associated department(s) is required when creating/editing a Supervisor or Worker.
* **Department Selection:** Enable/configure departments from the options and limits set by the Super Admin.
* **RAG Knowledge Base:** Add, edit, and delete hotel information (`hotel_rag_knowledge`) used by the AI assistant.
* **Ticket Management:** Open (create), edit, delete, assign, and unassign tickets to Workers.
* **Audit History:** Full audit log viewer scoped to the hotel, capturing every change.

### 3.3 Supervisor (`/supervisor`)

* **Department Analytics:** Full statistics for the Supervisor's associated department(s).
* **Worker Management:** Create, edit, and delete **Worker** accounts within assigned department(s).
* **Ticket Management:** Open (create), edit, delete, assign, and unassign tickets to Workers within assigned department(s).
* **Room Service Menu (BAM):** Conditional module available when the Supervisor is associated with **Room Service** — allows adding, editing, and deleting menu items with prices in **BAM**.
* **Audit History:** Full audit log viewer scoped to the associated department(s), capturing every detail.

### 3.4 Worker (`/worker`)

* **Personal Statistics:** Displays counts/stats of **opened/assigned tickets**, **tickets closed**, and **tickets done/completed by that worker**.
* **Task Execution:** View assigned tickets (displaying Bosnian/Croatian summary, room number, and priority) and update status (`In Progress` / `Closed`).
* **Strict Restrictions:**
  * **NO** assigning or reassigning tickets.
  * **NO** opening/creating tickets.
  * **NO** editing or deleting tickets.
  * **NO** audit history access.

## 4. UI & Preview Requirements

* Clean, responsive SaaS UI (modern sidebar layout for staff portals, mobile-friendly chat layout for `/chat/:hotelId`).
* Preview/mock data support alongside live Supabase & n8n configuration so every route can be inspected immediately in Google AI Studio.