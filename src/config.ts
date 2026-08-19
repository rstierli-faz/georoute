import { existsSync } from "node:fs";
import { homedir } from "node:os";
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

/** User-wide config: ~/.config/georoute/.env (or $XDG_CONFIG_HOME/georoute/.env). */
export function userEnvPath(): string {
  const xdg = firstEnv("XDG_CONFIG_HOME");
  const base = xdg ? path.resolve(xdg) : path.join(homedir(), ".config");
  return path.join(base, "georoute", ".env");
}

/** User-wide cache: ~/.cache/georoute (or $XDG_CACHE_HOME/georoute). */
export function defaultCacheDir(): string {
  const xdg = firstEnv("XDG_CACHE_HOME");
  const base = xdg ? path.resolve(xdg) : path.join(homedir(), ".cache");
  return path.join(base, "georoute");
}

export function loadEnv(): void {
  const shellEnv = { ...process.env };
  const layers = [
    path.join(packageRoot, ".env"),
    userEnvPath(),
    path.join(process.cwd(), ".env"),
  ].filter((p, i, all) => all.indexOf(p) === i && existsSync(p));

  for (const [i, envPath] of layers.entries()) {
    loadDotenv({ path: envPath, quiet: true, override: i > 0 });
  }

  for (const [key, value] of Object.entries(shellEnv)) {
    if (value !== undefined) process.env[key] = value;
  }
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
  const cacheDir = firstEnv("GEO_CACHE_DIR") ?? defaultCacheDir();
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
      `GEO_USER_AGENT fehlt. Setze z. B. georoute/0.1 (du@example.com) in ${userEnvPath()}, ./.env oder export GEO_USER_AGENT=…`,
    );
  }
}
