'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { useNotify } from '~/components/ui/toast';
import { api, type Conversation, messageOf } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { useConversations } from '~/lib/hooks/queries';

export function ConversationList() {
  const { data } = useConversations();
  const pathname = usePathname();
  const router = useRouter();
  const queries = useQueryClient();
  const notify = useNotify();
  const [deleting, setDeleting] = useState<Conversation | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api(`/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      setDeleting(null);
      notify('Conversation deleted.');
      if (pathname.endsWith(id)) router.push('/ask');
      return queries.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (error) => notify(messageOf(error), 'error'),
  });

  if (!data?.length) return null;
  return (
    <div className="flex h-full flex-col pt-3">
      <h2 className="px-4.5 pb-1.5 text-xs font-medium text-night-faint">Recent questions</h2>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {data.map((conversation) => {
          const { id, title } = conversation;
          const active = pathname === `/ask/${id}`;
          return (
            <li key={id} className="group relative">
              <Link
                href={`/ask/${id}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'block rounded-md py-1.5 pr-8 pl-2.5 text-sm transition-colors',
                  active ? 'bg-night-soft text-white' : 'text-night-ink hover:bg-night-soft',
                )}
              >
                <span className="line-clamp-2">{title}</span>
              </Link>
              <button
                type="button"
                aria-label={`Delete conversation: ${title}`}
                onClick={() => setDeleting(conversation)}
                className="absolute top-1 right-1 grid size-6 place-items-center rounded-sm text-night-faint opacity-0 group-hover:opacity-100 hover:text-white focus-visible:opacity-100 pointer-coarse:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Delete this conversation?"
        description={deleting?.title}
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDeleting(null)}>Keep it</Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (deleting) remove.mutate(deleting.id);
            }}
          >
            Delete conversation
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
