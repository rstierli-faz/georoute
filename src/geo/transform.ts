import type { Feature, FeatureCollection, Geometry, Point, Polygon } from "geojson";
import bboxClip from "@turf/bbox-clip";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import dissolve from "@turf/dissolve";
import flatten from "@turf/flatten";
import intersect from "@turf/intersect";
import centroid from "@turf/centroid";
import type { Bbox } from "../types.js";
import { applySimplify } from "./normalize.js";
import { toleranceForMaxZoom } from "./inspect.js";
import { simplifyCollection } from "./topologySimplify.js";

function asFeat(f: Feature<Geometry | null>): Feature<Geometry> | null {
  if (!f.geometry) return null;
  return { type: "Feature", properties: f.properties, geometry: f.geometry };
}

export function centroidsOf(
  fc: FeatureCollection<Geometry | null>,
): FeatureCollection<Geometry | null> {
  const features: Feature<Geometry | null>[] = fc.features.map((f) => {
    const feat = asFeat(f);
    if (!feat) return f;
    if (feat.geometry.type === "Point") return f;
    try {
      const c = centroid(feat);
      return { ...f, geometry: c.geometry };
    } catch {
      return f;
    }
  });
  return { type: "FeatureCollection", features };
}

export function simplifyForZoom(
  fc: FeatureCollection<Geometry | null>,
  maxZoom: number,
  warnings: string[] = [],
): { fc: FeatureCollection<Geometry | null>; simplified: boolean; tolerance: number } {
  const tolerance = toleranceForMaxZoom(maxZoom);
  const { fc: out, simplified } = simplifyCollection(fc, tolerance, warnings);
  return { fc: out, simplified, tolerance };
}

export function clipToBbox(
  fc: FeatureCollection<Geometry | null>,
  box: Bbox,
): FeatureCollection<Geometry | null> {
  const [w, s, e, n] = box;
  const turfBox: [number, number, number, number] = [w, s, e, n];
  const features: Feature<Geometry | null>[] = [];
  for (const f of fc.features) {
    const feat = asFeat(f);
    if (!feat) continue;
    if (feat.geometry.type === "Point") {
      const [x, y] = feat.geometry.coordinates;
      if (x >= w && x <= e && y >= s && y <= n) features.push(f);
      continue;
    }
    if (feat.geometry.type === "MultiPoint") {
      const coords = feat.geometry.coordinates.filter(([x, y]) => x >= w && x <= e && y >= s && y <= n);
      if (coords.length) {
        features.push({
          ...f,
          geometry: coords.length === 1 ? { type: "Point", coordinates: coords[0]! } : { type: "MultiPoint", coordinates: coords },
        });
      }
      continue;
    }
    try {
      const clipped = bboxClip(feat as Feature<Polygon>, turfBox);
      if (clipped.geometry) features.push({ ...f, geometry: clipped.geometry });
    } catch {
      features.push(f);
    }
  }
  return { type: "FeatureCollection", features };
}

export function clipToMask(
  fc: FeatureCollection<Geometry | null>,
  mask: FeatureCollection<Geometry | null>,
): FeatureCollection<Geometry | null> {
  const maskPolys = flatten({
    type: "FeatureCollection",
    features: mask.features.filter(
      (f) => f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"),
    ),
  } as FeatureCollection<Geometry>);
  if (!maskPolys.features.length) {
    throw new Error("Maske enthält keine Polygone");
  }
  const features: Feature<Geometry | null>[] = [];
  for (const f of fc.features) {
    const feat = asFeat(f);
    if (!feat) continue;
    if (feat.geometry.type === "Point") {
      const inside = maskPolys.features.some((m) =>
        booleanPointInPolygon(feat as Feature<Point>, m as Feature<Polygon>),
      );
      if (inside) features.push(f);
      continue;
    }
    if (feat.geometry.type !== "Polygon" && feat.geometry.type !== "MultiPolygon") {
      continue;
    }
    for (const m of maskPolys.features) {
      try {
        const hit = intersect({
          type: "FeatureCollection",
          features: [feat as Feature<Polygon>, m as Feature<Polygon>],
        });
        if (hit?.geometry) {
          features.push({ ...f, geometry: hit.geometry });
        }
      } catch {
        /* leer */
      }
    }
  }
  return { type: "FeatureCollection", features };
}

export function dissolveBy(
  fc: FeatureCollection<Geometry | null>,
  propertyName?: string,
): FeatureCollection<Geometry | null> {
  const polys = flatten({
    type: "FeatureCollection",
    features: fc.features.filter(
      (f) => f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"),
    ),
  } as FeatureCollection<Geometry>);
  if (!polys.features.length) {
    throw new Error("dissolve braucht Polygon-Features");
  }
  const dissolved = dissolve(polys as FeatureCollection<Polygon>, propertyName ? { propertyName } : {});
  return {
    type: "FeatureCollection",
    features: dissolved.features.map((f) => ({
      type: "Feature" as const,
      properties: f.properties ?? {},
      geometry: f.geometry,
    })),
  };
}
