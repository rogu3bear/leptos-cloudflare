#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/scripts/toolchain.sh"
TOOLS_ROOT="$ROOT_DIR/var/cargo-tools"

version="$(locked_crate_version wasm-bindgen)"

if [ -z "$version" ]; then
  printf '[wasm-bindgen] unable to resolve wasm-bindgen version from Cargo.lock\n' >&2
  exit 1
fi

if [ "${1:-}" = "--expected-version" ]; then
  printf '%s\n' "$version"
  exit 0
fi

install_root="$TOOLS_ROOT/wasm-bindgen-$version"
binary="$install_root/bin/wasm-bindgen"

if [ ! -x "$binary" ]; then
  mkdir -p "$TOOLS_ROOT"
  cargo install \
    --root "$install_root" \
    wasm-bindgen-cli \
    --version "$version" \
    --locked
fi

# worker-build checks this override before its download cache; PATH alone does
# not make it reuse the pinned CLI already installed for cargo-leptos.
export WASM_BINDGEN_BIN="$binary"

if [ $# -eq 0 ] || [[ "${1:-}" == -* ]]; then
  exec "$binary" "$@"
fi

PATH="$install_root/bin:$PATH" exec "$@"
