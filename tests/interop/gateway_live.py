"""Opt-in paid check of the standalone gateway. Sends only two synthetic requests."""

import argparse
import asyncio
import logging
import os
import secrets
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp import ClientSession
from dotenv import dotenv_values
from star_gateway import Settings, serve
from star_model import OpenAIDecisions, OpenAIResponses


async def verify():
    os.environ["STAR_GATEWAY_TOKEN"] = secrets.token_urlsafe(32)
    headers = {"Authorization": "Bearer " + os.environ["STAR_GATEWAY_TOKEN"]}
    with TemporaryDirectory() as folder:
        async with (
            serve(Settings(http=0, provider="openai"), Path(folder)) as ports,
            ClientSession(f"http://127.0.0.1:{ports['http']}", headers=headers) as client,
        ):
            async with client.get("/v1/models") as response:
                catalog = await response.json()
                if [item["id"] for item in catalog["data"]] != [OpenAIResponses.default_model]:
                    raise SystemExit("Unexpected model catalog")

            prompt = {
                "model": OpenAIResponses.default_model,
                "input": "只回复大写英文单词 PONG。",
                "max_output_tokens": 128,
            }
            failures = []
            async with client.post("/v1/responses", json=prompt) as response:
                if response.status != 200:
                    failures.append(f"Generation failed with HTTP {response.status}")
                else:
                    result = await response.json()
                    if result["output"][0]["content"][0]["text"].strip() != "PONG":
                        failures.append("Unexpected generation result")
                    else:
                        print(result["model"], "Responses OK")

            choice = {
                "text": "海面结冰，暂停出航。",
                "instructions": "按消息选择船的状态。",
                "choices": {"sailing": "正常航行", "stopped": "已经停航"},
            }
            async with client.post("/star/v1/decide", json=choice) as response:
                if response.status != 200:
                    failures.append(f"Decision failed with HTTP {response.status}")
                elif (await response.json())["value"] != "stopped":
                    failures.append("Unexpected decision result")
                else:
                    print(OpenAIDecisions.model, "Decisions OK")
            if failures:
                raise SystemExit("\n".join(failures))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--live", action="store_true", required=True)
    cli.add_argument("--openai-env", type=Path)
    options = cli.parse_args()
    if options.openai_env:
        logging.getLogger("dotenv.main").disabled = True
        key = dotenv_values(options.openai_env, interpolate=False).get("OPENAI_API_KEY")
        if not key or not key.strip():
            cli.error("No OpenAI credential in the selected file")
        os.environ["OPENAI_API_KEY"] = key
    asyncio.run(verify())
