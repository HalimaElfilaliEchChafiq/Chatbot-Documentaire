"""Fetches every model file before the API and the worker start, so that no question or upload waits for a download."""

import sys
import time
from collections.abc import Callable

from orgrag.core.config import Settings, get_settings
from orgrag.ingestion.parsers import CPU_WHISPER, GPU_WHISPER, prepare_converter, resolve_device

ATTEMPTS = 10
FIRST_PAUSE_SECONDS = 5.0
LONGEST_PAUSE_SECONDS = 120.0


def say(text: str) -> None:
    """Report progress to the terminal."""
    sys.stdout.write(f"{text}\n")
    sys.stdout.flush()


def patiently(name: str, fetch: Callable[[], object], sleep: Callable[[float], None] = time.sleep) -> None:
    """Repeat a download that is refused or interrupted. Files that are already complete are kept."""
    pause = FIRST_PAUSE_SECONDS
    for attempt in range(1, ATTEMPTS + 1):
        say(f"{name}: fetching")
        try:
            fetch()
        except Exception as error:
            if attempt == ATTEMPTS:
                raise
            say(f"{name}: {type(error).__name__}, trying again in {pause:.0f} s")
            sleep(pause)
            pause = min(pause * 2, LONGEST_PAUSE_SECONDS)
        else:
            say(f"{name}: ready")
            return


def downloads(settings: Settings) -> dict[str, Callable[[], object]]:
    """List what this configuration needs."""
    from faster_whisper.utils import download_model
    from huggingface_hub import snapshot_download

    device = resolve_device(settings.device)
    speech, revision = GPU_WHISPER if device == "cuda" else CPU_WHISPER
    if settings.whisper_model:
        speech, revision = settings.whisper_model, ""
    needed: dict[str, Callable[[], object]] = {
        "Document layout": lambda: prepare_converter(device),
        "Speech recognition": lambda: download_model(speech, revision=revision or None),
    }
    if settings.rerank_enabled:
        needed["Reranker"] = lambda: snapshot_download(
            settings.rerank_model, revision=settings.rerank_revision or None, allow_patterns=["*.json", "*.safetensors"]
        )
    return needed


def main() -> None:
    """Command-line entry point: orgrag-models."""
    for name, fetch in downloads(get_settings()).items():
        patiently(name, fetch)


if __name__ == "__main__":
    main()
