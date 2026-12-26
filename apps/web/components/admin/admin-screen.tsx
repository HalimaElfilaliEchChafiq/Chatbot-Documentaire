'use client';

import { Lock } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Tabs } from 'radix-ui';

import { PageHeader } from '~/components/ui/page-header';
import { EmptyState, SkeletonRows } from '~/components/ui/states';
import { useMe, useRequests } from '~/lib/hooks/queries';

import { AuditTab } from './audit-tab';
import { EvaluationTab } from './evaluation-tab';
import { RequestsTab } from './requests-tab';

const TABS = [
  { value: 'requests', label: 'Account requests', Content: RequestsTab },
  { value: 'audit', label: 'Audit log', Content: AuditTab },
  { value: 'evaluation', label: 'Evaluation', Content: EvaluationTab },
] as const;

/** Members can type the address. The API refuses them anyway, so the page explains it instead of failing. */
export function AdminScreen() {
  const me = useMe();
  if (!me.data) return <SkeletonRows />;
  if (me.data.person.role === 'admin' && !me.data.viewing_as) return <Administration />;
  return (
    <EmptyState icon={Lock} title="This page is reserved for administrators">
      {me.data.viewing_as
        ? 'Stop viewing as a colleague to return to it.'
        : 'Requests that you made for new colleagues are on the Access page.'}
    </EmptyState>
  );
}

function Administration() {
  const pathname = usePathname();
  const wanted = useSearchParams().get('tab');
  const tab = TABS.some(({ value }) => value === wanted) ? (wanted as string) : 'requests';
  const waiting = useRequests().data?.filter((request) => request.status === 'pending').length ?? 0;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Admin" description="Accounts, activity and answer quality." />
      <Tabs.Root
        value={tab}
        onValueChange={(value) => window.history.replaceState(null, '', `${pathname}?tab=${value}`)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <Tabs.List aria-label="Administration" className="flex gap-6 border-b px-4 md:px-8">
          {TABS.map(({ value, label }) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="-mb-px flex items-center gap-2 border-b-2 border-transparent pb-2.5 font-medium whitespace-nowrap text-ink-soft hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink"
            >
              {label}
              {value === 'requests' && waiting > 0 ? (
                <span className="rounded-sm bg-warning-soft px-1.5 font-mono text-xs text-warning">
                  {waiting}
                </span>
              ) : null}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {TABS.map(({ value, Content }) => (
          <Tabs.Content key={value} value={value} className="min-h-0 flex-1 overflow-y-auto">
            <Content />
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </div>
  );
}
