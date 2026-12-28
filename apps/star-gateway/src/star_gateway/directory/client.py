"""Trusted launcher interface to the local HTTP administration and ticket endpoint."""

from aiohttp import ClientSession


class DirectoryError(Exception):
    def __init__(self, status: int, code: str):
        self.status = status
        self.code = code
        super().__init__(code)


class DirectoryClient:
    """Caller owns the HTTP session. Pass the controller token only to ticket()."""

    def __init__(self, session: ClientSession, port: int):
        self._http = session
        self._base = f"http://127.0.0.1:{port}/directory/v1"

    async def _request(self, method, path, token, body=None):
        async with self._http.request(
            method,
            self._base + path,
            json=body,
            headers={"Authorization": f"Bearer {token}"},
            allow_redirects=False,
            timeout=12,
        ) as response:
            data = await response.json()
            if response.status not in (200, 201):
                raise DirectoryError(response.status, data["error"]["code"])
            return data

    async def register(
        self,
        admin: str,
        *,
        owner_id: str,
        name: str,
        scopes: list[str],
        modules: list[str] | None = None,
    ) -> dict:
        body = {"owner_id": owner_id, "name": name, "scopes": scopes}
        if modules is not None:
            body["modules"] = modules
        return await self._request("POST", "/characters", admin, body)

    async def describe(self, admin: str, subject: str):
        return await self._request("GET", f"/characters/{subject}", admin)

    async def grant(
        self,
        admin: str,
        subject: str,
        *,
        generation: int,
        owner_id: str,
        scopes: list[str],
        modules: list[str] | None = None,
    ) -> dict:
        body = {"generation": generation, "owner_id": owner_id, "scopes": scopes}
        if modules is not None:
            body["modules"] = modules
        return await self._request("PUT", f"/characters/{subject}/controller", admin, body)

    async def revoke(self, admin: str, subject: str, *, generation: int):
        return await self._request(
            "POST", f"/characters/{subject}/revoke", admin, {"generation": generation}
        )

    async def ticket(self, controller: str, binding: str):
        return await self._request("POST", "/sessions", controller, {"binding": binding})
