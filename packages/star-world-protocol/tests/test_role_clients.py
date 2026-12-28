"""The transport has one wire implementation for all three client roles."""

import pytest
from pydantic import ValidationError
from star_world_protocol import (
    SUBPROTOCOL,
    AgentClient,
    Client,
    Endpoint,
    HumanClient,
    WorldClient,
    quic,
)


@pytest.mark.parametrize("role", [HumanClient, AgentClient, WorldClient])
@pytest.mark.parametrize(
    ("protocol", "encoding"), [(quic.INTERACTION, "json1"), (quic.INTERACTION_PB1, "pb1")]
)
def test_fresh_quic_client_uses_declared_role_and_encoding(role, protocol, encoding):
    endpoint = Endpoint(host="localhost", port=8472, protocol=protocol)
    client = role(endpoint=endpoint, identity="guest", token="never-in-repr")
    assert "never-in-repr" not in repr(client)
    peer = client.connect()
    assert peer is not client.connect()
    assert isinstance(peer, quic.Client)
    assert peer.info["type"] == role.__name__.removesuffix("Client").lower()
    assert peer.binding.encoding.value == encoding
    membership = quic.Membership("hello")
    if role is WorldClient:
        assert client.connect(membership=membership).membership is membership
    else:
        with pytest.raises(ValueError):
            client.connect(membership=membership)


def test_ws_keeps_original_handshake_and_path():
    address = Endpoint(host="::1", port=8000, protocol=SUBPROTOCOL, path="/swp", secure=True)
    client = HumanClient(endpoint=address, identity="guest", token="key")
    peer = client.connect()
    assert isinstance(peer, Client)
    assert peer.uri == "wss://[::1]:8000/swp"
    with pytest.raises(ValueError):
        client.connect(membership=quic.Membership("hello"))


@pytest.mark.parametrize(
    "changes",
    [
        {"protocol": quic.OBSERVABILITY},
        {"protocol": "other"},
        {"port": True},
        {"port": 0},
        {"path": "/swp"},
        {"host": "user@host"},
        {"host": "a/b"},
        {"protocol": SUBPROTOCOL, "path": "/swp?token=secret"},
        {"protocol": SUBPROTOCOL},
    ],
)
def test_bad_or_ambiguous_address_fails_before_dialing(changes):
    values = dict(host="localhost", port=8000, protocol=quic.INTERACTION)
    with pytest.raises(ValidationError):
        Endpoint.model_validate(values | changes)
