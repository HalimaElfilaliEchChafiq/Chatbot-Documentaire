'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Eye, Lock } from 'lucide-react';
import { useTransition } from 'react';

import { Avatar } from '~/components/ui/avatar';
import { Button } from '~/components/ui/button';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import type { AccessEntry, Me, Person, Rule } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { mediaKind } from '~/lib/format';
import { startViewingAs } from '~/lib/server/actions';

type InspectorProps = {
  person: Person;
  me: Me;
  access: { data?: AccessEntry[]; error: Error | null; refetch: () => unknown };
  explained: boolean;
};

const RULES: Rule[] = ['reports_to_you', 'shared_from_above', 'owner'];

function heading(rule: Rule, name: string, isReader: boolean): { title: string; why: string } {
  if (rule === 'shared_from_above') {
    return {
      title: 'From managers',
      why: `Corporate files reach everyone who reports to their owner, including ${isReader ? 'you' : name}.`,
    };
  }
  if (rule === 'owner') {
    return {
      title: isReader ? 'You own' : `${name} owns`,
      why: isReader ? 'You can always open your own files.' : 'An owner can always open their own files.',
    };
  }
  return {
    title: 'From the team',
    why: `Team files reach the managers of their owner, including ${isReader ? 'you' : name}.`,
  };
}

/** Entries under the name of the colleague they come from. */
function ByOwner({ entries }: { entries: AccessEntry[] }) {
  const owners = new Map<string, AccessEntry[]>();
  for (const entry of entries) owners.set(entry.granted_by, [...(owners.get(entry.granted_by) ?? []), entry]);
  return [...owners].map(([owner, own]) => (
    <div key={owner} className="mt-3">
      <h4 className="flex justify-between text-sm font-medium text-ink-soft">
        {own[0]?.granted_by_name}
        <span className="font-normal tabular-nums">{own.length}</span>
      </h4>
      <Entries entries={own} />
    </div>
  ));
}

function Entries({ entries }: { entries: AccessEntry[] }) {
  const hidden = entries.filter((entry) => entry.title === null).length;
  return (
    <ul>
      {entries
        .filter((entry) => entry.title !== null)
        .map((entry) => {
          const Icon = SCOPE_ICON[entry.scope];
          return (
            <li key={entry.document_id} className="flex min-h-8 items-center gap-2.5 py-1">
              <Icon className={cn('size-3.5 shrink-0', SCOPE_TEXT[entry.scope])} aria-hidden />
              <span className="line-clamp-2 min-w-0 flex-1">{entry.title}</span>
              <span className="shrink-0 text-xs text-ink-faint">{mediaKind(entry.media_type)}</span>
            </li>
          );
        })}
      {hidden > 0 ? (
        <li className="flex min-h-8 items-center gap-2.5 py-1 text-ink-faint">
          <Lock className="size-3.5 text-personal" aria-hidden />
          {hidden === 1
            ? '1 file whose title you may not see'
            : `${hidden} files whose titles you may not see`}
        </li>
      ) : null}
    </ul>
  );
}

export function Inspector({ person, me, access, explained }: InspectorProps) {
  const queries = useQueryClient();
  const [pending, start] = useTransition();
  const mayViewAs =
    me.person.role === 'admin' && !me.viewing_as && person.id !== me.person.id && person.is_active;
  const isReader = person.id === (me.viewing_as ?? me.person).id && !me.viewing_as;
  const firstName = person.full_name.split(' ')[0] ?? person.full_name;
  return (
    <aside
      aria-label={`Access of ${person.full_name}`}
      className="flex w-full flex-col border-l bg-surface max-lg:border-t max-lg:border-l-0 lg:w-96"
    >
      <div className="border-b p-5 max-md:px-4">
        <div className="flex items-center gap-3">
          <Avatar name={person.full_name} className="size-10 text-sm" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{person.full_name}</h2>
            <p className="truncate text-ink-soft">
              {person.title}
              {person.role === 'admin' ? ', administrator' : ''}
            </p>
          </div>
        </div>
        {access.data ? (
          <p className="mt-4">
            {isReader ? 'You can open' : 'Can open'}{' '}
            <strong className="font-mono font-medium">{access.data.length}</strong>{' '}
            {access.data.length === 1 ? 'document' : 'documents'}.
          </p>
        ) : null}
        {mayViewAs ? (
          <>
            <Button
              className="mt-3 w-full"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await startViewingAs(person.id);
                  await queries.resetQueries();
                })
              }
            >
              <Eye />
              View as {firstName}
            </Button>
            <p className="mt-2 text-sm text-ink-soft">Read-only. Your visit is recorded in the audit log.</p>
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!explained ? (
          <EmptyState icon={Lock} title={`${firstName}'s documents are not shown to you`}>
            You can see the details for yourself and for the people below you.
          </EmptyState>
        ) : access.error ? (
          <ErrorState error={access.error} onRetry={() => void access.refetch()} />
        ) : !access.data ? (
          <SkeletonRows label="Loading access" />
        ) : (
          RULES.map((rule) => {
            const entries = access.data?.filter((entry) => entry.rule === rule) ?? [];
            if (entries.length === 0) return null;
            const { title, why } = heading(rule, firstName, isReader);
            return (
              <section key={rule} className="border-b px-5 py-4 last:border-0 max-md:px-4">
                <h3 className="flex items-baseline justify-between font-semibold">
                  {title}
                  <span className="font-mono text-sm font-normal text-ink-faint">{entries.length}</span>
                </h3>
                <p className="mb-1 text-sm text-ink-soft">{why}</p>
                {rule === 'owner' ? <Entries entries={entries} /> : <ByOwner entries={entries} />}
              </section>
            );
          })
        )}
      </div>
    </aside>
  );
}
