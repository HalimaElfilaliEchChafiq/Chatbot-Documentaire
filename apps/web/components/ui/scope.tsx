import { Building2, Lock, type LucideIcon, UsersRound } from 'lucide-react';

import type { Scope } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { SCOPE_LABEL } from '~/lib/format';

export const SCOPE_ICON: Record<Scope, LucideIcon> = {
  personal: Lock,
  team: UsersRound,
  corporate: Building2,
};
export const SCOPE_TEXT: Record<Scope, string> = {
  personal: 'text-personal',
  team: 'text-team',
  corporate: 'text-corporate',
};
const TINT: Record<Scope, string> = {
  personal: 'bg-personal-soft text-personal',
  team: 'bg-team-soft text-team',
  corporate: 'bg-corporate-soft text-corporate',
};

/** The scope as coloured text, for lists where a filled badge on every row would be loud. */
export function ScopeText({ scope }: { scope: Scope }) {
  const Icon = SCOPE_ICON[scope];
  return (
    <span className={cn('flex items-center gap-1.5 font-medium whitespace-nowrap', SCOPE_TEXT[scope])}>
      <Icon className="size-3.5" aria-hidden />
      {SCOPE_LABEL[scope]}
    </span>
  );
}

/** The one way a document's audience is shown anywhere in the product. */
export function ScopeBadge({ scope, className }: { scope: Scope; className?: string }) {
  const Icon = SCOPE_ICON[scope];
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-sm px-2 text-xs font-medium whitespace-nowrap',
        TINT[scope],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {SCOPE_LABEL[scope]}
    </span>
  );
}
