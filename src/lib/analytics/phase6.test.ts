import { describe, expect, it } from 'vitest';
import {
  buildWaMeUrl,
  computeAgentLeaderboard,
  computeCtwaRoi,
  computeDigestPeriod,
  escapeCsvCell,
  generateWidgetSlug,
  parseCtwaReferral,
  rowsToCsv,
  sanitizeWaPhone,
  slugifyWidgetName,
} from './phase6';

describe('widget slug generation & wa.me sanitization', () => {
  it('slugifies widget names safely', () => {
    expect(slugifyWidgetName('Sales & Support (Mumbai)!')).toBe('sales-support-mumbai');
    expect(slugifyWidgetName('   ')).toBe('chat');
    expect(generateWidgetSlug('Main Site', 'abc12')).toBe('main-site-abc12');
  });

  it('sanitizes phone numbers and builds encoded wa.me URLs', () => {
    expect(sanitizeWaPhone('+91 98765-43210')).toBe('919876543210');
    expect(buildWaMeUrl('+91 98765-43210', 'Hi! I need info & pricing')).toBe(
      'https://wa.me/919876543210?text=Hi!%20I%20need%20info%20%26%20pricing',
    );
    expect(buildWaMeUrl('+1 (555) 010-9999', '  ')).toBe('https://wa.me/15550109999');
  });
});

describe('CTWA referral payload parsing', () => {
  it('parses valid Meta CTWA referral payloads', () => {
    const now = new Date('2026-12-23T01:00:00.000Z');
    const parsed = parseCtwaReferral(
      {
        source_type: 'ad',
        source_id: '1202012345',
        headline: '50% Off Annual Plan',
        body: 'Message us on WhatsApp now',
        ctwa_clid: 'clid_abc123',
        source_url: 'https://fb.me/xyz',
      },
      now,
    );
    expect(parsed).toEqual({
      leadSource: 'ctwa_ad',
      ctwaClid: 'clid_abc123',
      adSourceId: '1202012345',
      adHeadline: '50% Off Annual Plan',
      adBody: 'Message us on WhatsApp now',
      adSourceUrl: 'https://fb.me/xyz',
      adReferredAt: '2026-12-23T01:00:00.000Z',
    });
  });

  it('returns null for empty or non-referral objects', () => {
    expect(parseCtwaReferral(null)).toBeNull();
    expect(parseCtwaReferral({})).toBeNull();
    expect(parseCtwaReferral({ source_id: '   ' })).toBeNull();
  });
});

describe('CSV formula-injection escaping', () => {
  it('prefixes dangerous spreadsheet formula chars with apostrophe and quotes values', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(escapeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCsvCell('-cmd')).toBe('"\'-cmd"');
    expect(escapeCsvCell('@evil')).toBe('"\'@evil"');
    expect(escapeCsvCell('Hello "World"')).toBe('"Hello ""World"""');
    expect(escapeCsvCell(null)).toBe('""');
  });

  it('builds UTF-8 BOM CSV with CRLF line endings', () => {
    const csv = rowsToCsv(['Name', 'Formula'], [['Alice', '=1+1']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Name","Formula"\r\n"Alice","\'=1+1"');
  });
});

describe('agent performance leaderboard math', () => {
  it('ranks agents by won revenue, deals won, resolved count and handles null timestamps', () => {
    const rows = computeAgentLeaderboard({
      members: [
        { user_id: 'u1', full_name: 'Asha' },
        { user_id: 'u2', full_name: 'Rohan' },
        { user_id: 'u3', full_name: 'Meera' },
      ],
      conversations: [
        {
          assigned_to: 'u1',
          status: 'closed',
          first_inbound_at: '2026-12-22T10:00:00Z',
          first_agent_reply_at: '2026-12-22T10:10:00Z',
          sla_breached: false,
          csat_score: 5,
        },
        {
          assigned_to: 'u1',
          status: 'open',
          first_inbound_at: null,
          first_agent_reply_at: null,
          sla_breached: true,
          csat_score: 4,
        },
        {
          assigned_to: 'u2',
          status: 'closed',
          first_inbound_at: '2026-12-22T10:00:00Z',
          first_agent_reply_at: '2026-12-22T10:30:00Z',
          sla_breached: false,
          csat_score: null,
        },
      ],
      deals: [
        { owner_id: 'u1', status: 'won', value: 1500 },
        { owner_id: 'u2', status: 'won', value: 5000 },
        { owner_id: 'u2', status: 'open', value: 9000 },
      ],
    });

    expect(rows[0].name).toBe('Rohan');
    expect(rows[0].wonRevenue).toBe(5000);
    expect(rows[0].avgFirstResponseMinutes).toBe(30);
    expect(rows[0].avgCsat).toBeNull();

    expect(rows[1].name).toBe('Asha');
    expect(rows[1].chatsHandled).toBe(2);
    expect(rows[1].resolvedCount).toBe(1);
    expect(rows[1].slaBreaches).toBe(1);
    expect(rows[1].avgFirstResponseMinutes).toBe(10);
    expect(rows[1].avgCsat).toBe(4.5);

    expect(rows[2].name).toBe('Meera');
    expect(rows[2].avgFirstResponseMinutes).toBeNull();
  });
});

describe('CTWA ROI and digest period bounds', () => {
  it('computes ad-level leads, hot leads, won deals, revenue, and conversion %', () => {
    const ads = computeCtwaRoi(
      [
        { id: 'c1', contact_id: 'p1', lead_source: 'ctwa_ad', ad_source_id: 'ad-1', ad_headline: 'Diwali Sale', lead_temperature: 'hot' },
        { id: 'c2', contact_id: 'p2', lead_source: 'ctwa_ad', ad_source_id: 'ad-1', ad_headline: 'Diwali Sale', lead_temperature: 'warm' },
      ],
      [
        { conversation_id: 'c1', status: 'won', value: 2500 },
        { conversation_id: 'c2', status: 'open', value: 1000 },
      ],
    );
    expect(ads).toHaveLength(1);
    expect(ads[0]).toMatchObject({
      adSourceId: 'ad-1',
      headline: 'Diwali Sale',
      leadsCount: 2,
      hotLeads: 1,
      wonDeals: 1,
      wonRevenue: 2500,
      conversionRate: 50,
    });
  });

  it('computes UTC daily and weekly digest windows', () => {
    const now = new Date('2026-12-23T14:30:00.000Z');
    const daily = computeDigestPeriod('daily', now);
    expect(daily.start.toISOString()).toBe('2026-12-22T00:00:00.000Z');
    expect(daily.end.toISOString()).toBe('2026-12-23T00:00:00.000Z');

    const weekly = computeDigestPeriod('weekly', now);
    expect(weekly.start.toISOString()).toBe('2026-12-16T00:00:00.000Z');
    expect(weekly.end.toISOString()).toBe('2026-12-23T00:00:00.000Z');
  });
});
