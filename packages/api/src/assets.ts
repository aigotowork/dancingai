/** @aiPurpose Read an explicit built workbench directory into immutable host-owned bytes. */
import { readdir, readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import type { HostAsset } from "./host.js";

/** @aiUsage Use a trusted build directory, never a source/data root. Symlinks and oversized bundles are rejected. */
export async function readWorkbenchAssets(directory: string): Promise<ReadonlyMap<string, HostAsset>> {
  const assets = new Map<string, HostAsset>();
  let bytes = 0;
  async function read(relative: string): Promise<void> {
    for (const entry of await readdir(join(directory, relative), { withFileTypes: true })) {
      const name = join(relative, entry.name);
      if (entry.isDirectory()) { await read(name); continue; }
      if (!entry.isFile()) throw new TypeError("Workbench assets must be regular files");
      const body = await readFile(join(directory, name)); bytes += body.byteLength;
      if (bytes > 64 * 1024 * 1024 || assets.size >= 2048) throw new TypeError("Workbench assets exceed the 64 MiB / 2048 file budget");
      const pathname = "/" + name.split(/[\\/]/).map(encodeURIComponent).join("/");
      assets.set(pathname, { contentType: contentTypes[extname(name)] ?? "application/octet-stream", body });
    }
  }
  await read("");
  if (!assets.has("/index.html")) throw new TypeError("Workbench assets require index.html");
  return assets;
}
const contentTypes: Readonly<Record<string, string>> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2" };
