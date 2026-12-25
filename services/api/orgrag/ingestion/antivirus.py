"""Optional virus scan through a ClamAV daemon."""

import asyncio
import struct
from pathlib import Path

CLAMAV_PORT = 3310
BLOCK = 256 * 1024
SCAN_TIMEOUT_SECONDS = 120


async def is_infected(path: Path, host: str) -> bool:
    """Stream a file to clamd. Any reply other than a clean verdict counts as infected."""
    async with asyncio.timeout(SCAN_TIMEOUT_SECONDS):
        reader, writer = await asyncio.open_connection(host, CLAMAV_PORT)
        try:
            writer.write(b"zINSTREAM\0")
            with path.open("rb") as source:
                while block := await asyncio.to_thread(source.read, BLOCK):
                    writer.write(struct.pack("!I", len(block)) + block)
                    await writer.drain()
            writer.write(struct.pack("!I", 0))
            await writer.drain()
            verdict = await reader.read()
        finally:
            writer.close()
    return not verdict.rstrip(b"\0\n").endswith(b"OK")
