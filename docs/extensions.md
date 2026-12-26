# Extending the template into an application

Use this guide when an application starts from this template and grows its own operator screens, APIs or extra Workers. It says where each part belongs, what the template already guards, and what the application must add. An application copies the template and follows this convention. It does not depend on this repository at run time, and nothing from the application comes back here.

For business rules shared between Rust and a separate Worker, see [domain crates](domain-crates.md).

## Where things go

| Part | Location | Note |
| --- | --- | --- |
| Pages and layout | `src/app.rs`, then modules under `src/` as it grows | Routes are declared once and shared by server and browser |
| Styles | `style/main.css` | Compiled and fingerprinted by the build |
| Static files | `assets/` | Copied to the public site root. Everything here is public by default |
| Browser-to-server calls | Leptos server functions with an explicit endpoint under `/api/` | The request guards below apply to this prefix |
| Machine-called HTTP endpoints | Axum routes added in `src/edge/mod.rs`, outside `/api/` | Webhooks and readiness. The application supplies their checks |
| Request policy | `src/edge/` | Origin, body, cookie, headers and access checks |
| Bindings and data access | `src/server/` behind the `ssr` feature | Never reachable from browser code |
| Business rules with no Cloudflare types | A separate crate, for example `crates/<app>-domain` | Optional. See [domain crates](domain-crates.md) |
| Queue, email or scheduled handlers | A separate Worker, for example `workers/<name>/` | Each has its own Wrangler file |

Keep application code outside `template/`, which setup removes.

## Shell and routes

`App` in `src/app.rs` owns the router, the single `<main>` landmark and the not-found view. Put shared navigation there and give each screen its own `Route`. Leptos builds the server's route list from the same component, so a new route needs no second registration. An unknown document path returns `404`.

Choose flat or nested routes, and the render and hydration modes, with [the rendering guide](rendering.md). Operator actions that must work before hydration should be ordinary form posts to a server function, followed by a local redirect.

## API boundary

`src/edge/entry.rs` receives every request that Cloudflare delivers to the Worker. `src/edge/route.rs` decides whether it is a private module, an asset or the application. Requests under `/api/` then pass these checks before any server function runs:

- `GET`, `HEAD` and `POST` only.
- `POST` must come from the same origin.
- `POST` must use a content type that Leptos server functions send.
- The body is limited to 4 KiB, declared or streamed. Raise `MAX_SERVER_FUNCTION_BODY_BYTES` in `src/edge/policy.rs` deliberately, with a test.

Run Worker futures through `crate::server::run`. Return `AppError::client` for a message the user may read and `AppError::Internal` for everything else, so provider errors stay out of responses.

The same-origin rule means a webhook or another service cannot post to `/api/`. Give such an endpoint a path outside `/api/`, register it on the router in `src/edge/mod.rs` before the fallback, and add its own method, authentication and body-size checks. None of the checks above apply to it.

### Readiness

The template has no health route. An application with external dependencies should add two:

- `/healthz` answers `200` whenever the Worker runs. It reads no binding.
- `/readyz` checks the bindings and required data that the application needs. It answers `200` when all pass and `503` otherwise.

Return named results, for example `{"ok":false,"checks":[{"name":"database","ok":false}]}`. Name the capability (`database`, `outbound_queue`) and not the provider, so the response survives a change of provider. Leave out identifiers, addresses and raw errors, because this route is often reachable before sign-in.

## Sign-in and sessions

The template has no sign-in. Its `__Host-leptos_cf_session` cookie marks which anonymous visitor owns a row. It does not prove who anyone is. Never use it to authorize an operator.

An operator application must add authentication, and should hold to these rules:

1. Verify identity on the server for every request, before the Leptos router. With an identity proxy such as Cloudflare Access, verify the token's signature, issuer, audience and expiry. An email header alone is not proof.
2. If an outer wrapper verifies the token and passes a marker inward, it must delete any incoming copy of that marker first. The Rust side accepts the identity only when the marker and the token are both present.
3. Fail closed. Answer `401` when identity is missing or invalid and `503` when the authentication configuration is missing or unknown. A local preview mode must be an explicit setting, never the fallback.
4. Check permission in every loader and server function. The first HTML response and its hydration data already contain the records that a page shows, so check before rendering. Hiding a link or button is not authorization.
5. State which routes are protected: the operator area only, or everything.
6. Keep the same-origin check for `POST` after sign-in is added.

Workers Static Assets answers matching files before the Worker runs, so sign-in does not cover them. If the files themselves must be private, set `run_worker_first = true` under `[assets]`, and test that an unsigned request for a real asset is refused.

Where an operator acts as one of several identities, such as a shared reply address, let the server return the identities that this operator may use. Show the chosen one on screen before the action, submit it explicitly, and authorize it again on the server.

## Configuration and bindings

`AppState` in `src/server/state.rs` holds the Worker environment. It exposes `db()` for the `DB` binding. Add one typed accessor per binding and call those, so a binding name appears once:

| Need | Binding | Usual owner |
| --- | --- | --- |
| Relational data | D1 `DB` | This Worker |
| Files and large documents | R2 | The Worker that writes them |
| Work after the response | Queue | Producer here, consumer in another Worker |
| Static files | `ASSETS` | This Worker |

Read plain settings into an enum or struct in one place and reject unknown values there. Do not let a misspelled setting select a weaker mode. Enable the matching feature of the `worker` crate for each new binding type, and declare the binding in both `wrangler.toml` and `pages/wrangler.toml` if you support both.

Tracked configuration keeps placeholder IDs. Put secrets in Worker secrets and real IDs in the ignored production configuration described in [the Workers guide](edge-deployment.md).

### Several Workers

Split a Worker out when it has a different trigger or needs different permissions. A common arrangement is an operator UI (this template), an API Worker and an Email Worker. Give each its own Wrangler file and only the bindings it uses. Keep one owner for each table's migrations. Rules that two Workers share belong in a [domain crate](domain-crates.md), not in copied code.

## What is shared and what is local

| Keep in step with the template | Owned by the application |
| --- | --- |
| Request guards and headers in `src/edge/` | Screens, navigation and wording |
| Build, asset hashing and Worker entry scripts | Sign-in provider, roles and permissions |
| `crate::server::run` and public-safe errors | Tables, migrations and retention |
| Rendering and hydration contract | Extra bindings, Workers and readiness checks |
| Pinned tool versions | Domain rules and provider adapters |

If a change to the left column would help every application, propose it here. Names, policies and providers from the right column stay in the application.

The content security policy allows only same-origin styles and nonce-bearing scripts. Component libraries that emit `style="..."` attributes or their own inline scripts will not work unchanged. Move those styles into `style/main.css`. Do not add `'unsafe-inline'`.

## Checks

None of these need Cloudflare credentials.

```bash
cargo fmt --check
bun ./scripts/verify-architecture-contract.mjs
node scripts/test-render-modes.mjs
node scripts/test-worker-entry.mjs
bun scripts/test-production-config.mjs
```

These prove that the features, render mode, Worker entry and both configurations still agree. Then run `./scripts/verify.sh`, which builds the Worker and exercises the request guards, D1 and the browser locally.

Add application tests for:

- a request with no identity, a forged identity header and an expired token, each refused;
- a protected asset, if assets are private;
- each server function called by an operator without permission;
- `/readyz` returning `503` with a dependency missing;
- one complete operator action in `scripts/browser/application-check.cjs`.
