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
