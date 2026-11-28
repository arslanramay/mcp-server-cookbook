import pytest


@pytest.fixture
def anyio_backend():
    # The SDK runs on anyio; pinning asyncio keeps tests from also running under trio.
    return "asyncio"
