import { describe, expect, it } from 'vitest';

import { citationsLast, claimOf, momentOf, rangesOf, readable, supportingSentence } from '~/lib/evidence';

import { citation } from './helpers';

const PASSAGE =
  'Lock your screen when you leave. Report a lost laptop or phone to the security desk within one hour. ' +
  'The desk answers at any time.';

describe('citationsLast', () => {
  it('moves source numbers behind the punctuation and leaves other text alone', () => {
    expect(citationsLast('It is 95 Nm [1]. Test it [2][3], then stop [4]')).toBe(
      'It is 95 Nm.[1] Test it,[2][3] then stop [4]',
    );
    expect(citationsLast('Read `limits[1].max` first [2].')).toBe('Read `limits[1].max` first.[2]');
  });
});

describe('claimOf', () => {
  it('returns only the statements that point to the source', () => {
    expect(claimOf('The limit is 1.5 kN [1]. Test it weekly [2]. Then log it [1].', 1)).toBe(
      'The limit is 1.5 kN. Then log it.',
    );
  });
});

describe('supportingSentence', () => {
  it('finds the sentence that shares the most telling words', () => {
    expect(supportingSentence(PASSAGE, 'You have one hour to report a lost phone.')).toBe(
      'Report a lost laptop or phone to the security desk within one hour.',
    );
  });

  it('keeps a question together with its answer', () => {
    const talk = 'They stopped twice. How many arms can the team do in a week? About 12 arms a week. Thanks.';
    expect(supportingSentence(talk, 'The service team can do about 12 arms per week.')).toBe(
      'How many arms can the team do in a week? About 12 arms a week.',
    );
  });

  it('collects several questions before their answer and leaves the next sentence out', () => {
    const talk = 'How many arms? How long? The team can do about 12 arms a week. The team was asked twice.';
    expect(supportingSentence(talk, 'The team can do 12 arms a week.')).toBe(
      'How many arms? How long? The team can do about 12 arms a week.',
    );
    expect(supportingSentence('Any surprises? Did the torque test fail?', 'The torque test failed.')).toBe(
      'Any surprises? Did the torque test fail?',
    );
  });

  it('never points to a sentence with another figure', () => {
    const limits =
      'The torque limit for the wrist is 40 Nm. The torque limit is 95 Nm for the shoulder, elbow and base joints ' +
      'when the arm carries its full rated payload.';
    expect(supportingSentence(limits, 'The torque limit is 95 Nm.')).toMatch(/95 Nm/);
    expect(supportingSentence(limits, 'The torque limit is 70 Nm.')).toBeNull();
    expect(supportingSentence('Up to 1,500 euros need approval.', 'Costs of 1500 euros need approval.')).toBe(
      'Up to 1,500 euros need approval.',
    );
  });

  it('chooses nothing when no sentence is clearly about the claim', () => {
    expect(supportingSentence(PASSAGE, 'Grease is replaced in spring.')).toBeNull();
    expect(supportingSentence(PASSAGE, '')).toBeNull();
  });
});

describe('rangesOf', () => {
  const page = (...lines: string[]) => {
    const root = document.createElement('div');
    for (const line of lines)
      root.append(Object.assign(document.createElement('span'), { textContent: line }));
    return root;
  };

  it('finds a sentence that is spread over lines, hyphenated and typeset with joined letters', () => {
    const root = page('Start. The ﬁrst con-', 'troller stops. End.');
    expect(rangesOf(root, 'The first controller stops.').map(String)).toEqual([
      'The ﬁrst con',
      'troller stops',
    ]);
  });

  it('returns nothing for text that is not there', () => {
    expect(rangesOf(page('Something else'), 'The first controller stops.')).toEqual([]);
    expect(rangesOf(page('Something else'), '...')).toEqual([]);
  });
});

describe('the moment of a cited sentence', () => {
  const quote = 'Good morning. How many arms? About 12 a week. Thanks.';
  const spoken = citation(1, {
    quote,
    t_start: 52,
    t_end: 70,
    cues: [
      [0, 52],
      [quote.indexOf('How'), 57],
      [quote.indexOf('About'), 60],
      [quote.indexOf('Thanks'), 66],
    ],
  });

  it('is when the sentence is spoken, not when its passage starts', () => {
    expect(momentOf(spoken, 'How many arms? About 12 a week.')).toEqual({ start: 57, end: 66 });
    expect(momentOf(spoken, 'Thanks.')).toEqual({ start: 66, end: 70 });
  });

  it('is the whole passage when no sentence stands out', () => {
    expect(momentOf(spoken, null)).toEqual({ start: 52, end: 70 });
    expect(momentOf(spoken, 'Never said.')).toEqual({ start: 52, end: 70 });
    expect(momentOf(citation(2), 'The limit is 40.')).toBeNull();
  });
});

describe('a quote in the list of sources', () => {
  it('reads a table row as text', () => {
    expect(readable('| Brakes | fail, rear right pad worn to 2 mm |')).toBe(
      'Brakes: fail, rear right pad worn to 2 mm',
    );
  });

  it('leaves a sentence as it is', () => {
    expect(readable('The limit is 40.')).toBe('The limit is 40.');
  });
});
