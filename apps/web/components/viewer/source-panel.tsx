'use client';

import { ExternalLink, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { type ReactNode, useRef } from 'react';

import { IconButton } from '~/components/ui/button';
import { ScopeBadge } from '~/components/ui/scope';
import { Skeleton } from '~/components/ui/states';
import { type Citation, fileUrl, type LibraryDocument } from '~/lib/api/client';
import { useEscape, useMediaQuery, useOverlay } from '~/lib/hooks/use-overlay';

import { MediaSource } from './media-source';
import { TextSource } from './text-source';

const PdfSource = dynamic(() => import('./pdf-source'), {
  ssr: false,
  loading: () => <Skeleton className="m-4 aspect-[1/1.4]" />,
});

export type SourceDocument = Pick<LibraryDocument, 'id' | 'title' | 'scope' | 'media_type'>;

/**
 * `sentence` is the part of the passage that supports the answer. `visit` counts how often a citation was chosen, so that choosing the same one again returns to
 * its place.
 */
type SourceProps = {
  document: SourceDocument;
  citation?: Citation;
  sentence?: string | null;
  visit?: number;
};
const COVERS_PAGE = '(width < 64rem)';

/** Shows the original document in the form that suits its type, opened at the cited place. */
export function SourceContent({ document, citation, sentence = null, visit = 0 }: SourceProps) {
  const key = `${document.id}:${citation?.chunk_id ?? ''}:${visit}`;
  if (document.media_type === 'application/pdf')
    return <PdfSource key={key} document={document} citation={citation} sentence={sentence} />;
  if (/^(audio|video)\//.test(document.media_type)) {
    return <MediaSource key={key} document={document} citation={citation} sentence={sentence} />;
  }
  return (
    <>
      {document.media_type.startsWith('image/') ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by the API behind the session, not optimisable
        <img src={fileUrl(document.id)} alt={document.title} className="min-h-64 w-full border-b bg-sunken" />
      ) : null}
      <TextSource key={key} document={document} citation={citation} sentence={sentence} />
    </>
  );
}

type SourcePanelProps = SourceProps & { onClose: () => void; children?: ReactNode };

export function SourcePanel({ document, citation, sentence, visit, onClose, children }: SourcePanelProps) {
  const panel = useRef<HTMLElement>(null);
  const covering = useMediaQuery(COVERS_PAGE);
  useOverlay(panel, covering);
  useEscape(true, onClose);
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      {...(covering ? { role: 'dialog', 'aria-modal': true } : {})}
      aria-label={`Source: ${document.title}`}
      className="flex w-[clamp(24rem,38vw,44rem)] shrink-0 animate-panel flex-col border-l bg-surface outline-none max-lg:fixed max-lg:inset-0 max-lg:z-30 max-lg:w-full max-lg:border-0"
    >
      <header className="flex items-start gap-3 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-pretty">{document.title}</h2>
          <ScopeBadge scope={document.scope} className="mt-1.5" />
        </div>
        <a
          href={fileUrl(document.id)}
          target="_blank"
          rel="noreferrer"
          aria-label="Open the original file"
          title="Open the original file"
          className="grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <ExternalLink className="size-4" />
        </a>
        <IconButton label="Close source" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      {children}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <SourceContent document={document} citation={citation} sentence={sentence} visit={visit} />
      </div>
    </aside>
  );
}
