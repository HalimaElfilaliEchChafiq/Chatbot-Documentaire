import { ChevronDown } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId } from 'react';

import { cn } from '~/lib/cn';

export const controlClass =
  'h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-ink placeholder:text-ink-faint disabled:bg-sunken';

type FieldProps = {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: (id: string) => ReactNode;
};

/** A label tied to its control, with an optional hint below. */
export function Field({ label, hint, className, children }: FieldProps) {
  const id = useId();
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-sm text-ink-faint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative block', className)}>
      <select className={cn(controlClass, 'cursor-pointer appearance-none pr-9')} {...props} />
      <ChevronDown
        className="pointer-events-none absolute top-2.5 right-3 size-4 text-ink-soft"
        aria-hidden
      />
    </span>
  );
}
