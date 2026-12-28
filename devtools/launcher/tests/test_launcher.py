"""The launcher routes only fixed deployment names, preserving application arguments."""

import os
import sys

import pytest
from star_launcher.__main__ import command, main, web_assets


@pytest.mark.parametrize(
    ("args", "target"),
    [
        (["up", "harbor", "--data", "my saves"], ("star_harbor", "serve", "--data", "my saves")),
        (["up", "directory", "--ttl", "30"], ("star_game.node", "--ttl", "30")),
        (["up", "gateway", "custom.toml"], ("star_gateway", "custom.toml")),
        (["demo"], ("star_harbor", "demo")),
        (["play", "--port", "8900"], ("star_harbor", "play", "--port", "8900")),
    ],
)
def test_dispatch(args, target):
    assert command(args) == target


@pytest.mark.parametrize("args", [[], ["up"], ["unknown"], ["up", "other.module"]])
def test_unknown_deployment(args):
    with pytest.raises(SystemExit) as error:
        command(args)
    assert error.value.code == 2


def test_web_assets_are_explicit_outside_the_workspace(tmp_path):
    assert web_assets(tmp_path) == {}
    (tmp_path / "pnpm-workspace.yaml").touch()
    assert web_assets(tmp_path) == {
        "STAR_GAME_WEB": str(tmp_path / "apps/star-game/web/build"),
        "STAR_LINK_WEB": str(tmp_path / "apps/star-link/web/build"),
    }


@pytest.mark.parametrize("deployment", ["harbor", "gateway", "directory"])
def test_process_handoff_preserves_explicit_paths_and_arguments(tmp_path, monkeypatch, deployment):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "pnpm-workspace.yaml").touch()
    monkeypatch.setenv("STAR_GAME_WEB", "custom game")
    monkeypatch.delenv("STAR_LINK_WEB", raising=False)
    argv = ["star-launcher", "up", deployment, "--data", "two words"]
    monkeypatch.setattr(sys, "argv", argv)
    calls = []

    def record(program, arguments, env):
        # Never retain inherited credentials, even for a failed assertion.
        calls.append((program, arguments, env.get("STAR_GAME_WEB"), env.get("STAR_LINK_WEB")))

    monkeypatch.setattr(os, "execve", record)
    main()
    (call,) = calls
    assert call == (
        sys.executable,
        [sys.executable, "-u", "-m", *command(argv[1:])],
        "custom game",
        str(tmp_path / "apps/star-link/web/build") if deployment == "harbor" else None,
    )
