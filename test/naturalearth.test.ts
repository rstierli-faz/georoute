import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FeatureCollection } from "geojson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/config.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../src/config.js")>();
  return {
    ...orig,
    packageRoot: path.join(tmpdir(), "georoute-ne-test-no-bundle"),
  };
});

vi.mock("../src/clients/http.js", () => ({
  geoRequest: vi.fn(),
}));

import type { GeoConfig } from "../src/config.js";
import { geoRequest } from "../src/clients/http.js";
import { loadCountries, matchCountries } from "../src/geo/naturalearth.js";

const miniCountries: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { NAME: "Germany", ISO_A3: "DEU", ADMIN: "Germany" },
      geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    },
  ],
};

describe("naturalearth", () => {
  let cacheRoot: string;
  let cfg: GeoConfig;

  beforeEach(async () => {
    cacheRoot = await mkdtemp(path.join(tmpdir(), "georoute-ne-"));
    cfg = {
      cacheDir: cacheRoot,
      userAgent: "",
      nominatimUrl: "https://nominatim.openstreetmap.org",
      overpassUrl: "https://overpass-api.de/api/interpreter",
      overpassUrls: ["https://overpass-api.de/api/interpreter"],
      bkgWfsUrl: "https://sgx.geodatenzentrum.de/wfs_vg250",
      bkgSrs: "EPSG:4326",
      cacheTtlMs: 86_400_000,
    };
    vi.mocked(geoRequest).mockReset();
  });

  afterEach(async () => {
    await rm(cacheRoot, { recursive: true, force: true });
  });

  it("loads from user cache when present", async () => {
    const dest = path.join(cacheRoot, "naturalearth", "ne_50m_admin_0_countries.geojson");
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, JSON.stringify(miniCountries), "utf8");
    expect(existsSync(dest)).toBe(true);
    const fc = await loadCountries(cfg, "50m");
    expect(fc.features).toHaveLength(1);
    expect(geoRequest).not.toHaveBeenCalled();
  });

  it("downloads missing scale into cache", async () => {
    vi.mocked(geoRequest).mockResolvedValue(JSON.stringify(miniCountries));
    const fc = await loadCountries(cfg, "50m");
    expect(fc.features[0]?.properties?.ISO_A3).toBe("DEU");
    expect(geoRequest).toHaveBeenCalledOnce();
    const dest = path.join(cacheRoot, "naturalearth", "ne_50m_admin_0_countries.geojson");
    const saved = JSON.parse(await readFile(dest, "utf8")) as FeatureCollection;
    expect(saved.features).toHaveLength(1);
  });

  it("matchCountries finds by ISO_A3", () => {
    const hits = matchCountries(miniCountries, "DEU", false);
    expect(hits).toHaveLength(1);
  });
});
