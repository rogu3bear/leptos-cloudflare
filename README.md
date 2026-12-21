# Leptos on Cloudflare

One Rust crate and one route tree for Workers and Pages. The default is server-side rendering with full hydration. Choose where to render and how much browser code to run independently.

| Render | Hydration | Behavior |
| --- | --- | --- |
| `ssr` | `full` | Render HTML at the edge and hydrate the app in the browser. |
| `ssr` | `islands` | Render HTML at the edge and activate only marked components. |
| `ssr` | `none` | Send HTML and CSS. Allow app-authored, same-origin scripts. |
| `csr` | `none` | Send a shell and mount the application in the browser. |
| `no-js` | `none` | Send HTML and CSS. Block scripts and exclude client JS and WASM assets. |

[Rendering, hydration and routing](docs/rendering.md) covers configuration, islands, nested routes, browser navigation and release checks.

The optional task form submits to D1 with a native POST. In the islands build, only the field with the live byte count hydrates. All builds run a Worker at the edge.

## Local start

Use a Git checkout, stable Rust with rustup and rustfmt, Bun 1.3.14 and Node.js 22.19 or later. Local development needs no account or token. Start with a new copy and choose a name before binding resources. Use 1–60 lowercase letters, digits or interior hyphens, starting with a letter.

```bash
./scripts/init.sh my-app --render ssr --hydration full
cargo install cargo-audit --locked
./scripts/bootstrap.sh
CI=1 ./scripts/wrangler.sh d1 migrations apply my-app-db --local
bash ./scripts/build-edge.sh
./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581
```

Open [localhost](http://127.0.0.1:57581/). If you skipped initialization, the local database is `leptos-cf-db`. Bootstrap installs the builders, locked JavaScript dependencies and WebKit, then runs `./scripts/check-deps.sh`. Wrangler can rebuild on startup.

Set `render` and `hydration` in `[package.metadata.leptos-cf]` in Cargo.toml. To try selective hydration on an SSR app, export `LEPTOS_HYDRATION=islands` before building and starting Wrangler. Use `LEPTOS_RENDER_MODE` to override the renderer. Each build replaces `target/site`.

Initialization updates the Cargo package, output name, lockfile, inventory digest, local Wrangler configurations and migration operation ID. It refuses bound or customized deployments. It does not provision or migrate resources.

## Build your app

Edit [the routes and page](src/app.rs), [the stylesheet](style/main.css) and [the browser test](scripts/browser/application-check.cjs). See [application development](docs/application.md) for forms, route tests and Pages preview.

## Remove the sample

Keep your code outside `template/`. Replace the sample form in `src/app.rs` or leave its exact component line in place for automatic removal. Preserve the sample module declaration, browser-test hook and verification hooks until removal. Commit the app first.

```bash
node template/detemplate.mjs             # preview
node template/detemplate.mjs --apply     # from a clean, committed checkout
git diff
```

The preview lists every edited or removed path. Apply requires a clean Git root, tracked files, matching SHA-256 values and unambiguous hooks. Unexpected files, edited sample files and links stop the operation. Move custom logic into app-owned files before reconciling any edits. There is no force flag.

The command edits only the working tree. It removes the sample module and form, sample tests, initializer and removal tooling. It leaves the app, runtime, release checks, bindings, lockfiles, migration history and existing data in place. An unchanged README becomes a local runbook for the app. A customized README stays untouched. Review the diff and run [the release checks](RELEASE.md) before shipping. Use a new, reviewed migration for any data cleanup.

For a new app with no previous release, run `LEPTOS_RELEASE_BASELINE=first-release ./scripts/verify.sh`. Existing deployments need the [upgrade procedure](RELEASE.md). The previous example routes and session-cookie contract have changed.

[Security](SECURITY.md) · [Workers](docs/edge-deployment.md) · [Pages](docs/pages-production.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)
