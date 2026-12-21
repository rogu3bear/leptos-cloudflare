# Patterns

This directory is the **second layer** of the leptos-cf project.

## Philosophy

The core template (`/`) is intentionally minimal. It demonstrates the essential contracts for a production-grade Leptos application on Cloudflare Workers:
- Build & deployment pipeline
- Local-first verification
- Edge SSR + hydration behavior
- Basic server functions and reactivity

Real applications need more. This `patterns/` layer exists to capture battle-tested, well-documented solutions to common problems **without polluting the core starter**.

## What is a Pattern?

A good pattern here has these qualities:

- **Self-contained** — Can be understood and adapted in isolation.
- **Production-leaning** — Shows real considerations (error handling, loading states, edge constraints, security, performance).
- **Educational** — Heavy on "why" and "how this interacts with the Cloudflare + Leptos model".
- **Composable** — Designed to be combined with other patterns.
- **Minimal surface** — Avoids unnecessary dependencies or complexity.
- **Verified** — Follows the same verification standards as the core (or clearly documents exceptions).

## Directory Structure

The [current pattern index](#current-patterns) is the directory inventory.

Each pattern directory should contain:
- `README.md` — The primary documentation (problem, solution, trade-offs, integration notes, Cloudflare-specific gotchas).
- Minimal example code or clear references to where the pattern lives in the core (when appropriate).
- Any supporting files needed to make the example runnable in context.

## Contribution Guidelines

When adding a new pattern:

1. **Start with the problem**, not the solution.
2. Explain the Leptos + Cloudflare specific constraints and opportunities.
3. Show the minimal viable implementation + the "production hardened" version.
4. Document integration points with other patterns.
5. Update this README if you establish a new convention.

We prefer **high-quality, deeply documented patterns** over quantity.

## Relationship to the Core Template

- Patterns may reference or extend ideas from the core.
- The core should remain usable without adopting any patterns.
- Over time, exceptionally stable and valuable patterns may influence the core, but this should be rare and deliberate.

## Verification Contract

`bun ./scripts/verify-patterns.mjs` runs inside `./scripts/verify.sh`. It fails when:

- A pattern directory is missing its `README.md`.
- `patterns/README.md` does not link to every pattern directory.
- A pattern README does not reference at least one core template contract or file.
- A local markdown link or inline core path reference points at a file that no longer exists.

These checks validate indexing and references, not compiled examples or rendered behavior. The resource explorer also runs against the local Worker in `scripts/test-worker-boundaries.mjs`.

This keeps the second layer honest: pattern examples and docs can build on the core, but they cannot silently drift away from the checked-in routing, runtime, build, and documentation contracts.

## Current Patterns

- [Resource Explorer](./resource-explorer/) — Runnable search, linked context, and draft/review/save workflow using the existing lab records.

- [Dynamic Entity Detail](./dynamic-entity-detail/) — Typed server functions, ParamSegment routing, fine-grained reactivity, optimistic updates, and independent loading sections.
- [Realtime Durable Object](./realtime-durable-object/) — Upgrade handoff from `/realtime/socket` into Durable Objects for shared realtime rooms, presence, fanout, and hibernating WebSockets.
- [Shared Layout Composition](./shared-layout/) — Practical persistent UI layout that works cleanly with SSR/hydration.
- [Extension application shell](./extension-app-shell/) — Add a protected operations page, with authorization on both the initial render and direct server calls.
- [Rust domain logic in Workers](./rust-worker-adapter/) — Call Rust directly or share a decision with a TypeScript Worker through a checked WASM interface.
- [Rust/UI on Workers](./rust-ui/) — Try a form and native dialog in a separate copy, then measure Worker and browser size changes. Experimental.

More patterns (auth, R2 uploads, background work, etc.) are planned.

## Long-Term Vision

This layer is the primary place where the template will grow its real-world value while protecting the minimal, trustworthy nature of the core starter. See `docs/strategy.md` for broader context.
