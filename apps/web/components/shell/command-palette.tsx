'use client';

import { Command, defaultFilter } from 'cmdk';
import { FileText, Plus, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';

import { Avatar } from '~/components/ui/avatar';
import { overlayClass } from '~/components/ui/dialog';
import { ScopeBadge } from '~/components/ui/scope';
import { useDocuments, usePeople } from '~/lib/hooks/queries';
import { requestNewQuestion } from '~/lib/new-question';

import { DESTINATIONS } from './destinations';

/** Items are identified by their id but found by their words only. */
const byWords = (value: string, search: string, keywords?: string[]) =>
  defaultFilter(keywords?.join(' ') ?? value, search);

const itemClass =
  'flex h-10 cursor-pointer items-center gap-3 rounded-md px-3 data-[selected=true]:bg-accent-soft [&_svg]:size-4 [&_svg]:text-ink-faint';
const groupClass =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-faint';

export function CommandPalette({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const documents = useDocuments();
  const people = usePeople();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="mx-3 flex h-9 items-center gap-2.5 rounded-md border border-night-faint/40 px-2.5 text-night-faint transition-colors hover:border-night-faint hover:text-white">
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Find</span>
        <kbd className="font-mono text-xs">Ctrl K</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 animate-fade overflow-hidden rounded-lg border bg-surface shadow-overlay"
        >
          <Dialog.Title className="sr-only">Find a page, a document or a person</Dialog.Title>
          <Command label="Find a page, a document or a person" filter={byWords}>
            <div className="flex items-center gap-3 border-b px-4">
              <Search className="size-4 text-ink-faint" aria-hidden />
              <Command.Input
                placeholder="Find a page, a document or a person…"
                className="h-12 flex-1 bg-transparent text-lg outline-none placeholder:text-ink-faint"
              />
            </div>
            <Command.List className="max-h-[52vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-ink-soft">
                Nothing you can open matches that.
              </Command.Empty>
              <Command.Group heading="Go to" className={groupClass}>
                <Command.Item
                  className={itemClass}
                  onSelect={() => {
                    requestNewQuestion();
                    go('/ask');
                  }}
                >
                  <Plus aria-hidden />
                  New question
                </Command.Item>
                {DESTINATIONS.filter((item) => item.href !== '/ask' && (!item.adminOnly || isAdmin)).map(
                  ({ href, label, icon: Icon }) => (
                    <Command.Item key={href} className={itemClass} onSelect={() => go(href)}>
                      <Icon aria-hidden />
                      {label}
                    </Command.Item>
                  ),
                )}
              </Command.Group>
              <Command.Group heading="Documents" className={groupClass}>
                {documents.data?.map(({ id, title, scope }) => (
                  <Command.Item
                    key={id}
                    value={id}
                    keywords={[title]}
                    className={itemClass}
                    onSelect={() => go(`/library?document=${id}`)}
                  >
                    <FileText aria-hidden />
                    <span className="flex-1 truncate">{title}</span>
                    <ScopeBadge scope={scope} />
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="People" className={groupClass}>
                {people.data?.map((person) => (
                  <Command.Item
                    key={person.id}
                    value={person.id}
                    keywords={[person.full_name, person.title]}
                    className={itemClass}
                    onSelect={() => go(`/access?person=${person.id}`)}
                  >
                    <Avatar name={person.full_name} className="size-6" />
                    <span className="truncate">{person.full_name}</span>
                    <span className="truncate text-ink-faint">{person.title}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
