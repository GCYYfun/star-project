"""Real CLI restarts and replacement clients with no administrative credentials."""

import os
from pathlib import Path

import pytest

from examples.verify_directory import verify

# Keep the virtual environment's executable path even if it is a symlink.
SDK = Path(os.getenv("SWP_REFERENCE_PYTHON", "")).absolute()


async def test_recover_after_agent_crash_and_server_restart(tmp_path):
    await verify(tmp_path)


@pytest.mark.skipif(not SDK.is_file(), reason="SWP_REFERENCE_PYTHON required")
async def test_original_sdk_replaces_the_ac_implementation(tmp_path):
    await verify(tmp_path, SDK)
