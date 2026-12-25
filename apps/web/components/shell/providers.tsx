'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { ToastProvider } from '~/components/ui/toast';
import { ApiError } from '~/lib/api/client';

const STALE_MS = 30_000;
const MAX_RETRIES = 2;
const SERVER_ERROR = 500;

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: STALE_MS,
            retry: (count, error) =>
              count < MAX_RETRIES && !(error instanceof ApiError && error.status < SERVER_ERROR),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
