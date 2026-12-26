import { describe, expect, it } from 'vitest';

import { citationsLast, claimOf, rangesOf, supportingSentence } from '~/lib/evidence';

const PASSAGE =
  'Lock your screen when you leave. Report a lost laptop or phone to the security desk within one hour. ' +
  'The desk answers at any time.';

describe('citationsLast', () => {
  it('moves source numbers behind the punctuation and leaves other text alone', () => {
    expect(citationsLast('It is 95 Nm [1]. Test it [2][3], then stop [4]')).toBe(
      'It is 95 Nm.[1] Test it,[2][3] then stop [4]',
    );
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
