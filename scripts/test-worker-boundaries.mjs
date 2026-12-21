#!/usr/bin/env bun

import { createConnection } from "node:net";
import { withLocalPreview, fetchBoundary } from "./local-preview.mjs";
import { testBodyLimit } from "./test-body-limit.mjs";
import { testHandlerProbe, testMissingRoutingData } from "./test-handler-probe.mjs";
import { projectMetadata } from "./project-metadata.mjs";
import { sample, assertDocument, testApplication } from "./test-document.mjs";
const root = process.cwd();
const pagesMode = process.env.LEPTOS_TEST_PAGES === "1";
const project = await projectMetadata(root);
const { leptos, render, hydration, client } = project;
const documentPath = process.env.LEPTOS_BOUNDARY_DOCUMENT_PATH ?? "/";
if (!documentPath.startsWith("/") || documentPath.startsWith("//")) throw new Error("boundary document path must be local");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

// Response status line and headers exactly as sent, before any client filtering.
function rawHead(origin, requestLine, headers) {
  return new Promise((resolveHead, rejectHead) => {
    const address = new URL(origin);
    const connection = createConnection({ host: address.hostname, port: Number(address.port) });
    let received = "";
    connection.setTimeout(5_000, () => connection.destroy(new Error(`${requestLine} timed out`)));
    connection.on("connect", () => connection.write([requestLine, `Host: ${address.host}`, ...headers, "", ""].join("\r\n")));
    connection.on("data", (data) => {
      received += data.toString("latin1");
      const end = received.indexOf("\r\n\r\n");
      if (end === -1) return;
      connection.destroy();
      resolveHead(received.slice(0, end + 2));
    });
    connection.once("error", rejectHead);
  });
}

async function runAssertions(origin) {
  const documentResponse = await fetchBoundary(`${origin}${documentPath}`);
  const documentHtml = await documentResponse.text();
  assert(documentResponse.status === 200, `${documentPath} returned ${documentResponse.status}`);
  assert(
    documentResponse.headers.get("content-type")?.includes("text/html"),
    "document did not return HTML",
  );
  assertDocument(documentResponse, documentHtml, project);
  const setCookie = documentResponse.headers.get("set-cookie") || "";
  for (const part of ["HttpOnly", "Path=/", "SameSite=Lax"]) assert(setCookie.includes(part), "Missing cookie attribute " + part);
  const localCookie = setCookie.split(";")[0];
  assert(localCookie.startsWith("leptos_cf_session="), "local HTTP must keep its development cookie");
  const secureDocument = await fetchBoundary(`${origin}${documentPath}`, {
    headers: { "x-forwarded-proto": "https" },
  });
  await secureDocument.arrayBuffer();
  const secureSetCookie = secureDocument.headers.get("set-cookie") ?? "";
  assert(secureSetCookie.startsWith("__Host-leptos_cf_session="), "HTTPS must issue a host-prefixed session cookie");
  assert(secureSetCookie.includes("; Secure") && !secureSetCookie.includes("Domain="), "HTTPS cookie must be host-bound");
  const secureCookie = secureSetCookie.split(";")[0];
  const legacyOnSecure = await fetchBoundary(`${origin}${documentPath}`, {
    headers: { "x-forwarded-proto": "https", cookie: localCookie },
  });
  await legacyOnSecure.arrayBuffer();
  assert(legacyOnSecure.headers.get("set-cookie")?.startsWith("__Host-leptos_cf_session="), "HTTPS must reject legacy cookies");
  const reusedSecure = await fetchBoundary(`${origin}${documentPath}`, {
    headers: { "x-forwarded-proto": "https", cookie: secureCookie },
  });
  await reusedSecure.arrayBuffer();
  assert(!reusedSecure.headers.has("set-cookie"), "HTTPS must reuse its host-prefixed cookie");
  const again = await fetchBoundary(origin + documentPath, { headers: { cookie: localCookie } });
  assert(!again.headers.has("set-cookie"), "valid sessions must not rotate on navigation");
  await again.arrayBuffer();
  if (client) assert(again.headers.get("content-security-policy") !== documentResponse.headers.get("content-security-policy"), "reused CSP nonce");

  const manifestResponse = await fetchBoundary(`${origin}/asset-manifest.json`);
  assert(manifestResponse.status === 200, `asset manifest returned ${manifestResponse.status}`);
  assert(
    manifestResponse.headers.get("cache-control") === "no-store",
    "asset manifest is not marked no-store",
  );
  const manifest = await manifestResponse.json();
  assert(manifest.render === render, "asset mode differs from requested build");
  assert(manifest.hydration === hydration, "asset hydration differs from requested build");
  const kind = client ? "js" : "css";
  const asset = manifest[kind];
  assert(new RegExp("^/pkg/" + leptos["output-name"] + "[.][a-f0-9]{16}[.]" + kind + "$").test(asset), "invalid public asset");
  if (!client) assert(!manifest.js && !manifest.wasm, "script-free manifest contains a client");
  else assert(documentHtml.includes(manifest.js) && documentHtml.includes(manifest.wasm), "shell and manifest disagree");
  assert(documentHtml.includes(manifest.css), "shell and CSS manifest disagree");
  const assetResponse = await fetchBoundary(`${origin}${asset}`);
  assert(assetResponse.status === 200, `fingerprinted asset returned ${assetResponse.status}`);
  assert(
    assetResponse.headers.get("cache-control")?.includes("immutable"),
    "fingerprinted asset is not immutable",
  );
  assert(!assetResponse.headers.has("set-cookie"), "static asset unexpectedly ran session setup");
  assert(
    !assetResponse.headers.has("content-security-policy"),
    "static asset unexpectedly received the dynamic SSR header set",
  );
  const assetTag = assetResponse.headers.get("etag");
  assert(assetTag, "fingerprinted asset has no validator");
  const revalidated = await fetchBoundary(`${origin}${asset}`, { headers: { "if-none-match": assetTag } });
  assert(revalidated.status === 304, `conditional asset request returned ${revalidated.status}`);
  assert(!revalidated.headers.has("content-security-policy") && !revalidated.headers.has("set-cookie"), "revalidated asset left the static lane");

  const missingAsset = await fetchBoundary(`${origin}${asset.replace(/[.][a-f0-9]{16}[.]/, ".0000000000000000.")}`);
  assert(missingAsset.status === 404, `missing hashed asset returned ${missingAsset.status}`);
  assert(
    !missingAsset.headers.has("set-cookie") && !missingAsset.headers.has("content-security-policy"),
    "missing hashed asset fell through to the application",
  );

  const missingResponse = await fetchBoundary(`${origin}/__runtime_boundary_missing_document__`);
  const missingHtml = await missingResponse.text();
  assert(missingResponse.status === 404, `unknown document route returned ${missingResponse.status}`);
  assert(
    /<main(?:\s[^>]*)?>/.test(missingHtml) && /<h1(?:\s[^>]*)?>/.test(missingHtml),
    "unknown document route lacks the server-rendered recovery page",
  );
  if (pagesMode) {
    const adopterAsset = await fetchBoundary(`${origin}/__adopter_boundary_logo.svg`);
    assert(adopterAsset.status === 200 && await adopterAsset.text() === "adopter asset fixture", "Pages did not serve an adopter asset outside the template whitelist");
    const absentAsset = await fetchBoundary(`${origin}/__adopter_boundary_missing.svg`);
    assert(absentAsset.status === 404, `missing adopter asset returned ${absentAsset.status}`);
    for (const path of ["/_server/index.js", "/_server/index_bg.wasm", "/functions/index.js", "/functions/index_bg.wasm", "/pkg/%2f..%2f_server/index_bg.wasm", "/pkg/%2f..%2ffunctions/index_bg.wasm"]) {
      const response = await fetchBoundary(`${origin}${path}`);
      assert(response.status === 404, `Pages server module ${path} returned ${response.status}`);
      // A 404 from SSR or ASSETS would look the same by status alone.
      assert(await response.text() === "Not found." && !response.headers.has("set-cookie") && !response.headers.has("content-security-policy"), `Pages server module ${path} was not answered by the private-module denial`);
    }
  }

  const upgradeStatus = (await rawHead(origin, "GET /__unknown_websocket__ HTTP/1.1", ["Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version: 13"])).split("\r\n")[0];
  assert(/^HTTP\/1\.1 404\b/.test(upgradeStatus), `unknown WebSocket route returned ${upgradeStatus}`);

  const rejectedApiResponse = await fetchBoundary(`${origin}/api/__runtime_boundary__`, {
    method: "DELETE",
  });
  assert(rejectedApiResponse.status === 405, `unsafe API method returned ${rejectedApiResponse.status}`);
  assert(
    (await rejectedApiResponse.text()) === "Method not allowed for server functions.",
    "unsafe API method did not cross the expected request guard",
  );
  for (const [label, headers, body, expected] of [
    ["cross-origin", { origin: "https://other.example", "content-type": "application/x-www-form-urlencoded" }, "x=1", 403],
    ["content-type", { origin, "content-type": "text/plain" }, "x=1", 415],
    ["body limit", { origin, "content-type": "application/x-www-form-urlencoded" }, `x=${"x".repeat(4096)}`, 413],
  ]) {
    const response = await fetchBoundary(`${origin}/api/__runtime_boundary__`, { method: "POST", headers, body });
    assert(response.status === expected, `${label} guard returned ${response.status}, expected ${expected}: ${(await response.text()).slice(0, 1000)}`);
  }
}

async function main() {
  if (!pagesMode) {
    await testHandlerProbe(root, documentPath, { sample });
    await testMissingRoutingData(root);
  }
  await withLocalPreview({ root, pages: pagesMode, migrate: true, readyPath: documentPath }, async (origin, store) => {
    await runAssertions(origin);
    await testBodyLimit(origin, { sample });
    await testApplication(origin, store);
    console.log(`[boundaries] ${pagesMode ? "Pages" : "Workers"} ${render}/${hydration} documents, assets, API and D1 checks passed`);
  });
}

main().catch((error) => {
  console.error(`[test-worker-boundaries] ${error.message}`);
  process.exit(1);
});
