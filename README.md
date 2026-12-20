# Leptos on Cloudflare

One Rust crate, one route tree, three builds. Pick a rendering mode independently of the deployment target. Workers is the default. Pages uses the same Rust handler.

| Mode | First response | Browser | Use it for |
| --- | --- | --- | --- |
| `hydrate` (default) | Server-rendered HTML | Leptos hydrates the existing DOM with WASM | A useful first page with interactive components |
| `csr` | HTML shell with a scripts-disabled message | Leptos mounts the app in the browser | An application that requires JavaScript |
| `no-js` | Synchronously rendered HTML | Native links and forms, no client JS or WASM | Documents and form workflows |

The starter has one page and one optional task form. Submitting it writes to local D1 and redirects to a result. The form works with scripts disabled in both server-rendered modes. All modes run a Worker at the edge. No mode produces a standalone static export.

## Local start

Use a Git checkout, stable Rust with rustup and rustfmt, Bun 1.3.14 and Node.js 22.19 or later. Local development needs no account or token. Start with a new copy and choose the name before binding resources.

```bash
./scripts/init.sh my-app --render hydrate
cargo install cargo-audit --locked
./scripts/bootstrap.sh
CI=1 ./scripts/wrangler.sh d1 migrations apply my-app-db --local
bash ./scripts/build-edge.sh
./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581
```

Open [localhost](http://127.0.0.1:57581/). If you skipped initialization, the local database is `leptos-cf-db`. Bootstrap installs the builders, locked JavaScript dependencies and WebKit, then runs `./scripts/check-deps.sh`. Wrangler can rebuild on startup.

Set `render` in `[package.metadata.leptos-cf]` in Cargo.toml for a persistent choice. To try another mode, export `LEPTOS_RENDER_MODE=csr` or `LEPTOS_RENDER_MODE=no-js` before the build and local server commands. Unset it to return to the project setting. Each build replaces `target/site`.

## Build your app

Edit [the routes and page](src/app.rs), [the stylesheet](style/main.css) and [the browser test](scripts/browser/application-check.cjs). Keep application code outside the removable sample directory. Use the [adoption guide](docs/adopting.md) for names, forms, Pages preview and removal.

```bash
node template/detemplate.mjs             # preview
node template/detemplate.mjs --apply     # from a clean, committed checkout
git diff
```

Removal keeps the application, Git index, Cloudflare configuration, migrations and release checks. It removes the sample endpoint, setup scripts and its own command. Replace this README with the application's operating instructions.

For a new app with no previous release, run `LEPTOS_RELEASE_BASELINE=first-release ./scripts/verify.sh`. Existing deployments need the [upgrade procedure](RELEASE.md). The previous example routes and session-cookie contract have changed.

[Security](SECURITY.md) · [Workers](docs/edge-deployment.md) · [Pages](docs/pages-production.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)
