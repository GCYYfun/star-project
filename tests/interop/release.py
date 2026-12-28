"""Exercise the local SDK distribution as a consumer with an empty project."""

import argparse
import hashlib
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def unpack(archive: Path, directory: Path):
    with ZipFile(archive) as package:
        manifest = package.read("SHA256SUMS").decode().splitlines()
        entries = {name: digest for digest, name in (line.split("  ", 1) for line in manifest)}
        if (
            len(entries) != len(manifest)
            or len(package.namelist()) != len(entries) + 1
            or set(package.namelist()) != set(entries) | {"SHA256SUMS"}
        ):
            raise ValueError("Manifest does not match the archive")
        for name, expected in entries.items():
            path = (directory / name).resolve()
            if not path.is_relative_to(directory) or path.exists():
                raise ValueError(f"Invalid member {name!r}")
            data = package.read(name)
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError(f"Checksum mismatch for {name}")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)


def verify(
    archive: Path, *, offline: bool, gateway_only: bool = False, ac_only: bool = False
) -> None:
    # Use the local build only. Checksums protect integrity, not publisher identity.
    with TemporaryDirectory(prefix="star-sdk-") as scratch:
        root = Path(scratch).resolve()
        unpack(archive, root)
        environment = {
            key: value
            for key, value in os.environ.items()
            if key in ("PATH", "HOME", "TMPDIR", "UV_CACHE_DIR", "SYSTEMROOT")
        }

        def run(*cmd):
            subprocess.run(cmd, env=environment, cwd=root, check=True, timeout=120)

        python = (
            root / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
        )
        options = ["--offline"] if offline else []
        run("uv", "venv", *options, "--python", "3.13")
        wheels = sorted(root.glob("python/*.whl"))
        if ac_only and (len(wheels) != 1 or not wheels[0].name.startswith("star_world_protocol-")):
            raise ValueError("Expected just the SWP wheel for the AC kit")
        if gateway_only and {w.name.split("-")[0] for w in wheels} != {
            "star_model",
            "star_world_protocol",
            "star_gateway",
        }:
            raise ValueError("Expected only Model, SWP and Gateway wheels")
        run("uv", "pip", "install", *options, "--python", python, *wheels)
        if ac_only:
            run(python, "-I", "agent.py", "--help")
            run(
                python,
                "-I",
                "-c",
                "from importlib.util import find_spec; "
                "assert not any(find_spec(n) for n in "
                "('star_model','star_game','star_harbor','star_link','star_gateway','star_agent'))",
            )
            return
        run(python, "-m", "examples.swp", "all" if gateway_only else "mixed", "--level", "6")
        if gateway_only:
            return
        run(python, "-I", "installed.py")
        run(python, "-I", "-m", "star_game.node.export", "verified")
        for service in ("directory", "world"):
            contract = root / f"contracts/ac/1/{service}.json"
            assert contract.read_bytes() == (root / f"verified/{service}.json").read_bytes()
        run(python, "-I", "-m", "star_harbor.profile.export", "verified")
        for app, name in (("star-game", "harbor"), ("star-link", "inbox")):
            relative = f"contracts/ac/1/{name}.json"
            assert (root / relative).read_bytes() == (
                root / "verified" / app / relative
            ).read_bytes()
        run(python, "-I", "contracts/check_contracts.py", "contracts")
        for binding in ("ws", "quic", "pb1"):
            run(python, "-I", "station.py", binding)
        (browser,) = root.glob("browser/*.tgz")
        run("node", Path(__file__).with_name("installed.mjs").resolve(), browser)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Trusted local release ZIP built by package_sdk")
    parser.add_argument(
        "--offline", action="store_true", help="Use only cached Python dependencies"
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--gateway-only", action="store_true", help="Verify the three-wheel kit")
    mode.add_argument("--ac-only", action="store_true", help="Verify the SWP-only AC kit")
    args = parser.parse_args()
    verify(args.archive, offline=args.offline, gateway_only=args.gateway_only, ac_only=args.ac_only)
