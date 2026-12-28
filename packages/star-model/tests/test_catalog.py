"""Public aliases isolate a model choice from the private upstream routing data."""

import pytest
from star_model import Echo, Model, ModelCatalog, ModelRoute, Request, UnknownModel


def test_deployment_is_a_snapshot_and_never_rewrites_the_callers_request():
    model = Model(Echo())
    book = [ModelRoute("local", model), ModelRoute("private", model, target="remote-name")]
    catalog = ModelCatalog(book, default="private")
    book.clear()
    request = Request.prompt("hello")
    selected, upstream = catalog.select(request)
    assert selected is model
    assert request.model == "default" and upstream.model == "remote-name"
    assert "remote-name" not in repr(catalog.default)
    assert catalog.resolve("local").target == "default"
    assert [e.name for e in catalog] == ["local", "private"]
    with pytest.raises(UnknownModel):
        catalog.resolve("remote-name")


def test_deployment_rejects_duplicate_ambiguous_and_unknown_names():
    model = Model(Echo())
    route = ModelRoute("one", model)
    with pytest.raises(ValueError):
        ModelCatalog([route, route], default="one")
    with pytest.raises(ValueError):
        ModelCatalog([route], default="two")
    for name in ("default", " ", "a/b", "a?b"):
        with pytest.raises(ValueError):
            ModelRoute(name, model)
