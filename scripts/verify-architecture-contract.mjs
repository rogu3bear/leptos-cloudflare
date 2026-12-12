#!/usr/bin/env bun

import { readTemplates } from "./cloudflare-config.mjs";
import { projectMetadata } from "./project-metadata.mjs";

const { cargo, leptos, referenceSite } = await projectMetadata();
const { workers } = await readTemplates(process.cwd());
function require(condition, message) {
  if (!condition) throw new Error(message);
}
require(cargo.features?.ssr?.includes("leptos/ssr"), "SSR must remain enabled through the ssr feature");
require(cargo.features?.hydrate?.includes("leptos/hydrate"), "hydration must remain enabled through the hydrate feature");
require(!Object.values(cargo.features ?? {}).flat().includes("leptos/csr"), "pure CSR requires a separate runtime contract");
require(leptos["bin-features"]?.includes("ssr") && leptos["lib-features"]?.includes("hydrate"), "Leptos build must retain the SSR/hydration split");
require(workers.assets.directory.replace(/^\.\//, "") === leptos["site-root"], "Workers Assets must bind the Leptos site root");
if (referenceSite) await import("./verify-field-guide.mjs");
console.log("[verify-architecture-contract] SSR/hydration and Worker/Assets ownership passed");
