-- ============================================================
-- 068_drip_ab_meta_flows.sql
--
-- Phase 5: Drip Campaigns, Broadcast Scheduling & A/B Testing,
--          and Native Meta WhatsApp Flows (builds on 064–067)
--
--   1. drip_campaigns, drip_steps, drip_enrollments
--   2. Broadcast scheduling & A/B testing columns
--   3. meta_whatsapp_flows, meta_flow_submissions
--   4. Guard all new account-scoped tables inside public.redeem_invitation()
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1) Drip Campaigns / Follow-up Sequences
CREATE TABLE IF NOT EXISTS drip_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused')),
  stop_on_reply BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drip_campaigns_account_status
  ON drip_campaigns(account_id, status, created_at DESC);

ALTER TABLE drip_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS drip_campaigns_select ON drip_campaigns;
DROP POLICY IF EXISTS drip_campaigns_insert ON drip_campaigns;
DROP POLICY IF EXISTS drip_campaigns_update ON drip_campaigns;
DROP POLICY IF EXISTS drip_campaigns_delete ON drip_campaigns;

CREATE POLICY drip_campaigns_select ON drip_campaigns FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY drip_campaigns_insert ON drip_campaigns FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_campaigns_update ON drip_campaigns FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_campaigns_delete ON drip_campaigns FOR DELETE
  USING (is_account_member(account_id, 'agent'));

CREATE TABLE IF NOT EXISTS drip_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES drip_campaigns(id) ON DELETE CASCADE,
  step_order INT NOT NULL,
  delay_minutes INT NOT NULL DEFAULT 0 CHECK (delay_minutes >= 0),
  message_type TEXT NOT NULL DEFAULT 'template'
    CHECK (message_type IN ('template', 'text')),
  template_name TEXT,
  template_language TEXT DEFAULT 'en',
  template_params JSONB,
  body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_drip_steps_campaign_order
  ON drip_steps(campaign_id, step_order);

CREATE INDEX IF NOT EXISTS idx_drip_steps_account
  ON drip_steps(account_id);

ALTER TABLE drip_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS drip_steps_select ON drip_steps;
DROP POLICY IF EXISTS drip_steps_insert ON drip_steps;
DROP POLICY IF EXISTS drip_steps_update ON drip_steps;
DROP POLICY IF EXISTS drip_steps_delete ON drip_steps;

CREATE POLICY drip_steps_select ON drip_steps FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY drip_steps_insert ON drip_steps FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_steps_update ON drip_steps FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_steps_delete ON drip_steps FOR DELETE
  USING (is_account_member(account_id, 'agent'));

CREATE TABLE IF NOT EXISTS drip_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES drip_campaigns(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  current_step_order INT NOT NULL DEFAULT 0,
  next_send_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'stopped_reply', 'cancelled', 'failed')),
  last_error TEXT,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_drip_enrollments_active_unique
  ON drip_enrollments(campaign_id, contact_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_drip_enrollments_due
  ON drip_enrollments(status, next_send_at);

CREATE INDEX IF NOT EXISTS idx_drip_enrollments_contact_active
  ON drip_enrollments(account_id, contact_id)
  WHERE status = 'active';

ALTER TABLE drip_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS drip_enrollments_select ON drip_enrollments;
DROP POLICY IF EXISTS drip_enrollments_insert ON drip_enrollments;
DROP POLICY IF EXISTS drip_enrollments_update ON drip_enrollments;
DROP POLICY IF EXISTS drip_enrollments_delete ON drip_enrollments;

CREATE POLICY drip_enrollments_select ON drip_enrollments FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY drip_enrollments_insert ON drip_enrollments FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_enrollments_update ON drip_enrollments FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY drip_enrollments_delete ON drip_enrollments FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 2) Broadcast Scheduling & A/B Testing extensions
ALTER TABLE broadcasts
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ab_test_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ab_split_percent SMALLINT NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS variant_b_template_name TEXT,
  ADD COLUMN IF NOT EXISTS variant_b_template_language TEXT,
  ADD COLUMN IF NOT EXISTS variant_b_params JSONB,
  ADD COLUMN IF NOT EXISTS ab_winner_variant TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'broadcasts_ab_split_percent_check'
      AND conrelid = 'broadcasts'::regclass
  ) THEN
    ALTER TABLE broadcasts
      ADD CONSTRAINT broadcasts_ab_split_percent_check
      CHECK (ab_split_percent BETWEEN 10 AND 90);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'broadcasts_ab_winner_variant_check'
      AND conrelid = 'broadcasts'::regclass
  ) THEN
    ALTER TABLE broadcasts
      ADD CONSTRAINT broadcasts_ab_winner_variant_check
      CHECK (ab_winner_variant IS NULL OR ab_winner_variant IN ('A', 'B'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_broadcasts_scheduled_due
  ON broadcasts(status, scheduled_for)
  WHERE status = 'scheduled' AND scheduled_for IS NOT NULL;

ALTER TABLE broadcast_recipients
  ADD COLUMN IF NOT EXISTS ab_variant TEXT NOT NULL DEFAULT 'A',
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'broadcast_recipients_ab_variant_check'
      AND conrelid = 'broadcast_recipients'::regclass
  ) THEN
    ALTER TABLE broadcast_recipients
      ADD CONSTRAINT broadcast_recipients_ab_variant_check
      CHECK (ab_variant IN ('A', 'B'));
  END IF;
END $$;

-- 3) Native Meta WhatsApp Flows
CREATE TABLE IF NOT EXISTS meta_whatsapp_flows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  meta_flow_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  categories TEXT[],
  preview_url TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_whatsapp_flows_account_meta_id
  ON meta_whatsapp_flows(account_id, meta_flow_id);

CREATE INDEX IF NOT EXISTS idx_meta_whatsapp_flows_account
  ON meta_whatsapp_flows(account_id, whatsapp_config_id);

ALTER TABLE meta_whatsapp_flows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS meta_whatsapp_flows_select ON meta_whatsapp_flows;
DROP POLICY IF EXISTS meta_whatsapp_flows_insert ON meta_whatsapp_flows;
DROP POLICY IF EXISTS meta_whatsapp_flows_update ON meta_whatsapp_flows;
DROP POLICY IF EXISTS meta_whatsapp_flows_delete ON meta_whatsapp_flows;

CREATE POLICY meta_whatsapp_flows_select ON meta_whatsapp_flows FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY meta_whatsapp_flows_insert ON meta_whatsapp_flows FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY meta_whatsapp_flows_update ON meta_whatsapp_flows FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY meta_whatsapp_flows_delete ON meta_whatsapp_flows FOR DELETE
  USING (is_account_member(account_id, 'agent'));

CREATE TABLE IF NOT EXISTS meta_flow_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  flow_id UUID REFERENCES meta_whatsapp_flows(id) ON DELETE SET NULL,
  meta_flow_id TEXT,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  message_id TEXT,
  response_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meta_flow_submissions_flow
  ON meta_flow_submissions(account_id, flow_id, submitted_at DESC);

ALTER TABLE meta_flow_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS meta_flow_submissions_select ON meta_flow_submissions;
DROP POLICY IF EXISTS meta_flow_submissions_insert ON meta_flow_submissions;
DROP POLICY IF EXISTS meta_flow_submissions_update ON meta_flow_submissions;
DROP POLICY IF EXISTS meta_flow_submissions_delete ON meta_flow_submissions;

CREATE POLICY meta_flow_submissions_select ON meta_flow_submissions FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY meta_flow_submissions_insert ON meta_flow_submissions FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY meta_flow_submissions_update ON meta_flow_submissions FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY meta_flow_submissions_delete ON meta_flow_submissions FOR DELETE
  USING (is_account_member(account_id, 'agent'));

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
