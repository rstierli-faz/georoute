import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GeoResult } from "../types.js";

export async function writeGeojson(result: GeoResult, file: string): Promise<GeoResult> {
  const abs = path.resolve(file);
  await mkdir(path.dirname(abs), { recursive: true });
  const { geo, ...fc } = result;
  const body = JSON.stringify({ ...fc, geo }, null, 2);
  await writeFile(abs, body);
  return {
    ...result,
    geo: { ...geo, path: abs, bytes: Buffer.byteLength(body) },
  };
}
