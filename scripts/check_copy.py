"""Fail on marketing phrases, placeholder text and wording that misdescribes the project."""

import re
import subprocess
import sys
from pathlib import Path

EVERYWHERE = (
    r"\bversion 2\b", r"(?<!mxbai-rerank-large-)\bv2\b(?![-.])", r"\brevamp", r"\brewrit(e|ten|ing)\b", r"\brebuilt\b", r"\bredesign",
    r"\b(new|old|previous|earlier) version\b", r"\blegacy\b", r"\bmigrated from\b",
)  # fmt: skip
PRODUCT_COPY = (
    r"\blorem\b", r"\bipsum\b", r"\bTODO\b", r"\bFIXME\b", r"welcome to", r"\bseamless", r"\brevolutioni[sz]e",
    r"cutting-edge", r"\bunleash", r"powered by AI", r"\basdf\b",
)  # fmt: skip
TEXT_SUFFIXES = {".md", ".html", ".tsx", ".ts", ".css", ".py", ".sql", ".sh", ".ps1", ".yml", ".yaml", ".toml", ".vtt"}
# This file lists the phrases; lockfiles and generated types contain third-party names.
SKIPPED = {"scripts/check_copy.py", "pnpm-lock.yaml", "services/api/uv.lock", "apps/web/lib/api/schema.d.ts"}
# The fictional company's own documents are data, not product copy.
CORPUS = "corpus/source/"


def main() -> int:
    if len(sys.argv) > 1:
        files, patterns = [Path(name) for name in sys.argv[1:]], EVERYWHERE
    else:
        listing = subprocess.run(["git", "ls-files"], check=True, capture_output=True, text=True, encoding="utf-8")
        files = [Path(name) for name in listing.stdout.splitlines()]
        files = [
            path
            for path in files
            if path.suffix in TEXT_SUFFIXES
            and path.as_posix() not in SKIPPED
            and not path.as_posix().startswith(CORPUS)
        ]
        patterns = EVERYWHERE + PRODUCT_COPY
    banned = re.compile("|".join(patterns), re.IGNORECASE)
    found = [
        f"{path}:{number}: {match.group()!r}"
        for path in files
        if path.is_file()
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1)
        if (match := banned.search(line))
    ]
    print("\n".join(found) if found else f"copy is clean in {len(files)} files")
    return bool(found)


if __name__ == "__main__":
    sys.exit(main())
