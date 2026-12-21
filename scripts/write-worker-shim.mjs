#!/usr/bin/env bun
import { lstat, rm, writeFile } from "node:fs/promises";
import { projectMetadata } from "./project-metadata.mjs";
import { checkDirectory } from "./site.mjs";
import { workerEntry } from "./worker-entry.mjs";

const { assetPrefix, aliases } = await projectMetadata();
await checkDirectory("build");
if (!(await lstat("build/index.js")).isFile()) throw new Error("Expected a regular Worker module");
for (const file of ["build/_worker.js", "build/dispatch.mjs"]) {
  try {
    if (!(await lstat(file)).isFile()) throw new Error("Unexpected generated path: " + file);
    await rm(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
await writeFile("build/_worker.js", workerEntry({ assetPrefix, aliases }), { flag: "wx" });
console.log("[write-worker-shim] wrote build/_worker.js");
