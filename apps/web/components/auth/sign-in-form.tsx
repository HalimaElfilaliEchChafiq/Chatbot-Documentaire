'use client';

import { useActionState } from 'react';

import { Button } from '~/components/ui/button';
import { Field, Input } from '~/components/ui/field';
import { type FormState, signIn } from '~/lib/server/actions';

export function SignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next ?? ''} />
      <Field label="Work email">
        {(id) => (
          <Input
            id={id}
            name="email"
            type="email"
            autoComplete="username"
            spellCheck={false}
            required
            autoFocus
            defaultValue={state.email}
          />
        )}
      </Field>
      <Field label="Password">
        {(id) => <Input id={id} name="password" type="password" autoComplete="current-password" required />}
      </Field>
      {state.error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? 'Signing in' : 'Sign in'}
      </Button>
      <div className="text-sm text-ink-soft">
        <p>No account? Ask your manager to request one.</p>
        <p>Forgot your password? Ask your administrator.</p>
      </div>
    </form>
  );
}
