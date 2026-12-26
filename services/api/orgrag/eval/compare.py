"""Compares candidate models for each role on the project's own questions and recordings.

The selection rules are fixed before anything is measured:

- Embeddings: the best recall at 5. When the intervals overlap, the smallest model wins.
- Reranker: the best nDCG at 10 among those that score 50 candidates within 150 ms at p95.
- Language model: the most questions handled correctly (facts stated, or refused when it should), among those whose
  first word arrives within 1.5 s and whose answer is complete within 6 s at p95.
- Documents: the fewest wrong words on PDFs and scans together, if every table row stays in one piece.
- Speech: the lowest word error rate at 20 times real time or faster.
"""

import argparse
import asyncio
import gc
import json
import math
import re
import subprocess
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import asyncpg
import httpx

from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database
from orgrag.eval import dataset, quality
from orgrag.eval.dataset import Question, identity, supports
from orgrag.eval.provenance import provenance
from orgrag.eval.reading import reading
from orgrag.eval.stats import estimate, percentile
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Passage, Retriever

EMBEDDINGS = ("qwen3-embedding:0.6b", "bge-m3", "embeddinggemma:300m")
RERANKERS = {
    "BAAI/bge-reranker-v2-m3": "953dc6f6f85a1b2dbfca4c34a2796e7dde08d41e",
    "Qwen/Qwen3-Reranker-0.6B": "e61197ed45024b0ed8a2d74b80b4d909f1255473",
    "mixedbread-ai/mxbai-rerank-large-v2": "ca7e1ee484c37c0ddd8d178a9a5c33cec575c5e6",
}
LANGUAGE_MODELS = ("qwen3.5:9b", "gemma4:e4b", "qwen3.5:4b")
CANDIDATES = 50
UNLOAD_SECONDS = 60
DEPTH = 10


def say(text: str) -> None:
    """Report progress to the terminal."""
    sys.stdout.write(f"{text}\n")
    sys.stdout.flush()


def graphics_memory() -> int:
    """Return the used graphics memory in MiB, or zero without an NVIDIA card."""
    try:
        query = ["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"]
        return int(subprocess.run(query, check=True, capture_output=True, text=True).stdout)  # noqa: S603
    except (FileNotFoundError, subprocess.CalledProcessError):
        return 0


def free_graphics_memory(settings: Settings) -> None:
    """Unload every model that Ollama still holds, so that each measurement starts from the same state."""
    loaded = httpx.get(f"{settings.ollama_url}/api/ps", timeout=60).raise_for_status().json()["models"]
    for model in loaded:
        body = {"model": model["name"], "keep_alive": 0}
        httpx.post(f"{settings.ollama_url}/api/generate", json=body, timeout=60).raise_for_status()
    deadline = time.monotonic() + UNLOAD_SECONDS
    while loaded and time.monotonic() < deadline:
        time.sleep(0.5)
        loaded = httpx.get(f"{settings.ollama_url}/api/ps", timeout=60).raise_for_status().json()["models"]
    if loaded:
        raise RuntimeError("Ollama did not unload its models.")


def gain(passages: Sequence[Passage], question: Question) -> float:
    """Return nDCG at 10 with one point for each passage that adds missing evidence."""
    missing = list(question.evidence)
    total = 0.0
    for position, passage in enumerate(passages[:DEPTH], start=1):
        if found := [item for item in missing if supports(passage, item)]:
            total += 1 / math.log2(position + 1)
            missing = [item for item in missing if item not in found]
    ideal = sum(1 / math.log2(position + 1) for position in range(1, len(question.evidence) + 1))
    return min(total / ideal, 1.0)


def scores(rankings: Sequence[Sequence[Passage]], questions: Sequence[Question]) -> dict[str, Any]:
    """Return the retrieval figures shared by the embedding and reranker tables."""
    pairs = list(zip(rankings, questions, strict=True))
    return {
        "recall_at_5": estimate([quality.recall(found, question) for found, question in pairs]),
        "mrr_at_10": estimate([quality.reciprocal_rank(found, question) for found, question in pairs]),
        "ndcg_at_10": estimate([gain(found, question) for found, question in pairs]),
    }


class Comparison:
    """Holds the evaluation database and runs one comparison at a time."""

    def __init__(self, settings: Settings, database: Database, admin: Any, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._database = database
        self._admin = admin
        self._http = http

    async def _unload(self, model: str) -> None:
        await self._http.post(f"{self._settings.ollama_url}/api/generate", json={"model": model, "keep_alive": 0})

    async def _permitted(self, question: Question) -> list[Passage]:
        fields = (
            "c.id as chunk_id, c.document_id, d.title, d.scope::text, d.media_type, d.owner_id, c.content, c.section, "
            "c.page_start, c.page_end, c.t_start, c.t_end, c.cues, c.boxes, 0.0::float8 as relevance"
        )
        async with self._database.session(identity(question.asker)) as connection:
            rows = await connection.fetch(
                f"select {fields} from app.chunks c join app.accessible_documents d on d.id = c.document_id"  # noqa: S608
            )
        return [Passage(**dict(row)) for row in rows]

    async def embeddings(self, questions: Sequence[Question]) -> list[dict[str, Any]]:
        """Rank the permitted passages by exact cosine similarity for each model."""
        texts = {
            row["id"]: row["search_text"] for row in await self._admin.fetch("select id, search_text from app.chunks")
        }
        permitted = [await self._permitted(question) for question in questions]
        rows = []
        for name in EMBEDDINGS:
            before = graphics_memory()
            embedder = Embedder(self._settings.model_copy(update={"embed_model": name}), self._http)
            await embedder.query("warm up")
            started = time.perf_counter()
            vectors = dict(zip(texts, await embedder.passages(list(texts.values())), strict=True))
            rate = len(texts) / (time.perf_counter() - started)
            memory = graphics_memory() - before
            rankings, seconds = [], []
            for question, passages in zip(questions, permitted, strict=True):
                started = time.perf_counter()
                query = await embedder.query(question.question)
                seconds.append(time.perf_counter() - started)
                similarity = {p.chunk_id: math.sumprod(query, vectors[p.chunk_id]) for p in passages}
                order = sorted(passages, key=lambda p: similarity[p.chunk_id], reverse=True)
                rankings.append(order[:DEPTH])
            rows.append({
                "name": name, "dimensions": len(query), "passages_per_s": round(rate, 1),
                "query_p50_ms": round(percentile(seconds, 0.5) * 1000, 1),
                "query_p95_ms": round(percentile(seconds, 0.95) * 1000, 1), "memory_mib": memory,
                **scores(rankings, questions),
            })  # fmt: skip
            say(json.dumps(rows[-1]))
            await self._unload(name)
        return rows

    async def rerankers(self, questions: Sequence[Question]) -> list[dict[str, Any]]:
        """Reorder the same fused candidates with each reranker."""
        import torch

        retriever = Retriever(
            self._settings, self._database, Embedder(self._settings, self._http), Reranker(self._settings)
        )
        candidates = [await retriever.candidates(identity(q.asker), q.question, CANDIDATES) for q in questions]
        await self._unload(self._settings.embed_model)
        rows = [{"name": "No reranker (fused order)", "p50_ms": 0.0, "p95_ms": 0.0, "memory_mib": 0,
                 **scores([found[:DEPTH] for found in candidates], questions)}]  # fmt: skip
        for name, revision in RERANKERS.items():
            before = graphics_memory()
            reranker = Reranker(self._settings.model_copy(update={"rerank_model": name, "rerank_revision": revision}))
            reranker.load()
            reranker.score_sync("warm up", [passage.text_for_ranking for passage in candidates[0]])
            rankings, seconds = [], []
            for question, found in zip(questions, candidates, strict=True):
                started = time.perf_counter()
                values = reranker.score_sync(question.question, [passage.text_for_ranking for passage in found])
                seconds.append(time.perf_counter() - started)
                order = sorted(zip(values, found, strict=True), key=lambda pair: -pair[0])
                rankings.append([passage for _, passage in order][:DEPTH])
            rows.append({
                "name": name, "p50_ms": round(percentile(seconds, 0.5) * 1000, 1),
                "p95_ms": round(percentile(seconds, 0.95) * 1000, 1), "memory_mib": graphics_memory() - before,
                **scores(rankings, questions),
            })  # fmt: skip
            say(json.dumps(rows[-1]))
            del reranker
            gc.collect()
            torch.cuda.empty_cache()
        return rows

    async def language_models(self, questions: Sequence[Question]) -> list[dict[str, Any]]:
        """Answer every question with each model from identical passages."""
        rows = []
        for name in LANGUAGE_MODELS:
            settings = self._settings.model_copy(update={"llm_model": name})
            before = graphics_memory()
            retriever = Retriever(settings, self._database, Embedder(settings, self._http), Reranker(settings))
            replies = await quality.collect_replies(
                Answerer(settings, retriever, create_model(settings, self._http), dataset.TODAY), questions
            )
            memory = graphics_memory()
            handled = [quality.handled(reply) for reply in replies]
            answerable = [bool(reply.facts_stated) for reply in replies if reply.facts_stated is not None]
            refusals = [reply.outcome == "refused" for reply in replies if reply.facts_stated is None]
            first = [reply.first_token_s for reply in replies if reply.first_token_s is not None]
            total = [reply.total_s for reply in replies]
            rows.append({
                "name": name, "handled": estimate([float(value) for value in handled]),
                "facts": estimate([float(value) for value in answerable]),
                "refusals": estimate([float(value) for value in refusals]),
                "first_token_p50_s": percentile(first, 0.5), "first_token_p95_s": percentile(first, 0.95),
                "total_p50_s": percentile(total, 0.5), "total_p95_s": percentile(total, 0.95),
                "memory_mib": memory - before, "peak_memory_mib": memory, "replies": quality.as_records(replies),
            })  # fmt: skip
            say(json.dumps({key: value for key, value in rows[-1].items() if key != "replies"}))
            del retriever
            gc.collect()
            await self._unload(name)
        return rows


def spoken_reference(path: Path) -> str:
    """Return what is said in a recording: the source without headings and speaker names."""
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    return " ".join(re.sub(r"^[A-Z][a-z]+: ", "", line) for line in lines)


def speech(corpus: Path) -> list[dict[str, Any]]:
    """Transcribe the demo recordings with each speech model and measure the word error rate."""
    import jiwer
    import onnx_asr
    from faster_whisper import BatchedInferencePipeline, WhisperModel, decode_audio
    from transformers.models.whisper.english_normalizer import EnglishTextNormalizer

    from orgrag.ingestion.parsers import CPU_WHISPER, GPU_COMPUTE, GPU_WHISPER, WHISPER_BATCH, load_cuda_12

    load_cuda_12()
    normal: Callable[[str], str] = EnglishTextNormalizer({})
    entries = json.loads((corpus / "manifest.json").read_text(encoding="utf-8"))
    clips = [
        (decode_audio(str(corpus / "files" / f"{entry['slug']}.{dataset.SUFFIX[entry['format']]}")),
         normal(spoken_reference(corpus / "source" / f"{entry['slug']}.md")))
        for entry in entries if entry["format"] in {"audio", "video"}
    ]  # fmt: skip
    duration = sum(len(audio) for audio, _ in clips) / 16_000

    def whisper(source: tuple[str, str], device: str, compute: str) -> Any:
        model = BatchedInferencePipeline(
            WhisperModel(source[0], device=device, compute_type=compute, revision=source[1])
        )

        def transcribe(audio: Any) -> str:
            return " ".join(
                segment.text for segment in model.transcribe(audio, language="en", batch_size=WHISPER_BATCH)[0]
            )

        return transcribe

    def parakeet() -> Any:
        model = onnx_asr.load_model("nemo-parakeet-tdt-0.6b-v3").with_vad(onnx_asr.load_vad("silero"))
        return lambda audio: " ".join(segment.text for segment in model.recognize(audio, sample_rate=16_000))

    recognisers: tuple[tuple[str, Callable[[], Callable[[Any], str]]], ...] = (
        ("Whisper large-v3-turbo, GPU", lambda: whisper(GPU_WHISPER, "cuda", GPU_COMPUTE)),
        ("Whisper large-v3-turbo, CPU", lambda: whisper(GPU_WHISPER, "cpu", "int8")),
        ("Whisper small, CPU", lambda: whisper(CPU_WHISPER, "cpu", "int8")),
        ("Parakeet TDT 0.6B v3, CPU", parakeet),
    )
    rows = []
    for name, load in recognisers:
        before = graphics_memory()
        transcribe = load()
        transcribe(clips[0][0][: 16_000 * 5])
        started = time.perf_counter()
        texts = [normal(transcribe(audio)) for audio, _ in clips]
        seconds = time.perf_counter() - started
        rows.append({
            "name": name, "audio_s": round(duration, 1), "seconds": round(seconds, 2),
            "times_real_time": round(duration / seconds, 1), "memory_mib": max(graphics_memory() - before, 0),
            "word_error_rate": round(jiwer.wer([reference for _, reference in clips], texts), 4),
        })  # fmt: skip
        say(json.dumps(rows[-1]))
        del transcribe
        gc.collect()
    return rows


async def compare(settings: Settings, repository: Path, parts: Sequence[str]) -> dict[str, Any]:
    """Run the requested comparisons against the evaluation database, which must already hold the corpus."""
    secrets = settings.secrets_dir
    admin = await asyncpg.connect(
        host=settings.db_host, port=settings.db_port, user="postgres", database=settings.db_name,
        password=(secrets / "admin" / "db_admin_password").read_text(encoding="utf-8"),
    )  # fmt: skip
    database = await Database.connect(settings.model_copy(update={"secrets_dir": secrets / "api"}), "api")
    questions = dataset.load_questions(repository / "evaluation" / "gold.json")
    answerable = [question for question in questions if question.answerable]
    result: dict[str, Any] = {}
    async with httpx.AsyncClient() as http:
        comparison = Comparison(settings, database, admin, http)
        try:
            if {"embeddings", "rerankers", "language"} & set(parts):
                await dataset.require_corpus(database, questions)
            if "embeddings" in parts:
                result["embeddings"] = await comparison.embeddings(answerable)
            if "rerankers" in parts:
                result["rerankers"] = await comparison.rerankers(answerable)
            if "language" in parts:
                result["language"] = await comparison.language_models(questions)
        finally:
            await admin.close()
            await database.close()
    return result


def main() -> None:
    """Command-line entry point. Each part is stored with its own origin, so parts can be repeated alone."""
    parser = argparse.ArgumentParser(prog="orgrag-compare")
    parser.add_argument("parts", nargs="+", choices=["embeddings", "rerankers", "language", "speech", "documents"])
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    options = parser.parse_args()
    origin = provenance(options.repository)
    settings = get_settings().model_copy(update={"db_name": dataset.EVALUATION_DATABASE})
    free_graphics_memory(settings)
    result = asyncio.run(compare(settings, options.repository, options.parts))
    if "speech" in options.parts:
        result["speech"] = speech(options.repository / "corpus")
    if "documents" in options.parts:
        result["documents"] = reading(options.repository / "corpus", say, graphics_memory)
    path = options.repository / "reports" / "model_selection.json"
    report = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    report |= {part: {"origin": origin, "rows": rows} for part, rows in result.items()}
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
