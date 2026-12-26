'use client';

import { ScrollText } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { NativeSelect } from '~/components/ui/field';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import type { AuditEntry, Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { formatMoment, SCOPE_LABEL } from '~/lib/format';
import { useAudit, useDocuments, usePeople, useRequests } from '~/lib/hooks/queries';

const ACTIONS: Record<string, string> = {
  'document.uploaded': 'Uploaded a document',
  'document.opened': 'Opened a document',
  'document.changed': 'Changed a document',
  'document.deleted': 'Deleted a document',
  'chat.answered': 'Asked a question',
  'access.requested': 'Requested an account',
  'access.approved': 'Approved an account',
  'access.rejected': 'Declined an account',
  'person.moved': 'Changed a reporting line',
  'person.role_changed': 'Changed a role',
  'person.active_changed': 'Changed an account status',
  'person.invited_again': 'Sent an invitation again',
  'view_as.used': 'Viewed as a colleague',
};
const OUTCOMES: Record<string, string> = {
  answered: 'Answered',
  refused: 'No answer',
  stopped: 'Stopped by the reader',
  failed: 'Failed',
};
// Entries that change who can see what, or that show the company through the eyes of somebody else.
const SENSITIVE = /^(view_as|person|access\.(approved|rejected))/;
const ALL = 'all';
const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** What an entry is about, in words. A title is shown only when the reader may open the document. */
function describe({ detail, actor_name: actor, ...entry }: AuditEntry, names: Map<string, string>): string {
  const target = entry.target_id ? names.get(entry.target_id) : undefined;
  if (typeof detail.outcome === 'string') {
    const outcome = OUTCOMES[detail.outcome] ?? detail.outcome;
    const read = Array.isArray(detail.documents) ? detail.documents.length : 0;
    if (read === 0) return `${outcome}.`;
    const cited = typeof detail.cited === 'number' && detail.cited > 0 ? `, ${detail.cited} cited` : '';
    return `${outcome}. ${counted(read, 'document')} read${cited}.`;
  }
  if (entry.target_type === 'document') {
    if (target) return target;
    const scope = SCOPE_LABEL[detail.scope as Scope] ?? 'A';
    const owner = typeof detail.owner_id === 'string' ? names.get(detail.owner_id) : actor;
    return owner ? `${scope} file of ${owner}` : `${scope} file`;
  }
  return target ?? '';
}

export function AuditTab() {
  const audit = useAudit();
  const documents = useDocuments();
  const people = usePeople();
  const requests = useRequests();
  const [action, setAction] = useState(ALL);
  const titles = useMemo(
    () =>
      new Map([
        ...(documents.data ?? []).map(({ id, title }) => [id, title] as const),
        ...(people.data ?? []).map((person) => [person.id, person.full_name] as const),
        ...(requests.data ?? []).map(
          (request) => [request.id, `${request.full_name}, reports to ${request.manager_name}`] as const,
        ),
      ]),
    [documents.data, people.data, requests.data],
  );
  if (audit.error) return <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />;
  if (audit.isPending) return <SkeletonRows label="Loading the audit log" />;
  const entries = audit.data.pages.flat();
  const present = [...new Set(entries.map((entry) => entry.action))].sort();
  const shown = entries.filter((entry) => action === ALL || entry.action === action);
  if (entries.length === 0) return <EmptyState icon={ScrollText} title="Nothing recorded yet" />;
  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 md:px-8">
        <label htmlFor="audit-action" className="text-sm font-medium">
          Show
        </label>
        <NativeSelect
          id="audit-action"
          className="w-64"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value={ALL}>All activity</option>
          {present.map((name) => (
            <option key={name} value={name}>
              {ACTIONS[name] ?? name}
            </option>
          ))}
        </NativeSelect>
        <span className="text-sm text-ink-faint">
          Titles appear only for documents that you can open yourself. Entries cannot be edited or removed.
        </span>
      </div>
      <div className="overflow-x-auto border-t" tabIndex={0} role="region" aria-label="Activity">
        <table className="w-full min-w-176 border-collapse">
          <thead>
            <tr className="border-b text-left text-sm text-ink-soft">
              <th className="w-40 py-2 pr-2 pl-4 font-medium md:pl-8">Time</th>
              <th className="w-56 p-2 font-medium">Person</th>
              <th className="w-60 p-2 font-medium">Activity</th>
              <th className="p-2 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((entry) => (
              <tr key={entry.id} className="h-10 border-b bg-surface">
                <td className="py-1.5 pr-2 pl-4 font-mono text-xs text-ink-faint md:pl-8">
                  <time dateTime={entry.at}>{formatMoment(entry.at)}</time>
                </td>
                <td className="p-2 py-1.5">
                  {entry.actor_name ?? 'System'}
                  {entry.viewing_as_name ? (
                    <span className="block text-xs text-warning">as {entry.viewing_as_name}</span>
                  ) : null}
                </td>
                <td className="p-2 py-1.5">
                  <span
                    className={cn(
                      SENSITIVE.test(entry.action) &&
                        '-ml-1.5 rounded-sm bg-warning-soft px-1.5 py-0.5 font-medium text-warning',
                    )}
                  >
                    {ACTIONS[entry.action] ?? entry.action}
                  </span>
                </td>
                <td className="p-2 py-1.5 text-ink-soft">{describe(entry, titles)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {audit.hasNextPage ? (
        <div className="px-4 py-3 md:px-8">
          <Button size="sm" disabled={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
            Load older entries
          </Button>
        </div>
      ) : null}
    </>
  );
}
