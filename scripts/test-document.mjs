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

export function assertDocument(response, html, { render, hydration, client, mark }) {
  const csp = response.headers.get("content-security-policy") ?? "";
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  for (const rule of ["frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'", "object-src 'none'"]) {
    assert(csp.includes(rule), "Missing policy: " + rule);
  }
  assert(!csp.includes("'unsafe-inline'"));
  assert(response.headers.has("set-cookie"));
  if (render === "csr") {
    assert.doesNotMatch(html, /<main\b|<h1\b/i);
    assert.match(html, /<noscript\b/i);
  } else {
    assert.match(html, /<main\b/i);
    assert.match(html, /<h1\b[^>]*>[\s\S]*?[^\s<>][\s\S]*?<\/h1>/i);
  }
  if (hydration !== "islands") assert.doesNotMatch(html, /<leptos-island\b/);
  if (!client) {
    assert(!csp.includes("'wasm-unsafe-eval'"));
    assert.doesNotMatch(html, /leptos:(?:mounted|hydrated|islands)|\/pkg\/[^"'<> ]+\.(?:js|wasm)\b/);
    if (render === "no-js") {
      assert.match(csp, /script-src 'none';/);
      assert.doesNotMatch(html, /<script\b|modulepreload|(?:src|href)="[^"]+\.(?:js|wasm)\b/i);
    } else {
      assert.match(csp, /script-src 'self';/);
    }
    return;
  }
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  assert(nonce && html.includes(`nonce="${nonce}"`), "CSP nonce missing or mismatched");
  assert(csp.includes("'wasm-unsafe-eval'"));
  assert.equal(html.split(mark).length, 2, "Missing or duplicate client bootstrap");
  assert.match(html, /<link\b[^>]*as="fetch"[^>]*crossorigin="anonymous"/);
}
