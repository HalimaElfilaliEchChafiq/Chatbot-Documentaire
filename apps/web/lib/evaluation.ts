import { z } from 'zod';

const estimate = z.object({ value: z.number(), low: z.number(), high: z.number(), n: z.number() });

/** The report written by the evaluation harness (reports/rag_eval.json). */
export const evaluationSchema = z.object({
  generated_at: z.string(),
  commit: z.string(),
  hardware: z.string(),
  answer_model: z.string(),
  judge_model: z.string(),
  retrieval: z.array(
    z.object({
      name: z.string(),
      chosen: z.boolean(),
      recall_at_5: estimate,
      mrr_at_10: estimate,
      latency_p95_ms: z.number(),
    }),
  ),
  answers: z.array(z.object({ name: z.string(), meaning: z.string(), result: estimate })),
  leakage: z.object({ queries: z.number(), leaks: z.number(), leaks_without_rules: z.number() }),
});

export type Evaluation = z.infer<typeof evaluationSchema>;
export type Estimate = z.infer<typeof estimate>;
