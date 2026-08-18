import { describe, expect, it } from "vitest";
import type { FeatureCollection, Geometry } from "geojson";
import { simplifyTopology, simplifyCollection, canTopologySimplify } from "../src/geo/topologySimplify.js";

function makeGrid(n: number): FeatureCollection<Geometry | null> {
  const features = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const x0 = c * 0.1;
      const y0 = r * 0.1;
      features.push({
        type: "Feature" as const,
        properties: { id: `${r}-${c}` },
        geometry: {
          type: "Polygon" as const,
          coordinates: [
            [
              [x0, y0],
              [x0 + 0.1, y0],
              [x0 + 0.1, y0 + 0.025],
              [x0 + 0.1, y0 + 0.05],
              [x0 + 0.1, y0 + 0.075],
              [x0 + 0.1, y0 + 0.1],
              [x0, y0 + 0.1],
              [x0, y0 + 0.075],
              [x0, y0 + 0.05],
              [x0, y0 + 0.025],
              [x0, y0],
            ],
          ],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

function edgeCoords(
  fc: FeatureCollection<Geometry | null>,
  id: string,
  filterX: number,
): number[] {
  const f = fc.features.find((x) => x.properties?.id === id);
  if (!f?.geometry || f.geometry.type !== "Polygon") return [];
  return f.geometry.coordinates[0]
    .filter((p) => Math.abs(p[0] - filterX) < 0.001)
    .map((p) => p[1]);
}

describe("topologySimplify", () => {
  it("detects multi-polygon for topology simplify", () => {
    const fc = makeGrid(3);
    expect(canTopologySimplify(fc)).toBe(true);
  });

  it("keeps shared boundaries aligned between grid cells", () => {
    const fc = makeGrid(3);
    const tol = 0.02;
    const out = simplifyTopology(fc, tol);

    expect(out.features.length).toBe(9);
    const leftEdge = edgeCoords(out, "0-0", 0.1);
    const rightEdge = edgeCoords(out, "0-1", 0.1);
    expect(leftEdge.length).toBeGreaterThan(0);
    expect(rightEdge.length).toBeGreaterThan(0);
    expect(leftEdge).toEqual(rightEdge);
  });

  it("reduces coordinate count", () => {
    const fc = makeGrid(3);
    const before = fc.features.reduce(
      (n, f) => n + (f.geometry?.type === "Polygon" ? f.geometry.coordinates[0].length : 0),
      0,
    );
    const { fc: out, simplified } = simplifyCollection(fc, 0.02);
    const after = out.features.reduce(
      (n, f) => n + (f.geometry?.type === "Polygon" ? f.geometry.coordinates[0].length : 0),
      0,
    );
    expect(simplified).toBe(true);
    expect(after).toBeLessThan(before);
  });
});
