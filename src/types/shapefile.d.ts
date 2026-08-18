declare module "shapefile" {
  import type { Feature } from "geojson";

  export function open(
    shp: ArrayBuffer | Uint8Array,
    dbf?: ArrayBuffer | Uint8Array,
  ): Promise<{
    read(): Promise<{ done: false; value: Feature } | { done: true; value?: undefined }>;
  }>;
}
