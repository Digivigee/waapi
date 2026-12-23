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
