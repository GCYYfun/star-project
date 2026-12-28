"""A bound port alone is not evidence that the deployment can answer players."""

import asyncio
from contextlib import closing

import pytest
from aiohttp import ClientSession, CookieJar
from star_game import Player
from star_harbor.network import connected, network
from star_harbor.service import serve
from star_harbor.society import Society
from star_link import Contacts
from star_model import Echo, Model

from tests.harbor_session import join, walk_to


async def test_readiness_tracks_reconnections_and_shutdown(tmp_path):
    with closing(Society(tmp_path, Model(Echo()), 0, 10)) as society:
        async with (
            asyncio.timeout(45),
            network(tmp_path, society=society, quic_port=0, quic_encoding="pb1") as url,
            ClientSession(cookie_jar=CookieJar(unsafe=True)) as http,
        ):

            async def ready(expected):
                async with http.get(
                    url.replace("ws:", "http:").removesuffix("/swp") + "/readyz"
                ) as result:
                    assert result.status == (200 if expected else 503)
                    assert await result.json() == {"ready": expected}

            await ready(False)
            peers = society.peers
            async with connected(society, url):
                await ready(True)
                async with await join(url, http) as peer:
                    player = Player(peer)
                    await player.join("岛民")
                    for router, clients in [
                        (peers.router, peers.clients),
                        (peers.quic_router, peers.fast_clients),
                    ]:
                        first = clients["keeper"]
                        async with asyncio.TaskGroup() as tasks:
                            tasks.create_task(peers.unavailable.wait())
                            await router.disconnect("keeper")
                            await first.wait_closed()
                        await peers.ready.wait()
                        assert clients["keeper"] is not first
                        await ready(True)
                    assert len((await player.look()).actors) == 3
                    await walk_to(peer, "keeper")
                    await Contacts(peer).meet("keeper")
                    assert (await Contacts(peer).history("keeper")).lines
            await ready(False)
            assert not peers.clients and not peers.fast_clients


@pytest.mark.parametrize(
    ("port", "interval"), [(0, 3), (65535, 2), (1, float("inf")), (1234, float("nan"))]
)
async def test_validate_parameters_before_creating_a_save(tmp_path, port, interval):
    folder = tmp_path / "unopened"
    with pytest.raises(ValueError):
        await serve(folder, port, interval)
    assert not folder.exists()


def test_admission_error_does_not_mutate_existing_storage(tmp_path, monkeypatch):
    path = tmp_path / "bad.toml"
    path.write_text(
        '[[peer]]\nidentity="test"\ntoken_env="NOT_SET"\nrole="agent"\ntargets=["world"]'
    )
    monkeypatch.delenv("NOT_SET", raising=False)
    with pytest.raises(ValueError, match="NOT_SET"):
        Society(tmp_path, Model(Echo()), 0, 10, peers=path)
    assert not (tmp_path / "space.sqlite").exists()
