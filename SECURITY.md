# Security policy

Report suspected vulnerabilities privately through GitHub security advisories when available, or contact the repository owner privately. Include the revision, affected build mode, platform and observed behavior. Omit credentials, personal data and live database contents. Fixes target the current source on main. Adopters maintain their own releases.

## Default boundaries

- Mutations use POST under `/api/`. The Worker checks browser origin or same-origin fetch metadata, accepted media types, duplicate headers and a 4 KiB body limit including streamed requests. Keep GET and HEAD side-effect free. Use explicit local form redirects.
- Dynamic responses use no-store caching, frame denial, nosniff and a restrictive CSP. Leptos clients get per-request nonces. SSR without hydration allows same-origin external scripts. No-JS forbids scripts. Treat serialized island props as public data. Only fingerprinted bundles belong in `/pkg/`.
- Files under `assets/` become public. Build checks reject reserved names, links, hidden files and selected sensitive formats. Review contents before adding any public file. Workers can serve assets before the handler runs.
- HTTPS sessions use a host-only, Secure, HttpOnly, SameSite=Lax cookie. Plain HTTP development uses a separate name. The session distinguishes anonymous browsers. Add real authentication, per-operation authorization and tenant checks before storing private user data.

## Anonymous writes

The optional sample uses parameterized SQL and checks capacity in the insert. Each anonymous session and each network key can hold 200 tasks. The database limit is 5,000 tasks. Rejection preserves existing rows. These are storage ceilings. Add rate limits, retention and monitoring for a public app.

The network key uses a database-local secret and Cloudflare's trusted client IP. Missing or invalid metadata prevents writes. Shared addresses share a budget. Keep the admission key private during backup and recovery. Review the [trust boundary](docs/edge-deployment.md#anonymous-admission-prerequisite) before deployment.

## Secrets and release

Keep tokens, account identifiers, D1 IDs and local overrides outside Git. Use [scoped credentials](docs/credentials.md). Check tracked files and history privately for secrets and revoke exposed credentials before cleanup. Avoid logging bodies, form values, cookies or raw addresses. Review the provider's logging, source map and tracing settings for the intended data policy.

Run the [release gate](RELEASE.md), including both dependency audits. Inspect advisories, source changes and lockfile integrity together. A passing build alone cannot establish provider configuration or authorization.
