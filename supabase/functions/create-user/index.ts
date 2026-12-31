import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CREATABLE_ROLES = new Set(["admin", "supervisor", "worker", "reception"]);
const ADMIN_CREATABLE_ROLES = new Set(["supervisor", "worker", "reception"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

function jsonResponse(
  payload: Record<string, unknown>,
  status = 200,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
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

function normalizeOptionalPhone(raw: unknown): {
  ok: true;
  value: string | null;
} | {
  ok: false;
  error: string;
} {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Invalid phone number value." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const compact = trimmed.replace(/[\s\-().]+/g, "");
  if (!E164_PHONE_REGEX.test(compact)) {
    return {
      ok: false,
      error:
        "Phone number must be in international format starting with + and country code (e.g. +387 61 000 000).",
    };
  }
  return { ok: true, value: compact };
}

function isExemptReceptionName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === "recepcija" || normalized === "reception";
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      status: 200,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      return jsonResponse(
        {
          ok: false,
          error: "Missing required Supabase server environment variables",
        },
        500,
      );
    }

    const authHeader =
      req.headers.get("Authorization") ?? req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return jsonResponse(
        { ok: false, error: "Missing or invalid Authorization header" },
        401,
      );
    }

    const jwt = authHeader.slice("Bearer ".length).trim();
    if (!jwt) {
      return jsonResponse({ ok: false, error: "Missing bearer token" }, 401);
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: `Bearer ${jwt}` },
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user: authUser },
      error: authErr,
    } = await authClient.auth.getUser(jwt);

    if (authErr || !authUser) {
      return jsonResponse(
        { ok: false, error: "Invalid or expired token" },
        401,
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { ok: false, error: "Invalid JSON request body" },
        400,
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse(
        { ok: false, error: "Invalid request payload" },
        400,
      );
    }

    const payload = body as Record<string, unknown>;
    const cleanEmail =
      typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    const cleanName =
      typeof payload.full_name === "string" ? payload.full_name.trim() : "";
    const password = typeof payload.password === "string" ? payload.password : "";
    const requestedRole =
      typeof payload.role === "string" ? payload.role.trim().toLowerCase() : "";
    const parsedHotelId = Number(payload.hotel_id);
    const hasHotelId = Number.isInteger(parsedHotelId) && parsedHotelId > 0;
    const requestedDepts = toPositiveIntArray(payload.assigned_departments);
    const mustChangePassword = payload.must_change_password !== false;

    const phoneResult = normalizeOptionalPhone(
      payload.phone_number !== undefined ? payload.phone_number : payload.phone,
    );
    if (!phoneResult.ok) {
      return jsonResponse({ ok: false, error: phoneResult.error }, 400);
    }
    const cleanPhone = phoneResult.value;

    if (!cleanName) {
      return jsonResponse({ ok: false, error: "Full name is required." }, 400);
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      return jsonResponse(
        { ok: false, error: "A valid email address is required." },
        400,
      );
    }
    if (!password || password.length < 6) {
      return jsonResponse(
        { ok: false, error: "Password must be at least 6 characters." },
        400,
      );
    }
    if (!CREATABLE_ROLES.has(requestedRole)) {
      return jsonResponse(
        { ok: false, error: "Invalid target user role." },
        400,
      );
    }
    if (!hasHotelId) {
      return jsonResponse(
        { ok: false, error: "A valid hotel_id is required." },
        400,
      );
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Resolve caller role & scope from public.users
    const { data: callerProfile, error: callerError } = await adminClient
      .from("users")
      .select("id, role, hotel_id, assigned_departments, account_status")
      .eq("id", authUser.id)
      .maybeSingle();

    if (callerError) {
      return jsonResponse(
        { ok: false, error: "Failed to verify caller permissions." },
        500,
      );
    }
    if (!callerProfile || callerProfile.account_status !== "active") {
      return jsonResponse(
        { ok: false, error: "Forbidden: caller account is inactive or missing." },
        403,
      );
    }

    const callerRole = String(callerProfile.role ?? "").toLowerCase();
    const callerHotelId =
      callerProfile.hotel_id !== null && callerProfile.hotel_id !== undefined
        ? Number(callerProfile.hotel_id)
        : null;

    if (callerRole === "superadmin") {
      // Allowed for any creatable role and valid hotel
    } else if (callerRole === "admin") {
      if (callerHotelId === null || callerHotelId !== parsedHotelId) {
        return jsonResponse(
          {
            ok: false,
            error: "Hotel Admins can only create staff accounts for their own hotel.",
          },
          403,
        );
      }
      if (!ADMIN_CREATABLE_ROLES.has(requestedRole)) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Hotel Admins can only create Supervisor, Worker, or Reception accounts.",
          },
          403,
        );
      }
    } else if (callerRole === "supervisor") {
      if (callerHotelId === null || callerHotelId !== parsedHotelId) {
        return jsonResponse(
          {
            ok: false,
            error: "Supervisors can only create workers for their own hotel.",
          },
          403,
        );
      }
      if (requestedRole !== "worker") {
        return jsonResponse(
          {
            ok: false,
            error: "Supervisors can only create Worker accounts.",
          },
          403,
        );
      }
      const callerDepts = new Set(toPositiveIntArray(callerProfile.assigned_departments));
      if (
        requestedDepts.length === 0 ||
        requestedDepts.some((deptId) => !callerDepts.has(deptId))
      ) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Supervisors can only assign workers to their own assigned departments.",
          },
          403,
        );
      }
    } else {
      return jsonResponse(
        { ok: false, error: "Forbidden: insufficient role permissions." },
        403,
      );
    }

    const sanitizedDepartments =
      requestedRole === "reception" || requestedRole === "admin"
        ? []
        : requestedDepts;

    if (
      (requestedRole === "supervisor" || requestedRole === "worker") &&
      sanitizedDepartments.length === 0
    ) {
      return jsonResponse(
        {
          ok: false,
          error:
            "At least one assigned department is required for Supervisors and Workers.",
        },
        400,
      );
    }

    if (sanitizedDepartments.length > 0) {
      const { data: deptRows, error: deptErr } = await adminClient
        .from("departments")
        .select("id, name, is_active, is_system_default")
        .eq("hotel_id", parsedHotelId)
        .in("id", sanitizedDepartments);

      if (deptErr) {
        return jsonResponse(
          { ok: false, error: "Failed to validate assigned departments." },
          500,
        );
      }

      if (!deptRows || deptRows.length !== sanitizedDepartments.length) {
        return jsonResponse(
          { ok: false, error: "One or more selected departments do not belong to this hotel." },
          400,
        );
      }

      if (callerRole === "supervisor" && deptRows.some((d) => d.is_active === false)) {
        return jsonResponse(
          { ok: false, error: "Selected departments must be active." },
          400,
        );
      }

      if (
        requestedRole === "supervisor" &&
        deptRows.some((d) => d.is_system_default || isExemptReceptionName(String(d.name ?? "")))
      ) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Recepcija is a system view-only department and cannot be assigned to a Supervisor.",
          },
          400,
        );
      }
    }

    // Detect actual phone column(s) on public.users (supports phone_number, phone, or both)
    const [phoneNumberProbe, phoneProbe] = await Promise.all([
      adminClient.from("users").select("phone_number").limit(0),
      adminClient.from("users").select("phone").limit(0),
    ]);
    const hasPhoneNumberCol = !phoneNumberProbe.error;
    const hasPhoneCol = !phoneProbe.error;

    // Duplicate email check
    const { data: existingEmailRows } = await adminClient
      .from("users")
      .select("id")
      .ilike("email", cleanEmail)
      .limit(1);

    if (existingEmailRows && existingEmailRows.length > 0) {
      return jsonResponse(
        {
          ok: false,
          error: `A staff account with email ${cleanEmail} already exists.`,
        },
        409,
      );
    }

    // Duplicate phone number check (when phone is provided)
    if (cleanPhone) {
      const phoneCandidates = [cleanPhone, cleanPhone.replace(/^\+/, "")];
      if (hasPhoneNumberCol) {
        const { data: existingByPhoneNumber } = await adminClient
          .from("users")
          .select("id")
          .in("phone_number", phoneCandidates)
          .limit(1);
        if (existingByPhoneNumber && existingByPhoneNumber.length > 0) {
          return jsonResponse(
            {
              ok: false,
              error: `A staff account with phone number ${cleanPhone} already exists.`,
            },
            409,
          );
        }
      }
      if (hasPhoneCol) {
        const { data: existingByPhone } = await adminClient
          .from("users")
          .select("id")
          .in("phone", phoneCandidates)
          .limit(1);
        if (existingByPhone && existingByPhone.length > 0) {
          return jsonResponse(
            {
              ok: false,
              error: `A staff account with phone number ${cleanPhone} already exists.`,
            },
            409,
          );
        }
      }
    }

    // Create Auth user via Admin API (pass phone to auth.users.phone without auto-confirming phone)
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
        "Failed to provision authentication account for this user.";
      const isConflict =
        /already been registered|already exists|phone_exists|email_exists|duplicate/i.test(
          rawMsg,
        );
      return jsonResponse(
        {
          ok: false,
          error: isConflict && /phone/i.test(rawMsg)
            ? `A user with phone number ${cleanPhone ?? ""} already exists in authentication.`
            : isConflict
            ? `${cleanEmail} already exists in Supabase Authentication (auth.users).`
            : rawMsg,
        },
        isConflict ? 409 : 400,
      );
    }

    const createdAuthUserId = authData.user.id;
    const profileFields: Record<string, unknown> = {
      full_name: cleanName,
      email: cleanEmail,
      role: requestedRole,
      hotel_id: parsedHotelId,
      assigned_departments: sanitizedDepartments,
      must_change_password: mustChangePassword,
      account_status: "active",
    };
    if (hasPhoneNumberCol) {
      profileFields.phone_number = cleanPhone;
    }
    if (hasPhoneCol) {
      profileFields.phone = cleanPhone;
    }

    let { data: dbUser, error: dbError } = await adminClient
      .from("users")
      .insert({
        id: createdAuthUserId,
        ...profileFields,
      })
      .select("*")
      .single();

    // If an auth.users trigger already inserted the skeleton row for this UUID, update it
    if (dbError && (dbError.code === "23505" || /duplicate key/i.test(dbError.message))) {
      const { data: existingById } = await adminClient
        .from("users")
        .select("id")
        .eq("id", createdAuthUserId)
        .maybeSingle();

      if (existingById) {
        const updateRes = await adminClient
          .from("users")
          .update(profileFields)
          .eq("id", createdAuthUserId)
          .select("*")
          .single();
        dbUser = updateRes.data;
        dbError = updateRes.error;
      }
    }

    if (dbError || !dbUser) {
      // Roll back the Auth account if public.users persistence failed
      await adminClient.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
      const errMsg = dbError?.message ?? "Failed to create staff user record.";
      const isUniqueConflict = dbError?.code === "23505" || /duplicate key/i.test(errMsg);
      return jsonResponse(
        {
          ok: false,
          error: isUniqueConflict && /phone/i.test(errMsg)
            ? `A staff account with phone number ${cleanPhone ?? ""} already exists.`
            : errMsg,
        },
        isUniqueConflict ? 409 : 500,
      );
    }

    return jsonResponse({ ok: true, user: dbUser }, 201);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected error creating staff user.";
    return jsonResponse({ ok: false, error: message }, 500);
  }
});
