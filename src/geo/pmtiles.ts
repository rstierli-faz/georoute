import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FeatureCollection, Geometry } from "geojson";

export type PmtilesOptions = {
  input: string;
  output: string;
  layer: string;
  minZoom?: number;
  maxZoom?: number | "g";
  dropDensest?: boolean;
};

function runTippecanoe(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("tippecanoe", args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString();
    });
    child.on("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") {
        reject(new Error("tippecanoe nicht gefunden. Installieren: brew install tippecanoe"));
      } else reject(e);
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`tippecanoe exit ${code}: ${err.trim() || "unbekannt"}`));
    });
  });
}

export async function buildPmtiles(
  fc: FeatureCollection<Geometry | null>,
  opts: PmtilesOptions,
): Promise<{ path: string; layer: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), "geo-pmtiles-"));
  const clean = path.join(dir, "in.geojson");
  await writeFile(
    clean,
    JSON.stringify({ type: "FeatureCollection", features: fc.features }),
  );
  const out = path.resolve(opts.output);
  const args = ["-o", out, "-l", opts.layer, "--force"];
  if (opts.minZoom != null) args.push("-Z", String(opts.minZoom));
  if (opts.maxZoom === "g" || opts.maxZoom == null) args.push("-zg");
  else args.push("-z", String(opts.maxZoom));
  if (opts.dropDensest !== false) args.push("--drop-densest-as-needed");
  args.push(clean);
  await runTippecanoe(args);
  return { path: out, layer: opts.layer };
}
