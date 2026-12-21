# Workers release

For local development use [the setup guide](../README.md). Choose a [credential profile](credentials.md) before provider work. In a governed account use the approved [cfctl procedure](cfctl.md) for all live reads and writes. The commands below describe an independently operated account.

## Build and bindings

The Rust fetch handler receives dynamic requests through `build/_worker.js`. Workers Static Assets can serve matching files in `target/site` before the Worker runs. Keep server modules, secrets and application routes out of that directory. The `DB` binding is for D1. Keep both tracked Wrangler configurations placeholder-only.

1. Run [release verification](../RELEASE.md) on a clean checkout. Record the revision, render mode, hydration setting, asset hashes and bundle size. Check current provider limits and costs for the account.
2. Confirm the authenticated account, exact Worker, routes, current deployment, all existing bindings and the two databases. Use `./scripts/wrangler.sh d1 list --json` for standalone database readback. Resolve ambiguous identities before proceeding. Preserve an existing deployment and a D1 recovery point.
3. Generate a private local configuration with separate production and preview IDs from that readback. The generator overwrites the ignored file. Review any prior changes first.

```bash
bun scripts/write-production-config.mjs \
  --worker "$WORKER_NAME" --database "$D1_NAME" \
  --database-id "$D1_ID" --preview-database-id "$PREVIEW_D1_ID"
./scripts/wrangler.sh deploy --dry-run --config wrangler.production.toml
```

Review the resolved bindings, compatibility date, assets directory and observability settings. A dry run checks the build. It cannot verify live targets, access policy, quotas, routes or secrets.

## Authorized release

Only after the owner approves the exact plan, apply the intended database migrations using the selected control plane. For a standalone release, the command is `./scripts/wrangler.sh d1 migrations apply "$D1_NAME" --remote --config wrangler.production.toml`. Compare the migration ledger and schema to the hashes and assertions in `.cfctl/operations/d1-migrations.toml`. Stop on any discrepancy.

Deploy the reviewed standalone build with `./scripts/wrangler.sh deploy --config wrangler.production.toml` only after confirming the account and schema. Verify the resulting deployment ID, binding IDs, routes, compatibility settings, logs and traces through authenticated readback. Check the chosen document mode, asset integrity and cache behavior, 404, origin and body guards, session isolation and an approved synthetic app workflow on the intended domain.

Record the receipt and recovery point privately. Reverting code does not revert D1. Rehearse the [client transition](../RELEASE.md#hydration-assets-during-release-switches) before a rollback and obtain a separate decision before data restoration.

## Anonymous admission prerequisite

HTTPS requests use a `__Host-leptos_cf_session` cookie with `Secure`,
`HttpOnly`, `Path=/`, and no `Domain`, so a sibling subdomain cannot set the
row owner in supporting browsers. Local HTTP development keeps
`leptos_cf_session`. An existing HTTPS client starts a new anonymous session
after this change; old D1 rows remain but are inaccessible through the new
cookie. Plan any needed row continuity with an operator-controlled migration
before releasing to an existing application.

Migration `0004_anonymous_admission.sql` adds admission indexes and the database-local key table. Preserve the winning key after initialization. Its digest of the canonicalized address is pseudonymous data. Historical rows still count toward storage and session limits, with no guessed network associations.

Trust [CF-Connecting-IP](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip) only at the intended Cloudflare ingress. Prevent untrusted same-zone proxies from supplying client identity. Missing metadata rejects writes. NAT users share a budget and clients can change networks. Rotating the database key resets association with historical network digests. Plan retention, key changes, backups and capacity recovery explicitly.
