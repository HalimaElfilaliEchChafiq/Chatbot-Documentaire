'use client';

import {
  Eye,
  FileText,
  type LucideIcon,
  Mail,
  MessageSquareText,
  Network,
  PencilLine,
  ScrollText,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
} from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { NativeSelect } from '~/components/ui/field';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import type { AuditEntry, Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { formatClock, formatDate, SCOPE_LABEL } from '~/lib/format';
import { useAudit, useDocuments, usePeople, useRequests } from '~/lib/hooks/queries';

const ACTIONS: Record<string, { label: string; icon: LucideIcon }> = {
  'document.uploaded': { label: 'Uploaded a document', icon: Upload },
  'document.opened': { label: 'Opened a document', icon: FileText },
  'document.changed': { label: 'Changed a document', icon: PencilLine },
  'document.deleted': { label: 'Deleted a document', icon: Trash2 },
  'chat.answered': { label: 'Asked a question', icon: MessageSquareText },
  'access.requested': { label: 'Requested an account', icon: UserPlus },
  'access.approved': { label: 'Approved an account', icon: UserCheck },
  'access.rejected': { label: 'Declined an account', icon: UserX },
  'person.moved': { label: 'Changed a reporting line', icon: Network },
  'person.role_changed': { label: 'Changed a role', icon: ShieldCheck },
  'person.active_changed': { label: 'Changed an account status', icon: UserCog },
  'person.invited_again': { label: 'Sent an invitation again', icon: Mail },
  'view_as.used': { label: 'Viewed as a colleague', icon: Eye },
};
const labelOf = (action: string) => ACTIONS[action]?.label ?? action;
const OUTCOMES: Record<string, string> = {
  answered: 'Answered',
  refused: 'No answer',
  stopped: 'Stopped by the reader',
  failed: 'Failed',
};
// Entries that change who can see what, or that show the company through the eyes of somebody else.
const SENSITIVE = /^(view_as|person|document\.deleted|access\.(approved|rejected))/;
const ALL = 'all';
const SYSTEM = 'System';
const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** What an entry is about, in words. A title is shown only when the reader may open the document. */
function describe({ detail, actor_name: actor, ...entry }: AuditEntry, names: Map<string, string>): string {
  // The person column already names the colleague.
  if (entry.action === 'view_as.used') return 'Read-only visit';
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
  const [actor, setActor] = useState(ALL);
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
  const actors = [...new Set(entries.map((entry) => entry.actor_name ?? SYSTEM))].sort();
  const shown = entries.filter(
    (entry) =>
      (action === ALL || entry.action === action) &&
      (actor === ALL || (entry.actor_name ?? SYSTEM) === actor),
  );
  if (entries.length === 0) return <EmptyState icon={ScrollText} title="Nothing recorded yet" />;
  return (
    <div className="max-w-6xl px-4 py-6 md:px-8">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <NativeSelect
          aria-label="Activity"
          className="w-60"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value={ALL}>All activity</option>
          {present.map((name) => (
            <option key={name} value={name}>
              {labelOf(name)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Person"
          className="w-48"
          value={actor}
          onChange={(event) => setActor(event.target.value)}
        >
          <option value={ALL}>Everyone</option>
          {actors.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </NativeSelect>
        <p className="min-w-60 flex-1 self-center text-sm text-ink-soft">
          Titles appear only for documents that you can open yourself. Entries cannot be edited or removed.
        </p>
      </div>
      <div
        className="overflow-x-auto rounded-lg border bg-surface"
        tabIndex={0}
        role="region"
        aria-label="Entries"
      >
        <table className="w-full min-w-176 border-collapse">
          <thead>
            <tr className="border-b text-left text-sm text-ink-soft">
              <th className="w-28 py-2 pr-2 pl-5 font-medium">Time</th>
              <th className="w-52 p-2 font-medium">Person</th>
              <th className="w-64 p-2 font-medium">Activity</th>
              <th className="py-2 pr-5 pl-2 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((entry, index) => {
              const day = formatDate(entry.at);
              const Icon = ACTIONS[entry.action]?.icon ?? ScrollText;
              const sensitive = SENSITIVE.test(entry.action);
              const before = shown[index - 1];
              return (
                <Fragment key={entry.id}>
                  {before && formatDate(before.at) === day ? null : (
                    <tr className="border-b bg-canvas">
                      <th colSpan={4} scope="rowgroup" className="py-1.5 pl-5 text-left text-sm font-medium">
                        {day}
                      </th>
                    </tr>
                  )}
                  <tr className="h-10 border-b last:border-0">
                    <td className="py-1.5 pr-2 pl-5 font-mono text-xs text-ink-faint">
                      <time dateTime={entry.at}>{formatClock(entry.at)}</time>
                    </td>
                    <td className="p-2 py-1.5">
                      {entry.actor_name ?? SYSTEM}
                      {entry.viewing_as_name ? (
                        <span className="block text-xs text-warning">as {entry.viewing_as_name}</span>
                      ) : null}
                    </td>
                    <td className="p-2 py-1.5">
                      <span
                        className={cn('flex items-center gap-2', sensitive && 'font-medium text-warning')}
                      >
                        <Icon
                          className={cn('size-4 shrink-0', sensitive ? 'text-warning' : 'text-ink-faint')}
                          aria-hidden
                        />
                        {labelOf(entry.action)}
                      </span>
                    </td>
                    <td className="py-1.5 pr-5 pl-2 text-ink-soft">{describe(entry, titles)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {audit.hasNextPage ? (
        <div className="mt-3">
          <Button size="sm" disabled={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
            Load older entries
          </Button>
        </div>
      ) : null}
    </div>
  );
}
