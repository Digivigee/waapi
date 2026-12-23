import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  formatGoogleReviewMessage,
  formatPaymentLinkMessage,
  hasAppointmentOverlap,
  isIntegrationReady,
  isValidProvider,
  normalizeInboundLeadPayload,
  parseMetaOmnichannelEvents,
  verifyRazorpaySignature,
} from './phase8';

describe('Razorpay HMAC-SHA256 signature verification', () => {
  it('accepts a valid HMAC-SHA256 signature and rejects tampered payloads', () => {
    const secret = 'rzp_wh_secret_123';
    const rawBody = JSON.stringify({ event: 'payment_link.paid', id: 'plink_1' });
    const sig = createHmac('sha256', secret).update(rawBody).digest('hex');

    expect(verifyRazorpaySignature({ rawBody, signature: sig, secret })).toBe(true);
    expect(verifyRazorpaySignature({ rawBody: rawBody + ' ', signature: sig, secret })).toBe(false);
    expect(verifyRazorpaySignature({ rawBody, signature: 'bad', secret })).toBe(false);
    expect(verifyRazorpaySignature({ rawBody, signature: sig, secret: '' })).toBe(false);
  });
});

describe('inbound lead payload normalization', () => {
  it('normalizes Google Sheets flat JSON rows', () => {
    const lead = normalizeInboundLeadPayload('google_sheets', {
      full_name: 'Aarav Patel',
      phone: '919876543210',
      email: 'aarav@example.com',
      message: 'Interested in demo',
    });
    expect(lead).toEqual({
      externalLeadId: null,
      name: 'Aarav Patel',
      phone: '+919876543210',
      email: 'aarav@example.com',
      source: 'google_sheets',
      notes: 'Interested in demo',
    });
  });

  it('normalizes Meta Lead Ads field_data and nested webhook envelopes', () => {
    const lead = normalizeInboundLeadPayload('meta_lead_ads', {
      entry: [
        {
          changes: [
            {
              value: {
                leadgen_id: 'lg_999',
                field_data: [
                  { name: 'full_name', values: ['Neha Shah'] },
                  { name: 'phone_number', values: ['+919988776655'] },
                  { name: 'email', values: ['neha@example.com'] },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(lead).toMatchObject({
      externalLeadId: 'lg_999',
      name: 'Neha Shah',
      phone: '+919988776655',
      email: 'neha@example.com',
      source: 'meta_lead_ads',
    });
  });

  it('rejects lead payloads without a usable phone number', () => {
    expect(normalizeInboundLeadPayload('google_sheets', { name: 'No Phone' })).toBeNull();
    expect(normalizeInboundLeadPayload('google_sheets', { phone: '123' })).toBeNull();
  });
});

describe('appointment overlap detection', () => {
  const existing = [
    {
      id: 'a1',
      start_at: '2026-12-24T10:00:00.000Z',
      end_at: '2026-12-24T10:30:00.000Z',
      status: 'confirmed',
      assigned_to: 'agent-1',
    },
    {
      id: 'a2',
      start_at: '2026-12-24T11:00:00.000Z',
      end_at: '2026-12-24T11:30:00.000Z',
      status: 'cancelled',
      assigned_to: 'agent-1',
    },
  ];

  it('detects overlapping slots for the same assignee and ignores cancelled slots or adjacent boundaries', () => {
    expect(
      hasAppointmentOverlap(
        { start_at: '2026-12-24T10:15:00.000Z', end_at: '2026-12-24T10:45:00.000Z', assigned_to: 'agent-1' },
        existing,
      ),
    ).toBe(true);

    // Adjacent boundary does not overlap
    expect(
      hasAppointmentOverlap(
        { start_at: '2026-12-24T10:30:00.000Z', end_at: '2026-12-24T11:00:00.000Z', assigned_to: 'agent-1' },
        existing,
      ),
    ).toBe(false);

    // Cancelled appointment does not block
    expect(
      hasAppointmentOverlap(
        { start_at: '2026-12-24T11:00:00.000Z', end_at: '2026-12-24T11:30:00.000Z', assigned_to: 'agent-1' },
        existing,
      ),
    ).toBe(false);

    // Different assignee does not conflict
    expect(
      hasAppointmentOverlap(
        { start_at: '2026-12-24T10:15:00.000Z', end_at: '2026-12-24T10:45:00.000Z', assigned_to: 'agent-2' },
        existing,
      ),
    ).toBe(false);
  });
});

describe('Meta omnichannel webhook parsing', () => {
  it('parses Instagram DM and Messenger messages and ignores echo events', () => {
    const events = parseMetaOmnichannelEvents({
      object: 'instagram',
      entry: [
        {
          id: 'ig_page_1',
          messaging: [
            {
              sender: { id: 'user_42' },
              timestamp: 1735000000000,
              message: { mid: 'mid_1', text: 'Price please?' },
            },
            {
              sender: { id: 'ig_page_1' },
              timestamp: 1735000001000,
              message: { mid: 'mid_echo', text: 'echo', is_echo: true },
            },
          ],
        },
      ],
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      channel: 'instagram',
      pageId: 'ig_page_1',
      senderId: 'user_42',
      messageId: 'mid_1',
      text: 'Price please?',
    });
  });
});

describe('graceful disabled-integration guards & formatting', () => {
  it('validates providers and checks enabled/credentials state safely', () => {
    expect(isValidProvider('razorpay')).toBe(true);
    expect(isValidProvider('unknown')).toBe(false);

    expect(isIntegrationReady(null)).toBe(false);
    expect(isIntegrationReady({ is_enabled: false, credentials_encrypted: 'abc' })).toBe(false);
    expect(
      isIntegrationReady({ is_enabled: true, credentials_encrypted: null }, { requireCredentials: true }),
    ).toBe(false);
    expect(
      isIntegrationReady({ is_enabled: true, credentials_encrypted: 'enc' }, { requireCredentials: true }),
    ).toBe(true);

    expect(formatPaymentLinkMessage({ label: 'ORD-1', amount: 500, url: 'https://rzp.io/i/abc' })).toContain(
      'https://rzp.io/i/abc',
    );
    expect(formatGoogleReviewMessage({ businessName: 'Acme', reviewUrl: 'https://g.page/r/x' })).toContain(
      'Acme',
    );
  });
});
