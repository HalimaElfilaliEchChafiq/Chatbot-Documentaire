'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input } from '~/components/ui/field';
import { useNotify } from '~/components/ui/toast';
import { api, type LibraryDocument, messageOf } from '~/lib/api/client';
import { explainRule, formatBytes, formatDate, formatTime, mediaKind } from '~/lib/format';

import { ScopeChoice } from './upload-dialog';

function useDocumentChange(onDone: () => void) {
  const queries = useQueryClient();
  const notify = useNotify();
  return useMutation({
    mutationFn: ({ path, method, json }: { path: string; method: string; json?: unknown; done: string }) =>
      api(`/documents/${path}`, { method, json }),
    onSuccess: async (_, { done }) => {
      await queries.invalidateQueries({ queryKey: ['documents'] });
      notify(done);
      onDone();
    },
    onError: (error) => notify(messageOf(error), 'error'),
  });
}

function EditDialog({ document, onClose }: { document: LibraryDocument; onClose: () => void }) {
  const [scope, setScope] = useState(document.scope);
  const save = useDocumentChange(onClose);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get('title'));
    save.mutate({ path: document.id, method: 'PATCH', json: { title, scope }, done: 'Changes saved.' });
  };
  return (
    <Dialog open onOpenChange={onClose} title="Edit document">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Title">
          {(id) => <Input id={id} name="title" defaultValue={document.title} required maxLength={200} />}
        </Field>
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Who can read it</p>
          <ScopeChoice value={scope} onChange={setScope} />
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            Save changes
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Facts and actions shown above the preview of a document. */
export function DocumentDetails({
  document,
  readOnly,
  onDeleted,
}: {
  document: LibraryDocument;
  readOnly: boolean;
  onDeleted: () => void;
}) {
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const change = useDocumentChange(() => setDialog(null));
  const remove = useDocumentChange(onDeleted);
  const facts = [
    mediaKind(document.media_type),
    formatBytes(document.size_bytes),
    document.page_count ? `${document.page_count} ${document.page_count === 1 ? 'page' : 'pages'}` : null,
    document.duration_s ? formatTime(document.duration_s) : null,
    formatDate(document.created_at),
  ].filter(Boolean);
  return (
    <div className="grid gap-3 border-b px-4 py-3">
      <p>{explainRule(document.access_reason, document.owner_name)}</p>
      <p className="font-mono text-xs text-ink-faint">{facts.join('  /  ')}</p>
      {document.status === 'failed' ? (
        <div role="alert" className="flex items-center gap-3 rounded-md bg-danger-soft px-3 py-2 text-danger">
          <span className="flex-1">{document.error}</span>
          {document.can_edit && !readOnly ? (
            <Button
              size="sm"
              disabled={change.isPending}
              onClick={() =>
                change.mutate({
                  path: `${document.id}/retry`,
                  method: 'POST',
                  done: 'Processing has started again.',
                })
              }
            >
              <RotateCcw />
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
      {!readOnly && (document.can_edit || document.can_delete) ? (
        <div className="flex gap-2">
          {document.can_edit ? (
            <Button size="sm" onClick={() => setDialog('edit')}>
              <Pencil />
              Edit
            </Button>
          ) : null}
          {document.can_delete ? (
            <Button size="sm" onClick={() => setDialog('delete')}>
              <Trash2 />
              Delete
            </Button>
          ) : null}
        </div>
      ) : null}
      {dialog === 'edit' ? <EditDialog document={document} onClose={() => setDialog(null)} /> : null}
      <Dialog
        open={dialog === 'delete'}
        onOpenChange={() => setDialog(null)}
        title="Delete this document?"
        description={`"${document.title}" will be removed for everyone who can open it. This cannot be undone.`}
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDialog(null)}>Keep it</Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ path: document.id, method: 'DELETE', done: 'Document deleted.' })}
          >
            Delete document
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
