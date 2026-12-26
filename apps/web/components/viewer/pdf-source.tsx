'use client';

import 'react-pdf/dist/Page/TextLayer.css';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';

import { IconButton } from '~/components/ui/button';
import { ErrorState, Skeleton } from '~/components/ui/states';
import { type Citation, fileUrl } from '~/lib/api/client';

import type { SourceDocument } from './source-panel';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

// Fonts, character maps and image decoders for files that do not bring their own.
const PDF_OPTIONS = {
  cMapUrl: '/pdfjs/cmaps/',
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  wasmUrl: '/pdfjs/wasm/',
};
const PADDING = 32;
const percent = (value: number) => `${value * 100}%`;

/** One page at a time, with the cited passage marked. */
export default function PdfSource({ document, citation }: { document: SourceDocument; citation?: Citation }) {
  const frame = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(citation?.page ?? 1);
  const [failure, setFailure] = useState(false);
  const boxes = citation?.boxes.filter((box) => box.page === page) ?? [];

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width - PADDING));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  if (failure) return <ErrorState message="The PDF could not be opened." onRetry={() => setFailure(false)} />;
  return (
    <div ref={frame} className="min-h-full bg-sunken">
      <div className="sticky top-0 z-10 flex items-center justify-center gap-2 border-b bg-surface py-1.5">
        <IconButton label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft />
        </IconButton>
        <span className="font-mono text-sm">
          Page {page} of {pages || '-'}
        </span>
        <IconButton label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          <ChevronRight />
        </IconButton>
      </div>
      {width > 0 ? (
        <Document
          file={fileUrl(document.id)}
          options={PDF_OPTIONS}
          loading={<Skeleton className="m-4 aspect-[1/1.4] bg-surface" />}
          onLoadSuccess={({ numPages }) => setPages(numPages)}
          onLoadError={() => setFailure(true)}
          className="p-4"
        >
          <Page
            pageNumber={page}
            width={width}
            renderAnnotationLayer={false}
            loading={<Skeleton className="aspect-[1/1.4] bg-surface" />}
            className="relative shadow-overlay"
            onRenderSuccess={() => mark.current?.scrollIntoView({ block: 'center' })}
          >
            {boxes.map((box, index) => (
              <div
                key={index}
                ref={index === 0 ? mark : undefined}
                data-testid="citation-mark"
                className="pointer-events-none absolute rounded-sm bg-highlight/45 mix-blend-multiply"
                style={{
                  left: percent(box.l),
                  top: percent(box.t),
                  width: percent(box.r - box.l),
                  height: percent(box.b - box.t),
                }}
              />
            ))}
          </Page>
        </Document>
      ) : null}
    </div>
  );
}
