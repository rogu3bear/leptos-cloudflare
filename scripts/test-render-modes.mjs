import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fingerprintSite } from "./hash-assets.mjs";
import { checkPublic, prepareSite } from "./site.mjs";
import { verifyAssets } from "./verify-hashed-assets.mjs";
import { assertDocument } from "./test-document.mjs";

import { apiAliases } from "./project-metadata.mjs";

assert.deepEqual(apiAliases(), {});
assert.deepEqual(apiAliases({ "/api/old": "/api/save" }), { "/api/old": "/api/save" });
for (const value of [[], "x", { "/api/a": "/api/a" }, { "/api/a": "/api/b", "/api/b": "/api/c" },
  { "/api/a": "/api/../private" }, { "/api/a": "/api/b?x=1" }, { "/": "/api/save" }]) {
  assert.throws(() => apiAliases(value));
}

const base = process.cwd();
const root = await mkdtemp(join(tmpdir(), "render-fixtures-"));
try {
  const site = join(root, "target/site");
  const pkg = join(site, "pkg");
  const paths = { site, pkg, manifest: join(site, "asset-manifest.json") };
  process.chdir(root);
  await mkdir("assets");
  await mkdir("style");
  await writeFile("style/main.css", "body{}");
  const headers = await readFile(join(base, "assets/_headers"));
  await writeFile("assets/_headers", headers);
  for (const name of [".dev.vars", "api", "functions", "_worker.js", "leak.map", "pkg", "index.html"]) {
    await writeFile(join("assets", name), "fixture");
    await assert.rejects(checkPublic("assets", "hydrate"));
    await rm(join("assets", name));
  }
  await symlink(resolve("style/main.css"), "assets/link");
  await assert.rejects(checkPublic("assets", "csr"), /Invalid public asset/);
  await rm("assets/link");
  for (const render of ["hydrate", "csr", "no-js", "hydrate"]) {
    const project = { paths, render, assetPrefix: "/pkg/", leptos: { "output-name": "fixture" } };
    await prepareSite(project, "prepare");
    if (render !== "no-js") {
      await mkdir(pkg, { recursive: true });
      await writeFile(join(site, "_headers"), headers);
      await writeFile(join(pkg, "fixture.css"), "body{}");
      await writeFile(join(pkg, "fixture.js"), 'new URL("fixture.wasm", import.meta.url)');
      await writeFile(join(pkg, "fixture.wasm"), render);
    }
    await fingerprintSite(project);
    const hashes = await verifyAssets(project);
    const manifest = JSON.parse(await readFile(paths.manifest));
    assert.equal(hashes.length, render === "no-js" ? 1 : 3);
    assert.equal(manifest.render, render);
    assert.equal((await readdir(pkg)).length, hashes.length);
    const csp = "frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'; script-src " +
      (render === "no-js" ? "'none'" : "'nonce-per-request'");
    const response = new Response(null, { headers: {
      "content-security-policy": csp, "cache-control": "no-store", "x-frame-options": "DENY",
      "x-content-type-options": "nosniff", "set-cookie": "fixture=yes",
    } });
    const body = render === "csr" ? "<noscript>JS required</noscript>" : "<main><h1>Test</h1></main>";
    const script = '<link as="fetch" crossorigin="anonymous"><script nonce="per-request">leptos:' +
      (render === "csr" ? "mounted" : "hydrated") + "</script>";
    const html = body + (render === "no-js" ? "" : script);
    assertDocument(response, html, render);
    assert.throws(() => assertDocument(response, render === "no-js" ? html + script : body, render));
    if (render === "no-js") {
      await writeFile(join(site, "stale.js"), "fixture");
      await assert.rejects(verifyAssets(project), /Client code/);
      await rm(join(site, "stale.js"));
    }
    await writeFile(join(site, manifest.css), "changed");
    await assert.rejects(verifyAssets(project), /Fingerprint mismatch/);
  }
  await rm(site, { recursive: true });
  await symlink(resolve("style"), site);
  await assert.rejects(prepareSite({ render: "no-js", paths }, "prepare"), /directory/);
  assert.equal(await readFile("style/main.css", "utf8"), "body{}");
  console.log("[render] mode switches, script exclusion, tampering, reserved assets and symlink rejection passed");
} finally {
  process.chdir(base);
  await rm(root, { recursive: true, force: true });
}
