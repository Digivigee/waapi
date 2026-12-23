import { describe, expect, it } from 'vitest';
import type { Conversation } from '@/types';
import {
  DEFAULT_BUSINESS_HOURS_SCHEDULE,
  computeSlaState,
  isOooCooldownExpired,
  isSlaOverdue,
  isWithinBusinessHours,
  parseCsatReply,
  parseMentionTokens,
  pickNextRoundRobinAgent,
  resolveMentionedMembers,
  validateScheduledMessageInput,
} from './productivity';
import { applyInboxFilter, parseInboxFilter } from './inbox-filters';

describe('isWithinBusinessHours', () => {
  it('evaluates Asia/Kolkata (+05:30) correctly for a UTC timestamp', () => {
    // 2026-12-22 is Tuesday.
    // 04:00 UTC = 09:30 IST (inside 09:00-19:00)
    expect(
      isWithinBusinessHours(
        DEFAULT_BUSINESS_HOURS_SCHEDULE,
        'Asia/Kolkata',
        new Date('2026-12-22T04:00:00Z'),
      ),
    ).toBe(true);

    // 14:00 UTC = 19:30 IST (after 19:00)
    expect(
      isWithinBusinessHours(
        DEFAULT_BUSINESS_HOURS_SCHEDULE,
        'Asia/Kolkata',
        new Date('2026-12-22T14:00:00Z'),
      ),
    ).toBe(false);
  });

  it('respects America/New_York timezone difference on the same UTC instant', () => {
    // 2026-12-22 14:00 UTC = 09:00 EST (open in NY, closed in IST)
    const instant = new Date('2026-12-22T14:00:00Z');
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS_SCHEDULE, 'America/New_York', instant)).toBe(true);
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS_SCHEDULE, 'Asia/Kolkata', instant)).toBe(false);
  });

  it('returns false on disabled weekend days', () => {
    // 2026-12-26 is Saturday (disabled in default schedule)
    expect(
      isWithinBusinessHours(
        DEFAULT_BUSINESS_HOURS_SCHEDULE,
        'Asia/Kolkata',
        new Date('2026-12-26T06:00:00Z'),
      ),
    ).toBe(false);
  });

  it('supports overnight shifts crossing midnight', () => {
    const overnight = {
      ...DEFAULT_BUSINESS_HOURS_SCHEDULE,
      tue: { enabled: true, start: '22:00', end: '06:00' },
    };
    // 2026-12-22 23:30 IST (18:00 UTC) -> open
    expect(isWithinBusinessHours(overnight, 'Asia/Kolkata', new Date('2026-12-22T18:00:00Z'))).toBe(true);
    // 2026-12-22 02:00 IST (2026-12-21T20:30 UTC) -> open
    expect(isWithinBusinessHours(overnight, 'Asia/Kolkata', new Date('2026-12-21T20:30:00Z'))).toBe(true);
    // 2026-12-22 12:00 IST (06:30 UTC) -> closed
    expect(isWithinBusinessHours(overnight, 'Asia/Kolkata', new Date('2026-12-22T06:30:00Z'))).toBe(false);
  });

  it('falls back safely when timezone is invalid', () => {
    expect(
      isWithinBusinessHours(
        DEFAULT_BUSINESS_HOURS_SCHEDULE,
        'Invalid/Zone',
        new Date('2026-12-22T04:00:00Z'),
      ),
    ).toBe(true);
  });
});

describe('isOooCooldownExpired', () => {
  it('expires when never sent or older than cooldown hours', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    expect(isOooCooldownExpired(null, 12, now)).toBe(true);
    expect(isOooCooldownExpired('2026-12-21T23:59:59Z', 12, now)).toBe(true);
    expect(isOooCooldownExpired('2026-12-22T06:00:00Z', 12, now)).toBe(false);
  });
});

describe('pickNextRoundRobinAgent', () => {
  const candidates = [
    { user_id: 'u1', role: 'owner', created_at: '2026-01-01T00:00:00Z' },
    { user_id: 'u2', role: 'agent', created_at: '2026-01-02T00:00:00Z' },
    { user_id: 'u3', role: 'viewer', created_at: '2026-01-03T00:00:00Z' },
    { user_id: 'u4', role: 'agent', created_at: '2026-01-04T00:00:00Z' },
  ];

  it('skips viewers and rotates through eligible members', () => {
    expect(pickNextRoundRobinAgent({ candidates, lastAssignedUserId: null })).toBe('u1');
    expect(pickNextRoundRobinAgent({ candidates, lastAssignedUserId: 'u1' })).toBe('u2');
    expect(pickNextRoundRobinAgent({ candidates, lastAssignedUserId: 'u2' })).toBe('u4');
    expect(pickNextRoundRobinAgent({ candidates, lastAssignedUserId: 'u4' })).toBe('u1');
  });

  it('prefers online non-viewer members when presence is available', () => {
    const onlineUserIds = new Set(['u2', 'u3', 'u4']); // u3 is viewer so skipped
    expect(
      pickNextRoundRobinAgent({ candidates, onlineUserIds, lastAssignedUserId: 'u2' }),
    ).toBe('u4');
    expect(
      pickNextRoundRobinAgent({ candidates, onlineUserIds, lastAssignedUserId: 'u4' }),
    ).toBe('u2');
  });

  it('returns null when only viewers exist', () => {
    expect(pickNextRoundRobinAgent({ candidates: [{ user_id: 'v1', role: 'viewer' }] })).toBeNull();
  });
});

describe('parseCsatReply', () => {
  it('parses interactive button/list reply ids csat_1..csat_5', () => {
    expect(parseCsatReply({ interactiveReplyId: 'csat_5' })).toBe(5);
    expect(parseCsatReply({ interactiveReplyId: 'CSAT_1' })).toBe(1);
    expect(parseCsatReply({ interactiveReplyId: 'csat_6' })).toBeNull();
  });

  it('parses plain-text ratings 1–5 and ignores unrelated messages', () => {
    expect(parseCsatReply({ text: '4' })).toBe(4);
    expect(parseCsatReply({ text: '5/5' })).toBe(5);
    expect(parseCsatReply({ text: '3 stars' })).toBe(3);
    expect(parseCsatReply({ text: 'Rating: 2' })).toBe(2);
    expect(parseCsatReply({ text: '0' })).toBeNull();
    expect(parseCsatReply({ text: '6' })).toBeNull();
    expect(parseCsatReply({ text: 'I ordered 2 items yesterday' })).toBeNull();
  });
});

describe('@mention parsing and matching', () => {
  const members = [
    { user_id: 'm1', full_name: 'Aarav Shah', email: 'aarav@raas.test' },
    { user_id: 'm2', full_name: 'Priya Nair', email: 'priya.nair@raas.test' },
    { user_id: 'm3', full_name: null, email: 'ops@raas.test' },
  ];

  it('extracts unique normalized @mention tokens', () => {
    expect(parseMentionTokens('Looping in @aarav.shah, @priya@raas.test and @aarav.shah!')).toEqual([
      'aarav.shah',
      'priya@raas.test',
    ]);
  });

  it('resolves members by handle, first name, or email and excludes the author', () => {
    const matched = resolveMentionedMembers(
      'Hey @aarav, @priya.nair@raas.test and @ops please check this.',
      members,
      'm1',
    );
    expect(matched.map((m) => m.user_id)).toEqual(['m2', 'm3']);
  });
});

describe('validateScheduledMessageInput', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('accepts a valid future text message', () => {
    const res = validateScheduledMessageInput(
      {
        conversation_id: 'conv-1',
        message_type: 'text',
        body: 'Friendly reminder!',
        scheduled_for: '2026-12-22T15:00:00Z',
      },
      now,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.message_type).toBe('text');
      expect(res.value.body).toBe('Friendly reminder!');
    }
  });

  it('accepts a valid template message with params', () => {
    const res = validateScheduledMessageInput(
      {
        conversation_id: 'conv-1',
        message_type: 'template',
        template_name: 'follow_up',
        template_params: ['A123'],
        scheduled_for: '2026-12-23T12:00:00Z',
      },
      now,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.template_name).toBe('follow_up');
      expect(res.value.template_params).toEqual(['A123']);
    }
  });

  it('rejects empty text, past timestamps, and >90-day horizon', () => {
    expect(
      validateScheduledMessageInput(
        { conversation_id: 'c1', message_type: 'text', body: '  ', scheduled_for: '2026-12-22T15:00:00Z' },
        now,
      ).ok,
    ).toBe(false);
    expect(
      validateScheduledMessageInput(
        { conversation_id: 'c1', message_type: 'text', body: 'hi', scheduled_for: '2026-12-22T11:59:00Z' },
        now,
      ).ok,
    ).toBe(false);
    expect(
      validateScheduledMessageInput(
        { conversation_id: 'c1', message_type: 'text', body: 'hi', scheduled_for: '2027-06-01T00:00:00Z' },
        now,
      ).ok,
    ).toBe(false);
  });
});

describe('SLA state and inbox filter', () => {
  const baseConv: Conversation = {
    id: 'c1',
    user_id: 'u1',
    contact_id: 'ct1',
    status: 'open',
    unread_count: 0,
    created_at: '2026-12-22T10:00:00Z',
    updated_at: '2026-12-22T10:00:00Z',
  };
  const nowMs = new Date('2026-12-22T12:00:00Z').getTime();

  it('distinguishes ok, warning (<=5m), breached, and replied conversations', () => {
    expect(computeSlaState({ ...baseConv, sla_due_at: '2026-12-22T12:20:00Z' }, nowMs).status).toBe('ok');
    expect(computeSlaState({ ...baseConv, sla_due_at: '2026-12-22T12:04:00Z' }, nowMs).status).toBe('warning');
    expect(computeSlaState({ ...baseConv, sla_due_at: '2026-12-22T11:50:00Z' }, nowMs).status).toBe('breached');
    expect(
      computeSlaState(
        { ...baseConv, sla_due_at: '2026-12-22T11:50:00Z', first_agent_reply_at: '2026-12-22T11:55:00Z' },
        nowMs,
      ).status,
    ).toBe('none');
  });

  it('filters sla_overdue accurately via applyInboxFilter', () => {
    expect(parseInboxFilter('sla_overdue')).toBe('sla_overdue');
    const overdue = { ...baseConv, id: 'overdue', sla_due_at: '2026-12-22T11:50:00Z' };
    const healthy = { ...baseConv, id: 'healthy', sla_due_at: '2026-12-22T12:30:00Z' };
    const closed = { ...baseConv, id: 'closed', status: 'closed' as const, sla_breached: true };
    expect(isSlaOverdue(overdue, nowMs)).toBe(true);
    expect(isSlaOverdue(closed, nowMs)).toBe(false);
    expect(applyInboxFilter([healthy, overdue, closed], 'sla_overdue', nowMs).map((c) => c.id)).toEqual([
      'overdue',
    ]);
  });
});
