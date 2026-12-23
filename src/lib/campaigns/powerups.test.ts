import { describe, expect, it } from 'vitest';
import {
  assignAbVariant,
  computeAbStats,
  computeNextDripSendAt,
  formatDripDelay,
  hashToBucket,
  parseNfmReplyPayload,
  shouldStopEnrollmentOnReply,
} from './powerups';

describe('drip step scheduling & reply-stop logic', () => {
  const steps = [
    { step_order: 2, delay_minutes: 1440 },
    { step_order: 1, delay_minutes: 0 },
    { step_order: 3, delay_minutes: 4320 },
  ];

  it('computes step 1 immediately and subsequent steps relative to base time', () => {
    const base = new Date('2026-12-23T10:00:00.000Z');
    const first = computeNextDripSendAt(steps, 0, base);
    expect(first).toEqual({
      nextStepOrder: 1,
      nextSendAt: '2026-12-23T10:00:00.000Z',
    });

    const second = computeNextDripSendAt(steps, 1, base);
    expect(second).toEqual({
      nextStepOrder: 2,
      nextSendAt: '2026-12-24T10:00:00.000Z',
    });

    const third = computeNextDripSendAt(steps, 2, base);
    expect(third).toEqual({
      nextStepOrder: 3,
      nextSendAt: '2026-12-26T10:00:00.000Z',
    });

    expect(computeNextDripSendAt(steps, 3, base)).toBeNull();
  });

  it('formats human-readable drip delays', () => {
    expect(formatDripDelay(0)).toBe('Immediate');
    expect(formatDripDelay(45)).toBe('45m');
    expect(formatDripDelay(120)).toBe('2h');
    expect(formatDripDelay(1440)).toBe('Day 1');
    expect(formatDripDelay(4320)).toBe('Day 3');
  });

  it('stops only active enrollments when stopOnReply is enabled', () => {
    expect(shouldStopEnrollmentOnReply({ enrollmentStatus: 'active', stopOnReply: true })).toBe(true);
    expect(shouldStopEnrollmentOnReply({ enrollmentStatus: 'active', stopOnReply: false })).toBe(false);
    expect(shouldStopEnrollmentOnReply({ enrollmentStatus: 'completed', stopOnReply: true })).toBe(false);
    expect(shouldStopEnrollmentOnReply({ enrollmentStatus: 'cancelled', stopOnReply: true })).toBe(false);
  });
});

describe('deterministic A/B split distribution', () => {
  it('assigns identical variant for the same broadcastSeed and contactKey', () => {
    const a1 = assignAbVariant({
      contactKey: '+919876543210',
      broadcastSeed: 'bc-123',
      splitPercent: 50,
      abTestEnabled: true,
    });
    const a2 = assignAbVariant({
      contactKey: '+919876543210',
      broadcastSeed: 'bc-123',
      splitPercent: 50,
      abTestEnabled: true,
    });
    expect(a1).toBe(a2);
    expect(hashToBucket('bc-123:+919876543210')).toBeGreaterThanOrEqual(0);
    expect(hashToBucket('bc-123:+919876543210')).toBeLessThan(100);
  });

  it('always assigns variant A when A/B testing is disabled', () => {
    for (let i = 0; i < 20; i++) {
      expect(
        assignAbVariant({
          contactKey: `contact-${i}`,
          broadcastSeed: 'bc-1',
          splitPercent: 50,
          abTestEnabled: false,
        }),
      ).toBe('A');
    }
  });

  it('splits a large sample reasonably close to target splitPercent', () => {
    let countA = 0;
    const total = 1000;
    for (let i = 0; i < total; i++) {
      const v = assignAbVariant({
        contactKey: `phone-${i}`,
        broadcastSeed: 'bc-split-test',
        splitPercent: 70,
        abTestEnabled: true,
      });
      if (v === 'A') countA++;
    }
    expect(countA).toBeGreaterThan(620);
    expect(countA).toBeLessThan(780);
  });
});

describe('A/B stats & winner calculation', () => {
  it('picks winner by replyRate first, then readRate, else tie', () => {
    const replyWin = computeAbStats([
      { ab_variant: 'A', status: 'read', replied_at: null },
      { ab_variant: 'A', status: 'delivered', replied_at: null },
      { ab_variant: 'B', status: 'replied', replied_at: '2026-12-23T10:00:00Z' },
      { ab_variant: 'B', status: 'sent', replied_at: null },
    ]);
    expect(replyWin.variantA.readRate).toBe(50);
    expect(replyWin.variantA.replyRate).toBe(0);
    expect(replyWin.variantB.replyRate).toBe(50);
    expect(replyWin.winner).toBe('B');

    const readTieBreak = computeAbStats([
      { ab_variant: 'A', status: 'read', replied_at: null },
      { ab_variant: 'B', status: 'delivered', replied_at: null },
    ]);
    expect(readTieBreak.winner).toBe('A');

    const exactTie = computeAbStats([
      { ab_variant: 'A', status: 'read', replied_at: null },
      { ab_variant: 'B', status: 'read', replied_at: null },
    ]);
    expect(exactTie.winner).toBe('tie');
  });

  it('tracks failed recipients without inflating sent denominator', () => {
    const stats = computeAbStats([
      { ab_variant: 'A', status: 'failed' },
      { ab_variant: 'A', status: 'sent' },
      { ab_variant: 'A', status: 'read' },
    ]);
    expect(stats.variantA.total).toBe(3);
    expect(stats.variantA.failed).toBe(1);
    expect(stats.variantA.sent).toBe(2);
    expect(stats.variantA.readRate).toBe(50);
  });
});

describe('Meta WhatsApp Flows nfm_reply parsing', () => {
  it('parses valid JSON response_json and extracts metaFlowId from flow_token', () => {
    const parsed = parseNfmReplyPayload({
      body: 'Booking Form',
      response_json: JSON.stringify({
        flow_token: '987654321:conv-abc',
        customer_name: 'Priya',
        preferred_slot: '10:00 AM',
      }),
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.metaFlowId).toBe('987654321');
    expect(parsed?.responseJson.customer_name).toBe('Priya');
    expect(parsed?.summaryText).toContain('Booking Form');
    expect(parsed?.summaryText).toContain('customer name: Priya');
    expect(parsed?.summaryText).not.toContain('flow_token');
  });

  it('falls back safely on malformed JSON and handles object payloads', () => {
    const malformed = parseNfmReplyPayload({
      response_json: '{bad json',
    });
    expect(malformed?.metaFlowId).toBeNull();
    expect(malformed?.responseJson).toEqual({ raw: '{bad json' });

    const objPayload = parseNfmReplyPayload({
      response_json: { flow_token: 'flow123:conv1', city: 'Mumbai' },
    });
    expect(objPayload?.metaFlowId).toBe('flow123');
    expect(objPayload?.summaryText).toContain('city: Mumbai');

    expect(parseNfmReplyPayload(null)).toBeNull();
  });
});
