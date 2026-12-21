#!/usr/bin/env bun

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdirSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { projectMetadata } from "./project-metadata.mjs";

function shortHash(buffer) {
  return createHash("sha256").update(buffer).digest("hex").slice(0, 16);
}

function hashedName(baseName, hash, extension) {
  return `${baseName}.${hash}.${extension}`;
}

export function fingerprintAssets(outputName, jsBuffer, wasmBuffer, cssBuffer) {
  const wasmHash = shortHash(wasmBuffer);
  const cssHash = shortHash(cssBuffer);
  const hashedWasmName = hashedName(outputName, wasmHash, "wasm");
  const hashedCssName = hashedName(outputName, cssHash, "css");
  const source = new TextDecoder().decode(jsBuffer);
  const wasmImport = /new URL\(\s*["']([^"']+\.wasm)["']\s*,\s*import\.meta\.url\s*\)/g;
  if (Array.from(source.matchAll(wasmImport)).length !== 1) {
    throw new Error("expected exactly one generated WASM import before fingerprinting JavaScript");
  }
  const rewrittenJs = source.replace(wasmImport, `new URL("${hashedWasmName}",import.meta.url)`);
  // Immutable filenames identify the bytes actually served, including the WASM
  // reference. A WASM-only change must therefore also change the JS URL.
  const jsHash = shortHash(rewrittenJs);
  return { rewrittenJs, jsHash, wasmHash, cssHash,
    hashedJsName: hashedName(outputName, jsHash, "js"), hashedWasmName, hashedCssName };
}

async function removeStaleHashedFiles(pkgDir, outputName, extension) {
  const escaped = outputName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}\\.[a-f0-9]{16}\\.${extension}$`);

  for (const entry of readdirSync(pkgDir)) {
    if (pattern.test(entry)) {
      await rm(join(pkgDir, entry), { force: true });
    }
  }
}

export async function fingerprintSite({ render, hydration, client, leptos, assetPrefix, paths }) {
  const outputName = leptos["output-name"];
  const siteRoot = paths.site;
  const pkgDir = paths.pkg;

  const jsPath = join(pkgDir, `${outputName}.js`);
  const wasmPath = join(pkgDir, `${outputName}.wasm`);
  const cssPath = join(pkgDir, `${outputName}.css`);

  if (!client) {
    const css = await readFile(cssPath);
    const hash = shortHash(css);
    const filename = hashedName(outputName, hash, "css");
    await rename(cssPath, join(pkgDir, filename));
    await writeFile(paths.manifest, JSON.stringify({
      render, hydration, css: assetPrefix + filename, hashes: { css: hash },
    }, null, 2) + "\n");
    return;
  }

  for (const requiredPath of [jsPath, wasmPath, cssPath]) {
    if (!existsSync(requiredPath)) {
      throw new Error(`expected build artifact is missing: ${requiredPath}`);
    }
  }

  const jsBuffer = await readFile(jsPath);
  const wasmBuffer = await readFile(wasmPath);
  const cssBuffer = await readFile(cssPath);
  const { rewrittenJs, jsHash, wasmHash, cssHash, hashedJsName, hashedWasmName, hashedCssName } =
    fingerprintAssets(outputName, jsBuffer, wasmBuffer, cssBuffer);

  // wasm-bindgen emits declarations beside the browser bundle. They are build
  // metadata, not public assets, and the published pkg directory is allowlisted.
  for (const declaration of [`${outputName}.d.ts`, `${outputName}_bg.wasm.d.ts`]) {
    await rm(join(pkgDir, declaration), { force: true });
  }

  for (const extension of ["js", "wasm", "css"]) {
    await removeStaleHashedFiles(pkgDir, outputName, extension);
  }

  await writeFile(join(pkgDir, hashedJsName), rewrittenJs);
  await writeFile(join(pkgDir, hashedCssName), cssBuffer);
  await rename(wasmPath, join(pkgDir, hashedWasmName));

  await rm(jsPath, { force: true });
  await rm(cssPath, { force: true });

  const assetManifest = {
    render, hydration,
    js: `${assetPrefix}${hashedJsName}`,
    wasm: `${assetPrefix}${hashedWasmName}`,
    css: `${assetPrefix}${hashedCssName}`,
    hashes: {
      js: jsHash,
      wasm: wasmHash,
      css: cssHash,
    },
  };

  await writeFile(
    join(siteRoot, "asset-manifest.json"),
    `${JSON.stringify(assetManifest, null, 2)}\n`,
  );
}

if (import.meta.main) {
  fingerprintSite(await projectMetadata()).catch((error) => {
    console.error(`[hash-assets] ${error.message}`);
    process.exit(1);
  });
}
