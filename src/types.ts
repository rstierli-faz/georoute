import type { Feature as GjFeature, FeatureCollection, Geometry } from "geojson";

export type Source = "auto" | "nominatim" | "overpass" | "hybrid" | "naturalearth" | "bkg" | "import";
export type Intent = "auto" | "place" | "boundary" | "features" | "reverse" | "lookup";
export type GeometryMode = "none" | "bbox" | "centroid" | "full";
export type Scale = "auto" | "110m" | "50m" | "10m";
export type Vg250Layer = "sta" | "lan" | "rbz" | "krs" | "vwg" | "gem";

export type Bbox = [west: number, south: number, east: number, north: number];

export type OsmTag = { key: string; value: string };

export type GeoMeta = {
  source: Exclude<Source, "auto"> | "hybrid";
  reason: string;
  queries: string[];
  attribution: string;
  featureCount: number;
  simplified: boolean;
  bbox: Bbox | null;
  warnings: string[];
  path?: string;
  bytes?: number;
};

export type GeoResult = FeatureCollection<Geometry | null> & {
  geo: GeoMeta;
};

export type GeoFeature = GjFeature<Geometry | null>;

export type FetchOptions = {
  query?: string;
  intent?: Intent;
  geometry?: GeometryMode;
  simplify?: number | "auto";
  limit?: number;
  lang?: string;
  bbox?: Bbox;
  tags?: OsmTag[];
  osmId?: string;
  source?: Source;
  scale?: Scale;
  timeoutSec?: number;
  layer?: Vg250Layer;
  /** MapLibre-Ziel-zoom: vereinfacht sinnvoll statt blindem --simplify auto */
  maxZoom?: number;
  /** -o gesetzt: volle Geometrie, auto-simplify aus */
  fileOutput?: boolean;
};

export type ImportOptions = {
  spec: string;
  attribution?: string;
  geometry?: GeometryMode;
  simplify?: number | "auto";
  maxZoom?: number;
  fileOutput?: boolean;
  limit?: number;
  noCache?: boolean;
};

export type RouteDecision = {
  intent: Exclude<Intent, "auto">;
  source: Exclude<Source, "auto">;
  reason: string;
  featureQuery?: { feature: string; place: string };
  tags?: OsmTag[];
  osmId?: string;
  reverse?: { lat: number; lon: number };
  countryQuery?: string;
  allCountries?: boolean;
  bkg?: {
    layers: Vg250Layer[];
    cqlFilter: string;
    queryLabel: string;
  };
};
