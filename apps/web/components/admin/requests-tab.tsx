'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronRight, MailCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input } from '~/components/ui/field';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { useNotify } from '~/components/ui/toast';
import { type AccessRequest, api, messageOf, type Person } from '~/lib/api/client';
import { formatMoment } from '~/lib/format';
import { useAccess, usePeople, useRequests } from '~/lib/hooks/queries';

import { RequestStatus } from './request-status';

// With more requests than this, the lists of documents start closed.
const OPEN_AT_MOST = 3;

/** A new colleague starts with the corporate files of everyone above, so with those of the manager and upwards. */
function FirstDocuments({ request, line, open }: { request: AccessRequest; line: string[]; open: boolean }) {
  const { data } = useAccess(request.manager_id, true);
  if (!data) return null;
  const files = data.filter(({ scope, rule }) => scope === 'corporate' && rule !== 'reports_to_you');
  const sharers = [...new Set(files.map(({ granted_by_name: name }) => name))].sort(
    (one, other) => line.indexOf(one) - line.indexOf(other),
  );
  return (
    <details open={open} className="group mt-3">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-2 font-medium text-ink">
        <Building2 className="size-4 text-corporate" aria-hidden />
        Will be able to open {files.length} corporate {files.length === 1 ? 'document' : 'documents'}
        <ChevronRight
          className="size-4 text-ink-faint transition-transform group-open:rotate-90"
          aria-hidden
        />
      </summary>
      <dl className="mt-2 grid gap-y-2 pl-6 text-sm">
        {sharers.map((name) => (
          <div key={name} className="grid gap-x-4 md:grid-cols-[9rem_1fr]">
            <dt className="font-medium text-ink">{name}</dt>
            <dd className="text-pretty">
              {files
                .filter(({ granted_by_name: sharer }) => sharer === name)
                .map(({ document_id: id, title }) => (
                  <span key={id} className="mr-5 inline-block">
                    {title ?? 'A file whose title you may not see'}
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Everyone above a new colleague, from the top of the company down to the manager. */
function lineAbove(people: Person[], managerId: string): Person[] {
  const above: Person[] = [];
  for (let next: string | null = managerId; next;) {
    const person = people.find(({ id }) => id === next);
    if (person) above.unshift(person);
    next = person?.manager_id ?? null;
  }
  return above;
}

/** The reporting line, drawn like the path in the chart: corporate files travel along it to the new colleague. */
function Line({ above, name }: { above: Person[]; name: string }) {
  return (
    <p
      role="img"
      aria-label={`${[...above.map(({ full_name: manager }) => manager), name].join(', then ')}`}
      className="flex flex-wrap items-center gap-y-1.5 text-sm font-medium text-ink"
    >
      {above.map(({ id, full_name: manager }) => (
        <span key={id} className="flex items-center">
          <span className="rounded-sm border border-corporate bg-corporate-soft px-2 py-0.5">{manager}</span>
          <svg viewBox="0 0 28 10" className="h-2.5 w-7 fill-corporate">
            <path d="M0 4h20v2H0zM28 5l-8-5v10z" />
          </svg>
        </span>
      ))}
      <span className="rounded-sm border border-dashed border-ink px-2 py-0.5">{name}</span>
    </p>
  );
}

export function RequestsTab() {
  const { data, error, isPending, refetch } = useRequests();
  const people = usePeople();
  const queries = useQueryClient();
  const notify = useNotify();
  const [declining, setDeclining] = useState<AccessRequest | null>(null);
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: ({ id, approve, reason }: { id: string; approve: boolean; reason?: string }) =>
      api(`/access-requests/${id}/decision`, { method: 'POST', json: { approve, note: reason || null } }),
    onSuccess: (_, { approve }) => {
      notify(approve ? 'Approved. The invitation is on its way.' : 'Request declined.');
      setDeclining(null);
      setNote('');
      return Promise.all(
        ['requests', 'people', 'audit'].map((key) => queries.invalidateQueries({ queryKey: [key] })),
      );
    },
    onError: (failure) => notify(messageOf(failure), 'error'),
  });

  const invite = useMutation({
    mutationFn: (personId: string) => api(`/people/${personId}/invitation`, { method: 'POST' }),
    onSuccess: () => {
      notify('A new invitation is on its way.');
      return queries.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: (failure) => notify(messageOf(failure), 'error'),
  });
  const personOf = (request: AccessRequest) =>
    request.status === 'approved' ? people.data?.find(({ email }) => email === request.email) : undefined;
  const startDeclining = (request: AccessRequest) => {
    setNote('');
    setDeclining(request);
  };

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <SkeletonRows label="Loading requests" />;
  if (data.length === 0) {
    return (
      <EmptyState icon={MailCheck} title="No account requests">
        Managers send requests from the Access page. They appear here for a decision.
      </EmptyState>
    );
  }
  const waiting = data.filter(({ status }) => status === 'pending').length;
  return (
    <div>
      <ul className="divide-y border-b bg-surface">
        {data.map((request) => {
          const invited = personOf(request);
          const above = lineAbove(people.data ?? [], request.manager_id);
          return (
            <li key={request.id} className="flex flex-wrap items-start gap-x-8 gap-y-3 px-4 py-5 md:px-8">
              <div className="w-72">
                <p className="text-lg font-semibold">{request.full_name}</p>
                <p className="text-ink-soft">
                  {request.title}, {request.department}
                </p>
                <p className="font-mono text-xs text-ink-faint">{request.email}</p>
                <p className="mt-2 text-sm text-ink-faint">
                  Requested by {request.requested_by_name},{' '}
                  <time dateTime={request.created_at}>{formatMoment(request.created_at)}</time>
                </p>
              </div>
              <div className="min-w-72 flex-1 text-ink-soft">
                <Line above={above} name={request.full_name} />
                {request.status === 'pending' ? (
                  <FirstDocuments
                    request={request}
                    line={above.map(({ full_name: name }) => name)}
                    open={waiting <= OPEN_AT_MOST}
                  />
                ) : null}
                {request.note ? <p className="mt-2 text-sm">Note: {request.note}</p> : null}
              </div>
              <div className="flex w-52 justify-end gap-2">
                {request.status === 'pending' ? (
                  <>
                    <Button size="sm" disabled={decide.isPending} onClick={() => startDeclining(request)}>
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: request.id, approve: true })}
                    >
                      Approve
                    </Button>
                  </>
                ) : (
                  <span className="flex flex-col items-end gap-1">
                    <RequestStatus status={request.status} />
                    {invited ? (
                      <Button
                        size="sm"
                        variant="quiet"
                        className="-mr-2.5"
                        disabled={invite.isPending}
                        onClick={() => invite.mutate(invited.id)}
                      >
                        Send invitation again
                      </Button>
                    ) : null}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={declining !== null}
        onOpenChange={() => setDeclining(null)}
        title="Decline this request?"
        description={declining ? `${declining.full_name} will not get an account.` : undefined}
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (declining) decide.mutate({ id: declining.id, approve: false, reason: note });
          }}
        >
          <Field label="Reason (optional)" hint="The requesting manager can read it.">
            {(id) => (
              <Input id={id} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDeclining(null)}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={decide.isPending}>
              Decline request
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
