# PostgreSQL 17 with pgvector (vectors), ltree (org chart) and pg_textsearch (BM25).
FROM pgvector/pgvector:1.0.0-pg17-trixie AS base
ARG TARGETARCH
ARG PG_TEXTSEARCH_VERSION=1.7.0
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN apt-get update \
  && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends ca-certificates curl unzip \
  && curl -fsSL -o /tmp/bm25.zip "https://github.com/timescale/pg_textsearch/releases/download/v${PG_TEXTSEARCH_VERSION}/pg-textsearch-v${PG_TEXTSEARCH_VERSION}-pg17-${TARGETARCH}.zip" \
  && unzip -q /tmp/bm25.zip -d /tmp/bm25 \
  && find /tmp/bm25 -name '*.deb' -exec dpkg -i {} + \
  && apt-get purge -y curl unzip && apt-get autoremove -y \
  && rm -rf /tmp/bm25 /tmp/bm25.zip /var/lib/apt/lists/*
COPY init/ /docker-entrypoint-initdb.d/
COPY migrate.sh /usr/local/bin/migrate
COPY migrations/ /db/migrations/
RUN chmod +x /usr/local/bin/migrate /docker-entrypoint-initdb.d/*.sh
CMD ["postgres", "-c", "shared_preload_libraries=vector,pg_textsearch", "-c", "shared_buffers=256MB"]

FROM base AS test
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-17-pgtap libtap-parser-sourcehandler-pgtap-perl \
  && rm -rf /var/lib/apt/lists/*
COPY tests/ /db/tests/
