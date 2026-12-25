# 2. One PostgreSQL for data, vectors, keywords and jobs

Status: accepted, December 2026

## Context

The system needs relational data, vector search, keyword search with real relevance ranking, and a job queue. It must start on a laptop with one command.

## Options

- **Separate services** (a vector database, a search engine, Redis): each is strong alone, but access rules would have to be copied into each of them.
- **PostgreSQL with extensions**: pgvector for vectors, `pg_textsearch` for BM25, `SKIP LOCKED` for the queue.

For keywords, `ts_rank_cd` ignores how rare a word is in the collection. ParadeDB `pg_search` offers BM25 under the AGPL and needs its own image. `pg_textsearch` offers BM25 under the PostgreSQL licence and builds into the standard image.

## Decision

Use PostgreSQL 17 with pgvector (`halfvec`, HNSW) and `pg_textsearch`. Jobs are rows claimed with `for update skip locked`.

## Consequences

- One backup, one transaction, one set of access rules.
- A document and its job are created together or not at all.
- The queue polls once a second. That is enough for document processing and would not suit thousands of jobs a second.
