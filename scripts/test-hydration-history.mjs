import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { workersTemplate } from "./cloudflare-config.mjs";
import { fingerprintAssets } from "./hash-assets.mjs";
import { requireBaseline, capturePrevious, saveBundle, restoreBundles } from "./hydration-history.mjs";
import { projectMetadata } from "./project-metadata.mjs";

const tmp = await mkdtemp(join(tmpdir(), "hydration-history-"));
const history = join(tmp, "history");
const app = "demo";
async function site(label) {
  const root = join(tmp, label);
  const pkg = join(root, "pkg");
  await mkdir(pkg, { recursive: true });
  const wasm = Buffer.from(label);
  const css = Buffer.from("body{}");
  const f = fingerprintAssets(app, Buffer.from('new URL("demo.wasm",import.meta.url)'), wasm, css);
  const manifest = { hashes: {} };
  for (const [kind, filename, bytes, hash] of [
    ["js", f.hashedJsName, f.rewrittenJs, f.jsHash], ["wasm", f.hashedWasmName, wasm, f.wasmHash],
    ["css", f.hashedCssName, css, f.cssHash],
  ]) {
    await writeFile(join(pkg, filename), bytes);
    manifest[kind] = "/pkg/" + filename;
    manifest.hashes[kind] = hash;
  }
  await writeFile(join(root, "asset-manifest.json"), JSON.stringify(manifest));
  return {root, manifest};
}
try {
  const fixture = await readFile("Cargo.toml", "utf8");
  await writeFile(join(tmp, "Cargo.toml"), fixture.replace(/^hydration = ".+"\n/m, "").replace(/^render = ".+"$/m, "reference-site = true"));
  await assert.rejects(projectMetadata(tmp), /Choose ssr/);
  const legacy = await projectMetadata(tmp, { captureOutgoing: true });
  assert.deepEqual([legacy.render, legacy.hydration], ["ssr", "full"]);
  const inactive = join(tmp, "inactive");
  await mkdir(inactive);
  for (const render of ["ssr", "no-js"]) {
    const manifest = { render, hydration: "none" };
    await writeFile(join(inactive, "asset-manifest.json"), JSON.stringify(manifest));
    await capturePrevious(inactive, history, app, false);
    await writeFile(join(inactive, "asset-manifest.json"), JSON.stringify({ ...manifest, js: "stale.js" }));
    await assert.rejects(capturePrevious(inactive, history, app, false), /Unexpected client/);
  }
  const current = await readFile("wrangler.toml", "utf8");
  const earlier = current.replace(/compatibility_date = ".+"/, 'compatibility_date = "2026-08-10"');
  assert.throws(() => workersTemplate(earlier), /compatibility_date/);
  const capture = { captureOutgoing: true };
  assert.equal(workersTemplate(earlier, capture).compatibility_date, "2026-08-10");
  assert.throws(() => workersTemplate(earlier.replace("2026-08-10", "2026-02-31"), capture), /compatibility_date/);
  assert.throws(() => workersTemplate(earlier.replace('binding = "DB"', 'binding = "OTHER"'), capture), /DB binding/);

  const old = await site("old");
  const next = await site("next");
  await saveBundle(old.root, history, app);
  await Promise.all([saveBundle(next.root, history, app), saveBundle(next.root, history, app)]);
  for (const [active, peer] of [[next, old], [old, next]]) {
    await restoreBundles(active.root, history, app);
    assert.deepEqual(JSON.parse(await readFile(join(active.root, "asset-manifest.json"))), active.manifest);
    for (const kind of ["js", "wasm", "css"]) {
      const path = peer.manifest[kind].slice(1);
      assert.deepEqual(await readFile(join(active.root, path)), await readFile(join(peer.root, path)));
    }
  }
  const productionHistory = join(tmp, "prod");
  await saveBundle(next.root, productionHistory, app);
  const productionBefore = await readdir(productionHistory);
  await capturePrevious(old.root, productionHistory, app, true);
  assert.deepEqual(await readdir(productionHistory), productionBefore, "explicit production history must exclude same-name preview assets");
  const oldId = ["js", "wasm", "css"].map(k => old.manifest.hashes[k]).join("-");
  await requireBaseline(history, app, oldId);
  await assert.rejects(requireBaseline(productionHistory, app, oldId), /Required outgoing/);
  const empty = join(tmp, "empty");
  await mkdir(empty);
  await assert.rejects(requireBaseline(empty, app, oldId), /Required outgoing/);
  await assert.rejects(requireBaseline(empty, app), /LEPTOS_RELEASE_BASELINE/);
  await requireBaseline(empty, app, "first-release");
  const oldWasm = join(old.root, old.manifest.wasm.slice(1));
  await writeFile(oldWasm, "corrupt");
  await assert.rejects(saveBundle(old.root, history, app), /bytes changed/);
  await assert.rejects(restoreBundles(old.root, history, app), /collision/);
  await rename(oldWasm, oldWasm + ".saved");
  await capturePrevious(old.root, history, app, false);
  await assert.rejects(capturePrevious(old.root, productionHistory, app, false), /ENOENT/);
  await restoreBundles(old.root, history, app);
  await assert.rejects(saveBundle(old.root, history, "other"));
  console.log("[hydration-history] forward and rollback bundles, concurrent capture, integrity and isolation passed");
} finally { await rm(tmp, { recursive: true, force: true }); }
