'use client';

import { useMemo, useRef, useState } from 'react';

import { ErrorState, SkeletonRows } from '~/components/ui/states';
import { type Citation, fileUrl } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { momentOf } from '~/lib/evidence';
import { formatTime } from '~/lib/format';
import { usePassages } from '~/lib/hooks/queries';
import { withoutRepetition } from '~/lib/transcript';

import { Marked } from './marked';
import { type MediaElement, Player } from './player';
import type { SourceDocument } from './source-panel';

// A player stops at the nearest frame, which can lie just before the requested second.
const SEEK_TOLERANCE = 0.25;

type MediaSourceProps = { document: SourceDocument; citation?: Citation; sentence: string | null };

/** A player that starts at the cited moment, with the transcript below as a way to move around. */
export function MediaSource({ document, citation, sentence }: MediaSourceProps) {
  const player = useRef<MediaElement>(null);
  const cited = citation ? momentOf(citation, sentence) : null;
  const [time, setTime] = useState(cited?.start ?? 0);
  const { data, error, refetch } = usePassages(document.id);
  // The cited passage keeps a repeated sentence when that is the evidence.
  const passages = useMemo(
    () =>
      data &&
      withoutRepetition(data).map((passage, index) =>
        passage.id === citation?.chunk_id && sentence && !passage.content.includes(sentence)
          ? (data[index] ?? passage)
          : passage,
      ),
    [data, citation, sentence],
  );
  // Passages overlap by a sentence. The one that started last is being spoken.
  const speaking = passages?.findLast(({ t_start }) => (t_start ?? 0) <= time + SEEK_TOLERANCE)?.id;
  const seek = (seconds: number) => {
    if (!player.current) return;
    player.current.currentTime = seconds;
    // The browser may refuse to play, for example before the file has loaded. The position is set either way.
    player.current.play().catch(() => undefined);
  };
  return (
    <div>
      <div className="sticky top-0 z-10">
        <Player
          ref={player}
          kind={document.media_type.startsWith('video/') ? 'video' : 'audio'}
          src={fileUrl(document.id)}
          title={document.title}
          cited={cited}
          time={time}
          onTime={setTime}
        />
      </div>
      <h3 className="px-4 pt-4 pb-1 text-sm font-medium text-ink-soft">Transcript</h3>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {!data && !error ? <SkeletonRows count={5} label="Loading the transcript" /> : null}
      {data?.length === 0 ? (
        <p className="px-4 py-2 text-ink-soft">
          The transcript appears here when the file has been processed.
        </p>
      ) : null}
      <ol className="pb-4">
        {passages?.map((passage) => {
          const start = passage.t_start ?? 0;
          const current = passage.id === speaking;
          return (
            <li key={passage.id}>
              <button
                type="button"
                onClick={() => seek(start)}
                aria-current={current || undefined}
                className={cn(
                  'flex w-full gap-3 border-l-3 border-transparent py-2.5 pr-4 pl-3 text-left transition-colors hover:bg-sunken',
                  current && 'border-accent',
                )}
              >
                <span className="pt-0.5 font-mono text-xs text-accent">{formatTime(start)}</span>
                <span className="leading-6">
                  {passage.id === citation?.chunk_id ? (
                    <Marked text={passage.content} sentence={sentence} />
                  ) : (
                    passage.content
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
