import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { ScopeText } from '~/components/ui/scope';
import { Skeleton } from '~/components/ui/states';
import { SCOPES } from '~/lib/format';
import { useSuggestions } from '~/lib/hooks/queries';

import type { Searchable } from './refusal';

type IntroductionProps = {
  searchable?: Searchable;
  onAsk: (question: string) => void;
  children: ReactNode;
};

/** The first screen: the question field, questions to start from, and how much the reader can search. */
export function Introduction({ searchable, onAsk, children }: IntroductionProps) {
  const suggestions = useSuggestions().data ?? [];
  return (
    <div className="pt-[20vh] max-md:pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">What do you need to know?</h1>
      <p className="mt-2 max-w-xl text-lg text-ink-soft">
        Answers come from the documents you can open, with a link to the page or the minute they rely on.
      </p>
      <div className="mt-6">{children}</div>
      <ul className="mt-3 flex min-h-6 flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <li className="text-ink-soft max-md:basis-full">Your search covers</li>
        {SCOPES.map((scope) => (
          <li key={scope}>
            <Link
              href={`/library?scope=${scope}`}
              className="flex items-center gap-1.5 rounded-sm py-1 underline-offset-4 hover:underline"
            >
              <ScopeText scope={scope} />
              {searchable ? (
                <span className="font-medium text-ink">{searchable[scope]}</span>
              ) : (
                <Skeleton className="h-4 w-4" />
              )}
            </Link>
          </li>
        ))}
      </ul>
      {suggestions.length > 0 ? (
        <div className="mt-10">
          <h2 className="text-sm font-medium text-ink-soft">Answered in the newest shared documents</h2>
          <ul className="mt-1 divide-y border-y">
            {suggestions.map(({ document_id: id, question }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onAsk(question)}
                  className="group flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left transition-colors hover:bg-sunken"
                >
                  {question}
                  <ArrowRight
                    className="size-4 shrink-0 text-ink-faint transition-colors group-hover:text-ink"
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
