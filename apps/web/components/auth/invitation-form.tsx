'use client';

import { useActionState } from 'react';

import { Button } from '~/components/ui/button';
import { Field, Input } from '~/components/ui/field';
import { acceptInvitation, type FormState } from '~/lib/server/actions';

const MIN_PASSWORD = 12;
const MAX_PASSWORD = 72;

export function InvitationForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptInvitation, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label="New password" hint="At least 12 characters.">
        {(id) => (
          <Input
            id={id}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD}
            maxLength={MAX_PASSWORD}
            required
            autoFocus
          />
        )}
      </Field>
      <Field label="Repeat the password">
        {(id) => <Input id={id} name="confirmation" type="password" autoComplete="new-password" required />}
      </Field>
      {state.error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={pending}>
        Create account
      </Button>
    </form>
  );
}
