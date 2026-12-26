"""Applies the selection rules to the measured rows. A sentence that the figures do not support stops the report."""

from collections.abc import Callable, Sequence
from typing import Any

type Row = dict[str, Any]
type Claim = tuple[bool, str]

# Parameters in millions, from the model cards.
EMBEDDING_SIZES = {"embeddinggemma:300m": 300, "bge-m3": 568, "qwen3-embedding:0.6b": 600}
RERANK_LIMIT_MS = 150
FIRST_WORD_LIMIT_S = 1.5
ANSWER_LIMIT_S = 6
SPEECH_LIMIT = 20
SERVING_GAIN = 1.2


def overlap(one: Row, other: Row) -> bool:
    """Tell whether two confidence intervals have values in common."""
    return bool(one["low"] <= other["high"] and other["low"] <= one["high"])


def embeddings(rows: Sequence[Row]) -> str:
    """Name the smallest model among those whose recall cannot be told apart from the best."""
    best = max(rows, key=lambda row: row["recall_at_5"]["value"])
    equal: list[str] = [row["name"] for row in rows if overlap(row["recall_at_5"], best["recall_at_5"])]
    return min(equal, key=EMBEDDING_SIZES.__getitem__)


def rerankers(rows: Sequence[Row]) -> str | None:
    """Name the best model within the time limit."""
    fast = [row for row in rows if row["memory_mib"] and row["p95_ms"] <= RERANK_LIMIT_MS]
    return max(fast, key=lambda row: row["ndcg_at_10"]["value"])["name"] if fast else None


def language(rows: Sequence[Row]) -> str | None:
    """Name the most correct model within the time limits. Between equal models, the first word decides."""
    fast = [
        row for row in rows if row["first_token_p95_s"] <= FIRST_WORD_LIMIT_S and row["total_p95_s"] <= ANSWER_LIMIT_S
    ]
    return max(fast, key=lambda row: (row["handled"]["value"], -row["first_token_p95_s"]))["name"] if fast else None


def speech(rows: Sequence[Row]) -> str | None:
    """Name the most accurate model that is fast enough."""
    fast = [row for row in rows if row["times_real_time"] >= SPEECH_LIMIT]
    return min(fast, key=lambda row: row["word_error_rate"])["name"] if fast else None


def documents(rows: Sequence[Row]) -> str | None:
    """Name the reader with the fewest wrong words among those that keep every table row."""
    whole = [row for row in rows if row["table_rows_kept"] == row["table_rows"]]
    errors = lambda row: row["word_error_rate_pdf"] + row["word_error_rate_scan"]  # noqa: E731
    return min(whole, key=errors)["name"] if whole else None


def serving(rows: Sequence[Row]) -> str:
    """Name Ollama, unless the other server is faster by the margin."""
    speed = {row["name"]: row["reply_tokens_per_s"] for row in rows}
    return "llama.cpp server" if speed["llama.cpp server"] >= SERVING_GAIN * speed["Ollama"] else "Ollama"


def embeddings_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the embedding model."""
    by = {row["name"]: row for row in rows}
    used, bge = by["qwen3-embedding:0.6b"], by["bge-m3"]
    return [
        (True, "**In use: Qwen3-Embedding 0.6B.**"),
        (all(overlap(one["recall_at_5"], other["recall_at_5"]) for one in rows for other in rows),
         "The intervals overlap,"),
        (embeddings(rows) == "embeddinggemma:300m", "so the rule points to the smallest model, EmbeddingGemma."),
        (True, "It is not used because its licence adds a use policy, while Qwen3-Embedding is under Apache 2.0."),
        (bge["mrr_at_10"]["value"] > used["mrr_at_10"]["value"],
         "BGE-M3 is equally free and ranks the first hit higher before reranking. Whether that improves the answers "
         "was not measured, so it is a reasonable alternative."),
    ]  # fmt: skip


def rerankers_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the reranker."""
    models = [row for row in rows if row["memory_mib"]]
    used, *others = sorted(models, key=lambda row: row["p95_ms"])
    return [
        (used["name"] == "BAAI/bge-reranker-v2-m3", "**In use: bge-reranker-v2-m3.**"),
        (rerankers(rows) is None,
         f"No candidate meets the limit of {RERANK_LIMIT_MS} ms on this computer, so the rule names no winner. The "
         "fastest one is used, and with 30 candidates instead of 50."),
        (all(row["p95_ms"] >= 3 * used["p95_ms"] and overlap(row["ndcg_at_10"], used["ndcg_at_10"]) for row in others),
         "The other two take more than three times as long, and their intervals overlap with it."),
    ]  # fmt: skip


def language_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the language model."""
    by = {row["name"]: row for row in rows}
    large, gemma, used = by["qwen3.5:9b"], by["gemma4:e4b"], by["qwen3.5:4b"]
    return [
        (language(rows) == "qwen3.5:4b", "**In use with a graphics card: Qwen3.5 4B.**"),
        (large["handled"]["value"] > used["handled"]["value"] and large["first_token_p95_s"] > FIRST_WORD_LIMIT_S,
         "Qwen3.5 9B handles the most questions, but its first word comes too late, because it does not fit in "
         "graphics memory next to the other models."),
        (gemma["handled"]["value"] <= used["handled"]["value"] and overlap(gemma["handled"], used["handled"])
         and gemma["first_token_p95_s"] > used["first_token_p95_s"]
         and gemma["peak_memory_mib"] > used["peak_memory_mib"],
         "Gemma 4 E4B does not handle more questions than Qwen3.5 4B, which starts sooner and uses less memory."),
    ]  # fmt: skip


def speech_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the speech models."""
    processor = [row for row in rows if not row["memory_mib"]]
    fastest = max(processor, key=lambda row: row["times_real_time"])
    return [
        (speech(rows) == "Whisper large-v3-turbo, GPU" and fastest["name"] == "Whisper small, CPU",
         "**In use: Whisper large-v3-turbo on a graphics card, Whisper small on a processor.**"),
        (speech(processor) is None,
         f"On the processor, no model reaches {SPEECH_LIMIT} times real time, and the fastest one is used."),
        (True, "Qwen3-ASR was not measured, so nothing here says how it compares."),
    ]  # fmt: skip


def documents_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the document reader."""
    best = next(row for row in rows if row["name"].startswith("PaddleOCR-VL"))
    return [
        (True, "**In use: Docling.**"),
        (documents(rows) == best["name"], "PaddleOCR-VL makes the fewest mistakes, so the rule points to it."),
        (True,
         f"It is not used because it needs about {1 / best['pages_per_s']:.0f} seconds per page and "
         f"{best['memory_mib'] / 1024:.0f} GB of graphics memory that the language model needs. Scans are therefore "
         "read less accurately than they could be. MinerU was not measured."),
    ]  # fmt: skip


def serving_claims(rows: Sequence[Row]) -> list[Claim]:
    """Explain the server."""
    by = {row["name"]: row for row in rows}
    ollama, llama = by["Ollama"], by["llama.cpp server"]
    faster = llama["reply_tokens_per_s"] / ollama["reply_tokens_per_s"] - 1
    return [
        (serving(rows) == "Ollama", "**In use: Ollama.**"),
        (faster > 0, f"The llama.cpp server writes {faster:.0%} faster, which is less than the margin of the rule."),
        (llama["memory_mib"] < ollama["memory_mib"],
         "It also uses less graphics memory, so it is the better choice for a smaller card. "
         "`ORGRAG_LLM_PROVIDER=openai` connects to it."),
    ]  # fmt: skip


CLAIMS: dict[str, Callable[[Sequence[Row]], list[Claim]]] = {
    "embeddings": embeddings_claims, "rerankers": rerankers_claims, "language": language_claims,
    "speech": speech_claims, "documents": documents_claims, "serving": serving_claims,
}  # fmt: skip


def decision(section: str, rows: Sequence[Row]) -> str:
    """Write the decision of a section, or stop when the figures say something else."""
    claims = CLAIMS[section](rows)
    if wrong := [sentence for holds, sentence in claims if not holds]:
        raise ValueError(f"The figures for {section} do not support: {' '.join(wrong)}")
    return " ".join(sentence for _, sentence in claims)
