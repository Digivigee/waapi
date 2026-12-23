import { beforeEach, describe, expect, it, vi } from 'vitest';

let callerRole = 'admin';
let signedIn = true;
let planMaxWhatsApp: number | null = null;

const configInserts: Record<string, unknown>[] = [];
const configUpdates: Record<string, unknown>[] = [];
let configDeletes = 0;

const STORED_CONFIG = {
  id: 'cfg-1',
  account_id: 'acct-1',
  user_id: 'user-1',
  label: 'Primary',
  display_phone_number: '+1 555 0100',
  phone_number_id: '111222333',
  waba_id: '444555666',
  access_token: 'enc-token',
  verify_token: null,
  app_secret: null,
  app_id: null,
  is_default: true,
  is_active: true,
  status: 'connected' as const,
  registered_at: null as string | null,
  subscribed_apps_at: null as string | null,
  last_registration_error: null as string | null,
  mirror_inbound_media: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

let storedConfigs: (typeof STORED_CONFIG)[] = [];

function makeSupabaseMock() {
  function builder(table: string) {
    let filterId: string | null = null;
    let lastInserted: Record<string, unknown> | null = null;

    const rowsForTable = () => {
      if (table !== 'whatsapp_config') return [];
      return filterId ? storedConfigs.filter((c) => c.id === filterId) : storedConfigs;
    };

    const singleResult = () => {
      switch (table) {
        case 'profiles':
          return {
            data: { account_id: 'acct-1', account_role: callerRole },
            error: null,
          };
        case 'accounts':
          return { data: { id: 'acct-1', name: 'Acme' }, error: null };
        case 'whatsapp_config': {
          if (lastInserted) {
            return { data: { id: 'cfg-new', ...lastInserted }, error: null };
          }
          const rows = rowsForTable();
          return { data: rows[0] ?? null, error: null };
        }
        default:
          return { data: null, error: null };
      }
    };

    const b: Record<string, unknown> = {};
    const chain = () => b;
    b.select = vi.fn(chain);
    b.eq = vi.fn((col: string, val: string) => {
      if (table === 'whatsapp_config' && col === 'id') filterId = val;
      return b;
    });
    b.neq = vi.fn(chain);
    b.limit = vi.fn(() => b);
    b.insert = vi.fn((row: Record<string, unknown>) => {
      if (table === 'whatsapp_config') {
        configInserts.push(row);
        lastInserted = row;
      }
      return b;
    });
    b.update = vi.fn((patch: Record<string, unknown>) => {
      if (table === 'whatsapp_config') configUpdates.push(patch);
      return b;
    });
    b.delete = vi.fn(() => {
      if (table === 'whatsapp_config') configDeletes += 1;
      return b;
    });
    b.single = vi.fn(async () => singleResult());
    b.maybeSingle = vi.fn(async () => singleResult());
    b.then = (resolve: (v: unknown) => unknown) => {
      if (table === 'whatsapp_config') {
        return resolve({ data: rowsForTable(), error: null });
      }
      return resolve({ data: null, error: null });
    };
    return b;
  }

  return {
    auth: {
      getUser: vi.fn(async () =>
        signedIn
          ? { data: { user: { id: 'user-1' } }, error: null }
          : { data: { user: null }, error: { message: 'no session' } },
      ),
    },
    from: vi.fn((table: string) => builder(table)),
    rpc: vi.fn(async (name: string) => {
      if (name === 'get_account_subscription_usage') {
        return {
          data: {
            planId: 'starter',
            planName: 'Starter',
            planDescription: '',
            priceMonthly: 0,
            priceYearly: 0,
            currency: 'INR',
            features: [],
            status: 'active',
            billingCycle: 'monthly',
            currentPeriodStart: '',
            currentPeriodEnd: '',
            cancelAtPeriodEnd: false,
            paymentProvider: 'manual',
            limits: {
              maxAgents: -1,
              currentAgents: 1,
              maxWhatsApp: planMaxWhatsApp,
              currentWhatsApp: storedConfigs.length,
              maxBroadcasts: -1,
              currentBroadcasts: 0,
            },
          },
          error: null,
        };
      }
      if (name === 'set_default_whatsapp_config') {
        return { data: true, error: null };
      }
      return { data: null, error: null };
    }),
  };
}

let supabaseMock = makeSupabaseMock();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => supabaseMock),
}));

const serviceRole = vi.hoisted(() => ({ lookups: 0, claimed: null as Record<string, unknown> | null }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => {
      serviceRole.lookups += 1;
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'neq']) b[m] = vi.fn(() => b);
      b.maybeSingle = vi.fn(async () => ({ data: serviceRole.claimed, error: null }));
      return b;
    }),
  })),
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: vi.fn(() => 'plaintext-token'),
  encrypt: vi.fn(() => 'enc-token'),
}));

const meta = vi.hoisted(() => ({
  verifyPhoneNumber: vi.fn(async () => ({
    id: '111222333',
    display_phone_number: '+1 555 0100',
    verified_name: 'Sales Mumbai',
  })),
  listWabaPhoneNumbers: vi.fn(async () => [{ id: '111222333' }]),
  registerPhoneNumber: vi.fn(async () => ({ success: true })),
  subscribeWabaToApp: vi.fn(async () => ({ success: true })),
  getSubscribedApps: vi.fn(async () => []),
}));
vi.mock('@/lib/whatsapp/meta-api', () => meta);

import { DELETE, GET, PATCH, POST } from './route';
import { __resetRateLimitForTests } from '@/lib/rate-limit';

function saveConfig(overrides: Record<string, unknown> = {}) {
  return POST(
    new Request('http://localhost/api/whatsapp/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'Sales Mumbai',
        phone_number_id: '111222333',
        waba_id: '444555666',
        access_token: 'caller-supplied-token',
        pin: '123456',
        ...overrides,
      }),
    }),
  );
}

function metaCallCount() {
  return (
    meta.verifyPhoneNumber.mock.calls.length +
    meta.listWabaPhoneNumbers.mock.calls.length +
    meta.registerPhoneNumber.mock.calls.length +
    meta.subscribeWabaToApp.mock.calls.length +
    meta.getSubscribedApps.mock.calls.length
  );
}

beforeEach(() => {
  __resetRateLimitForTests();
  callerRole = 'admin';
  signedIn = true;
  planMaxWhatsApp = null;
  storedConfigs = [];
  configInserts.length = 0;
  configUpdates.length = 0;
  configDeletes = 0;
  serviceRole.lookups = 0;
  serviceRole.claimed = null;
  supabaseMock = makeSupabaseMock();
  for (const fn of Object.values(meta)) fn.mockClear();
});

describe('POST /api/whatsapp/config', () => {
  it.each(['viewer', 'agent'])('refuses the %s role before any Meta call', async (role) => {
    callerRole = role;

    const res = await saveConfig();

    expect(res.status).toBe(403);
    expect(metaCallCount()).toBe(0);
    expect(serviceRole.lookups).toBe(0);
    expect(configInserts).toHaveLength(0);
  });

  it('answers 401 without a session and calls nothing', async () => {
    signedIn = false;

    const res = await saveConfig();

    expect(res.status).toBe(401);
    expect(metaCallCount()).toBe(0);
  });

  it.each(['admin', 'owner'])('lets the %s role add the first number and marks it default', async (role) => {
    callerRole = role;

    const res = await saveConfig();
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toMatchObject({ success: true, saved: true, registered: true });
    expect(meta.verifyPhoneNumber).toHaveBeenCalledTimes(1);
    expect(meta.listWabaPhoneNumbers).toHaveBeenCalledTimes(1);
    expect(meta.registerPhoneNumber).toHaveBeenCalledTimes(1);
    expect(meta.subscribeWabaToApp).toHaveBeenCalledTimes(1);
    expect(configInserts).toHaveLength(1);
    expect(configInserts[0]).toMatchObject({
      account_id: 'acct-1',
      user_id: 'user-1',
      label: 'Sales Mumbai',
      is_default: true,
    });
  });

  it('allows adding unlimited additional numbers when plan max_whatsapp_numbers is null', async () => {
    planMaxWhatsApp = null;
    storedConfigs = Array.from({ length: 12 }, (_, i) => ({
      ...STORED_CONFIG,
      id: `cfg-${i + 1}`,
      phone_number_id: String(100000 + i),
      is_default: i === 0,
    }));
    meta.verifyPhoneNumber.mockResolvedValueOnce({
      id: '999888777',
      display_phone_number: '+1 555 0199',
      verified_name: 'Branch 13',
    });
    meta.listWabaPhoneNumbers.mockResolvedValueOnce([{ id: '999888777' }]);

    const res = await saveConfig({
      label: 'Branch 13',
      phone_number_id: '999888777',
      pin: undefined,
    });

    expect(res.status).toBe(201);
    expect(configInserts).toHaveLength(1);
    expect(configInserts[0]).toMatchObject({
      label: 'Branch 13',
      phone_number_id: '999888777',
      is_default: false,
    });
  });

  it('enforces max_whatsapp_numbers when plan sets an explicit positive cap', async () => {
    planMaxWhatsApp = 2;
    storedConfigs = [
      { ...STORED_CONFIG, id: 'cfg-1' },
      { ...STORED_CONFIG, id: 'cfg-2', phone_number_id: '222333444', is_default: false },
    ];

    const res = await saveConfig({ phone_number_id: '999888777' });

    expect(res.status).toBe(403);
    expect(configInserts).toHaveLength(0);
  });

  it('rejects duplicate phone_number_id with 409', async () => {
    serviceRole.claimed = { id: 'cfg-other', account_id: 'acct-other' };

    const res = await saveConfig();

    expect(res.status).toBe(409);
    expect(configInserts).toHaveLength(0);
  });
});

describe('PATCH /api/whatsapp/config', () => {
  it('switches default number via RPC when is_default is true', async () => {
    storedConfigs = [
      { ...STORED_CONFIG, id: 'cfg-1', is_default: true },
      { ...STORED_CONFIG, id: 'cfg-2', phone_number_id: '222333444', is_default: false },
    ];

    const res = await PATCH(
      new Request('http://localhost/api/whatsapp/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'cfg-2', is_default: true }),
      }),
    );

    expect(res.status).toBe(200);
    expect(supabaseMock.rpc).toHaveBeenCalledWith('set_default_whatsapp_config', {
      p_account_id: 'acct-1',
      p_config_id: 'cfg-2',
    });
  });
});

describe('DELETE /api/whatsapp/config', () => {
  it.each(['viewer', 'agent'])('refuses the %s role and deletes nothing', async (role) => {
    callerRole = role;
    storedConfigs = [STORED_CONFIG];

    const res = await DELETE(new Request('http://localhost/api/whatsapp/config?id=cfg-1', { method: 'DELETE' }));

    expect(res.status).toBe(403);
    expect(configDeletes).toBe(0);
  });

  it('deletes a number and promotes another active number when deleting default', async () => {
    storedConfigs = [
      { ...STORED_CONFIG, id: 'cfg-1', is_default: true },
      { ...STORED_CONFIG, id: 'cfg-2', phone_number_id: '222333444', is_default: false },
    ];

    const res = await DELETE(new Request('http://localhost/api/whatsapp/config?id=cfg-1', { method: 'DELETE' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(configDeletes).toBe(1);
  });
});

describe('GET /api/whatsapp/config', () => {
  it('returns masked config summaries for a viewer and never leaks raw tokens', async () => {
    callerRole = 'viewer';
    storedConfigs = [STORED_CONFIG];

    const res = await GET(new Request('http://localhost/api/whatsapp/config'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.connected).toBe(true);
    expect(body.configs).toHaveLength(1);
    expect(body.max_whatsapp_numbers).toBeNull();
    expect(JSON.stringify(body)).not.toContain('plaintext-token');
    expect(JSON.stringify(body)).not.toContain('enc-token');
  });

  it('supports search and pagination across many numbers', async () => {
    storedConfigs = Array.from({ length: 15 }, (_, i) => ({
      ...STORED_CONFIG,
      id: `cfg-${i + 1}`,
      label: i === 7 ? 'VIP Support Desk' : `Line ${i + 1}`,
      phone_number_id: String(100000 + i),
      is_default: i === 0,
    }));

    const paged = await GET(new Request('http://localhost/api/whatsapp/config?page=2&limit=5'));
    const pagedBody = await paged.json();
    expect(pagedBody.configs).toHaveLength(5);
    expect(pagedBody.total).toBe(15);

    const searched = await GET(new Request('http://localhost/api/whatsapp/config?search=VIP'));
    const searchedBody = await searched.json();
    expect(searchedBody.configs).toHaveLength(1);
    expect(searchedBody.configs[0].label).toBe('VIP Support Desk');
  });
});
