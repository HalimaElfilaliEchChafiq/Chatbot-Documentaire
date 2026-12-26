"""Chooses the evidence threshold on the calibration questions, which are never part of the published measurement.

Rule, fixed in advance: the threshold with the most questions handled correctly. Handled correctly means that every key
fact is stated, or that the assistant declines when it should. When several are equal, the highest one wins, because it
also saves the time of the language model.
"""

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any

import httpx

from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database
from orgrag.eval import dataset, quality
from orgrag.eval.compare import say
from orgrag.eval.provenance import provenance
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever

THRESHOLDS = (0.0, 0.0001, 0.0005, 0.001, 0.005, 0.01, 0.05)


async def calibrate(settings: Settings, repository: Path) -> dict[str, Any]:
    """Answer the calibration questions once per threshold."""
    origin = provenance(repository)
    questions = dataset.load_questions(repository / "evaluation" / "calibration.json")
    database = await Database.connect(
        settings.model_copy(update={"secrets_dir": settings.secrets_dir / "api"}), "api"
    )  # fmt: skip
    rows = []
    async with httpx.AsyncClient() as http:
        try:
            await dataset.require_corpus(database, questions)
            reranker = Reranker(settings)
            reranker.load()
            retriever = Retriever(settings, database, Embedder(settings, http), reranker)
            for threshold in THRESHOLDS:
                chosen = settings.model_copy(update={"min_relevance": threshold})
                replies = await quality.collect_replies(
                    Answerer(chosen, retriever, create_model(chosen, http), dataset.TODAY), questions
                )
                wrong = [reply.id for reply in replies if not quality.handled(reply)]
                answerable = [reply for reply in replies if reply.reference]
                others = [reply for reply in replies if not reply.reference]
                rows.append({
                    "threshold": threshold, "handled": len(replies) - len(wrong), "questions": len(replies),
                    "answered_correctly": sum(quality.handled(reply) for reply in answerable),
                    "answerable": len(answerable),
                    "declined_correctly": sum(quality.handled(reply) for reply in others), "others": len(others),
                    "wrong": wrong,
                })  # fmt: skip
                say(json.dumps(rows[-1]))
        finally:
            await database.close()
    chosen_row = max(rows, key=lambda row: (row["handled"], row["threshold"]))
    return {"origin": origin, "answer_model": settings.llm_model, "chosen": chosen_row["threshold"], "rows": rows}


def main() -> None:
    """Command-line entry point: orgrag-calibrate."""
    parser = argparse.ArgumentParser(prog="orgrag-calibrate", description=__doc__)
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    options = parser.parse_args()
    settings = get_settings().model_copy(update={"db_name": dataset.EVALUATION_DATABASE})
    report = asyncio.run(calibrate(settings, options.repository.resolve()))
    path = options.repository / "reports" / "calibration.json"
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    say(f"chosen threshold: {report['chosen']}")


if __name__ == "__main__":
    main()
