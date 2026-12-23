-- ============================================================
-- Migration 069: Phase 6 — Lead Capture Widgets & QR Builder,
-- CTWA Ads Referral Tracking, and In-App Digest Reports
-- ============================================================

-- 1) Website WhatsApp Chat Widgets & Trackable QR / Short Links
CREATE TABLE IF NOT EXISTS whatsapp_widgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  prefilled_message TEXT DEFAULT 'Hi! I would like to know more.',
  greeting_text TEXT DEFAULT 'Chat with us on WhatsApp',
  button_text TEXT DEFAULT 'Chat on WhatsApp',
  primary_color TEXT NOT NULL DEFAULT '#25D366',
  position TEXT NOT NULL DEFAULT 'bottom-right' CHECK (position IN ('bottom-right', 'bottom-left')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  click_count INT NOT NULL DEFAULT 0,
  last_clicked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_widgets_account
  ON whatsapp_widgets(account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_widgets_slug_active
  ON whatsapp_widgets(slug)
  WHERE is_active = true;

ALTER TABLE whatsapp_widgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_widgets_select ON whatsapp_widgets;
DROP POLICY IF EXISTS whatsapp_widgets_insert ON whatsapp_widgets;
DROP POLICY IF EXISTS whatsapp_widgets_update ON whatsapp_widgets;
DROP POLICY IF EXISTS whatsapp_widgets_delete ON whatsapp_widgets;

CREATE POLICY whatsapp_widgets_select ON whatsapp_widgets FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY whatsapp_widgets_insert ON whatsapp_widgets FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY whatsapp_widgets_update ON whatsapp_widgets FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY whatsapp_widgets_delete ON whatsapp_widgets FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- Atomic click counter RPC for public `/w/[slug]` redirect
CREATE OR REPLACE FUNCTION public.increment_widget_click(p_widget_id UUID)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE whatsapp_widgets
  SET click_count = COALESCE(click_count, 0) + 1,
      last_clicked_at = NOW(),
      updated_at = NOW()
  WHERE id = p_widget_id;
$$;

ALTER FUNCTION public.increment_widget_click(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.increment_widget_click(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_widget_click(UUID) TO service_role;

-- 2) CTWA Ads Referral tracking columns on conversations & contacts
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS lead_source TEXT,
  ADD COLUMN IF NOT EXISTS ctwa_clid TEXT,
  ADD COLUMN IF NOT EXISTS ad_source_id TEXT,
  ADD COLUMN IF NOT EXISTS ad_headline TEXT,
  ADD COLUMN IF NOT EXISTS ad_body TEXT,
  ADD COLUMN IF NOT EXISTS ad_source_url TEXT,
  ADD COLUMN IF NOT EXISTS ad_referred_at TIMESTAMPTZ;

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS lead_source TEXT,
  ADD COLUMN IF NOT EXISTS ctwa_clid TEXT,
  ADD COLUMN IF NOT EXISTS ad_source_id TEXT,
  ADD COLUMN IF NOT EXISTS ad_headline TEXT,
  ADD COLUMN IF NOT EXISTS ad_body TEXT,
  ADD COLUMN IF NOT EXISTS ad_source_url TEXT,
  ADD COLUMN IF NOT EXISTS ad_referred_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversations_ctwa
  ON conversations(account_id, lead_source, ad_source_id)
  WHERE ad_source_id IS NOT NULL OR lead_source = 'ctwa_ad';

CREATE INDEX IF NOT EXISTS idx_contacts_ctwa
  ON contacts(account_id, lead_source, ad_source_id)
  WHERE ad_source_id IS NOT NULL OR lead_source = 'ctwa_ad';

-- 3) In-App Digest Reports (daily / weekly automated summaries)
CREATE TABLE IF NOT EXISTS digest_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL CHECK (period_type IN ('daily', 'weekly')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_digest_reports_account_period
  ON digest_reports(account_id, period_type, period_start);

CREATE INDEX IF NOT EXISTS idx_digest_reports_account_created
  ON digest_reports(account_id, created_at DESC);

ALTER TABLE digest_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS digest_reports_select ON digest_reports;
DROP POLICY IF EXISTS digest_reports_insert ON digest_reports;
DROP POLICY IF EXISTS digest_reports_update ON digest_reports;
DROP POLICY IF EXISTS digest_reports_delete ON digest_reports;

CREATE POLICY digest_reports_select ON digest_reports FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY digest_reports_insert ON digest_reports FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY digest_reports_update ON digest_reports FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY digest_reports_delete ON digest_reports FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- Widen notifications.type check constraint to allow digest_ready
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notifications_type_check'
      AND conrelid = 'notifications'::regclass
  ) THEN
    ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
  END IF;
  ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('conversation_assigned', 'mention', 'sla_breach', 'task_due', 'deal_created', 'digest_ready'));
END $$;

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
