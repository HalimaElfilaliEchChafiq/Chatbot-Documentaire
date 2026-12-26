import { CornerDownRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { Skeleton } from '~/components/ui/states';
import { cn } from '~/lib/cn';
import { SCOPE_LABEL, SCOPES } from '~/lib/format';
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
    <div className="pt-[14vh] max-md:pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">What do you need to know?</h1>
      <p className="mt-2 max-w-xl text-lg text-ink-soft">
        Answers come from the documents you can open, with a link to the page or the minute they rely on.
      </p>
      <div className="mt-6">{children}</div>
      {suggestions.length > 0 ? (
        <div className="mt-6">
          <h2 className="text-sm font-medium text-ink-soft">For example</h2>
          <ul className="mt-1 -ml-2.5">
            {suggestions.map(({ document_id: id, question }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onAsk(question)}
                  className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-sunken"
                >
                  <CornerDownRight className="size-4 shrink-0 text-ink-faint" aria-hidden />
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <h2 className="mt-10 mb-2 text-sm font-medium text-ink-soft">Documents you can open</h2>
      <ul className="grid grid-cols-3 divide-x border-y">
        {SCOPES.map((scope) => {
          const Icon = SCOPE_ICON[scope];
          return (
            <li key={scope}>
              <Link
                href={`/library?scope=${scope}`}
                className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-sunken max-md:px-3"
              >
                <span className={cn('flex items-center gap-1.5 text-sm font-medium', SCOPE_TEXT[scope])}>
                  <Icon className="size-3.5" aria-hidden />
                  {SCOPE_LABEL[scope]}
                </span>
                {searchable ? (
                  <span className="font-mono text-xl">{searchable[scope]}</span>
                ) : (
                  <Skeleton className="h-7 w-10" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
