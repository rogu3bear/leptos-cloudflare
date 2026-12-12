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
bun ./scripts/test-asset-fingerprints.mjs
bun ./scripts/test-hydration-history.mjs
bun ./scripts/test-pages-package.mjs
bun ./scripts/test-worker-entry.mjs
bun ./scripts/test-pattern-links.mjs
bun ./scripts/test-file-limits.mjs
bun ./scripts/test-pages-production.mjs

echo "==> 1/11 Dependency and toolchain check"
./scripts/check-deps.sh

echo "==> 2/11 Production configuration boundary"
bun ./scripts/test-production-config.mjs

echo "==> 3/11 Pattern layer contract"
bun ./scripts/verify-patterns.mjs

echo "==> 4/11 Architecture decision contract"
bun ./scripts/verify-architecture-contract.mjs

echo "==> 5/11 Formatting"
cargo fmt --check

echo "==> 6/11 SSR compile and unit tests"
cargo check --features ssr
cargo test --features ssr

echo "==> 7/11 Rust and JavaScript dependency audits"
./scripts/security-audit.sh
bun audit

echo "==> 8/11 Full edge build (WASM + hashed assets + worker bundle + verifiers)"
bash ./scripts/build-edge.sh

echo "==> 9/11 Local Worker rendering and network boundaries"
bun ./scripts/test-worker-boundaries.mjs
LEPTOS_TEST_PAGES=1 bun ./scripts/test-worker-boundaries.mjs
bun ./scripts/test-pages-production-runtime.mjs
bun ./scripts/test-browser.mjs workers
bun ./scripts/test-browser.mjs pages

echo "==> 10/11 Wrangler deployment structure validation"
./scripts/wrangler.sh deploy --dry-run

echo "==> 11/11 Repository hygiene"
bun ./scripts/adoption-lock.mjs
git diff --check

echo ""
echo "==> All release readiness checks passed."
echo "    Remote CI is intentionally absent; this local gate is authoritative."
