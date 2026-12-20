import assert from "node:assert/strict";
import { existsSync } from "node:fs";

export const sample = existsSync(new URL("../template/sample.rs", import.meta.url));

export async function testApplication(origin, store) {
  if (sample) {
    const { testTodoAdmission } = await import("../template/admission.mjs");
    await testTodoAdmission(origin, store);
  } else {
    const res = await fetch(origin + "/api/save_task", {
      method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" },
      body: "title=retired", redirect: "manual",
    });
    assert([404, 405].includes(res.status), "retired sample is still registered");
  }
}

export function assertDocument(response, html, mode) {
  const csp = response.headers.get("content-security-policy") ?? "";
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  for (const rule of ["frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'", "object-src 'none'"]) {
    assert(csp.includes(rule), "Missing policy: " + rule);
  }
  assert(!csp.includes("'unsafe-inline'"));
  assert(response.headers.has("set-cookie"));
  if (mode === "csr") {
    assert.doesNotMatch(html, /<main\b|<h1\b/i);
    assert.match(html, /<noscript\b/i);
  } else {
    assert.match(html, /<main\b/i);
    assert.match(html, /<h1\b[^>]*>[\s\S]*?[^\s<>][\s\S]*?<\/h1>/i);
  }
  if (mode === "no-js") {
    assert.match(csp, /script-src 'none'/);
    assert.doesNotMatch(html, /<script\b|modulepreload|\.(?:js|wasm)\b/i);
  } else {
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
    assert(nonce && html.includes(`nonce="${nonce}"`), "CSP nonce missing or mismatched");
    assert(html.includes(mode === "csr" ? "leptos:mounted" : "leptos:hydrated"));
    assert.match(html, /<link\b[^>]*as="fetch"[^>]*crossorigin="anonymous"/);
  }
}
