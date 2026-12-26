# Model selection

Each rule was fixed before the measurement. Intervals are 95 percent.

## Embeddings

Rule: the best recall at 5. When the intervals overlap, the smallest model wins. Exact cosine similarity over the passages each person may open, without keyword search or reranking.

| Model                |      Recall at 5 | MRR at 10 | nDCG at 10 | Dimensions | Query p95 | Passages per s |
| -------------------- | ---------------: | --------: | ---------: | ---------: | --------: | -------------: |
| qwen3-embedding:0.6b | 94% (84% to 98%) |     0.838 |      0.855 |       1024 |     22 ms |             93 |
| bge-m3               | 94% (84% to 98%) |     0.906 |      0.905 |       1024 |     37 ms |             72 |
| embeddinggemma:300m  | 96% (87% to 99%) |     0.924 |      0.922 |        768 |     28 ms |            101 |

**In use: Qwen3-Embedding 0.6B.** The intervals overlap, so the rule points to the smallest model, EmbeddingGemma. It is not used because its licence adds a use policy, while Qwen3-Embedding is under Apache 2.0. BGE-M3 is equally free and ranks the first hit higher before reranking. Whether that improves the answers was not measured, so it is a reasonable alternative.

Measured 2026-12-26T04:37:32+00:00 at commit `24e418c` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare embeddings`.

## Reranker

Rule: the best nDCG at 10 among those that score 50 candidates within 150 ms at p95. All rows start from the same fused candidates.

| Model                               | nDCG at 10 |      Recall at 5 | MRR at 10 | p95 for 50 candidates | Graphics memory |
| ----------------------------------- | ---------: | ---------------: | --------: | --------------------: | --------------: |
| No reranker (fused order)           |      0.781 | 91% (81% to 96%) |     0.740 |                  0 ms |           0 MiB |
| BAAI/bge-reranker-v2-m3             |      0.933 | 96% (87% to 99%) |     0.934 |                200 ms |        1453 MiB |
| Qwen/Qwen3-Reranker-0.6B            |      0.963 | 97% (89% to 99%) |     0.978 |                713 ms |        1663 MiB |
| mixedbread-ai/mxbai-rerank-large-v2 |      0.930 | 97% (89% to 99%) |     0.931 |               1357 ms |        5158 MiB |

**In use: bge-reranker-v2-m3.** No candidate meets the limit of 150 ms on this computer, so the rule names no winner. The fastest one is used, and with 30 candidates instead of 50. The other two take more than three times as long, and their intervals overlap with it.

Measured 2026-12-26T04:35:11+00:00 at commit `24e418c` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare rerankers`.

## Language model

Rule: the most questions handled correctly, among those whose first word arrives within 1.5 s and whose answer is complete within 6 s at p95. Handled correctly means that every key fact is stated, or that the assistant declines when it should.

| Model      | Handled correctly | Key facts stated | Correct refusals | First word p95 | Answer p95 | Graphics memory |
| ---------- | ----------------: | ---------------: | ---------------: | -------------: | ---------: | --------------: |
| qwen3.5:9b |  95% (88% to 98%) | 96% (88% to 99%) | 93% (77% to 98%) |         2.19 s |     4.29 s |        7660 MiB |
| gemma4:e4b |  92% (84% to 96%) | 91% (81% to 96%) | 93% (77% to 98%) |         0.38 s |     0.76 s |        7382 MiB |
| qwen3.5:4b |  92% (84% to 96%) | 91% (81% to 96%) | 93% (77% to 98%) |         0.45 s |     1.51 s |        6576 MiB |

**In use with a graphics card: Qwen3.5 4B.** Qwen3.5 9B handles the most questions, but its first word comes too late. Gemma 4 E4B handles the same share as Qwen3.5 4B, so the rule ends in a tie. Gemma answers faster and is the better choice for a larger card. Free memory decided, which the rule did not foresee: on a card with 8 GB, Gemma leaves 0.8 GB and Qwen3.5 4B leaves 1.5 GB for the screen and for new documents.

Measured 2026-12-26T04:37:52+00:00 at commit `24e418c` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare language`.

## Speech recognition

Rule: the lowest word error rate at 20 times real time or faster. Measured on the recordings of the demo company, which are synthetic voices, so real meetings will show higher error rates.

| Model                       | Word error rate |              Speed | Graphics memory |
| --------------------------- | --------------: | -----------------: | --------------: |
| Whisper large-v3-turbo, GPU |            0.4% | 66 times real time |         966 MiB |
| Whisper large-v3-turbo, CPU |            0.4% |  5 times real time |           1 MiB |
| Whisper small, CPU          |            0.9% | 13 times real time |           0 MiB |
| Parakeet TDT 0.6B v3, CPU   |            1.1% |  9 times real time |           0 MiB |

**In use: Whisper large-v3-turbo on a graphics card, Whisper small on a processor.** On the processor, no model reaches 20 times real time, and the fastest one is used. Qwen3-ASR was not measured, so nothing here says how it compares.

Measured 2026-12-26T07:37:51+00:00 at commit `9afed7b` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare speech`.

## Reading PDFs and scans

Rule: the fewest wrong words on PDFs and scans together, if every table row stays in one piece. The files are compared with the text they were made from. Page numbers and footers are ignored.

| Reader                                           | Wrong words, PDFs | Wrong words, scans | Table rows kept | Pages per s |   Memory |
| ------------------------------------------------ | ----------------: | -----------------: | --------------: | ----------: | -------: |
| Docling with layout, tables and text recognition |              0.0% |               4.7% |        40 of 40 |        1.42 |  957 MiB |
| Text stored in the PDF (PDFium)                  |              0.0% |             100.0% |        40 of 40 |      631.71 |    0 MiB |
| PaddleOCR-VL 1.8, page as a picture              |              0.0% |               0.0% |        40 of 40 |         0.1 | 2040 MiB |

**In use: Docling.** PaddleOCR-VL makes the fewest mistakes, so the rule points to it. It is not used because it needs about 10 seconds per page and 2 GB of graphics memory that the language model needs. Scans are therefore read less accurately than they could be. MinerU was not measured.

Measured 2026-12-26T01:12:03+00:00 at commit `f719cff` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-compare documents`.

## Server for the language model

Rule: Ollama stays, unless the llama.cpp server writes at least 20 percent faster. Both load the same text-only file of Qwen3.5 4B with the same context.

| Server           | Reading the prompt | Writing the answer | Graphics memory |
| ---------------- | -----------------: | -----------------: | --------------: |
| Ollama           |  3388 tokens per s |    81 tokens per s |        3395 MiB |
| llama.cpp server |  3420 tokens per s |    81 tokens per s |        3304 MiB |

**In use: Ollama.** Both run the same engine and write at practically the same speed. Ollama also downloads, loads and unloads the models. `ORGRAG_LLM_PROVIDER=openai` connects to a llama.cpp server.

Measured 2026-12-26T04:34:15+00:00 at commit `24e418c` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-serving llama-server.exe`.

## Evidence threshold

Rule: the most calibration questions handled correctly. When several are equal, the highest threshold wins. These questions ask for other facts than the published measurement, so nothing is fitted to its figures.

| Relevance of the best passage | Answered correctly | Declined correctly |
| ----------------------------- | -----------------: | -----------------: |
| 0                             |           19 of 20 |           20 of 20 |
| 0.0001, in use                |           19 of 20 |           20 of 20 |
| 0.0005                        |           16 of 20 |           20 of 20 |
| 0.001                         |           15 of 20 |           20 of 20 |
| 0.005                         |           11 of 20 |           20 of 20 |
| 0.01                          |           10 of 20 |           20 of 20 |
| 0.05                          |            7 of 20 |           20 of 20 |

Measured 2026-12-26T04:19:34+00:00 at commit `62eb7e0` on 13th Gen Intel(R) Core(TM) i7-13620H, NVIDIA GeForce RTX 5060 Laptop GPU. Command: `orgrag-calibrate`.
