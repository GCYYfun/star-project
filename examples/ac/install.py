"""Build an isolated AC consumer from public files only, without editable workspace paths."""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def artifacts() -> dict[str, bytes]:
    """The same allowlist is used by the isolated test, the demo and the AC kit."""
    files = {"agent.py": (ROOT / "examples/ac/agent.py").read_bytes()}
    for app, name in (("gateway", "directory"), ("game", "harbor"), ("link", "inbox")):
        relative = f"contracts/ac/1/{name}.json"
        files[relative] = (ROOT / f"apps/star-{app}" / relative).read_bytes()
    return files


def install(folder: Path) -> Path:
    folder = folder.resolve()
    folder.mkdir(parents=True, exist_ok=True)
    if any(folder.iterdir()):
        raise ValueError("Choose an empty folder outside your project")
    for path, data in artifacts().items():
        destination = folder / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)

    return install_wheel(folder, build_wheel(folder))


def build_wheel(folder: Path) -> Path:
    subprocess.run(
        [
            "uv",
            "build",
            "--offline",
            "--wheel",
            "--package",
            "star-world-protocol",
            "--out-dir",
            folder,
        ],
        cwd=ROOT,
        check=True,
        timeout=90,
        capture_output=True,
    )
    (wheel,) = folder.glob("star_world_protocol-*.whl")
    return wheel


def install_wheel(folder: Path, wheel: Path) -> Path:
    """Use the lock for third-party dependencies. Install just one Star distribution."""

    def run(*args: str | Path, cwd: Path = ROOT) -> None:
        env = {**os.environ, "UV_PROJECT_ENVIRONMENT": str(folder / ".venv")}
        env.pop("VIRTUAL_ENV", None)
        subprocess.run(args, cwd=cwd, env=env, check=True, timeout=90, capture_output=True)

    run(
        "uv",
        "sync",
        "--offline",
        "--frozen",
        "--package",
        "star-world-protocol",
        "--no-dev",
        "--no-install-workspace",
        "--python",
        sys.executable,
    )
    python = folder / ".venv/bin/python"
    run("uv", "pip", "install", "--offline", "--no-deps", "--python", python, wheel, cwd=folder)
    run(
        python,
        "-I",
        "-c",
        """
from importlib.metadata import distributions
from importlib.util import find_spec
from pathlib import Path
import star_world_protocol
assert {d.name for d in distributions() if d.name.lower().startswith("star-")} == {"star-world-protocol"}
assert Path(star_world_protocol.__file__).is_relative_to(Path.cwd())
for name in ("star_game", "star_harbor", "star_gateway", "star_link", "star_model", "star_agent", "examples"):
    assert find_spec(name) is None
""",
        cwd=folder,
    )
    return python


if __name__ == "__main__":
    print(install(Path(sys.argv[1]).resolve()))
