# LinkedIn posts

Five posts, each from a different angle, in the style of a technical announcement. Replace `<ARTICLE_URL>` with the published blog link before posting. Keep the SSOJet logo or a code screenshot as the attached image; a short screen recording of the five-line integration performs well.

---

## Post 1 — Fintech / edge angle (pairs with article 03)

> In modern fintech and open banking, processing speed is as vital as data security. If your gateway spends hundreds of milliseconds validating a user's session before it can authorize a request, that latency lands on the customer — and in transactional products, latency is lost conversion.
>
> More teams are moving lightweight services to the edge with Cloudflare Workers and Hono for sub-millisecond routing. The hard part has been extending enterprise identity to the edge without giving that latency back.
>
> We've written a practical guide to doing exactly that with @ssojet/hono — enterprise SSO embedded natively in Hono, running on Cloudflare Workers.
>
> Why it matters for edge architecture:
> 🔹 Local token validation — verify signatures in the isolate closest to the user, with no central database round-trip.
> 🔹 Edge-grade speed — zero node: imports, no nodejs_compat shim, a small bundle that keeps your cold start intact.
> 🔹 Minimised attack surface — unauthorized requests are rejected at the edge, before they ever reach your core services.
>
> Read the guide: <ARTICLE_URL>
>
> #Fintech #CloudflareWorkers #EdgeComputing #SSO #Hono #OpenIDConnect

---

## Post 2 — Developer experience (pairs with article 01)

> Authentication shouldn't be the longest file in your project.
>
> Here's the entire SSOJet integration for a Hono app:
>
> ```
> const app = new Hono()
> app.use('*', ssojet())
> app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))
> ```
>
> That one ssojet() call mounts login, callback, and logout, runs the authorization-code flow with PKCE, verifies the ID token, and manages an encrypted session. You didn't write an OpenID Connect handler. You didn't add a compatibility flag.
>
> And the same code runs on Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno.
>
> Full walkthrough — from install to deploy: <ARTICLE_URL>
>
> #WebDev #TypeScript #Hono #SSO #DeveloperExperience

---

## Post 3 — One codebase, every runtime (pairs with article 02)

> One codebase. Five runtimes. No rewrites.
>
> The JavaScript server isn't one thing anymore — you might run Cloudflare Workers, Vercel Edge, Node, Bun, and Deno across a single product. Most auth libraries ship a Node build and hope the polyfills hold; they tend to fall over the moment they hit an isolate that has no node:crypto.
>
> @ssojet/hono is built on Web Standards from the first line — Web Crypto, fetch, Request/Response — with zero node: imports. The exact same build runs everywhere, and a CI guard fails the build if a Node built-in ever sneaks into the bundle. "Runs on the edge" is a guarantee, not a hope.
>
> How we enforce it, and the same five lines running five ways: <ARTICLE_URL>
>
> #EdgeComputing #WebStandards #CloudflareWorkers #Deno #Bun #SSO

---

## Post 4 — Positioning (brand voice)

> "Add enterprise SSO without rebuilding your auth" isn't just our tagline — it's how the SDK is designed.
>
> @ssojet/hono drops enterprise single sign-on into an existing Hono app with one middleware call. It doesn't ask you to move your user store, change your framework, or re-architect for the edge. Keep what you have; add SSO in an afternoon.
>
> - Five-line integration
> - Runs on Workers, Vercel Edge, Node, Bun, and Deno
> - PKCE, JWKS-verified tokens, and encrypted sessions by default
>
> The fastest way to make your SaaS enterprise-ready: <ARTICLE_URL>
>
> #B2BSaaS #SSO #EnterpriseSoftware #Hono

---

## Post 5 — Launch announcement

> It's live: @ssojet/hono and @ssojet/server-js are now on npm.
>
> Enterprise single sign-on for Hono in five lines, running on every modern JavaScript runtime — Cloudflare Workers, Vercel Edge, Node.js, Bun, and Deno — from one Web-Standards codebase.
>
> ```
> npm install @ssojet/hono hono
> ```
>
> Login, logout, sessions, token refresh, and route protection, all from a single ssojet() call. Runnable examples for all five runtimes included.
>
> Get started: <ARTICLE_URL>
>
> #SSO #Hono #CloudflareWorkers #OpenSource #TypeScript
