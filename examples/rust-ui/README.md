# Rust/UI components

A page that uses [Rust/UI](https://rust-ui.com) components on this template: a button, a card, a form and a dialog that calls a browser API. The server renders all of it, and the browser hydrates it.

It is an example to apply to a copy, so the template itself gains no dependencies.

## Try it

Start from a project created with [the setup guide](../../README.md), using the default `ssr` render mode with `full` hydration. You also need the [Tailwind CSS v4 command](https://tailwindcss.com/docs/installation/tailwind-cli). From the project root:

```bash
bun examples/rust-ui/apply.mjs
cargo metadata --format-version 1 > /dev/null   # locks the new crates
cargo test --features ssr server_html_has
./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581
node examples/rust-ui/check.cjs http://127.0.0.1:57581
```

The page is at `/ui`. The script stops without changing anything if the project no longer matches the template.

## What to know

- **Rust version.** `leptos_ui` and the `leptos` feature of `icons` turn on Leptos' `nightly` feature. Leptos 0.8 ignores that feature on a stable compiler, so stable Rust works. Signal getters are written `count.get()`, not `count()`.
- **Content security policy.** The policy allows no inline styles and only scripts with a nonce. Rust/UI components that emit a `<script>` or a `style` attribute are blocked. In the September 2026 Leptos registry that includes Dialog, Sheet, Drawer, Select, Popover, Dropdown Menu, Command and Carousel. `files/ui/dialog.rs` shows one way to adapt them: keep the classes and use the browser's `<dialog>` from Rust. Button, Card, Input, Label, Badge and Textarea have neither.
- **Tailwind.** `cargo-leptos` runs Tailwind because `Cargo.toml` sets `tailwind-input-file`. The result is fingerprinted and served like the template's own stylesheet. `style/main.css` is imported into a layer, because unlayered rules for `button` and `input` would override component classes. Builds without a browser client copy `style/main.css` only, so they do not get these styles.
- **`ui-cli`.** From its source, version 0.3.17 accepts a project with one crate and writes to `src/components`. `ui init` first needs the `tailwind-input-file` setting that `apply.mjs` adds. It also adds Leptos with the `csr` feature, which conflicts with this template's server and `hydrate` builds. Copy component files by hand, or remove that feature afterwards.
- **Size.** `icons` keeps every icon behind one lookup, so using one icon may keep them all in the output. Compare builds before adopting it. An inline SVG avoids the question.

Rust/UI's main repository now targets Dioxus. The Leptos components are in [rust-ui/leptos-ui](https://github.com/rust-ui/leptos-ui).

The component files come from that repository at commit `9cb8e9f`, under the [MIT license](LICENSE). `button.rs`, `card.rs`, `input.rs` and `label.rs` are unchanged except for formatting.
