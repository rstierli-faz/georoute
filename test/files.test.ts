import { describe, expect, it } from "vitest";
import type { FeatureCollection, Geometry } from "geojson";
import {
  attributionBlock,
  detectAttributionSources,
  inspectCollection,
  toleranceForMaxZoom,
} from "../src/geo/inspect.js";
import { clipToBbox, dissolveBy, simplifyForZoom } from "../src/geo/transform.js";
import { joinCsvToGeojson } from "../src/geo/join.js";
import { dominantGeometry, maplibreSnippet } from "../src/geo/snippet.js";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const twoPolys: FeatureCollection<Geometry | null> = {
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
            [2, 0],
            [2, 2],
            [0, 2],
            [0, 0],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { name: "a" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [1.5, 1.5],
            [3, 1.5],
            [3, 3],
            [1.5, 3],
            [1.5, 1.5],
          ],
        ],
      },
    },
  ],
};

describe("transform", () => {
  it("clips to bbox", () => {
    const clipped = clipToBbox(twoPolys, [1, 1, 4, 4]);
    expect(clipped.features.length).toBeGreaterThan(0);
  });

  it("dissolves by name", () => {
    const d = dissolveBy(twoPolys, "name");
    expect(d.features.length).toBe(1);
  });

  it("picks coarser tolerance for low zoom", () => {
    expect(toleranceForMaxZoom(6)).toBeGreaterThan(toleranceForMaxZoom(10));
    const s = simplifyForZoom(twoPolys, 10);
    expect(s.tolerance).toBe(0.005);
  });
});

describe("inspect", () => {
  it("reports bbox, coords and property keys", () => {
    const report = inspectCollection(twoPolys, { path: "/tmp/a.geojson", bytes: 12 });
    expect(report.featureCount).toBe(2);
    expect(report.coordCount).toBeGreaterThan(0);
    expect(report.bbox).toEqual([0, 0, 3, 3]);
    expect(report.propertyKeys).toEqual(["name"]);
    expect(report.geometryTypes.Polygon).toBe(2);
  });
});

describe("snippet", () => {
  it("builds a fill layer for polygons", () => {
    expect(dominantGeometry(twoPolys)).toBe("Polygon");
    const s = maplibreSnippet({
      id: "de",
      dataPath: "public/de.geojson",
      kind: "geojson",
      bbox: [5, 47, 15, 55],
      attribution: "Natural Earth",
      geometryType: "MultiPolygon",
    });
    expect(s.source).toMatchObject({ type: "geojson", data: "public/de.geojson" });
    expect(s.layers[0]).toMatchObject({ id: "de", type: "fill", source: "de" });
  });

  it("sets source-layer for pmtiles", () => {
    const s = maplibreSnippet({
      id: "countries",
      dataPath: "public/de.pmtiles",
      kind: "pmtiles",
      bbox: null,
      attribution: null,
      geometryType: "MultiPolygon",
    });
    expect(s.source).toMatchObject({ type: "vector", url: "pmtiles://public/de.pmtiles" });
    expect(s.layers[0]).toMatchObject({ "source-layer": "countries" });
  });
});

describe("attribution", () => {
  it("detects OSM and NE", () => {
    expect(detectAttributionSources("OpenStreetMap ODbL")).toContain("osm");
    expect(detectAttributionSources("Made with Natural Earth")).toContain("naturalearth");
    expect(attributionBlock(["osm"])).toMatch(/OpenStreetMap/);
  });
});

describe("join", () => {
  it("joins csv onto properties", async () => {
    const csv = path.join(tmpdir(), `geo-join-${Date.now()}.csv`);
    await writeFile(csv, "iso,value\nA,10\nB,20\n");
    const fc: FeatureCollection<Geometry | null> = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { iso: "A" }, geometry: { type: "Point", coordinates: [0, 0] } },
        { type: "Feature", properties: { iso: "C" }, geometry: { type: "Point", coordinates: [1, 1] } },
      ],
    };
    const { matched, unmatched, fc: out } = await joinCsvToGeojson(fc, csv, "iso", "iso");
    expect(matched).toBe(1);
    expect(unmatched).toBe(1);
    expect(out.features[0]!.properties?.value).toBe("10");
  });
});
