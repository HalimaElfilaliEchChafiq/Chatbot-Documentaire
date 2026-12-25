'use client';

import { Download } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '~/components/ui/button';
import { ErrorState, Skeleton } from '~/components/ui/states';
import { SourcePanel } from '~/components/viewer/source-panel';
import type { Citation } from '~/lib/api/client';
import { downloadText, toMarkdown } from '~/lib/export';
import { useConversation, useMe } from '~/lib/hooks/queries';
import { toTurns, useChat } from '~/lib/hooks/use-chat';

import { Composer } from './composer';
import { Introduction } from './introduction';
import { TurnView } from './turn';

type Selection = { turn: string; citation: Citation };

/** Chooses the conversation from the address and starts afresh whenever the reader moves to another one. */
export function AskScreen() {
  const urlId = usePathname().split('/')[2] ?? null;
  const [session, setSession] = useState({ key: 0, urlId, startedHere: null as string | null });
  if (urlId !== session.urlId) {
    const same = urlId !== null && urlId === session.startedHere;
    setSession({ key: same ? session.key : session.key + 1, urlId, startedHere: same ? urlId : null });
  }
  const onStarted = useCallback((id: string) => {
    setSession((current) => ({ ...current, startedHere: id }));
    window.history.replaceState(null, '', `/ask/${id}`);
  }, []);
  return (
    <ConversationView key={session.key} storedId={session.startedHere ? null : urlId} onStarted={onStarted} />
  );
}

function ConversationView({
  storedId,
  onStarted,
}: {
  storedId: string | null;
  onStarted: (id: string) => void;
}) {
  const [initialId] = useState(storedId);
  const [conversationId, setConversationId] = useState(storedId);
  const [selection, setSelection] = useState<Selection | null>(null);
  const me = useMe();
  const viewingAs = Boolean(me.data?.viewing_as);
  const stored = useConversation(initialId, !viewingAs);
  const started = useCallback(
    (id: string) => {
      // While viewing as someone else nothing is stored, so there is no conversation to return to.
      if (viewingAs || conversationId) return;
      setConversationId(id);
      onStarted(id);
    },
    [conversationId, onStarted, viewingAs],
  );
  const chat = useChat({ conversationId: viewingAs ? null : conversationId, onStarted: started });
  const turns = useMemo(() => [...toTurns(stored.data ?? []), ...chat.turns], [stored.data, chat.turns]);

  const end = useRef<HTMLDivElement>(null);
  const count = turns.length;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  const composer = (
    <>
      <Composer
        busy={chat.busy}
        followUp={count > 0}
        onAsk={(text) => void chat.ask(text)}
        onStop={chat.stop}
      />
      {count > 0 ? (
        <p className="mt-2 text-sm text-ink-faint">
          Answers use only documents you may open. Check the source before you rely on one.
        </p>
      ) : null}
    </>
  );

  const loading = initialId !== null && stored.isPending && !viewingAs;
  const fresh = !loading && !stored.error && count === 0;
  return (
    <div className="flex h-full">
      <section aria-label="Conversation" className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 pt-8 pb-6 md:px-8">
            {stored.error ? <ErrorState error={stored.error} onRetry={() => void stored.refetch()} /> : null}
            {loading ? (
              <div role="status" aria-label="Loading the conversation" className="grid gap-3">
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
            ) : null}
            {fresh ? <Introduction onAsk={(text) => void chat.ask(text)}>{composer}</Introduction> : null}
            {count > 0 ? (
              <>
                <h1 className="sr-only">Conversation</h1>
                <div className="mb-4 flex justify-end">
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={chat.busy}
                    onClick={() => downloadText('orgrag-conversation.md', toMarkdown(turns))}
                  >
                    <Download />
                    Export
                  </Button>
                </div>
              </>
            ) : null}
            <div className="grid gap-8">
              {turns.map((turn, index) => (
                <TurnView
                  key={turn.key}
                  turn={turn}
                  active={selection?.turn === turn.key ? selection.citation.number : null}
                  onOpen={(citation) => setSelection({ turn: turn.key, citation })}
                  onAskAgain={
                    index === count - 1 && !chat.busy ? () => void chat.ask(turn.question) : undefined
                  }
                />
              ))}
            </div>
            <div ref={end} />
          </div>
        </div>
        {fresh ? null : <div className="mx-auto w-full max-w-3xl px-4 pb-5 md:px-8">{composer}</div>}
      </section>
      {selection ? (
        <SourcePanel
          document={{
            id: selection.citation.document_id,
            title: selection.citation.title,
            scope: selection.citation.scope,
            media_type: selection.citation.media_type,
          }}
          citation={selection.citation}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </div>
  );
}
