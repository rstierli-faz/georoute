declare module "topojson-client" {
  import type { Feature, FeatureCollection, Geometry } from "geojson";

  export type Topology = {
    type: "Topology";
    objects: Record<string, { type: string }>;
    arcs: number[][][];
    transform?: { scale: [number, number]; translate: [number, number] };
  };

  export function feature(
    topology: Topology,
    object: Topology["objects"][string],
  ): Feature<Geometry> | FeatureCollection<Geometry>;
}

declare module "topojson-server" {
  import type { Topology } from "topojson-client";

  export function topology(objects: Record<string, unknown>, quantization?: number): Topology;
}
