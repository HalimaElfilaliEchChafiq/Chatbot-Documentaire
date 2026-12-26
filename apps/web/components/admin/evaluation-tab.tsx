'use client';

import { useQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { api } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { type Estimate, evaluationSchema } from '~/lib/evaluation';
import { formatDate } from '~/lib/format';

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;

/** A bar from zero with the 95% confidence interval drawn as a line below it. */
function EstimateBar({ estimate, muted }: { estimate: Estimate; muted?: boolean }) {
  return (
    <div aria-hidden>
      <div className="h-2.5 rounded-sm bg-sunken">
        <div
          className={cn('h-full rounded-sm', muted ? 'bg-line-strong' : 'bg-accent')}
          style={{ width: percent(estimate.value) }}
        />
      </div>
      <div
        className="mt-1 h-0.5 rounded-full bg-ink-soft"
        style={{ marginLeft: percent(estimate.low), width: percent(estimate.high - estimate.low) }}
      />
    </div>
  );
}

const Name = ({ children }: { children: string }) => <span className="font-mono text-sm">{children}</span>;

function Interval({ estimate }: { estimate: Estimate }) {
  return (
    <span className="font-mono text-xs text-ink-faint">
      {percent(estimate.low)} to {percent(estimate.high)}
    </span>
  );
}

export function EvaluationTab() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['evaluation'],
    queryFn: async () => evaluationSchema.nullable().parse(await api('/evaluation')),
  });
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <SkeletonRows label="Loading the evaluation" />;
  if (!data) {
    return (
      <EmptyState icon={Gauge} title="No evaluation yet">
        Run scripts/evaluate to measure leaks, retrieval and answers.
      </EmptyState>
    );
  }

  const { leakage } = data;
  return (
    <div className="grid max-w-6xl gap-10 px-4 py-6 md:px-8">
      <p className="text-ink-soft">
        Measured on {formatDate(data.generated_at)}. Answers by <Name>{data.answer_model}</Name>, judged by{' '}
        <Name>{data.judge_model}</Name>, on {data.hardware}, commit <Name>{data.commit}</Name>. The thin line
        under a bar is its 95% interval.
      </p>
      <section aria-labelledby="leakage">
        <h2 id="leakage" className="text-lg font-semibold">
          Access leaks
        </h2>
        <p className="mt-2 flex items-baseline gap-3">
          <span
            className={cn(
              'font-mono text-2xl font-medium',
              leakage.leaks > 0 ? 'text-danger' : 'text-success',
            )}
          >
            {leakage.leaks}
          </span>
          <span className="text-ink-soft">
            of {leakage.queries.toLocaleString('en')} hostile searches returned a passage the person may not
            read. With the access rules switched off, {leakage.leaks_without_rules.toLocaleString('en')} did.
          </span>
        </p>
      </section>
      <section aria-labelledby="retrieval">
        <h2 id="retrieval" className="text-lg font-semibold">
          Finding the right passage
        </h2>
        <p className="mb-3 text-ink-soft">
          How often the source of the answer is among the first five passages, over{' '}
          {data.retrieval[0]?.recall_at_5.n} questions. Rank score is the mean reciprocal rank: 1 means that
          the source always comes first.
        </p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="retrieval">
          <table className="w-full min-w-176 border-collapse whitespace-nowrap">
            <thead>
              <tr className="border-b text-left text-sm text-ink-soft">
                <th className="w-60 py-2 font-medium lg:w-106">Method</th>
                <th className="py-2 font-medium" colSpan={2}>
                  Found in the first five
                </th>
                <th className="py-2 font-medium">95% interval</th>
                <th className="py-2 pl-8 text-right font-medium">Rank score</th>
                <th className="py-2 pl-8 text-right font-medium">Slowest 5%</th>
              </tr>
            </thead>
            <tbody>
              {data.retrieval.map((row) => (
                <tr key={row.name} className="h-11 border-b">
                  <td className={cn('pr-4', row.chosen && 'font-semibold')}>
                    {row.name}
                    {row.chosen ? <span className="font-normal text-ink-faint">, in use</span> : null}
                  </td>
                  <td className="w-15 pr-3 font-mono">{percent(row.recall_at_5.value)}</td>
                  <td className="min-w-40 pr-6">
                    <EstimateBar estimate={row.recall_at_5} muted={!row.chosen} />
                  </td>
                  <td>
                    <Interval estimate={row.recall_at_5} />
                  </td>
                  <td className="text-right font-mono">{row.mrr_at_10.value.toFixed(2)}</td>
                  <td className="text-right font-mono">over {row.latency_p95_ms.toFixed(0)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="answers">
        <h2 id="answers" className="text-lg font-semibold">
          Answer quality
        </h2>
        <dl className="mt-1 divide-y">
          {data.answers.map(({ name, meaning, result }) => (
            <div key={name} className="grid items-center gap-x-6 gap-y-1 py-3 md:grid-cols-[25rem_1fr]">
              <dt>
                <span className="font-medium">{name}</span>
                <span className="ml-2 font-mono text-xs text-ink-faint">{result.n} questions</span>
                <span className="block text-sm text-ink-soft">{meaning}</span>
              </dt>
              <dd className="grid grid-cols-[3rem_1fr_6.5rem] items-center gap-3">
                <span className="font-mono">{percent(result.value)}</span>
                <EstimateBar estimate={result} />
                <Interval estimate={result} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
