import fs from "node:fs";
import path from "node:path";

interface ManifestChunk {
  file: string;
  css?: string[];
  imports?: string[];
}

type Manifest = Record<string, ManifestChunk>;

export interface ClientAssets {
  head: string;
  entry: string;
}

// Builds the <head> tags and entry script for a page from Vite's manifest.
//
// Stylesheets become blocking <link> tags, so the browser paints the page with its
// CSS and nothing is injected by JavaScript afterwards. Chunks that the entry
// imports statically are preloaded so they download in parallel with the entry.
//
// With build.cssCodeSplit = false Vite emits one stylesheet that belongs to no
// chunk. It appears in the manifest under its own key, so it is picked up here too.
export function assetsFromManifest(manifest: Manifest, entryKey: string): ClientAssets {
  const entry = manifest[entryKey];
  if (!entry) throw new Error(`No manifest entry for ${entryKey}. Run "kiln build" first.`);

  const css = new Set<string>();
  const preload = new Set<string>();
  const seen = new Set<string>();

  const walk = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    for (const href of chunk.css ?? []) css.add(href);
    if (key !== entryKey) preload.add(chunk.file);
    for (const dep of chunk.imports ?? []) walk(dep);
  };
  walk(entryKey);

  for (const chunk of Object.values(manifest)) {
    if (chunk.file.endsWith(".css")) css.add(chunk.file);
  }

  const head = [
    ...[...css].map((href) => `<link rel="stylesheet" href="/${href}">`),
    ...[...preload].map((href) => `<link rel="modulepreload" href="/${href}">`),
  ].join("\n");

  return { head, entry: `/${entry.file}` };
}

export function readClientAssets(clientOut: string, clientRel: string): ClientAssets {
  const file = path.join(clientOut, ".vite", "manifest.json");
  return assetsFromManifest(JSON.parse(fs.readFileSync(file, "utf8")) as Manifest, clientRel);
}

// With build.cssCodeSplit = false the single stylesheet sits in the manifest under
// its own key and no chunk lists it. Anything that reads entry.css (kiln start and
// the deploy adapters) would then see no CSS at all. This adds it to the entry's
// css list, so those readers keep working unchanged.
export function attachStylesheetsToEntry(clientOut: string, clientRel: string): void {
  const file = path.join(clientOut, ".vite", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(file, "utf8")) as Manifest;
  const entry = manifest[clientRel];
  if (!entry) return;

  const existing = entry.css ?? [];
  const standalone = Object.values(manifest).filter((c) => c.file.endsWith(".css")).map((c) => c.file);
  const css = [...new Set([...existing, ...standalone])];
  if (css.length === existing.length) return;

  entry.css = css;
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
}
