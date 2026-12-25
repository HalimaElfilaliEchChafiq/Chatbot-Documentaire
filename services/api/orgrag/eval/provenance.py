"""Records where a published number comes from."""

import platform
import shutil
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import TypedDict

GENERATED = ("reports/", "docs/")


class Provenance(TypedDict):
    """Everything needed to repeat a measurement."""

    generated_at: str
    commit: str
    uncommitted_changes: bool
    command: str
    hardware: str


def _run(*command: str, cwd: Path | None = None) -> str:
    # The commands are constants. A failure must stop the report, never look like a clean result.
    return subprocess.run(command, check=True, capture_output=True, text=True, cwd=cwd).stdout  # noqa: S603


def hardware() -> str:
    """Name the processor and, when there is one, the graphics card."""
    parts = [platform.processor() or platform.machine()]
    if sys.platform == "win32":
        query = "(Get-CimInstance Win32_Processor).Name"
        parts = [_run("powershell", "-NoProfile", "-Command", query).strip()]
    if shutil.which("nvidia-smi"):
        parts.append(_run("nvidia-smi", "--query-gpu=name", "--format=csv,noheader").strip())
    return ", ".join(parts)


def provenance(repository: Path) -> Provenance:
    """Describe the code, the machine and the command of this run."""
    changed = [
        line[3:].strip('"')
        for line in _run("git", "status", "--porcelain", cwd=repository).splitlines()
        if not line[3:].strip('"').startswith(GENERATED)
    ]
    return Provenance(
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
        commit=_run("git", "rev-parse", "--short", "HEAD", cwd=repository).strip(),
        uncommitted_changes=bool(changed),
        command=" ".join([Path(sys.argv[0]).stem, *sys.argv[1:]]),
        hardware=hardware(),
    )
