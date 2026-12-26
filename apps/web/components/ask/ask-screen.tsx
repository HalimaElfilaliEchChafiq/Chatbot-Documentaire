'use client';

import { Download } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '~/components/ui/button';
import { ErrorState, Skeleton } from '~/components/ui/states';
import { SourcePanel } from '~/components/viewer/source-panel';
import type { Citation } from '~/lib/api/client';
import { evidenceOf } from '~/lib/evidence';
import { explainRule } from '~/lib/format';
import { downloadText, toMarkdown } from '~/lib/export';
import { useConversation, useDocuments, useMe } from '~/lib/hooks/queries';
import { toTurns, type Turn, useChat } from '~/lib/hooks/use-chat';
import { onNewQuestion } from '~/lib/new-question';

import { Composer } from './composer';
import { Introduction } from './introduction';
import { TurnView } from './turn';

type Selection = { turn: string; citation: Citation; sentence: string | null; visit: number };
// Within this distance of the end the page follows the answer while it is written.
const FOLLOW_PX = 120;

/** Why the reader may open the source. */
function Reason({ documentId }: { documentId: string }) {
  const source = useDocuments().data?.find(({ id }) => id === documentId);
  if (!source) return null;
  return (
    <p className="border-b px-4 py-2 text-sm text-ink-soft">
      {explainRule(source.access_reason, source.owner_name)}
    </p>
  );
}

/** Answers belong to the person they were written for, so changing that person starts an empty page. */
export function AskScreen() {
  const me = useMe();
  return <AskSession key={me.data?.viewing_as?.id ?? 'self'} />;
}

/** Chooses the conversation from the address and starts afresh whenever the reader moves to another one. */
function AskSession() {
  const urlId = usePathname().split('/')[2] ?? null;
  const [session, setSession] = useState({ key: 0, urlId, startedHere: null as string | null });
  if (urlId !== session.urlId) {
    const same = urlId !== null && urlId === session.startedHere;
    setSession({ key: same ? session.key : session.key + 1, urlId, startedHere: same ? urlId : null });
  }
  useEffect(
    () =>
      onNewQuestion(() =>
        setSession((current) => ({ key: current.key + 1, urlId: current.urlId, startedHere: null })),
      ),
    [],
  );
  const onStarted = useCallback((id: string) => {
    setSession((current) => ({ ...current, startedHere: id }));
    window.history.replaceState(null, '', `/ask/${id}`);
  }, []);
  return (
    <ConversationView key={session.key} storedId={session.startedHere ? null : urlId} onStarted={onStarted} />
  );
}

const ANNOUNCED = {
  answered: 'The answer is ready.',
  refused: 'No answer was found in the documents you can open.',
  stopped: 'The answer was stopped.',
  failed: 'The answer could not be completed.',
};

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
  const earlier = useMemo(() => toTurns(stored.data ?? []), [stored.data]);
  const turns = useMemo(() => [...earlier, ...chat.turns], [earlier, chat.turns]);
  const { ask } = chat;
  const askAgain = useCallback((question: string) => void ask(question), [ask]);
  const open = useCallback(
    (turn: Turn, citation: Citation) =>
      setSelection((current) => ({
        turn: turn.key,
        citation,
        sentence: evidenceOf(turn.text, citation),
        visit: (current?.visit ?? 0) + 1,
      })),
    [],
  );

  const documents = useDocuments().data;
  const searchable = useMemo(() => {
    const ready = documents?.filter(({ status }) => status === 'ready');
    const count = (scope: string) => ready?.filter((document) => document.scope === scope).length ?? 0;
    return ready && { personal: count('personal'), team: count('team'), corporate: count('corporate') };
  }, [documents]);
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const rephrase = useCallback((question: string) => {
    // Words that are already in the field are worth more than the earlier question.
    setDraft((current) => (current.trim() ? current : question));
    field.current?.focus();
  }, []);

  const scroller = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = turns.length;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  const latest = chat.turns.at(-1);
  useEffect(() => {
    const view = scroller.current;
    if (view && view.scrollHeight - view.scrollTop - view.clientHeight < FOLLOW_PX) {
      view.scrollTop = view.scrollHeight;
    }
  }, [latest?.text]);
  const announcement = latest ? (latest.stage ?? ANNOUNCED[latest.outcome ?? 'failed']) : '';

  const composer = (
    <>
      <Composer
        ref={field}
        text={draft}
        onText={setDraft}
        busy={chat.busy}
        followUp={count > 0}
        onAsk={askAgain}
        onStop={chat.stop}
      />
      {count > 0 ? (
        <div className="mt-1.5 flex min-h-8 items-center justify-between gap-4 text-sm text-ink-faint">
          <p>Answers use only documents you can open. Check the source before you rely on one.</p>
          {turns.some(({ outcome, text }) => outcome === 'answered' || (outcome === 'stopped' && text)) ? (
            <Button
              size="sm"
              variant="quiet"
              className="-mr-2.5"
              disabled={chat.busy}
              onClick={() => downloadText('orgrag-conversation.md', toMarkdown(turns))}
            >
              <Download />
              Export conversation
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );

  const loading = initialId !== null && stored.isPending && !viewingAs;
  const fresh = !loading && !stored.error && count === 0;
  return (
    <div className="flex h-full">
      <section aria-label="Conversation" className="flex min-w-0 flex-1 flex-col">
        <p role="status" className="sr-only">
          {announcement}
        </p>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 pt-8 pb-6 md:px-8">
            {stored.error ? <ErrorState error={stored.error} onRetry={() => void stored.refetch()} /> : null}
            {loading ? (
              <div role="status" aria-label="Loading the conversation" className="grid gap-3">
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
            ) : null}
            {fresh ? (
              <Introduction searchable={searchable} onAsk={askAgain}>
                {composer}
              </Introduction>
            ) : null}
            {count > 0 ? <h1 className="sr-only">Conversation</h1> : null}
            <div className="grid gap-8">
              {turns.map((turn, index) => (
                <TurnView
                  key={turn.key}
                  turn={turn}
                  active={selection?.turn === turn.key ? selection.citation.number : null}
                  onOpen={open}
                  onAskAgain={index === count - 1 && !chat.busy ? askAgain : undefined}
                  onRephrase={index === count - 1 && !chat.busy ? rephrase : undefined}
                  searchable={searchable}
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
          sentence={selection.sentence}
          visit={selection.visit}
          onClose={() => setSelection(null)}
        >
          <Reason documentId={selection.citation.document_id} />
        </SourcePanel>
      ) : null}
    </div>
  );
}
