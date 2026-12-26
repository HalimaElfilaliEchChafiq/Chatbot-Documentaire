'use client';

import { FileClock } from 'lucide-react';
import { useCallback } from 'react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import type { Citation } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { usePassages } from '~/lib/hooks/queries';

import type { SourceDocument } from './source-panel';

/** The extracted text of a document, with the cited passage marked. */
export function TextSource({ document, citation }: { document: SourceDocument; citation?: Citation }) {
  const { data, error, refetch } = usePassages(document.id);
  const reveal = useCallback((node: HTMLElement | null) => node?.scrollIntoView({ block: 'center' }), []);
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <SkeletonRows label="Loading the text" />;
  if (data.length === 0) {
    return (
      <EmptyState icon={FileClock} title="No text yet">
        The text appears here when the file has been processed.
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-4 p-4">
      {data.map((passage, index) => {
        const cited = passage.id === citation?.chunk_id;
        const newSection = passage.section && passage.section !== data[index - 1]?.section;
        return (
          <section key={passage.id} ref={cited ? reveal : undefined}>
            {newSection ? (
              <h3 className="mb-1 text-sm font-medium text-ink-faint">{passage.section}</h3>
            ) : null}
            <p className={cn('whitespace-pre-wrap', cited && 'rounded-sm bg-highlight/45 p-2')}>
              {passage.content}
            </p>
          </section>
        );
      })}
    </div>
  );
}
