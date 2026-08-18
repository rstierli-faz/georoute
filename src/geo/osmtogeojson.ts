import type { FeatureCollection, Geometry } from "geojson";
import osmtogeojson from "osmtogeojson";

export function osmJsonToGeojson(osm: unknown): FeatureCollection<Geometry | null> {
  const converted = osmtogeojson(osm as Parameters<typeof osmtogeojson>[0], {
    flatProperties: true,
  }) as FeatureCollection<Geometry | null>;
  return converted;
}
