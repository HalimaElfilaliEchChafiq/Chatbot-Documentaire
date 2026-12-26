"""Published pages follow from the reports, and a decision that the figures do not support is refused."""

import json
from copy import deepcopy
from pathlib import Path
from typing import Any

import pytest

from orgrag.core.config import Settings
from orgrag.eval import decide, publish, serving
from orgrag.eval.provenance import program_name
from orgrag.eval.stats import estimate


def score(right: int, count: int = 50) -> dict[str, Any]:
    return dict(estimate([1.0] * right + [0.0] * (count - right)))


def embedding(name: str, recall: int, rank: int) -> dict[str, Any]:
    return {
        "name": name, "recall_at_5": score(recall), "mrr_at_10": score(rank), "ndcg_at_10": score(rank),
        "dimensions": 1024, "query_p95_ms": 20.0, "passages_per_s": 80.0,
    }  # fmt: skip


def reranker(name: str, p95: float, memory: int = 1800) -> dict[str, Any]:
    return {
        "name": name, "recall_at_5": score(48), "mrr_at_10": score(47), "ndcg_at_10": score(47), "p95_ms": p95,
        "memory_mib": memory,
    }  # fmt: skip


def model(name: str, handled: int, first: float, total: float, memory: int) -> dict[str, Any]:
    return {
        "name": name, "handled": score(handled), "facts": score(handled), "refusals": score(handled),
        "first_token_p95_s": first, "total_p95_s": total, "peak_memory_mib": memory,
    }  # fmt: skip


def recording(name: str, speed: float, errors: float, memory: int = 0) -> dict[str, Any]:
    return {"name": name, "times_real_time": speed, "word_error_rate": errors, "memory_mib": memory}


def reader(name: str, scans: float, speed: float) -> dict[str, Any]:
    return {
        "name": name, "word_error_rate_pdf": 0.0, "word_error_rate_scan": scans, "table_rows": 40,
        "table_rows_kept": 40, "pages_per_s": speed, "memory_mib": 2048,
    }  # fmt: skip


def server(name: str, speed: float, memory: int) -> dict[str, Any]:
    return {"name": name, "prompt_tokens_per_s": 3000.0, "reply_tokens_per_s": speed, "memory_mib": memory}


ORIGIN = {
    "generated_at": "2027-01-04T08:00:00+00:00", "commit": "abc1234", "uncommitted_changes": False,
    "command": "compare embeddings", "hardware": "A computer",
}  # fmt: skip
ROWS = {
    "embeddings": [
        embedding("qwen3-embedding:0.6b", 47, 42), embedding("bge-m3", 47, 45), embedding("embeddinggemma:300m", 46, 46)
    ],
    "rerankers": [
        reranker("No reranker (fused order)", 0.0, 0), reranker("BAAI/bge-reranker-v2-m3", 240.0),
        reranker("Qwen/Qwen3-Reranker-0.6B", 900.0),
    ],
    "language": [
        model("qwen3.5:9b", 48, 2.2, 4.3, 7600), model("gemma4:e4b", 46, 0.4, 0.8, 7400),
        model("qwen3.5:4b", 46, 0.5, 1.5, 6500),
    ],
    "speech": [
        recording("Whisper large-v3-turbo, GPU", 60, 0.004, 1800), recording("Whisper large-v3-turbo, CPU", 4, 0.004),
        recording("Whisper small, CPU", 11, 0.01),
    ],
    "documents": [reader("Docling", 0.05, 1.4), reader("PaddleOCR-VL 1.8", 0.0, 0.1)],
    "serving": [server("Ollama", 70.0, 4200), server("llama.cpp server", 71.0, 3300)],
}  # fmt: skip


def replaced(section: str, index: int, **values: object) -> list[dict[str, Any]]:
    rows = deepcopy(ROWS[section])
    rows[index] |= values
    return rows


@pytest.mark.parametrize("section", ROWS)
def test_a_decision_is_written_when_the_figures_support_it(section: str) -> None:
    assert decide.decision(section, ROWS[section]).startswith("**In use")


@pytest.mark.parametrize(
    ("section", "rows"),
    [
        ("embeddings", replaced("embeddings", 1, recall_at_5=score(20))),
        ("embeddings", replaced("embeddings", 1, mrr_at_10=score(10))),
        ("rerankers", replaced("rerankers", 2, p95_ms=140.0)),
        ("rerankers", replaced("rerankers", 2, p95_ms=300.0)),
        ("language", replaced("language", 1, handled=score(50))),
        ("language", replaced("language", 0, first_token_p95_s=1.0)),
        ("language", replaced("language", 1, peak_memory_mib=6400)),
        ("language", replaced("language", 1, total_p95_s=1.6)),
        ("speech", replaced("speech", 0, times_real_time=15)),
        ("speech", replaced("speech", 1, times_real_time=30)),
        ("documents", replaced("documents", 1, table_rows_kept=39)),
        ("serving", replaced("serving", 1, reply_tokens_per_s=84.0)),
        ("serving", replaced("serving", 1, reply_tokens_per_s=75.0)),
    ],
)
def test_a_decision_that_the_figures_contradict_stops_the_report(section: str, rows: list[dict[str, Any]]) -> None:
    with pytest.raises(ValueError, match=f"The figures for {section} do not support"):
        decide.decision(section, rows)


def test_rules_name_the_winner() -> None:
    assert decide.embeddings(replaced("embeddings", 2, recall_at_5=score(20))) == "bge-m3"
    assert decide.rerankers(replaced("rerankers", 2, p95_ms=140.0)) == "Qwen/Qwen3-Reranker-0.6B"
    assert decide.language(replaced("language", 0, first_token_p95_s=1.5)) == "qwen3.5:9b"
    assert decide.serving(replaced("serving", 1, reply_tokens_per_s=84.0)) == "llama.cpp server"
    assert decide.serving(replaced("serving", 1, reply_tokens_per_s=83.9)) == "Ollama"


def calibration(chosen: float) -> dict[str, Any]:
    row = {"threshold": chosen, "answered_correctly": 19, "answerable": 20, "declined_correctly": 20, "others": 20}
    return {"chosen": chosen, "rows": [row], "origin": ORIGIN}


def test_model_page_holds_every_section_and_the_threshold_in_use() -> None:
    report = {key: {"origin": ORIGIN, "rows": rows} for key, rows in ROWS.items()}
    in_use = Settings.model_fields["min_relevance"].default
    text = publish.model_selection(report, calibration(in_use))
    for title, _, _ in publish.SECTIONS.values():
        assert f"## {title}\n" in text
    assert "| 0.0001, in use | 19 of 20 | 20 of 20 |" in text
    assert "`orgrag-compare embeddings`" in text
    with pytest.raises(ValueError, match="settings use another"):
        publish.model_selection(report, calibration(0.5))


def quality() -> dict[str, Any]:
    names = ("Keyword only (BM25)", "Meaning only (embeddings)", "Hybrid with reranker")
    return ORIGIN | {
        "command": "run --judge gemma4:e4b", "answer_model": "small", "judge_model": "gemma4:e4b", "questions": 86,
        "passages": 105,
        "leakage": {"queries": 760, "leaks": 0, "leaks_without_rules": 759,
                    "allowed_queries": 107, "allowed_found": 106},
        "retrieval": [
            {"name": name, "chosen": position == 2, "recall_at_5": score(40 + position), "mrr_at_10": score(30),
             "latency_p95_ms": 200.4} for position, name in enumerate(names)
        ],
        "answers": [{"name": "Faithful", "meaning": "Every statement is supported.", "result": score(41)}],
        "latency": {"first_token_p50_s": 0.47, "first_token_p95_s": 0.59, "total_p50_s": 0.9, "total_p95_s": 1.54},
    }  # fmt: skip


def load() -> dict[str, Any]:
    def times(middle: float) -> dict[str, float]:
        return {"med": middle, "p(95)": middle * 2, "p(99)": middle * 3, "count": 120}

    return {
        "users": 10, "duration": "2m", "first_token_s": times(1.5), "answer_s": times(2.5), "library_ms": times(20),
        "failures": {"rate": 0.0}, "peak_graphics_memory_mib": 6200, "origin": ORIGIN,
    }  # fmt: skip


STAGES = {
    "stages": [
        {"stage": "Speech", "cpu": {"rate": 9.7, "unit": "x"}, "cuda": {"rate": 46.2, "unit": "x"}, "speedup": 4.8}
    ],
    "origin": ORIGIN,
}  # fmt: skip


def test_the_command_writes_every_page_from_the_reports(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / "reports").mkdir()
    (tmp_path / "docs").mkdir()
    models = {key: {"origin": ORIGIN, "rows": rows} for key, rows in ROWS.items()}
    raw = {"rag_eval": quality(), "load_test": load(), "performance": STAGES, "model_selection": models}
    for name, value in raw.items():
        (tmp_path / "reports" / f"{name}.json").write_text(json.dumps(value), encoding="utf-8")
    monkeypatch.setattr("sys.argv", ["orgrag-publish", "--repository", str(tmp_path)])
    publish.main()

    results = (tmp_path / "docs" / "RESULTS.md").read_text(encoding="utf-8")
    assert "| 0 of 760 | 759 of 760 without the access rules |" in results
    assert "Command: `orgrag-evaluate --judge gemma4:e4b`." in results
    assert "| Faithful: every statement is supported | 82% (69% to 90%) | 50 questions |" in results
    assert "| Time to first word | 10 | 1.50 s | 3.00 s |" in results
    assert "| Time to first word | 1 | " in results
    report = (tmp_path / "reports" / "rag_eval.md").read_text(encoding="utf-8")
    assert "| Hybrid with reranker, in use | 84% (71% to 92%) | 0.600 | 200 ms |" in report
    speed = (tmp_path / "reports" / "performance.md").read_text(encoding="utf-8")
    assert "| Library request | 20 ms | 40 ms | 60 ms |" in speed
    assert "120 answers in 2m, 0.0% failed. Peak graphics memory: 6200 MiB." in speed
    assert (tmp_path / "docs" / "MODEL_SELECTION.md").is_file()


def test_commands_carry_the_name_of_the_installed_program() -> None:
    assert program_name("run --judge gemma4:e4b") == "orgrag-evaluate --judge gemma4:e4b"
    assert program_name("compare embeddings") == "orgrag-compare embeddings"
    assert program_name("orgrag-serving llama-server.exe") == "orgrag-serving llama-server.exe"


def test_timing_prompts_have_equal_length_and_different_starts() -> None:
    prompts = serving.excerpts([f"word{number}" for number in range(serving.PROMPT_WORDS + 400)])
    assert len(prompts) == serving.ROUNDS
    assert {len(prompt.split()) for prompt in prompts} == {serving.PROMPT_WORDS + 7}
    assert len({prompt.split()[0] for prompt in prompts}) == serving.ROUNDS
    with pytest.raises(ValueError, match="only 10 words"):
        serving.excerpts(["word"] * 10)
