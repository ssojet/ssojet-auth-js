---
title: "One Codebase, Five Runtimes: Edge-Native SSO with SSOJet and Hono"
description: "Write your authentication once and run it on Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno — with no polyfills, no compatibility flags, and no per-platform rewrites."
tags: [ssojet, hono, edge, web-standards, cloudflare-workers, deno, bun, sso]
canonical: ""
---

# One Codebase, Five Runtimes: Edge-Native SSO with SSOJet and Hono

The JavaScript server runtime is not one thing anymore. A single company might run its marketing site on Cloudflare Workers, its dashboard API on Vercel Edge, a background service on Node.js, a new microservice on Bun, and an internal tool on Deno. Most libraries handle this by shipping a Node build and hoping the polyfills hold. Authentication libraries, in particular, tend to reach for `node:crypto` and fall over the moment you deploy them to an isolate.

`@ssojet/hono` takes the opposite approach. It is written against Web Standards from the first line, so the *same build* runs unmodified on every one of those runtimes. This article is about why that matters and how it is enforced.

## The problem with "edge-compatible"

Plenty of libraries claim to be edge-compatible. In practice that often means "we tested it once on Workers and added a polyfill." The failure mode is familiar: it builds fine, it passes your tests on Node, and then it throws `Cannot find module 'node:crypto'` in production on the isolate — or it silently pulls in a 300 KB polyfill that blows your cold-start budget.

The root cause is that authentication is crypto-heavy. Verifying a JWT signature, sealing a session, generating a PKCE challenge — historically these all went through Node's `crypto` module, which does not exist in a V8 isolate.

## Web Standards, all the way down

Every modern runtime — Workers, Vercel Edge, Node 18+, Bun, Deno — implements the same web-platform primitives: the [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API), `fetch`, `Request`, `Response`, and `TextEncoder`. If you build only on those, you build once.

`@ssojet/hono` and its engine, `@ssojet/server-js`, do exactly that:

- JWT signature verification and PKCE challenges use `crypto.subtle`.
- Session sealing uses AES-256-GCM through the same Web Crypto interface.
- Network calls to the identity provider use `fetch`.
- Cookies and redirects use `Request`/`Response`.

There is exactly one dependency, `jose`, which is itself a Web Crypto library. There are no `node:` imports anywhere in the runtime path.

## How the guarantee is enforced

"We don't use Node APIs" is easy to say and easy to regress — one convenient `import { randomUUID } from 'node:crypto'` and you have quietly broken every edge deployment. So the promise is enforced in CI, not just documented.

The build produces a single bundle, and a guard script scans that bundle for any `node:` specifier (and bare Node built-ins like `crypto`, `fs`, `buffer`). If it finds one, the build fails. A regression cannot merge. That is the difference between a library that *happens* to run on the edge today and one that is *designed* to.

## The same five lines, five ways

Here is the entire application. It does not change between runtimes:

```ts
const app = new Hono()
app.use('*', ssojet())
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))
```

What changes is only the bootstrap — how each runtime hands HTTP requests to the app:

```ts
// Cloudflare Workers / Bun
export default app

// Node.js
import { serve } from '@hono/node-server'
serve({ fetch: app.fetch, port: 8787 })

// Deno
Deno.serve(app.fetch)

// Vercel Edge
export const config = { runtime: 'edge' }
export default handle(app)
```

The [examples directory](https://github.com/ssojet/ssojet-hono/tree/master/examples) contains all five as complete, runnable projects. Copy the folder for your platform, add your SSOJet credentials, and run.

## What you get for free at the edge

Running auth at the edge is not just a portability nicety — it changes the performance characteristics of every request.

- **Token validation happens in the isolate.** The ID token is verified against the provider's JWKS using keys cached in-process. No round-trip to a central auth database sits between your user and your handler.
- **Sessions are stateless.** The session is an encrypted cookie, not a row in a store you have to look up. There is nothing to provision and nothing to query.
- **Unauthorized requests are rejected before your logic runs.** `requiresAuth()` returns a `401` (or a redirect) at the edge, closest to the user, before the request reaches anything expensive.

## Try it

```bash
npm install @ssojet/hono hono
```

- npm: [`@ssojet/hono`](https://www.npmjs.com/package/@ssojet/hono)
- Examples for every runtime: [github.com/ssojet/ssojet-hono/examples](https://github.com/ssojet/ssojet-hono/tree/master/examples)
- Documentation: [ssojet.com/docs](https://ssojet.com/docs)
