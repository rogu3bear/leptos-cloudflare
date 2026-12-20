#[cfg(any(
    all(feature = "csr", feature = "hydrate"),
    all(feature = "ssr", any(feature = "csr", feature = "hydrate")),
    all(feature = "csr-shell", feature = "no-js"),
    all(feature = "csr-shell", feature = "ssr-hydrate"),
    all(feature = "no-js", feature = "ssr-hydrate")
))]
compile_error!("Choose one client or server rendering target per build.");

mod app;
#[cfg(feature = "ssr")]
mod asset_hashes;
#[cfg(any(feature = "ssr", test))]
mod edge;
#[path = "../template/sample.rs"]
mod sample;
#[cfg(feature = "ssr")]
mod server;
#[cfg(any(feature = "ssr", test))]
mod telemetry;

#[cfg(feature = "ssr")]
#[worker::event(fetch)]
async fn fetch(
    req: worker::Request,
    env: worker::Env,
    ctx: worker::Context,
) -> worker::Result<worker::web_sys::Response> {
    edge::dispatch(req, env, ctx).await
}

#[cfg(feature = "hydrate")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn hydrate() {
    console_error_panic_hook::set_once();
    #[cfg(feature = "hydrate-islands")]
    leptos::mount::hydrate_islands();
    #[cfg(not(feature = "hydrate-islands"))]
    leptos::mount::hydrate_body(app::App);
}

#[cfg(feature = "csr")]
#[wasm_bindgen::prelude::wasm_bindgen]
pub fn mount() {
    console_error_panic_hook::set_once();
    leptos::mount::mount_to_body(app::App);
}
