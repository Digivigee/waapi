import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const hoisted = vi.hoisted(() => ({
  metaCalls: [] as unknown[],
  mockConfig: null as Record<string, unknown> | null,
  role: 'admin',
}));

vi.mock('@/lib/auth/account', () => ({
  requireRole: async () => {
    if (hoisted.role === 'viewer') {
      const err = new Error("This action requires the 'admin' role or higher");
      (err as unknown as { status: number }).status = 403;
      throw err;
    }
    return {
      accountId: 'acct-1',
      userId: 'user-1',
      role: hoisted.role,
      supabase: {
        from: () => {
          const chain: Record<string, unknown> = {
            select: () => chain,
            eq: () => chain,
            maybeSingle: async () => ({
              data: hoisted.mockConfig,
              error: null,
            }),
            then: (resolve: (v: { data: unknown[]; error: null }) => unknown) =>
              resolve({
                data: hoisted.mockConfig ? [hoisted.mockConfig] : [],
                error: null,
              }),
          };
          return chain;
        },
      },
    };
  },
  toErrorResponse: (err: unknown) => {
    const status = (err as { status?: number })?.status || 500;
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (val: string) => `decrypted:${val}`,
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 }),
  RATE_LIMITS: { adminAction: {} },
}));

vi.mock('@/lib/whatsapp/meta-api', () => ({
  sendTextMessage: async (args: unknown) => {
    hoisted.metaCalls.push(args);
    return { messageId: 'wamid.TEST_MESSAGE_ID_123' };
  },
  MetaApiError: class MetaApiError extends Error {
    code = 190;
    subcode = 463;
  },
}));

describe('POST /api/whatsapp/test-message', () => {
  beforeEach(() => {
    hoisted.metaCalls = [];
    hoisted.role = 'admin';
    hoisted.mockConfig = {
      phone_number_id: '1234567890',
      access_token: 'enc:token',
      status: 'connected',
    };
  });

  it('refuses requests without a recipient phone number', async () => {
    const req = new NextRequest('http://localhost/api/whatsapp/test-message', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Recipient phone number is required');
  });

  it('refuses when WhatsApp credentials are not yet configured', async () => {
    hoisted.mockConfig = null;
    const req = new NextRequest('http://localhost/api/whatsapp/test-message', {
      method: 'POST',
      body: JSON.stringify({ recipientPhone: '+919876543210' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('WhatsApp credentials not configured');
  });

  it('sends test WhatsApp message successfully when configured', async () => {
    const req = new NextRequest('http://localhost/api/whatsapp/test-message', {
      method: 'POST',
      body: JSON.stringify({ recipientPhone: '+919876543210' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.messageId).toBe('wamid.TEST_MESSAGE_ID_123');
    expect(hoisted.metaCalls).toHaveLength(1);
  });
});
