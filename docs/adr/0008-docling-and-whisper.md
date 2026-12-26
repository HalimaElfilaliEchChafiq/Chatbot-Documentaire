# 8. Docling for documents, Whisper for speech

Status: accepted, December 2026

## Context

Citations need page positions, tables must stay whole, and recordings need word timestamps. Everything has to run on local hardware under a permissive licence.

## Options

Docling, MinerU and PaddleOCR-VL for documents. Whisper large-v3-turbo, Parakeet TDT and Qwen3-ASR for speech. [The model comparison](../../reports/model_selection.md) shows which of them were measured, and names the two that were not.

## Decision

Docling reads PDF, Word, slides and images and returns the box of every paragraph. faster-whisper transcribes audio and video with word timestamps: large-v3-turbo on a GPU, small on a processor.

PaddleOCR-VL read the test pages with fewer mistakes. It is not used, because it takes about ten seconds per page and shares the graphics memory with the language model. An upload should be ready while the person is still at the screen.

## Consequences

- Words in scans are misread more often than with a vision model. The original file is one click away from every citation.
- One citation format covers a page, a slide and a second in a recording.
- The first document after a restart waits for the models to load. The worker releases them when it is idle, so that the language model can use the memory.
