'use client';

import { Maximize, Pause, Play } from 'lucide-react';
import { type KeyboardEvent, type RefObject, useState } from 'react';

import { cn } from '~/lib/cn';
import type { Moment } from '~/lib/evidence';
import { formatTime } from '~/lib/format';

const SPEEDS = [1, 1.25, 1.5, 2];
const STEP_SECONDS = 0.1;
const JUMP_SECONDS = 5;
const JUMPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

export type MediaElement = HTMLVideoElement & HTMLAudioElement;

type PlayerProps = {
  ref: RefObject<MediaElement | null>;
  kind: 'audio' | 'video';
  src: string;
  title: string;
  /** The cited words, where the player starts and which stay marked on the time line. */
  cited: Moment | null;
  time: number;
  onTime: (seconds: number) => void;
};

/** Sound or video with the controls of the product instead of those of the browser. */
export function Player({ ref, kind, src, title, cited, time, onTime }: PlayerProps) {
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const Media = kind;
  const toggle = () => {
    const media = ref.current;
    if (!media) return;
    if (media.paused) media.play().catch(() => undefined);
    else media.pause();
  };
  const moveTo = (seconds: number) => {
    const target = Math.min(Math.max(seconds, 0), duration);
    if (ref.current) ref.current.currentTime = target;
    onTime(target);
  };
  // Dragging is precise. The arrow keys jump, because single steps would take minutes.
  const jump = (event: KeyboardEvent) => {
    const direction = JUMPS[event.key];
    if (!direction) return;
    event.preventDefault();
    moveTo(time + direction * JUMP_SECONDS);
  };
  const changeSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
    setSpeed(next);
    if (ref.current) ref.current.playbackRate = next;
  };
  const Icon = playing ? Pause : Play;
  return (
    <div className="bg-night text-night-ink">
      <Media
        ref={ref}
        preload="metadata"
        src={src}
        aria-label={title}
        onClick={toggle}
        className={cn(kind === 'video' ? 'block max-h-[36vh] w-full cursor-pointer' : 'hidden')}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration);
          if (cited) event.currentTarget.currentTime = cited.start;
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
        onTimeUpdate={(event) => onTime(event.currentTarget.currentTime)}
      />
      {failed ? (
        <p role="alert" className="px-4 py-3">
          The recording could not be played. Open the original file instead.
        </p>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={toggle}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-night-ink text-night transition-colors hover:bg-white focus-visible:outline-highlight"
          >
            <Icon className={cn('size-4 fill-current', !playing && 'translate-x-px')} aria-hidden />
          </button>
          <span className="w-10 shrink-0 text-right font-mono text-xs">{formatTime(time)}</span>
          <div className="relative flex h-6 min-w-0 flex-1 items-center">
            <div className="absolute inset-x-0 h-1 overflow-hidden rounded-full bg-night-faint/40">
              <div
                className="h-full origin-left bg-night-ink"
                style={{ transform: `scaleX(${duration ? time / duration : 0})` }}
              />
            </div>
            {cited && duration > 0 ? (
              <span
                aria-hidden
                className="absolute h-1.5 min-w-1 rounded-sm bg-highlight"
                style={{
                  left: `${(cited.start / duration) * 100}%`,
                  width: `${(((cited.end ?? cited.start) - cited.start) / duration) * 100}%`,
                }}
              />
            ) : null}
            <input
              type="range"
              aria-label="Position"
              aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
              min={0}
              max={duration || 1}
              step={STEP_SECONDS}
              value={Math.min(time, duration || 1)}
              onKeyDown={jump}
              onChange={(event) => moveTo(Number(event.target.value))}
              className="absolute inset-0 scrubber w-full"
            />
          </div>
          <span className="shrink-0 font-mono text-xs text-night-faint">{formatTime(duration)}</span>
          <button
            type="button"
            aria-label={`Speed ${speed}`}
            onClick={changeSpeed}
            className="h-7 w-12 shrink-0 rounded-sm border border-night-faint/50 font-mono text-xs transition-colors hover:bg-night-soft focus-visible:outline-highlight"
          >
            {speed}x
          </button>
          {kind === 'video' ? (
            <button
              type="button"
              aria-label="Full screen"
              onClick={() => void ref.current?.requestFullscreen()}
              className="grid size-7 shrink-0 place-items-center rounded-sm transition-colors hover:bg-night-soft focus-visible:outline-highlight"
            >
              <Maximize className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      )}
      {cited && !failed ? (
        <p className="flex items-center gap-2 px-4 pb-3 text-xs text-night-faint">
          <span className="h-1.5 w-4 rounded-sm bg-highlight" aria-hidden />
          Cited words, {formatTime(cited.start)}
          {cited.end ? ` to ${formatTime(cited.end)}` : ''}
        </p>
      ) : null}
    </div>
  );
}
