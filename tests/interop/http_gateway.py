"""Run vendor SDKs outside our environment against an ephemeral local gateway."""

import argparse
import asyncio
import os
import secrets
from pathlib import Path

from star_gateway import listen, model_app
from star_model import Call, Chunk, Model, ModelCatalog, ModelRoute, ToolResult, Usage

HERE = Path(__file__).resolve().parent


class Station:
    """Return two text chunks, or request a reading and verify the follow-up."""

    async def stream(self, request):
        last = request.messages[-1]
        if getattr(last, "content", "") == "unmetered":
            yield "未计量"
            return
        if isinstance(last, ToolResult):
            assert last.call_id == "reading_1" and last.content == "68"
            yield "水位"
            yield "68"
        elif request.tools:
            assert request.tools[0].name == "measure"
            yield Chunk(calls=(Call(id="reading_1", name="measure", arguments={"point": "bay"}),))
        else:
            yield "星"
            yield "港"
        yield Chunk(usage=Usage(input_tokens=7, output_tokens=2, total_tokens=12))


async def verify(*, offline: bool = False, evidence: Path | None = None) -> None:
    token = secrets.token_urlsafe(32)
    catalog = ModelCatalog(
        [ModelRoute("station", Model(Station()), target="station")], default="station"
    )
    app = model_app(catalog, token=token)
    env = {
        key: value
        for key, value in os.environ.items()
        if key in ("PATH", "HOME", "TMPDIR", "SYSTEMROOT", "UV_CACHE_DIR")
    }
    async with listen(app, 0) as port:
        process = await asyncio.create_subprocess_exec(
            "uv",
            "run",
            "--no-project",
            "--isolated",
            "--python",
            "3.13",
            *(["--offline"] if offline else []),
            "--with-requirements",
            HERE / "vendors.txt",
            "python",
            "-I",
            "-B",
            HERE / "vendors.py",
            str(port),
            *(["--star-evidence", str(evidence)] if evidence else []),
            env=env,
            stdin=asyncio.subprocess.PIPE,
        )
        try:
            async with asyncio.timeout(120):
                await process.communicate(token.encode())
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()
        if process.returncode != 0:
            raise SystemExit(process.returncode)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--offline", action="store_true", help="Only use the local uv cache")
    cli.add_argument("--star-evidence", type=Path, help="Record per-client outcomes")
    args = cli.parse_args()
    asyncio.run(verify(offline=args.offline, evidence=args.star_evidence))
