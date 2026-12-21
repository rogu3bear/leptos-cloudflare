#!/usr/bin/env bash
# Run from a bootstrapped reference checkout, with a fresh external directory.
set -euo pipefail
pattern="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
root="$(cd "$pattern/../.." && pwd -P)"
if [[ -n "${CARGO_TARGET_DIR:-}" || -n "${LEPTOS_HYDRATION_HISTORY:-}" || -n "${LEPTOS_TRANSITION_DOCUMENT:-}" ]]; then
    echo "Use separate default target and history directories with no outgoing document." >&2
    exit 2
fi
node --test "$pattern/sizes.test.mjs"
bash "$pattern/prepare.sh" "$@"
cd "$2"

# Reuse the installed CLI binaries. Keep build output local to this copy.
mkdir -p var/cargo-tools
ROOT_DIR="$PWD"
source scripts/toolchain.sh
for tool in wasm-bindgen worker-build; do
    crate=$tool
    if [[ $tool == worker-build ]]; then crate=worker; fi
    version="$(locked_crate_version "$crate")"
    dir="var/cargo-tools/$tool-$version/bin"
    # worker-build otherwise downloads a second copy of the verified CLI.
    if [[ $tool == wasm-bindgen ]]; then export WASM_BINDGEN_BIN="$PWD/$dir/$tool"; fi
    if [[ -x "$root/$dir/$tool" ]]; then
        mkdir -p "$dir"
        cp "$root/$dir/$tool" "$dir/"
    fi
done
bun install --frozen-lockfile
./scripts/check-deps.sh
export LEPTOS_RELEASE_BASELINE=first-release
browser_path=/patterns
bun -e 'if (!(Bun.TOML.parse(await Bun.file("Cargo.toml").text()).package.metadata["leptos-cf"]["reference-site"])) throw new Error("Use a reference checkout so the example tests run")'
if [[ $1 == demo ]]; then
    bun add --dev --exact tailwindcss@4.1.18 @tailwindcss/cli@4.1.18
    ./node_modules/.bin/tailwindcss -i rust-ui.css -o var/rust-ui.css --minify
    cat var/rust-ui.css >> style/main.css
    browser_path=/patterns/rust-ui
fi

# The Wrangler build command runs build-edge.sh. Test that exact output.
NO_COLOR=1 ./scripts/wrangler.sh deploy --dry-run 2>&1 | tee var/upload.pending
bun scripts/verify-hashed-assets.mjs
cp build/provenance.json var/upload-build.json
# The reference Worker suite asserts specific content on the architecture page.
LEPTOS_BOUNDARY_DOCUMENT_PATH=/architecture bun scripts/test-worker-boundaries.mjs
LEPTOS_BOUNDARY_DOCUMENT_PATH="$browser_path" bun scripts/test-browser.mjs workers
mv var/upload.pending var/upload.log
node "$pattern/sizes.mjs"
