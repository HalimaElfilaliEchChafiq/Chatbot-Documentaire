"""Times every model stage on the processor and on the graphics card and writes reports/performance.json."""

import argparse
import json
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import httpx

from orgrag.core.config import Settings, get_settings
from orgrag.eval.compare import free_graphics_memory, graphics_memory, say
from orgrag.eval.dataset import SUFFIX
from orgrag.eval.provenance import provenance
from orgrag.eval.stats import percentile
from orgrag.ingestion.parsers import parse_document, parse_speech, release_models
from orgrag.retrieval.rerank import Reranker

DEVICES = ("cpu", "cuda")
PASSAGES = 64
MIN_WORDS = 12
RERANKED = 30
ROUNDS = 5
PROMPT_WORDS = 1200
REPLY_TOKENS = 120


def timed(work: Callable[[], Any]) -> float:
    """Return how many seconds a call takes."""
    started = time.perf_counter()
    work()
    return time.perf_counter() - started


def parsing(files: Sequence[Path], device: str) -> dict[str, Any]:
    """Parse every PDF of the corpus."""
    parse_document(files[0], device)
    pages = 0
    started = time.perf_counter()
    for path in files:
        pages += parse_document(path, device).page_count or 0
    return {"rate": round(pages / (time.perf_counter() - started), 2), "unit": "pages per second", "amount": pages}


def transcription(files: Sequence[Path], device: str) -> dict[str, Any]:
    """Transcribe every recording with the model used on this device."""
    parse_speech(files[0], device, "", lambda _: None)
    seconds = 0.0
    started = time.perf_counter()
    for path in files:
        seconds += parse_speech(path, device, "", lambda _: None).duration_s or 0
    rate = seconds / (time.perf_counter() - started)
    return {"rate": round(rate, 1), "unit": "times real time", "amount": round(seconds)}


def reranking(settings: Settings, passages: Sequence[str], device: str) -> dict[str, Any]:
    """Score one question against the number of candidates used in production."""
    reranker = Reranker(settings.model_copy(update={"device": device}))
    chosen = list(passages[:RERANKED])
    reranker.score_sync("warm up", chosen)
    seconds = [timed(lambda: reranker.score_sync("How often is the gripper checked?", chosen)) for _ in range(ROUNDS)]
    return {"rate": round(len(chosen) / percentile(seconds, 0.5), 1), "unit": "passages per second",
            "amount": len(chosen)}  # fmt: skip


def ollama(settings: Settings, path: str, body: dict[str, Any]) -> dict[str, Any]:
    """Call Ollama and return its reply with the timings it measured."""
    response = httpx.post(f"{settings.ollama_url}{path}", json=body, timeout=600)
    response.raise_for_status()
    reply: dict[str, Any] = response.json()
    return reply


def embedding(settings: Settings, passages: Sequence[str], device: str) -> dict[str, Any]:
    """Embed passages in the batch size used during ingestion."""
    options = {} if device == "cuda" else {"num_gpu": 0}
    ollama(settings, "/api/generate", {"model": settings.embed_model, "keep_alive": 0})
    body = {"model": settings.embed_model, "input": list(passages[:32]), "options": options}
    ollama(settings, "/api/embed", body)
    seconds = [timed(lambda: ollama(settings, "/api/embed", body)) for _ in range(ROUNDS)]
    ollama(settings, "/api/generate", {"model": settings.embed_model, "keep_alive": 0})
    return {"rate": round(32 / percentile(seconds, 0.5), 1), "unit": "passages per second", "amount": 32}


def generation(settings: Settings, passages: Sequence[str], device: str) -> dict[str, Any]:
    """Read a prompt of realistic length and write a reply, using the counters Ollama reports."""
    words = " ".join(passages).split()[:PROMPT_WORDS]
    options = {"temperature": 0, "num_ctx": settings.llm_context, "num_predict": REPLY_TOKENS}
    if device == "cpu":
        options["num_gpu"] = 0
    ollama(settings, "/api/generate", {"model": settings.llm_model, "keep_alive": 0})
    ollama(settings, "/api/generate", {"model": settings.llm_model, "options": options})
    prompt = f"{' '.join(words)}\n\nSummarise the text above in detail."
    reply = ollama(settings, "/api/chat", {
        "model": settings.llm_model, "messages": [{"role": "user", "content": prompt}], "think": False,
        "stream": False, "options": options,
    })  # fmt: skip
    memory = graphics_memory()
    ollama(settings, "/api/generate", {"model": settings.llm_model, "keep_alive": 0})
    return {
        "rate": round(reply["eval_count"] / reply["eval_duration"] * 1e9, 1), "unit": "tokens per second",
        "amount": reply["eval_count"], "graphics_memory_mib": memory,
        "prompt_rate": round(reply["prompt_eval_count"] / reply["prompt_eval_duration"] * 1e9, 1),
    }  # fmt: skip


def main() -> None:
    """Command-line entry point: orgrag-speed."""
    parser = argparse.ArgumentParser(prog="orgrag-speed")
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    repository = parser.parse_args().repository
    origin = provenance(repository)
    settings = get_settings()
    free_graphics_memory(settings)
    corpus = repository / "corpus"
    manifest = json.loads((corpus / "manifest.json").read_text(encoding="utf-8"))

    def files(*kinds: str) -> list[Path]:
        return [
            corpus / "files" / f"{entry['slug']}.{SUFFIX.get(entry['format'], entry['format'])}"
            for entry in manifest
            if entry["format"] in kinds
        ]

    texts = [path.read_text(encoding="utf-8") for path in sorted((corpus / "source").glob("*.md"))]
    passages = [part for text in texts for part in text.split("\n\n") if len(part.split()) > MIN_WORDS][:PASSAGES]
    stages: dict[str, Callable[[str], dict[str, Any]]] = {
        f"Reading PDFs ({len(files('pdf'))} files)": lambda device: parsing(files("pdf"), device),
        "Transcribing speech": lambda device: transcription(files("audio", "video"), device),
        f"Embedding ({settings.embed_model})": lambda device: embedding(settings, passages, device),
        f"Reranking ({settings.rerank_model})": lambda device: reranking(settings, passages, device),
        f"Writing answers ({settings.llm_model})": lambda device: generation(settings, passages, device),
    }
    rows = []
    for name, measure in stages.items():
        row: dict[str, Any] = {"stage": name}
        for device in DEVICES:
            row[device] = measure(device)
            release_models()
        row["speedup"] = round(row["cuda"]["rate"] / row["cpu"]["rate"], 1)
        say(json.dumps(row))
        rows.append(row)
    path = repository / "reports" / "performance.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({"origin": origin, "stages": rows}, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
