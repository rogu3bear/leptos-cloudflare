mod button;
mod input;

use self::{button::Button, input::Input};
use icons::X;
use leptos::{ev::SubmitEvent, html, prelude::*};
use leptos_meta::Title;
use leptos_router::components::A;

#[component]
pub fn RustUiPage() -> impl IntoView {
    let draft = RwSignal::new(String::new());
    let preview = RwSignal::new(String::new());
    let feedback = RwSignal::new("");
    let dialog = NodeRef::<html::Dialog>::new();

    let show_preview = move |event: SubmitEvent| {
        event.prevent_default();
        let text = draft.get_untracked();
        if text.trim().is_empty() {
            feedback.set("Enter an observation first.");
            return;
        }
        feedback.set("");
        preview.set(text.trim().to_owned());
        if let Some(element) = dialog.get_untracked() {
            if element.show_modal().is_err() {
                feedback.set("Could not open the preview. Your draft is still here.");
            }
        }
    };

    view! {
        <Title text="Field note preview — Rust/UI"/>
        <section class="page-shell page-shell--compact section-stack section-stack--related note-demo">
            <p class="eyebrow">"Field notes · Rust/UI"</p>
            <h1>"Preview a field note"</h1>
            <p class="page-lede">"Try a one-line observation. It stays in this tab until you leave the page."</p>
            <form class="note-editor" on:submit=show_preview>
                <label for="note-text">"Observation"</label>
                <Input
                    id="note-text"
                    placeholder="A heron landed by the bridge"
                    autocomplete="off"
                    required=true
                    bind_value=draft
                />
                <Button attr:r#type="submit" attr:aria-haspopup="dialog" attr:aria-controls="note-preview">
                    "Preview note"
                </Button>
                <p role="status">{move || feedback.get()}</p>
            </form>
            <A href="/patterns">"Back to patterns"</A>

            // Native modality handles Escape and focus restoration. Only hydrated
            // listeners use the DOM. The label and target IDs are stable across SSR.
            <dialog id="note-preview" aria-labelledby="preview-heading" node_ref=dialog>
                <form method="dialog">
                    <button type="submit" aria-label="Close preview"><span aria-hidden="true"><X/></span></button>
                </form>
                <h2 id="preview-heading">"Your field note"</h2>
                <p>{move || preview.get()}</p>
            </dialog>
        </section>
    }
}
