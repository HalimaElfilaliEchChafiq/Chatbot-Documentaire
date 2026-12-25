# 6. An answer without a source is not an answer

Status: accepted, December 2026

## Context

Language models produce plausible text when the sources say nothing. In a system with access rules, a guess can also look like a leak.

## Decision

Three checks lead to a refusal: no passage passes the relevance threshold, the model returns the agreed no-answer signal, or the reply cites no source. The refusal says that the information may exist outside the person's access, and it never says which of the two applies.

Citation numbers are assigned when a source is first cited and never change while the text streams.

## Consequences

- The interface can treat every number in an answer as a working link.
- Some questions are refused although a weak hint existed. The evaluation measures both kinds of error.
