import { LogOut } from 'lucide-react';

import { Avatar } from '~/components/ui/avatar';
import { IconButton } from '~/components/ui/button';
import type { Person } from '~/lib/api/client';
import { signOut } from '~/lib/server/actions';

/** Without a person, for example while the account cannot be loaded, signing out still has to be possible. */
export function UserMenu({ person }: { person: Person | undefined }) {
  return (
    <div className="flex items-center gap-2.5 border-t border-night-soft p-3">
      {person ? <Avatar name={person.full_name} className="bg-night-soft text-night-ink" /> : null}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-white">{person?.full_name ?? 'Signed in'}</p>
        {person ? <p className="truncate text-xs text-night-faint">{person.title}</p> : null}
      </div>
      <form action={signOut}>
        <IconButton
          label="Sign out"
          type="submit"
          className="text-night-faint hover:bg-night-soft hover:text-white"
        >
          <LogOut />
        </IconButton>
      </form>
    </div>
  );
}
