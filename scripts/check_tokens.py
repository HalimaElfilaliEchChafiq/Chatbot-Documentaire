"""Fail when a colour is written in a component instead of coming from the design tokens."""

import re
import sys
from pathlib import Path

COLOUR = re.compile(r"#[0-9a-fA-F]{3,8}\b(?!;)|\b(?:rgb|hsl|oklch)a?\(|\[(?:#|color:)")
FOLDERS = ("apps/web/app", "apps/web/components", "apps/web/lib")
# The browser needs the page colour as a literal value in a meta tag.
IGNORED_LINES = ("themeColor",)
IGNORED_ANCHORS = re.compile(r"[\"'`]#[a-z][\w-]*[\"'`]")


def main() -> int:
    found = [
        f"{path.as_posix()}:{number}: {match.group()}"
        for folder in FOLDERS
        for path in sorted(Path(folder).rglob("*.ts*"))
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1)
        if not any(name in line for name in IGNORED_LINES)
        and (match := COLOUR.search(IGNORED_ANCHORS.sub("", line)))
    ]
    print("\n".join(found) if found else "every colour comes from the tokens")
    return bool(found)


if __name__ == "__main__":
    sys.exit(main())
