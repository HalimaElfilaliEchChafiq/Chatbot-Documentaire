"""Times the same model file in Ollama and in the llama.cpp server and adds the result to reports/model_selection.json.

Rule, fixed in advance: Ollama stays, unless the llama.cpp server writes at least 20 percent faster. Ollama also
downloads, loads and unloads models, which the llama.cpp server leaves to the operator.
"""

import argparse
import json
import re
import socket
import subprocess
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import httpx

from orgrag.core.config import Settings, get_settings
from orgrag.eval.compare import free_graphics_memory, graphics_memory, say
from orgrag.eval.provenance import provenance
from orgrag.eval.speed import MIN_WORDS, PROMPT_WORDS, REPLY_TOKENS, ROUNDS, ollama
from orgrag.eval.stats import percentile

START_SECONDS = 120
COPY = "orgrag-serving-test"
NANOSECONDS = 1e9

type Timing = tuple[float, float]


def model_file(settings: Settings) -> Path:
    """Find the file that Ollama uses for the language model."""
    found = re.search(r"^FROM (.+)$", ollama(settings, "/api/show", {"model": settings.llm_model})["modelfile"], re.M)
    if not found or not Path(found[1]).is_file():
        raise RuntimeError(f"The file of {settings.llm_model} is not on this computer.")
    return Path(found[1])


def excerpts(words: Sequence[str]) -> list[str]:
    """Cut prompts of equal length that start at different places, spread over the text."""
    if len(words) < PROMPT_WORDS + ROUNDS:
        raise ValueError(f"The text has only {len(words)} words.")
    step = (len(words) - PROMPT_WORDS) // (ROUNDS - 1)
    return [
        f"{' '.join(words[start * step :][:PROMPT_WORDS])}\n\nA detailed summary of the text above:"
        for start in range(ROUNDS)
    ]


def free_port() -> int:
    """Ask the system for a port that no other program uses."""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def row(name: str, ask: Callable[[str], Timing], prompts: Sequence[str]) -> dict[str, Any]:
    """Send every prompt after a warm-up and keep the medians. Every prompt starts differently, so none is cached."""
    ask("Warm up.")
    timings = [ask(prompt) for prompt in prompts]
    return {
        "name": name, "prompt_tokens_per_s": round(percentile([prompt for prompt, _ in timings], 0.5), 1),
        "reply_tokens_per_s": round(percentile([reply for _, reply in timings], 0.5), 1),
        "memory_mib": graphics_memory(),
    }  # fmt: skip


def with_ollama(settings: Settings, prompts: Sequence[str]) -> dict[str, Any]:
    """Measure Ollama with a copy of the model without its image part, which the application does not load either."""
    digest = model_file(settings).name.replace("-", ":")
    ollama(settings, "/api/create", {"model": COPY, "files": {"model.gguf": digest}, "stream": False})
    options = {"temperature": 0, "num_ctx": settings.llm_context, "num_predict": REPLY_TOKENS}

    def ask(prompt: str) -> Timing:
        reply = ollama(settings, "/api/generate", {
            "model": COPY, "prompt": prompt, "raw": True, "stream": False, "options": options,
        })  # fmt: skip
        return (
            reply["prompt_eval_count"] / reply["prompt_eval_duration"] * NANOSECONDS,
            reply["eval_count"] / reply["eval_duration"] * NANOSECONDS,
        )

    result = row("Ollama", ask, prompts)
    free_graphics_memory(settings)
    httpx.request("DELETE", f"{settings.ollama_url}/api/delete", json={"model": COPY}).raise_for_status()
    return result


def with_llama_server(settings: Settings, program: Path, prompts: Sequence[str]) -> dict[str, Any]:
    """Measure the llama.cpp server with the same file, context and reply length."""
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    command = [str(program), "-m", str(model_file(settings)), "-c", str(settings.llm_context), "-np", "1",
               "--n-gpu-layers", "99", "--host", "127.0.0.1", "--port", str(port)]  # fmt: skip
    server = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # noqa: S603
    try:
        deadline = time.monotonic() + START_SECONDS
        while True:
            if server.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError("The llama.cpp server did not start.")
            try:
                if httpx.get(f"{url}/health").is_success:
                    break
            except httpx.TransportError:
                pass
            time.sleep(0.5)

        def ask(prompt: str) -> Timing:
            body = {"prompt": prompt, "n_predict": REPLY_TOKENS, "temperature": 0, "cache_prompt": False}
            reply = httpx.post(f"{url}/completion", json=body, timeout=600)
            reply.raise_for_status()
            timings = reply.json()["timings"]
            return timings["prompt_per_second"], timings["predicted_per_second"]

        return row("llama.cpp server", ask, prompts)
    finally:
        server.terminate()
        server.wait()


def main() -> None:
    """Command-line entry point: orgrag-serving."""
    parser = argparse.ArgumentParser(prog="orgrag-serving", description=__doc__)
    parser.add_argument("llama_server", type=Path, help="path of the llama-server program")
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    options = parser.parse_args()
    origin = provenance(options.repository)
    settings = get_settings()
    text = " ".join(
        path.read_text(encoding="utf-8") for path in sorted((options.repository / "corpus" / "source").glob("*.md"))
    )
    words = " ".join(part for part in text.split("\n\n") if len(part.split()) > MIN_WORDS).split()
    prompts = excerpts(words)
    free_graphics_memory(settings)
    rows = [with_ollama(settings, prompts), with_llama_server(settings, options.llama_server, prompts)]
    say(json.dumps(rows))
    path = options.repository / "reports" / "model_selection.json"
    report = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    report["serving"] = {"origin": origin, "rows": rows}
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
