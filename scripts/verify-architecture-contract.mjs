#!/usr/bin/env bun

import { readTemplates } from "./cloudflare-config.mjs";
import { projectMetadata } from "./project-metadata.mjs";

const { cargo, leptos, render, hydration, client, server } = await projectMetadata();
const { workers } = await readTemplates(process.cwd());
function require(condition, message) {
  if (!condition) throw new Error(message);
}
require(cargo.features?.ssr?.includes("leptos/ssr"), "SSR must remain enabled through the ssr feature");
require(cargo.features?.hydrate?.includes("leptos/hydrate"), "hydration must remain enabled through the hydrate feature");
require(cargo.features?.csr?.includes("leptos/csr"), "CSR feature missing");
require(cargo.features[server] && (!client || cargo.features[client]), "Unknown rendering target");
for (const [feature, parent] of [["ssr-islands", "ssr-hydrate"], ["hydrate-islands", "hydrate"]]) {
  require(cargo.features[feature]?.includes(parent) && cargo.features[feature].includes("leptos/islands"),
    feature + " requires the matching hydration feature and leptos/islands");
}
for (const feature of ["csr-shell", "ssr-hydrate", "no-js"]) {
  require(cargo.features[feature]?.includes("ssr"), feature + " requires the server runtime");
}
require(leptos["bin-features"]?.includes("ssr"), "Worker must retain server support");
require(workers.assets.directory.replace(/^\.\//, "") === leptos["site-root"], "Workers Assets must bind the Leptos site root");
console.log(`[architecture] ${render}/${hydration}, Worker, Pages and Assets contracts passed`);
