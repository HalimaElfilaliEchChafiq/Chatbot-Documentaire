'use client';

import 'react-pdf/dist/Page/TextLayer.css';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';

import { IconButton } from '~/components/ui/button';
import { ErrorState, Skeleton } from '~/components/ui/states';
import { type Citation, fileUrl } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { rangesOf } from '~/lib/evidence';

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

type Mark = { l: number; t: number; r: number; b: number };

/** Where a sentence stands on a rendered page, as shares of the page size. */
function marksOf(page: HTMLElement, sentence: string): Mark[] {
  const text = page.querySelector('.textLayer');
  const { left, top, width, height } = page.getBoundingClientRect();
  if (!text || !width || !height) return [];
  return rangesOf(text, sentence).map((range) => {
    const box = range.getBoundingClientRect();
    return {
      l: (box.left - left) / width,
      t: (box.top - top) / height,
      r: (box.right - left) / width,
      b: (box.bottom - top) / height,
    };
  });
}

type PdfSourceProps = { document: SourceDocument; citation?: Citation; sentence: string | null };

/** One page at a time, with the cited sentence marked. */
export default function PdfSource({ document, citation, sentence }: PdfSourceProps) {
  const frame = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(citation?.page ?? 1);
  const [failure, setFailure] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  // Null until the text of the page is in place. Empty when the sentence is not in it, as on a scan.
  const [marks, setMarks] = useState<{ page: number; found: Mark[] } | null>(null);
  // A passage can run over several pages. They are tried in order until the sentence is found.
  const cited = [...new Set([citation?.page ?? 1, ...(citation?.boxes ?? []).map((box) => box.page)])];
  const [attempt, setAttempt] = useState<number | null>(sentence ? 0 : null);
  const turnTo = (next: number) => {
    setAttempt(null);
    setPage(next);
  };
  const passage = citation?.boxes.filter((box) => box.page === page) ?? [];
  const found = marks?.page === page ? marks.found : null;
  // The whole passage is marked only when its supporting sentence cannot be shown.
  const boxes = found === null ? [] : found.length > 0 ? found : passage;
  const locate = () => {
    const places = sheet.current && sentence ? marksOf(sheet.current, sentence) : [];
    if (attempt !== null && places.length === 0 && cited.length > 1) {
      const next = cited[attempt + 1];
      setAttempt(next === undefined ? null : attempt + 1);
      setPage(next ?? cited[0] ?? 1);
      return;
    }
    setAttempt(null);
    setMarks({ page, found: places });
  };
  useEffect(() => {
    if (marks) mark.current?.scrollIntoView({ block: 'center' });
  }, [marks]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width - PADDING));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  if (failure) return <ErrorState message="The PDF could not be opened." onRetry={() => setFailure(false)} />;
  return (
    <div ref={frame} className="min-h-full bg-sunken">
      <div className="sticky top-0 z-10 flex h-11 items-center justify-center gap-2 border-b bg-surface">
        {pages > 1 ? (
          <IconButton label="Previous page" disabled={page <= 1} onClick={() => turnTo(page - 1)}>
            <ChevronLeft />
          </IconButton>
        ) : null}
        <span className="font-mono text-sm">
          Page {page} of {pages || '-'}
        </span>
        {pages > 1 ? (
          <IconButton label="Next page" disabled={page >= pages} onClick={() => turnTo(page + 1)}>
            <ChevronRight />
          </IconButton>
        ) : null}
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
            inputRef={sheet}
            onRenderTextLayerSuccess={locate}
            onRenderTextLayerError={locate}
          >
            {boxes.map((box, index) => (
              <div
                key={index}
                ref={index === 0 ? mark : undefined}
                data-testid="citation-mark"
                className={cn(
                  'pointer-events-none absolute rounded-sm mix-blend-multiply',
                  found?.length ? 'bg-highlight' : 'bg-highlight/45',
                )}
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
