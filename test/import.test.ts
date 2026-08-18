import { describe, expect, it } from "vitest";
import { detectImportFormat } from "../src/clients/import.js";

describe("detectImportFormat", () => {
  it("detects by extension", () => {
    expect(detectImportFormat("https://x.de/wk.geojson", null)).toBe("geojson");
    expect(detectImportFormat("/tmp/wk.zip", null)).toBe("shapefile-zip");
    expect(detectImportFormat("/tmp/wk.shp", null)).toBe("shapefile");
  });

  it("trims whitespace around spec", () => {
    expect(detectImportFormat("\nhttps://x.de/wk.zip\n", null)).toBe("shapefile-zip");
  });

  it("detects by content-type", () => {
    expect(detectImportFormat("https://x.de/download", "application/geo+json")).toBe("geojson");
    expect(detectImportFormat("https://x.de/download", "application/zip")).toBe("shapefile-zip");
  });

  it("detects by magic bytes", () => {
    expect(detectImportFormat("https://x.de/file", null, Buffer.from('{"type":"FeatureCollection"'))).toBe(
      "geojson",
    );
    expect(detectImportFormat("https://x.de/file", null, Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(
      "shapefile-zip",
    );
  });
});
