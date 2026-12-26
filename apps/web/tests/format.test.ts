import { describe, expect, it } from 'vitest';

import { toMarkdown } from '~/lib/export';
import { explainRule, formatBytes, formatTime, initials, mediaKind } from '~/lib/format';
import { toTurns } from '~/lib/hooks/use-chat';

import { citation } from './helpers';

describe('format', () => {
  it('writes times, sizes and names for people', () => {
    expect([formatTime(754), formatTime(4), formatTime(3754)]).toEqual(['12:34', '00:04', '1:02:34']);
    expect([formatBytes(0), formatBytes(2048), formatBytes(1_572_864)]).toEqual(['0 B', '2 KB', '1.5 MB']);
    expect(initials('Nora Jane Quinn')).toBe('NJ');
    expect(mediaKind('audio/mpeg')).toBe('Audio');
  });

  it('explains each access rule', () => {
    expect(explainRule('owner', 'Ada')).toBe('Your own document');
    expect(explainRule('reports_to_you', 'Ada')).toContain('who reports to you');
    expect(explainRule('shared_from_above', 'Ada')).toContain('who is above you');
  });
});

describe('conversation export', () => {
  const base = { created_at: '2026-12-01T09:00:00Z', timings: {} };
  const turns = toTurns([
    { ...base, id: 1, role: 'user', content: 'What is the limit?', outcome: null, citations: [] },
    { ...base, id: 2, role: 'assistant', content: '40 [1].', outcome: 'answered', citations: [citation(1)] },
    { ...base, id: 3, role: 'user', content: 'And then?', outcome: null, citations: [] },
  ]);

  it('pairs questions with answers and marks an unanswered one as stopped', () => {
    expect(turns.map((turn) => [turn.question, turn.outcome])).toEqual([
      ['What is the limit?', 'answered'],
      ['And then?', 'stopped'],
    ]);
  });

  it('lists the sources with their place and scope', () => {
    expect(toMarkdown(turns.slice(0, 1))).toBe(
      '## What is the limit?\n\n40 [1].\n\nSources:\n\n1. Document 1, Page 3 (Team)\n',
    );
  });
});
