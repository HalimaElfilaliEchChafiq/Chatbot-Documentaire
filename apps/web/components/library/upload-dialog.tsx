'use client';

import { useQueryClient } from '@tanstack/react-query';
import { FileUp, X } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { type DragEvent, useEffect, useRef, useState } from 'react';

import { Button, IconButton } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { useNotify } from '~/components/ui/toast';
import { messageOf, type Scope } from '~/lib/api/client';
import { uploadDocument } from '~/lib/api/upload';
import { cn } from '~/lib/cn';
import { formatBytes, SCOPE_HELP, SCOPE_LABEL } from '~/lib/format';

const SCOPES: Scope[] = ['personal', 'team', 'corporate'];
const ACCEPT =
  '.pdf,.docx,.pptx,.md,.txt,.csv,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm,.mov';

type Entry = { file: File; error?: string };

type ScopeChoiceProps = { value: Scope; onChange: (scope: Scope) => void; disabled?: boolean };

export function ScopeChoice({ value, onChange, disabled }: ScopeChoiceProps) {
  return (
    <RadioGroup.Root
      aria-label="Who can read it"
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as Scope)}
      className="divide-y rounded-md border border-line-strong"
    >
      {SCOPES.map((scope) => {
        const Icon = SCOPE_ICON[scope];
        return (
          <RadioGroup.Item
            key={scope}
            value={scope}
            className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors first:rounded-t-md last:rounded-b-md hover:bg-sunken data-[state=checked]:bg-accent-soft"
          >
            <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong bg-surface">
              <RadioGroup.Indicator className="size-2 rounded-full bg-accent" />
            </span>
            <Icon className={cn('size-4 shrink-0', SCOPE_TEXT[scope])} aria-hidden />
            <span>
              <span className="block font-medium">{SCOPE_LABEL[scope]}</span>
              <span className="block text-sm text-ink-soft">{SCOPE_HELP[scope]}</span>
            </span>
          </RadioGroup.Item>
        );
      })}
    </RadioGroup.Root>
  );
}

export function UploadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [scope, setScope] = useState<Scope>('personal');
  const [progress, setProgress] = useState<{ index: number; fraction: number } | null>(null);
  const running = useRef<AbortController | null>(null);
  const sending = progress !== null;
  const [over, setOver] = useState(false);
  const queries = useQueryClient();
  useEffect(() => () => running.current?.abort(), []);
  const notify = useNotify();
  const add = (files: Iterable<File>) =>
    setEntries((all) => [...all, ...Array.from(files, (file) => ({ file }))]);

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (sending) return;
    add(event.dataTransfer.files);
  };

  const send = async () => {
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    const failed: Entry[] = [];
    let sent = 0;
    for (const [index, { file }] of entries.entries()) {
      const report = (fraction: number) => setProgress({ index, fraction });
      report(0);
      try {
        await uploadDocument(file, { scope, signal, onProgress: report });
        sent += 1;
      } catch (error) {
        if (signal.aborted) break;
        failed.push({ file, error: messageOf(error) });
      }
    }
    if (sent > 0) notify(sent === 1 ? 'File uploaded. Processing has started.' : `${sent} files uploaded.`);
    await queries.invalidateQueries({ queryKey: ['documents'] });
    if (signal.aborted) return;
    setProgress(null);
    setEntries(failed);
    if (failed.length === 0) onOpenChange(false);
  };

  /** Closing the dialog also stops what is still being sent. */
  const close = () => {
    running.current?.abort();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={close} title="Upload documents">
      <div className="grid gap-4">
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          className={cn(
            'flex cursor-pointer items-center gap-4 rounded-md border border-dashed border-line-strong p-5 transition-colors',
            'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:bg-sunken',
            over && !sending && 'border-accent bg-accent-soft',
            sending && 'cursor-not-allowed opacity-50',
          )}
        >
          <FileUp className="size-5 text-ink-soft" aria-hidden />
          <span>
            <span className="block font-medium">Choose files or drop them here</span>
            <span className="block text-sm text-ink-soft">
              PDF, Word, slides, text, CSV or images up to 50 MB. Audio and video up to 500 MB.
            </span>
          </span>
          <input
            type="file"
            multiple
            disabled={sending}
            accept={ACCEPT}
            className="sr-only"
            onChange={(event) => {
              add(event.target.files ?? []);
              event.target.value = '';
            }}
          />
        </label>
        {entries.length > 0 ? (
          <ul className="grid gap-1">
            {entries.map(({ file, error }, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{file.name}</span>
                  {error ? (
                    <span role="alert" className="block text-sm text-danger">
                      {error}
                    </span>
                  ) : null}
                  {progress?.index === index ? (
                    <progress
                      aria-label={`Sending ${file.name}`}
                      className="mt-1 h-1 w-full accent-accent"
                      value={progress.fraction}
                    />
                  ) : null}
                </span>
                <span className="font-mono text-xs text-ink-faint">{formatBytes(file.size)}</span>
                <IconButton
                  label={`Remove ${file.name}`}
                  disabled={sending}
                  onClick={() => setEntries((all) => all.filter((_, position) => position !== index))}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Who can read it</p>
          <ScopeChoice value={scope} onChange={setScope} disabled={sending} />
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={entries.length === 0 || sending} onClick={() => void send()}>
            {progress ? `Uploading ${progress.index + 1} of ${entries.length}` : 'Upload'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
