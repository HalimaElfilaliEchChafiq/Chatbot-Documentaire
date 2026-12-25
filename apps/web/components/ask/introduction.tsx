import { CornerDownRight } from 'lucide-react';

import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { Skeleton } from '~/components/ui/states';
import type { Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { SCOPE_LABEL } from '~/lib/format';
import { useDocuments } from '~/lib/hooks/queries';

const SCOPES: Scope[] = ['personal', 'team', 'corporate'];
const SUGGESTIONS = 3;

/** The first screen: how much the reader can search, and three documents to start from. */
export function Introduction({ onAsk }: { onAsk: (question: string) => void }) {
  const { data } = useDocuments();
  const ready = data?.filter((document) => document.status === 'ready') ?? [];
  const suggestions = [...ready]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, SUGGESTIONS);
  return (
    <div className="pt-[8vh]">
      <h1 className="text-2xl font-semibold tracking-tight">What do you need to know?</h1>
      <p className="mt-2 max-w-xl text-lg text-ink-soft">
        Answers come from the documents you may open, with a link to the page or the minute they rely on.
      </p>
      <dl className="mt-8 grid max-w-xl grid-cols-3 divide-x border-y">
        {SCOPES.map((scope) => {
          const Icon = SCOPE_ICON[scope];
          return (
            <div key={scope} className="flex flex-col gap-1 py-3 not-first:pl-4">
              <dt className={cn('flex items-center gap-1.5 text-sm font-medium', SCOPE_TEXT[scope])}>
                <Icon className="size-3.5" aria-hidden />
                {SCOPE_LABEL[scope]}
              </dt>
              <dd className="font-mono text-xl">
                {data ? (
                  ready.filter((document) => document.scope === scope).length
                ) : (
                  <Skeleton className="h-7 w-10" />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {suggestions.length > 0 ? (
        <div className="mt-8">
          <h2 className="text-sm font-medium text-ink-soft">Start from a recent document</h2>
          <ul className="mt-1.5 -ml-2.5 max-w-xl">
            {suggestions.map(({ id, title }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onAsk(`What are the main points of "${title}"?`)}
                  className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-sunken"
                >
                  <CornerDownRight className="size-4 shrink-0 text-ink-faint" aria-hidden />
                  What are the main points of &ldquo;{title}&rdquo;?
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
