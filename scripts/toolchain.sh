# Exact versions qualified by the local release gate.
EXPECTED_CARGO_LEPTOS_VERSION="0.3.7"

locked_crate_version() {
  # A renamed application can have the same name as an SDK dependency.
  awk -v package="$1" '
    /^\[\[package\]\]/ { found = 0 }
    $1 == "name" { gsub(/"/, "", $3); found = ($3 == package) }
    found && $1 == "version" { gsub(/"/, "", $3); version = $3 }
    found && $1 == "source" { count++; selected = version }
    END { if (count != 1) exit 1; print selected }
  ' "$ROOT_DIR/Cargo.lock"
}

EXPECTED_WORKER_BUILD_VERSION="$(locked_crate_version worker)"
: "${EXPECTED_WORKER_BUILD_VERSION:?Missing worker in Cargo.lock}"
WORKER_BUILD_ROOT="$ROOT_DIR/var/cargo-tools/worker-build-$EXPECTED_WORKER_BUILD_VERSION"
if [ -x "$WORKER_BUILD_ROOT/bin/worker-build" ]; then
  export PATH="$WORKER_BUILD_ROOT/bin:$PATH"
fi

expected_wrangler_version() {
  bun -e 'console.log((await Bun.file(process.argv[1]).json()).devDependencies.wrangler)' "$ROOT_DIR/package.json"
}

check_node_version() {
  bun -e '
    const range = (await Bun.file(process.argv[1]).json()).engines.node;
    if (!Bun.semver.satisfies(process.argv[2], range)) {
      console.error(`Wrangler requires Node.js ${range}, found ${process.argv[2]}.`);
      process.exit(1);
    }
  ' "$ROOT_DIR/package.json" "$(node -p 'process.versions.node')"
}
