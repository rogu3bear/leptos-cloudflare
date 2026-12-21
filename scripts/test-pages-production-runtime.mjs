#!/usr/bin/env bun
import { strict as assert } from "node:assert";
import { readFile, writeFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fixtureIdentity } from "./test-pages-production.mjs";
import { preparePagesRelease, readBundleMetadata } from "./prepare-pages-release.mjs";
import { verifyReleaseFiles } from "./verify-pages-release.mjs";
import { withLocalPreview, fetchBoundary } from "./local-preview.mjs";
import { testBodyLimit } from "./test-body-limit.mjs";
import { qualifyBrowser } from "./test-browser.mjs";
import { projectMetadata } from "./project-metadata.mjs";
import { sample, assertDocument, testApplication } from "./test-document.mjs";
const root = process.cwd();
const project = await projectMetadata(root);
const documentPath = process.env.LEPTOS_BOUNDARY_DOCUMENT_PATH ?? "/";
assert.ok(documentPath.startsWith("/") && !documentPath.startsWith("//"));
const output = join(root, "target", `pages-release-test-${randomUUID()}`);
let owned = false;
try {
  const manifest = await preparePagesRelease(root, output, fixtureIdentity);
  owned = true;
  assert.deepEqual(await verifyReleaseFiles(output), manifest);
  assert.equal((await stat(join(output, "wrangler.toml"))).mode & 0o777, 0o600);
  assert.equal((await stat(output)).mode & 0o777, 0o700);
  await assert.rejects(preparePagesRelease(root, output, fixtureIdentity), { code: "EEXIST" });
  const configPath = join(output, "wrangler.toml");
  const config = await readFile(configPath, "utf8");
  await writeFile(configPath, config + "\n# changed after qualification\n");
  await assert.rejects(verifyReleaseFiles(output), /files changed/);
  await writeFile(configPath, config);
  for (const environment of ["production", "preview"]) {
    const metadata = await readBundleMetadata(join(output, `${environment}.bundle`));
    assert.equal(metadata.bindings.find((binding) => binding.name === "DB").id, fixtureIdentity[`${environment}Database`].id);
  }
  await withLocalPreview({ root, pages: true, migrate: true, readyPath: documentPath, pagesReleaseDirectory: output }, async (origin, store) => {
    const response = await fetchBoundary(`${origin}${documentPath}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assertDocument(response, html, project);
    for (const path of ["/_server/index_bg.wasm", "/functions/index_bg.wasm", "/pkg/%2f..%2f_server/index_bg.wasm", "/pkg/%2f..%2ffunctions/index_bg.wasm"]) {
      const denied = await fetchBoundary(`${origin}${path}`);
      assert.equal(denied.status, 404);
      // A 404 from SSR or ASSETS would look the same by status alone.
      assert.equal(await denied.text(), "Not found.", `${path} was not answered by the private-module denial`);
      assert.equal(denied.headers.has("set-cookie"), false);
    }
    await testBodyLimit(origin, { sample });
    await testApplication(origin, store);
  });
  await qualifyBrowser("pages", output);
  assert.deepEqual(await verifyReleaseFiles(output), manifest, "local qualification must not change release files");
  console.log(`[pages-production] ${project.render}/${project.hydration}, local bundles, migrations and private modules passed`);
} finally {
  if (owned) await rm(output, { recursive: true, force: true });
}
