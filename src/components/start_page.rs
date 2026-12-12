use leptos::prelude::*;
use leptos_meta::{Meta, Title};

use super::ui::{ActionLink, ControlSize, ControlTone, EvidenceKind, EvidenceTag};

#[component]
pub fn StartPage() -> impl IntoView {
    view! {
        <Title text="Start — Leptos CF"/>
        <Meta name="description" content="The checked-in local start and verification path for leptos-cf."/>

        <div class="page-shell section-stack section-stack--section">
            <header class="page-intro">
                <div class="page-intro__copy section-stack section-stack--related">
                    <p class="eyebrow">"Field note 002 · adoption"</p>
                    <h1>"Run Leptos on your machine"</h1>
                    <p>"Render a page, save a task in D1, and check it after a reload. You can do all three without a Cloudflare account."</p>
                </div>
                <div class="page-intro__aside">
                    <EvidenceTag kind=EvidenceKind::Source/>
                    <p>"Start with Rust and rustup, Bun, and Node.js 22.19 or later. The scripts use the project’s pinned Wrangler."</p>
                </div>
            </header>

            <section class="step-ledger" aria-label="Local start sequence">
                <article class="command-step">
                    <span class="command-step__number">"01"</span>
                    <div><h2>"Clone the reference"</h2><p>"Run these commands in order. Keep the sample name until you have tried the app."</p><code>"git clone https://github.com/rogu3bear/leptos-cloudflare.git my-app && cd my-app"</code></div>
                </article>
                <article class="command-step">
                    <span class="command-step__number">"02"</span>
                    <div><h2>"Install the build tools"</h2><p>"Install cargo-audit once. Bootstrap installs and checks the remaining tools, including WebKit."</p><code>"cargo install cargo-audit --locked && ./scripts/bootstrap.sh"</code></div>
                </article>
                <article class="command-step">
                    <span class="command-step__number">"03"</span>
                    <div><h2>"Prepare local D1"</h2><p>"Apply the checked-in migrations to the local database for this project."</p><code>{concat!("CI=1 ./scripts/wrangler.sh d1 migrations apply ", env!("CARGO_PKG_NAME"), "-db --local")}</code></div>
                </article>
                <article class="command-step">
                    <span class="command-step__number">"04"</span>
                    <div><h2>"Build both modules"</h2><p>"The build compiles both WebAssembly modules and fingerprints the public assets."</p><code>"bash ./scripts/build-edge.sh"</code></div>
                </article>
                <article class="command-step">
                    <span class="command-step__number">"05"</span>
                    <div><h2>"Run locally"</h2><p>"Open http://127.0.0.1:57581/lab, add a task, then reload the page to check that it was saved."</p><code>"CI=1 ./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581"</code></div>
                </article>
                <article class="command-step command-step--gate">
                    <span class="command-step__number">"06"</span>
                    <div><h2>"Verify locally"</h2><p>"Stop the preview. Use this command for an initial release only. For upgrades, use the outgoing bundle ID from RELEASE.md."</p><code>"LEPTOS_RELEASE_BASELINE=first-release ./scripts/verify.sh"</code></div>
                </article>
            </section>

            <section class="caveat-plate" aria-labelledby="start-caveat-title">
                <EvidenceTag kind=EvidenceKind::Unproven/>
                <div>
                    <h2 id="start-caveat-title">"Before you deploy"</h2>
                    <p>"Use ./scripts/init.sh my-app to rename a fresh project. The D1 IDs stay as placeholders. Follow the adoption guide to bind your own resources, apply migrations and deploy."</p>
                </div>
            </section>

            <div class="action-cluster">
                <ActionLink href="/architecture">"Understand the architecture"</ActionLink>
                <ActionLink href="/lab" size=ControlSize::Compact tone=ControlTone::Quiet>"Open the local lab"</ActionLink>
            </div>
        </div>
    }
}
