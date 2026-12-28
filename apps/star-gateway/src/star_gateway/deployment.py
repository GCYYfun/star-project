"""Build provider adapters from trusted deployment data, outside the HTTP request path."""

from collections.abc import Callable
from typing import Literal, Self
from urllib.parse import urlsplit

from aiohttp import ClientSession
from pydantic import BaseModel, ConfigDict, Field, model_validator
from star_model import (
    AnthropicMessages,
    ChatCompletions,
    Echo,
    GeminiContent,
    Model,
    ModelCatalog,
    ModelRoute,
    OpenAIDecisions,
    OpenAIResponses,
    ResponsesAPI,
    StarLanguage,
)


class Published(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True, hide_input_in_errors=True)
    name: str = Field(min_length=1)
    provider: Literal["openai", "chat", "responses", "anthropic", "gemini", "star", "echo"]
    target: str = Field(default="default", min_length=1)
    endpoint: str | None = None
    token_env: str | None = Field(default=None, pattern="^[A-Z][A-Z_0-9]+$")

    @model_validator(mode="after")
    def valid(self) -> Self:
        if self.provider in {"echo", "openai"}:
            if self.endpoint is not None or self.token_env is not None:
                raise ValueError("Built-in providers use a fixed endpoint and credential source")
            return self
        if not self.endpoint or self.target == "default" or not self.token_env:
            raise ValueError("HTTP providers need an endpoint, a target and a token_env")
        if self.token_env in {"STAR_GATEWAY_TOKEN", "STAR_GATEWAY_ADMIN_TOKEN", "OPENAI_API_KEY"}:
            raise ValueError("Use a distinct provider credential")
        uri = urlsplit(self.endpoint)
        if not uri.hostname or uri.username is not None or uri.fragment or uri.query:
            raise ValueError("Expected an endpoint without credentials, fragments or query strings")
        local = uri.hostname in {"127.0.0.1", "::1", "localhost"}
        if uri.scheme != "https" and not (local and uri.scheme == "http"):
            raise ValueError("Use HTTPS or an HTTP loopback endpoint")
        return self

    def build(self, session: ClientSession, credential: Callable[[str], str]) -> ModelRoute:
        if self.provider == "echo":
            bound = Model(Echo(), name=self.name)
        elif self.provider == "openai":
            key = credential("OPENAI_API_KEY")
            bound = Model(
                OpenAIResponses(session, key),
                OpenAIDecisions(session, key),
                name=self.name,
                decision_name=OpenAIDecisions.model,
            )
        else:
            adapters = {
                "anthropic": AnthropicMessages,
                "chat": ChatCompletions,
                "responses": ResponsesAPI,
                "star": StarLanguage,
                "gemini": GeminiContent,
            }
            assert self.endpoint and self.token_env
            provider = adapters[self.provider](
                session, self.endpoint, self.target, credential(self.token_env)
            )
            bound = Model(provider, name=self.name)
        return ModelRoute(self.name, bound, self.target)


def assemble(
    session: ClientSession,
    routes: list[Published],
    default: str | None,
    credential: Callable[[str], str],
) -> ModelCatalog:
    if not routes:
        raise ValueError("No published models")
    if len(routes) > 1 and not default:
        raise ValueError("Select default_model when publishing multiple models")
    return ModelCatalog(
        (r.build(session, credential) for r in routes), default=default or routes[0].name
    )
