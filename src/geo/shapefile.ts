import { readFile } from "node:fs/promises";
import path from "node:path";
import { unzipSync } from "fflate";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import * as shapefile from "shapefile";

async function readShapefilePair(
  shp: Uint8Array,
  dbf: Uint8Array,
): Promise<FeatureCollection<Geometry | null>> {
  const source = await shapefile.open(shp, dbf);
  const features: Feature<Geometry | null>[] = [];
  while (true) {
    const row = await source.read();
    if (row.done) break;
    features.push(row.value as Feature<Geometry | null>);
  }
  return { type: "FeatureCollection", features };
}

export async function shapefileFromZip(
  zip: Buffer | Uint8Array,
): Promise<FeatureCollection<Geometry | null>> {
  const files = unzipSync(zip);
  const shpName = Object.keys(files).find((k) => k.toLowerCase().endsWith(".shp"));
  const dbfName = Object.keys(files).find((k) => k.toLowerCase().endsWith(".dbf"));
  if (!shpName || !dbfName) {
    throw new Error("ZIP enthält keine Shapefile-Paar (.shp + .dbf)");
  }
  return readShapefilePair(files[shpName]!, files[dbfName]!);
}

export async function shapefileFromPath(
  shpPath: string,
): Promise<FeatureCollection<Geometry | null>> {
  const abs = path.resolve(shpPath);
  const dbfPath = abs.replace(/\.shp$/i, ".dbf");
  const [shp, dbf] = await Promise.all([readFile(abs), readFile(dbfPath)]);
  return readShapefilePair(shp, dbf);
}
