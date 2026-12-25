import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import type { LibraryDocument } from '~/lib/api/client';

type StatusUpdate = Pick<LibraryDocument, 'id' | 'status' | 'stage' | 'progress' | 'error'>;

/** Follows processing while anything is queued, and writes each step straight into the document list. */
export function useStatusStream(active: boolean) {
  const queries = useQueryClient();
  useEffect(() => {
    if (!active) return;
    const source = new EventSource('/api/v1/documents/events');
    source.addEventListener('status', (event) => {
      const update = JSON.parse((event as MessageEvent<string>).data) as StatusUpdate;
      queries.setQueryData<LibraryDocument[]>(['documents'], (all) =>
        all?.map((item) => (item.id === update.id ? { ...item, ...update } : item)),
      );
    });
    source.addEventListener('end', () => {
      source.close();
      void queries.invalidateQueries({ queryKey: ['documents'] });
    });
    return () => source.close();
  }, [active, queries]);
}
