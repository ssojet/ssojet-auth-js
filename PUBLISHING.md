# Publishing

This monorepo publishes two public npm packages:

| Package | Depends on |
|---------|-----------|
| `@ssojet/auth-core` | — (only `jose`) |
| `@ssojet/hono` | `@ssojet/auth-core` (via `workspace:*`), `hono` (peer) |

`@ssojet/hono` depends on `@ssojet/auth-core`, so **auth-core must be published (or version-bumped) first**, and the `workspace:*` reference must become a real version range at publish time.

---

## Prerequisites

- **pnpm 9** (`packageManager` is pinned in the root `package.json`).
- **npm auth** with publish rights to the `@ssojet` scope: `npm login`, then confirm `npm whoami` and `npm access ls-packages | grep @ssojet`.
- A clean `main`/`master` with all tests green.

---

## Pre-flight (always run before publishing)

```bash
pnpm install --frozen-lockfile
pnpm build          # turbo builds auth-core before hono (dependency order)
pnpm test           # 147 tests across both packages
pnpm typecheck
pnpm --filter @ssojet/auth-core check:edge   # no node: imports in the bundle
pnpm --filter @ssojet/hono check:edge
```

Do not publish if any of these fail.

---

## How `workspace:*` is handled

`@ssojet/hono`'s `package.json` lists:

```json
"dependencies": { "@ssojet/auth-core": "workspace:*" }
```

You do **not** edit this by hand. When you run `pnpm publish`, pnpm automatically rewrites `workspace:*` to the current published version of `@ssojet/auth-core` (e.g. `"^0.1.0"`) in the published tarball. Your working copy keeps `workspace:*`. This only works if auth-core's version is already the intended one when you publish hono — hence auth-core first.

---

## Option A — Manual publish (works today, no extra tooling)

Scoped packages default to **restricted**; the first publish of each must pass `--access public`.

```bash
# 1. Bump versions (edit each package.json "version", keeping them in sync or
#    per-package as appropriate). Commit the bump.

# 2. Rebuild from the bumped source.
pnpm build

# 3. Dry-run to inspect the tarball contents (should be dist/ + README.md + package.json).
pnpm --filter @ssojet/auth-core publish --dry-run --no-git-checks
pnpm --filter @ssojet/hono publish --dry-run --no-git-checks

# 4. Publish core FIRST, then hono.
pnpm --filter @ssojet/auth-core publish --access public
pnpm --filter @ssojet/hono publish --access public   # workspace:* → real version happens here

# 5. Tag the release.
git tag @ssojet/auth-core@<version> @ssojet/hono@<version>
git push --tags
```

Verify:

```bash
npm view @ssojet/auth-core version
npm view @ssojet/hono version
npm view @ssojet/hono dependencies   # confirms @ssojet/auth-core resolved to a real range, not workspace:*
```

---

## Option B — Changesets (recommended for ongoing releases)

[Changesets](https://github.com/changesets/changesets) automates version bumps, changelogs, and inter-package version bumping. One-time setup:

```bash
pnpm add -Dw @changesets/cli
pnpm changeset init
```

Then per change:

```bash
pnpm changeset            # describe the change, pick affected packages + bump type
git add .changeset && git commit -m "chore: changeset"
```

To cut a release:

```bash
pnpm changeset version    # applies bumps + writes CHANGELOGs; bumps hono's dep on core automatically
pnpm install              # refresh the lockfile
git commit -am "release: version packages"
pnpm build
pnpm changeset publish    # publishes in dependency order and creates git tags
git push --follow-tags
```

`changeset publish` runs `pnpm publish` under the hood, so the `workspace:*` → real-version rewrite still applies. Add `"publishConfig": { "access": "public" }` to each package's `package.json` so you don't need `--access public` each time.

---

## Release checklist

- [ ] `pnpm build && pnpm test && pnpm typecheck` all green
- [ ] Both `check:edge` guards pass (no `node:` imports)
- [ ] Versions bumped and committed
- [ ] `--dry-run` tarballs contain only `dist/`, `README.md`, `package.json`
- [ ] auth-core published before hono
- [ ] `npm view @ssojet/hono dependencies` shows a real version for `@ssojet/auth-core` (not `workspace:*`)
- [ ] Git tags pushed
