"""Use public administrative HTTP, SWP and Star Game clients against actual sockets."""

import asyncio
import json
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from aiohttp import ClientSession
from jsonschema import Draft202012Validator
from star_game import Player, Use, Walk
from star_game.node import serve
from star_game.node.export import catalogs
from star_gateway.directory import Authority, Denied, DirectoryClient, DirectoryError, storage
from star_gateway.directory.contracts import ATTACH, DETACH, RENEW, Attach, Detach, Renew
from star_world_protocol import ActionError, DeliveryError, RemoteError, catalog_schema

from examples.directory_agent import connection

RIGHTS = ["scene", "walk", "use"]
ACTIVATE = Attach(profile="1", modules=["scene", "direct"], required=["scene"])
BINDINGS = ["ws", "json1", "pb1"]
APPS = Path(__file__).resolve().parents[1] / "apps"
CONTRACTS = {
    "directory": APPS / "star-gateway/contracts/ac/1/directory.json",
    "world": APPS / "star-game/contracts/ac/1/world.json",
}


@asynccontextmanager
async def running(folder: Path, ttl=60):
    admin = secrets.token_urlsafe()
    async with (
        asyncio.timeout(30),
        serve(folder / "directory.db", admin, ttl=ttl) as ports,
        ClientSession() as http,
    ):
        yield DirectoryClient(http, ports["control"]), admin, folder / "tls" / "localhost.crt"


async def provision(client, admin, scopes=RIGHTS):
    person = dict(owner_id="crew", scopes=scopes)
    entry = await client.register(admin, name="云杉", **person)
    assert entry["epoch"] == entry["generation"] == 0
    return await client.grant(admin, entry["subject_id"], generation=0, **person)


async def activate(peer, action_id=None):
    return await ATTACH.invoke(peer, "directory", ACTIVATE, intent="attach", action_id=action_id)


async def enter(peer, ticket):
    active = await activate(peer)
    if ticket["binding"] == "quic":
        await peer.join("world")
    player = Player(peer)
    await player.join(active.name)
    return active, player


@pytest.mark.parametrize("mode", BINDINGS)
async def test_activation_replay_release_and_recovery(tmp_path, mode):
    async with running(tmp_path) as (client, admin, cert):
        grant = await provision(client, admin)
        controller = grant["controller_token"]
        subject = grant["subject_id"]
        ticket = await client.ticket(controller, mode)
        assert "subject_id" not in ticket and controller not in json.dumps(ticket)
        assert (await client.describe(admin, subject))["state"] == "pending"
        with pytest.raises(DirectoryError, match="controller_busy"):
            await client.ticket(controller, "ws")
        async with connection(ticket, cert) as peer:
            assert (await client.describe(admin, subject))["state"] == "connected"
            for name, spec in catalogs().items():
                assert spec == json.loads(CONTRACTS[name].read_text())
                Draft202012Validator(catalog_schema()).validate(spec)
                assert await peer.list_capabilities(name) == spec
            if mode == "ws":
                with pytest.raises(DeliveryError):
                    await Player(peer).join("云杉")
            else:
                with pytest.raises(RemoteError):
                    await peer.join("world")
            with pytest.raises(ActionError, match="missing_module"):
                await ATTACH.invoke(
                    peer,
                    "directory",
                    Attach(profile="1", modules=["scene", "direct"], required=["direct"]),
                    intent="require direct messages",
                )
            assert (await client.describe(admin, subject))["epoch"] == 0
            active = await activate(peer, action_id="login")
            assert active.subject_id == subject and active.epoch == 1
            assert active.enabled == ["scene"] and active.missing == ["direct"]
            assert active.renew_at < active.expires_at
            assert await activate(peer, action_id="login") == active
            with pytest.raises(ActionError, match="already_attached"):
                await activate(peer)
            with pytest.raises(ActionError, match="stale_epoch"):
                await RENEW.invoke(peer, "directory", Renew(epoch=2), intent="renew")
            renewed = await RENEW.invoke(peer, "directory", Renew(epoch=1), intent="renew")
            assert renewed.expires_at > active.expires_at
            if mode != "ws":
                await peer.join("world")
            with pytest.raises(ActionError, match="unapproved_name"):
                await Player(peer).join("冒用名字")
            await Player(peer).join(active.name)
            first = await peer.call("world", "world.sense", "1", "sense", {}, action_id="private")
            assert first["status"] == "completed"
            assert subject not in json.dumps(first) and ticket["peer_id"] not in json.dumps(first)
            with pytest.raises(ActionError, match="stale_epoch"):
                await DETACH.invoke(peer, "directory", Detach(epoch=2), intent="leave")
            result = await DETACH.invoke(
                peer, "directory", Detach(epoch=1), intent="leave", action_id="end"
            )
            assert result.text == "released"
            assert (
                await DETACH.invoke(
                    peer, "directory", Detach(epoch=1), intent="leave", action_id="end"
                )
                == result
            )
            # Ask for the exact same private receipt, from the very same still-open socket.
            try:
                replay = await peer.call(
                    "world", "world.sense", "1", "sense", {}, action_id="private"
                )
            except DeliveryError:
                assert mode == "ws"
            else:
                assert replay["status"] == "rejected" and "pack" not in replay["data"]
            with pytest.raises((DeliveryError, ActionError)):
                await Player(peer).walk(Walk(target="pine"))
            with pytest.raises((DeliveryError, ActionError)):
                await activate(peer, action_id="login")
            fresh = await client.ticket(controller, mode)
            await asyncio.wait_for(peer.wait_closed(), 3)
        assert fresh["peer_id"] != ticket["peer_id"]
        with pytest.raises(DeliveryError):
            async with connection(ticket, cert):
                pytest.fail("old ticket was accepted")
        async with connection(fresh, cert) as peer:
            current, player = await enter(peer, fresh)
            assert current.subject_id == subject and current.epoch == 2
            assert (await player.sense()).self_id != first["data"]["self_id"]
            with pytest.raises(ActionError, match="stale_epoch"):
                await RENEW.invoke(peer, "directory", Renew(epoch=1), intent="late")


async def test_same_name_different_subjects_and_authority(tmp_path):
    async with running(tmp_path) as (client, admin, cert):
        a = await provision(client, admin)
        b = await provision(client, admin, scopes=["scene"])
        first = await client.ticket(a["controller_token"], "ws")
        other = await client.ticket(b["controller_token"], "pb1")
        async with connection(first, cert) as left, connection(other, cert) as right:
            account, player = await enter(left, first)
            stranger, visitor = await enter(right, other)
            assert account.subject_id != stranger.subject_id and account.name == stranger.name
            view = await player.sense()
            assert len(view.scene.actors) == 2
            their = await visitor.sense()
            assert their.self_id != view.self_id
            assert {p.id for p in their.scene.actors} == {view.self_id, their.self_id}
            assert all(p.role == "agent" and p.name == "云杉" for p in view.scene.actors)
            for forbidden in (
                account.subject_id,
                stranger.subject_id,
                first["peer_id"],
                other["peer_id"],
            ):
                assert forbidden not in view.model_dump_json()
            with pytest.raises(ActionError, match="unknown_actor"):
                await player.walk(Walk(target=stranger.subject_id))
            await player.walk(Walk(target=their.self_id))
            with pytest.raises((ActionError, DeliveryError)):
                await visitor.walk(Walk(target="camp"))
            with pytest.raises((ActionError, DeliveryError)):
                await visitor.use(Use(site="camp", verb="rest"))
            await client.revoke(admin, a["subject_id"], generation=1)
            await asyncio.wait_for(left.wait_closed(), 3)
            assert [p.id for p in (await visitor.sense()).scene.actors] == [their.self_id]


async def test_exclusive_reservation_and_approved_takeover(tmp_path):
    async with running(tmp_path) as (client, admin, cert):
        grant = await provision(client, admin)
        subject, controller = grant["subject_id"], grant["controller_token"]
        results = await asyncio.gather(
            *(client.ticket(controller, mode) for mode in BINDINGS * 3), return_exceptions=True
        )
        tickets = [result for result in results if isinstance(result, dict)]
        assert len(tickets) == 1
        assert sum(isinstance(r, DirectoryError) and r.status == 409 for r in results) == 8

        async with connection(tickets[0], cert) as first:
            original, player = await enter(first, tickets[0])
            before = await player.sense()
            with pytest.raises(DirectoryError, match="controller_busy"):
                await client.ticket(controller, "pb1")
            with pytest.raises(DirectoryError, match="wrong_owner"):
                await client.grant(admin, subject, generation=1, owner_id="outsider", scopes=RIGHTS)
            assert (await client.describe(admin, subject))["state"] == "active"
            rotations = await asyncio.gather(
                *(
                    client.grant(admin, subject, generation=1, owner_id="crew", scopes=["scene"])
                    for _ in range(2)
                ),
                return_exceptions=True,
            )
            assert (
                sum(
                    isinstance(r, DirectoryError) and r.code == "stale_generation"
                    for r in rotations
                )
                == 1
            )
            replacement = next(item for item in rotations if isinstance(item, dict))
            await asyncio.wait_for(first.wait_closed(), 3)
            with pytest.raises(DirectoryError, match="invalid_controller"):
                await client.ticket(controller, "ws")
            fresh = await client.ticket(replacement["controller_token"], "json1")
            async with connection(fresh, cert) as second:
                active, visitor = await enter(second, fresh)
                assert active.subject_id == original.subject_id and active.epoch == 2
                assert active.scopes == ["scene"]
                scene = (await visitor.sense()).scene
                assert len(scene.actors) == 1 and scene.actors[0].id != before.self_id
                with pytest.raises(DirectoryError, match="stale_generation"):
                    await client.revoke(admin, subject, generation=1)
                await client.revoke(admin, subject, generation=2)
                await asyncio.wait_for(second.wait_closed(), 3)
        after = await client.describe(admin, subject)
        assert after["generation"] == 3 and after["state"] == "revoked" and not after["scopes"]
        with pytest.raises(DirectoryError, match="invalid_controller"):
            await client.ticket(replacement["controller_token"], "ws")


async def test_admission_scope_and_credential_isolation(tmp_path):
    async with running(tmp_path) as (client, admin, cert):
        grant = await provision(client, admin, scopes=["scene"])
        subject, controller = grant["subject_id"], grant["controller_token"]
        with pytest.raises(DirectoryError, match="scope_forbidden"):
            await client.grant(admin, subject, generation=1, owner_id="crew", scopes=RIGHTS)
        with pytest.raises(DirectoryError, match="unauthorized"):
            await client.revoke(controller, subject, generation=1)
        with pytest.raises(DirectoryError, match="invalid_controller"):
            await client.ticket(admin, "ws")
        ticket = await client.ticket(controller, "ws")
        with pytest.raises(DirectoryError, match="invalid_controller"):
            await client.ticket(ticket["token"], "pb1")
        with pytest.raises(DirectoryError, match="unauthorized"):
            await client.describe(ticket["token"], subject)
        info = await client.describe(admin, subject)
        assert controller not in json.dumps(info) and "controller_digest" not in info
        await client.revoke(admin, subject, generation=1)
        with pytest.raises(DeliveryError):
            async with connection(ticket, cert):
                pytest.fail("revoked pending ticket was accepted")

    data = (tmp_path / "directory.db").read_bytes()
    for key in (admin, controller, ticket["token"]):
        assert key.encode() not in data


async def test_expiry_and_fresh_instance(tmp_path):
    async with running(tmp_path, ttl=2) as (client, admin, cert):
        grant = await provision(client, admin)
        controller = grant["controller_token"]
        ticket = await client.ticket(controller, "ws")
        async with connection(ticket, cert) as old:
            original, _ = await enter(old, ticket)
            await asyncio.wait_for(old.wait_closed(), 4)
        another = await client.ticket(controller, "pb1")
        async with connection(another, cert) as fresh:
            active, _ = await enter(fresh, another)
            assert active.subject_id == original.subject_id and active.epoch == original.epoch + 1


def test_exclusive_store_and_unrelated_data(tmp_path):
    db_path = tmp_path / "directory.db"
    with storage(db_path):
        with pytest.raises(ValueError, match="already in use"), storage(db_path):
            pytest.fail("two control authorities admitted")
    existing = tmp_path / "harbor.db"
    with sqlite3.connect(existing) as db:
        db.execute("CREATE TABLE saves(name TEXT)")
        db.execute("INSERT INTO saves VALUES('kept')")
    db.close()
    with pytest.raises(ValueError, match="dedicated Directory"), storage(existing):
        pytest.fail("legacy database modified")


async def test_control_http_rejects_identity_injection_and_browser_origins(tmp_path):
    admin = secrets.token_urlsafe()
    async with serve(tmp_path / "directory.db", admin) as ports, ClientSession() as http:
        client = DirectoryClient(http, ports["control"])
        grant = await provision(client, admin)
        controller = grant["controller_token"]
        for value in [
            '{"binding":"ws","binding":"pb1"}',
            '{"binding":"ws","subject_id":"other"}',
            '{"binding":"ws","scopes":["use"]}',
            '{"binding":"ws","epoch":1}',
            '{"binding":"ws","targets":["inbox"]}',
        ]:
            async with http.post(
                f"http://127.0.0.1:{ports['control']}/directory/v1/sessions",
                headers={
                    "Authorization": f"Bearer {controller}",
                    "Content-Type": "application/json",
                },
                data=value,
            ) as response:
                assert response.status == 400 and response.headers["Cache-Control"] == "no-store"
                assert controller not in await response.text()
        async with http.post(
            f"http://127.0.0.1:{ports['control']}/directory/v1/characters",
            headers={"Authorization": f"Bearer {admin}", "Origin": "http://localhost:5173"},
            json={"owner_id": "crew", "name": "云杉", "scopes": ["scene"]},
        ) as response:
            assert response.status == 403
        assert (await client.describe(admin, grant["subject_id"]))["state"] == "offline"


async def test_pending_credentials_do_not_survive_node_restart(tmp_path):
    async with running(tmp_path) as (client, admin, _):
        grant = await provision(client, admin)
        controller = grant["controller_token"]
        ticket = await client.ticket(controller, "ws")
    async with running(tmp_path) as (client, admin, cert):
        assert (await client.describe(admin, grant["subject_id"]))["state"] == "offline"
        fresh = await client.ticket(controller, "ws")
        assert ticket["peer_id"] != fresh["peer_id"]
        with pytest.raises(DeliveryError):
            async with connection(dict(ticket, endpoint=fresh["endpoint"]), cert):
                pytest.fail("previous node's unused ticket was accepted")
        async with connection(fresh, cert) as peer:
            assert (await activate(peer)).epoch == 1


async def test_failed_action_cannot_consume_an_epoch_or_extend_authority(tmp_path, monkeypatch):
    def fail_after(method):
        def fail(*args):
            method(*args)
            raise Denied("injected_failure")

        return fail

    async with running(tmp_path, ttl=3) as (client, admin, cert):
        grant = await provision(client, admin)
        ticket = await client.ticket(grant["controller_token"], "ws")
        async with connection(ticket, cert) as peer:
            with monkeypatch.context() as patch:
                patch.setattr(Authority, "activate", fail_after(Authority.activate))
                with pytest.raises(ActionError, match="injected_failure"):
                    await activate(peer, "failed")
            assert (await client.describe(admin, grant["subject_id"]))["epoch"] == 0
            active = await activate(peer)
            assert active.epoch == 1
            await asyncio.sleep(max(0, active.renew_at / 1000 - time.time()))
            with monkeypatch.context() as patch:
                patch.setattr(Authority, "renew", fail_after(Authority.renew))
                with pytest.raises(ActionError, match="injected_failure"):
                    await RENEW.invoke(peer, "directory", Renew(epoch=1), intent="renew")
            await asyncio.sleep(max(0, active.expires_at / 1000 - time.time() + 0.05))
            assert (await client.describe(admin, grant["subject_id"]))["state"] == "offline"
            await asyncio.wait_for(peer.wait_closed(), 2)


async def test_missing_admin_secret_has_no_startup_side_effects(tmp_path):
    with pytest.raises(ValueError, match="STAR_DIRECTORY_ADMIN_TOKEN"):
        async with serve(tmp_path / "directory.db", ""):
            pytest.fail("administration started without credentials")
    assert not list(tmp_path.iterdir())
