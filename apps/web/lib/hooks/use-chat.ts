import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiError,
  type ChatMessage,
  type Citation,
  messageOf,
  type Outcome,
  toApiError,
} from '~/lib/api/client';
import { readEvents } from '~/lib/api/sse';

export type Turn = {
  key: string;
  question: string;
  text: string;
  stage: string | null;
  outcome: Outcome | null;
  citations: Citation[];
  timings: Record<string, number>;
  error: string | null;
};

const emptyTurn = (question: string): Turn => ({
  key: crypto.randomUUID(),
  question,
  text: '',
  stage: 'Searching your documents',
  outcome: null,
  citations: [],
  timings: {},
  error: null,
});

/** Pairs stored messages into questions with their answers. */
export function toTurns(messages: ChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      turns.push({ ...emptyTurn(message.content), key: `${message.id}`, stage: null, outcome: 'stopped' });
      continue;
    }
    const turn = turns.at(-1);
    if (turn) {
      turn.text = message.content;
      turn.outcome = message.outcome;
      turn.citations = message.citations;
      turn.timings = message.timings;
    }
  }
  return turns;
}

type ChatOptions = { conversationId: string | null; onStarted: (id: string) => void };

/** Sends questions and follows their answers. Turns asked here stay on screen; earlier ones come from the server. */
export function useChat({ conversationId, onStarted }: ChatOptions) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const running = useRef<AbortController | null>(null);
  const queries = useQueryClient();
  const busy = turns.at(-1)?.stage != null;

  useEffect(() => () => running.current?.abort(), []);

  const ask = useCallback(
    async (question: string) => {
      const turn = emptyTurn(question);
      const change = (update: (current: Turn) => Partial<Turn>) =>
        setTurns((all) => all.map((item) => (item.key === turn.key ? { ...item, ...update(item) } : item)));
      const controller = new AbortController();
      running.current?.abort();
      running.current = controller;
      setTurns((all) => [...all, turn]);
      try {
        const response = await fetch('/api/v1/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ question, conversation_id: conversationId }),
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw await toApiError(response);
        for await (const { event, data } of readEvents(response.body)) {
          if (event === 'start') onStarted(data.conversation_id as string);
          else if (event === 'stage') change(() => ({ stage: data.text as string }));
          else if (event === 'token') change((current) => ({ text: current.text + (data.text as string) }));
          else if (event === 'replace') change(() => ({ text: data.text as string }));
          else if (event === 'done') change(() => data as Partial<Turn>);
          else if (event === 'error') throw new ApiError(200, 'failed', data.message as string);
        }
        change((current) =>
          current.outcome ? {} : { error: 'The connection was lost. Ask again.', outcome: 'failed' },
        );
      } catch (error) {
        if (controller.signal.aborted) change(() => ({ outcome: 'stopped' }));
        else change(() => ({ outcome: 'failed', error: messageOf(error) }));
      } finally {
        change(() => ({ stage: null }));
        void queries.invalidateQueries({ queryKey: ['conversations'] });
      }
    },
    [conversationId, onStarted, queries],
  );

  const stop = useCallback(() => running.current?.abort(), []);
  return { turns, busy, ask, stop };
}
