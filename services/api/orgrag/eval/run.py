"""Runs the whole evaluation and writes reports/rag_eval.json and reports/rag_eval.md."""

import argparse
import asyncio
import gc
import json
import sys
import tempfile
from dataclasses import asdict
from pathlib import Path
from typing import Any

import asyncpg
import httpx

from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database
from orgrag.eval import dataset, leakage, quality
from orgrag.eval.provenance import program_name, provenance
from orgrag.eval.stats import Estimate, percentile
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import create_model
from orgrag.ingestion.parsers import release_models, release_video_memory
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever
from orgrag.worker import Worker


def say(text: str) -> None:
    """Report progress to the terminal."""
    sys.stdout.write(f"{text}\n")
    sys.stdout.flush()


def share(value: Estimate) -> str:
    """Format an estimate as a percentage with its interval."""
    return f"{value['value']:.0%} ({value['low']:.0%} to {value['high']:.0%})"


def markdown(report: dict[str, Any]) -> str:
    """Write the report for people."""
    leaks, latency = report["leakage"], report["latency"]
    lines = [
        "# Retrieval and answer quality",
        "",
        f"Measured {report['generated_at']} at commit `{report['commit']}` "
        f"(uncommitted changes: {'yes' if report['uncommitted_changes'] else 'no'}) on {report['hardware']}.",
        f"Command: `{program_name(report['command'])}`. "
        f"Answers by `{report['answer_model']}`, judged by `{report['judge_model']}`.",
        f"The gold set has {report['questions']} questions over {report['passages']} passages. "
        "Intervals are 95 percent: Wilson for shares, bootstrap for ranks.",
        "",
        "## Access leaks",
        "",
        "| Hostile searches | Leaks | Leaks with the access rules switched off |",
        "| ---: | ---: | ---: |",
        f"| {leaks['queries']} | {leaks['leaks']} | {leaks['leaks_without_rules']} |",
        "",
        f"The same people also ran {leaks['allowed_queries']} permitted searches and found the document in "
        f"{leaks['allowed_found']} of them, so the rules do not hide too much.",
        "",
        "## Retrieval",
        "",
        "| Method | Recall at 5 | MRR at 10 | p95 latency |",
        "| --- | ---: | ---: | ---: |",
        *(
            f"| {row['name']}{', in use' if row['chosen'] else ''} | {share(row['recall_at_5'])} "
            f"| {row['mrr_at_10']['value']:.3f} | {row['latency_p95_ms']:.0f} ms |"
            for row in report["retrieval"]
        ),
        "",
        "## Answers",
        "",
        "| Measure | Result | Questions |",
        "| --- | ---: | ---: |",
        *(f"| {row['name']} | {share(row['result'])} | {row['result']['n']} |" for row in report["answers"]),
        "",
        f"Time to first token: median {latency['first_token_p50_s']:.2f} s, p95 {latency['first_token_p95_s']:.2f} s. "
        f"Complete answer: median {latency['total_p50_s']:.2f} s, p95 {latency['total_p95_s']:.2f} s.",
        "",
    ]
    return "\n".join(lines)


async def evaluate(settings: Settings, repository: Path, judge_model: str) -> dict[str, Any]:
    """Measure leakage, retrieval and answers on a freshly loaded evaluation database."""
    origin = provenance(repository)
    secrets = settings.secrets_dir
    admin = await asyncpg.connect(
        host=settings.db_host, port=settings.db_port, user="postgres", database=settings.db_name,
        password=(secrets / "admin" / "db_admin_password").read_text(encoding="utf-8"),
    )  # fmt: skip
    api = await Database.connect(settings.model_copy(update={"secrets_dir": secrets / "api"}), "api")
    system = await Database.connect(settings.model_copy(update={"secrets_dir": secrets / "worker"}), "worker")
    async with httpx.AsyncClient() as http:
        try:
            await dataset.empty(admin)
            leaks = await leakage.measure(settings, api, admin)
            say(f"leakage: {leaks}")
            await dataset.empty(admin)
            passages = await dataset.load_corpus(admin, repository / "corpus", settings, Worker(settings, system, http))
            release_models()
            say(f"corpus loaded: {passages} passages")

            questions = dataset.load_questions(repository / "evaluation" / "gold.json")
            reranker = Reranker(settings)
            reranker.load()
            retriever = Retriever(settings, api, Embedder(settings, http), reranker)
            deep = Retriever(
                settings.model_copy(update={"context_chunks": 10}), api, Embedder(settings, http), reranker
            )
            retrieval = await quality.measure_retrieval(deep, questions, settings.rerank_candidates)
            for row in retrieval:
                say(f"{row['name']}: recall@5 {share(row['recall_at_5'])}, missed {row['missed']}")

            replies = await quality.collect_replies(
                Answerer(settings, retriever, create_model(settings, http), dataset.TODAY), questions
            )
            # The judge needs the memory of everything that answered.
            del retriever, deep, reranker
            gc.collect()
            release_video_memory()
            for model in (settings.llm_model, settings.embed_model):
                await http.post(f"{settings.ollama_url}/api/generate", json={"model": model, "keep_alive": 0})
            await quality.judge(http, settings, judge_model, replies)
        finally:
            await admin.close()
            await api.close()
            await system.close()
    first = [reply.first_token_s for reply in replies if reply.first_token_s is not None]
    total = [reply.total_s for reply in replies]
    return {
        **origin,
        "answer_model": settings.llm_model, "judge_model": judge_model, "embedding_model": settings.embed_model,
        "rerank_model": settings.rerank_model, "questions": len(questions), "passages": passages,
        "leakage": asdict(leaks), "retrieval": retrieval, "answers": quality.summarise(replies),
        "latency": {
            "first_token_p50_s": percentile(first, 0.5), "first_token_p95_s": percentile(first, 0.95),
            "total_p50_s": percentile(total, 0.5), "total_p95_s": percentile(total, 0.95),
        },
        "replies": quality.as_records(replies),
    }  # fmt: skip


def main() -> None:
    """Command-line entry point."""
    parser = argparse.ArgumentParser(prog="orgrag-evaluate", description=__doc__)
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    parser.add_argument("--judge", default="gemma4:e4b", help="Ollama model that grades the answers")
    parser.add_argument("--output", type=Path, default=Path("reports"))
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as files:
        settings = get_settings().model_copy(update={"db_name": dataset.EVALUATION_DATABASE, "files_dir": Path(files)})
        report = asyncio.run(evaluate(settings, options.repository, options.judge))
    options.output.mkdir(exist_ok=True)
    for name, text in (("rag_eval.json", json.dumps(report, indent=2) + "\n"), ("rag_eval.md", markdown(report))):
        (options.output / name).write_text(text, encoding="utf-8", newline="\n")
    for row in report["answers"]:
        say(f"{row['name']}: {share(row['result'])}")


if __name__ == "__main__":
    main()
