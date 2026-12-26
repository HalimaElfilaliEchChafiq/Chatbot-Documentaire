import { ArrowRight, PencilLine, SearchX } from 'lucide-react';
import Link from 'next/link';

import { Button } from '~/components/ui/button';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import type { Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { SCOPE_LABEL, SCOPES } from '~/lib/format';

export type Searchable = Record<Scope, number>;

type RefusalProps = { searchable?: Searchable; onRephrase?: () => void };

/** Says that nothing was found, where the search looked, and what to do next. It never hints at hidden files. */
export function Refusal({ searchable, onRephrase }: RefusalProps) {
  const total = searchable ? SCOPES.reduce((sum, scope) => sum + searchable[scope], 0) : 0;
  return (
    <div className="rounded-lg border bg-surface">
      <div className="flex gap-3 p-4">
        <SearchX className="mt-0.5 size-5 shrink-0 text-ink-soft" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">No answer in the documents you can open</p>
          {searchable ? (
            <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
              <li className="text-ink-soft">Your search covers</li>
              {SCOPES.map((scope) => {
                const Icon = SCOPE_ICON[scope];
                return (
                  <li key={scope} className="flex items-center gap-1.5">
                    <Icon className={cn('size-3.5', SCOPE_TEXT[scope])} aria-hidden />
                    <span className="text-ink-soft">{SCOPE_LABEL[scope]}</span>
                    <span className="font-mono">{searchable[scope]}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="border-t py-3 pr-4 pl-12">
        <p className="text-ink-soft">
          Try other words, or ask your manager who keeps this information. A colleague can share a file with
          you by changing its scope.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {onRephrase ? (
            <Button size="sm" onClick={onRephrase}>
              <PencilLine />
              Rephrase the question
            </Button>
          ) : null}
          {total > 0 ? (
            <Button size="sm" variant="quiet" asChild>
              <Link href="/library">
                {total === 1 ? 'See the document you can open' : `See the ${total} documents you can open`}
                <ArrowRight />
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
