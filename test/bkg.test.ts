import { describe, expect, it } from "vitest";
import {
  parseGermanAdminQuery,
  resolveBoundaryAdmin,
  resolveBundesland,
} from "../src/geo/bkg.js";

describe("bkg query parsing", () => {
  it("recognises Bundesländer", () => {
    expect(resolveBundesland("Hessen")?.gen).toBe("Hessen");
    const q = parseGermanAdminQuery("Bayern");
    expect(q?.layers).toEqual(["lan"]);
    expect(q?.cqlFilter).toBe("gen='Bayern'");
  });

  it("parses AGS codes", () => {
    const gem = parseGermanAdminQuery("07315000");
    expect(gem?.layers).toEqual(["gem"]);
    expect(gem?.cqlFilter).toBe("ags='07315000'");

    const krs = parseGermanAdminQuery("07315");
    expect(krs?.layers).toEqual(["krs"]);

    const lan = parseGermanAdminQuery("06");
    expect(lan?.layers).toEqual(["lan"]);
  });

  it("parses alle Kreise in region", () => {
    const q = parseGermanAdminQuery("alle Kreise in Bayern");
    expect(q?.layers).toEqual(["krs"]);
    expect(q?.cqlFilter).toBe("sn_l='09'");
    expect(q?.queryLabel).toBe("alle kreise in Bayern");
  });

  it("parses alle Gemeinden in region", () => {
    const q = parseGermanAdminQuery("alle Gemeinden in Hessen");
    expect(q?.layers).toEqual(["gem"]);
    expect(q?.cqlFilter).toBe("sn_l='06'");
  });

  it("skips Deutschland for auto routing", () => {
    expect(parseGermanAdminQuery("Deutschland")).toBeUndefined();
  });

  it("boundary fallback tries gem and krs", () => {
    const q = resolveBoundaryAdmin("Köln");
    expect(q.layers).toEqual(["gem", "krs"]);
    expect(q.cqlFilter).toBe("gen='Köln'");
  });
});
