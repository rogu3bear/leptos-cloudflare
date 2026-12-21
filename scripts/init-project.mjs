#!/usr/bin/env bun

import { access, lstat, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { renameLock, renamedPolicy } from "./adoption-lock.mjs";
import { pagesTemplate, workersTemplate } from "./cloudflare-config.mjs";
import { projectMetadata } from "./project-metadata.mjs";
import { selectPlan } from "./render-plan.mjs";

const NAME = /^[a-z](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

function replaceOnce(source, before, after, label) {
  const escaped = before.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}`, "gm");
  if (Array.from(source.matchAll(pattern)).length !== 1) throw new Error(`expected exactly one ${label}; adopt this customized contract manually`);
  return source.replace(pattern, after);
}

function validateLocalDeployment(source, previous, pages) {
  const prefix = pages ? "Pages identity is customized or bound" : "project identity is already customized";
  let config;
  try {
    config = pages ? pagesTemplate(source) : workersTemplate(source);
  } catch (error) {
    throw new Error(`${prefix}; ${error.message}`, { cause: error });
  }
  if (config.name !== previous || config.d1_databases[0].database_name !== `${previous}-db`) {
    throw new Error(`${prefix}; reconcile it before adoption`);
  }
}

export async function adoptProject(root, name, render, hydration) {
  root = await realpath(root);
  if (!NAME.test(name ?? "")) throw new Error("project name must be 1–60 lowercase letters, digits, or interior hyphens, starting with a letter");
  const base = await projectMetadata(root, { overrides: false });
  const { cargo, leptos } = base;
  const selected = selectPlan(base, render, hydration);
  const previous = cargo.package.name;
  const files = { cargo: "Cargo.toml", lock: "Cargo.lock", policy: "file-limits.json", worker: "wrangler.toml", migration: ".cfctl/operations/d1-migrations.toml", pages: "pages/wrangler.toml" };
  for (const file of Object.values(files)) {
    const path = join(root, file);
    const st = await lstat(path);
    if (!st.isFile() || st.nlink !== 1 || await realpath(path) !== path) throw new Error("Unsafe adoption path: " + file);
  }
  const originals = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await readFile(join(root, file), "utf8")])));
  const operation = Bun.TOML.parse(originals.migration).operation;
  validateLocalDeployment(originals.pages, previous, true);
  if (leptos["output-name"] !== previous) throw new Error("project identity is already customized; reconcile output-name before adoption");
  validateLocalDeployment(originals.worker, previous, false);
  try {
    await access(join(root, "wrangler.production.toml"));
    throw new Error("production config exists; preserve its binding and perform a separately reviewed application cutover");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (operation?.length !== 1 || operation[0].id !== `${previous}.d1-migrations-apply`) {
    throw new Error("migration operation identity is customized; reconcile it before adoption");
  }
  const current = cargo.package.metadata["leptos-cf"];
  const sameMode = current.render === selected.render && current.hydration === selected.hydration;
  if (name === previous && sameMode) return { changed: false, name };

  const next = { ...originals };
  next.cargo = replaceOnce(next.cargo, `name = "${previous}"`, `name = "${name}"`, "package name");
  next.cargo = replaceOnce(next.cargo, `output-name = "${previous}"`, `output-name = "${name}"`, "output-name");
  if (!sameMode) {
    const modeLine = 'render = "' + selected.render + '"';
    const hydrationLine = 'hydration = "' + selected.hydration + '"';
    next.cargo = replaceOnce(next.cargo, 'render = "' + current.render + '"',
      current.hydration === undefined ? modeLine + "\n" + hydrationLine : modeLine, "render mode");
    if (current.hydration !== undefined) {
      next.cargo = replaceOnce(next.cargo, 'hydration = "' + current.hydration + '"', hydrationLine, "hydration");
    }
    const applied = Bun.TOML.parse(next.cargo).package.metadata["leptos-cf"];
    if (applied.render !== selected.render || applied.hydration !== selected.hydration) throw new Error("Render settings mismatch");
  }
  next.lock = name === previous ? originals.lock : renameLock(originals.lock, previous, name);
  next.policy = renamedPolicy(originals.policy, originals.lock, next.lock);
  const renameDeployment = (source, label) => replaceOnce(
    replaceOnce(source, `name = "${previous}"`, `name = "${name}"`, `${label} name`),
    `database_name = "${previous}-db"`, `database_name = "${name}-db"`, `${label} D1 name`,
  );
  next.worker = renameDeployment(next.worker, "Worker");
  next.pages = renameDeployment(next.pages, "Pages");
  validateLocalDeployment(next.worker, name, false);
  validateLocalDeployment(next.pages, name, true);
  next.migration = replaceOnce(next.migration, `id = "${previous}.d1-migrations-apply"`, `id = "${name}.d1-migrations-apply"`, "migration operation id");
  next.migration = next.migration
    .replace(`the ${previous} D1 migrations`, `the ${name} D1 migrations`)
    .replace(`append-only ${previous} D1 migration`, `append-only ${name} D1 migration`);
  const documents = Object.entries(files).map(([key, file]) => ({
    file: join(root, file), original: originals[key], next: next[key],
    temporary: join(root, `${file}.adopt-${process.pid}.tmp`),
  }));
  for (const document of documents) {
    if (document.file.endsWith(".json")) JSON.parse(document.next);
    else Bun.TOML.parse(document.next);
    await access(document.file, constants.W_OK);
  }
  const installed = [];
  const ownedTemporary = new Set();
  try {
    for (const document of documents) {
      await writeFile(document.temporary, document.next, { flag: "wx", mode: 0o644 });
      ownedTemporary.add(document.temporary);
    }
    for (const document of documents) {
      if (await readFile(document.file, "utf8") !== document.original) throw new Error(`concurrent edit detected in ${document.file}`);
      await rename(document.temporary, document.file);
      ownedTemporary.delete(document.temporary);
      installed.push(document);
    }
  } catch (error) {
    for (const document of installed.reverse()) {
      await writeFile(document.temporary, document.original, { flag: "wx", mode: 0o644 });
      ownedTemporary.add(document.temporary);
      await rename(document.temporary, document.file);
      ownedTemporary.delete(document.temporary);
    }
    throw error;
  } finally {
    await Promise.all([...ownedTemporary].map((file) => rm(file, { force: true })));
  }
  return { changed: true, name };
}

if (import.meta.main) {
  try {
    const [name, ...args] = process.argv.slice(2);
    const options = new Map();
    const usage = "Usage: ./scripts/init.sh <name> [--render ssr|csr|no-js] [--hydration full|islands|none]";
    if (!name || args.length % 2) throw new Error(usage);
    for (let i = 0; i < args.length; i += 2) {
      const flag = args[i];
      if (!["--render", "--hydration"].includes(flag) || options.has(flag)) throw new Error(usage);
      options.set(flag, args[i + 1]);
    }
    const result = await adoptProject(process.cwd(), name, options.get("--render"), options.get("--hydration"));
    console.log(`[init] ${result.changed ? "Adopted" : "Already using"} local project identity ${result.name}; all application code and migrations are preserved.`);
    console.log("[init] No provider resources changed. Follow docs/application.md and RELEASE.md before release.");
  } catch (error) {
    console.error(`[init] ${error.message}`);
    process.exitCode = 1;
  }
}
