"""Local composition root. Libraries know neither ports nor file locations."""

import asyncio
import logging
import math
import os
import secrets
from contextlib import nullcontext
from pathlib import Path

from aiohttp import ClientSession
from dotenv import dotenv_values
from star_gateway import listen, model_app
from star_model import (
    ChatCompletions,
    Echo,
    Model,
    ModelCatalog,
    ModelRoute,
    OpenAIDecisions,
    OpenAIResponses,
    Registry,
    Report,
)
from star_world_protocol import ActionError

from .network import connected, network
from .profile import ProfileOptions
from .society import Society


def website(variable: str) -> Path | None:
    if path := os.getenv(variable):
        directory = Path(path)
        if (directory / "index.html").is_file():
            return directory
    return None


def observe_model(report: Report):
    usage = report.usage.model_dump(exclude_none=True) if report.usage else None
    logging.getLogger("star_model.calls").info(
        "model=%s domain=%s status=%s seconds=%.2f usage=%s",
        report.provider,
        report.domain,
        report.status,
        report.elapsed,
        usage,
    )


def select_model(
    session: ClientSession, *, use_openai: bool = False, openai_env: Path | None = None
) -> tuple[Model, str]:
    if use_openai or openai_env is not None:
        if openai_env is not None:
            if not openai_env.is_file():
                raise ValueError("OpenAI 密钥文件不存在")
            key = dotenv_values(openai_env, interpolate=False).get("OPENAI_API_KEY")
        else:
            key = os.getenv("OPENAI_API_KEY")
        if not key:
            raise ValueError("未找到 OPENAI_API_KEY，请检查所选密钥来源")
        upstream = OpenAIResponses(session, key)
        # Never expose paid inference with the well-known offline demo token.
        gateway_token = os.getenv("STAR_GATEWAY_TOKEN") or secrets.token_urlsafe(32)
        if gateway_token in {key, "demo-model"}:
            raise ValueError("STAR_GATEWAY_TOKEN 需要独立设置")
        registry = Registry()
        registry.language(upstream.default_model, upstream)
        registry.decision(OpenAIDecisions.model, OpenAIDecisions(session, key))
        return registry.bind(
            upstream.default_model, decision=OpenAIDecisions.model, observe=observe_model
        ), gateway_token
    endpoint = os.getenv("STAR_CHAT_ENDPOINT")
    if not endpoint:
        return Model(Echo()), "demo-model"
    language = os.getenv("STAR_CHAT_MODEL")
    gateway_token = os.getenv("STAR_GATEWAY_TOKEN")
    upstream_token = os.getenv("STAR_CHAT_TOKEN", "")
    if not language or not gateway_token or gateway_token in (upstream_token, "demo-model"):
        raise ValueError("自定义上游需要设置 STAR_CHAT_MODEL 和独立的 STAR_GATEWAY_TOKEN")
    provider = ChatCompletions(session, endpoint, language, upstream_token)
    return Model(provider, name=language), gateway_token


async def serve(
    folder: Path,
    port: int,
    interval: float,
    *,
    use_openai: bool = False,
    openai_env: Path | None = None,
    peers: Path | None = None,
    ac: ProfileOptions | None = None,
    quic_port: int | None = None,
    quic_encoding: str = "json1",
) -> None:
    if not 1 <= port <= 65534:
        raise ValueError("Hub 端口应在 1 至 65534 之间")
    if quic_port is not None and not 0 <= quic_port <= 65535:
        raise ValueError("QUIC 端口应在 0 至 65535 之间")
    if not math.isfinite(interval) or interval < 1:
        raise ValueError("arrival interval must be at least one second")
    residents = not ac or (ac.residents and not ac.link_only)
    if ac and ac.admin in {
        os.getenv(name) for name in ("STAR_GATEWAY_TOKEN", "STAR_CHAT_TOKEN", "OPENAI_API_KEY")
    }:
        raise ValueError("请单独设置 STAR_DIRECTORY_ADMIN_TOKEN")
    game_site = website("STAR_GAME_WEB") if not ac or not ac.link_only else None
    link_site = website("STAR_LINK_WEB")
    await asyncio.to_thread(folder.mkdir, parents=True, exist_ok=True)
    async with ClientSession() as session:
        model, api_token = (
            select_model(session, use_openai=use_openai, openai_env=openai_env)
            if residents
            else (Model(Echo()), "")
        )
        provider = model.provider
        if isinstance(provider, OpenAIResponses):
            label = f"OpenAI · {provider.default_model}"
            logging.basicConfig(format="%(message)s")
            logging.getLogger("star_model.calls").setLevel(logging.INFO)
        elif isinstance(provider, ChatCompletions):
            label = "Chat Completions"
        else:
            label = "本地演示"
        published = model
        if isinstance(provider, OpenAIResponses):
            name = provider.default_model
            published = ModelCatalog([ModelRoute(name, model, target=name)], default=name)
        society = Society(folder, model, port, interval, peers=peers, ac=ac)
        try:
            async with (
                network(
                    folder,
                    port,
                    website=link_site,
                    game_website=game_site,
                    society=society,
                    quic_port=quic_port,
                    quic_encoding=quic_encoding,
                    model_label=label if residents else "外部 AC",
                    decision_model=OpenAIDecisions.model
                    if isinstance(model.decisions, OpenAIDecisions)
                    else None,
                ) as url,
                listen(model_app(published, token=api_token), port + 1)
                if residents
                else nullcontext(),
                connected(society, url),
            ):
                model_info = (
                    f"  ·  Model http://127.0.0.1:{port + 1}  ·  {label}" if residents else ""
                )
                print(f"Hub {url}{model_info}", flush=True)
                if society.ac:
                    print(
                        f"AC Directory http://127.0.0.1:{society.ac.control_port}/directory/v1",
                        flush=True,
                    )
                if target := society.peers.quic_target:
                    print(
                        f"SWP QUIC 0.4 {quic_encoding} {target.host}:{target.port} · CA {target.ca_file}",
                        flush=True,
                    )
                if game_site:
                    print(f"Star Game http://127.0.0.1:{port}/game/", flush=True)
                if link_site:
                    print(f"Star Link http://127.0.0.1:{port}/", flush=True)
                await asyncio.Event().wait()
        finally:
            society.close()


async def play(port: int):
    """Pair the terminal with a Link identity, without accepting a name as proof."""
    import sys
    from getpass import getpass

    from aiohttp import CookieJar
    from star_game import Player, Reminder, api

    from .access import INBOX
    from .cast import KEEPER
    from .device import device
    from .inbox import PROFILE, ReadProfile

    base = f"http://127.0.0.1:{port}"
    code = (
        await asyncio.to_thread(getpass, "Star Link → 连接设备 → 生成配对码，请输入配对码：")
        if sys.stdin.isatty()
        else sys.stdin.readline().strip()
    )
    async with (
        asyncio.timeout(12),
        ClientSession(base_url=base, cookie_jar=CookieJar(unsafe=True)) as http,
    ):
        async with http.post("/api/pair", json={"code": code}) as result:
            if not result.ok:
                raise SystemExit("配对码无效，请在 Star Link 重新生成。")
        async with device(http, f"ws://127.0.0.1:{port}/swp", "game") as peer:
            try:
                profile = await PROFILE.invoke(peer, INBOX, ReadProfile(), intent="read name")
                if not profile.name:
                    await Player(peer).join("旅人")
                await api.REMINDER.invoke(peer, KEEPER, Reminder(), intent="request notification")
            except ActionError as exc:
                raise SystemExit(str(exc)) from None
            print("守塔人「我会留意星渡号，靠岸时通过 Star Link 联系你。」")
    print("已退出游戏。")
