#!/usr/bin/env bun
// Add the Rust/UI demo to a copy of the template. Run from the project root.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const files = join(import.meta.dir, "files");
const targets = { "ui": "src/ui", "demo.rs": "src/demo.rs", "tailwind.css": "style/tailwind.css" };
const edits = [
  ["Cargo.toml", 'leptos_router = { version = "0.8" }\n', `leptos_router = { version = "0.8" }
leptos_ui = "0.3.22"
icons = { version = "0.19.0", features = ["leptos"] }
strum = { version = "0.28", features = ["derive"] }
tw_merge = { version = "0.1.22", features = ["variant"] }
`],
  ["Cargo.toml", 'style-file = "style/main.css"\n', 'tailwind-input-file = "style/tailwind.css"\n'],
  ["src/lib.rs", "mod asset_hashes;\n", "mod asset_hashes;\nmod demo;\n"],
  ["src/lib.rs", "mod telemetry;\n", "mod telemetry;\nmod ui;\n"],
  ["src/app.rs", '<Route path=StaticSegment("") view=Home/>\n', `<Route path=StaticSegment("") view=Home/>
                    <Route path=StaticSegment("ui") view=crate::demo::Demo/>
`],
];

// Check everything before the first write, so a refusal changes nothing.
for (const target of Object.values(targets)) assert(!existsSync(target), `${target} already exists`);
const contents = {};
for (const [path, before, after] of edits) {
  contents[path] ??= await readFile(path, "utf8");
  assert.equal(contents[path].split(before).length, 2, `Expected one match in ${path}: ${before.trim()}`);
  contents[path] = contents[path].replace(before, () => after);
}
for (const [path, content] of Object.entries(contents)) await writeFile(path, content);
for (const [source, target] of Object.entries(targets)) await cp(join(files, source), target, { recursive: true });
console.log("[rust-ui] Demo added at /ui. Next, lock the new crates and test, as the README shows.");
