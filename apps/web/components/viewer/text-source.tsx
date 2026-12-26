'use client';

import { FileClock } from 'lucide-react';
import { useCallback } from 'react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import type { Citation } from '~/lib/api/client';
import { usePassages } from '~/lib/hooks/queries';

import { Marked } from './marked';
import type { SourceDocument } from './source-panel';

type TextSourceProps = { document: SourceDocument; citation?: Citation; sentence: string | null };

/** The extracted text of a document, with the cited sentence marked. */
export function TextSource({ document, citation, sentence }: TextSourceProps) {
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
            <p className="leading-6 whitespace-pre-wrap">
              {cited ? <Marked text={passage.content} sentence={sentence} /> : passage.content}
            </p>
          </section>
        );
      })}
    </div>
  );
}
