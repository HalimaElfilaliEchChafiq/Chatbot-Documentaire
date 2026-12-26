#!/usr/bin/env bash
# Measures leaks, retrieval and answers and writes reports/rag_eval.md. Usage: scripts/evaluate.sh [cpu|gpu]
# Needs the stack started with "make dev" and Ollama on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/environment.sh
uv sync --project services/api --locked --extra "${1:-cpu}" --quiet
uv run --project services/api --no-sync orgrag-evaluate
