#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "naturalearth");

const FILES: { scale: string; url: string }[] = [
  {
    scale: "110m",
    url: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_countries.geojson",
  },
  {
    scale: "50m",
    url: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson",
  },
];

async function main() {
  await mkdir(OUT, { recursive: true });
  for (const file of FILES) {
    const dest = path.join(OUT, `ne_${file.scale}_admin_0_countries.geojson`);
    process.stderr.write(`Downloading ${file.scale}…\n`);
    const res = await fetch(file.url, {
      headers: { "User-Agent": "georoute/0.1 (natural-earth pull)" },
    });
    if (!res.ok) {
      throw new Error(`${file.url} → ${res.status} ${res.statusText}`);
    }
    const body = await res.text();
    JSON.parse(body);
    await writeFile(dest, body);
    process.stderr.write(`  wrote ${dest} (${body.length} bytes)\n`);
  }
  await writeFile(
    path.join(OUT, "VERSION"),
    "natural-earth-vector v5.1.2\nadmin_0_countries 110m + 50m\n",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
