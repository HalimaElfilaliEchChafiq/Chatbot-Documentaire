# API and worker share one image. ACCELERATOR is cpu or gpu.
FROM ghcr.io/astral-sh/uv:0.13.7-python3.12-trixie-slim AS build
ARG ACCELERATOR=cpu
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_PROJECT_ENVIRONMENT=/app/.venv \
  UV_HTTP_TIMEOUT=300 UV_HTTP_RETRIES=10
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev --no-install-project --extra "$ACCELERATOR"
COPY orgrag/ orgrag/
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev --no-editable --extra "$ACCELERATOR"

FROM python:3.12-slim-trixie AS runtime
RUN apt-get update && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends libgl1 libglib2.0-0t64 libxcb1 \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 10001 --create-home orgrag \
  && install -d -o orgrag /data /data/files /models /app/reports
COPY --from=build --chown=root:root /app/.venv /app/.venv
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 HF_HOME=/models/huggingface HF_HUB_DISABLE_XET=1 HF_HUB_DOWNLOAD_TIMEOUT=30
WORKDIR /app
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=180s --retries=6 \
  CMD ["python", "-c", "import urllib.request as r; r.urlopen('http://127.0.0.1:8000/healthz', timeout=4)"]
CMD ["uvicorn", "--factory", "orgrag.api.main:create_app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
