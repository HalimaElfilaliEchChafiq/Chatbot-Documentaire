import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { LibraryDocument } from '~/lib/api/client';
import { useStatusStream } from '~/lib/hooks/use-status-stream';

import { libraryDocument } from './helpers';

class FakeSource extends EventTarget {
  static CLOSED = 2;
  static opened: FakeSource[] = [];
  readyState = 1;
  constructor() {
    super();
    FakeSource.opened.push(this);
  }
  close() {
    this.readyState = FakeSource.CLOSED;
  }
}
const latest = () => FakeSource.opened.at(-1) ?? new FakeSource();

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.opened = [];
  vi.stubGlobal('EventSource', FakeSource);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('writes each step into the list, opens again after the end and backs off after errors', () => {
  const client = new QueryClient();
  client.setQueryData(['documents'], [libraryDocument('a', { status: 'queued', progress: 0 })]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { rerender } = renderHook(({ active }) => useStatusStream(active), {
    wrapper,
    initialProps: { active: true },
  });
  const step = { id: 'a', status: 'processing', stage: 'Reading', progress: 40, error: null };
  act(() => void latest().dispatchEvent(new MessageEvent('status', { data: JSON.stringify(step) })));
  expect(client.getQueryData<LibraryDocument[]>(['documents'])?.[0]).toMatchObject(step);

  act(() => void latest().dispatchEvent(new Event('end')));
  act(() => void vi.advanceTimersByTime(2000));
  expect(FakeSource.opened).toHaveLength(2);

  for (const wait of [4000, 8000]) {
    latest().readyState = FakeSource.CLOSED;
    const before = FakeSource.opened.length;
    act(() => void latest().dispatchEvent(new Event('error')));
    act(() => void vi.advanceTimersByTime(wait - 1));
    expect(FakeSource.opened).toHaveLength(before);
    act(() => void vi.advanceTimersByTime(1));
    expect(FakeSource.opened).toHaveLength(before + 1);
  }
  rerender({ active: false });
  expect(latest().readyState).toBe(FakeSource.CLOSED);
});
