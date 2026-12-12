// Parse the templates before generating a preview or substituting provider identity.
// Comments and values in unrelated TOML tables cannot satisfy a binding check.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const placeholderId = "00000000-0000-0000-0000-000000000000";
export const validName = value => typeof value === "string" && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);
export const validDatabaseId = value => typeof value === "string" && value !== placeholderId
  && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

function checkTemplate(config, pages, captureOutgoing = false) {
  const label = pages ? "Pages" : "Workers";
  const date = config.compatibility_date;
  assert(typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date,
    `${label} requires a valid compatibility_date`);
  // Only transition-document capture runs the outgoing site's own runtime.
  if (!captureOutgoing) {
    const expected = process.env.EXPECTED_COMPATIBILITY_DATE ?? "2026-12-08";
    assert(date === expected, `${label} compatibility_date must be ${expected}`);
  }
  assert(validName(config.name), `Invalid ${label} name`);
  assert(!["account_id", "route", "routes", "env"].some(key => Object.hasOwn(config, key)),
    `${label} template contains bound provider routing or environment`);
  const db = config.d1_databases?.[0];
  assert(Array.isArray(config.d1_databases) && config.d1_databases.length === 1 && db?.binding === "DB"
    && validName(db.database_name) && db.migrations_dir === (pages ? "../migrations" : "migrations"),
    `${label} requires one DB binding and the expected migrations directory`);
  assert(db.database_id === placeholderId && db.preview_database_id === placeholderId,
    `${label} has a bound provider identity or missing placeholder D1 IDs`);
  assert(Object.keys(db).every(key => ["binding", "database_name", "database_id", "preview_database_id", "migrations_dir"].includes(key)),
    `Reconcile customized ${label} D1 binding before release`);
}

export function workersTemplate(source, { captureOutgoing = false } = {}) {
  const config = Bun.TOML.parse(source);
  checkTemplate(config, false, captureOutgoing);
  assert(config.main === "build/_worker.js" && config.build?.command === "bash ./scripts/build-edge.sh"
    && !Object.hasOwn(config, "pages_build_output_dir"), "Workers must build and serve the generated entry");
  assert(config.assets?.binding === "ASSETS" && config.assets.directory === "./target/site"
    && (config.assets.base_path ?? "/") === "/" && (config.assets.run_worker_first ?? false) === false
    && (config.assets.not_found_handling ?? "none") === "none",
    "Workers must serve ASSETS at the root before falling through to SSR");
  const { enabled, logs, traces } = config.observability ?? {};
  assert(enabled === true && logs?.enabled === true && logs.invocation_logs === true && logs.head_sampling_rate === 0.1
    && traces?.enabled === true && traces.head_sampling_rate === 0.01, "Workers sampled invocation logs or traces changed");
  return config;
}

export function pagesTemplate(source) {
  const config = Bun.TOML.parse(source);
  checkTemplate(config, true);
  assert(config.pages_build_output_dir === "../target/pages"
    && Object.keys(config).every(key => ["name", "pages_build_output_dir", "compatibility_date", "d1_databases"].includes(key)),
    "Reconcile customized Pages template before release");
  return config;
}

export async function readTemplates(root) {
  const workers = workersTemplate(await readFile(join(root, "wrangler.toml"), "utf8"));
  const pages = pagesTemplate(await readFile(join(root, "pages/wrangler.toml"), "utf8"));
  assert(workers.name === pages.name && workers.d1_databases[0].database_name === pages.d1_databases[0].database_name,
    "Workers and Pages must agree on local application and D1 names");
  return { workers, pages };
}

if (import.meta.main) {
  const root = process.argv[2] ?? process.cwd();
  const { workers } = await readTemplates(root);
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const pack = Bun.TOML.parse(await readFile(join(root, ".cfctl/operations/d1-migrations.toml"), "utf8"));
  assert.equal(pack.operation?.[0]?.wrangler_version, pkg.devDependencies.wrangler, "Migration operation and local Wrangler pin disagree");
  console.log(`[ok] Workers and Pages use ${workers.compatibility_date}, placeholder D1 IDs and the pinned migration tool`);
}
