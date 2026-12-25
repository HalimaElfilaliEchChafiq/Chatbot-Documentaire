"""Fail when a tracked file, or a commit message given as argument, contains emoji characters."""

import re
import subprocess
import sys
from pathlib import Path

RANGES = (
    (0x1F000, 0x1FAFF),  # pictographs, transport, symbols and their extensions
    (0x2600, 0x27BF),  # miscellaneous symbols and dingbats
    (0x2B00, 0x2BFF),  # stars and heavy arrows
    (0xFE0F, 0xFE0F),  # emoji presentation selector
    (0x1F1E6, 0x1F1FF),  # flags
)
EMOJI = re.compile("[" + "".join(f"{chr(low)}-{chr(high)}" for low, high in RANGES) + "]")


def tracked_files() -> list[Path]:
    listing = subprocess.run(["git", "ls-files", "-z"], check=True, capture_output=True, text=True, encoding="utf-8")
    return [Path(name) for name in listing.stdout.split("\0") if name]


def problems(path: Path) -> list[str]:
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return []  # Binary, or deleted in the working tree.
    return [
        f"{path}:{number}: U+{ord(match.group()):04X}"
        for number, line in enumerate(text.splitlines(), start=1)
        if (match := EMOJI.search(line))
    ]


def main() -> int:
    paths = [Path(name) for name in sys.argv[1:]] or tracked_files()
    found = [problem for path in paths for problem in problems(path)]
    print("\n".join(found) if found else f"no emoji in {len(paths)} files")
    return bool(found)


if __name__ == "__main__":
    sys.exit(main())
