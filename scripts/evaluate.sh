#!/usr/bin/env bash
# Measures leaks, retrieval and answers and writes reports/rag_eval.md. Usage: scripts/evaluate.sh [cpu|gpu]
# Needs the stack started with "make dev" and Ollama on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/environment.sh
if [ "${1:-cpu}" = gpu ]; then export ORGRAG_LLM_MODEL=qwen3.5:4b ORGRAG_RERANK_CANDIDATES=30; else export ORGRAG_LLM_MODEL=qwen3.5:2b ORGRAG_RERANK_CANDIDATES=12; fi
uv sync --project services/api --locked --extra "${1:-cpu}" --quiet
uv run --project services/api --no-sync orgrag-evaluate
