#!/usr/bin/env bun

import { isDeepStrictEqual } from "node:util";
import { validDatabaseId, validName, workersTemplate } from "./cloudflare-config.mjs";
import { chmod, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function requireIdentity(label, value) {
  if (!validName(value)) {
    throw new Error(`${label} must be 1-63 lowercase letters, digits, or interior hyphens`);
  }
}

function requireDatabaseId(value) {
  if (!validDatabaseId(value)) {
    throw new Error("database id must be a non-placeholder lowercase canonical UUID");
  }
}

function replaceUniqueLine(source, pattern, replacement, label) {
  const matches = source.match(pattern);
  if (matches?.length !== 1) {
    throw new Error(`tracked wrangler.toml must contain exactly one ${label} line`);
  }
  return source.replace(pattern, replacement);
}

export function renderProductionConfig(source, { workerName, databaseName, databaseId, previewDatabaseId }) {
  requireIdentity("worker name", workerName);
  requireIdentity("database name", databaseName);
  requireDatabaseId(databaseId);
  requireDatabaseId(previewDatabaseId);
  if (previewDatabaseId === databaseId) throw new Error("Preview and production must use distinct D1 databases");

  const expected = workersTemplate(source);
  let output = source;
  output = replaceUniqueLine(output, /^name = "[^"]+"$/gm, `name = "${workerName}"`, "Worker name");
  output = replaceUniqueLine(output, /^database_name = "[^"]+"$/gm, `database_name = "${databaseName}"`, "D1 database name");
  output = replaceUniqueLine(output, /^database_id = "[^"]+"$/gm, `database_id = "${databaseId}"`, "D1 database id");
  output = replaceUniqueLine(output, /^preview_database_id = "[^"]+"$/gm, `preview_database_id = "${previewDatabaseId}"`, "D1 preview database id");
  // Keep comments and formatting, but prove the edits landed in the right tables.
  expected.name = workerName;
  Object.assign(expected.d1_databases[0], {
    database_name: databaseName, database_id: databaseId, preview_database_id: previewDatabaseId,
  });
  if (!isDeepStrictEqual(Bun.TOML.parse(output), expected)) {
    throw new Error("Production identity substitution changed other settings");
  }
  return output;
}

function parseArguments(args) {
  const values = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!["--worker", "--database", "--database-id", "--preview-database-id"].includes(flag) || value === undefined || values.has(flag)) {
      throw new Error("usage: bun scripts/write-production-config.mjs --worker <name> --database <name> --database-id <uuid> --preview-database-id <uuid>");
    }
    values.set(flag, value);
  }
  if (values.size !== 4) {
    throw new Error("usage: bun scripts/write-production-config.mjs --worker <name> --database <name> --database-id <uuid> --preview-database-id <uuid>");
  }
  return {
    workerName: values.get("--worker"),
    databaseName: values.get("--database"),
    databaseId: values.get("--database-id"),
    previewDatabaseId: values.get("--preview-database-id"),
  };
}

export async function writeProductionConfig(root, identity) {
  const sourcePath = join(root, "wrangler.toml");
  const outputPath = join(root, "wrangler.production.toml");
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  const source = await readFile(sourcePath, "utf8");
  const output = renderProductionConfig(source, identity);

  let ownsTemporary = false;
  try {
    const temporary = await open(temporaryPath, "wx", 0o600);
    ownsTemporary = true;
    try {
      await temporary.writeFile(output, "utf8");
    } finally {
      await temporary.close();
    }
    await rename(temporaryPath, outputPath);
    ownsTemporary = false;
    await chmod(outputPath, 0o600);
  } catch (error) {
    if (ownsTemporary) {
      try { await unlink(temporaryPath); }
      catch (cleanupError) { throw new AggregateError([error, cleanupError], "Production config write and temporary cleanup failed", { cause: error }); }
    }
    throw error;
  }
}

async function main() {
  const root = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
  await writeProductionConfig(root, parseArguments(process.argv.slice(2)));
  console.log("[production-config] wrote ignored wrangler.production.toml from the tracked Workers SSR template");
}

if (import.meta.main) {
  await main();
}
