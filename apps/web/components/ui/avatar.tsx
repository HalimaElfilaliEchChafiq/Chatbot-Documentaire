import { cn } from '~/lib/cn';
import { initials } from '~/lib/format';

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-semibold text-ink-soft',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
