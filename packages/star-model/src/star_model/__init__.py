"""Public Star Model API."""

from . import wire
from .catalog import ModelCatalog, ModelRoute, UnknownModel
from .chat import ChatCompletions
from .core import Chunk, Completion, Echo, Message, Model, Provider, Request
from .decisions import Choice, ChoiceRequest, DecisionModel, DecisionProvider
from .functions import AssistantCalls, Call, Function, NamedTool, ToolChoice, ToolResult
from .openai import OpenAIDecisions, OpenAIResponses, ResponsesAPI
from .providers import AnthropicMessages, GeminiContent, StarDecisions, StarLanguage, star_api
from .registry import Registry
from .runtime import ModelError, Observer, Report, Usage

__all__ = [
    "star_api",
    "wire",
    "AssistantCalls",
    "Call",
    "Function",
    "NamedTool",
    "ToolChoice",
    "ToolResult",
    "AnthropicMessages",
    "GeminiContent",
    "StarLanguage",
    "StarDecisions",
    "Registry",
    "DecisionModel",
    "Chunk",
    "Completion",
    "Usage",
    "Report",
    "Observer",
    "ChatCompletions",
    "Choice",
    "ChoiceRequest",
    "DecisionProvider",
    "Echo",
    "Message",
    "Model",
    "ModelRoute",
    "ModelCatalog",
    "UnknownModel",
    "ModelError",
    "Provider",
    "Request",
    "OpenAIDecisions",
    "OpenAIResponses",
    "ResponsesAPI",
]
