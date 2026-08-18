import type { FeatureCollection, Geometry } from "geojson";
import { cacheGet, cacheSet } from "../cache/store.js";
import type { GeoConfig } from "../config.js";
import type { Vg250Layer } from "../types.js";
import { geoRequest } from "./http.js";

const TYPE_NAMES: Record<Vg250Layer, string> = {
  sta: "vg250:vg250_sta",
  lan: "vg250:vg250_lan",
  rbz: "vg250:vg250_rbz",
  krs: "vg250:vg250_krs",
  vwg: "vg250:vg250_vwg",
  gem: "vg250:vg250_gem",
};

export function buildWfsUrl(cfg: GeoConfig, layer: Vg250Layer, cqlFilter: string): string {
  const params = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    typeNames: TYPE_NAMES[layer],
    outputFormat: "application/json",
    srsName: cfg.bkgSrs,
    CQL_FILTER: cqlFilter,
  });
  return `${cfg.bkgWfsUrl}?${params.toString()}`;
}

export async function wfsGetFeature(
  cfg: GeoConfig,
  layer: Vg250Layer,
  cqlFilter: string,
): Promise<FeatureCollection<Geometry | null>> {
  const cacheKey = ["bkg-wfs", layer, cqlFilter, cfg.bkgSrs];
  const cached = await cacheGet<FeatureCollection<Geometry | null>>(cfg, cacheKey);
  if (cached) return cached;

  const url = buildWfsUrl(cfg, layer, cqlFilter);
  const text = await geoRequest(cfg, url, { kind: "other", timeoutMs: 120_000 });
  const fc = JSON.parse(text) as FeatureCollection<Geometry | null>;
  if (!fc?.type || !Array.isArray(fc.features)) {
    throw new Error("BKG WFS lieferte kein FeatureCollection");
  }
  await cacheSet(cfg, cacheKey, fc);
  return fc;
}
