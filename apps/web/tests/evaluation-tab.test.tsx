import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { EvaluationTab } from '~/components/admin/evaluation-tab';

const estimate = (value: number) => ({ value, low: value - 0.1, high: Math.min(value + 0.1, 1), n: 14 });

function show(answers: Record<string, number>, leaks = 0) {
  const report = {
    generated_at: '2026-12-01T10:00:00Z',
    commit: 'abc1234',
    hardware: 'laptop',
    answer_model: 'small',
    judge_model: 'large',
    retrieval: [],
    answers: Object.entries(answers).map(([name, value]) => ({ name, meaning: '', result: estimate(value) })),
    leakage: { queries: 760, leaks, leaks_without_rules: 760 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(report)),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EvaluationTab />
    </QueryClientProvider>,
  );
}
const measures = () => screen.getAllByRole('term').map((term) => term.textContent);

afterEach(() => vi.unstubAllGlobals());

it('says so when every target was reached', async () => {
  show({ Faithful: 0.93, 'Never uses a protected document': 1 });
  expect(await screen.findByText(/No search returned a protected passage/)).toBeVisible();
  expect(
    screen.getByText(/Every answer target was reached.*No answer used a protected document/),
  ).toBeVisible();
  expect(screen.queryByText('Below target')).toBeNull();
});

it('puts a protected document in an answer before every other missed target', async () => {
  show({ Correct: 0.8, Faithful: 0.82, 'Never uses a protected document': 0.93 });
  expect(await screen.findByText('Some answers used a protected document.')).toBeVisible();
  expect(screen.queryByText(/No answer used a protected document/)).toBeNull();
  expect(measures()[0]).toContain('Never uses a protected document');
  expect(measures()[1]).toContain('Faithful');
});

it('does not round a missed target up to the target', async () => {
  show({ Faithful: 0.896 });
  expect(await screen.findByText(/89\.6% of the answers.*target 90%/)).toBeVisible();
});

it('reports a leak in the first sentence', async () => {
  show({ Faithful: 0.95 }, 2);
  expect(await screen.findByText('Searches returned protected passages.')).toBeVisible();
});
