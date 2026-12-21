import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hydrateIslands } from "../src/edge/islands.mjs";
import { fingerprintSite } from "./hash-assets.mjs";
import { apiAliases } from "./project-metadata.mjs";
import { renderPlan, selectPlan } from "./render-plan.mjs";
import { checkPublic, prepareSite } from "./site.mjs";
import { assertDocument } from "./test-document.mjs";
import { verifyAssets } from "./verify-hashed-assets.mjs";

const cases = [
  ["ssr", "full", "ssr-hydrate", "hydrate", "leptos:hydrated"],
  ["ssr", "none", "ssr", null, null],
  ["ssr", "islands", "ssr-islands", "hydrate-islands", "leptos:islands"],
  ["csr", "none", "csr-shell", "csr", "leptos:mounted"],
  ["no-js", "none", "no-js", null, null],
];
for (const [render, hydration, server, client, mark] of cases) {
  assert.deepEqual(renderPlan(render, hydration), { render, hydration, server, client, mark });
}
assert.deepEqual(renderPlan("hydrate"), renderPlan("ssr", "full"));
const islands = renderPlan("ssr", "islands");
assert.deepEqual(selectPlan(islands, "ssr"), islands);
assert.deepEqual(selectPlan(islands, undefined, "none"), renderPlan("ssr", "none"));
assert.deepEqual(selectPlan(islands, "no-js"), renderPlan("no-js", "none"));
assert.deepEqual(selectPlan(renderPlan("csr"), "ssr"), renderPlan("ssr", "full"));
for (const args of [["csr", "full"], ["csr", "islands"], ["no-js", "islands"], ["no-js", "full"],
  ["hydrate", "none"], ["ssr", true], ["ssr", ""], ["ssr", "auto"], ["bad"], [], ["islands"]]) {
  assert.throws(() => renderPlan(...args), /Choose|requires/);
}
assert.throws(() => selectPlan(islands, "no-js", "full"), /requires/);

// Exercise the actual inline island loader, including parent context and
// async activation, without enabling a second client-side router.
const log = [];
const children = {};
const element = (component, wrapper) => ({
  dataset: { component },
  closest(selector) { assert.equal(selector, "leptos-children"); return wrapper; },
});
const outer = element("Outer_123", null);
const inner = element("Inner_42", children);
const tree = (...nodes) => ({
  querySelectorAll(selector) { assert.equal(selector, "leptos-island"); return nodes; },
});
await hydrateIslands(tree(outer, inner), {
  async Outer_123(el) {
    assert.equal(el, outer);
    await Promise.resolve();
    log.push("outer");
    children.$$on_hydrate = () => log.push("context");
  },
  Inner_42(el) { assert.equal(el, inner); log.push("inner"); },
});
assert.deepEqual(log, ["outer", "context", "inner"]);
await hydrateIslands(tree(), {});
for (const id of ["default", "hydrate", "constructor", "absent_1"]) {
  await assert.rejects(hydrateIslands(tree(element(id)), { hydrate() {} }), /Missing Leptos island/);
}
await assert.rejects(hydrateIslands(tree(outer), Object.create({ Outer_123() {} })), /Missing/);
console.log("[render] feature selection, independent overrides, invalid combinations and island activation passed");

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
    await assert.rejects(checkPublic("assets", "ssr"));
    await rm(join("assets", name));
  }
  await symlink(resolve("style/main.css"), "assets/link");
  await assert.rejects(checkPublic("assets", "csr"), /Invalid public asset/);
  await rm("assets/link");
  await writeFile("assets/extra.js", "void 0");
  await checkPublic("assets", "ssr");
  await assert.rejects(checkPublic("assets", "no-js"), /Client code/);
  await rm("assets/extra.js");

  for (const [render, hydration, , client, mark] of [...cases, cases[0]]) {
    const project = { ...renderPlan(render, hydration), paths, assetPrefix: "/pkg/", leptos: { "output-name": "fixture" } };
    await prepareSite(project, "prepare");
    if (client) {
      await mkdir(pkg, { recursive: true });
      await writeFile(join(site, "_headers"), headers);
      await writeFile(join(pkg, "fixture.css"), "body{}");
      await writeFile(join(pkg, "fixture.js"), 'new URL("fixture.wasm", import.meta.url)');
      await writeFile(join(pkg, "fixture.wasm"), client);
    }
    await fingerprintSite(project);
    const hashes = await verifyAssets(project);
    const manifest = JSON.parse(await readFile(paths.manifest));
    assert.equal(hashes.length, client ? 3 : 1);
    assert.equal(manifest.render, render);
    assert.equal(manifest.hydration, hydration);
    assert.equal((await readdir(pkg)).length, hashes.length);
    await assert.rejects(verifyAssets({ ...project, hydration: hydration === "full" ? "none" : "full" }), /hydration/);
    const sources = client ? "'self' 'nonce-per-request' 'wasm-unsafe-eval'" : render === "no-js" ? "'none'" : "'self'";
    const csp = "frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'; script-src " + sources + ";";
    const response = new Response(null, { headers: {
      "content-security-policy": csp, "cache-control": "no-store", "x-frame-options": "DENY",
      "x-content-type-options": "nosniff", "set-cookie": "fixture=yes",
    } });
    const body = render === "csr" ? "<noscript>JS required</noscript>" : "<main><h1>Test</h1></main>";
    const script = '<link as="fetch" crossorigin="anonymous"><script nonce="per-request">' +
      (mark || "leptos:hydrated") + "</script>";
    const html = client ? body + script : body;
    assertDocument(response, html, project);
    assert.throws(() => assertDocument(response, client ? body : html + script, project));
    if (client) {
      assert.throws(() => assertDocument(response, html.replace(mark, "wrong"), project));
      assert.throws(() => assertDocument(response, html + script, project));
    } else {
      const custom = html + '<script src="/extra.js"></script>';
      if (render === "no-js") assert.throws(() => assertDocument(response, custom, project));
      else assertDocument(response, custom, project);
      await writeFile(join(pkg, "stale.js"), "fixture");
      await assert.rejects(verifyAssets(project), /Client code|Unrecognized/);
      await rm(join(pkg, "stale.js"));
    }
    await writeFile(join(site, manifest.css), "changed");
    await assert.rejects(verifyAssets(project), /Fingerprint mismatch/);
  }
  await rm(site, { recursive: true });
  await symlink(resolve("style"), site);
  await assert.rejects(prepareSite({ ...renderPlan("no-js"), paths }, "prepare"), /directory/);
  assert.equal(await readFile("style/main.css", "utf8"), "body{}");
  console.log("[render] five builds, script policies, mode switches, tampering and link rejection passed");
} finally {
  process.chdir(base);
  await rm(root, { recursive: true, force: true });
}
