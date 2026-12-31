import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

const ADMIN_EDITABLE_ROLES = new Set(["supervisor", "worker", "reception"]);
const SUPERADMIN_EDITABLE_ROLES = new Set([
  "admin",
  "supervisor",
  "worker",
  "reception",
]);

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

function toNumericIdArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => Number(item))
    .filter((n) => Number.isFinite(n));
}

function normalizeOptionalPhone(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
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
      data: { user: authCaller },
      error: authErr,
    } = await authClient.auth.getUser(jwt);

    if (authErr || !authCaller) {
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
    const targetUserId =
      typeof payload.targetUserId === "string"
        ? payload.targetUserId.trim()
        : "";
    const cleanName =
      typeof payload.full_name === "string" ? payload.full_name.trim() : "";
    const cleanEmail =
      typeof payload.email === "string"
        ? payload.email.trim().toLowerCase()
        : "";

    if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
      return jsonResponse(
        { ok: false, error: "A valid targetUserId UUID is required." },
        400,
      );
    }
    if (!cleanName) {
      return jsonResponse(
        { ok: false, error: "Full name is required." },
        400,
      );
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      return jsonResponse(
        { ok: false, error: "A valid email address is required." },
        400,
      );
    }

    const phoneResult = normalizeOptionalPhone(payload.phone_number);
    if (!phoneResult.ok) {
      return jsonResponse({ ok: false, error: phoneResult.error }, 400);
    }
    const cleanPhone = phoneResult.value;

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Resolve caller and target profiles from public.users (never trust frontend roles)
    const { data: callerProfile, error: callerError } = await supabaseAdmin
      .from("users")
      .select("id, role, hotel_id, assigned_departments, account_status")
      .eq("id", authCaller.id)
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

    const { data: targetProfile, error: targetError } = await supabaseAdmin
      .from("users")
      .select(
        "id, full_name, email, phone_number, role, hotel_id, assigned_departments, account_status",
      )
      .eq("id", targetUserId)
      .maybeSingle();

    if (targetError) {
      return jsonResponse(
        { ok: false, error: "Failed to load target user profile." },
        500,
      );
    }

    if (!targetProfile) {
      return jsonResponse(
        { ok: false, error: "Target user not found." },
        404,
      );
    }

    if (targetProfile.account_status === "deleted") {
      return jsonResponse(
        { ok: false, error: "Deleted user accounts cannot be edited." },
        400,
      );
    }

    // Enforce existing user-editing permissions
    const callerRole = String(callerProfile.role ?? "").toLowerCase();
    const targetRole = String(targetProfile.role ?? "").toLowerCase();
    let isAuthorized = false;

    if (callerRole === "superadmin") {
      isAuthorized =
        SUPERADMIN_EDITABLE_ROLES.has(targetRole) ||
        callerProfile.id === targetUserId;
    } else if (callerRole === "admin") {
      const sameHotel =
        callerProfile.hotel_id !== null &&
        callerProfile.hotel_id !== undefined &&
        targetProfile.hotel_id !== null &&
        targetProfile.hotel_id !== undefined &&
        Number(callerProfile.hotel_id) === Number(targetProfile.hotel_id);
      isAuthorized = sameHotel && ADMIN_EDITABLE_ROLES.has(targetRole);
    } else if (callerRole === "supervisor") {
      const sameHotel =
        callerProfile.hotel_id !== null &&
        callerProfile.hotel_id !== undefined &&
        targetProfile.hotel_id !== null &&
        targetProfile.hotel_id !== undefined &&
        Number(callerProfile.hotel_id) === Number(targetProfile.hotel_id);
      const callerDepts = toNumericIdArray(callerProfile.assigned_departments);
      const targetDepts = toNumericIdArray(targetProfile.assigned_departments);
      const sharesDepartment = callerDepts.some((deptId) =>
        targetDepts.includes(deptId),
      );
      isAuthorized = sameHotel && targetRole === "worker" && sharesDepartment;
    }

    if (!isAuthorized) {
      return jsonResponse(
        { ok: false, error: "Forbidden: insufficient role permissions." },
        403,
      );
    }

    // Check duplicate email in public.users
    const { data: duplicateEmailRows, error: dupEmailErr } = await supabaseAdmin
      .from("users")
      .select("id")
      .ilike("email", cleanEmail)
      .neq("id", targetUserId)
      .limit(1);

    if (dupEmailErr) {
      return jsonResponse(
        { ok: false, error: "Failed to validate email uniqueness." },
        500,
      );
    }
    if (duplicateEmailRows && duplicateEmailRows.length > 0) {
      return jsonResponse(
        {
          ok: false,
          error: `A staff account with email ${cleanEmail} already exists.`,
        },
        409,
      );
    }

    // Check duplicate phone_number in public.users when provided
    if (cleanPhone) {
      const phoneCandidates = [cleanPhone, cleanPhone.replace(/^\+/, "")];
      const { data: duplicatePhoneRows, error: dupPhoneErr } = await supabaseAdmin
        .from("users")
        .select("id")
        .in("phone_number", phoneCandidates)
        .neq("id", targetUserId)
        .limit(1);

      if (dupPhoneErr) {
        return jsonResponse(
          { ok: false, error: "Failed to validate phone number uniqueness." },
          500,
        );
      }
      if (duplicatePhoneRows && duplicatePhoneRows.length > 0) {
        return jsonResponse(
          {
            ok: false,
            error: `A staff account with phone number ${cleanPhone} already exists.`,
          },
          409,
        );
      }
    }

    // Load existing Auth account to preserve existing raw_user_meta_data
    const { data: existingAuthRes, error: getAuthErr } =
      await supabaseAdmin.auth.admin.getUserById(targetUserId);

    if (getAuthErr || !existingAuthRes?.user) {
      return jsonResponse(
        {
          ok: false,
          error:
            getAuthErr?.message ??
            "Matching Supabase Auth user account could not be found.",
        },
        404,
      );
    }

    const existingAuthUser = existingAuthRes.user;
    const existingMetadata =
      existingAuthUser.user_metadata &&
      typeof existingAuthUser.user_metadata === "object" &&
      !Array.isArray(existingAuthUser.user_metadata)
        ? { ...existingAuthUser.user_metadata }
        : {};

    const updatedMetadata: Record<string, unknown> = {
      ...existingMetadata,
      full_name: cleanName,
      name: cleanName,
      ...(Object.prototype.hasOwnProperty.call(existingMetadata, "display_name")
        ? { display_name: cleanName }
        : {}),
    };

    const existingAuthEmail = (existingAuthUser.email ?? "").trim().toLowerCase();
    const existingAuthPhone = (existingAuthUser.phone ?? "").trim();

    const authUpdatePayload: {
      email?: string;
      email_confirm?: boolean;
      phone?: string;
      user_metadata: Record<string, unknown>;
    } = {
      user_metadata: updatedMetadata,
    };

    if (cleanEmail !== existingAuthEmail) {
      authUpdatePayload.email = cleanEmail;
      authUpdatePayload.email_confirm = true;
    }

    // Update phone without enabling phone_confirm or sending SMS
    if (cleanPhone !== null) {
      authUpdatePayload.phone = cleanPhone;
    } else if (existingAuthPhone) {
      authUpdatePayload.phone = "";
    }

    let { error: authUpdateError } =
      await supabaseAdmin.auth.admin.updateUserById(
        targetUserId,
        authUpdatePayload,
      );

    // If GoTrue rejects empty string when clearing phone, retry metadata/email update without phone field
    if (
      authUpdateError &&
      cleanPhone === null &&
      existingAuthPhone &&
      /phone/i.test(authUpdateError.message)
    ) {
      const { phone: _ignoredPhone, ...retryPayload } = authUpdatePayload;
      const retryAuth = await supabaseAdmin.auth.admin.updateUserById(
        targetUserId,
        retryPayload,
      );
      authUpdateError = retryAuth.error;
    }

    if (authUpdateError) {
      const rawMsg = authUpdateError.message || "Failed to update Auth user.";
      const isConflict =
        /already been registered|already exists|phone_exists|email_exists|duplicate/i.test(
          rawMsg,
        );
      return jsonResponse(
        {
          ok: false,
          error:
            isConflict && /phone/i.test(rawMsg)
              ? `A user with phone number ${cleanPhone ?? ""} already exists in authentication.`
              : isConflict
              ? `${cleanEmail} already exists in Supabase Authentication (auth.users).`
              : `Auth update failed: ${rawMsg}`,
        },
        isConflict ? 409 : 400,
      );
    }

    // Update public.users strictly for full_name, email, phone_number on the same target user ID
    const { data: updatedDbUser, error: dbUpdateError } = await supabaseAdmin
      .from("users")
      .update({
        full_name: cleanName,
        email: cleanEmail,
        phone_number: cleanPhone,
      })
      .eq("id", targetUserId)
      .select("*")
      .single();

    if (dbUpdateError || !updatedDbUser) {
      // Roll back Auth changes so auth.users and public.users remain consistent
      const rollbackPayload: {
        email?: string;
        email_confirm?: boolean;
        phone?: string;
        user_metadata: Record<string, unknown>;
      } = {
        user_metadata: existingMetadata,
      };
      if (existingAuthEmail && existingAuthEmail !== cleanEmail) {
        rollbackPayload.email = existingAuthEmail;
        if (existingAuthUser.email_confirmed_at) {
          rollbackPayload.email_confirm = true;
        }
      }
      if (existingAuthPhone) {
        rollbackPayload.phone = existingAuthPhone.startsWith("+")
          ? existingAuthPhone
          : `+${existingAuthPhone}`;
      }
      await supabaseAdmin.auth.admin
        .updateUserById(targetUserId, rollbackPayload)
        .catch(() => {});

      const errMsg = dbUpdateError?.message ?? "Failed to update user profile.";
      const isUniqueConflict =
        dbUpdateError?.code === "23505" || /duplicate key/i.test(errMsg);
      return jsonResponse(
        {
          ok: false,
          error:
            isUniqueConflict && /phone/i.test(errMsg)
              ? `A staff account with phone number ${cleanPhone ?? ""} already exists.`
              : `Database update failed: ${errMsg}`,
        },
        isUniqueConflict ? 409 : 500,
      );
    }

    return jsonResponse({ ok: true, user: updatedDbUser }, 200);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected error updating user.";
    return jsonResponse({ ok: false, error: message }, 500);
  }
});
