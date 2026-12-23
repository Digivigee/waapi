import { NextRequest, NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { decrypt } from "@/lib/whatsapp/encryption";
import { sendTextMessage, MetaApiError } from "@/lib/whatsapp/meta-api";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/whatsapp/phone-utils";

import { resolveWhatsAppConfig } from "@/lib/whatsapp/resolve-config";

export async function POST(request: NextRequest) {
  try {
    const { supabase, accountId, userId } = await requireRole("admin");

    const limit = checkRateLimit(`whatsapp-test:${userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => ({}));
    const { recipientPhone, configId, whatsapp_config_id } = body;

    if (!recipientPhone || typeof recipientPhone !== "string") {
      return NextResponse.json(
        { error: "Recipient phone number is required (with country code, e.g. +919876543210)" },
        { status: 400 }
      );
    }

    const normalizedTo = normalizePhone(recipientPhone);
    if (!normalizedTo) {
      return NextResponse.json(
        { error: "Invalid phone number format. Please include country code, e.g. +919876543210" },
        { status: 400 }
      );
    }

    const targetConfigId =
      typeof configId === "string" && configId.trim()
        ? configId.trim()
        : typeof whatsapp_config_id === "string" && whatsapp_config_id.trim()
          ? whatsapp_config_id.trim()
          : null;

    const config = await resolveWhatsAppConfig(supabase, accountId, {
      configId: targetConfigId,
    });

    if (!config || !config.phone_number_id || !config.access_token) {
      return NextResponse.json(
        { error: "WhatsApp credentials not configured yet. Please enter and save Phone Number ID and Access Token first." },
        { status: 400 }
      );
    }

    const decryptedToken = decrypt(config.access_token);
    const timestamp = new Date().toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    });

    const testText = `👋 Hello from RAASUITE API (by DIGIVIGEE)!\n\nYour WhatsApp Cloud API BYOW connection is active and working properly.\n\nTime: ${timestamp}\nStatus: Verified ✅`;

    try {
      const result = await sendTextMessage({
        phoneNumberId: config.phone_number_id,
        accessToken: decryptedToken,
        to: normalizedTo,
        text: testText,
      });

      return NextResponse.json({
        success: true,
        messageId: result.messageId,
        recipient: normalizedTo,
        timestamp,
      });
    } catch (metaErr) {
      console.error("[POST /api/whatsapp/test-message] Meta API error:", metaErr);
      if (metaErr instanceof MetaApiError) {
        return NextResponse.json(
          {
            error: metaErr.message,
            code: metaErr.code,
            subcode: metaErr.subcode,
            details: "If you are using a Meta Developer Test Number, make sure this recipient phone number is added to your 'To' number allowlist in Meta Developer Dashboard.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: metaErr instanceof Error ? metaErr.message : "Failed to send test message via Meta" },
        { status: 500 }
      );
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}
