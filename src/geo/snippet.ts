import type { FeatureCollection, Geometry } from "geojson";
import type { Bbox } from "../types.js";

export type SnippetKind = "geojson" | "pmtiles";

export function maplibreSnippet(opts: {
  id: string;
  dataPath: string;
  kind: SnippetKind;
  bbox: Bbox | null;
  attribution: string | null;
  geometryType?: string;
}): { bounds: Bbox | null; attribution: string | null; source: unknown; layers: unknown[] } {
  const layerType =
    opts.geometryType === "Point" || opts.geometryType === "MultiPoint"
      ? "circle"
      : opts.geometryType === "LineString" || opts.geometryType === "MultiLineString"
        ? "line"
        : "fill";
  const source =
    opts.kind === "pmtiles"
      ? {
          type: "vector",
          url: `pmtiles://${opts.dataPath}`,
          attribution: opts.attribution ?? "",
        }
      : {
          type: "geojson",
          data: opts.dataPath,
          attribution: opts.attribution ?? "",
        };
  const layer: Record<string, unknown> = {
    id: opts.id,
    type: layerType,
    source: opts.id,
  };
  if (opts.kind === "pmtiles") layer["source-layer"] = opts.id;
  if (layerType === "fill") {
    layer.paint = { "fill-color": "#c45c26", "fill-opacity": 0.45, "fill-outline-color": "#222" };
  } else if (layerType === "line") {
    layer.paint = { "line-color": "#c45c26", "line-width": 1.5 };
  } else {
    layer.paint = { "circle-color": "#c45c26", "circle-radius": 5 };
  }
  return {
    bounds: opts.bbox,
    attribution: opts.attribution,
    source,
    layers: [layer],
  };
}

export function dominantGeometry(fc: FeatureCollection<Geometry | null>): string | undefined {
  const counts: Record<string, number> = {};
  for (const f of fc.features) {
    const t = f.geometry?.type;
    if (!t) continue;
    counts[t] = (counts[t] ?? 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
}
