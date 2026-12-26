#!/usr/bin/env bash
# Changes the core logic in small ways and counts how many changes the unit tests notice. Writes reports/mutation.txt.
# mutmut needs Linux, so it runs in a container.
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
mkdir -p reports
docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/repository:ro" -v orgrag_uv_cache:/root/.cache/uv \
  -e UV_LINK_MODE=copy -e UV_PROJECT_ENVIRONMENT=/tmp/venv ghcr.io/astral-sh/uv:0.13.7-python3.12-trixie bash -c '
    set -e
    ln -s /repository/evaluation /evaluation
    mkdir /work && cd /repository/services/api
    cp -r orgrag tests pyproject.toml uv.lock /work/ && cd /work
    uv sync --locked --quiet
    uv run --no-sync mutmut run >/tmp/log 2>&1 || { tail -40 /tmp/log; exit 1; }
    uv run --no-sync mutmut results --all true
  ' | tr -d "\r" > .mutation.raw
{
  echo "Commit: $(git rev-parse --short HEAD)"
  echo "Date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Command: scripts/mutation.sh"
  awk -F': ' '/__mutmut_/ { count[$2]++; total++ }
    END { for (state in count) print state ": " count[state]
          noticed = count["killed"] + count["timeout"]
          printf "Noticed by the tests: %d of %d (%.1f percent)\n", noticed, total, 100 * noticed / total }' .mutation.raw
  echo "Not noticed:"
  grep -E "survived|no tests" .mutation.raw || true
} > reports/mutation.txt
rm .mutation.raw
head -12 reports/mutation.txt
