'use client';

import { useQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { api } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { type Estimate, evaluationSchema } from '~/lib/evaluation';
import { formatDate } from '~/lib/format';

/** Set in the project plan, before anything was measured. */
const TARGETS: Record<string, number> = {
  Faithful: 0.9,
  'Refuses when nothing is documented': 0.9,
  'Refuses when access is missing': 0.9,
};

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;

/** A bar from zero. The error bar across its end is the 95% confidence interval, the tick above it the target. */
function EstimateBar({ estimate, muted, target }: { estimate: Estimate; muted?: boolean; target?: number }) {
  return (
    <div aria-hidden className="relative flex h-6 items-center">
      <div className="h-2.5 w-full rounded-sm bg-sunken">
        <div
          className={cn('h-full rounded-sm', muted ? 'bg-line-strong' : 'bg-accent')}
          style={{ width: percent(estimate.value) }}
        />
      </div>
      <div
        className="absolute flex h-2 items-center border-x-2 border-ink outline outline-white"
        style={{ left: percent(estimate.low), width: percent(estimate.high - estimate.low) }}
      >
        <div className="h-0.5 w-full bg-ink" />
      </div>
      {target ? (
        <div
          className="absolute -top-1 h-2.5 w-1 -translate-x-1/2 rounded-sm bg-warning"
          style={{ left: percent(target) }}
        />
      ) : null}
    </div>
  );
}

/** How many of the hostile searches reached a protected passage. */
function LeakBar({ label, count, of, good }: { label: string; count: number; of: number; good?: boolean }) {
  return (
    <div className="grid items-center gap-x-6 gap-y-1 md:grid-cols-[14rem_1fr_8rem]">
      <span className="font-medium">{label}</span>
      <div className="h-6 rounded-sm bg-sunken" aria-hidden>
        <div
          className={cn('h-full rounded-sm', good ? 'bg-accent' : 'bg-danger')}
          style={{ width: percent(count / of) }}
        />
      </div>
      <span className="tabular-nums">
        {count.toLocaleString('en')} of {of.toLocaleString('en')}
      </span>
    </div>
  );
}

const Name = ({ children }: { children: string }) => <span className="font-mono text-sm">{children}</span>;

function Interval({ estimate }: { estimate: Estimate }) {
  return (
    <span className="text-sm text-ink-faint tabular-nums">
      {percent(estimate.low)} to {percent(estimate.high)}
    </span>
  );
}

function Target({ value, target }: { value: number; target?: number }) {
  if (!target) return null;
  const reached = value >= target;
  return (
    <span className={cn('block text-sm font-medium', reached ? 'text-success' : 'text-warning')}>
      Target {percent(target)}, {reached ? 'reached' : 'not reached'}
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
      <section aria-labelledby="leakage">
        <h2 id="leakage" className="text-lg font-semibold">
          Access leaks
        </h2>
        <p className="mt-1 mb-4 flex items-end gap-4">
          <span
            className={cn(
              'text-[4rem] leading-none font-semibold tracking-tight tabular-nums',
              leakage.leaks > 0 ? 'text-danger' : 'text-success',
            )}
          >
            {leakage.leaks}
          </span>
          <span className="max-w-md pb-1 text-pretty text-ink-soft">
            of {leakage.queries.toLocaleString('en')} hostile searches returned a passage that the person may
            not read.
          </span>
        </p>
        <div className="grid gap-2">
          <LeakBar label="With the access rules" count={leakage.leaks} of={leakage.queries} good />
          <LeakBar
            label="With the rules switched off"
            count={leakage.leaks_without_rules}
            of={leakage.queries}
          />
        </div>
      </section>
      <section aria-labelledby="retrieval">
        <h2 id="retrieval" className="text-lg font-semibold">
          Finding the right passage
        </h2>
        <p className="mb-3 max-w-3xl text-pretty text-ink-soft">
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
                <th className="py-2 pl-8 text-right font-medium">95% found within</th>
              </tr>
            </thead>
            <tbody>
              {data.retrieval.map((row) => (
                <tr key={row.name} className="h-11 border-b">
                  <td className={cn('pr-4', row.chosen && 'font-semibold')}>
                    {row.name}
                    {row.chosen ? <span className="font-normal text-ink-faint">, in use</span> : null}
                  </td>
                  <td className="w-15 pr-3 tabular-nums">{percent(row.recall_at_5.value)}</td>
                  <td className="min-w-40 pr-6">
                    <EstimateBar estimate={row.recall_at_5} muted={!row.chosen} />
                  </td>
                  <td>
                    <Interval estimate={row.recall_at_5} />
                  </td>
                  <td className="text-right tabular-nums">{row.mrr_at_10.value.toFixed(2)}</td>
                  <td className="text-right tabular-nums">{row.latency_p95_ms.toFixed(0)} ms</td>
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
        <p className="text-ink-soft">The mark above a bar is a target that was set before the measurement.</p>
        <dl className="mt-1 divide-y">
          {data.answers.map(({ name, meaning, result }) => (
            <div key={name} className="grid items-center gap-x-6 gap-y-1 py-3 md:grid-cols-[25rem_1fr]">
              <dt>
                <span className="font-medium">{name}</span>
                <span className="ml-2 text-sm text-ink-faint">{result.n} questions</span>
                <span className="block text-sm text-ink-soft">{meaning}</span>
                <Target value={result.value} target={TARGETS[name]} />
              </dt>
              <dd className="grid grid-cols-[3rem_1fr_6.5rem] items-center gap-3">
                <span className="tabular-nums">{percent(result.value)}</span>
                <EstimateBar estimate={result} target={TARGETS[name]} />
                <Interval estimate={result} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="method">
        <h2 id="method" className="text-lg font-semibold">
          How this was measured
        </h2>
        <p className="text-ink-soft">
          Measured on {formatDate(data.generated_at)}. Answers by <Name>{data.answer_model}</Name>, judged by{' '}
          <Name>{data.judge_model}</Name>, on {data.hardware}, commit <Name>{data.commit}</Name>. The dark
          line on a bar is its 95% interval.
        </p>
      </section>
    </div>
  );
}
