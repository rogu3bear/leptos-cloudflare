# Contributing

Keep one route tree and explicit server-function paths. Add a regression test at the boundary you change. For app behavior, edit `scripts/browser/application-check.cjs`. Keep the primary workflow usable without scripts in every server-rendered build. See [rendering and routing](docs/rendering.md).

## Focused checks

```bash
node scripts/test-render-modes.mjs
node scripts/test-worker-entry.mjs
node scripts/test-asset-fingerprints.mjs
bun scripts/test-production-config.mjs
bun scripts/test-pages-package.mjs
bun scripts/test-pages-production.mjs
cargo fmt --check
for feature in ssr ssr-hydrate ssr-islands csr-shell no-js; do cargo test --locked --features "$feature"; done
for feature in hydrate hydrate-islands csr; do
  cargo check --locked --lib --target wasm32-unknown-unknown --features "$feature"
done
```

If the template directory is present, run `node template/admission.mjs`, `bun scripts/test-acceptance.mjs` and `node template/test-detemplate.mjs`. Review every change to a removable file before updating its SHA-256 in `template/files.json`. The inventory protects adopters' edits. Never regenerate it in an app to force a deletion.

Before removing the sample, run `node template/test-detemplate.mjs --build` with the full toolchain to exercise an initialized, detemplated copy. The test creates a temporary Git repository, preserves a user component and the migration files, and runs the resulting app's release gate.

Run [release verification](RELEASE.md) for every mode affected by the change. Include the exact source revision, test results, missing evidence and any API or migration compatibility decisions in the review. Report security concerns [privately](SECURITY.md).
