import { Check, Copy, RotateCcw } from 'lucide-react';
import { memo, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { ScopeBadge } from '~/components/ui/scope';
import { Skeleton } from '~/components/ui/states';
import { useNotify } from '~/components/ui/toast';
import type { Citation } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { evidenceOf, readable } from '~/lib/evidence';
import { citationPlace } from '~/lib/format';
import type { Turn } from '~/lib/hooks/use-chat';

import { AnswerText } from './answer-text';
import { Refusal, type Searchable } from './refusal';

const COPIED_MS = 1500;

function Sources({
  turn,
  active,
  onOpen,
}: {
  turn: Turn;
  active: number | null;
  onOpen: (citation: Citation) => void;
}) {
  // What each source says, in its own words, so that a reader can judge it without opening it.
  const quotes = useMemo(
    () => new Map(turn.citations.map((citation) => [citation.number, evidenceOf(turn.text, citation)])),
    [turn.citations, turn.text],
  );
  const scopes = [...new Set(turn.citations.map((citation) => citation.scope))];
  return (
    <section aria-label="Sources" className="rounded-lg border bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <h3 className="mr-1 text-sm font-medium text-ink-soft">Answered from</h3>
        {scopes.map((scope) => (
          <ScopeBadge key={scope} scope={scope} />
        ))}
      </div>
      <ol className="p-1.5">
        {turn.citations.map((citation) => (
          <li key={citation.number}>
            <button
              type="button"
              onClick={() => onOpen(citation)}
              className={cn(
                'flex min-h-10 w-full items-start gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-sunken',
                active === citation.number && 'chosen hover:bg-selected',
              )}
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-sm bg-accent-soft font-mono text-xs font-medium text-accent-strong">
                {citation.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{citation.title}</span>
                  <span className="max-w-[45%] truncate font-mono text-xs text-ink-faint">
                    {citationPlace(citation, quotes.get(citation.number) ?? null)}
                  </span>
                </span>
                {quotes.get(citation.number) ? (
                  <span className="mt-0.5 line-clamp-2 text-ink-soft">
                    &ldquo;{readable(quotes.get(citation.number) ?? '')}&rdquo;
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

type TurnViewProps = {
  turn: Turn;
  active: number | null;
  onOpen: (turn: Turn, citation: Citation) => void;
  onAskAgain?: (question: string) => void;
  onRephrase?: (question: string) => void;
  /** How many documents the reader can search, by scope. */
  searchable?: Searchable;
};

/** One question with its answer. Finished turns are not rendered again while a later answer streams. */
export const TurnView = memo(function TurnView({
  turn,
  active,
  onOpen,
  onAskAgain,
  onRephrase,
  searchable,
}: TurnViewProps) {
  const [copied, setCopied] = useState(false);
  const notify = useNotify();
  const running = turn.stage !== null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(turn.text);
    } catch {
      notify('The browser did not allow copying. Select the text instead.', 'error');
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  return (
    <article className="grid gap-4 border-b pb-8 last:border-0">
      <h2 className="text-xl font-semibold tracking-tight text-balance">{turn.question}</h2>
      {running ? (
        <p className="flex items-center gap-2.5 text-ink-soft">
          <span className="size-2 animate-pulse-soft rounded-full bg-accent" aria-hidden />
          {turn.stage}
        </p>
      ) : null}
      {running && !turn.text ? (
        <div className="grid gap-2.5" aria-hidden>
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : null}
      {turn.outcome === 'refused' ? (
        <Refusal
          searchable={searchable}
          onRephrase={onRephrase ? () => onRephrase(turn.question) : undefined}
        />
      ) : turn.text ? (
        <AnswerText
          text={turn.text}
          active={active}
          citations={turn.citations}
          onCite={(number) => {
            const citation = turn.citations.find((item) => item.number === number);
            if (citation) onOpen(turn, citation);
          }}
        />
      ) : null}
      {turn.error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
          {turn.error}
        </p>
      ) : null}
      {turn.outcome === 'stopped' ? <p className="text-sm text-ink-faint">Stopped before the end.</p> : null}
      {turn.citations.length > 0 ? (
        <Sources turn={turn} active={active} onOpen={(citation) => onOpen(turn, citation)} />
      ) : null}
      {running ? null : (
        <div className="flex items-center gap-1">
          {turn.text && turn.outcome !== 'refused' ? (
            <Button variant="quiet" size="sm" className="-ml-2.5" onClick={() => void copy()}>
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy answer'}
            </Button>
          ) : null}
          {/* The same words would find the same nothing. */}
          {onAskAgain && turn.outcome !== 'refused' ? (
            <Button
              variant="quiet"
              size="sm"
              className="first:-ml-2.5"
              onClick={() => onAskAgain(turn.question)}
            >
              <RotateCcw />
              Ask again
            </Button>
          ) : null}
        </div>
      )}
    </article>
  );
});
