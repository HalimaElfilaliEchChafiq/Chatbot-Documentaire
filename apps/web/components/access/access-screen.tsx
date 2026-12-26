'use client';

import { ArrowDownRight, ArrowUpLeft, Lock, UserPlus } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { PageHeader } from '~/components/ui/page-header';
import { ErrorState, SkeletonRows } from '~/components/ui/states';
import type { Person } from '~/lib/api/client';
import { useAccess, useMe, usePeople } from '~/lib/hooks/queries';
import { type Relation, relationsTo } from '~/lib/org-tree';

import { Inspector } from './inspector';
import { OrgChart } from './org-chart';
import { RequestDialog } from './request-dialog';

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
  const contributions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of access.data ?? [])
      counts.set(entry.granted_by, (counts.get(entry.granted_by) ?? 0) + 1);
    return counts;
  }, [access.data]);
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
      <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 pb-3 text-sm text-ink-soft md:px-8">
        <span className="flex items-center gap-2">
          <ArrowDownRight className="size-4 text-corporate" aria-hidden />
          Corporate files reach everyone below
        </span>
        <span className="flex items-center gap-2">
          <ArrowUpLeft className="size-4 text-team" aria-hidden />
          Team files reach everyone above
        </span>
        <span className="flex items-center gap-2">
          <Lock className="size-4 text-personal" aria-hidden />
          Personal files stay with their owner
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded-sm bg-ink px-1.5 font-mono text-xs text-white" aria-hidden>
            3
          </span>
          Files the selected person gets from a colleague
        </span>
      </div>
      <div className="flex min-h-0 flex-1 border-t max-lg:flex-none max-lg:flex-col">
        <section aria-label="Organisation chart" className="min-w-0 flex-1 md:px-2">
          {people.data && selected ? (
            <OrgChart
              people={people.data}
              selectedId={selected.id}
              relations={relations}
              contributions={contributions}
              onSelect={(id) => window.history.replaceState(null, '', `${pathname}?person=${id}`)}
            />
          ) : (
            <SkeletonRows label="Loading the organisation" />
          )}
        </section>
        {selected && me.data ? (
          <Inspector person={selected} me={me.data} access={access} explained={explained} />
        ) : null}
      </div>
      {requesting ? (
        <RequestDialog open onOpenChange={setRequesting} managers={team} requester={self?.full_name} />
      ) : null}
    </div>
  );
}
