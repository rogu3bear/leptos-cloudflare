import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderPlan, selectPlan } from "./render-plan.mjs";

export function apiAliases(value = {}) {
  const endpoint = /^\/api\/[a-zA-Z_][a-zA-Z0-9_-]{0,127}$/;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an API alias table");
  for (const [from, to] of Object.entries(value)) {
    if (typeof to !== "string" || !endpoint.test(from) || !endpoint.test(to) || Object.hasOwn(value, to)) {
      throw new Error("Aliases must map one literal /api/ endpoint directly to an active endpoint");
    }
  }
  return value;
}

export async function projectMetadata(root = process.cwd(), { captureOutgoing = false, overrides = true } = {}) {
  if (typeof globalThis.Bun?.TOML?.parse !== "function") {
    throw new Error("Bun with TOML.parse support is required; the verified toolchain uses Bun 1.3.14");
  }
  const cargo = Bun.TOML.parse(await readFile(join(root, "Cargo.toml"), "utf8"));
  const leptos = cargo.package?.metadata?.leptos;
  const config = cargo.package?.metadata?.["leptos-cf"];
  const aliases = apiAliases(config?.aliases);
  const legacy = captureOutgoing && typeof config?.["reference-site"] === "boolean";
  const configured = renderPlan(config?.render ?? (legacy ? "hydrate" : undefined), config?.hydration);
  const plan = captureOutgoing || !overrides ? configured
    : selectPlan(configured, process.env.LEPTOS_RENDER_MODE, process.env.LEPTOS_HYDRATION);
  if (!leptos) throw new Error("Missing package.metadata.leptos");
  if (!/^[a-z][a-z0-9-]*$/.test(leptos["output-name"])) {
    throw new Error("Leptos output-name must contain lowercase letters, digits, and hyphens");
  }
  if (leptos["site-root"] !== "target/site" || leptos["site-pkg-dir"] !== "pkg") {
    throw new Error("The edge runtime requires site-root target/site and site-pkg-dir pkg; routing and asset headers share this contract");
  }
  root = resolve(root);
  const assetPrefix = `/${leptos["site-pkg-dir"].replace(/^\/+|\/+$/g, "")}/`;
  const site = resolve(root, leptos["site-root"]);
  return { root, cargo, leptos, ...plan, aliases, assetPrefix, paths: {
    site, pkg: resolve(site, leptos["site-pkg-dir"]),
    manifest: join(site, "asset-manifest.json"),
    worker: join(root, "build"),
  } };
}

if (import.meta.main) {
  const project = await projectMetadata();
  if (process.argv[2] === "mode") console.log(project.render);
  else if (process.argv[2] === "features") console.log(project.server, project.client ?? "-");
  else throw new Error("Usage: bun scripts/project-metadata.mjs mode|features");
}
