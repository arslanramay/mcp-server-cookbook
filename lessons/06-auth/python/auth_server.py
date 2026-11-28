"""An MCP server that acts as an OAuth 2.1 resource server.

It never signs anyone in or issues tokens. It checks the bearer token on every
HTTP request, publishes RFC 9728 metadata that tells clients where to get a
token, and refuses tokens that were issued for a different server.
"""

import hashlib
import os
import time
from dataclasses import dataclass

from pydantic import AnyHttpUrl

from mcp.server import MCPServer
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver.exceptions import ToolError

PORT = int(os.environ.get("PORT", "8106"))
# The exact URL clients connect to. Tokens must name it as their audience (RFC 8707).
RESOURCE = os.environ.get("MCP_RESOURCE_URL", f"http://127.0.0.1:{PORT}/mcp")
ISSUER = os.environ.get("MCP_ISSUER_URL", "https://auth.example.com")


@dataclass(frozen=True)
class TokenRecord:
    client_id: str
    scopes: list[str]
    resource: str
    expires_in: int = 3600


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# DEVELOPMENT ONLY. A real verifier checks a JWT signature against your identity
# provider's JWKS, or calls its RFC 7662 introspection endpoint. Storing digests
# rather than raw tokens is the habit to keep either way.
DEMO_TOKENS = {
    _digest("reader-token"): TokenRecord("reader-app", ["notes:read"], RESOURCE),
    _digest("writer-token"): TokenRecord("writer-app", ["notes:read", "notes:write"], RESOURCE),
    _digest("other-server-token"): TokenRecord("reader-app", ["notes:read"], "https://other.example.com/mcp"),
    _digest("expired-token"): TokenRecord("reader-app", ["notes:read"], RESOURCE, expires_in=-60),
}


class DemoTokenVerifier(TokenVerifier):
    async def verify_token(self, token: str) -> AccessToken | None:
        record = DEMO_TOKENS.get(_digest(token))
        if record is None:
            return None
        return AccessToken(
            token=token,
            client_id=record.client_id,
            scopes=record.scopes,
            # The SDK rejects expired tokens and tokens whose resource is not RESOURCE.
            expires_at=int(time.time()) + record.expires_in,
            resource=record.resource,
        )


mcp = MCPServer(
    "notes-auth",
    version="1.0.0",
    token_verifier=DemoTokenVerifier(),
    auth=AuthSettings(
        issuer_url=AnyHttpUrl(ISSUER),
        resource_server_url=AnyHttpUrl(RESOURCE),
        required_scopes=["notes:read"],
        validate_token_resource=True,
    ),
)

NOTES: list[str] = ["Welcome to the notes server."]


def _require_scope(scope: str) -> AccessToken:
    token = get_access_token()
    # None means no HTTP auth happened (stdio or an in-process test client).
    # Fail closed: a write tool must never run without a verified caller.
    if token is None or scope not in token.scopes:
        raise ToolError(f"This tool needs the '{scope}' scope. Ask the user to re-authorise with it.")
    return token


@mcp.tool()
def whoami() -> str:
    """Report which OAuth client is calling and with which scopes."""
    token = get_access_token()
    if token is None:
        return "anonymous (no HTTP authentication on this transport)"
    return f"{token.client_id} (scopes: {' '.join(token.scopes)})"


@mcp.tool()
def list_notes() -> list[str]:
    """List every note."""
    return NOTES


@mcp.tool()
def add_note(text: str) -> str:
    """Add a note. Requires the notes:write scope."""
    caller = _require_scope("notes:write")
    NOTES.append(text[:500])
    return f"Saved note #{len(NOTES)} for {caller.client_id}"


if __name__ == "__main__":
    mcp.run(transport="streamable-http", host="127.0.0.1", port=PORT)
