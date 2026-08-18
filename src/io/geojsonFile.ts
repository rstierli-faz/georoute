import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FeatureCollection, Geometry } from "geojson";
import type { GeoMeta } from "../types.js";
import { collectionBbox, wrapResult } from "../geo/normalize.js";
import { writeGeojson } from "../geo/write.js";
import type { GeoResult } from "../types.js";

export async function readGeojsonFile(file: string): Promise<{
  fc: FeatureCollection<Geometry | null>;
  geo: GeoMeta | undefined;
  path: string;
}> {
  const abs = path.resolve(file);
  const raw = await readFile(abs, "utf8");
  const json = JSON.parse(raw) as FeatureCollection<Geometry | null> & { geo?: GeoMeta };
  if (json?.type !== "FeatureCollection" || !Array.isArray(json.features)) {
    throw new Error(`${file} ist kein GeoJSON FeatureCollection`);
  }
  return { fc: { type: "FeatureCollection", features: json.features }, geo: json.geo, path: abs };
}

export function toResult(
  fc: FeatureCollection<Geometry | null>,
  geo: Partial<GeoMeta> & Pick<GeoMeta, "source" | "reason" | "attribution">,
): GeoResult {
  return wrapResult(fc, {
    queries: geo.queries ?? [],
    warnings: geo.warnings ?? [],
    simplified: geo.simplified ?? false,
    ...geo,
    bbox: geo.bbox === undefined ? collectionBbox(fc) : geo.bbox,
  });
}

export async function writeAndSummarize(result: GeoResult, out: string | undefined): Promise<void> {
  const written = out ? await writeGeojson(result, out) : result;
  const g = written.geo;
  process.stdout.write(
    `${JSON.stringify(
      {
        path: g.path,
        bytes: g.bytes,
        source: g.source,
        reason: g.reason,
        featureCount: g.featureCount,
        simplified: g.simplified,
        bbox: g.bbox,
        attribution: g.attribution,
        warnings: g.warnings,
      },
      null,
      2,
    )}\n`,
  );
}

export function parseBboxArg(raw: string | undefined): [number, number, number, number] | undefined {
  if (!raw) return undefined;
  const p = raw.split(",").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isFinite(n))) {
    throw new Error("--bbox erwartet west,south,east,north");
  }
  return [p[0]!, p[1]!, p[2]!, p[3]!];
}
