import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GeoConfig } from "../config.js";

function keyOf(parts: string[]): string {
  return createHash("sha256").update(parts.join("\0")).digest("hex");
}

export function cachePath(cfg: GeoConfig, parts: string[]): string {
  return path.join(cfg.cacheDir, `${keyOf(parts)}.json`);
}

export async function cacheGet<T>(cfg: GeoConfig, parts: string[]): Promise<T | null> {
  try {
    const raw = await readFile(cachePath(cfg, parts), "utf8");
    const parsed = JSON.parse(raw) as { storedAt: number; value: T };
    if (Date.now() - parsed.storedAt > cfg.cacheTtlMs) return null;
    return parsed.value;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(cfg: GeoConfig, parts: string[], value: T): Promise<void> {
  await mkdir(cfg.cacheDir, { recursive: true });
  await writeFile(
    cachePath(cfg, parts),
    JSON.stringify({ storedAt: Date.now(), value }),
    "utf8",
  );
}
