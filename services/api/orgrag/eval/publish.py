"""Turns the raw reports into the published tables: every number in the documentation comes from here."""

import argparse
import json
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from orgrag.eval.run import share

type Row = dict[str, Any]


def table(headers: Sequence[str], rows: Sequence[Sequence[object]]) -> list[str]:
    """Format a table whose first column is text and whose other columns are numbers."""
    return [
        f"| {' | '.join(headers)} |",
        f"| --- |{' ---: |' * (len(headers) - 1)}",
        *(f"| {' | '.join(str(cell) for cell in row)} |" for row in rows),
        "",
    ]


def origin(value: Row) -> str:
    """Name the commit, the date, the machine and the command of a measurement."""
    changed = ", with uncommitted changes" if value["uncommitted_changes"] else ""
    return (
        f"Measured {value['generated_at']} at commit `{value['commit']}`{changed} on {value['hardware']}. "
        f"Command: `{value['command']}`."
    )


def embeddings(rows: Sequence[Row]) -> list[str]:
    """Compare embedding models."""
    headers = ["Model", "Recall at 5", "MRR at 10", "nDCG at 10", "Dimensions", "Query p95", "Passages per s"]
    return table(headers, [
        [row["name"], share(row["recall_at_5"]), f"{row['mrr_at_10']['value']:.3f}",
         f"{row['ndcg_at_10']['value']:.3f}", row["dimensions"], f"{row['query_p95_ms']:.0f} ms",
         f"{row['passages_per_s']:.0f}"] for row in rows
    ])  # fmt: skip


def rerankers(rows: Sequence[Row]) -> list[str]:
    """Compare rerankers."""
    headers = ["Model", "nDCG at 10", "Recall at 5", "MRR at 10", "p95 for 50 candidates", "Graphics memory"]
    return table(headers, [
        [row["name"], f"{row['ndcg_at_10']['value']:.3f}", share(row["recall_at_5"]),
         f"{row['mrr_at_10']['value']:.3f}", f"{row['p95_ms']:.0f} ms", f"{row['memory_mib']} MiB"] for row in rows
    ])  # fmt: skip


def language(rows: Sequence[Row]) -> list[str]:
    """Compare language models."""
    headers = ["Model", "Handled correctly", "Key facts stated", "Correct refusals", "First word p95", "Answer p95",
               "Graphics memory"]  # fmt: skip
    return table(headers, [
        [row["name"], share(row["handled"]), share(row["facts"]), share(row["refusals"]),
         f"{row['first_token_p95_s']:.2f} s", f"{row['total_p95_s']:.2f} s", f"{row['peak_memory_mib']} MiB"]
        for row in rows
    ])  # fmt: skip


def speech(rows: Sequence[Row]) -> list[str]:
    """Compare speech models."""
    return table(["Model", "Word error rate", "Speed", "Graphics memory"], [
        [row["name"], f"{row['word_error_rate']:.1%}", f"{row['times_real_time']:.0f} times real time",
         f"{row['memory_mib']} MiB"] for row in rows
    ])  # fmt: skip


SECTIONS: dict[str, tuple[str, str, Callable[[Sequence[Row]], list[str]]]] = {
    "embeddings": (
        "Embeddings",
        "Rule: the best recall at 5. When the intervals overlap, the smallest model wins. Exact cosine similarity over "
        "the passages each person may open, without keyword search or reranking.",
        embeddings,
    ),
    "rerankers": (
        "Reranker",
        "Rule: the best nDCG at 10 among those that score 50 candidates within 150 ms at p95. All rows start from the "
        "same fused candidates.",
        rerankers,
    ),
    "language": (
        "Language model",
        "Rule: the most questions handled correctly, among those whose first word arrives within 1.5 s and whose "
        "answer is complete within 6 s at p95. Handled correctly means that every key fact is stated, or that the "
        "assistant declines when it should.",
        language,
    ),
    "speech": (
        "Speech recognition",
        "Rule: the lowest word error rate at 20 times real time or faster. Measured on the recordings of the demo "
        "company, which are synthetic voices, so real meetings will show higher error rates.",
        speech,
    ),
}


def threshold(report: Row) -> list[str]:
    """Write how the evidence threshold was chosen."""
    lines = [
        "## Evidence threshold", "",
        "Rule: the most calibration questions handled correctly. When several are equal, the highest threshold wins. "
        "These questions ask for other facts than the published measurement, so nothing is fitted to its figures.", "",
    ]  # fmt: skip
    lines += table(["Relevance of the best passage", "Answered correctly", "Declined correctly"], [
        [f"{row['threshold']:g}" + (", in use" if row["threshold"] == report["chosen"] else ""),
         f"{row['answered_correctly']} of {row['answerable']}", f"{row['declined_correctly']} of {row['others']}"]
        for row in report["rows"]
    ])  # fmt: skip
    return [*lines, origin(report["origin"]), ""]


def model_selection(report: Row, calibration: Row | None) -> str:
    """Write the comparison of candidate models."""
    lines = ["# Model selection", "", "Each rule was fixed before the measurement. Intervals are 95 percent.", ""]
    for key, (title, rule, render) in SECTIONS.items():
        if key in report:
            lines += [f"## {title}", "", rule, "", *render(report[key]["rows"]), origin(report[key]["origin"]), ""]
    if calibration:
        lines += threshold(calibration)
    return "\n".join(lines)


def performance(stages: Row, load: Row | None) -> str:
    """Write the speed report."""
    lines = ["# Speed", "", "## Processor against graphics card", ""]
    lines += table(["Stage", "Processor", "Graphics card", "Factor"], [
        [row["stage"], f"{row['cpu']['rate']} {row['cpu']['unit']}", f"{row['cuda']['rate']} {row['cuda']['unit']}",
         row["speedup"]] for row in stages["stages"]
    ])  # fmt: skip
    lines += [origin(stages["origin"]), ""]
    if load:
        lines += [f"## {load['users']} people at the same time", ""]
        lines += table(["Measure", "Median", "p95", "p99"], [
            [name, *(f"{load[key][value] * scale:.{digits}f} {unit}" for value in ("med", "p(95)", "p(99)"))]
            for name, key, scale, digits, unit in (
                ("Time to first word", "first_token_s", 1, 2, "s"), ("Complete answer", "answer_s", 1, 2, "s"),
                ("Library request", "library_ms", 1, 0, "ms"),
            )
        ])  # fmt: skip
        lines += [
            f"{load['answer_s']['count']} answers in {load['duration']}, {load['failures']['rate']:.1%} failed. "
            f"Peak graphics memory: {load['peak_graphics_memory_mib']} MiB.",
            "",
            origin(load["origin"]),
            "",
        ]
    return "\n".join(lines)


def main() -> None:
    """Command-line entry point: orgrag-publish."""
    parser = argparse.ArgumentParser(prog="orgrag-publish")
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    reports = parser.parse_args().repository / "reports"

    def read(name: str) -> Row | None:
        path = reports / name
        return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None

    if selection := read("model_selection.json"):
        text = model_selection(selection, read("calibration.json"))
        (reports / "model_selection.md").write_text(text, encoding="utf-8", newline="\n")
    if stages := read("performance.json"):
        text = performance(stages, read("load_test.json"))
        (reports / "performance.md").write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
