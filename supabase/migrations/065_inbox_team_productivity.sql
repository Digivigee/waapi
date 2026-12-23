-- ============================================================
-- 065_inbox_team_productivity.sql
--
-- Phase 2: Inbox & Team Productivity (builds on 064_multi_whatsapp_numbers.sql)
--   1. inbox_settings — account-level defaults + optional per-number overrides
--      for Round-Robin auto-assignment, SLA timers, Business Hours / OOO
--      auto-reply, and CSAT feedback surveys.
--   2. conversations — tracking columns for SLA, OOO cooldown, and CSAT.
--   3. scheduled_messages — queued outbound text/template messages drained
--      by POST /api/inbox/scheduled/cron.
--   4. notifications — widen `type` CHECK constraint to allow `mention`
--      and `sla_breach` alongside `conversation_assigned`.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1) Inbox productivity settings (account default + optional per-config override)
CREATE TABLE IF NOT EXISTS inbox_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE CASCADE,
  round_robin_enabled BOOLEAN NOT NULL DEFAULT false,
  round_robin_last_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sla_enabled BOOLEAN NOT NULL DEFAULT false,
  sla_first_response_minutes INT NOT NULL DEFAULT 15
    CHECK (sla_first_response_minutes BETWEEN 1 AND 10080),
  business_hours_enabled BOOLEAN NOT NULL DEFAULT false,
  business_hours_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  business_hours_schedule JSONB NOT NULL DEFAULT '{
    "mon": { "enabled": true,  "start": "09:00", "end": "19:00" },
    "tue": { "enabled": true,  "start": "09:00", "end": "19:00" },
    "wed": { "enabled": true,  "start": "09:00", "end": "19:00" },
    "thu": { "enabled": true,  "start": "09:00", "end": "19:00" },
    "fri": { "enabled": true,  "start": "09:00", "end": "19:00" },
    "sat": { "enabled": false, "start": "09:00", "end": "14:00" },
    "sun": { "enabled": false, "start": "09:00", "end": "14:00" }
  }'::jsonb,
  ooo_message TEXT,
  ooo_cooldown_hours INT NOT NULL DEFAULT 12
    CHECK (ooo_cooldown_hours BETWEEN 1 AND 168),
  csat_enabled BOOLEAN NOT NULL DEFAULT false,
  csat_prompt_text TEXT NOT NULL DEFAULT
    'Thanks for chatting with us! How would you rate your experience? Reply with a number from 1 (poor) to 5 (excellent).',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inbox_settings_account_default
  ON inbox_settings(account_id)
  WHERE whatsapp_config_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inbox_settings_account_config
  ON inbox_settings(account_id, whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inbox_settings_account
  ON inbox_settings(account_id);

ALTER TABLE inbox_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inbox_settings_select ON inbox_settings;
DROP POLICY IF EXISTS inbox_settings_insert ON inbox_settings;
DROP POLICY IF EXISTS inbox_settings_update ON inbox_settings;
DROP POLICY IF EXISTS inbox_settings_delete ON inbox_settings;

CREATE POLICY inbox_settings_select ON inbox_settings FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY inbox_settings_insert ON inbox_settings FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY inbox_settings_update ON inbox_settings FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY inbox_settings_delete ON inbox_settings FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- 2) Conversation tracking columns (first_inbound_at already added in 054)
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS first_inbound_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_agent_reply_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_breached BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sla_breach_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_ooo_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS csat_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS csat_score SMALLINT,
  ADD COLUMN IF NOT EXISTS csat_comment TEXT,
  ADD COLUMN IF NOT EXISTS csat_responded_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_csat_score_check'
      AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_csat_score_check
      CHECK (csat_score IS NULL OR csat_score BETWEEN 1 AND 5);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_sla_due
  ON conversations(account_id, sla_due_at)
  WHERE status <> 'closed'
    AND sla_due_at IS NOT NULL
    AND sla_breached = false;

CREATE INDEX IF NOT EXISTS idx_conversations_sla_breached
  ON conversations(account_id)
  WHERE status <> 'closed' AND sla_breached = true;

-- 3) Scheduled messages queue
CREATE TABLE IF NOT EXISTS scheduled_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'template')),
  body TEXT,
  template_name TEXT,
  template_language TEXT,
  template_params JSONB,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_messages_due
  ON scheduled_messages(status, scheduled_for);

CREATE INDEX IF NOT EXISTS idx_scheduled_messages_conversation
  ON scheduled_messages(conversation_id, scheduled_for DESC);

CREATE INDEX IF NOT EXISTS idx_scheduled_messages_account
  ON scheduled_messages(account_id, status, scheduled_for);

ALTER TABLE scheduled_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduled_messages_select ON scheduled_messages;
DROP POLICY IF EXISTS scheduled_messages_insert ON scheduled_messages;
DROP POLICY IF EXISTS scheduled_messages_update ON scheduled_messages;
DROP POLICY IF EXISTS scheduled_messages_delete ON scheduled_messages;

CREATE POLICY scheduled_messages_select ON scheduled_messages FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY scheduled_messages_insert ON scheduled_messages FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY scheduled_messages_update ON scheduled_messages FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY scheduled_messages_delete ON scheduled_messages FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 4) Widen notifications.type CHECK constraint for mentions & SLA breaches
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT c.conname INTO v_conname
  FROM pg_constraint c
  WHERE c.conrelid = 'notifications'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) LIKE '%conversation_assigned%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE notifications DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('conversation_assigned', 'mention', 'sla_breach'));
END $$;

-- 5) Guard new account-scoped tables in redeem_invitation before deleting old solo account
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
