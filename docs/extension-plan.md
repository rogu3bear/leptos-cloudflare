# Extension patterns and Rust/UI qualification

Provide two guides that applications can cite independently and one optional
component example that runs in a copy of the starter. A fresh clone keeps its
single Rust crate, CSS, routes and existing provider contracts.

The starting point is [the 0.1.11 template at afd1646](https://github.com/rogu3bear/leptos-cloudflare/tree/afd164660943a3fe593060437ce99d5c13a32feb).
The checklist distinguishes authored examples from observed runtime results.

## 1. Establish Rust/UI compatibility

Start with the smallest reproducible form for [#19](https://github.com/rogu3bear/leptos-cloudflare/issues/19).
Keep the documentation review independent of a component build failure.

- [x] Identify Leptos registry sources, pin the direct dependencies, retain the
  license and check the [patch](../patterns/rust-ui/demo.patch) against the starter.
- [x] Isolate the component module, CSS generation, build products and browser tests
  from the default application.
- [x] In a fresh copy, run the [demo check](../patterns/rust-ui/README.md#run-the-example).
  Record the revision, lockfiles and versions. Require stable Rust, both WASM
  builds and a local Worker response containing Button and Input before JS runs.
- [x] Check WebKit hydration and form interaction with the existing script policy.
  Record any failure separately for the registry source, CLI and adapted dialog.
  If needed, isolate Button and Input first before reintroducing the dialog.

## 2. Review the extension guides together

Use an operations dashboard as the worked example. A browser requests a
record, the server verifies the operator and scope, and the authorized result
contains only a record ID, status and timestamp.

| Issue | Deliverable | Acceptance |
| --- | --- | --- |
| [#7](https://github.com/rogu3bear/leptos-cloudflare/issues/7) | [Application shell](../patterns/extension-app-shell/) | An adopter can locate page routes, public assets, request state, configuration, bindings and the API boundary. Direct requests and initial rendering enforce the same permissions. |
| [#8](https://github.com/rogu3bear/leptos-cloudflare/issues/8) | [Rust and Worker adapters](../patterns/rust-worker-adapter/) | An adopter can choose direct Rust calls or a WASM adapter, version the protocol, validate responses and test compatibility without a provider account. |

- [x] Link both guides from [adoption](adopting.md) and the [pattern index](../patterns/README.md).
  Include the consumer's responsibilities and a credential-free test recipe.
- [x] Check the [example adapter](../patterns/rust-worker-adapter/decision.test.ts)
  against allowed, denied, malformed and incompatible messages and an export trap.
- [ ] Before claiming compatibility for a specific application, run its identity
  and adapter checks. Test two groups, anonymous access, revoked sessions and a
  missing binding. Compare native Rust with WASM on the same inputs and check
  that invalid responses trigger no writes or sends in the packaged Worker.

## 3. Review the runnable example separately

- [x] Include a [WebKit test](../patterns/rust-ui/rust-ui.spec.cjs) and a
  [size comparison](../patterns/rust-ui/sizes.mjs) alongside the example.
- [x] Require two script-free renders with matching labels and distinct CSP
  nonces. Test the dialog, Escape, focus return, navigation and reload. Inspect
  narrow and desktop layouts and a control page for unintended style changes.
- [x] Compare a control build with the demo at the same revision. Record
  [total and compressed Worker sizes](../patterns/rust-ui/README.md#local-results)
  separately from active browser JS, WASM and CSS.
- [x] Repeat the demo from the documented recipe in a second fresh directory.
- [x] Record the [CLI preview result](../patterns/rust-ui/README.md#using-the-registry-cli)
  and any module or metadata changes needed.
  Distinguish adapted components from unmodified registry behavior.

## Preserve runtime ownership

Follow the [runtime ownership decisions](untangle-decisions.md). Keep the
[router](../src/app.rs) as the page registry, the wildcard last and server
functions under the guarded API prefix. Preserve the six generated endpoint
families recognized by [retained clients](../scripts/hydration-routes.mjs) on
both Workers and Pages. Keep sample D1 ownership, migration history, request
limits, private module handling and the WebSocket route intact.

Run `bun scripts/verify-patterns.mjs` and
`bun scripts/verify-architecture-contract.mjs` for the documentation. Expect
seven indexed guides with the example included. Those checks validate
references and configuration. Runtime claims require the checks above.
Before release, run [the full local gate](../scripts/verify.sh) on the exact
revision with the correct [release baseline](../RELEASE.md#hydration-assets-during-release-switches).

Each review can be withdrawn by removing only its own pattern files and links.
Keep the original app and any failed build evidence. Publication, deployment
and issue closure are separate decisions.
