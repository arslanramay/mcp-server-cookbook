"""A minimal MCP client that connects over either transport and calls `echo`.

    python transports_client.py stdio
    python transports_client.py http://127.0.0.1:8105/mcp
"""

import sys
from pathlib import Path

import anyio

from mcp import Client, StdioServerParameters


async def main(target: str) -> None:
    if target == "stdio":
        # The client launches the server as a child process and owns its lifetime.
        server = StdioServerParameters(
            command=sys.executable, args=[str(Path(__file__).with_name("transports_server.py"))]
        )
    else:
        server = target  # a URL means Streamable HTTP
    async with Client(server) as client:
        tools = await client.list_tools()
        print("tools:", [t.name for t in tools.tools])
        result = await client.call_tool("echo", {"text": "hello over " + ("stdio" if target == "stdio" else "http")})
        print("echo:", result.content[0].text)


if __name__ == "__main__":
    anyio.run(main, sys.argv[1] if len(sys.argv) > 1 else "stdio")
