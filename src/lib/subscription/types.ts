export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price_monthly: number;
  price_yearly: number;
  currency: string;
  max_whatsapp_numbers: number | null; // null or -1 for unlimited
  max_agents: number; // -1 for unlimited
  max_broadcasts_monthly: number; // -1 for unlimited
  features: string[];
  is_active: boolean;
}

export interface AccountSubscriptionUsage {
  planId: string;
  planName: string;
  planDescription: string;
  priceMonthly: number;
  priceYearly: number;
  currency: string;
  features: string[];
  status: "active" | "past_due" | "canceled" | "trialing";
  billingCycle: "monthly" | "yearly" | "lifetime";
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  paymentProvider: string | null;
  limits: {
    maxAgents: number;
    currentAgents: number;
    maxWhatsApp: number | null;
    currentWhatsApp: number;
    maxBroadcasts: number;
    currentBroadcasts: number;
  };
}
