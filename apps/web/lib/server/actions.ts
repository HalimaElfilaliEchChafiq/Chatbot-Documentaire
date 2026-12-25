'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { getAuth } from './session';
import { VIEW_AS_COOKIE } from './view-as';

export type FormState = { error?: string; email?: string };

const credentials = z.object({ email: z.email(), password: z.string().min(1) });
const invitation = z
  .object({ token: z.string().min(1), password: z.string().min(12), confirmation: z.string() })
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
  redirect(safePath(form.get('next')));
}

export async function signOut() {
  await (await getAuth()).auth.signOut();
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect('/sign-in');
}

export async function acceptInvitation(_: FormState, form: FormData): Promise<FormState> {
  const parsed = invitation.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: 'Use at least 12 characters and enter the same password twice.' };
  const { auth } = await getAuth();
  const verified = await auth.verifyOtp({ token_hash: parsed.data.token, type: 'invite' });
  if (verified.error)
    return { error: 'This invitation has expired or was already used. Ask your manager for a new one.' };
  const updated = await auth.updateUser({ password: parsed.data.password });
  if (updated.error) return { error: 'The password could not be saved. Choose a different one.' };
  redirect('/ask');
}

export async function startViewingAs(personId: string) {
  const id = z.uuid().parse(personId);
  (await cookies()).set(VIEW_AS_COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function stopViewingAs() {
  (await cookies()).delete(VIEW_AS_COOKIE);
}
