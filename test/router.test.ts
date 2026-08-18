import { describe, expect, it } from "vitest";
import { decideRoute } from "../src/router/decide.js";
import { parseCoords, parseFeatureInPlace, parseOsmId, looksLikeCountry } from "../src/router/intents.js";
import { lookupTag } from "../src/router/tagMap.js";

describe("intents", () => {
  it("parses coordinates as lat,lon", () => {
    expect(parseCoords("50.11, 8.68")).toEqual({ lat: 50.11, lon: 8.68 });
  });

  it("parses OSM ids", () => {
    expect(parseOsmId("R62422")).toBe("R62422");
    expect(parseOsmId("relation/62422")).toBe("R62422");
  });

  it("parses feature in place", () => {
    expect(parseFeatureInPlace("Museen in Mainz")).toEqual({
      feature: "Museen",
      place: "Mainz",
    });
    expect(parseFeatureInPlace("alle Flüsse in Köln")).toEqual({
      feature: "Flüsse",
      place: "Köln",
    });
  });

  it("recognises Germany", () => {
    expect(looksLikeCountry("Deutschland")).toEqual({ all: false, name: "Germany" });
    expect(looksLikeCountry("DE")).toEqual({ all: false, name: "Germany" });
    expect(looksLikeCountry("alle Länder")?.all).toBe(true);
  });
});

describe("tagMap", () => {
  it("maps German museum", () => {
    expect(lookupTag("Museen")).toEqual({ key: "tourism", value: "museum" });
  });
});

describe("decideRoute", () => {
  it("routes country to Natural Earth", () => {
    const d = decideRoute({ query: "Deutschland" });
    expect(d.source).toBe("naturalearth");
    expect(d.countryQuery).toBe("Germany");
  });

  it("routes features to hybrid", () => {
    const d = decideRoute({ query: "Museen in Mainz" });
    expect(d.source).toBe("hybrid");
    expect(d.intent).toBe("features");
    expect(d.tags?.[0]).toEqual({ key: "tourism", value: "museum" });
  });

  it("routes coords to reverse", () => {
    const d = decideRoute({ query: "50.11,8.68" });
    expect(d.intent).toBe("reverse");
    expect(d.source).toBe("nominatim");
  });

  it("routes Hessen to nominatim", () => {
    const d = decideRoute({ query: "Hessen" });
    expect(d.source).toBe("nominatim");
    expect(d.intent).toBe("place");
  });

  it("routes OSM id to lookup", () => {
    const d = decideRoute({ query: "R62422" });
    expect(d.intent).toBe("lookup");
  });
});
