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

/** A new colleague starts with the corporate files of everyone above, so with those of the manager and upwards. */
function FirstDocuments({ request }: { request: AccessRequest }) {
  const { data } = useAccess(request.manager_id, true);
  if (!data) return null;
  const count = data.filter(({ scope, rule }) => scope === 'corporate' && rule !== 'reports_to_you').length;
  return (
    <p className="mt-1 flex items-center gap-1.5 font-medium text-corporate">
      <Building2 className="size-3.5" aria-hidden />
      Will be able to open {count} corporate {count === 1 ? 'document' : 'documents'}
    </p>
  );
}

/** The reporting line from the top of the company to the new colleague. */
function Line({ people, managerId, name }: { people: Person[]; managerId: string; name: string }) {
  const above: Person[] = [];
  for (let next: string | null = managerId; next;) {
    const person = people.find(({ id }) => id === next);
    if (person) above.unshift(person);
    next = person?.manager_id ?? null;
  }
  return (
    <p
      aria-label={`Reports to ${above.at(-1)?.full_name ?? 'nobody'}`}
      className="flex flex-wrap items-center gap-1"
    >
      {above.map(({ id, full_name: manager }) => (
        <span key={id} className="flex items-center gap-1">
          {manager}
          <ChevronRight className="size-3.5 text-ink-faint" aria-hidden />
        </span>
      ))}
      <span className="font-medium text-ink">{name}</span>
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
  return (
    <div className="max-w-6xl px-4 py-6 md:px-8">
      <ul className="divide-y rounded-lg border bg-surface">
        {data.map((request) => {
          const invited = personOf(request);
          return (
            <li key={request.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
              <div className="min-w-60 flex-1">
                <p className="text-lg font-semibold">{request.full_name}</p>
                <p className="text-ink-soft">
                  {request.title}, {request.department}
                </p>
                <p className="font-mono text-xs text-ink-faint">{request.email}</p>
              </div>
              <div className="min-w-72 flex-2 text-ink-soft">
                <Line people={people.data ?? []} managerId={request.manager_id} name={request.full_name} />
                {request.status === 'pending' ? <FirstDocuments request={request} /> : null}
                <p className="text-sm text-ink-faint">
                  Requested by {request.requested_by_name},{' '}
                  <time dateTime={request.created_at}>{formatMoment(request.created_at)}</time>
                </p>
                {request.note ? <p className="text-sm text-ink-faint">Note: {request.note}</p> : null}
              </div>
              <div className="flex w-52 justify-end gap-2">
                {request.status === 'pending' ? (
                  <>
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={decide.isPending}
                      onClick={() => startDeclining(request)}
                    >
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
