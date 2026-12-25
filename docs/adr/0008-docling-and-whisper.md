# 8. Docling for documents, Whisper for speech

Status: accepted, December 2026

## Context

Citations need page positions, tables must stay whole, and recordings need word timestamps. Everything has to run on local hardware under a permissive licence.

## Options

Docling, MinerU and PaddleOCR-VL for documents. Whisper large-v3-turbo, Parakeet TDT and Qwen3-ASR for speech. [The model comparison](../../reports/model_selection.md) records what was measured and what was excluded, with the reason.

## Decision

Docling reads PDF, Word, slides and images and returns the box of every paragraph. faster-whisper transcribes audio and video with word timestamps: large-v3-turbo on a GPU, small on a processor.

## Consequences

- One citation format covers a page, a slide and a second in a recording.
- The first document after a restart waits for the models to load. The worker releases them when it is idle, so that the language model can use the memory.
