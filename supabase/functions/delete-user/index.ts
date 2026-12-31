import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ADMIN_DELETABLE_ROLES = new Set(["supervisor", "worker", "reception"]);
const SUPERADMIN_DELETABLE_ROLES = new Set([
  "admin",
  "supervisor",
  "worker",
  "reception",
]);

const response = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function resolveEnvKey(jsonEnvName: string, fallbackEnvName: string): string {
  const rawJson = Deno.env.get(jsonEnvName);
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (typeof parsed?.default === "string" && parsed.default.trim()) {
        return parsed.default.trim();
      }
    } catch {
      // Fall back to direct env var
    }
  }
  return Deno.env.get(fallbackEnvName)?.trim() ?? "";
}

function toNumericIdArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => Number(item))
    .filter((n) => Number.isFinite(n));
}

Deno.serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight before auth, validation, or DB access.
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ ok: false, success: false, error: "Method not allowed" }, 405);
  }

  try {
    const authHeader =
      req.headers.get("Authorization") ?? req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return response(
        { ok: false, success: false, error: "Authentication required" },
        401,
      );
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return response(
        { ok: false, success: false, error: "Authentication required" },
        401,
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
    const anonKey = resolveEnvKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
    const serviceKey = resolveEnvKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return response(
        {
          ok: false,
          success: false,
          error: "Missing required Supabase server environment variables",
        },
        500,
      );
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Verify caller's JWT independently inside the function.
    const { data: authData, error: authError } =
      await authClient.auth.getUser(token);

    if (authError || !authData.user) {
      return response(
        { ok: false, success: false, error: "Invalid or expired session" },
        401,
      );
    }

    const callerId = authData.user.id;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return response(
        { ok: false, success: false, error: "Invalid JSON request body" },
        400,
      );
    }

    const targetUserId =
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      typeof (body as Record<string, unknown>).targetUserId === "string"
        ? ((body as Record<string, unknown>).targetUserId as string).trim()
        : "";

    if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
      return response(
        {
          ok: false,
          success: false,
          error: "A valid targetUserId UUID is required",
        },
        400,
      );
    }

    if (targetUserId === callerId) {
      return response(
        {
          ok: false,
          success: false,
          error: "You cannot delete your own account",
        },
        403,
      );
    }

    // Never trust frontend roles; load caller and target directly from public.users.
    const { data: callerProfile, error: callerError } = await supabaseAdmin
      .from("users")
      .select("id, role, hotel_id, assigned_departments, account_status")
      .eq("id", callerId)
      .maybeSingle();

    if (callerError) {
      return response(
        { ok: false, success: false, error: "Failed to verify caller profile" },
        500,
      );
    }

    if (!callerProfile || callerProfile.account_status !== "active") {
      return response(
        {
          ok: false,
          success: false,
          error: "Caller account is inactive or missing",
        },
        403,
      );
    }

    const { data: targetProfile, error: targetError } = await supabaseAdmin
      .from("users")
      .select("*")
      .eq("id", targetUserId)
      .maybeSingle();

    if (targetError) {
      return response(
        { ok: false, success: false, error: "Failed to load target user" },
        500,
      );
    }

    if (!targetProfile) {
      return response(
        { ok: false, success: false, error: "Target user not found" },
        404,
      );
    }

    const callerRole = String(callerProfile.role ?? "").toLowerCase();
    const targetRole = String(targetProfile.role ?? "").toLowerCase();

    if (targetRole === "superadmin") {
      return response(
        {
          ok: false,
          success: false,
          error: "Superadmin accounts cannot be deleted",
        },
        403,
      );
    }

    let isAuthorized = false;

    if (callerRole === "superadmin") {
      isAuthorized = SUPERADMIN_DELETABLE_ROLES.has(targetRole);
    } else if (callerRole === "admin") {
      const sameHotel =
        callerProfile.hotel_id !== null &&
        callerProfile.hotel_id !== undefined &&
        targetProfile.hotel_id !== null &&
        targetProfile.hotel_id !== undefined &&
        Number(callerProfile.hotel_id) === Number(targetProfile.hotel_id);
      isAuthorized = sameHotel && ADMIN_DELETABLE_ROLES.has(targetRole);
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
        targetDepts.includes(deptId)
      );
      isAuthorized = sameHotel && targetRole === "worker" && sharesDepartment;
    }

    if (!isAuthorized) {
      return response(
        {
          ok: false,
          success: false,
          error: "Insufficient permissions to delete this user",
        },
        403,
      );
    }

    // Attempt Auth deletion first so ON DELETE CASCADE removes public.users if configured.
    const { error: authDeleteError } =
      await supabaseAdmin.auth.admin.deleteUser(targetUserId);

    if (!authDeleteError) {
      // Verify whether public.users cascaded; remove it if no cascade FK exists.
      const { data: remainingProfile, error: checkError } = await supabaseAdmin
        .from("users")
        .select("id")
        .eq("id", targetUserId)
        .maybeSingle();

      if (checkError) {
        return response(
          {
            ok: false,
            success: false,
            error: "Failed to verify profile cleanup after Auth deletion",
            details: checkError.message,
          },
          500,
        );
      }

      if (remainingProfile) {
        const { error: profileCleanupError } = await supabaseAdmin
          .from("users")
          .delete()
          .eq("id", targetUserId);

        if (profileCleanupError) {
          return response(
            {
              ok: false,
              success: false,
              error: "Auth account deleted, but profile cleanup failed",
              details: profileCleanupError.message,
            },
            500,
          );
        }
      }

      return response({
        ok: true,
        success: true,
        message: "User deleted successfully",
        deletedUserId: targetUserId,
      });
    }

    // If Auth deletion was blocked by a non-cascading FK constraint on public.users,
    // remove the public.users profile first, retry Auth deletion, and restore on failure.
    const errMsg = authDeleteError.message || "Auth deletion failed";
    const isConstraintOrDbBlock =
      /database error|foreign key|constraint|violates|referenc/i.test(errMsg);

    if (!isConstraintOrDbBlock) {
      return response(
        {
          ok: false,
          success: false,
          error: "Auth deletion failed",
          details: errMsg,
        },
        400,
      );
    }

    const { error: profileDeleteError } = await supabaseAdmin
      .from("users")
      .delete()
      .eq("id", targetUserId);

    if (profileDeleteError) {
      return response(
        {
          ok: false,
          success: false,
          error: "Profile deletion failed",
          details: profileDeleteError.message,
        },
        500,
      );
    }

    const { error: retryAuthDeleteError } =
      await supabaseAdmin.auth.admin.deleteUser(targetUserId);

    if (retryAuthDeleteError) {
      const { error: rollbackError } = await supabaseAdmin
        .from("users")
        .upsert(targetProfile, { onConflict: "id" });

      return response(
        {
          ok: false,
          success: false,
          error: "Auth deletion failed after profile removal",
          details: retryAuthDeleteError.message,
          rollbackSucceeded: !rollbackError,
          rollbackError: rollbackError?.message,
        },
        500,
      );
    }

    return response({
      ok: true,
      success: true,
      message: "User deleted successfully",
      deletedUserId: targetUserId,
    });
  } catch (error) {
    return response(
      {
        ok: false,
        success: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      500,
    );
  }
});
