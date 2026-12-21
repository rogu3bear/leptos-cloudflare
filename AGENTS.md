# Working in this repository

Read [README.md](README.md), check `git status --short` and preserve existing edits. Read `.agent/operator-instructions.local.md` if present. Keep checkout-specific rules in ignored `*.local.md` or `.agent/` files.

## Scope

- App routes and views live in `src/app.rs`. Follow [the application guide](docs/application.md). If `template/` exists, keep product code outside its removal inventory.
- `src/lib.rs` selects the browser entry and Worker handler. Keep method, origin, body, cookie, CSP, session ownership, private-module and static asset checks in `src/edge/`. Server-only D1 access belongs in `src/server/`.
- Use `scripts/build-edge.sh` for all [rendering and hydration combinations](docs/rendering.md). Workers loads `build/_worker.js` with `ASSETS` bound to `target/site`. Pages uses `scripts/package-pages.mjs`. Keep both configurations and tests aligned.
- Keep `migrations/` append-only. Update `.cfctl/operations/d1-migrations.toml` with each new migration. Removing a sample never authorizes deleting data or rewriting a deployed schema.

## Execution

Use local Workers by default, the pinned Wrangler launcher and `--local` for D1. No provider credentials are required. Run `./scripts/check-deps.sh` to check tools and use [the focused checks](CONTRIBUTING.md) during development. Run [the release gate](RELEASE.md) before claiming readiness. Report missing tools and failed checks. Keep gates intact.

Keep tracked bindings as placeholders. Never commit credentials, real resource IDs, local environment files or generated outputs. Provider actions and publication require applicable approval. The review branch workflow runs hosted builds and tests only for `review/render-modes` pushes or manual dispatch; it has no deployment step. Get the owner's explicit decision before expanding hosted triggers. Report source publication, local tests, hosted results, deployment and live acceptance separately.

Follow the selected [credential profile](docs/credentials.md). A governed account uses [cfctl](docs/cfctl.md) for capability discovery, account and target binding, exact plan approval, execution and verification. Installation grants no authority. If a governed capability is unavailable, stop that operation. Do not bypass it via direct Wrangler, API or dashboard calls. Local work can continue.
