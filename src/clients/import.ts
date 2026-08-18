import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FeatureCollection, Geometry } from "geojson";
import { cacheGet, cacheSet } from "../cache/store.js";
import type { GeoConfig } from "../config.js";
import { shapefileFromPath, shapefileFromZip } from "../geo/shapefile.js";
import { downloadBinary } from "./binary.js";

export type ImportFormat = "geojson" | "shapefile-zip" | "shapefile";

export type LoadedImport = {
  fc: FeatureCollection<Geometry | null>;
  format: ImportFormat;
  queries: string[];
  warnings: string[];
  fromCache: boolean;
};

function normalizeImportSpec(spec: string): string {
  return spec.trim();
}

function isRemote(spec: string): boolean {
  return /^https?:\/\//i.test(normalizeImportSpec(spec));
}

export function detectImportFormat(
  spec: string,
  contentType: string | null,
  buffer?: Buffer,
): ImportFormat {
  const normalized = normalizeImportSpec(spec);
  const lower = normalized.split("?")[0]!.toLowerCase();
  if (lower.endsWith(".geojson") || lower.endsWith(".json")) return "geojson";
  if (lower.endsWith(".zip")) return "shapefile-zip";
  if (lower.endsWith(".shp")) return "shapefile";

  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("geo+json") || ct.includes("application/json")) return "geojson";
  if (ct.includes("zip")) return "shapefile-zip";

  if (buffer) {
    if (buffer[0] === 0x50 && buffer[1] === 0x4b) return "shapefile-zip";
    const head = buffer.subarray(0, 32).toString("utf8").trimStart();
    if (head.startsWith("{") || head.startsWith("[")) return "geojson";
  }

  throw new Error(
    `Unbekanntes Format für „${normalized}“. Unterstützt: .geojson, .json, .zip (Shapefile), .shp (+ .dbf).`,
  );
}

function parseGeoJsonText(text: string, spec: string): FeatureCollection<Geometry | null> {
  const json = JSON.parse(text) as unknown;
  if (
    json &&
    typeof json === "object" &&
    (json as FeatureCollection).type === "FeatureCollection" &&
    Array.isArray((json as FeatureCollection).features)
  ) {
    return json as FeatureCollection<Geometry | null>;
  }
  if (json && typeof json === "object" && (json as { type?: string }).type === "Feature") {
    return { type: "FeatureCollection", features: [json as never] };
  }
  throw new Error(`${spec} ist kein GeoJSON FeatureCollection`);
}

async function loadBuffer(
  spec: string,
  format: ImportFormat,
  buffer: Buffer,
): Promise<FeatureCollection<Geometry | null>> {
  if (format === "geojson") {
    return parseGeoJsonText(buffer.toString("utf8"), spec);
  }
  if (format === "shapefile-zip") {
    return shapefileFromZip(buffer);
  }
  throw new Error(`Interner Fehler: Buffer passt nicht zu Format ${format}`);
}

async function loadLocal(spec: string, format: ImportFormat): Promise<FeatureCollection<Geometry | null>> {
  const abs = path.resolve(spec);
  if (!existsSync(abs)) throw new Error(`Datei nicht gefunden: ${abs}`);
  if (format === "geojson") {
    return parseGeoJsonText(await readFile(abs, "utf8"), abs);
  }
  if (format === "shapefile-zip") {
    return shapefileFromZip(await readFile(abs));
  }
  if (format === "shapefile") {
    return shapefileFromPath(abs);
  }
  throw new Error(`Unbekanntes Format: ${format}`);
}

type CachedImport = {
  fc: FeatureCollection<Geometry | null>;
  format: ImportFormat;
};

export async function loadImport(
  cfg: GeoConfig,
  spec: string,
  noCache = false,
): Promise<LoadedImport> {
  const normalized = normalizeImportSpec(spec);
  const warnings: string[] = [];
  const queries = [normalized];

  if (!isRemote(normalized)) {
    const format = detectImportFormat(normalized, null);
    const fc = await loadLocal(normalized, format);
    return { fc, format, queries, warnings, fromCache: false };
  }

  const cacheParts = ["import", normalized];
  if (!noCache) {
    const cached = await cacheGet<CachedImport>(cfg, cacheParts);
    if (cached) {
      return {
        fc: cached.fc,
        format: cached.format,
        queries,
        warnings: ["Import aus Cache"],
        fromCache: true,
      };
    }
  }

  const { buffer, contentType } = await downloadBinary(cfg, normalized);
  const format = detectImportFormat(normalized, contentType, buffer);
  const fc = await loadBuffer(normalized, format, buffer);

  if (!noCache) {
    await cacheSet(cfg, cacheParts, { fc, format });
  }

  return { fc, format, queries, warnings, fromCache: false };
}
