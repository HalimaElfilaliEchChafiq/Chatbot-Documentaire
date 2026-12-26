'use client';

import { ArrowLeft, ArrowRight, ChevronRight, Lock, type LucideIcon, UserPlus } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';

import { Button } from '~/components/ui/button';
import { PageHeader } from '~/components/ui/page-header';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { ErrorState, SkeletonRows } from '~/components/ui/states';
import type { AccessEntry, Person, Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { useAccess, useMe, usePeople } from '~/lib/hooks/queries';
import { type Relation, relationsTo } from '~/lib/org-tree';

import { Inspector } from './inspector';
import { OrgChart } from './org-chart';
import { RequestDialog } from './request-dialog';

function Direction({ scope, icon: Arrow }: { scope: Scope; icon: LucideIcon }) {
  const Icon = SCOPE_ICON[scope];
  return (
    <span className={cn('flex shrink-0 items-center gap-0.5 *:size-4', SCOPE_TEXT[scope])} aria-hidden>
      <Icon />
      <Arrow className="max-md:rotate-90" />
    </span>
  );
}

/** The chart runs from left to right, so the arrows do as well. */
function Rules() {
  return (
    <>
      <li className="flex items-center gap-2">
        <Direction scope="corporate" icon={ArrowRight} />
        Corporate files reach everyone below the owner
      </li>
      <li className="flex items-center gap-2">
        <Direction scope="team" icon={ArrowLeft} />
        Team files reach the managers above the owner
      </li>
      <li className="flex items-center gap-2">
        <Lock className="size-4 shrink-0 text-personal" aria-hidden />
        Personal files stay with the owner
      </li>
      <li className="flex items-center gap-2">
        <span className="rounded-sm bg-corporate px-1.5 text-xs font-medium text-white" aria-hidden>
          3
        </span>
        Number of files from this person
      </li>
    </>
  );
}

const STACKED = '(max-width: 1023px)';

export function AccessScreen() {
  const people = usePeople();
  const me = useMe();
  const pathname = usePathname();
  const chosen = useSearchParams().get('person');
  const [requesting, setRequesting] = useState(false);
  const self = me.data?.viewing_as ?? me.data?.person;
  const selected = people.data?.find((person) => person.id === chosen) ?? self;
  const relationToSelf = useMemo(
    () => (self && people.data ? relationsTo(self.id, people.data) : new Map<string, Relation>()),
    [self, people.data],
  );
  // The database explains a person's rights to administrators, to that person and to the people above them.
  const isAdmin = me.data?.person.role === 'admin' && !me.data.viewing_as;
  const explained =
    isAdmin || ['self', 'below'].includes((selected && relationToSelf.get(selected.id)) ?? 'unrelated');
  const access = useAccess(selected?.id, explained);

  const relations = useMemo(
    () => (selected && people.data ? relationsTo(selected.id, people.data) : new Map()),
    [selected, people.data],
  );
  const granted = useMemo(() => {
    const entries = new Map<string, AccessEntry[]>();
    for (const entry of access.data ?? [])
      entries.set(entry.granted_by, [...(entries.get(entry.granted_by) ?? []), entry]);
    return entries;
  }, [access.data]);
  const details = useRef<HTMLDivElement>(null);
  const select = (id: string) => {
    window.history.replaceState(null, '', `${pathname}?person=${id}`);
    // On a narrow screen the details stand below the chart, where a change would go unnoticed.
    if (window.matchMedia(STACKED).matches) details.current?.scrollIntoView({ block: 'start' });
  };
  const team = useMemo(() => {
    const mine = (person: Person) => ['self', 'below'].includes(relationToSelf.get(person.id) ?? '');
    return (people.data ?? []).filter((person) => person.is_active && mine(person));
  }, [relationToSelf, people.data]);

  if (people.error) return <ErrorState error={people.error} onRetry={() => void people.refetch()} />;
  return (
    <div className="flex h-full flex-col max-lg:overflow-y-auto">
      <PageHeader
        title="Who can open what"
        description={
          isAdmin
            ? 'Select a person to see each document they can open and where that right comes from.'
            : 'You see your own reporting line. Select a person to see what they can open and why.'
        }
        actions={
          team.length > 1 && !me.data?.viewing_as ? (
            <Button onClick={() => setRequesting(true)}>
              <UserPlus />
              Request account
            </Button>
          ) : null
        }
      />
      <ul className="flex flex-wrap gap-x-6 gap-y-1 px-8 pb-3 text-sm text-ink-soft max-md:hidden">
        <Rules />
      </ul>
      <details className="group px-4 pb-3 text-sm text-ink-soft md:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-1 py-1 font-medium text-ink">
          How access works
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
        </summary>
        <ul className="mt-1 grid gap-1">
          <Rules />
        </ul>
      </details>
      <div className="flex min-h-0 flex-1 border-t max-lg:flex-none max-lg:flex-col">
        <section aria-label="Organisation chart" className="min-w-0 flex-1 md:px-2">
          {people.data && selected ? (
            <OrgChart
              people={people.data}
              selectedId={selected.id}
              relations={relations}
              granted={granted}
              onSelect={select}
            />
          ) : (
            <SkeletonRows label="Loading the organisation" />
          )}
        </section>
        {selected && me.data ? (
          <div ref={details} className="flex shrink-0">
            <Inspector person={selected} me={me.data} access={access} explained={explained} />
          </div>
        ) : null}
      </div>
      {requesting ? (
        <RequestDialog open onOpenChange={setRequesting} managers={team} requester={self?.full_name} />
      ) : null}
    </div>
  );
}
