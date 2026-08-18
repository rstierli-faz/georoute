# geo

CLI und Library: GeoJSON aus **Nominatim**, **Overpass**, **Natural Earth** und **BKG VG250** (amtliche DE-Verwaltung).  
Ländergrenzen kommen aus Natural Earth (offline). DE-Bundesländer, Kreise und Gemeinden aus BKG WFS. OSM-Orte und Features über die Public APIs.

Kein MCP in Phase 1 — Commands im Terminal oder durch den Cursor-Agenten.

## Setup

```bash
cp .env.example .env
# GEO_USER_AGENT setzen, z. B. geo/0.1 (du@example.com)
npm install
npm run data:ne          # Natural Earth nach data/ (lokal, nicht im Git)
npm run build            # optional, für dist/ und npx geo
```

Lokal ohne Build:

```bash
npm run geo -- explain "Deutschland"
npm run geo -- fetch "Deutschland" -o /tmp/de.geojson
```

Nach `npm link` oder `npm run build` + `npx geo` aus einem Viz-Projekt:

```bash
geo fetch "Deutschland" --out public/de.geojson
geo fetch "Hessen" --out src/lib/data/hessen.geojson
geo fetch "Mainz" --intent boundary --out src/lib/data/mainz.geojson
geo fetch "alle Kreise in Bayern" --out src/lib/data/by-kreise.geojson
geo fetch "Museen in Mainz" --out src/lib/data/museums.geojson
geo reverse "50.11,8.68" --out /tmp/rev.geojson
geo lookup R62422 --out /tmp/hessen.geojson
geo explain "Museen in Mainz"
```

Stdout ist nur die Kurzinfo (Pfad, Anzahl, Quelle, Attribution). Die Geometrie steht in `-o` / `--out`.

## Dateien weiterverarbeiten

```bash
npm run geo -- inspect public/de.geojson
npm run geo -- bbox public/de.geojson
npm run geo -- centroid public/de.geojson -o public/de-label.geojson
npm run geo -- simplify public/de.geojson -o public/de-z6.geojson --max-zoom 6
npm run geo -- clip public/de.geojson --bbox 5,47,11,52 -o public/de-west.geojson
npm run geo -- dissolve kreise.geojson --by AGS -o land.geojson
npm run geo -- join laender.geojson zahlen.csv --geo-key ISO_A3 --csv-key iso -o choropleth.geojson
npm run geo -- pmtiles public/de.geojson -o public/de.pmtiles --layer countries
npm run geo -- snippet public/de.geojson --id countries
npm run geo -- attribution public/de.geojson
```

`pmtiles` braucht [tippecanoe](https://github.com/felt/tippecanoe) (`brew install tippecanoe`).

## Router

| Query | Quelle |
|---|---|
| `Deutschland`, `DE`, `alle Länder` | Natural Earth |
| `Hessen`, `Bayern`, `alle Kreise in …` | BKG VG250 |
| `Mainz` mit `--intent boundary` | BKG VG250 (Gemeinde/Kreis) |
| `Hessen`, `Frankfurt` | Nominatim |
| `Museen in Mainz` | Nominatim (Gebiet) + Overpass (Tags) |
| `50.11,8.68` | Nominatim reverse |
| `R62422` | Nominatim lookup |

`--source` und `--intent` überschreiben die Wahl. `--geometry full|bbox|centroid|none`. `--simplify auto`. `--scale 110m|50m|10m` nur Natural Earth (`10m` wird einmal nach `.cache` geladen).

## Policy

Nominatim: max. 1 Request/s, gültiger User-Agent, Cache an. Overpass: Queries immer auf ein Gebiet begrenzen. OSM-Daten: ODbL, Natural Earth: Public Domain.

## Library

```ts
import { getConfig, fetchGeo } from "geo";

const cfg = getConfig();
const result = await fetchGeo(cfg, { query: "Deutschland" });
```
