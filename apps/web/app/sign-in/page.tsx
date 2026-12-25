import type { Metadata } from 'next';

import { AuthFrame } from '~/components/auth/auth-frame';
import { SignInForm } from '~/components/auth/sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next } = await searchParams;
  return (
    <AuthFrame title="Sign in">
      <SignInForm next={typeof next === 'string' ? next : undefined} />
    </AuthFrame>
  );
}
