"""Native Star HTTP binding stays independent of the server implementation."""

import pytest
from aiohttp import ClientSession
from star_model import ModelError, StarDecisions, StarLanguage, star_api


async def test_native_binding_credentials_and_decision_opt_in():
    async with ClientSession() as session:
        base = "https://example.invalid/tenant"
        model = star_api(session, base + "/", token="do-not-log", model="guide")
        assert "do-not-log" not in repr(model)
        assert isinstance(model.provider, StarLanguage)
        assert model.provider.endpoint == base + "/star/v1/generate"
        assert model.provider.default_model == "guide"
        with pytest.raises(ModelError, match="decision_provider_unavailable"):
            _ = model.decision_model
        both = star_api(session, base, token="another-key", decisions=True)
        assert isinstance(both.decisions, StarDecisions)
        assert both.decisions.endpoint == base + "/star/v1/decide"


@pytest.mark.parametrize(
    "base",
    [
        "http://example.invalid",
        "file:///tmp/output",
        "https://secret@host",
        "https://host/?k=x",
        "https://host/#fragment",
    ],
)
async def test_unsafe_base_address_is_not_used(base):
    async with ClientSession() as session:
        with pytest.raises(ValueError):
            star_api(session, base, token="key")
