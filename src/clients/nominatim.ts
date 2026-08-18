import type { FeatureCollection, Geometry } from "geojson";
import { cacheGet, cacheSet } from "../cache/store.js";
import type { GeoConfig } from "../config.js";
import type { Bbox, GeometryMode } from "../types.js";
import { geoRequest } from "./http.js";

export type NominatimSearchParams = {
  q?: string;
  osmIds?: string;
  lat?: number;
  lon?: number;
  limit?: number;
  lang?: string;
  geometry: GeometryMode;
  polygonThreshold?: number;
  viewbox?: Bbox;
};

function polygonParams(geometry: GeometryMode, threshold?: number): string {
  if (geometry === "none") return "";
  const parts = ["polygon_geojson=1"];
  if (threshold && threshold > 0) parts.push(`polygon_threshold=${threshold}`);
  return `&${parts.join("&")}`;
}

export async function nominatimSearch(
  cfg: GeoConfig,
  params: NominatimSearchParams,
): Promise<FeatureCollection<Geometry | null>> {
  const qs = new URLSearchParams({ format: "geojson", addressdetails: "1" });
  if (params.q) qs.set("q", params.q);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.lang) qs.set("accept-language", params.lang);
  if (params.viewbox) {
    const [w, s, e, n] = params.viewbox;
    qs.set("viewbox", `${w},${s},${e},${n}`);
    qs.set("bounded", "1");
  }
  const extra = polygonParams(params.geometry, params.polygonThreshold);
  const url = `${cfg.nominatimUrl}/search?${qs.toString()}${extra}`;
  return nominatimGet(cfg, url);
}

export async function nominatimReverse(
  cfg: GeoConfig,
  params: NominatimSearchParams & { lat: number; lon: number },
): Promise<FeatureCollection<Geometry | null>> {
  const qs = new URLSearchParams({
    format: "geojson",
    lat: String(params.lat),
    lon: String(params.lon),
    addressdetails: "1",
  });
  if (params.lang) qs.set("accept-language", params.lang);
  const extra = polygonParams(params.geometry, params.polygonThreshold);
  const url = `${cfg.nominatimUrl}/reverse?${qs.toString()}${extra}`;
  const fc = await nominatimGet(cfg, url);
  return fc;
}

export async function nominatimLookup(
  cfg: GeoConfig,
  osmIds: string,
  params: Pick<NominatimSearchParams, "geometry" | "polygonThreshold" | "lang">,
): Promise<FeatureCollection<Geometry | null>> {
  const qs = new URLSearchParams({ format: "geojson", osm_ids: osmIds, addressdetails: "1" });
  if (params.lang) qs.set("accept-language", params.lang);
  const extra = polygonParams(params.geometry, params.polygonThreshold);
  const url = `${cfg.nominatimUrl}/lookup?${qs.toString()}${extra}`;
  return nominatimGet(cfg, url);
}

async function nominatimGet(cfg: GeoConfig, url: string): Promise<FeatureCollection<Geometry | null>> {
  const cached = await cacheGet<FeatureCollection<Geometry | null>>(cfg, ["nominatim", url]);
  if (cached) return cached;
  const text = await geoRequest(cfg, url, { kind: "nominatim", timeoutMs: 30_000 });
  const json = JSON.parse(text) as FeatureCollection<Geometry | null> | { type?: string };
  let fc: FeatureCollection<Geometry | null>;
  if (json && json.type === "FeatureCollection") {
    fc = json as FeatureCollection<Geometry | null>;
  } else if (json && (json as { type?: string }).type === "Feature") {
    fc = { type: "FeatureCollection", features: [json as never] };
  } else {
    throw new Error("Nominatim: unerwartete Antwort");
  }
  await cacheSet(cfg, ["nominatim", url], fc);
  return fc;
}

/** Nominatim boundingbox is [south, north, west, east]. */
export function nominatimBboxToWestSouthEastNorth(
  boundingbox: [string, string, string, string] | number[] | undefined,
): Bbox | null {
  if (!boundingbox || boundingbox.length < 4) return null;
  const south = Number(boundingbox[0]);
  const north = Number(boundingbox[1]);
  const west = Number(boundingbox[2]);
  const east = Number(boundingbox[3]);
  if (![south, north, west, east].every(Number.isFinite)) return null;
  return [west, south, east, north];
}
