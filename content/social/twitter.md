# X / Twitter posts

Shorter versions of each angle. Replace `<ARTICLE_URL>` with the published link. A code screenshot or a short screen recording of the five-line integration works well as media.

---

## Single posts

**DX angle**
> Authentication shouldn't be the longest file in your project.
>
> The entire SSOJet integration for a Hono app:
>
> const app = new Hono()
> app.use('*', ssojet())
> app.get('/me', requiresAuth(), c => c.json(c.var.ssojet.user))
>
> Runs on Workers, Vercel Edge, Node, Bun & Deno. → <ARTICLE_URL>

**Multi-runtime angle**
> One codebase. Five runtimes. No rewrites.
>
> @ssojet/hono adds enterprise SSO to Hono and runs the *same build* on Cloudflare Workers, Vercel Edge, Node, Bun, and Deno. Zero node: imports — a CI guard fails the build if one sneaks in.
>
> <ARTICLE_URL>

**Fintech / edge angle**
> Verify enterprise identity at the edge — no database round-trip.
>
> @ssojet/hono validates ID tokens in the Cloudflare Workers isolate (JWKS + Web Crypto) and keeps sessions in encrypted cookies. Auth becomes a local computation, not a network hop.
>
> <ARTICLE_URL>

**Launch**
> Now on npm: @ssojet/hono
>
> Enterprise SSO for Hono in 5 lines, on every JS runtime.
>
> npm install @ssojet/hono hono
>
> <ARTICLE_URL>

---

## Thread (DX → depth)

**1/**
> Authentication shouldn't be the longest file in your project.
>
> Adding SSOJet SSO to a Hono app, in full:
>
> const app = new Hono()
> app.use('*', ssojet())
> app.get('/me', requiresAuth(), c => c.json(c.var.ssojet.user))

**2/**
> That one ssojet() call mounts /auth/login, /auth/callback, /auth/logout, runs the authorization-code flow with PKCE, verifies the ID token against JWKS, and manages an encrypted session.
>
> You didn't write an OIDC handler.

**3/**
> The same code runs on Cloudflare Workers, Vercel Edge, Node, Bun, and Deno — one Web-Standards build, zero node: imports. No nodejs_compat flag on Workers.

**4/**
> On the edge, that means token validation happens *in the isolate* — no round-trip to a central session store on the request path. Fast, and one fewer dependency in your hot path.

**5/**
> Five lines, five runtimes, runnable examples for each:
>
> npm install @ssojet/hono hono
>
> Guide → <ARTICLE_URL>
