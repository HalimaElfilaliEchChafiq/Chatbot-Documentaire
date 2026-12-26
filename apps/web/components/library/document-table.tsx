'use client';

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  type LucideIcon,
  Mic,
  Presentation,
} from 'lucide-react';

import { ScopeText } from '~/components/ui/scope';
import type { LibraryDocument } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { formatDate, mediaKind, shortRule } from '~/lib/format';

import { Status } from './status';

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});
const column = createColumnHelper<typeof features, LibraryDocument>();

// Less important columns leave first when the preview or a narrow screen takes the space.
const COLUMN_CLASS: Record<string, string> = {
  title: 'w-[33%] @max-3xl:w-auto',
  scope: 'w-[11%] @max-3xl:w-32 @max-lg:hidden',
  owner_name: 'w-[14%] @max-3xl:hidden',
  kind: 'w-[10%] @max-4xl:hidden',
  created_at: 'w-[11%] @max-4xl:hidden',
  access: 'w-[21%] pr-8 @max-3xl:w-52 @max-md:hidden',
};
const KIND_ICON: Record<string, LucideIcon> = {
  Audio: Mic,
  Video: Film,
  Image: ImageIcon,
  Slides: Presentation,
  CSV: FileSpreadsheet,
};
const waiting = ({ status }: LibraryDocument) => status !== 'ready';

/** On narrow screens a second line carries what the hidden columns would say. */
function Title({ document }: { document: LibraryDocument }) {
  const { title, scope, owner_name: owner } = document;
  const kind = mediaKind(document.media_type);
  const Icon = KIND_ICON[kind] ?? FileText;
  return (
    <span className="block py-1.5">
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <Icon className="hidden size-4 shrink-0 text-ink-faint @max-4xl:block" aria-hidden />
        <span className="sr-only @4xl:hidden">, {kind}</span>
      </span>
      <span className="hidden items-center gap-2 text-sm text-ink-soft @max-lg:flex">
        <ScopeText scope={scope} />
        <span className="min-w-0 flex-1 truncate">{shortRule(document.access_reason, owner)}</span>
        <time className="shrink-0">{formatDate(document.created_at)}</time>
      </span>
      {waiting(document) ? (
        <span className="hidden pt-1 @max-md:block">
          <Status document={document} />
        </span>
      ) : null}
    </span>
  );
}

function Kind({ mediaType }: { mediaType: string }) {
  const name = mediaKind(mediaType);
  const Icon = KIND_ICON[name] ?? FileText;
  return (
    <span className="flex items-center gap-2 text-ink-soft">
      <Icon className="size-4 shrink-0 text-ink-faint" aria-hidden />
      {name}
    </span>
  );
}

/** Why the reader can open the document. Until it is ready, how far the processing is. */
function Access({ document }: { document: LibraryDocument }) {
  if (waiting(document)) return <Status document={document} />;
  return (
    <span className="block truncate text-ink-soft">
      {shortRule(document.access_reason, document.owner_name)}
      <span className="sr-only">. Ready</span>
    </span>
  );
}

const columns = column.columns([
  column.accessor('title', {
    header: 'Title',
    sortFn: 'text',
    cell: ({ row }) => <Title document={row.original} />,
  }),
  column.accessor('scope', {
    header: 'Scope',
    sortFn: 'text',
    cell: ({ getValue }) => <ScopeText scope={getValue()} />,
  }),
  column.accessor('owner_name', {
    header: 'Owner',
    sortFn: 'text',
    cell: ({ getValue }) => <span className="block truncate text-ink-soft">{getValue()}</span>,
  }),
  column.accessor((document) => mediaKind(document.media_type), {
    id: 'kind',
    header: 'Type',
    sortFn: 'text',
    cell: ({ row }) => <Kind mediaType={row.original.media_type} />,
  }),
  column.accessor('created_at', {
    header: 'Added',
    sortFn: 'alphanumeric',
    cell: ({ getValue }) => <time className="text-ink-soft">{formatDate(getValue())}</time>,
  }),
  column.accessor(({ status, access_reason: reason }) => (status === 'ready' ? reason : status), {
    id: 'access',
    header: 'Why you can open it',
    sortFn: 'text',
    cell: ({ row }) => <Access document={row.original} />,
  }),
]);

const NEWEST_FIRST = [{ id: 'created_at', desc: true }];

type DocumentTableProps = {
  documents: LibraryDocument[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function DocumentTable({ documents, selectedId, onSelect }: DocumentTableProps) {
  const table = useTable({
    features,
    columns,
    data: documents,
    getRowId: (document) => document.id,
    initialState: { sorting: NEWEST_FIRST },
  });
  const added = table.getColumn('created_at');
  const newestFirst = added?.getIsSorted() !== 'asc';
  return (
    <div className="@container">
      <button
        type="button"
        onClick={() => added?.toggleSorting(newestFirst ? false : true)}
        className="hidden h-10 w-full items-center gap-1.5 border-b px-4 text-sm font-medium text-ink-soft @max-md:flex"
      >
        {newestFirst ? 'Newest first' : 'Oldest first'}
        {newestFirst ? (
          <ArrowDown className="size-3.5" aria-hidden />
        ) : (
          <ArrowUp className="size-3.5" aria-hidden />
        )}
      </button>
      <table className="w-full table-fixed border-collapse">
        <thead className="sticky top-0 z-10 bg-canvas @max-md:hidden">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b">
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(
                      'px-2 py-1 text-left font-normal first:pl-4 md:first:pl-8',
                      COLUMN_CLASS[header.id],
                    )}
                  >
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="group flex h-7 items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink"
                    >
                      <table.FlexRender header={header} />
                      {sorted === 'asc' ? <ArrowUp className="size-3.5" aria-hidden /> : null}
                      {sorted === 'desc' ? <ArrowDown className="size-3.5" aria-hidden /> : null}
                      {sorted ? null : (
                        <ChevronsUpDown
                          className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                          aria-hidden
                        />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              aria-selected={row.id === selectedId}
              onClick={() => onSelect(row.id)}
              className={cn(
                'h-10 cursor-pointer border-b bg-surface transition-colors hover:bg-sunken',
                row.id === selectedId && 'chosen hover:bg-selected',
              )}
            >
              {row.getAllCells().map((cell) => (
                <td
                  key={cell.id}
                  className={cn(
                    'px-2 first:pl-4 md:first:pl-8 @max-md:first:pr-4',
                    COLUMN_CLASS[cell.column.id],
                  )}
                >
                  {cell.column.id === 'title' ? (
                    <button type="button" className="block w-full text-left" onClick={() => onSelect(row.id)}>
                      <table.FlexRender cell={cell} />
                    </button>
                  ) : (
                    <table.FlexRender cell={cell} />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
