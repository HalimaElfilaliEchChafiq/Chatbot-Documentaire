import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useChat } from '~/lib/hooks/use-chat';

import { citation } from './helpers';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const reply = (events: [string, object][]) =>
  new Response(events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join(''));

afterEach(() => vi.unstubAllGlobals());

describe('useChat', () => {
  it('builds the answer from the stream and reports the new conversation', async () => {
    const answered = { outcome: 'answered', citations: [citation(1)], timings: { total_s: 1.2 } };
    const fetchMock = vi.fn().mockResolvedValue(
      reply([
        ['start', { conversation_id: 'c1' }],
        ['stage', { text: 'Reading 3 passages' }],
        ['token', { text: 'The limit ' }],
        ['token', { text: 'is 40 [1].' }],
        ['done', answered],
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onStarted = vi.fn();
    const { result } = renderHook(() => useChat({ conversationId: null, onStarted }), { wrapper });
    await act(() => result.current.ask('What is the limit?'));
    expect(onStarted).toHaveBeenCalledWith('c1');
    expect(result.current.turns[0]).toMatchObject({ text: 'The limit is 40 [1].', stage: null, ...answered });
    expect(result.current.busy).toBe(false);
  });

  it('replaces text that turned out to have no source', async () => {
    const events: [string, object][] = [
      ['token', { text: 'Perhaps 40.' }],
      ['replace', { text: 'I could not find this.' }],
      ['done', { outcome: 'refused', citations: [], timings: {} }],
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(events)));
    const { result } = renderHook(() => useChat({ conversationId: null, onStarted: vi.fn() }), { wrapper });
    await act(() => result.current.ask('What is the limit?'));
    expect(result.current.turns[0]).toMatchObject({ text: 'I could not find this.', outcome: 'refused' });
  });

  it('keeps what was written when the reader presses stop', async () => {
    const fetchMock = vi.fn((_: string, init: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('event: token\ndata: {"text":"The limit"}\n\n'));
          init.signal?.addEventListener('abort', () => controller.error(new DOMException('x', 'AbortError')));
        },
      });
      return Promise.resolve(new Response(body));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useChat({ conversationId: null, onStarted: vi.fn() }), { wrapper });
    act(() => void result.current.ask('What is the limit?'));
    await waitFor(() => expect(result.current.turns[0]?.text).toBe('The limit'));
    act(() => result.current.stop());
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(result.current.turns[0]).toMatchObject({ text: 'The limit', outcome: 'stopped', error: null });
  });

  it.each([
    ['a browser failure', () => Promise.reject(new TypeError('Failed to fetch')), /Check your connection/],
  ])('never shows the technical message of %s', async (_, response, message) => {
    vi.stubGlobal('fetch', vi.fn(response));
    const { result } = renderHook(() => useChat({ conversationId: null, onStarted: vi.fn() }), { wrapper });
    await act(() => result.current.ask('What?'));
    expect(result.current.turns[0]?.error).toMatch(message);
  });

  it.each([
    [
      'a refused request',
      () => Response.json({ code: 'rate_limited', message: 'Slow down.' }, { status: 429 }),
      'Slow down.',
    ],
    [
      'a stream that ends early',
      () => reply([['token', { text: 'The' }]]),
      'The connection was lost. Ask again.',
    ],
    ['an error event', () => reply([['error', { message: 'Try again.' }]]), 'Try again.'],
  ])('explains %s', async (_, response, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
    const { result } = renderHook(() => useChat({ conversationId: 'c1', onStarted: vi.fn() }), { wrapper });
    await act(() => result.current.ask('What?'));
    await waitFor(() => expect(result.current.turns[0]).toMatchObject({ outcome: 'failed', error: message }));
  });
});
