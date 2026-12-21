# Rendering, hydration and routing

**Rendering** determines where the first app view is built. **Hydration** determines which parts of a server-rendered view become interactive in the browser. **Routing** determines how a URL selects a view and whether the browser requests a new document for each navigation.

## Pick a build

| Render | Hydration | First document | Browser behavior | Example |
| --- | --- | --- | --- | --- |
| `ssr` | `full` (default) | App HTML | Hydrate the body once. Leptos handles eligible internal links. | Interactive workspace with useful initial HTML |
| `ssr` | `islands` | App HTML with island boundaries | Hydrate only marked components. Use ordinary page loads. | Article with a search box or application form |
| `ssr` | `none` | App HTML | Native links and forms. Optional same-origin external scripts. | Form with a small custom enhancement |
| `csr` | `none` | Shell and a scripts-disabled message | Mount a fresh app. JavaScript and WASM are required. | Client-side editor |
| `no-js` | `none` | App HTML | Native links and forms. CSP blocks scripts. The build rejects JS and WASM assets. | A script-free service |

All five builds run the Rust Worker and can call D1 through server functions. No-JS applies to the browser. It does not produce a static site. Hydration is a build setting for the app. Route-level `SsrMode` controls how a server response waits for data.

## Configure once

For a new checkout choose one command. Initialization also binds the local name. See [local setup](../README.md).

```bash
./scripts/init.sh my-app --render ssr --hydration full
./scripts/init.sh my-app --render ssr --hydration islands
./scripts/init.sh my-app --render ssr --hydration none
./scripts/init.sh my-app --render csr
./scripts/init.sh my-app --render no-js
```

To change only hydration before removing the template, run `./scripts/init.sh my-app --hydration islands` on an SSR checkout. For a bound or detemplated app, edit [Cargo.toml](../Cargo.toml) directly.

```toml
[package.metadata.leptos-cf]
render = "ssr"
hydration = "islands"
```

For a temporary build, set the two environment variables independently. Keep them set through any command that may rebuild or package the site.

```bash
export LEPTOS_RENDER_MODE=ssr
export LEPTOS_HYDRATION=none
bun scripts/project-metadata.mjs features
bash ./scripts/build-edge.sh
./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581
# After stopping the server
unset LEPTOS_RENDER_MODE LEPTOS_HYDRATION
```

- The initializer reads the on-disk settings and ignores build overrides. Builds validate the file first and then apply environment overrides.
- Changing only hydration preserves the renderer. Selecting the same renderer preserves its hydration setting. Changing renderer resets inherited hydration to the new default. Explicitly combining CSR or no-JS with full or islands hydration fails.
- The earlier `--render hydrate` spelling selects `ssr` with `full` hydration. The initializer writes the canonical pair. `hydrate` remains the name of a browser Cargo feature.

## Request path

1. Workers Static Assets can answer a matching public path first. On Pages, [the entry handler](../src/edge/entry.rs) denies private modules and uses the generated asset inventory. Keep routes, private data and server modules out of `assets/`.
2. [The edge router](../src/edge/route.rs) distinguishes public assets, unsupported upgrades and application requests. Only declared, one-hop API aliases are rewritten. The server applies the same origin, media type and body limits to aliased requests.
3. [The Axum integration](../src/edge/mod.rs) derives document routes from [App](../src/app.rs) and registers server functions for every build. An unrecognized document request gets HTTP 404. The client fallback covers navigation inside an already-running app.
4. [The shell](../src/edge/shell.rs) emits CSS and, when needed, a nonce-bearing module with fingerprinted JS and WASM URLs. [The browser entry](../src/lib.rs) hydrates the body, initializes island hydration or mounts CSR. A CSS-only build skips the browser compiler entirely.

The [build selection code](../scripts/render-plan.mjs) resolves independent Cargo invocations. `bun scripts/project-metadata.mjs features` prints the Worker feature first, then the browser feature or `-`.

| Selection | Worker | Browser | Browser readiness mark |
| --- | --- | --- | --- |
| SSR full | `ssr-hydrate` | `hydrate` | `leptos:hydrated` |
| SSR islands | `ssr-islands` | `hydrate-islands` | `leptos:islands` |
| SSR none | `ssr` | — | — |
| CSR | `csr-shell` | `csr` | `leptos:mounted` |
| No-JS | `no-js` | — | — |

## Island boundaries

Islands are opt-in. Validate the compiled browser and Worker pair before release. Start with a server-rendered page and the smallest interactive component that improves it. The sample keeps the form, query-string result and D1 write outside the island. Only the title field measures the live UTF-8 byte count. With scripts disabled the same POST reaches the server and the server validates the title.

For a component shared by all builds, use the same conditional attributes in the server and browser compilations.

```rust
use leptos::prelude::*;

#[cfg_attr(any(feature = "ssr-islands", feature = "hydrate-islands"), island)]
#[cfg_attr(not(any(feature = "ssr-islands", feature = "hydrate-islands")), component)]
pub fn Quantity() -> impl IntoView {
    let (count, set_count) = signal(1_u32);
    view! {
        <button type="button" on:click=move |_| set_count.update(|n| *n += 1)>
            "Quantity " {count}
        </button>
    }
}
```

Use a native input or a server action for any essential operation. This button illustrates local state only. Keep browser state inside the island. Pass public, serializable values across its boundary. Never serialize a secret, session identifier, database binding or authorization decision into island props. Server-only router context does not automatically exist inside an isolated browser component.

The stock Leptos bootstrap derives JS and WASM names from a common stem. This template hashes the final bytes of each asset independently. Its [small loader](../src/edge/islands.mjs) uses those separate URLs from the shell. The server starts with shared hydration disabled. The browser calls `hydrate_islands()` once, then invokes each generated component export in document order. It restores parent context for nested children and awaits activation before marking readiness. Unknown or inherited exports fail the boot check.

The loader supports islands present at initial document load. Keep them outside late streaming fallbacks. It does not automatically discover islands inserted later by another script or provide lazy split bundles. On dependency upgrades, compare the [upstream bootstrap](https://github.com/leptos-rs/leptos/blob/v0.8.23/leptos/src/hydration/island_script.js) and [component macro](https://github.com/leptos-rs/leptos/blob/v0.8.23/leptos_macro/src/component.rs), then test the compiled exports in a browser. Measure actual compressed transfer and time to first interaction before choosing islands for performance.

## Router choices

| Requirement | Choice |
| --- | --- |
| Independent screens, including parameterized detail URLs | Keep `Router` and `FlatRoutes`. Add sibling routes. |
| Shared layout or parent state across child URLs | Use `Routes`, `ParentRoute` and `Outlet`. |
| Server navigation with optional interactive controls | Use normal anchors and native forms with SSR islands or SSR none. |
| Client navigation across the whole app | Use full hydration or CSR. |
| Server-rendered navigation with HTML diffing | Evaluate Leptos's separate islands router before enabling it. |

A multi-segment URL can still be flat. Nest routes when the parent layout should persist. For example, replace the existing `FlatRoutes` block inside `Router` with the following, using `leptos_router::path` and the corresponding components. Supply the three project views and place `<Outlet/>` inside `ProjectsLayout`.

```rust
<Routes fallback=NotFound>
    <Route path=path!("") view=Home/>
    <ParentRoute path=path!("/projects") view=ProjectsLayout>
        <Route path=path!("") view=ProjectIndex/>
        <Route path=path!(":id") view=ProjectDetail/>
    </ParentRoute>
</Routes>
```

Use reactive route parameters when the identifier can change while the detail component stays mounted. Check authorization for each record on the server. Do not use a client-side route guard as an access control. Check direct loads, reloads, Back and Forward, missing records, disabled scripts and post-redirect navigation. With native navigation a new document replaces the previous layout.

**The islands router is off.** Upstream's [work-in-progress example](https://github.com/leptos-rs/leptos/tree/v0.8.18/examples/islands_router) enables routing support in both Leptos and leptos_axum. It intercepts links and form submissions, marks follow-up requests with `Islands-Router` and updates the current DOM. Our loader performs initial hydration only. Enabling that protocol would also require matching server responses, fresh island activation after navigation and tests for redirects, focus, history, CSP and cache separation. Keep the current native navigation until that work is justified.

## Data and release checks

Full and islands hydration use Leptos's server integration. Out-of-order streaming can rely on scripts to replace deferred content. Use a server-resolved response for critical initial data. SSR without hydration and no-JS use synchronous `to_html()` with request URL and app state. Fetch required data before that pass. Setting `SsrMode::Async` alone cannot make this custom synchronous handler await a pending resource.

Run `node scripts/test-render-modes.mjs` for the selector, asset and loader fixtures. Run [release verification](../RELEASE.md) for actual Rust, Workers, Pages and WebKit checks. Inspect `target/site/asset-manifest.json` for both choices. Test a saved form after scripts are disabled. For islands, test the live counter too. After detemplating, replace the sample assertion with an observable outcome for your own component.

## References

- [Leptos islands guide](https://book.leptos.dev/islands.html) and [SSR response modes](https://book.leptos.dev/ssr/23_ssr_modes.html)
- [Nested routes](https://book.leptos.dev/router/17_nested_routing.html) and [URL parameters and queries](https://book.leptos.dev/router/18_params_and_queries.html)
- [Leptos 0.8.23 hydration scripts](https://github.com/leptos-rs/leptos/blob/v0.8.23/leptos/src/hydration/mod.rs), [router 0.8.13](https://github.com/leptos-rs/leptos/blob/v0.8.18/router/src/flat_router.rs) and [Axum integration 0.8.9](https://github.com/leptos-rs/leptos/blob/v0.8.18/integrations/axum/src/lib.rs)
