import { cacheGet, cacheSet } from "../cache/store.js";
import type { GeoConfig } from "../config.js";
import type { Bbox, OsmTag } from "../types.js";
import { geoRequest } from "./http.js";

export type OverpassJson = {
  elements?: unknown[];
  remark?: string;
};

export function overpassAreaId(osmType: string, osmId: number): number | null {
  const t = osmType.toLowerCase();
  if (t === "relation" || t === "r") return 3_600_000_000 + osmId;
  if (t === "way" || t === "w") return 2_400_000_000 + osmId;
  return null;
}

export function buildFeatureQl(opts: {
  tags: OsmTag[];
  areaId?: number | null;
  bbox?: Bbox | null;
  timeoutSec?: number;
  limit?: number;
}): string {
  const timeout = opts.timeoutSec ?? 25;
  const filters = opts.tags.map((t) => `["${esc(t.key)}"="${esc(t.value)}"]`).join("");
  const header = `[out:json][timeout:${timeout}];`;
  let scope = "";
  if (opts.areaId) {
    return `${header}
area(${opts.areaId})->.a;
(
  nwr${filters}(area.a);
);
out geom ${opts.limit ?? 200};
`;
  }
  if (opts.bbox) {
    const [w, s, e, n] = opts.bbox;
    scope = `(${s},${w},${n},${e})`;
    return `${header}
(
  nwr${filters}${scope};
);
out geom ${opts.limit ?? 200};
`;
  }
  throw new Error("Overpass-Feature-Query braucht ein Gebiet (Area) oder eine Bbox.");
}

export function buildLookupQl(osmId: string, timeoutSec = 25): string {
  const m = osmId.trim().match(/^([nwr])(\d+)$/i);
  if (!m) throw new Error(`Ungültige OSM-ID: ${osmId}`);
  const type = { n: "node", w: "way", r: "relation" }[m[1]!.toLowerCase()];
  return `[out:json][timeout:${timeoutSec}];\n${type}(${m[2]});\nout geom;`;
}

function esc(s: string): string {
  return s.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export async function overpassQuery(cfg: GeoConfig, ql: string): Promise<OverpassJson> {
  const cached = await cacheGet<OverpassJson>(cfg, ["overpass", ql]);
  if (cached) return cached;
  let lastErr: Error | undefined;
  for (const endpoint of cfg.overpassUrls) {
    try {
      const body = new URLSearchParams({ data: ql }).toString();
      const text = await geoRequest(cfg, endpoint, {
        kind: "overpass",
        method: "POST",
        timeoutMs: 90_000,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const json = JSON.parse(text) as OverpassJson;
      await cacheSet(cfg, ["overpass", ql], json);
      return json;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr ?? new Error("Overpass fehlgeschlagen");
}
