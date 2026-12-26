//! Rust/UI components on the template: server-rendered, then hydrated.
use leptos::prelude::*;
use leptos_router::hooks::use_query_map;

use crate::ui::{
    button::{Button, ButtonVariant},
    card::{Card, CardContent, CardDescription, CardHeader, CardTitle},
    dialog::{Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger},
    input::Input,
    label::Label,
};

#[component]
pub fn Demo() -> impl IntoView {
    view! {
        <h1 class="mb-6">"Rust/UI components"</h1>
        <div class="grid gap-6">
            <Counter/>
            <About/>
            <SignUp/>
        </div>
    }
}

#[component]
fn Counter() -> impl IntoView {
    let count = RwSignal::new(0);
    view! {
        <Card>
            <CardHeader>
                <CardTitle>"Button"</CardTitle>
                <CardDescription>"The count changes after hydration."</CardDescription>
            </CardHeader>
            <CardContent class="flex gap-3">
                <Button on:click=move |_| *count.write() += 1>"Clicked " {count} " times"</Button>
                <Button variant=ButtonVariant::Outline on:click=move |_| count.set(0)>"Reset"</Button>
            </CardContent>
        </Card>
    }
}

#[component]
fn About() -> impl IntoView {
    view! {
        <Dialog>
            <DialogTrigger>"Open dialog"</DialogTrigger>
            <DialogContent label="About this dialog">
                <DialogHeader>
                    <DialogTitle>"About this dialog"</DialogTitle>
                    <DialogDescription>
                        "Rust opens it through the browser's dialog element."
                    </DialogDescription>
                </DialogHeader>
            </DialogContent>
        </Dialog>
    }
}

/// A plain form post, so it also works before hydration.
#[component]
fn SignUp() -> impl IntoView {
    let query = use_query_map();
    let message = move || match query.read().get("sent").as_deref() {
        Some("yes") => "Name accepted.",
        Some("no") => "Use a name of 1 to 40 characters.",
        _ => "",
    };
    view! {
        <form method="post" action="/api/check_name">
            <Label html_for="name">"Name"</Label>
            <Input id="name" name="name" required=true/>
            <Button>"Send"</Button>
            <p role="status">{message}</p>
        </form>
    }
}

#[server(name = CheckName, endpoint = "check_name")]
pub async fn check_name(name: String) -> Result<(), ServerFnError> {
    let valid = (1..=40).contains(&name.trim().chars().count());
    leptos_axum::redirect(if valid { "/ui?sent=yes" } else { "/ui?sent=no" });
    Ok(())
}

#[cfg(all(test, feature = "ssr"))]
mod tests {
    use leptos::prelude::*;
    use leptos_router::location::RequestUrl;

    #[test]
    fn server_html_has_the_components_and_nothing_the_csp_blocks() {
        let html = Owner::new().with(|| {
            provide_context(RequestUrl::new("/ui"));
            crate::app::App().to_html()
        });
        for text in [
            "bg-primary",
            "data-name=\"Card\"",
            "<dialog",
            "<svg",
            "name=\"name\"",
        ] {
            assert!(html.contains(text), "missing {text} in {html}");
        }
        assert!(!html.contains(" style="));
        assert!(!html.contains("<script"));
    }
}
