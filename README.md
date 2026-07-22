<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://ssojet.com/images/logo-white.png">
    <source media="(prefers-color-scheme: light)" srcset="https://ssojet.com/images/logo-black.png">
    <img alt="SSOJet" src="https://ssojet.com/images/logo-black.png" width="220">
  </picture>

# SSOJet JavaScript SDKs

### Enterprise Authentication SDKs for JavaScript & TypeScript

Add **Enterprise SSO**, **OpenID Connect (OIDC)**, **OAuth 2.0**, **PKCE**, secure sessions, and authentication middleware to your applications without rebuilding your existing authentication.

<p>
  <a href="https://opensource.org/licenses/MIT">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT">
  </a>
  <a href="https://ssojet.com/docs">
    <img src="https://img.shields.io/badge/docs-ssojet.com-black" alt="Documentation">
  </a>
</p>

📚 <a href="https://ssojet.com/docs">Documentation</a>
&nbsp;•&nbsp;
📦 <a href="#packages">Packages</a>
&nbsp;•&nbsp;
🚀 <a href="#quick-start">Quick Start</a>
&nbsp;•&nbsp;
💬 <a href="#contributing">Contributing</a>

</div>

---

## Overview

The official JavaScript SDKs for integrating **Enterprise Authentication** into modern JavaScript applications.

### Features

- 🔐 Enterprise Single Sign-On (SAML & OIDC)
- 🌐 OpenID Connect (OIDC)
- 🔑 OAuth 2.0 Authorization Code Flow
- 🛡 PKCE Support
- 👤 Secure Session Management
- 🔄 Automatic Token Refresh
- ✅ JWT & ID Token Validation
- ⚡ Edge Runtime Compatible
- 📦 TypeScript First
- 🚀 Framework Agnostic

Built on **Web Standards**, the SDKs run on:

- Node.js
- Bun
- Deno
- Cloudflare Workers
- Vercel Edge

---

# Packages

## @ssojet/hono

Official authentication middleware for **Hono**.

**npm**

```bash
npm install @ssojet/hono hono
```

**Package**

https://www.npmjs.com/package/@ssojet/hono

**Repository**

```
packages/hono
```

---

## @ssojet/server-js

Framework-agnostic OpenID Connect engine.

Use it to build authentication for:

- Express
- Fastify
- Koa
- NestJS
- Next.js
- Remix
- Astro
- Nuxt
- SvelteKit
- Elysia
- Oak
- Fresh
- Custom frameworks

**npm**

```bash
npm install @ssojet/server-js
```

**Package**

https://www.npmjs.com/package/@ssojet/server-js

**Repository**

```
packages/server-js
```

---

# Supported Frameworks

| Framework | Support |
|-----------|:-------:|
| Hono | ✅ Official SDK |
| Express | ✅ via `@ssojet/server-js` |
| Fastify | ✅ via `@ssojet/server-js` |
| Koa | ✅ via `@ssojet/server-js` |
| NestJS | ✅ via `@ssojet/server-js` |
| Next.js | ✅ via `@ssojet/server-js` |
| Remix | ✅ via `@ssojet/server-js` |
| Astro | ✅ via `@ssojet/server-js` |
| Nuxt | ✅ via `@ssojet/server-js` |
| SvelteKit | ✅ via `@ssojet/server-js` |
| Elysia | ✅ via `@ssojet/server-js` |
| Oak | ✅ via `@ssojet/server-js` |
| Fresh | ✅ via `@ssojet/server-js` |

---

# Supported Runtimes

| Runtime | Status |
|----------|:------:|
| Node.js | ✅ |
| Bun | ✅ |
| Deno | ✅ |
| Cloudflare Workers | ✅ |
| Vercel Edge | ✅ |

---

# Works With

Authenticate users using any OpenID Connect compatible identity provider including:

- Microsoft Entra ID
- Okta
- Google Workspace
- Auth0
- OneLogin
- Ping Identity
- Keycloak
- Any OpenID Connect (OIDC) Provider

---

# Quick Start

```ts
import { Hono } from "hono";
import { ssojet, requiresAuth } from "@ssojet/hono";

const app = new Hono();

app.use("*", ssojet());

app.get(
  "/profile",
  requiresAuth(),
  (c) => c.json(c.var.ssojet.user)
);

export default app;
```

---

# Examples

```
examples/
├── bun
├── cloudflare-workers
├── deno
├── node
└── vercel-edge
```

Available examples:

- Node.js
- Bun
- Deno
- Cloudflare Workers
- Vercel Edge

---

# Development

Install dependencies:

```bash
pnpm install
```

Build packages:

```bash
pnpm build
```

Run tests:

```bash
pnpm test
```

---

# Repository Structure

```
packages/
├── hono
└── server-js

examples/
├── bun
├── cloudflare-workers
├── deno
├── node
└── vercel-edge
```

---

# Contributing

Contributions are welcome.

Please open an issue before submitting a pull request.

Before submitting changes, ensure:

```bash
pnpm test
```

passes successfully.

---

# Security

If you discover a security vulnerability, please report it privately through **SSOJet** instead of opening a public issue.

---

# About SSOJet

SSOJet helps B2B SaaS companies add enterprise authentication to existing applications without rebuilding their authentication stack.

Capabilities include:

- Enterprise SSO
- SAML
- OpenID Connect
- SCIM
- Directory Sync
- Organizations
- Multi-Factor Authentication (MFA)
- Passkeys
- Social Login
- User Management

**Website**

https://ssojet.com

**Documentation**

https://ssojet.com/docs

---

# License

MIT License.

See [LICENSE](LICENSE).
