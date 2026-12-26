"""Verify WCAG AA contrast for the colour pairs used in the interface."""

import re
import sys
from pathlib import Path

CSS = Path(__file__).parents[1] / "apps/web/app/globals.css"
TEXT, GRAPHIC = 4.5, 3.0
PAIRS = [
    *[(ink, ground, TEXT) for ink in ("ink", "ink-soft", "ink-faint") for ground in ("canvas", "surface", "sunken", "selected", "accent-soft", "team-soft", "corporate-soft")],
    ("accent", "surface", TEXT), ("accent", "canvas", TEXT), ("accent", "accent-soft", TEXT),
    ("white", "accent", TEXT), ("white", "accent-strong", TEXT), ("white", "danger", TEXT),
    *[(name, f"{name}-soft", TEXT) for name in ("success", "warning", "danger", "personal", "team", "corporate")],
    *[(name, "surface", TEXT) for name in ("success", "warning", "danger", "personal", "team", "corporate")],
    ("ink", "highlight", TEXT), ("night-ink", "night", TEXT), ("night-faint", "night", TEXT),
    ("night-ink", "night-soft", TEXT), ("night-faint", "night-soft", TEXT), ("line-strong", "surface", GRAPHIC),
]  # fmt: skip


def luminance(colour: str) -> float:
    channels = [int(colour[index : index + 2], 16) / 255 for index in (1, 3, 5)]
    linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def main() -> int:
    tokens = dict(re.findall(r"--color-([\w-]+): (#[0-9a-f]{6});", CSS.read_text(encoding="utf-8")))
    failures = 0
    for ink, ground, minimum in PAIRS:
        light, dark = sorted((luminance(tokens[ink]), luminance(tokens[ground])), reverse=True)
        ratio = (light + 0.05) / (dark + 0.05)
        if ratio < minimum:
            failures += 1
            sys.stdout.write(f"{ink} on {ground}: {ratio:.2f}, needs {minimum}\n")
    sys.stdout.write(f"{len(PAIRS) - failures} of {len(PAIRS)} colour pairs pass\n")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
