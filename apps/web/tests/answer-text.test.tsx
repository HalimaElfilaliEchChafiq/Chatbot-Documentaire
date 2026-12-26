import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AnswerText } from '~/components/ask/answer-text';
import { parseAnswer } from '~/lib/answer-text';

import { citation } from './helpers';

describe('parseAnswer', () => {
  it('reads paragraphs, lists, emphasis and citations', () => {
    expect(parseAnswer('The limit is **40** [1].\n\n- First [2]\n- Second')).toEqual([
      {
        kind: 'paragraph',
        content: [
          { kind: 'text', text: 'The limit is ' },
          { kind: 'strong', content: [{ kind: 'text', text: '40' }] },
          { kind: 'text', text: ' ' },
          { kind: 'cite', number: 1 },
          { kind: 'text', text: '.' },
        ],
      },
      {
        kind: 'list',
        ordered: false,
        start: 1,
        items: [
          [
            { kind: 'text', text: 'First ' },
            { kind: 'cite', number: 2 },
          ],
          [{ kind: 'text', text: 'Second' }],
        ],
      },
    ]);
  });

  it('keeps numbered steps in one list even with blank lines between them', () => {
    const blocks = parseAnswer('1. Press\n\n2. Turn');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ kind: 'list', ordered: true });
  });

  it('continues the numbers after a list was interrupted', () => {
    const blocks = parseAnswer('1. Press\nThen wait.\n2. Turn');
    expect(blocks.at(-1)).toMatchObject({ kind: 'list', start: 2 });
  });

  it('shows an unfinished citation as text while it is still streaming', () => {
    expect(parseAnswer('Limit [1')).toEqual([
      { kind: 'paragraph', content: [{ kind: 'text', text: 'Limit [1' }] },
    ]);
  });
});

describe('AnswerText', () => {
  it('opens the cited source and never renders HTML from an answer', async () => {
    const onCite = vi.fn();
    render(
      <AnswerText
        text='<img src=x onerror="alert(1)"> See [2]'
        active={null}
        citations={[citation(2)]}
        onCite={onCite}
      />,
    );
    expect(document.querySelector('img')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Source 2: Document 2' }));
    expect(onCite).toHaveBeenCalledWith(2);
  });

  it('keeps a citation inside bold text a button', () => {
    render(<AnswerText text="**Limit [1]**" active={null} citations={[citation(1)]} onCite={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Source 1/ })).toBeEnabled();
  });
});
