import type { ReactNode } from 'react';

type PageHeaderProps = { title: string; description?: ReactNode; actions?: ReactNode };

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-0.5 px-4 pt-6 pb-4 max-md:gap-x-3 max-md:pt-4 md:px-8">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {actions ? <div className="md:row-span-2">{actions}</div> : null}
      {description ? <p className="col-start-1 text-ink-soft max-md:col-span-2">{description}</p> : null}
    </header>
  );
}
