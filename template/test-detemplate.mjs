import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "app-cutover-"));
const read = path => readFileSync(join(dir, path), "utf8");
const write = (path, text) => writeFileSync(join(dir, path), text);
const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
const commit = () => {
  git("add", "-A");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Snapshot");
};
const run = (args, ok = true) => {
  const result = spawnSync(process.execPath, ["template/detemplate.mjs", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status === 0, ok, result.stderr + result.stdout);
  return result.stdout;
};
const apply = ["--apply"];
try {
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  for (const file of tracked) {
    if (!/^(?:template\/|src\/|scripts\/|migrations\/|assets\/|style\/|pages\/|\.cfctl\/|\.cargo\/|\.gitignore$|Cargo\.|bun.lock$|package.json$|wrangler.toml$|file-limits.json$|README\.md$)/.test(file)) continue;
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    assert(lstatSync(file).isFile(), "Expected regular tracked source: " + file);
    copyFileSync(file, join(dir, file));
  }
  git("init", "-q");
  const sample = read("template/sample.rs");
  const custom = read("src/app.rs").replace('env!("CARGO_PKG_NAME")', '"A real app"');
  write("src/app.rs", custom);
  write("src/owned.rs", "// application code\n");
  const migrations = tracked.filter(path => path.startsWith("migrations/")).map(path => [path, read(path)]);
  if (process.argv.includes("--build")) {
    execFileSync("bash", ["scripts/init.sh", "cutover-app"], { cwd: dir, stdio: "inherit" });
    assert.match(read("Cargo.toml"), /name = "cutover-app"/);
  }
  commit();
  const status = () => git("status", "--porcelain");
  assert.match(run([]), /Dry run/);
  assert.equal(status(), "");
  run(["--force"], false);
  write("template/sample.rs", sample + "// user edit\n");
  run(apply, false);
  commit();
  run(apply, false);
  assert.equal(status(), "");
  write("template/sample.rs", sample);
  commit();
  write("template/user.txt", "private\n");
  run([], false);
  rmSync(join(dir, "template/user.txt"));
  rmSync(join(dir, "template/sample.rs"));
  symlinkSync("../src/app.rs", join(dir, "template/sample.rs"));
  run([], false);
  rmSync(join(dir, "template/sample.rs"));
  write("template/sample.rs", sample);
  write("src/app.rs", custom + "// crate::sample::Custom\n");
  run([], false);
  write("src/app.rs", custom.replace("        <crate::sample::TaskForm/>\n", ""));
  assert(!run([]).includes("edit   src/app.rs"));
  write("src/app.rs", custom);
  const before = read("Cargo.toml");
  const originalReadme = existsSync(join(dir, "README.md")) ? read("README.md") : null;
  if (originalReadme) {
    write("README.md", "Owned by the application.\n");
    commit();
    assert(!run([]).includes("edit   README.md"));
    write("README.md", originalReadme);
    commit();
  }
  run(apply);
  assert.equal(git("diff", "--cached", "--stat"), "");
  assert.equal(read("Cargo.toml"), before);
  if (originalReadme) {
    const pins = JSON.parse(readFileSync("template/files.json", "utf8"));
    const { createHash } = await import("node:crypto");
    if (createHash("sha256").update(originalReadme).digest("hex") === pins["README.md"]) {
      assert(!read("README.md").includes("detemplate"));
      assert(read("README.md").includes("scripts/build-edge.sh"));
    } else assert.equal(read("README.md"), originalReadme);
  }
  assert.equal(read("src/app.rs"), custom.replace("        <crate::sample::TaskForm/>\n", ""));
  assert.equal(read("src/owned.rs"), "// application code\n");
  for (const [file, data] of migrations) assert.equal(read(file), data);
  assert(!existsSync(join(dir, "template/sample.rs")));
  assert(!read("src/lib.rs").includes("mod sample;"));
  assert(!read("scripts/verify.sh").includes("test-acceptance"));
  assert(!read("scripts/browser/application-check.cjs").includes("template/"));
  console.log("[cutover] preview, ownership, clean checkout, symlinks, hooks, application edits and migrations passed");
  if (process.argv.includes("--build")) {
    commit();
    symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
    symlinkSync(resolve("var"), join(dir, "var"), "dir");
    // Git ignores target/, so saving the client bundle keeps the checkout clean for build provenance.
    const history = join(dir, "target/hydration-history");
    mkdirSync(history, { recursive: true });
    const env = { ...process.env, LEPTOS_RELEASE_BASELINE: "first-release", LEPTOS_HYDRATION_HISTORY: history };
    execFileSync("bash", ["scripts/verify.sh"], { cwd: dir, stdio: "inherit", env });
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
