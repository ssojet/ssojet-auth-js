# SSOJet Hono Integration — Design

**Date:** 2026-07-20
**Status:** Approved, ready for implementation planning
**Scope:** `@ssojet/auth-core` + `@ssojet/hono`

---

## 1. Goal

Add SSOJet authentication to a Hono app in five lines of code, running unmodified on
Cloudflare Workers, Vercel Edge, Node.js, Bun and Deno.

Target developer experience:

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())                                    // mounts /auth/login|callback|logout
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))
```

Configuration comes from environment variables so that application code stays at five
lines. This mirrors `@auth0/auth0-hono`, whose API we intentionally track (see §7).

---

## 2. Verified facts about the SSOJet OIDC server

Verified 2026-07-20 against `https://dns-mo.auth.ssojet.com/.well-known/openid-configuration`.
These are measured, not assumed.

### Present

| Capability | Value |
|---|---|
| `issuer` | `https://<tenant>.auth.ssojet.com/` |
| `authorization_endpoint` | `/authorize` |
| `token_endpoint` | `/oauth2/token` |
| `userinfo_endpoint` | `/userinfo` |
| `jwks_uri` | `/.well-known/jwks.json` |
| `code_challenge_methods_supported` | `S256` |
| `grant_types_supported` | `authorization_code`, `implicit`, `refresh_token`, `client_credentials` |
| `id_token_signing_alg_values_supported` | `RS256` |
| `token_endpoint_auth_methods_supported` | `client_secret_basic`, `client_secret_post` |
| `scopes_supported` | `openid`, `profile`, `email`, `phone`, `offline_access` |
| `response_modes_supported` | `query`, `form_post` |

### Absent — and confirmed absent

- `end_session_endpoint` — no RP-initiated logout
- `revocation_endpoint` — tokens cannot be revoked
- `introspection_endpoint` — no remote token introspection
- `backchannel_logout_supported` — not advertised

Path probing (`/logout`, `/v2/logout`, `/end_session`, `/oauth2/revoke`, …) returns HTTP 200
for every path including deliberately invalid ones such as `/this-is-nonsense-xyz123`, all
serving identical hosted-login-page HTML. This is a SPA catch-all, **not** evidence of
unadvertised endpoints. `/userinfo` is genuinely distinct (`application/json`).

### Consequence

Everything in the Auth0 feature set is buildable **except** logout-at-the-IdP, token
revocation and introspection. Those are server-side gaps, not SDK design choices.

---

## 3. Architecture

```
ssojet-integrations/                       pnpm + turbo monorepo
├── packages/
│   ├── auth-core/     @ssojet/auth-core   OIDC engine — framework-free, edge-only
│   └── hono/          @ssojet/hono        thin Hono binding
└── examples/
    ├── cloudflare-workers/
    ├── node/
    ├── bun/
    ├── deno/
    └── vercel-edge/
```

### Why two packages

A framework-agnostic core plus a thin adapter is what makes the five-runtime promise
achievable, and it means future Express/Fastify/Elysia adapters are roughly 200 lines each
rather than a re-implementation. All difficult logic lives in `auth-core`; the adapter only
translates between Hono's context and the core's plain-object interface.

### The edge-purity rule

`@ssojet/auth-core` may import `jose` and nothing else. No `node:` specifiers, no
`Buffer`, no `process` access. All cryptography goes through Web Crypto (`crypto.subtle`).

**This is enforced in CI**, not merely documented: a test greps the built bundle for `node:`
specifiers and fails the build if any are found.

Rationale: the sibling `authkit` repo already has a package that violated this rule —
`packages/ssokit-webhooks/src/verify.ts` does `import { createHmac, timingSafeEqual } from 'crypto'`
and consequently cannot run on Workers without a rewrite. The CI guard exists so this
package cannot regress the same way.

---

## 4. `@ssojet/auth-core` units

Each unit has one responsibility, takes its configuration as an argument, and is testable
without a framework or live network.

| Unit | Responsibility |
|---|---|
| `discovery` | Fetch and cache `.well-known/openid-configuration`; tolerate absent optional endpoints |
| `jwks` | Remote JWKS with per-isolate cache; RS256 verification via `jose` |
| `transaction` | PKCE `code_verifier`, `state`, `nonce` — generate, seal, validate |
| `session` | AES-GCM seal/unseal via `jose`; key rotation; chunking above 4KB |
| `tokens` | Authorization-code exchange; refresh with single-flight dedup; expiry skew |

### Client authentication and cookie names

Resolved explicitly to avoid implementer ambiguity:

- **Client type:** confidential. `SSOJET_CLIENT_SECRET` is required; public/PKCE-only
  clients are not supported in v1.
- **Token endpoint auth:** `client_secret_basic` (HTTP Basic). The server supports both
  advertised methods; Basic is chosen because it keeps the secret out of the request body.
- **Clock skew tolerance:** 60 seconds when validating `exp` / `iat` / `nbf`.
- **Cookie names:** `__ssojet_session` (chunked as `__ssojet_session.0`, `.1`, … when
  above 4KB) and `__ssojet_tx` for the short-lived login transaction.
- **Cookie attributes:** `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` whenever
  `APP_BASE_URL` is `https:`. The transaction cookie expires after 10 minutes.
| `client` | Orchestrates `startLogin` → `handleCallback` → `logout` |
| `errors` | Typed hierarchy, extending the `AuthKitError` shape used in `authkit` |

**No unit reads `process.env`.** That global does not exist on Workers. Environment
resolution happens exactly once, in the adapter (§5).

### Session encryption

Stateless encrypted cookies by default — no binding, no database, no infrastructure
required to get started. AES-256-GCM via `jose`.

Key rotation accepts an array: **decrypt with any key, encrypt with the first.** This
permits zero-downtime secret rotation.

Payloads exceeding the ~4KB cookie limit are chunked across numbered cookies. A pluggable
`SessionStore` interface is available for callers who prefer server-side storage; a
Cloudflare KV implementation ships as an opt-in export, not a default.

### Refresh single-flight

Concurrent requests needing a refreshed token must issue exactly one token-endpoint call.
Without deduplication a burst of parallel requests stampedes the token endpoint and can
race to persist conflicting sessions. Keyed by session ID.

---

## 5. `@ssojet/hono`

### `ssojet(options?)`

Resolves configuration in precedence order: explicit `options` → `c.env` bindings
(Workers) → `process.env` (Node/Bun/Deno). This single function is the only place in
either package that touches an environment.

Intercepts three routes:

- `GET /auth/login` — builds the authorization URL, sets the sealed transaction cookie, redirects
- `GET /auth/callback` — validates `state`, exchanges the code with `code_verifier`, verifies the ID token against JWKS, checks `nonce`, establishes the session
- `GET /auth/logout` — see §6

On every request it populates:

```ts
c.var.ssojet = { user, isAuthenticated, sessionId }
```

### Middleware

| Export | Behavior |
|---|---|
| `requiresAuth()` | Guards a route; guarantees `c.var.ssojet.user` in the handler |
| `claimEquals(claim, value)` | Asserts a claim equals a value |
| `claimIncludes(claim, ...values)` | Asserts a claim contains the given values |
| `getAccessToken(c)` | Returns a valid access token, refreshing if expired |

`requiresAuth()` content-negotiates: HTML requests redirect to login, JSON requests
receive 401.

### Environment variables

```
SSOJET_DOMAIN=<tenant>.auth.ssojet.com
SSOJET_CLIENT_ID=...
SSOJET_CLIENT_SECRET=...
SSOJET_SESSION_ENCRYPTION_KEY=<at least 32 characters>
APP_BASE_URL=https://myapp.com
```

Names deliberately parallel Auth0's (`AUTH0_DOMAIN` → `SSOJET_DOMAIN`, etc.).

Note: the existing `authkit` repo uses `DEFAULT_SSOJET_AUTHORITY` / `DEFAULT_SSOJET_CLIENT_ID`.
This package uses the shorter unprefixed names above. The two repos are independent and
this is an intentional divergence toward Auth0 parity, not an oversight.

### Enterprise SSO — `authorizationParams` pass-through

SSOJet is an enterprise SSO product, so login frequently must route to a specific
connection or organization. Rather than invent SSOJet-specific API surface, extra
authorization parameters pass through generically:

```ts
app.use('*', ssojet({ authorizationParams: { connection: 'okta-acme' } }))
// or per-request:  GET /auth/login?connection=okta-acme
```

This covers connection routing, organization selection, `prompt`, `login_hint`, and any
parameter added server-side later, with no SDK change. First-class organization support is
explicitly deferred until the requirement is concrete.

---

## 6. Logout

Because SSOJet advertises no `end_session_endpoint` (§2), v1 `/auth/logout` clears the local
encrypted session cookie only. **The SSOJet IdP session survives**, so a subsequent login
silently re-authenticates without a prompt. On a shared device, "log out" does not fully log
the user out.

This limitation will be documented plainly in the README rather than glossed over.

**Forward path:** a spec-compliant `end_session_endpoint` is to be added to
`b-auth-core-api` and advertised in discovery, tracked as parallel backend work.

Because the SDK reads discovery **at runtime**, `/auth/logout` will begin performing full
RP-initiated logout automatically once the server advertises the endpoint — no SDK release
and no version coordination required. The implementation must therefore branch on the
presence of `end_session_endpoint` in discovery rather than hardcoding local-only behavior.

---

## 7. Auth0 API parity

The exported surface deliberately mirrors `@auth0/auth0-hono`: `requiresAuth`,
`claimEquals`, `claimIncludes`, `getAccessToken`, and the `/auth/login|callback|logout`
route layout.

This makes migrating an existing Hono app from Auth0 to SSOJet close to a find-and-replace
operation. That is a competitive asset, and the reason for tracking their naming rather
than inventing our own.

---

## 8. Testing

**Mock OIDC server fixture.** A fixture serving discovery, JWKS, authorize and token
endpoints, so the complete authorization-code + PKCE + refresh flow is exercised end to end
with no live tenant and no network.

**Runtime matrix.** The `auth-core` suite runs under plain Node. The `hono` suite
additionally runs under `@cloudflare/vitest-pool-workers` to prove genuine Workers
execution rather than assumed compatibility.

**Edge-purity guard.** The `node:`-specifier bundle check described in §3.

Required coverage: full login flow; `state` mismatch rejection; `nonce` mismatch rejection;
expired/malformed ID token rejection; JWKS key rotation; session key rotation; cookie
chunking above 4KB; concurrent-refresh single-flight; `requiresAuth` HTML-vs-JSON
negotiation; logout with and without `end_session_endpoint` present in discovery.

---

## 9. Out of scope for v1

- Token revocation and introspection — server does not support them
- Backchannel logout — not advertised in discovery
- MFA challenge flows
- SCIM and webhooks — already `@ssojet/ssokit-webhooks`' responsibility
- React, UI, or component surface of any kind
- Express / Fastify / Elysia adapters — enabled by this architecture, deferred by scope

---

## 10. Relationship to existing repositories

This is a **new, independent repository**. It does not modify `authkit`.

`authkit`'s six `ssokit-*` packages are team-management and SCIM REST proxies; verified by
grep, none implement OIDC, sessions, or cookies (`pkce|jose|jwks|authorization_code`
returns zero hits across all package sources). The only OIDC in that repo is NextAuth glue
inside `examples/nextjs-demo/src/lib/auth.ts`, which is module-private and not exported.

Therefore **there is no OIDC implementation to reuse** and this package is greenfield.

Naming: `@ssojet/auth-core` sits alongside the existing `@ssojet/ssokit-core`. The names are
similar but the packages are unrelated — `ssokit-core` holds Zod schemas and errors for team
management, `auth-core` holds the OIDC engine. This was reviewed and the name retained
deliberately.
