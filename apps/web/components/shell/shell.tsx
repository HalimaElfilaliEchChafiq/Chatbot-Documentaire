'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useCallback, useRef, useState } from 'react';

import { IconButton } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/states';
import { cn } from '~/lib/cn';
import { useMe } from '~/lib/hooks/queries';
import { useEscape, useOverlay } from '~/lib/hooks/use-overlay';
import { requestNewQuestion } from '~/lib/new-question';

import { CommandPalette } from './command-palette';
import { ConversationList } from './conversation-list';
import { DESTINATIONS } from './destinations';
import { Logo } from './logo';
import { UserMenu } from './user-menu';
import { ViewAsBanner } from './view-as-banner';

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useMe();
  // On a phone the navigation is a drawer. Arriving on another page closes it.
  const [drawer, setDrawer] = useState({ open: false, pathname });
  if (drawer.pathname !== pathname) setDrawer({ open: false, pathname });
  const drawerOpen = drawer.open;
  const closeDrawer = useCallback(() => setDrawer((current) => ({ ...current, open: false })), []);
  const navigation = useRef<HTMLElement>(null);
  useOverlay(navigation, drawerOpen);
  useEscape(drawerOpen, closeDrawer);
  const isAdmin = me.data?.person.role === 'admin' && !me.data.viewing_as;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <a
        href="#main"
        className="absolute top-2 left-2 z-50 -translate-y-20 rounded-md bg-accent px-3 py-2 text-white focus:translate-y-0"
      >
        Skip to content
      </a>
      {me.data?.viewing_as ? <ViewAsBanner person={me.data.viewing_as} /> : null}
      <div className="flex min-h-0 flex-1">
        {drawerOpen ? (
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-30 bg-night/45 md:hidden"
            onClick={closeDrawer}
          />
        ) : null}
        <aside
          ref={navigation}
          tabIndex={-1}
          {...(drawerOpen ? { role: 'dialog', 'aria-modal': true, 'aria-label': 'Menu' } : {})}
          className={cn(
            'z-30 flex w-60 shrink-0 flex-col bg-night text-night-ink outline-none max-md:fixed max-md:inset-y-0 max-md:left-0',
            !drawerOpen && 'max-md:hidden',
          )}
        >
          <div className="flex h-14 items-center justify-between pr-2 pl-4 text-white">
            <Logo />
            <IconButton
              label="Close menu"
              className="text-night-faint hover:bg-night-soft hover:text-white md:hidden"
              onClick={closeDrawer}
            >
              <X />
            </IconButton>
          </div>
          <CommandPalette isAdmin={isAdmin} />
          <nav aria-label="Main" className="grid gap-0.5 p-2">
            {DESTINATIONS.filter((item) => !item.adminOnly || isAdmin).map(({ href, label, icon: Icon }) => {
              // A stored question is marked in the list below, so "Ask" stands for a new one.
              const active = href === '/ask' ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    closeDrawer();
                    if (href === '/ask') requestNewQuestion();
                  }}
                  className={cn(
                    'flex h-9 items-center gap-2.5 rounded-md px-2.5 font-medium transition-colors',
                    active
                      ? 'bg-night-soft text-white'
                      : 'text-night-faint hover:bg-night-soft hover:text-white',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="min-h-0 flex-1">{me.data && !me.data.viewing_as ? <ConversationList /> : null}</div>
          {me.data || me.error ? <UserMenu person={me.data?.person} /> : null}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 items-center gap-2 border-b bg-surface px-2 md:hidden">
            <IconButton label="Open menu" onClick={() => setDrawer({ open: true, pathname })}>
              <Menu />
            </IconButton>
            <Logo />
          </div>
          <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden outline-none">
            {me.error ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : children}
          </main>
        </div>
      </div>
    </div>
  );
}
