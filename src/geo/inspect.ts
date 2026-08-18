import type { FeatureCollection, Geometry } from "geojson";
import area from "@turf/area";
import { countCoords, collectionBbox } from "./normalize.js";
import type { Bbox, GeoMeta } from "../types.js";

export type InspectReport = {
  path: string;
  featureCount: number;
  coordCount: number;
  areaKm2: number | null;
  bbox: Bbox | null;
  geometryTypes: Record<string, number>;
  propertyKeys: string[];
  attribution: string | null;
  source: string | null;
  bytes: number;
};

export function inspectCollection(
  fc: FeatureCollection<Geometry | null>,
  meta: { path: string; bytes: number; geo?: GeoMeta },
): InspectReport {
  const geometryTypes: Record<string, number> = {};
  const keys = new Set<string>();
  let coords = 0;
  for (const f of fc.features) {
    const t = f.geometry?.type ?? "null";
    geometryTypes[t] = (geometryTypes[t] ?? 0) + 1;
    coords += countCoords(f.geometry);
    for (const k of Object.keys(f.properties ?? {})) keys.add(k);
  }
  let areaKm2: number | null = null;
  try {
    const m2 = area({ type: "FeatureCollection", features: fc.features.filter((f) => f.geometry) });
    if (Number.isFinite(m2)) areaKm2 = Math.round((m2 / 1_000_000) * 100) / 100;
  } catch {
    areaKm2 = null;
  }
  return {
    path: meta.path,
    featureCount: fc.features.length,
    coordCount: coords,
    areaKm2,
    bbox: collectionBbox(fc),
    geometryTypes,
    propertyKeys: [...keys].sort(),
    attribution: meta.geo?.attribution ?? null,
    source: meta.geo?.source ?? null,
    bytes: meta.bytes,
  };
}

/** Grobe Toleranz in Grad für MapLibre-maxZoom (WebMercator-Nähe). */
export function toleranceForMaxZoom(maxZoom: number): number {
  const z = Math.max(0, Math.min(22, maxZoom));
  if (z <= 4) return 0.2;
  if (z <= 6) return 0.05;
  if (z <= 8) return 0.02;
  if (z <= 10) return 0.005;
  if (z <= 12) return 0.001;
  return 0.0003;
}

export const OSM_ATTR = "Data © OpenStreetMap contributors, ODbL 1.0. https://osm.org/copyright";
export const NE_ATTR = "Made with Natural Earth (public domain)";
export const BKG_ATTR =
  "© GeoBasis-DE / BKG, dl-de/by-2-0, https://www.bkg.bund.de";

export function attributionBlock(sources: Array<"osm" | "naturalearth" | "bkg">): string {
  const lines = ["Karten- und Geodaten:"];
  const set = new Set(sources);
  if (set.has("osm")) lines.push(`- ${OSM_ATTR}`);
  if (set.has("naturalearth")) lines.push(`- ${NE_ATTR}`);
  if (set.has("bkg")) lines.push(`- ${BKG_ATTR}`);
  return `${lines.join("\n")}\n`;
}

export function detectAttributionSources(text: string | null | undefined): Array<"osm" | "naturalearth" | "bkg"> {
  const out: Array<"osm" | "naturalearth" | "bkg"> = [];
  const t = text ?? "";
  if (/openstreetmap|odbl/i.test(t)) out.push("osm");
  if (/natural earth/i.test(t)) out.push("naturalearth");
  if (/\bbkg\b/i.test(t)) out.push("bkg");
  return out;
}
