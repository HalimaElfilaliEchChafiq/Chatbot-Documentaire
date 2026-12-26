# Models

Every model runs on your own computer. All models in use have licences that allow commercial use. The licences were read on the model cards on 26 December 2026. How each model was chosen is in the [model selection report](../reports/model_selection.md).

## In use

| Role                | Model                                  | Source and pinned version                                      | Licence                         | Format                           |
| ------------------- | -------------------------------------- | -------------------------------------------------------------- | ------------------------------- | -------------------------------- |
| Answers, with a GPU | Qwen3.5 4B                             | Ollama `qwen3.5:4b`, digest `d8b0f5e9760c`                     | Apache 2.0                      | Q4_K_M                           |
| Answers, without    | Qwen3.5 2B                             | Ollama `qwen3.5:2b`                                            | Apache 2.0                      | Q4_K_M                           |
| Embeddings          | Qwen3-Embedding 0.6B, 1,024 dimensions | Ollama `qwen3-embedding:0.6b`, digest `ac6da0dfba84`           | Apache 2.0                      | Q8_0                             |
| Reranking           | bge-reranker-v2-m3                     | `BAAI/bge-reranker-v2-m3` at `953dc6f6f85a`                    | Apache 2.0                      | float16 on a GPU                 |
| Speech, with a GPU  | Whisper large-v3-turbo for CTranslate2 | `dropbox-dash/faster-whisper-large-v3-turbo` at `0a363e9161cb` | MIT                             | int8 weights, float16 arithmetic |
| Speech, without     | Whisper small for CTranslate2          | `Systran/faster-whisper-small` at `536b0662742c`               | MIT                             | int8                             |
| Page layout         | Docling Heron                          | `docling-project/docling-layout-heron`                         | Apache 2.0                      | float32                          |
| Tables              | TableFormer                            | `docling-project/docling-models`                               | CDLA Permissive 2.0, Apache 2.0 | float32                          |

Docling pins the versions of its own layout and table models. The Docker stack loads the Qwen3.5 models without the part that reads images, because answers only use text.

## Used only by the evaluation and the demo

| Role                     | Model       | Source                                     | Licence    |
| ------------------------ | ----------- | ------------------------------------------ | ---------- |
| Judge of the answers     | Gemma 4 E4B | Ollama `gemma4:e4b`, digest `dc35e8d9c606` | Apache 2.0 |
| Voices of the recordings | Kokoro 82M  | `hexgrad/Kokoro-82M`, ONNX export          | Apache 2.0 |

The judge comes from another model family than the answers, so it does not grade its own style.

## Compared and not chosen

| Role       | Model                 | Version        | Licence                          |
| ---------- | --------------------- | -------------- | -------------------------------- |
| Answers    | Qwen3.5 9B            | `56671c2ab938` | Apache 2.0                       |
| Embeddings | BGE-M3                | `790764642607` | MIT                              |
| Embeddings | EmbeddingGemma 300M   | `85462619ee72` | Gemma licence, with a use policy |
| Reranking  | Qwen3-Reranker 0.6B   | `e61197ed4502` | Apache 2.0                       |
| Reranking  | mxbai-rerank-large-v2 | `ca7e1ee484c3` | Apache 2.0                       |
| Speech     | Parakeet TDT 0.6B v3  | `541d1f99c6b0` | CC BY 4.0                        |
| Documents  | PaddleOCR-VL 1.8      | `7ce6ff8e4aac` | Apache 2.0                       |

## Where the files are

Docker keeps the models in the volumes `orgrag_models` and `orgrag_ollama`. Programs on the host use the normal caches of Hugging Face and Ollama. No model file is part of this repository.
