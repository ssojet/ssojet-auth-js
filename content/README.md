# Content

Launch and marketing content for the SSOJet JavaScript SDKs. These are drafts to publish on the SSOJet blog and social channels — move them into your CMS/scheduler when ready.

## Articles

Long-form guides in the style of a practical developer tutorial. Each has front-matter (title, description, tags) ready for a blog CMS.

| File | Angle |
|---|---|
| [`articles/01-ssojet-hono-cloudflare-workers.md`](./articles/01-ssojet-hono-cloudflare-workers.md) | The flagship how-to: add SSOJet to Hono on Cloudflare Workers |
| [`articles/02-one-codebase-five-runtimes.md`](./articles/02-one-codebase-five-runtimes.md) | The edge/portability story: one Web-Standards build, five runtimes |
| [`articles/03-edge-token-validation-fintech.md`](./articles/03-edge-token-validation-fintech.md) | The fintech/security angle: local token validation at the edge |

## Social

| File | Contents |
|---|---|
| [`social/linkedin.md`](./social/linkedin.md) | 5 LinkedIn posts — fintech, DX, multi-runtime, positioning, launch |
| [`social/twitter.md`](./social/twitter.md) | X/Twitter single posts + a thread |

## Before publishing

- Replace every `<ARTICLE_URL>` placeholder with the live blog link.
- Confirm the packages are visible on npm and the GitHub repos/examples are public (the articles link to them).
- Everything is written to be accurate as of publication — including the honest note that RP-initiated logout is pending an `end_session_endpoint` on the provider. Keep that note; it builds trust and avoids overclaiming.
- Suggested media: the SSOJet logo, a code screenshot of the five-line integration, or a short screen recording of a login round-trip on `wrangler dev`.
