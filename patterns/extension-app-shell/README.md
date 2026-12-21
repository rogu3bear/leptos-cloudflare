# Extension application shell

**Problem** — An operator opens a bookmarked health report. The first HTML
response must respect the same access rules as a later click, a reload or a
direct API request. Hiding the report link in the navigation cannot do that.

Use this convention in an application you own. The starter ships public pages
and anonymous sample records. The routes and identity service below are an
example of extending it. An independent application can implement the same
contract without importing the starter.

## Follow the request

| Step | Application change | Starter reference |
| --- | --- | --- |
| 1. Route | Add an operations list at `/ops` and a detail page at `/ops/:id` inside the layout, before the catch-all route. Keep the existing 404 behavior. | [Routes](../../src/app.rs), [shared layout](../shared-layout/) |
| 2. Identify | Resolve a verified operator for this request before loading protected data. Pass the identity to server code through request state. | [Request handler](../../src/edge/mod.rs), [state](../../src/server/state.rs) |
| 3. Authorize | The list and detail loaders both enforce the operator's current scope. Call the same loader from SSR and from a named server function. | [Typed functions](../../src/api.rs), [server bridge](../../src/server/mod.rs) |
| 4. Read | Bind the verified group and requested ID in the query. Return a small, authorized result. | [D1 access](../../src/server/d1.rs), [prepared queries](../../src/server/todos.rs) |
| 5. Render | Put the visible summary in the initial HTML. Hydrate with that same summary and recheck access on refresh. | [Resource Explorer](../resource-explorer/), [components](../../src/components/mod.rs) |

Use the existing router as the page registry. For example, add these declarations
after registering the two page components in your application.

```rust
<Route path=StaticSegment("ops") view=OperationsPage ssr=SsrMode::Async/>
<Route path=(StaticSegment("ops"), ParamSegment("id"))
    view=OperationDetailPage ssr=SsrMode::Async/>
```

Resolve access before emitting protected bytes, including resource data serialized
for hydration. A direct visit, client navigation and a call to the server function
must all reach the same server-side check. A page redirect alone leaves direct
requests unprotected.

## Keep identity and display data separate

The [sample cookie](../../SECURITY.md) identifies anonymous records. It conveys
no operator privileges. The application authenticates a session or verifies a
trusted identity assertion, resolves current group membership on the server and
rejects expired or unverified identities. Never trust a group, role or operator
name supplied by a form or an unverified header.

For a detail read, this is the proposed public interface. The application supplies
`server::ops::read` and registers that module on the server. The client supplies
only the record ID.

```rust
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct HealthSummary {
    pub id: String,
    pub status: String,
    pub checked_at: String,
}

#[server(name = OperatorHealth, endpoint = "operator_health")]
pub async fn operator_health(id: String) -> Result<HealthSummary, ServerFnError> {
    #[cfg(feature = "ssr")]
    {
        crate::server::run(crate::server::ops::read(id)).await
    }
    #[cfg(not(feature = "ssr"))]
    unreachable!("server functions only execute on the server")
}
```

Use `/api/operator_health` with the starter's default prefix. The [method and
origin checks](../../src/edge/policy.rs), [streamed body limit](../../src/edge/body.rs)
and [request routing](../../src/edge/route.rs) recognize `/api/`. A custom prefix
needs equivalent handling. Keep the generated paths and [aliases for older
clients](../../scripts/hydration-routes.mjs) working during upgrades.

Inside the loader, require a verified identity before looking up a record. For a
single-group example the query against the application's own schema could be

```sql
SELECT id, status, checked_at FROM operation_health
WHERE group_id = ?1 AND id = ?2 LIMIT 1
```

Bind the group from the verified scope and the ID from validated input. Use the
same group constraint for list queries, counts and pagination. Return the same
unavailable result for an absent record and one outside the group. Map provider
failures to a safe error. Keep HTML and API replies private and non-cacheable.

## Decide what the operator sees

| State | Behavior |
| --- | --- |
| Loading or changing operator | Clear the previous summary. Show a pending state and discard late responses for a previous identity or record. |
| No records | Explain that the operator has no visible checks. Never expose another group's count. |
| Authorized | Show the status and check time. A stale observation is distinct from a healthy result. |
| Denied or expired | Remove private content and offer sign-in. Deny a direct API read as well. |
| Binding or provider unavailable | Show a generic unavailable state and retry the same authorized read. Never substitute a success response. |

Store public icons in `assets/` and styles in `style/main.css`. Keep service
credentials, raw provider errors and private reports out of static assets, log
labels and client state. Preserve the [response headers](../../src/edge/headers.rs).

## Bind only what this process uses

Parse application settings into typed server state. For example, accept a
positive freshness interval and resolve the required D1 binding through
`AppState::db()`. If either is invalid, report the health service as unavailable.
Give background consumers their own queue or storage bindings. A web page that
only reads observations has no reason to receive send credentials.

Use the selected deployment's [Workers](../../wrangler.toml) or
[Pages](../../pages/wrangler.toml) configuration. Keep placeholder identities in
source. Add schema to the adopting app with a new migration, preserving earlier
ones. Keep a public readiness probe, if required, limited to a coarse result.

[MailDesk's routing-health Worker](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/wrangler.routing-health.toml)
illustrates the separation of web and background responsibilities. It owns
[its API prefix](https://github.com/rogu3bear/maildesk-cf/blob/e7a8e7e676ae1bce533720033ff107399e6e3b5e/src/api.rs#L108-L145),
mail delivery and reply rules. The [Rust adapter guide](../rust-worker-adapter/)
shows how to share decisions between processes.

## Check an adopted app locally

Use local migrations and preview as described in [adoption](../../docs/adopting.md).
Supply an identity verifier only in the test harness, with separate browser
contexts for Alice in group A, Bo in group B and an anonymous visitor. Seed
records A1 and B1 with distinct text. Keep the fixture out of production builds.

1. Inspect raw HTML, including serialized data, then repeat after hydration.
   Alice can see A1 and Bo can see B1. Neither can discover the other's records.
2. Replay the application's actual server-function request with the other
   session, an expired session and only a demo cookie. Try an invented ID as
   well. No response discloses a protected summary or whether a foreign ID exists.
3. Revoke access between rendering and refreshing. Exercise navigation back to
   the list, refresh and retry. No previous data may reappear.
4. Remove the test binding, then restore it. Verify the safe failure and successful
   retry. Retain the [browser mutation check](../../scripts/browser/application-check.cjs)
   until your own persistence check replaces it.

Run the adopting app's [local verification](../../scripts/verify.sh) with its
release baseline. The starter's link check cannot certify an application's
identity provider or permissions.
