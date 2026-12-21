# Rust domain logic in Workers

**Problem** — A Leptos page and a background Worker must agree on a policy
decision. Implementing the rule twice lets a UI update, an event handler or a
deployment change their answers independently.

## Start with a Rust call

Follow the starter's contact request from [the typed server function](../../src/api.rs)
through [the server bridge](../../src/server/mod.rs) to [the handler](../../src/server/contact.rs).
[Rust validation](../../src/contact.rs) runs before the handler obtains a database
and performs its conditional insert. Database capacity and quota checks stay in
that atomic statement. Pulling them into a separate read would introduce a race.

For one Rust Worker, keep the pure decision in a module and call it directly.
The existing [fetch handler](../../src/lib.rs) already runs Rust on Workers.
There is no need to load a second WASM module to call the same code.

When a second process needs the decision, extract a Rust library owned by the
adopting application. Give it typed inputs, deterministic results and ordinary
Rust tests. Keep HTTP, environment bindings, Leptos state and storage outside it.

| Owner in the adopting application | Responsibility |
| --- | --- |
| Rust domain library | Interpret trusted policy and produce a decision. Keep the native API independent of JS. |
| Rust Worker or Leptos server function | Authenticate, validate input, load trusted scope and records, call the library directly and return a public result. |
| Optional WASM export in the library | Deserialize a versioned message, call the same function, serialize a typed result or a stable error. |
| TypeScript adapter | Translate event fields and validate the decoded result. Worker entry points own bindings, retries and writes. |
| Browser | Render authorized data. Treat capability hints as display information and reauthorize every operation server-side. |

For example, an application with two Worker entry points might use this layout.

```text
crates/health-policy/src/lib.rs   pure decision
crates/health-policy/src/wasm.rs  optional JSON exports
workers/shared/health.ts          adapter imported by both entry points
workers/api.ts                    HTTP and authentication
workers/consumer.ts               background processing
```

## One decision, two callers

Consider the [operations dashboard](../extension-app-shell/). A protected
record has an owning group. The adapter derives the operator's group from a
verified identity and the record's group from trusted storage. Neither group
comes from the browser. A missing record and one outside the scope look alike.

```rust
#[derive(Debug, PartialEq, Eq)]
pub enum Decision { Allow, Deny }

pub fn decide(scope: &str, owner: Option<&str>) -> Decision {
    match owner {
        Some(group) if !scope.trim().is_empty() && group == scope => Decision::Allow,
        _ => Decision::Deny,
    }
}
```

This narrow example assumes a single canonical group per operator. Keep scoped
queries in place. Only return a summary after a positive decision for that
specific record. Recheck mutable permissions at the point of a write.

## Crossing into a TypeScript Worker

For a TypeScript consumer, expose a small `wasm-bindgen` function accepting and
returning JSON strings. Keep generated JS and WASM out of source control. Ship
the WASM module with the Worker, separate from browser assets. One adapter
translates JS field names and validates results for every entry point.

Example messages for a new contract follow. A version identifies the message
format. A policy revision identifies the rules used to reach a decision.

```json
{
  "request": { "version": 1, "scope": "A", "owner": "A" },
  "allowed": { "version": 1, "status": "ok", "value": "allow" },
  "denied": { "version": 1, "status": "ok", "value": "deny" },
  "failure": { "version": 1, "status": "error", "error": "invalid_input" }
}
```

Treat the generated signature as a transport type. The [example adapter](./decision.ts)
calls a synchronous export and validates the result before the Worker acts.
For example, given an initialized module and trusted input from the server,
the Worker can call it like this.

```ts
const decision = readDecision(() =>
  policy.decide(JSON.stringify({ version: 1, scope, owner }))
);
```

Only `allow` permits the requested operation. Keep denial separate from a
broken adapter so a transient outage can be retried safely. Handle a trap or
missing module as unavailable. Never include the raw message in public errors.

Within a version, accept additional optional metadata and preserve existing
meanings and error kinds. For an incompatible change, deploy readers that
understand both versions first, move writers next and remove the old reader
only after retained messages and old callers are gone. Exercise rollback
against both message sets.

## Credential-free checks

From the template root, run the [adapter tests](./decision.test.ts) with Bun.
These tests supply a stand-in export and need no account or generated files.

```sh
bun test ./patterns/rust-worker-adapter/decision.test.ts
```

Store the same cases in the consuming app's test data. Run valid cases through
the native Rust function and the actual WASM export loaded through the adapter.
For invalid response cases, inject the bytes at the decoder boundary.

| Input or fault | Expected result | Observable check |
| --- | --- | --- |
| Scope A, owner A | Allow | Exactly the authorized summary is returned. |
| Scope A, owner B or missing | Deny | Both cases disclose the same amount of information. |
| Empty scope | Deny | No privileged fallback. |
| Malformed input to the export | Invalid input | No storage write or queue send. |
| Malformed JSON, unknown decision, mixed success and error, version 2, or a trap | Unavailable | No write or send, even on retry. |
| Version 1 with an additional observation timestamp | Same decision | Old readers continue to work. |

In a Bun-based extension, put the following steps in its local test launcher.
These are example consumer commands. The starter has no TypeScript build step.

```sh
cargo test -p health-policy
bun run build:policy-wasm
bun run typecheck
bun run test:workers
```

Build the WASM and its bindings from the same locked sources before typechecking.
Have the Worker tests compare actual results, including array order if applicable,
and count writes and sends using local fakes. Run the packaged Worker under a
local Wrangler preview as well. Bun may load bytes from disk while the Worker
receives a compiled module. Verify the packaged import and a real event through
the same adapter. No account, live queue or hosted workflow is required.

For a concrete implementation see MailDesk's [decision record](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/docs/architecture/adr/0001-rust-router-worker-authority.md),
[Rust exports](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/crates/maildesk-router/src/lib.rs#L482-L548),
[adapter](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/workers/shared/router.ts#L140-L237)
and [Worker tests](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/tests/workers/mail-router.test.ts).
Its application owns mail policy and its wire format. The health example above
is independent of that format.
