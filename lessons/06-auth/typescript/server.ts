/**
 * An MCP server that acts as an OAuth 2.1 resource server.
 *
 * It never signs anyone in or issues tokens. It checks the bearer token on every
 * HTTP request, publishes RFC 9728 metadata that tells clients where to get a
 * token, and refuses tokens that were issued for a different server.
 */
import { createHash } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';

import { toNodeHandler } from '@modelcontextprotocol/node';
import {
    type AuthInfo,
    createMcpHandler,
    getOAuthProtectedResourceMetadataUrl,
    hostHeaderValidationResponse,
    localhostAllowedHostnames,
    McpServer,
    type McpServerFactory,
    OAuthError,
    OAuthErrorCode,
    type OAuthMetadata,
    oauthMetadataResponse,
    type OAuthTokenVerifier,
    requireBearerAuth,
    requireScopes
} from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

export const PORT = Number(process.env.PORT ?? 8106);
// The exact URL clients connect to. Tokens must name it as their audience (RFC 8707).
export const RESOURCE = new URL(process.env.MCP_RESOURCE_URL ?? `http://127.0.0.1:${PORT}/mcp`);
const ISSUER = process.env.MCP_ISSUER_URL ?? 'https://auth.example.com';

// RFC 8414 metadata of the authorization server you trust. In production, copy the
// fields from your identity provider's /.well-known/oauth-authorization-server document.
const AUTHORIZATION_SERVER: OAuthMetadata = {
    issuer: ISSUER,
    authorization_endpoint: `${ISSUER}/authorize`,
    token_endpoint: `${ISSUER}/token`,
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256']
};

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

// DEVELOPMENT ONLY. A real verifier checks a JWT signature against your identity
// provider's JWKS, or calls its RFC 7662 introspection endpoint. Storing digests
// rather than raw tokens is the habit to keep either way.
const DEMO_TOKENS = new Map<string, { clientId: string; scopes: string[]; resource: URL; expiresIn?: number }>([
    [digest('reader-token'), { clientId: 'reader-app', scopes: ['notes:read'], resource: RESOURCE }],
    [digest('writer-token'), { clientId: 'writer-app', scopes: ['notes:read', 'notes:write'], resource: RESOURCE }],
    [digest('other-server-token'), { clientId: 'reader-app', scopes: ['notes:read'], resource: new URL('https://other.example.com/mcp') }],
    [digest('expired-token'), { clientId: 'reader-app', scopes: ['notes:read'], resource: RESOURCE, expiresIn: -60 }]
]);

const verifier: OAuthTokenVerifier = {
    async verifyAccessToken(token): Promise<AuthInfo> {
        const record = DEMO_TOKENS.get(digest(token));
        if (!record) throw new OAuthError(OAuthErrorCode.InvalidToken, 'unknown token');
        // requireBearerAuth rejects tokens with no expiry, an expiry in the past, or the wrong resource.
        const expiresAt = Math.floor(Date.now() / 1000) + (record.expiresIn ?? 3600);
        return { token, clientId: record.clientId, scopes: record.scopes, expiresAt, resource: record.resource };
    }
};

const NOTES: string[] = ['Welcome to the notes server.'];

export const createServer: McpServerFactory = () => {
    const server = new McpServer({ name: 'notes-auth', version: '1.0.0' });

    server.registerTool('whoami', { description: 'Report which OAuth client is calling and with which scopes.' }, async ctx => {
        const caller = ctx.http?.authInfo;
        const text = caller ? `${caller.clientId} (scopes: ${caller.scopes.join(' ')})` : 'anonymous (no HTTP authentication on this transport)';
        return { content: [{ type: 'text', text }] };
    });

    server.registerTool('list_notes', { description: 'List every note.' }, async () => ({
        content: [{ type: 'text', text: NOTES.join('\n') }]
    }));

    server.registerTool(
        'add_note',
        {
            description: 'Add a note. Requires the notes:write scope.',
            inputSchema: z.object({ text: z.string().max(500) }),
            // Answers 403 insufficient_scope before the handler runs, so the client
            // can ask the user to re-authorise with the extra scope (step-up).
            scopeChallenge: requireScopes('notes:write')
        },
        async ({ text }, ctx) => {
            // Defence in depth: without HTTP auth (stdio, in-memory) there is no token. Fail closed.
            const caller = ctx.http?.authInfo;
            if (!caller?.scopes.includes('notes:write')) {
                return { isError: true, content: [{ type: 'text', text: "This tool needs the 'notes:write' scope." }] };
            }
            NOTES.push(text);
            return { content: [{ type: 'text', text: `Saved note #${NOTES.length} for ${caller.clientId}` }] };
        }
    );

    return server;
};

export function createApp(allowedHostnames = localhostAllowedHostnames()) {
    const mcp = createMcpHandler(createServer);
    const gate = requireBearerAuth({
        verifier,
        requiredScopes: ['notes:read'],
        expectedResource: RESOURCE,
        resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(RESOURCE)
    });
    const fetch = async (request: Request): Promise<Response> => {
        const rejected = hostHeaderValidationResponse(request, allowedHostnames);
        if (rejected) return rejected;
        // Discovery documents must be readable before a client has a token.
        const metadata = oauthMetadataResponse(request, {
            oauthMetadata: AUTHORIZATION_SERVER,
            resourceServerUrl: RESOURCE,
            scopesSupported: ['notes:read', 'notes:write']
        });
        if (metadata) return metadata;
        if (new URL(request.url).pathname !== '/mcp') return new Response('Not found', { status: 404 });
        const auth = await gate(request);
        if (auth instanceof Response) return auth;
        return mcp.fetch(request, { authInfo: auth });
    };
    return { fetch, close: () => mcp.close() };
}

if (import.meta.main) {
    createHttpServer(toNodeHandler(createApp())).listen(PORT, '127.0.0.1', () => {
        console.error(`notes-auth listening on ${RESOURCE.href}`);
    });
}
