-- Migration 062: Platform Super Admin Role & Granular Security Lock
-- Purpose: Restricts /admin access strictly to authorized platform super admins.
-- Regular customer accounts (even workspace owners) have is_super_admin = false.

-- 1. Add is_super_admin column to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT false;

-- Index for instant lookup during route authentication
CREATE INDEX IF NOT EXISTS idx_profiles_is_super_admin 
  ON public.profiles(user_id) 
  WHERE is_super_admin = true;

-- 2. Clear out any regular workspace owners mistakenly bootstrapped into platform_super_admins
TRUNCATE TABLE public.platform_super_admins;

-- 3. Designate official platform super admins
-- Set is_super_admin = true for Digivigee platform admins
UPDATE public.profiles
SET is_super_admin = true
WHERE email ILIKE 'admin@digivigee.com'
   OR email ILIKE '%@digivigee.com';

-- Sync designated super admins into platform_super_admins
INSERT INTO public.platform_super_admins (user_id)
SELECT user_id FROM public.profiles
WHERE is_super_admin = true
ON CONFLICT (user_id) DO NOTHING;

-- 4. Redefine is_super_admin function to check profiles.is_super_admin
CREATE OR REPLACE FUNCTION public.is_super_admin(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_super_admin FROM public.profiles WHERE user_id = p_user_id),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin(UUID) TO anon, authenticated, service_role;

-- 5. Anti-Privilege Escalation Trigger
-- Ensures normal users cannot escalate themselves to super admin via supabase client update
CREATE OR REPLACE FUNCTION public.prevent_super_admin_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- If is_super_admin field is being modified
  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    -- Only allow if caller is already a super admin OR if it is service_role
    IF auth.role() <> 'service_role' AND NOT public.is_super_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Access denied: Cannot alter super admin status' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_super_admin_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_super_admin_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_super_admin_self_escalation();

-- 6. Helper function to grant/revoke super admin by email (callable only by super admin or service role)
CREATE OR REPLACE FUNCTION public.set_user_super_admin(p_email TEXT, p_status BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Access denied: Super Admin privilege required' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_user_id
  FROM public.profiles
  WHERE LOWER(email) = LOWER(p_email);

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User with email not found');
  END IF;

  UPDATE public.profiles
  SET is_super_admin = p_status
  WHERE user_id = v_user_id;

  IF p_status THEN
    INSERT INTO public.platform_super_admins (user_id)
    VALUES (v_user_id)
    ON CONFLICT (user_id) DO NOTHING;
  ELSE
    DELETE FROM public.platform_super_admins
    WHERE user_id = v_user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 
    'email', p_email, 
    'is_super_admin', p_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_super_admin(TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_user_super_admin(TEXT, BOOLEAN) TO authenticated, service_role;
