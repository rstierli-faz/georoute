# geo

CLI und Library: GeoJSON aus **Nominatim**, **Overpass** und **Natural Earth**.  
Ländergrenzen kommen aus Natural Earth (offline). OSM-Orte und Features über die Public APIs.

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
geo fetch "Museen in Mainz" --out src/lib/data/museums.geojson
geo reverse "50.11,8.68" --out /tmp/rev.geojson
geo lookup R62422 --out /tmp/hessen.geojson
geo explain "Museen in Mainz"
```

Stdout ist nur die Kurzinfo (Pfad, Anzahl, Quelle, Attribution). Die Geometrie steht in `--out`.

## Router

| Query | Quelle |
|---|---|
| `Deutschland`, `DE`, `alle Länder` | Natural Earth |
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
