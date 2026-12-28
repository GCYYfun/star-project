"""Close the upstream at client disconnect and reject ambiguous input before dispatch."""

import asyncio
from io import BytesIO

import pytest
from aiohttp import ClientSession
from aiohttp.test_utils import TestClient, TestServer
from star_gateway import HTTP, gateway, model_app
from star_model import Echo, Model, Request

HEADERS = {"Authorization": "Bearer test"}
ROUTE = "/star/v1/generate"


@pytest.mark.parametrize("stream", [False, True])
async def test_disconnect_releases_in_flight_provider_and_slot(stream):
    running = asyncio.Event()
    closed = asyncio.Event()
    reports = []

    class Slow:
        async def stream(self, request):
            if request.model == "next":
                yield "ok"
                return
            try:
                running.set()
                if stream:
                    yield "first"
                await asyncio.Future()
            finally:
                closed.set()

    app = model_app(Model(Slow(), observe=reports.append), token="test", concurrency=1, deadline=60)
    async with asyncio.timeout(8), gateway(api=HTTP(app, 0)) as ports, ClientSession() as client:
        url = f"http://127.0.0.1:{ports['api']}" + ROUTE
        payload = Request.prompt("demo").model_dump(mode="json")
        task = asyncio.create_task(
            client.post(url, headers=HEADERS, json={**payload, "stream": stream})
        )
        await running.wait()
        if stream:
            response = await task
            assert b"first" in await response.content.readline()
            response.close()
        else:
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        await closed.wait()
        async with client.post(url, headers=HEADERS, json={**payload, "model": "next"}) as later:
            assert later.status == 200
        assert [r.status for r in reports] == ["cancelled", "completed"]


async def test_duplicate_json_and_large_bodies_have_dialect_errors_and_no_model_call():
    reports = []

    app = model_app(Model(Echo(), observe=reports.append), token="test")
    async with TestClient(TestServer(app)) as client:
        for raw, status in [
            (b'{"model":"a","model":"b","input":"call"}', 400),
            (b'{"model":"a","input":"' + b"x" * (1 << 20) + b'"}', 413),
        ]:
            async with client.post("/v1/responses", headers=HEADERS, data=BytesIO(raw)) as response:
                assert response.status == status
                assert "error" in await response.json()
    assert not reports
