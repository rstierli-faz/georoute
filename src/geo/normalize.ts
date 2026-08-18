import type { Feature, FeatureCollection, Geometry } from "geojson";
import bbox from "@turf/bbox";
import bboxPolygon from "@turf/bbox-polygon";
import centroid from "@turf/centroid";
import simplify from "@turf/simplify";
import type { Bbox, GeometryMode, GeoResult } from "../types.js";

const MAX_COORDS_DEFAULT = 8000;
const MAX_FEATURES_DEFAULT = 200;

export function countCoords(geom: Geometry | null | undefined): number {
  if (!geom) return 0;
  switch (geom.type) {
    case "Point":
      return 1;
    case "MultiPoint":
    case "LineString":
      return geom.coordinates.length;
    case "MultiLineString":
    case "Polygon":
      return geom.coordinates.reduce((n, ring) => n + ring.length, 0);
    case "MultiPolygon":
      return geom.coordinates.reduce(
        (n, poly) => n + poly.reduce((m, ring) => m + ring.length, 0),
        0,
      );
    case "GeometryCollection":
      return geom.geometries.reduce((n, g) => n + countCoords(g), 0);
    default:
      return 0;
  }
}

export function collectionBbox(fc: FeatureCollection<Geometry | null>): Bbox | null {
  const withGeom = {
    type: "FeatureCollection" as const,
    features: fc.features.filter((f) => f.geometry),
  };
  if (!withGeom.features.length) return null;
  const b = bbox(withGeom as FeatureCollection<Geometry>);
  return [b[0], b[1], b[2], b[3]];
}

export function applyGeometryMode(
  fc: FeatureCollection<Geometry | null>,
  mode: GeometryMode,
): FeatureCollection<Geometry | null> {
  if (mode === "full") return fc;
  const features: Feature<Geometry | null>[] = fc.features.map((f) => {
    if (!f.geometry) return f;
    if (mode === "none") {
      return { ...f, geometry: null };
    }
    const feat = { type: "Feature" as const, properties: f.properties, geometry: f.geometry };
    if (mode === "centroid") {
      const c = centroid(feat as Feature<Geometry>);
      return { ...f, geometry: c.geometry };
    }
    const poly = bboxPolygon(bbox(feat as Feature<Geometry>));
    return { ...f, geometry: poly.geometry };
  });
  return { type: "FeatureCollection", features };
}

export function applySimplify(
  fc: FeatureCollection<Geometry | null>,
  simplifyOpt: number | "auto" | undefined,
  warnings: string[],
): { fc: FeatureCollection<Geometry | null>; simplified: boolean } {
  const total = fc.features.reduce((n, f) => n + countCoords(f.geometry), 0);
  let tolerance = 0;
  if (typeof simplifyOpt === "number") tolerance = simplifyOpt;
  else if (simplifyOpt === "auto" && total > MAX_COORDS_DEFAULT) {
    tolerance = total > 40_000 ? 0.05 : total > 15_000 ? 0.01 : 0.002;
  }
  if (!tolerance) return { fc, simplified: false };

  const features = fc.features.map((f) => {
    if (!f.geometry || f.geometry.type === "Point" || f.geometry.type === "MultiPoint") return f;
    try {
      const s = simplify(
        { type: "Feature", properties: f.properties, geometry: f.geometry } as Feature<Geometry>,
        { tolerance, highQuality: false, mutate: false },
      );
      return { ...f, geometry: s.geometry };
    } catch {
      return f;
    }
  });
  warnings.push(`Geometrie vereinfacht (tolerance=${tolerance})`);
  return { fc: { type: "FeatureCollection", features }, simplified: true };
}

export function applyLimit(
  fc: FeatureCollection<Geometry | null>,
  limit: number | undefined,
  warnings: string[],
): FeatureCollection<Geometry | null> {
  const max = limit ?? MAX_FEATURES_DEFAULT;
  if (fc.features.length <= max) return fc;
  warnings.push(`Auf ${max} Features gekürzt (von ${fc.features.length})`);
  return { type: "FeatureCollection", features: fc.features.slice(0, max) };
}

export function wrapResult(
  fc: FeatureCollection<Geometry | null>,
  meta: Omit<GeoResult["geo"], "featureCount" | "bbox"> & { featureCount?: number; bbox?: Bbox | null },
): GeoResult {
  return {
    type: "FeatureCollection",
    features: fc.features,
    geo: {
      ...meta,
      featureCount: meta.featureCount ?? fc.features.length,
      bbox: meta.bbox === undefined ? collectionBbox(fc) : meta.bbox,
    },
  };
}

export const LIMITS = { MAX_COORDS_DEFAULT, MAX_FEATURES_DEFAULT };
