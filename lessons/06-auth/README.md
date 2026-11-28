# 06 · Authentication and authorisation

A notes server that only answers requests carrying a valid OAuth 2.1 bearer token, publishes the discovery document clients need to get one, rejects tokens issued for other servers, and requires an extra scope for its write tool.

## What you will learn

- What the MCP authorisation specification asks of a remote server, and what it does not.
- How to verify bearer tokens, check their audience and enforce scopes in both SDKs.
- What this example deliberately leaves out.

## What the specification requires

Authorisation is **optional** in MCP and applies only to HTTP transports. A stdio server should not use it: its security boundary is the user's machine and the credentials in its environment.

When an HTTP server does use it, the server is an **OAuth 2.1 resource server**. It never signs anyone in and never issues tokens; an authorisation server (your identity provider) does that. The 2026-07-28 specification says the MCP server:

| Requirement | Level | Done here? |
|---|---|---|
| Publish Protected Resource Metadata ([RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728)) naming its authorisation server | MUST | Yes |
| Answer a missing or invalid token with `401` and a `WWW-Authenticate` header that points at that metadata | MUST | Yes |
| Accept only tokens issued for this server (audience check, [RFC 8707](https://www.rfc-editor.org/rfc/rfc8707.html) resource indicators) | MUST | Yes |
| Validate tokens as an OAuth 2.1 resource server, and reject expired ones | MUST | Expiry and audience yes; signatures no (see below) |
| Never pass the client's token on to an upstream API ("token passthrough") | MUST NOT | Nothing is called upstream |
| Answer a token that lacks a needed scope with `403 insufficient_scope` | SHOULD | TypeScript yes; Python returns a tool error instead (see below) |

Client-side duties (PKCE, dynamic or metadata-document client registration, the `resource` parameter, `iss` validation) belong to the host and to the authorisation server, not to your MCP server.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/auth_server.py](python/auth_server.py) | [typescript/server.ts](typescript/server.ts) |
| Tests | [python/test_auth_server.py](python/test_auth_server.py) | [typescript/server.test.ts](typescript/server.test.ts) |

Demo tokens, for local use only:

| Token | Client | Scopes | Audience |
|---|---|---|---|
| `reader-token` | `reader-app` | `notes:read` | this server |
| `writer-token` | `writer-app` | `notes:read notes:write` | this server |
| `other-server-token` | `reader-app` | `notes:read` | `https://other.example.com/mcp` |
| `expired-token` | `reader-app` | `notes:read` | this server, expired |

The verifier stores SHA-256 digests of tokens rather than the tokens themselves, which is the habit to keep whichever verifier you use.

**Python.** Implement `TokenVerifier.verify_token()` to return an `AccessToken` (or `None`), and pass it with `AuthSettings` to `MCPServer`. The SDK then serves `/.well-known/oauth-protected-resource/mcp`, answers `401` with the right challenge, rejects expired tokens and, with `validate_token_resource=True`, tokens whose `resource` is not this server. Handlers read the caller with `get_access_token()`.

**TypeScript.** `requireBearerAuth({ verifier, requiredScopes, expectedResource, resourceMetadataUrl })` from `@modelcontextprotocol/server` is a gate for any `fetch(request)` handler: it returns the verified `AuthInfo` or a ready-made `401`/`403` response. `oauthMetadataResponse()` serves the discovery documents. Handlers read the caller from `ctx.http.authInfo`. Per-tool scopes use `scopeChallenge: requireScopes('notes:write')`, which answers `403 insufficient_scope` before the handler runs so the client can ask the user for more access (step-up).

**Python has no per-tool `403`.** `required_scopes` in `AuthSettings` applies to the whole endpoint. For `add_note`, the Python server checks the scope inside the tool and raises a `ToolError`. The model sees the message, but the client does not get the `403` it could use to re-authorise automatically.

Both servers **fail closed**: `add_note` refuses when there is no token at all, which is what happens over stdio or with an in-process test client.

## Run it

Start one server (port 8106), from the repository root with the venv activated:

```bash
python lessons/06-auth/python/auth_server.py
# or
npx tsx lessons/06-auth/typescript/server.ts
```

Without a token the request is refused before any MCP code runs:

```bash
curl -s -i -X POST http://127.0.0.1:8106/mcp
```

Trimmed to the lines that matter:

```text
HTTP/1.1 401 Unauthorized
www-authenticate: Bearer error="invalid_token", error_description="Authentication required", resource_metadata="http://127.0.0.1:8106/.well-known/oauth-protected-resource/mcp"
```

That `resource_metadata` URL is how a client discovers where to get a token:

```bash
curl -s http://127.0.0.1:8106/.well-known/oauth-protected-resource/mcp
```

```json
{"resource":"http://127.0.0.1:8106/mcp","authorization_servers":["https://auth.example.com/"],"scopes_supported":["notes:read"],"bearer_methods_supported":["header"]}
```

(That is the Python server. The TypeScript server's challenge also carries `scope="notes:read"`, and its metadata lists both scopes.)

With a token, call tools through the Inspector:

```bash
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:8106/mcp --header "Authorization: Bearer reader-token" --method tools/call --tool-name whoami
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:8106/mcp --header "Authorization: Bearer reader-token" --method tools/call --tool-name add_note --tool-arg text=hi
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:8106/mcp --header "Authorization: Bearer writer-token" --method tools/call --tool-name add_note --tool-arg text=hi
```

The reader's `add_note` fails: as a tool result with `isError` from the Python server, and as `Insufficient scope: required "notes:write"` from the TypeScript server. The writer's succeeds.

Without `--header`, the Inspector starts a real OAuth flow against `https://auth.example.com`, which does not exist. In a non-interactive shell it stops with an `auth_required` error instead.

Stop the server with Ctrl+C.

## Test it

```bash
python -m pytest lessons/06-auth
npx vitest run lessons/06-auth
```

The tests cover the `401` challenge, the metadata document, unknown, wrong-audience and expired tokens, the read and write scopes, and the fail-closed behaviour without HTTP auth.

## What this example does not do

- **No real token validation.** The demo verifier looks tokens up in a table. In production, verify a JWT's signature, issuer, audience and expiry against your identity provider's published keys (JWKS), or call its [RFC 7662](https://datatracker.ietf.org/doc/html/rfc7662) introspection endpoint. The Python SDK repository has an `IntrospectionTokenVerifier` in `examples/servers/simple-auth/`; the TypeScript SDK repository has a full flow under `examples/oauth/`. Neither was run for this cookbook.
- **No authorisation server.** `https://auth.example.com` is a placeholder. Use Auth0, Keycloak, Entra ID, Cognito or similar. The full browser flow (discovery, registration, PKCE, consent, token, retry) was not exercised.
- **No HTTPS.** Run behind TLS in production. The specification requires HTTPS for authorisation endpoints, and tokens must never travel in clear text.
- **No token caching or revocation checks.** Introspection on every request is slow; caching it delays revocation. Choose deliberately.

## Things that trip people up

- **`resource_server_url` must be the exact URL clients use**, including the path. A mismatch makes every token look like it was issued for another server.
- **Do not accept tokens meant for other APIs.** The audience check is what stops a token issued for, say, your calendar API from working against your MCP server.
- **Ask for the narrowest scopes.** `notes:read` and `notes:write` are separate so a read-only integration never holds write access.

Next: [07 · A realistic server](../07-project-notes/README.md).
