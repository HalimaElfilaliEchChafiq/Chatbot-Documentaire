# 5. Hybrid search, then a reranker

Status: accepted, December 2026

## Context

People ask in their own words and also search for exact codes such as `NCR-2291`. Embeddings handle the first case and keywords the second.

## Options

- **Keywords only**, **embeddings only**, **both fused**, and **both fused with a cross-encoder reranker**.

## Decision

SQL takes the best candidates of both searches, fuses them with reciprocal rank fusion (k = 60) and returns 30. A cross-encoder scores each candidate against the question. The best six reach the language model. The best score also decides whether there is any evidence to answer from.

The [evaluation report](../../reports/rag_eval.md) compares all four methods on the same questions.

## Consequences

- The reranker needs graphics memory and adds latency. On a laptop without a GPU it scores fewer candidates.
- Chunks carry the id of the model that embedded them, and a query only matches chunks of the same model. Changing the model cannot silently mix two vector spaces.
