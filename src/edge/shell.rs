use crate::asset_hashes;
use leptos::prelude::*;

pub fn shell(options: LeptosOptions) -> impl IntoView {
    // Match HydrationScripts(islands=true) before constructing the App.
    // Only #[island] scopes should consume hydration IDs.
    #[cfg(feature = "ssr-islands")]
    if let Some(context) = Owner::current_shared_context() {
        context.set_is_hydrating(false);
    }

    let css = asset_href(&options, "css", asset_hashes::CSS_HASH);
    view! {
        <!DOCTYPE html>
        <html lang="en">
            <head>
                <meta charset="utf-8"/>
                <meta name="viewport" content="width=device-width, initial-scale=1"/>
                <title>{env!("CARGO_PKG_NAME")}</title>
                <link rel="icon" href="/favicon.svg" type="image/svg+xml"/>
                <link rel="stylesheet" href=css/>
                {client(&options)}
                <leptos_meta::MetaTags/>
            </head>
            <body>{content()}</body>
        </html>
    }
}

#[cfg(feature = "csr-shell")]
fn content() -> impl IntoView {
    view! { <noscript>"JavaScript is required to open this application."</noscript> }
}

#[cfg(not(feature = "csr-shell"))]
fn content() -> impl IntoView {
    crate::app::App()
}

#[cfg(not(any(feature = "ssr-hydrate", feature = "csr-shell")))]
fn client(_: &LeptosOptions) {}

#[cfg(any(feature = "ssr-hydrate", feature = "csr-shell"))]
fn client(options: &LeptosOptions) -> impl IntoView {
    let js = asset_href(options, "js", asset_hashes::JS_HASH);
    let wasm = asset_href(options, "wasm", asset_hashes::WASM_HASH);
    let nonce = leptos::nonce::use_nonce();
    #[cfg(feature = "ssr-islands")]
    let boot = concat!(
        include_str!("islands.mjs"),
        "\napp.hydrate(); await hydrateIslands(document.body, app); performance.mark('leptos:islands');"
    );
    #[cfg(feature = "csr-shell")]
    let boot = "app.mount(); performance.mark('leptos:mounted');";
    #[cfg(all(feature = "ssr-hydrate", not(feature = "ssr-islands")))]
    let boot = "app.hydrate(); performance.mark('leptos:hydrated');";
    let script = format!(
        "import * as app from {js:?}; await app.default({{ module_or_path: {wasm:?} }});\n{boot}"
    );
    view! {
        <link rel="modulepreload" href=js crossorigin="anonymous"/>
        <link rel="preload" href=wasm r#as="fetch" r#type="application/wasm" crossorigin="anonymous"/>
        <script type="module" nonce=nonce>{script}</script>
    }
}

fn asset_href(options: &LeptosOptions, extension: &str, hash: &str) -> String {
    let name = options.output_name.as_ref();
    let name = if name.is_empty() {
        env!("CARGO_PKG_NAME")
    } else {
        name
    };
    let directory = options.site_pkg_dir.as_ref();
    if hash.is_empty() {
        format!("/{directory}/{name}.{extension}")
    } else {
        format!("/{directory}/{name}.{hash}.{extension}")
    }
}
