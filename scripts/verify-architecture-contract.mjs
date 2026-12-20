#!/usr/bin/env bun

import { readTemplates } from "./cloudflare-config.mjs";
import { projectMetadata } from "./project-metadata.mjs";

const { cargo, leptos, render } = await projectMetadata();
const { workers } = await readTemplates(process.cwd());
function require(condition, message) {
  if (!condition) throw new Error(message);
}
require(cargo.features?.ssr?.includes("leptos/ssr"), "SSR must remain enabled through the ssr feature");
require(cargo.features?.hydrate?.includes("leptos/hydrate"), "hydration must remain enabled through the hydrate feature");
require(cargo.features?.csr?.includes("leptos/csr"), "CSR feature missing");
for (const feature of ["csr-shell", "no-js"]) {
  require(cargo.features[feature]?.includes("ssr"), feature + " requires the server runtime");
}
require(leptos["bin-features"]?.includes("ssr"), "Worker must retain server support");
require(workers.assets.directory.replace(/^\.\//, "") === leptos["site-root"], "Workers Assets must bind the Leptos site root");
console.log(`[architecture] ${render}, Worker, Pages and Assets contracts passed`);
