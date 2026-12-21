#!/usr/bin/env bun
import { strict as assert } from "node:assert";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = process.cwd();
const fixture = await mkdtemp(join(tmpdir(), "leptos-pages-package-"));
const env = { ...process.env, LEPTOS_RENDER_MODE: "ssr", LEPTOS_HYDRATION: "full" };
const run = (output) => Bun.spawnSync([process.execPath, resolve(root, "scripts/package-pages.mjs"), output], { cwd: fixture, env, stdout: "pipe", stderr: "pipe" });
try {
  await mkdir(join(fixture, "build"));
  await mkdir(join(fixture, "target/site/pkg"), { recursive: true });
  const cargo = await readFile(join(root, "Cargo.toml"), "utf8");
  const metadata = cargo.replace(/\[package\.metadata\.leptos-cf\][\s\S]*$/, "");
  await writeFile(join(fixture, "Cargo.toml"), metadata +
    '[package.metadata.leptos-cf]\nrender = "ssr"\nhydration = "full"\n[package.metadata.leptos-cf.aliases]\n"/api/retired" = "/api/current"\n');
  await writeFile(join(fixture, "build/index.js"), 'import wasm from "./index_bg.wasm"; export default wasm;');
  await writeFile(join(fixture, "build/index_bg.wasm"), "wasm fixture");
  await writeFile(join(fixture, "target/site/pkg/app.js"), "asset fixture");
  await writeFile(join(fixture, "target/site/logo.svg"), "adopter logo");
  const manifest = join(fixture, "target/site/asset-manifest.json");
  const settings = { render: "ssr", hydration: "full" };
  await writeFile(manifest, JSON.stringify(settings));
  const shim = Bun.spawnSync([process.execPath, join(root, "scripts/write-worker-shim.mjs")], { cwd: fixture, stderr: "pipe" });
  assert.equal(shim.exitCode, 0, new TextDecoder().decode(shim.stderr));
  const output = join(fixture, "target/output");
  let result = run(output);
  assert.equal(result.exitCode, 0, new TextDecoder().decode(result.stderr));
  for (const path of [join(fixture, "build/_worker.js"), join(output, "_worker.js")]) {
    assert((await readFile(path, "utf8")).includes('"/api/retired":"/api/current"'));
  }
  for (const stale of [{ render: "ssr", hydration: "islands" }, { render: "csr", hydration: "none" }]) {
    await writeFile(manifest, JSON.stringify(stale));
    const failed = run(join(fixture, "target/stale"));
    assert.notEqual(failed.exitCode, 0);
    assert.match(new TextDecoder().decode(failed.stderr), /settings changed/);
    await assert.rejects(stat(join(fixture, "target/stale")), { code: "ENOENT" });
  }
  await writeFile(manifest, JSON.stringify(settings));
  await writeFile(join(fixture, "target/site/.dev.vars"), "fixture");
  assert.notEqual(run(join(fixture, "target/hidden")).exitCode, 0);
  await rm(join(fixture, "target/site/.dev.vars"));
  const module = join(fixture, "build/index_bg.wasm");
  await rm(module);
  await symlink(join(fixture, "Cargo.toml"), module);
  assert.notEqual(run(join(fixture, "target/linked-worker")).exitCode, 0);
  await rm(module);
  await writeFile(module, "wasm fixture");
  // The Pages entry must carry the private-module denial and the real asset inventory.
  const workersEntry = await readFile(join(fixture, "build/_worker.js"), "utf8");
  const pagesEntry = await readFile(join(output, "_worker.js"), "utf8");
  assert(workersEntry.includes('"assetPaths":null') && workersEntry.includes('"blockServerModules":false'));
  assert(pagesEntry.includes('"blockServerModules":true'), "Pages entry lost the private-module denial");
  assert(pagesEntry.includes('"assetPaths":["/asset-manifest.json","/logo.svg","/pkg/app.js"]'), "Pages entry lost its asset inventory");
  assert(pagesEntry.includes('from "./functions/index.js"'));
  assert.equal(await readFile(join(output, "functions/index_bg.wasm"), "utf8"), "wasm fixture");
  assert.equal(await readFile(join(output, "pkg/app.js"), "utf8"), "asset fixture");
  assert.equal(await readFile(join(output, "logo.svg"), "utf8"), "adopter logo");
  result = run(output);
  assert.notEqual(result.exitCode, 0);
  assert.equal(await readFile(join(output, "pkg/app.js"), "utf8"), "asset fixture");
  await writeFile(join(fixture, "target/site/_routes.json"), '{"version":1,"include":["/*"],"exclude":["/_server/*"]}');
  result = run(join(fixture, "target/routes-output"));
  assert.notEqual(result.exitCode, 0, "route exclusions must not bypass the Pages module guard");
  assert.match(new TextDecoder().decode(result.stderr), /reserved _routes\.json/);
  await rm(join(fixture, "target/site/_routes.json"));
  for (const name of ["_worker.js", "_server", "functions"]) {
    await writeFile(join(fixture, "target/site", name), "unowned bytes");
    result = run(join(fixture, `target/reserved-${name}`));
    assert.notEqual(result.exitCode, 0, `reserved ${name} must be rejected`);
    assert.equal(await readFile(join(fixture, "target/site", name), "utf8"), "unowned bytes");
    await rm(join(fixture, "target/site", name));
  }
  await symlink(join(fixture, "target/site"), join(fixture, "target/site-alias"));
  result = run(join(fixture, "target/site-alias/new-output"));
  assert.notEqual(result.exitCode, 0, "output symlink ancestor must not point into assets");
  await assert.rejects(stat(join(fixture, "target/site/new-output")), { code: "ENOENT" });
  await mkdir(join(fixture, "target/site/empty"));
  await symlink(join(fixture, "target/site/empty"), join(fixture, "target/output-link"));
  result = run(join(fixture, "target/output-link"));
  assert.notEqual(result.exitCode, 0, "an empty destination symlink into assets must be rejected");
  assert.deepEqual(await readdir(join(fixture, "target/site/empty")), []);
  await mkdir(join(fixture, "protected"));
  await symlink(join(fixture, "protected"), join(fixture, "target/protected-alias"));
  result = run(join(fixture, "target/protected-alias/new-output"));
  assert.notEqual(result.exitCode, 0, "output symlink ancestor must not point into source");
  await assert.rejects(stat(join(fixture, "protected/new-output")), { code: "ENOENT" });
  await symlink(join(fixture, "target/site/pkg/app.js"), join(fixture, "target/site/alias.js"));
  result = run(join(fixture, "target/symlink-source-output"));
  assert.notEqual(result.exitCode, 0, "asset symlinks must be rejected");
  assert.equal(await readFile(join(fixture, "target/site/pkg/app.js"), "utf8"), "asset fixture");
  console.log("[pages-package] asset routing, reserved names, symlink and output safety checks passed");
} finally {
  await rm(fixture, { recursive: true, force: true });
}
