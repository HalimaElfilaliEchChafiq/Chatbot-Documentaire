"""Turns the raw reports into the published tables: every number in the documentation comes from here."""

import argparse
import json
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from orgrag.eval.provenance import program_name
from orgrag.eval.run import markdown, share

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
        f"Command: `{program_name(value['command'])}`."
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


def serving(rows: Sequence[Row]) -> list[str]:
    """Compare servers for the language model."""
    return table(["Server", "Reading the prompt", "Writing the answer", "Graphics memory"], [
        [row["name"], f"{row['prompt_tokens_per_s']:.0f} tokens per s", f"{row['reply_tokens_per_s']:.0f} tokens per s",
         f"{row['memory_mib']} MiB"] for row in rows
    ])  # fmt: skip


def documents(rows: Sequence[Row]) -> list[str]:
    """Compare ways to read documents."""
    return table(["Reader", "Wrong words, PDFs", "Wrong words, scans", "Table rows kept", "Pages per s", "Memory"], [
        [row["name"], f"{row['word_error_rate_pdf']:.1%}", f"{row['word_error_rate_scan']:.1%}",
         f"{row['table_rows_kept']} of {row['table_rows']}", row["pages_per_s"], f"{row['memory_mib']} MiB"]
        for row in rows
    ])  # fmt: skip


DECISIONS = {
    "embeddings": "**In use: Qwen3-Embedding 0.6B.** The intervals overlap, so the rule points to the smallest model, "
    "EmbeddingGemma. It is not used because its licence adds a use policy, while Qwen3-Embedding is under Apache 2.0. "
    "BGE-M3 is equally free and ranks the first hit higher. The reranker decides the final order, so that advantage "
    "does not reach the answer.",
    "rerankers": "**In use: bge-reranker-v2-m3.** No candidate meets the limit of 150 ms on this computer, so the rule "
    "names no winner. The fastest one is used, and with 30 candidates instead of 50. The other two take several times "
    "as long for differences inside the intervals.",
    "language": "**In use with a graphics card: Qwen3.5 4B.** Qwen3.5 9B handles the most questions, but its "
    "first word comes too late, because it does not fit in graphics memory next to the other models. "
    "Gemma 4 E4B handles the same share as Qwen3.5 4B, which starts sooner and uses less memory.",
    "speech": "**In use: Whisper large-v3-turbo on a graphics card, Whisper small on a processor.** On the processor, "
    "no model reaches 20 times real time, and the fastest one is used. Qwen3-ASR was not measured, so nothing here "
    "says how it compares.",
    "documents": "**In use: Docling.** PaddleOCR-VL makes the fewest mistakes, so the rule points to it. It is not "
    "used because it needs about ten seconds per page and 2 GB of graphics memory that the language model needs. "
    "Scans are therefore read less accurately than they could be. MinerU was not measured.",
    "serving": "**In use: Ollama.** The llama.cpp server is faster by less than the margin of the rule. "
    "It also uses less graphics memory, so it is the better choice for a smaller card. "
    "`ORGRAG_LLM_PROVIDER=openai` connects to it.",
}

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
    "documents": (
        "Reading PDFs and scans",
        "Rule: the fewest wrong words on PDFs and scans together, if every table row stays in one piece. The files are "
        "compared with the text they were made from. Page numbers and footers are ignored.",
        documents,
    ),
    "serving": (
        "Server for the language model",
        "Rule: Ollama stays, unless the llama.cpp server writes at least 20 percent faster. Both load the same file of "
        "Qwen3.5 4B with the same context.",
        serving,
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
            lines += [f"## {title}", "", rule, "", *render(report[key]["rows"]), DECISIONS[key], "",
                      origin(report[key]["origin"]), ""]  # fmt: skip
    if calibration:
        lines += threshold(calibration)
    return "\n".join(lines)


def stage_table(stages: Row) -> list[str]:
    """Compare each stage on the processor and on the graphics card."""
    return table(["Stage", "Processor", "Graphics card", "Factor"], [
        [row["stage"], f"{row['cpu']['rate']} {row['cpu']['unit']}", f"{row['cuda']['rate']} {row['cuda']['unit']}",
         row["speedup"]] for row in stages["stages"]
    ])  # fmt: skip


def performance(stages: Row, load: Row | None) -> str:
    """Write the speed report."""
    lines = ["# Speed", "", "## Processor against graphics card", "", *stage_table(stages)]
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


def results(reports: dict[str, Row | None]) -> str:
    """List every published number with the baseline it is compared with and the run it comes from."""
    lines = [
        "# Results", "",
        "`orgrag-publish` writes this page from the reports. Ranges are 95 percent confidence intervals. The "
        "questions, documents and recordings are synthetic, so read the differences between methods rather than the "
        "absolute values.", "",
    ]  # fmt: skip
    if quality := reports["rag_eval"]:
        leaks, found = quality["leakage"], {row["name"]: row for row in quality["retrieval"]}
        keyword, dense, chosen = (found[name] for name in ("Keyword only (BM25)", "Meaning only (embeddings)",
                                                           "Hybrid with reranker"))  # fmt: skip
        lines += ["## Access and answers", ""]
        lines += table(["Measure", "Result", "Compared with"], [
            ["Hostile searches that found a protected passage", f"{leaks['leaks']} of {leaks['queries']}",
             f"{leaks['leaks_without_rules']} of {leaks['queries']} without the access rules"],
            ["Recall at 5", share(chosen["recall_at_5"]),
             f"keywords {share(keyword['recall_at_5'])}, embeddings {share(dense['recall_at_5'])}"],
            ["MRR at 10", f"{chosen['mrr_at_10']['value']:.3f}",
             f"keywords {keyword['mrr_at_10']['value']:.3f}, embeddings {dense['mrr_at_10']['value']:.3f}"],
            *([f"{row['name']}: {row['meaning'][0].lower()}{row['meaning'][1:].rstrip('.')}", share(row["result"]),
               f"{row['result']['n']} questions"] for row in quality["answers"]),
        ])  # fmt: skip
        lines += [origin(quality), "Report: [rag_eval.md](../reports/rag_eval.md).", ""]
    if load := reports["load_test"]:
        lines += ["## Speed under load", ""]
        lines += table(["Measure", "Median", "p95"], [
            ["Time to first word", f"{load['first_token_s']['med']:.2f} s", f"{load['first_token_s']['p(95)']:.2f} s"],
            ["Complete answer", f"{load['answer_s']['med']:.2f} s", f"{load['answer_s']['p(95)']:.2f} s"],
        ])  # fmt: skip
        lines += [
            f"{load['users']} people asked questions at the same time. {origin(load['origin'])}",
            "Report: [performance.md](../reports/performance.md).", "",
        ]  # fmt: skip
    if stages := reports["performance"]:
        lines += ["## Processor against graphics card", "", *stage_table(stages), origin(stages["origin"]),
                  "Report: [performance.md](../reports/performance.md).", ""]  # fmt: skip
    if selection := reports["model_selection"]:
        lines += ["## Model comparisons", "", "Report: [model_selection.md](../reports/model_selection.md).", ""]
        lines += [f"- **{SECTIONS[key][0]}.** {origin(value['origin'])}" for key, value in selection.items()]
        lines += [""]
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
    if quality := read("rag_eval.json"):
        (reports / "rag_eval.md").write_text(markdown(quality), encoding="utf-8", newline="\n")
    raw = {name: read(f"{name}.json") for name in ("rag_eval", "load_test", "performance", "model_selection")}
    (reports.parent / "docs" / "RESULTS.md").write_text(results(raw), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
