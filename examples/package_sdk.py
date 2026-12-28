"""Build a self-contained integration kit from explicitly selected release artifacts."""

import argparse
import tomllib
from pathlib import Path
from zipfile import ZipFile

from .ac.install import artifacts as ac_artifacts
from .export_contracts import bundle, checksummed, write_archive

ROOT = Path(__file__).resolve().parents[1]


def release(directory: Path, *, gateway_only: bool = False, ac_only: bool = False) -> Path:
    workspace = tomllib.loads((ROOT / "pyproject.toml").read_text())
    version = workspace["project"]["version"]
    packages = ["star-model", "star-world-protocol", "star-gateway"]
    if ac_only:
        packages = ["star-world-protocol"]
    elif not gateway_only:
        packages.extend(["star-agent", "star-game", "star-link"])
    files: dict[str, bytes] = {}
    for package in packages:
        name = package.replace("-", "_")
        wheel = directory / f"{name}-{version}-py3-none-any.whl"
        with ZipFile(wheel) as built:
            if built.testzip() or f"{name}/__init__.py" not in built.namelist():
                raise ValueError(f"Invalid wheel for {package}")
        files[f"python/{wheel.name}"] = wheel.read_bytes()
    if ac_only:
        files.update(ac_artifacts())
        files["README.md"] = (ROOT / "examples/ac/consumer.md").read_bytes()
        files["profile-1.md"] = (ROOT / "docs/ac/profile-1.md").read_bytes()
        destination = directory / f"star-ac-sdk-{version}.zip"
        write_archive(destination, checksummed(files))
        return destination
    files["examples/__init__.py"] = (ROOT / "examples/__init__.py").read_bytes()
    for name in (
        "__init__.py",
        "__main__.py",
        "run.py",
        "worker.py",
        "gateway.toml",
        "contracts.py",
        "demo_common.py",
        "hub_demo.py",
        "world_client_demo.py",
        "agent_client_demo.py",
        "human_client_demo.py",
        "web_demo.py",
        "terminals.html",
        "terminals.css",
        "terminals.js",
        "packets.css",
        "packets.js",
        "sequence.css",
        "sequence.js",
        "human.py",
        "agent.py",
        "world.py",
        "README.md",
    ):
        path = f"examples/swp/{name}"
        files[path] = (ROOT / path).read_bytes()
    if gateway_only:
        files["README.md"] = files["examples/swp/README.md"]
        destination = directory / f"star-gateway-sdk-{version}.zip"
        write_archive(destination, checksummed(files))
        return destination
    browser = directory / f"star-swp-{version}.tgz"
    files[f"browser/{browser.name}"] = browser.read_bytes()
    files["README.md"] = (ROOT / "examples/sdk.md").read_bytes()
    files["agent.py"] = (ROOT / "examples/ac/agent.py").read_bytes()
    files["ac-consumer.md"] = (ROOT / "examples/ac/consumer.md").read_bytes()
    files["profile-1.md"] = (ROOT / "docs/ac/profile-1.md").read_bytes()
    files["installed.py"] = (ROOT / "tests/interop/installed.py").read_bytes()
    for script in ("directory_agent.py", "scout.py", "scout.toml", "station.py"):
        files[script] = (ROOT / "examples" / script).read_bytes()
    for spec in ("README.md", "pb1.md", "business-types.md", "recovery.md"):
        files[f"spec/{spec}"] = (ROOT / "packages/star-world-protocol/spec" / spec).read_bytes()
    files.update({f"contracts/{key}": data for key, data in bundle().items()})
    destination = directory / f"star-space-sdk-{version}.zip"
    write_archive(destination, checksummed(files))
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, default=ROOT / "dist", nargs="?")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--gateway-only", action="store_true", help="Gateway, Model and SWP only")
    mode.add_argument(
        "--ac-only", action="store_true", help="Only the SWP wheel, AC sample and public contracts"
    )
    args = parser.parse_args()
    print(release(args.directory, gateway_only=args.gateway_only, ac_only=args.ac_only))
