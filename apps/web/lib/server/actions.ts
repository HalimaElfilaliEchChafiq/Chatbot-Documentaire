'use server';

import { createHash } from 'node:crypto';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { getAuth } from './session';
import { VIEW_AS_COOKIE } from './view-as';

export type FormState = { error?: string; email?: string };

// The account service stores at most this many characters of a password.
const MAX_PASSWORD = 72;
const INVITATION_COOKIE = 'orgrag-invitation';
const INVITATION_SECONDS = 900;

const credentials = z.object({ email: z.email(), password: z.string().min(1) });
const invitation = z
  .object({
    token: z.string().min(1),
    password: z.string().min(12).max(MAX_PASSWORD),
    confirmation: z.string(),
  })
  .refine((value) => value.password === value.confirmation);

/** Only paths inside the application are accepted as a destination. */
const safePath = (value: FormDataEntryValue | null) =>
  typeof value === 'string' && /^\/[a-z]/.test(value) ? value : '/ask';

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get('email') ?? '');
  const parsed = credentials.safeParse({ email, password: form.get('password') });
  if (!parsed.success) return { error: 'Enter your work email address and your password.', email };
  const { error } = await (await getAuth()).auth.signInWithPassword(parsed.data);
  if (error) {
    const known = error.status === 400;
    return { error: known ? 'Email or password is incorrect.' : 'Sign-in is unavailable. Try again.', email };
  }
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect(safePath(form.get('next')));
}

export async function signOut() {
  // Other devices stay signed in. Whatever the account service answers, this browser forgets the session.
  await (await getAuth()).auth.signOut({ scope: 'local' }).catch(() => undefined);
  const store = await cookies();
  for (const { name } of store.getAll()) if (name.startsWith('sb-')) store.delete(name);
  store.delete(VIEW_AS_COOKIE);
  redirect('/sign-in');
}

export async function acceptInvitation(_: FormState, form: FormData): Promise<FormState> {
  const parsed = invitation.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { error: `Use 12 to ${MAX_PASSWORD} characters and enter the same password twice.` };
  const { auth } = await getAuth();
  const store = await cookies();
  // An invitation can be verified once. If saving the password then fails, this mark allows another attempt with the
  // session that the same invitation opened, and never with somebody else's session.
  const mark = createHash('sha256').update(parsed.data.token).digest('hex');
  if (store.get(INVITATION_COOKIE)?.value !== mark) {
    const verified = await auth.verifyOtp({ token_hash: parsed.data.token, type: 'invite' });
    if (verified.error)
      return {
        error: 'This invitation has expired or was already used. Ask your administrator for a new one.',
      };
    store.set(INVITATION_COOKIE, mark, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/accept-invite',
      maxAge: INVITATION_SECONDS,
    });
  }
  const updated = await auth.updateUser({ password: parsed.data.password });
  if (updated.error) return { error: 'The password could not be saved. Choose a different one.' };
  store.delete({ name: INVITATION_COOKIE, path: '/accept-invite' });
  store.delete(VIEW_AS_COOKIE);
  redirect('/ask');
}

export async function startViewingAs(personId: string) {
  const id = z.uuid().parse(personId);
  (await cookies()).set(VIEW_AS_COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function stopViewingAs() {
  (await cookies()).delete(VIEW_AS_COOKIE);
}
