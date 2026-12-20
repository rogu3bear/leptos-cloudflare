#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/toolchain.sh"

cd "$ROOT_DIR"

# Rust includes source paths in panic messages even without debug symbols.
# Target flags are space-delimited. Never split a home path into more flags.
if [[ "${HOME:-}" == /* && "$HOME" != / && "$HOME" != *[[:space:]]* ]]; then
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="${CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS:+$CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS }--cfg getrandom_backend=\"wasm_js\" --remap-path-prefix=$HOME=/builder"
fi

if ! cargo leptos --version >/dev/null 2>&1; then
  printf '[build-edge] cargo-leptos %s is required. Run ./scripts/bootstrap.sh first.\n' "$EXPECTED_CARGO_LEPTOS_VERSION" >&2
  exit 1
fi

if [ "$(cargo leptos --version | awk '{print $2}')" != "$EXPECTED_CARGO_LEPTOS_VERSION" ]; then
  printf '[build-edge] cargo-leptos %s is required. Run ./scripts/bootstrap.sh first.\n' "$EXPECTED_CARGO_LEPTOS_VERSION" >&2
  exit 1
fi

if ! command -v worker-build >/dev/null 2>&1; then
  printf '[build-edge] worker-build %s is required. Run ./scripts/bootstrap.sh first.\n' "$EXPECTED_WORKER_BUILD_VERSION" >&2
  exit 1
fi

if [ "$(worker-build --version | awk '{print $1}')" != "$EXPECTED_WORKER_BUILD_VERSION" ]; then
  printf '[build-edge] worker-build %s is required. Run ./scripts/bootstrap.sh first.\n' "$EXPECTED_WORKER_BUILD_VERSION" >&2
  exit 1
fi

mode="$(bun ./scripts/project-metadata.mjs mode)"
cargo metadata --locked --format-version 1 > /dev/null
bun ./scripts/site.mjs check
bun ./scripts/build-provenance.mjs start
bun ./scripts/hydration-history.mjs capture-previous
bun ./scripts/site.mjs prepare
case "$mode" in
  hydrate|csr)
    ./scripts/with-wasm-bindgen-cli.sh cargo leptos build --release --frontend-only --lib-features "$mode"
    server=ssr
    if [[ "$mode" == csr ]]; then server=csr-shell; fi
    ;;
  no-js) server=no-js ;;
  *) exit 1 ;;
esac
bun ./scripts/hash-assets.mjs
bun ./scripts/hydration-history.mjs publish-assets
# Never evaluate a generated file as shell input.
hashes="$(bun ./scripts/verify-hashed-assets.mjs)"
read -r LEPTOS_EDGE_CSS_HASH LEPTOS_EDGE_JS_HASH LEPTOS_EDGE_WASM_HASH <<< "$hashes"
export LEPTOS_EDGE_CSS_HASH LEPTOS_EDGE_JS_HASH LEPTOS_EDGE_WASM_HASH
./scripts/with-wasm-bindgen-cli.sh worker-build --release --features "$server"
bun ./scripts/write-worker-shim.mjs
bun ./scripts/verify-worker-runtime.mjs
bun ./scripts/build-provenance.mjs finish
