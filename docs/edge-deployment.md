# Edge Deployment

For a newly named application, follow [Adopting the starter](adopting.md).
Provider credentials and the governed/standalone distinction are in
[Credential profiles](credentials.md). Runtime invariants remain required
after replacing field-guide pages or labels.

Workers is the default. Use the [Pages option](#pages-option) for an existing
Pages project. The only data binding this starter needs is `DB`. The optional
services below need their own approval, configuration and tests.

## The Edge Model

![Edge architecture](diagrams/edge-architecture.svg)

[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)
can return a file before the Worker runs. The Rust handler receives the remaining
requests, handles WebSocket upgrades and asset fallbacks, and sends application
requests to Leptos for SSR or a typed server function.

Workers can reuse an isolate for concurrent requests. Keep immutable routing
data there, as `src/edge/entry.rs` does. Keep the session cookie, CSP nonce
and database access in request scope. Store durable records in D1.

### Cloudflare CLI and Wrangler

Cloudflare released [`cf` 1.0](https://developers.cloudflare.com/changelog/post/2026-12-08-general-availability/)
in December 2026. Use it for documentation discovery, for example
`cf docs search "Workers compatibility dates"`. It is optional for local setup.
This project uses the repository's Wrangler launcher for its custom Rust build,
local migrations, previews and Pages packaging. [`cf` project commands](https://developers.cloudflare.com/cf/wrangler/)
read `cloudflare.config.ts`. They do not consume the two Wrangler TOML files.

For an application choosing to migrate, start with [the migration guide](https://developers.cloudflare.com/cf/wrangler/migrate/)
and `cf migrate --dry-run` in a clean application checkout. Account for the custom
build command, WASM imports, asset directory, D1 and sampling settings. Update
configuration readers and test both targets before switching tools. Never run
a project generator to fix missing credentials.

### Compatibility dates

Both tracked configurations use `2026-12-08`, supported by the pinned local
runtime. This includes the November changes to the
[module registry](https://developers.cloudflare.com/changelog/post/2026-11-02-module-registry-default/)
and [request disconnection signals](https://developers.cloudflare.com/changelog/post/2026-11-02-request-signal-default/),
plus [Temporal](https://developers.cloudflare.com/changelog/post/2026-12-01-temporal-api/).
The template does not automatically retry a write when the client disconnects.

On upgrade, review [changed defaults](https://developers.cloudflare.com/workers/configuration/compatibility-flags/),
update both TOML files and the expected date in `scripts/cloudflare-config.mjs`,
then run the full gate. Local previews take their date from the relevant
template. The Pages upload metadata must carry the same date.

## Workers: The Compute Layer

### How the Worker Entrypoint Works

The Worker entrypoint is in `src/lib.rs`. It's a standard Rust function marked with `#[worker::event(fetch)]` from [workers-rs](https://github.com/cloudflare/workers-rs):

```rust
#[worker::event(fetch)]
async fn fetch(
    req: worker::Request,
    env: worker::Env,
    ctx: worker::Context,
) -> worker::Result<worker::web_sys::Response> {
    edge::dispatch(req, env, ctx).await
}
```

It is the first code to run for a request. The generated `build/_worker.js` handles nothing: it publishes build-generated routing data and re-exports this module. `edge::dispatch` (`src/edge/entry.rs`) answers the WebSocket lane and asset fallbacks, then hands application requests to the handler in `src/edge/mod.rs`, which builds the router:

```rust
let state = crate::server::AppState::new(leptos_options.clone(), env, session_id, client_ip);
let mut router = Router::new()
    .leptos_routes_with_context(/* ... */)
    .with_state(state);

let mut response = router.call(req).await?;
```

This function is called once per HTTP request. The `env` parameter carries all bindings (D1, R2, KV, etc.) configured in `wrangler.toml`. `AppState` wraps `env` in an `Arc` and makes it available to Leptos server functions via the context system.

Each invocation builds its own Axum router. Inspect the actual handler in
[the edge module](../src/edge/mod.rs) when adding request state.

### Request Limits

For an HTTP Worker, compare the release artifact and representative traffic
against the [current limits](https://developers.cloudflare.com/workers/platform/limits/).

| Resource | Free | Paid |
|---|---|---|
| CPU time per HTTP request | 10 ms | 30 s by default, configurable up to 5 min |
| Memory shared by one isolate | 128 MB | 128 MB |
| Subrequests per request | 50 | 10,000 |
| Uncompressed Worker bundle | 64 MiB | 64 MiB |

Use `Total Upload` from the local deploy dry run for the
[uncompressed size check](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/).
Static assets have separate limits. CPU time excludes waiting for I/O. Measure
SSR CPU usage before choosing a plan. The app applies its own 4 KiB limit to
server-function requests, independent of the zone upload limit.

### Worker Size and the Release Profile

The compiled WASM binary must fit within the Worker's script size limit. The release profile in `Cargo.toml` is configured specifically for size:

```toml
[profile.release]
opt-level = "s"    # optimize for binary size, not speed
lto = true         # cross-crate inlining; eliminates dead code across crate boundaries
strip = "debuginfo" # retain target features for wasm-bindgen
codegen-units = 1  # single codegen unit enables more aggressive LTO

[package.metadata.wasm-pack.profile.release]
wasm-opt = ["-O", "--strip-debug"]
```

The compiler retains the target feature declarations that wasm-bindgen needs.
After binding, worker-build runs wasm-opt without retaining the large Rust
function name section. Keep that order when changing tools. Use a separate
profiling build when you need readable symbols.

Rust can also embed source paths in panic messages. On the default build,
`scripts/build-edge.sh` adds a [path remapping flag](https://doc.rust-lang.org/rustc/remap-source-paths.html)
for an absolute home directory without whitespace. Check custom Cargo and
Rustup locations, homes with spaces, and any [higher-priority Rust flags](https://doc.rust-lang.org/cargo/reference/config.html#buildrustflags)
separately. Inspect client assets before publishing. Retained bundles are
immutable and keep the paths from their original build.

If you add dependencies and start hitting the size limit, `cargo bloat` (installed separately) can identify which crates are contributing the most weight.

### Environment Variables and Secrets

Non-secret configuration goes in `wrangler.toml`:

```toml
[vars]
APP_ENV = "production"
SITE_URL = "https://example.com"
```

Secrets (API keys, tokens, passwords) are stored in Cloudflare's secret store and never appear in your code or config:

```sh
./scripts/wrangler.sh secret put STRIPE_SECRET_KEY --config wrangler.production.toml
# prompts for the value; stores it encrypted
```

For local development, create `.dev.vars` in the project root (it is gitignored):

```
STRIPE_SECRET_KEY=<local-stripe-secret>
APP_ENV=development
```

`wrangler dev` loads `.dev.vars` automatically. In production, secrets and vars are accessible through the `Env` object:

```rust
let stripe_key = env.secret("STRIPE_SECRET_KEY")?.to_string();
let app_env = env.var("APP_ENV")?.to_string();
```

`AppState` holds the `Env`, so server functions can access it via `use_context::<AppState>()`.

---

## D1: The Database

D1 is Cloudflare's serverless SQLite database. It runs SQLite — the same engine, the same SQL dialect, the same `.prepare()` / `.bind()` / `.all()` pattern you'd use locally.

### Architecture

The default `DB` binding sends reads and writes to the primary. The anonymous
browser cookie scopes rows in SQL. It does not select a database replica.
HTTPS requests use a `__Host-leptos_cf_session` cookie with `Secure`, `HttpOnly`,
`Path=/`, and no `Domain` so a sibling subdomain cannot set this row owner in
supporting browsers. Local HTTP development keeps `leptos_cf_session`. An HTTPS
upgrade from an older release starts a new anonymous session; existing D1 rows
remain, but the new cookie cannot retrieve them. If those rows must remain
accessible, plan an operator-controlled continuity migration before release.
[Read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/)
requires both database configuration and queries through the D1 Sessions API.
Carry bookmarks across requests if the application needs sequential consistency.

### Creating a Database and Applying Migrations

Use the [Quick Start](../README.md#quick-start-new-project) for local development.
For an authorized standalone release, select the account first and look up
the exact application database name with `./scripts/wrangler.sh d1 list --json`.
Check the name and UUID together. A lookup by name through `d1 info` can
resolve the placeholder binding in the tracked file.

If the database is absent and creation is approved, use the following example
with the adopted name. Keep the tracked configuration unchanged.

```sh
./scripts/wrangler.sh d1 create leptos-cf-db --update-config=false
./scripts/wrangler.sh d1 list --json
```

Require exactly one match in the fresh readback before setting `D1_ID`.
Use the matching database name and verified Worker target to derive the
ignored configuration. Follow [deployment](#deployment) for recovery,
migration and release order.

```sh
bun scripts/write-production-config.mjs --worker "$WORKER_NAME" --database leptos-cf-db --database-id "$D1_ID"
```

In a cfctl-governed account, production D1 reads and writes use `cfctl`. Read by exact name first and prepare/approve `d1-create-database` only when absent. Keep tracked `wrangler.toml` portable; derive the ignored production config from the verified identity. Apply migrations only through the repository-owned operation that binds source blobs, target identity, a fresh recovery bookmark, Wrangler's ledger, and closed post-schema proof. A blocked capability is a stop condition, not a reason to fall back to direct Wrangler.

The `migrations_dir` in `wrangler.toml` points to the `migrations/` directory. Wrangler tracks which migrations have been applied and runs only new ones.

The [append-only migrations](../migrations/) define todo and contact ownership,
admission indexes and the database-local key table. Verify all migrations,
including `0004_anonymous_admission.sql`, before enabling writes. Preserve the
key and existing records during upgrades and rollback.

### Durable Objects for Shared Realtime

The core template does not bind a Durable Object. `/realtime/socket` stays a minimal WebSocket capability lane until the application needs shared state.

When adopting the shared realtime pattern, define the Durable Object with `#[durable_object]` in `src/edge/realtime.rs` (the generated entry re-exports it without a build-script change) and add a binding/migration like:

```toml
[[durable_objects.bindings]]
name = "REALTIME_ROOM"
class_name = "RealtimeRoom"

[[migrations]]
tag = "v1_realtime_room"
new_sqlite_classes = ["RealtimeRoom"]
```

See `patterns/realtime-durable-object/` for the complete handoff example. Keep one Durable Object per room, document, tenant, or other coordination key; do not route all WebSocket clients to a single global object.

### Query Pattern

Keep the row owner in the same query as the record ID. A server function gets
the session from the request context. Never accept it from a form field.
For example, a detail lookup inside a server operation can use this shape.

```rust
let (db, session) = request_database()?;
let owner = D1Type::Text(&session);
let row_id = D1Type::Integer(i32::try_from(id).map_err(|_| AppError::Internal)?);
let row = db
    .prepare("SELECT id, title, completed, created_at FROM todos WHERE session_id = ?1 AND id = ?2")
    .bind_refs([&owner, &row_id])
    .map_err(|_| AppError::Internal)?
    .first::<TodoRow>(None)
    .await
    .map_err(|_| AppError::Internal)?;
```

See [the operations](../src/server/todos.rs) for binding values, filtering
before the result limit, and checking ownership on updates. Creates obtain
`write_context().await?` and use a conditional insert so concurrent requests
cannot exceed a quota by racing a separate count.

### Limitations

- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) distinguish
  database size (500 MB Free, 10 GB Paid) from account storage and query budgets.
  Each database processes queries serially. Measure rows scanned and latency.
- D1 supports [SQLite FTS5](https://developers.cloudflare.com/d1/sql-api/sql-statements/).
  The sample uses substring matching. Adding a search index needs a migration,
  a population strategy and tests for session isolation.
- [D1 Insights index suggestions](https://developers.cloudflare.com/changelog/post/2026-11-25-d1-index-recommendations/)
  are optional. Review account-wide data processing settings first. Confirm an
  index with `EXPLAIN QUERY PLAN` and measure write costs before adopting it.

### When D1 is Right vs. When You Need Something Else

| Scenario | D1 | Alternative |
|---|---|---|
| Relational data, CRUD operations | Yes | — |
| Complex joins, aggregations | Yes | — |
| Sustained write contention | Measure per database | Partition data or queue work |
| Full-text search | SQLite FTS5 | Evaluate a dedicated index for larger corpora |
| Time-series / append-only logs at scale | No | Workers Analytics Engine |
| Geospatial queries | Limited | External PostGIS |

---

## R2: Object Storage

R2 stores files, images, backups, and any binary blob. It is S3-compatible, has no egress fees, and integrates directly with Workers via a binding.

### Adding R2 to wrangler.toml

```toml
[[r2_buckets]]
binding = "STORAGE"
bucket_name = "my-app-uploads"
```

Create the bucket first:

```sh
./scripts/wrangler.sh r2 bucket create my-app-uploads --update-config=false
```

### Accessing R2 from a Server Function

The `Env` object provides the R2 binding:

```rust
use worker::Bucket;

// In a server function or route handler:
let state = use_context::<AppState>().ok_or("missing state")?;
let bucket: Bucket = state.env.bucket("STORAGE").map_err(|e| e.to_string())?;

// Upload
bucket
    .put("uploads/image.png", image_bytes)
    .execute()
    .await
    .map_err(|e| e.to_string())?;

// Download
let object = bucket
    .get("uploads/image.png")
    .execute()
    .await
    .map_err(|e| e.to_string())?;

if let Some(obj) = object {
    let body = obj.body().ok_or("missing object body")?;
    let bytes = body.bytes().await.map_err(|e| e.to_string())?;
    // serve bytes as response
}
```

The pinned `worker` crate exposes `Env::bucket` directly. Only the binding and
the consuming application code need to change.

### When to Use R2

- User-uploaded files (images, documents, exports)
- Static assets too large for Workers Sites (video, large datasets)
- Backups of D1 exports
- Anything you'd put in an S3 bucket

R2 is not a database. It has no indexing, no querying, and no transactions. Use D1 to store metadata about R2 objects (file name, size, owner, upload time), and R2 for the blobs themselves.

---

## KV: Key-Value Storage

Workers KV is a globally distributed key-value store optimized for reads. [Cached reads can be stale](https://developers.cloudflare.com/kv/concepts/how-kv-works/), including after a write in another region.

### When to Use KV

KV is suited for:

- **Feature flags**: read frequently, update rarely
- **Cached query results**: store serialized D1 query results, expire after TTL
- **Public catalog data** that can tolerate stale reads
- **Configuration**: per-tenant settings, rate limit configs

KV is not suited for:

- **Rapid updates or access revocation** where a stale read would be unsafe
- **Relational data**: no joins, no queries, key lookup only
- **Large values**: max value size is 25 MB, but performance degrades above ~1 MB

### Adding KV to wrangler.toml

```sh
./scripts/wrangler.sh kv namespace create CACHE --update-config=false
# Put verified IDs in the ignored deployment config. Keep tracked examples neutral.
```

```toml
[[kv_namespaces]]
binding = "CACHE"
id = "abc123..."
preview_id = "def456..."   # separate namespace for wrangler dev
```

### Using KV

The pinned SDK exposes `Env::kv` directly. Cache public content under a
versioned key. Never cache private todo lists under a key shared by sessions.

```rust
use worker::kv::KvStore;

let kv: KvStore = state.env.kv("CACHE").map_err(|e| e.to_string())?;

// Write with a TTL (seconds)
kv.put("public:catalog:v1", serde_json::to_string(&catalog)?)
    .map_err(|e| e.to_string())?
    .expiration_ttl(300)   // expire in 5 minutes
    .execute()
    .await
    .map_err(|e| e.to_string())?;

// Read
let cached: Option<String> = kv
    .get("public:catalog:v1")
    .text()
    .await
    .map_err(|e| e.to_string())?;
```

---

## Queues: Async Message Processing

Workers Queues decouple work from request handling. Instead of doing expensive or slow work synchronously during a request, you enqueue a message and return immediately. A separate Worker consumer processes the message asynchronously.

### When to Use Queues

- Send a confirmation email after user signup without delaying the response
- Trigger a webhook delivery with retry logic
- Fan out a single event to multiple downstream systems
- Batch database writes to reduce D1 write pressure

### Producer/Consumer Model

A Queue has producers (Workers that send messages) and consumers (Workers that process them). Both can be the same Worker or different ones.

#### Adding queue bindings

```sh
./scripts/wrangler.sh queues create background-jobs
```

```toml
# Producer binding — lets this Worker send messages
[[queues.producers]]
binding = "JOBS"
queue = "background-jobs"

# Consumer binding — this Worker receives and processes messages
[[queues.consumers]]
queue = "background-jobs"
max_batch_size = 10           # messages per batch
max_batch_timeout = 5         # seconds to wait before delivering a partial batch
max_retries = 3               # retry failed messages up to 3 times
dead_letter_queue = "background-jobs-dlq"   # optional: route exhausted messages here
```

#### Sending a message (producer)

```rust
// Add "queue" feature to worker dependency
let queue = state.env.queue("JOBS").map_err(|e| e.to_string())?;

#[derive(serde::Serialize, serde::Deserialize)]
struct EmailJob { user_id: i64, template: String }

queue
    .send(EmailJob { user_id: 42, template: "welcome".into() })
    .await
    .map_err(|e| e.to_string())?;
```

#### Consuming messages

Define `EmailJob` at module scope for both handlers. The consumer is a separate event handler in `lib.rs`.

```rust
#[worker::event(queue)]
async fn queue_handler(
    batch: worker::MessageBatch<EmailJob>,
    env: worker::Env,
    _ctx: worker::Context,
) -> worker::Result<()> {
    for msg in batch.messages()? {
        let job = msg.body();
        // process job.user_id, job.template ...
        msg.ack();   // acknowledge: don't retry this message
    }
    Ok(())
}
```

A successful handler implicitly acknowledges the batch. Mark individual failed
messages for retry, and make consumers idempotent. See [acknowledgement and
retry semantics](https://developers.cloudflare.com/queues/configuration/batching-retries/).

---

## Durable Objects: Stateful Coordination

Durable Objects provide a single-instance guarantee: for a given ID, exactly one Durable Object instance is active anywhere in the world at a time. That instance has its own transactional key-value storage and can hold WebSocket connections.

The starter's Worker entry reserves `/realtime/socket` as the template WebSocket capability endpoint. Treat that endpoint as proof of routing and upgrade handling, not as a production room server. Once multiple clients need shared state, route the upgrade to a Durable Object keyed by room, document, tenant, or another coordination ID.

### When to Use Durable Objects

- **WebSocket servers**: chat rooms, live collaboration, presence indicators — one DO per room
- **Rate limiters**: one DO per user or IP; increments atomically, no races
- **Distributed counters**: atomic increments with consistency guarantees
- **Coordinated writes**: when you need a lock across requests without a central database

Durable Objects are not a general database replacement. They excel at coordination problems where you need a single authoritative instance.

### Single-Instance Guarantee

When you look up a DO by ID, all requests with that ID are routed to the same instance, regardless of which region the request originates from. The DO may be located far from the user — latency applies. Use DO sparingly, for coordination, not for every data access.

### Adding Durable Objects

Durable Objects require a separate class definition. This goes beyond the starter's current scope, but the wrangler.toml binding looks like:

```toml
[durable_objects]
bindings = [
    { name = "RATE_LIMITER", class_name = "RateLimiter" }
]

[[migrations]]
tag = "v1"
new_sqlite_classes = ["RateLimiter"]
```

The Rust implementation uses `#[durable_object]` from the `worker` crate; `patterns/realtime-durable-object/realtime.example.rs` shows the extension point and the application-specific steps to complete.

---

## Combining Services: Example Architecture

A production app built on this starter might look like:

```
Request
  └── Worker (SSR + server functions)
        ├── D1       — relational data (users, todos, posts)
        ├── KV       — cached reads (serialized D1 results, feature flags)
        ├── R2       — user uploads (avatars, attachments)
        └── Queue    — background work (emails, webhooks)
                └── Consumer Worker
                      └── D1  — write audit logs, update statuses
```

The main Worker handles every HTTP request. It checks KV for cached responses before hitting D1. Writes go directly to D1. Side effects (emails, webhooks) are enqueued and processed asynchronously. Uploaded files go to R2, with metadata stored in D1.

Start with the [tracked Workers configuration](../wrangler.toml) and add only
the bindings consumed by the application. Keep real identifiers in ignored
deployment configuration. Update the configuration checks and migration plan
when extending their contract.

## Cost Model

Budget for the services you actually enable. Check the provider's current
allowances, rates and plan eligibility before provisioning.

| Service | Usage to measure |
|---|---|
| [Workers](https://developers.cloudflare.com/workers/platform/pricing/) | Dynamic requests and CPU milliseconds, especially SSR |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/) | Rows read and written, index maintenance, database count and storage |
| [R2](https://developers.cloudflare.com/r2/pricing/) | Storage class, operations and retention. Check [2027 changes](https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/) when budgeting |
| [KV](https://developers.cloudflare.com/kv/platform/pricing/) | Reads, writes, deletes, lists and storage |
| [Queues](https://developers.cloudflare.com/queues/platform/pricing/) | Message size and operations, including retries |
| [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) | Requests, active duration and storage. Free supports SQLite-backed objects |

---

## Deployment

The public route tree is `/`, `/start`, `/architecture`, `/patterns`, `/lab`, `/about`, and `/contact`, with `/lab/:id` as the dynamic specimen. Workers Static Assets serves exact `/pkg/*` and identity-file matches before user Worker code. Requests without an asset match reach the Rust Worker entry and fall through to Leptos SSR, except for the dedicated `/realtime/socket` capability route.

Workers is the default deployment. The separate Pages option below packages the same handler in advanced mode and has its own project, bindings and release proof.

The Workers configuration samples 10% of invocation logs and 1% of traces. The Worker entry creates a custom span for only the closed `ssr`/`server_function` boundary after static-asset and WebSocket exits. Rust emits one versioned completion record with only closed route/function, method, outcome, status, and duration dimensions; raw paths/queries, identifiers, headers/cookies, bodies, IP/user-agent values, D1 identifiers, and internal error text are forbidden. Sampling makes provider telemetry useful without treating every request as a required retained event. Configuration is only source intent; confirm deployed settings and representative signals through readback after an authorized apply.

```sh
# Independent accounts only. Inspect the target and dry run before any write.
./scripts/wrangler.sh deploy --dry-run --config wrangler.production.toml

# After approval and a recovery checkpoint, apply pending migrations first.
./scripts/wrangler.sh d1 migrations apply leptos-cf-db --remote --config wrangler.production.toml

# Verify the schema before deploying the Worker that depends on it.
./scripts/wrangler.sh deploy --config wrangler.production.toml
./scripts/wrangler.sh tail --config wrangler.production.toml
```

Use the verified database name after adoption. Keep migrations append-only.
Confirm the deployed version, bindings and application behavior after release.

For a cfctl-governed account, the commands above are explanatory only. Production mutation follows the governed `cfctl` plan/approval/run/status/readback workflow named in the repository doctrine. `wrangler.production.toml` is an input bound into those plans, never tracked source authority. Keep D1 creation, remote schema application, Worker deployment, provider readback, and live route/telemetry proof as distinct receipts.


## Pages option

The local gate exercises Workers, Pages, isolated production and preview configurations, and native upload compilation. This is local release preparation; provider execution and live runtime acceptance remain separate. See [Pages production qualification](pages-production.md).

Pages [advanced mode](https://developers.cloudflare.com/pages/functions/advanced-mode/) runs the packaged module worker for all requests and provides `ASSETS`. The output uses a single `_worker.js` so the pinned Wrangler module collector handles the server WASM. The packaging script writes the Pages entry with its asset inventory and copies the workers-rs module graph plus `target/site`; it does not alter the Workers build. It rejects `_routes.json`, so Pages sends all requests to the handler, which denies private module paths and decoded traversal aliases. Server modules live under the reserved `functions/` directory, which the pinned Wrangler excludes from static asset upload while bundling it into the advanced Worker. Do not add route exclusions that bypass that protection. `_headers` supplies the existing static cache policy. The template exposes only `/realtime/socket` as a capability check; shared state still needs a separately owned Durable Object.

Run the Pages local commands in the README. Keep `pages/wrangler.toml` placeholder-only. `scripts/prepare-pages-release.mjs` derives a private, ignored standard-config directory with separate production/preview D1, copied migrations and both compiled upload bundles. Run the release verifier before submitting it to the owning provider lane. Pages deployment discovers its config from that directory; do not add an arbitrary `--config` deployment argument. The local gate exercises this exact derived configuration and disposable D1 without a provider write.

The package command requires an empty output directory under the project `target` directory or the system temporary directory. It rejects symlinked output paths and assets, plus the reserved `_worker.js`, `_server`, `functions`, and `_routes.json` source names. It records the actual files present at packaging time so the handler can serve adopter assets and send missing paths to SSR; repackage after changing assets. For a repeat local build, select a fresh output and matching Pages config, or intentionally remove only your own obsolete generated output. Run `LEPTOS_TEST_PAGES=1 bun scripts/test-worker-boundaries.mjs` after building for the local Pages boundary test.


Local tooling uses the exact Wrangler dependency in `package.json` and `bun.lock`; run `bun install --frozen-lockfile` (also done by bootstrap). The verification dry run launches this local CLI with a Node preload that validates and forwards the original Disk Guard descriptors. It still executes the configured build. API requests with bodies use an isolated request clone so cancellation by the Rust body adapter cannot reset the local Workers proxy; the Rust 4 KiB rejection remains authoritative.

## Anonymous admission prerequisite

Migration `0004_anonymous_admission.sql` adds admission indexes and the database-local
key table. The first write generates its secret using the runtime CSPRNG; racing
initializers load the same winning key. Preserve this table in backup/recovery.
No raw client address is persisted by admission; digests remain pseudonymous data.
Writes require a valid Cloudflare-supplied CF-Connecting-IP and fail closed if absent.
Do not trust a caller-supplied forwarding header or expose an untrusted same-zone
Worker proxy that can rewrite client identity. Cloudflare’s header semantics apply:
https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip

Users behind a NAT share quotas; changing networks can obtain another budget, so
this is abuse mitigation rather than identity verification. Full stores reject new
writes. Cleanup/retention is an explicit operator operation, not an anonymous
request side effect. Key rotation changes all network digests and resets their
association with old rows; coordinate it as an operator-controlled data change.

Pre-migration records keep an empty admission key: they count toward global and
existing session quotas, but historical IP budgets cannot be reconstructed.
Migration preserves their contents and ownership. Do not backfill guessed IPs.

Before an upgrade or rollback, restore the application’s hydration history and
qualify the rebuilt release with its retained client assets. See the
[hydration release procedure](../RELEASE.md#hydration-assets-during-release-switches).
