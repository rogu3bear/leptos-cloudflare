#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/toolchain.sh"
missing=0

pass() {
  printf '[ok] %s\n' "$1"
}

warn() {
  printf '[warn] %s\n' "$1"
}

fail() {
  printf '[missing] %s\n' "$1" >&2
  missing=1
}

check_command() {
  local cmd="$1"
  local install_hint="$2"

  if command -v "$cmd" >/dev/null 2>&1; then
    pass "$cmd ($(command -v "$cmd"))"
  else
    fail "$cmd is not installed. $install_hint"
  fi
}

check_command rustup "Install Rust from https://rustup.rs/."
check_command cargo "Install Rust from https://rustup.rs/."
check_command bun "Install Bun from https://bun.sh/."
check_command node "Install Node.js from https://nodejs.org/."
if [ "$missing" -ne 0 ]; then exit 1; fi
check_node_version
EXPECTED_WRANGLER_VERSION="$(expected_wrangler_version)"

wrangler_cmd() {
  "$ROOT_DIR/scripts/wrangler.sh" "$@"
}

expected_wasm_bindgen_version() {
  "$ROOT_DIR/scripts/with-wasm-bindgen-cli.sh" --expected-version
}

if cargo leptos --version >/dev/null 2>&1; then
  cargo_leptos_version="$(cargo leptos --version | awk '{print $2}')"
  if [ "$cargo_leptos_version" = "$EXPECTED_CARGO_LEPTOS_VERSION" ]; then
    pass "cargo-leptos ($cargo_leptos_version)"
  else
    fail "cargo-leptos is $cargo_leptos_version, expected $EXPECTED_CARGO_LEPTOS_VERSION. Run: cargo install cargo-leptos --locked --version $EXPECTED_CARGO_LEPTOS_VERSION"
  fi
else
  fail "cargo-leptos is not installed. Run: cargo install cargo-leptos --locked --version $EXPECTED_CARGO_LEPTOS_VERSION"
fi

if [ "$(wrangler_cmd --version 2>/dev/null | tail -n 1)" = "$EXPECTED_WRANGLER_VERSION" ]; then
  pass "local wrangler ($(wrangler_cmd --version | tail -n 1))"
else
  fail "Wrangler $EXPECTED_WRANGLER_VERSION is not available through the local launcher. Check your Bun installation and network access."
fi

EXPECTED_WASM_BINDGEN_VERSION="$(expected_wasm_bindgen_version)"

if command -v wasm-bindgen >/dev/null 2>&1; then
  wasm_bindgen_version="$(wasm-bindgen --version | awk '{print $2}')"
  if [ "$wasm_bindgen_version" = "$EXPECTED_WASM_BINDGEN_VERSION" ]; then
    pass "wasm-bindgen-cli ($wasm_bindgen_version)"
  else
    warn "global wasm-bindgen-cli is $wasm_bindgen_version; build uses repo-local $EXPECTED_WASM_BINDGEN_VERSION from Cargo.lock."
  fi
else
  warn "global wasm-bindgen-cli is not installed; build uses repo-local $EXPECTED_WASM_BINDGEN_VERSION from Cargo.lock."
fi

repo_wasm_bindgen_version="$("$ROOT_DIR/scripts/with-wasm-bindgen-cli.sh" --version | awk '{print $2}')"
if [ "$repo_wasm_bindgen_version" = "$EXPECTED_WASM_BINDGEN_VERSION" ]; then
  pass "repo-local wasm-bindgen-cli ($repo_wasm_bindgen_version)"
else
  fail "repo-local wasm-bindgen-cli is $repo_wasm_bindgen_version, expected $EXPECTED_WASM_BINDGEN_VERSION"
fi

if command -v worker-build >/dev/null 2>&1; then
  worker_build_version="$(worker-build --version | awk '{print $1}')"
  if [ "$worker_build_version" = "$EXPECTED_WORKER_BUILD_VERSION" ]; then
    pass "worker-build ($worker_build_version)"
  else
    fail "worker-build is $worker_build_version, expected $EXPECTED_WORKER_BUILD_VERSION. Run ./scripts/bootstrap.sh to install the matching local builder."
  fi
else
  fail "worker-build is not installed. Run ./scripts/bootstrap.sh to install the matching local builder."
fi

if rustup target list --installed | grep -qx 'wasm32-unknown-unknown'; then
  pass "wasm32-unknown-unknown target installed"
else
  fail "Rust wasm target missing. Run: rustup target add wasm32-unknown-unknown"
fi

bun "$ROOT_DIR/scripts/cloudflare-config.mjs" "$ROOT_DIR"

if git -C "$ROOT_DIR" check-ignore -q wrangler.production.toml && git -C "$ROOT_DIR" check-ignore -q wrangler.production.toml.1.tmp; then
  pass "derived wrangler.production.toml is ignored"
else
  fail "wrangler.production.toml and its temporary files must remain gitignored"
fi

if git -C "$ROOT_DIR" check-ignore -q target/pages-release-check/wrangler.toml; then
  pass "Pages release configuration and artifacts remain ignored"
else
  fail "target/pages-release-NAME must remain gitignored"
fi

if [ "$missing" -ne 0 ]; then
  exit 1
fi

pass "Dependency checks passed."
