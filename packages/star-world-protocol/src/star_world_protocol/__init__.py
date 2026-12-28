"""Public SWP APIs. Use websocket.Client or quic.Client for network peers."""

from . import mailbox
from .clients import AgentClient, Endpoint, HumanClient, WorldClient
from .connector import Backoff, Connector
from .events import Envelope, Payload
from .interaction.authorized import AuthorizedExecutor
from .interaction.calls import ActionCall, DeliveryError, OutcomeUnknown, RemoteError, SessionClosed
from .interaction.capabilities import Catalog, Event, Tool
from .interaction.codec import MAX_BYTES as SWP_MAX_BYTES
from .interaction.codec import SUBPROTOCOL, WATCH_PROTOCOL, Invalid, Packet
from .interaction.execution import Action, CancelAction, Executor, RejectAction
from .interaction.peer import Interaction
from .interaction.routing import Access, Credential, Router
from .schemas import catalog_schema, wire_schema
from .typed import ActionError, Operation, Receipt, Topic, version
from .websocket import Client

SWPClient = Client
Hub = Router

__all__ = [
    "Endpoint",
    "HumanClient",
    "AgentClient",
    "WorldClient",
    "wire_schema",
    "catalog_schema",
    "Operation",
    "Topic",
    "ActionError",
    "Receipt",
    "version",
    "Interaction",
    "Backoff",
    "Connector",
    "Packet",
    "SUBPROTOCOL",
    "WATCH_PROTOCOL",
    "SWP_MAX_BYTES",
    "Invalid",
    "Access",
    "Credential",
    "Router",
    "Event",
    "Tool",
    "Catalog",
    "Executor",
    "AuthorizedExecutor",
    "Action",
    "ActionCall",
    "RejectAction",
    "CancelAction",
    "SWPClient",
    "DeliveryError",
    "OutcomeUnknown",
    "SessionClosed",
    "RemoteError",
    "Client",
    "Envelope",
    "Payload",
    "Hub",
    "mailbox",
]
