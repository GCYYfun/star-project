"""Exercise real sockets with no game, example or model-service dependency."""

import asyncio
from contextlib import asynccontextmanager

import pytest
from aiohttp import ClientSession, WSServerHandshakeError
from star_gateway import Settings, serve
from star_world_protocol import (
    SUBPROTOCOL,
    DeliveryError,
    Event,
    SWPClient,
    Tool,
    quic,
)

ADMIN = {"Authorization": "Bearer manager"}
TOOL = {
    "name": "measure",
    "revision": "1",
    "description": "Read the instrument.",
    "input_schema": {"type": "object", "additionalProperties": False},
}
EVENT = {"name": "signal", "revision": "1", "description": "Notify the other peer."}
EVENTS = [Event(dict(EVENT, direction=d)) for d in ("emits", "accepts")]


def settings(mode, **options):
    binding = "ws" if mode == "ws" else "quic"
    return Settings(
        websocket=0 if mode == "ws" else None,
        interaction=0 if mode != "ws" else None,
        interaction_encoding="json1" if mode == "ws" else mode,
        peer=[
            {
                "identity": name,
                "binding": binding,
                "token_env": name.upper(),
                "targets": targets,
                "accepts_dynamic": name != "private",
            }
            for name, targets in [("meter", ["private"]), ("other", []), ("private", ["meter"])]
        ],
        control={"port": 0, "limit": 2, "max_ttl": 60, "ticket_ttl": 4},
        **options,
    )


@pytest.fixture(autouse=True)
def credentials(monkeypatch):
    monkeypatch.setenv("STAR_GATEWAY_ADMIN_TOKEN", "manager")
    monkeypatch.setenv("STAR_GATEWAY_TOKEN", "model")
    for name in ["METER", "OTHER", "PRIVATE"]:
        monkeypatch.setenv(name, "key-" + name.lower())


@asynccontextmanager
async def running(config, tmp_path):
    async with (
        asyncio.timeout(15),
        serve(config, tmp_path) as ports,
        ClientSession(f"http://127.0.0.1:{ports['control']}", headers=ADMIN) as http,
    ):
        yield ports, http


def connect(mode, ports, folder, name, token, **kwargs):
    if mode == "ws":
        return SWPClient(f"ws://127.0.0.1:{ports['ws']}/swp", identity=name, token=token, **kwargs)
    address = quic.Target("127.0.0.1", ports["quic"], folder / "localhost.crt")
    return quic.Client(address, identity=name, token=token, encoding=mode, **kwargs)


async def issued(http, url, body=None):
    async with http.post(url, json=body) as response:
        assert response.status == 201
        assert response.headers["Cache-Control"] == "no-store"
        return await response.json()


async def state(http, url):
    async with http.get(url) as response:
        assert response.status == 200
        result = await response.json()
        assert "token" not in result
        return result["state"]


@pytest.mark.parametrize("mode", ["ws", "json1", "pb1"])
async def test_dynamic_round_trip_and_recovery(tmp_path, mode):
    binding = "ws" if mode == "ws" else "quic"
    root = f"/gateway/v1/{binding}/sessions"
    invocations = []

    async def read(ctx, _):
        invocations.append(ctx.sender)
        await ctx.accepted("observing")
        return {"text": "clear"}

    async with running(settings(mode), tmp_path) as (ports, http):

        def peer(name, token, **kwargs):
            return connect(mode, ports, tmp_path, name, token, events=EVENTS, **kwargs)

        async with (
            peer("meter", "key-meter", tools=[Tool(TOOL, read)]) as meter,
            peer("private", "key-private") as private,
            peer("other", "key-other") as other,
        ):
            assert (await private.list_capabilities("meter"))["tools"] == [TOOL]
            async with http.get("/gateway/v1/status") as res:
                info = (await res.json())["bindings"][binding]
                assert info["services"] == {"meter": True, "other": True}
                assert (
                    info["protocol"]
                    == {
                        "ws": SUBPROTOCOL,
                        "json1": quic.INTERACTION,
                        "pb1": quic.INTERACTION_PB1,
                    }[mode]
                )
            first = await issued(http, root, {"targets": ["meter"], "ttl": 30})
            assert first["endpoint"]["port"] == ports[binding]
            assert first["ticket_expires_at"] < first["expires_at"]
            name = first["peer_id"]
            session = root + "/" + name
            assert await state(http, session) == "pending"
            second = await issued(http, session + "/tickets")
            assert second["peer_id"] == name and first["token"] != second["token"]
            for identity, token in [(name, first["token"]), ("wrong-name", second["token"])]:
                with pytest.raises(DeliveryError):
                    async with peer(identity, token):
                        pytest.fail("stale ticket or wrong name accepted")

            async with peer(name, second["token"]) as visitor:
                assert await state(http, session) == "connected"
                async with http.post(session + "/tickets") as rejected:
                    assert rejected.status == 409
                assert (await visitor.list_capabilities("meter"))["tools"] == [TOOL]
                for source, target in [(visitor, "other"), (visitor, "private"), (other, name)]:
                    with pytest.raises(DeliveryError):
                        await source.list_capabilities(target)
                    assert (await visitor.list_capabilities("meter"))["tools"] == [TOOL]

                await visitor.emit_event("meter", "signal", "1", {"text": "query"})
                notice = await meter.next_event()
                assert notice.sender == name
                await meter.emit_event(name, "signal", "1", {"text": "reply"})
                assert (await visitor.next_event()).content["data"] == {"text": "reply"}
                result = await visitor.call("meter", "measure", "1", "read", {}, action_id="a")
                assert result["status"] == "completed" and result["data"] == {"text": "clear"}

            assert await state(http, session) == "disconnected"
            with pytest.raises(DeliveryError):
                async with peer(name, second["token"]):
                    pytest.fail("used ticket was valid after disconnect")
            again = await issued(http, session + "/tickets")
            async with peer(name, again["token"]) as visitor:
                replay = await visitor.call("meter", "measure", "1", "read", {}, action_id="a")
                assert replay == result and invocations == [name]
                async with http.post(session + "/renew", json={"ttl": 60}) as renewal:
                    data = await renewal.json()
                    assert data["expires_at"] > first["expires_at"] and "token" not in data
                async with http.delete(session) as deleted:
                    assert deleted.status == 204
                await visitor.wait_closed()
            with pytest.raises(DeliveryError):
                await meter.list_capabilities(name)
            async with http.post(session + "/tickets") as missing:
                assert missing.status == 404
            async with http.delete(session) as repeated:
                assert repeated.status == 204


async def test_websocket_reader_failure_releases_session(tmp_path, monkeypatch):
    failed = asyncio.Event()

    async def fail():
        failed.set()
        raise RuntimeError("reader failed")

    async with running(settings("ws"), tmp_path) as (ports, http):
        root = "/gateway/v1/ws/sessions"
        entry = await issued(http, root, {"targets": ["meter"], "ttl": 30})
        name = entry["peer_id"]
        client = connect("ws", ports, tmp_path, name, entry["token"])
        monkeypatch.setattr(client, "_read", fail)
        with pytest.raises(RuntimeError, match="reader failed"):
            async with client:
                await failed.wait()
        assert client.closed and client._session.closed
        assert await state(http, root + "/" + name) == "disconnected"


@pytest.mark.parametrize("mode", ["ws", "json1", "pb1"])
async def test_expired_lease_disconnects_idle_peer(tmp_path, mode):
    binding = "ws" if mode == "ws" else "quic"
    root = f"/gateway/v1/{binding}/sessions"
    async with running(settings(mode), tmp_path) as (ports, http):
        entry = await issued(http, root, {"targets": ["meter"], "ttl": 1})
        assert entry["ticket_expires_at"] == entry["expires_at"]
        name = entry["peer_id"]
        async with connect(mode, ports, tmp_path, name, entry["token"]) as idle:
            await asyncio.wait_for(idle.wait_closed(), 3)
        async with http.post(root + "/" + name + "/renew", json={"ttl": 30}) as response:
            assert response.status == 404


async def test_admission_validation_permissions_and_limits(tmp_path):
    root = "/gateway/v1/ws/sessions"
    valid = {"targets": ["meter"], "ttl": 30}
    async with running(settings("ws", http=0), tmp_path) as (ports, http):
        for headers, status in [
            ({"Authorization": "Bearer model"}, 401),
            ({"Authorization": "Bearer key-meter"}, 401),
            ({"Origin": "http://127.0.0.1"}, 403),
        ]:
            async with http.post(root, headers=headers, json=valid) as response:
                assert response.status == status
        async with ClientSession(headers=ADMIN) as stranger:
            async with stranger.post(
                f"http://127.0.0.1:{ports['http']}/star/v1/generate", json={}
            ) as response:
                assert response.status == 401

        for extra, denied in [
            ({"targets": ["private"]}, 403),
            ({"targets": ["meter", "unknown"]}, 403),
            ({"targets": []}, 400),
            ({"peer_id": "meter"}, 400),
            ({"ttl": 61}, 400),
            ({"ttl": True}, 400),
        ]:
            async with http.post(root, json=valid | extra) as response:
                assert response.status == denied
        async with http.post(
            root,
            data=b'{"targets":["meter"],"ttl":1,"ttl":10}',
            headers={"Content-Type": "application/json"},
        ) as response:
            assert response.status == 400

        one = await issued(http, root, valid)
        two = await issued(http, root, valid)
        async with http.post(root, json=valid) as full:
            assert full.status == 429
        async with (
            connect("ws", ports, tmp_path, one["peer_id"], one["token"]) as caller,
            connect("ws", ports, tmp_path, two["peer_id"], two["token"]),
        ):
            with pytest.raises(DeliveryError):
                await caller.list_capabilities(two["peer_id"])
        async with http.delete(root + "/" + one["peer_id"]) as deleted:
            assert deleted.status == 204
        fresh = await issued(http, root, valid)
        assert fresh["peer_id"] != one["peer_id"]


async def test_ticket_timeout_is_distinct_from_lease_and_restart(tmp_path):
    config = settings("ws")
    config.control.ticket_ttl = 1
    root = "/gateway/v1/ws/sessions"
    async with running(config, tmp_path) as (ports, http):
        spec = await issued(http, root, {"targets": ["other"], "ttl": 30})
        identity = spec["peer_id"]
        session = f"{root}/{identity}"
        await asyncio.sleep(1.05)
        with pytest.raises(DeliveryError):
            async with connect("ws", ports, tmp_path, identity, spec["token"]):
                pytest.fail("expired ticket accepted")
        assert await state(http, session) == "disconnected"
        unspent = await issued(http, session + "/tickets")
    async with running(config, tmp_path) as (ports, http):
        async with http.get(session) as missing:
            assert missing.status == 404
        with pytest.raises(DeliveryError):
            async with connect("ws", ports, tmp_path, identity, unspent["token"]):
                pytest.fail("restart revived grant")


async def test_control_is_opt_in_and_uses_a_dedicated_secret(tmp_path, monkeypatch):
    for value in ("model", "key-meter"):
        monkeypatch.setenv("STAR_GATEWAY_ADMIN_TOKEN", value)
        with pytest.raises(ValueError, match="independent"):
            async with serve(settings("ws", http=0), tmp_path):
                pytest.fail("shared management secret")

    config = settings("ws")
    config.control = None
    with pytest.raises(ValueError, match="control"):
        async with serve(config, tmp_path):
            pytest.fail("dynamic admission enabled without control")


async def test_browser_origin_and_concurrent_ticket_use(tmp_path):
    origin = "http://127.0.0.1:5100"
    config = settings("ws", websocket_origins=[origin])
    async with running(config, tmp_path) as (ports, http):
        entry = await issued(http, "/gateway/v1/ws/sessions", {"targets": ["meter"], "ttl": 30})
        assert entry["endpoint"]["path"] == "/swp"

        def attempt(site):
            return connect("ws", ports, tmp_path, entry["peer_id"], entry["token"], origin=site)

        with pytest.raises(WSServerHandshakeError) as denied:
            async with attempt("http://127.0.0.1:5101"):
                pytest.fail("untrusted browser origin")
        assert denied.value.status == 403
        finished = asyncio.Event()

        async def compete():
            try:
                async with attempt(origin):
                    await finished.wait()
                    return True
            except DeliveryError:
                finished.set()
                return False

        assert sorted(await asyncio.gather(compete(), compete())) == [False, True]
