# Start an application

Create a repository from this template. Run `./scripts/init.sh my-app --render hydrate` from its root. Use 1–60 lowercase ASCII letters, digits or interior hyphens. Start with a letter. Choose `hydrate`, `csr` or `no-js`.

Initialization updates Cargo package and output names, the lockfile and its reviewed digest, both local Wrangler templates and the migration operation ID. It preserves migration contents. It refuses a bound or customized deployment configuration. For an existing deployment, plan the identity change separately. Nothing is provisioned.

## Application code

Share routes in `src/app.rs`. Put application server functions in your own modules. Give each a stable endpoint. Use `crate::server::run` to adapt Worker futures and return public-safe errors. Keep the database binding and query implementation behind the `ssr` feature.

Use ordinary links, explicit POST actions, server-side validation and local redirects for workflows that must work before hydration. The no-JS renderer uses a synchronous HTML pass. Load required data before rendering and pass it into the view. Pending asynchronous resources cannot finish through a client script in this mode. CSR requires JavaScript.

Edit `scripts/browser/application-check.cjs` to exercise a real outcome. The default document test expects one main landmark and a visible first-level heading. Set `LEPTOS_BOUNDARY_DOCUMENT_PATH` to a local route if the primary page moves.

## Pages preview

Build from the repository root using [the local setup](../README.md). Use an empty Pages output directory. The Pages working directory has its own local D1 state.

```bash
bun scripts/package-pages.mjs target/pages
cd pages
CI=1 ../scripts/wrangler.sh d1 migrations apply my-app-db --local
../scripts/wrangler.sh pages dev ../target/pages --ip 127.0.0.1 --port 57581
```

## Remove the sample

Keep your code outside `template/`. Replace the sample form in `src/app.rs` or leave its exact component line in place for automatic removal. Preserve the sample module declaration, browser-test hook and verification hooks until removal. Commit the app first.

```bash
node template/detemplate.mjs --dry-run
node template/detemplate.mjs --apply
git diff --stat
git diff
```

The preview lists every edited or removed path. Apply requires a clean Git root, tracked files, matching SHA-256 values and unambiguous hooks. Unexpected files, edited sample files and links stop the operation. Move custom logic into app-owned files before reconciling any edits. There is no force flag.

The command edits only the working tree. It removes the sample module and form, sample tests, initializer and removal tooling. It leaves the app, runtime, release checks, bindings, lockfiles, migration history and existing data in place. Remove obsolete template instructions from your app documentation. Review the diff and run [the release checks](../RELEASE.md) before shipping. Use a new, reviewed migration for any data cleanup.
