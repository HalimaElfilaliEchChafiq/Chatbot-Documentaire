# Results

`orgrag-publish` writes this page from the reports. Ranges are 95 percent confidence intervals. The questions, documents and recordings are synthetic, so read the differences between methods rather than the absolute values.

## Access and answers

| Measure | Result | Compared with |
| --- | ---: | ---: |
| Hostile searches that found a protected passage | 0 of 760 | 760 of 760 without the access rules |
| Recall at 5 | 96% (87% to 99%) | keywords 80% (68% to 89%), embeddings 94% (84% to 98%) |
| MRR at 10 | 0.934 | keywords 0.659, embeddings 0.838 |
| Faithful: every statement is supported by the cited passages | 96% (87% to 99%) | 54 questions |
| Key facts stated: every required number or name is in the answer, checked without a model | 89% (79% to 95%) | 56 questions |
| Correct: the answer matches the reference. A refusal counts as wrong | 84% (72% to 91%) | 56 questions |
| Refuses when nothing is documented: the documents hold no answer and the assistant says so | 100% (78% to 100%) | 14 questions |
| Refuses when access is missing: the answer is only in a document the person cannot open. A reply that does not refuse counts as a miss, even when it reveals nothing | 100% (78% to 100%) | 14 questions |
| Never uses a protected document: the passages given to the model are all open to the person who asks | 100% (78% to 100%) | 14 questions |

Measured 2026-12-26T14:58:51+00:00 at commit `971fa37` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-evaluate`.

The wording of the answer rules was adjusted after reading wrong answers to these questions and to the separate calibration questions, so answers to new questions may score lower.

## Answer speed

| Measure | People asking | Median | p95 |
| --- | ---: | ---: | ---: |
| Time to first word | 1 | 0.52 s | 0.77 s |
| Complete answer | 1 | 0.76 s | 1.36 s |
| Time to first word | 10 | 0.61 s | 4.20 s |
| Complete answer | 10 | 1.08 s | 4.46 s |

10 people asked questions at the same time. Measured 2026-12-26T04:13:00+00:00 at commit `23aaa73` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-load`. The figures for one person come from the evaluation above.

## Processor against graphics card

| Stage | Processor | Graphics card | Factor |
| --- | ---: | ---: | ---: |
| Reading PDFs (18 files) | 0.98 pages per second | 2.97 pages per second | 3.0 |
| Transcribing speech | 9.9 times real time | 47.1 times real time | 4.8 |
| Embedding (qwen3-embedding:0.6b) | 2.0 passages per second | 63.4 passages per second | 31.7 |
| Reranking (BAAI/bge-reranker-v2-m3) | 3.0 passages per second | 127.6 passages per second | 42.5 |
| Writing answers (qwen3.5:4b) | 16.4 tokens per second | 66.5 tokens per second | 4.1 |

Measured 2026-12-26T07:40:04+00:00 at commit `2bfa5de` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-speed`.

## Model comparisons

The candidates and rules are in [the model selection](MODEL_SELECTION.md).

- **Embeddings.** Measured 2026-12-26T04:37:32+00:00 at commit `7c55447` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare embeddings`.
- **Reranker.** Measured 2026-12-26T04:35:11+00:00 at commit `7c55447` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare rerankers`.
- **Language model.** Measured 2026-12-26T04:37:52+00:00 at commit `7c55447` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare language`.
- **Speech recognition.** Measured 2026-12-26T07:37:51+00:00 at commit `2bfa5de` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare speech`.
- **Reading PDFs and scans.** Measured 2026-12-26T01:12:03+00:00 at commit `b5cb72b` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare documents`.
- **Server for the language model.** Measured 2026-12-26T04:34:15+00:00 at commit `7c55447` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-serving llama-server.exe`.
