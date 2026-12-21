# Release checks

Work from a clean, committed checkout. Run `./scripts/bootstrap.sh` after changing the toolchain. Keep the same renderer, hydration setting and history for the build, package and dry run. Run this for a new application with no outgoing release.

```bash
LEPTOS_RELEASE_BASELINE=first-release ./scripts/verify.sh
```

The gate checks source contracts, fingerprints, configuration, Rust formatting and feature builds, RustSec and Bun audits. It builds the selected mode, exercises local Workers, Pages and a private Pages release directory, runs WebKit and ends with a Wrangler dry run. It requires no Cloudflare credentials.

For a fresh template candidate verify all [five builds](docs/rendering.md) with the sample present. Use a disposable checkout for this first-release matrix.

```bash
for profile in ssr/full ssr/islands ssr/none csr/none no-js/none; do
  LEPTOS_RENDER_MODE="${profile%/*}" LEPTOS_HYDRATION="${profile#*/}" \
    LEPTOS_RELEASE_BASELINE=first-release ./scripts/verify.sh || exit 1
done
node template/test-detemplate.mjs --build
```

Record both fields from the asset manifest. Verify the live island counter and the native form in WebKit. Pages packaging rejects mismatched settings. Keep the original environment through release preparation. The review workflow targets branch pushes and manual builds. It has read-only repository permissions and no deployment step. Enable repository Actions before relying on it: a push made while Actions is disabled creates no run. Before this workflow reaches the default branch, trigger its first run with a new review-branch push. Confirm actual job conclusions for the exact commit.

## Hydration assets during release switches

For CSR or SSR with full or islands hydration, keep the outgoing verified site, server build, exact source and a private copy of its client bundle history. The default local history is `var/hydration-history/<output-name>`. A clean builder needs the history restored from trusted release storage. Keep the output name stable. Run from the incoming checkout, using a separate built outgoing checkout and a fresh capture path.

```bash
export LEPTOS_HYDRATION_HISTORY=/path/to/restored-history
outgoing=/path/to/outgoing-checkout
bundle="$(bun scripts/hydration-history.mjs capture "$outgoing/target/site")" || exit 1
export LEPTOS_RELEASE_BASELINE="$bundle"
mkdir -p var/qualification
bun scripts/capture-transition-document.mjs "$outgoing" / var/qualification/outgoing.json
export LEPTOS_TRANSITION_DOCUMENT="$PWD/var/qualification/outgoing.json"
./scripts/verify.sh
```

Keep the captured document private. The gate verifies outgoing bytes served by the new build. The optional document fixture exercises your browser workflow against the incoming server. Check the old and new app behavior explicitly, including a successful write when applicable. Archive the verified incoming bundle and updated history for the next release. For rollback, rebuild and verify against the current outgoing release too.

Give server functions stable endpoints. Preserve request, response and authorization semantics. If an old path still needs a compatible handler, declare an explicit one-hop mapping in Cargo.toml and test it on both targets.

```toml
[package.metadata.leptos-cf.aliases]
"/api/previous" = "/api/current"
```

The build checks literal endpoint syntax and rejects chains. It cannot prove that a target exists or behaves compatibly. Retire aliases only after checking affected clients.

When both releases omit the Leptos client, use `LEPTOS_RELEASE_BASELINE=no-client`. The previous `no-js` value is still accepted for that case. SSR with hydration disabled and no-JS exclude archived browser bundles. Plan a separate cutover when adding or retiring an existing client. Do not use `first-release` to skip a live-client check.

## Existing 0.1.x applications

The field guide, lab, contact, task management and realtime routes and their old server functions are retired. HTTPS now accepts only the host-prefixed session cookie. Returning browsers receive a new anonymous identity. Retaining the database does not restore access to rows under an old identity. Before switching an existing site, explicitly handle ownership, old URLs, in-flight clients and any data retention commitments. Never copy unverified legacy cookie values into the new namespace.

## Publication and deployment

Record the commit, clean tree, chosen mode, bundle IDs, audit results and remaining warnings. Keep private captures, credentials, provider identifiers and generated artifacts out of Git. Source publication, migrations, deployment, rollback and live acceptance each need their own evidence. Follow the selected [credential profile](docs/credentials.md) and the [Workers](docs/edge-deployment.md) or [Pages](docs/pages-production.md) procedure.
