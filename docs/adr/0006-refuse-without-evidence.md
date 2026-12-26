# 6. An answer without a source is not an answer

Status: accepted, December 2026

## Context

Language models produce plausible text when the sources say nothing. In a system with access rules, a guess can also look like a leak.

## Decision

Four checks lead to a refusal: the best passage stays below the relevance threshold, the model returns the agreed no-answer signal, the reply cites no source, or the reply opens by describing what the sources lack ("The sources do not state..."). The last check reads the opening before the reader sees it, so a refusal never starts as an answer. The refusal says that the information may exist outside the person's access, and it never says which of the two applies.

Citation numbers are assigned when a source is first cited and never change while the text streams.

The threshold is low on purpose. The reranker orders passages well, but questions in everyday words get low absolute scores even when the right passage comes first. The threshold only stops questions that match nothing, and the language model judges the rest. `orgrag-calibrate` chose the value on 40 questions that are not part of the published measurement; the [model selection report](../MODEL_SELECTION.md) shows every value that was tried.

## Consequences

- The interface can treat every number in an answer as a working link.
- Some questions are refused although a weak hint existed. The evaluation measures both kinds of error.
