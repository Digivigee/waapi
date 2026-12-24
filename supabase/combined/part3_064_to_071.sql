-- ============================================================
-- RAASUITE API — Combined Migrations: part3_064_to_071.sql
-- Contains 8 migrations: 064_multi_whatsapp_numbers.sql -> 071_third_party_integrations.sql
-- ============================================================

-- ------------------------------------------------------------
-- MIGRATION: 064_multi_whatsapp_numbers.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration 064: Unlimited Multi-WhatsApp Numbers / Multi-WABA
--
-- Upgrades RAAS Api from one WhatsApp number per account to
-- unlimited WhatsApp Business numbers / WABAs per account.
--
-- Backwards-compatible:
--   - Existing single-number accounts keep working seamlessly.
--   - Existing rows are marked `is_default = true` and backfilled
--     onto conversations, messages, broadcasts, message_templates,
--     automations, and flows.
--   - `phone_number_id` remains globally UNIQUE so webhook routing
--     stays unambiguous.
--   - Existing RLS policies on `whatsapp_config` remain strictly
--     account-scoped via `is_account_member(...)`.
--   - `subscription_plans.max_whatsapp_numbers` becomes nullable
--     where NULL = Unlimited (existing plans set to NULL).
-- ============================================================

-- 1) Drop the one-number-per-account UNIQUE constraint while keeping
--    UNIQUE (phone_number_id) globally.
ALTER TABLE public.whatsapp_config
  DROP CONSTRAINT IF EXISTS whatsapp_config_account_id_key;

-- Ensure global phone_number_id uniqueness still exists.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'whatsapp_config_phone_number_id_key'
      AND conrelid = 'public.whatsapp_config'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_config
      ADD CONSTRAINT whatsapp_config_phone_number_id_key UNIQUE (phone_number_id);
  END IF;
END $$;

-- 2) Add multi-number metadata columns to whatsapp_config.
ALTER TABLE public.whatsapp_config
  ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT 'Primary',
  ADD COLUMN IF NOT EXISTS display_phone_number TEXT,
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS app_id TEXT;

COMMENT ON COLUMN public.whatsapp_config.label IS
  'Human-friendly label for this WhatsApp number (e.g., "Sales Mumbai", "Support").';
COMMENT ON COLUMN public.whatsapp_config.display_phone_number IS
  'Formatted display phone number fetched from Meta Graph API.';
COMMENT ON COLUMN public.whatsapp_config.is_default IS
  'True for the account default number used when no explicit whatsapp_config_id is selected.';
COMMENT ON COLUMN public.whatsapp_config.is_active IS
  'Allows pausing/disabling a number without deleting credentials or history.';
COMMENT ON COLUMN public.whatsapp_config.app_id IS
  'Optional per-number Meta App ID for resumable template media uploads across multiple Meta Apps.';

-- Mark each account's oldest existing row as default if none is marked yet.
WITH ranked AS (
  SELECT
    id,
    account_id,
    row_number() OVER (
      PARTITION BY account_id
      ORDER BY is_default DESC, created_at ASC, id ASC
    ) AS rn
  FROM public.whatsapp_config
)
UPDATE public.whatsapp_config wc
SET is_default = true
FROM ranked r
WHERE wc.id = r.id
  AND r.rn = 1
  AND NOT EXISTS (
    SELECT 1
    FROM public.whatsapp_config existing
    WHERE existing.account_id = wc.account_id
      AND existing.is_default = true
  );

-- Enforce at most one default number per account.
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_config_account_default
  ON public.whatsapp_config (account_id)
  WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_whatsapp_config_account_active
  ON public.whatsapp_config (account_id, is_active);

-- 3) Add nullable whatsapp_config_id FK to core messaging tables.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

ALTER TABLE public.broadcasts
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

ALTER TABLE public.message_templates
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

ALTER TABLE public.automations
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

ALTER TABLE public.flows
  ADD COLUMN IF NOT EXISTS whatsapp_config_id UUID REFERENCES public.whatsapp_config(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_whatsapp_config
  ON public.conversations (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_messages_whatsapp_config
  ON public.messages (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_broadcasts_whatsapp_config
  ON public.broadcasts (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_message_templates_whatsapp_config
  ON public.message_templates (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_automations_whatsapp_config
  ON public.automations (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_flows_whatsapp_config
  ON public.flows (whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

-- 4) Backfill existing rows with each account's default whatsapp_config.id.
WITH default_cfg AS (
  SELECT DISTINCT ON (account_id) id, account_id
  FROM public.whatsapp_config
  ORDER BY account_id, is_default DESC, created_at ASC, id ASC
)
UPDATE public.conversations c
SET whatsapp_config_id = dc.id
FROM default_cfg dc
WHERE c.account_id = dc.account_id
  AND c.whatsapp_config_id IS NULL;

UPDATE public.messages m
SET whatsapp_config_id = c.whatsapp_config_id
FROM public.conversations c
WHERE m.conversation_id = c.id
  AND m.whatsapp_config_id IS NULL
  AND c.whatsapp_config_id IS NOT NULL;

WITH default_cfg AS (
  SELECT DISTINCT ON (account_id) id, account_id
  FROM public.whatsapp_config
  ORDER BY account_id, is_default DESC, created_at ASC, id ASC
)
UPDATE public.broadcasts b
SET whatsapp_config_id = dc.id
FROM default_cfg dc
WHERE b.account_id = dc.account_id
  AND b.whatsapp_config_id IS NULL;

WITH default_cfg AS (
  SELECT DISTINCT ON (account_id) id, account_id
  FROM public.whatsapp_config
  ORDER BY account_id, is_default DESC, created_at ASC, id ASC
)
UPDATE public.message_templates mt
SET whatsapp_config_id = dc.id
FROM default_cfg dc
WHERE mt.account_id = dc.account_id
  AND mt.whatsapp_config_id IS NULL;

WITH default_cfg AS (
  SELECT DISTINCT ON (account_id) id, account_id
  FROM public.whatsapp_config
  ORDER BY account_id, is_default DESC, created_at ASC, id ASC
)
UPDATE public.automations a
SET whatsapp_config_id = dc.id
FROM default_cfg dc
WHERE a.account_id = dc.account_id
  AND a.whatsapp_config_id IS NULL;

WITH default_cfg AS (
  SELECT DISTINCT ON (account_id) id, account_id
  FROM public.whatsapp_config
  ORDER BY account_id, is_default DESC, created_at ASC, id ASC
)
UPDATE public.flows f
SET whatsapp_config_id = dc.id
FROM default_cfg dc
WHERE f.account_id = dc.account_id
  AND f.whatsapp_config_id IS NULL;

-- 5) Update conversation uniqueness to (account_id, contact_id, whatsapp_config_id)
--    so the same contact messaging two different numbers gets separate threads.
--    Two partial unique indexes work cleanly across all Postgres versions.
DROP INDEX IF EXISTS public.idx_conversations_account_contact;

CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_account_contact_config
  ON public.conversations (account_id, contact_id, whatsapp_config_id)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_account_contact_no_config
  ON public.conversations (account_id, contact_id)
  WHERE whatsapp_config_id IS NULL;

-- Update duplicate-merge helper to respect whatsapp_config_id.
CREATE OR REPLACE FUNCTION public.merge_duplicate_conversations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group    RECORD;
  v_survivor UUID;
  v_losers   UUID[];
  v_all      UUID[];
  v_merged   INTEGER := 0;
BEGIN
  FOR v_group IN
    SELECT account_id,
           contact_id,
           whatsapp_config_id,
           array_agg(id ORDER BY created_at ASC, id ASC) AS ids,
           COALESCE(SUM(unread_count), 0)                AS total_unread
    FROM conversations
    GROUP BY account_id, contact_id, whatsapp_config_id
    HAVING count(*) > 1
  LOOP
    v_all      := v_group.ids;
    v_survivor := v_all[1];
    v_losers   := v_all[2:array_length(v_all, 1)];

    UPDATE messages          SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE message_reactions SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE deals             SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE flow_runs         SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE notifications     SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE ai_usage_log      SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);

    UPDATE conversations c
    SET unread_count      = v_group.total_unread,
        last_message_text = lm.content_text,
        last_message_at   = lm.created_at,
        updated_at        = NOW()
    FROM (
      SELECT content_text, created_at
      FROM messages
      WHERE conversation_id = v_survivor
      ORDER BY created_at DESC
      LIMIT 1
    ) lm
    WHERE c.id = v_survivor;

    UPDATE conversations
    SET unread_count = v_group.total_unread,
        updated_at   = NOW()
    WHERE id = v_survivor
      AND NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = v_survivor);

    DELETE FROM conversations WHERE id = ANY(v_losers);

    v_merged := v_merged + COALESCE(array_length(v_losers, 1), 0);
  END LOOP;

  RETURN v_merged;
END;
$$;

ALTER FUNCTION public.merge_duplicate_conversations() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.merge_duplicate_conversations() FROM PUBLIC;

-- 6) Scope message_templates uniqueness per (account_id, whatsapp_config_id, name, language)
--    so different WABAs in the same account can carry templates with identical names.
DROP INDEX IF EXISTS public.message_templates_account_name_language_key;

CREATE UNIQUE INDEX IF NOT EXISTS message_templates_account_config_name_language_key
  ON public.message_templates (account_id, whatsapp_config_id, name, language)
  WHERE whatsapp_config_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS message_templates_account_null_config_name_language_key
  ON public.message_templates (account_id, name, language)
  WHERE whatsapp_config_id IS NULL;

-- 7) Atomic RPC to switch default WhatsApp number within an account.
CREATE OR REPLACE FUNCTION public.set_default_whatsapp_config(
  p_account_id UUID,
  p_config_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_account_member(p_account_id, 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.whatsapp_config
    WHERE id = p_config_id
      AND account_id = p_account_id
  ) THEN
    RETURN false;
  END IF;

  UPDATE public.whatsapp_config
  SET is_default = false, updated_at = NOW()
  WHERE account_id = p_account_id
    AND is_default = true
    AND id <> p_config_id;

  UPDATE public.whatsapp_config
  SET is_default = true, is_active = true, updated_at = NOW()
  WHERE id = p_config_id
    AND account_id = p_account_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_default_whatsapp_config(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_default_whatsapp_config(UUID, UUID) TO authenticated, service_role;

-- 8) Make subscription_plans.max_whatsapp_numbers nullable (NULL = Unlimited).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'subscription_plans'
  ) THEN
    ALTER TABLE public.subscription_plans
      ADD COLUMN IF NOT EXISTS max_whatsapp_numbers INT DEFAULT NULL;

    ALTER TABLE public.subscription_plans
      ALTER COLUMN max_whatsapp_numbers DROP NOT NULL;

    ALTER TABLE public.subscription_plans
      ALTER COLUMN max_whatsapp_numbers SET DEFAULT NULL;

    UPDATE public.subscription_plans
    SET max_whatsapp_numbers = NULL;
  END IF;
END $$;

-- Update subscription usage RPC so currentWhatsApp counts connected & active rows
-- and maxWhatsApp returns nullable INT (NULL = Unlimited).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'account_subscriptions'
  ) THEN
    CREATE OR REPLACE FUNCTION public.get_account_subscription_usage(p_account_id UUID)
    RETURNS JSONB
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
    DECLARE
      v_sub RECORD;
      v_plan RECORD;
      v_agents_count INT;
      v_wa_count INT;
      v_broadcast_count INT;
    BEGIN
      IF NOT (is_account_member(p_account_id, 'viewer') OR public.is_super_admin(auth.uid())) THEN
        RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
      END IF;

      SELECT * INTO v_sub FROM public.account_subscriptions WHERE account_id = p_account_id;
      IF v_sub.id IS NULL THEN
        SELECT * INTO v_plan FROM public.subscription_plans WHERE id = 'starter';
      ELSE
        SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_sub.plan_id;
      END IF;

      SELECT count(*) INTO v_agents_count FROM public.profiles WHERE account_id = p_account_id;
      SELECT count(*) INTO v_wa_count
        FROM public.whatsapp_config
        WHERE account_id = p_account_id
          AND status = 'connected'
          AND is_active = true;
      SELECT COALESCE(sum(total_recipients), 0) INTO v_broadcast_count
      FROM public.broadcasts
      WHERE account_id = p_account_id
        AND created_at >= date_trunc('month', NOW());

      RETURN jsonb_build_object(
        'planId', v_plan.id,
        'planName', v_plan.name,
        'planDescription', v_plan.description,
        'priceMonthly', v_plan.price_monthly,
        'priceYearly', v_plan.price_yearly,
        'currency', v_plan.currency,
        'features', v_plan.features,
        'status', COALESCE(v_sub.status, 'active'),
        'billingCycle', COALESCE(v_sub.billing_cycle, 'monthly'),
        'currentPeriodStart', v_sub.current_period_start,
        'currentPeriodEnd', v_sub.current_period_end,
        'cancelAtPeriodEnd', COALESCE(v_sub.cancel_at_period_end, false),
        'paymentProvider', v_sub.payment_provider,
        'limits', jsonb_build_object(
          'maxAgents', v_plan.max_agents,
          'currentAgents', v_agents_count,
          'maxWhatsApp', v_plan.max_whatsapp_numbers,
          'currentWhatsApp', v_wa_count,
          'maxBroadcasts', v_plan.max_broadcasts_monthly,
          'currentBroadcasts', v_broadcast_count
        )
      );
    END;
    $fn$;

    REVOKE ALL ON FUNCTION public.get_account_subscription_usage(UUID) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.get_account_subscription_usage(UUID) TO authenticated, service_role;
  END IF;
END $$;

-- ------------------------------------------------------------
-- MIGRATION: 065_inbox_team_productivity.sql
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- MIGRATION: 066_commerce_catalog_orders_tasks.sql
-- ------------------------------------------------------------
-- ============================================================
-- 066_commerce_catalog_orders_tasks.sql
--
-- Phase 3: Sales, WhatsApp Product Catalog, Orders, Invoices/Quotations
--          & Follow-Up Tasks (builds on 064 + 065)
--
--   1. catalog_products
--   2. orders & order_items
--   3. invoices (quotations & tax invoices with GST support)
--   4. follow_up_tasks
--   5. Widen notifications.type CHECK constraint to include 'task_due'
--   6. Guard new account-scoped tables inside public.redeem_invitation()
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1) catalog_products
CREATE TABLE IF NOT EXISTS catalog_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  meta_catalog_id TEXT,
  retailer_id TEXT,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  image_url TEXT,
  category TEXT,
  sku TEXT,
  stock_qty INT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_products_account_retailer
  ON catalog_products(account_id, retailer_id)
  WHERE retailer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_products_account_active
  ON catalog_products(account_id, is_active, created_at DESC);

ALTER TABLE catalog_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_products_select ON catalog_products;
DROP POLICY IF EXISTS catalog_products_insert ON catalog_products;
DROP POLICY IF EXISTS catalog_products_update ON catalog_products;
DROP POLICY IF EXISTS catalog_products_delete ON catalog_products;

CREATE POLICY catalog_products_select ON catalog_products FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY catalog_products_insert ON catalog_products FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY catalog_products_update ON catalog_products FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY catalog_products_delete ON catalog_products FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 2) orders & order_items
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  order_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled')),
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  shipping_address TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_account_number
  ON orders(account_id, order_number);

CREATE INDEX IF NOT EXISTS idx_orders_account_status_created
  ON orders(account_id, status, created_at DESC);

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS orders_select ON orders;
DROP POLICY IF EXISTS orders_insert ON orders;
DROP POLICY IF EXISTS orders_update ON orders;
DROP POLICY IF EXISTS orders_delete ON orders;

CREATE POLICY orders_select ON orders FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY orders_insert ON orders FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY orders_update ON orders FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY orders_delete ON orders FOR DELETE
  USING (is_account_member(account_id, 'agent'));

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES catalog_products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sku TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_account
  ON order_items(account_id);

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_items_select ON order_items;
DROP POLICY IF EXISTS order_items_insert ON order_items;
DROP POLICY IF EXISTS order_items_update ON order_items;
DROP POLICY IF EXISTS order_items_delete ON order_items;

CREATE POLICY order_items_select ON order_items FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY order_items_insert ON order_items FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY order_items_update ON order_items FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY order_items_delete ON order_items FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 3) invoices (quotations & tax invoices)
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  doc_type TEXT NOT NULL DEFAULT 'quotation'
    CHECK (doc_type IN ('quotation', 'invoice')),
  doc_number TEXT NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  gstin_business TEXT,
  gstin_customer TEXT,
  business_name TEXT,
  business_address TEXT,
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  terms TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'accepted', 'paid', 'cancelled')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_account_doc_number
  ON invoices(account_id, doc_number);

CREATE INDEX IF NOT EXISTS idx_invoices_account_type_created
  ON invoices(account_id, doc_type, created_at DESC);

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invoices_select ON invoices;
DROP POLICY IF EXISTS invoices_insert ON invoices;
DROP POLICY IF EXISTS invoices_update ON invoices;
DROP POLICY IF EXISTS invoices_delete ON invoices;

CREATE POLICY invoices_select ON invoices FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY invoices_insert ON invoices FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY invoices_update ON invoices FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY invoices_delete ON invoices FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 4) follow_up_tasks
CREATE TABLE IF NOT EXISTS follow_up_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high')),
  due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'cancelled')),
  reminder_sent_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_follow_up_tasks_account_due
  ON follow_up_tasks(account_id, status, due_at);

CREATE INDEX IF NOT EXISTS idx_follow_up_tasks_reminder_due
  ON follow_up_tasks(status, due_at)
  WHERE status = 'pending' AND reminder_sent_at IS NULL;

ALTER TABLE follow_up_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS follow_up_tasks_select ON follow_up_tasks;
DROP POLICY IF EXISTS follow_up_tasks_insert ON follow_up_tasks;
DROP POLICY IF EXISTS follow_up_tasks_update ON follow_up_tasks;
DROP POLICY IF EXISTS follow_up_tasks_delete ON follow_up_tasks;

CREATE POLICY follow_up_tasks_select ON follow_up_tasks FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY follow_up_tasks_insert ON follow_up_tasks FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY follow_up_tasks_update ON follow_up_tasks FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY follow_up_tasks_delete ON follow_up_tasks FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 5) Widen notifications.type CHECK constraint to include 'task_due'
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
    CHECK (type IN ('conversation_assigned', 'mention', 'sla_breach', 'task_due'));
END $$;

-- 6) Guard all new account-scoped tables in redeem_invitation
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

-- ------------------------------------------------------------
-- MIGRATION: 067_ai_intelligence.sql
-- ------------------------------------------------------------
-- ============================================================
-- 067_ai_intelligence.sql
--
-- Phase 4: AI Intelligence Upgrades
--   - Chat Summary, Sentiment & Lead Scoring columns on conversations
--   - Synced Lead Scoring columns on contacts
--   - Auto-score / Auto-deal toggles on ai_configs
--   - Optional 'deal_created' notification type
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1) Conversations: AI summary, sentiment & lead scoring
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_summary TEXT,
  ADD COLUMN IF NOT EXISTS ai_summary_next_action TEXT,
  ADD COLUMN IF NOT EXISTS ai_summary_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ai_sentiment TEXT,
  ADD COLUMN IF NOT EXISTS lead_score SMALLINT,
  ADD COLUMN IF NOT EXISTS lead_temperature TEXT,
  ADD COLUMN IF NOT EXISTS lead_score_reason TEXT,
  ADD COLUMN IF NOT EXISTS lead_scored_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_ai_sentiment_check'
      AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_ai_sentiment_check
      CHECK (ai_sentiment IS NULL OR ai_sentiment IN ('positive', 'neutral', 'negative'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_lead_score_check'
      AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_lead_score_check
      CHECK (lead_score IS NULL OR lead_score BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_lead_temperature_check'
      AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_lead_temperature_check
      CHECK (lead_temperature IS NULL OR lead_temperature IN ('hot', 'warm', 'cold'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_lead_temp
  ON conversations(account_id, lead_temperature)
  WHERE lead_temperature IS NOT NULL;

-- 2) Contacts: synced lead score & temperature
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS lead_score SMALLINT,
  ADD COLUMN IF NOT EXISTS lead_temperature TEXT,
  ADD COLUMN IF NOT EXISTS lead_scored_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contacts_lead_score_check'
      AND conrelid = 'contacts'::regclass
  ) THEN
    ALTER TABLE contacts
      ADD CONSTRAINT contacts_lead_score_check
      CHECK (lead_score IS NULL OR lead_score BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contacts_lead_temperature_check'
      AND conrelid = 'contacts'::regclass
  ) THEN
    ALTER TABLE contacts
      ADD CONSTRAINT contacts_lead_temperature_check
      CHECK (lead_temperature IS NULL OR lead_temperature IN ('hot', 'warm', 'cold'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_contacts_lead_temp
  ON contacts(account_id, lead_temperature)
  WHERE lead_temperature IS NOT NULL;

-- 3) ai_configs: auto-score & auto-deal toggles
ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS auto_score_leads BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_create_deals BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_deal_min_score SMALLINT NOT NULL DEFAULT 75;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ai_configs_auto_deal_min_score_check'
      AND conrelid = 'ai_configs'::regclass
  ) THEN
    ALTER TABLE ai_configs
      ADD CONSTRAINT ai_configs_auto_deal_min_score_check
      CHECK (auto_deal_min_score BETWEEN 0 AND 100);
  END IF;
END $$;

-- 4) Widen notifications.type CHECK constraint to include 'deal_created'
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
    CHECK (type IN ('conversation_assigned', 'mention', 'sla_breach', 'task_due', 'deal_created'));
END $$;

-- ------------------------------------------------------------
-- MIGRATION: 068_drip_ab_meta_flows.sql
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- MIGRATION: 069_lead_capture_ctwa_analytics.sql
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- MIGRATION: 070_whitelabel_quotas_gst_invoices.sql
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- MIGRATION: 071_third_party_integrations.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration 071: Phase 8 — Optional 3rd-Party Integrations
-- (Razorpay, Whisper, Appointments/GCal, Leads, Reviews,
--  Omnichannel IG/Messenger, Meta Embedded Signup)
-- ============================================================

-- 1) Encrypted per-account integration configs & credentials
CREATE TABLE IF NOT EXISTS account_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (
    provider IN (
      'razorpay',
      'google_calendar',
      'google_sheets',
      'meta_lead_ads',
      'google_reviews',
      'instagram',
      'messenger'
    )
  ),
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  credentials_encrypted TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_integrations_account_provider
  ON account_integrations(account_id, provider);

ALTER TABLE account_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_integrations_select ON account_integrations;
DROP POLICY IF EXISTS account_integrations_insert ON account_integrations;
DROP POLICY IF EXISTS account_integrations_update ON account_integrations;
DROP POLICY IF EXISTS account_integrations_delete ON account_integrations;

CREATE POLICY account_integrations_select ON account_integrations FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY account_integrations_insert ON account_integrations FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY account_integrations_update ON account_integrations FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY account_integrations_delete ON account_integrations FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- 2) Razorpay / UPI Payment Links on orders & invoices
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_link_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_link_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS payment_link_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_link_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_payment_status_check'
      AND conrelid = 'orders'::regclass
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_payment_status_check
      CHECK (payment_status IS NULL OR payment_status IN ('unpaid', 'created', 'paid', 'expired'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invoices_payment_status_check'
      AND conrelid = 'invoices'::regclass
  ) THEN
    ALTER TABLE invoices
      ADD CONSTRAINT invoices_payment_status_check
      CHECK (payment_status IS NULL OR payment_status IN ('unpaid', 'created', 'paid', 'expired'));
  END IF;
END $$;

-- 3) Voice Note Transcript columns on messages
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS transcript TEXT,
  ADD COLUMN IF NOT EXISTS transcript_status TEXT,
  ADD COLUMN IF NOT EXISTS transcribed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'messages_transcript_status_check'
      AND conrelid = 'messages'::regclass
  ) THEN
    ALTER TABLE messages
      ADD CONSTRAINT messages_transcript_status_check
      CHECK (transcript_status IS NULL OR transcript_status IN ('pending', 'completed', 'failed'));
  END IF;
END $$;

-- 4) Omnichannel columns on conversations (WhatsApp / Instagram / Messenger)
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN IF NOT EXISTS external_thread_id TEXT,
  ADD COLUMN IF NOT EXISTS external_page_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_channel_check'
      AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_channel_check
      CHECK (channel IN ('whatsapp', 'instagram', 'messenger'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_omnichannel
  ON conversations(account_id, channel, external_thread_id)
  WHERE external_thread_id IS NOT NULL;

-- 5) Appointments table (+ optional Google Calendar sync ID)
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  whatsapp_config_id UUID REFERENCES whatsapp_config(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show')),
  google_event_id TEXT,
  reminder_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_account_start
  ON appointments(account_id, start_at ASC);

CREATE INDEX IF NOT EXISTS idx_appointments_reminders_due
  ON appointments(status, start_at)
  WHERE status IN ('scheduled', 'confirmed') AND reminder_sent_at IS NULL;

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS appointments_select ON appointments;
DROP POLICY IF EXISTS appointments_insert ON appointments;
DROP POLICY IF EXISTS appointments_update ON appointments;
DROP POLICY IF EXISTS appointments_delete ON appointments;

CREATE POLICY appointments_select ON appointments FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY appointments_insert ON appointments FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY appointments_update ON appointments FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY appointments_delete ON appointments FOR DELETE
  USING (is_account_member(account_id, 'agent'));

-- 6) External Lead Imports audit log (Google Sheets & Meta Lead Ads)
CREATE TABLE IF NOT EXISTS external_lead_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google_sheets', 'meta_lead_ads')),
  external_lead_id TEXT,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'imported',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_external_lead_imports_account
  ON external_lead_imports(account_id, provider, created_at DESC);

ALTER TABLE external_lead_imports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS external_lead_imports_select ON external_lead_imports;
DROP POLICY IF EXISTS external_lead_imports_insert ON external_lead_imports;
DROP POLICY IF EXISTS external_lead_imports_update ON external_lead_imports;
DROP POLICY IF EXISTS external_lead_imports_delete ON external_lead_imports;

CREATE POLICY external_lead_imports_select ON external_lead_imports FOR SELECT
  USING (is_account_member(account_id));

CREATE POLICY external_lead_imports_insert ON external_lead_imports FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY external_lead_imports_update ON external_lead_imports FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY external_lead_imports_delete ON external_lead_imports FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- 7) Guard all account-scoped tables in redeem_invitation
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
    UNION ALL SELECT 1 FROM account_integrations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM appointments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM external_lead_imports WHERE account_id = v_old_account_id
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

-- Refresh PostgREST schema cache so API sees all new tables immediately
NOTIFY pgrst, 'reload schema';
