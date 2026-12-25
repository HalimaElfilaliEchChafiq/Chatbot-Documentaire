import type { Metadata } from 'next';

import { AuthFrame } from '~/components/auth/auth-frame';
import { InvitationForm } from '~/components/auth/invitation-form';

export const metadata: Metadata = { title: 'Accept invitation' };

export default async function AcceptInvitePage({ searchParams }: PageProps<'/accept-invite'>) {
  const { token_hash: token } = await searchParams;
  if (typeof token !== 'string') {
    return (
      <AuthFrame title="This link is incomplete">
        <p className="text-ink-soft">
          Open the link from your invitation email again, or ask your manager for a new one.
        </p>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Choose your password">
      <InvitationForm token={token} />
    </AuthFrame>
  );
}
