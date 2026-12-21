# Rust/UI on Workers

**Problem** — Can a Leptos form built with Rust/UI arrive as usable HTML,
hydrate under the starter's script policy and serve its CSS from Workers
Static Assets?

This experimental recipe adds a field note preview at `/patterns/rust-ui` in
a disposable copy. It keeps the default starter free of Tailwind and additional
Rust dependencies. The preview is local to the browser. It never writes to D1.
Button and Input passed local SSR and WebKit checks with the native dialog
described below. See the [measurements](#local-results) and the
[qualification checklist](../../docs/extension-plan.md).

## Run the example

Start at the root of a [bootstrapped reference checkout](../../README.md#quick-start-new-project).
Use the same stable toolchain for both copies. Pick a new directory outside the
checkout with space for two independent release builds. For example, in Bash

```bash
set -euo pipefail
work="$(mktemp -d)"
bash patterns/rust-ui/check.sh demo "$work/demo"
bash patterns/rust-ui/check.sh control "$work/control"
node patterns/rust-ui/sizes.mjs "$work/control" "$work/demo"
```

[Setup](./prepare.sh) archives the current Git commit, excludes untracked
files and creates a new local repository in each destination. It refuses
existing destinations. The example files come from the pattern directory
you invoke. Use a clean checkout to reproduce a particular revision.
Keep the default per-copy target and hydration history paths. Both copies
represent first builds of fresh local apps.

The [check launcher](./check.sh) runs the [report tests](./sizes.test.mjs)
and reuses the installed build tools and normal Cargo package cache.
It installs dependencies in the copy. Wrangler's dry run invokes the [edge
build](../../scripts/build-edge.sh) through the [Workers configuration](../../wrangler.toml).
The launcher then exercises that build with local Worker checks and WebKit.
It has no deployment step and needs no Cloudflare account.
If a step fails, the directory remains available for inspection. Use a fresh
destination for another run.

To inspect the page yourself after a successful demo build, start the local
preview in that copy.

```bash
cd "$work/demo"
CI=1 ./scripts/wrangler.sh d1 migrations apply leptos-cf-db --local
LEPTOS_RELEASE_BASELINE=first-release ./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581
```

Open [the field note](http://127.0.0.1:57581/patterns/rust-ui). View source
before typing. Enter an observation and choose **Preview note**. Escape should
close the dialog and return focus when opened from the keyboard. Navigate to
Patterns and back. The editor starts empty.

## What changes in the demo copy

- [The patch](./demo.patch) registers one route in [the router](../../src/app.rs),
  a link on the Patterns page and a separate component module. It pins
  `leptos_ui`, `tw_merge`, `strum`, `icons` with its Leptos feature and the
  browser dialog API. The starter's [shared controls](../../src/components/ui.rs)
  stay intact. The control copy receives none of these changes.
- [Button](./rust_ui/button.rs) uses the registry's variant macro.
  [Input](./rust_ui/input.rs) binds a Leptos signal and owns its type string.
  This form uses the text variant. Rust warns that the other input variants
  in the copied component are unused.
  The [page](./rust_ui/mod.rs) renders a native dialog and a close icon. It
  gives the label, trigger and dialog fixed IDs for this single instance.
  Repeated instances would each need a stable, distinct ID.
- [Demo styles](./demo.css) use Tailwind 4.1.18 with
  [explicit source detection](https://tailwindcss.com/docs/detecting-classes-in-source-files)
  and [no Preflight reset](https://tailwindcss.com/docs/preflight).
  The launcher compiles them once and appends them to the copied stylesheet
  before [asset hashing](../../scripts/hash-assets.mjs). The result shares the
  normal hashed stylesheet and cache policy. Regenerate from a fresh copy when
  changing utility classes.
- The registry's [Dialog](https://github.com/rust-ui/leptos-ui/blob/9cb8e9f251a254bea19c5d00318e296bb13dca05/app_crates/registry/src/ui/dialog.rs#L134-L174)
  emits inline JavaScript that expects a global scroll lock. The example uses
  a hydrated submit handler and native dialog behavior instead. It exercises
  browser interop without relaxing [CSP](../../src/edge/headers.rs).

The first dependency resolution may change the demo lockfiles. Inspect and
retain them with the measurements for repeatability. Before adopting these
dependencies permanently, review the Cargo lockfile and its matching
[inventory digest](../../file-limits.json), integrate CSS generation into your
build and run the [full gate](../../scripts/verify.sh) with your release history.

## Using the registry CLI

The recipe includes the component sources so a registry change cannot
silently change them. To inspect current sources with `ui-cli` 0.3.17, run
these commands in a disposable checkout.

```sh
ui add button input dialog --dry-run
ui add button input dialog --view
```

Both commands worked in this single crate. The preview resolved Button,
Input, Dialog and the `use_random` hook. It proposed `icons` with the
`leptos` feature and `strum`. The sources also import `leptos_ui` and `tw_merge`.

Running `ui add button input dialog` at the default destination produced
two definitions for the [existing UI module](../../src/components/ui.rs).

```text
src/components/ui.rs       starter controls
src/components/ui/mod.rs   written by the registry CLI
```

Rust cannot resolve `mod ui` with both files present. The local build policy
then blocked the CLI's `cargo add` step, leaving only the source changes in
that test copy. Inspect partial edits before retrying.

[Initialization](https://github.com/rust-ui/ui/blob/18f42479157f57815b716ad6a01f380a7bb561ca/crates/ui-cli/src/command_init/workspace_utils.rs#L319-L344)
expects Tailwind input metadata absent from the starter's [manifest](../../Cargo.toml).
For a manual integration, give the [component writer](https://github.com/rust-ui/ui/blob/18f42479157f57815b716ad6a01f380a7bb561ca/crates/ui-cli/src/command_add/registry.rs#L34-L70)
a separate destination with `--path`. Register the module explicitly, review
the hook imports and replace the inline script before enabling Dialog.
The tested recipe uses the [patch](./demo.patch) and the local component
files. It does not run the CLI.

## What the checks establish

[The WebKit tests](./rust-ui.spec.cjs) are copied into the reference browser
suite. The first opens two responses with JavaScript disabled, verifies the
Button and Input markup, checks stable associations and requires a fresh nonce
each time. The second waits for hydration, checks generated styles, validates
input, exercises both dialog dismissal paths, navigates, reloads and checks
for hydration warnings, page errors and policy violations. Inspect the page at
desktop and phone widths and compare an unchanged route against the control.

[The size report](./sizes.mjs) requires a control and a demo from the same
starter revision. It checks the source and built files against the
[build record](../../scripts/build-provenance.mjs) saved with each completed
Wrangler dry run. A truncated log or a changed build invalidates the comparison.
It compares the total and gzip KiB reported by Wrangler and counts bytes only
for the JS, WASM and CSS in the active asset manifest. A positive change means
the demo is larger. Actual transfer sizes depend on content encoding and caching.

## Local results

On the [0.1.11 starter](https://github.com/rogu3bear/leptos-cloudflare/tree/afd164660943a3fe593060437ce99d5c13a32feb),
the local Worker returned Button, Input and the close icon with JavaScript
disabled. WebKit passed 13 starter tests and both example tests. The preview
opened with the entered text. Escape restored keyboard focus, and navigating
away or reloading cleared the draft. The tests reported no hydration mismatch
or CSP violation. Desktop and 320-pixel layouts were inspected. At 1120 pixels
the control and demo screenshots of the architecture page were identical.

| Output | Control | Demo | Added |
| --- | ---: | ---: | ---: |
| Worker upload, KiB | 3,054.42 | 3,688.39 | 633.97 |
| Worker gzip, KiB | 1,060.56 | 1,303.23 | 242.67 |
| Browser JS, bytes | 26,148 | 26,469 | 321 |
| Browser WASM, bytes | 1,549,328 | 2,083,105 | 533,777 |
| Stylesheet, bytes | 25,158 | 37,418 | 12,260 |

These are the costs of the whole route, styles and dependencies together.
The largest browser change was the WASM file, which the shared application
loads even when a visitor opens a different page.

A second fresh demo produced the same JS and CSS sizes. The browser WASM
was eight bytes smaller and the Worker gzip figure was 1,303.21 KiB. Both
builds had the same lockfiles, but the generated server-function URLs in
the WASM used different numeric suffixes. Compare the sizes as local
measurements, without assuming identical binary hashes across directories.

The comparison used Rust 1.93.1 on Apple silicon, Leptos 0.8.23,
`cargo-leptos` 0.3.7, `worker-build` 0.9.0, `wasm-bindgen` 0.2.130, Bun 1.3.14,
Node 22.23.5, Wrangler 4.173.1 and Playwright 1.62.1. The control used the
starter lockfiles. Compare the demo lockfiles with these SHA-256 digests
before attributing a difference to a source change.

```text
f70b8bb282b7a760daffaa0da2d34740a8dba37cd94f791984b04605d3b2158e  Cargo.lock
6beb16fc327741ee7b9b8f1cfe20c7d51b83bccb68e0f4acd3a1e6d9c9f1d3f0  bun.lock
```

The Button and Input sources come from the [Rust/UI Leptos registry at
9cb8e9f](https://github.com/rust-ui/leptos-ui/tree/9cb8e9f251a254bea19c5d00318e296bb13dca05/app_crates/registry/src/ui).
See the [upstream MIT license](./LICENSE) for attribution.
