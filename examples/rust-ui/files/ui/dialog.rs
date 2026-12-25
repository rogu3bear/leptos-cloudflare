//! Adapted from the Rust/UI dialog. The original emits an inline script and a
//! style attribute, which this template's content security policy blocks. This
//! version calls the browser's `<dialog>` element from Rust instead.
use icons::X;
use leptos::{context::Provider, html, prelude::*};
use leptos_ui::clx;
use tw_merge::tw_merge;

use super::button::{Button, ButtonSize, ButtonVariant};

mod components {
    use super::*;
    clx! {DialogHeader, div, "flex flex-col gap-2 text-center sm:text-left"}
    clx! {DialogTitle, h2, "text-lg leading-none font-semibold"}
    clx! {DialogDescription, p, "text-muted-foreground text-sm"}
}

pub use components::*;

#[derive(Clone, Copy)]
struct DialogContext(NodeRef<html::Dialog>);

#[component]
pub fn Dialog(children: Children) -> impl IntoView {
    view! { <Provider value=DialogContext(NodeRef::new())>{children()}</Provider> }
}

#[component]
pub fn DialogTrigger(children: Children) -> impl IntoView {
    let DialogContext(dialog) = expect_context();
    let open = move |_| {
        if let Some(dialog) = dialog.get_untracked() {
            // This fails only if the dialog is already open.
            let _ = dialog.show_modal();
        }
    };
    view! {
        <Button variant=ButtonVariant::Outline on:click=open>
            {children()}
        </Button>
    }
}

/// `label` names the dialog for assistive technology.
#[component]
pub fn DialogContent(
    children: Children,
    #[prop(into)] label: String,
    #[prop(optional, into)] class: String,
) -> impl IntoView {
    let DialogContext(dialog) = expect_context();
    let close = move |_| {
        if let Some(dialog) = dialog.get_untracked() {
            dialog.close();
        }
    };
    let class = tw_merge!(
        "relative m-auto w-full max-w-md rounded-2xl border bg-background p-6 text-foreground shadow-lg backdrop:bg-black/50",
        class
    );
    view! {
        <dialog node_ref=dialog class=class aria-label=label>
            {children()}
            <Button
                class="absolute top-4 right-4"
                variant=ButtonVariant::Ghost
                size=ButtonSize::IconSm
                on:click=close
                attr:aria-label="Close dialog"
            >
                <X />
            </Button>
        </dialog>
    }
}
