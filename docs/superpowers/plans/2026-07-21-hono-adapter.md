# @ssojet/hono Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A thin Hono adapter over `@ssojet/server-js` that adds SSOJet authentication in ~5 lines and runs unmodified on Cloudflare Workers, Vercel Edge, Node, Bun and Deno.

**Architecture:** The adapter is pure HTTP glue. All OIDC logic lives in `@ssojet/server-js`, which returns plain data (`{ authorizationUrl, transactionCookie }`, `{ session, sessionCookie, returnTo }`, `{ redirectTo, idpLogoutSupported }`). The adapter reads/writes cookies and issues redirects through Hono's context, and puts the user on `c.var.ssojet`. No `node:` imports — the same edge-purity guard as core applies.

**Tech Stack:** TypeScript 5, Hono 4, `@ssojet/server-js` (workspace), tsup (ESM), vitest 4.

**Spec:** `docs/superpowers/specs/2026-07-20-ssojet-hono-integration-design.md` (§5, §7)

**Depends on:** `@ssojet/server-js` — already built and on `master` (111 tests, edge-pure, dep = jose only).

---

## Target developer experience

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())                                    // mounts /auth/login|callback|logout
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))

export default app
```

Config comes from environment variables so app code stays at five lines:

```
SSOJET_DOMAIN=<tenant>.auth.ssojet.com
SSOJET_CLIENT_ID=...
SSOJET_CLIENT_SECRET=...
SSOJET_SESSION_ENCRYPTION_KEY=<at least 32 characters>
APP_BASE_URL=https://myapp.com
```

---

## The auth-core API this adapter binds to (already built — do not change it)

`SSOJetClient` (from `@ssojet/server-js`):

- `new SSOJetClient(input: SSOJetConfigInput)` — `input` = `{ domain, clientId, clientSecret, appBaseUrl, sessionSecrets: string[], scope?, authorizationParams?, clockToleranceSec?, sessionTtlSec? }`.
- `startLogin({ returnTo?, authorizationParams? }) → { authorizationUrl, transactionCookie }`
- `handleCallback({ code?, state?, transactionCookie, error?, error_description? }) → { session, sessionCookie, returnTo }` — throws `CallbackError` / `TokenError` on failure.
- `readSession(cookie) → SessionData` — throws `SessionError` if the cookie is invalid or issued for a different tenant.
- `sealSession(session) → string`
- `getAccessToken(session, skewSec?) → { accessToken, session, changed }` — `changed` means the session cookie must be rewritten.
- `logout({ returnTo?, idToken? }) → { redirectTo, idpLogoutSupported }`
- `.config` — the validated `SSOJetConfig`, including `.appBaseUrl` (used to decide the `Secure` cookie attribute).

Types: `SessionData = { user: UserClaims, accessToken, refreshToken?, idToken, expiresAt }`; `UserClaims = { sub: string, [claim]: unknown }`.
Cookie helpers exported by core: `chunkValue(value, max?) → string[]`, `joinChunks(chunks) → string`, `MAX_COOKIE_BYTES = 3800`.
Errors: `SSOJetError` base, plus `CallbackError`, `TokenError`, `SessionError`, `ConfigError`, `DiscoveryError`.

**Note:** core never reads `process.env`. Environment resolution is THIS package's job (Task 3).

---

## Verified Hono APIs (checked against hono@4.12 before writing this plan)

- `import { getCookie, setCookie, deleteCookie } from 'hono/cookie'`
- `setCookie(c, name, value, { httpOnly, sameSite: 'Lax', path: '/', secure, maxAge })` → correct `Set-Cookie`.
- `getCookie(c, name)` → one cookie value or `undefined`; `getCookie(c)` (no name) → all cookies as `Record<string,string>` (used to reassemble chunks).
- `deleteCookie(c, name, { path: '/' })` → `Max-Age=0`.
- `c.set('key', value)` / `c.get('key')` and `c.var.key` for typed context variables.
- `c.redirect(url, 302)`, `c.req.header('accept')`, `c.req.path`, `c.req.query('returnTo')`.
- Test harness: `await app.request('/path', { headers: { cookie, accept } })` → standard `Response`; `res.headers.getSetCookie()` → array of all `Set-Cookie` headers.

---

## Design decisions (locked)

1. **Routes are fixed** at `/auth/login`, `/auth/callback`, `/auth/logout` for v1. (A configurable mount path is out of scope.)
2. **Cookie names:** session `__ssojet_session` (chunked `__ssojet_session.0`, `.1`, … above `MAX_COOKIE_BYTES`); transaction `__ssojet_tx`.
3. **Cookie attributes:** `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` iff `client.config.appBaseUrl` starts with `https:`. Transaction cookie `maxAge: 600`; session cookie `maxAge: client.config.sessionTtlSec`.
4. **Callback failures do NOT echo IdP-supplied text.** On any `handleCallback` throw, respond `400` with a fixed generic message. This sidesteps the reflected-injection surface entirely (the `error_description` is attacker-controllable). The detail is available via the thrown error for server-side logging only.
5. **`requiresAuth` content-negotiates:** an `Accept` header containing `text/html` → `302` redirect to `/auth/login?returnTo=<current path>`; otherwise `401 { error: 'unauthorized' }`.
6. **The client is built once and cached** in the middleware closure (keyed by resolved config), not per request. Discovery/JWKS caching already lives in core.
7. **Per-request login parameters:** `/auth/login` reads `returnTo` from the query, and forwards a fixed allowlist of query params (`connection`, `organization`, `login_hint`, `prompt`) as `authorizationParams`. Anything else is ignored. (Reserved OIDC params are rejected by core.)
8. **Edge purity:** this package imports only `hono` and `@ssojet/server-js`. No `node:` imports; the core's edge guard is copied here.

---

## File structure

```
packages/hono/
├── src/
│   ├── types.ts         SSOJetVars, SSOJetContextValue, SsojetOptions
│   ├── config.ts        resolveConfig (options→c.env→process.env) + cached getClient
│   ├── cookies.ts        session read/write with chunking; tx cookie; attributes
│   ├── middleware.ts     ssojet() — route mounting + session population
│   ├── guards.ts         requiresAuth, claimEquals, claimIncludes
│   ├── token.ts          getAccessToken(c)
│   └── index.ts          public barrel
├── test/
│   ├── mock-idp.ts       in-process IdP fetch stub for the adapter tests
│   ├── app.ts            buildTestApp helper
│   └── *.test.ts
├── scripts/check-edge-purity.mjs   (copied from auth-core)
├── package.json  tsconfig.json  tsup.config.ts  vitest.config.ts
```

---

### Task 1: Package scaffold

**Files:** Create `packages/hono/package.json`, `tsconfig.json`, `tsup.config.ts`, `vitest.config.ts`

- [ ] **Step 1: Create the manifest**

`packages/hono/package.json`:

```json
{
  "name": "@ssojet/hono",
  "version": "0.1.0",
  "description": "Add SSOJet authentication to a Hono app in five lines. Edge-native.",
  "license": "MIT",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "sideEffects": false,
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "files": ["dist", "README.md"],
  "scripts": {
    "build": "tsup",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "check:edge": "node scripts/check-edge-purity.mjs"
  },
  "peerDependencies": { "hono": ">=4" },
  "dependencies": { "@ssojet/server-js": "workspace:*" },
  "devDependencies": { "hono": "^4.12.0", "jose": "^6.2.3", "tsup": "^8.5.1", "typescript": "^5.6.0", "vitest": "^4.1.10" }
}
```

`hono` is a peer dependency — the app already has it. `@ssojet/server-js` is a workspace dependency.

`packages/hono/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

`packages/hono/tsup.config.ts`:

```ts
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'es2022',
  platform: 'neutral',
  external: ['hono', '@ssojet/server-js'],
})
```

`packages/hono/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
})
```

- [ ] **Step 2: Copy the edge-purity guard**

Copy `packages/auth-core/scripts/check-edge-purity.mjs` to `packages/hono/scripts/check-edge-purity.mjs` unchanged. It scans this package's own `dist/` for Node built-in imports.

- [ ] **Step 3: Install and verify link**

Run: `pnpm install`
Expected: `@ssojet/hono` links `@ssojet/server-js` via `workspace:*`, no errors.

- [ ] **Step 4: Build auth-core so the workspace dep resolves at runtime**

Run: `pnpm --filter @ssojet/server-js build`
Expected: `dist/` present. (The hono tests import the built `@ssojet/server-js`.)

- [ ] **Step 5: Commit**

```bash
git add packages/hono/package.json packages/hono/tsconfig.json packages/hono/tsup.config.ts packages/hono/vitest.config.ts packages/hono/scripts/check-edge-purity.mjs
git commit -m "chore(hono): package scaffold and edge guard"
```

---

### Task 2: Context and options types

**Files:** Create `packages/hono/src/types.ts`

- [ ] **Step 1: Write the types**

```ts
import type { SSOJetConfigInput, SessionData, UserClaims } from '@ssojet/server-js'

/** Value placed on `c.var.ssojet` for every request. */
export interface SSOJetContextValue {
  /** The verified user claims, or null when not authenticated. */
  user: UserClaims | null
  isAuthenticated: boolean
  /** The full decrypted session, or null. Used by getAccessToken. */
  session: SessionData | null
}

/**
 * Options for `ssojet()`. Every field is optional; anything omitted is read
 * from the environment (`c.env` on Workers, then `process.env`). Explicit
 * options always win.
 */
export interface SsojetOptions {
  domain?: string
  clientId?: string
  clientSecret?: string
  appBaseUrl?: string
  /** One or more session encryption keys. Decryption tries each; encryption uses the first. */
  sessionSecrets?: string[]
  scope?: string
  /** Static authorization parameters merged into every login request. */
  authorizationParams?: Record<string, string>
  clockToleranceSec?: number
  sessionTtlSec?: number
}

/**
 * Hono `Variables` contributed by this middleware. Use in your app as:
 * `new Hono<{ Variables: SSOJetVars }>()` if you prefer explicit generics —
 * but the module augmentation below already makes `c.var.ssojet` typed on a
 * plain `new Hono()`, so this is optional.
 */
export interface SSOJetVars {
  ssojet: SSOJetContextValue
}

/**
 * Global augmentation: makes `c.var.ssojet` / `c.get('ssojet')` typed for every
 * Hono context once this package is imported, without the user declaring
 * Variables. This is how mainstream Hono middleware (e.g. auth helpers) expose
 * their context value. Only the PUBLIC value is augmented; the internal client
 * is held in a WeakMap (see middleware.ts), never on the context map.
 */
declare module 'hono' {
  interface ContextVariableMap {
    ssojet: SSOJetContextValue
  }
}

/** Re-export the shape resolveConfig produces for SSOJetClient. */
export type { SSOJetConfigInput }
```

- [ ] **Step 2: Typecheck (nothing to run yet — verified in later tasks). Commit**

```bash
git add packages/hono/src/types.ts
git commit -m "feat(hono): context and options types"
```

---

### Task 3: Config resolution and cached client

**Files:** Create `packages/hono/src/config.ts`; Test `packages/hono/test/config.test.ts`

Resolves configuration from options → `c.env` → `process.env`, builds one `SSOJetClient`, and caches it.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest'
import { resolveConfigInput } from '../src/config.js'

const env = {
  SSOJET_DOMAIN: 'dns-mo.auth.ssojet.com',
  SSOJET_CLIENT_ID: 'cid',
  SSOJET_CLIENT_SECRET: 'secret',
  SSOJET_SESSION_ENCRYPTION_KEY: 'a-secret-that-is-at-least-32-characters!!',
  APP_BASE_URL: 'https://myapp.com',
}

describe('resolveConfigInput', () => {
  it('reads all fields from an env-like record', () => {
    const c = resolveConfigInput({}, env)
    expect(c.domain).toBe('dns-mo.auth.ssojet.com')
    expect(c.clientId).toBe('cid')
    expect(c.clientSecret).toBe('secret')
    expect(c.appBaseUrl).toBe('https://myapp.com')
    expect(c.sessionSecrets).toEqual(['a-secret-that-is-at-least-32-characters!!'])
  })

  it('lets explicit options override the environment', () => {
    const c = resolveConfigInput({ clientId: 'override' }, env)
    expect(c.clientId).toBe('override')
  })

  it('prefers options.sessionSecrets over the env key', () => {
    const c = resolveConfigInput({ sessionSecrets: ['k1-that-is-at-least-32-characters!!!', 'k2-that-is-at-least-32-characters!!!'] }, env)
    expect(c.sessionSecrets).toHaveLength(2)
  })

  it('throws a clear error when a required field is missing everywhere', () => {
    const { SSOJET_DOMAIN, ...rest } = env
    expect(() => resolveConfigInput({}, rest)).toThrow(/SSOJET_DOMAIN|domain/i)
  })

  it('passes scope and authorizationParams through', () => {
    const c = resolveConfigInput({ scope: 'openid email', authorizationParams: { connection: 'okta' } }, env)
    expect(c.scope).toBe('openid email')
    expect(c.authorizationParams).toEqual({ connection: 'okta' })
  })
})
```

- [ ] **Step 2: Run it, expect FAIL** (`cannot resolve ../src/config.js`).

- [ ] **Step 3: Write `src/config.ts`**

```ts
import { SSOJetClient, ConfigError, type SSOJetConfigInput } from '@ssojet/server-js'
import type { SsojetOptions } from './types.js'

/** An environment source: Workers `c.env`, Node `process.env`, or a plain record. */
export type EnvRecord = Record<string, string | undefined>

function pick(options: string | undefined, env: EnvRecord, key: string): string | undefined {
  return options ?? env[key]
}

/**
 * Merge explicit options with an environment record into the shape SSOJetClient
 * wants. Options always win. Required fields missing everywhere throw ConfigError
 * naming the environment variable, so the failure is actionable.
 */
export function resolveConfigInput(options: SsojetOptions, env: EnvRecord): SSOJetConfigInput {
  const domain = pick(options.domain, env, 'SSOJET_DOMAIN')
  const clientId = pick(options.clientId, env, 'SSOJET_CLIENT_ID')
  const clientSecret = pick(options.clientSecret, env, 'SSOJET_CLIENT_SECRET')
  const appBaseUrl = pick(options.appBaseUrl, env, 'APP_BASE_URL')

  const sessionSecrets =
    options.sessionSecrets ??
    (env.SSOJET_SESSION_ENCRYPTION_KEY ? [env.SSOJET_SESSION_ENCRYPTION_KEY] : undefined)

  const missing: string[] = []
  if (!domain) missing.push('SSOJET_DOMAIN')
  if (!clientId) missing.push('SSOJET_CLIENT_ID')
  if (!clientSecret) missing.push('SSOJET_CLIENT_SECRET')
  if (!appBaseUrl) missing.push('APP_BASE_URL')
  if (!sessionSecrets || sessionSecrets.length === 0) missing.push('SSOJET_SESSION_ENCRYPTION_KEY')
  if (missing.length > 0) {
    throw new ConfigError(`Missing SSOJet configuration: ${missing.join(', ')}. Set them as environment variables or pass them to ssojet().`)
  }

  return {
    domain: domain!,
    clientId: clientId!,
    clientSecret: clientSecret!,
    appBaseUrl: appBaseUrl!,
    sessionSecrets: sessionSecrets!,
    ...(options.scope ? { scope: options.scope } : {}),
    ...(options.authorizationParams ? { authorizationParams: options.authorizationParams } : {}),
    ...(options.clockToleranceSec !== undefined ? { clockToleranceSec: options.clockToleranceSec } : {}),
    ...(options.sessionTtlSec !== undefined ? { sessionTtlSec: options.sessionTtlSec } : {}),
  }
}

/**
 * Builds and memoizes one SSOJetClient. The cache key is the resolved config
 * (JSON), so a differing env in a later request rebuilds rather than serving a
 * stale client — while the common case (static config) builds exactly once.
 */
let cached: { key: string; client: SSOJetClient } | undefined

export function getClient(options: SsojetOptions, env: EnvRecord): SSOJetClient {
  const input = resolveConfigInput(options, env)
  const key = JSON.stringify(input)
  if (!cached || cached.key !== key) {
    cached = { key, client: new SSOJetClient(input) }
  }
  return cached.client
}

/** Test-only: drop the memoized client. */
export function _resetClientCache(): void {
  cached = undefined
}
```

- [ ] **Step 4: Run, expect PASS (5 tests).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/config.ts packages/hono/test/config.test.ts
git commit -m "feat(hono): config resolution and cached client"
```

---

### Task 4: Cookie read/write with chunking

**Files:** Create `packages/hono/src/cookies.ts`; Test `packages/hono/test/cookies.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest'
import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import {
  writeSessionCookie, readSessionCookie, clearSessionCookie,
  writeTransactionCookie, readTransactionCookie, clearTransactionCookie,
  SESSION_COOKIE, TX_COOKIE,
} from '../src/cookies.js'
import { MAX_COOKIE_BYTES } from '@ssojet/server-js'

function app() {
  return new Hono()
}

describe('session cookie', () => {
  it('writes a small session as a single cookie with the right attributes', async () => {
    const a = app()
    a.get('/', (c) => { writeSessionCookie(c, 'sealed-value', { secure: true, ttlSec: 3600 }); return c.text('ok') })
    const res = await a.request('/')
    const setCookies = res.headers.getSetCookie()
    expect(setCookies.length).toBe(1)
    const cookie = setCookies[0]!
    expect(cookie).toContain(`${SESSION_COOKIE}=sealed-value`)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('Secure')
  })

  it('omits Secure when not secure', async () => {
    const a = app()
    a.get('/', (c) => { writeSessionCookie(c, 'v', { secure: false, ttlSec: 3600 }); return c.text('ok') })
    const cookie = (await a.request('/')).headers.getSetCookie()[0]!
    expect(cookie).not.toContain('Secure')
  })

  it('splits an oversized session across numbered chunk cookies and reads it back', async () => {
    const big = 'x'.repeat(MAX_COOKIE_BYTES * 2 + 10)
    const a = app()
    a.get('/set', (c) => { writeSessionCookie(c, big, { secure: true, ttlSec: 3600 }); return c.text('ok') })
    a.get('/get', (c) => c.text(readSessionCookie(c) ?? 'MISSING'))

    const setRes = await a.request('/set')
    const cookies = setRes.headers.getSetCookie()
    expect(cookies.length).toBe(3) // .0 .1 .2
    // Reassemble the cookie header a browser would send back:
    const header = cookies.map((c) => c.split(';')[0]).join('; ')
    const getRes = await a.request('/get', { headers: { cookie: header } })
    expect(await getRes.text()).toBe(big)
  })

  it('reads a single unchunked session cookie', async () => {
    const a = app()
    a.get('/get', (c) => c.text(readSessionCookie(c) ?? 'MISSING'))
    const res = await a.request('/get', { headers: { cookie: `${SESSION_COOKIE}=solo` } })
    expect(await res.text()).toBe('solo')
  })

  it('returns undefined when no session cookie is present', async () => {
    const a = app()
    a.get('/get', (c) => c.json({ v: readSessionCookie(c) ?? null }))
    expect(await (await a.request('/get')).json()).toEqual({ v: null })
  })

  it('clears the base cookie and a range of chunk cookies', async () => {
    const a = app()
    a.get('/', (c) => { clearSessionCookie(c); return c.text('ok') })
    const cookies = (await a.request('/')).headers.getSetCookie()
    // base + a few chunk slots, all Max-Age=0
    expect(cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`))).toBe(true)
    expect(cookies.every((c) => c.includes('Max-Age=0'))).toBe(true)
  })
})

describe('transaction cookie', () => {
  it('writes and reads the tx cookie with a short maxAge', async () => {
    const a = app()
    a.get('/set', (c) => { writeTransactionCookie(c, 'tx-sealed', { secure: true }); return c.text('ok') })
    a.get('/get', (c) => c.text(readTransactionCookie(c) ?? 'MISSING'))
    const setCookie = (await a.request('/set')).headers.getSetCookie()[0]!
    expect(setCookie).toContain(`${TX_COOKIE}=tx-sealed`)
    expect(setCookie).toContain('Max-Age=600')
    const got = await a.request('/get', { headers: { cookie: `${TX_COOKIE}=tx-sealed` } })
    expect(await got.text()).toBe('tx-sealed')
  })

  it('clears the tx cookie', async () => {
    const a = app()
    a.get('/', (c) => { clearTransactionCookie(c); return c.text('ok') })
    const cookie = (await a.request('/')).headers.getSetCookie()[0]!
    expect(cookie).toContain(`${TX_COOKIE}=`)
    expect(cookie).toContain('Max-Age=0')
  })
})
```

- [ ] **Step 2: Run it, expect FAIL.**

- [ ] **Step 3: Write `src/cookies.ts`**

```ts
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { chunkValue, joinChunks, MAX_COOKIE_BYTES } from '@ssojet/server-js'

export const SESSION_COOKIE = '__ssojet_session'
export const TX_COOKIE = '__ssojet_tx'
const TX_MAX_AGE_SEC = 600

interface BaseCookieOpts {
  httpOnly: true
  sameSite: 'Lax'
  path: '/'
  secure: boolean
}

function base(secure: boolean): BaseCookieOpts {
  return { httpOnly: true, sameSite: 'Lax', path: '/', secure }
}

/**
 * Indices of chunk cookies (`__ssojet_session.N`) the browser actually sent.
 * We only ever clear cookies that are present — Hono's `deleteCookie` emits a
 * Set-Cookie header unconditionally, so proactively clearing a fixed range
 * would bloat every response with dozens of useless headers.
 */
function presentChunkIndices(c: Context): number[] {
  const all = getCookie(c)
  const out: number[] = []
  for (const name of Object.keys(all)) {
    const m = name.match(/^__ssojet_session\.(\d+)$/)
    if (m) out.push(Number(m[1]))
  }
  return out
}

export function writeSessionCookie(c: Context, sealed: string, opts: { secure: boolean; ttlSec: number }): void {
  const chunks = chunkValue(sealed)
  const present = presentChunkIndices(c)

  if (chunks.length === 1) {
    setCookie(c, SESSION_COOKIE, chunks[0]!, { ...base(opts.secure), maxAge: opts.ttlSec })
    // Clear only stale chunk cookies the browser is still sending.
    for (const i of present) deleteCookie(c, `${SESSION_COOKIE}.${i}`, { path: '/' })
    return
  }

  // Multi-chunk: clear the single base cookie only if present, write numbered chunks,
  // then clear any higher-index chunks left over from a previously larger session.
  if (getCookie(c, SESSION_COOKIE) !== undefined) deleteCookie(c, SESSION_COOKIE, { path: '/' })
  chunks.forEach((chunk, i) => {
    setCookie(c, `${SESSION_COOKIE}.${i}`, chunk, { ...base(opts.secure), maxAge: opts.ttlSec })
  })
  for (const i of present) {
    if (i >= chunks.length) deleteCookie(c, `${SESSION_COOKIE}.${i}`, { path: '/' })
  }
}

export function readSessionCookie(c: Context): string | undefined {
  const solo = getCookie(c, SESSION_COOKIE)
  if (solo !== undefined) return solo
  const all = getCookie(c)
  const chunks: string[] = []
  for (let i = 0; ; i++) {
    const part = all[`${SESSION_COOKIE}.${i}`]
    if (part === undefined) break
    chunks.push(part)
  }
  return chunks.length > 0 ? joinChunks(chunks) : undefined
}

export function clearSessionCookie(c: Context): void {
  // Always clear the base cookie (idempotent), plus any chunk cookies present.
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  for (const i of presentChunkIndices(c)) deleteCookie(c, `${SESSION_COOKIE}.${i}`, { path: '/' })
}

export function writeTransactionCookie(c: Context, sealed: string, opts: { secure: boolean }): void {
  setCookie(c, TX_COOKIE, sealed, { ...base(opts.secure), maxAge: TX_MAX_AGE_SEC })
}

export function readTransactionCookie(c: Context): string | undefined {
  return getCookie(c, TX_COOKIE)
}

export function clearTransactionCookie(c: Context): void {
  deleteCookie(c, TX_COOKIE, { path: '/' })
}

export { MAX_COOKIE_BYTES }
```

- [ ] **Step 4: Run, expect PASS (8 tests).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/cookies.ts packages/hono/test/cookies.test.ts
git commit -m "feat(hono): session and transaction cookies with chunking"
```

---

### Task 5: Mock IdP test helper

**Files:** Create `packages/hono/test/mock-idp.ts`, `packages/hono/test/app.ts`

The adapter tests drive the REAL `SSOJetClient` end to end over HTTP, against an in-process IdP that stubs `globalThis.fetch`. This is a compact adapter-focused variant of core's fixture (kept local to avoid coupling packages via test code).

- [ ] **Step 1: Write `test/mock-idp.ts`**

```ts
import { SignJWT, exportJWK, generateKeyPair } from 'jose'

export const DOMAIN = 'test-tenant.auth.ssojet.com'
export const ISSUER = `https://${DOMAIN}/`
export const CLIENT_ID = 'client-abc'
export const CLIENT_SECRET = 'secret-xyz'
export const SESSION_KEY = 'a-session-secret-at-least-32-characters!!'

export interface MockIdp {
  install(): () => void
  /** Overrides applied to the id_token issued by the token endpoint. */
  idTokenOverrides: Record<string, unknown>
  calls: Array<{ url: string; method: string; body?: string }>
  tokenResponse: Record<string, unknown>
  supportsEndSession: boolean
}

export async function createMockIdp(): Promise<MockIdp> {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true })
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }

  const mock: MockIdp = {
    idTokenOverrides: {},
    calls: [],
    supportsEndSession: false,
    tokenResponse: { access_token: 'at-1', refresh_token: 'rt-1', token_type: 'Bearer', expires_in: 3600 },
    install: () => () => {},
  }

  async function issueIdToken(overrides: Record<string, unknown>) {
    const now = Math.floor(Date.now() / 1000)
    return new SignJWT({ nonce: 'test-nonce', email: 'user@example.com', name: 'Test User', ...overrides })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(ISSUER).setAudience(CLIENT_ID).setSubject('user-1')
      .setIssuedAt(now).setExpirationTime(now + 3600)
      .sign(privateKey)
  }

  mock.install = () => {
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? init.body : undefined
      mock.calls.push({ url, method, body })
      const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } })

      if (url.endsWith('/.well-known/openid-configuration')) {
        const doc: Record<string, unknown> = {
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}authorize`,
          token_endpoint: `${ISSUER}oauth2/token`,
          userinfo_endpoint: `${ISSUER}userinfo`,
          jwks_uri: `${ISSUER}.well-known/jwks.json`,
          code_challenge_methods_supported: ['S256'],
          id_token_signing_alg_values_supported: ['RS256'],
        }
        if (mock.supportsEndSession) doc.end_session_endpoint = `${ISSUER}oidc/logout`
        return json(doc)
      }
      if (url.endsWith('/.well-known/jwks.json')) return json({ keys: [jwk] })
      if (url.endsWith('/oauth2/token')) {
        return json({ ...mock.tokenResponse, id_token: await issueIdToken(mock.idTokenOverrides) })
      }
      return json({ error: 'not_found' }, 404)
    }) as typeof fetch
    return () => { globalThis.fetch = original }
  }

  return mock
}
```

- [ ] **Step 2: Write `test/helpers.ts`**

This file holds ONLY pure data and a pure function — it imports nothing from
`src/`, so it always resolves regardless of which source modules exist yet.
**Each test builds its own Hono app inline**, importing only the source modules
that exist by that task (`ssojet` from `middleware.js`, `requiresAuth` from
`guards.js`, `getAccessToken` from `token.js`). Do NOT create a shared
`buildTestApp` that imports the barrel — the barrel (`src/index.ts`) is built
last (Task 11), and a shared builder referencing every guard would fail to
resolve in the earlier tasks that only need `ssojet`.

```ts
import { DOMAIN, CLIENT_ID, CLIENT_SECRET, SESSION_KEY } from './mock-idp.js'
import type { SsojetOptions } from '../src/types.js'

/** Shared ssojet() options for the test app. */
export const TEST_OPTIONS: SsojetOptions = {
  domain: DOMAIN,
  clientId: CLIENT_ID,
  clientSecret: CLIENT_SECRET,
  appBaseUrl: 'https://myapp.com',
  sessionSecrets: [SESSION_KEY],
}

/** Turn a response's Set-Cookie headers into a request Cookie header. */
export function cookieHeader(setCookies: string[]): string {
  return setCookies.map((c) => c.split(';')[0]).join('; ')
}
```

(`test/helpers.ts` imports only a type from `src/types.ts`, which exists from
Task 2 — so it resolves. It does not import `ssojet`, so it never depends on the
barrel.)

The inline-app pattern each test uses looks like:

```ts
import { Hono } from 'hono'
import { ssojet } from '../src/middleware.js'
import { TEST_OPTIONS } from './helpers.js'

const app = new Hono()
app.use('*', ssojet(TEST_OPTIONS))
app.get('/me', (c) => c.json({ user: c.var.ssojet.user, auth: c.var.ssojet.isAuthenticated }))
```

`c.var.ssojet` is typed via the `ContextVariableMap` augmentation in `types.ts`,
so a plain `new Hono()` (no `<{ Variables }>` generic) already types it.

- [ ] **Step 3: Commit** (helpers are exercised by later tasks)

```bash
git add packages/hono/test/mock-idp.ts packages/hono/test/helpers.ts
git commit -m "test(hono): mock IdP and test helpers"
```

---

### Task 6: `ssojet()` middleware — session population + login route

**Files:** Create `packages/hono/src/middleware.ts`; Test `packages/hono/test/login.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { _resetClientCache } from '../src/config.js'
import { ssojet } from '../src/middleware.js'
import { TEST_OPTIONS } from './helpers.js'
import { createMockIdp, ISSUER, type MockIdp } from './mock-idp.js'

/** Inline app for this task — needs only ssojet() (middleware.ts). */
function buildTestApp() {
  const app = new Hono()
  app.use('*', ssojet(TEST_OPTIONS))
  app.get('/me', (c) => c.json({ user: c.var.ssojet.user, auth: c.var.ssojet.isAuthenticated }))
  return app
}

let mock: MockIdp
let restore: () => void

beforeEach(async () => {
  clearDiscoveryCache(); clearJwksCache(); _resetClientCache()
  mock = await createMockIdp(); restore = mock.install()
})
afterEach(() => restore())

describe('GET /auth/login', () => {
  it('redirects to the IdP authorize endpoint and sets the tx cookie', async () => {
    const res = await buildTestApp().request('/auth/login')
    expect(res.status).toBe(302)
    const loc = new URL(res.headers.get('location')!)
    expect(loc.origin + loc.pathname).toBe(`${ISSUER}authorize`)
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256')
    expect(loc.searchParams.get('client_id')).toBe('client-abc')
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('__ssojet_tx='))
    expect(setCookie).toBeDefined()
    expect(setCookie).toContain('HttpOnly')
  })

  it('forwards an allowlisted connection query param to the IdP', async () => {
    const res = await buildTestApp().request('/auth/login?connection=okta-acme')
    const loc = new URL(res.headers.get('location')!)
    expect(loc.searchParams.get('connection')).toBe('okta-acme')
  })

  it('carries returnTo through to the transaction (confined to a path)', async () => {
    const res = await buildTestApp().request('/auth/login?returnTo=/dashboard')
    // returnTo is sealed in the tx cookie; we assert the full round-trip in the callback test.
    expect(res.status).toBe(302)
  })
})

describe('unauthenticated request', () => {
  it('populates c.var.ssojet with a null user and does not throw', async () => {
    const res = await buildTestApp().request('/me')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ user: null, auth: false })
  })
})
```

- [ ] **Step 2: Run it, expect FAIL.**

- [ ] **Step 3: Write `src/middleware.ts`**

```ts
import type { Context, MiddlewareHandler } from 'hono'
import { CallbackError, type SSOJetClient } from '@ssojet/server-js'
import { getClient, type EnvRecord } from './config.js'
import type { SsojetOptions, SSOJetContextValue } from './types.js'
import {
  writeSessionCookie, readSessionCookie, clearSessionCookie,
  writeTransactionCookie, readTransactionCookie, clearTransactionCookie,
} from './cookies.js'

const LOGIN_PATH = '/auth/login'
const CALLBACK_PATH = '/auth/callback'
const LOGOUT_PATH = '/auth/logout'
/** Query params forwarded from /auth/login to the IdP as authorizationParams. */
const FORWARDED_PARAMS = ['connection', 'organization', 'login_hint', 'prompt']

/**
 * Per-request resolved client, keyed by the Hono Context object (the same
 * instance flows from middleware into route handlers within one request).
 * A WeakMap keeps this internal and off the typed context-variable map, so no
 * augmentation is needed and it never appears on `c.var`.
 */
const clientByContext = new WeakMap<Context, SSOJetClient>()

/** Read the client the middleware resolved for this request. */
export function clientFor(c: Context): SSOJetClient {
  const client = clientByContext.get(c)
  if (!client) {
    throw new Error('ssojet() middleware must run before requiresAuth()/getAccessToken()')
  }
  return client
}

function envFrom(c: Context): EnvRecord {
  // Workers put bindings on c.env; Node exposes process.env. Merge, options-first later.
  const fromContext = (c.env ?? {}) as EnvRecord
  const fromProcess = (typeof process !== 'undefined' && process.env ? process.env : {}) as EnvRecord
  return { ...fromProcess, ...fromContext }
}

function isSecure(client: SSOJetClient): boolean {
  return client.config.appBaseUrl.startsWith('https:')
}

export function ssojet(options: SsojetOptions = {}): MiddlewareHandler {
  return async (c, next) => {
    const client = getClient(options, envFrom(c))
    clientByContext.set(c, client)

    const path = c.req.path
    if (path === LOGIN_PATH) return handleLogin(c, client, options)
    if (path === CALLBACK_PATH) return handleCallback(c, client)
    if (path === LOGOUT_PATH) return handleLogout(c, client)

    await populateSession(c, client)
    await next()
  }
}

async function populateSession(c: Context, client: SSOJetClient): Promise<void> {
  const cookie = readSessionCookie(c)
  let value: SSOJetContextValue = { user: null, isAuthenticated: false, session: null }
  if (cookie) {
    try {
      const session = await client.readSession(cookie)
      value = { user: session.user, isAuthenticated: true, session }
    } catch {
      // Invalid/expired/foreign-tenant session — treat as anonymous.
    }
  }
  c.set('ssojet', value)
}

async function handleLogin(c: Context, client: SSOJetClient, _options: SsojetOptions): Promise<Response> {
  const returnTo = c.req.query('returnTo')
  const authorizationParams: Record<string, string> = {}
  for (const key of FORWARDED_PARAMS) {
    const v = c.req.query(key)
    if (v !== undefined) authorizationParams[key] = v
  }
  const { authorizationUrl, transactionCookie } = await client.startLogin({
    ...(returnTo ? { returnTo } : {}),
    ...(Object.keys(authorizationParams).length ? { authorizationParams } : {}),
  })
  writeTransactionCookie(c, transactionCookie, { secure: isSecure(client) })
  return c.redirect(authorizationUrl, 302)
}

async function handleCallback(c: Context, client: SSOJetClient): Promise<Response> {
  try {
    const { sessionCookie, returnTo } = await client.handleCallback({
      code: c.req.query('code'),
      state: c.req.query('state'),
      transactionCookie: readTransactionCookie(c),
      error: c.req.query('error'),
      error_description: c.req.query('error_description'),
    })
    writeSessionCookie(c, sessionCookie, { secure: isSecure(client), ttlSec: client.config.sessionTtlSec })
    clearTransactionCookie(c)
    return c.redirect(returnTo, 302)
  } catch (err) {
    // Never echo IdP-supplied text (error_description is attacker-controllable).
    clearTransactionCookie(c)
    const status = err instanceof CallbackError ? 400 : 500
    return c.json({ error: 'authentication_failed' }, status)
  }
}

async function handleLogout(c: Context, client: SSOJetClient): Promise<Response> {
  const cookie = readSessionCookie(c)
  let idToken: string | undefined
  if (cookie) {
    try { idToken = (await client.readSession(cookie)).idToken } catch { /* anonymous */ }
  }
  const returnTo = c.req.query('returnTo')
  const { redirectTo } = await client.logout({
    ...(returnTo ? { returnTo } : {}),
    ...(idToken ? { idToken } : {}),
  })
  clearSessionCookie(c)
  clearTransactionCookie(c)
  return c.redirect(redirectTo, 302)
}
```

- [ ] **Step 4: Run, expect PASS (4 tests: 3 login + 1 unauthenticated).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/middleware.ts packages/hono/test/login.test.ts
git commit -m "feat(hono): ssojet() middleware with login route and session population"
```

---

### Task 7: Callback and logout — full flow

**Files:** Test `packages/hono/test/flow.test.ts` (middleware already implements them)

This task adds no source — it verifies the callback and logout routes end to end through the middleware written in Task 6.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { _resetClientCache } from '../src/config.js'
import { ssojet } from '../src/middleware.js'
import { TEST_OPTIONS, cookieHeader } from './helpers.js'
import { createMockIdp, ISSUER, type MockIdp } from './mock-idp.js'

/** Inline app — needs only ssojet() plus a /me route for the auth-check test. */
function buildTestApp() {
  const app = new Hono()
  app.use('*', ssojet(TEST_OPTIONS))
  app.get('/me', (c) => c.json({ user: c.var.ssojet.user, auth: c.var.ssojet.isAuthenticated }))
  return app
}

let mock: MockIdp
let restore: () => void

beforeEach(async () => {
  clearDiscoveryCache(); clearJwksCache(); _resetClientCache()
  mock = await createMockIdp(); restore = mock.install()
})
afterEach(() => restore())

/** Drive login → capture state+tx → issue matching nonce → callback. Returns the session cookie header. */
async function completeLogin(app: ReturnType<typeof buildTestApp>, returnTo = '/dashboard') {
  const login = await app.request(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`)
  const authUrl = new URL(login.headers.get('location')!)
  const state = authUrl.searchParams.get('state')!
  const nonce = authUrl.searchParams.get('nonce')!
  mock.idTokenOverrides = { nonce } // IdP stamps the matching nonce
  const txHeader = cookieHeader(login.headers.getSetCookie())
  const cb = await app.request(`/auth/callback?code=auth-code&state=${state}`, { headers: { cookie: txHeader } })
  return { cb, sessionHeader: cookieHeader(cb.headers.getSetCookie()) }
}

describe('full login flow', () => {
  it('completes the callback, sets a session cookie, and redirects to returnTo', async () => {
    const app = buildTestApp()
    const { cb } = await completeLogin(app, '/dashboard')
    expect(cb.status).toBe(302)
    expect(cb.headers.get('location')).toBe('/dashboard')
    expect(cb.headers.getSetCookie().some((c) => c.startsWith('__ssojet_session'))).toBe(true)
    // tx cookie cleared:
    expect(cb.headers.getSetCookie().some((c) => c.startsWith('__ssojet_tx=') && c.includes('Max-Age=0'))).toBe(true)
  })

  it('authenticates subsequent requests carrying the session cookie', async () => {
    const app = buildTestApp()
    const { sessionHeader } = await completeLogin(app)
    const me = await app.request('/me', { headers: { cookie: sessionHeader } })
    expect(await me.json()).toEqual({ user: expect.objectContaining({ sub: 'user-1' }), auth: true })
  })

  it('rejects a forged state with 400 and no session cookie', async () => {
    const app = buildTestApp()
    const login = await app.request('/auth/login')
    const txHeader = cookieHeader(login.headers.getSetCookie())
    const cb = await app.request('/auth/callback?code=auth-code&state=forged', { headers: { cookie: txHeader } })
    expect(cb.status).toBe(400)
    expect(await cb.json()).toEqual({ error: 'authentication_failed' })
    expect(cb.headers.getSetCookie().some((c) => c.startsWith('__ssojet_session') && !c.includes('Max-Age=0'))).toBe(false)
  })

  it('does not echo attacker-supplied error_description', async () => {
    const app = buildTestApp()
    const cb = await app.request('/auth/callback?error=access_denied&error_description=<script>alert(1)</script>')
    expect(cb.status).toBe(400)
    const text = await cb.text()
    expect(text).not.toContain('<script>')
    expect(text).not.toContain('access_denied')
  })
})

describe('logout', () => {
  it('clears the session cookie and redirects (local-only when no end_session_endpoint)', async () => {
    const app = buildTestApp()
    const { sessionHeader } = await completeLogin(app)
    const out = await app.request('/auth/logout?returnTo=/bye', { headers: { cookie: sessionHeader } })
    expect(out.status).toBe(302)
    expect(out.headers.get('location')).toBe('https://myapp.com/bye')
    expect(out.headers.getSetCookie().some((c) => c.startsWith('__ssojet_session') && c.includes('Max-Age=0'))).toBe(true)
  })

  it('redirects to the IdP end_session_endpoint once discovery advertises it', async () => {
    mock.supportsEndSession = true
    clearDiscoveryCache()
    const app = buildTestApp()
    const { sessionHeader } = await completeLogin(app)
    clearDiscoveryCache() // force re-discovery with end_session now present
    const out = await app.request('/auth/logout?returnTo=/bye', { headers: { cookie: sessionHeader } })
    const loc = new URL(out.headers.get('location')!)
    expect(loc.origin + loc.pathname).toBe(`${ISSUER}oidc/logout`)
    expect(loc.searchParams.get('post_logout_redirect_uri')).toBe('https://myapp.com/bye')
    expect(loc.searchParams.get('id_token_hint')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run it.** Expected: PASS (6 tests). If the "authenticates subsequent requests" test fails on the nonce, re-check that `completeLogin` sets `mock.idTokenOverrides = { nonce }` BEFORE the callback request — the IdP must stamp the transaction's nonce into the id_token.

- [ ] **Step 3: Commit**

```bash
git add packages/hono/test/flow.test.ts
git commit -m "test(hono): full login, callback, and logout flow"
```

---

### Task 8: `requiresAuth` guard with content negotiation

**Files:** Create `packages/hono/src/guards.ts`; Test `packages/hono/test/guards.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { _resetClientCache } from '../src/config.js'
import { ssojet } from '../src/middleware.js'
import { requiresAuth } from '../src/guards.js'
import { TEST_OPTIONS, cookieHeader } from './helpers.js'
import { createMockIdp, type MockIdp } from './mock-idp.js'

/** Inline app — ssojet() plus a requiresAuth-guarded /protected route. */
function buildTestApp() {
  const app = new Hono()
  app.use('*', ssojet(TEST_OPTIONS))
  app.get('/protected', requiresAuth(), (c) => c.json({ sub: c.var.ssojet.user!.sub }))
  return app
}

let mock: MockIdp
let restore: () => void
beforeEach(async () => {
  clearDiscoveryCache(); clearJwksCache(); _resetClientCache()
  mock = await createMockIdp(); restore = mock.install()
})
afterEach(() => restore())

async function login(app: ReturnType<typeof buildTestApp>) {
  const l = await app.request('/auth/login')
  const u = new URL(l.headers.get('location')!)
  mock.idTokenOverrides = { nonce: u.searchParams.get('nonce') }
  const cb = await app.request(`/auth/callback?code=c&state=${u.searchParams.get('state')}`, { headers: { cookie: cookieHeader(l.headers.getSetCookie()) } })
  return cookieHeader(cb.headers.getSetCookie())
}

describe('requiresAuth', () => {
  it('allows an authenticated request through', async () => {
    const app = buildTestApp()
    const session = await login(app)
    const res = await app.request('/protected', { headers: { cookie: session } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ sub: 'user-1' })
  })

  it('returns 401 JSON for an unauthenticated API request', async () => {
    const res = await buildTestApp().request('/protected', { headers: { accept: 'application/json' } })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })

  it('redirects an unauthenticated browser request to login with returnTo', async () => {
    const res = await buildTestApp().request('/protected', { headers: { accept: 'text/html' } })
    expect(res.status).toBe(302)
    const loc = new URL(res.headers.get('location')!, 'https://myapp.com')
    expect(loc.pathname).toBe('/auth/login')
    expect(loc.searchParams.get('returnTo')).toBe('/protected')
  })
})
```

- [ ] **Step 2: Run it, expect FAIL.**

- [ ] **Step 3: Write `src/guards.ts`**

```ts
import type { Context, MiddlewareHandler } from 'hono'
import type { SSOJetContextValue } from './types.js'

function ctx(c: Context): SSOJetContextValue {
  return c.get('ssojet') ?? { user: null, isAuthenticated: false, session: null }
}

function wantsHtml(c: Context): boolean {
  return (c.req.header('accept') ?? '').includes('text/html')
}

/** Guards a route. Authenticated → next; browser → redirect to login; API → 401. */
export function requiresAuth(): MiddlewareHandler {
  return async (c, next) => {
    if (ctx(c).isAuthenticated) return next()
    if (wantsHtml(c)) {
      const returnTo = encodeURIComponent(c.req.path)
      return c.redirect(`/auth/login?returnTo=${returnTo}`, 302)
    }
    return c.json({ error: 'unauthorized' }, 401)
  }
}

/** Requires a claim to equal a value. Assumes requiresAuth ran first. */
export function claimEquals(claim: string, value: unknown): MiddlewareHandler {
  return async (c, next) => {
    const user = ctx(c).user
    if (!user || user[claim] !== value) return c.json({ error: 'forbidden' }, 403)
    return next()
  }
}

/** Requires an array-valued claim to contain all given values. */
export function claimIncludes(claim: string, ...values: unknown[]): MiddlewareHandler {
  return async (c, next) => {
    const user = ctx(c).user
    const actual = user?.[claim]
    const list = Array.isArray(actual) ? actual : typeof actual === 'string' ? actual.split(' ') : []
    if (!user || !values.every((v) => list.includes(v))) return c.json({ error: 'forbidden' }, 403)
    return next()
  }
}
```

- [ ] **Step 4: Run, expect PASS (3 tests).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/guards.ts packages/hono/test/guards.test.ts
git commit -m "feat(hono): requiresAuth, claimEquals, claimIncludes"
```

---

### Task 9: `claimEquals` / `claimIncludes` tests

**Files:** Test `packages/hono/test/claims.test.ts`

The functions were written in Task 8; this task tests them directly (authorization logic deserves its own coverage).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { _resetClientCache } from '../src/config.js'
import { ssojet } from '../src/middleware.js'
import { requiresAuth, claimEquals, claimIncludes } from '../src/guards.js'
import { TEST_OPTIONS, cookieHeader } from './helpers.js'
import { createMockIdp, type MockIdp } from './mock-idp.js'

let mock: MockIdp
let restore: () => void
beforeEach(async () => {
  clearDiscoveryCache(); clearJwksCache(); _resetClientCache()
  mock = await createMockIdp(); restore = mock.install()
})
afterEach(() => restore())

function appWithClaims() {
  const app = new Hono()
  app.use('*', ssojet(TEST_OPTIONS))
  app.get('/admin', requiresAuth(), claimEquals('role', 'admin'), (c) => c.text('admin ok'))
  app.get('/reports', requiresAuth(), claimIncludes('permissions', 'read:reports'), (c) => c.text('reports ok'))
  return app
}

async function loginWith(app: ReturnType<typeof appWithClaims>, extraClaims: Record<string, unknown>) {
  const l = await app.request('/auth/login')
  const u = new URL(l.headers.get('location')!)
  mock.idTokenOverrides = { nonce: u.searchParams.get('nonce'), ...extraClaims }
  const cb = await app.request(`/auth/callback?code=c&state=${u.searchParams.get('state')}`, { headers: { cookie: cookieHeader(l.headers.getSetCookie()) } })
  return cookieHeader(cb.headers.getSetCookie())
}

describe('claimEquals', () => {
  it('allows a matching claim', async () => {
    const app = appWithClaims()
    const s = await loginWith(app, { role: 'admin' })
    expect((await app.request('/admin', { headers: { cookie: s } })).status).toBe(200)
  })
  it('forbids a non-matching claim', async () => {
    const app = appWithClaims()
    const s = await loginWith(app, { role: 'user' })
    expect((await app.request('/admin', { headers: { cookie: s } })).status).toBe(403)
  })
})

describe('claimIncludes', () => {
  it('allows when the array claim contains the value', async () => {
    const app = appWithClaims()
    const s = await loginWith(app, { permissions: ['read:reports', 'write:reports'] })
    expect((await app.request('/reports', { headers: { cookie: s } })).status).toBe(200)
  })
  it('allows when a space-delimited string claim contains the value', async () => {
    const app = appWithClaims()
    const s = await loginWith(app, { permissions: 'read:reports write:reports' })
    expect((await app.request('/reports', { headers: { cookie: s } })).status).toBe(200)
  })
  it('forbids when the value is absent', async () => {
    const app = appWithClaims()
    const s = await loginWith(app, { permissions: ['write:reports'] })
    expect((await app.request('/reports', { headers: { cookie: s } })).status).toBe(403)
  })
})
```

- [ ] **Step 2: Run it, expect FAIL** — `claimEquals`/`claimIncludes` are already implemented (Task 8), so this fails only if a claim assertion is wrong, not on resolution. If it passes immediately, that is acceptable here since the implementation predates the test; the point of this task is to add dedicated authorization coverage.

- [ ] **Step 3: No new implementation.** Run, expect PASS (5 tests).

- [ ] **Step 4: Commit**

```bash
git add packages/hono/test/claims.test.ts
git commit -m "test(hono): claimEquals and claimIncludes authorization"
```

---

### Task 10: `getAccessToken(c)` with cookie rewrite on refresh

**Files:** Create `packages/hono/src/token.ts`; Test `packages/hono/test/token.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { _resetClientCache } from '../src/config.js'
import { ssojet } from '../src/middleware.js'
import { requiresAuth } from '../src/guards.js'
import { getAccessToken } from '../src/token.js'
import { TEST_OPTIONS, cookieHeader } from './helpers.js'
import { createMockIdp, type MockIdp } from './mock-idp.js'

/** Inline app — ssojet() plus a /token route behind requiresAuth that calls getAccessToken. */
function buildTestApp() {
  const app = new Hono()
  app.use('*', ssojet(TEST_OPTIONS))
  app.get('/token', requiresAuth(), async (c) => c.json({ accessToken: await getAccessToken(c) }))
  return app
}

let mock: MockIdp
let restore: () => void
beforeEach(async () => {
  clearDiscoveryCache(); clearJwksCache(); _resetClientCache()
  mock = await createMockIdp(); restore = mock.install()
})
afterEach(() => restore())

async function login(app: ReturnType<typeof buildTestApp>) {
  const l = await app.request('/auth/login')
  const u = new URL(l.headers.get('location')!)
  mock.idTokenOverrides = { nonce: u.searchParams.get('nonce') }
  const cb = await app.request(`/auth/callback?code=c&state=${u.searchParams.get('state')}`, { headers: { cookie: cookieHeader(l.headers.getSetCookie()) } })
  return cookieHeader(cb.headers.getSetCookie())
}

describe('getAccessToken', () => {
  it('returns the current access token when it is still valid', async () => {
    const app = buildTestApp()
    const session = await login(app)
    const res = await app.request('/token', { headers: { cookie: session } })
    expect(await res.json()).toEqual({ accessToken: 'at-1' })
    // No new token endpoint call beyond the initial code exchange:
    expect(mock.calls.filter((c) => c.url.endsWith('/oauth2/token')).length).toBe(1)
  })

  it('refreshes when the token is near expiry and rewrites the session cookie', async () => {
    // Force the minted session to look already-expired by setting expires_in negative.
    mock.tokenResponse = { access_token: 'at-1', refresh_token: 'rt-1', token_type: 'Bearer', expires_in: -10 }
    const app = buildTestApp()
    const session = await login(app)
    // Next refresh returns a rotated access token.
    mock.tokenResponse = { access_token: 'at-2', refresh_token: 'rt-2', token_type: 'Bearer', expires_in: 3600 }
    const res = await app.request('/token', { headers: { cookie: session } })
    expect(await res.json()).toEqual({ accessToken: 'at-2' })
    // A fresh session cookie is issued reflecting the rotated tokens:
    expect(res.headers.getSetCookie().some((c) => c.startsWith('__ssojet_session'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run it, expect FAIL** (`cannot resolve ../src/token.js` once `/token` route calls it; the route in app.ts already imports getAccessToken, so the whole suite fails to load — that is the expected red state).

- [ ] **Step 3: Write `src/token.ts`**

```ts
import type { Context } from 'hono'
import { TokenError } from '@ssojet/server-js'
import { clientFor } from './middleware.js'
import { writeSessionCookie } from './cookies.js'

/**
 * Returns a valid access token for the current session, refreshing if needed.
 * On refresh, the rotated session is re-sealed and the session cookie is
 * rewritten on this response so the new tokens persist. Throws TokenError if
 * there is no authenticated session.
 */
export async function getAccessToken(c: Context): Promise<string> {
  const value = c.get('ssojet') ?? { user: null, isAuthenticated: false, session: null }
  if (!value.session) {
    throw new TokenError('No authenticated session; call getAccessToken only behind requiresAuth')
  }
  const client = clientFor(c)
  const { accessToken, session, changed } = await client.getAccessToken(value.session)
  if (changed) {
    const secure = client.config.appBaseUrl.startsWith('https:')
    writeSessionCookie(c, await client.sealSession(session), { secure, ttlSec: client.config.sessionTtlSec })
    // Keep the in-request context consistent for any later handler.
    c.set('ssojet', { user: session.user, isAuthenticated: true, session })
  }
  return accessToken
}
```

- [ ] **Step 4: Run, expect PASS (2 tests).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/token.ts packages/hono/test/token.test.ts
git commit -m "feat(hono): getAccessToken with refresh and cookie rewrite"
```

---

### Task 11: Public barrel

**Files:** Create `packages/hono/src/index.ts`; Test `packages/hono/test/index.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest'
import * as api from '../src/index.js'

describe('public API', () => {
  it('exports the middleware and guards', () => {
    expect(typeof api.ssojet).toBe('function')
    expect(typeof api.requiresAuth).toBe('function')
    expect(typeof api.claimEquals).toBe('function')
    expect(typeof api.claimIncludes).toBe('function')
    expect(typeof api.getAccessToken).toBe('function')
  })

  it('does not leak internal cookie/config helpers', () => {
    expect('writeSessionCookie' in api).toBe(false)
    expect('getClient' in api).toBe(false)
    expect('clientFor' in api).toBe(false)
  })
})
```

- [ ] **Step 2: Run it, expect FAIL.**

- [ ] **Step 3: Write `src/index.ts`**

```ts
export { ssojet } from './middleware.js'
export { requiresAuth, claimEquals, claimIncludes } from './guards.js'
export { getAccessToken } from './token.js'
export type { SSOJetVars, SSOJetContextValue, SsojetOptions } from './types.js'

// Re-export the error types apps will catch and the user claim type.
export {
  SSOJetError, ConfigError, CallbackError, TokenError, SessionError,
} from '@ssojet/server-js'
export type { SessionData, UserClaims } from '@ssojet/server-js'
```

Note `clientFor` is exported from `middleware.ts` for internal use by `token.ts`, but is deliberately NOT re-exported here.

- [ ] **Step 4: Run, expect PASS (2 tests).**

- [ ] **Step 5: Commit**

```bash
git add packages/hono/src/index.ts packages/hono/test/index.test.ts
git commit -m "feat(hono): public API barrel"
```

---

### Task 12: Full-suite verification and edge purity

**Files:** none — verification only.

- [ ] **Step 1: Run the whole hono suite**

Run: `pnpm --filter @ssojet/hono test`
Expected: all pass — ~30 tests (config 5, cookies 8, login 4, flow 6, guards 3, claims 5, token 2, index 2; some counts approximate).

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @ssojet/hono typecheck`
Expected: clean. If `c.env` typing complains, cast via `EnvRecord` as the code already does.

- [ ] **Step 3: Build and run the edge-purity guard**

Run: `pnpm --filter @ssojet/hono build && pnpm --filter @ssojet/hono check:edge`
Expected: build succeeds; guard reports `OK: 1 bundle file(s) contain no Node built-in imports.`

Note: `middleware.ts` references `process` (via `typeof process !== 'undefined'`). This is a runtime feature-detect, NOT an import, so the bundle contains no `node:` specifier and the guard passes. Confirm this is the case; if the guard flags `process`, the guard's patterns only match imports and should not — report if it does.

- [ ] **Step 4: Confirm the whole monorepo is green**

Run from repo root: `pnpm test`
Expected: both `@ssojet/server-js` (111) and `@ssojet/hono` (~31) suites pass.

- [ ] **Step 5: Confirm the dependency surface**

Run: `node -e "const p=require('./packages/hono/package.json'); console.log('deps', Object.keys(p.dependencies), 'peer', Object.keys(p.peerDependencies))"`
Expected: `deps [ '@ssojet/server-js' ] peer [ 'hono' ]`.

- [ ] **Step 6: Commit**

```bash
git commit --allow-empty -m "chore(hono): v0.1.0 complete — thin Hono adapter over auth-core"
```

---

## Definition of done

- [ ] The 5-line quick-start compiles and runs: `ssojet()` mounts login/callback/logout, `requiresAuth()` guards, `c.var.ssojet.user` is typed.
- [ ] Full login → callback → authenticated request → logout works end to end against the mock IdP.
- [ ] Forged state and IdP-error callbacks return 400 without echoing attacker input.
- [ ] Session cookies chunk above 4KB and reassemble on read.
- [ ] `getAccessToken` refreshes an expired token and rewrites the session cookie.
- [ ] `requiresAuth` redirects browsers and 401s API clients; `claimEquals`/`claimIncludes` enforce authorization.
- [ ] Logout is local-only today and upgrades to RP-initiated purely from discovery (proven by a test that flips `supportsEndSession`).
- [ ] Edge-purity guard passes; deps = `@ssojet/server-js`, peer = `hono`.

## Deferred to a later plan

The package README, the five runtime example apps (Workers/Vercel Edge/Node/Bun/Deno), the end-to-end usage doc, the publish guide, and the launch social post. (This plan produces the working, tested package those will document.)
