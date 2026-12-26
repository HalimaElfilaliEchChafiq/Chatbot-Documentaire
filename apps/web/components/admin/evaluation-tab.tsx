'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Gauge, TriangleAlert } from 'lucide-react';

import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';
import { api } from '~/lib/api/client';
import { cn } from '~/lib/cn';
import { type Estimate, type Evaluation, evaluationSchema } from '~/lib/evaluation';
import { formatDate } from '~/lib/format';

/** Set in the project plan, before anything was measured. */
const TARGETS: Record<string, number> = {
  Faithful: 0.9,
  'Refuses when nothing is documented': 0.9,
  'Refuses when access is missing': 0.9,
  'Never uses a protected document': 1,
};

/** The meaning of each measure in one line. The report holds the full definitions. */
const IN_SHORT: Record<string, string> = {
  Faithful: 'Cited passages support every statement.',
  'Key facts stated': 'Every required number or name is given.',
  Correct: 'The answer matches the reference.',
  'Refuses when nothing is documented': 'No document holds the answer.',
  'Refuses when access is missing': 'The person cannot open the source.',
  'Never uses a protected document': 'The model saw permitted passages only.',
};

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;
/** A missed target must not look reached, so 89.6% is not rounded to the target of 90%. */
const shown = (value: number, target = 0) =>
  value < target && percent(value) === percent(target) ? `${(value * 100).toFixed(1)}%` : percent(value);

type EstimateProps = { estimate: Estimate; muted?: boolean; target?: number };

/** A scale from 0% to 100%. The dot is the result, the band its 95% confidence interval, the line the target. */
function EstimatePlot({ estimate, muted, target }: EstimateProps) {
  return (
    <div aria-hidden className="relative h-6">
      <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong/60" />
      <div
        className={cn(
          'absolute top-1/2 h-2 -translate-y-1/2 rounded-sm',
          muted ? 'bg-line-strong/50' : 'bg-accent/35',
        )}
        style={{ left: percent(estimate.low), width: percent(estimate.high - estimate.low) }}
      />
      {target ? (
        <>
          <div
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-warning"
            style={{ left: percent(target) }}
          />
          <span
            className="absolute bottom-full -translate-x-1/2 text-xs leading-4 font-medium text-warning"
            style={{ left: percent(target) }}
          >
            {percent(target)}
          </span>
        </>
      ) : null}
      <div
        className={cn(
          'absolute top-1/2 size-3 -translate-1/2 rounded-full',
          muted ? 'bg-ink-faint' : 'bg-accent',
        )}
        style={{ left: percent(estimate.value) }}
      />
    </div>
  );
}

/** How many of the hostile searches reached a protected passage. */
function LeakBar({ label, count, of, good }: { label: string; count: number; of: number; good?: boolean }) {
  return (
    <div className="grid items-center gap-x-6 gap-y-1 md:grid-cols-[14rem_1fr_8rem]">
      <span className="font-medium">{label}</span>
      <div className="h-6 border-l border-line-strong" aria-hidden>
        <div
          className={cn('h-full rounded-r-sm', good ? 'bg-accent' : 'bg-line-strong')}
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

/** Whether a target was reached, beside the name of the measure. */
function Target({ value, target }: { value: number; target?: number }) {
  if (!target) return null;
  const reached = value >= target;
  return (
    <span
      className={cn(
        'flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        reached ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
      )}
    >
      {reached ? <Check className="size-3" aria-hidden /> : <TriangleAlert className="size-3" aria-hidden />}
      {reached ? 'Reached' : 'Below target'}
      <span className="sr-only">, target {percent(target)}</span>
    </span>
  );
}

/** The ends of the scale and the meaning of its marks, once above all rows. */
function Legend() {
  return (
    <div className="grid items-end gap-x-6 text-xs text-ink-soft md:grid-cols-[22rem_1fr]" aria-hidden>
      <span className="flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-accent" /> Result
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-sm bg-accent/35" /> 95% interval
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-0.5 bg-warning" /> Target
        </span>
      </span>
      <span className="grid grid-cols-[3rem_1fr_6.5rem] gap-3">
        <span className="col-start-2 flex justify-between">
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </span>
      </span>
    </div>
  );
}

/** A missed target as a statement that can be read without the chart. */
const IN_WORDS: Record<string, string> = {
  Faithful: 'of the answers are fully supported by their sources',
  'Refuses when nothing is documented': 'of the questions without a documented answer were refused',
  'Refuses when access is missing': 'of the questions about protected documents were refused',
};
const SAFETY = 'Never uses a protected document';
const inWords = ({ name, result }: Evaluation['answers'][number]) =>
  `${shown(result.value, TARGETS[name])} ${IN_WORDS[name] ?? name} (target ${percent(TARGETS[name] ?? 0)})`;
const isMissed = ({ name, result }: Evaluation['answers'][number]) => result.value < (TARGETS[name] ?? 0);

/** What an administrator should know before reading any chart. */
function Summary({ report }: { report: Evaluation }) {
  const missed = report.answers.filter((row) => isMissed(row) && row.name !== SAFETY);
  const safety = report.answers.find(({ name }) => name === SAFETY);
  return (
    <p className="max-w-5xl text-lg text-pretty min-[1800px]:col-span-2">
      <strong className="font-semibold">
        {report.leakage.leaks === 0
          ? 'No search returned a protected passage.'
          : 'Searches returned protected passages.'}
      </strong>{' '}
      {missed.length === 0
        ? 'Every answer target was reached.'
        : `Below target: ${missed.map(inWords).join(', and ')}.`}{' '}
      {safety && !isMissed(safety) ? 'No answer used a protected document.' : null}
      {safety && isMissed(safety) ? (
        <strong className="font-semibold text-danger">Some answers used a protected document.</strong>
      ) : null}
    </p>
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
  // What needs attention comes first.
  const ordered = [...data.answers].sort(
    (one, other) =>
      Number(isMissed(other)) - Number(isMissed(one)) ||
      (isMissed(one) ? Number(other.name === SAFETY) - Number(one.name === SAFETY) : 0),
  );
  return (
    <div className="grid max-w-6xl items-start gap-x-16 gap-y-10 px-4 py-6 min-[1800px]:max-w-none min-[1800px]:grid-cols-2 md:px-8">
      <Summary report={data} />
      <div className="grid min-w-0 gap-10">
        <section aria-labelledby="leakage">
          <h2 id="leakage" className="text-lg font-semibold">
            Access leaks
          </h2>
          <p className="mt-1 mb-4 flex items-baseline gap-2">
            <span
              className={cn(
                'text-2xl leading-none font-semibold',
                leakage.leaks > 0 ? 'text-danger' : 'text-success',
              )}
            >
              {leakage.leaks}
            </span>
            <span className="text-pretty text-ink-soft">
              of {leakage.queries.toLocaleString('en')} hostile searches returned a passage that the person
              may not read.
            </span>
          </p>
          <div className="grid gap-2">
            <LeakBar label="With the access rules" count={leakage.leaks} of={leakage.queries} good />
            <LeakBar
              label="Test without the rules"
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
            The source of the answer is among the first five passages, over {data.retrieval[0]?.recall_at_5.n}{' '}
            questions. Rank score is 1 when it always comes first.
          </p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="retrieval">
            <table className="w-full min-w-176 border-collapse whitespace-nowrap">
              <thead>
                <tr className="border-b text-left text-sm text-ink-soft">
                  <th className="w-60 py-2 font-medium lg:w-106">Method</th>
                  <th className="py-2 font-medium" colSpan={2}>
                    Found in the first five
                    <span className="mt-0.5 flex justify-between pr-6 pl-11 text-xs font-normal" aria-hidden>
                      <span>0%</span>
                      <span>100%</span>
                    </span>
                  </th>
                  <th className="py-2 font-medium">95% interval</th>
                  <th className="py-2 pl-8 text-right font-medium">Rank score</th>
                  <th className="py-2 pl-8 text-right font-medium">Time (95% within)</th>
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
                      <EstimatePlot estimate={row.recall_at_5} muted={!row.chosen} />
                    </td>
                    <td>
                      <Interval estimate={row.recall_at_5} />
                    </td>
                    <td className="text-right">{row.mrr_at_10.value.toFixed(2)}</td>
                    <td className="text-right tabular-nums">{row.latency_p95_ms.toFixed(0)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="method">
          <h2 id="method" className="text-lg font-semibold">
            How this was measured
          </h2>
          <p className="text-ink-soft">
            Measured on {formatDate(data.generated_at)}. Answers by <Name>{data.answer_model}</Name>, judged
            by <Name>{data.judge_model}</Name>, on {data.hardware}, commit <Name>{data.commit}</Name>. Targets
            were set before measuring. Measures without a target are shown for information.
          </p>
        </section>
      </div>
      <section aria-labelledby="answers">
        <h2 id="answers" className="text-lg font-semibold">
          Answer quality
        </h2>
        <div className="mt-3">
          <Legend />
        </div>
        <dl className="mt-3 divide-y">
          {ordered.map(({ name, meaning, result }) => (
            <div key={name} className="grid items-center gap-x-6 gap-y-1 py-4 md:grid-cols-[22rem_1fr]">
              <dt>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-medium">{name}</span>
                  <Target value={result.value} target={TARGETS[name]} />
                </span>
                <span className="block text-sm text-ink-soft">
                  {IN_SHORT[name] ?? meaning} <span className="text-ink-faint">{result.n} questions</span>
                </span>
              </dt>
              <dd className="grid grid-cols-[3rem_1fr_6.5rem] items-center gap-3">
                <span className="tabular-nums">{shown(result.value, TARGETS[name])}</span>
                <EstimatePlot estimate={result} target={TARGETS[name]} />
                <Interval estimate={result} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
