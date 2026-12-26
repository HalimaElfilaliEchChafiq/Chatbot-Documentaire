# 9. Local language models through Ollama

Status: accepted, December 2026

## Context

Company documents should not leave the company. The reference laptop has 8 GB of graphics memory, shared by the language model, the embedding model and the reranker.

## Options

- **llama.cpp server**: full control over memory, one process per model.
- **Ollama**: the same engine with model management and automatic unloading.
- **A hosted model**: the best answers, but documents leave the building.

## Decision

Use Ollama by default. `ORGRAG_LLM_PROVIDER=openai` switches to any endpoint that speaks the same protocol, which includes the llama.cpp server. The default language model on a GPU and on a processor differ in size. The models and both servers are compared in [the model report](../../reports/model_selection.md).

Both servers run the same engine and write at practically the same speed. Ollama is preferred because it downloads, loads and unloads the two models by itself, so one command starts the system.

The published Qwen3.5 models include a part that reads images. OrgRAG only sends text, so the `models` job in `docker-compose.yml` creates a copy without it. That saves about 0.9 GB of graphics memory.

## Consequences

- The stack works offline after the first start.
- Replacing the model is a setting, not a code change.
