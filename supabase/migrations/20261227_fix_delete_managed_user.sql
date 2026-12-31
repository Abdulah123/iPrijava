-- Fix 42P01 ("relation \"users\" does not exist") in public.delete_managed_user
-- by schema-qualifying all references to public.users, auth.users, and auth.uid()
-- and setting search_path = public, auth, pg_temp so any downstream triggers also resolve cleanly.

CREATE OR REPLACE FUNCTION public.delete_managed_user(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_caller_id uuid;
  v_caller RECORD;
  v_target RECORD;
  v_is_authorized boolean := false;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Authentication required'
    );
  END IF;

  IF target_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'target_user_id is required'
    );
  END IF;

  IF v_caller_id = target_user_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'You cannot delete your own account'
    );
  END IF;

  SELECT id, role, hotel_id, assigned_departments, account_status
  INTO v_caller
  FROM public.users
  WHERE id = v_caller_id;

  IF NOT FOUND OR COALESCE(v_caller.account_status, '') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Caller account is inactive or does not exist'
    );
  END IF;

  SELECT id, role, hotel_id, assigned_departments
  INTO v_target
  FROM public.users
  WHERE id = target_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'User account not found'
    );
  END IF;

  IF lower(COALESCE(v_target.role, '')) = 'superadmin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Superadmin accounts cannot be deleted'
    );
  END IF;

  IF lower(COALESCE(v_caller.role, '')) = 'superadmin' THEN
    v_is_authorized := lower(COALESCE(v_target.role, '')) IN ('admin', 'supervisor', 'worker', 'reception');
  ELSIF lower(COALESCE(v_caller.role, '')) = 'admin' THEN
    v_is_authorized :=
      v_caller.hotel_id IS NOT NULL
      AND v_target.hotel_id = v_caller.hotel_id
      AND lower(COALESCE(v_target.role, '')) IN ('supervisor', 'worker', 'reception');
  ELSIF lower(COALESCE(v_caller.role, '')) = 'supervisor' THEN
    v_is_authorized :=
      v_caller.hotel_id IS NOT NULL
      AND v_target.hotel_id = v_caller.hotel_id
      AND lower(COALESCE(v_target.role, '')) = 'worker'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(to_jsonb(v_caller.assigned_departments), '[]'::jsonb)) AS c(dept_id)
        JOIN jsonb_array_elements_text(COALESCE(to_jsonb(v_target.assigned_departments), '[]'::jsonb)) AS t(dept_id)
          ON c.dept_id = t.dept_id
      );
  END IF;

  IF NOT v_is_authorized THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient permissions to delete this user'
    );
  END IF;

  DELETE FROM public.users WHERE id = target_user_id;
  DELETE FROM auth.users WHERE id = target_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_user_id', target_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_managed_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_managed_user(uuid) TO authenticated;
