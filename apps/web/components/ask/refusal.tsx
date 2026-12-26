import { ArrowRight, PencilLine, SearchX } from 'lucide-react';
import Link from 'next/link';

import { Button } from '~/components/ui/button';
import { ScopeText } from '~/components/ui/scope';
import type { Scope } from '~/lib/api/client';
import { SCOPES } from '~/lib/format';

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
                return (
                  <li key={scope} className="flex items-center gap-1.5">
                    <ScopeText scope={scope} />
                    <span className="font-medium tabular-nums">{searchable[scope]}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="border-t py-3 pr-4 pl-12">
        <p className="text-ink-soft">
          The answer may not be written down, or it may be in a document you cannot open. OrgRAG shows this
          same message in both cases. Try the words that the document itself would use, or ask your manager.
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
