'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { Toast as Primitive } from 'radix-ui';
import { createContext, type ReactNode, use, useCallback, useState } from 'react';

import { IconButton } from './button';

type Tone = 'success' | 'error';
type Notice = { id: number; tone: Tone; text: string };
const NoticeContext = createContext<(text: string, tone?: Tone) => void>(() => undefined);
const VISIBLE_MS = 5000;

/** Returns a function that shows a short confirmation or error. */
export const useNotify = () => use(NoticeContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const notify = useCallback((text: string, tone: Tone = 'success') => {
    setNotices((current) => [...current.slice(-2), { id: Date.now() + Math.random(), tone, text }]);
  }, []);
  return (
    <NoticeContext value={notify}>
      <Primitive.Provider duration={VISIBLE_MS} swipeDirection="right">
        {children}
        {notices.map(({ id, tone, text }) => (
          <Primitive.Root
            key={id}
            onOpenChange={(open) => {
              if (!open) setNotices((current) => current.filter((notice) => notice.id !== id));
            }}
            className="flex animate-panel items-center gap-2.5 rounded-lg bg-night py-2 pr-2 pl-3.5 text-night-ink shadow-overlay"
          >
            {tone === 'success' ? (
              <CircleCheck className="size-4" />
            ) : (
              <CircleAlert className="size-4 text-highlight" />
            )}
            <Primitive.Description className="flex-1">{text}</Primitive.Description>
            <Primitive.Close asChild>
              <IconButton label="Dismiss" className="text-night-faint hover:bg-night-soft hover:text-white">
                <X />
              </IconButton>
            </Primitive.Close>
          </Primitive.Root>
        ))}
        <Primitive.Viewport className="fixed right-4 bottom-4 z-50 grid w-88 max-w-[calc(100vw-2rem)] gap-2" />
      </Primitive.Provider>
    </NoticeContext>
  );
}
