import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { GeoConfig } from "./config.js";
import { nominatimLookup, nominatimReverse, nominatimSearch } from "./clients/nominatim.js";
import { buildFeatureQl, buildLookupQl, overpassAreaId, overpassQuery } from "./clients/overpass.js";
import { osmJsonToGeojson } from "./geo/osmtogeojson.js";
import { loadImport } from "./clients/import.js";
import { buildWfsUrl, wfsGetFeature } from "./clients/bkg.js";
import { bkgAttribution, type BkgAdminRequest } from "./geo/bkg.js";
import { loadCountries, matchCountries, NE_ATTRIBUTION } from "./geo/naturalearth.js";
import {
  applyGeometryMode,
  applyLimit,
  applySimplify,
  countCoords,
  wrapResult,
} from "./geo/normalize.js";
import { simplifyCollection } from "./geo/topologySimplify.js";
import { simplifyForZoom } from "./geo/transform.js";
import { decideRoute, pickScale } from "./router/decide.js";
import { lookupTag } from "./router/tagMap.js";
import type { FetchOptions, GeoResult, ImportOptions, OsmTag } from "./types.js";

const OSM_ATTR = "Data © OpenStreetMap contributors, ODbL 1.0. https://osm.org/copyright";

function attributionForSource(source: GeoResult["geo"]["source"]): string {
  if (source === "naturalearth") return NE_ATTRIBUTION;
  if (source === "bkg") return bkgAttribution();
  return OSM_ATTR;
}

async function fetchBkgAdmin(
  cfg: GeoConfig,
  req: BkgAdminRequest,
): Promise<{
  fc: FeatureCollection<Geometry | null>;
  layer: string;
  queries: string[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const queries: string[] = [];
  for (const layer of req.layers) {
    queries.push(buildWfsUrl(cfg, layer, req.cqlFilter));
    const fc = await wfsGetFeature(cfg, layer, req.cqlFilter);
    if (fc.features.length) {
      return { fc, layer, queries, warnings };
    }
    warnings.push(`Kein Treffer in vg250_${layer}`);
  }
  return {
    fc: { type: "FeatureCollection", features: [] },
    layer: req.layers[0]!,
    queries,
    warnings,
  };
}

function osmTypeId(props: Record<string, unknown> | null): { type: string; id: number } | null {
  if (!props) return null;
  const osmType = String(props.osm_type ?? "");
  const osmId = Number(props.osm_id);
  if (osmType && Number.isFinite(osmId)) return { type: osmType, id: osmId };
  return null;
}

function bboxFromNominatimFeature(f: Feature<Geometry | null>): [number, number, number, number] | null {
  const b = f.bbox;
  if (b && b.length >= 4) return [b[0]!, b[1]!, b[2]!, b[3]!];
  const bb = f.properties?.boundingbox as string[] | undefined;
  if (bb && bb.length >= 4) {
    const south = Number(bb[0]);
    const north = Number(bb[1]);
    const west = Number(bb[2]);
    const east = Number(bb[3]);
    if ([south, north, west, east].every(Number.isFinite)) return [west, south, east, north];
  }
  return null;
}

function finish(
  fc: FeatureCollection<Geometry | null>,
  opts: FetchOptions,
  meta: {
    source: GeoResult["geo"]["source"];
    reason: string;
    queries: string[];
    attribution: string;
    warnings: string[];
  },
): GeoResult {
  const limited = applyLimit(fc, opts.limit, meta.warnings);
  const geom = applyGeometryMode(limited, opts.geometry ?? "full");

  let outFc = geom;
  let wasSimplified = false;

  if (opts.maxZoom != null) {
    const { fc: zFc, simplified, tolerance } = simplifyForZoom(geom, opts.maxZoom, meta.warnings);
    outFc = zFc;
    wasSimplified = simplified;
  } else if (typeof opts.simplify === "number" && opts.simplify > 0) {
    const { fc: sFc, simplified } = simplifyCollection(geom, opts.simplify, meta.warnings);
    outFc = sFc;
    wasSimplified = simplified;
  } else {
    const simplifyOpt =
      opts.simplify === "auto" && opts.fileOutput ? 0 : (opts.simplify ?? 0);
    const { fc: sFc, simplified } = applySimplify(geom, simplifyOpt, meta.warnings);
    outFc = sFc;
    wasSimplified = simplified;
  }

  const coordCount = outFc.features.reduce((n, f) => n + countCoords(f.geometry), 0);
  if (!wasSimplified && coordCount > 15_000 && !opts.maxZoom) {
    meta.warnings.push(
      `Große Geometrie (${coordCount} Koordinaten). Für Karten: --max-zoom 10 oder georoute simplify -o … --max-zoom 10`,
    );
  }

  return wrapResult(outFc, {
    ...meta,
    simplified: wasSimplified,
  });
}

export function explain(opts: FetchOptions): GeoResult {
  const d = decideRoute(opts);
  return wrapResult(
    { type: "FeatureCollection", features: [] },
    {
      source: d.source,
      reason: d.reason,
      queries: [],
      attribution: attributionForSource(d.source),
      warnings: [],
      simplified: false,
    },
  );
}

export async function fetchGeo(cfg: GeoConfig, opts: FetchOptions): Promise<GeoResult> {
  const d = decideRoute(opts);
  const geometry = opts.geometry ?? "full";
  const lang = opts.lang ?? "de";
  const threshold = opts.simplify === "auto" ? 0.002 : typeof opts.simplify === "number" ? opts.simplify : undefined;

  if (d.intent === "reverse" && d.reverse) {
    const q = `reverse ${d.reverse.lat},${d.reverse.lon}`;
    const fc = await nominatimReverse(cfg, {
      lat: d.reverse.lat,
      lon: d.reverse.lon,
      geometry,
      lang,
      polygonThreshold: threshold,
    });
    return finish(fc, opts, {
      source: "nominatim",
      reason: d.reason,
      queries: [q],
      attribution: OSM_ATTR,
      warnings: [],
    });
  }

  if (d.intent === "lookup" && d.osmId) {
    if (d.source === "overpass") {
      const ql = buildLookupQl(d.osmId, opts.timeoutSec);
      const osm = await overpassQuery(cfg, ql);
      const fc = osmJsonToGeojson(osm);
      return finish(fc, opts, {
        source: "overpass",
        reason: d.reason,
        queries: [ql],
        attribution: OSM_ATTR,
        warnings: [],
      });
    }
    const fc = await nominatimLookup(cfg, d.osmId, {
      geometry,
      lang,
      polygonThreshold: threshold,
    });
    return finish(fc, opts, {
      source: "nominatim",
      reason: d.reason,
      queries: [`lookup ${d.osmId}`],
      attribution: OSM_ATTR,
      warnings: [],
    });
  }

  if (d.source === "naturalearth") {
    const scale = pickScale("naturalearth", opts.scale, d.allCountries, d.allCountries ? 200 : 1);
    const world = await loadCountries(cfg, scale);
    const features = matchCountries(world, d.countryQuery, d.allCountries);
    const fc: FeatureCollection<Geometry | null> = {
      type: "FeatureCollection",
      features: features.map((f) => ({
        type: "Feature",
        properties: f.properties,
        geometry: f.geometry,
      })),
    };
    const warnings: string[] = [];
    if (!features.length) warnings.push(`Kein Natural-Earth-Land für „${d.countryQuery}“`);
    return finish(fc, opts, {
      source: "naturalearth",
      reason: `${d.reason} (${scale})`,
      queries: [`naturalearth ${scale} ${d.allCountries ? "ALL" : d.countryQuery}`],
      attribution: NE_ATTRIBUTION,
      warnings,
    });
  }

  if (d.source === "bkg" && d.bkg) {
    const { fc, layer, queries, warnings } = await fetchBkgAdmin(cfg, d.bkg);
    if (!fc.features.length) {
      warnings.push(`Kein BKG-Treffer für „${d.bkg.queryLabel}“`);
    }
    return finish(fc, opts, {
      source: "bkg",
      reason: `${d.reason} (vg250_${layer})`,
      queries,
      attribution: bkgAttribution(),
      warnings,
    });
  }

  if (d.intent === "features") {
    return fetchFeatures(cfg, opts, d.reason, d.featureQuery?.place ?? d.countryQuery, d.tags);
  }

  const q = opts.query?.trim();
  if (!q) throw new Error("query fehlt");
  const fc = await nominatimSearch(cfg, {
    q,
    limit: opts.limit ?? 5,
    lang,
    geometry,
    polygonThreshold: threshold,
    viewbox: opts.bbox,
  });
  return finish(fc, opts, {
    source: "nominatim",
    reason: d.reason,
    queries: [`search ${q}`],
    attribution: OSM_ATTR,
    warnings: fc.features.length ? [] : [`Keine Nominatim-Treffer für „${q}“`],
  });
}

async function fetchFeatures(
  cfg: GeoConfig,
  opts: FetchOptions,
  reason: string,
  place: string | undefined,
  tags: OsmTag[] | undefined,
): Promise<GeoResult> {
  const resolvedTags: OsmTag[] = tags?.length ? [...tags] : [];
  if (!resolvedTags.length && opts.query) {
    const featWord = opts.query.split(/\s+(?:in|im|bei|near)\s+/i)[0];
    const t = featWord ? lookupTag(featWord.replace(/^alle\s+/i, "")) : undefined;
    if (t) resolvedTags.push(t);
  }
  if (!resolvedTags.length) {
    throw new Error(
      "Keine OSM-Tags. Nutze --tags key=value oder ein bekanntes Wort (z. B. Museen in Mainz).",
    );
  }

  const warnings: string[] = [];
  const queries: string[] = [];
  let areaId: number | null = null;
  let bbox = opts.bbox ?? null;

  if (place && !bbox) {
    const found = await nominatimSearch(cfg, {
      q: place,
      limit: 1,
      lang: opts.lang ?? "de",
      geometry: "bbox",
    });
    queries.push(`search ${place}`);
    const feat = found.features[0];
    if (!feat) {
      throw new Error(`Gebiet „${place}“ nicht gefunden`);
    }
    const ids = osmTypeId(feat.properties as Record<string, unknown> | null);
    if (ids) {
      areaId = overpassAreaId(ids.type, ids.id);
      if (!areaId) warnings.push(`OSM-Typ ${ids.type} hat keine Overpass-Area, Fallback Bbox`);
    }
    bbox = bboxFromNominatimFeature(feat);
  }

  if (!areaId && !bbox) {
    throw new Error("Features brauchen --bbox oder ein Gebiet in der Query (z. B. „in Mainz“).");
  }

  const ql = buildFeatureQl({
    tags: resolvedTags,
    areaId,
    bbox: areaId ? null : bbox,
    timeoutSec: opts.timeoutSec,
    limit: opts.limit,
  });
  queries.push(ql);
  try {
    const osm = await overpassQuery(cfg, ql);
    const fc = osmJsonToGeojson(osm);
    return finish(fc, opts, {
      source: "hybrid",
      reason,
      queries,
      attribution: OSM_ATTR,
      warnings,
    });
  } catch (err) {
    if (!areaId || !bbox) throw err;
    warnings.push(`Area-Query fehlgeschlagen, Fallback Bbox: ${(err as Error).message}`);
    const ql2 = buildFeatureQl({
      tags: resolvedTags,
      bbox,
      timeoutSec: opts.timeoutSec,
      limit: opts.limit,
    });
    queries.push(ql2);
    const osm = await overpassQuery(cfg, ql2);
    const fc = osmJsonToGeojson(osm);
    return finish(fc, opts, {
      source: "hybrid",
      reason: `${reason} (bbox-fallback)`,
      queries,
      attribution: OSM_ATTR,
      warnings,
    });
  }
}

export async function runOverpass(cfg: GeoConfig, ql: string, opts: FetchOptions): Promise<GeoResult> {
  const osm = await overpassQuery(cfg, ql);
  const fc = osmJsonToGeojson(osm);
  return finish(fc, opts, {
    source: "overpass",
    reason: "rohe Overpass-QL",
    queries: [ql],
    attribution: OSM_ATTR,
    warnings: [],
  });
}

export async function importGeo(
  cfg: GeoConfig,
  opts: ImportOptions,
): Promise<GeoResult> {
  const { fc, format, queries, warnings, fromCache } = await loadImport(
    cfg,
    opts.spec,
    opts.noCache,
  );
  if (fromCache) warnings.push("Quelldaten aus Cache (.cache/georoute/)");
  if (!opts.attribution?.trim()) {
    warnings.push("Keine --attribution gesetzt (für fremde Quellen empfohlen, z. B. dl-de/by-2-0)");
  }
  const fetchOpts: FetchOptions = {
    geometry: opts.geometry ?? "full",
    simplify: opts.simplify ?? 0,
    maxZoom: opts.maxZoom,
    fileOutput: opts.fileOutput,
    limit: opts.limit ?? 50_000,
  };
  return finish(fc, fetchOpts, {
    source: "import",
    reason: `import (${format})`,
    queries,
    attribution: opts.attribution?.trim() || "Quelle: siehe --attribution",
    warnings,
  });
}
