// Keep this operation local and reviewable. The inventory can restrict deletion,
// never authorize a new path. The Git index and all migration files stay intact.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(process.cwd());
const git = (args, input) => execFileSync("git", args, { cwd: root, encoding: "utf8", input });
const digest = text => createHash("sha256").update(text).digest("hex");
const owned = [
  "template/sample.rs", "template/admission.mjs", "template/browser.cjs",
  "template/detemplate.mjs", "template/test-detemplate.mjs",
  "scripts/init.sh", "scripts/init-project.mjs", "scripts/test-acceptance.mjs",
];
const inventory = "template/files.json";
const hooks = {
  "src/lib.rs": '#[path = "../template/sample.rs"]\nmod sample;\n',
  "src/app.rs": "        <crate::sample::TaskForm/>\n",
  "scripts/verify.sh": "bun ./scripts/test-acceptance.mjs\nnode ./template/admission.mjs\nnode ./template/test-detemplate.mjs\n",
  "scripts/browser/application-check.cjs": "  await require('../../template/browser.cjs')({ page, interactive });\n",
};
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 1 && ["--dry-run", "--apply"].includes(args[0])),
  "Usage: node template/detemplate.mjs [--dry-run | --apply]");
const apply = args[0] === "--apply";
assert.equal(fileURLToPath(import.meta.url), resolve(root, "template/detemplate.mjs"), "Run from the project root");
assert.equal(realpathSync(git(["rev-parse", "--show-toplevel"]).trim()), root, "Expected the Git root");

function read(path) {
  assert.equal(realpathSync(path), resolve(root, path), "Refusing symlink: " + path);
  const st = lstatSync(path);
  assert(st.isFile() && st.nlink === 1 && st.size <= 1024 * 1024, "Expected a regular source file: " + path);
  const text = readFileSync(path, "utf8");
  assert(text.endsWith("\n") && !/[\r\0\uFFFD]/.test(text), "Expected LF text: " + path);
  return text;
}

function clean() {
  assert.equal(git(["status", "--porcelain", "--untracked-files=all"]), "",
    "Commit the app and review untracked files before applying. No files were changed.");
}
if (apply) clean();
const pins = JSON.parse(read(inventory));
assert.deepEqual(Object.keys(pins).sort(), [...owned, "README.md"].sort(), "Inventory differs from the fixed deletion list");
const files = [...owned, inventory];
assert.deepEqual(readdirSync("template").sort(),
  files.filter(path => path.startsWith("template/")).map(path => path.slice(9)).sort(),
  "Move additional files outside template/ before removing it");

const changes = new Map();
for (const path of files) {
  const before = read(path);
  if (path !== inventory) assert.equal(digest(before), pins[path], "Preserve customized file: " + path);
  changes.set(path, [before, ""]);
}
for (const [path, hook] of Object.entries(hooks)) {
  const before = read(path);
  if (!before.includes(hook) && path === "src/app.rs" && !before.includes("sample::")) continue;
  assert.equal(before.split(hook).length, 2, "Missing or ambiguous template hook: " + path);
  const after = before.replace(hook, "");
  assert(!after.includes("crate::sample") && !after.includes("template/sample.rs"), "Review remaining sample dependency: " + path);
  changes.set(path, [before, after]);
}

// Leave a custom README alone, even when its author kept template commands.
if (existsSync("README.md") && git(["ls-files", "--", "README.md"]).trim()) {
  const before = read("README.md");
  if (digest(before) === pins["README.md"]) {
    const name = read("Cargo.toml").match(/^name = "([a-z][a-z0-9-]*)"$/m)?.[1];
    assert(name, "Write the application README before removing a customized project");
    changes.set("README.md", [before, [
      "# " + name, "",
      "Run the local Worker with stable Rust, rustup, Bun 1.3.14 and Node.js 22.19 or later.", "",
      "```bash", "cargo install cargo-audit --locked", "./scripts/bootstrap.sh",
      "CI=1 ./scripts/wrangler.sh d1 migrations apply DB --local",
      "bash ./scripts/build-edge.sh", "./scripts/wrangler.sh dev --local --ip 127.0.0.1 --port 57581", "```", "",
      "Choose ssr, csr or no-js with LEPTOS_RENDER_MODE. For SSR set LEPTOS_HYDRATION to full, islands or none.", "",
      "[Rendering and routing](docs/rendering.md) · [Application guide](docs/application.md) · [Verification](RELEASE.md) · [Security](SECURITY.md)", "",
    ].join("\n")]);
  }
}

function lines(text, prefix) {
  return text ? text.slice(0, -1).split("\n").map(line => prefix + line + "\n").join("") : "";
}
function diff(path, [before, after]) {
  const mode = git(["ls-files", "--stage", "--", path]).split(" ")[0];
  assert(["100644", "100755"].includes(mode), "File must be tracked: " + path);
  const header = "diff --git a/" + path + " b/" + path + "\n" +
    (after ? "" : "deleted file mode " + mode + "\n") +
    "--- a/" + path + "\n+++ " + (after ? "b/" + path : "/dev/null") + "\n";
  const count = text => text.split("\n").length - 1;
  return header + "@@ -1," + count(before) + " +" + (after ? "1," + count(after) : "0,0") + " @@\n" +
    lines(before, "-") + lines(after, "+");
}
const patch = [...changes].map(([path, change]) => diff(path, change)).join("");
git(["apply", "--check", "--whitespace=nowarn", "-"], patch);
for (const [path, [, after]] of changes) console.log(after ? "edit  " : "remove", path);
if (apply) {
  clean();
  for (const [path, [before]] of changes) assert.equal(digest(read(path)), digest(before), "Concurrent edit: " + path);
  git(["apply", "--whitespace=nowarn", "-"], patch);
  console.log("Applied to the working tree only. Review git diff, then run ./scripts/verify.sh.");
} else {
  console.log("Dry run. Use --apply from a clean, committed checkout to remove the listed files.");
}
