---
title: "Adding SSOJet SSO to a Hono App on Cloudflare Workers: A Practical Guide"
description: "Add SSOJet login, logout, sessions, and token refresh to a Hono app on Cloudflare Workers with one middleware call — and run the same code on Node, Bun, Deno, and Vercel Edge."
tags: [ssojet, hono, cloudflare-workers, sso, oidc, edge, typescript]
canonical: ""
---

# Adding SSOJet SSO to a Hono App on Cloudflare Workers: A Practical Guide

If you have shipped anything on Cloudflare Workers lately, you have probably reached for [Hono](https://hono.dev). It is small, fast, and speaks Web Standards, which is exactly what the Workers runtime wants. The one thing that has always been awkward at the edge is enterprise single sign-on. Adding SSO usually meant hand-writing an OpenID Connect handler, gluing together PKCE and state validation from a gist, and then discovering that half of it depends on Node APIs that do not exist in a Worker.

`@ssojet/hono` removes that step. It is a first-party [SSOJet](https://ssojet.com) middleware for Hono that handles login, logout, sessions, and token refresh — and it is built entirely on Web Standards, so the same code runs on Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno without changes.

## TL;DR

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))

export default app
```

That single `ssojet()` call mounts `/auth/login`, `/auth/callback`, and `/auth/logout`, verifies ID tokens, manages an encrypted session, and puts the authenticated user on `c.var.ssojet`. You did not write an OpenID Connect handler, and you did not add a `nodejs_compat` flag.

## Securing your app with `@ssojet/hono`

Start by creating an application in the [SSOJet dashboard](https://ssojet.com/docs) and noting its domain, client ID, and client secret. Then install the package:

```bash
npm install @ssojet/hono hono
```

Configuration comes from the environment, so your application code stays at a handful of lines. On Cloudflare Workers these values arrive through `c.env`; locally you put them in `.dev.vars`:

```bash
SSOJET_DOMAIN=your-tenant.auth.ssojet.com
SSOJET_CLIENT_ID=your-client-id
SSOJET_CLIENT_SECRET=your-client-secret
SSOJET_SESSION_ENCRYPTION_KEY=a-random-string-at-least-32-characters   # openssl rand -base64 32
APP_BASE_URL=http://localhost:8787
```

Register `${APP_BASE_URL}/auth/callback` as an allowed callback URL for your SSOJet application. Now wire up the middleware:

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())

app.get('/', (c) =>
  c.var.ssojet.isAuthenticated
    ? c.html(`Signed in as ${c.var.ssojet.user!.name}. <a href="/auth/logout">Log out</a>`)
    : c.html('<a href="/auth/login">Log in with SSOJet</a>'))

export default app
```

Mount `ssojet()` on `*` so it runs for every request. Behind the scenes it runs the authorization-code flow with PKCE, generates and validates `state` (CSRF) and `nonce` (replay), and verifies the ID token's signature against your tenant's JWKS before trusting a single claim. `c.var.ssojet.user` is typed automatically — a plain `new Hono()` is enough.

## Protecting routes with `requiresAuth()`

`requiresAuth()` is a standard Hono middleware. Put it in front of any route that needs a signed-in user:

```ts
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))
```

It content-negotiates the failure case, which matters when the same app serves pages and APIs. A browser request (`Accept: text/html`) is redirected to `/auth/login`; an API request gets a `401`. For coarse authorization you can add claim checks:

```ts
app.get('/admin',   requiresAuth(), claimEquals('role', 'admin'), handler)
app.get('/reports', requiresAuth(), claimIncludes('permissions', 'read:reports'), handler)
```

`claimIncludes` understands both array claims and space-delimited scope strings, so it works whether your permissions arrive as `["read:reports"]` or `"read:reports write:reports"`.

## Managing sessions with encrypted cookies

The session is a stateless, encrypted cookie — AES-256-GCM, sealed with your `SSOJET_SESSION_ENCRYPTION_KEY`. There is no session store to provision, which is exactly what you want on an edge runtime that has no local disk and charges for every database round-trip. The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.

Key rotation is built in. Pass an array of secrets and the SDK decrypts with any of them while encrypting with the first, so you can roll a new key with zero downtime:

```ts
app.use('*', ssojet({
  sessionSecrets: [process.env.NEW_KEY!, process.env.OLD_KEY!],
}))
```

If a session ever outgrows a single cookie, it is chunked across numbered cookies and reassembled transparently on read.

## Getting tokens without the refresh dance

When you need to call an upstream API on the user's behalf, `getAccessToken(c)` returns a valid token, refreshing it if it has expired and rewriting the session cookie so the new tokens persist:

```ts
app.get('/api/proxy', requiresAuth(), async (c) => {
  const token = await getAccessToken(c)
  const res = await fetch('https://api.example.com/data', {
    headers: { Authorization: `Bearer ${token}` },
  })
  return c.json(await res.json())
})
```

Concurrent requests that all discover an expired token do not each hit the token endpoint — the refresh is de-duplicated so exactly one request goes out and the rest wait on it. You get a valid token; you do not get a thundering herd.

## Built for Cloudflare Workers, and everywhere else

The reason this works cleanly on Workers is that the package has **no `node:` imports**. Everything runs on Web Crypto, `fetch`, and `Request`/`Response`. A CI guard fails the build if a Node built-in ever reaches the bundle, so "runs on the edge" is a guarantee, not a hope.

| Node.js 18+ | Bun | Deno | Cloudflare Workers | Vercel Edge |
|:---:|:---:|:---:|:---:|:---:|
| ✅ | ✅ | ✅ | ✅ | ✅ |

The same build powers every one of these. The [examples directory](https://github.com/ssojet/ssojet-hono/tree/master/examples) has a runnable app for each runtime — the app code is identical; only the three-line server bootstrap changes.

## Deploying to Cloudflare Workers

A minimal `wrangler.jsonc` needs no compatibility flags:

```jsonc
{
  "name": "my-app",
  "main": "src/index.ts",
  "compatibility_date": "2026-07-01"
}
```

Put your secrets in place and deploy:

```bash
npx wrangler secret put SSOJET_CLIENT_SECRET
npx wrangler secret put SSOJET_SESSION_ENCRYPTION_KEY
npx wrangler deploy
```

Set `APP_BASE_URL` to your Worker's public URL and add `${APP_BASE_URL}/auth/callback` to your SSOJet application's allowed callbacks. That is the whole deployment.

## A note on logout

Be aware of one current limitation. SSOJet does not yet advertise an OpenID Connect `end_session_endpoint`, so today `GET /auth/logout` clears the local session cookie but does not end the session at the identity provider. The SDK reads the provider's discovery document at runtime, which means full RP-initiated logout will begin working automatically once that endpoint ships — no code change or upgrade on your side.

## What is next

`@ssojet/hono` is a thin layer over [`@ssojet/server-js`](https://www.npmjs.com/package/@ssojet/server-js), a framework-agnostic OpenID Connect engine. If you are on Express, Fastify, or another framework, that package gives you the same flow as plain data to bind however you like.

## Learn more

- npm: [`@ssojet/hono`](https://www.npmjs.com/package/@ssojet/hono)
- Examples: [github.com/ssojet/ssojet-hono/examples](https://github.com/ssojet/ssojet-hono/tree/master/examples)
- Documentation: [ssojet.com/docs](https://ssojet.com/docs)

Get started:

```bash
npm install @ssojet/hono hono
```
