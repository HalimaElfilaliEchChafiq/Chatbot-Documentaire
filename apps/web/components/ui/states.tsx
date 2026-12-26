import { CircleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { messageOf } from '~/lib/api/client';
import { cn } from '~/lib/cn';

import { Button } from './button';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse-soft rounded-sm bg-sunken', className)} />;
}

export function SkeletonRows({ count = 8, label = 'Loading' }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-4 p-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

type EmptyProps = {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon: Icon, title, children, action, className }: EmptyProps) {
  return (
    <div className={cn('flex flex-col items-start gap-1 p-8', className)}>
      <Icon className="mb-2 size-5 text-ink-faint" aria-hidden />
      <p className="font-semibold">{title}</p>
      {children ? <div className="max-w-md text-ink-soft">{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

type ErrorProps = { error?: Error; message?: string; onRetry?: () => void };

export function ErrorState({ error, message = messageOf(error), onRetry }: ErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-start gap-1 p-8">
      <CircleAlert className="mb-2 size-5 text-danger" aria-hidden />
      <p className="font-semibold">This could not be loaded</p>
      <p className="max-w-md text-ink-soft">{message}</p>
      {onRetry ? (
        <Button size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
