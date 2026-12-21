import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { projectMetadata } from "./project-metadata.mjs";
import { checkPublic } from "./site.mjs";

export async function verifyAssets({ paths, render, hydration, client, leptos, assetPrefix }) {
  await checkPublic(paths.site, render, true);
  const manifest = JSON.parse(await readFile(paths.manifest));
  const name = leptos["output-name"];
  const kinds = !client ? ["css"] : ["css", "js", "wasm"];
  assert.equal(manifest.render, render, "Wrong rendering mode in asset manifest");
  assert.equal(manifest.hydration, hydration, "Wrong hydration setting in asset manifest");
  assert.deepEqual(Object.keys(manifest.hashes).sort(), kinds);
  assert.deepEqual(Object.keys(manifest).sort(), [...kinds, "hashes", "render", "hydration"].sort());
  const pkg = await readdir(paths.pkg);
  for (const file of pkg) {
    const match = /^([a-z][a-z0-9-]*)\.([a-f0-9]{16})\.(css|js|wasm)$/.exec(file);
    assert(match && match[1] === name && kinds.includes(match[3]), "Unrecognized public bundle: " + file);
    const actual = createHash("sha256").update(await readFile(join(paths.pkg, file))).digest("hex").slice(0, 16);
    assert.equal(actual, match[2], "Fingerprint mismatch: " + file);
  }
  for (const kind of kinds) {
    const file = name + "." + manifest.hashes[kind] + "." + kind;
    assert(pkg.includes(file) && manifest[kind] === assetPrefix + file, "Invalid " + kind + " manifest entry");
  }
  if (!client) assert.equal(pkg.length, 1);
  else {
    const js = await readFile(join(paths.site, manifest.js), "utf8");
    assert(js.includes(`new URL("${manifest.wasm.split("/").pop()}",import.meta.url)`), "JS/WASM pair mismatch");
  }
  const headers = await readFile(join(paths.site, "_headers"), "utf8");
  assert(headers.includes(assetPrefix + "*\n  Cache-Control: public, max-age=31536000, immutable"));
  assert(headers.includes("/asset-manifest.json\n  Cache-Control: no-store"));
  return kinds.map(kind => manifest.hashes[kind]);
}

if (import.meta.main) console.log((await verifyAssets(await projectMetadata())).join(" "));
