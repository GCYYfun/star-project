"""Reject incomplete deployments before allocating resources."""

import pytest
from star_gateway import Settings, serve
from star_gateway.__main__ import run


def peer(identity, *targets, binding="ws"):
    return dict(
        identity=identity, binding=binding, token_env=identity.upper(), targets=list(targets)
    )


@pytest.mark.parametrize(
    ("config", "message"),
    [
        ({}, "No gateway listeners"),
        (dict(websocket=0), "credentials"),
        (dict(http=1234, websocket=1234), "TCP"),
        (
            dict(interaction=5678, observation=5678, observer=[dict(identity="a", token_env="A")]),
            "UDP",
        ),
        (dict(websocket=0, peer=[peer("router")]), "Reserved"),
        (dict(websocket=0, peer=[peer("a"), peer("a")]), "duplicate peer"),
        (dict(websocket=0, peer=[peer("a", "b")]), "Unknown target"),
        (dict(websocket=0, peer=[peer("a", "b"), peer("b")]), "reverse route"),
        (dict(observation=0), "observer credentials"),
        (dict(observation=0, observer=[dict(identity="collector", token_env="X")]), "Reserved"),
        (
            dict(
                observation=0,
                observer=[
                    dict(identity="a", token_env="A", write=["station"]),
                    dict(identity="b", token_env="B", runtimes=["station"]),
                ],
            ),
            "one owner",
        ),
        (
            dict(websocket=0, interaction=0, peer=[peer("a"), peer("a", binding="quic")]),
            "independent",
        ),
        (
            dict(websocket=0, peer=[peer("a") | {"token_env": "STAR_GATEWAY_ADMIN_TOKEN"}]),
            "independent",
        ),
        (dict(http=0, model=[dict(name="default", provider="echo")]), "reserved"),
        (dict(http=0, model=[dict(name="a", provider="echo")] * 2), "Duplicate public"),
        (dict(http=0, model=[dict(name="a", provider="echo")], default_model="b"), "default model"),
    ],
)
def test_reject_invalid_topology(config, message):
    with pytest.raises(ValueError, match=message):
        Settings(**config).check()


async def test_preflight_without_secrets_or_tls(tmp_path, monkeypatch, capsys):
    path = tmp_path / "sample.toml"
    path.write_text(
        'http = 8300\ninteraction = 8300\n[[peer]]\nidentity = "ac"\n'
        'binding = "quic"\ntoken_env = "NO_TOKEN"\ntargets = []\n'
    )
    monkeypatch.delenv("STAR_GATEWAY_TOKEN", raising=False)
    await run(path, check=True)
    assert capsys.readouterr().out.strip() == "Gateway configuration OK"
    assert list(tmp_path.iterdir()) == [path]


async def test_recheck_topology_on_serve(tmp_path, monkeypatch):
    settings = Settings(http=0, interaction=0, peer=[peer("a", binding="quic")])
    settings.check()
    settings.peer[0].targets.append("missing")
    monkeypatch.delenv("STAR_GATEWAY_TOKEN", raising=False)
    with pytest.raises(ValueError, match="Unknown target"):
        async with serve(settings, tmp_path):
            pytest.fail("invalid topology was published")
    assert not list(tmp_path.iterdir())
