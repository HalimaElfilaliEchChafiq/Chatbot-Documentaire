import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AskScreen } from '~/components/ask/ask-screen';
import type { Person } from '~/lib/api/client';
import { requestNewQuestion } from '~/lib/new-question';

import { person } from './helpers';

const navigation = vi.hoisted(() => ({ path: '/ask' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.path }));

let viewingAs: Person | null;
let stored: object[];
const message = (id: number, role: string, content: string) => ({
  id, role, content, outcome: role === 'user' ? null : 'answered', citations: [], timings: {}, created_at: '2026-12-01',
}); // prettier-ignore
const stream = (text: string) =>
  `event: start\ndata: {"conversation_id":"c1"}\n\nevent: token\ndata: ${JSON.stringify({ text })}\n\n` +
  'event: done\ndata: {"outcome":"answered","citations":[],"timings":{}}\n\n';

beforeEach(() => {
  navigation.path = '/ask';
  viewingAs = null;
  stored = [];
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.endsWith('/chat')) return Promise.resolve(new Response(stream('Forty newton metres.')));
      if (url.endsWith('/me')) {
        return Promise.resolve(Response.json({ person: person('ana', null), viewing_as: viewingAs }));
      }
      if (url.includes('/conversations/')) return Promise.resolve(Response.json(stored));
      return Promise.resolve(Response.json([]));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AskScreen />
    </QueryClientProvider>,
  );
  return client;
}
async function ask(question: string) {
  await userEvent.type(await screen.findByLabelText('Your question'), question);
  await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
  await screen.findByText('Forty newton metres.');
}

describe('AskScreen', () => {
  it('announces the answer and shows each turn once after the window regains focus', async () => {
    navigation.path = '/ask/c1';
    stored = [message(1, 'user', 'What is torque?'), message(2, 'assistant', 'A turning force.')];
    show();
    await screen.findByText('A turning force.');
    await ask('And the limit?');
    expect(screen.getByText('The answer is ready.')).toHaveAttribute('role', 'status');
    stored = [
      ...stored,
      message(3, 'user', 'And the limit?'),
      message(4, 'assistant', 'Forty newton metres.'),
    ];
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getAllByRole('article')).toHaveLength(2);
    focusManager.setFocused(undefined);
  });

  it('forgets answers when the person changes, and on request while viewing as somebody', async () => {
    viewingAs = person('bob', 'ana');
    const client = show();
    await ask('What is the limit?');
    act(requestNewQuestion);
    expect(screen.queryByRole('article')).toBeNull();
    await ask('What is the limit?');
    viewingAs = null;
    await client.resetQueries();
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });
});
