#!/usr/bin/env bun

// Package an already verified edge build without changing the Workers output.
import { checkPublic } from "./site.mjs";
import { workerEntry } from "./worker-entry.mjs";
import { projectMetadata } from "./project-metadata.mjs";
import { cp, lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Usage: bun scripts/package-pages.mjs <empty-output-directory>");
const project = await projectMetadata();
const root = await realpath(project.root);
const site = await realpath(project.paths.site);
const target = await realpath("target");
const destination = resolve(output);
const within = (child, parent) => child === parent || (relative(parent, child) !== "" && !relative(parent, child).startsWith(`..${sep}`) && relative(parent, child) !== ".." && !relative(parent, child).startsWith(sep));

// Resolve existing ancestors before creating anything. A lexical target can be
// redirected by a symlink; judge its actual destination, not its spelling.
async function canonicalDestination(path) {
  let cursor = path;
  const remaining = [];
  while (true) {
    try { return resolve(await realpath(cursor), ...remaining); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      const parent = dirname(cursor);
      if (parent === cursor) throw error;
      remaining.unshift(basename(cursor));
      cursor = parent;
    }
  }
}
function validateDestination(actual) {
  if (within(actual, site) || within(site, actual) || within(root, actual)) {
    throw new Error("Pages output must not overlap the source asset directory or project root");
  }
  // Within this checkout, only generated target output is an admissible sink.
  if (within(actual, root) && !within(actual, target)) {
    throw new Error("Pages output inside the project must be under target");
  }
  // A target symlink into another source path does not create output authority.
  if (within(target, root) && target !== join(root, "target")) {
    throw new Error("target resolves into a protected source location");
  }
}
const actualDestination = await canonicalDestination(destination);
const temporaryRoot = await realpath(tmpdir());
const lexicalTemporaryRoot = resolve(tmpdir());
const expectedDestination = within(destination, lexicalTemporaryRoot)
  ? resolve(temporaryRoot, relative(lexicalTemporaryRoot, destination))
  : destination;
if (actualDestination !== expectedDestination) throw new Error("Pages output must not traverse a symlink");
if (target !== join(root, "target") || site !== join(target, "site")) throw new Error("Pages build inputs must not traverse a target or site symlink");
if (!within(actualDestination, target) && !within(actualDestination, temporaryRoot)) {
  throw new Error("Pages output must be under the project target directory or the system temporary directory");
}
validateDestination(actualDestination);

const reserved = new Set(["_worker.js", "_server", "functions", "_routes.json"]);
const metadata = new Set(["_headers", "_redirects"]);
const assets = [];
async function collectAssets(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (!prefix && reserved.has(entry.name)) throw new Error(`Pages source assets contain reserved ${entry.name}`);
    if (entry.isSymbolicLink()) throw new Error(`Pages source assets contain symlink: ${name}`);
    if (entry.isDirectory()) await collectAssets(join(directory, entry.name), name);
    else if (entry.isFile() && !(!prefix && metadata.has(entry.name))) assets.push(`/${name}`);
    else if (!entry.isFile()) throw new Error(`Pages source asset is not a regular file: ${name}`);
  }
}
await collectAssets(site);
await checkPublic(site, project.render, true);
const manifest = JSON.parse(await readFile(project.paths.manifest, "utf8"));
if (manifest.render !== project.render || manifest.hydration !== project.hydration) {
  throw new Error("Render or hydration settings changed. Rebuild the Worker and site before packaging.");
}
const protectedShim = workerEntry({
  serverModule: "./functions/index.js",
  assetPrefix: project.assetPrefix,
  assetPaths: assets.sort(),
  blockServerModules: true,
  aliases: project.aliases,
});
for (const file of ["build/index.js", "build/index_bg.wasm"]) {
  if (!(await lstat(file)).isFile() || await realpath(file) !== join(root, file)) {
    throw new Error("Expected a regular Worker module: " + file);
  }
}
await mkdir(destination, { recursive: true });
if (await realpath(destination) !== actualDestination) throw new Error("Pages output path changed during preparation");
if ((await readdir(destination)).length) throw new Error("Pages output directory must be empty");
for (const child of await readdir(site)) {
  await cp(join(site, child), join(destination, child), { recursive: true, errorOnExist: true, force: false });
}
// Wrangler excludes the root functions directory from the static upload map.
// Advanced mode still bundles imports from it into the Worker module graph.
const workerDir = join(destination, "functions");
await mkdir(workerDir);
await writeFile(join(destination, "_worker.js"), protectedShim, { flag: "wx" });
await cp("build/index.js", join(workerDir, "index.js"), { errorOnExist: true, force: false });
await cp("build/index_bg.wasm", join(workerDir, "index_bg.wasm"), { errorOnExist: true, force: false });
console.log(`[package-pages] Pages advanced-mode output: ${destination}`);
