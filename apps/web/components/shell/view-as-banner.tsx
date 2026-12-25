'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { useTransition } from 'react';

import { Button } from '~/components/ui/button';
import type { Person } from '~/lib/api/client';
import { stopViewingAs } from '~/lib/server/actions';

export function ViewAsBanner({ person }: { person: Person }) {
  const queries = useQueryClient();
  const [pending, start] = useTransition();
  return (
    <div
      role="status"
      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning-line bg-warning-soft px-4 py-1.5 text-warning"
    >
      <Eye className="size-4" aria-hidden />
      <p className="flex-1">
        Viewing as <strong className="font-semibold">{person.full_name}</strong>, {person.title}. Read-only:
        personal files stay hidden and nothing is saved.
      </p>
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await stopViewingAs();
            await queries.resetQueries();
          })
        }
      >
        Stop viewing
      </Button>
    </div>
  );
}
