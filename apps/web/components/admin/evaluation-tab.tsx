'use client';

import { useQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { api } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { type Estimate, evaluationSchema } from '~/lib/evaluation';
import { formatDate } from '~/lib/format';

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;

/** A bar from zero with the 95% confidence interval drawn as a line on top. */
function EstimateBar({ estimate, muted }: { estimate: Estimate; muted?: boolean }) {
  return (
    <div className="relative h-3 rounded-sm bg-sunken" aria-hidden>
      <div
        className={cn('h-full rounded-sm', muted ? 'bg-line-strong' : 'bg-accent')}
        style={{ width: percent(estimate.value) }}
      />
      <div
        className="absolute top-1/2 h-px bg-ink"
        style={{ left: percent(estimate.low), width: percent(estimate.high - estimate.low) }}
      />
      {[estimate.low, estimate.high].map((edge, index) => (
        <div key={index} className="absolute top-0.5 h-2 w-px bg-ink" style={{ left: percent(edge) }} />
      ))}
    </div>
  );
}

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
    <div className="grid max-w-5xl gap-10 px-4 py-6 md:px-8">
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
          Share of questions whose source is among the first five passages, with its 95% interval.
        </p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="retrieval">
          <table className="w-full min-w-176 border-collapse">
            <thead>
              <tr className="border-b text-left text-sm text-ink-soft">
                <th className="py-2 font-medium">Method</th>
                <th className="w-1/2 py-2 font-medium" colSpan={2}>
                  Recall at 5
                </th>
                <th className="py-2 font-medium">95% interval</th>
                <th className="py-2 pl-6 text-right font-medium">MRR at 10</th>
                <th className="py-2 pl-6 text-right font-medium">p95 latency</th>
              </tr>
            </thead>
            <tbody>
              {data.retrieval.map((row) => (
                <tr key={row.name} className="h-11 border-b">
                  <td className={cn('pr-4', row.chosen && 'font-semibold')}>
                    {row.name}
                    {row.chosen ? <span className="font-normal text-ink-faint">, in use</span> : null}
                  </td>
                  <td className="w-px pr-3 font-mono">{percent(row.recall_at_5.value)}</td>
                  <td className="w-1/2 pr-6">
                    <EstimateBar estimate={row.recall_at_5} muted={!row.chosen} />
                  </td>
                  <td>
                    <Interval estimate={row.recall_at_5} />
                  </td>
                  <td className="text-right font-mono">{row.mrr_at_10.value.toFixed(2)}</td>
                  <td className="text-right font-mono">{row.latency_p95_ms.toFixed(0)} ms</td>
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
            <div key={name} className="grid items-center gap-x-6 gap-y-1 py-3 md:grid-cols-[2fr_3fr]">
              <dt>
                <span className="font-medium">{name}</span>
                <span className="block text-sm text-ink-soft">{meaning}</span>
              </dt>
              <dd className="grid grid-cols-[3rem_1fr_7rem] items-center gap-3">
                <span className="font-mono">{percent(result.value)}</span>
                <EstimateBar estimate={result} />
                <Interval estimate={result} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="font-mono text-xs text-ink-faint">
        Measured {formatDate(data.generated_at)} at commit {data.commit} on {data.hardware}. Answers by{' '}
        {data.answer_model}, judged by {data.judge_model}.
      </p>
    </div>
  );
}
