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
import { ArrowDown, ArrowUp } from 'lucide-react';

import { SCOPE_ICON, SCOPE_TEXT, ScopeBadge } from '~/components/ui/scope';
import type { LibraryDocument, Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { formatDate, mediaKind, SCOPE_LABEL } from '~/lib/format';

import { Status } from './status';

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});
const column = createColumnHelper<typeof features, LibraryDocument>();

// Less important columns leave first when the preview or a narrow screen takes the space.
const COLUMN_CLASS: Record<string, string> = {
  title: 'w-auto',
  scope: 'w-32 @max-lg:hidden',
  owner_name: 'w-40 @max-3xl:hidden',
  kind: 'w-24 @max-2xl:hidden',
  created_at: 'w-32 @max-4xl:hidden',
  status: 'w-52 pr-8 @max-md:w-24 @max-md:pr-4',
};

/** Carries the scope as an icon while its column is hidden. */
function Title({ title, scope }: { title: string; scope: Scope }) {
  const Icon = SCOPE_ICON[scope];
  return (
    <span className="flex items-center gap-2 font-medium">
      <span className="hidden shrink-0 @max-lg:block">
        <Icon className={cn('size-4', SCOPE_TEXT[scope])} aria-hidden />
        <span className="sr-only">{SCOPE_LABEL[scope]}: </span>
      </span>
      <span className="truncate">{title}</span>
    </span>
  );
}

const columns = column.columns([
  column.accessor('title', {
    header: 'Title',
    sortFn: 'text',
    cell: ({ getValue, row }) => <Title title={getValue()} scope={row.original.scope} />,
  }),
  column.accessor('scope', {
    header: 'Scope',
    sortFn: 'text',
    cell: ({ getValue }) => <ScopeBadge scope={getValue()} />,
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
    cell: ({ getValue }) => <span className="text-ink-soft">{getValue()}</span>,
  }),
  column.accessor('created_at', {
    header: 'Added',
    sortFn: 'alphanumeric',
    cell: ({ getValue }) => <time className="text-ink-soft">{formatDate(getValue())}</time>,
  }),
  column.accessor('status', {
    header: 'Status',
    sortFn: 'text',
    cell: ({ row }) => <Status document={row.original} />,
  }),
]);

type DocumentTableProps = {
  documents: LibraryDocument[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function DocumentTable({ documents, selectedId, onSelect }: DocumentTableProps) {
  const table = useTable({ features, columns, data: documents, getRowId: (document) => document.id });
  return (
    <div className="@container">
      <table className="w-full table-fixed border-collapse">
        <thead className="sticky top-0 z-10 bg-canvas">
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
                      className="flex h-7 items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink"
                    >
                      <table.FlexRender header={header} />
                      {sorted === 'asc' ? <ArrowUp className="size-3.5" aria-hidden /> : null}
                      {sorted === 'desc' ? <ArrowDown className="size-3.5" aria-hidden /> : null}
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
                'h-11 cursor-pointer border-b bg-surface transition-colors hover:bg-sunken',
                row.id === selectedId && 'bg-accent-soft hover:bg-accent-soft',
              )}
            >
              {row.getAllCells().map((cell) => (
                <td
                  key={cell.id}
                  className={cn('px-2 first:pl-4 md:first:pl-8', COLUMN_CLASS[cell.column.id])}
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
