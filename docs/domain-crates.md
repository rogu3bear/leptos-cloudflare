# Domain crates and Worker adapters

Use this pattern when business rules in Rust are also needed by a Worker written in TypeScript, such as an email or queue handler. It is optional. An application that is only a Leptos Worker can call its Rust modules directly.

The rule is that one Rust crate decides, and adapters only translate. This guide names no product policy.

## Choose a boundary

| Option | Use it when | Cost |
| --- | --- | --- |
| Call the crate directly from Leptos server code | The only caller is this Worker | None. Start here |
| Compile the crate to WebAssembly and call it from TypeScript | A separate TypeScript Worker needs the same decision | A generated module and a small adapter |
| Keep the rules on the server behind an API or service binding | Callers can wait for a request, or must not hold the policy | A network step and another service to keep available |
| Generate TypeScript types only | Only the data shapes are shared | The rules still have one owner, elsewhere |

Prefer the first two. Do not generate or hand-write a second TypeScript implementation of the rules, because the copies will drift. The same crate can serve the first two at once: Leptos server code links it as an ordinary Rust library, and the TypeScript Worker loads the WebAssembly build.

## Layout

```text
crates/<app>-domain/      rules and tests, with no Cloudflare types
workers/shared/domain.ts  the only file that imports the generated module
workers/<name>/           handlers: bindings, retries, logging
generated/domain-wasm/    build output, ignored by Git
scripts/                  the build and its check
```

The domain crate has no network, clock, storage or `worker` dependency. Callers pass in the time and any records it needs. Its manifest builds both forms:

```toml
[lib]
crate-type = ["cdylib", "rlib"]

[dependencies]
serde = { version = "1", features = ["derive"] }
serde_json = "1"

[target.'cfg(target_arch = "wasm32")'.dependencies]
wasm-bindgen = "0.2.130"
```

If the crate shares a workspace with the Leptos application, use one `wasm-bindgen` version. The command-line tool must match the version in `Cargo.lock`.

## The serialized contract

Keep the real functions typed. Add a thin export for each one that takes a JSON string and returns a JSON string. Text at the boundary keeps the generated types out of the contract and works the same in Rust tests, Bun and Workers.

```rust
use serde::{Deserialize, Serialize};
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub schema_version: u32,
    pub actor: String,
    pub allowed: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Decision {
    pub schema_version: u32,
    pub actor: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorKind {
    InvalidRequest,
    UnsupportedVersion,
    NotAllowed,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
enum Envelope {
    Ok { value: Decision },
    Error { error: ErrorBody },
}

#[derive(Serialize)]
struct ErrorBody {
    kind: ErrorKind,
    message: &'static str,
}

pub fn authorize(request: Request) -> Result<Decision, ErrorKind> {
    if request.schema_version != 1 {
        return Err(ErrorKind::UnsupportedVersion);
    }
    if !request.allowed.contains(&request.actor) {
        return Err(ErrorKind::NotAllowed);
    }
    Ok(Decision { schema_version: 1, actor: request.actor })
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn authorize_json(input: &str) -> String {
    let result = serde_json::from_str(input)
        .map_err(|_| ErrorKind::InvalidRequest)
        .and_then(authorize);
    let envelope = match result {
        Ok(value) => Envelope::Ok { value },
        Err(kind) => Envelope::Error {
            error: ErrorBody { kind, message: "The request was refused." },
        },
    };
    serde_json::to_string(&envelope).expect("the envelope always serializes")
}
```

The output is always one of two shapes:

```json
{"status":"ok","value":{"schema_version":1,"actor":"support"}}
{"status":"error","error":{"kind":"not_allowed","message":"The request was refused."}}
```

Callers branch on `kind`, which is stable. `message` is for people and may change.

### Versions

- Put `schema_version` on stored or queued data and on each decision. Data can outlive the code that wrote it.
- Adding an optional field keeps the version. Removing, renaming or changing the meaning of a field raises it.
- An unknown version is an error on both sides, never a guess.
- Before raising a version, deploy readers that accept both. Remove the old one after stored and queued data has aged out.

Pin the format with golden tests in the crate: exact JSON for one success and for every error kind. A change to the wire format then shows up in review.

## The TypeScript adapter

Keep adapters outside `src/`, in `workers/`. One shared file imports the generated module, checks the envelope and converts names. Handlers import that file and nothing generated.

```ts
import { authorize_json, initSync } from "../../generated/domain-wasm/domain.js";
import module from "../../generated/domain-wasm/domain_bg.wasm";

initSync({ module });

export interface Decision {
  actor: string;
}

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: { kind: string; message: string } };

const failure: Result<never> = {
  ok: false,
  error: { kind: "adapter_failure", message: "The decision could not be read." },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function decodeDecision(text: string): Result<Decision> {
  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    return failure;
  }
  if (!isRecord(envelope)) return failure;
  if (envelope.status === "error" && isRecord(envelope.error)) {
    const { kind, message } = envelope.error;
    return typeof kind === "string" && typeof message === "string"
      ? { ok: false, error: { kind, message } }
      : failure;
  }
  const value = envelope.value;
  if (envelope.status !== "ok" || !isRecord(value)) return failure;
  if (value.schema_version !== 1 || typeof value.actor !== "string") return failure;
  return { ok: true, value: { actor: value.actor } };
}

export function authorize(actor: string, allowed: string[]): Result<Decision> {
  try {
    return decodeDecision(authorize_json(JSON.stringify({ schema_version: 1, actor, allowed })));
  } catch {
    return failure;
  }
}
```

An adapter may rename fields, read bindings, retry and log. It must not contain a default, exception or fallback that changes the decision. Anything it cannot read is a refusal.

### Decisions for a UI or an API

When the UI offers a choice, such as which identity a reply comes from, the crate returns both the default and the permitted values. The UI shows them, and the API passes the selected value back through the crate before acting. Neither of them rebuilds the list. The result of the second call, not the submitted form, supplies the value that is used.

## Build and type checks without credentials

Bun runs the TypeScript tools. Cargo and wasm-bindgen build the crate. A full check needs no Cloudflare account:

1. `bun install --frozen-lockfile`
2. `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace`
3. Build the WebAssembly module from the locked crate, for example with `wasm-pack build --release --target web`. Do not use the default `bundler` target: its loader expects instantiated exports, but Workers import a `.wasm` file as a `WebAssembly.Module`, so the Worker fails to start. The `web` target's `initSync` accepts that module.
4. `tsc --noEmit` in strict mode for the Workers. Types come from `@cloudflare/workers-types` and from the module generated in step 3, so step 3 must run first. Declare `*.wasm` files as shown below.
5. `bun test --preload ./workers/wasm-preload.ts` for the adapters, against the real generated module.
6. Bundle each Worker locally, or run `wrangler deploy --dry-run`. Tracked configuration uses placeholder IDs.

Use fakes for bindings in tests. Do not read a live account to type-check.

Bun imports a `.wasm` file as a path. This preload gives tests the same module that Workers get:

```ts
import { plugin } from "bun";

// Workers import a .wasm file as a WebAssembly.Module. Make Bun do the same.
plugin({
  name: "wasm-module",
  setup(build) {
    build.onLoad({ filter: /\.wasm$/ }, async ({ path }) => ({
      loader: "object",
      exports: { default: new WebAssembly.Module(await Bun.file(path).arrayBuffer()) },
    }));
  },
});
```

TypeScript needs one declaration, for example in `workers/wasm.d.ts`:

```ts
declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}
```

## What the checks must prove

| Claim | Check |
| --- | --- |
| The rules are right | Rust tests on the typed functions |
| The wire format is unchanged | Golden JSON tests in the crate |
| The adapter reads the current format | Bun tests through the generated module |
| Bad output is refused | Bun tests of the decoder with malformed text, an unknown version and a missing field |
| The committed or deployed bundle matches the source | Rebuild and compare, or record hashes of inputs, outputs and tools |
| Rules have not returned to TypeScript | A check that only the shared adapter imports the generated module, and that known rule names do not appear in handlers |

## Moving existing rules out of TypeScript

1. Record current behavior as fixtures: input, decision and error for each case, including refusals. Use invented data.
2. Implement the rules in Rust until the same fixtures pass.
3. Run the fixtures against both implementations. Decide each difference on purpose and write down which side was wrong.
4. Switch the shared adapter to the generated module, one decision at a time. Keep its exported TypeScript types unchanged so that handlers do not move.
5. Delete the TypeScript rules in the same change that switches the last caller. Do not keep them as a fallback.
6. Add the import check above, and record in the repository that the crate owns the rules.
