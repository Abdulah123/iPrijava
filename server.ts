import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const DEFAULT_SUPABASE_URL = 'https://zcpgoljxmdjnvunppnci.supabase.co';
const CREATABLE_ROLES = new Set(['admin', 'supervisor', 'worker', 'reception']);
const ADMIN_CREATABLE_ROLES = new Set(['supervisor', 'worker', 'reception']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

function resolveServerSupabaseUrl(): string {
  const candidates = [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL];
  for (const raw of candidates) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim().replace(/\/+$/, '');
      if (trimmed && !trimmed.includes('your-project.supabase.co')) {
        return trimmed;
      }
    }
  }
  return DEFAULT_SUPABASE_URL;
}

function toPositiveIntArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<number>();
  for (const item of value) {
    const num = Number(item);
    if (Number.isInteger(num) && num > 0) {
      seen.add(num);
    }
  }
  return Array.from(seen);
}

function normalizeOptionalPhone(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid phone number value.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const compact = trimmed.replace(/[\s\-().]+/g, '');
  if (!E164_PHONE_REGEX.test(compact)) {
    return {
      ok: false,
      error:
        'Phone number must be in international format starting with + and country code (e.g. +387 61 000 000).',
    };
  }
  return { ok: true, value: compact };
}

function isExemptReceptionName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === 'recepcija' || normalized === 'reception';
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower === '0.0.0.0' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  return false;
}

const DEFAULT_N8N_WEBHOOK_URL =
  'https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava-chat';

function parseAllowedWebhookUrl(rawUrl: unknown): URL | null {
  const candidate =
    typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : DEFAULT_N8N_WEBHOOK_URL;
  const trimmed = candidate.replace(/\/+$/, '');
  const resolved =
    trimmed.includes('your-n8n-instance.example.com') ||
    trimmed.includes('nonfortuitous-delila-overwary.ngrok-free.dev') ||
    trimmed.startsWith('https://sequel-duchess-usage.ngrok-free.dev/webhook-test/')
      ? DEFAULT_N8N_WEBHOOK_URL
      : trimmed;
  try {
    const parsed = new URL(resolved);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseAllowedHistoryWebhookUrl(rawUrl: unknown): URL | null {
  const baseChatUrl = parseAllowedWebhookUrl(rawUrl);
  if (!baseChatUrl) return null;
  const str = baseChatUrl.toString();
  if (/\/iprijava-chat\/?$/i.test(str)) {
    return new URL(str.replace(/\/iprijava-chat\/?$/i, '/iprijava-chat-history'));
  }
  const historyUrl = new URL(str);
  const segments = historyUrl.pathname.split('/').filter(Boolean);
  if (segments.length > 0) {
    segments[segments.length - 1] = 'iprijava-chat-history';
    historyUrl.pathname = `/${segments.join('/')}`;
  } else {
    historyUrl.pathname = '/webhook/iprijava-chat-history';
  }
  return historyUrl;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/concierge-chat', async (req: Request, res: Response) => {
    const body = req.body as { webhookUrl?: unknown; payload?: unknown } | null;
    const rawWebhookUrl = body?.webhookUrl ?? process.env.VITE_N8N_WEBHOOK_URL;
    const targetUrl = parseAllowedWebhookUrl(rawWebhookUrl);

    if (!targetUrl) {
      res.status(400).json({
        error: 'Invalid or missing concierge webhook URL.',
      });
      return;
    }

    if (!body?.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) {
      res.status(400).json({
        error: 'Invalid concierge request payload.',
      });
      return;
    }

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify(body.payload),
        signal: AbortSignal.timeout(30_000),
      });

      const ngrokErrCode = upstreamRes.headers.get('ngrok-error-code') ?? '';
      const rawText = await upstreamRes.text();

      if (
        ngrokErrCode === 'ERR_NGROK_3200' ||
        rawText.includes('ERR_NGROK_3200')
      ) {
        res.status(502).json({
          error:
            'The n8n ngrok tunnel is offline (ERR_NGROK_3200). Please start ngrok and n8n on your host and ensure the workflow is active.',
        });
        return;
      }

      if (
        ngrokErrCode === 'ERR_NGROK_6024' ||
        (upstreamRes.headers.get('content-type')?.includes('text/html') &&
          rawText.toLowerCase().includes('ngrok'))
      ) {
        res.status(502).json({
          error:
            'ngrok blocked or intercepted the webhook request. Verify that ngrok and your n8n instance are running cleanly.',
        });
        return;
      }

      if (!upstreamRes.ok) {
        let upstreamDetail = '';
        try {
          const parsedErr = JSON.parse(rawText) as { message?: string; error?: string; hint?: string };
          upstreamDetail = parsedErr.message || parsedErr.error || '';
          if (parsedErr.hint) {
            upstreamDetail = upstreamDetail ? `${upstreamDetail} (${parsedErr.hint})` : parsedErr.hint;
          }
        } catch {
          upstreamDetail = rawText.slice(0, 200).trim();
        }

        res.status(upstreamRes.status).json({
          error: upstreamDetail
            ? `Concierge webhook returned HTTP ${upstreamRes.status}: ${upstreamDetail}`
            : `Concierge webhook returned HTTP ${upstreamRes.status}.`,
        });
        return;
      }

      if (!rawText.trim()) {
        res.status(200).json({ reply: '' });
        return;
      }

      try {
        const parsedJson = JSON.parse(rawText) as unknown;
        res.status(200).json(parsedJson);
      } catch {
        res.status(200).json({ reply: rawText });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Network error reaching concierge webhook.';
      res.status(502).json({
        error: `Unable to reach concierge webhook from server: ${message}`,
      });
    }
  });

  app.get('/api/concierge-chat-history', async (req: Request, res: Response) => {
    const rawWebhookUrl =
      typeof req.query.webhookUrl === 'string' && req.query.webhookUrl.trim()
        ? req.query.webhookUrl
        : process.env.VITE_N8N_WEBHOOK_URL;
    const targetUrl = parseAllowedHistoryWebhookUrl(rawWebhookUrl);

    if (!targetUrl) {
      res.status(400).json({
        error: 'Invalid or missing concierge history webhook URL.',
      });
      return;
    }

    const hotelIdParam =
      typeof req.query.hotel_id === 'string' ? req.query.hotel_id.trim() : '';
    const roomParam = typeof req.query.room === 'string' ? req.query.room.trim() : '';
    const sessionIdParam =
      typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
    const parsedLimit = Number(req.query.limit ?? 50);
    const limitParam =
      Number.isFinite(parsedLimit) && parsedLimit > 0
        ? String(Math.min(100, Math.floor(parsedLimit)))
        : '50';

    if (!hotelIdParam || !roomParam || !sessionIdParam) {
      res.status(400).json({
        error: 'hotel_id, room, and session_id query parameters are required.',
      });
      return;
    }

    targetUrl.searchParams.set('hotel_id', hotelIdParam);
    targetUrl.searchParams.set('room', roomParam);
    targetUrl.searchParams.set('session_id', sessionIdParam);
    targetUrl.searchParams.set('limit', limitParam);

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        signal: AbortSignal.timeout(20_000),
      });

      const ngrokErrCode = upstreamRes.headers.get('ngrok-error-code') ?? '';
      const rawText = await upstreamRes.text();

      if (
        ngrokErrCode === 'ERR_NGROK_3200' ||
        rawText.includes('ERR_NGROK_3200')
      ) {
        res.status(502).json({
          error:
            'The n8n ngrok tunnel is offline (ERR_NGROK_3200). Please start ngrok and n8n on your host and ensure the workflow is active.',
        });
        return;
      }

      if (
        ngrokErrCode === 'ERR_NGROK_6024' ||
        (upstreamRes.headers.get('content-type')?.includes('text/html') &&
          rawText.toLowerCase().includes('ngrok'))
      ) {
        res.status(502).json({
          error:
            'ngrok blocked or intercepted the history webhook request. Verify that ngrok and your n8n instance are running cleanly.',
        });
        return;
      }

      if (!upstreamRes.ok) {
        let upstreamDetail = '';
        try {
          const parsedErr = JSON.parse(rawText) as { message?: string; error?: string; hint?: string };
          upstreamDetail = parsedErr.message || parsedErr.error || '';
          if (parsedErr.hint) {
            upstreamDetail = upstreamDetail ? `${upstreamDetail} (${parsedErr.hint})` : parsedErr.hint;
          }
        } catch {
          upstreamDetail = rawText.slice(0, 200).trim();
        }

        res.status(upstreamRes.status).json({
          error: upstreamDetail
            ? `Concierge history webhook returned HTTP ${upstreamRes.status}: ${upstreamDetail}`
            : `Concierge history webhook returned HTTP ${upstreamRes.status}.`,
        });
        return;
      }

      if (!rawText.trim()) {
        res.status(200).json({ messages: [] });
        return;
      }

      try {
        const parsedJson = JSON.parse(rawText) as unknown;
        if (Array.isArray(parsedJson)) {
          res.status(200).json({ messages: parsedJson });
        } else {
          res.status(200).json(parsedJson);
        }
      } catch {
        res.status(200).json({ messages: [] });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Network error reaching concierge history webhook.';
      res.status(502).json({
        error: `Unable to reach concierge history webhook from server: ${message}`,
      });
    }
  });

  app.post('/api/create-user', async (req: Request, res: Response) => {
    try {
      const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      if (!serviceRoleKey) {
        res.status(503).json({
          ok: false,
          code: 'SERVER_SERVICE_ROLE_MISSING',
          error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured.',
        });
        return;
      }

      const supabaseUrl = resolveServerSupabaseUrl();
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          ok: false,
          error: 'Missing or invalid Authorization header.',
        });
        return;
      }

      const jwt = authHeader.slice('Bearer '.length).trim();
      if (!jwt) {
        res.status(401).json({ ok: false, error: 'Missing bearer token.' });
        return;
      }

      const adminClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });

      const {
        data: { user: authUser },
        error: authErr,
      } = await adminClient.auth.getUser(jwt);

      if (authErr || !authUser) {
        res.status(401).json({ ok: false, error: 'Invalid or expired token.' });
        return;
      }

      const body = req.body as unknown;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({ ok: false, error: 'Invalid request payload.' });
        return;
      }

      const payload = body as Record<string, unknown>;
      const cleanEmail =
        typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      const cleanName =
        typeof payload.full_name === 'string' ? payload.full_name.trim() : '';
      const password = typeof payload.password === 'string' ? payload.password : '';
      const requestedRole =
        typeof payload.role === 'string' ? payload.role.trim().toLowerCase() : '';
      const parsedHotelId = Number(payload.hotel_id);
      const hasHotelId = Number.isInteger(parsedHotelId) && parsedHotelId > 0;
      const requestedDepts = toPositiveIntArray(payload.assigned_departments);
      const mustChangePassword = payload.must_change_password !== false;

      const phoneResult = normalizeOptionalPhone(
        payload.phone_number !== undefined ? payload.phone_number : payload.phone
      );
      if (!phoneResult.ok) {
        res.status(400).json({ ok: false, error: phoneResult.error });
        return;
      }
      const cleanPhone = phoneResult.value;

      if (!cleanName) {
        res.status(400).json({ ok: false, error: 'Full name is required.' });
        return;
      }
      if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
        res.status(400).json({ ok: false, error: 'A valid email address is required.' });
        return;
      }
      if (!password || password.length < 6) {
        res.status(400).json({
          ok: false,
          error: 'Password must be at least 6 characters.',
        });
        return;
      }
      if (!CREATABLE_ROLES.has(requestedRole)) {
        res.status(400).json({ ok: false, error: 'Invalid target user role.' });
        return;
      }
      if (!hasHotelId) {
        res.status(400).json({ ok: false, error: 'A valid hotel_id is required.' });
        return;
      }

      const { data: callerProfile, error: callerError } = await adminClient
        .from('users')
        .select('id, role, hotel_id, assigned_departments, account_status')
        .eq('id', authUser.id)
        .maybeSingle();

      if (callerError) {
        res.status(500).json({
          ok: false,
          error: 'Failed to verify caller permissions.',
        });
        return;
      }
      if (!callerProfile || callerProfile.account_status !== 'active') {
        res.status(403).json({
          ok: false,
          error: 'Forbidden: caller account is inactive or missing.',
        });
        return;
      }

      const callerRole = String(callerProfile.role ?? '').toLowerCase();
      const callerHotelId =
        callerProfile.hotel_id !== null && callerProfile.hotel_id !== undefined
          ? Number(callerProfile.hotel_id)
          : null;

      if (callerRole === 'superadmin') {
        // Superadmin can create any creatable role for a valid hotel
      } else if (callerRole === 'admin') {
        if (callerHotelId === null || callerHotelId !== parsedHotelId) {
          res.status(403).json({
            ok: false,
            error: 'Hotel Admins can only create staff accounts for their own hotel.',
          });
          return;
        }
        if (!ADMIN_CREATABLE_ROLES.has(requestedRole)) {
          res.status(403).json({
            ok: false,
            error:
              'Hotel Admins can only create Supervisor, Worker, or Reception accounts.',
          });
          return;
        }
      } else if (callerRole === 'supervisor') {
        if (callerHotelId === null || callerHotelId !== parsedHotelId) {
          res.status(403).json({
            ok: false,
            error: 'Supervisors can only create workers for their own hotel.',
          });
          return;
        }
        if (requestedRole !== 'worker') {
          res.status(403).json({
            ok: false,
            error: 'Supervisors can only create Worker accounts.',
          });
          return;
        }
        const callerDepts = new Set(toPositiveIntArray(callerProfile.assigned_departments));
        if (
          requestedDepts.length === 0 ||
          requestedDepts.some((deptId) => !callerDepts.has(deptId))
        ) {
          res.status(403).json({
            ok: false,
            error:
              'Supervisors can only assign workers to their own assigned departments.',
          });
          return;
        }
      } else {
        res.status(403).json({
          ok: false,
          error: 'Forbidden: insufficient role permissions.',
        });
        return;
      }

      const sanitizedDepartments =
        requestedRole === 'reception' || requestedRole === 'admin'
          ? []
          : requestedDepts;

      if (
        (requestedRole === 'supervisor' || requestedRole === 'worker') &&
        sanitizedDepartments.length === 0
      ) {
        res.status(400).json({
          ok: false,
          error:
            'At least one assigned department is required for Supervisors and Workers.',
        });
        return;
      }

      if (sanitizedDepartments.length > 0) {
        const { data: deptRows, error: deptErr } = await adminClient
          .from('departments')
          .select('id, name, is_active, is_system_default')
          .eq('hotel_id', parsedHotelId)
          .in('id', sanitizedDepartments);

        if (deptErr) {
          res.status(500).json({
            ok: false,
            error: 'Failed to validate assigned departments.',
          });
          return;
        }
        if (!deptRows || deptRows.length !== sanitizedDepartments.length) {
          res.status(400).json({
            ok: false,
            error: 'One or more selected departments do not belong to this hotel.',
          });
          return;
        }
        if (callerRole === 'supervisor' && deptRows.some((d) => d.is_active === false)) {
          res.status(400).json({
            ok: false,
            error: 'Selected departments must be active.',
          });
          return;
        }
        if (
          requestedRole === 'supervisor' &&
          deptRows.some((d) => d.is_system_default || isExemptReceptionName(String(d.name ?? '')))
        ) {
          res.status(400).json({
            ok: false,
            error:
              'Recepcija is a system view-only department and cannot be assigned to a Supervisor.',
          });
          return;
        }
      }

      // Inspect actual phone column(s) on public.users
      const [phoneNumberProbe, phoneProbe] = await Promise.all([
        adminClient.from('users').select('phone_number').limit(0),
        adminClient.from('users').select('phone').limit(0),
      ]);
      const hasPhoneNumberCol = !phoneNumberProbe.error;
      const hasPhoneCol = !phoneProbe.error;

      // Check duplicate email
      const { data: existingEmailRows } = await adminClient
        .from('users')
        .select('id')
        .ilike('email', cleanEmail)
        .limit(1);

      if (existingEmailRows && existingEmailRows.length > 0) {
        res.status(409).json({
          ok: false,
          error: `A staff account with email ${cleanEmail} already exists.`,
        });
        return;
      }

      // Check duplicate phone number
      if (cleanPhone) {
        const phoneCandidates = [cleanPhone, cleanPhone.replace(/^\+/, '')];
        if (hasPhoneNumberCol) {
          const { data: existingByPhoneNumber } = await adminClient
            .from('users')
            .select('id')
            .in('phone_number', phoneCandidates)
            .limit(1);
          if (existingByPhoneNumber && existingByPhoneNumber.length > 0) {
            res.status(409).json({
              ok: false,
              error: `A staff account with phone number ${cleanPhone} already exists.`,
            });
            return;
          }
        }
        if (hasPhoneCol) {
          const { data: existingByPhone } = await adminClient
            .from('users')
            .select('id')
            .in('phone', phoneCandidates)
            .limit(1);
          if (existingByPhone && existingByPhone.length > 0) {
            res.status(409).json({
              ok: false,
              error: `A staff account with phone number ${cleanPhone} already exists.`,
            });
            return;
          }
        }
      }

      const authCreatePayload: {
        email: string;
        password: string;
        email_confirm: boolean;
        phone?: string;
        user_metadata: Record<string, unknown>;
      } = {
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: cleanName,
          name: cleanName,
          role: requestedRole,
          hotel_id: parsedHotelId,
          assigned_departments: sanitizedDepartments,
          must_change_password: mustChangePassword,
          ...(cleanPhone ? { phone_number: cleanPhone, phone: cleanPhone } : {}),
        },
      };
      if (cleanPhone) {
        authCreatePayload.phone = cleanPhone;
      }

      const { data: authData, error: authCreateError } =
        await adminClient.auth.admin.createUser(authCreatePayload);

      if (authCreateError || !authData?.user) {
        const rawMsg =
          authCreateError?.message ??
          'Failed to provision authentication account for this user.';
        const isConflict =
          /already been registered|already exists|phone_exists|email_exists|duplicate/i.test(
            rawMsg
          );
        res.status(isConflict ? 409 : 400).json({
          ok: false,
          error:
            isConflict && /phone/i.test(rawMsg)
              ? `A user with phone number ${cleanPhone ?? ''} already exists in authentication.`
              : isConflict
              ? `${cleanEmail} already exists in Supabase Authentication (auth.users).`
              : rawMsg,
        });
        return;
      }

      const createdAuthUserId = authData.user.id;
      const profileFields: Record<string, unknown> = {
        full_name: cleanName,
        email: cleanEmail,
        role: requestedRole,
        hotel_id: parsedHotelId,
        assigned_departments: sanitizedDepartments,
        must_change_password: mustChangePassword,
        account_status: 'active',
      };
      if (hasPhoneNumberCol) {
        profileFields.phone_number = cleanPhone;
      }
      if (hasPhoneCol) {
        profileFields.phone = cleanPhone;
      }

      let { data: dbUser, error: dbError } = await adminClient
        .from('users')
        .insert({
          id: createdAuthUserId,
          ...profileFields,
        })
        .select('*')
        .single();

      // If an auth.users trigger already inserted the skeleton row for this UUID, update it
      if (dbError && (dbError.code === '23505' || /duplicate key/i.test(dbError.message))) {
        const { data: existingById } = await adminClient
          .from('users')
          .select('id')
          .eq('id', createdAuthUserId)
          .maybeSingle();

        if (existingById) {
          const updateRes = await adminClient
            .from('users')
            .update(profileFields)
            .eq('id', createdAuthUserId)
            .select('*')
            .single();
          dbUser = updateRes.data;
          dbError = updateRes.error;
        }
      }

      if (dbError || !dbUser) {
        await adminClient.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
        const errMsg = dbError?.message ?? 'Failed to create staff user record.';
        const isUniqueConflict =
          dbError?.code === '23505' || /duplicate key/i.test(errMsg);
        res.status(isUniqueConflict ? 409 : 500).json({
          ok: false,
          error:
            isUniqueConflict && /phone/i.test(errMsg)
              ? `A staff account with phone number ${cleanPhone ?? ''} already exists.`
              : errMsg,
        });
        return;
      }

      res.status(201).json({ ok: true, user: dbUser });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error creating staff user.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
