import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { packageRoot } from "../config.js";
import type { GeoConfig } from "../config.js";
import { geoRequest } from "../clients/http.js";

const VERSION = "v5.1.2";

function filename(scale: "110m" | "50m" | "10m"): string {
  return `ne_${scale}_admin_0_countries.geojson`;
}

function bundledPath(scale: "110m" | "50m" | "10m"): string {
  return path.join(packageRoot, "data", "naturalearth", filename(scale));
}

function cachePath(cfg: GeoConfig, scale: "110m" | "50m" | "10m"): string {
  return path.join(cfg.cacheDir, "naturalearth", filename(scale));
}

function rawUrl(scale: "110m" | "50m" | "10m"): string {
  return `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${VERSION}/geojson/${filename(scale)}`;
}

export async function loadCountries(
  cfg: GeoConfig,
  scale: "110m" | "50m" | "10m",
): Promise<FeatureCollection<Geometry>> {
  for (const p of [bundledPath(scale), cachePath(cfg, scale)]) {
    if (existsSync(p)) {
      const raw = await readFile(p, "utf8");
      return JSON.parse(raw) as FeatureCollection<Geometry>;
    }
  }

  const dest = cachePath(cfg, scale);
  process.stderr.write(`georoute: Natural Earth ${scale} fehlt — lade nach ${dest} …\n`);
  const text = await geoRequest(cfg, rawUrl(scale), {
    kind: "other",
    timeoutMs: 120_000,
    headers: {
      "User-Agent": cfg.userAgent || "georoute/0.1 (natural-earth)",
    },
  });
  JSON.parse(text);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, text);
  process.stderr.write(`georoute: Natural Earth ${scale} gespeichert (${text.length} bytes)\n`);
  return JSON.parse(text) as FeatureCollection<Geometry>;
}

function propStr(props: GeoJsonProperties, key: string): string {
  const v = props?.[key];
  return v == null ? "" : String(v);
}

type GeoJsonProperties = Feature["properties"];

export function matchCountries(
  fc: FeatureCollection<Geometry>,
  query: string | undefined,
  all: boolean | undefined,
): Feature<Geometry>[] {
  if (all || !query) return fc.features as Feature<Geometry>[];
  const q = query.trim().toLowerCase();
  const hits = (fc.features as Feature<Geometry>[]).filter((f) => {
    const p = f.properties ?? {};
    const fields = [
      "ADMIN",
      "NAME",
      "NAME_LONG",
      "NAME_EN",
      "NAME_DE",
      "ISO_A2",
      "ISO_A3",
      "ADM0_A3",
      "SOVEREIGNT",
      "BRK_NAME",
    ];
    return fields.some((k) => propStr(p, k).toLowerCase() === q);
  });
  if (hits.length) return hits;
  return (fc.features as Feature<Geometry>[]).filter((f) => {
    const p = f.properties ?? {};
    const blob = ["ADMIN", "NAME", "NAME_LONG", "NAME_DE", "NAME_EN"]
      .map((k) => propStr(p, k).toLowerCase())
      .join(" ");
    return blob.includes(q);
  });
}

export const NE_ATTRIBUTION = "Made with Natural Earth (public domain)";
