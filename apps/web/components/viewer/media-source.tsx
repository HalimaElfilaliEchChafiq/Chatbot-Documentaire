'use client';

import { useMemo, useRef, useState } from 'react';

import { ErrorState, SkeletonRows } from '~/components/ui/states';
import { type Citation, fileUrl } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { formatTime } from '~/lib/format';
import { usePassages } from '~/lib/hooks/queries';
import { withoutRepetition } from '~/lib/transcript';

import type { SourceDocument } from './source-panel';

// A player stops at the nearest frame, which can lie just before the requested second.
const SEEK_TOLERANCE = 0.25;

/** A player that starts at the cited moment, with the transcript below as a way to move around. */
export function MediaSource({ document, citation }: { document: SourceDocument; citation?: Citation }) {
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [time, setTime] = useState(citation?.t_start ?? 0);
  const { data, error, refetch } = usePassages(document.id);
  const passages = useMemo(() => data && withoutRepetition(data), [data]);
  // Passages overlap by a sentence. The one that started last is being spoken.
  const speaking = passages?.findLast(({ t_start }) => (t_start ?? 0) <= time + SEEK_TOLERANCE)?.id;
  const Player = document.media_type.startsWith('video/') ? 'video' : 'audio';
  const seek = (seconds: number) => {
    if (!player.current) return;
    player.current.currentTime = seconds;
    // The browser may refuse to play, for example before the file has loaded. The position is set either way.
    player.current.play().catch(() => undefined);
  };
  return (
    <div>
      <div className="sticky top-0 z-10 border-b bg-night p-3">
        <Player
          ref={player}
          controls
          preload="metadata"
          src={fileUrl(document.id)}
          aria-label={document.title}
          className="block max-h-[36vh] w-full"
          onLoadedMetadata={() => {
            if (player.current && citation?.t_start) player.current.currentTime = citation.t_start;
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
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
      <ol className="px-1.5 pb-4">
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
                  'flex w-full gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-sunken',
                  current && 'bg-accent-soft',
                )}
              >
                <span className="pt-0.5 font-mono text-xs text-accent">{formatTime(start)}</span>
                <span className={cn(passage.id === citation?.chunk_id && 'bg-highlight/45')}>
                  {passage.content}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
