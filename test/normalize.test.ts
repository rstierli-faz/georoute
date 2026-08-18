import { describe, expect, it } from "vitest";
import type { FeatureCollection, Geometry } from "geojson";
import { applyGeometryMode, applyLimit, countCoords } from "../src/geo/normalize.js";

const poly: FeatureCollection<Geometry | null> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "a" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { name: "b" },
      geometry: {
        type: "Point",
        coordinates: [2, 2],
      },
    },
  ],
};

describe("normalize", () => {
  it("counts polygon rings", () => {
    expect(countCoords(poly.features[0]!.geometry)).toBe(5);
  });

  it("centroid mode yields points", () => {
    const c = applyGeometryMode(poly, "centroid");
    expect(c.features[0]!.geometry?.type).toBe("Point");
  });

  it("limits features", () => {
    const warnings: string[] = [];
    const limited = applyLimit(poly, 1, warnings);
    expect(limited.features).toHaveLength(1);
    expect(warnings[0]).toMatch(/gekürzt/);
  });
});
