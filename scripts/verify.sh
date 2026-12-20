#!/usr/bin/env bash
#
# Full release readiness verification for the leptos-cf template.
#
# This is the single local command for release readiness.
# Run it before pushing, opening a PR, or claiming a change is complete.
#
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Verifying local release readiness"
if ! command -v cargo-audit >/dev/null 2>&1; then
  ./scripts/security-audit.sh
fi
bun ./scripts/hydration-history.mjs check-baseline
bun ./scripts/test-acceptance.mjs
node ./template/test-detemplate.mjs
node ./scripts/test-render-modes.mjs
bun ./scripts/test-asset-fingerprints.mjs
bun ./scripts/test-hydration-history.mjs
bun ./scripts/test-pages-package.mjs
bun ./scripts/test-worker-entry.mjs
bun ./scripts/test-file-limits.mjs
bun ./scripts/test-pages-production.mjs
./scripts/check-deps.sh
bun ./scripts/test-production-config.mjs
bun ./scripts/verify-architecture-contract.mjs
cargo fmt --check
for feature in ssr csr-shell no-js; do
  cargo test --locked --features "$feature"
done
for feature in hydrate csr; do
  cargo check --locked --lib --target wasm32-unknown-unknown --features "$feature"
done
./scripts/security-audit.sh
bun audit

bash ./scripts/build-edge.sh
bun ./scripts/test-worker-boundaries.mjs
LEPTOS_TEST_PAGES=1 bun ./scripts/test-worker-boundaries.mjs
bun ./scripts/test-pages-production-runtime.mjs
bun ./scripts/test-browser.mjs workers
bun ./scripts/test-browser.mjs pages
./scripts/wrangler.sh deploy --dry-run
bun ./scripts/adoption-lock.mjs
git diff --check
echo "Selected render mode passed local verification."
