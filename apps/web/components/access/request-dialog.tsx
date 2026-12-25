'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input, NativeSelect } from '~/components/ui/field';
import { useNotify } from '~/components/ui/toast';
import { type AccessRequestCreate, api, type Person } from '~/lib/api/client';

type RequestDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; managers: Person[] };

/** Asks for an account for a new colleague. An administrator decides; the invitation is sent after approval. */
export function RequestDialog({ open, onOpenChange, managers }: RequestDialogProps) {
  const notify = useNotify();
  const queries = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (body: AccessRequestCreate) => api('/access-requests', { method: 'POST', json: body }),
    onSuccess: () => {
      notify('Request sent to the administrators.');
      onOpenChange(false);
      return queries.invalidateQueries({ queryKey: ['requests'] });
    },
    onError: (failure) => setError(failure.message),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    send.mutate(Object.fromEntries(new FormData(event.currentTarget)) as AccessRequestCreate);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Request an account"
      description="An administrator reviews it, then your colleague gets an invitation by email."
    >
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name">
            {(id) => <Input id={id} name="full_name" autoComplete="off" required maxLength={120} />}
          </Field>
          <Field label="Work email">
            {(id) => (
              <Input id={id} name="email" type="email" autoComplete="off" spellCheck={false} required />
            )}
          </Field>
          <Field label="Job title">{(id) => <Input id={id} name="title" required maxLength={120} />}</Field>
          <Field label="Department">
            {(id) => <Input id={id} name="department" required maxLength={80} />}
          </Field>
        </div>
        <Field label="Reports to" hint="Their place in the chart decides which documents they can open.">
          {(id) => (
            <NativeSelect id={id} name="manager_id" required>
              {managers.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.full_name}, {person.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={send.isPending}>
            Send request
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
