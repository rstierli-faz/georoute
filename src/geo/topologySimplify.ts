import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";
import simplify from "@turf/simplify";
import { lineString } from "@turf/helpers";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import type { Topology } from "topojson-client";
import { applySimplify, countCoords } from "./normalize.js";

function isPolygonal(f: Feature<Geometry | null>): f is Feature<Polygon | MultiPolygon> {
  return Boolean(
    f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"),
  );
}

export function canTopologySimplify(fc: FeatureCollection<Geometry | null>): boolean {
  return fc.features.filter(isPolygonal).length >= 2;
}

/** Feines Raster zum Angleichen benachbarter Grenzen (keine Treppenstufen). */
export function snapPrecision(tolerance: number): number {
  if (tolerance <= 0.001) return 1e6;
  if (tolerance <= 0.01) return 1e5;
  return 1e4;
}

function snapCoord(n: number, prec: number): number {
  return Math.round(n * prec) / prec;
}

function snapFc(
  fc: FeatureCollection<Geometry | null>,
  prec: number,
): FeatureCollection<Geometry | null> {
  const snapRing = (ring: number[][]): number[][] =>
    ring.map(([x, y]) => [snapCoord(x, prec), snapCoord(y, prec)]);

  return {
    type: "FeatureCollection",
    features: fc.features.map((f) => {
      if (!f.geometry) return f;
      const g = f.geometry;
      if (g.type === "Polygon") {
        return {
          ...f,
          geometry: { ...g, coordinates: g.coordinates.map(snapRing) },
        };
      }
      if (g.type === "MultiPolygon") {
        return {
          ...f,
          geometry: {
            ...g,
            coordinates: g.coordinates.map((poly) => poly.map(snapRing)),
          },
        };
      }
      return f;
    }),
  };
}

function decodeArc(
  arc: number[][],
  tr: { scale: [number, number]; translate: [number, number] },
): number[][] {
  let x = 0;
  let y = 0;
  const out: number[][] = [];
  for (const [dx, dy] of arc) {
    x += dx;
    y += dy;
    out.push([tr.translate[0] + tr.scale[0] * x, tr.translate[1] + tr.scale[1] * y]);
  }
  return out;
}

function encodeArc(
  coords: number[][],
  tr: { scale: [number, number]; translate: [number, number] },
): number[][] {
  const delta: number[][] = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of coords) {
    const ix = Math.round((x - tr.translate[0]) / tr.scale[0]);
    const iy = Math.round((y - tr.translate[1]) / tr.scale[1]);
    delta.push([ix - px, iy - py]);
    px = ix;
    py = iy;
  }
  return delta;
}

function roundLine(coords: number[][], prec: number): number[][] {
  return coords.map(([x, y]) => [snapCoord(x, prec), snapCoord(y, prec)]);
}

function canonicalLine(
  coords: number[][],
  prec: number,
): { key: string; forward: number[][]; reversed: boolean } {
  const fwd = roundLine(coords, prec);
  const rev = [...fwd].reverse();
  const reversed = JSON.stringify(rev) < JSON.stringify(fwd);
  const forward = reversed ? rev : fwd;
  return { key: JSON.stringify(forward), forward, reversed };
}

function isReverseOf(a: number[][], b: number[][], prec: number): boolean {
  const ra = roundLine(a, prec);
  const rb = roundLine(b, prec);
  if (ra.length !== rb.length) return false;
  const rev = [...rb].reverse();
  return JSON.stringify(ra) === JSON.stringify(rev);
}

/**
 * Grenzen werden zuerst auf feines Raster gesnappt, dann je geografischem
 * Linienzug (auch zwischen Kreisen dupliziert) genau einmal vereinfacht.
 */
export function simplifyTopology(
  fc: FeatureCollection<Geometry | null>,
  tolerance: number,
): FeatureCollection<Geometry | null> {
  const polys = fc.features.filter(isPolygonal);
  const rest = fc.features.filter((f) => !isPolygonal(f));
  if (polys.length < 2 || tolerance <= 0) return fc;

  const prec = snapPrecision(tolerance);
  const snapped = snapFc(
    { type: "FeatureCollection", features: polys },
    prec,
  );

  const topo = topology(
    { collection: { type: "FeatureCollection", features: snapped.features } },
    1e6,
  ) as Topology & {
    arcs: number[][][];
    transform: { scale: [number, number]; translate: [number, number] };
    objects: { collection: { type: string } };
  };

  const tr = topo.transform;
  const groups = new Map<string, { forward: number[][]; arcIndices: number[] }>();

  for (let i = 0; i < topo.arcs.length; i++) {
    const coords = decodeArc(topo.arcs[i]!, tr);
    if (coords.length < 2) continue;
    const { key, forward } = canonicalLine(coords, prec);
    const g = groups.get(key);
    if (g) g.arcIndices.push(i);
    else groups.set(key, { forward, arcIndices: [i] });
  }

  for (const { forward, arcIndices } of groups.values()) {
    if (forward.length < 2) continue;
    let simplified = forward;
    if (forward.length > 2) {
      simplified = simplify(lineString(forward), {
        tolerance,
        highQuality: true,
      }).geometry.coordinates;
    }
    for (const idx of arcIndices) {
      const orig = decodeArc(topo.arcs[idx]!, tr);
      const coords = isReverseOf(orig, forward, prec) ? [...simplified].reverse() : simplified;
      topo.arcs[idx] = encodeArc(coords, tr);
    }
  }

  const simplified = feature(topo, topo.objects.collection) as FeatureCollection<Geometry | null>;
  return {
    type: "FeatureCollection",
    features: [...simplified.features, ...rest],
  };
}

export function simplifyCollection(
  fc: FeatureCollection<Geometry | null>,
  tolerance: number,
  warnings: string[] = [],
): { fc: FeatureCollection<Geometry | null>; simplified: boolean; topology: boolean } {
  if (!tolerance || tolerance <= 0) return { fc, simplified: false, topology: false };

  const before = fc.features.reduce((n, f) => n + countCoords(f.geometry), 0);
  let out: FeatureCollection<Geometry | null>;
  let usedTopology = false;

  if (canTopologySimplify(fc)) {
    out = simplifyTopology(fc, tolerance);
    usedTopology = true;
  } else {
    out = applySimplify(fc, tolerance, warnings).fc;
  }

  const after = out.features.reduce((n, f) => n + countCoords(f.geometry), 0);
  const simplified = after < before;
  if (usedTopology && simplified) {
    warnings.push(
      `Topologie-erhaltend vereinfacht (tolerance=${tolerance}, gemeinsame Grenzen)`,
    );
  } else if (simplified) {
    warnings.push(`Geometrie vereinfacht (tolerance=${tolerance})`);
  }
  return { fc: out, simplified, topology: usedTopology };
}
