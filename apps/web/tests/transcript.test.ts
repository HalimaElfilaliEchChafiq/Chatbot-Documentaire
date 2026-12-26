import { describe, expect, it } from 'vitest';

import { withoutRepetition } from '~/lib/transcript';

const texts = (...contents: string[]) =>
  withoutRepetition(contents.map((content) => ({ content }))).map(({ content }) => content);

describe('withoutRepetition', () => {
  it('shows a sentence once when two passages share it', () => {
    expect(
      texts('What is the risk? We ship on Friday.', 'We ship on Friday. Daniel, go on.', 'Go on.'),
    ).toEqual(['What is the risk? We ship on Friday.', 'Daniel, go on.', 'Go on.']);
  });

  it('keeps passages that share nothing', () => {
    expect(texts('One.', 'Two.')).toEqual(['One.', 'Two.']);
  });

  it('never empties a passage', () => {
    expect(texts('Thanks everyone.', 'Thanks everyone.')).toEqual(['Thanks everyone.', 'Thanks everyone.']);
  });
});
