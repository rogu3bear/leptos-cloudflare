# Security Policy

## Supported Versions

This template is released from `main`. Security fixes are expected to land on `main` first.

## Reporting a Vulnerability

Open a private security advisory on GitHub if available, or contact the maintainer through the repository owner profile. Do not publish exploit details in a public issue before the maintainer has had a reasonable chance to respond.

## Template Security Model

The starter intentionally ships with:

- placeholder Cloudflare and D1 identifiers
- no committed secrets
- `HttpOnly` session cookies for demo data ownership
- D1 queries scoped by browser session
- bounded server-function request bodies
- CSP, anti-framing, `nosniff`, referrer policy, and no-store dynamic responses
- hashed immutable static assets served through Workers Assets
- repo-local `wasm-bindgen-cli` resolved from `Cargo.lock`

New applications built from the template should add their own authentication, authorization, rate limits, audit logging, and production data retention rules before handling real users.

## Secret Handling

Use `.dev.vars` for local development secrets. Production credential and
secret handling follows the selected [credential profile](docs/credentials.md):
a governed account uses cfctl; an independent public adopter may
use its standalone Wrangler procedure. Standalone commands are not a fallback
for a blocked capability in the governed account. Both `.env` and `.dev.vars*`
are ignored. `.env.example` must remain placeholder-only.

## Release Security Gate

Before a public template release, run:

```bash
cargo audit
bun audit
# Inspect matching tracked paths privately. Keep suspected values out of logs.
git grep -IlE '(sk_live_|sk_test_|AKIA|ghp_|github_pat_|ca30e922|CLOUDFLARE_API_TOKEN="[A-Za-z0-9_-]{20,}"|[0-9a-f]{32})' -- . ':(exclude)SECURITY.md'
bash ./scripts/build-edge.sh
./scripts/wrangler.sh deploy --dry-run
```

## Anonymous write limits

The demo’s ownership cookie is not an authenticated user or tenant identity.
Anonymous write budgets use a keyed digest of the Cloudflare-supplied client IP;
NAT users share budgets and distributed clients can use multiple addresses. Raw
IP addresses are not stored by admission. Contact limits and inserts are one
conditional database write; full storage rejects new writes without global eviction.
The database-local secret is generated with the runtime CSPRNG on first write.
Keep its table private and preserve it during backup/recovery; do not reset it
to clear quotas. Quotas do not replace application authentication or layered abuse
controls. Missing/invalid trusted IP metadata fails closed.
