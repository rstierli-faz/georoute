import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Package root whether running from src/ (tsx) or dist/. */
export const packageRoot = path.resolve(here, "..");

export type GeoConfig = {
  userAgent: string;
  nominatimUrl: string;
  overpassUrl: string;
  overpassUrls: string[];
  bkgWfsUrl: string;
  bkgSrs: string;
  cacheDir: string;
  cacheTtlMs: number;
};

function firstEnv(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

function buildUserAgent(): string {
  const agent = firstEnv("GEO_USER_AGENT");
  const email = firstEnv("GEO_CONTACT_EMAIL");
  if (!agent) return "";
  if (email && !agent.includes("@")) return `${agent} (${email})`;
  return agent;
}

export function loadEnv(): void {
  const pkgEnv = path.join(packageRoot, ".env");
  const cwdEnv = path.join(process.cwd(), ".env");
  if (existsSync(pkgEnv)) loadDotenv({ path: pkgEnv, quiet: true });
  if (existsSync(cwdEnv) && cwdEnv !== pkgEnv) loadDotenv({ path: cwdEnv, quiet: true });
}

export function getConfig(): GeoConfig {
  loadEnv();
  const userAgent = buildUserAgent();
  const overpassUrl =
    firstEnv("GEO_OVERPASS_URL") ?? "https://overpass-api.de/api/interpreter";
  const extra = firstEnv("GEO_OVERPASS_URLS");
  const overpassUrls = [
    overpassUrl,
    ...(extra ? extra.split(",").map((s) => s.trim()).filter(Boolean) : []),
  ];
  const unique = [...new Set(overpassUrls)];
  const ttlSec = Number(firstEnv("GEO_CACHE_TTL_SECONDS") ?? "86400");
  const cacheDir = firstEnv("GEO_CACHE_DIR") ?? path.join(packageRoot, ".cache/georoute");
  return {
    userAgent,
    nominatimUrl: (firstEnv("GEO_NOMINATIM_URL") ?? "https://nominatim.openstreetmap.org").replace(
      /\/$/,
      "",
    ),
    overpassUrl: unique[0]!,
    overpassUrls: unique,
    bkgWfsUrl: (firstEnv("GEO_BKG_WFS_URL") ?? "https://sgx.geodatenzentrum.de/wfs_vg250").replace(
      /\/$/,
      "",
    ),
    bkgSrs: firstEnv("GEO_BKG_SRS") ?? "EPSG:4326",
    cacheDir: path.isAbsolute(cacheDir) ? cacheDir : path.resolve(process.cwd(), cacheDir),
    cacheTtlMs: Number.isFinite(ttlSec) ? ttlSec * 1000 : 86_400_000,
  };
}

export function requireUserAgent(cfg: GeoConfig): void {
  if (!cfg.userAgent) {
    throw new Error(
      "GEO_USER_AGENT fehlt. Kopie .env.example nach .env und setze z. B. georoute/0.1 (du@example.com).",
    );
  }
}
