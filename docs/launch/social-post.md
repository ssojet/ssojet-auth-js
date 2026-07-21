# Launch social post — DRAFT

> **Status: DRAFT. Do not post yet.** The packages are not published to npm at time of writing.
> Publish only after `@ssojet/auth-core` and `@ssojet/hono` are live on npm, then fill in the
> real blog/npm links marked `<…>` below. Nothing here should claim availability before that.

---

## LinkedIn (primary)

> Authentication shouldn't be the longest file in your project.
>
> We just shipped **@ssojet/hono** — add SSOJet SSO to a Hono app in **5 lines**, and secure routes across **Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno** from one codebase.
>
> ```ts
> import { Hono } from 'hono'
> import { ssojet, requiresAuth } from '@ssojet/hono'
>
> const app = new Hono()
> app.use('*', ssojet())
> app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))
> ```
>
> Under the hood it's edge-native by design — PKCE, JWKS-verified ID tokens, encrypted session cookies, automatic token refresh — with **zero `node:` imports**, so the same code runs everywhere without shims.
>
> Already on Auth0's Hono SDK? The API mirrors it, so migrating is close to a find-and-replace.
>
> Guide: <BLOG_URL>
> npm: <NPM_URL>
>
> #Hono #CloudflareWorkers #EdgeComputing #OpenIDConnect #SSO #WebDev

---

## X / Twitter (short)

> Add SSOJet auth to a Hono app in 5 lines — and run it on Cloudflare Workers, Vercel Edge, Node, Bun, and Deno from ONE codebase.
>
> Edge-native by design. PKCE + JWKS + encrypted sessions, zero node: imports.
>
> @ssojet/hono → <BLOG_URL>

---

## X / Twitter (thread variant)

**1/**
> Authentication shouldn't be the longest file in your project.
>
> @ssojet/hono adds SSO to a Hono app in 5 lines:
>
> ```ts
> const app = new Hono()
> app.use('*', ssojet())
> app.get('/me', requiresAuth(), c => c.json(c.var.ssojet.user))
> ```

**2/**
> One codebase, five runtimes: Cloudflare Workers, Vercel Edge, Node.js, Bun, Deno.
>
> No per-runtime shims — it's built on Web Standards (Web Crypto, fetch) with zero node: imports. A CI guard fails the build if a Node built-in ever sneaks in.

**3/**
> Security isn't bolted on: PKCE (S256), state + nonce validation, RS256 JWKS-verified ID tokens, encrypted session cookies with key rotation, same-origin redirect confinement, and single-flight token refresh.

**4/**
> Coming from @auth0's Hono SDK? The surface mirrors it — auth0() → ssojet(), requiresAuth/claimEquals/getAccessToken all map across. Migration is close to a find-and-replace.
>
> Docs: <BLOG_URL>

---

## Notes for the poster

- Fill in `<BLOG_URL>` and `<NPM_URL>` with real links after publish.
- The 5-line snippet is real, runnable code from the package README — keep it accurate if the API changes.
- **Do not claim RP-initiated logout.** SSOJet has no `end_session_endpoint` yet; logout is local-only today (the SDK upgrades automatically when the server ships it). If asked, be straight about it — don't imply full IdP logout in the post.
- A short demo GIF/video of the 5-line integration + a login round-trip would lift engagement (Auth0's post used a walkthrough clip).
