#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { getConfig, requireUserAgent } from "./config.js";
import { explain, fetchGeo, runOverpass } from "./fetch.js";
import { decideRoute } from "./router/decide.js";
import { parseOsmId } from "./router/intents.js";
import { parseTagString } from "./router/tagMap.js";
import { registerFileCommands } from "./cli/fileCommands.js";
import type { FetchOptions, GeometryMode, Intent, Scale, Source } from "./types.js";
import { parseVg250Layer } from "./geo/bkg.js";

const program = new Command();
program
  .name("geo")
  .description("GeoJSON aus Nominatim, Overpass, Natural Earth und BKG; mit voll / for-map / max-zoom")
  .version("0.1.0");

function parseBbox(raw: string | undefined): FetchOptions["bbox"] {
  if (!raw) return undefined;
  const p = raw.split(",").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isFinite(n))) {
    throw new Error("--bbox erwartet west,south,east,north");
  }
  return [p[0]!, p[1]!, p[2]!, p[3]!];
}

function commonOpts(cmd: Command): Command {
  return cmd
    .option("-o, --out <file>", "GeoJSON-Datei (sonst nur Kurzinfo auf stdout)")
    .option("--intent <intent>", "auto|place|boundary|features|reverse|lookup", "auto")
    .option(
      "--source <source>",
      "auto|nominatim|overpass|hybrid|naturalearth|bkg; nominatim z. B. für Flüsse/OSM-Features statt BKG/NE",
      "auto",
    )
    .option("--layer <layer>", "VG250: sta|lan|rbz|krs|vwg|gem")
    .option("--geometry <mode>", "none|bbox|centroid|full", "full")
    .option("--simplify <n>", "Direkte Toleranz in Grad (0=aus); meist lieber --for-map oder --max-zoom", "0")
    .option(
      "--max-zoom <n>",
      "Beim Fetch vereinfachen für MapLibre maxZoom: 6=Europa, 8=Region, 10=Standard, 12=nah",
    )
    .option("--for-map", "Kurzform für typische Karten: --max-zoom 10")
    .option("--limit <n>", "max. Features", "200")
    .option("--lang <code>", "Sprache", "de")
    .option("--bbox <west,south,east,north>", "Suchraum")
    .option("--tags <key=value,...>", "OSM-Tags")
    .option("--osm-id <id>", "z. B. R62422")
    .option("--scale <scale>", "110m|50m|10m|auto", "auto")
    .option("--timeout <sec>", "Overpass-Timeout", "25");
}

function toOptions(
  opts: Record<string, string | undefined>,
  query?: string,
): FetchOptions {
  const simplifyRaw = opts.simplify ?? "0";
  const simplify = simplifyRaw === "auto" ? "auto" : Number(simplifyRaw);
  const maxZoomRaw = opts.forMap ? "10" : opts.maxZoom;
  const maxZoom = maxZoomRaw ? Number(maxZoomRaw) : undefined;
  return {
    query,
    intent: opts.intent as Intent,
    source: opts.source as Source,
    geometry: opts.geometry as GeometryMode,
    simplify: typeof simplify === "number" && !Number.isFinite(simplify) ? 0 : simplify,
    maxZoom: maxZoom != null && Number.isFinite(maxZoom) ? maxZoom : undefined,
    fileOutput: Boolean(opts.out),
    limit: Number(opts.limit ?? 200),
    lang: opts.lang,
    bbox: parseBbox(opts.bbox),
    tags: opts.tags ? parseTagString(opts.tags) : undefined,
    osmId: opts.osmId ? (parseOsmId(opts.osmId) ?? opts.osmId) : undefined,
    scale: opts.scale as Scale,
    timeoutSec: Number(opts.timeout ?? 25),
    layer: parseVg250Layer(opts.layer),
  };
}

async function emit(result: Awaited<ReturnType<typeof fetchGeo>>, out: string | undefined): Promise<void> {
  const { geo, ...fc } = result;
  if (out) {
    const abs = path.resolve(out);
    await mkdir(path.dirname(abs), { recursive: true });
    const body = JSON.stringify({ ...fc, geo }, null, 2);
    await writeFile(abs, body);
    geo.path = abs;
    geo.bytes = Buffer.byteLength(body);
  }
  const summary = {
    path: geo.path,
    bytes: geo.bytes,
    source: geo.source,
    reason: geo.reason,
    featureCount: geo.featureCount,
    simplified: geo.simplified,
    bbox: geo.bbox,
    attribution: geo.attribution,
    warnings: geo.warnings,
    queries: geo.queries,
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function runFetch(query: string | undefined, opts: Record<string, string | undefined>): Promise<void> {
  const cfg = getConfig();
  const options = toOptions(opts, query);
  const route = decideRoute(options);
  if (route.source !== "naturalearth" && route.source !== "bkg") requireUserAgent(cfg);
  return fetchGeo(cfg, options).then((r) => emit(r, opts.out));
}

commonOpts(
  program
    .command("fetch")
    .description("Hauptbefehl: Router wählt Quelle; default volle Geometrie, optional --for-map/--max-zoom")
    .argument("<query>", "Ort, Features, Koordinaten oder OSM-ID")
    .addHelpText(
      "after",
      `
Beispiele:
  geo fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson
  geo fetch "Hessen" --max-zoom 6 -o public/hessen.geojson
  geo lookup R123924 --max-zoom 6 -o public/rhein6.geojson

OSM-Features (Flüsse, Orte): --source nominatim. Ziel-Zoom: --max-zoom 6|8|10|12 oder --for-map.
Suchbegriffe müssen in Nominatim existieren (z. B. "Rhein", nicht "Rheinverlauf").`,
    ),
).action((query: string, opts) => runFetch(query, opts));

commonOpts(
  program
    .command("geocode")
    .description("Nominatim-Suche (Ort/Adresse → GeoJSON)")
    .argument("<query>"),
).action((query: string, opts) =>
  runFetch(query, { ...opts, intent: "place", source: "nominatim" }),
);

commonOpts(
  program
    .command("reverse")
    .description("Koordinaten → Adresse/Ort (Nominatim reverse)")
    .argument("<lat,lon>"),
).action((query: string, opts) =>
  runFetch(query, { ...opts, intent: "reverse", source: "nominatim" }),
);

commonOpts(
  program
    .command("lookup")
    .description("OSM-ID → GeoJSON (z. B. R123924 Rhein; mit --max-zoom für Karten)")
    .argument("<osmId>", "N… W… oder R…"),
).action((query: string, opts) =>
  runFetch(query, { ...opts, intent: "lookup", osmId: query }),
);

commonOpts(
  program
    .command("features")
    .description("OSM-Features in einem Gebiet (Nominatim + Overpass hybrid)")
    .argument("<query>", "z. B. Museen in Mainz"),
).action((query: string, opts) =>
  runFetch(query, { ...opts, intent: "features" }),
);

commonOpts(
  program
    .command("overpass")
    .description("Eigene Overpass-QL → GeoJSON")
    .argument("<ql>"),
).action(async (ql: string, opts) => {
  const cfg = getConfig();
  requireUserAgent(cfg);
  const result = await runOverpass(cfg, ql, toOptions(opts));
  await emit(result, opts.out);
});

program
  .command("explain")
  .description("Trockenlauf: zeigt welche Quelle gewählt würde, ohne Request")
  .argument("<query>")
  .option("--intent <intent>", "auto", "auto")
  .option("--source <source>", "auto", "auto")
  .option("--tags <tags>")
  .option("--osm-id <id>")
  .option("--scale <scale>", "auto", "auto")
  .action((query: string, opts) => {
    const result = explain(toOptions(opts, query));
    process.stdout.write(`${JSON.stringify(result.geo, null, 2)}\n`);
  });

registerFileCommands(program);

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
