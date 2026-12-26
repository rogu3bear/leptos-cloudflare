# Application development

See [rendering and routing](rendering.md) for the five builds, island boundaries and the choice between flat and nested routes.

Share routes in `src/app.rs`. Put application server functions in your own modules. Give each a stable endpoint. Use `crate::server::run` to adapt Worker futures and return public-safe errors. Keep the database binding and query implementation behind the `ssr` feature.

Use ordinary links, explicit POST actions, server-side validation and local redirects for workflows that must work before hydration. SSR without hydration and no-JS use a synchronous HTML pass. Load required data before rendering and pass it into the view. Pending asynchronous resources cannot finish through a client script in this mode. CSR requires JavaScript.

Edit `scripts/browser/application-check.cjs` to exercise a real outcome. The default document test expects one main landmark and a visible first-level heading. Set `LEPTOS_BOUNDARY_DOCUMENT_PATH` to a local route if the primary page moves.

For operator screens, sign-in, extra bindings or extra Workers, follow [extending the template](extensions.md). For rules shared with a TypeScript Worker, follow [domain crates](domain-crates.md).

## Pages preview

Build from the repository root using [the local setup](../README.md). Use an empty Pages output directory. The Pages working directory has its own local D1 state.

```bash
bun scripts/package-pages.mjs target/pages
cd pages
CI=1 ../scripts/wrangler.sh d1 migrations apply DB --local
../scripts/wrangler.sh pages dev ../target/pages --ip 127.0.0.1 --port 57581
```
