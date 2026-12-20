#[cfg(feature = "ssr")]
mod body;
#[cfg(feature = "ssr")]
mod entry;
#[cfg(feature = "ssr")]
mod headers;
mod policy;
#[cfg(feature = "ssr")]
mod route;
#[cfg(feature = "ssr")]
mod session;
#[cfg(feature = "ssr")]
mod shell;

#[cfg(feature = "ssr")]
pub(crate) use self::entry::dispatch;

#[cfg(feature = "ssr")]
use self::{
    headers::{apply_response_headers, content_security_policy},
    policy::{reject_api_request, server_fn_body_too_large},
    session::request_identity,
};

/// Leptos SSR and server functions, behind the request-security boundary.
/// Only `entry::dispatch` calls this, for requests routed to the application.
#[cfg(feature = "ssr")]
async fn handle(
    req: worker::HttpRequest,
    env: worker::Env,
) -> worker::Result<axum::http::Response<axum::body::Body>> {
    use axum::body::Body;
    use axum::http::{Response, StatusCode};
    use axum::Router;
    use leptos::prelude::*;
    use leptos_axum::{generate_route_list, LeptosRoutes};
    use tower_service::Service;

    let conf =
        get_configuration(None).map_err(|error| worker::Error::RustError(error.to_string()))?;
    let leptos_options = conf.leptos_options;
    let request_identity = request_identity(&req)?;
    let request_nonce = leptos::nonce::Nonce::new();
    let content_security_policy = content_security_policy(&request_nonce)?;

    if let Some(rejection) = reject_api_request(&req) {
        let mut response = Response::builder()
            .status(rejection.status)
            .body(Body::from(rejection.message))
            .map_err(|error| worker::Error::RustError(error.to_string()))?;
        apply_response_headers(&mut response, &content_security_policy, &request_identity)?;
        return Ok(response);
    }

    if server_fn_body_too_large(&req) {
        let mut response = Response::builder()
            .status(StatusCode::PAYLOAD_TOO_LARGE)
            .body(Body::from("Request payload exceeds the size limit."))
            .map_err(|error| worker::Error::RustError(error.to_string()))?;
        apply_response_headers(&mut response, &content_security_policy, &request_identity)?;
        return Ok(response);
    }

    let mut req = match body::bounded_api_request(req).await {
        Ok(req) => req,
        Err(mut response) => {
            apply_response_headers(&mut response, &content_security_policy, &request_identity)?;
            return Ok(response);
        }
    };

    // A plain HTML server-function POST must use an explicit local redirect.
    // Do not let the integration synthesize Location from a request header.
    if req.uri().path().starts_with("/api/") {
        req.headers_mut().remove(axum::http::header::REFERER);
    }
    let routes = generate_route_list(crate::app::App);
    let state = crate::server::AppState::new(
        leptos_options.clone(),
        env,
        request_identity.session_id.clone(),
        request_identity.client_ip.clone(),
    );

    // Register server functions in every mode. Only hydrated documents need
    // Leptos' stream, which also emits scripts for pending resources.
    #[cfg(any(feature = "no-js", feature = "csr-shell"))]
    let documents = Vec::new();
    #[cfg(not(any(feature = "no-js", feature = "csr-shell")))]
    let documents = routes;

    let router = Router::new().leptos_routes_with_context(
        &state,
        documents,
        {
            let nonce = request_nonce.clone();
            move || provide_context(nonce.clone())
        },
        move || shell::shell(leptos_options.clone()),
    );

    #[cfg(any(feature = "no-js", feature = "csr-shell"))]
    let router = router.leptos_routes_with_handler(routes, {
        let state = state.clone();
        move |uri: axum::http::Uri| {
            let nonce = request_nonce.clone();
            let state = state.clone();
            async move {
                let owner = Owner::new();
                let html = owner.with(|| {
                    let path = uri.path_and_query().map_or("/", |path| path.as_str());
                    provide_context(leptos_router::location::RequestUrl::new(path));
                    provide_context(nonce);
                    provide_context(state.clone());
                    shell::shell(state.leptos_options).to_html()
                });
                axum::response::Html(html)
            }
        }
    });

    let mut router = router.fallback(not_found).with_state(state);
    let mut response = router.call(req).await?;
    apply_response_headers(&mut response, &content_security_policy, &request_identity)?;

    Ok(response)
}

#[cfg(feature = "ssr")]
async fn not_found() -> impl axum::response::IntoResponse {
    (
        axum::http::StatusCode::NOT_FOUND,
        axum::response::Html(
            r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found</title></head><body><main><h1>Page not found</h1><a href="/">Return home</a></main></body></html>"#,
        ),
    )
}
