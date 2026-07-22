<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://ssojet.com/images/logo-white.png">
    <source media="(prefers-color-scheme: light)" srcset="https://ssojet.com/images/logo-black.png">
    <img alt="SSOJet" src="https://ssojet.com/images/logo-black.png" width="220">
  </picture>
</div>

<p align="center">
  Add enterprise SSO to your JavaScript and TypeScript apps — without rebuilding your auth.
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://ssojet.com/docs"><img src="https://img.shields.io/badge/docs-ssojet.com-000" alt="Documentation"></a>
</p>

<p align="center">
  📦 <a href="#packages">Packages</a> &nbsp;·&nbsp; ▶️ <a href="#examples">Examples</a> &nbsp;·&nbsp; 💬 <a href="#feedback">Feedback</a>
</p>

---

This monorepo contains SSOJet's SDKs for adding OpenID Connect single sign-on to server-side JavaScript applications. The SDKs are built on Web Standards and run on Node.js, Bun, Deno, and edge runtimes such as Cloudflare Workers and Vercel Edge — from a single codebase.

```ts
import { Hono } from 'hono'
import { ssojet, requiresAuth } from '@ssojet/hono'

const app = new Hono()
app.use('*', ssojet())
app.get('/profile', requiresAuth(), (c) => c.json(c.var.ssojet.user))

export default app
```

## Packages

- [`@ssojet/hono`](./packages/hono) — SSOJet authentication middleware for the [Hono](https://hono.dev) web framework. Start here if you use Hono.
- [`@ssojet/server-js`](./packages/server-js) — The framework-agnostic OpenID Connect engine. Use it directly to build an integration for another framework.

## Examples

Each example runs the same integration on a different runtime:

- [Cloudflare Workers](./examples/cloudflare-workers)
- [Vercel Edge](./examples/vercel-edge)
- [Node.js](./examples/node)
- [Bun](./examples/bun)
- [Deno](./examples/deno)

## Getting started

1. Create an application in the [SSOJet dashboard](https://ssojet.com/docs) and note its domain, client ID, and client secret.

2. Install the SDK for your framework:

   ```bash
   npm install @ssojet/hono hono
   ```

3. Configure the middleware and protect a route. See the [`@ssojet/hono` guide](./packages/hono) for the full walkthrough.

## Development

This is a [pnpm](https://pnpm.io) workspace.

```bash
pnpm install
pnpm build
pnpm test
```

Release steps are documented in [PUBLISHING.md](./PUBLISHING.md).

## Feedback

### Contributing

Contributions are welcome. Please open an issue to discuss a change before submitting a pull request, and make sure the test suite passes (`pnpm test`).

### Raising issues

If you find a bug or have a feature request, please [open an issue](https://github.com/ssojet/ssojet-auth-js/issues) with enough detail to reproduce it.

## Security

If you believe you have found a security vulnerability, please do not open a public issue. Report it privately to the SSOJet team via [ssojet.com](https://ssojet.com) so it can be addressed before disclosure.

## About SSOJet

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://ssojet.com/images/logo-white.png">
    <source media="(prefers-color-scheme: light)" srcset="https://ssojet.com/images/logo-black.png">
    <img alt="SSOJet" src="https://ssojet.com/images/logo-black.png" width="150">
  </picture>
</div>

<p align="center">
  SSOJet helps B2B SaaS companies add enterprise single sign-on to their existing
  authentication in days, not months — without a rebuild.
  <br><br>
  Learn more at <a href="https://ssojet.com">ssojet.com</a>.
</p>

## License

This project is licensed under the MIT license. See [LICENSE](./LICENSE) for details.
