import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { validateBuild } from "../../scripts/build-provenance.mjs";

export function checkPair(control, demo) {
  const [, revision] = /^([a-f0-9]{40}) control$/.exec(control.trim()) ?? [];
  assert(revision, "First directory must be a prepared control");
  assert.equal(demo.trim(), revision + " demo", "Expected a demo from the same starter revision");
  return revision;
}

export function uploadSizes(log) {
  const lines = stripVTControlCharacters(log).split(/\r?\n/).map(line => line.trim());
  const records = lines.filter(line => line.startsWith("Total Upload:") || line === "--dry-run: exiting now.");
  assert.equal(records.length, 2, "Expected one complete Wrangler dry run");
  assert.equal(records[1], "--dry-run: exiting now.", "Missing Wrangler completion after upload size");
  const match = /^Total Upload: (\d+(?:\.\d+)?) KiB \/ gzip: (\d+(?:\.\d+)?) KiB$/.exec(records[0]);
  assert(match, "Bad upload figures");
  const [workerKiB, workerGzipKiB] = match.slice(1).map(Number);
  assert([workerKiB, workerGzipKiB].every(n => Number.isFinite(n) && n > 0), "Bad upload figures");
  return { workerKiB, workerGzipKiB };
}

export async function sizes(root) {
  const build = await validateBuild(root);
  const measured = JSON.parse(await readFile(join(root, "var/upload-build.json"), "utf8"));
  assert.deepEqual(build, measured, "Build changed since the dry run. Repeat the comparison.");
  const result = uploadSizes(await readFile(join(root, "var/upload.log"), "utf8"));
  const site = join(root, "target/site");
  const manifest = JSON.parse(await readFile(join(site, "asset-manifest.json"), "utf8"));
  for (const kind of ["js", "wasm", "css"]) {
    const asset = manifest[kind];
    assert.match(asset, /^\/pkg\/[a-z0-9-]+\.[a-f0-9]{16}\.(js|wasm|css)$/);
    assert(asset.endsWith("." + kind));
    result[kind + "Bytes"] = (await stat(join(site, asset.slice(1)))).size;
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const paths = process.argv.slice(2);
  if (!paths.length) {
    console.log(await sizes(process.cwd()));
  } else {
    assert.equal(paths.length, 2, "Pass the control and demo directories, in that order");
    const sources = await Promise.all(paths.map(path => readFile(join(path, "var/rust-ui-source"), "utf8")));
    console.log("Starter revision", checkPair(...sources));
    const [control, demo] = await Promise.all(paths.map(sizes));
    console.table(Object.keys(control).map(metric => ({
      metric, control: control[metric], demo: demo[metric],
      change: Number((demo[metric] - control[metric]).toFixed(2)),
    })));
  }
}
