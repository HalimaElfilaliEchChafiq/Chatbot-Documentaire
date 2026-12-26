import type { Metadata } from 'next';

import { AuthFrame } from '~/components/auth/auth-frame';
import { SignInForm } from '~/components/auth/sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next, ended } = await searchParams;
  return (
    <AuthFrame title="Sign in">
      {ended ? (
        <p role="status" className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-warning">
          Your session has ended. Sign in to continue where you were.
        </p>
      ) : null}
      <SignInForm next={typeof next === 'string' ? next : undefined} />
    </AuthFrame>
  );
}
