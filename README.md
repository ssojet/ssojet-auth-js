# SSOJet Auth SDKs for JavaScript

> **Enterprise SSO for JavaScript & TypeScript — edge-native, on every runtime.**

[![runtimes](https://img.shields.io/badge/runs%20on-Workers%20·%20Vercel%20Edge%20·%20Node%20·%20Bun%20·%20Deno-000?logo=cloudflare)](#runs-everywhere)
[![zero node: imports](https://img.shields.io/badge/node%3A%20imports-0-3fb950)](#design-principles)

The monorepo for [SSOJet](https://ssojet.com)'s JavaScript authentication SDKs. Add OpenID Connect SSO to your app in five lines, and run the *same code* on Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno — built entirely on Web Standards, with **zero `node:` imports**.

📚 **[Documentation](https://ssojet.com/docs)** &nbsp;·&nbsp; 🌐 **[ssojet.com](https://ssojet.com)**

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())                                    // mounts /auth/login|callback|logout
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))

export default app
```

---

## Packages

| Package | npm | Description |
|---|---|---|
| **[`@ssojet/hono`](./packages/hono)** | [![npm](https://img.shields.io/npm/v/@ssojet/hono?color=cb3837)](https://www.npmjs.com/package/@ssojet/hono) | Five-line SSOJet auth for [Hono](https://hono.dev). Start here if you use Hono. |
| **[`@ssojet/server-js`](./packages/server-js)** | [![npm](https://img.shields.io/npm/v/@ssojet/server-js?color=cb3837)](https://www.npmjs.com/package/@ssojet/server-js) | The framework-free OpenID Connect engine. Use directly to build an adapter for another framework. |

More framework adapters (Express, Fastify, Elysia, …) are thin layers over `@ssojet/server-js` and will land here.

---

## Runs everywhere

| Cloudflare Workers | Vercel Edge | Node.js 18+ | Bun | Deno |
|:---:|:---:|:---:|:---:|:---:|
| ✅ | ✅ | ✅ | ✅ | ✅ |

One codebase, no per-runtime shims. On the edge, token validation and session decryption happen **in-isolate** — no database round-trip. See runnable examples for every runtime in **[`examples/`](./examples)**.

---

## Quick start

```bash
npm install @ssojet/hono hono
```

Set five environment variables and add one middleware — full walkthrough in the **[`@ssojet/hono` README](./packages/hono)**. Grab your credentials from the [SSOJet dashboard](https://ssojet.com/docs).

---

## Examples

Copy-paste-ready apps for every runtime, each using the published `@ssojet/hono`:

| [Cloudflare Workers](./examples/cloudflare-workers) · [Vercel Edge](./examples/vercel-edge) · [Node.js](./examples/node) · [Bun](./examples/bun) · [Deno](./examples/deno) |
|---|

---

## Design principles

- **Edge-pure.** No `node:` imports, no `Buffer`, no `process` in the core. All cryptography via Web Crypto — enforced by a CI guard that fails the build if a Node built-in reaches the bundle.
- **Secure by construction.** PKCE (S256), `state`/`nonce` validation, RS256 JWKS verification, encrypted stateless sessions with key rotation, and open-redirect confinement — on by default.
- **Thin adapters, shared core.** Each framework SDK is a small binding over `@ssojet/server-js`, which does all the OIDC work as plain data.

---

## Repository layout

```
packages/
├── server-js/     @ssojet/server-js  — framework-free OIDC engine
└── hono/          @ssojet/hono        — Hono adapter
examples/          runnable apps for Workers, Vercel Edge, Node, Bun, Deno
docs/              specs, plans
PUBLISHING.md      npm release guide
```

## Development

```bash
pnpm install
pnpm build        # builds all packages
pnpm test         # runs every package's test suite
pnpm typecheck
```

Publishing is documented in **[PUBLISHING.md](./PUBLISHING.md)**.

---

## License

MIT © [SSOJet](https://ssojet.com)
