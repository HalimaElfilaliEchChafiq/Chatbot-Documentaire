import { Fragment, type ReactNode, useMemo } from 'react';

import { type Inline, parseAnswer } from '~/lib/answer-text';
import type { Citation } from '~/lib/api/client';
import { cn } from '~/lib/cn';

type CiteProps = { active: number | null; citations: Citation[]; onCite: (number: number) => void };

function CitationChip({ number, active, citations, onCite }: CiteProps & { number: number }) {
  const source = citations.find((item) => item.number === number);
  return (
    <button
      type="button"
      disabled={!source}
      aria-label={source ? `Source ${number}: ${source.title}` : `Source ${number}`}
      onClick={() => onCite(number)}
      className={cn(
        'mx-0.5 inline-flex h-5 min-w-5 -translate-y-px items-center justify-center rounded-sm px-1 align-middle font-mono text-xs font-medium transition-colors',
        active === number
          ? 'bg-accent text-white'
          : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-white',
        'disabled:cursor-default disabled:hover:bg-accent-soft disabled:hover:text-accent-strong',
      )}
    >
      {number}
    </button>
  );
}

function InlineContent({ content, ...cite }: CiteProps & { content: Inline[] }): ReactNode {
  return content.map((part, index) => {
    if (part.kind === 'cite') return <CitationChip key={index} number={part.number} {...cite} />;
    if (part.kind === 'strong') {
      return (
        <strong key={index}>
          <InlineContent content={part.content} {...cite} />
        </strong>
      );
    }
    if (part.kind === 'code') {
      return (
        <code key={index} className="rounded-sm bg-sunken px-1 font-mono text-base">
          {part.text}
        </code>
      );
    }
    return <Fragment key={index}>{part.text}</Fragment>;
  });
}

/** An answer with its source numbers as buttons. */
export function AnswerText({ text, ...cite }: CiteProps & { text: string }) {
  const blocks = useMemo(() => parseAnswer(text), [text]);
  return (
    <div className="grid gap-3 text-lg text-pretty">
      {blocks.map((block, index) => {
        if (block.kind === 'paragraph') {
          return (
            <p key={index}>
              <InlineContent content={block.content} {...cite} />
            </p>
          );
        }
        const items = block.items.map((item, position) => (
          <li key={position} className="pl-1 marker:text-ink-faint">
            <InlineContent content={item} {...cite} />
          </li>
        ));
        return block.ordered ? (
          <ol key={index} start={block.start} className="grid list-decimal gap-1.5 pl-5">
            {items}
          </ol>
        ) : (
          <ul key={index} className="grid list-disc gap-1.5 pl-5">
            {items}
          </ul>
        );
      })}
    </div>
  );
}
