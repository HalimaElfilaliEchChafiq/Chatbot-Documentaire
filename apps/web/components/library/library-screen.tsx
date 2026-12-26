'use client';

import { FileSearch, FileText, Search, Upload } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Segmented } from '~/components/ui/segmented';
import { SCOPE_ICON, SCOPE_TEXT } from '~/components/ui/scope';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { SourcePanel } from '~/components/viewer/source-panel';
import type { Scope } from '~/lib/api/client';
import { SCOPE_LABEL, SCOPES } from '~/lib/format';
import { useDocuments, useMe } from '~/lib/hooks/queries';
import { useStatusStream } from '~/lib/hooks/use-status-stream';

import { DocumentDetails } from './document-details';
import { DocumentTable } from './document-table';
import { UploadDialog } from './upload-dialog';

type Filter = 'all' | Scope;
const FILTERS: Filter[] = ['all', ...SCOPES];

/** Changes one part of the address, so that the filter and the open document can be shared and restored. */
function setParameter(name: 'document' | 'scope', value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(null, '', url);
}
const select = (id: string | null) => setParameter('document', id);

export function LibraryScreen() {
  const documents = useDocuments();
  const me = useMe();
  const parameters = useSearchParams();
  const selectedId = parameters.get('document');
  const filter = FILTERS.find((value) => value === parameters.get('scope')) ?? 'all';
  const setFilter = (value: Filter) => setParameter('scope', value === 'all' ? null : value);
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);
  const readOnly = Boolean(me.data?.viewing_as);
  const all = useMemo(() => documents.data ?? [], [documents.data]);
  useStatusStream(all.some(({ status }) => status === 'queued' || status === 'processing'));

  const shown = useMemo(() => {
    const wanted = text.trim().toLowerCase();
    return all.filter(
      (document) =>
        (filter === 'all' || document.scope === filter) &&
        `${document.title} ${document.owner_name} ${document.filename}`.toLowerCase().includes(wanted),
    );
  }, [all, filter, text]);
  const selected = all.find((document) => document.id === selectedId);

  return (
    <div className="flex h-full">
      <section className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title="Library"
          description="Every document you can open, and nothing else."
          actions={
            readOnly ? null : (
              <Button variant="primary" onClick={() => setUploading(true)}>
                <Upload />
                Upload
              </Button>
            )
          }
        />
        <div className="flex flex-wrap items-center gap-3 px-4 pb-3 md:px-8">
          <Segmented
            label="Scope"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map((value) => ({
              value,
              label: value === 'all' ? 'All' : SCOPE_LABEL[value],
              icon: value === 'all' ? undefined : SCOPE_ICON[value],
              iconClass: value === 'all' ? undefined : SCOPE_TEXT[value],
              count: value === 'all' ? all.length : all.filter((document) => document.scope === value).length,
            }))}
          />
          <div className="relative min-w-52 flex-1 max-md:basis-full md:max-w-80">
            <Search className="absolute top-2.5 left-3 size-4 text-ink-faint" aria-hidden />
            <Input
              type="search"
              aria-label="Filter by title or owner"
              placeholder="Filter by title or owner…"
              className="pl-9"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t">
          {documents.error ? (
            <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
          ) : documents.isPending ? (
            <SkeletonRows label="Loading documents" />
          ) : shown.length > 0 ? (
            <DocumentTable documents={shown} selectedId={selectedId} onSelect={select} />
          ) : all.length > 0 ? (
            <EmptyState
              icon={FileSearch}
              title="No document matches these filters"
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setFilter('all');
                    setText('');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState icon={FileText} title="No documents yet">
              Upload a file and choose who may read it. It can be searched as soon as it is processed.
            </EmptyState>
          )}
        </div>
      </section>
      {selected ? (
        <SourcePanel document={selected} onClose={() => select(null)}>
          <DocumentDetails
            key={selected.id}
            document={selected}
            readOnly={readOnly}
            onDeleted={() => select(null)}
          />
        </SourcePanel>
      ) : null}
      {uploading ? <UploadDialog open onOpenChange={setUploading} /> : null}
    </div>
  );
}
