// Only target/site is disposable. Never follow a generated-directory symlink.
import assert from "node:assert/strict";
import { copyFile, cp, lstat, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { projectMetadata } from "./project-metadata.mjs";

export async function checkDirectory(path) {
  try { assert((await lstat(path)).isDirectory(), `Expected a directory, not a link: ${path}`); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}

export async function checkPublic(directory, render, generated = false, prefix = "") {
  assert((await lstat(directory)).isDirectory(), "Public asset root must be a regular directory");
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    assert(entry.isDirectory() || entry.isFile(), "Invalid public asset: " + path);
    assert(!entry.name.startsWith(".") && !/[\\%?#\x00-\x1f]/.test(entry.name), "Non-public name: " + path);
    assert(!/^(api|realtime|functions|_server|_worker\.js|_routes\.json|_redirects)(\/|$)/i.test(path), "Reserved public path: " + path);
    if (!generated) assert(!/^(pkg|asset-manifest\.json)(\/|$)/i.test(path), "Generated path: " + path);
    assert(!/\.(?:map|pem|key|p12|pfx|toml|sqlite3?|sql|html?)$/i.test(path), "Unsupported public file: " + path);
    if (render === "no-js") assert(!/\.(?:[cm]?js|wasm)$/i.test(path), "Client code in no-js build: " + path);
    if (entry.isDirectory()) await checkPublic(join(directory, entry.name), render, generated, path + "/");
  }
}

export async function prepareSite({ render, paths, leptos }, action) {
  for (const path of ["target", "build", paths.site, paths.pkg]) await checkDirectory(path);
  await checkPublic("assets", render);
  if (action === "prepare") {
    await rm(paths.site, { recursive: true, force: true });
    if (render === "no-js") {
      await cp("assets", paths.site, { recursive: true, errorOnExist: true, force: false });
      await mkdir(paths.pkg);
      await copyFile("style/main.css", join(paths.pkg, leptos["output-name"] + ".css"));
    }
  } else assert.equal(action, "check");
}

if (import.meta.main) await prepareSite(await projectMetadata(), process.argv[2]);
