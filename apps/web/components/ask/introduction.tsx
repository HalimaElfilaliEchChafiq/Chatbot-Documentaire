import { ArrowRight } from 'lucide-react';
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
          <h2 className="text-sm font-medium text-ink-soft">Ask about</h2>
          <ul className="mt-1 divide-y">
            {suggestions.map(({ document_id: id, question, topic, title, scope }) => {
              const Icon = SCOPE_ICON[scope];
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onAsk(question)}
                    title={question}
                    className="group grid min-h-10 w-full grid-cols-[1fr_auto] items-center gap-x-4 py-2 text-left transition-colors hover:bg-sunken md:grid-cols-[14rem_1fr_auto]"
                  >
                    <span className="font-medium">{topic}</span>
                    <span className="flex min-w-0 items-center gap-2 text-ink-soft max-md:order-last max-md:col-span-2 max-md:text-sm">
                      <Icon className={cn('size-3.5 shrink-0', SCOPE_TEXT[scope])} aria-hidden />
                      <span className="truncate">{title}</span>
                    </span>
                    <ArrowRight
                      className="size-4 text-ink-faint transition-colors group-hover:text-ink"
                      aria-hidden
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <h2 className="mt-10 mb-2 text-sm font-medium text-ink-soft">Documents you can open</h2>
      <ul className="grid grid-cols-3 divide-x border-y">
        {SCOPES.map((scope) => {
          const Icon = SCOPE_ICON[scope];
          return (
            <li key={scope} className="group">
              <Link
                href={`/library?scope=${scope}`}
                className="flex flex-col gap-1 px-4 py-3 transition-colors group-first:pl-0 hover:bg-sunken max-md:px-3"
              >
                <span className={cn('flex items-center gap-1.5 text-sm font-medium', SCOPE_TEXT[scope])}>
                  <Icon className="size-3.5" aria-hidden />
                  {SCOPE_LABEL[scope]}
                </span>
                {searchable ? (
                  <span className="flex items-center justify-between text-xl tabular-nums">
                    {searchable[scope]}
                    <ArrowRight className="size-4 text-ink-faint" aria-hidden />
                  </span>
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
