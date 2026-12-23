-- ============================================================
-- Migration 070: Phase 7 — White-Label Branding per Tenant,
-- Usage Quotas, and Subscription GST Invoices
-- ============================================================

-- 1) White-Label Branding per Tenant
CREATE TABLE IF NOT EXISTS account_branding (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  brand_name TEXT,
  logo_light_url TEXT,
  logo_dark_url TEXT,
  primary_color TEXT,
  custom_domain TEXT UNIQUE,
  support_email TEXT,
  hide_powered_by BOOLEAN NOT NULL DEFAULT false,
  -- Optional default GST billing profile for subscription invoices
  billing_legal_name TEXT,
  billing_gstin TEXT,
  billing_state TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE account_branding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_branding_select ON account_branding;
DROP POLICY IF EXISTS account_branding_insert ON account_branding;
DROP POLICY IF EXISTS account_branding_update ON account_branding;
DROP POLICY IF EXISTS account_branding_delete ON account_branding;

CREATE POLICY account_branding_select ON account_branding FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY account_branding_insert ON account_branding FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY account_branding_update ON account_branding FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY account_branding_delete ON account_branding FOR DELETE
  USING (is_account_member(account_id, 'owner'));

-- 2) Usage Quotas on subscription_plans (NULL = Unlimited)
DO $$
BEGIN
  IF to_regclass('public.subscription_plans') IS NOT NULL THEN
    ALTER TABLE subscription_plans
      ADD COLUMN IF NOT EXISTS max_whatsapp_numbers INT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_contacts INT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_monthly_broadcasts INT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_ai_credits_monthly INT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_team_members INT DEFAULT NULL;
  END IF;
END $$;

-- 3) Subscription GST Invoices
CREATE TABLE IF NOT EXISTS subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subscription_id UUID,
  invoice_number TEXT NOT NULL UNIQUE,
  plan_name TEXT NOT NULL,
  billing_cycle TEXT,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  customer_legal_name TEXT,
  customer_gstin TEXT,
  customer_state TEXT,
  seller_legal_name TEXT DEFAULT 'RAAS Api Technologies',
  seller_gstin TEXT,
  seller_state TEXT DEFAULT 'Gujarat',
  payment_reference TEXT,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'void')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_account
  ON subscription_invoices(account_id, issue_date DESC, created_at DESC);

ALTER TABLE subscription_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_invoices_select ON subscription_invoices;
DROP POLICY IF EXISTS subscription_invoices_insert ON subscription_invoices;
DROP POLICY IF EXISTS subscription_invoices_update ON subscription_invoices;
DROP POLICY IF EXISTS subscription_invoices_delete ON subscription_invoices;

CREATE POLICY subscription_invoices_select ON subscription_invoices FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY subscription_invoices_insert ON subscription_invoices FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY subscription_invoices_update ON subscription_invoices FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY subscription_invoices_delete ON subscription_invoices FOR DELETE
  USING (is_account_member(account_id, 'owner'));

-- 4) Guard all account-scoped tables in redeem_invitation
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM inbox_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM scheduled_messages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM catalog_products WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM order_items WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM invoices WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM follow_up_tasks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM drip_campaigns WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM drip_steps WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM drip_enrollments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM meta_whatsapp_flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM meta_flow_submissions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_widgets WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM digest_reports WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM account_branding WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM subscription_invoices WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;

ALTER FUNCTION public.redeem_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
