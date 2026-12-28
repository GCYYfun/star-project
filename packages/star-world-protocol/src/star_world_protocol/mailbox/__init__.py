"""Optional local test mailbox. Its envelopes and acknowledgement frames are not SWP."""

from . import frames
from .client import Client, connect
from .hub import MAX_EVENT_BYTES, Hub, RouteError

__all__ = ["Client", "connect", "Hub", "RouteError", "MAX_EVENT_BYTES", "frames"]
