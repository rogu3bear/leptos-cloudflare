use leptos::prelude::*;
use leptos_router::{
    components::{FlatRoutes, Route, Router},
    StaticSegment,
};

#[component]
pub fn App() -> impl IntoView {
    leptos_meta::provide_meta_context();
    view! {
        <Router>
            <main>
                <FlatRoutes fallback=NotFound>
                    <Route path=StaticSegment("") view=Home/>
                </FlatRoutes>
            </main>
        </Router>
    }
}

#[component]
fn Home() -> impl IntoView {
    view! {
        <h1>{env!("CARGO_PKG_NAME")}</h1>
        <crate::sample::TaskForm/>
    }
}

#[component]
fn NotFound() -> impl IntoView {
    view! {
        <h1>"Page not found"</h1>
        <a href="/">"Return home"</a>
    }
}
