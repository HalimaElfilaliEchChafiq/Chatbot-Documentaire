"""Runs the k6 load test against the started stack, watches graphics memory and writes reports/load_test.json."""

import argparse
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

from orgrag.eval.compare import graphics_memory, say
from orgrag.eval.provenance import provenance

K6_IMAGE = "grafana/k6:2.4.0"
# Inside the network of the stack, so that the port forwarding of Docker Desktop is not measured.
NETWORK = "orgrag_default"


def main() -> None:
    """Command-line entry point: orgrag-load."""
    parser = argparse.ArgumentParser(prog="orgrag-load")
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    parser.add_argument("--duration", default="75s")
    options = parser.parse_args()
    repository = options.repository.resolve()
    origin = provenance(repository)
    password = os.environ.get("ORGRAG_DEMO_PASSWORD", "northwind-demo")
    with tempfile.TemporaryDirectory() as folder:
        command = [
            "docker", "run", "--rm", "--user", "0", "--network", NETWORK,
            "-v", f"{repository}:/repository:ro", "-v", f"{folder}:/results",
            "-e", f"DURATION={options.duration}", "-e", f"DEMO_PASSWORD={password}",
            K6_IMAGE, "run", "--quiet", "/repository/tests/perf/chat.js",
        ]  # fmt: skip
        peak = graphics_memory()
        process = subprocess.Popen(command)  # noqa: S603 - fixed arguments
        while process.poll() is None:
            peak = max(peak, graphics_memory())
            time.sleep(1)
        result = json.loads((Path(folder) / "chat.json").read_text(encoding="utf-8"))
    report = {"origin": origin, "duration": options.duration, "peak_graphics_memory_mib": peak, **result}
    path = repository / "reports" / "load_test.json"
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    say(json.dumps(report))
    if process.returncode:
        raise SystemExit("The load test missed its thresholds.")


if __name__ == "__main__":
    main()
