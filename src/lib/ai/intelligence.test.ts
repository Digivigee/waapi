import { describe, expect, it } from 'vitest';
import {
  extractJsonObject,
  hasExistingOpenDeal,
  parseDealCandidateResponse,
  parseLeadScoreResponse,
  parseSummaryResponse,
  scoreToTemperature,
  shouldTriggerAutoScore,
} from './intelligence';

describe('scoreToTemperature', () => {
  it('maps 0-100 scores to hot/warm/cold deterministically', () => {
    expect(scoreToTemperature(100)).toBe('hot');
    expect(scoreToTemperature(75)).toBe('hot');
    expect(scoreToTemperature(74)).toBe('warm');
    expect(scoreToTemperature(40)).toBe('warm');
    expect(scoreToTemperature(39)).toBe('cold');
    expect(scoreToTemperature(0)).toBe('cold');
    expect(scoreToTemperature(-10)).toBe('cold');
    expect(scoreToTemperature(150)).toBe('hot');
  });
});

describe('extractJsonObject', () => {
  it('parses raw JSON, markdown fenced JSON, and chatter-wrapped JSON', () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('```json\n{"score":88}\n```')).toEqual({ score: 88 });
    expect(extractJsonObject('Here is the result:\n{"ok":true}\nHope this helps!')).toEqual({
      ok: true,
    });
    expect(extractJsonObject('not json at all')).toBeNull();
  });
});

describe('parseSummaryResponse', () => {
  it('parses valid summary JSON', () => {
    const res = parseSummaryResponse(
      JSON.stringify({
        summary: 'Customer wants pricing for 50 units.',
        nextAction: 'Send wholesale quotation.',
        sentiment: 'positive',
      }),
    );
    expect(res).toEqual({
      summary: 'Customer wants pricing for 50 units.',
      nextAction: 'Send wholesale quotation.',
      sentiment: 'positive',
    });
  });

  it('falls back safely on malformed LLM output', () => {
    const res = parseSummaryResponse('Customer asked about delivery timeline next week.');
    expect(res.summary).toContain('delivery timeline');
    expect(res.sentiment).toBe('neutral');
    expect(res.nextAction.length).toBeGreaterThan(0);
  });
});

describe('parseLeadScoreResponse', () => {
  it('clamps score and enforces temperature bucket matching score', () => {
    const res = parseLeadScoreResponse(
      JSON.stringify({
        score: 82,
        temperature: 'cold', // intentionally wrong; parser enforces bucket
        sentiment: 'positive',
        reason: 'Asked for invoice and bulk discount.',
        shouldAutoTag: true,
      }),
    );
    expect(res.score).toBe(82);
    expect(res.temperature).toBe('hot');
    expect(res.sentiment).toBe('positive');
    expect(res.shouldAutoTag).toBe(true);
  });

  it('returns safe fallback on malformed LLM output', () => {
    const res = parseLeadScoreResponse('broken output');
    expect(res.score).toBe(40);
    expect(res.temperature).toBe('warm');
    expect(res.shouldAutoTag).toBe(false);
  });
});

describe('parseDealCandidateResponse', () => {
  const stages = [
    { id: 'st-1', name: 'New Lead' },
    { id: 'st-2', name: 'Proposal Sent' },
  ];

  it('keeps valid stageId and numeric value', () => {
    const res = parseDealCandidateResponse(
      JSON.stringify({
        shouldCreateDeal: true,
        title: 'Bulk Order 50 Units',
        estimatedValue: 25000,
        currency: 'inr',
        stageId: 'st-2',
        summary: 'Ready to buy pending GST quote.',
        confidence: 91,
      }),
      stages,
      'INR',
    );
    expect(res).toEqual({
      shouldCreateDeal: true,
      title: 'Bulk Order 50 Units',
      estimatedValue: 25000,
      currency: 'INR',
      stageId: 'st-2',
      summary: 'Ready to buy pending GST quote.',
      confidence: 91,
    });
  });

  it('falls back to first stage when LLM returns an unknown stageId or malformed output', () => {
    const badStage = parseDealCandidateResponse(
      JSON.stringify({ shouldCreateDeal: true, title: 'Inquiry', stageId: 'nonexistent' }),
      stages,
      'INR',
    );
    expect(badStage.stageId).toBe('st-1');

    const malformed = parseDealCandidateResponse('not valid json', stages, 'INR');
    expect(malformed.shouldCreateDeal).toBe(false);
    expect(malformed.stageId).toBe('st-1');
    expect(malformed.confidence).toBe(0);
  });
});

describe('hasExistingOpenDeal', () => {
  it('prevents duplicates when an open/won deal exists, ignores lost/cancelled', () => {
    expect(
      hasExistingOpenDeal([{ conversation_id: 'c1', status: 'open' }], 'c1'),
    ).toBe(true);
    expect(
      hasExistingOpenDeal([{ conversation_id: 'c1', status: 'lost' }], 'c1'),
    ).toBe(false);
    expect(
      hasExistingOpenDeal([{ conversation_id: 'c2', status: 'open' }], 'c1'),
    ).toBe(false);
  });
});

describe('shouldTriggerAutoScore', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('skips short greetings and respects cooldown window', () => {
    expect(shouldTriggerAutoScore({ inboundText: 'hi', now })).toBe(false);
    expect(shouldTriggerAutoScore({ inboundText: 'ok', now })).toBe(false);
    expect(shouldTriggerAutoScore({ inboundText: 'thanks', now })).toBe(false);
    expect(
      shouldTriggerAutoScore({
        inboundText: 'Can you share pricing for 50 units today?',
        leadScoredAt: '2026-12-22T11:55:00Z',
        cooldownMinutes: 10,
        now,
      }),
    ).toBe(false);
    expect(
      shouldTriggerAutoScore({
        inboundText: 'Can you share pricing for 50 units today?',
        leadScoredAt: '2026-12-22T11:30:00Z',
        cooldownMinutes: 10,
        now,
      }),
    ).toBe(true);
  });
});
