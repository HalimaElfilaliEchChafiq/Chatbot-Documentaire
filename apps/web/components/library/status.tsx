import { CircleAlert } from 'lucide-react';

import type { LibraryDocument } from '~/lib/api/client';

type StatusProps = { document: Pick<LibraryDocument, 'status' | 'stage' | 'progress' | 'title'> };

/** Processing state: nothing special when ready, otherwise the step and how far it is. */
export function Status({ document }: StatusProps) {
  if (document.status === 'ready') return <span className="text-ink-soft">Ready</span>;
  if (document.status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-danger">
        <CircleAlert className="size-3.5" aria-hidden />
        Failed
      </span>
    );
  }
  return (
    <span className="grid gap-1">
      <span className="flex justify-between gap-2 text-sm">
        <span className="truncate">{document.status === 'queued' ? 'Waiting' : document.stage}</span>
        <span className="font-mono text-xs">{document.progress}%</span>
      </span>
      <progress
        max={100}
        value={document.progress}
        aria-label={`Processing ${document.title}`}
        className="h-1 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-sunken [&::-webkit-progress-value]:bg-accent [&::-webkit-progress-value]:transition-[width]"
      />
    </span>
  );
}
