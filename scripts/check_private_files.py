"""Fail when Git tracks a file that must stay on the computer: demo media, raw measurements, secrets, data, weights."""

import re
import subprocess
import sys
from pathlib import Path

PRIVATE = (
    r"(^|/)(CLAUDE|AGENTS)\.md$", r"^\.claude/", r"^\.mission/",
    r"^reports/(?!\.gitkeep$)", r"(^|/)demo/", r"(^|/)(demo|record_demo)\.\w+$", r"\.(gif|webm|mov|mkv|srt|vtt|ass)$",
    r"(^|/)\.env(?!\.example$)(\.|$)", r"(^|/)\.secrets/", r"\.(pem|key|p12)$",
    r"^(data|models|backups)/", r"\.(dump|bak|sqlite3?|parquet)$", r"(^|/)(dump|backup)[^/]*\.sql$",
    r"(^|/)(__pycache__|node_modules|\.venv|\.next|mlruns|\.turbo)/", r"^supabase/\.temp/", r"\.log$",
)  # fmt: skip
WEIGHTS = re.compile(r"\.(onnx|gguf|safetensors|pt|pth|bin|ckpt|h5)$")
MEDIA = re.compile(r"\.(mp4|mp3|wav|m4a)$")
MAX_WEIGHT_BYTES = 5_000_000
# The sample company is part of the product: the first start loads it.
SAMPLE = "corpus/files/"


def problem(name: str) -> str | None:
    """Say why a tracked file must not be published, or return None."""
    if re.search("|".join(PRIVATE), name):
        return "private file"
    if MEDIA.search(name) and not name.startswith(SAMPLE):
        return "recording"
    path = Path(name)
    if WEIGHTS.search(name) and path.is_file() and path.stat().st_size > MAX_WEIGHT_BYTES:
        return "model weights"
    return None


def main() -> int:
    listing = subprocess.run(["git", "ls-files"], check=True, capture_output=True, text=True, encoding="utf-8")
    names = listing.stdout.splitlines()
    found = [f"{name}: {why}" for name in names if (why := problem(name))]
    print("\n".join(found) if found else f"no private file among {len(names)} files")
    return bool(found)


if __name__ == "__main__":
    sys.exit(main())
