import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import type { LibraryDocument } from '~/lib/api/client';

type StatusUpdate = Pick<LibraryDocument, 'id' | 'status' | 'stage' | 'progress' | 'error'>;

const FIRST_WAIT_MS = 2000;
const LONGEST_WAIT_MS = 30_000;

/**
 * Follows processing while anything is queued, and writes each step straight into the document list. The server
 * ends a stream after a while, so it is opened again for as long as there is something to follow.
 */
export function useStatusStream(active: boolean) {
  const queries = useQueryClient();
  const [failures, setFailures] = useState(0);
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (!active) return;
    const source = new EventSource('/api/v1/documents/events');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reopen = (count: number) => {
      source.close();
      timer = setTimeout(
        () => {
          setFailures(count);
          setOpened((number) => number + 1);
        },
        Math.min(FIRST_WAIT_MS * 2 ** count, LONGEST_WAIT_MS),
      );
    };
    source.addEventListener('status', (event) => {
      const update = JSON.parse((event as MessageEvent<string>).data) as StatusUpdate;
      queries.setQueryData<LibraryDocument[]>(['documents'], (all) =>
        all?.map((item) => (item.id === update.id ? { ...item, ...update } : item)),
      );
      if (update.status === 'ready') void queries.invalidateQueries({ queryKey: ['passages', update.id] });
    });
    source.addEventListener('end', () => {
      void queries.invalidateQueries({ queryKey: ['documents'] });
      reopen(0);
    });
    source.addEventListener('error', () => {
      // The browser reconnects by itself after an interruption, but not after an error response.
      if (source.readyState === EventSource.CLOSED) reopen(failures + 1);
    });
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [active, failures, opened, queries]);
}
