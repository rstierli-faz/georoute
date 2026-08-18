import { readFile } from "node:fs/promises";
import type { FeatureCollection, Geometry } from "geojson";

function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return { headers: [], rows: [] };
  const headers = splitCsvLine(lines[0]!);
  const rows = lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });
  return { headers, rows };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === "," && !q) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

export async function joinCsvToGeojson(
  fc: FeatureCollection<Geometry | null>,
  csvPath: string,
  geoKey: string,
  csvKey: string,
): Promise<{ fc: FeatureCollection<Geometry | null>; matched: number; unmatched: number }> {
  const { rows } = parseCsv(await readFile(csvPath, "utf8"));
  const index = new Map<string, Record<string, string>>();
  for (const row of rows) {
    const k = (row[csvKey] ?? "").trim();
    if (k) index.set(k.toLowerCase(), row);
  }
  let matched = 0;
  let unmatched = 0;
  const features = fc.features.map((f) => {
    const raw = f.properties?.[geoKey];
    const key = raw == null ? "" : String(raw).trim().toLowerCase();
    const extra = key ? index.get(key) : undefined;
    if (!extra) {
      unmatched++;
      return f;
    }
    matched++;
    return { ...f, properties: { ...(f.properties ?? {}), ...extra } };
  });
  return {
    fc: { type: "FeatureCollection", features },
    matched,
    unmatched,
  };
}
