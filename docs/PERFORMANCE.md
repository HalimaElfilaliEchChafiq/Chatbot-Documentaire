# Performance

This page explains where the time and the memory go. [RESULTS.md](RESULTS.md) holds the measured tables with the command, commit and date of each one.

## Test computer

| Part          | Value                                               |
| ------------- | --------------------------------------------------- |
| Processor     | Intel Core i7-13620H, 10 cores, 16 threads          |
| Graphics card | NVIDIA GeForce RTX 5060 Laptop, 8 GB, driver 621.47 |
| Memory        | 32 GB                                               |
| System        | Windows 11 Home, Docker 29.6.1 with WSL 2           |
| Power         | Mains power, Windows power plan "Balanced"          |

## Processor against graphics card

| Stage               |               Processor |             Graphics card | Factor |
| ------------------- | ----------------------: | ------------------------: | -----: |
| Reading PDFs        |   0.98 pages per second |     2.97 pages per second |    3.0 |
| Transcribing speech |     9.9 times real time |      47.1 times real time |    4.8 |
| Embedding           | 2.0 passages per second |  63.4 passages per second |   31.7 |
| Reranking           | 3.0 passages per second | 127.6 passages per second |   42.5 |
| Writing answers     |  16.4 tokens per second |    66.5 tokens per second |    4.1 |

Reading PDFs misses the target of 5 pages per second. Docling finds the layout and the tables of every page before it takes the text, and the measurement includes scanned pages, which need text recognition. A plain text extractor would do less work, but it loses tables, headings and scans.

## Time of an answer

Ten people asked questions at the same time for 75 seconds, with every service on the test computer.

| Measure         | Median |    p95 | Target for p95 |
| --------------- | -----: | -----: | -------------: |
| First word      | 0.61 s | 4.20 s |          1.5 s |
| Complete answer | 1.08 s | 4.46 s |            6 s |
| Library page    |  10 ms |  51 ms |                |

The complete answer meets its target. The first word does not, when ten people ask at once: one graphics card writes two answers at a time, so other questions wait. A single person waits well under a second for the first word: the model comparison measured 0.45 s at the 95th percentile, without the search.

The steps that shortened the wait:

- **Warm start.** The API loads the reranker before it accepts questions, and the embedding and language models right after. Without this, the first person after a start would wait for the models to load.
- **No image part.** The language model is used without its image encoder, which saves about 0.9 GB of graphics memory.
- **Small batches in the reranker.** Batches of 16 passages limit the memory that one search needs.
- **Prepared access rules.** Each search first lists the documents the person may open, then ranks only their passages.

## Graphics memory

| Situation                                     |      Peak | Free of 8,151 MiB |
| --------------------------------------------- | --------: | ----------------: |
| Ten people ask at the same time               | 6,361 MiB |         1,790 MiB |
| Files are processed while the browser records | 7,572 MiB |           579 MiB |

The first row comes from the load test. The second is the highest of one `nvidia-smi` reading per second during `scripts/record_demo.ps1`. On a graphics card the worker keeps only one kind of reading model loaded, uses whole-number weights for speech, and frees everything after a minute without work. Processing files still leaves little room, because the models that answer questions stay loaded at the same time. On a card with less memory, set a smaller language model with `ORGRAG_GPU_LLM_MODEL`.

## Web pages

Lighthouse, desktop settings, median of three runs, signed in. Report: [lighthouse.json](../reports/lighthouse.json).

| Page       | Performance | Accessibility | Best practices | Largest paint | Layout shift |
| ---------- | ----------: | ------------: | -------------: | ------------: | -----------: |
| Ask        |         100 |           100 |            100 |        172 ms |        0.014 |
| Library    |         100 |           100 |            100 |        293 ms |            0 |
| Access     |         100 |           100 |            100 |        296 ms |        0.006 |
| Evaluation |         100 |           100 |             96 |        373 ms |            0 |
| Sign-in    |         100 |           100 |            100 |        169 ms |            0 |

## Container images

`docker image ls` reports these sizes:

| Image                         |    Size |
| ----------------------------- | ------: |
| Web application               |  336 MB |
| Database with extensions      |  762 MB |
| API and worker, processor     | 3.57 GB |
| API and worker, graphics card | 13.2 GB |

The API images contain PyTorch, which the layout models and the reranker need. The larger one adds the CUDA libraries.

## Where the processor time goes

A sampling profiler (py-spy, 100 samples per second for 25 seconds) watched the API while ten people asked questions, at commit `16bfca8`.

- 58% of the samples are in the reranker. About half of these wait while a batch is copied to the graphics card.
- 33% are idle: a thread waits for work.
- Checking tokens, database queries and calls to the model server take less than 3% each.
- The language model runs in its own container and does not appear here.

The reranker is therefore the first place to look for more speed. It stays because it raises the rank score from 0.75 to 0.93 ([rag_eval.md](../reports/rag_eval.md)).

![Flame graph of the API under load](../reports/api-flame.svg)

## Measure again

```powershell
./scripts/reproduce.ps1
./scripts/profile.ps1
node apps/e2e/lighthouse.mjs
```
