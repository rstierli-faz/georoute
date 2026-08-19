import { stat } from "node:fs/promises";
import { Command } from "commander";
import {
  parseBboxArg,
  readGeojsonFile,
  toResult,
  writeAndSummarize,
} from "../io/geojsonFile.js";
import {
  attributionBlock,
  detectAttributionSources,
  inspectCollection,
} from "../geo/inspect.js";
import { joinCsvToGeojson } from "../geo/join.js";
import { buildPmtiles } from "../geo/pmtiles.js";
import { dominantGeometry, maplibreSnippet } from "../geo/snippet.js";
import {
  centroidsOf,
  clipToBbox,
  clipToMask,
  dissolveBy,
  simplifyForZoom,
} from "../geo/transform.js";

export function registerFileCommands(program: Command): void {
  program
    .command("inspect")
    .description("Übersicht: Bbox, Punktzahl, Fläche, Properties einer GeoJSON-Datei")
    .argument("<file>")
    .action(async (file: string) => {
      const { fc, geo, path: p } = await readGeojsonFile(file);
      const st = await stat(p);
      const report = inspectCollection(fc, { path: p, bytes: st.size, geo });
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    });

  program
    .command("bbox")
    .description("Gibt [west,south,east,north] für map.fitBounds() aus")
    .argument("<file>")
    .action(async (file: string) => {
      const { fc, path: p } = await readGeojsonFile(file);
      const st = await stat(p);
      const report = inspectCollection(fc, { path: p, bytes: st.size });
      process.stdout.write(`${JSON.stringify(report.bbox)}\n`);
    });

  program
    .command("centroid")
    .description("Label-Punkte (Centroid je Feature)")
    .argument("<file>")
    .requiredOption("-o, --out <file>")
    .action(async (file: string, opts: { out: string }) => {
      const { fc, geo } = await readGeojsonFile(file);
      const out = toResult(centroidsOf(fc), {
        source: geo?.source ?? "nominatim",
        reason: "centroids",
        attribution: geo?.attribution ?? "",
        queries: geo?.queries ?? [],
        warnings: geo?.warnings ?? [],
        simplified: false,
      });
      await writeAndSummarize(out, opts.out);
    });

  program
    .command("simplify")
    .description("Geometrie auf MapLibre-maxZoom vereinfachen (topologie-erhaltend bei Multi-Polygon)")
    .argument("<file>")
    .requiredOption("-o, --out <file>")
    .option("--max-zoom <n>", "Ziel-maxZoom: 6=Europa, 8=Region, 10=Standard, 12=nah", "10")
    .action(async (file: string, opts: { out: string; maxZoom: string }) => {
      const { fc, geo } = await readGeojsonFile(file);
      const z = Number(opts.maxZoom);
      const warnings: string[] = [...(geo?.warnings ?? [])];
      const { fc: simplified, simplified: was, tolerance } = simplifyForZoom(fc, z, warnings);
      const out = toResult(simplified, {
        source: geo?.source ?? "nominatim",
        reason: `simplify maxZoom=${z} (tolerance=${tolerance})`,
        attribution: geo?.attribution ?? "",
        queries: geo?.queries ?? [],
        warnings,
        simplified: was,
      });
      await writeAndSummarize(out, opts.out);
    });

  program
    .command("clip")
    .description("Auf Bbox oder Masken-Polygon zuschneiden")
    .argument("<file>")
    .requiredOption("-o, --out <file>")
    .option("--bbox <west,south,east,north>")
    .option("--mask <file>", "Polygon-GeoJSON als Maske")
    .action(async (file: string, opts: { out: string; bbox?: string; mask?: string }) => {
      const { fc, geo } = await readGeojsonFile(file);
      let clipped = fc;
      const warnings = [...(geo?.warnings ?? [])];
      if (opts.bbox) clipped = clipToBbox(clipped, parseBboxArg(opts.bbox)!);
      else if (opts.mask) {
        const mask = await readGeojsonFile(opts.mask);
        clipped = clipToMask(clipped, mask.fc);
      } else throw new Error("clip braucht --bbox oder --mask");
      const out = toResult(clipped, {
        source: geo?.source ?? "nominatim",
        reason: opts.bbox ? "clip bbox" : "clip mask",
        attribution: geo?.attribution ?? "",
        queries: geo?.queries ?? [],
        warnings,
        simplified: geo?.simplified ?? false,
      });
      await writeAndSummarize(out, opts.out);
    });

  program
    .command("dissolve")
    .description("Polygone mergen, optional nach Property")
    .argument("<file>")
    .requiredOption("-o, --out <file>")
    .option("--by <property>", "Property zum Gruppieren")
    .action(async (file: string, opts: { out: string; by?: string }) => {
      const { fc, geo } = await readGeojsonFile(file);
      const dissolved = dissolveBy(fc, opts.by);
      const warnings = [...(geo?.warnings ?? [])];
      if (!opts.by && dissolved.features.length > 1) {
        warnings.push(`${dissolved.features.length} getrennte Teile (nicht angrenzend)`);
      }
      const out = toResult(dissolved, {
        source: geo?.source ?? "nominatim",
        reason: opts.by ? `dissolve by ${opts.by}` : "dissolve",
        attribution: geo?.attribution ?? "",
        queries: geo?.queries ?? [],
        warnings,
        simplified: false,
      });
      await writeAndSummarize(out, opts.out);
    });

  program
    .command("join")
    .description("CSV-Spalten an GeoJSON-Properties joinen")
    .argument("<geojson>")
    .argument("<csv>")
    .requiredOption("-o, --out <file>")
    .requiredOption("--geo-key <name>", "Property in der GeoJSON")
    .requiredOption("--csv-key <name>", "Spalte in der CSV")
    .action(async (geojson: string, csv: string, opts: { out: string; geoKey: string; csvKey: string }) => {
      const { fc, geo } = await readGeojsonFile(geojson);
      const { fc: joined, matched, unmatched } = await joinCsvToGeojson(
        fc,
        csv,
        opts.geoKey,
        opts.csvKey,
      );
      const out = toResult(joined, {
        source: geo?.source ?? "nominatim",
        reason: `join ${opts.geoKey}=${opts.csvKey}`,
        attribution: geo?.attribution ?? "",
        queries: geo?.queries ?? [],
        warnings: unmatched ? [`${unmatched} Features ohne CSV-Treffer`] : [],
        simplified: geo?.simplified ?? false,
      });
      await writeAndSummarize(out, opts.out);
      process.stderr.write(`matched ${matched}, unmatched ${unmatched}\n`);
    });

  program
    .command("pmtiles")
    .description("GeoJSON → PMTiles für MapLibre (braucht tippecanoe)")
    .argument("<file>")
    .requiredOption("-o, --out <file>")
    .option("--layer <name>", "source-layer / Layer-Name", "georoute")
    .option("--minzoom <n>", "min zoom", "0")
    .option("--maxzoom <n>", "max zoom oder g für auto", "10")
    .action(async (file: string, opts: { out: string; layer: string; minzoom: string; maxzoom: string }) => {
      const { fc } = await readGeojsonFile(file);
      const maxZoom = opts.maxzoom === "g" ? "g" : Number(opts.maxzoom);
      const result = await buildPmtiles(fc, {
        input: file,
        output: opts.out,
        layer: opts.layer,
        minZoom: Number(opts.minzoom),
        maxZoom,
      });
      process.stdout.write(
        `${JSON.stringify({ path: result.path, layer: result.layer, minzoom: opts.minzoom, maxzoom: opts.maxzoom }, null, 2)}\n`,
      );
    });

  program
    .command("attribution")
    .description("Quellenvermerk für Impressum")
    .argument("[file]", "GeoJSON mit geo.attribution")
    .option("--osm", "OSM/ODbL erzwingen")
    .option("--naturalearth", "Natural Earth erzwingen")
    .option("--bkg", "BKG erzwingen")
    .action(async (file: string | undefined, opts: { osm?: boolean; naturalearth?: boolean; bkg?: boolean }) => {
      const forced: Array<"osm" | "naturalearth" | "bkg"> = [];
      if (opts.osm) forced.push("osm");
      if (opts.naturalearth) forced.push("naturalearth");
      if (opts.bkg) forced.push("bkg");
      let detected: Array<"osm" | "naturalearth" | "bkg"> = [];
      if (file) {
        const { geo } = await readGeojsonFile(file);
        detected = detectAttributionSources(geo?.attribution);
      }
      const sources = forced.length ? forced : detected;
      if (!sources.length) {
        throw new Error("Keine Quelle erkannt. Nutze --osm / --naturalearth / --bkg oder eine GeoJSON mit geo.attribution.");
      }
      process.stdout.write(attributionBlock(sources));
    });

  program
    .command("snippet")
    .description("MapLibre source + layer JSON zum Einfügen in Svelte/JS")
    .argument("<file>")
    .option("--id <name>", "source/layer id", "georoute")
    .option("--kind <kind>", "geojson|pmtiles", "geojson")
    .action(async (file: string, opts: { id: string; kind: string }) => {
      const kind = opts.kind === "pmtiles" ? "pmtiles" : "geojson";
      let bbox = null;
      let attribution: string | null = null;
      let geometryType: string | undefined;
      if (kind === "geojson") {
        const { fc, geo, path: p } = await readGeojsonFile(file);
        const st = await stat(p);
        const report = inspectCollection(fc, { path: p, bytes: st.size, geo });
        bbox = report.bbox;
        attribution = report.attribution;
        geometryType = dominantGeometry(fc);
      }
      const snippet = maplibreSnippet({
        id: opts.id,
        dataPath: file,
        kind,
        bbox,
        attribution,
        geometryType,
      });
      process.stdout.write(`${JSON.stringify(snippet, null, 2)}\n`);
    });
}
