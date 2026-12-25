'use client';

import { ErrorState } from '~/components/ui/states';

export default function ScreenError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState error={error} onRetry={reset} />;
}
