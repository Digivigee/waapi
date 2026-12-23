import { createClient } from "@/lib/supabase/server";
import { AccountSubscriptionUsage } from "./types";
import { PlanLimitExceededError } from "@/lib/auth/account";

export { PlanLimitExceededError };

export async function getSubscriptionUsage(
  accountId: string
): Promise<AccountSubscriptionUsage | null> {
  try {
    const supabase = await createClient();
    if (!supabase || typeof supabase.rpc !== "function") {
      return null;
    }
    const { data, error } = await supabase.rpc("get_account_subscription_usage", {
      p_account_id: accountId,
    });

    if (error || !data) {
      console.error("[getSubscriptionUsage] error:", error);
      return null;
    }

    return data as AccountSubscriptionUsage;
  } catch (err) {
    return null;
  }
}

export async function assertCanAddAgent(accountId: string): Promise<void> {
  const usage = await getSubscriptionUsage(accountId);
  if (!usage) return;

  const { maxAgents, currentAgents } = usage.limits;
  if (maxAgents !== -1 && currentAgents >= maxAgents) {
    throw new PlanLimitExceededError(
      `Your current plan (${usage.planName}) is limited to ${maxAgents} team agents. Upgrade to add more members.`
    );
  }
}

export async function assertCanConnectWhatsApp(accountId: string): Promise<void> {
  const usage = await getSubscriptionUsage(accountId);
  if (!usage) return;

  const { maxWhatsApp, currentWhatsApp } = usage.limits;
  // NULL, undefined, or -1 means Unlimited. Only enforce positive integer caps.
  if (
    maxWhatsApp === null ||
    maxWhatsApp === undefined ||
    maxWhatsApp < 0
  ) {
    return;
  }
  if (maxWhatsApp > 0 && currentWhatsApp >= maxWhatsApp) {
    throw new PlanLimitExceededError(
      `Your current plan (${usage.planName}) is limited to ${maxWhatsApp} WhatsApp number${maxWhatsApp === 1 ? "" : "s"}. Upgrade to connect additional numbers.`
    );
  }
}

export async function assertHasFeature(
  accountId: string,
  feature: string
): Promise<void> {
  const usage = await getSubscriptionUsage(accountId);
  if (!usage) return;

  if (!usage.features.includes(feature)) {
    throw new PlanLimitExceededError(
      `Feature "${feature}" is not available on your ${usage.planName} plan. Upgrade to unlock.`
    );
  }
}
