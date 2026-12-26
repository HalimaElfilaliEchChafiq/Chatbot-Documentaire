import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '~/lib/cn';

const VARIANTS = {
  primary:
    'bg-accent text-white hover:bg-accent-strong disabled:bg-sunken disabled:text-ink-faint disabled:opacity-100',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-sunken',
  quiet: 'text-ink-soft hover:bg-sunken hover:text-ink',
  danger: 'bg-danger text-white hover:brightness-90',
} as const;
const SIZES = { sm: 'h-8 px-2.5 text-sm', md: 'h-9 px-3.5' } as const;

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  asChild?: boolean;
};

export function Button({ variant = 'secondary', size = 'md', asChild, className, ...props }: ButtonProps) {
  const Element = asChild ? Slot.Root : 'button';
  return (
    <Element
      type={asChild ? undefined : 'button'}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        SIZES[size],
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

type IconButtonProps = ComponentProps<'button'> & { label: string };

/** A square button showing only an icon. The label is read aloud and shown as a tooltip. */
export function IconButton({ label, className, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-soft transition-colors',
        'hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}
