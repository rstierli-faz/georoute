#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { getConfig, requireUserAgent } from "./config.js";
import { explain, fetchGeo, importGeo, runOverpass } from "./fetch.js";
import { decideRoute } from "./router/decide.js";
import { parseOsmId } from "./router/intents.js";
import { parseTagString } from "./router/tagMap.js";
import { registerFileCommands } from "./cli/fileCommands.js";
import type { FetchOptions, GeometryMode, Intent, Scale, Source } from "./types.js";
import { parseVg250Layer } from "./geo/bkg.js";

const BTW25_SHP_URL =
  "https://www.bundeswahlleiterin.de/dam/jcr/556bec9c-be80-4818-a368-fe6596f15f08/btw25_geometrie_wahlkreise_shp_geo.zip";
const BTW25_ATTRIBUTION =
  "© Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden — Wahlkreiskarte BTW 2025; Geoinformationen © Geobasis-DE / BKG, dl-de/by-2-0";

const program = new Command();
program
  .name("georoute")
  .description(
    "GeoJSON aus Nominatim, Overpass, Natural Earth, BKG (fetch) oder URL/Shapefile (import)",
  )
  .version("0.1.0")
  .addHelpText(
    "after",
    `
Quellen:
  fetch     Router — Länder (Natural Earth), DE-Verwaltung (BKG), OSM (Nominatim/Overpass)
  import    Wahlkreise, Landtagsdaten, beliebige .geojson / .zip / .shp (mit --attribution)
  explain   Trockenlauf: welche Quelle der Router wählen würde

Weiterverarbeitung: inspect, bbox, centroid, simplify, clip, dissolve, join, pmtiles, snippet

Beispiele:
  georoute fetch "Hessen" --for-map -o public/hessen.geojson
  georoute fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson
  georoute import "${BTW25_SHP_URL}" --for-map -o public/btw-wk.geojson \\
    --attribution "${BTW25_ATTRIBUTION}"
  georoute explain "alle Kreise in Bayern"

Stdout: Kurzinfo (Pfad, Quelle, Attribution). Geometrie nur mit -o. Siehe README.`,
  );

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
      "auto|nominatim|overpass|hybrid|naturalearth|bkg",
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
  if (route.source !== "naturalearth" && route.source !== "bkg") {
    requireUserAgent(cfg);
  }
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
Router (auto):
  Deutschland, DE, alle Länder          → Natural Earth
  Hessen, alle Kreise in …, AGS         → BKG VG250
  Mainz, Museen in Mainz, R123924       → Nominatim / Overpass
  Wahlkreise                            → georoute import (kein fetch-Router)

Beispiele:
  georoute fetch "Deutschland" -o public/de.geojson
  georoute fetch "alle Kreise in Hessen" --for-map -o public/he-kreise.geojson
  georoute fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson
  georoute fetch "Museen in Mainz" -o public/museums.geojson

Flüsse/Orte: --source nominatim. Karten: --for-map oder --max-zoom 6|8|10|12.
--source hat Vorrang vor --intent (boundary + nominatim → OSM-Grenze).
Natural Earth / BKG brauchen keinen GEO_USER_AGENT; OSM schon.`,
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

program
  .command("import")
  .description("GeoJSON oder Shapefile-ZIP von URL oder lokalem Pfad importieren")
  .argument("<url-or-path>", "https://… oder Pfad zu .geojson / .zip / .shp")
  .option("-o, --out <file>", "GeoJSON-Ausgabe (sonst nur Kurzinfo)")
  .option("--attribution <text>", "Quellenvermerk (empfohlen, z. B. dl-de/by-2-0)")
  .option("--geometry <mode>", "none|bbox|centroid|full", "full")
  .option("--max-zoom <n>", "Für Karten vereinfachen: 6=Europa, 8=Region, 10=Standard, 12=nah")
  .option("--for-map", "Kurzform für --max-zoom 10")
  .option("--limit <n>", "max. Features")
  .option("--no-cache", "Remote-Import ohne Cache")
  .addHelpText(
    "after",
    `
Für BTW-, Landtagswahlkreise und andere fremde Quellen — kein Router, URL oder Pfad angeben.
Remote-Imports werden unter .cache/georoute/ gecacht. --attribution empfohlen (Warnung wenn fehlend).

Beispiele:
  georoute import "${BTW25_SHP_URL}" \\
    --for-map -o public/btw-wk.geojson --attribution "${BTW25_ATTRIBUTION}"
  georoute import "https://…/landtagswahlkreise.geojson" -o public/ltw.geojson --for-map \\
    --attribution "© Landeswahlleiter, dl-de/by-2-0"
  georoute import ./data/wahlkreise.zip --for-map -o public/wk.geojson --attribution "…"

Formate: .geojson, .json, .zip (Shapefile), .shp (+ .dbf). Join-Keys: georoute inspect.`,
  )
  .action(async (spec: string, opts: Record<string, string | undefined>) => {
    const cfg = getConfig();
    const maxZoomRaw = opts.forMap ? "10" : opts.maxZoom;
    const maxZoom = maxZoomRaw ? Number(maxZoomRaw) : undefined;
    const result = await importGeo(cfg, {
      spec,
      attribution: opts.attribution,
      geometry: (opts.geometry as GeometryMode) ?? "full",
      maxZoom: maxZoom != null && Number.isFinite(maxZoom) ? maxZoom : undefined,
      fileOutput: Boolean(opts.out),
      limit: opts.limit ? Number(opts.limit) : undefined,
      noCache: Boolean(opts.noCache),
    });
    await emit(result, opts.out);
  });

registerFileCommands(program);

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
