"""One server, two transports: stdio for local hosts, Streamable HTTP for anything deployed."""

import argparse
import os

from starlette.requests import Request
from starlette.responses import JSONResponse

from mcp.server import MCPServer

mcp = MCPServer("transports-demo", version="1.0.0")


@mcp.tool()
def echo(text: str) -> str:
    """Return the text unchanged. Useful for checking that a connection works."""
    return text


# Plain HTTP route for load balancer health checks. Custom routes are never
# authenticated, so nothing private belongs here.
@mcp.custom_route("/healthz", methods=["GET"])
async def healthz(request: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--transport", choices=["stdio", "http"], default="stdio")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8105")))
    args = parser.parse_args()
    if args.transport == "http":
        # 127.0.0.1 keeps a development server off the network. See lesson 09 for containers.
        mcp.run(transport="streamable-http", host="127.0.0.1", port=args.port)
    else:
        mcp.run()


if __name__ == "__main__":
    main()
